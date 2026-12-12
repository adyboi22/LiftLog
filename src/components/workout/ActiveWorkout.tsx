import { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  BookOpen,
  Check,
  ChevronDown,
  Clock,
  FileText,
  Flag,
  History,
  Minimize2,
  Plus,
  RefreshCw,
  SkipForward,
  StickyNote,
  Trash2,
  Undo2,
} from 'lucide-react';
import type { UndoAction, UndoToastState } from '../../hooks/useLiftLogStore';
import type { Exercise } from '../../types/exercise';
import type { ActiveWorkoutSession, LoggedSet, SessionExercise, WorkoutSession } from '../../types/session';
import type { RestTimerState } from '../../utils/restTimer';
import type { WakeLockStatus } from '../../utils/wakeLock';
import {
  clearSetRestRecord,
  createLoggedSetId,
  createSessionExerciseFromLibrary,
  formatDuration,
  formatRestDuration,
  getPreviousPerformance,
  getSessionStats,
  recordSetCompletionRest,
} from '../../utils/sessionStorage';
import { MAX_WEIGHT_KG } from '../../utils/storageHelpers';
import UndoToast from '../common/UndoToast';
import ExercisePickerModal from '../exercises/ExercisePickerModal';
import RestTimer from '../timer/RestTimer';

interface ActiveWorkoutProps {
  active: ActiveWorkoutSession;
  allExercises: Exercise[];
  sessions: WorkoutSession[];
  timer: RestTimerState;
  remainingMs: number;
  onChangeActive: (updater: (current: ActiveWorkoutSession) => ActiveWorkoutSession) => void;
  onSetCompleted: () => void;
  onTimerStart: (seconds?: number) => void;
  onTimerPause: () => void;
  onTimerResume: () => void;
  onTimerSkip: () => void;
  onTimerReset: () => void;
  onTimerSelectDuration: (seconds: number, autoRun?: boolean) => void;
  onTimerUpdatePrefs: (changes: Partial<Pick<RestTimerState, 'autoStart' | 'soundEnabled' | 'vibrationEnabled'>>) => void;
  onMinimize: () => void;
  onFinish: (notes: string) => void | Promise<void>;
  onDiscard: () => void;
  autosaveStatus?: 'saved' | 'saving' | 'error';
  persistError?: string | null;
  onRetrySave?: () => void;
  wakeLockStatus?: WakeLockStatus;
  backHandlerRef?: { current: (() => boolean) | null };
  undoToast?: UndoToastState | null;
  onPushUndo?: (action: UndoAction) => void;
  onPerformUndo?: () => void;
  onDismissUndo?: () => void;
}

interface SetRowProps {
  index: number;
  normalNumber: number;
  set: LoggedSet;
  onUpdate: (changes: Partial<LoggedSet>) => void;
  onToggleType: () => void;
  onToggleComplete: () => void;
  onRemove: () => void;
}

function SetRow({
  index,
  normalNumber,
  set,
  onUpdate,
  onToggleType,
  onToggleComplete,
  onRemove,
}: SetRowProps) {
  const [weightText, setWeightText] = useState(set.weight !== null ? String(set.weight) : '');
  const [repsText, setRepsText] = useState(set.reps !== null ? String(set.reps) : '');
  const [weightError, setWeightError] = useState<string | null>(null);
  const [repsError, setRepsError] = useState<string | null>(null);

  useEffect(() => {
    setWeightText(set.weight !== null ? String(set.weight) : '');
    setWeightError(null);
  }, [set.id, set.weight]);

  useEffect(() => {
    setRepsText(set.reps !== null ? String(set.reps) : '');
    setRepsError(null);
  }, [set.id, set.reps]);

  function handleWeightChange(value: string) {
    setWeightText(value);
    const trimmed = value.trim();
    if (trimmed === '') {
      setWeightError(null);
      onUpdate({ weight: null });
      return;
    }
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed) || parsed < 0 || parsed > MAX_WEIGHT_KG) {
      setWeightError(`Weight must be 0–${MAX_WEIGHT_KG} kg`);
      return;
    }
    setWeightError(null);
    onUpdate({ weight: Math.round(parsed * 100) / 100 });
  }

  function handleWeightBlur() {
    if (weightError) {
      setWeightText(set.weight !== null ? String(set.weight) : '');
      setWeightError(null);
    }
  }

  function handleRepsChange(value: string) {
    setRepsText(value);
    const trimmed = value.trim();
    if (trimmed === '') {
      setRepsError(null);
      onUpdate({ reps: null });
      return;
    }
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed) || !Number.isInteger(parsed) || parsed < 0 || parsed > 999) {
      setRepsError('Reps must be 0–999 whole numbers');
      return;
    }
    setRepsError(null);
    onUpdate({ reps: parsed });
  }

  function handleRepsBlur() {
    if (repsError) {
      setRepsText(set.reps !== null ? String(set.reps) : '');
      setRepsError(null);
    }
  }

  const isWarmup = set.type === 'warmup';
  const hasValidationError = Boolean(weightError || repsError);

  return (
    <div className={`set-row-card ${isWarmup ? 'warmup' : 'normal'} ${set.completed ? 'completed' : ''} ${hasValidationError ? 'has-error' : ''}`}>
      <div className="set-row">
        <button
          type="button"
          className={`set-type-toggle ${isWarmup ? 'warmup' : 'normal'}`}
          onClick={onToggleType}
          aria-label={`Set ${index + 1} type: ${isWarmup ? 'Warm-up' : 'Normal'}. Tap to switch.`}
          title="Tap to switch between Warm-up and Normal"
        >
          <span className="set-badge-code">{isWarmup ? 'W' : normalNumber}</span>
          <span className="set-badge-label">{isWarmup ? 'Warm-up' : 'Normal'}</span>
        </button>

        <label className={`set-input-wrap ${weightError ? 'invalid' : ''}`}>
          <span className="sr-only">Weight in kg for set {index + 1}</span>
          <input
            type="number"
            inputMode="decimal"
            step="0.5"
            min={0}
            max={MAX_WEIGHT_KG}
            placeholder="kg"
            value={weightText}
            aria-invalid={weightError ? true : undefined}
            onChange={(event) => handleWeightChange(event.target.value)}
            onBlur={handleWeightBlur}
          />
          <span className="set-unit">kg</span>
        </label>

        <label className={`set-input-wrap ${repsError ? 'invalid' : ''}`}>
          <span className="sr-only">Reps for set {index + 1}</span>
          <input
            type="number"
            inputMode="numeric"
            min={0}
            max={999}
            placeholder="reps"
            value={repsText}
            aria-invalid={repsError ? true : undefined}
            onChange={(event) => handleRepsChange(event.target.value)}
            onBlur={handleRepsBlur}
          />
          <span className="set-unit">reps</span>
        </label>

        <button
          type="button"
          className={`set-check-btn ${set.completed ? 'checked' : ''}`}
          disabled={hasValidationError}
          onClick={onToggleComplete}
          aria-pressed={set.completed}
          aria-label={set.completed ? `Mark set ${index + 1} incomplete` : `Complete set ${index + 1}`}
        >
          <Check size={18} strokeWidth={2.6} />
        </button>

        <button
          type="button"
          className="set-remove-btn"
          onClick={onRemove}
          aria-label={`Remove set ${index + 1}`}
          title="Remove set"
        >
          <Trash2 size={15} />
        </button>
      </div>

      {hasValidationError && (
        <p className="set-row-error" role="alert">
          {[weightError, repsError].filter(Boolean).join(' · ')} (unsaved; reverts to last valid value on blur)
        </p>
      )}

      {set.restDurationSeconds !== undefined && (
        <div className="set-rest-history">
          <Clock size={11} /> Rest recorded: {formatRestDuration(set.restDurationSeconds)}
        </div>
      )}
    </div>
  );
}

export default function ActiveWorkout({
  active,
  allExercises,
  sessions,
  timer,
  remainingMs,
  onChangeActive,
  onSetCompleted,
  onTimerStart,
  onTimerPause,
  onTimerResume,
  onTimerSkip,
  onTimerReset,
  onTimerSelectDuration,
  onTimerUpdatePrefs,
  onMinimize,
  onFinish,
  onDiscard,
  autosaveStatus = 'saved',
  persistError = null,
  onRetrySave,
  wakeLockStatus = 'idle',
  backHandlerRef,
  undoToast = null,
  onPushUndo,
  onPerformUndo,
  onDismissUndo,
}: ActiveWorkoutProps) {
  const [elapsedSeconds, setElapsedSeconds] = useState(() => {
    const started = Date.parse(active.startedAt);
    return Number.isFinite(started) ? Math.max(0, Math.floor((Date.now() - started) / 1000)) : 0;
  });
  const [showInstructions, setShowInstructions] = useState(false);
  const [showWorkoutNotes, setShowWorkoutNotes] = useState(false);
  const [pickerMode, setPickerMode] = useState<'closed' | 'substitute' | 'add'>('closed');
  const [removeExerciseConfirm, setRemoveExerciseConfirm] = useState(false);
  const [finishModalOpen, setFinishModalOpen] = useState(false);
  const [savingFinish, setSavingFinish] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [finishNotes, setFinishNotes] = useState(active.notes);

  useEffect(() => {
    setFinishNotes(active.notes);
  }, [active.id, active.notes]);

  useEffect(() => {
    const updateElapsed = () => {
      const started = Date.parse(active.startedAt);
      if (Number.isFinite(started)) {
        setElapsedSeconds(Math.max(0, Math.floor((Date.now() - started) / 1000)));
      }
    };
    updateElapsed();
    const id = window.setInterval(updateElapsed, 1000);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') updateElapsed();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [active.startedAt]);

  useEffect(() => {
    setShowInstructions(false);
    setRemoveExerciseConfirm(false);
  }, [active.currentExerciseIndex]);

  useEffect(() => {
    if (!backHandlerRef) return;
    backHandlerRef.current = () => {
      if (pickerMode !== 'closed') {
        setPickerMode('closed');
        return true;
      }
      if (confirmDiscard) {
        setConfirmDiscard(false);
        return true;
      }
      if (finishModalOpen) {
        setFinishModalOpen(false);
        return true;
      }
      if (removeExerciseConfirm) {
        setRemoveExerciseConfirm(false);
        return true;
      }
      return false;
    };
    return () => {
      backHandlerRef.current = null;
    };
  }, [backHandlerRef, confirmDiscard, finishModalOpen, pickerMode, removeExerciseConfirm]);

  const exerciseMap = useMemo(
    () => new Map(allExercises.map((ex) => [ex.id, ex])),
    [allExercises],
  );

  const safeIndex = Math.max(0, Math.min(active.exercises.length - 1, active.currentExerciseIndex));
  const currentExercise = active.exercises[safeIndex];
  const liveLibraryExercise = currentExercise ? exerciseMap.get(currentExercise.exerciseId) : undefined;
  const previousPerformance = useMemo(
    () => (currentExercise ? getPreviousPerformance(sessions, currentExercise.exerciseId) : null),
    [sessions, currentExercise],
  );

  const stats = useMemo(() => getSessionStats(active), [active]);

  function updateCurrentExercise(updater: (ex: SessionExercise) => SessionExercise) {
    onChangeActive((session) => ({
      ...session,
      exercises: session.exercises.map((ex, idx) => (idx === safeIndex ? updater(ex) : ex)),
    }));
  }

  function goToExercise(index: number) {
    if (index < 0 || index >= active.exercises.length) return;
    onChangeActive((session) => ({
      ...session,
      currentExerciseIndex: index,
    }));
  }

  function updateSet(setId: string, changes: Partial<LoggedSet>) {
    updateCurrentExercise((ex) => ({
      ...ex,
      sets: ex.sets.map((s) => (s.id === setId ? { ...s, ...changes } : s)),
    }));
  }

  function toggleSetType(setId: string) {
    updateCurrentExercise((ex) => ({
      ...ex,
      sets: ex.sets.map((s) =>
        s.id === setId
          ? { ...s, type: s.type === 'warmup' ? 'normal' : 'warmup' }
          : s,
      ),
    }));
  }

  function toggleSetComplete(setId: string) {
    if (!currentExercise) return;
    const target = currentExercise.sets.find((s) => s.id === setId);
    const becomingComplete = target ? !target.completed : false;
    const nowIso = new Date().toISOString();

    onChangeActive((session) => {
      const updatedExercises = session.exercises.map((ex, idx) => {
        if (idx !== safeIndex) return ex;
        return {
          ...ex,
          skipped: false,
          sets: ex.sets.map((s) =>
            s.id === setId
              ? {
                  ...s,
                  completed: !s.completed,
                  completedAt: !s.completed ? nowIso : undefined,
                }
              : s,
          ),
        };
      });

      const nextSession: ActiveWorkoutSession = {
        ...session,
        exercises: updatedExercises,
      };

      return becomingComplete
        ? recordSetCompletionRest(nextSession, currentExercise.id, setId, nowIso)
        : clearSetRestRecord(nextSession, currentExercise.id, setId);
    });

    if (becomingComplete) {
      onSetCompleted();
    }
  }

  function addSet() {
    updateCurrentExercise((ex) => {
      const last = ex.sets[ex.sets.length - 1];
      return {
        ...ex,
        sets: [
          ...ex.sets,
          {
            id: createLoggedSetId(),
            type: 'normal',
            weight: last ? last.weight : ex.targetWeight,
            reps: last ? last.reps : ex.targetReps,
            completed: false,
          },
        ],
      };
    });
  }

  function removeSet(setId: string) {
    if (!currentExercise) return;
    const setIndex = currentExercise.sets.findIndex((s) => s.id === setId);
    const removedSet = setIndex >= 0 ? currentExercise.sets[setIndex] : null;

    onChangeActive((session) => {
      const cleared = clearSetRestRecord(session, currentExercise.id, setId);
      return {
        ...cleared,
        exercises: cleared.exercises.map((ex, idx) =>
          idx === safeIndex
            ? { ...ex, sets: ex.sets.filter((s) => s.id !== setId) }
            : ex,
        ),
      };
    });

    if (removedSet && onPushUndo) {
      onPushUndo({
        kind: 'active-remove-set',
        label: `Removed set from ${currentExercise.nameSnapshot}`,
        activeWorkoutId: active.id,
        exerciseId: currentExercise.id,
        index: setIndex,
        set: removedSet,
      });
    }
  }

  function toggleSkipCurrent() {
    if (!currentExercise) return;
    const willSkip = !currentExercise.skipped;

    onChangeActive((session) => {
      const updatedExercises = session.exercises.map((ex, idx) =>
        idx === safeIndex ? { ...ex, skipped: willSkip } : ex,
      );
      let nextIndex = session.currentExerciseIndex;
      if (willSkip) {
        const nextActive = updatedExercises.findIndex((ex, idx) => idx > safeIndex && !ex.skipped);
        if (nextActive !== -1) nextIndex = nextActive;
      }
      return {
        ...session,
        exercises: updatedExercises,
        currentExerciseIndex: nextIndex,
      };
    });
  }

  function substituteCurrent(replacement: Exercise) {
    updateCurrentExercise((ex) => ({
      ...ex,
      substitutedFrom: ex.substitutedFrom ?? {
        exerciseId: ex.exerciseId,
        nameSnapshot: ex.nameSnapshot,
      },
      exerciseId: replacement.id,
      nameSnapshot: replacement.name,
      muscleGroupSnapshot: replacement.muscleGroup,
      equipmentSnapshot: replacement.equipment,
      skipped: false,
    }));
    setPickerMode('closed');
  }

  function appendExerciseFromLibrary(exercise: Exercise) {
    const newExercise = createSessionExerciseFromLibrary(exercise);
    onChangeActive((session) => ({
      ...session,
      exercises: [...session.exercises, newExercise],
      currentExerciseIndex: session.exercises.length,
    }));
    setPickerMode('closed');
  }

  function removeCurrentExercise() {
    if (active.exercises.length <= 1 || !currentExercise) return;
    const removedEx = currentExercise;
    const removedIndex = safeIndex;

    onChangeActive((session) => {
      const remaining = session.exercises.filter((ex) => ex.id !== removedEx.id);
      const clearPending = session.pendingRest?.exerciseId === removedEx.id
        ? null
        : session.pendingRest;
      return {
        ...session,
        exercises: remaining,
        currentExerciseIndex: Math.max(0, Math.min(safeIndex, remaining.length - 1)),
        pendingRest: clearPending,
      };
    });
    setRemoveExerciseConfirm(false);

    if (onPushUndo) {
      onPushUndo({
        kind: 'active-remove-exercise',
        label: `Removed "${removedEx.nameSnapshot}" from workout`,
        activeWorkoutId: active.id,
        index: removedIndex,
        exercise: removedEx,
      });
    }
  }

  function moveCurrentExercise(direction: -1 | 1) {
    const targetIndex = safeIndex + direction;
    if (targetIndex < 0 || targetIndex >= active.exercises.length) return;
    onChangeActive((session) => {
      const next = [...session.exercises];
      const [moved] = next.splice(safeIndex, 1);
      next.splice(targetIndex, 0, moved);
      return {
        ...session,
        exercises: next,
        currentExerciseIndex: targetIndex,
      };
    });
  }

  if (!currentExercise) return null;

  const currentCompletedSets = currentExercise.sets.filter((s) => s.completed).length;
  const displayName = liveLibraryExercise ? liveLibraryExercise.name : currentExercise.nameSnapshot;
  const muscle = liveLibraryExercise?.muscleGroup ?? currentExercise.muscleGroupSnapshot;
  const equipment = liveLibraryExercise?.equipment ?? currentExercise.equipmentSnapshot;

  let workingSetCounter = 0;

  return (
    <div className="active-workout-shell">
      <header className="active-topbar">
        <button
          type="button"
          className="icon-button"
          onClick={onMinimize}
          aria-label="Minimize active workout"
          title="Minimize to browse tabs"
        >
          <Minimize2 size={18} />
        </button>

        <div className="active-topbar-center">
          <span className="active-routine-title">{active.routineName}</span>
          <span className="active-elapsed">
            <Clock size={12} /> {formatDuration(elapsedSeconds)}
            {' · '}
            {stats.completedSetsCount}/{stats.plannedSetsCount} sets
            {' · '}
            <span className={`autosave-badge ${autosaveStatus}`}>
              {autosaveStatus === 'saving' ? 'Saving…' : autosaveStatus === 'error' ? 'Save error' : 'Saved'}
            </span>
            {wakeLockStatus === 'active' && (
              <span className="wake-indicator" title="Screen wake lock active"> · Awake</span>
            )}
          </span>
        </div>

        <button
          type="button"
          className="primary-button finish-top-btn"
          onClick={() => {
            setConfirmDiscard(false);
            setFinishModalOpen(true);
          }}
        >
          <Flag size={14} /> Finish
        </button>
      </header>

      <div className="active-workout-body">
        {persistError && (
          <div className="recovery-banner error" role="alert">
            <span>{persistError}</span>
            {onRetrySave && (
              <button type="button" className="secondary-button retry-save-btn" onClick={onRetrySave}>
                Retry
              </button>
            )}
          </div>
        )}

        <div className="exercise-stepper-row">
          <div className="exercise-stepper" role="tablist" aria-label="Workout exercises">
            {active.exercises.map((ex, idx) => {
              const doneSets = ex.sets.filter((s) => s.completed).length;
              const isDone = !ex.skipped && doneSets >= ex.targetSets && ex.targetSets > 0;
              const isCurrent = idx === safeIndex;
              const label = exerciseMap.get(ex.exerciseId)?.name ?? ex.nameSnapshot;
              return (
                <button
                  key={ex.id}
                  type="button"
                  role="tab"
                  aria-selected={isCurrent}
                  className={[
                    'stepper-pill',
                    isCurrent ? 'current' : '',
                    isDone ? 'done' : '',
                    ex.skipped ? 'skipped' : '',
                  ].filter(Boolean).join(' ')}
                  onClick={() => goToExercise(idx)}
                >
                  <span className="stepper-num">{isDone ? '✓' : idx + 1}</span>
                  <span className="stepper-name">{label}</span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            className="stepper-add-btn"
            onClick={() => setPickerMode('add')}
            aria-label="Add exercise to workout"
            title="Add exercise"
          >
            <Plus size={15} /> Add
          </button>
        </div>

        <RestTimer
          timer={timer}
          remainingMs={remainingMs}
          onStart={onTimerStart}
          onPause={onTimerPause}
          onResume={onTimerResume}
          onSkip={onTimerSkip}
          onReset={onTimerReset}
          onSelectDuration={onTimerSelectDuration}
          onUpdatePrefs={onTimerUpdatePrefs}
        />

        <section className={`active-exercise-card ${currentExercise.skipped ? 'is-skipped' : ''}`}>
          <div className="active-exercise-header">
            <div className="active-exercise-title-block">
              <div className="active-exercise-eyebrow-row">
                <span className="eyebrow">
                  EXERCISE {safeIndex + 1} OF {active.exercises.length}
                </span>
                <div className="active-reorder-controls" role="group" aria-label="Reorder exercise">
                  <button
                    type="button"
                    className="mini-icon-btn"
                    disabled={safeIndex === 0}
                    onClick={() => moveCurrentExercise(-1)}
                    aria-label="Move exercise earlier"
                    title="Move exercise earlier"
                  >
                    <ArrowUp size={13} />
                  </button>
                  <button
                    type="button"
                    className="mini-icon-btn"
                    disabled={safeIndex === active.exercises.length - 1}
                    onClick={() => moveCurrentExercise(1)}
                    aria-label="Move exercise later"
                    title="Move exercise later"
                  >
                    <ArrowDown size={13} />
                  </button>
                </div>
              </div>
              <h1>{displayName}</h1>
              <div className="exercise-tags">
                {muscle && <span className="tag equipment">{muscle}</span>}
                {equipment && <span className="tag equipment">{equipment}</span>}
                {currentExercise.substitutedFrom && (
                  <span className="tag custom">
                    Substituted for {currentExercise.substitutedFrom.nameSnapshot}
                  </span>
                )}
                {!liveLibraryExercise && (
                  <span className="tag deleted-ref">Removed from library</span>
                )}
                {currentExercise.skipped && (
                  <span className="status-pill planned">Skipped</span>
                )}
              </div>
            </div>
          </div>

          <div className="active-target-bar">
            <div>
              <span className="target-label">Target</span>
              <strong>
                {currentExercise.targetSets} sets × {currentExercise.targetReps} reps
                {currentExercise.targetWeight !== null ? ` · ${currentExercise.targetWeight} kg` : ''}
              </strong>
            </div>
            <div className="active-set-progress">
              <span className="target-label">Progress</span>
              <strong>
                {currentCompletedSets} / {currentExercise.targetSets} sets
              </strong>
            </div>
          </div>

          <div className="active-exercise-tools">
            {liveLibraryExercise && (
              <button
                type="button"
                className="tool-chip-btn"
                aria-expanded={showInstructions}
                onClick={() => setShowInstructions((prev) => !prev)}
              >
                <BookOpen size={14} /> How to
                <ChevronDown size={14} className={showInstructions ? 'rotated' : ''} />
              </button>
            )}
            <button
              type="button"
              className="tool-chip-btn"
              onClick={() => setPickerMode('substitute')}
            >
              <RefreshCw size={14} /> Substitute
            </button>
            <button
              type="button"
              className={`tool-chip-btn ${currentExercise.skipped ? 'active-warn' : ''}`}
              onClick={toggleSkipCurrent}
            >
              {currentExercise.skipped ? <><Undo2 size={14} /> Unskip</> : <><SkipForward size={14} /> Skip</>}
            </button>
            <button
              type="button"
              className="tool-chip-btn danger-chip"
              disabled={active.exercises.length <= 1}
              onClick={() => setRemoveExerciseConfirm(true)}
              title={active.exercises.length <= 1 ? 'At least one exercise is required in an active workout' : 'Remove exercise from workout'}
            >
              <Trash2 size={14} /> Remove
            </button>
            <button
              type="button"
              className={`tool-chip-btn ${active.notes.trim() ? 'has-note' : ''}`}
              aria-expanded={showWorkoutNotes}
              onClick={() => setShowWorkoutNotes((prev) => !prev)}
            >
              <FileText size={14} /> Workout notes
            </button>
          </div>

          {showWorkoutNotes && (
            <label className="workout-notes-drawer">
              <span className="exercise-notes-label">
                <FileText size={13} /> Overall workout notes <span className="optional">(optional)</span>
              </span>
              <textarea
                value={active.notes}
                onChange={(event) => {
                  const val = event.target.value;
                  setFinishNotes(val);
                  onChangeActive((session) => ({ ...session, notes: val }));
                }}
                placeholder="Overall session notes (energy, sleep, gym setup...)"
                rows={2}
                maxLength={500}
              />
            </label>
          )}

          {showInstructions && liveLibraryExercise && (
            <div className="active-instructions-drawer">
              {liveLibraryExercise.description && <p>{liveLibraryExercise.description}</p>}
              {liveLibraryExercise.instructions.length > 0 && (
                <ol className="exercise-steps">
                  {liveLibraryExercise.instructions.map((step, idx) => (
                    <li key={idx}>{step}</li>
                  ))}
                </ol>
              )}
            </div>
          )}

          <div className="previous-performance-box">
            <div className="prev-perf-header">
              <History size={14} />
              <span>Previous performance</span>
              {previousPerformance && <span className="prev-perf-date">{previousPerformance.date}</span>}
            </div>
            {previousPerformance ? (
              <ul className="prev-perf-list">
                {previousPerformance.sets.map((s) => (
                  <li key={s.setNumber}>
                    {s.type === 'warmup' ? 'Warm-up' : `Set ${s.setNumber}`}:{' '}
                    <strong>
                      {s.weight !== null ? `${s.weight} kg` : 'Bodyweight'} × {s.reps ?? 0} reps
                    </strong>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="prev-perf-empty">No previous performance recorded for this exercise yet.</p>
            )}
          </div>

          <div className="sets-section">
            <div className="sets-header">
              <span>TYPE</span>
              <span>WEIGHT</span>
              <span>REPS</span>
              <span>DONE</span>
              <span className="sr-only">Remove</span>
            </div>

            {currentExercise.sets.length === 0 ? (
              <p className="empty-sets-msg">No sets logged. Tap &ldquo;Add set&rdquo; below to log a set.</p>
            ) : (
              <div className="sets-list">
                {currentExercise.sets.map((set, idx) => {
                  if (set.type !== 'warmup') workingSetCounter += 1;
                  return (
                    <SetRow
                      key={set.id}
                      index={idx}
                      normalNumber={workingSetCounter}
                      set={set}
                      onUpdate={(changes) => updateSet(set.id, changes)}
                      onToggleType={() => toggleSetType(set.id)}
                      onToggleComplete={() => toggleSetComplete(set.id)}
                      onRemove={() => removeSet(set.id)}
                    />
                  );
                })}
              </div>
            )}

            <button type="button" className="secondary-button add-set-btn" onClick={addSet}>
              <Plus size={16} /> Add set
            </button>
          </div>

          <label className="exercise-notes-field">
            <span className="exercise-notes-label">
              <StickyNote size={13} /> Exercise notes <span className="optional">(optional)</span>
            </span>
            <textarea
              value={currentExercise.notes}
              onChange={(event) => updateCurrentExercise((ex) => ({ ...ex, notes: event.target.value }))}
              placeholder={`Notes for ${displayName} (seat height, grip, RPE...)`}
              rows={2}
              maxLength={500}
            />
          </label>
        </section>

        <div className="active-nav-footer">
          <button
            type="button"
            className="secondary-button active-nav-btn"
            disabled={safeIndex === 0}
            onClick={() => goToExercise(safeIndex - 1)}
          >
            <ArrowLeft size={16} /> Previous
          </button>

          {safeIndex < active.exercises.length - 1 ? (
            <button
              type="button"
              className="primary-button active-nav-btn"
              onClick={() => goToExercise(safeIndex + 1)}
            >
              Next exercise <ArrowRight size={16} />
            </button>
          ) : (
            <button
              type="button"
              className="primary-button active-nav-btn"
              onClick={() => {
                setConfirmDiscard(false);
                setFinishModalOpen(true);
              }}
            >
              <Flag size={16} /> Finish workout
            </button>
          )}
        </div>
      </div>

      {pickerMode !== 'closed' && (
        <ExercisePickerModal
          allExercises={allExercises}
          title={pickerMode === 'add' ? 'Add exercise to workout' : 'Substitute exercise'}
          subtitle={
            pickerMode === 'add'
              ? 'Choose an exercise from your library to append to this active session.'
              : `Choose a replacement for ${displayName}.`
          }
          addedExerciseIds={pickerMode === 'add' ? active.exercises.map((e) => e.exerciseId) : []}
          onSelect={(exercise) => {
            if (pickerMode === 'add') {
              appendExerciseFromLibrary(exercise);
            } else {
              substituteCurrent(exercise);
            }
          }}
          onClose={() => setPickerMode('closed')}
        />
      )}

      {removeExerciseConfirm && (
        <div
          className="modal-backdrop"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setRemoveExerciseConfirm(false);
          }}
        >
          <div className="confirm-dialog" role="dialog" aria-modal="true" aria-labelledby="remove-ex-title">
            <span className="eyebrow">REMOVE EXERCISE</span>
            <h2 id="remove-ex-title">Remove &ldquo;{displayName}&rdquo;?</h2>
            <p>
              This exercise and any sets entered for it in this session will be removed. Your saved routine template will not be modified.
            </p>
            <div className="form-actions">
              <button type="button" className="secondary-button" onClick={() => setRemoveExerciseConfirm(false)}>
                Cancel
              </button>
              <button type="button" className="danger-button" onClick={removeCurrentExercise}>
                Remove exercise
              </button>
            </div>
          </div>
        </div>
      )}

      {finishModalOpen && (
        <div
          className="modal-backdrop"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setFinishModalOpen(false);
          }}
        >
          <div className="confirm-dialog finish-dialog" role="dialog" aria-modal="true" aria-labelledby="finish-workout-title">
            <span className="eyebrow">COMPLETE SESSION</span>
            <h2 id="finish-workout-title">Finish &ldquo;{active.routineName}&rdquo;?</h2>

            <div className="finish-stats-grid">
              <div>
                <span>Duration</span>
                <strong>{formatDuration(elapsedSeconds)}</strong>
              </div>
              <div>
                <span>Exercises</span>
                <strong>{stats.completedExercises.length} / {active.exercises.length}</strong>
              </div>
              <div>
                <span>Completed sets</span>
                <strong>{stats.completedSetsCount}</strong>
              </div>
              <div>
                <span>Skipped</span>
                <strong>{stats.skippedExercises.length}</strong>
              </div>
            </div>

            {stats.completedSetsCount === 0 && (
              <p className="routine-warning">
                No sets are marked completed yet. Mark at least one set or add workout notes before saving.
              </p>
            )}

            <label className="field-label">
              Session notes <span className="optional">(optional)</span>
              <textarea
                value={finishNotes}
                onChange={(event) => {
                  const val = event.target.value;
                  setFinishNotes(val);
                  onChangeActive((session) => ({ ...session, notes: val }));
                }}
                placeholder="How did this session feel?"
                rows={2}
                maxLength={500}
              />
            </label>

            {!confirmDiscard ? (
              <div className="finish-actions-stack">
                <div className="form-actions">
                  <button type="button" className="secondary-button" onClick={() => setFinishModalOpen(false)}>
                    Keep training
                  </button>
                  <button
                    type="button"
                    className="primary-button"
                    disabled={savingFinish}
                    onClick={async () => {
                      if (savingFinish) return;
                      setSavingFinish(true);
                      try {
                        await onFinish(finishNotes);
                        setFinishModalOpen(false);
                      } finally {
                        setSavingFinish(false);
                      }
                    }}
                  >
                    <Check size={16} /> {savingFinish ? 'Saving…' : 'Save & finish'}
                  </button>
                </div>
                <button
                  type="button"
                  className="text-action delete-action discard-link"
                  onClick={() => setConfirmDiscard(true)}
                >
                  <Trash2 size={13} /> Discard active workout
                </button>
              </div>
            ) : (
              <div className="discard-confirm-box">
                <p>Discard this in-progress workout without saving?</p>
                <div className="form-actions">
                  <button type="button" className="secondary-button" onClick={() => setConfirmDiscard(false)}>
                    Back
                  </button>
                  <button
                    type="button"
                    className="danger-button"
                    onClick={() => {
                      setFinishModalOpen(false);
                      onDiscard();
                    }}
                  >
                    Discard workout
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
      {undoToast && onPerformUndo && onDismissUndo && (
        <UndoToast toast={undoToast} onUndo={onPerformUndo} onDismiss={onDismissUndo} />
      )}
    </div>
  );
}
