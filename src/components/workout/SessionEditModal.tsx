import { useCallback, useEffect, useState } from 'react';
import { Save, X } from 'lucide-react';
import type { LoggedSet, SessionExercise, WorkoutSession } from '../../types/session';
import { inferWorkoutType } from '../../utils/sessionStorage';
import { isValidDateKey, MAX_WEIGHT_KG } from '../../utils/storageHelpers';

interface SessionEditModalProps {
  session: WorkoutSession;
  onSave: (updated: WorkoutSession) => void | Promise<void>;
  onClose: () => void;
}

interface SessionEditSetRowProps {
  index: number;
  set: LoggedSet;
  onUpdate: (changes: Partial<LoggedSet>) => void;
  onValidationChange: (setId: string, hasError: boolean) => void;
}

function SessionEditSetRow({
  index,
  set,
  onUpdate,
  onValidationChange,
}: SessionEditSetRowProps) {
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

  useEffect(() => {
    onValidationChange(set.id, Boolean(weightError || repsError));
    return () => onValidationChange(set.id, false);
  }, [onValidationChange, repsError, set.id, weightError]);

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

  const rowError = [weightError, repsError].filter(Boolean).join(' · ');

  return (
    <div className="session-edit-set-wrap">
      <div className="session-edit-set-row">
        <button
          type="button"
          className={`set-type-toggle ${set.type === 'warmup' ? 'warmup' : 'normal'}`}
          onClick={() =>
            onUpdate({ type: set.type === 'warmup' ? 'normal' : 'warmup' })
          }
          title="Toggle warm-up or working set"
        >
          {set.type === 'warmup' ? 'W' : `#${index + 1}`}
        </button>

        <input
          type="number"
          inputMode="decimal"
          step="0.5"
          min={0}
          max={MAX_WEIGHT_KG}
          aria-label={`Set ${index + 1} weight (kg)`}
          aria-invalid={weightError ? true : undefined}
          placeholder="kg"
          value={weightText}
          onChange={(e) => handleWeightChange(e.target.value)}
          onBlur={handleWeightBlur}
        />

        <input
          type="number"
          inputMode="numeric"
          step="1"
          min={0}
          max={999}
          aria-label={`Set ${index + 1} reps`}
          aria-invalid={repsError ? true : undefined}
          placeholder="reps"
          value={repsText}
          onChange={(e) => handleRepsChange(e.target.value)}
          onBlur={handleRepsBlur}
        />

        <label className="inline-check-label">
          <input
            type="checkbox"
            checked={set.completed}
            onChange={(e) => onUpdate({ completed: e.target.checked })}
          />
          Done
        </label>
      </div>
      {rowError && (
        <p className="set-row-error" role="alert">
          {rowError} (reverts to last valid value on blur)
        </p>
      )}
    </div>
  );
}

export default function SessionEditModal({ session, onSave, onClose }: SessionEditModalProps) {
  const [routineName, setRoutineName] = useState(session.routineName);
  const [date, setDate] = useState(session.date);
  const [notes, setNotes] = useState(session.notes);
  const [exercises, setExercises] = useState<SessionExercise[]>(() =>
    session.exercises.map((ex) => ({
      ...ex,
      sets: ex.sets.map((s) => ({ ...s })),
    })),
  );
  const [invalidSetIds, setInvalidSetIds] = useState<Set<string>>(() => new Set());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose();
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const handleSetValidationChange = useCallback((setId: string, hasError: boolean) => {
    setInvalidSetIds((prev) => {
      if (hasError && prev.has(setId)) return prev;
      if (!hasError && !prev.has(setId)) return prev;
      const next = new Set(prev);
      if (hasError) next.add(setId);
      else next.delete(setId);
      return next;
    });
  }, []);

  function updateExerciseNote(exId: string, value: string) {
    setExercises((prev) =>
      prev.map((ex) => (ex.id === exId ? { ...ex, notes: value } : ex)),
    );
  }

  function updateSet(exId: string, setId: string, changes: Partial<LoggedSet>) {
    setExercises((prev) =>
      prev.map((ex) =>
        ex.id === exId
          ? { ...ex, sets: ex.sets.map((s) => (s.id === setId ? { ...s, ...changes } : s)) }
          : ex,
      ),
    );
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const trimmedName = routineName.trim();
    if (!trimmedName) {
      setError('Workout name cannot be empty.');
      return;
    }
    if (!isValidDateKey(date)) {
      setError('Please enter a valid date.');
      return;
    }

    const activeSetIds = new Set(
      exercises.filter((ex) => !ex.skipped).flatMap((ex) => ex.sets.map((s) => s.id)),
    );
    const hasInvalidActiveSet = [...invalidSetIds].some((id) => activeSetIds.has(id));
    if (hasInvalidActiveSet) {
      setError('Please enter valid weights and repetitions before saving.');
      return;
    }

    setSaving(true);
    setError(null);
    const updated: WorkoutSession = {
      ...session,
      routineName: trimmedName,
      workoutType: inferWorkoutType(trimmedName),
      date,
      notes: notes.trim().slice(0, 500),
      exercises,
    };
    await onSave(updated);
    setSaving(false);
  }

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <form className="workout-form summary-modal session-edit-modal" noValidate onSubmit={handleSubmit}>
        <div className="form-heading">
          <div>
            <span className="eyebrow">EDIT HISTORICAL SESSION</span>
            <h2>Update workout log</h2>
          </div>
          <button type="button" className="icon-button" aria-label="Close session editor" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <label className="field-label">
          Workout title
          <input
            value={routineName}
            onChange={(e) => setRoutineName(e.target.value)}
            maxLength={60}
            required
          />
        </label>

        <label className="field-label">
          Workout date
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            required
          />
        </label>

        <label className="field-label">
          Session notes
          <textarea
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            maxLength={500}
          />
        </label>

        <div className="session-edit-exercises">
          {exercises.map((ex) => (
            <div key={ex.id} className="session-edit-ex-card">
              <div className="summary-exercise-head">
                <strong>{ex.nameSnapshot}</strong>
                <label className="inline-check-label">
                  <input
                    type="checkbox"
                    checked={ex.skipped}
                    onChange={(e) =>
                      setExercises((prev) =>
                        prev.map((item) => (item.id === ex.id ? { ...item, skipped: e.target.checked } : item)),
                      )
                    }
                  />
                  Skipped
                </label>
              </div>

              <input
                type="text"
                className="session-edit-note-input"
                aria-label={`${ex.nameSnapshot} notes`}
                placeholder="Exercise notes..."
                value={ex.notes}
                onChange={(e) => updateExerciseNote(ex.id, e.target.value)}
                maxLength={500}
              />

              {!ex.skipped && (
                <div className="session-edit-sets">
                  {ex.sets.map((s, idx) => (
                    <SessionEditSetRow
                      key={s.id}
                      index={idx}
                      set={s}
                      onUpdate={(changes) => updateSet(ex.id, s.id, changes)}
                      onValidationChange={handleSetValidationChange}
                    />
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>

        {error && <p className="field-error" role="alert">{error}</p>}

        <div className="form-actions">
          <button type="button" className="secondary-button" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="primary-button" disabled={saving}>
            <Save size={15} /> {saving ? 'Saving…' : 'Save changes'}
          </button>
        </div>
      </form>
    </div>
  );
}
