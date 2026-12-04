import { useEffect } from 'react';
import type { CustomExercise } from '../../types/exercise';

interface ExerciseDeleteDialogProps {
  exercise: CustomExercise;
  onConfirm: () => void;
  onCancel: () => void;
}

export default function ExerciseDeleteDialog({ exercise, onConfirm, onCancel }: ExerciseDeleteDialogProps) {
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') onCancel();
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [onCancel]);

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onCancel();
    }}>
      <div className="confirm-dialog" role="dialog" aria-modal="true" aria-labelledby="delete-exercise-title">
        <span className="eyebrow">DELETE EXERCISE</span>
        <h2 id="delete-exercise-title">Delete this exercise?</h2>
        <p>This action cannot be undone. &ldquo;{exercise.name}&rdquo; will be removed from your library.</p>
        <div className="form-actions">
          <button type="button" className="secondary-button" onClick={onCancel}>Cancel</button>
          <button type="button" className="danger-button" onClick={onConfirm}>Delete exercise</button>
        </div>
      </div>
    </div>
  );
}
