import { useEffect } from 'react';
import type { Routine } from '../../types/routine';

interface RoutineDeleteDialogProps {
  routine: Routine;
  onConfirm: () => void;
  onCancel: () => void;
}

export default function RoutineDeleteDialog({ routine, onConfirm, onCancel }: RoutineDeleteDialogProps) {
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') onCancel();
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [onCancel]);

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onCancel();
      }}
    >
      <div className="confirm-dialog" role="dialog" aria-modal="true" aria-labelledby="delete-routine-title">
        <span className="eyebrow">DELETE ROUTINE</span>
        <h2 id="delete-routine-title">Delete this routine?</h2>
        <p>
          This action cannot be undone. &ldquo;{routine.name}&rdquo; will be removed from your saved routines.
          Completed workout history will remain intact.
        </p>
        <div className="form-actions">
          <button type="button" className="secondary-button" onClick={onCancel}>Cancel</button>
          <button type="button" className="danger-button" onClick={onConfirm}>Delete routine</button>
        </div>
      </div>
    </div>
  );
}
