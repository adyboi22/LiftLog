import type { Equipment, MuscleGroup } from './exercise';
import type { WorkoutType } from './workout';

export type SetType = 'warmup' | 'normal';

export interface LoggedSet {
  id: string;
  type: SetType;
  weight: number | null;
  reps: number | null;
  completed: boolean;
  completedAt?: string;
  /** Historical rest recorded after completing this set (independent of global timer state). */
  restStartedAt?: string;
  restEndedAt?: string;
  restDurationSeconds?: number;
}

export interface SessionExercise {
  id: string;
  exerciseId: string;
  nameSnapshot: string;
  muscleGroupSnapshot?: MuscleGroup;
  equipmentSnapshot?: Equipment;
  targetSets: number;
  targetReps: number;
  targetWeight: number | null;
  skipped: boolean;
  notes: string;
  substitutedFrom?: {
    exerciseId: string;
    nameSnapshot: string;
  };
  sets: LoggedSet[];
}

export interface PendingRestRecord {
  exerciseId: string;
  setId: string;
  startedAt: string;
}

export interface ActiveWorkoutSession {
  id: string;
  routineId: string | null;
  routineName: string;
  workoutType?: WorkoutType;
  date: string;
  startedAt: string;
  currentExerciseIndex: number;
  exercises: SessionExercise[];
  notes: string;
  linkedWorkoutId?: string | null;
  pendingRest?: PendingRestRecord | null;
}

export interface WorkoutSession {
  id: string;
  routineId: string | null;
  routineName: string;
  workoutType?: WorkoutType;
  date: string;
  startedAt: string;
  completedAt: string;
  durationSeconds: number;
  exercises: SessionExercise[];
  notes: string;
}

export interface PreviousPerformanceSet {
  setNumber: number;
  type: SetType;
  weight: number | null;
  reps: number | null;
}

export interface PreviousPerformance {
  sessionId: string;
  date: string;
  completedAt: string;
  sets: PreviousPerformanceSet[];
}
