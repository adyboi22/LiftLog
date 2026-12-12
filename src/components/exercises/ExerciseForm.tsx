import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import {
  EQUIPMENT_TYPES,
  MUSCLE_GROUPS,
  isEquipment,
  isMuscleGroup,
  type CustomExercise,
  type Exercise,
  type ExerciseFormData,
} from '../../types/exercise';
import { LIMITS } from '../../utils/exerciseStorage';
import { findDuplicate, parseInstructions } from '../../utils/exerciseUtils';

interface ExerciseFormProps {
  /** Set when editing an existing custom exercise. */
  exercise?: CustomExercise;
  /** Pre-fills the name, for example from a search that found nothing. */
  initialName?: string;
  /** Every exercise in the library, used to catch duplicates. */
  allExercises: Exercise[];
  onSave: (data: ExerciseFormData) => void;
  onClose: () => void;
}

export default function ExerciseForm({ exercise, initialName = '', allExercises, onSave, onClose }: ExerciseFormProps) {
  const [name, setName] = useState(exercise?.name ?? initialName);
  const [muscleGroup, setMuscleGroup] = useState<string>(exercise?.muscleGroup ?? '');
  const [equipment, setEquipment] = useState<string>(exercise?.equipment ?? '');
  const [description, setDescription] = useState(exercise?.description ?? '');
  const [instructions, setInstructions] = useState(exercise?.instructions.join('\n') ?? '');
  const [nameError, setNameError] = useState('');
  const nameRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    nameRef.current?.focus();
  }, []);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose();
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cleanName = name.trim();

    if (!cleanName) {
      setNameError('Enter a name for the exercise.');
      nameRef.current?.focus();
      return;
    }
    if (!isMuscleGroup(muscleGroup) || !isEquipment(equipment)) return;

    if (findDuplicate(allExercises, cleanName, equipment, exercise?.id)) {
      setNameError(`An exercise called "${cleanName}" with ${equipment.toLowerCase()} already exists.`);
      nameRef.current?.focus();
      return;
    }

    onSave({
      name: cleanName,
      muscleGroup,
      equipment,
      description: description.trim(),
      instructions: parseInstructions(instructions),
    });
  }

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose();
    }}>
      <form className="workout-form exercise-form" role="dialog" aria-modal="true" aria-labelledby="exercise-form-title" onSubmit={submit}>
        <div className="form-heading">
          <div>
            <span className="eyebrow">{exercise ? 'UPDATE EXERCISE' : 'NEW EXERCISE'}</span>
            <h2 id="exercise-form-title">{exercise ? 'Edit custom exercise' : 'Create custom exercise'}</h2>
          </div>
          <button type="button" className="icon-button" aria-label="Close form" onClick={onClose}><X size={18} /></button>
        </div>

        <label className="field-label">Exercise name
          <input
            ref={nameRef}
            value={name}
            onChange={(event) => { setName(event.target.value); setNameError(''); }}
            placeholder="e.g. Landmine Press"
            maxLength={LIMITS.name}
            aria-invalid={nameError ? true : undefined}
            aria-describedby={nameError ? 'exercise-name-error' : undefined}
            required
          />
          {nameError && <span id="exercise-name-error" className="field-error" role="alert">{nameError}</span>}
        </label>

        <label className="field-label">Muscle group
          <select value={muscleGroup} onChange={(event) => setMuscleGroup(event.target.value)} required>
            <option value="">Select a muscle group</option>
            {MUSCLE_GROUPS.map((group) => <option key={group} value={group}>{group}</option>)}
          </select>
        </label>

        <label className="field-label">Equipment
          <select
            value={equipment}
            onChange={(event) => { setEquipment(event.target.value); setNameError(''); }}
            required
          >
            <option value="">Select equipment</option>
            {EQUIPMENT_TYPES.map((item) => <option key={item} value={item}>{item}</option>)}
          </select>
        </label>

        <label className="field-label">Description <span className="optional">(optional)</span>
          <textarea
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder="What does this exercise train?"
            rows={2}
            maxLength={LIMITS.description}
          />
        </label>

        <label className="field-label">Instructions <span className="optional">(optional)</span>
          <textarea
            value={instructions}
            onChange={(event) => setInstructions(event.target.value)}
            placeholder={'Write one step per line, for example:\nStand with feet hip-width apart.\nPress the weight overhead.'}
            rows={5}
            maxLength={LIMITS.instructions}
          />
        </label>

        <div className="form-actions">
          <button type="button" className="secondary-button" onClick={onClose}>Cancel</button>
          <button type="submit" className="primary-button">{exercise ? 'Save changes' : 'Create exercise'}</button>
        </div>
      </form>
    </div>
  );
}
