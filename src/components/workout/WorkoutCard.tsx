import { Check, Pencil, Trash2 } from 'lucide-react';
import type { Workout } from '../../types/workout';

interface WorkoutCardProps {
  workout: Workout;
  onEdit: (workout: Workout) => void;
  onDelete: (workout: Workout) => void;
  onToggleStatus: (workout: Workout) => void;
}

export default function WorkoutCard({ workout, onEdit, onDelete, onToggleStatus }: WorkoutCardProps) {
  const title = workout.type === 'Custom' ? workout.customName || 'Custom workout' : workout.type;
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
        {workout.notes && <p>{workout.notes}</p>}
        <div className="workout-actions">
          <button className="text-action complete-action" onClick={() => onToggleStatus(workout)}>
            <Check size={14} /> Mark {workout.status === 'completed' ? 'planned' : 'completed'}
          </button>
          <button className="text-action" onClick={() => onEdit(workout)}><Pencil size={14} /> Edit</button>
          <button className="text-action delete-action" onClick={() => onDelete(workout)}><Trash2 size={14} /> Delete</button>
        </div>
      </div>
    </article>
  );
}
