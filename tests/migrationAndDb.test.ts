import { describe, expect, it } from 'vitest';
import {
  createBackupPayload,
  restoreBackupToDb,
  serializeBackupJson,
  validateAndParseBackup,
} from '../src/db/backup';
import { LiftLogDatabase } from '../src/db/liftlogDb';
import { migrateLocalStorageToIndexedDb } from '../src/db/migration';
import {
  completeWorkoutAtomically,
  loadInitialAppData,
  readAllFromDatabase,
  saveActiveWorkoutToDb,
  saveWorkoutsToDb,
} from '../src/db/repositories';
import { createInitialTimerState, startRestTimer } from '../src/utils/restTimer';
import { createActiveWorkoutFromRoutine, finalizeActiveWorkout } from '../src/utils/sessionStorage';

function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() { return map.size; },
    clear: () => { map.clear(); },
    getItem: (k: string) => (map.has(k) ? map.get(k)! : null),
    key: (i: number) => Array.from(map.keys())[i] ?? null,
    removeItem: (k: string) => { map.delete(k); },
    setItem: (k: string, v: string) => { map.set(k, String(v)); },
  };
}

function createThrowingStorage(): Storage {
  const err = new DOMException('Blocked by browser privacy settings', 'SecurityError');
  return {
    get length() { throw err; },
    clear: () => { throw err; },
    getItem: () => { throw err; },
    key: () => { throw err; },
    removeItem: () => { throw err; },
    setItem: () => { throw err; },
  };
}

let dbCounter = 0;
function freshDb(prefix = 'test_v71') {
  dbCounter += 1;
  return new LiftLogDatabase(`${prefix}_${Date.now()}_${dbCounter}`);
}

describe('Dexie migration, safety, atomic completion & backup', () => {
  it('initializes clean database on fresh install', async () => {
    const db = freshDb('fresh');
    const ls = createMemoryStorage();
    const snap = await loadInitialAppData(db, { storage: ls });
    expect(snap.workouts).toHaveLength(0);
    expect(snap.customExercises).toHaveLength(0);
    expect(snap.routines).toHaveLength(0);
    expect(snap.sessions).toHaveLength(0);
    expect(snap.activeWorkout).toBeNull();
    expect(snap.migration.completed).toBe(true);
    expect(snap.migration.hadLegacyData).toBe(false);
    db.close();
  });

  it('produces deterministic IDs for ID-less and duplicate-ID legacy records and avoids duplicates on repeated migration', async () => {
    const db = freshDb('deterministic');
    const ls = createMemoryStorage();
    ls.setItem(
      'liftlog_workouts',
      JSON.stringify([
        { date: '2026-12-01', type: 'Push', status: 'completed', notes: 'ID-less entry' },
        { id: 'dup-1', date: '2026-12-02', type: 'Pull', status: 'planned', notes: 'First dup' },
        { id: 'dup-1', date: '2026-12-03', type: 'Legs', status: 'completed', notes: 'Second dup' },
        { id: 'bad-date', date: '2026-02-30', type: 'Push', status: 'planned', notes: 'Invalid date' },
      ]),
    );
    ls.setItem(
      'liftlog_custom_exercises',
      JSON.stringify([
        { name: 'Cable Curl', muscleGroup: 'Biceps', equipment: 'Cable', description: '', instructions: [] },
      ]),
    );

    const first = await migrateLocalStorageToIndexedDb(db, { storage: ls });
    expect(first.completed).toBe(true);
    expect(first.migrated.workouts).toBe(3);
    expect(first.migrated.customExercises).toBe(1);
    expect(first.skippedEntries).toBe(1);

    const snap1 = await readAllFromDatabase(db);
    const forced = await migrateLocalStorageToIndexedDb(db, { force: true, storage: ls });
    expect(forced.migrated.workouts).toBe(0);
    expect(forced.migrated.customExercises).toBe(0);

    const snap2 = await readAllFromDatabase(db);
    expect(snap2.workouts).toEqual(snap1.workouts);
    expect(snap2.customExercises).toEqual(snap1.customExercises);
    // Original LocalStorage keys preserved untouched
    expect(ls.getItem('liftlog_workouts')).toBeTruthy();
    db.close();
  });

  it('does not mark migration complete when LocalStorage is unavailable and retries when accessible', async () => {
    const db = freshDb('unavailable_ls');
    const throwingLs = createThrowingStorage();

    const attempt1 = await loadInitialAppData(db, { storage: throwingLs });
    expect(attempt1.migration.completed).toBe(false);
    expect(attempt1.migration.storageUnavailable).toBe(true);

    // Later startup when LocalStorage becomes accessible
    const realLs = createMemoryStorage();
    realLs.setItem(
      'liftlog_workouts',
      JSON.stringify([
        {
          id: 'w-later',
          date: '2026-12-05',
          type: 'Pull',
          customName: null,
          status: 'completed',
          notes: 'Delayed migration',
          createdAt: '2026-12-05T10:00:00.000Z',
          updatedAt: '2026-12-05T10:00:00.000Z',
        },
      ]),
    );

    const attempt2 = await loadInitialAppData(db, { storage: realLs });
    expect(attempt2.migration.completed).toBe(true);
    expect(attempt2.workouts).toHaveLength(1);
    expect(attempt2.workouts[0].id).toBe('w-later');
    db.close();
  });

  it('recovers expired running rest timer using original endTimeMs and closes pendingRest accurately', async () => {
    const db = freshDb('expired_timer');
    const tStartMs = Date.parse('2026-12-06T10:00:00.000Z');
    const tEndMs = tStartMs + 90_000; // 90 seconds later
    const tReloadMs = tStartMs + 3_600_000; // reloaded 1 hour later

    const routine = {
      id: 'r-1',
      name: 'Push',
      notes: '',
      exercises: [
        {
          id: 're-1',
          exerciseId: 'barbell-bench-press',
          nameSnapshot: 'Barbell Bench Press',
          targetSets: 2,
          targetReps: 8,
          targetWeight: 60,
        },
      ],
      createdAt: '2026-12-06T09:00:00.000Z',
      updatedAt: '2026-12-06T09:00:00.000Z',
    };

    const active = createActiveWorkoutFromRoutine(routine);
    active.exercises[0].sets[0].completed = true;
    active.exercises[0].sets[0].completedAt = new Date(tStartMs).toISOString();
    active.pendingRest = {
      exerciseId: active.exercises[0].id,
      setId: active.exercises[0].sets[0].id,
      startedAt: new Date(tStartMs).toISOString(),
    };

    const runningTimer = startRestTimer(createInitialTimerState(90), 90, tStartMs);
    await db.activeWorkouts.put({
      key: 'current',
      session: active,
      updatedAt: new Date(tStartMs).toISOString(),
    });
    await db.appState.put({
      key: 'rest_timer',
      value: runningTimer,
      updatedAt: new Date(tStartMs).toISOString(),
    });

    const recovered = await readAllFromDatabase(db, tReloadMs);
    expect(recovered.restTimer.status).toBe('completed');
    expect(recovered.restTimer.remainingMs).toBe(0);
    expect(recovered.activeWorkout?.pendingRest).toBeNull();
    expect(recovered.activeWorkout?.exercises[0].sets[0].restDurationSeconds).toBe(90);
    expect(recovered.activeWorkout?.exercises[0].sets[0].restEndedAt).toBe(new Date(tEndMs).toISOString());
    db.close();
  });

  it('completes workout atomically, prevents duplicate completion, and rolls back on failure', async () => {
    const db = freshDb('atomic_finish');
    const routine = {
      id: 'r-atom',
      name: 'Upper',
      notes: '',
      exercises: [
        {
          id: 're-1',
          exerciseId: 'barbell-bench-press',
          nameSnapshot: 'Barbell Bench Press',
          targetSets: 1,
          targetReps: 8,
          targetWeight: 60,
        },
      ],
      createdAt: '2026-12-06T09:00:00.000Z',
      updatedAt: '2026-12-06T09:00:00.000Z',
    };
    const active = createActiveWorkoutFromRoutine(routine);
    active.exercises[0].sets[0].completed = true;
    await saveActiveWorkoutToDb(active, db);

    const session = finalizeActiveWorkout(active);
    const res1 = await completeWorkoutAtomically({
      session,
      database: db,
      fallbackTimer: startRestTimer(createInitialTimerState(90), 90, Date.now()),
    });
    expect(res1.alreadyCompleted).toBe(false);
    expect(res1.clearedTimer.status).toBe('idle');

    // Second call with same session ID must not duplicate
    const res2 = await completeWorkoutAtomically({ session, database: db });
    expect(res2.alreadyCompleted).toBe(true);

    const snap = await readAllFromDatabase(db);
    expect(snap.sessions).toHaveLength(1);
    expect(snap.workouts).toHaveLength(1);
    expect(snap.activeWorkout).toBeNull();

    // Test rollback when session fails inside transaction (invalid/closed DB or mocked table throw)
    const dbRollback = freshDb('rollback');
    const active2 = createActiveWorkoutFromRoutine(routine);
    await saveActiveWorkoutToDb(active2, dbRollback);
    const origDelete = dbRollback.activeWorkouts.delete.bind(dbRollback.activeWorkouts);
    dbRollback.activeWorkouts.delete = () => Promise.reject(new Error('Simulated disk error')) as never;

    await expect(
      completeWorkoutAtomically({
        session: finalizeActiveWorkout(active2),
        database: dbRollback,
      }),
    ).rejects.toThrow('Simulated disk error');

    dbRollback.activeWorkouts.delete = origDelete;
    const afterFail = await readAllFromDatabase(dbRollback);
    expect(afterFail.sessions).toHaveLength(0);
    expect(afterFail.workouts).toHaveLength(0);
    expect(afterFail.activeWorkout?.id).toBe(active2.id);

    db.close();
    dbRollback.close();
  });

  it('serializes export and restore with pending writes and supports merge & replace', async () => {
    const db = freshDb('serialize_backup');
    const w1 = {
      id: 'w-1',
      date: '2026-12-06',
      type: 'Push' as const,
      customName: null,
      status: 'completed' as const,
      notes: 'First',
      createdAt: '2026-12-06T08:00:00.000Z',
      updatedAt: '2026-12-06T08:00:00.000Z',
    };
    const w2 = { ...w1, id: 'w-2', notes: 'Queued write before export' };

    // Fire save without awaiting, then immediately call createBackupPayload
    const savePromise = saveWorkoutsToDb([w1, w2], db);
    const payload = await createBackupPayload(db);
    await savePromise;

    expect(payload.data.workouts).toHaveLength(2);

    const parsed = validateAndParseBackup(serializeBackupJson(payload));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) throw new Error('Expected valid backup');

    // Serialize restore against an older pending write
    const olderWrite = saveWorkoutsToDb([w1], db);
    const replaceTargetBackup = {
      ...parsed.backup,
      data: {
        ...parsed.backup.data,
        workouts: [{ ...w1, id: 'w-restored', notes: 'Restored record' }],
      },
    };
    const restorePromise = restoreBackupToDb(replaceTargetBackup, 'replace', db);
    await Promise.all([olderWrite, restorePromise]);

    const afterReplace = await readAllFromDatabase(db);
    expect(afterReplace.workouts).toHaveLength(1);
    expect(afterReplace.workouts[0].id).toBe('w-restored');

    // Merge adds w1 & w2 without duplicating w-restored
    const mergeRes = await restoreBackupToDb(parsed.backup, 'merge', db);
    expect(mergeRes.restored.workouts).toBe(2);
    expect(mergeRes.snapshot.workouts).toHaveLength(3);

    db.close();
  });
});
