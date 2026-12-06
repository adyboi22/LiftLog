import { useEffect, useState } from 'react';
import { Copy, X } from 'lucide-react';
import type { WorkoutSession } from '../../types/session';
import type { Workout } from '../../types/workout';
import { toDateKey } from '../../utils/date';
import { isValidDateKey } from '../../utils/storageHelpers';

interface DuplicateWorkoutModalProps {
  workout?: Workout | null;
  session?: WorkoutSession | null;
  onConfirm: (params: { targetDate: string; status: 'completed' | 'planned' }) => void;
  onClose: () => void;
}

export default function DuplicateWorkoutModal({
  workout,
  session,
  onConfirm,
  onClose,
}: DuplicateWorkoutModalProps) {
  const [targetDate, setTargetDate] = useState(toDateKey(new Date()));
  const [status, setStatus] = useState<'completed' | 'planned'>(
    session ? 'completed' : (workout?.status ?? 'planned'),
  );

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose();
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const label = workout
    ? (workout.type === 'Custom' ? workout.customName || 'Custom workout' : workout.type)
    : (session?.routineName ?? 'Workout');

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!isValidDateKey(targetDate)) return;
    onConfirm({ targetDate, status });
  }

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <form className="workout-form" onSubmit={handleSubmit}>
        <div className="form-heading">
          <div>
            <span className="eyebrow">DUPLICATE WORKOUT</span>
            <h2>Copy &ldquo;{label}&rdquo;</h2>
          </div>
          <button type="button" className="icon-button" aria-label="Close duplicate dialog" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <p className="duplicate-copy-hint">
          Creates an independent copy on your chosen date without altering the original workout record.
        </p>

        <label className="field-label">
          Target date
          <input
            type="date"
            value={targetDate}
            onChange={(e) => setTargetDate(e.target.value)}
            required
          />
        </label>

        <label className="field-label">
          Copy as
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value as 'completed' | 'planned')}
          >
            <option value="planned">Planned diary workout</option>
            <option value="completed">
              {session ? 'Completed workout + set history' : 'Completed diary workout'}
            </option>
          </select>
        </label>

        <div className="form-actions">
          <button type="button" className="secondary-button" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="primary-button">
            <Copy size={15} /> Duplicate workout
          </button>
        </div>
      </form>
    </div>
  );
}
