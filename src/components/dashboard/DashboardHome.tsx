import { useMemo, useState } from 'react';
import {
  Activity,
  Award,
  Calendar,
  CalendarPlus,
  ChevronRight,
  CirclePlus,
  Dumbbell,
  Flame,
  Layers,
  Play,
  TrendingUp,
} from 'lucide-react';
import type { Exercise } from '../../types/exercise';
import type { Routine } from '../../types/routine';
import type { ActiveWorkoutSession, WorkoutSession } from '../../types/session';
import type { Workout } from '../../types/workout';
import {
  buildActivityHeatmap,
  buildDashboardSummary,
  formatDateShort,
} from '../../utils/analytics';
import { formatDuration } from '../../utils/sessionStorage';
import TrendChart, { type ChartDataPoint } from '../analytics/TrendChart';

interface DashboardHomeProps {
  todayLabel: string;
  workouts: Workout[];
  sessions: WorkoutSession[];
  routines: Routine[];
  allExercises: Exercise[];
  activeWorkout: ActiveWorkoutSession | null;
  recentWorkouts: Workout[];
  onContinueActive: () => void;
  onStartFromRoutines: () => void;
  onStartRoutine: (routine: Routine) => void;
  onOpenDiary: () => void;
  onQuickAddWorkout: () => void;
  onCreateRoutine: () => void;
  onOpenWorkoutItem: (workout: Workout) => void;
  onInspectExercisePR: (exerciseId: string) => void;
}

export default function DashboardHome({
  todayLabel,
  workouts,
  sessions,
  routines,
  allExercises,
  activeWorkout,
  recentWorkouts,
  onContinueActive,
  onStartFromRoutines,
  onStartRoutine,
  onOpenDiary,
  onQuickAddWorkout,
  onCreateRoutine,
  onOpenWorkoutItem,
  onInspectExercisePR,
}: DashboardHomeProps) {
  const [trendMode, setTrendMode] = useState<'weekly' | 'monthly'>('weekly');

  const summary = useMemo(
    () => buildDashboardSummary(workouts, sessions, allExercises),
    [workouts, sessions, allExercises],
  );

  const heatmap = useMemo(
    () => buildActivityHeatmap(workouts, sessions, 12),
    [workouts, sessions],
  );

  const volumeChartPoints: ChartDataPoint[] = useMemo(() => {
    const source = trendMode === 'weekly' ? summary.weeklyBuckets : summary.monthlyBuckets;
    return source.map((bucket) => ({
      id: bucket.key,
      label: bucket.label,
      value: bucket.workingVolumeKg,
      tooltipTitle: trendMode === 'weekly' ? `Week of ${bucket.label}` : bucket.label,
      tooltipDetail: `${bucket.workingVolumeKg.toLocaleString()} kg · ${bucket.workoutCount} ${bucket.workoutCount === 1 ? 'workout' : 'workouts'}`,
    }));
  }, [summary.monthlyBuckets, summary.weeklyBuckets, trendMode]);

  return (
    <>
      <div className="eyebrow">YOUR PERSONAL WORKOUT ENGINE</div>
      <h1>Stay consistent.<br /><span className="muted-heading">See your progress.</span></h1>
      <p className="subtext">{todayLabel}</p>

      <div className="hero-card">
        <div className="hero-copy">
          <span className="eyebrow">{activeWorkout ? 'SESSION IN PROGRESS' : 'READY WHEN YOU ARE'}</span>
          <h2>{activeWorkout ? activeWorkout.routineName : 'Start a workout'}</h2>
          <p>
            {activeWorkout
              ? `Exercise ${activeWorkout.currentExerciseIndex + 1} of ${activeWorkout.exercises.length} is waiting in your live engine.`
              : 'Launch a custom routine, track sets and rest, or review your training insights below.'}
          </p>
          {activeWorkout ? (
            <button type="button" className="primary-button" onClick={onContinueActive}>
              <Play size={16} /> Continue workout
            </button>
          ) : (
            <button type="button" className="primary-button" onClick={onStartFromRoutines}>
              <Play size={16} /> Start from Routines
            </button>
          )}
        </div>
        <div className="hero-icon"><Dumbbell size={42} strokeWidth={1.4} /></div>
      </div>

      <div className="quick-actions-row" aria-label="Quick actions">
        <button type="button" className="quick-action-btn" onClick={onQuickAddWorkout}>
          <CirclePlus size={15} /> Quick-add workout
        </button>
        <button type="button" className="quick-action-btn" onClick={onCreateRoutine}>
          <Layers size={15} /> New routine
        </button>
        <button type="button" className="quick-action-btn" onClick={onOpenDiary}>
          <CalendarPlus size={15} /> Open diary
        </button>
      </div>

      {routines.length > 0 && (
        <>
          <div className="section-heading">
            <h2>Quick start routines</h2>
            <button type="button" className="link-button" onClick={onStartFromRoutines}>
              All routines <ChevronRight size={14} />
            </button>
          </div>
          <div className="quick-routine-grid">
            {routines.slice(0, 4).map((routine) => (
              <button
                key={routine.id}
                type="button"
                className="quick-routine-chip"
                onClick={() => (routine.exercises.length > 0 ? onStartRoutine(routine) : onStartFromRoutines())}
              >
                <div>
                  <strong>{routine.name}</strong>
                  <span>{routine.exercises.length} {routine.exercises.length === 1 ? 'exercise' : 'exercises'}</span>
                </div>
                <Play size={15} />
              </button>
            ))}
          </div>
        </>
      )}

      <div className="section-heading">
        <h2>Your overview</h2>
        <span className="muted small">{summary.plannedWorkouts} planned in diary</span>
      </div>

      <div className="stats-grid dashboard-stats-grid">
        <div className="stat-card">
          <span className="stat-icon"><Activity size={17} /></span>
          <strong>{summary.totalCompletedWorkouts}</strong>
          <span>Completed workouts</span>
        </div>
        <div className="stat-card">
          <span className="stat-icon"><Flame size={17} /></span>
          <strong>{summary.workoutsThisWeek}</strong>
          <span>This week</span>
        </div>
        <div className="stat-card">
          <span className="stat-icon"><Calendar size={17} /></span>
          <strong>{summary.workoutsThisMonth}</strong>
          <span>This month</span>
        </div>
        <div className="stat-card">
          <span className="stat-icon"><TrendingUp size={17} /></span>
          <strong>{summary.avgWorkoutsPerWeek4W}</strong>
          <span>Avg / week (4W)</span>
        </div>
      </div>

      <section className="dashboard-panel">
        <div className="dashboard-panel-head">
          <div>
            <h2>Training consistency</h2>
            <p className="muted small-copy">
              {summary.activeDaysLast28} active {summary.activeDaysLast28 === 1 ? 'day' : 'days'} in last 28 days
              {' · '}
              {summary.currentWeekStreak} wk active streak
            </p>
          </div>
          <div className="heatmap-legend">
            <span>Less</span>
            <i className="heatmap-cell level-0" />
            <i className="heatmap-cell level-1" />
            <i className="heatmap-cell level-2" />
            <span>More</span>
          </div>
        </div>
        <div className="activity-heatmap" aria-label="12-week workout consistency">
          {heatmap.map((cell) => (
            <div
              key={cell.date}
              className={`heatmap-cell level-${cell.intensity}`}
              title={`${cell.date}: ${cell.count} completed ${cell.count === 1 ? 'workout' : 'workouts'}`}
            />
          ))}
        </div>
      </section>

      <section className="dashboard-volume-section">
        <div className="section-heading tight-heading">
          <h2>Volume trends</h2>
          <div className="chip-row compact">
            <button
              type="button"
              className={`filter-chip ${trendMode === 'weekly' ? 'active' : ''}`}
              onClick={() => setTrendMode('weekly')}
            >
              Weekly
            </button>
            <button
              type="button"
              className={`filter-chip ${trendMode === 'monthly' ? 'active' : ''}`}
              onClick={() => setTrendMode('monthly')}
            >
              Monthly
            </button>
          </div>
        </div>

        {sessions.length > 0 ? (
          <TrendChart
            title={trendMode === 'weekly' ? 'Weekly Working Volume (8W)' : 'Monthly Working Volume (6M)'}
            unit="kg"
            kind="bar"
            points={volumeChartPoints}
            emptyMessage="Log weighted sets in a session to plot volume trends."
          />
        ) : (
          <div className="empty-card">
            <span className="empty-symbol"><TrendingUp size={18} /></span>
            <div>
              <strong>No session volume recorded yet</strong>
              <p>Finish a tracked workout session to visualize weekly and monthly training load.</p>
            </div>
          </div>
        )}
      </section>

      <section className="dashboard-panel">
        <div className="section-heading tight-heading">
          <h2>Muscle group distribution</h2>
          <span className="muted small">Working sets share</span>
        </div>

        {summary.muscleDistribution.length > 0 ? (
          <div className="muscle-bars-list">
            {summary.muscleDistribution.slice(0, 6).map((item) => (
              <div key={item.muscleGroup} className="muscle-bar-row">
                <div className="muscle-bar-meta">
                  <strong>{item.muscleGroup}</strong>
                  <span>{item.workingSetsCount} sets ({item.sharePercent}%)</span>
                </div>
                <div className="muscle-bar-track">
                  <div className="muscle-bar-fill" style={{ width: `${Math.max(4, item.sharePercent)}%` }} />
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className="muted small-copy">Complete working sets to see which muscle groups you train most.</p>
        )}
      </section>

      {summary.recentPRs.length > 0 && (
        <section>
          <div className="section-heading">
            <h2>Recent PRs</h2>
            <span className="muted small">Tap to inspect trend</span>
          </div>
          <div className="workout-list">
            {summary.recentPRs.slice(0, 4).map((pr) => (
              <button
                key={pr.id}
                type="button"
                className="recent-row recent-row-interactive"
                onClick={() => onInspectExercisePR(pr.exerciseId)}
              >
                <div className="recent-pr-copy">
                  <strong><Award size={13} className="accent inline-icon" /> {pr.exerciseName}</strong>
                  <span>{pr.label}: {pr.value.toLocaleString()} {pr.unit} ({pr.secondaryText}) · {formatDateShort(pr.date)}</span>
                </div>
                <ChevronRight size={15} className="muted" />
              </button>
            ))}
          </div>
        </section>
      )}

      <section>
        <div className="section-heading">
          <h2>Recent activity</h2>
          <button type="button" className="link-button" onClick={onOpenDiary}>
            Open Diary <ChevronRight size={14} />
          </button>
        </div>

        {recentWorkouts.length > 0 ? (
          <div className="workout-list">
            {recentWorkouts.map((workout) => (
              <button
                key={workout.id}
                type="button"
                className="recent-row recent-row-interactive"
                onClick={() => onOpenWorkoutItem(workout)}
              >
                <div>
                  <strong>{workout.type === 'Custom' ? workout.customName || 'Custom workout' : workout.type}</strong>
                  <span>
                    {workout.date}
                    {workout.completedSetCount !== undefined ? ` · ${workout.completedSetCount} sets` : ''}
                    {workout.durationSeconds !== undefined ? ` · ${formatDuration(workout.durationSeconds)}` : ''}
                  </span>
                </div>
                <span className={`status-pill ${workout.status}`}>{workout.status}</span>
              </button>
            ))}
          </div>
        ) : (
          <div className="empty-card">
            <span className="empty-symbol"><CalendarPlus size={19} /></span>
            <div>
              <strong>No workouts logged yet</strong>
              <p>Add a workout or start a routine to build your training log.</p>
            </div>
            <button type="button" className="secondary-button" onClick={onQuickAddWorkout}>Add</button>
          </div>
        )}
      </section>
    </>
  );
}
