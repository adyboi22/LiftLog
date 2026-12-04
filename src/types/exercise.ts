export const MUSCLE_GROUPS = [
  'Chest',
  'Back',
  'Shoulders',
  'Biceps',
  'Triceps',
  'Forearms',
  'Quadriceps',
  'Hamstrings',
  'Glutes',
  'Calves',
  'Core',
] as const;

export type MuscleGroup = (typeof MUSCLE_GROUPS)[number];

export const EQUIPMENT_TYPES = [
  'Bodyweight',
  'Dumbbell',
  'Barbell',
  'Cable',
  'Machine',
  'Kettlebell',
  'Resistance Band',
] as const;

export type Equipment = (typeof EQUIPMENT_TYPES)[number];

interface ExerciseBase {
  id: string;
  name: string;
  muscleGroup: MuscleGroup;
  equipment: Equipment;
  /** One or two sentences explaining what the exercise trains. */
  description: string;
  /** Ordered steps. Each entry is one step, without numbering. */
  instructions: string[];
}

/** Shipped with the app in src/data/exercises.ts. Never stored, edited or deleted. */
export interface BuiltInExercise extends ExerciseBase {
  isCustom: false;
}

/** Created by the user and stored in localStorage under `liftlog_custom_exercises`. */
export interface CustomExercise extends ExerciseBase {
  isCustom: true;
  createdAt: string;
  updatedAt: string;
}

export type Exercise = BuiltInExercise | CustomExercise;

/** What the custom exercise form produces. */
export interface ExerciseFormData {
  name: string;
  muscleGroup: MuscleGroup;
  equipment: Equipment;
  description: string;
  instructions: string[];
}

export type SourceFilter = 'all' | 'built-in' | 'custom';

export interface ExerciseFilterState {
  query: string;
  muscleGroup: MuscleGroup | 'All';
  equipment: Equipment | 'All';
  source: SourceFilter;
}

export function isMuscleGroup(value: unknown): value is MuscleGroup {
  return typeof value === 'string' && (MUSCLE_GROUPS as readonly string[]).includes(value);
}

export function isEquipment(value: unknown): value is Equipment {
  return typeof value === 'string' && (EQUIPMENT_TYPES as readonly string[]).includes(value);
}
