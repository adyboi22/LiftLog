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
  loadInitialAppData,
  readAllFromDatabase,
  saveActiveWorkoutToDb,
  saveCustomExercisesToDb,
  saveRestTimerToDb,
  saveRoutinesToDb,
  saveSessionsToDb,
  saveWorkoutsToDb,
} from '../db/repositories';
import type { CustomExercise, ExerciseFormData } from '../types/exercise';
import type { Routine, RoutineFormData } from '../types/routine';
import type { ActiveWorkoutSession, WorkoutSession } from '../types/session';
import type { Workout } from '../types/workout';
import { createExerciseId } from '../utils/exerciseStorage';
import { type RestTimerState, createInitialTimerState } from '../utils/restTimer';
import { createRoutineId, duplicateRoutineData } from '../utils/routineStorage';
import { finalizeActiveWorkout } from '../utils/sessionStorage';
import { createUniqueId } from '../utils/storageHelpers';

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
  const mutationEpochRef = useRef(0);
  const finishingRef = useRef(false);
  const onHydrateTimerRef = useRef(onHydrateTimer);
  onHydrateTimerRef.current = onHydrateTimer;

  const refreshAutosaveStatus = useCallback(() => {
    if (failedSlicesRef.current.size > 0) {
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
          setPersistError('Could not save your latest changes to local IndexedDB. Tap Retry to sync.');
        }
        refreshAutosaveStatus();
      });
  }, [refreshAutosaveStatus]);

  const retryPendingWrites = useCallback(async () => {
    const slices = [...failedSlicesRef.current];
    if (slices.length === 0) {
      refreshAutosaveStatus();
      return;
    }

    setRetryingSave(true);
    const capturedEpoch = mutationEpochRef.current;
    try {
      for (const slice of slices) {
        try {
          await persistSliceTask(slice);
          if (capturedEpoch === mutationEpochRef.current) {
            failedSlicesRef.current.delete(slice);
          }
        } catch {
          if (capturedEpoch === mutationEpochRef.current) {
            failedSlicesRef.current.add(slice);
            setPersistError('Retry failed: IndexedDB is still unable to save changes.');
          }
        }
      }
    } finally {
      setRetryingSave(false);
      refreshAutosaveStatus();
    }
  }, [persistSliceTask, refreshAutosaveStatus]);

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
    };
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
    const next = routinesRef.current.filter((routine) => routine.id !== id);
    routinesRef.current = next;
    setRoutinesState(next);
    enqueuePersist('routines', () => saveRoutinesToDb(next, db));
  }, [enqueuePersist]);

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
    setActiveWorkoutState(null);
    setRecoveryNotice(null);
    enqueuePersist('activeWorkout', () => saveActiveWorkoutToDb(null, db));
  }, [enqueuePersist]);

  const persistRestTimer = useCallback((timer: RestTimerState) => {
    restTimerRef.current = timer;
    enqueuePersist('restTimer', () => saveRestTimerToDb(timer, db));
  }, [enqueuePersist]);

  const finishActiveWorkout = useCallback(async (notes: string): Promise<WorkoutSession | null> => {
    const current = activeWorkoutRef.current;
    if (!current || finishingRef.current) return null;

    finishingRef.current = true;
    try {
      const completed = finalizeActiveWorkout({ ...current, notes });
      const result = await completeWorkoutAtomically({
        session: completed,
        linkedWorkoutId: current.linkedWorkoutId,
        fallbackTimer: restTimerRef.current,
        database: db,
      });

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
      failedSlicesRef.current.add('sessions');
      setPersistError('Could not complete workout: database write failed. Your active workout is still intact.');
      refreshAutosaveStatus();
      return null;
    } finally {
      finishingRef.current = false;
    }
  }, [refreshAutosaveStatus]);

  const exportBackup = useCallback((): Promise<LiftLogBackup> => {
    return createBackupPayload(db);
  }, []);

  const restoreBackup = useCallback(async (backup: LiftLogBackup, mode: RestoreMode): Promise<RestoreResult> => {
    const result = await restoreBackupToDb(backup, mode, db);
    mutationEpochRef.current += 1;
    failedSlicesRef.current.clear();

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
  }, []);

  const rerunMigration = useCallback(async (): Promise<MigrationReport> => {
    const report = await migrateLocalStorageToIndexedDb(db, { force: true });
    const latest = await runDbTask(db, () => readAllFromDatabase(db));
    mutationEpochRef.current += 1;
    failedSlicesRef.current.clear();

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
  }, []);

  const createWorkoutRecordId = useCallback(() => createUniqueId('workout'), []);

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
    workouts,
    setWorkouts,
    createWorkoutRecordId,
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
