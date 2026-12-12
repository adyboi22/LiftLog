import type { Equipment, MuscleGroup } from './exercise';

export interface RoutineExercise {
  id: string;
  exerciseId: string;
  /** Snapshot kept so deleted custom exercises still render safely. */
  nameSnapshot: string;
  muscleGroupSnapshot?: MuscleGroup;
  equipmentSnapshot?: Equipment;
  targetSets: number;
  targetReps: number;
  targetWeight: number | null;
}

export interface Routine {
  id: string;
  name: string;
  notes: string;
  exercises: RoutineExercise[];
  createdAt: string;
  updatedAt: string;
}

export interface RoutineFormData {
  name: string;
  notes: string;
  exercises: RoutineExercise[];
}
