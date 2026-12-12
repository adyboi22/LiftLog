import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import ErrorBoundary from '../src/components/common/ErrorBoundary';
import ActiveWorkout from '../src/components/workout/ActiveWorkout';
import { db } from '../src/db/liftlogDb';
import * as repositories from '../src/db/repositories';
import { useLiftLogStore } from '../src/hooks/useLiftLogStore';
import { createInitialTimerState } from '../src/utils/restTimer';
import type { ActiveWorkoutSession } from '../src/types/session';

function StoreHarness() {
  const store = useLiftLogStore();
  return (
    <div>
      <span data-testid="hydrated">{String(store.hydrated)}</span>
      <span data-testid="autosave-status">{store.autosaveStatus}</span>
      <span data-testid="persist-error">{store.persistError ?? ''}</span>
      <span data-testid="workouts-count">{store.workouts.length}</span>
      <button
        type="button"
        onClick={() =>
          store.setWorkouts((cur) => [
            ...cur,
            {
              id: `w-${cur.length + 1}`,
              date: '2026-12-06',
              type: 'Push',
              customName: null,
              status: 'planned',
              notes: '',
              createdAt: '2026-12-06T10:00:00.000Z',
              updatedAt: '2026-12-06T10:00:00.000Z',
            },
          ])
        }
      >
        Add workout
      </button>
      <button
        type="button"
        onClick={() =>
          store.addRoutine({ name: 'Unrelated Routine', notes: '', exercises: [] })
        }
      >
        Add routine
      </button>
      <button type="button" onClick={() => void store.retryPendingWrites()}>
        Retry save
      </button>
    </div>
  );
}

describe('React StrictMode, Autosave Error Masking, Input Validation & ErrorBoundary', () => {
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

  it('does not duplicate DB writes under React.StrictMode and does not mask failed writes', async () => {
    const saveWorkoutsSpy = vi.spyOn(repositories, 'saveWorkoutsToDb');
    const saveRoutinesSpy = vi.spyOn(repositories, 'saveRoutinesToDb');

    render(
      <React.StrictMode>
        <StoreHarness />
      </React.StrictMode>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('hydrated')).toHaveTextContent('true');
    });

    // Fail the workout save, then trigger an unrelated routine save that succeeds
    saveWorkoutsSpy.mockRejectedValueOnce(new Error('Disk full'));
    await act(async () => {
      fireEvent.click(screen.getByText('Add workout'));
    });

    await waitFor(() => {
      expect(screen.getByTestId('autosave-status')).toHaveTextContent('error');
      expect(screen.getByTestId('persist-error').textContent).not.toBe('');
    });
    expect(saveWorkoutsSpy).toHaveBeenCalledTimes(1);

    // Unrelated routine write succeeds, yet error must NOT be masked!
    await act(async () => {
      fireEvent.click(screen.getByText('Add routine'));
    });
    await waitFor(() => {
      expect(saveRoutinesSpy).toHaveBeenCalledTimes(1);
    });
    expect(screen.getByTestId('autosave-status')).toHaveTextContent('error');
    expect(screen.getByTestId('persist-error').textContent).not.toBe('');

    // Retrying failed workout save clears error only after retry succeeds
    await act(async () => {
      fireEvent.click(screen.getByText('Retry save'));
    });
    await waitFor(() => {
      expect(screen.getByTestId('autosave-status')).toHaveTextContent('saved');
      expect(screen.getByTestId('persist-error')).toHaveTextContent('');
    });
  });

  it('validates invalid weight/reps inputs and reverts on blur without silent divergence', () => {
    const active: ActiveWorkoutSession = {
      id: 'act-1',
      routineId: null,
      routineName: 'Test Session',
      date: '2026-12-06',
      startedAt: '2026-12-06T10:00:00.000Z',
      currentExerciseIndex: 0,
      notes: '',
      exercises: [
        {
          id: 'se-1',
          exerciseId: 'barbell-bench-press',
          nameSnapshot: 'Barbell Bench Press',
          targetSets: 1,
          targetReps: 8,
          targetWeight: 60,
          skipped: false,
          notes: '',
          sets: [{ id: 'set-1', type: 'normal', weight: 60, reps: 8, completed: false }],
        },
      ],
    };

    const onChangeActive = vi.fn();

    render(
      <ActiveWorkout
        active={active}
        allExercises={[]}
        sessions={[]}
        timer={createInitialTimerState(90)}
        remainingMs={90_000}
        onChangeActive={onChangeActive}
        onSetCompleted={() => {}}
        onTimerStart={() => {}}
        onTimerPause={() => {}}
        onTimerResume={() => {}}
        onTimerSkip={() => {}}
        onTimerReset={() => {}}
        onTimerSelectDuration={() => {}}
        onTimerUpdatePrefs={() => {}}
        onMinimize={() => {}}
        onFinish={() => {}}
        onDiscard={() => {}}
      />,
    );

    const weightInput = screen.getByLabelText(/Weight in kg for set 1/i) as HTMLInputElement;
    const repsInput = screen.getByLabelText(/Reps for set 1/i) as HTMLInputElement;
    const completeBtn = screen.getByLabelText(/Complete set 1/i) as HTMLButtonElement;

    fireEvent.change(weightInput, { target: { value: '-10' } });
    expect(screen.getByRole('alert')).toHaveTextContent(/Weight must be 0–2000 kg/i);
    expect(completeBtn).toBeDisabled();
    expect(onChangeActive).not.toHaveBeenCalled();

    fireEvent.blur(weightInput);
    expect(weightInput.value).toBe('60');
    expect(completeBtn).not.toBeDisabled();

    fireEvent.change(repsInput, { target: { value: '1500' } });
    expect(screen.getByRole('alert')).toHaveTextContent(/Reps must be 0–999/i);
    expect(completeBtn).toBeDisabled();

    fireEvent.blur(repsInput);
    expect(repsInput.value).toBe('8');
  });

  it('catches rendering errors in ErrorBoundary and displays fallback UI', () => {
    const consoleErr = vi.spyOn(console, 'error').mockImplementation(() => {});
    function BrokenChild(): React.ReactElement {
      throw new Error('Boom during render');
    }

    render(
      <ErrorBoundary>
        <BrokenChild />
      </ErrorBoundary>,
    );

    expect(screen.getByRole('alert')).toHaveTextContent('Something went wrong');
    expect(screen.getByText('Boom during render')).toBeInTheDocument();
    consoleErr.mockRestore();
  });
});
