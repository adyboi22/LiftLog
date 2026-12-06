import { describe, expect, it } from 'vitest';
import { sanitizeWorkout } from '../src/utils/storage';
import {
  createActiveWorkoutFromSession,
  findLastSessionForRoutine,
  getSessionStats,
} from '../src/utils/sessionStorage';
import { isValidDateKey, validDateKey } from '../src/utils/storageHelpers';
import type { WorkoutSession } from '../src/types/session';

describe('Calendar date validation', () => {
  it('accepts valid real calendar dates including leap-year Feb 29', () => {
    expect(isValidDateKey('2026-12-06')).toBe(true);
    expect(isValidDateKey('2024-02-29')).toBe(true);
    expect(validDateKey('2026-01-31', '2026-01-01')).toBe('2026-01-31');
  });

  it('rejects impossible calendar dates like 2026-02-30 and 2026-99-99', () => {
    expect(isValidDateKey('2026-02-30')).toBe(false);
    expect(isValidDateKey('2026-02-29')).toBe(false);
    expect(isValidDateKey('2026-04-31')).toBe(false);
    expect(isValidDateKey('2026-99-99')).toBe(false);
    expect(isValidDateKey('not-a-date')).toBe(false);
    expect(validDateKey('2026-02-30', '2026-12-06')).toBe('2026-12-06');
  });

  it('rejects workouts with impossible dates during sanitization', () => {
    const now = '2026-12-06T10:00:00.000Z';
    expect(
      sanitizeWorkout(
        { id: 'w-bad', date: '2026-02-30', type: 'Push', status: 'planned', notes: '' },
        now,
      ),
    ).toBeNull();
    expect(
      sanitizeWorkout(
        { id: 'w-bad2', date: '2026-99-99', type: 'Legs', status: 'completed', notes: '' },
        now,
      ),
    ).toBeNull();
    expect(
      sanitizeWorkout(
        { id: 'w-good', date: '2026-12-06', type: 'Push', status: 'completed', notes: 'ok' },
        now,
      )?.date,
    ).toBe('2026-12-06');
  });
});

describe('Previous routine matching & Same as Last Time', () => {
  const multiExSession: WorkoutSession = {
    id: 'sess-multi',
    routineId: 'routine-push-full',
    routineName: 'Full Push Day',
    workoutType: 'Push',
    date: '2026-12-01',
    startedAt: '2026-12-01T10:00:00.000Z',
    completedAt: '2026-12-01T10:45:00.000Z',
    durationSeconds: 2700,
    notes: '',
    exercises: [
      {
        id: 'se-1',
        exerciseId: 'barbell-bench-press',
        nameSnapshot: 'Barbell Bench Press',
        targetSets: 2,
        targetReps: 8,
        targetWeight: 60,
        skipped: false,
        notes: 'Paused',
        sets: [
          { id: 's-1', type: 'warmup', weight: 40, reps: 10, completed: true, restDurationSeconds: 45 },
          { id: 's-2', type: 'normal', weight: 60, reps: 8, completed: true, restDurationSeconds: 90 },
        ],
      },
      {
        id: 'se-2',
        exerciseId: 'plank',
        nameSnapshot: 'Plank',
        targetSets: 1,
        targetReps: 60,
        targetWeight: null,
        skipped: false,
        notes: '',
        sets: [{ id: 's-3', type: 'normal', weight: null, reps: 60, completed: true }],
      },
    ],
  };

  it('does not falsely match a 1-exercise routine to a multi-exercise session', () => {
    const oneExRoutine = {
      id: 'routine-single',
      name: 'Bench Only',
      exercises: [
        {
          id: 're-1',
          exerciseId: 'barbell-bench-press',
          nameSnapshot: 'Barbell Bench Press',
          targetSets: 3,
          targetReps: 5,
          targetWeight: 70,
        },
      ],
    };
    expect(findLastSessionForRoutine([multiExSession], oneExRoutine)).toBeNull();
  });

  it('matches an exact exercise-set routine and preserves historical records on copy', () => {
    const exactMatchRoutine = {
      id: 'routine-renamed',
      name: 'Renamed Routine',
      exercises: [
        {
          id: 're-1',
          exerciseId: 'plank',
          nameSnapshot: 'Plank',
          targetSets: 1,
          targetReps: 60,
          targetWeight: null,
        },
        {
          id: 're-2',
          exerciseId: 'barbell-bench-press',
          nameSnapshot: 'Barbell Bench Press',
          targetSets: 2,
          targetReps: 8,
          targetWeight: 60,
        },
      ],
    };

    const match = findLastSessionForRoutine([multiExSession], exactMatchRoutine);
    expect(match?.id).toBe('sess-multi');

    const snapshotBefore = JSON.stringify(multiExSession);
    const copied = createActiveWorkoutFromSession(match!);
    copied.exercises[0].sets[0].weight = 999;
    copied.exercises.pop();
    expect(JSON.stringify(multiExSession)).toBe(snapshotBefore);

    const stats = getSessionStats(multiExSession);
    expect(stats.warmupSetsCount).toBe(1);
    expect(stats.totalRestSeconds).toBe(135);
  });
});
