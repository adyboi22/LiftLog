import type { EntityTable, IDType } from 'dexie';
import type { CustomExercise } from '../types/exercise';
import type { Routine } from '../types/routine';
import type { ActiveWorkoutSession, WorkoutSession } from '../types/session';
import type { Workout } from '../types/workout';
import { sanitizeExercise } from '../utils/exerciseStorage';
import {
  type RestTimerState,
  createInitialTimerState,
  recoverTimerStateWithExpiry,
  skipRestTimer,
} from '../utils/restTimer';
import { sanitizeRoutine } from '../utils/routineStorage';
import {
  closePendingRestOnSession,
  sanitizeActiveWorkout,
  sanitizeCompletedSession,
  syncCompletedSessionToWorkouts,
} from '../utils/sessionStorage';
import { sanitizeWorkout } from '../utils/storage';
import { canonicalJson } from '../utils/storageHelpers';
import { runDbTask } from './dbQueue';
import { type LiftLogDatabase, db } from './liftlogDb';
import { type MigrationReport, migrateLocalStorageToIndexedDb } from './migration';

export interface AppDataSnapshot {
  workouts: Workout[];
  customExercises: CustomExercise[];
  routines: Routine[];
  sessions: WorkoutSession[];
  activeWorkout: ActiveWorkoutSession | null;
  restTimer: RestTimerState;
  migration: MigrationReport;
}

export interface AtomicCompletionResult {
  session: WorkoutSession;
  workouts: Workout[];
  clearedTimer: RestTimerState;
  alreadyCompleted: boolean;
}

async function applyCollectionDiffInTx<T extends { id: string }>(
  table: EntityTable<T, 'id'>,
  items: T[],
): Promise<void> {
  const existing = await table.toArray();
  const existingMap = new Map<string, T>();
  for (const row of existing) {
    existingMap.set(row.id, row);
  }

  const nextIds = new Set(items.map((item) => item.id));
  const toDelete: IDType<T, 'id'>[] = [];
  for (const id of existingMap.keys()) {
    if (!nextIds.has(id)) {
      toDelete.push(id as IDType<T, 'id'>);
    }
  }

  const toPut: T[] = [];
  for (const item of items) {
    const prev = existingMap.get(item.id);
    if (!prev || canonicalJson(prev) !== canonicalJson(item)) {
      toPut.push(item);
    }
  }

  if (toDelete.length > 0) {
    await table.bulkDelete(toDelete);
  }
  if (toPut.length > 0) {
    await table.bulkPut(toPut);
  }
}

async function syncCollectionDiff<T extends { id: string }>(
  database: LiftLogDatabase,
  table: EntityTable<T, 'id'>,
  items: T[],
): Promise<void> {
  await database.transaction('rw', table, async () => {
    await applyCollectionDiffInTx(table, items);
  });
}

export async function readAllFromDatabase(
  database: LiftLogDatabase = db,
  nowMs = Date.now(),
): Promise<Omit<AppDataSnapshot, 'migration'>> {
  const now = new Date(nowMs).toISOString();
  const [rawWorkouts, rawExercises, rawRoutines, rawSessions, activeRec, timerRec] = await database.transaction(
    'r',
    [
      database.workouts,
      database.customExercises,
      database.routines,
      database.sessions,
      database.activeWorkouts,
      database.appState,
    ],
    async () => Promise.all([
      database.workouts.toArray(),
      database.customExercises.toArray(),
      database.routines.toArray(),
      database.sessions.toArray(),
      database.activeWorkouts.get('current'),
      database.appState.get('rest_timer'),
    ]),
  );

  const workouts = rawWorkouts
    .map((item) => sanitizeWorkout(item, now))
    .filter((item): item is Workout => item !== null)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const customExercises = rawExercises
    .map((item) => sanitizeExercise(item, now))
    .filter((item): item is CustomExercise => item !== null)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const routines = rawRoutines
    .map((item) => sanitizeRoutine(item, now))
    .filter((item): item is Routine => item !== null)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const sessions = rawSessions
    .map((item) => sanitizeCompletedSession(item, now))
    .filter((item): item is WorkoutSession => item !== null)
    .sort((a, b) => b.completedAt.localeCompare(a.completedAt));

  let activeWorkout = activeRec ? sanitizeActiveWorkout(activeRec.session) : null;
  const recoveredTimer = timerRec
    ? recoverTimerStateWithExpiry(timerRec.value, nowMs)
    : { state: createInitialTimerState(), expiredAtIso: null };

  // Fix 4: If a running timer expired while the app was closed, close pendingRest
  // at the original endTimeMs and persist the recovered state immediately.
  if (recoveredTimer.expiredAtIso !== null) {
    let closedActive = false;
    if (
      activeWorkout?.pendingRest
      && Date.parse(recoveredTimer.expiredAtIso) >= Date.parse(activeWorkout.pendingRest.startedAt)
    ) {
      activeWorkout = closePendingRestOnSession(activeWorkout, recoveredTimer.expiredAtIso, 0);
      closedActive = true;
    }

    await database.transaction('rw', [database.activeWorkouts, database.appState], async () => {
      if (closedActive && activeWorkout) {
        await database.activeWorkouts.put({
          key: 'current',
          session: activeWorkout,
          updatedAt: now,
        });
      }
      await database.appState.put({
        key: 'rest_timer',
        value: recoveredTimer.state,
        updatedAt: now,
      });
    });
  }

  return {
    workouts,
    customExercises,
    routines,
    sessions,
    activeWorkout,
    restTimer: recoveredTimer.state,
  };
}

export async function loadInitialAppData(
  database: LiftLogDatabase = db,
  options?: { storage?: Storage | null; nowMs?: number },
): Promise<AppDataSnapshot> {
  const migration = await migrateLocalStorageToIndexedDb(database, { storage: options?.storage });
  const data = await runDbTask(database, () => readAllFromDatabase(database, options?.nowMs));
  return { ...data, migration };
}

export function saveWorkoutsToDb(
  workouts: Workout[],
  database: LiftLogDatabase = db,
): Promise<void> {
  return runDbTask(database, () => syncCollectionDiff(database, database.workouts, workouts));
}

export function saveCustomExercisesToDb(
  exercises: CustomExercise[],
  database: LiftLogDatabase = db,
): Promise<void> {
  return runDbTask(database, () => syncCollectionDiff(database, database.customExercises, exercises));
}

export function saveRoutinesToDb(
  routines: Routine[],
  database: LiftLogDatabase = db,
): Promise<void> {
  return runDbTask(database, () => syncCollectionDiff(database, database.routines, routines));
}

export function saveSessionsToDb(
  sessions: WorkoutSession[],
  database: LiftLogDatabase = db,
): Promise<void> {
  return runDbTask(database, () => syncCollectionDiff(database, database.sessions, sessions));
}

export function saveActiveWorkoutToDb(
  active: ActiveWorkoutSession | null,
  database: LiftLogDatabase = db,
): Promise<void> {
  return runDbTask(database, () =>
    database.transaction('rw', database.activeWorkouts, async () => {
      if (!active) {
        await database.activeWorkouts.delete('current');
      } else {
        await database.activeWorkouts.put({
          key: 'current',
          session: active,
          updatedAt: new Date().toISOString(),
        });
      }
    }),
  );
}

export function saveRestTimerToDb(
  timer: RestTimerState,
  database: LiftLogDatabase = db,
): Promise<void> {
  return runDbTask(database, async () => {
    await database.appState.put({
      key: 'rest_timer',
      value: timer,
      updatedAt: new Date().toISOString(),
    });
  });
}

/**
 * Fix 3: Atomically saves the completed session, updates/creates the linked diary
 * workout, removes the active workout, and clears the rest timer in one Dexie rw transaction.
 */
export function completeWorkoutAtomically(params: {
  session: WorkoutSession;
  linkedWorkoutId?: string | null;
  fallbackTimer?: RestTimerState;
  database?: LiftLogDatabase;
}): Promise<AtomicCompletionResult> {
  const database = params.database ?? db;
  return runDbTask(database, async () => {
    const now = new Date().toISOString();
    return database.transaction(
      'rw',
      [database.sessions, database.workouts, database.activeWorkouts, database.appState],
      async () => {
        const [existingSession, existingActive, currentWorkouts, timerRec] = await Promise.all([
          database.sessions.get(params.session.id),
          database.activeWorkouts.get('current'),
          database.workouts.toArray(),
          database.appState.get('rest_timer'),
        ]);

        const baseTimer = timerRec
          ? recoverTimerStateWithExpiry(timerRec.value).state
          : (params.fallbackTimer ?? createInitialTimerState());
        const clearedTimer = skipRestTimer(baseTimer);

        if (existingSession && !existingActive) {
          const sortedWorkouts = [...currentWorkouts].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
          return {
            session: existingSession,
            workouts: sortedWorkouts,
            clearedTimer,
            alreadyCompleted: true,
          };
        }

        await database.sessions.put(params.session);

        const nextWorkouts = syncCompletedSessionToWorkouts(
          currentWorkouts,
          params.session,
          params.linkedWorkoutId,
        );
        await applyCollectionDiffInTx(database.workouts, nextWorkouts);

        await database.activeWorkouts.delete('current');
        await database.appState.put({
          key: 'rest_timer',
          value: clearedTimer,
          updatedAt: now,
        });

        return {
          session: params.session,
          workouts: [...nextWorkouts].sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
          clearedTimer,
          alreadyCompleted: false,
        };
      },
    );
  });
}

export function updateCompletedSessionAtomically(
  session: WorkoutSession,
  database: LiftLogDatabase = db,
): Promise<{ session: WorkoutSession; workouts: Workout[] }> {
  return runDbTask(database, () =>
    database.transaction('rw', [database.sessions, database.workouts], async () => {
      await database.sessions.put(session);
      const currentWorkouts = await database.workouts.toArray();
      const nextWorkouts = syncCompletedSessionToWorkouts(currentWorkouts, session, undefined, {
        syncTitleAndNotes: true,
      });
      await applyCollectionDiffInTx(database.workouts, nextWorkouts);
      return {
        session,
        workouts: [...nextWorkouts].sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
      };
    }),
  );
}

export function deleteWorkoutAndSessionAtomically(
  params: { workoutId?: string; sessionId?: string; database?: LiftLogDatabase },
): Promise<{ workouts: Workout[]; sessions: WorkoutSession[] }> {
  const database = params.database ?? db;
  return runDbTask(database, () =>
    database.transaction('rw', [database.workouts, database.sessions], async () => {
      if (params.workoutId) {
        await database.workouts.delete(params.workoutId);
      }
      if (params.sessionId) {
        await database.sessions.delete(params.sessionId);
        // Remove any diary rows linked specifically to that deleted sessionId
        const linked = await database.workouts.filter((w) => w.sessionId === params.sessionId).toArray();
        if (linked.length > 0) {
          await database.workouts.bulkDelete(linked.map((w) => w.id));
        }
      }
      const [workouts, sessions] = await Promise.all([
        database.workouts.toArray(),
        database.sessions.toArray(),
      ]);
      return {
        workouts: workouts.sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
        sessions: sessions.sort((a, b) => b.completedAt.localeCompare(a.completedAt)),
      };
    }),
  );
}

export function restoreWorkoutAndSessionAtomically(
  params: { workout?: Workout | null; session?: WorkoutSession | null; database?: LiftLogDatabase },
): Promise<{ workouts: Workout[]; sessions: WorkoutSession[] }> {
  const database = params.database ?? db;
  return runDbTask(database, () =>
    database.transaction('rw', [database.workouts, database.sessions], async () => {
      if (params.workout) {
        await database.workouts.put(params.workout);
      }
      if (params.session) {
        await database.sessions.put(params.session);
      }
      const [workouts, sessions] = await Promise.all([
        database.workouts.toArray(),
        database.sessions.toArray(),
      ]);
      return {
        workouts: workouts.sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
        sessions: sessions.sort((a, b) => b.completedAt.localeCompare(a.completedAt)),
      };
    }),
  );
}
