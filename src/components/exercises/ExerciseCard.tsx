import { ChevronRight, Pencil, Trash2 } from 'lucide-react';
import type { CustomExercise, Exercise } from '../../types/exercise';
import { regionFor } from '../../utils/exerciseUtils';

interface ExerciseCardProps {
  exercise: Exercise;
  expanded: boolean;
  onToggle: (id: string) => void;
  onEdit: (exercise: CustomExercise) => void;
  onDelete: (exercise: CustomExercise) => void;
}

export default function ExerciseCard({ exercise, expanded, onToggle, onEdit, onDelete }: ExerciseCardProps) {
  const region = regionFor(exercise.muscleGroup);
  const panelId = `exercise-details-${exercise.id}`;

  return (
    <article id={`exercise-${exercise.id}`} className={`exercise-card ${expanded ? 'expanded' : ''}`}>
      <h3 className="exercise-card-title">
        <button
          type="button"
          className="exercise-card-header"
          aria-expanded={expanded}
          aria-controls={expanded ? panelId : undefined}
          onClick={() => onToggle(exercise.id)}
        >
          <span className={`exercise-mark ${region}`} aria-hidden="true">{exercise.muscleGroup.slice(0, 2)}</span>
          <span className="exercise-card-main">
            <span className="exercise-name">{exercise.name}</span>
            <span className="exercise-tags">
              <span className={`tag ${region}`}>{exercise.muscleGroup}</span>
              <span className="tag equipment">{exercise.equipment}</span>
              {exercise.isCustom && <span className="tag custom">Custom</span>}
            </span>
          </span>
          <ChevronRight className="exercise-chevron" size={18} aria-hidden="true" />
        </button>
      </h3>

      {expanded && (
        <div className="exercise-detail" id={panelId}>
          {exercise.description && <p className="exercise-description">{exercise.description}</p>}

          <h4 className="exercise-steps-heading">How to do it</h4>
          {exercise.instructions.length > 0 ? (
            <ol className="exercise-steps" role="list">
              {exercise.instructions.map((step, index) => <li key={index}>{step}</li>)}
            </ol>
          ) : (
            <p className="exercise-no-steps">No instructions added yet.</p>
          )}

          {exercise.isCustom && (
            <div className="workout-actions">
              <button type="button" className="text-action" onClick={() => onEdit(exercise)}><Pencil size={14} /> Edit</button>
              <button type="button" className="text-action delete-action" onClick={() => onDelete(exercise)}><Trash2 size={14} /> Delete</button>
            </div>
          )}
        </div>
      )}
    </article>
  );
}
