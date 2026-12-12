import { useCallback, useEffect, useMemo, useState } from 'react';
import { CirclePlus, SearchX } from 'lucide-react';
import { BUILT_IN_EXERCISES } from '../../data/exercises';
import type {
  CustomExercise,
  Exercise,
  ExerciseFilterState,
  ExerciseFormData,
} from '../../types/exercise';
import {
  DEFAULT_FILTERS,
  filterExercises,
  groupByMuscleGroup,
  hasActiveFilters,
  matchesFilters,
} from '../../utils/exerciseUtils';
import ExerciseCard from './ExerciseCard';
import ExerciseDeleteDialog from './ExerciseDeleteDialog';
import ExerciseFilters from './ExerciseFilters';
import ExerciseForm from './ExerciseForm';

interface ExerciseLibraryProps {
  customExercises: CustomExercise[];
  onAddExercise: (data: ExerciseFormData) => CustomExercise;
  onUpdateExercise: (id: string, data: ExerciseFormData) => void;
  onDeleteExercise: (id: string) => void;
  backHandlerRef?: { current: (() => boolean) | null };
}

type FormState =
  | { mode: 'closed' }
  | { mode: 'create'; initialName?: string }
  | { mode: 'edit'; exercise: CustomExercise };

export default function ExerciseLibrary({
  customExercises, onAddExercise, onUpdateExercise, onDeleteExercise, backHandlerRef,
}: ExerciseLibraryProps) {
  const [filters, setFilters] = useState<ExerciseFilterState>(DEFAULT_FILTERS);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [form, setForm] = useState<FormState>({ mode: 'closed' });
  const [deleteTarget, setDeleteTarget] = useState<CustomExercise | null>(null);
  const [scrollToId, setScrollToId] = useState<string | null>(null);

  const allExercises = useMemo<Exercise[]>(
    () => [...BUILT_IN_EXERCISES, ...customExercises],
    [customExercises],
  );
  const visible = useMemo(() => filterExercises(allExercises, filters), [allExercises, filters]);
  const groups = useMemo(() => groupByMuscleGroup(visible), [visible]);
  const filtersActive = hasActiveFilters(filters);

  // After saving, bring the exercise into view once it has been rendered.
  useEffect(() => {
    if (!scrollToId) return;
    const element = document.getElementById(`exercise-${scrollToId}`);
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    element?.scrollIntoView({ block: 'nearest', behavior: reduceMotion ? 'auto' : 'smooth' });
    setScrollToId(null);
  }, [scrollToId]);

  const closeForm = useCallback(() => setForm({ mode: 'closed' }), []);
  const cancelDelete = useCallback(() => setDeleteTarget(null), []);

  useEffect(() => {
    if (!backHandlerRef) return;
    backHandlerRef.current = () => {
      if (deleteTarget) {
        cancelDelete();
        return true;
      }
      if (form.mode !== 'closed') {
        closeForm();
        return true;
      }
      return false;
    };
    return () => {
      backHandlerRef.current = null;
    };
  }, [backHandlerRef, cancelDelete, closeForm, deleteTarget, form.mode]);

  function updateFilters(changes: Partial<ExerciseFilterState>) {
    setFilters((current) => ({ ...current, ...changes }));
  }

  function toggleExpanded(id: string) {
    setExpandedId((current) => (current === id ? null : id));
  }

  /** Make sure a just-saved exercise is not hidden by the filters the user had set. */
  function revealExercise(exercise: Exercise) {
    if (!matchesFilters(exercise, filters)) setFilters(DEFAULT_FILTERS);
    setExpandedId(exercise.id);
    setScrollToId(exercise.id);
  }

  function saveForm(data: ExerciseFormData) {
    if (form.mode === 'edit') {
      onUpdateExercise(form.exercise.id, data);
      revealExercise({ ...form.exercise, ...data });
    } else if (form.mode === 'create') {
      revealExercise(onAddExercise(data));
    }
    closeForm();
  }

  function confirmDelete() {
    if (!deleteTarget) return;
    onDeleteExercise(deleteTarget.id);
    if (expandedId === deleteTarget.id) setExpandedId(null);
    setDeleteTarget(null);
  }

  const hasCustom = customExercises.length > 0;
  const showGroupHeadings = filters.muscleGroup === 'All';
  const trimmedQuery = filters.query.trim();

  function renderCards(list: Exercise[]) {
    return (
      <div className="workout-list">
        {list.map((exercise) => (
          <ExerciseCard
            key={exercise.id}
            exercise={exercise}
            expanded={expandedId === exercise.id}
            onToggle={toggleExpanded}
            onEdit={(item) => setForm({ mode: 'edit', exercise: item })}
            onDelete={setDeleteTarget}
          />
        ))}
      </div>
    );
  }

  return (
    <>
      <ExerciseFilters filters={filters} onChange={updateFilters} />

      <div className="library-toolbar">
        <p className="exercise-count" aria-live="polite">
          {filtersActive
            ? `${visible.length} of ${allExercises.length} exercises`
            : `${allExercises.length} exercises`}
          {filtersActive && (
            <button type="button" className="link-button" onClick={() => setFilters(DEFAULT_FILTERS)}>Clear filters</button>
          )}
        </p>
        <button type="button" className="primary-button add-session-button" onClick={() => setForm({ mode: 'create' })}>
          <CirclePlus size={16} /> Create exercise
        </button>
      </div>

      {visible.length === 0 ? (
        <div className="empty-day">
          <div className="empty-symbol"><SearchX size={21} /></div>
          {filters.source === 'custom' && !hasCustom && !trimmedQuery && filters.muscleGroup === 'All' && filters.equipment === 'All' ? (
            <>
              <strong>No custom exercises yet</strong>
              <p>Create your own exercise and it will show up here and in the full library.</p>
              <button type="button" className="secondary-button" onClick={() => setForm({ mode: 'create' })}><CirclePlus size={15} /> Create exercise</button>
            </>
          ) : (
            <>
              <strong>No exercises found</strong>
              <p>Try a different search, or remove a muscle group or equipment filter.</p>
              <div className="empty-actions">
                <button type="button" className="secondary-button" onClick={() => setFilters(DEFAULT_FILTERS)}>Clear filters</button>
                {trimmedQuery && (
                  <button type="button" className="secondary-button" onClick={() => setForm({ mode: 'create', initialName: trimmedQuery })}>
                    <CirclePlus size={15} /> Create &ldquo;{trimmedQuery.length > 24 ? `${trimmedQuery.slice(0, 24)}…` : trimmedQuery}&rdquo;
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      ) : showGroupHeadings ? (
        groups.map((group) => (
          <section key={group.muscleGroup} className="exercise-group" aria-label={group.muscleGroup}>
            <div className="exercise-group-heading">
              <h2>{group.muscleGroup}</h2>
              <span className="muted small">{group.exercises.length}</span>
            </div>
            {renderCards(group.exercises)}
          </section>
        ))
      ) : (
        <section className="exercise-group">{renderCards(visible)}</section>
      )}

      {form.mode !== 'closed' && (
        <ExerciseForm
          key={form.mode === 'edit' ? form.exercise.id : 'new'}
          exercise={form.mode === 'edit' ? form.exercise : undefined}
          initialName={form.mode === 'create' ? form.initialName : undefined}
          allExercises={allExercises}
          onSave={saveForm}
          onClose={closeForm}
        />
      )}

      {deleteTarget && (
        <ExerciseDeleteDialog exercise={deleteTarget} onConfirm={confirmDelete} onCancel={cancelDelete} />
      )}
    </>
  );
}
