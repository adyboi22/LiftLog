import { Check, FileText, History, Pencil, Trash2 } from 'lucide-react';
import type { Workout } from '../../types/workout';
import { formatDuration } from '../../utils/sessionStorage';

interface WorkoutCardProps {
  workout: Workout;
  hasSummary?: boolean;
  canRepeatLast?: boolean;
  onViewSummary?: (workout: Workout) => void;
  onSameAsLastTime?: (workout: Workout) => void;
  onEdit: (workout: Workout) => void;
  onDelete: (workout: Workout) => void;
  onToggleStatus: (workout: Workout) => void;
}

export default function WorkoutCard({
  workout,
  hasSummary = false,
  canRepeatLast = false,
  onViewSummary,
  onSameAsLastTime,
  onEdit,
  onDelete,
  onToggleStatus,
}: WorkoutCardProps) {
  const title = workout.type === 'Custom' ? workout.customName || 'Custom workout' : workout.type;
  const hasStats = workout.exerciseCount !== undefined || workout.completedSetCount !== undefined;
  return (
    <article className="workout-card">
      <div className={`workout-type-mark ${workout.type.toLowerCase()}`}>
        {workout.type === 'Custom' ? 'C' : workout.type.slice(0, 1)}
      </div>
      <div className="workout-info">
        <div className="workout-title-row">
          <strong>{title}</strong>
          <span className={`status-pill ${workout.status}`}>{workout.status}</span>
        </div>
        {hasStats && (
          <p className="workout-session-meta">
            {workout.exerciseCount ?? 0} {(workout.exerciseCount ?? 0) === 1 ? 'exercise' : 'exercises'}
            {' · '}
            {workout.completedSetCount ?? 0} {(workout.completedSetCount ?? 0) === 1 ? 'set' : 'sets'}
            {workout.durationSeconds !== undefined ? ` · ${formatDuration(workout.durationSeconds)}` : ''}
          </p>
        )}
        {workout.notes && <p>{workout.notes}</p>}
        <div className="workout-actions">
          <button className="text-action complete-action" onClick={() => onToggleStatus(workout)}>
            <Check size={14} /> Mark {workout.status === 'completed' ? 'planned' : 'completed'}
          </button>
          {hasSummary && onViewSummary && (
            <button className="text-action" onClick={() => onViewSummary(workout)}>
              <FileText size={14} /> View summary
            </button>
          )}
          {canRepeatLast && onSameAsLastTime && (
            <button className="text-action complete-action" onClick={() => onSameAsLastTime(workout)}>
              <History size={14} /> Same as last time
            </button>
          )}
          <button className="text-action" onClick={() => onEdit(workout)}><Pencil size={14} /> Edit</button>
          <button className="text-action delete-action" onClick={() => onDelete(workout)}><Trash2 size={14} /> Delete</button>
        </div>
      </div>
    </article>
  );
}
