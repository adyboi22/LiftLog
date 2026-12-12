import {
  MUSCLE_GROUPS,
  type Exercise,
  type ExerciseFilterState,
  type MuscleGroup,
} from '../types/exercise';

export const DEFAULT_FILTERS: ExerciseFilterState = {
  query: '',
  muscleGroup: 'All',
  equipment: 'All',
  source: 'all',
};

/** Extra words people search with that map onto the required muscle groups. */
const MUSCLE_ALIASES: Record<MuscleGroup, string[]> = {
  Chest: ['pecs', 'pectorals'],
  Back: ['lats', 'traps', 'rhomboids', 'lower back'],
  Shoulders: ['delts', 'deltoids', 'shoulder'],
  Biceps: ['bicep'],
  Triceps: ['tricep'],
  Forearms: ['forearm', 'grip', 'wrist'],
  Quadriceps: ['quads', 'quad', 'thighs'],
  Hamstrings: ['hamstring', 'hams'],
  Glutes: ['glute', 'butt'],
  Calves: ['calf'],
  Core: ['abs', 'abdominals', 'obliques', 'midsection'],
};

/** Lowercase, strip accents and turn punctuation into spaces so "Push-Up" matches "push up". */
export function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** Turns a textarea value (one step per line) into a clean list of steps. */
export function parseInstructions(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.replace(/^\s*(?:\d+[.)]|[-*\u2022])\s+/, '').trim())
    .filter(Boolean);
}

export function matchesQuery(exercise: Exercise, query: string): boolean {
  const tokens = normalizeText(query).split(' ').filter(Boolean);
  if (tokens.length === 0) return true;

  const haystack = normalizeText([
    exercise.name,
    exercise.muscleGroup,
    exercise.equipment,
    ...MUSCLE_ALIASES[exercise.muscleGroup],
  ].join(' '));
  const collapsed = haystack.replace(/ /g, '');

  // Every word must match somewhere. The collapsed form lets "pushup" find "Push-Up".
  return tokens.every((token) => haystack.includes(token) || collapsed.includes(token));
}

export function matchesFilters(exercise: Exercise, filters: ExerciseFilterState): boolean {
  if (filters.muscleGroup !== 'All' && exercise.muscleGroup !== filters.muscleGroup) return false;
  if (filters.equipment !== 'All' && exercise.equipment !== filters.equipment) return false;
  if (filters.source === 'built-in' && exercise.isCustom) return false;
  if (filters.source === 'custom' && !exercise.isCustom) return false;
  return matchesQuery(exercise, filters.query);
}

export function hasActiveFilters(filters: ExerciseFilterState): boolean {
  return (
    filters.query.trim() !== '' ||
    filters.muscleGroup !== 'All' ||
    filters.equipment !== 'All' ||
    filters.source !== 'all'
  );
}

/** Orders by muscle group (in the order the app lists them), then by name. */
export function sortExercises(exercises: Exercise[]): Exercise[] {
  return [...exercises].sort((a, b) => {
    const groupDiff = MUSCLE_GROUPS.indexOf(a.muscleGroup) - MUSCLE_GROUPS.indexOf(b.muscleGroup);
    if (groupDiff !== 0) return groupDiff;
    return a.name.localeCompare(b.name, 'en', { sensitivity: 'base' });
  });
}

export function filterExercises(exercises: Exercise[], filters: ExerciseFilterState): Exercise[] {
  return sortExercises(exercises.filter((exercise) => matchesFilters(exercise, filters)));
}

export function groupByMuscleGroup(exercises: Exercise[]): { muscleGroup: MuscleGroup; exercises: Exercise[] }[] {
  return MUSCLE_GROUPS
    .map((muscleGroup) => ({
      muscleGroup,
      exercises: exercises.filter((exercise) => exercise.muscleGroup === muscleGroup),
    }))
    .filter((group) => group.exercises.length > 0);
}

/**
 * Finds an existing exercise with the same name and equipment (ignoring case,
 * spacing and punctuation). Used to stop accidental duplicates.
 */
export function findDuplicate(
  exercises: Exercise[],
  name: string,
  equipment: string,
  ignoreId?: string,
): Exercise | undefined {
  const target = normalizeText(name).replace(/ /g, '');
  if (!target) return undefined;
  return exercises.find((exercise) => (
    exercise.id !== ignoreId
    && exercise.equipment === equipment
    && normalizeText(exercise.name).replace(/ /g, '') === target
  ));
}

export type MuscleRegion = 'push' | 'pull' | 'legs' | 'core';

/** Groups muscles by the same Push / Pull / Legs idea used for diary workouts, for colour coding. */
export function regionFor(muscleGroup: MuscleGroup): MuscleRegion {
  switch (muscleGroup) {
    case 'Chest':
    case 'Shoulders':
    case 'Triceps':
      return 'push';
    case 'Back':
    case 'Biceps':
    case 'Forearms':
      return 'pull';
    case 'Quadriceps':
    case 'Hamstrings':
    case 'Glutes':
    case 'Calves':
      return 'legs';
    case 'Core':
      return 'core';
  }
}
