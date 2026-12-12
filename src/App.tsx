import { useEffect, useMemo, useRef, useState } from 'react';
import { App as CapacitorApp } from '@capacitor/app';
import { SplashScreen } from '@capacitor/splash-screen';
import {
  AlertTriangle,
  BookOpen,
  CalendarDays,
  ChartNoAxesCombined,
  ChevronRight,
  Database,
  Dumbbell,
  House,
  Layers,
  RefreshCw,
  Search,
  Settings,
  WifiOff,
  X,
} from 'lucide-react';
import ProgressAnalytics from './components/analytics/ProgressAnalytics';
import Calendar from './components/calendar/Calendar';
import UndoToast from './components/common/UndoToast';
import DashboardHome from './components/dashboard/DashboardHome';
import ExerciseLibrary from './components/exercises/ExerciseLibrary';
import RoutineList from './components/routines/RoutineList';
import AppInstallCard from './components/settings/AppInstallCard';
import DataManagement from './components/settings/DataManagement';
import ActiveWorkout from './components/workout/ActiveWorkout';
import DuplicateWorkoutModal from './components/workout/DuplicateWorkoutModal';
import SessionEditModal from './components/workout/SessionEditModal';
import WorkoutCard from './components/workout/WorkoutCard';
import WorkoutForm from './components/workout/WorkoutForm';
import WorkoutList from './components/workout/WorkoutList';
import WorkoutSummary from './components/workout/WorkoutSummary';
import { BUILT_IN_EXERCISES } from './data/exercises';
import { useLiftLogStore } from './hooks/useLiftLogStore';
import { usePwaStatus } from './hooks/usePwaStatus';
import { useRestTimer } from './hooks/useRestTimer';
import { useWakeLock } from './hooks/useWakeLock';
import { MUSCLE_GROUPS, type Exercise, type MuscleGroup } from './types/exercise';
import type { Routine } from './types/routine';
import type { WorkoutSession } from './types/session';
import type { Workout, WorkoutStatus, WorkoutType } from './types/workout';
import { getDateRangeCutoff } from './utils/analytics';
import { toDateKey } from './utils/date';
import { isNativeApp, resolveAndroidBackDecision } from './utils/platform';
import { type RestTimerState, formatCountdown } from './utils/restTimer';
import {
  closePendingRestOnSession,
  createActiveWorkoutFromRoutine,
  createActiveWorkoutFromSession,
  findLastSessionForWorkoutType,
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
    deleteWorkoutRecord,
    duplicateWorkoutRecord,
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
    deleteCompletedSession,
    updateCompletedSession,
    activeWorkout,
    setActiveWorkout,
    finishActiveWorkout: finishWorkoutAtomically,
    discardActiveWorkout,
    dismissRecoveryNotice,
    undoToast,
    pushUndo,
    performUndo,
    dismissUndo,
  } = store;

  const [activeWorkoutOpen, setActiveWorkoutOpen] = useState(false);
  const didAutoOpenRef = useRef(false);
  const [pendingStart, setPendingStart] = useState<PendingStart | null>(null);
  const [summarySession, setSummarySession] = useState<WorkoutSession | null>(null);
  const [editingSession, setEditingSession] = useState<WorkoutSession | null>(null);
  const [duplicateTarget, setDuplicateTarget] = useState<{ workout?: Workout | null; session?: WorkoutSession | null } | null>(null);
  const [progressExerciseId, setProgressExerciseId] = useState<string | null>(null);
  const [keepScreenAwake, setKeepScreenAwake] = useState<boolean>(() => {
    try {
      const saved = window.localStorage.getItem('liftlog_keep_awake');
      return saved === null ? true : saved !== 'false';
    } catch {
      return true;
    }
  });

  const pwa = usePwaStatus();
  const wakeLockEnabled = Boolean(activeWorkout && activeWorkoutOpen && keepScreenAwake);
  const { status: wakeLockStatus } = useWakeLock(wakeLockEnabled);
  const activeBackOverlayRef = useRef<(() => boolean) | null>(null);
  const tabBackOverlayRef = useRef<(() => boolean) | null>(null);

  function toggleKeepScreenAwake(next: boolean) {
    setKeepScreenAwake(next);
    try {
      window.localStorage.setItem('liftlog_keep_awake', String(next));
    } catch {
      // Ignore storage failures
    }
  }

  const [diaryQuery, setDiaryQuery] = useState('');
  const [diaryTypeFilter, setDiaryTypeFilter] = useState<'All' | WorkoutType>('All');
  const [diaryStatusFilter, setDiaryStatusFilter] = useState<'All' | WorkoutStatus>('All');
  const [diaryMuscleFilter, setDiaryMuscleFilter] = useState<'All' | MuscleGroup>('All');
  const [diaryRangeFilter, setDiaryRangeFilter] = useState<'all' | '30d' | '90d'>('all');

  useEffect(() => {
    if (!store.hydrated || didAutoOpenRef.current) return;
    didAutoOpenRef.current = true;
    if (activeWorkout) {
      setActiveWorkoutOpen(true);
    }
    if (isNativeApp()) {
      void SplashScreen.hide().catch(() => {});
    }
  }, [store.hydrated, activeWorkout]);

  const androidBackHandlerRef = useRef<() => void>(() => {});
  androidBackHandlerRef.current = () => {
    if (activeWorkout && activeWorkoutOpen && activeBackOverlayRef.current?.()) {
      return;
    }
    const hasTopLevelModal = Boolean(
      editingSession
      || duplicateTarget
      || summarySession
      || pendingStart
      || deleteTarget
      || formOpen,
    );
    const hasActiveWorkoutOpen = Boolean(activeWorkout && activeWorkoutOpen);
    const closedTabOverlay = !hasTopLevelModal && !hasActiveWorkoutOpen
      ? Boolean(tabBackOverlayRef.current?.())
      : false;

    const decision = resolveAndroidBackDecision({
      hasEditingSession: Boolean(editingSession),
      hasDuplicateTarget: Boolean(duplicateTarget),
      hasSummarySession: Boolean(summarySession),
      hasPendingStart: Boolean(pendingStart),
      hasDeleteTarget: Boolean(deleteTarget),
      hasFormOpen: formOpen,
      isActiveWorkoutOpen: hasActiveWorkoutOpen,
      hasTabOverlayOpen: closedTabOverlay,
      activeTab: tab,
    });
    switch (decision) {
      case 'close-editing-session':
        setEditingSession(null);
        break;
      case 'close-duplicate':
        setDuplicateTarget(null);
        break;
      case 'close-summary':
        setSummarySession(null);
        break;
      case 'close-pending-start':
        setPendingStart(null);
        break;
      case 'close-delete-confirm':
        setDeleteTarget(null);
        break;
      case 'close-workout-form':
        setFormOpen(false);
        setEditingWorkout(undefined);
        break;
      case 'minimize-active-workout':
        setActiveWorkoutOpen(false);
        break;
      case 'close-tab-overlay':
        break;
      case 'go-home':
        setTab('Home');
        break;
      case 'exit-app':
        void CapacitorApp.exitApp();
        break;
    }
  };

  useEffect(() => {
    if (!isNativeApp()) return;
    let disposed = false;
    const handlePromise = CapacitorApp.addListener('backButton', () => {
      androidBackHandlerRef.current();
    });
    return () => {
      disposed = true;
      void handlePromise.then((h) => {
        if (disposed) return h.remove();
        return h.remove();
      }).catch(() => {});
    };
  }, []);

  const allExercises = useMemo<Exercise[]>(
    () => [...BUILT_IN_EXERCISES, ...customExercises],
    [customExercises],
  );

  const exerciseMap = useMemo(
    () => new Map(allExercises.map((ex) => [ex.id, ex])),
    [allExercises],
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
  const latestWorkouts = useMemo(
    () => [...workouts].sort((a, b) => b.date.localeCompare(a.date) || b.updatedAt.localeCompare(a.updatedAt)).slice(0, 4),
    [workouts],
  );

  const hasDiaryFilters =
    diaryQuery.trim() !== ''
    || diaryTypeFilter !== 'All'
    || diaryStatusFilter !== 'All'
    || diaryMuscleFilter !== 'All'
    || diaryRangeFilter !== 'all';

  const filteredDiaryWorkouts = useMemo(() => {
    if (!hasDiaryFilters) return [];
    const q = diaryQuery.trim().toLowerCase();
    const cutoff = getDateRangeCutoff(diaryRangeFilter);

    return [...workouts]
      .filter((w) => {
        if (diaryTypeFilter !== 'All' && w.type !== diaryTypeFilter) return false;
        if (diaryStatusFilter !== 'All' && w.status !== diaryStatusFilter) return false;
        if (cutoff && w.date < cutoff) return false;

        const linkedSession = w.sessionId ? sessionMap.get(w.sessionId) : undefined;
        if (diaryMuscleFilter !== 'All') {
          if (!linkedSession) return false;
          const matchesMuscle = linkedSession.exercises.some((ex) => {
            if (ex.skipped) return false;
            const m = exerciseMap.get(ex.exerciseId)?.muscleGroup ?? ex.muscleGroupSnapshot;
            return m === diaryMuscleFilter;
          });
          if (!matchesMuscle) return false;
        }

        if (q) {
          const title = (w.type === 'Custom' ? (w.customName ?? '') : w.type).toLowerCase();
          const notes = w.notes.toLowerCase();
          const inSession = linkedSession
            ? linkedSession.routineName.toLowerCase().includes(q)
              || linkedSession.exercises.some((ex) => ex.nameSnapshot.toLowerCase().includes(q))
            : false;
          if (!title.includes(q) && !notes.includes(q) && !inSession) return false;
        }

        return true;
      })
      .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
  }, [
    hasDiaryFilters,
    workouts,
    diaryQuery,
    diaryTypeFilter,
    diaryStatusFilter,
    diaryMuscleFilter,
    diaryRangeFilter,
    sessionMap,
    exerciseMap,
  ]);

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

  async function deleteWorkout() {
    if (!deleteTarget) return;
    const id = deleteTarget.id;
    setDeleteTarget(null);
    await deleteWorkoutRecord(id);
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

  async function handleRetrySave() {
    const retriedSession = await store.retryPendingWrites();
    if (retriedSession) {
      setActiveWorkoutOpen(false);
      setSummarySession(retriedSession);
      setSelectedDate(retriedSession.date);
      setMonthDate(new Date(Number(retriedSession.date.slice(0, 4)), Number(retriedSession.date.slice(5, 7)) - 1, 1));
    }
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
          onRetrySave={() => void handleRetrySave()}
          wakeLockStatus={wakeLockStatus}
          backHandlerRef={activeBackOverlayRef}
          undoToast={undoToast}
          onPushUndo={pushUndo}
          onPerformUndo={() => void performUndo()}
          onDismissUndo={dismissUndo}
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
              onClick={() => void handleRetrySave()}
            >
              <RefreshCw size={12} /> {store.retryingSave ? 'Retrying…' : 'Retry'}
            </button>
          </div>
        )}

        {!pwa.isNative && !pwa.isOnline && (
          <div className="recovery-banner offline-info-banner" role="status">
            <div className="recovery-banner-copy">
              <WifiOff size={15} />
              <span>Offline mode — local IndexedDB workouts, routines &amp; analytics remain ready.</span>
            </div>
          </div>
        )}

        {pwa.updateAvailable && !activeWorkout && (
          <div className="recovery-banner pwa-update-banner" role="status">
            <div className="recovery-banner-copy">
              <RefreshCw size={15} />
              <span>A new LiftLog update is ready. Your local workouts remain safe.</span>
            </div>
            <div className="undo-toast-actions">
              <button
                type="button"
                className="secondary-button retry-save-btn"
                onClick={pwa.applyUpdate}
              >
                Update
              </button>
              <button
                type="button"
                className="mini-icon-btn"
                aria-label="Dismiss update notice"
                onClick={pwa.dismissUpdateNotice}
              >
                <X size={13} />
              </button>
            </div>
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

        {tab === 'Home' && (
          <DashboardHome
            todayLabel={today}
            workouts={workouts}
            sessions={sessions}
            routines={routines}
            allExercises={allExercises}
            activeWorkout={activeWorkout}
            recentWorkouts={latestWorkouts}
            onContinueActive={() => setActiveWorkoutOpen(true)}
            onStartFromRoutines={() => setTab('Routines')}
            onStartRoutine={requestStartRoutine}
            onOpenDiary={() => setTab('Diary')}
            onQuickAddWorkout={openAddForm}
            onCreateRoutine={() => setTab('Routines')}
            onOpenWorkoutItem={(workout) => {
              if (workout.sessionId && sessionIds.has(workout.sessionId)) {
                openSummaryForWorkout(workout);
              } else {
                setSelectedDate(workout.date);
                setMonthDate(new Date(Number(workout.date.slice(0, 4)), Number(workout.date.slice(5, 7)) - 1, 1));
                setTab('Diary');
              }
            }}
            onInspectExercisePR={(exerciseId) => {
              setProgressExerciseId(exerciseId);
              setTab('Progress');
            }}
          />
        )}

        {tab === 'Diary' && <>
          <div className="eyebrow">YOUR TRAINING RECORDS</div><h1>Workout diary</h1>
          <p className="subtext">Choose any date to add, plan, edit, or search your workout history.</p>
          <Calendar
            selectedDate={selectedDate}
            monthDate={monthDate}
            workouts={workouts}
            onSelectDate={setSelectedDate}
            onChangeMonth={setMonthDate}
          />

          <div className="diary-filter-panel">
            <div className="filter-search-row">
              <div className="search-input-wrap">
                <Search size={14} />
                <input
                  type="search"
                  aria-label="Search workout history"
                  placeholder="Search workouts, notes, or exercises…"
                  value={diaryQuery}
                  onChange={(e) => setDiaryQuery(e.target.value)}
                />
              </div>
              {hasDiaryFilters && (
                <button
                  type="button"
                  className="secondary-button clear-filter-btn"
                  onClick={() => {
                    setDiaryQuery('');
                    setDiaryTypeFilter('All');
                    setDiaryStatusFilter('All');
                    setDiaryMuscleFilter('All');
                    setDiaryRangeFilter('all');
                  }}
                >
                  Clear
                </button>
              )}
            </div>

            <div className="diary-filter-selects">
              <select
                aria-label="Filter by workout type"
                value={diaryTypeFilter}
                onChange={(e) => setDiaryTypeFilter(e.target.value as 'All' | WorkoutType)}
              >
                <option value="All">All types</option>
                <option value="Push">Push</option>
                <option value="Pull">Pull</option>
                <option value="Legs">Legs</option>
                <option value="Custom">Custom</option>
              </select>

              <select
                aria-label="Filter by status"
                value={diaryStatusFilter}
                onChange={(e) => setDiaryStatusFilter(e.target.value as 'All' | WorkoutStatus)}
              >
                <option value="All">All statuses</option>
                <option value="completed">Completed</option>
                <option value="planned">Planned</option>
              </select>

              <select
                aria-label="Filter diary by muscle group"
                value={diaryMuscleFilter}
                onChange={(e) => setDiaryMuscleFilter(e.target.value as 'All' | MuscleGroup)}
              >
                <option value="All">All muscles</option>
                {MUSCLE_GROUPS.map((m) => (
                  <option key={m} value={m}>{m}</option>
                ))}
              </select>

              <select
                aria-label="Filter diary by date range"
                value={diaryRangeFilter}
                onChange={(e) => setDiaryRangeFilter(e.target.value as 'all' | '30d' | '90d')}
              >
                <option value="all">All dates</option>
                <option value="30d">Last 30 days</option>
                <option value="90d">Last 90 days</option>
              </select>
            </div>
          </div>

          {hasDiaryFilters ? (
            <section className="selected-day-section">
              <div className="selected-day-heading">
                <div>
                  <span className="eyebrow">HISTORY SEARCH</span>
                  <h2>Matching workouts</h2>
                  <p>{filteredDiaryWorkouts.length} {filteredDiaryWorkouts.length === 1 ? 'result' : 'results'}</p>
                </div>
              </div>
              {filteredDiaryWorkouts.length > 0 ? (
                <div className="workout-list">
                  {filteredDiaryWorkouts.map((workout) => {
                    const matchingPrev = findLastSessionForWorkoutType(sessions, workout.type, workout.customName);
                    const linkedSess = workout.sessionId ? sessionMap.get(workout.sessionId) ?? null : null;
                    return (
                      <WorkoutCard
                        key={workout.id}
                        workout={workout}
                        showDate
                        hasSummary={Boolean(workout.sessionId && sessionIds.has(workout.sessionId))}
                        canRepeatLast={Boolean(matchingPrev)}
                        onViewSummary={openSummaryForWorkout}
                        onSameAsLastTime={matchingPrev ? (w) =>
                          requestRepeatSession(matchingPrev, {
                            linkedWorkoutId: w.status === 'planned' ? w.id : null,
                            workoutType: w.type,
                          }) : undefined}
                        onDuplicate={(w) => setDuplicateTarget({ workout: w, session: linkedSess })}
                        onEdit={openEditForm}
                        onDelete={setDeleteTarget}
                        onToggleStatus={toggleStatus}
                      />
                    );
                  })}
                </div>
              ) : (
                <div className="empty-day">
                  <div className="empty-symbol"><Search size={20} /></div>
                  <strong>No workouts match those filters</strong>
                  <p>Adjust your search text, workout type, muscle group, or date range.</p>
                </div>
              )}
            </section>
          ) : (
            <WorkoutList
              date={selectedDate}
              workouts={selectedWorkouts}
              sessions={sessions}
              sessionIds={sessionIds}
              onAdd={openAddForm}
              onEdit={openEditForm}
              onDelete={setDeleteTarget}
              onDuplicate={(w) => {
                const linkedSess = w.sessionId ? sessionMap.get(w.sessionId) ?? null : null;
                setDuplicateTarget({ workout: w, session: linkedSess });
              }}
              onToggleStatus={toggleStatus}
              onViewSummary={openSummaryForWorkout}
              onSameAsLastTime={(workout, previous) =>
                requestRepeatSession(previous, {
                  linkedWorkoutId: workout.status === 'planned' ? workout.id : null,
                  workoutType: workout.type,
                })
              }
            />
          )}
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
            backHandlerRef={tabBackOverlayRef}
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
            backHandlerRef={tabBackOverlayRef}
          />
        </>}

        {tab === 'Progress' && (
          <>
            <div className="eyebrow">PROGRESSIVE OVERLOAD ANALYTICS</div>
            <h1>Progress</h1>
            <p className="subtext">Track weights, repetitions, working volume, estimated 1RM, and personal records.</p>
            <ProgressAnalytics
              sessions={sessions}
              allExercises={allExercises}
              initialExerciseId={progressExerciseId}
              onStartWorkout={() => setTab('Routines')}
            />
          </>
        )}

        {tab === 'Settings' && <>
          <div className="eyebrow">MAKE LIFTLOG YOURS</div><h1>Settings</h1><p className="subtext">Preferences, local database, and JSON backup management.</p>
          <div className="setting-row"><div><strong>Weight unit</strong><p>Default unit for your workout records</p></div><span className="pill">kg</span></div>
          <div className="setting-row"><div><strong>Data storage</strong><p>All workouts, custom exercises, routines, sessions, and active workouts are persisted in local IndexedDB via Dexie.js.</p></div><span className="pill green-pill">IndexedDB</span></div>

          <div className="section-heading"><h2>App, offline &amp; screen lock</h2><span className="muted small">PWA &amp; device behavior</span></div>
          <AppInstallCard
            pwa={pwa}
            keepScreenAwake={keepScreenAwake}
            wakeLockStatus={wakeLockStatus}
            hasActiveWorkout={Boolean(activeWorkout)}
            onToggleKeepAwake={toggleKeepScreenAwake}
          />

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
            backHandlerRef={tabBackOverlayRef}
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
            <p>
              {deleteTarget.sessionId
                ? 'This workout and its linked completed session will be removed from your log. You can restore it right after with Undo.'
                : 'This workout will be removed from your diary. You can restore it right after with Undo.'}
            </p>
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

      {undoToast && (
        <UndoToast
          toast={undoToast}
          onUndo={() => void performUndo()}
          onDismiss={dismissUndo}
        />
      )}

      {summarySession && (
        <WorkoutSummary
          session={summarySession}
          onClose={() => setSummarySession(null)}
          onEditSession={(sess) => {
            setSummarySession(null);
            setEditingSession(sess);
          }}
          onDuplicateSession={(sess) => {
            const linkedW = workouts.find((w) => w.sessionId === sess.id) ?? null;
            setSummarySession(null);
            setDuplicateTarget({ workout: linkedW, session: sess });
          }}
          onDeleteSession={async (sess) => {
            setSummarySession(null);
            await deleteCompletedSession(sess.id);
          }}
        />
      )}

      {editingSession && (
        <SessionEditModal
          session={editingSession}
          onSave={async (updated) => {
            const saved = await updateCompletedSession(updated);
            setEditingSession(null);
            if (saved) {
              setSummarySession(saved);
              setSelectedDate(saved.date);
              setMonthDate(new Date(Number(saved.date.slice(0, 4)), Number(saved.date.slice(5, 7)) - 1, 1));
            }
          }}
          onClose={() => setEditingSession(null)}
        />
      )}

      {duplicateTarget && (
        <DuplicateWorkoutModal
          workout={duplicateTarget.workout}
          session={duplicateTarget.session}
          onConfirm={async ({ targetDate, status }) => {
            const created = await duplicateWorkoutRecord({
              workout: duplicateTarget.workout,
              session: duplicateTarget.session,
              targetDate,
              status,
            });
            setDuplicateTarget(null);
            setSelectedDate(created.workout.date);
            setMonthDate(new Date(Number(created.workout.date.slice(0, 4)), Number(created.workout.date.slice(5, 7)) - 1, 1));
          }}
          onClose={() => setDuplicateTarget(null)}
        />
      )}
    </main>
  );
}

export default App;
