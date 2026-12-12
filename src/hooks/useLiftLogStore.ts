import { useCallback, useEffect, useRef, useState } from 'react';
import {
  type LiftLogBackup,
  type RestoreMode,
  type RestoreResult,
  createBackupPayload,
  restoreBackupToDb,
} from '../db/backup';
import { runDbTask } from '../db/dbQueue';
import { db } from '../db/liftlogDb';
import { type MigrationReport, migrateLocalStorageToIndexedDb } from '../db/migration';
import {
  completeWorkoutAtomically,
  deleteWorkoutAndSessionAtomically,
  loadInitialAppData,
  readAllFromDatabase,
  restoreWorkoutAndSessionAtomically,
  saveActiveWorkoutToDb,
  saveCustomExercisesToDb,
  saveRestTimerToDb,
  saveRoutinesToDb,
  saveSessionsToDb,
  saveWorkoutsToDb,
  updateCompletedSessionAtomically,
} from '../db/repositories';
import type { CustomExercise, ExerciseFormData } from '../types/exercise';
import type { Routine, RoutineFormData } from '../types/routine';
import type { ActiveWorkoutSession, LoggedSet, SessionExercise, WorkoutSession } from '../types/session';
import type { Workout } from '../types/workout';
import { createExerciseId } from '../utils/exerciseStorage';
import { type RestTimerState, createInitialTimerState } from '../utils/restTimer';
import { createRoutineId, duplicateRoutineData } from '../utils/routineStorage';
import {
  createLoggedSetId,
  createSessionExerciseId,
  createSessionId,
  finalizeActiveWorkout,
} from '../utils/sessionStorage';
import { createUniqueId } from '../utils/storageHelpers';

export type UndoAction =
  | {
      kind: 'delete-workout';
      label: string;
      workout: Workout | null;
      session: WorkoutSession | null;
    }
  | {
      kind: 'delete-routine';
      label: string;
      routine: Routine;
    }
  | {
      kind: 'active-remove-set';
      label: string;
      activeWorkoutId: string;
      exerciseId: string;
      index: number;
      set: LoggedSet;
    }
  | {
      kind: 'active-remove-exercise';
      label: string;
      activeWorkoutId: string;
      index: number;
      exercise: SessionExercise;
    };

export interface UndoToastState {
  id: string;
  epoch: number;
  action: UndoAction;
}

export type AutosaveStatus = 'saved' | 'saving' | 'error';

export type PersistSlice =
  | 'workouts'
  | 'customExercises'
  | 'routines'
  | 'sessions'
  | 'activeWorkout'
  | 'restTimer';

export function useLiftLogStore(onHydrateTimer?: (timer: RestTimerState) => void) {
  const [hydrated, setHydrated] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [autosaveStatus, setAutosaveStatus] = useState<AutosaveStatus>('saved');
  const [persistError, setPersistError] = useState<string | null>(null);
  const [retryingSave, setRetryingSave] = useState(false);
  const [migrationReport, setMigrationReport] = useState<MigrationReport | null>(null);
  const [recoveryNotice, setRecoveryNotice] = useState<string | null>(null);
  const [undoToast, setUndoToast] = useState<UndoToastState | null>(null);

  const [workouts, setWorkoutsState] = useState<Workout[]>([]);
  const [customExercises, setCustomExercisesState] = useState<CustomExercise[]>([]);
  const [routines, setRoutinesState] = useState<Routine[]>([]);
  const [sessions, setSessionsState] = useState<WorkoutSession[]>([]);
  const [activeWorkout, setActiveWorkoutState] = useState<ActiveWorkoutSession | null>(null);

  // Refs keep synchronous canonical copies so StrictMode never triggers side effects inside updaters.
  const workoutsRef = useRef<Workout[]>([]);
  const customExercisesRef = useRef<CustomExercise[]>([]);
  const routinesRef = useRef<Routine[]>([]);
  const sessionsRef = useRef<WorkoutSession[]>([]);
  const activeWorkoutRef = useRef<ActiveWorkoutSession | null>(null);
  const restTimerRef = useRef<RestTimerState>(createInitialTimerState());

  const pendingWritesRef = useRef(0);
  const failedSlicesRef = useRef<Set<PersistSlice>>(new Set());
  const pendingCompletionRef = useRef<{
    epoch: number;
    session: WorkoutSession;
    linkedWorkoutId: string | null;
  } | null>(null);
  const mutationEpochRef = useRef(0);
  const finishingRef = useRef(false);
  const undoTimerRef = useRef<number | null>(null);
  const undoToastRef = useRef<UndoToastState | null>(null);
  const onHydrateTimerRef = useRef(onHydrateTimer);
  onHydrateTimerRef.current = onHydrateTimer;

  const refreshAutosaveStatus = useCallback(() => {
    if (failedSlicesRef.current.size > 0 || pendingCompletionRef.current !== null) {
      setAutosaveStatus('error');
    } else if (pendingWritesRef.current > 0) {
      setAutosaveStatus('saving');
    } else {
      setAutosaveStatus('saved');
      setPersistError(null);
    }
  }, []);

  const persistSliceTask = useCallback((slice: PersistSlice): Promise<void> => {
    switch (slice) {
      case 'workouts':
        return saveWorkoutsToDb(workoutsRef.current, db);
      case 'customExercises':
        return saveCustomExercisesToDb(customExercisesRef.current, db);
      case 'routines':
        return saveRoutinesToDb(routinesRef.current, db);
      case 'sessions':
        return saveSessionsToDb(sessionsRef.current, db);
      case 'activeWorkout':
        return saveActiveWorkoutToDb(activeWorkoutRef.current, db);
      case 'restTimer':
        return saveRestTimerToDb(restTimerRef.current, db);
    }
  }, []);

  const enqueuePersist = useCallback((slice: PersistSlice, task: () => Promise<void>) => {
    const capturedEpoch = mutationEpochRef.current;
    pendingWritesRef.current += 1;
    if (failedSlicesRef.current.size === 0) {
      setAutosaveStatus('saving');
    }

    void task()
      .then(() => {
        pendingWritesRef.current = Math.max(0, pendingWritesRef.current - 1);
        if (capturedEpoch === mutationEpochRef.current) {
          failedSlicesRef.current.delete(slice);
        }
        refreshAutosaveStatus();
      })
      .catch(() => {
        pendingWritesRef.current = Math.max(0, pendingWritesRef.current - 1);
        if (capturedEpoch === mutationEpochRef.current) {
          failedSlicesRef.current.add(slice);
          if (pendingCompletionRef.current === null) {
            setPersistError('Could not save your latest changes to local IndexedDB. Tap Retry to sync.');
          }
        }
        refreshAutosaveStatus();
      });
  }, [refreshAutosaveStatus]);

  const executeAtomicCompletion = useCallback(async (
    completedSession: WorkoutSession,
    linkedWorkoutId: string | null,
    capturedEpoch: number,
  ): Promise<WorkoutSession | null> => {
    if (finishingRef.current) return null;
    finishingRef.current = true;
    try {
      const result = await completeWorkoutAtomically({
        session: completedSession,
        linkedWorkoutId,
        fallbackTimer: restTimerRef.current,
        database: db,
      });

      if (capturedEpoch !== mutationEpochRef.current) {
        return null;
      }

      pendingCompletionRef.current = null;
      const nextSessions = [
        result.session,
        ...sessionsRef.current.filter((item) => item.id !== result.session.id),
      ];
      sessionsRef.current = nextSessions;
      workoutsRef.current = result.workouts;
      activeWorkoutRef.current = null;
      restTimerRef.current = result.clearedTimer;

      setSessionsState(nextSessions);
      setWorkoutsState(result.workouts);
      setActiveWorkoutState(null);
      onHydrateTimerRef.current?.(result.clearedTimer);
      setRecoveryNotice(null);

      failedSlicesRef.current.delete('sessions');
      failedSlicesRef.current.delete('workouts');
      failedSlicesRef.current.delete('activeWorkout');
      failedSlicesRef.current.delete('restTimer');
      refreshAutosaveStatus();

      return result.session;
    } catch {
      if (capturedEpoch === mutationEpochRef.current) {
        pendingCompletionRef.current = {
          epoch: capturedEpoch,
          session: completedSession,
          linkedWorkoutId,
        };
        setPersistError(
          'Could not complete workout: database write failed. Your active workout is still intact. Tap Retry or Save & finish again.',
        );
      }
      refreshAutosaveStatus();
      return null;
    } finally {
      finishingRef.current = false;
    }
  }, [refreshAutosaveStatus]);

  const retryPendingWrites = useCallback(async (): Promise<WorkoutSession | null> => {
    const slices = [...failedSlicesRef.current];
    const pendingCompletion = pendingCompletionRef.current;
    if (slices.length === 0 && !pendingCompletion) {
      refreshAutosaveStatus();
      return null;
    }

    setRetryingSave(true);
    const capturedEpoch = mutationEpochRef.current;
    let retriedSession: WorkoutSession | null = null;
    try {
      for (const slice of slices) {
        try {
          await persistSliceTask(slice);
          if (capturedEpoch === mutationEpochRef.current) {
            failedSlicesRef.current.delete(slice);
          }
        } catch {
          if (capturedEpoch === mutationEpochRef.current && pendingCompletionRef.current === null) {
            failedSlicesRef.current.add(slice);
            setPersistError('Retry failed: IndexedDB is still unable to save changes.');
          }
        }
      }

      if (
        pendingCompletion
        && capturedEpoch === mutationEpochRef.current
        && pendingCompletion.epoch === capturedEpoch
      ) {
        retriedSession = await executeAtomicCompletion(
          pendingCompletion.session,
          pendingCompletion.linkedWorkoutId,
          capturedEpoch,
        );
      }
    } finally {
      setRetryingSave(false);
      refreshAutosaveStatus();
    }
    return retriedSession;
  }, [executeAtomicCompletion, persistSliceTask, refreshAutosaveStatus]);

  useEffect(() => {
    let cancelled = false;
    void loadInitialAppData(db)
      .then((snapshot) => {
        if (cancelled) return;
        workoutsRef.current = snapshot.workouts;
        customExercisesRef.current = snapshot.customExercises;
        routinesRef.current = snapshot.routines;
        sessionsRef.current = snapshot.sessions;
        activeWorkoutRef.current = snapshot.activeWorkout;
        restTimerRef.current = snapshot.restTimer;

        setWorkoutsState(snapshot.workouts);
        setCustomExercisesState(snapshot.customExercises);
        setRoutinesState(snapshot.routines);
        setSessionsState(snapshot.sessions);
        setActiveWorkoutState(snapshot.activeWorkout);
        setMigrationReport(snapshot.migration);
        onHydrateTimerRef.current?.(snapshot.restTimer);

        if (snapshot.migration.storageUnavailable) {
          setRecoveryNotice(
            'Legacy LocalStorage could not be read on this startup; migration will retry automatically.',
          );
        } else if (snapshot.migration.ranNow && snapshot.migration.hadLegacyData) {
          const { migrated, skippedEntries } = snapshot.migration;
          const total =
            migrated.workouts
            + migrated.customExercises
            + migrated.routines
            + migrated.sessions
            + (migrated.activeWorkoutRestored ? 1 : 0);
          if (total > 0 || skippedEntries > 0) {
            setRecoveryNotice(
              `Migrated ${total} ${total === 1 ? 'record' : 'records'} from LocalStorage to IndexedDB${skippedEntries > 0 ? ` (${skippedEntries} invalid entries skipped)` : ''}.`,
            );
          }
        } else if (snapshot.activeWorkout) {
          setRecoveryNotice(`Recovered unfinished workout: "${snapshot.activeWorkout.routineName}".`);
        }

        setHydrated(true);
      })
      .catch(() => {
        if (cancelled) return;
        setLoadError('Could not open local IndexedDB database. Please ensure browser storage is enabled.');
        setHydrated(true);
      });

    return () => {
      cancelled = true;
      if (undoTimerRef.current !== null) {
        window.clearTimeout(undoTimerRef.current);
      }
    };
  }, []);

  const dismissUndo = useCallback(() => {
    if (undoTimerRef.current !== null) {
      window.clearTimeout(undoTimerRef.current);
      undoTimerRef.current = null;
    }
    undoToastRef.current = null;
    setUndoToast(null);
  }, []);

  const pushUndo = useCallback((action: UndoAction) => {
    if (undoTimerRef.current !== null) {
      window.clearTimeout(undoTimerRef.current);
    }
    const toast: UndoToastState = {
      id: createUniqueId('undo'),
      epoch: mutationEpochRef.current,
      action,
    };
    undoToastRef.current = toast;
    setUndoToast(toast);
    undoTimerRef.current = window.setTimeout(() => {
      undoTimerRef.current = null;
      undoToastRef.current = null;
      setUndoToast(null);
    }, 8000);
  }, []);

  const setWorkouts = useCallback((updater: Workout[] | ((current: Workout[]) => Workout[])) => {
    const next = typeof updater === 'function' ? updater(workoutsRef.current) : updater;
    workoutsRef.current = next;
    setWorkoutsState(next);
    enqueuePersist('workouts', () => saveWorkoutsToDb(next, db));
  }, [enqueuePersist]);

  const addExercise = useCallback((data: ExerciseFormData): CustomExercise => {
    const now = new Date().toISOString();
    const created: CustomExercise = {
      ...data,
      id: createExerciseId(),
      isCustom: true,
      createdAt: now,
      updatedAt: now,
    };
    const next = [...customExercisesRef.current, created];
    customExercisesRef.current = next;
    setCustomExercisesState(next);
    enqueuePersist('customExercises', () => saveCustomExercisesToDb(next, db));
    return created;
  }, [enqueuePersist]);

  const updateExercise = useCallback((id: string, data: ExerciseFormData) => {
    const next = customExercisesRef.current.map((exercise) =>
      exercise.id === id
        ? { ...exercise, ...data, updatedAt: new Date().toISOString() }
        : exercise,
    );
    customExercisesRef.current = next;
    setCustomExercisesState(next);
    enqueuePersist('customExercises', () => saveCustomExercisesToDb(next, db));
  }, [enqueuePersist]);

  const deleteExercise = useCallback((id: string) => {
    const next = customExercisesRef.current.filter((exercise) => exercise.id !== id);
    customExercisesRef.current = next;
    setCustomExercisesState(next);
    enqueuePersist('customExercises', () => saveCustomExercisesToDb(next, db));
  }, [enqueuePersist]);

  const addRoutine = useCallback((data: RoutineFormData): Routine => {
    const now = new Date().toISOString();
    const created: Routine = {
      ...data,
      id: createRoutineId(),
      createdAt: now,
      updatedAt: now,
    };
    const next = [...routinesRef.current, created];
    routinesRef.current = next;
    setRoutinesState(next);
    enqueuePersist('routines', () => saveRoutinesToDb(next, db));
    return created;
  }, [enqueuePersist]);

  const updateRoutine = useCallback((id: string, data: RoutineFormData) => {
    const next = routinesRef.current.map((routine) =>
      routine.id === id
        ? { ...routine, ...data, updatedAt: new Date().toISOString() }
        : routine,
    );
    routinesRef.current = next;
    setRoutinesState(next);
    enqueuePersist('routines', () => saveRoutinesToDb(next, db));
  }, [enqueuePersist]);

  const deleteRoutine = useCallback((id: string) => {
    const removed = routinesRef.current.find((routine) => routine.id === id);
    const next = routinesRef.current.filter((routine) => routine.id !== id);
    routinesRef.current = next;
    setRoutinesState(next);
    enqueuePersist('routines', () => saveRoutinesToDb(next, db));
    if (removed) {
      pushUndo({
        kind: 'delete-routine',
        label: `Deleted routine "${removed.name}"`,
        routine: removed,
      });
    }
  }, [enqueuePersist, pushUndo]);

  const duplicateRoutine = useCallback((id: string): Routine | null => {
    const source = routinesRef.current.find((routine) => routine.id === id);
    if (!source) return null;
    const duplicated = duplicateRoutineData(source, routinesRef.current);
    const next = [...routinesRef.current, duplicated];
    routinesRef.current = next;
    setRoutinesState(next);
    enqueuePersist('routines', () => saveRoutinesToDb(next, db));
    return duplicated;
  }, [enqueuePersist]);

  const setActiveWorkout = useCallback(
    (updater: ActiveWorkoutSession | null | ((current: ActiveWorkoutSession | null) => ActiveWorkoutSession | null)) => {
      const next = typeof updater === 'function' ? updater(activeWorkoutRef.current) : updater;
      activeWorkoutRef.current = next;
      setActiveWorkoutState(next);
      enqueuePersist('activeWorkout', () => saveActiveWorkoutToDb(next, db));
    },
    [enqueuePersist],
  );

  const discardActiveWorkout = useCallback(() => {
    activeWorkoutRef.current = null;
    pendingCompletionRef.current = null;
    setActiveWorkoutState(null);
    setRecoveryNotice(null);
    refreshAutosaveStatus();
    enqueuePersist('activeWorkout', () => saveActiveWorkoutToDb(null, db));
  }, [enqueuePersist, refreshAutosaveStatus]);

  const persistRestTimer = useCallback((timer: RestTimerState) => {
    restTimerRef.current = timer;
    enqueuePersist('restTimer', () => saveRestTimerToDb(timer, db));
  }, [enqueuePersist]);

  const finishActiveWorkout = useCallback(async (notes: string): Promise<WorkoutSession | null> => {
    const current = activeWorkoutRef.current;
    if (!current || finishingRef.current) return null;

    const capturedEpoch = mutationEpochRef.current;
    const completed = finalizeActiveWorkout({ ...current, notes });
    return executeAtomicCompletion(completed, current.linkedWorkoutId ?? null, capturedEpoch);
  }, [executeAtomicCompletion]);

  const exportBackup = useCallback((): Promise<LiftLogBackup> => {
    return createBackupPayload(db);
  }, []);

  const restoreBackup = useCallback(async (backup: LiftLogBackup, mode: RestoreMode): Promise<RestoreResult> => {
    dismissUndo();
    const result = await restoreBackupToDb(backup, mode, db);
    mutationEpochRef.current += 1;
    failedSlicesRef.current.clear();
    pendingCompletionRef.current = null;
    dismissUndo();

    workoutsRef.current = result.snapshot.workouts;
    customExercisesRef.current = result.snapshot.customExercises;
    routinesRef.current = result.snapshot.routines;
    sessionsRef.current = result.snapshot.sessions;
    activeWorkoutRef.current = result.snapshot.activeWorkout;
    restTimerRef.current = result.snapshot.restTimer ?? createInitialTimerState();

    setWorkoutsState(result.snapshot.workouts);
    setCustomExercisesState(result.snapshot.customExercises);
    setRoutinesState(result.snapshot.routines);
    setSessionsState(result.snapshot.sessions);
    setActiveWorkoutState(result.snapshot.activeWorkout);
    onHydrateTimerRef.current?.(restTimerRef.current);

    if (mode === 'replace' || !result.snapshot.activeWorkout) {
      setRecoveryNotice(null);
    }

    setPersistError(null);
    setAutosaveStatus('saved');
    return result;
  }, [dismissUndo]);

  const rerunMigration = useCallback(async (): Promise<MigrationReport> => {
    dismissUndo();
    const report = await migrateLocalStorageToIndexedDb(db, { force: true });
    const latest = await runDbTask(db, () => readAllFromDatabase(db));
    mutationEpochRef.current += 1;
    failedSlicesRef.current.clear();
    pendingCompletionRef.current = null;
    dismissUndo();

    workoutsRef.current = latest.workouts;
    customExercisesRef.current = latest.customExercises;
    routinesRef.current = latest.routines;
    sessionsRef.current = latest.sessions;
    activeWorkoutRef.current = latest.activeWorkout;
    restTimerRef.current = latest.restTimer;

    setWorkoutsState(latest.workouts);
    setCustomExercisesState(latest.customExercises);
    setRoutinesState(latest.routines);
    setSessionsState(latest.sessions);
    setActiveWorkoutState(latest.activeWorkout);
    onHydrateTimerRef.current?.(latest.restTimer);
    setMigrationReport(report);
    setPersistError(null);
    setAutosaveStatus('saved');
    return report;
  }, [dismissUndo]);

  const createWorkoutRecordId = useCallback(() => createUniqueId('workout'), []);

  const deleteWorkoutRecord = useCallback(async (workoutId: string) => {
    const targetWorkout = workoutsRef.current.find((w) => w.id === workoutId) ?? null;
    if (!targetWorkout) return;
    const targetSession = targetWorkout.sessionId
      ? sessionsRef.current.find((s) => s.id === targetWorkout.sessionId) ?? null
      : null;

    const nextWorkouts = workoutsRef.current.filter((w) => w.id !== workoutId);
    const nextSessions = targetSession
      ? sessionsRef.current.filter((s) => s.id !== targetSession.id)
      : sessionsRef.current;

    workoutsRef.current = nextWorkouts;
    sessionsRef.current = nextSessions;
    setWorkoutsState(nextWorkouts);
    setSessionsState(nextSessions);

    const workoutLabel = targetWorkout.type === 'Custom'
      ? targetWorkout.customName || 'Custom workout'
      : targetWorkout.type;
    pushUndo({
      kind: 'delete-workout',
      label: `Deleted "${workoutLabel}"`,
      workout: targetWorkout,
      session: targetSession,
    });

    try {
      await deleteWorkoutAndSessionAtomically({
        workoutId,
        sessionId: targetSession?.id,
        database: db,
      });
      failedSlicesRef.current.delete('workouts');
      if (targetSession) failedSlicesRef.current.delete('sessions');
      refreshAutosaveStatus();
    } catch {
      failedSlicesRef.current.add('workouts');
      if (targetSession) failedSlicesRef.current.add('sessions');
      setPersistError('Could not delete workout from IndexedDB. Tap Retry to sync.');
      refreshAutosaveStatus();
    }
  }, [pushUndo, refreshAutosaveStatus]);

  const deleteCompletedSession = useCallback(async (sessionId: string) => {
    const targetSession = sessionsRef.current.find((s) => s.id === sessionId) ?? null;
    const targetWorkout = workoutsRef.current.find((w) => w.sessionId === sessionId) ?? null;
    if (!targetSession && !targetWorkout) return;

    const nextSessions = sessionsRef.current.filter((s) => s.id !== sessionId);
    const nextWorkouts = workoutsRef.current.filter((w) => w.sessionId !== sessionId);
    sessionsRef.current = nextSessions;
    workoutsRef.current = nextWorkouts;
    setSessionsState(nextSessions);
    setWorkoutsState(nextWorkouts);

    pushUndo({
      kind: 'delete-workout',
      label: `Deleted "${targetSession?.routineName ?? targetWorkout?.customName ?? 'workout'}"`,
      workout: targetWorkout,
      session: targetSession,
    });

    try {
      await deleteWorkoutAndSessionAtomically({
        workoutId: targetWorkout?.id,
        sessionId,
        database: db,
      });
      failedSlicesRef.current.delete('sessions');
      failedSlicesRef.current.delete('workouts');
      refreshAutosaveStatus();
    } catch {
      failedSlicesRef.current.add('sessions');
      failedSlicesRef.current.add('workouts');
      setPersistError('Could not delete workout session from IndexedDB. Tap Retry to sync.');
      refreshAutosaveStatus();
    }
  }, [pushUndo, refreshAutosaveStatus]);

  const updateCompletedSession = useCallback(async (updated: WorkoutSession): Promise<WorkoutSession | null> => {
    try {
      const result = await updateCompletedSessionAtomically(updated, db);
      const nextSessions = sessionsRef.current
        .map((s) => (s.id === result.session.id ? result.session : s))
        .sort((a, b) => b.completedAt.localeCompare(a.completedAt));
      sessionsRef.current = nextSessions;
      workoutsRef.current = result.workouts;
      setSessionsState(nextSessions);
      setWorkoutsState(result.workouts);
      failedSlicesRef.current.delete('sessions');
      failedSlicesRef.current.delete('workouts');
      refreshAutosaveStatus();
      return result.session;
    } catch {
      failedSlicesRef.current.add('sessions');
      failedSlicesRef.current.add('workouts');
      setPersistError('Could not update historical workout in IndexedDB. Tap Retry to sync.');
      refreshAutosaveStatus();
      return null;
    }
  }, [refreshAutosaveStatus]);

  const duplicateWorkoutRecord = useCallback(async (
    params: { workout?: Workout | null; session?: WorkoutSession | null; targetDate: string; status?: 'completed' | 'planned' },
  ): Promise<{ workout: Workout; session: WorkoutSession | null }> => {
    const nowIso = new Date().toISOString();
    const { workout, session, targetDate } = params;
    const targetStatus = params.status ?? (session ? 'completed' : (workout?.status ?? 'planned'));

    let clonedSession: WorkoutSession | null = null;
    if (session && targetStatus === 'completed') {
      clonedSession = {
        ...session,
        id: createSessionId(),
        date: targetDate,
        startedAt: nowIso,
        completedAt: nowIso,
        exercises: session.exercises.map((ex) => ({
          ...ex,
          id: createSessionExerciseId(),
          sets: ex.sets.map((s) => ({
            ...s,
            id: createLoggedSetId(),
          })),
        })),
      };
    }

    const baseType = workout?.type
      ?? session?.workoutType
      ?? 'Custom';
    const baseCustomName = baseType === 'Custom'
      ? (workout?.customName ?? session?.routineName ?? 'Custom workout')
      : null;

    const clonedWorkout: Workout = {
      id: createWorkoutRecordId(),
      date: targetDate,
      type: baseType,
      customName: baseCustomName,
      status: targetStatus,
      notes: workout?.notes ?? session?.notes ?? '',
      createdAt: nowIso,
      updatedAt: nowIso,
      sessionId: clonedSession ? clonedSession.id : undefined,
      routineId: workout?.routineId ?? session?.routineId,
      durationSeconds: clonedSession ? clonedSession.durationSeconds : workout?.durationSeconds,
      exerciseCount: clonedSession
        ? clonedSession.exercises.filter((ex) => !ex.skipped && ex.sets.some((s) => s.completed)).length
        : workout?.exerciseCount,
      completedSetCount: clonedSession
        ? clonedSession.exercises.reduce((sum, ex) => sum + (ex.skipped ? 0 : ex.sets.filter((s) => s.completed).length), 0)
        : workout?.completedSetCount,
    };

    const nextWorkouts = [...workoutsRef.current, clonedWorkout];
    workoutsRef.current = nextWorkouts;
    setWorkoutsState(nextWorkouts);

    if (clonedSession) {
      const nextSessions = [clonedSession, ...sessionsRef.current];
      sessionsRef.current = nextSessions;
      setSessionsState(nextSessions);
    }

    try {
      await restoreWorkoutAndSessionAtomically({
        workout: clonedWorkout,
        session: clonedSession,
        database: db,
      });
      failedSlicesRef.current.delete('workouts');
      if (clonedSession) failedSlicesRef.current.delete('sessions');
      refreshAutosaveStatus();
    } catch {
      failedSlicesRef.current.add('workouts');
      if (clonedSession) failedSlicesRef.current.add('sessions');
      setPersistError('Could not save duplicated workout to IndexedDB. Tap Retry to sync.');
      refreshAutosaveStatus();
    }

    return { workout: clonedWorkout, session: clonedSession };
  }, [createWorkoutRecordId, refreshAutosaveStatus]);

  const performUndo = useCallback(async () => {
    const currentToast = undoToastRef.current ?? undoToast;
    if (!currentToast) return;
    if (currentToast.epoch !== mutationEpochRef.current) {
      dismissUndo();
      return;
    }
    const { action, epoch: capturedEpoch } = currentToast;
    dismissUndo();

    if (action.kind === 'delete-workout') {
      const restoredWorkouts = action.workout && !workoutsRef.current.some((w) => w.id === action.workout?.id)
        ? [...workoutsRef.current, action.workout].sort((a, b) => a.createdAt.localeCompare(b.createdAt))
        : workoutsRef.current;
      const restoredSessions = action.session && !sessionsRef.current.some((s) => s.id === action.session?.id)
        ? [action.session, ...sessionsRef.current].sort((a, b) => b.completedAt.localeCompare(a.completedAt))
        : sessionsRef.current;

      workoutsRef.current = restoredWorkouts;
      sessionsRef.current = restoredSessions;
      setWorkoutsState(restoredWorkouts);
      setSessionsState(restoredSessions);

      try {
        await restoreWorkoutAndSessionAtomically({
          workout: action.workout,
          session: action.session,
          database: db,
        });
        if (capturedEpoch !== mutationEpochRef.current) return;
        failedSlicesRef.current.delete('workouts');
        if (action.session) failedSlicesRef.current.delete('sessions');
        refreshAutosaveStatus();
      } catch {
        if (capturedEpoch !== mutationEpochRef.current) return;
        failedSlicesRef.current.add('workouts');
        if (action.session) failedSlicesRef.current.add('sessions');
        if (pendingCompletionRef.current === null) {
          setPersistError('Could not restore deleted workout to IndexedDB. Tap Retry to sync.');
        }
        refreshAutosaveStatus();
      }
      return;
    }

    if (action.kind === 'delete-routine') {
      if (!routinesRef.current.some((r) => r.id === action.routine.id)) {
        const next = [...routinesRef.current, action.routine].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
        routinesRef.current = next;
        setRoutinesState(next);
        enqueuePersist('routines', () => saveRoutinesToDb(next, db));
      }
      return;
    }

    if (action.kind === 'active-remove-set') {
      const current = activeWorkoutRef.current;
      if (!current || current.id !== action.activeWorkoutId) return;
      const next: ActiveWorkoutSession = {
        ...current,
        exercises: current.exercises.map((ex) => {
          if (ex.id !== action.exerciseId) return ex;
          if (ex.sets.some((s) => s.id === action.set.id)) return ex;
          const idx = Math.max(0, Math.min(action.index, ex.sets.length));
          const sets = [...ex.sets.slice(0, idx), action.set, ...ex.sets.slice(idx)];
          return { ...ex, sets };
        }),
      };
      activeWorkoutRef.current = next;
      setActiveWorkoutState(next);
      enqueuePersist('activeWorkout', () => saveActiveWorkoutToDb(next, db));
      return;
    }

    if (action.kind === 'active-remove-exercise') {
      const current = activeWorkoutRef.current;
      if (!current || current.id !== action.activeWorkoutId) return;
      if (current.exercises.some((ex) => ex.id === action.exercise.id)) return;
      const idx = Math.max(0, Math.min(action.index, current.exercises.length));
      const exercises = [...current.exercises.slice(0, idx), action.exercise, ...current.exercises.slice(idx)];
      const next: ActiveWorkoutSession = {
        ...current,
        exercises,
        currentExerciseIndex: idx,
      };
      activeWorkoutRef.current = next;
      setActiveWorkoutState(next);
      enqueuePersist('activeWorkout', () => saveActiveWorkoutToDb(next, db));
    }
  }, [dismissUndo, enqueuePersist, refreshAutosaveStatus, undoToast]);

  return {
    hydrated,
    loadError,
    autosaveStatus,
    persistError,
    retryingSave,
    retryPendingWrites,
    migrationReport,
    recoveryNotice,
    dismissRecoveryNotice: () => setRecoveryNotice(null),
    undoToast,
    pushUndo,
    performUndo,
    dismissUndo,
    workouts,
    setWorkouts,
    createWorkoutRecordId,
    deleteWorkoutRecord,
    duplicateWorkoutRecord,
    customExercises,
    addExercise,
    updateExercise,
    deleteExercise,
    routines,
    addRoutine,
    updateRoutine,
    deleteRoutine,
    duplicateRoutine,
    sessions,
    deleteCompletedSession,
    updateCompletedSession,
    activeWorkout,
    setActiveWorkout,
    finishActiveWorkout,
    discardActiveWorkout,
    persistRestTimer,
    exportBackup,
    restoreBackup,
    rerunMigration,
  };
}
