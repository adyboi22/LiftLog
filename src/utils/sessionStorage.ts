import { isEquipment, isMuscleGroup, type Exercise } from '../types/exercise';
import type { Routine } from '../types/routine';
import type {
  ActiveWorkoutSession,
  LoggedSet,
  PendingRestRecord,
  PreviousPerformance,
  SessionExercise,
  SetType,
  WorkoutSession,
} from '../types/session';
import type { Workout, WorkoutType } from '../types/workout';
import { toDateKey } from './date';
import {
  backupRawOnce,
  clampPositiveInt,
  createUniqueId,
  isRecord,
  loadArrayWithSanitizer,
  saveJson,
  validDateKey,
  validIsoDate,
  validOptionalWeight,
} from './storageHelpers';

export const SESSIONS_KEY = 'liftlog_sessions';
export const SESSIONS_BACKUP_KEY = 'liftlog_sessions_backup';
export const ACTIVE_WORKOUT_KEY = 'liftlog_active_workout';

export function createSessionId(): string {
  return createUniqueId('session');
}

export function createLoggedSetId(): string {
  return createUniqueId('set');
}

export function createSessionExerciseId(): string {
  return createUniqueId('se');
}

function isWorkoutType(value: unknown): value is WorkoutType {
  return value === 'Push' || value === 'Pull' || value === 'Legs' || value === 'Custom';
}

export function inferWorkoutType(name: string, explicit?: WorkoutType): WorkoutType {
  if (explicit) return explicit;
  const normalized = name.trim().toLowerCase();
  if (normalized === 'push') return 'Push';
  if (normalized === 'pull') return 'Pull';
  if (normalized === 'legs') return 'Legs';
  return 'Custom';
}

function sanitizeSetType(value: unknown): SetType {
  return value === 'warmup' ? 'warmup' : 'normal';
}

function sanitizeRestDuration(value: unknown): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return undefined;
  return Math.round(value);
}

function sanitizeLoggedSet(raw: unknown): LoggedSet | null {
  if (!isRecord(raw)) return null;
  const reps = raw.reps === null || raw.reps === undefined || raw.reps === ''
    ? null
    : clampPositiveInt(raw.reps, 0, 0, 999);
  const restStartedAt = typeof raw.restStartedAt === 'string' && !Number.isNaN(Date.parse(raw.restStartedAt))
    ? raw.restStartedAt
    : undefined;
  const restEndedAt = typeof raw.restEndedAt === 'string' && !Number.isNaN(Date.parse(raw.restEndedAt))
    ? raw.restEndedAt
    : undefined;
  let restDurationSeconds = sanitizeRestDuration(raw.restDurationSeconds);
  if (restDurationSeconds === undefined && restStartedAt && restEndedAt) {
    restDurationSeconds = Math.max(0, Math.round((Date.parse(restEndedAt) - Date.parse(restStartedAt)) / 1000));
  }

  return {
    id: typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : createLoggedSetId(),
    type: sanitizeSetType(raw.type),
    weight: validOptionalWeight(raw.weight),
    reps,
    completed: Boolean(raw.completed),
    completedAt: typeof raw.completedAt === 'string' && !Number.isNaN(Date.parse(raw.completedAt))
      ? raw.completedAt
      : undefined,
    restStartedAt,
    restEndedAt,
    restDurationSeconds,
  };
}

function sanitizeSessionExercise(raw: unknown): SessionExercise | null {
  if (!isRecord(raw)) return null;
  const exerciseId = typeof raw.exerciseId === 'string' ? raw.exerciseId.trim() : '';
  const nameSnapshot = typeof raw.nameSnapshot === 'string' ? raw.nameSnapshot.trim() : '';
  if (!exerciseId || !nameSnapshot) return null;

  const sets: LoggedSet[] = [];
  if (Array.isArray(raw.sets)) {
    const seen = new Set<string>();
    for (const item of raw.sets) {
      const clean = sanitizeLoggedSet(item);
      if (!clean) continue;
      if (seen.has(clean.id)) clean.id = createLoggedSetId();
      seen.add(clean.id);
      sets.push(clean);
    }
  }

  let substitutedFrom: SessionExercise['substitutedFrom'];
  if (isRecord(raw.substitutedFrom)
    && typeof raw.substitutedFrom.exerciseId === 'string'
    && typeof raw.substitutedFrom.nameSnapshot === 'string') {
    substitutedFrom = {
      exerciseId: raw.substitutedFrom.exerciseId,
      nameSnapshot: raw.substitutedFrom.nameSnapshot,
    };
  }

  return {
    id: typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : createSessionExerciseId(),
    exerciseId,
    nameSnapshot: nameSnapshot.slice(0, 80),
    muscleGroupSnapshot: isMuscleGroup(raw.muscleGroupSnapshot) ? raw.muscleGroupSnapshot : undefined,
    equipmentSnapshot: isEquipment(raw.equipmentSnapshot) ? raw.equipmentSnapshot : undefined,
    targetSets: clampPositiveInt(raw.targetSets, Math.max(1, sets.length), 1, 30),
    targetReps: clampPositiveInt(raw.targetReps, 10, 1, 999),
    targetWeight: validOptionalWeight(raw.targetWeight),
    skipped: Boolean(raw.skipped),
    notes: typeof raw.notes === 'string' ? raw.notes.slice(0, 500) : '',
    substitutedFrom,
    sets,
  };
}

function sanitizeExerciseList(rawList: unknown): SessionExercise[] {
  if (!Array.isArray(rawList)) return [];
  const seen = new Set<string>();
  const exercises: SessionExercise[] = [];
  for (const item of rawList) {
    const clean = sanitizeSessionExercise(item);
    if (!clean) continue;
    if (seen.has(clean.id)) clean.id = createSessionExerciseId();
    seen.add(clean.id);
    exercises.push(clean);
  }
  return exercises;
}

function sanitizePendingRest(raw: unknown): PendingRestRecord | null {
  if (!isRecord(raw)) return null;
  if (typeof raw.exerciseId !== 'string' || typeof raw.setId !== 'string') return null;
  if (typeof raw.startedAt !== 'string' || Number.isNaN(Date.parse(raw.startedAt))) return null;
  return {
    exerciseId: raw.exerciseId,
    setId: raw.setId,
    startedAt: raw.startedAt,
  };
}

export function sanitizeCompletedSession(raw: unknown, now: string): WorkoutSession | null {
  if (!isRecord(raw)) return null;
  const routineName = typeof raw.routineName === 'string' ? raw.routineName.trim() : '';
  if (!routineName) return null;

  const startedAt = validIsoDate(raw.startedAt, now);
  const completedAt = validIsoDate(raw.completedAt, startedAt);
  const durationSeconds = typeof raw.durationSeconds === 'number' && Number.isFinite(raw.durationSeconds) && raw.durationSeconds >= 0
    ? Math.round(raw.durationSeconds)
    : Math.max(0, Math.round((Date.parse(completedAt) - Date.parse(startedAt)) / 1000));

  return {
    id: typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : createSessionId(),
    routineId: typeof raw.routineId === 'string' && raw.routineId.trim() ? raw.routineId.trim() : null,
    routineName,
    workoutType: isWorkoutType(raw.workoutType) ? raw.workoutType : inferWorkoutType(routineName),
    date: validDateKey(raw.date, toDateKey(new Date(completedAt))),
    startedAt,
    completedAt,
    durationSeconds,
    exercises: sanitizeExerciseList(raw.exercises),
    notes: typeof raw.notes === 'string' ? raw.notes.trim().slice(0, 500) : '',
  };
}

export function loadSessions(): WorkoutSession[] {
  return loadArrayWithSanitizer(SESSIONS_KEY, SESSIONS_BACKUP_KEY, 'session', sanitizeCompletedSession);
}

export function saveSessions(sessions: WorkoutSession[]): boolean {
  return saveJson(SESSIONS_KEY, sessions);
}

export function sanitizeActiveWorkout(raw: unknown): ActiveWorkoutSession | null {
  if (!isRecord(raw)) return null;

  const routineName = typeof raw.routineName === 'string' ? raw.routineName.trim() : '';
  const exercises = sanitizeExerciseList(raw.exercises);
  if (!routineName || exercises.length === 0) return null;

  const now = new Date().toISOString();
  const startedAt = validIsoDate(raw.startedAt, now);
  const rawIndex = typeof raw.currentExerciseIndex === 'number' && Number.isFinite(raw.currentExerciseIndex)
    ? Math.floor(raw.currentExerciseIndex)
    : 0;
  const currentExerciseIndex = Math.max(0, Math.min(exercises.length - 1, rawIndex));

  return {
    id: typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : createSessionId(),
    routineId: typeof raw.routineId === 'string' && raw.routineId.trim() ? raw.routineId.trim() : null,
    routineName,
    workoutType: isWorkoutType(raw.workoutType) ? raw.workoutType : inferWorkoutType(routineName),
    date: validDateKey(raw.date, toDateKey(new Date(startedAt))),
    startedAt,
    currentExerciseIndex,
    exercises,
    notes: typeof raw.notes === 'string' ? raw.notes.slice(0, 500) : '',
    linkedWorkoutId: typeof raw.linkedWorkoutId === 'string' ? raw.linkedWorkoutId : null,
    pendingRest: sanitizePendingRest(raw.pendingRest),
  };
}

export function loadActiveWorkout(): ActiveWorkoutSession | null {
  let raw: string | null;
  try {
    raw = localStorage.getItem(ACTIVE_WORKOUT_KEY);
  } catch {
    return null;
  }
  if (!raw) return null;

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    backupRawOnce(`${ACTIVE_WORKOUT_KEY}_backup`, raw);
    return null;
  }
  return sanitizeActiveWorkout(parsed);
}

export function saveActiveWorkout(active: ActiveWorkoutSession | null): boolean {
  if (!active) {
    return clearActiveWorkout();
  }
  return saveJson(ACTIVE_WORKOUT_KEY, active);
}

export function clearActiveWorkout(): boolean {
  try {
    localStorage.removeItem(ACTIVE_WORKOUT_KEY);
    return true;
  } catch {
    return false;
  }
}

export function createSessionExerciseFromLibrary(exercise: Exercise): SessionExercise {
  const defaultSets = 3;
  const defaultReps = 10;
  return {
    id: createSessionExerciseId(),
    exerciseId: exercise.id,
    nameSnapshot: exercise.name,
    muscleGroupSnapshot: exercise.muscleGroup,
    equipmentSnapshot: exercise.equipment,
    targetSets: defaultSets,
    targetReps: defaultReps,
    targetWeight: null,
    skipped: false,
    notes: '',
    sets: Array.from({ length: defaultSets }, () => ({
      id: createLoggedSetId(),
      type: 'normal',
      weight: null,
      reps: defaultReps,
      completed: false,
    })),
  };
}

export function createActiveWorkoutFromRoutine(
  routine: Routine,
  options?: { linkedWorkoutId?: string | null; workoutType?: WorkoutType },
): ActiveWorkoutSession {
  const now = new Date();
  return {
    id: createSessionId(),
    routineId: routine.id,
    routineName: routine.name,
    workoutType: inferWorkoutType(routine.name, options?.workoutType),
    date: toDateKey(now),
    startedAt: now.toISOString(),
    currentExerciseIndex: 0,
    notes: routine.notes,
    linkedWorkoutId: options?.linkedWorkoutId ?? null,
    pendingRest: null,
    exercises: routine.exercises.map((item) => ({
      id: createSessionExerciseId(),
      exerciseId: item.exerciseId,
      nameSnapshot: item.nameSnapshot,
      muscleGroupSnapshot: item.muscleGroupSnapshot,
      equipmentSnapshot: item.equipmentSnapshot,
      targetSets: item.targetSets,
      targetReps: item.targetReps,
      targetWeight: item.targetWeight,
      skipped: false,
      notes: '',
      sets: Array.from({ length: item.targetSets }, () => ({
        id: createLoggedSetId(),
        type: 'normal',
        weight: item.targetWeight,
        reps: item.targetReps,
        completed: false,
      })),
    })),
  };
}

/**
 * Starts a fresh active workout by deep-copying a previous completed session's
 * exercises, set types, weights, and reps. Never modifies the historical session.
 */
export function createActiveWorkoutFromSession(
  previous: WorkoutSession,
  options?: { linkedWorkoutId?: string | null; workoutType?: WorkoutType },
): ActiveWorkoutSession {
  const now = new Date();
  return {
    id: createSessionId(),
    routineId: previous.routineId,
    routineName: previous.routineName,
    workoutType: options?.workoutType ?? previous.workoutType ?? inferWorkoutType(previous.routineName),
    date: toDateKey(now),
    startedAt: now.toISOString(),
    currentExerciseIndex: 0,
    notes: '',
    linkedWorkoutId: options?.linkedWorkoutId ?? null,
    pendingRest: null,
    exercises: previous.exercises.map((ex) => {
      const copiedSets: LoggedSet[] = ex.sets.length > 0
        ? ex.sets.map((s) => ({
            id: createLoggedSetId(),
            type: s.type,
            weight: s.weight,
            reps: s.reps,
            completed: false,
          }))
        : Array.from({ length: Math.max(1, ex.targetSets) }, () => ({
            id: createLoggedSetId(),
            type: 'normal' as SetType,
            weight: ex.targetWeight,
            reps: ex.targetReps,
            completed: false,
          }));

      return {
        id: createSessionExerciseId(),
        exerciseId: ex.exerciseId,
        nameSnapshot: ex.nameSnapshot,
        muscleGroupSnapshot: ex.muscleGroupSnapshot,
        equipmentSnapshot: ex.equipmentSnapshot,
        targetSets: copiedSets.length,
        targetReps: ex.targetReps,
        targetWeight: ex.targetWeight,
        skipped: false,
        notes: '',
        sets: copiedSets,
      };
    }),
  };
}

export function findLastSessionForRoutine(
  sessions: WorkoutSession[],
  routine: Pick<Routine, 'id' | 'name' | 'exercises'>,
): WorkoutSession | null {
  const sorted = [...sessions].sort((a, b) => b.completedAt.localeCompare(a.completedAt));
  const targetName = routine.name.trim().toLowerCase();
  const byRoutine = sorted.find((s) => s.exercises.length > 0 && s.routineId === routine.id)
    ?? sorted.find((s) => s.exercises.length > 0 && s.routineName.trim().toLowerCase() === targetName);
  if (byRoutine) return byRoutine;

  if (routine.exercises.length > 0) {
    const routineExSet = new Set(routine.exercises.map((item) => item.exerciseId));
    const byExactExerciseSet = sorted.find((s) => {
      if (s.exercises.length !== routine.exercises.length) return false;
      const sessionExSet = new Set(s.exercises.map((ex) => ex.exerciseId));
      if (sessionExSet.size !== routineExSet.size) return false;
      return [...routineExSet].every((id) => sessionExSet.has(id));
    });
    if (byExactExerciseSet) return byExactExerciseSet;
  }

  return null;
}

export function findLastSessionForWorkoutType(
  sessions: WorkoutSession[],
  type: WorkoutType,
  customName?: string | null,
): WorkoutSession | null {
  const sorted = [...sessions].sort((a, b) => b.completedAt.localeCompare(a.completedAt));
  if (type === 'Custom') {
    const cleanCustom = customName?.trim().toLowerCase() ?? '';
    if (cleanCustom) {
      const exactName = sorted.find(
        (s) => s.exercises.length > 0 && s.routineName.trim().toLowerCase() === cleanCustom,
      );
      if (exactName) return exactName;
    }
    return sorted.find(
      (s) => s.exercises.length > 0 && (s.workoutType ?? inferWorkoutType(s.routineName)) === 'Custom',
    ) ?? null;
  }

  const target = type.toLowerCase();
  return sorted.find((s) => {
    if (s.exercises.length === 0) return false;
    const sessionType = s.workoutType ?? inferWorkoutType(s.routineName);
    return sessionType === type || s.routineName.trim().toLowerCase() === target;
  }) ?? null;
}

/**
 * Closes any active per-set rest tracking record onto its corresponding set.
 * Completely independent of the global rest timer's UI state.
 */
export function closePendingRestOnSession(
  session: ActiveWorkoutSession,
  endedAtIso: string,
  minSeconds = 0,
): ActiveWorkoutSession {
  const pending = session.pendingRest;
  if (!pending) return session;

  const startMs = Date.parse(pending.startedAt);
  const endMs = Date.parse(endedAtIso);
  const durationSeconds = Number.isFinite(startMs) && Number.isFinite(endMs)
    ? Math.max(0, Math.round((endMs - startMs) / 1000))
    : 0;

  if (durationSeconds < minSeconds) {
    return { ...session, pendingRest: null };
  }

  return {
    ...session,
    pendingRest: null,
    exercises: session.exercises.map((ex) => {
      if (ex.id !== pending.exerciseId) return ex;
      return {
        ...ex,
        sets: ex.sets.map((s) => (
          s.id === pending.setId
            ? {
                ...s,
                restStartedAt: pending.startedAt,
                restEndedAt: endedAtIso,
                restDurationSeconds: durationSeconds,
              }
            : s
        )),
      };
    }),
  };
}

export function recordSetCompletionRest(
  session: ActiveWorkoutSession,
  exerciseRowId: string,
  setId: string,
  completedAtIso: string,
): ActiveWorkoutSession {
  const closedPrev = closePendingRestOnSession(session, completedAtIso, 0);
  return {
    ...closedPrev,
    pendingRest: {
      exerciseId: exerciseRowId,
      setId,
      startedAt: completedAtIso,
    },
  };
}

export function clearSetRestRecord(
  session: ActiveWorkoutSession,
  exerciseRowId: string,
  setId: string,
): ActiveWorkoutSession {
  const shouldClearPending = session.pendingRest?.exerciseId === exerciseRowId && session.pendingRest?.setId === setId;
  return {
    ...session,
    pendingRest: shouldClearPending ? null : session.pendingRest,
    exercises: session.exercises.map((ex) => {
      if (ex.id !== exerciseRowId) return ex;
      return {
        ...ex,
        sets: ex.sets.map((s) => (
          s.id === setId
            ? {
                ...s,
                restStartedAt: undefined,
                restEndedAt: undefined,
                restDurationSeconds: undefined,
              }
            : s
        )),
      };
    }),
  };
}

export function finalizeActiveWorkout(active: ActiveWorkoutSession): WorkoutSession {
  const completedAtDate = new Date();
  const completedAt = completedAtDate.toISOString();
  const closed = closePendingRestOnSession(active, completedAt, 1);
  const startedMs = Date.parse(closed.startedAt);
  const durationSeconds = Number.isFinite(startedMs)
    ? Math.max(0, Math.round((completedAtDate.getTime() - startedMs) / 1000))
    : 0;

  return {
    id: closed.id,
    routineId: closed.routineId,
    routineName: closed.routineName,
    workoutType: closed.workoutType ?? inferWorkoutType(closed.routineName),
    date: closed.date,
    startedAt: closed.startedAt,
    completedAt,
    durationSeconds,
    exercises: closed.exercises,
    notes: closed.notes.trim(),
  };
}

export function getPreviousPerformance(
  sessions: WorkoutSession[],
  exerciseId: string,
): PreviousPerformance | null {
  const sorted = [...sessions].sort((a, b) => b.completedAt.localeCompare(a.completedAt));
  for (const session of sorted) {
    const match = session.exercises.find(
      (ex) => ex.exerciseId === exerciseId && !ex.skipped && ex.sets.some((set) => set.completed),
    );
    if (!match) continue;
    const completedSets = match.sets.filter((set) => set.completed);
    return {
      sessionId: session.id,
      date: session.date,
      completedAt: session.completedAt,
      sets: completedSets.map((set, idx) => ({
        setNumber: idx + 1,
        type: set.type,
        weight: set.weight,
        reps: set.reps,
      })),
    };
  }
  return null;
}

export function formatDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = safe % 60;
  if (hours > 0) {
    return `${hours}h ${String(minutes).padStart(2, '0')}m ${String(seconds).padStart(2, '0')}s`;
  }
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

export function formatRestDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.round(totalSeconds));
  if (safe < 60) return `${safe}s`;
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return secs > 0 ? `${mins}m ${secs}s` : `${mins}m`;
}

export function getSessionStats(session: Pick<WorkoutSession, 'exercises'>) {
  const completedExercises = session.exercises.filter(
    (ex) => !ex.skipped && ex.sets.some((set) => set.completed),
  );
  const skippedExercises = session.exercises.filter((ex) => ex.skipped);
  const completedSetsCount = session.exercises.reduce(
    (sum, ex) => sum + (ex.skipped ? 0 : ex.sets.filter((s) => s.completed).length),
    0,
  );
  const warmupSetsCount = session.exercises.reduce(
    (sum, ex) => sum + (ex.skipped ? 0 : ex.sets.filter((s) => s.completed && s.type === 'warmup').length),
    0,
  );
  const plannedSetsCount = session.exercises.reduce(
    (sum, ex) => sum + ex.targetSets,
    0,
  );
  const totalVolumeKg = session.exercises.reduce((sum, ex) => {
    if (ex.skipped) return sum;
    return sum + ex.sets.reduce((exSum, set) => {
      if (!set.completed || set.weight === null || set.reps === null) return exSum;
      return exSum + set.weight * set.reps;
    }, 0);
  }, 0);
  const totalRestSeconds = session.exercises.reduce((sum, ex) => {
    if (ex.skipped) return sum;
    return sum + ex.sets.reduce((exSum, set) => exSum + (set.restDurationSeconds ?? 0), 0);
  }, 0);

  return {
    completedExercises,
    skippedExercises,
    completedSetsCount,
    warmupSetsCount,
    plannedSetsCount,
    totalVolumeKg: Math.round(totalVolumeKg * 100) / 100,
    totalRestSeconds,
  };
}

function resolveDiaryTitleFields(routineName: string): { type: WorkoutType; customName: string | null } {
  const trimmed = routineName.trim();
  const normalized = trimmed.toLowerCase();
  if (normalized === 'push') return { type: 'Push', customName: null };
  if (normalized === 'pull') return { type: 'Pull', customName: null };
  if (normalized === 'legs') return { type: 'Legs', customName: null };
  return { type: 'Custom', customName: trimmed };
}

/**
 * Integrates a completed workout session into `liftlog_workouts` without creating duplicates:
 * 1. Updates an existing entry with matching `sessionId`.
 * 2. Updates an explicitly linked planned/existing workout ID if present.
 * 3. Promotes an unlinked `planned` workout on the same date with a matching name.
 * 4. Otherwise appends a new completed diary entry.
 */
export function syncCompletedSessionToWorkouts(
  workouts: Workout[],
  session: WorkoutSession,
  linkedWorkoutId?: string | null,
  options?: { syncTitleAndNotes?: boolean },
): Workout[] {
  const stats = getSessionStats(session);
  const now = session.completedAt;
  const syncTitleAndNotes = Boolean(options?.syncTitleAndNotes);
  const titleFields = resolveDiaryTitleFields(session.routineName);

  const buildUpdate = (existing: Workout): Workout => ({
    ...existing,
    date: session.date,
    status: 'completed',
    ...(syncTitleAndNotes
      ? {
          type: titleFields.type,
          customName: titleFields.customName,
          notes: session.notes,
          updatedAt: new Date().toISOString(),
        }
      : {
          notes: session.notes || existing.notes,
          updatedAt: now,
        }),
    sessionId: session.id,
    routineId: session.routineId,
    durationSeconds: session.durationSeconds,
    exerciseCount: stats.completedExercises.length,
    completedSetCount: stats.completedSetsCount,
  });

  if (workouts.some((w) => w.sessionId === session.id)) {
    return workouts.map((w) => (w.sessionId === session.id ? buildUpdate(w) : w));
  }

  if (linkedWorkoutId && workouts.some((w) => w.id === linkedWorkoutId)) {
    return workouts.map((w) => (w.id === linkedWorkoutId ? buildUpdate(w) : w));
  }

  const normalizedSessionName = session.routineName.trim().toLowerCase();
  const matchingPlanned = workouts.find((w) => {
    if (w.date !== session.date || w.status !== 'planned' || w.sessionId) return false;
    const diaryName = (w.type === 'Custom' ? (w.customName ?? '') : w.type).trim().toLowerCase();
    return diaryName === normalizedSessionName;
  });

  if (matchingPlanned) {
    return workouts.map((w) => (w.id === matchingPlanned.id ? buildUpdate(w) : w));
  }

  const inferredType = session.workoutType ?? inferWorkoutType(session.routineName);
  const isNamedStandardType = inferredType !== 'Custom' && normalizedSessionName === inferredType.toLowerCase();

  const newEntry: Workout = {
    id: createUniqueId('workout'),
    date: session.date,
    type: isNamedStandardType ? inferredType : 'Custom',
    customName: isNamedStandardType ? null : session.routineName,
    status: 'completed',
    notes: session.notes,
    createdAt: now,
    updatedAt: now,
    sessionId: session.id,
    routineId: session.routineId,
    durationSeconds: session.durationSeconds,
    exerciseCount: stats.completedExercises.length,
    completedSetCount: stats.completedSetsCount,
  };

  return [...workouts, newEntry];
}
