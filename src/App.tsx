import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BookOpen,
  CalendarDays,
  ChartNoAxesCombined,
  ChevronRight,
  CirclePlus,
  Database,
  Dumbbell,
  FileText,
  History,
  House,
  Layers,
  Play,
  RefreshCw,
  Settings,
  TrendingUp,
  X,
} from 'lucide-react';
import Calendar from './components/calendar/Calendar';
import ExerciseLibrary from './components/exercises/ExerciseLibrary';
import RoutineList from './components/routines/RoutineList';
import DataManagement from './components/settings/DataManagement';
import ActiveWorkout from './components/workout/ActiveWorkout';
import WorkoutForm from './components/workout/WorkoutForm';
import WorkoutList from './components/workout/WorkoutList';
import WorkoutSummary from './components/workout/WorkoutSummary';
import { BUILT_IN_EXERCISES } from './data/exercises';
import { useLiftLogStore } from './hooks/useLiftLogStore';
import { useRestTimer } from './hooks/useRestTimer';
import type { Exercise } from './types/exercise';
import type { Routine } from './types/routine';
import type { WorkoutSession } from './types/session';
import type { Workout, WorkoutType } from './types/workout';
import { toDateKey } from './utils/date';
import { type RestTimerState, formatCountdown } from './utils/restTimer';
import {
  closePendingRestOnSession,
  createActiveWorkoutFromRoutine,
  createActiveWorkoutFromSession,
} from './utils/sessionStorage';

type Tab = 'Home' | 'Diary' | 'Routines' | 'Exercises' | 'Progress' | 'Settings';

const nav: { label: Tab; icon: typeof House }[] = [
  { label: 'Home', icon: House },
  { label: 'Diary', icon: CalendarDays },
  { label: 'Routines', icon: Layers },
  { label: 'Exercises', icon: BookOpen },
  { label: 'Progress', icon: ChartNoAxesCombined },
  { label: 'Settings', icon: Settings },
];

type PendingStart =
  | { kind: 'routine'; routine: Routine }
  | { kind: 'session'; session: WorkoutSession; linkedWorkoutId?: string | null; workoutType?: WorkoutType };

function App() {
  const todayKey = toDateKey(new Date());
  const [tab, setTab] = useState<Tab>('Home');
  const [selectedDate, setSelectedDate] = useState(todayKey);
  const [monthDate, setMonthDate] = useState(() => new Date(new Date().getFullYear(), new Date().getMonth(), 1));
  const [editingWorkout, setEditingWorkout] = useState<Workout | undefined>();
  const [formOpen, setFormOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Workout | null>(null);

  const hydrateTimerRef = useRef<(timer: RestTimerState) => void>(() => {});
  const store = useLiftLogStore((loadedTimer) => {
    hydrateTimerRef.current(loadedTimer);
  });

  const restTimer = useRestTimer({
    onNaturalComplete: (completedAtIso) => {
      store.setActiveWorkout((current) =>
        current ? closePendingRestOnSession(current, completedAtIso, 0) : current,
      );
    },
    onPersist: store.persistRestTimer,
  });
  hydrateTimerRef.current = restTimer.hydrateTimer;

  const {
    workouts,
    setWorkouts,
    createWorkoutRecordId,
    customExercises,
    addExercise,
    updateExercise,
    deleteExercise,
    routines,
    addRoutine,
    updateRoutine,
    deleteRoutine,
    duplicateRoutine,
    sessions,
    activeWorkout,
    setActiveWorkout,
    finishActiveWorkout: finishWorkoutAtomically,
    discardActiveWorkout,
    dismissRecoveryNotice,
  } = store;

  const [activeWorkoutOpen, setActiveWorkoutOpen] = useState(false);
  const didAutoOpenRef = useRef(false);
  const [pendingStart, setPendingStart] = useState<PendingStart | null>(null);
  const [summarySession, setSummarySession] = useState<WorkoutSession | null>(null);

  useEffect(() => {
    if (!store.hydrated || didAutoOpenRef.current) return;
    didAutoOpenRef.current = true;
    if (activeWorkout) {
      setActiveWorkoutOpen(true);
    }
  }, [store.hydrated, activeWorkout]);

  const allExercises = useMemo<Exercise[]>(
    () => [...BUILT_IN_EXERCISES, ...customExercises],
    [customExercises],
  );

  const sessionMap = useMemo(
    () => new Map(sessions.map((session) => [session.id, session])),
    [sessions],
  );

  const sessionIds = useMemo(
    () => new Set(sessions.map((session) => session.id)),
    [sessions],
  );

  const today = new Intl.DateTimeFormat('en-IN', {
    weekday: 'long', day: 'numeric', month: 'long',
  }).format(new Date());

  const selectedWorkouts = useMemo(
    () => workouts.filter((workout) => workout.date === selectedDate),
    [workouts, selectedDate],
  );
  const completedCount = workouts.filter((workout) => workout.status === 'completed').length;
  const plannedCount = workouts.filter((workout) => workout.status === 'planned').length;
  const latestWorkouts = [...workouts].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 4);

  function openAddForm() {
    setEditingWorkout(undefined);
    setFormOpen(true);
  }

  function openEditForm(workout: Workout) {
    setEditingWorkout(workout);
    setFormOpen(true);
  }

  function saveWorkout(data: Omit<Workout, 'id' | 'createdAt' | 'updatedAt'>) {
    const now = new Date().toISOString();
    if (editingWorkout) {
      setWorkouts((current) => current.map((item) => item.id === editingWorkout.id
        ? { ...item, ...data, updatedAt: now }
        : item));
      setSelectedDate(data.date);
      setMonthDate(new Date(Number(data.date.slice(0, 4)), Number(data.date.slice(5, 7)) - 1, 1));
    } else {
      const newWorkout: Workout = {
        ...data,
        id: createWorkoutRecordId(),
        createdAt: now,
        updatedAt: now,
      };
      setWorkouts((current) => [...current, newWorkout]);
      setSelectedDate(data.date);
      setMonthDate(new Date(Number(data.date.slice(0, 4)), Number(data.date.slice(5, 7)) - 1, 1));
    }
    setFormOpen(false);
    setEditingWorkout(undefined);
  }

  function toggleStatus(workout: Workout) {
    setWorkouts((current) => current.map((item) => item.id === workout.id
      ? { ...item, status: item.status === 'completed' ? 'planned' : 'completed', updatedAt: new Date().toISOString() }
      : item));
  }

  function deleteWorkout() {
    if (!deleteTarget) return;
    setWorkouts((current) => current.filter((item) => item.id !== deleteTarget.id));
    setDeleteTarget(null);
  }

  function launchRoutine(routine: Routine) {
    if (routine.exercises.length === 0) return;
    const session = createActiveWorkoutFromRoutine(routine);
    dismissRecoveryNotice();
    restTimer.reset();
    setActiveWorkout(session);
    setActiveWorkoutOpen(true);
    setPendingStart(null);
  }

  function launchFromSession(
    previous: WorkoutSession,
    options?: { linkedWorkoutId?: string | null; workoutType?: WorkoutType },
  ) {
    if (previous.exercises.length === 0) return;
    const session = createActiveWorkoutFromSession(previous, options);
    dismissRecoveryNotice();
    restTimer.reset();
    setActiveWorkout(session);
    setActiveWorkoutOpen(true);
    setPendingStart(null);
  }

  function requestStartRoutine(routine: Routine) {
    if (routine.exercises.length === 0) return;
    if (activeWorkout) {
      setPendingStart({ kind: 'routine', routine });
      return;
    }
    launchRoutine(routine);
  }

  function requestRepeatSession(
    previous: WorkoutSession,
    options?: { linkedWorkoutId?: string | null; workoutType?: WorkoutType },
  ) {
    if (previous.exercises.length === 0) return;
    if (activeWorkout) {
      setPendingStart({
        kind: 'session',
        session: previous,
        linkedWorkoutId: options?.linkedWorkoutId,
        workoutType: options?.workoutType,
      });
      return;
    }
    launchFromSession(previous, options);
  }

  async function handleFinishActiveWorkout(notes: string) {
    const completed = await finishWorkoutAtomically(notes);
    if (!completed) return;
    setActiveWorkoutOpen(false);
    setSummarySession(completed);
    setSelectedDate(completed.date);
    setMonthDate(new Date(Number(completed.date.slice(0, 4)), Number(completed.date.slice(5, 7)) - 1, 1));
  }

  function discardCurrentWorkout() {
    discardActiveWorkout();
    restTimer.skip();
    setActiveWorkoutOpen(false);
  }

  function openSummaryForWorkout(workout: Workout) {
    if (!workout.sessionId) return;
    const found = sessionMap.get(workout.sessionId);
    if (found) setSummarySession(found);
  }

  if (!store.hydrated) {
    return (
      <main className="app-shell db-loading-shell">
        <div className="db-loading-card">
          <span className="brand-mark"><Dumbbell size={20} /></span>
          <strong>Opening LiftLog database…</strong>
          <p>Loading your local workouts, routines, and exercise library.</p>
        </div>
      </main>
    );
  }

  if (activeWorkout && activeWorkoutOpen) {
    return (
      <main className="app-shell">
        <ActiveWorkout
          active={activeWorkout}
          allExercises={allExercises}
          sessions={sessions}
          timer={restTimer.timer}
          remainingMs={restTimer.remainingMs}
          autosaveStatus={store.autosaveStatus}
          persistError={store.persistError}
          onRetrySave={() => void store.retryPendingWrites()}
          onChangeActive={(updater) =>
            setActiveWorkout((current) => (current ? updater(current) : current))
          }
          onSetCompleted={restTimer.triggerAutoStart}
          onTimerStart={restTimer.start}
          onTimerPause={restTimer.pause}
          onTimerResume={restTimer.resume}
          onTimerSkip={() => {
            const nowIso = new Date().toISOString();
            setActiveWorkout((current) =>
              current ? closePendingRestOnSession(current, nowIso, 0) : current,
            );
            restTimer.skip();
          }}
          onTimerReset={() => {
            const nowIso = new Date().toISOString();
            setActiveWorkout((current) =>
              current ? closePendingRestOnSession(current, nowIso, 0) : current,
            );
            restTimer.reset();
          }}
          onTimerSelectDuration={restTimer.selectDuration}
          onTimerUpdatePrefs={restTimer.updatePrefs}
          onMinimize={() => setActiveWorkoutOpen(false)}
          onFinish={handleFinishActiveWorkout}
          onDiscard={discardCurrentWorkout}
        />
      </main>
    );
  }

  return (
    <main className={`app-shell ${activeWorkout ? 'has-active-banner' : ''}`}>
      <header className="topbar">
        <div className="brand"><span className="brand-mark"><Dumbbell size={19} /></span><span>Lift<span className="accent">Log</span></span></div>
        <button className="icon-button" aria-label="Settings" onClick={() => setTab('Settings')}><Settings size={19} /></button>
      </header>

      <section className="page-content">
        {store.loadError && (
          <div className="recovery-banner error" role="alert">
            <div className="recovery-banner-copy">
              <AlertTriangle size={15} />
              <span>{store.loadError}</span>
            </div>
          </div>
        )}

        {store.persistError && (
          <div className="recovery-banner error" role="alert">
            <div className="recovery-banner-copy">
              <AlertTriangle size={15} />
              <span>{store.persistError}</span>
            </div>
            <button
              type="button"
              className="secondary-button retry-save-btn"
              disabled={store.retryingSave}
              onClick={() => void store.retryPendingWrites()}
            >
              <RefreshCw size={12} /> {store.retryingSave ? 'Retrying…' : 'Retry'}
            </button>
          </div>
        )}

        {store.recoveryNotice && (
          <div className="recovery-banner" role="status">
            <div className="recovery-banner-copy">
              <Database size={15} />
              <span>{store.recoveryNotice}</span>
            </div>
            <button
              type="button"
              className="mini-icon-btn"
              aria-label="Dismiss notice"
              onClick={dismissRecoveryNotice}
            >
              <X size={13} />
            </button>
          </div>
        )}

        {tab === 'Home' && <>
          <div className="eyebrow">YOUR PERSONAL WORKOUT ENGINE</div>
          <h1>Stay consistent.<br /><span className="muted-heading">See your progress.</span></h1>
          <p className="subtext">{today}</p>

          <div className="hero-card">
            <div className="hero-copy">
              <span className="eyebrow">{activeWorkout ? 'SESSION IN PROGRESS' : 'READY WHEN YOU ARE'}</span>
              <h2>{activeWorkout ? activeWorkout.routineName : 'Start a workout'}</h2>
              <p>
                {activeWorkout
                  ? 'Your active workout is autosaved in IndexedDB and ready to resume right where you left off.'
                  : 'Launch a custom routine with live set tracking and rest timer, or log directly to your diary.'}
              </p>
              <div className="hero-actions">
                {activeWorkout ? (
                  <button className="primary-button" onClick={() => setActiveWorkoutOpen(true)}>
                    <Play size={16} /> Resume workout
                  </button>
                ) : (
                  <button className="primary-button" onClick={() => setTab('Routines')}>
                    <Play size={16} /> Choose routine
                  </button>
                )}
                <button className="secondary-button" onClick={() => { setTab('Diary'); openAddForm(); }}>
                  <CirclePlus size={15} /> Add diary entry
                </button>
              </div>
            </div>
            <div className="hero-icon"><Dumbbell size={42} strokeWidth={1.4} /></div>
          </div>

          <div className="section-heading"><h2>Your overview</h2><span className="muted small">From your saved diary</span></div>
          <div className="stats-grid">
            <div className="stat-card"><span className="stat-icon"><Activity size={18}/></span><strong>{completedCount}</strong><span>Completed workouts</span></div>
            <div className="stat-card"><span className="stat-icon"><TrendingUp size={18}/></span><strong>{plannedCount}</strong><span>Planned workouts</span></div>
          </div>

          {routines.length > 0 && (
            <>
              <div className="section-heading">
                <h2>Quick start routines</h2>
                <button className="link-button" onClick={() => setTab('Routines')}>All routines <ChevronRight size={14} /></button>
              </div>
              <div className="quick-routine-grid">
                {routines.slice(0, 4).map((routine) => (
                  <button
                    key={routine.id}
                    type="button"
                    className="quick-routine-chip"
                    onClick={() => (routine.exercises.length > 0 ? requestStartRoutine(routine) : setTab('Routines'))}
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

          <div className="section-heading"><h2>Recent sessions</h2><button className="link-button" onClick={() => setTab('Diary')}>Open diary <ChevronRight size={14}/></button></div>
          {latestWorkouts.length ? (
            <div className="workout-list">
              {latestWorkouts.map((workout) => {
                const hasSummary = Boolean(workout.sessionId && sessionIds.has(workout.sessionId));
                return (
                  <div className="recent-row" key={workout.id}>
                    <div>
                      <strong>{workout.type === 'Custom' ? workout.customName : workout.type}</strong>
                      <span>
                        {workout.date}
                        {workout.completedSetCount !== undefined ? ` · ${workout.completedSetCount} sets` : ''}
                      </span>
                    </div>
                    <div className="recent-row-right">
                      {hasSummary && workout.sessionId && (
                        <>
                          <button
                            type="button"
                            className="text-action complete-action"
                            onClick={() => {
                              const found = sessionMap.get(workout.sessionId!);
                              if (found) requestRepeatSession(found);
                            }}
                            aria-label={`Same as last time for ${workout.customName ?? workout.type}`}
                          >
                            <History size={14} /> Repeat
                          </button>
                          <button
                            type="button"
                            className="text-action"
                            onClick={() => openSummaryForWorkout(workout)}
                            aria-label={`View summary for ${workout.customName ?? workout.type}`}
                          >
                            <FileText size={14} /> Summary
                          </button>
                        </>
                      )}
                      <span className={`status-pill ${workout.status}`}>{workout.status}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="empty-card"><div className="empty-symbol"><CalendarDays size={22}/></div><div><strong>Your workout history starts here</strong><p>Once you add workouts or finish a routine, your latest sessions will show up here.</p></div><ChevronRight className="muted" size={18}/></div>
          )}
        </>}

        {tab === 'Diary' && <>
          <div className="eyebrow">YOUR TRAINING RECORDS</div><h1>Workout diary</h1>
          <p className="subtext">Choose any date to add, plan, edit, or review a workout.</p>
          <Calendar
            selectedDate={selectedDate}
            monthDate={monthDate}
            workouts={workouts}
            onSelectDate={setSelectedDate}
            onChangeMonth={setMonthDate}
          />
          <WorkoutList
            date={selectedDate}
            workouts={selectedWorkouts}
            sessions={sessions}
            sessionIds={sessionIds}
            onAdd={openAddForm}
            onEdit={openEditForm}
            onDelete={setDeleteTarget}
            onToggleStatus={toggleStatus}
            onViewSummary={openSummaryForWorkout}
            onSameAsLastTime={(workout, previous) =>
              requestRepeatSession(previous, {
                linkedWorkoutId: workout.status === 'planned' ? workout.id : null,
                workoutType: workout.type,
              })
            }
          />
        </>}

        {tab === 'Routines' && <>
          <div className="eyebrow">CUSTOM TRAINING PLANS</div><h1>Routines</h1>
          <p className="subtext">Create custom routines from your exercise library and launch workouts in one tap.</p>
          <RoutineList
            routines={routines}
            allExercises={allExercises}
            sessions={sessions}
            hasActiveWorkout={Boolean(activeWorkout)}
            onAddRoutine={addRoutine}
            onUpdateRoutine={updateRoutine}
            onDeleteRoutine={deleteRoutine}
            onDuplicateRoutine={duplicateRoutine}
            onStartRoutine={requestStartRoutine}
            onRepeatLastSession={(previous) => requestRepeatSession(previous)}
          />
        </>}

        {tab === 'Exercises' && <>
          <div className="eyebrow">YOUR MOVEMENT REFERENCE</div><h1>Exercise library</h1>
          <p className="subtext">Browse exercises, check how to perform them, and add your own.</p>
          <ExerciseLibrary
            customExercises={customExercises}
            onAddExercise={addExercise}
            onUpdateExercise={updateExercise}
            onDeleteExercise={deleteExercise}
          />
        </>}

        {tab === 'Progress' && <>
          <div className="eyebrow">YOUR TRAINING TRENDS</div><h1>Progress</h1><p className="subtext">Your exercise graphs and overall statistics.</p>
          <div className="placeholder-panel">
            <ChartNoAxesCombined size={30}/>
            <h2>Progress analytics coming next</h2>
            <p>
              Your workout diary and session engine have recorded {sessions.length}{' '}
              detailed {sessions.length === 1 ? 'session' : 'sessions'} and {completedCount} completed diary workouts.
              Exercise-level weight, reps, volume and personal-record trends will be added in Phase 8.
            </p>
          </div>
        </>}

        {tab === 'Settings' && <>
          <div className="eyebrow">MAKE LIFTLOG YOURS</div><h1>Settings</h1><p className="subtext">Preferences, local database, and JSON backup management.</p>
          <div className="setting-row"><div><strong>Weight unit</strong><p>Default unit for your workout records</p></div><span className="pill">kg</span></div>
          <div className="setting-row"><div><strong>Data storage</strong><p>All workouts, custom exercises, routines, sessions, and active workouts are persisted in local IndexedDB via Dexie.js.</p></div><span className="pill green-pill">IndexedDB</span></div>

          <div className="section-heading"><h2>Backup &amp; data safety</h2><span className="muted small">Offline JSON export &amp; restore</span></div>
          <DataManagement
            counts={{
              workouts: workouts.length,
              customExercises: customExercises.length,
              routines: routines.length,
              sessions: sessions.length,
              hasActiveWorkout: Boolean(activeWorkout),
            }}
            migrationReport={store.migrationReport}
            autosaveStatus={store.autosaveStatus}
            onExportBackup={store.exportBackup}
            onRestoreBackup={store.restoreBackup}
            onRerunMigration={store.rerunMigration}
          />
        </>}
      </section>

      {activeWorkout && (
        <button
          type="button"
          className="active-resume-banner"
          onClick={() => setActiveWorkoutOpen(true)}
        >
          <div className="active-resume-info">
            <span className="resume-dot" aria-hidden="true" />
            <div>
              <strong>{activeWorkout.routineName}</strong>
              <span>
                In progress
                {restTimer.timer.status === 'running'
                  ? ` · Rest ${formatCountdown(restTimer.remainingMs)}`
                  : ''}
              </span>
            </div>
          </div>
          <span className="resume-cta">Resume <ChevronRight size={15} /></span>
        </button>
      )}

      <nav className="bottom-nav" aria-label="Main navigation">
        {nav.map(({ label, icon: Icon }) => (
          <button
            key={label}
            className={`nav-item ${tab === label ? 'active' : ''}`}
            onClick={() => setTab(label)}
          >
            <Icon size={20}/><span>{label}</span>
          </button>
        ))}
      </nav>

      {formOpen && (
        <WorkoutForm
          date={selectedDate}
          workout={editingWorkout}
          onSave={saveWorkout}
          onClose={() => { setFormOpen(false); setEditingWorkout(undefined); }}
        />
      )}

      {deleteTarget && (
        <div className="modal-backdrop" role="presentation" onMouseDown={(event) => {
          if (event.target === event.currentTarget) setDeleteTarget(null);
        }}>
          <div className="confirm-dialog" role="dialog" aria-modal="true" aria-labelledby="delete-title">
            <span className="eyebrow">DELETE SESSION</span>
            <h2 id="delete-title">Delete this workout?</h2>
            <p>This action cannot be undone. The workout will be removed from your diary.</p>
            <div className="form-actions">
              <button className="secondary-button" onClick={() => setDeleteTarget(null)}>Cancel</button>
              <button className="danger-button" onClick={deleteWorkout}>Delete workout</button>
            </div>
          </div>
        </div>
      )}

      {pendingStart && (
        <div className="modal-backdrop" role="presentation" onMouseDown={(event) => {
          if (event.target === event.currentTarget) setPendingStart(null);
        }}>
          <div className="confirm-dialog" role="dialog" aria-modal="true" aria-labelledby="replace-active-title">
            <span className="eyebrow">ACTIVE WORKOUT IN PROGRESS</span>
            <h2 id="replace-active-title">
              Start &ldquo;{pendingStart.kind === 'routine' ? pendingStart.routine.name : pendingStart.session.routineName}&rdquo;?
            </h2>
            <p>
              You currently have &ldquo;{activeWorkout?.routineName}&rdquo; in progress. Starting{' '}
              {pendingStart.kind === 'session' ? 'a "Same as last time" session' : 'a new routine'} will discard that unfinished session.
            </p>
            <div className="form-actions">
              <button type="button" className="secondary-button" onClick={() => {
                setPendingStart(null);
                setActiveWorkoutOpen(true);
              }}>
                Resume current
              </button>
              <button
                type="button"
                className="primary-button"
                onClick={() => {
                  if (pendingStart.kind === 'routine') {
                    launchRoutine(pendingStart.routine);
                  } else {
                    launchFromSession(pendingStart.session, {
                      linkedWorkoutId: pendingStart.linkedWorkoutId,
                      workoutType: pendingStart.workoutType,
                    });
                  }
                }}
              >
                Start new workout
              </button>
            </div>
          </div>
        </div>
      )}

      {summarySession && (
        <WorkoutSummary
          session={summarySession}
          onClose={() => setSummarySession(null)}
        />
      )}
    </main>
  );
}

export default App;
