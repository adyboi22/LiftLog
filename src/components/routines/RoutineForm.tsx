import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  CirclePlus,
  GripVertical,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import type { Exercise } from '../../types/exercise';
import type { Routine, RoutineExercise, RoutineFormData } from '../../types/routine';
import { createRoutineExerciseId, ROUTINE_LIMITS } from '../../utils/routineStorage';
import ExercisePickerModal from '../exercises/ExercisePickerModal';

interface RoutineFormProps {
  routine?: Routine;
  allExercises: Exercise[];
  onSave: (data: RoutineFormData) => void;
  onClose: () => void;
  backHandlerRef?: { current: (() => boolean) | null };
}

interface DraftExercise {
  id: string;
  exerciseId: string;
  nameSnapshot: string;
  muscleGroupSnapshot?: Exercise['muscleGroup'];
  equipmentSnapshot?: Exercise['equipment'];
  targetSetsInput: string;
  targetRepsInput: string;
  targetWeightInput: string;
}

function toDraft(item: RoutineExercise): DraftExercise {
  return {
    id: item.id,
    exerciseId: item.exerciseId,
    nameSnapshot: item.nameSnapshot,
    muscleGroupSnapshot: item.muscleGroupSnapshot,
    equipmentSnapshot: item.equipmentSnapshot,
    targetSetsInput: String(item.targetSets),
    targetRepsInput: String(item.targetReps),
    targetWeightInput: item.targetWeight !== null ? String(item.targetWeight) : '',
  };
}

export default function RoutineForm({ routine, allExercises, onSave, onClose, backHandlerRef }: RoutineFormProps) {
  const [name, setName] = useState(routine?.name ?? '');
  const [notes, setNotes] = useState(routine?.notes ?? '');
  const [items, setItems] = useState<DraftExercise[]>(() =>
    routine ? routine.exercises.map(toDraft) : [],
  );
  const [nameError, setNameError] = useState('');
  const [itemError, setItemError] = useState('');
  const [pickerMode, setPickerMode] = useState<'closed' | { type: 'add' } | { type: 'replace'; draftId: string }>('closed');
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const nameRef = useRef<HTMLInputElement>(null);

  const exerciseMap = useMemo(
    () => new Map(allExercises.map((ex) => [ex.id, ex])),
    [allExercises],
  );

  useEffect(() => {
    nameRef.current?.focus();
  }, []);

  useEffect(() => {
    if (pickerMode !== 'closed') return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose();
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [onClose, pickerMode]);

  useEffect(() => {
    if (!backHandlerRef) return;
    backHandlerRef.current = () => {
      if (pickerMode !== 'closed') {
        setPickerMode('closed');
        return true;
      }
      return false;
    };
    return () => {
      backHandlerRef.current = null;
    };
  }, [backHandlerRef, pickerMode]);

  function addExerciseFromLibrary(exercise: Exercise) {
    setItems((current) => [
      ...current,
      {
        id: createRoutineExerciseId(),
        exerciseId: exercise.id,
        nameSnapshot: exercise.name,
        muscleGroupSnapshot: exercise.muscleGroup,
        equipmentSnapshot: exercise.equipment,
        targetSetsInput: '3',
        targetRepsInput: '10',
        targetWeightInput: '',
      },
    ]);
    setItemError('');
  }

  function replaceExerciseFromLibrary(draftId: string, exercise: Exercise) {
    setItems((current) =>
      current.map((item) =>
        item.id === draftId
          ? {
              ...item,
              exerciseId: exercise.id,
              nameSnapshot: exercise.name,
              muscleGroupSnapshot: exercise.muscleGroup,
              equipmentSnapshot: exercise.equipment,
            }
          : item,
      ),
    );
  }

  function updateDraft(id: string, changes: Partial<DraftExercise>) {
    setItems((current) => current.map((item) => (item.id === id ? { ...item, ...changes } : item)));
    setItemError('');
  }

  function removeDraft(id: string) {
    setItems((current) => current.filter((item) => item.id !== id));
    setItemError('');
  }

  function moveDraft(fromIndex: number, toIndex: number) {
    if (toIndex < 0 || toIndex >= items.length || fromIndex === toIndex) return;
    setItems((current) => {
      const next = [...current];
      const [moved] = next.splice(fromIndex, 1);
      next.splice(toIndex, 0, moved);
      return next;
    });
  }

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cleanName = name.trim();
    if (!cleanName) {
      setNameError('Enter a name for this routine.');
      nameRef.current?.focus();
      return;
    }

    const parsedExercises: RoutineExercise[] = [];
    for (let i = 0; i < items.length; i += 1) {
      const item = items[i];
      const sets = Number(item.targetSetsInput);
      const reps = Number(item.targetRepsInput);
      if (!Number.isInteger(sets) || sets < 1 || sets > ROUTINE_LIMITS.maxSets) {
        setItemError(`"${item.nameSnapshot}": target sets must be a whole number between 1 and ${ROUTINE_LIMITS.maxSets}.`);
        return;
      }
      if (!Number.isInteger(reps) || reps < 1 || reps > ROUTINE_LIMITS.maxReps) {
        setItemError(`"${item.nameSnapshot}": target reps must be a whole number between 1 and ${ROUTINE_LIMITS.maxReps}.`);
        return;
      }

      const trimmedWeight = item.targetWeightInput.trim();
      let targetWeight: number | null = null;
      if (trimmedWeight !== '') {
        const parsedWeight = Number(trimmedWeight);
        if (!Number.isFinite(parsedWeight) || parsedWeight < 0) {
          setItemError(`"${item.nameSnapshot}": target weight must be 0 or higher.`);
          return;
        }
        targetWeight = Math.round(parsedWeight * 100) / 100;
      }

      const live = exerciseMap.get(item.exerciseId);
      parsedExercises.push({
        id: item.id,
        exerciseId: item.exerciseId,
        nameSnapshot: live ? live.name : item.nameSnapshot,
        muscleGroupSnapshot: live ? live.muscleGroup : item.muscleGroupSnapshot,
        equipmentSnapshot: live ? live.equipment : item.equipmentSnapshot,
        targetSets: sets,
        targetReps: reps,
        targetWeight,
      });
    }

    onSave({
      name: cleanName.slice(0, ROUTINE_LIMITS.name),
      notes: notes.trim().slice(0, ROUTINE_LIMITS.notes),
      exercises: parsedExercises,
    });
  }

  return (
    <>
      <div
        className="modal-backdrop"
        role="presentation"
        onMouseDown={(event) => {
          if (event.target === event.currentTarget) onClose();
        }}
      >
        <form
          className="workout-form routine-form"
          role="dialog"
          aria-modal="true"
          aria-labelledby="routine-form-title"
          onSubmit={submit}
          noValidate
        >
          <div className="form-heading">
            <div>
              <span className="eyebrow">{routine ? 'EDIT ROUTINE' : 'NEW ROUTINE'}</span>
              <h2 id="routine-form-title">{routine ? 'Edit routine' : 'Create custom routine'}</h2>
            </div>
            <button type="button" className="icon-button" aria-label="Close form" onClick={onClose}>
              <X size={18} />
            </button>
          </div>

          <label className="field-label">
            Routine name
            <input
              ref={nameRef}
              value={name}
              onChange={(event) => {
                setName(event.target.value);
                setNameError('');
              }}
              placeholder="e.g. Upper Strength A, Full Body Express"
              maxLength={ROUTINE_LIMITS.name}
              aria-invalid={nameError ? true : undefined}
              aria-describedby={nameError ? 'routine-name-error' : undefined}
              required
            />
            {nameError && <span id="routine-name-error" className="field-error" role="alert">{nameError}</span>}
          </label>

          <label className="field-label">
            Notes <span className="optional">(optional)</span>
            <textarea
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              placeholder="Focus areas, warm-up reminders, or pacing notes..."
              rows={2}
              maxLength={ROUTINE_LIMITS.notes}
            />
          </label>

          <div className="routine-builder-header">
            <div>
              <span className="field-label-inline">Exercises ({items.length})</span>
              <p className="routine-builder-hint">Reorder by dragging or using the arrow controls.</p>
            </div>
            <button
              type="button"
              className="secondary-button"
              onClick={() => setPickerMode({ type: 'add' })}
            >
              <CirclePlus size={15} /> Add exercise
            </button>
          </div>

          {itemError && <p className="field-error routine-error-banner" role="alert">{itemError}</p>}

          {items.length === 0 ? (
            <div className="empty-day routine-empty-items">
              <strong>No exercises added yet</strong>
              <p>You can save an empty routine as a draft, or add exercises from your library now.</p>
              <button
                type="button"
                className="secondary-button"
                onClick={() => setPickerMode({ type: 'add' })}
              >
                <CirclePlus size={15} /> Browse exercise library
              </button>
            </div>
          ) : (
            <div className="routine-draft-list">
              {items.map((item, index) => {
                const live = exerciseMap.get(item.exerciseId);
                const isDeletedFromLibrary = !live;
                const displayName = live ? live.name : item.nameSnapshot;
                const muscle = live?.muscleGroup ?? item.muscleGroupSnapshot;
                const equipment = live?.equipment ?? item.equipmentSnapshot;

                return (
                  <div
                    key={item.id}
                    className={`routine-draft-item ${dragIndex === index ? 'dragging' : ''}`}
                    draggable
                    onDragStart={() => setDragIndex(index)}
                    onDragOver={(event) => event.preventDefault()}
                    onDrop={() => {
                      if (dragIndex !== null) moveDraft(dragIndex, index);
                      setDragIndex(null);
                    }}
                    onDragEnd={() => setDragIndex(null)}
                  >
                    <div className="routine-draft-top">
                      <span className="drag-handle" aria-hidden="true" title="Drag to reorder">
                        <GripVertical size={16} />
                      </span>
                      <div className="routine-draft-title">
                        <strong>{index + 1}. {displayName}</strong>
                        <div className="exercise-tags">
                          {muscle && <span className="tag equipment">{muscle}</span>}
                          {equipment && <span className="tag equipment">{equipment}</span>}
                          {isDeletedFromLibrary && (
                            <span className="tag deleted-ref">Removed from library</span>
                          )}
                        </div>
                      </div>
                      <div className="routine-draft-actions">
                        <button
                          type="button"
                          className="mini-icon-btn"
                          onClick={() => moveDraft(index, index - 1)}
                          disabled={index === 0}
                          aria-label={`Move ${displayName} up`}
                          title="Move up"
                        >
                          <ArrowUp size={14} />
                        </button>
                        <button
                          type="button"
                          className="mini-icon-btn"
                          onClick={() => moveDraft(index, index + 1)}
                          disabled={index === items.length - 1}
                          aria-label={`Move ${displayName} down`}
                          title="Move down"
                        >
                          <ArrowDown size={14} />
                        </button>
                        <button
                          type="button"
                          className="mini-icon-btn"
                          onClick={() => setPickerMode({ type: 'replace', draftId: item.id })}
                          aria-label={`Replace ${displayName}`}
                          title="Replace exercise"
                        >
                          <RefreshCw size={14} />
                        </button>
                        <button
                          type="button"
                          className="mini-icon-btn danger"
                          onClick={() => removeDraft(item.id)}
                          aria-label={`Remove ${displayName}`}
                          title="Remove"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>

                    <div className="routine-targets-grid">
                      <label className="target-field">
                        <span>Target sets</span>
                        <input
                          type="number"
                          inputMode="numeric"
                          min={1}
                          max={ROUTINE_LIMITS.maxSets}
                          value={item.targetSetsInput}
                          onChange={(event) => updateDraft(item.id, { targetSetsInput: event.target.value })}
                        />
                      </label>
                      <label className="target-field">
                        <span>Target reps</span>
                        <input
                          type="number"
                          inputMode="numeric"
                          min={1}
                          max={ROUTINE_LIMITS.maxReps}
                          value={item.targetRepsInput}
                          onChange={(event) => updateDraft(item.id, { targetRepsInput: event.target.value })}
                        />
                      </label>
                      <label className="target-field">
                        <span>Weight (kg, opt.)</span>
                        <input
                          type="number"
                          inputMode="decimal"
                          step="0.5"
                          min={0}
                          placeholder="—"
                          value={item.targetWeightInput}
                          onChange={(event) => updateDraft(item.id, { targetWeightInput: event.target.value })}
                        />
                      </label>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <div className="form-actions">
            <button type="button" className="secondary-button" onClick={onClose}>Cancel</button>
            <button type="submit" className="primary-button">
              {routine ? 'Save routine' : 'Create routine'}
            </button>
          </div>
        </form>
      </div>

      {pickerMode !== 'closed' && (
        <ExercisePickerModal
          allExercises={allExercises}
          title={pickerMode.type === 'add' ? 'Add exercises to routine' : 'Replace exercise'}
          subtitle={pickerMode.type === 'add' ? 'Tap any exercise to add it to this routine.' : 'Choose a replacement exercise from your library.'}
          addedExerciseIds={items.map((item) => item.exerciseId)}
          keepOpenOnSelect={pickerMode.type === 'add'}
          onSelect={(exercise) => {
            if (pickerMode.type === 'add') {
              addExerciseFromLibrary(exercise);
            } else {
              replaceExerciseFromLibrary(pickerMode.draftId, exercise);
            }
          }}
          onClose={() => setPickerMode('closed')}
        />
      )}
    </>
  );
}
