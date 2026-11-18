import { CalendarPlus, CirclePlus } from 'lucide-react';
import type { Workout } from '../../types/workout';
import { formatLongDate } from '../../utils/date';
import WorkoutCard from './WorkoutCard';

interface WorkoutListProps {
  date: string;
  workouts: Workout[];
  onAdd: () => void;
  onEdit: (workout: Workout) => void;
  onDelete: (workout: Workout) => void;
  onToggleStatus: (workout: Workout) => void;
}

export default function WorkoutList({ date, workouts, onAdd, onEdit, onDelete, onToggleStatus }: WorkoutListProps) {
  const sorted = [...workouts].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  return (
    <section className="selected-day-section">
      <div className="selected-day-heading">
        <div>
          <span className="eyebrow">SELECTED DATE</span>
          <h2>{formatLongDate(date)}</h2>
          <p>{workouts.length} {workouts.length === 1 ? 'workout' : 'workouts'}</p>
        </div>
        <button className="primary-button add-session-button" onClick={onAdd}><CirclePlus size={16} /> Add</button>
      </div>
      {sorted.length ? (
        <div className="workout-list">
          {sorted.map((workout) => (
            <WorkoutCard key={workout.id} workout={workout} onEdit={onEdit} onDelete={onDelete} onToggleStatus={onToggleStatus} />
          ))}
        </div>
      ) : (
        <div className="empty-day">
          <div className="empty-symbol"><CalendarPlus size={21} /></div>
          <strong>No workouts for this date</strong>
          <p>Add a planned session or log a workout you already completed.</p>
          <button className="secondary-button" onClick={onAdd}><CirclePlus size={15} /> Add first workout</button>
        </div>
      )}
    </section>
  );
}
