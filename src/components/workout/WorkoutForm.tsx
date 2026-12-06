import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import type { Workout, WorkoutStatus, WorkoutType } from '../../types/workout';
import { isValidDateKey } from '../../utils/storageHelpers';

interface WorkoutFormProps {
  date: string;
  workout?: Workout;
  onSave: (data: Omit<Workout, 'id' | 'createdAt' | 'updatedAt'>) => void;
  onClose: () => void;
}

export default function WorkoutForm({ date, workout, onSave, onClose }: WorkoutFormProps) {
  const [type, setType] = useState<WorkoutType>(workout?.type ?? 'Push');
  const [customName, setCustomName] = useState(workout?.customName ?? '');
  const [status, setStatus] = useState<WorkoutStatus>(workout?.status ?? 'planned');
  const [notes, setNotes] = useState(workout?.notes ?? '');
  const [workoutDate, setWorkoutDate] = useState(workout?.date ?? date);

  useEffect(() => {
    setType(workout?.type ?? 'Push');
    setCustomName(workout?.customName ?? '');
    setStatus(workout?.status ?? 'planned');
    setNotes(workout?.notes ?? '');
    setWorkoutDate(workout?.date ?? date);
  }, [workout, date]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose();
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!isValidDateKey(workoutDate)) return;
    if (type === 'Custom' && !customName.trim()) return;
    onSave({
      date: workoutDate,
      type,
      customName: type === 'Custom' ? customName.trim() : null,
      status,
      notes: notes.trim(),
    });
  }

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose();
    }}>
      <form className="workout-form" onSubmit={submit}>
        <div className="form-heading">
          <div>
            <span className="eyebrow">{workout ? 'UPDATE SESSION' : 'NEW SESSION'}</span>
            <h2>{workout ? 'Edit workout' : 'Add workout'}</h2>
          </div>
          <button type="button" className="icon-button" aria-label="Close form" onClick={onClose}><X size={18} /></button>
        </div>

        <label className="field-label">Workout date
          <input type="date" value={workoutDate} onChange={(event) => setWorkoutDate(event.target.value)} required />
        </label>

        <label className="field-label">Workout type
          <select value={type} onChange={(event) => setType(event.target.value as WorkoutType)}>
            <option value="Push">Push</option>
            <option value="Pull">Pull</option>
            <option value="Legs">Legs</option>
            <option value="Custom">Custom</option>
          </select>
        </label>

        {type === 'Custom' && (
          <label className="field-label">Custom workout name
            <input value={customName} onChange={(event) => setCustomName(event.target.value)} placeholder="e.g. Upper body" required maxLength={40} />
          </label>
        )}

        <label className="field-label">Status
          <select value={status} onChange={(event) => setStatus(event.target.value as WorkoutStatus)}>
            <option value="planned">Planned</option>
            <option value="completed">Completed</option>
          </select>
        </label>

        <label className="field-label">Notes <span className="optional">(optional)</span>
          <textarea value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="Add details about this session..." rows={3} maxLength={500} />
        </label>

        <div className="form-actions">
          <button type="button" className="secondary-button" onClick={onClose}>Cancel</button>
          <button type="submit" className="primary-button">{workout ? 'Save changes' : 'Add workout'}</button>
        </div>
      </form>
    </div>
  );
}
