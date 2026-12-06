import { Undo2, X } from 'lucide-react';
import type { UndoToastState } from '../../hooks/useLiftLogStore';

interface UndoToastProps {
  toast: UndoToastState | null;
  onUndo: () => void;
  onDismiss: () => void;
}

export default function UndoToast({ toast, onUndo, onDismiss }: UndoToastProps) {
  if (!toast) return null;

  return (
    <div className="undo-toast" role="status" aria-live="polite">
      <span className="undo-toast-text">{toast.action.label}</span>
      <div className="undo-toast-actions">
        <button type="button" className="undo-toast-btn" onClick={onUndo}>
          <Undo2 size={13} /> Undo
        </button>
        <button type="button" className="mini-icon-btn" aria-label="Dismiss undo" onClick={onDismiss}>
          <X size={13} />
        </button>
      </div>
    </div>
  );
}
