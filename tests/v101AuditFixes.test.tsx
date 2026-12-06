import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import ProgressAnalytics from '../src/components/analytics/ProgressAnalytics';
import DashboardHome from '../src/components/dashboard/DashboardHome';
import DuplicateWorkoutModal from '../src/components/workout/DuplicateWorkoutModal';
import SessionEditModal from '../src/components/workout/SessionEditModal';
import WorkoutCard from '../src/components/workout/WorkoutCard';
import WorkoutForm from '../src/components/workout/WorkoutForm';
import { BUILT_IN_EXERCISES } from '../src/data/exercises';
import type { LiftLogBackup } from '../src/db/backup';
import { db } from '../src/db/liftlogDb';
import * as repositories from '../src/db/repositories';
import { useLiftLogStore } from '../src/hooks/useLiftLogStore';
import type { WorkoutSession } from '../src/types/session';
import type { Workout } from '../src/types/workout';
import { buildActivityHeatmap, buildDashboardSummary } from '../src/utils/analytics';
import { syncCompletedSessionToWorkouts } from '../src/utils/sessionStorage';

function makeSession(overrides: Partial<WorkoutSession> & { id: string; date: string }): WorkoutSession {
  return {
    routineId: 'r-1',
    routineName: 'Push',
    workoutType: 'Push',
    startedAt: `${overrides.date}T10:00:00.000Z`,
    completedAt: `${overrides.date}T10:45:00.000Z`,
    durationSeconds: 2700,
    notes: 'Original session note',
    exercises: [
      {
        id: `se-${overrides.id}`,
        exerciseId: 'bench-press',
        nameSnapshot: 'Barbell Bench Press',
        muscleGroupSnapshot: 'Chest',
        equipmentSnapshot: 'Barbell',
        targetSets: 2,
        targetReps: 8,
        targetWeight: 80,
        skipped: false,
        notes: '',
        sets: [
          { id: `set-${overrides.id}-1`, type: 'normal', weight: 80, reps: 8, completed: true },
        ],
      },
    ],
    ...overrides,
  };
}

function AuditStoreHarness() {
  const store = useLiftLogStore();
  return (
    <div>
      <span data-testid="hydrated">{String(store.hydrated)}</span>
      <span data-testid="autosave-status">{store.autosaveStatus}</span>
      <span data-testid="persist-error">{store.persistError ?? ''}</span>
      <span data-testid="workouts-count">{store.workouts.length}</span>
      <span data-testid="sessions-count">{store.sessions.length}</span>
      <span data-testid="active-id">{store.activeWorkout?.id ?? ''}</span>
      <span data-testid="undo-text">{store.undoToast?.action.label ?? ''}</span>
      <span data-testid="first-workout-title">
        {store.workouts[0]
          ? (store.workouts[0].type === 'Custom' ? store.workouts[0].customName : store.workouts[0].type)
          : ''}
      </span>
      <span data-testid="first-workout-notes">{store.workouts[0]?.notes ?? ''}</span>

      <button type="button" onClick={() => void store.deleteWorkoutRecord('w-del')}>
        Delete w-del
      </button>
      <button type="button" onClick={() => void store.performUndo()}>
        Perform Undo
      </button>
      <button
        type="button"
        onClick={() => {
          const s = store.sessions[0];
          if (s) {
            void store.updateCompletedSession({
              ...s,
              routineName: 'Heavy Upper',
              workoutType: 'Custom',
              notes: '',
            });
          }
        }}
      >
        Rename And Clear Notes
      </button>
      <button
        type="button"
        onClick={() => {
          const backup: LiftLogBackup = {
            app: 'LiftLog',
            formatVersion: 1,
            exportedAt: '2026-12-06T12:00:00.000Z',
            data: {
              workouts: [
                {
                  id: 'w-restored',
                  date: '2026-12-05',
                  type: 'Legs',
                  customName: null,
                  status: 'completed',
                  notes: 'From backup',
                  createdAt: '2026-12-05T10:00:00.000Z',
                  updatedAt: '2026-12-05T10:00:00.000Z',
                },
              ],
              customExercises: [],
              routines: [],
              sessions: [],
              activeWorkout: null,
              restTimer: null,
            },
          };
          void store.restoreBackup(backup, 'replace');
        }}
      >
        Restore Replace
      </button>
      <button type="button" onClick={() => void store.rerunMigration()}>
        Rerun Migration
      </button>
      <button type="button" onClick={() => void store.finishActiveWorkout('Done notes')}>
        Finish Active
      </button>
      <button type="button" onClick={() => void store.retryPendingWrites()}>
        Retry Pending
      </button>
      <button
        type="button"
        onClick={() => store.addRoutine({ name: 'Side Routine', notes: '', exercises: [] })}
      >
        Unrelated Routine Write
      </button>
    </div>
  );
}

describe('V10.1 Independent Audit Regression Tests', () => {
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

  describe('Fix 1 — Historical Session Edit Sync & SessionEditModal Validation', () => {
    it('syncs edited title, standard Push/Pull/Legs type, and cleared notes to linked diary workout while preserving unrelated fields', () => {
      const existingWorkout: Workout = {
        id: 'w-1',
        date: '2026-12-01',
        type: 'Push',
        customName: null,
        status: 'completed',
        notes: 'Initial note',
        createdAt: '2026-12-01T10:00:00.000Z',
        updatedAt: '2026-12-01T10:45:00.000Z',
        sessionId: 's-1',
        routineId: 'r-push',
      };

      const renamedCustomSession = makeSession({
        id: 's-1',
        date: '2026-12-01',
        routineName: 'Upper Push Power',
        workoutType: 'Custom',
        notes: '',
      });

      const afterCustom = syncCompletedSessionToWorkouts(
        [existingWorkout],
        renamedCustomSession,
        undefined,
        { syncTitleAndNotes: true },
      );
      expect(afterCustom[0].id).toBe('w-1');
      expect(afterCustom[0].createdAt).toBe('2026-12-01T10:00:00.000Z');
      expect(afterCustom[0].type).toBe('Custom');
      expect(afterCustom[0].customName).toBe('Upper Push Power');
      expect(afterCustom[0].notes).toBe('');

      const renamedPullSession = { ...renamedCustomSession, routineName: 'Pull' };
      const afterPull = syncCompletedSessionToWorkouts(
        afterCustom,
        renamedPullSession,
        undefined,
        { syncTitleAndNotes: true },
      );
      expect(afterPull[0].type).toBe('Pull');
      expect(afterPull[0].customName).toBeNull();
    });

    it('updates Diary card and Home Recent Activity when a historical session is renamed and notes are cleared', async () => {
      const w: Workout = {
        id: 'w-sync',
        date: '2026-12-02',
        type: 'Push',
        customName: null,
        status: 'completed',
        notes: 'Old diary note',
        createdAt: '2026-12-02T10:00:00.000Z',
        updatedAt: '2026-12-02T10:45:00.000Z',
        sessionId: 's-sync',
      };
      const s = makeSession({
        id: 's-sync',
        date: '2026-12-02',
        routineName: 'Push',
        notes: 'Old session note',
      });
      await db.workouts.put(w);
      await db.sessions.put(s);

      const { unmount } = render(<AuditStoreHarness />);
      await waitFor(() => expect(screen.getByTestId('hydrated')).toHaveTextContent('true'));

      await act(async () => {
        fireEvent.click(screen.getByText('Rename And Clear Notes'));
      });

      await waitFor(() => {
        expect(screen.getByTestId('first-workout-title')).toHaveTextContent('Heavy Upper');
        expect(screen.getByTestId('first-workout-notes')).toHaveTextContent('');
      });

      const syncedWorkouts = await db.workouts.toArray();
      const updatedWorkout = syncedWorkouts[0];
      expect(updatedWorkout.customName).toBe('Heavy Upper');
      expect(updatedWorkout.notes).toBe('');
      unmount();

      // Render Diary WorkoutCard and Home DashboardHome recent activity with updated workout
      render(
        <div>
          <WorkoutCard
            workout={updatedWorkout}
            onEdit={() => {}}
            onDelete={() => {}}
            onToggleStatus={() => {}}
          />
          <DashboardHome
            todayLabel="Sunday, 6 December"
            workouts={[updatedWorkout]}
            sessions={[]}
            routines={[]}
            allExercises={BUILT_IN_EXERCISES}
            activeWorkout={null}
            recentWorkouts={[updatedWorkout]}
            onContinueActive={() => {}}
            onStartFromRoutines={() => {}}
            onStartRoutine={() => {}}
            onOpenDiary={() => {}}
            onQuickAddWorkout={() => {}}
            onCreateRoutine={() => {}}
            onOpenWorkoutItem={() => {}}
            onInspectExercisePR={() => {}}
          />
        </div>,
      );

      expect(screen.getAllByText('Heavy Upper')).toHaveLength(2);
      expect(screen.queryByText('Old diary note')).not.toBeInTheDocument();
    });

    it('validates invalid weights/reps in SessionEditModal, reverts on blur, blocks invalid submit, and supports Escape', async () => {
      const onSave = vi.fn();
      const onClose = vi.fn();
      const session = makeSession({ id: 's-val', date: '2026-12-01' });

      render(<SessionEditModal session={session} onSave={onSave} onClose={onClose} />);

      const weightInput = screen.getByLabelText('Set 1 weight (kg)') as HTMLInputElement;
      const repsInput = screen.getByLabelText('Set 1 reps') as HTMLInputElement;

      // Negative weight rejected & blocks save on submit
      fireEvent.change(weightInput, { target: { value: '-15' } });
      expect(screen.getByText(/Weight must be 0–2000 kg/i)).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: /Save changes/i }));
      expect(onSave).not.toHaveBeenCalled();

      // Blur restores previous valid value (80)
      fireEvent.blur(weightInput);
      expect(weightInput.value).toBe('80');
      expect(screen.queryByText(/Weight must be 0–2000 kg/i)).not.toBeInTheDocument();

      // Out-of-range weight and fractional reps rejected & restored on blur
      fireEvent.change(weightInput, { target: { value: '2500' } });
      fireEvent.change(repsInput, { target: { value: '4.5' } });
      expect(screen.getByText(/Weight must be 0–2000 kg/i)).toBeInTheDocument();
      expect(screen.getByText(/Reps must be 0–999 whole numbers/i)).toBeInTheDocument();

      fireEvent.blur(weightInput);
      fireEvent.blur(repsInput);
      expect(weightInput.value).toBe('80');
      expect(repsInput.value).toBe('8');

      // Escape key closes modals cleanly
      fireEvent.keyDown(document, { key: 'Escape' });
      expect(onClose).toHaveBeenCalledTimes(1);

      const onCloseForm = vi.fn();
      render(<WorkoutForm date="2026-12-06" onSave={() => {}} onClose={onCloseForm} />);
      fireEvent.keyDown(document, { key: 'Escape' });
      expect(onCloseForm).toHaveBeenCalledTimes(1);

      const onCloseDup = vi.fn();
      render(
        <DuplicateWorkoutModal session={session} onConfirm={() => {}} onClose={onCloseDup} />,
      );
      fireEvent.keyDown(document, { key: 'Escape' });
      expect(onCloseDup).toHaveBeenCalledTimes(1);
    });
  });

  describe('Fix 2 — Progress Analytics Filter Synchronization', () => {
    it('syncs selector, chart title, empty filter state, and selected-weight state across filter switches', () => {
      const multiMuscleSessions: WorkoutSession[] = [
        makeSession({
          id: 's-multi',
          date: '2026-12-03',
          exercises: [
            {
              id: 'e-chest',
              exerciseId: 'bench-press',
              nameSnapshot: 'Barbell Bench Press',
              muscleGroupSnapshot: 'Chest',
              targetSets: 1,
              targetReps: 8,
              targetWeight: 85,
              skipped: false,
              notes: '',
              sets: [{ id: 'st-c', type: 'normal', weight: 85, reps: 8, completed: true }],
            },
            {
              id: 'e-back',
              exerciseId: 'barbell-row',
              nameSnapshot: 'Barbell Bent-Over Row',
              muscleGroupSnapshot: 'Back',
              targetSets: 1,
              targetReps: 10,
              targetWeight: 70,
              skipped: false,
              notes: '',
              sets: [{ id: 'st-b', type: 'normal', weight: 70, reps: 10, completed: true }],
            },
          ],
        }),
      ];

      render(
        <ProgressAnalytics sessions={multiMuscleSessions} allExercises={BUILT_IN_EXERCISES} />,
      );

      const muscleSelect = screen.getByLabelText('Filter by muscle group') as HTMLSelectElement;
      const exerciseSelect = screen.getByLabelText('Select exercise for analytics') as HTMLSelectElement;
      const searchInput = screen.getByLabelText('Search logged exercises') as HTMLInputElement;

      // Initially synced to bench-press
      expect(exerciseSelect.value).toBe('bench-press');
      expect(screen.getByText('Barbell Bench Press — Working Weight')).toBeInTheDocument();

      // 1. Switch from Chest -> Back: both selector and chart update together
      fireEvent.change(muscleSelect, { target: { value: 'Back' } });
      expect(exerciseSelect.value).toBe('barbell-row');
      expect(screen.getByText('Barbell Bent-Over Row — Working Weight')).toBeInTheDocument();

      // Verify weight-specific Reps filter resets to 70 kg for barbell-row
      fireEvent.click(screen.getByRole('tab', { name: /Reps/i }));
      expect(screen.getByText('Reps Progression at 70 kg')).toBeInTheDocument();

      // 2. Search for nonexistent exercise: shows clear empty state, no silent fallback
      fireEvent.change(searchInput, { target: { value: 'NonexistentLift999' } });
      expect(screen.getByText('No logged exercises match your filter.')).toBeInTheDocument();
      expect(exerciseSelect).toBeDisabled();
      expect(screen.queryByText('Barbell Bent-Over Row — Working Weight')).not.toBeInTheDocument();

      // 3. Repeatedly change filters back to Chest and confirm selector & chart match
      fireEvent.change(searchInput, { target: { value: '' } });
      fireEvent.change(muscleSelect, { target: { value: 'Chest' } });
      fireEvent.click(screen.getByRole('tab', { name: /Weight/i }));
      expect(exerciseSelect.value).toBe('bench-press');
      expect(screen.getByText('Barbell Bench Press — Working Weight')).toBeInTheDocument();
    });
  });

  describe('Fix 3 — Dashboard Completed Workout Counting', () => {
    it('handles linked completed/planned, unlinked sessions, duplicates, future dates, and week/month boundaries consistently', () => {
      const refDate = new Date(2026, 11, 2); // Wednesday 2026-12-02 (Monday of week is 2026-11-30)

      // 1. Completed session with linked completed workout
      const sLinkedCompleted = makeSession({ id: 's-done', date: '2026-12-01' });
      const wLinkedCompleted: Workout = {
        id: 'w-done',
        date: '2026-12-01',
        type: 'Push',
        customName: null,
        status: 'completed',
        notes: '',
        createdAt: '2026-12-01T10:00:00.000Z',
        updatedAt: '2026-12-01T10:45:00.000Z',
        sessionId: 's-done',
      };

      // 2. Completed session whose linked diary workout was changed to 'planned' (MUST NOT count!)
      const sLinkedPlanned = makeSession({ id: 's-planned', date: '2026-12-02' });
      const wLinkedPlanned: Workout = {
        id: 'w-planned',
        date: '2026-12-02',
        type: 'Push',
        customName: null,
        status: 'planned',
        notes: '',
        createdAt: '2026-12-02T10:00:00.000Z',
        updatedAt: '2026-12-02T10:45:00.000Z',
        sessionId: 's-planned',
      };

      // 3. Unlinked session on Monday 2026-11-30 (in current week Dec-week, NOT in December month!)
      const sUnlinkedPrevMonthSameWeek = makeSession({ id: 's-mon', date: '2026-11-30' });

      // 4. Multiple linked completed records pointing to the same sessionId 's-done'
      const wDuplicateLink: Workout = {
        ...wLinkedCompleted,
        id: 'w-done-dup',
      };

      // 5. Future-dated completed workout on 2026-12-20
      const wFuture: Workout = {
        id: 'w-future',
        date: '2026-12-20',
        type: 'Legs',
        customName: null,
        status: 'completed',
        notes: '',
        createdAt: '2026-12-20T10:00:00.000Z',
        updatedAt: '2026-12-20T10:45:00.000Z',
      };

      // Sub-test A: Linked planned alone -> 0 completed
      const plannedOnly = buildDashboardSummary([wLinkedPlanned], [sLinkedPlanned], BUILT_IN_EXERCISES, refDate);
      expect(plannedOnly.totalCompletedWorkouts).toBe(0);
      expect(plannedOnly.workoutsThisWeek).toBe(0);
      expect(plannedOnly.workoutsThisMonth).toBe(0);
      expect(
        buildActivityHeatmap([wLinkedPlanned], [sLinkedPlanned], 12, refDate).find((c) => c.date === '2026-12-02')?.count,
      ).toBe(0);

      // Sub-test B: Combined scenario
      const combined = buildDashboardSummary(
        [wLinkedCompleted, wDuplicateLink, wLinkedPlanned, wFuture],
        [sLinkedCompleted, sLinkedPlanned, sUnlinkedPrevMonthSameWeek],
        BUILT_IN_EXERCISES,
        refDate,
      );

      // Effective completed: s-done (1 deduplicated), s-mon (1 unlinked), wFuture (1) => 3 total (NOT 4 or 5!)
      expect(combined.totalCompletedWorkouts).toBe(3);
      // This Monday-based week (2026-11-30 .. 2026-12-02): s-mon (11-30) + s-done (12-01) = 2 (s-planned excluded!)
      expect(combined.workoutsThisWeek).toBe(2);
      // This month (December <= 2026-12-02): ONLY s-done (12-01) = 1 (11-30 prior month, 12-02 planned, 12-20 future excluded!)
      expect(combined.workoutsThisMonth).toBe(1);

      const heatmap = buildActivityHeatmap(
        [wLinkedCompleted, wDuplicateLink, wLinkedPlanned],
        [sLinkedCompleted, sLinkedPlanned, sUnlinkedPrevMonthSameWeek],
        12,
        refDate,
      );
      expect(heatmap.find((c) => c.date === '2026-12-01')?.count).toBe(1);
      expect(heatmap.find((c) => c.date === '2026-12-02')?.count).toBe(0);
      expect(heatmap.find((c) => c.date === '2026-11-30')?.count).toBe(1);
    });
  });

  describe('Fix 4 — Undo Clearing on Restore/Migration & Failed Completion Genuine Retry', () => {
    it('clears pending Undo on replace backup restore and prevents stale undo from mutating restored DB', async () => {
      await db.workouts.put({
        id: 'w-del',
        date: '2026-12-01',
        type: 'Push',
        customName: null,
        status: 'completed',
        notes: 'Before restore',
        createdAt: '2026-12-01T10:00:00.000Z',
        updatedAt: '2026-12-01T10:00:00.000Z',
      });

      render(<AuditStoreHarness />);
      await waitFor(() => expect(screen.getByTestId('hydrated')).toHaveTextContent('true'));

      // Delete triggers Undo toast
      await act(async () => {
        fireEvent.click(screen.getByText('Delete w-del'));
      });
      await waitFor(() => expect(screen.getByTestId('undo-text').textContent).toContain('Deleted'));

      // Replace restore clears Undo toast and puts w-restored
      await act(async () => {
        fireEvent.click(screen.getByText('Restore Replace'));
      });
      await waitFor(() => {
        expect(screen.getByTestId('undo-text')).toHaveTextContent('');
        expect(screen.getByTestId('first-workout-title')).toHaveTextContent('Legs');
        expect(screen.getByTestId('workouts-count')).toHaveTextContent('1');
      });

      // Clicking Undo afterward does nothing (old deleted record must NOT return)
      await act(async () => {
        fireEvent.click(screen.getByText('Perform Undo'));
      });
      const dbWorkouts = await db.workouts.toArray();
      expect(dbWorkouts.map((w) => w.id)).toEqual(['w-restored']);
    });

    it('clears pending Undo on migration re-check', async () => {
      await db.workouts.put({
        id: 'w-del',
        date: '2026-12-01',
        type: 'Pull',
        customName: null,
        status: 'completed',
        notes: '',
        createdAt: '2026-12-01T10:00:00.000Z',
        updatedAt: '2026-12-01T10:00:00.000Z',
      });

      render(<AuditStoreHarness />);
      await waitFor(() => expect(screen.getByTestId('hydrated')).toHaveTextContent('true'));

      await act(async () => {
        fireEvent.click(screen.getByText('Delete w-del'));
      });
      await waitFor(() => expect(screen.getByTestId('undo-text').textContent).toContain('Deleted'));

      await act(async () => {
        fireEvent.click(screen.getByText('Rerun Migration'));
      });
      await waitFor(() => expect(screen.getByTestId('undo-text')).toHaveTextContent(''));
    });

    it('keeps failed completion visibly errored across unrelated saves and genuinely completes on Retry', async () => {
      await db.activeWorkouts.put({
        key: 'current',
        updatedAt: '2026-12-06T10:00:00.000Z',
        session: {
          id: 'active-fail-retry',
          routineId: 'r-1',
          routineName: 'Chest Day',
          workoutType: 'Push',
          date: '2026-12-06',
          startedAt: '2026-12-06T09:30:00.000Z',
          currentExerciseIndex: 0,
          notes: '',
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
              sets: [{ id: 's-1', type: 'normal', weight: 80, reps: 8, completed: true }],
            },
          ],
        },
      });

      const atomicSpy = vi.spyOn(repositories, 'completeWorkoutAtomically');
      atomicSpy.mockRejectedValueOnce(new Error('Transaction aborted'));

      render(<AuditStoreHarness />);
      await waitFor(() => expect(screen.getByTestId('active-id')).toHaveTextContent('active-fail-retry'));

      // Finish fails -> error stays visible, active workout intact, sessions still 0
      await act(async () => {
        fireEvent.click(screen.getByText('Finish Active'));
      });
      await waitFor(() => {
        expect(screen.getByTestId('autosave-status')).toHaveTextContent('error');
        expect(screen.getByTestId('persist-error').textContent).toContain('Could not complete workout');
      });
      expect(screen.getByTestId('active-id')).toHaveTextContent('active-fail-retry');
      expect(screen.getByTestId('sessions-count')).toHaveTextContent('0');

      // Unrelated routine save succeeds -> MUST NOT clear the failed completion error!
      await act(async () => {
        fireEvent.click(screen.getByText('Unrelated Routine Write'));
      });
      await waitFor(() => {
        expect(screen.getByTestId('autosave-status')).toHaveTextContent('error');
        expect(screen.getByTestId('persist-error').textContent).toContain('Could not complete workout');
      });

      // Retry now runs completeWorkoutAtomically cleanly and finishes without duplicates
      await act(async () => {
        fireEvent.click(screen.getByText('Retry Pending'));
      });
      await waitFor(() => {
        expect(screen.getByTestId('autosave-status')).toHaveTextContent('saved');
        expect(screen.getByTestId('persist-error')).toHaveTextContent('');
        expect(screen.getByTestId('active-id')).toHaveTextContent('');
        expect(screen.getByTestId('sessions-count')).toHaveTextContent('1');
      });
      expect(atomicSpy).toHaveBeenCalledTimes(2);
      expect(await db.sessions.count()).toBe(1);
    });
  });
});
