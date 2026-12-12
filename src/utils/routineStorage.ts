import { isEquipment, isMuscleGroup } from '../types/exercise';
import type { Routine, RoutineExercise } from '../types/routine';
import {
  clampPositiveInt,
  createUniqueId,
  isRecord,
  loadArrayWithSanitizer,
  saveJson,
  validIsoDate,
  validOptionalWeight,
} from './storageHelpers';

export const ROUTINES_KEY = 'liftlog_routines';
export const ROUTINES_BACKUP_KEY = 'liftlog_routines_backup';

export const ROUTINE_LIMITS = {
  name: 60,
  notes: 500,
  maxSets: 30,
  maxReps: 999,
} as const;

export function createRoutineId(): string {
  return createUniqueId('routine');
}

export function createRoutineExerciseId(): string {
  return createUniqueId('re');
}

function sanitizeRoutineExercise(raw: unknown): RoutineExercise | null {
  if (!isRecord(raw)) return null;
  const exerciseId = typeof raw.exerciseId === 'string' ? raw.exerciseId.trim() : '';
  const nameSnapshot = typeof raw.nameSnapshot === 'string' ? raw.nameSnapshot.trim() : '';
  if (!exerciseId || !nameSnapshot) return null;

  return {
    id: typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : createRoutineExerciseId(),
    exerciseId,
    nameSnapshot: nameSnapshot.slice(0, 80),
    muscleGroupSnapshot: isMuscleGroup(raw.muscleGroupSnapshot) ? raw.muscleGroupSnapshot : undefined,
    equipmentSnapshot: isEquipment(raw.equipmentSnapshot) ? raw.equipmentSnapshot : undefined,
    targetSets: clampPositiveInt(raw.targetSets, 3, 1, ROUTINE_LIMITS.maxSets),
    targetReps: clampPositiveInt(raw.targetReps, 10, 1, ROUTINE_LIMITS.maxReps),
    targetWeight: validOptionalWeight(raw.targetWeight),
  };
}

export function sanitizeRoutine(raw: unknown, now: string): Routine | null {
  if (!isRecord(raw)) return null;
  const name = typeof raw.name === 'string' ? raw.name.trim().slice(0, ROUTINE_LIMITS.name) : '';
  if (!name) return null;

  const exercises: RoutineExercise[] = [];
  if (Array.isArray(raw.exercises)) {
    const seen = new Set<string>();
    for (const item of raw.exercises) {
      const clean = sanitizeRoutineExercise(item);
      if (!clean) continue;
      if (seen.has(clean.id)) clean.id = createRoutineExerciseId();
      seen.add(clean.id);
      exercises.push(clean);
    }
  }

  const createdAt = validIsoDate(raw.createdAt, now);
  return {
    id: typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : createRoutineId(),
    name,
    notes: typeof raw.notes === 'string' ? raw.notes.trim().slice(0, ROUTINE_LIMITS.notes) : '',
    exercises,
    createdAt,
    updatedAt: validIsoDate(raw.updatedAt, createdAt),
  };
}

export function loadRoutines(): Routine[] {
  return loadArrayWithSanitizer(ROUTINES_KEY, ROUTINES_BACKUP_KEY, 'routine', sanitizeRoutine);
}

export function saveRoutines(routines: Routine[]): boolean {
  return saveJson(ROUTINES_KEY, routines);
}

export function duplicateRoutineData(source: Routine, existingRoutines: Routine[]): Routine {
  const now = new Date().toISOString();
  const baseName = `${source.name} (Copy)`.slice(0, ROUTINE_LIMITS.name);
  let copyName = baseName;
  let counter = 2;
  const existingNames = new Set(existingRoutines.map((r) => r.name.toLowerCase()));
  while (existingNames.has(copyName.toLowerCase())) {
    const suffix = ` (Copy ${counter})`;
    copyName = `${source.name.slice(0, ROUTINE_LIMITS.name - suffix.length)}${suffix}`;
    counter += 1;
  }

  return {
    id: createRoutineId(),
    name: copyName,
    notes: source.notes,
    exercises: source.exercises.map((item) => ({
      ...item,
      id: createRoutineExerciseId(),
    })),
    createdAt: now,
    updatedAt: now,
  };
}
