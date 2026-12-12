import { useEffect, useState } from 'react';
import { Award, CheckCircle2, Clock, Copy, Dumbbell, Pencil, SkipForward, StickyNote, Trash2, X } from 'lucide-react';
import type { WorkoutSession } from '../../types/session';
import { formatLongDate } from '../../utils/date';
import { formatDuration, formatRestDuration, getSessionStats } from '../../utils/sessionStorage';

interface WorkoutSummaryProps {
  session: WorkoutSession;
  onClose: () => void;
  onEditSession?: (session: WorkoutSession) => void;
  onDuplicateSession?: (session: WorkoutSession) => void;
  onDeleteSession?: (session: WorkoutSession) => void;
}

export default function WorkoutSummary({
  session,
  onClose,
  onEditSession,
  onDuplicateSession,
  onDeleteSession,
}: WorkoutSummaryProps) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose();
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const stats = getSessionStats(session);

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        className="workout-form summary-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="summary-title"
      >
        <div className="form-heading">
          <div>
            <span className="eyebrow">WORKOUT SUMMARY</span>
            <h2 id="summary-title">{session.routineName}</h2>
            <p className="summary-date">{formatLongDate(session.date)}</p>
          </div>
          <button type="button" className="icon-button" aria-label="Close summary" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <div className="summary-metrics-grid">
          <div className="summary-metric">
            <Clock size={16} />
            <strong>{formatDuration(session.durationSeconds)}</strong>
            <span>Duration</span>
          </div>
          <div className="summary-metric">
            <Dumbbell size={16} />
            <strong>{stats.completedExercises.length}</strong>
            <span>Exercises done</span>
          </div>
          <div className="summary-metric">
            <CheckCircle2 size={16} />
            <strong>
              {stats.completedSetsCount}
              {stats.warmupSetsCount > 0 ? ` (${stats.warmupSetsCount}W)` : ''}
            </strong>
            <span>Completed sets</span>
          </div>
          <div className="summary-metric">
            <Award size={16} />
            <strong>
              {stats.totalVolumeKg > 0
                ? `${stats.totalVolumeKg} kg`
                : stats.totalRestSeconds > 0
                  ? formatRestDuration(stats.totalRestSeconds)
                  : '—'}
            </strong>
            <span>{stats.totalVolumeKg > 0 ? 'Total volume' : 'Recorded rest'}</span>
          </div>
        </div>

        {stats.totalRestSeconds > 0 && stats.totalVolumeKg > 0 && (
          <div className="summary-rest-banner">
            <Clock size={14} />
            <span>Total recorded rest across sets: <strong>{formatRestDuration(stats.totalRestSeconds)}</strong></span>
          </div>
        )}

        {session.notes && (
          <div className="summary-notes">
            <span className="eyebrow">SESSION NOTES</span>
            <p>{session.notes}</p>
          </div>
        )}

        <div className="summary-section">
          <h3>Completed exercises</h3>
          {stats.completedExercises.length === 0 ? (
            <p className="summary-empty">No completed sets were recorded in this session.</p>
          ) : (
            <div className="summary-exercise-list">
              {stats.completedExercises.map((ex) => {
                const completedSets = ex.sets.filter((s) => s.completed);
                let normalNum = 0;
                return (
                  <div key={ex.id} className="summary-exercise-card">
                    <div className="summary-exercise-head">
                      <strong>{ex.nameSnapshot}</strong>
                      <span className="status-pill completed">{completedSets.length} sets</span>
                    </div>
                    {ex.notes.trim() && (
                      <p className="summary-exercise-note">
                        <StickyNote size={12} /> {ex.notes.trim()}
                      </p>
                    )}
                    <ul className="summary-sets-list">
                      {completedSets.map((set) => {
                        const isWarmup = set.type === 'warmup';
                        if (!isWarmup) normalNum += 1;
                        return (
                          <li key={set.id} className={isWarmup ? 'warmup-set-row' : ''}>
                            <span className="summary-set-label">
                              {isWarmup ? (
                                <span className="summary-warmup-tag">Warm-up</span>
                              ) : (
                                `Set ${normalNum}`
                              )}
                              {set.restDurationSeconds !== undefined && (
                                <span className="summary-rest-pill">
                                  Rest {formatRestDuration(set.restDurationSeconds)}
                                </span>
                              )}
                            </span>
                            <strong>
                              {set.weight !== null ? `${set.weight} kg` : 'Bodyweight'} × {set.reps ?? 0} reps
                            </strong>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {stats.skippedExercises.length > 0 && (
          <div className="summary-section">
            <h3 className="skipped-heading"><SkipForward size={15} /> Skipped exercises ({stats.skippedExercises.length})</h3>
            <ul className="summary-skipped-list">
              {stats.skippedExercises.map((ex) => (
                <li key={ex.id}>
                  <span>{ex.nameSnapshot}</span>
                  {ex.notes.trim() && <span className="skipped-note"> — {ex.notes.trim()}</span>}
                </li>
              ))}
            </ul>
          </div>
        )}

        {confirmDelete ? (
          <div className="summary-delete-confirm">
            <span>Delete this workout log? Analytics and PRs will recalculate automatically.</span>
            <div className="form-actions">
              <button type="button" className="secondary-button" onClick={() => setConfirmDelete(false)}>
                Cancel
              </button>
              <button
                type="button"
                className="danger-button"
                onClick={() => onDeleteSession?.(session)}
              >
                <Trash2 size={14} /> Confirm delete
              </button>
            </div>
          </div>
        ) : (
          <div className="form-actions summary-footer-actions">
            {onDeleteSession && (
              <button type="button" className="danger-button" onClick={() => setConfirmDelete(true)}>
                <Trash2 size={14} /> Delete
              </button>
            )}
            {onDuplicateSession && (
              <button type="button" className="secondary-button" onClick={() => onDuplicateSession(session)}>
                <Copy size={14} /> Duplicate
              </button>
            )}
            {onEditSession && (
              <button type="button" className="secondary-button" onClick={() => onEditSession(session)}>
                <Pencil size={14} /> Edit
              </button>
            )}
            <button type="button" className="primary-button" onClick={onClose}>
              Done
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
