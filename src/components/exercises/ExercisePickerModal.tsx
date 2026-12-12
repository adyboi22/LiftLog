import { useEffect, useMemo, useState } from 'react';
import { Check, Plus, SearchX, X } from 'lucide-react';
import type { Exercise, ExerciseFilterState } from '../../types/exercise';
import {
  DEFAULT_FILTERS,
  filterExercises,
  hasActiveFilters,
  regionFor,
} from '../../utils/exerciseUtils';
import ExerciseFilters from './ExerciseFilters';

interface ExercisePickerModalProps {
  allExercises: Exercise[];
  title: string;
  eyebrow?: string;
  subtitle?: string;
  /** Optional list of already-added exercise IDs (shown as a subtle "Added" hint). */
  addedExerciseIds?: string[];
  /** When true, picking an exercise keeps the modal open for adding more. */
  keepOpenOnSelect?: boolean;
  onSelect: (exercise: Exercise) => void;
  onClose: () => void;
}

export default function ExercisePickerModal({
  allExercises,
  title,
  eyebrow = 'EXERCISE LIBRARY',
  subtitle,
  addedExerciseIds = [],
  keepOpenOnSelect = false,
  onSelect,
  onClose,
}: ExercisePickerModalProps) {
  const [filters, setFilters] = useState<ExerciseFilterState>(DEFAULT_FILTERS);
  const [recentlyAddedId, setRecentlyAddedId] = useState<string | null>(null);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose();
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const visible = useMemo(() => filterExercises(allExercises, filters), [allExercises, filters]);
  const filtersActive = hasActiveFilters(filters);
  const addedSet = useMemo(() => new Set(addedExerciseIds), [addedExerciseIds]);

  function handlePick(exercise: Exercise) {
    onSelect(exercise);
    if (keepOpenOnSelect) {
      setRecentlyAddedId(exercise.id);
    } else {
      onClose();
    }
  }

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        className="workout-form picker-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="exercise-picker-title"
      >
        <div className="form-heading">
          <div>
            <span className="eyebrow">{eyebrow}</span>
            <h2 id="exercise-picker-title">{title}</h2>
            {subtitle && <p className="picker-subtitle">{subtitle}</p>}
          </div>
          <button type="button" className="icon-button" aria-label="Close picker" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <ExerciseFilters
          filters={filters}
          onChange={(changes) => setFilters((current) => ({ ...current, ...changes }))}
        />

        <div className="library-toolbar">
          <p className="exercise-count">
            {filtersActive ? `${visible.length} of ${allExercises.length} exercises` : `${allExercises.length} exercises`}
            {filtersActive && (
              <button type="button" className="link-button" onClick={() => setFilters(DEFAULT_FILTERS)}>
                Clear filters
              </button>
            )}
          </p>
          {keepOpenOnSelect && (
            <button type="button" className="secondary-button" onClick={onClose}>
              Done
            </button>
          )}
        </div>

        <div className="picker-results">
          {visible.length === 0 ? (
            <div className="empty-day">
              <div className="empty-symbol"><SearchX size={21} /></div>
              <strong>No exercises found</strong>
              <p>Try a different search term or clear your filters.</p>
              <button type="button" className="secondary-button" onClick={() => setFilters(DEFAULT_FILTERS)}>
                Clear filters
              </button>
            </div>
          ) : (
            <div className="workout-list">
              {visible.map((exercise) => {
                const region = regionFor(exercise.muscleGroup);
                const isAdded = addedSet.has(exercise.id);
                const justAdded = recentlyAddedId === exercise.id;
                return (
                  <button
                    key={exercise.id}
                    type="button"
                    className={`picker-row ${justAdded ? 'just-added' : ''}`}
                    onClick={() => handlePick(exercise)}
                  >
                    <span className={`exercise-mark ${region}`} aria-hidden="true">
                      {exercise.muscleGroup.slice(0, 2)}
                    </span>
                    <span className="exercise-card-main">
                      <span className="exercise-name">{exercise.name}</span>
                      <span className="exercise-tags">
                        <span className={`tag ${region}`}>{exercise.muscleGroup}</span>
                        <span className="tag equipment">{exercise.equipment}</span>
                        {exercise.isCustom && <span className="tag custom">Custom</span>}
                      </span>
                    </span>
                    <span className={`picker-add-badge ${isAdded ? 'added' : ''}`}>
                      {isAdded ? <><Check size={14} /> Added</> : <><Plus size={14} /> Select</>}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
