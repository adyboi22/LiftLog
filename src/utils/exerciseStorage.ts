import {
  isEquipment,
  isMuscleGroup,
  type CustomExercise,
} from '../types/exercise';
import { parseInstructions } from './exerciseUtils';

/** Custom exercises live under their own key, separate from `liftlog_workouts`. */
export const CUSTOM_EXERCISES_KEY = 'liftlog_custom_exercises';
/** If stored data is damaged, the raw text is copied here once before anything is overwritten. */
export const CUSTOM_EXERCISES_BACKUP_KEY = 'liftlog_custom_exercises_backup';

export const LIMITS = {
  name: 60,
  description: 300,
  instructions: 1500,
} as const;

export function createExerciseId(): string {
  const unique = typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  return `custom-${unique}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function validDate(value: unknown, fallback: string): string {
  return typeof value === 'string' && !Number.isNaN(Date.parse(value)) ? value : fallback;
}

/** Returns a clean custom exercise, or null if the stored entry cannot be used. */
export function sanitizeExercise(raw: unknown, now: string): CustomExercise | null {
  if (!isRecord(raw)) return null;

  const name = typeof raw.name === 'string' ? raw.name.trim().slice(0, LIMITS.name) : '';
  if (!name || !isMuscleGroup(raw.muscleGroup) || !isEquipment(raw.equipment)) return null;

  let instructions: string[] = [];
  if (Array.isArray(raw.instructions)) {
    instructions = raw.instructions
      .filter((step): step is string => typeof step === 'string')
      .map((step) => step.trim())
      .filter(Boolean);
  } else if (typeof raw.instructions === 'string') {
    instructions = parseInstructions(raw.instructions);
  }

  const createdAt = validDate(raw.createdAt, now);
  return {
    id: typeof raw.id === 'string' && raw.id.trim() ? raw.id : createExerciseId(),
    name,
    muscleGroup: raw.muscleGroup,
    equipment: raw.equipment,
    description: typeof raw.description === 'string' ? raw.description.trim().slice(0, LIMITS.description) : '',
    instructions,
    isCustom: true,
    createdAt,
    updatedAt: validDate(raw.updatedAt, createdAt),
  };
}

function backupRawOnce(raw: string): void {
  try {
    if (localStorage.getItem(CUSTOM_EXERCISES_BACKUP_KEY) === null) {
      localStorage.setItem(CUSTOM_EXERCISES_BACKUP_KEY, raw);
    }
  } catch {
    // Storage unavailable or full. Nothing more we can do.
  }
}

/**
 * Reads custom exercises. Never throws: missing, malformed or partly invalid
 * data results in an empty list or only the valid entries.
 */
export function loadCustomExercises(): CustomExercise[] {
  let raw: string | null;
  try {
    raw = localStorage.getItem(CUSTOM_EXERCISES_KEY);
  } catch {
    return [];
  }
  if (!raw) return [];

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    backupRawOnce(raw);
    return [];
  }
  if (!Array.isArray(parsed)) {
    backupRawOnce(raw);
    return [];
  }

  const now = new Date().toISOString();
  const seenIds = new Set<string>();
  const result: CustomExercise[] = [];
  for (const entry of parsed) {
    const exercise = sanitizeExercise(entry, now);
    if (!exercise) continue;
    if (seenIds.has(exercise.id)) exercise.id = createExerciseId();
    seenIds.add(exercise.id);
    result.push(exercise);
  }

  if (result.length !== parsed.length) backupRawOnce(raw);
  return result;
}

/** Returns false if the browser refused the write (private mode, quota full). */
export function saveCustomExercises(exercises: CustomExercise[]): boolean {
  try {
    localStorage.setItem(CUSTOM_EXERCISES_KEY, JSON.stringify(exercises));
    return true;
  } catch {
    return false;
  }
}
