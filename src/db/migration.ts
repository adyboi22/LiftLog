import type { CustomExercise } from '../types/exercise';
import type { Routine } from '../types/routine';
import type { ActiveWorkoutSession, WorkoutSession } from '../types/session';
import type { Workout } from '../types/workout';
import {
  CUSTOM_EXERCISES_BACKUP_KEY,
  CUSTOM_EXERCISES_KEY,
  sanitizeExercise,
} from '../utils/exerciseStorage';
import {
  REST_TIMER_KEY,
  type RestTimerState,
  recoverTimerStateWithExpiry,
} from '../utils/restTimer';
import {
  ROUTINES_BACKUP_KEY,
  ROUTINES_KEY,
  sanitizeRoutine,
} from '../utils/routineStorage';
import {
  ACTIVE_WORKOUT_KEY,
  SESSIONS_BACKUP_KEY,
  SESSIONS_KEY,
  closePendingRestOnSession,
  sanitizeActiveWorkout,
  sanitizeCompletedSession,
} from '../utils/sessionStorage';
import {
  WORKOUTS_BACKUP_KEY,
  WORKOUTS_KEY,
  sanitizeWorkout,
} from '../utils/storage';
import {
  backupRawOnce,
  canonicalJson,
  createDeterministicId,
  isRecord,
  isValidDateKey,
} from '../utils/storageHelpers';
import { runDbTask } from './dbQueue';
import { type LiftLogDatabase, db } from './liftlogDb';

export const MIGRATION_STATE_KEY = 'ls_migration_v1';

export const LEGACY_LOCAL_STORAGE_KEYS = [
  WORKOUTS_KEY,
  CUSTOM_EXERCISES_KEY,
  ROUTINES_KEY,
  SESSIONS_KEY,
  ACTIVE_WORKOUT_KEY,
  REST_TIMER_KEY,
] as const;

export const LEGACY_BACKUP_STORAGE_KEYS = [
  WORKOUTS_BACKUP_KEY,
  CUSTOM_EXERCISES_BACKUP_KEY,
  ROUTINES_BACKUP_KEY,
  SESSIONS_BACKUP_KEY,
  `${ACTIVE_WORKOUT_KEY}_backup`,
] as const;

export interface MigrationCounts {
  workouts: number;
  customExercises: number;
  routines: number;
  sessions: number;
  activeWorkoutRestored: boolean;
  restTimerRestored: boolean;
}

export interface MigrationReport {
  version: number;
  completed: boolean;
  storageUnavailable?: boolean;
  completedAt: string;
  hadLegacyData: boolean;
  migrated: MigrationCounts;
  skippedEntries: number;
  warnings: string[];
  detectedLegacyBackupKeys: string[];
  ranNow?: boolean;
}

function getSafeStorage(explicit?: Storage | null): { storage: Storage | null; error: boolean } {
  if (explicit === null) {
    return { storage: null, error: true };
  }
  if (explicit !== undefined) {
    try {
      explicit.getItem(WORKOUTS_KEY);
      return { storage: explicit, error: false };
    } catch {
      return { storage: null, error: true };
    }
  }
  try {
    if (typeof window === 'undefined') {
      return { storage: null, error: true };
    }
    const ls = window.localStorage;
    ls.getItem(WORKOUTS_KEY);
    return { storage: ls, error: false };
  } catch {
    return { storage: null, error: true };
  }
}

function safeBackupRaw(storage: Storage, backupKey: string, raw: string): void {
  try {
    if (storage.getItem(backupKey) === null) {
      storage.setItem(backupKey, raw);
    }
  } catch {
    backupRawOnce(backupKey, raw);
  }
}

function deterministicFallbackIso(entry: unknown): string {
  if (isRecord(entry) && isValidDateKey(entry.date)) {
    return `${entry.date}T00:00:00.000Z`;
  }
  return '1970-01-01T00:00:00.000Z';
}

function parseLegacyArray<T extends { id: string }>(
  storage: Storage,
  key: string,
  backupKey: string,
  idPrefix: string,
  sanitize: (raw: unknown, now: string) => T | null,
  warnings: string[],
): { items: T[]; skipped: number; foundKey: boolean; readError: boolean } {
  let raw: string | null = null;
  try {
    raw = storage.getItem(key);
  } catch {
    warnings.push(`Could not read ${key} from LocalStorage.`);
    return { items: [], skipped: 0, foundKey: false, readError: true };
  }
  if (!raw) return { items: [], skipped: 0, foundKey: false, readError: false };

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    safeBackupRaw(storage, backupKey, raw);
    warnings.push(`Skipped malformed JSON in ${key} (raw copy preserved).`);
    return { items: [], skipped: 1, foundKey: true, readError: false };
  }

  if (!Array.isArray(parsed)) {
    safeBackupRaw(storage, backupKey, raw);
    warnings.push(`Expected a list in ${key}, found invalid format (raw copy preserved).`);
    return { items: [], skipped: 1, foundKey: true, readError: false };
  }

  const seenIds = new Set<string>();
  const items: T[] = [];
  let skipped = 0;

  for (let index = 0; index < parsed.length; index += 1) {
    const entry = parsed[index];
    const hasExplicitId = isRecord(entry) && typeof entry.id === 'string' && entry.id.trim().length > 0;
    const prepared = isRecord(entry) && !hasExplicitId
      ? {
          ...entry,
          id: createDeterministicId(idPrefix, `${key}:${index}:${canonicalJson(entry)}`),
        }
      : entry;

    const clean = sanitize(prepared, deterministicFallbackIso(entry));
    if (!clean) {
      skipped += 1;
      continue;
    }

    if (seenIds.has(clean.id)) {
      let suffix = 0;
      let candidate = createDeterministicId(idPrefix, `${key}:dup:${clean.id}:${index}`);
      while (seenIds.has(candidate)) {
        suffix += 1;
        candidate = createDeterministicId(idPrefix, `${key}:dup:${clean.id}:${index}:${suffix}`);
      }
      clean.id = candidate;
    }
    seenIds.add(clean.id);
    items.push(clean);
  }

  if (skipped > 0) {
    safeBackupRaw(storage, backupKey, raw);
    warnings.push(`Skipped ${skipped} invalid ${skipped === 1 ? 'entry' : 'entries'} in ${key}.`);
  }

  return { items, skipped, foundKey: true, readError: false };
}

function parseLegacyActiveWorkout(
  storage: Storage,
  warnings: string[],
): { active: ActiveWorkoutSession | null; skipped: number; foundKey: boolean; readError: boolean } {
  let raw: string | null = null;
  try {
    raw = storage.getItem(ACTIVE_WORKOUT_KEY);
  } catch {
    warnings.push(`Could not read ${ACTIVE_WORKOUT_KEY} from LocalStorage.`);
    return { active: null, skipped: 0, foundKey: false, readError: true };
  }
  if (!raw) return { active: null, skipped: 0, foundKey: false, readError: false };

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    safeBackupRaw(storage, `${ACTIVE_WORKOUT_KEY}_backup`, raw);
    warnings.push(`Skipped malformed JSON in ${ACTIVE_WORKOUT_KEY}.`);
    return { active: null, skipped: 1, foundKey: true, readError: false };
  }

  const active = sanitizeActiveWorkout(parsed);
  if (!active) {
    safeBackupRaw(storage, `${ACTIVE_WORKOUT_KEY}_backup`, raw);
    warnings.push(`Ignored incomplete or invalid active workout in ${ACTIVE_WORKOUT_KEY}.`);
    return { active: null, skipped: 1, foundKey: true, readError: false };
  }

  return { active, skipped: 0, foundKey: true, readError: false };
}

function parseLegacyRestTimer(
  storage: Storage,
  warnings: string[],
): { timer: RestTimerState | null; expiredAtIso: string | null; skipped: number; foundKey: boolean; readError: boolean } {
  let raw: string | null = null;
  try {
    raw = storage.getItem(REST_TIMER_KEY);
  } catch {
    warnings.push(`Could not read ${REST_TIMER_KEY} from LocalStorage.`);
    return { timer: null, expiredAtIso: null, skipped: 0, foundKey: false, readError: true };
  }
  if (!raw) return { timer: null, expiredAtIso: null, skipped: 0, foundKey: false, readError: false };

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    warnings.push(`Ignored malformed JSON in ${REST_TIMER_KEY}; using default timer settings.`);
    return { timer: null, expiredAtIso: null, skipped: 1, foundKey: true, readError: false };
  }

  if (!isRecord(parsed)) {
    warnings.push(`Ignored invalid format in ${REST_TIMER_KEY}.`);
    return { timer: null, expiredAtIso: null, skipped: 1, foundKey: true, readError: false };
  }

  const recovered = recoverTimerStateWithExpiry(parsed);
  return {
    timer: recovered.state,
    expiredAtIso: recovered.expiredAtIso,
    skipped: 0,
    foundKey: true,
    readError: false,
  };
}

/**
 * Safely migrates V2/V3/V4/V4.1 LocalStorage keys into Dexie IndexedDB.
 * - Serialized via `runDbTask` so it never races normal saves or restores.
 * - Idempotent with deterministic fallback IDs for ID-less / duplicate-ID legacy items.
 * - Never marks migration complete if LocalStorage is unavailable or throws read errors.
 */
export function migrateLocalStorageToIndexedDb(
  database: LiftLogDatabase = db,
  options?: { force?: boolean; storage?: Storage | null },
): Promise<MigrationReport> {
  return runDbTask(database, async () => {
    const existingRecord = await database.appState.get(MIGRATION_STATE_KEY);
    if (
      existingRecord
      && !options?.force
      && isRecord(existingRecord.value)
      && existingRecord.value.completed !== false
    ) {
      return {
        ...(existingRecord.value as unknown as MigrationReport),
        completed: true,
        ranNow: false,
      };
    }

    const now = new Date().toISOString();
    const { storage, error: storageAccessError } = getSafeStorage(options?.storage);
    const warnings: string[] = [];

    if (!storage || storageAccessError) {
      return {
        version: 1,
        completed: false,
        storageUnavailable: true,
        completedAt: now,
        hadLegacyData: false,
        migrated: {
          workouts: 0,
          customExercises: 0,
          routines: 0,
          sessions: 0,
          activeWorkoutRestored: false,
          restTimerRestored: false,
        },
        skippedEntries: 0,
        warnings: ['LocalStorage is currently unavailable; legacy migration will retry when accessible.'],
        detectedLegacyBackupKeys: [],
        ranNow: false,
      };
    }

    const detectedLegacyBackupKeys = LEGACY_BACKUP_STORAGE_KEYS.filter((key) => {
      try {
        return storage.getItem(key) !== null;
      } catch {
        return false;
      }
    });

    const workoutsParsed = parseLegacyArray<Workout>(
      storage, WORKOUTS_KEY, WORKOUTS_BACKUP_KEY, 'workout', sanitizeWorkout, warnings,
    );
    const exercisesParsed = parseLegacyArray<CustomExercise>(
      storage, CUSTOM_EXERCISES_KEY, CUSTOM_EXERCISES_BACKUP_KEY, 'custom', sanitizeExercise, warnings,
    );
    const routinesParsed = parseLegacyArray<Routine>(
      storage, ROUTINES_KEY, ROUTINES_BACKUP_KEY, 'routine', sanitizeRoutine, warnings,
    );
    const sessionsParsed = parseLegacyArray<WorkoutSession>(
      storage, SESSIONS_KEY, SESSIONS_BACKUP_KEY, 'session', sanitizeCompletedSession, warnings,
    );
    const activeParsed = parseLegacyActiveWorkout(storage, warnings);
    const timerParsed = parseLegacyRestTimer(storage, warnings);

    const anyReadError =
      workoutsParsed.readError
      || exercisesParsed.readError
      || routinesParsed.readError
      || sessionsParsed.readError
      || activeParsed.readError
      || timerParsed.readError;

    if (anyReadError) {
      return {
        version: 1,
        completed: false,
        storageUnavailable: true,
        completedAt: now,
        hadLegacyData: false,
        migrated: {
          workouts: 0,
          customExercises: 0,
          routines: 0,
          sessions: 0,
          activeWorkoutRestored: false,
          restTimerRestored: false,
        },
        skippedEntries: 0,
        warnings: [...warnings, 'LocalStorage read error occurred; migration was not marked complete and will retry.'],
        detectedLegacyBackupKeys,
        ranNow: false,
      };
    }

    let resolvedActive = activeParsed.active;
    if (
      resolvedActive?.pendingRest
      && timerParsed.expiredAtIso !== null
      && Date.parse(timerParsed.expiredAtIso) >= Date.parse(resolvedActive.pendingRest.startedAt)
    ) {
      resolvedActive = closePendingRestOnSession(resolvedActive, timerParsed.expiredAtIso, 0);
    }

    const hadLegacyData =
      workoutsParsed.foundKey
      || exercisesParsed.foundKey
      || routinesParsed.foundKey
      || sessionsParsed.foundKey
      || activeParsed.foundKey
      || timerParsed.foundKey;

    const skippedEntries =
      workoutsParsed.skipped
      + exercisesParsed.skipped
      + routinesParsed.skipped
      + sessionsParsed.skipped
      + activeParsed.skipped
      + timerParsed.skipped;

    const migratedCounts: MigrationCounts = {
      workouts: 0,
      customExercises: 0,
      routines: 0,
      sessions: 0,
      activeWorkoutRestored: false,
      restTimerRestored: false,
    };

    await database.transaction(
      'rw',
      [
        database.workouts,
        database.customExercises,
        database.routines,
        database.sessions,
        database.activeWorkouts,
        database.appState,
      ],
      async () => {
        const [existingWorkouts, existingExercises, existingRoutines, existingSessions, existingActive, existingTimer] =
          await Promise.all([
            database.workouts.toCollection().primaryKeys(),
            database.customExercises.toCollection().primaryKeys(),
            database.routines.toCollection().primaryKeys(),
            database.sessions.toCollection().primaryKeys(),
            database.activeWorkouts.get('current'),
            database.appState.get('rest_timer'),
          ]);

        const workoutIds = new Set(existingWorkouts);
        const newWorkouts = workoutsParsed.items.filter((item) => !workoutIds.has(item.id));
        if (newWorkouts.length > 0) {
          await database.workouts.bulkPut(newWorkouts);
          migratedCounts.workouts = newWorkouts.length;
        }

        const exerciseIds = new Set(existingExercises);
        const newExercises = exercisesParsed.items.filter((item) => !exerciseIds.has(item.id));
        if (newExercises.length > 0) {
          await database.customExercises.bulkPut(newExercises);
          migratedCounts.customExercises = newExercises.length;
        }

        const routineIds = new Set(existingRoutines);
        const newRoutines = routinesParsed.items.filter((item) => !routineIds.has(item.id));
        if (newRoutines.length > 0) {
          await database.routines.bulkPut(newRoutines);
          migratedCounts.routines = newRoutines.length;
        }

        const sessionIds = new Set(existingSessions);
        const newSessions = sessionsParsed.items.filter((item) => !sessionIds.has(item.id));
        if (newSessions.length > 0) {
          await database.sessions.bulkPut(newSessions);
          migratedCounts.sessions = newSessions.length;
        }

        if (resolvedActive && !existingActive) {
          await database.activeWorkouts.put({
            key: 'current',
            session: resolvedActive,
            updatedAt: now,
          });
          migratedCounts.activeWorkoutRestored = true;
        }

        if (timerParsed.timer && !existingTimer) {
          await database.appState.put({
            key: 'rest_timer',
            value: timerParsed.timer,
            updatedAt: now,
          });
          migratedCounts.restTimerRestored = true;
        }

        const report: MigrationReport = {
          version: 1,
          completed: true,
          completedAt: now,
          hadLegacyData,
          migrated: migratedCounts,
          skippedEntries,
          warnings,
          detectedLegacyBackupKeys,
        };

        await database.appState.put({
          key: MIGRATION_STATE_KEY,
          value: report,
          updatedAt: now,
        });
      },
    );

    const saved = await database.appState.get(MIGRATION_STATE_KEY);
    return {
      ...(saved?.value as MigrationReport),
      completed: true,
      ranNow: true,
    };
  });
}
