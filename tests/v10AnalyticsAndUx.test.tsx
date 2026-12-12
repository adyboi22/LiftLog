import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import ProgressAnalytics from '../src/components/analytics/ProgressAnalytics';
import Calendar from '../src/components/calendar/Calendar';
import DashboardHome from '../src/components/dashboard/DashboardHome';
import RoutineList from '../src/components/routines/RoutineList';
import { BUILT_IN_EXERCISES } from '../src/data/exercises';
import { db } from '../src/db/liftlogDb';
import { useLiftLogStore } from '../src/hooks/useLiftLogStore';
import type { Routine } from '../src/types/routine';
import type { WorkoutSession } from '../src/types/session';
import type { Workout } from '../src/types/workout';
import {
  buildActivityHeatmap,
  buildDashboardSummary,
  buildExerciseAnalytics,
  calculateEstimated1RM,
  compareExercises,
  getRepsProgressionAtWeight,
} from '../src/utils/analytics';

function makeSession(overrides: Partial<WorkoutSession> & { id: string; date: string }): WorkoutSession {
  return {
    routineId: 'r-push',
    routineName: 'Push Day',
    workoutType: 'Push',
    startedAt: `${overrides.date}T10:00:00.000Z`,
    completedAt: `${overrides.date}T10:45:00.000Z`,
    durationSeconds: 2700,
    notes: '',
    exercises: [],
    ...overrides,
  };
}

function StoreV10Harness() {
  const store = useLiftLogStore();
  return (
    <div>
      <span data-testid="hydrated">{String(store.hydrated)}</span>
      <span data-testid="workouts-count">{store.workouts.length}</span>
      <span data-testid="sessions-count">{store.sessions.length}</span>
      <span data-testid="routines-count">{store.routines.length}</span>
      <span data-testid="undo-label">{store.undoToast?.action.label ?? ''}</span>
      <span data-testid="first-workout-date">{store.workouts[0]?.date ?? ''}</span>
      <span data-testid="first-session-notes">{store.sessions[0]?.notes ?? ''}</span>
      <span data-testid="active-sets-count">
        {store.activeWorkout?.exercises[0]?.sets.length ?? 0}
      </span>

      <button
        type="button"
        onClick={() =>
          store.setWorkouts([
            {
              id: 'w-1',
              date: '2026-12-01',
              type: 'Push',
              customName: null,
              status: 'completed',
              notes: 'Initial push',
              createdAt: '2026-12-01T10:00:00.000Z',
              updatedAt: '2026-12-01T10:00:00.000Z',
              sessionId: 's-1',
              exerciseCount: 1,
              completedSetCount: 1,
            },
          ])
        }
      >
        Seed data
      </button>

      <button
        type="button"
        onClick={() => void store.deleteWorkoutRecord('w-1')}
      >
        Delete w-1
      </button>

      <button
        type="button"
        onClick={() => void store.performUndo()}
      >
        Trigger Undo
      </button>

      <button
        type="button"
        onClick={() => {
          const target = store.sessions[0];
          if (target) {
            void store.updateCompletedSession({ ...target, notes: 'Edited historical session' });
          }
        }}
      >
        Edit session
      </button>

      <button
        type="button"
        onClick={() =>
          void store.duplicateWorkoutRecord({
            workout: store.workouts[0] ?? null,
            session: store.sessions[0] ?? null,
            targetDate: '2026-12-06',
            status: 'completed',
          })
        }
      >
        Duplicate workout
      </button>
    </div>
  );
}

describe('Phase 8–10 Analytics, Dashboard & UX Flows', () => {
  beforeEach(async () => {
    vi.restoreAllMocks();
    window.localStorage.clear();
    await db.transaction(
      'rw',
      [db.workouts, db.customExercises, db.routines, db.sessions, db.activeWorkouts, db.appState],
      async () => {
        await Promise.all([
          db.workouts.clear(),
          db.customExercises.clear(),
          db.routines.clear(),
          db.sessions.clear(),
          db.activeWorkouts.clear(),
          db.appState.clear(),
        ]);
      },
    );
  });

  it('computes Epley estimated 1RM accurately with valid boundaries', () => {
    expect(calculateEstimated1RM(100, 1)).toBe(100);
    expect(calculateEstimated1RM(100, 6)).toBe(120);
    expect(calculateEstimated1RM(80, 10)).toBe(106.7);
    expect(calculateEstimated1RM(50, 15)).toBeNull();
    expect(calculateEstimated1RM(null, 8)).toBeNull();
    expect(calculateEstimated1RM(0, 8)).toBeNull();
  });

  it('separates warm-up sets from working sets and prevents duplicate PR alerts on ties', () => {
    const sessions: WorkoutSession[] = [
      makeSession({
        id: 's1',
        date: '2026-11-01',
        exercises: [
          {
            id: 'se1',
            exerciseId: 'bench-press',
            nameSnapshot: 'Barbell Bench Press',
            muscleGroupSnapshot: 'Chest',
            equipmentSnapshot: 'Barbell',
            targetSets: 3,
            targetReps: 8,
            targetWeight: 80,
            skipped: false,
            notes: '',
            sets: [
              { id: 'set-w', type: 'warmup', weight: 120, reps: 5, completed: true },
              { id: 'set-1', type: 'normal', weight: 80, reps: 6, completed: true },
              { id: 'set-2', type: 'normal', weight: 80, reps: 6, completed: true },
            ],
          },
        ],
      }),
      makeSession({
        id: 's2',
        date: '2026-11-10',
        exercises: [
          {
            id: 'se2',
            exerciseId: 'bench-press',
            nameSnapshot: 'Barbell Bench Press',
            muscleGroupSnapshot: 'Chest',
            equipmentSnapshot: 'Barbell',
            targetSets: 3,
            targetReps: 8,
            targetWeight: 80,
            skipped: false,
            notes: '',
            sets: [
              { id: 'set-3', type: 'normal', weight: 100, reps: 5, completed: true },
            ],
          },
        ],
      }),
      makeSession({
        id: 's3',
        date: '2026-11-20',
        exercises: [
          {
            id: 'se3',
            exerciseId: 'bench-press',
            nameSnapshot: 'Barbell Bench Press',
            muscleGroupSnapshot: 'Chest',
            equipmentSnapshot: 'Barbell',
            targetSets: 3,
            targetReps: 8,
            targetWeight: 80,
            skipped: false,
            notes: '',
            sets: [
              // Identical 100kg tie — must NOT create a duplicate Max Weight PR
              { id: 'set-4', type: 'normal', weight: 100, reps: 5, completed: true },
              { id: 'set-5', type: 'normal', weight: 80, reps: 10, completed: true },
            ],
          },
        ],
      }),
    ];

    const summary = buildExerciseAnalytics(sessions, 'bench-press', BUILT_IN_EXERCISES, 'all', new Date(2026, 11, 6));

    // Warm-up 120kg must not pollute max working weight (100kg)
    expect(summary.highestWeight).toBe(100);
    expect(summary.latestWeight).toBe(100);
    expect(summary.previousWeight).toBe(100);
    expect(summary.prs.maxWeight?.value).toBe(100);
    expect(summary.prs.maxWeight?.date).toBe('2026-11-10');

    // Only 2 max_weight PR events: 80kg on 11-01 and 100kg on 11-10 (no duplicate on 11-20)
    const weightPRs = summary.prs.timelinePRs.filter((p) => p.category === 'max_weight');
    expect(weightPRs.map((p) => p.value)).toEqual([80, 100]);

    // Reps progression at 80kg improved 6 -> 10 across s1 and s3
    const at80 = getRepsProgressionAtWeight(summary.points, 80);
    expect(at80.map((p) => p.maxReps)).toEqual([6, 10]);

    // Deleting s2 and s3 recalculates analytics & PRs cleanly back to 80kg
    const afterDelete = buildExerciseAnalytics([sessions[0]], 'bench-press', BUILT_IN_EXERCISES, 'all', new Date(2026, 11, 6));
    expect(afterDelete.highestWeight).toBe(80);
    expect(afterDelete.prs.maxWeight?.value).toBe(80);
  });

  it('safeguards exercise comparison when one exercise lacks weighted working sets', () => {
    const sessions: WorkoutSession[] = [
      makeSession({
        id: 's1',
        date: '2026-12-01',
        exercises: [
          {
            id: 'e1',
            exerciseId: 'bench-press',
            nameSnapshot: 'Barbell Bench Press',
            muscleGroupSnapshot: 'Chest',
            targetSets: 2,
            targetReps: 8,
            targetWeight: 80,
            skipped: false,
            notes: '',
            sets: [{ id: 's-1', type: 'normal', weight: 80, reps: 8, completed: true }],
          },
          {
            id: 'e2',
            exerciseId: 'push-up',
            nameSnapshot: 'Push-Up',
            muscleGroupSnapshot: 'Chest',
            targetSets: 2,
            targetReps: 15,
            targetWeight: null,
            skipped: false,
            notes: '',
            sets: [{ id: 's-2', type: 'normal', weight: null, reps: 15, completed: true }],
          },
        ],
      }),
    ];

    const cmp = compareExercises(sessions, 'bench-press', 'push-up', BUILT_IN_EXERCISES, 'all');
    expect(cmp.bothHaveWeightedSets).toBe(false);
    expect(cmp.ratioWeightAOverB).toBeNull();
    expect(cmp.ratioEst1RMAOverB).toBeNull();
  });

  it('computes Phase 9 dashboard metrics, muscle distribution, and 12-week heatmap dynamically', () => {
    const refDate = new Date(2026, 11, 6); // 2026-12-06
    const workouts: Workout[] = [
      {
        id: 'w1',
        date: '2026-12-01',
        type: 'Push',
        customName: null,
        status: 'completed',
        notes: '',
        createdAt: '2026-12-01T10:00:00.000Z',
        updatedAt: '2026-12-01T10:45:00.000Z',
        sessionId: 's1',
      },
      {
        id: 'w2',
        date: '2026-12-04',
        type: 'Pull',
        customName: null,
        status: 'planned',
        notes: '',
        createdAt: '2026-12-04T10:00:00.000Z',
        updatedAt: '2026-12-04T10:00:00.000Z',
      },
    ];
    const sessions: WorkoutSession[] = [
      makeSession({
        id: 's1',
        date: '2026-12-01',
        exercises: [
          {
            id: 'ex1',
            exerciseId: 'bench-press',
            nameSnapshot: 'Barbell Bench Press',
            muscleGroupSnapshot: 'Chest',
            targetSets: 2,
            targetReps: 8,
            targetWeight: 80,
            skipped: false,
            notes: '',
            sets: [
              { id: 'a', type: 'warmup', weight: 40, reps: 10, completed: true },
              { id: 'b', type: 'normal', weight: 80, reps: 8, completed: true },
              { id: 'c', type: 'normal', weight: 80, reps: 8, completed: true },
            ],
          },
        ],
      }),
    ];

    const dashboard = buildDashboardSummary(workouts, sessions, BUILT_IN_EXERCISES, refDate);
    expect(dashboard.totalCompletedWorkouts).toBe(1);
    expect(dashboard.plannedWorkouts).toBe(1);
    expect(dashboard.workoutsThisWeek).toBe(1);
    expect(dashboard.workoutsThisMonth).toBe(1);
    expect(dashboard.muscleDistribution[0]?.muscleGroup).toBe('Chest');
    expect(dashboard.muscleDistribution[0]?.workingSetsCount).toBe(2);
    expect(dashboard.muscleDistribution[0]?.workingVolumeKg).toBe(1280);

    const heatmap = buildActivityHeatmap(workouts, sessions, 12, refDate);
    expect(heatmap).toHaveLength(84);
    expect(heatmap.find((c) => c.date === '2026-12-01')?.count).toBe(1);
  });

  it('supports store delete + undo, historical session update, and independent workout duplication', async () => {
    await db.sessions.put(
      makeSession({
        id: 's-1',
        date: '2026-12-01',
        notes: 'Original note',
        exercises: [
          {
            id: 'se-1',
            exerciseId: 'bench-press',
            nameSnapshot: 'Barbell Bench Press',
            muscleGroupSnapshot: 'Chest',
            targetSets: 1,
            targetReps: 8,
            targetWeight: 80,
            skipped: false,
            notes: '',
            sets: [{ id: 'set-1', type: 'normal', weight: 80, reps: 8, completed: true }],
          },
        ],
      }),
    );

    render(
      <React.StrictMode>
        <StoreV10Harness />
      </React.StrictMode>,
    );

    await waitFor(() => expect(screen.getByTestId('hydrated')).toHaveTextContent('true'));

    await act(async () => {
      fireEvent.click(screen.getByText('Seed data'));
    });
    expect(screen.getByTestId('workouts-count')).toHaveTextContent('1');
    expect(screen.getByTestId('sessions-count')).toHaveTextContent('1');

    // Edit historical session
    await act(async () => {
      fireEvent.click(screen.getByText('Edit session'));
    });
    await waitFor(() => {
      expect(screen.getByTestId('first-session-notes')).toHaveTextContent('Edited historical session');
    });

    // Duplicate workout to new date without changing original
    await act(async () => {
      fireEvent.click(screen.getByText('Duplicate workout'));
    });
    await waitFor(() => {
      expect(screen.getByTestId('workouts-count')).toHaveTextContent('2');
      expect(screen.getByTestId('sessions-count')).toHaveTextContent('2');
    });
    expect(screen.getByTestId('first-workout-date')).toHaveTextContent('2026-12-01');

    // Delete original workout + linked session and restore via Undo
    await act(async () => {
      fireEvent.click(screen.getByText('Delete w-1'));
    });
    await waitFor(() => {
      expect(screen.getByTestId('workouts-count')).toHaveTextContent('1');
      expect(screen.getByTestId('sessions-count')).toHaveTextContent('1');
      expect(screen.getByTestId('undo-label').textContent).toContain('Deleted');
    });

    await act(async () => {
      fireEvent.click(screen.getByText('Trigger Undo'));
    });
    await waitFor(() => {
      expect(screen.getByTestId('workouts-count')).toHaveTextContent('2');
      expect(screen.getByTestId('sessions-count')).toHaveTextContent('2');
    });
  });

  it('renders ProgressAnalytics, DashboardHome, Calendar controls, and RoutineList search cleanly', () => {
    const emptyAnalytics = render(
      <ProgressAnalytics sessions={[]} allExercises={BUILT_IN_EXERCISES} />,
    );
    expect(screen.getByText('No completed exercise history yet')).toBeInTheDocument();
    emptyAnalytics.unmount();

    const sessions = [
      makeSession({
        id: 's1',
        date: '2026-12-01',
        exercises: [
          {
            id: 'se1',
            exerciseId: 'bench-press',
            nameSnapshot: 'Barbell Bench Press',
            muscleGroupSnapshot: 'Chest',
            targetSets: 2,
            targetReps: 8,
            targetWeight: 90,
            skipped: false,
            notes: '',
            sets: [
              { id: 's-1', type: 'normal', weight: 90, reps: 6, completed: true },
            ],
          },
        ],
      }),
    ];

    render(
      <ProgressAnalytics sessions={sessions} allExercises={BUILT_IN_EXERCISES} />,
    );
    expect(screen.getByText('Latest weight')).toBeInTheDocument();
    expect(screen.getByText('Personal Records (PRs)')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: /Reps/i }));
    expect(screen.getByText('Reps Progression at 90 kg')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'All weights' }));
    expect(screen.getByText('Working Rep Progression')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: /Est\. 1RM/i }));
    expect(screen.getByText(/Estimated 1RM uses Epley/i)).toBeInTheDocument();

    const routines: Routine[] = [
      {
        id: 'r1',
        name: 'Upper Power',
        notes: 'Heavy chest & back',
        createdAt: '2026-12-01T10:00:00.000Z',
        updatedAt: '2026-12-01T10:00:00.000Z',
        exercises: [
          {
            id: 're1',
            exerciseId: 'bench-press',
            nameSnapshot: 'Barbell Bench Press',
            muscleGroupSnapshot: 'Chest',
            equipmentSnapshot: 'Barbell',
            targetSets: 3,
            targetReps: 5,
            targetWeight: 90,
          },
        ],
      },
      {
        id: 'r2',
        name: 'Leg Strength',
        notes: 'Squats & hinges',
        createdAt: '2026-12-02T10:00:00.000Z',
        updatedAt: '2026-12-02T10:00:00.000Z',
        exercises: [
          {
            id: 're2',
            exerciseId: 'barbell-squat',
            nameSnapshot: 'Barbell Back Squat',
            muscleGroupSnapshot: 'Quadriceps',
            equipmentSnapshot: 'Barbell',
            targetSets: 4,
            targetReps: 6,
            targetWeight: 110,
          },
        ],
      },
    ];

    render(
      <RoutineList
        routines={routines}
        allExercises={BUILT_IN_EXERCISES}
        sessions={sessions}
        hasActiveWorkout={false}
        onAddRoutine={() => routines[0]}
        onUpdateRoutine={() => {}}
        onDeleteRoutine={() => {}}
        onDuplicateRoutine={() => null}
        onStartRoutine={() => {}}
        onRepeatLastSession={() => {}}
      />,
    );

    const routineSearch = screen.getByLabelText('Search routines');
    fireEvent.change(routineSearch, { target: { value: 'Leg' } });
    expect(screen.getByText('Leg Strength')).toBeInTheDocument();
    expect(screen.queryByText('Upper Power')).not.toBeInTheDocument();

    const onSelectDate = vi.fn();
    const onChangeMonth = vi.fn();
    render(
      <Calendar
        selectedDate="2026-10-01"
        monthDate={new Date(2026, 9, 1)}
        workouts={[]}
        onSelectDate={onSelectDate}
        onChangeMonth={onChangeMonth}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Today' }));
    expect(onSelectDate).toHaveBeenCalledTimes(1);
    expect(onChangeMonth).toHaveBeenCalledTimes(1);

    render(
      <DashboardHome
        todayLabel="Sunday, 6 December"
        workouts={[]}
        sessions={sessions}
        routines={routines}
        allExercises={BUILT_IN_EXERCISES}
        activeWorkout={null}
        recentWorkouts={[]}
        onContinueActive={() => {}}
        onStartFromRoutines={() => {}}
        onStartRoutine={() => {}}
        onOpenDiary={() => {}}
        onQuickAddWorkout={() => {}}
        onCreateRoutine={() => {}}
        onOpenWorkoutItem={() => {}}
        onInspectExercisePR={() => {}}
      />,
    );
    expect(screen.getByText('Training consistency')).toBeInTheDocument();
    expect(screen.getByText('Muscle group distribution')).toBeInTheDocument();
  });
});
