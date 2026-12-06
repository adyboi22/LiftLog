import type { LiftLogDatabase } from './liftlogDb';

const dbQueues = new WeakMap<LiftLogDatabase, Promise<void>>();

/**
 * Serializes all database mutations, migrations, exports, and restores per
 * LiftLogDatabase instance so older queued writes can never overwrite newer ops.
 */
export function runDbTask<T>(database: LiftLogDatabase, task: () => Promise<T>): Promise<T> {
  const prev = dbQueues.get(database) ?? Promise.resolve();
  const resultPromise = prev.then(task, task);
  const settled = resultPromise.then(
    () => undefined,
    () => undefined,
  );
  dbQueues.set(database, settled);
  return resultPromise;
}

export function flushDbQueue(database: LiftLogDatabase): Promise<void> {
  return dbQueues.get(database) ?? Promise.resolve();
}
