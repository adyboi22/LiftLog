import Dexie, { type EntityTable } from 'dexie';
import type { CustomExercise } from '../types/exercise';
import type { Routine } from '../types/routine';
import type { ActiveWorkoutSession, WorkoutSession } from '../types/session';
import type { Workout } from '../types/workout';

export interface ActiveWorkoutRecord {
  key: 'current';
  session: ActiveWorkoutSession;
  updatedAt: string;
}

export interface AppStateRecord {
  key: string;
  value: unknown;
  updatedAt: string;
}

export const DB_NAME = 'liftlog_db';
export const DB_VERSION = 1;

export class LiftLogDatabase extends Dexie {
  workouts!: EntityTable<Workout, 'id'>;
  customExercises!: EntityTable<CustomExercise, 'id'>;
  routines!: EntityTable<Routine, 'id'>;
  sessions!: EntityTable<WorkoutSession, 'id'>;
  activeWorkouts!: EntityTable<ActiveWorkoutRecord, 'key'>;
  appState!: EntityTable<AppStateRecord, 'key'>;

  constructor(name = DB_NAME) {
    super(name);
    this.version(DB_VERSION).stores({
      workouts: 'id, date, type, status, sessionId, routineId, updatedAt',
      customExercises: 'id, name, muscleGroup, equipment, updatedAt',
      routines: 'id, name, updatedAt',
      sessions: 'id, routineId, workoutType, date, completedAt',
      activeWorkouts: 'key, updatedAt',
      appState: 'key, updatedAt',
    });
  }
}

export const db = new LiftLogDatabase();
