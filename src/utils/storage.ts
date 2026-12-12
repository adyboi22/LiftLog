import type { Workout, WorkoutStatus, WorkoutType } from '../types/workout';
import {
  createUniqueId,
  isRecord,
  isValidDateKey,
  validDateKey,
  validIsoDate,
} from './storageHelpers';

export const WORKOUTS_KEY = 'liftlog_workouts';
export const WORKOUTS_BACKUP_KEY = 'liftlog_workouts_backup';

function isWorkoutType(value: unknown): value is WorkoutType {
  return value === 'Push' || value === 'Pull' || value === 'Legs' || value === 'Custom';
}

function isWorkoutStatus(value: unknown): value is WorkoutStatus {
  return value === 'planned' || value === 'completed';
}

export function sanitizeWorkout(raw: unknown, now: string): Workout | null {
  if (!isRecord(raw)) return null;
  if (!isWorkoutType(raw.type)) return null;
  if (!isValidDateKey(raw.date)) return null;

  const createdAt = validIsoDate(raw.createdAt, now);
  const customName = raw.type === 'Custom'
    ? (typeof raw.customName === 'string' && raw.customName.trim() ? raw.customName.trim().slice(0, 60) : 'Custom workout')
    : null;

  const result: Workout = {
    id: typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : createUniqueId('workout'),
    date: validDateKey(raw.date, raw.date),
    type: raw.type,
    customName,
    status: isWorkoutStatus(raw.status) ? raw.status : 'planned',
    notes: typeof raw.notes === 'string' ? raw.notes.slice(0, 500) : '',
    createdAt,
    updatedAt: validIsoDate(raw.updatedAt, createdAt),
  };

  if (typeof raw.sessionId === 'string' && raw.sessionId.trim()) {
    result.sessionId = raw.sessionId.trim();
  }
  if (typeof raw.routineId === 'string' && raw.routineId.trim()) {
    result.routineId = raw.routineId.trim();
  } else if (raw.routineId === null) {
    result.routineId = null;
  }
  if (typeof raw.durationSeconds === 'number' && Number.isFinite(raw.durationSeconds) && raw.durationSeconds >= 0) {
    result.durationSeconds = Math.round(raw.durationSeconds);
  }
  if (typeof raw.exerciseCount === 'number' && Number.isFinite(raw.exerciseCount) && raw.exerciseCount >= 0) {
    result.exerciseCount = Math.round(raw.exerciseCount);
  }
  if (typeof raw.completedSetCount === 'number' && Number.isFinite(raw.completedSetCount) && raw.completedSetCount >= 0) {
    result.completedSetCount = Math.round(raw.completedSetCount);
  }

  return result;
}

export function loadWorkouts(): Workout[] {
  try {
    const raw = localStorage.getItem(WORKOUTS_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const now = new Date().toISOString();
    const seen = new Set<string>();
    const result: Workout[] = [];
    for (const item of parsed) {
      const clean = sanitizeWorkout(item, now);
      if (!clean) continue;
      if (seen.has(clean.id)) clean.id = createUniqueId('workout');
      seen.add(clean.id);
      result.push(clean);
    }
    return result;
  } catch {
    return [];
  }
}

export function saveWorkouts(workouts: Workout[]): void {
  try {
    localStorage.setItem(WORKOUTS_KEY, JSON.stringify(workouts));
  } catch {
    // Storage unavailable or quota exceeded.
  }
}
