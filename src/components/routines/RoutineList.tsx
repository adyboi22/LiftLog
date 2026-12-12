import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CirclePlus,
  Copy,
  History,
  Layers,
  Pencil,
  Play,
  Search,
  Trash2,
} from 'lucide-react';
import { MUSCLE_GROUPS, type Exercise, type MuscleGroup } from '../../types/exercise';
import type { Routine, RoutineFormData } from '../../types/routine';
import type { WorkoutSession } from '../../types/session';
import { findLastSessionForRoutine } from '../../utils/sessionStorage';
import RoutineDeleteDialog from './RoutineDeleteDialog';
import RoutineForm from './RoutineForm';

interface RoutineListProps {
  routines: Routine[];
  allExercises: Exercise[];
  sessions: WorkoutSession[];
  hasActiveWorkout: boolean;
  onAddRoutine: (data: RoutineFormData) => Routine;
  onUpdateRoutine: (id: string, data: RoutineFormData) => void;
  onDeleteRoutine: (id: string) => void;
  onDuplicateRoutine: (id: string) => Routine | null;
  onStartRoutine: (routine: Routine) => void;
  onRepeatLastSession: (session: WorkoutSession) => void;
  backHandlerRef?: { current: (() => boolean) | null };
}

type FormState =
  | { mode: 'closed' }
  | { mode: 'create' }
  | { mode: 'edit'; routine: Routine };

export default function RoutineList({
  routines,
  allExercises,
  sessions,
  hasActiveWorkout,
  onAddRoutine,
  onUpdateRoutine,
  onDeleteRoutine,
  onDuplicateRoutine,
  onStartRoutine,
  onRepeatLastSession,
  backHandlerRef,
}: RoutineListProps) {
  const [formState, setFormState] = useState<FormState>({ mode: 'closed' });
  const [deleteTarget, setDeleteTarget] = useState<Routine | null>(null);
  const [startErrorId, setStartErrorId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [muscleFilter, setMuscleFilter] = useState<MuscleGroup | 'All'>('All');
  const formBackOverlayRef = useRef<(() => boolean) | null>(null);

  useEffect(() => {
    if (!backHandlerRef) return;
    backHandlerRef.current = () => {
      if (deleteTarget) {
        setDeleteTarget(null);
        return true;
      }
      if (formState.mode !== 'closed') {
        if (formBackOverlayRef.current?.()) {
          return true;
        }
        setFormState({ mode: 'closed' });
        return true;
      }
      return false;
    };
    return () => {
      backHandlerRef.current = null;
    };
  }, [backHandlerRef, deleteTarget, formState.mode]);

  const exerciseMap = useMemo(
    () => new Map(allExercises.map((ex) => [ex.id, ex])),
    [allExercises],
  );

  const filteredRoutines = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return routines.filter((routine) => {
      if (muscleFilter !== 'All') {
        const hasMuscle = routine.exercises.some((item) => {
          const m = exerciseMap.get(item.exerciseId)?.muscleGroup ?? item.muscleGroupSnapshot;
          return m === muscleFilter;
        });
        if (!hasMuscle) return false;
      }
      if (q) {
        const inName = routine.name.toLowerCase().includes(q);
        const inNotes = routine.notes.toLowerCase().includes(q);
        const inExercises = routine.exercises.some((item) => {
          const exName = exerciseMap.get(item.exerciseId)?.name ?? item.nameSnapshot;
          return exName.toLowerCase().includes(q);
        });
        if (!inName && !inNotes && !inExercises) return false;
      }
      return true;
    });
  }, [routines, searchQuery, muscleFilter, exerciseMap]);

  function handleSave(data: RoutineFormData) {
    if (formState.mode === 'edit') {
      onUpdateRoutine(formState.routine.id, data);
    } else if (formState.mode === 'create') {
      onAddRoutine(data);
    }
    setFormState({ mode: 'closed' });
    setStartErrorId(null);
  }

  function handleStart(routine: Routine) {
    if (routine.exercises.length === 0) {
      setStartErrorId(routine.id);
      return;
    }
    setStartErrorId(null);
    onStartRoutine(routine);
  }

  return (
    <>
      <div className="library-toolbar">
        <p className="exercise-count">
          {filteredRoutines.length === routines.length
            ? `${routines.length} ${routines.length === 1 ? 'routine' : 'routines'}`
            : `${filteredRoutines.length} of ${routines.length} routines`}
        </p>
        <button
          type="button"
          className="primary-button add-session-button"
          onClick={() => setFormState({ mode: 'create' })}
        >
          <CirclePlus size={16} /> New routine
        </button>
      </div>

      {routines.length > 0 && (
        <div className="filter-search-row routine-filter-bar">
          <div className="search-input-wrap">
            <Search size={14} />
            <input
              type="search"
              aria-label="Search routines"
              placeholder="Search routines or exercises…"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
          <select
            aria-label="Filter routines by muscle group"
            value={muscleFilter}
            onChange={(e) => setMuscleFilter(e.target.value as MuscleGroup | 'All')}
          >
            <option value="All">All muscles</option>
            {MUSCLE_GROUPS.map((m) => (
              <option key={m} value={m}>{m}</option>
            ))}
          </select>
        </div>
      )}

      {routines.length === 0 ? (
        <div className="empty-day">
          <div className="empty-symbol"><Layers size={21} /></div>
          <strong>No custom routines yet</strong>
          <p>Build your own routines from the exercise library with custom sets, reps, and weights.</p>
          <button
            type="button"
            className="primary-button"
            onClick={() => setFormState({ mode: 'create' })}
          >
            <CirclePlus size={15} /> Create first routine
          </button>
        </div>
      ) : filteredRoutines.length === 0 ? (
        <div className="empty-day">
          <div className="empty-symbol"><Search size={20} /></div>
          <strong>No routines match your filter</strong>
          <p>Try clearing the search query or choosing a different muscle group.</p>
          <button
            type="button"
            className="secondary-button"
            onClick={() => {
              setSearchQuery('');
              setMuscleFilter('All');
            }}
          >
            Clear filters
          </button>
        </div>
      ) : (
        <div className="workout-list routine-list">
          {filteredRoutines.map((routine) => {
            const totalSets = routine.exercises.reduce((sum, item) => sum + item.targetSets, 0);
            const missingCount = routine.exercises.filter((item) => !exerciseMap.has(item.exerciseId)).length;
            const isEmpty = routine.exercises.length === 0;
            const showEmptyError = startErrorId === routine.id;
            const lastSession = findLastSessionForRoutine(sessions, routine);

            return (
              <article key={routine.id} className="routine-card">
                <div className="routine-card-header">
                  <div>
                    <div className="routine-title-row">
                      <h3>{routine.name}</h3>
                      {isEmpty && <span className="status-pill planned">Empty</span>}
                    </div>
                    <p className="routine-meta">
                      {routine.exercises.length} {routine.exercises.length === 1 ? 'exercise' : 'exercises'}
                      {' · '}
                      {totalSets} planned {totalSets === 1 ? 'set' : 'sets'}
                    </p>
                  </div>

                  <button
                    type="button"
                    className={`primary-button start-routine-btn ${isEmpty ? 'muted-btn' : ''}`}
                    onClick={() => handleStart(routine)}
                    aria-disabled={isEmpty}
                  >
                    <Play size={15} /> {hasActiveWorkout ? 'Replace & start' : 'Start'}
                  </button>
                </div>

                {routine.notes && <p className="routine-notes">{routine.notes}</p>}

                {missingCount > 0 && (
                  <p className="routine-warning">
                    <AlertTriangle size={14} /> {missingCount} custom{' '}
                    {missingCount === 1 ? 'exercise was' : 'exercises were'} removed from your library — saved snapshot names are preserved.
                  </p>
                )}

                {showEmptyError && (
                  <p className="field-error" role="alert">
                    Add at least one exercise to &ldquo;{routine.name}&rdquo; before starting a workout.
                  </p>
                )}

                {routine.exercises.length > 0 && (
                  <ul className="routine-preview-list">
                    {routine.exercises.map((item) => {
                      const live = exerciseMap.get(item.exerciseId);
                      const label = live ? live.name : item.nameSnapshot;
                      return (
                        <li key={item.id}>
                          <span className="routine-preview-name">
                            {label}
                            {!live && <em className="deleted-hint"> (deleted)</em>}
                          </span>
                          <span className="routine-preview-target">
                            {item.targetSets} × {item.targetReps}
                            {item.targetWeight !== null ? ` · ${item.targetWeight} kg` : ''}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                )}

                <div className="workout-actions">
                  {lastSession && (
                    <button
                      type="button"
                      className="text-action complete-action"
                      onClick={() => {
                        setStartErrorId(null);
                        onRepeatLastSession(lastSession);
                      }}
                    >
                      <History size={14} /> Same as last time
                    </button>
                  )}
                  <button
                    type="button"
                    className="text-action"
                    onClick={() => {
                      setStartErrorId(null);
                      setFormState({ mode: 'edit', routine });
                    }}
                  >
                    <Pencil size={14} /> Edit
                  </button>
                  <button
                    type="button"
                    className="text-action"
                    onClick={() => {
                      setStartErrorId(null);
                      onDuplicateRoutine(routine.id);
                    }}
                  >
                    <Copy size={14} /> Duplicate
                  </button>
                  <button
                    type="button"
                    className="text-action delete-action"
                    onClick={() => setDeleteTarget(routine)}
                  >
                    <Trash2 size={14} /> Delete
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {formState.mode !== 'closed' && (
        <RoutineForm
          key={formState.mode === 'edit' ? formState.routine.id : 'new-routine'}
          routine={formState.mode === 'edit' ? formState.routine : undefined}
          allExercises={allExercises}
          onSave={handleSave}
          onClose={() => setFormState({ mode: 'closed' })}
          backHandlerRef={formBackOverlayRef}
        />
      )}

      {deleteTarget && (
        <RoutineDeleteDialog
          routine={deleteTarget}
          onConfirm={() => {
            onDeleteRoutine(deleteTarget.id);
            setDeleteTarget(null);
          }}
          onCancel={() => setDeleteTarget(null)}
        />
      )}
    </>
  );
}
