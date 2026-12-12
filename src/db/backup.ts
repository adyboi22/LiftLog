import type { CustomExercise } from '../types/exercise';
import type { Routine } from '../types/routine';
import type { ActiveWorkoutSession, WorkoutSession } from '../types/session';
import type { Workout } from '../types/workout';
import { createExerciseId, sanitizeExercise } from '../utils/exerciseStorage';
import {
  type RestTimerState,
  createInitialTimerState,
  sanitizeTimerState,
} from '../utils/restTimer';
import { createRoutineId, sanitizeRoutine } from '../utils/routineStorage';
import {
  createSessionId,
  sanitizeActiveWorkout,
  sanitizeCompletedSession,
} from '../utils/sessionStorage';
import { sanitizeWorkout } from '../utils/storage';
import { createUniqueId, isRecord, validIsoDate } from '../utils/storageHelpers';
import { DB_VERSION, type LiftLogDatabase, db } from './liftlogDb';
import { runDbTask } from './dbQueue';
import { type AppDataSnapshot, readAllFromDatabase } from './repositories';

export const BACKUP_FORMAT_VERSION = 1;

export type RestoreMode = 'merge' | 'replace';

export interface LiftLogBackup {
  app: 'LiftLog';
  formatVersion: number;
  dbVersion: number;
  exportedAt: string;
  data: {
    workouts: Workout[];
    customExercises: CustomExercise[];
    routines: Routine[];
    sessions: WorkoutSession[];
    activeWorkout: ActiveWorkoutSession | null;
    restTimer: RestTimerState | null;
  };
}

export type BackupParseResult =
  | {
      ok: true;
      backup: LiftLogBackup;
      warnings: string[];
      skippedEntries: number;
    }
  | {
      ok: false;
      error: string;
    };

export interface RestoreResult {
  mode: RestoreMode;
  restored: {
    workouts: number;
    customExercises: number;
    routines: number;
    sessions: number;
    activeWorkoutRestored: boolean;
  };
  skippedDuplicates: number;
  snapshot: Omit<AppDataSnapshot, 'migration'>;
}

export function createBackupPayload(database: LiftLogDatabase = db): Promise<LiftLogBackup> {
  return runDbTask(database, async () => {
    const data = await readAllFromDatabase(database);
    return {
      app: 'LiftLog',
      formatVersion: BACKUP_FORMAT_VERSION,
      dbVersion: DB_VERSION,
      exportedAt: new Date().toISOString(),
      data: {
        workouts: data.workouts,
        customExercises: data.customExercises,
        routines: data.routines,
        sessions: data.sessions,
        activeWorkout: data.activeWorkout,
        restTimer: data.restTimer,
      },
    };
  });
}

export function serializeBackupJson(backup: LiftLogBackup): string {
  return JSON.stringify(backup, null, 2);
}

function sanitizeArrayField<T extends { id: string }>(
  rawArray: unknown,
  fieldName: string,
  idPrefix: string,
  sanitize: (raw: unknown, now: string) => T | null,
  warnings: string[],
  now: string,
): { items: T[]; skipped: number } | null {
  if (!Array.isArray(rawArray)) {
    return null;
  }
  const seenIds = new Set<string>();
  const items: T[] = [];
  let skipped = 0;

  for (const entry of rawArray) {
    const clean = sanitize(entry, now);
    if (!clean) {
      skipped += 1;
      continue;
    }
    if (seenIds.has(clean.id)) {
      clean.id = idPrefix === 'custom'
        ? createExerciseId()
        : idPrefix === 'routine'
          ? createRoutineId()
          : idPrefix === 'session'
            ? createSessionId()
            : createUniqueId(idPrefix);
    }
    seenIds.add(clean.id);
    items.push(clean);
  }

  if (skipped > 0) {
    warnings.push(`Skipped ${skipped} invalid ${skipped === 1 ? 'entry' : 'entries'} in "${fieldName}".`);
  }

  return { items, skipped };
}

export function validateAndParseBackup(rawJson: string): BackupParseResult {
  if (!rawJson.trim()) {
    return { ok: false, error: 'The selected file is empty.' };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return { ok: false, error: 'This file is not valid JSON.' };
  }

  if (!isRecord(parsed)) {
    return { ok: false, error: 'Invalid backup format: expected a JSON object.' };
  }

  if (parsed.app !== 'LiftLog') {
    return { ok: false, error: 'Incompatible file: this does not appear to be a LiftLog backup.' };
  }

  if (typeof parsed.formatVersion !== 'number' || !Number.isInteger(parsed.formatVersion) || parsed.formatVersion < 1) {
    return { ok: false, error: 'Invalid backup format version.' };
  }

  if (parsed.formatVersion > BACKUP_FORMAT_VERSION) {
    return {
      ok: false,
      error: `Backup format version ${parsed.formatVersion} is newer than this version of LiftLog supports (v${BACKUP_FORMAT_VERSION}).`,
    };
  }

  if (!isRecord(parsed.data)) {
    return { ok: false, error: 'Invalid backup file: missing "data" section.' };
  }

  const now = new Date().toISOString();
  const warnings: string[] = [];

  const workoutsRes = sanitizeArrayField(parsed.data.workouts, 'workouts', 'workout', sanitizeWorkout, warnings, now);
  const exercisesRes = sanitizeArrayField(parsed.data.customExercises, 'customExercises', 'custom', sanitizeExercise, warnings, now);
  const routinesRes = sanitizeArrayField(parsed.data.routines, 'routines', 'routine', sanitizeRoutine, warnings, now);
  const sessionsRes = sanitizeArrayField(parsed.data.sessions, 'sessions', 'session', sanitizeCompletedSession, warnings, now);

  if (!workoutsRes || !exercisesRes || !routinesRes || !sessionsRes) {
    return {
      ok: false,
      error: 'Invalid backup structure: expected workouts, customExercises, routines, and sessions lists.',
    };
  }

  let skippedEntries = workoutsRes.skipped + exercisesRes.skipped + routinesRes.skipped + sessionsRes.skipped;

  let activeWorkout: ActiveWorkoutSession | null = null;
  if (parsed.data.activeWorkout !== null && parsed.data.activeWorkout !== undefined) {
    activeWorkout = sanitizeActiveWorkout(parsed.data.activeWorkout);
    if (!activeWorkout) {
      skippedEntries += 1;
      warnings.push('Ignored invalid activeWorkout entry in backup.');
    }
  }

  let restTimer: RestTimerState | null = null;
  if (parsed.data.restTimer !== null && parsed.data.restTimer !== undefined) {
    if (isRecord(parsed.data.restTimer)) {
      restTimer = sanitizeTimerState(parsed.data.restTimer);
    } else {
      skippedEntries += 1;
      warnings.push('Ignored invalid restTimer entry in backup.');
    }
  }

  const backup: LiftLogBackup = {
    app: 'LiftLog',
    formatVersion: parsed.formatVersion,
    dbVersion: typeof parsed.dbVersion === 'number' && Number.isFinite(parsed.dbVersion) ? parsed.dbVersion : DB_VERSION,
    exportedAt: validIsoDate(parsed.exportedAt, now),
    data: {
      workouts: workoutsRes.items,
      customExercises: exercisesRes.items,
      routines: routinesRes.items,
      sessions: sessionsRes.items,
      activeWorkout,
      restTimer,
    },
  };

  return { ok: true, backup, warnings, skippedEntries };
}

export function restoreBackupToDb(
  backup: LiftLogBackup,
  mode: RestoreMode,
  database: LiftLogDatabase = db,
): Promise<RestoreResult> {
  return runDbTask(database, async () => {
    const now = new Date().toISOString();
    const restored = {
      workouts: 0,
      customExercises: 0,
      routines: 0,
      sessions: 0,
      activeWorkoutRestored: false,
    };
    let skippedDuplicates = 0;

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
        if (mode === 'replace') {
          await Promise.all([
            database.workouts.clear(),
            database.customExercises.clear(),
            database.routines.clear(),
            database.sessions.clear(),
            database.activeWorkouts.clear(),
          ]);

          if (backup.data.workouts.length > 0) {
            await database.workouts.bulkPut(backup.data.workouts);
            restored.workouts = backup.data.workouts.length;
          }
          if (backup.data.customExercises.length > 0) {
            await database.customExercises.bulkPut(backup.data.customExercises);
            restored.customExercises = backup.data.customExercises.length;
          }
          if (backup.data.routines.length > 0) {
            await database.routines.bulkPut(backup.data.routines);
            restored.routines = backup.data.routines.length;
          }
          if (backup.data.sessions.length > 0) {
            await database.sessions.bulkPut(backup.data.sessions);
            restored.sessions = backup.data.sessions.length;
          }
          if (backup.data.activeWorkout) {
            await database.activeWorkouts.put({
              key: 'current',
              session: backup.data.activeWorkout,
              updatedAt: now,
            });
            restored.activeWorkoutRestored = true;
          }
          await database.appState.put({
            key: 'rest_timer',
            value: backup.data.restTimer ?? createInitialTimerState(),
            updatedAt: now,
          });
        } else {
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
          const newWorkouts = backup.data.workouts.filter((w) => !workoutIds.has(w.id));
          skippedDuplicates += backup.data.workouts.length - newWorkouts.length;
          if (newWorkouts.length > 0) {
            await database.workouts.bulkPut(newWorkouts);
            restored.workouts = newWorkouts.length;
          }

          const exerciseIds = new Set(existingExercises);
          const newExercises = backup.data.customExercises.filter((e) => !exerciseIds.has(e.id));
          skippedDuplicates += backup.data.customExercises.length - newExercises.length;
          if (newExercises.length > 0) {
            await database.customExercises.bulkPut(newExercises);
            restored.customExercises = newExercises.length;
          }

          const routineIds = new Set(existingRoutines);
          const newRoutines = backup.data.routines.filter((r) => !routineIds.has(r.id));
          skippedDuplicates += backup.data.routines.length - newRoutines.length;
          if (newRoutines.length > 0) {
            await database.routines.bulkPut(newRoutines);
            restored.routines = newRoutines.length;
          }

          const sessionIds = new Set(existingSessions);
          const newSessions = backup.data.sessions.filter((s) => !sessionIds.has(s.id));
          skippedDuplicates += backup.data.sessions.length - newSessions.length;
          if (newSessions.length > 0) {
            await database.sessions.bulkPut(newSessions);
            restored.sessions = newSessions.length;
          }

          if (backup.data.activeWorkout && !existingActive) {
            await database.activeWorkouts.put({
              key: 'current',
              session: backup.data.activeWorkout,
              updatedAt: now,
            });
            restored.activeWorkoutRestored = true;
          }

          if (backup.data.restTimer && !existingTimer) {
            await database.appState.put({
              key: 'rest_timer',
              value: backup.data.restTimer,
              updatedAt: now,
            });
          }
        }
      },
    );

    const snapshot = await readAllFromDatabase(database);
    return {
      mode,
      restored,
      skippedDuplicates,
      snapshot,
    };
  });
}
