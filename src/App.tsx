import { useEffect, useMemo, useState } from 'react';
import {
  Activity, BookOpen, CalendarDays, ChartNoAxesCombined, ChevronRight,
  CirclePlus, Dumbbell, House, Settings, TrendingUp,
} from 'lucide-react';
import Calendar from './components/calendar/Calendar';
import ExerciseLibrary from './components/exercises/ExerciseLibrary';
import WorkoutForm from './components/workout/WorkoutForm';
import WorkoutList from './components/workout/WorkoutList';
import type { Workout } from './types/workout';
import { useCustomExercises } from './hooks/useCustomExercises';
import { toDateKey } from './utils/date';
import { loadWorkouts, saveWorkouts } from './utils/storage';

type Tab = 'Home' | 'Diary' | 'Exercises' | 'Progress' | 'Settings';

const nav: { label: Tab; icon: typeof House }[] = [
  { label: 'Home', icon: House },
  { label: 'Diary', icon: CalendarDays },
  { label: 'Exercises', icon: BookOpen },
  { label: 'Progress', icon: ChartNoAxesCombined },
  { label: 'Settings', icon: Settings },
];

function App() {
  const todayKey = toDateKey(new Date());
  const [tab, setTab] = useState<Tab>('Home');
  const [workouts, setWorkouts] = useState<Workout[]>(() => loadWorkouts());
  const [selectedDate, setSelectedDate] = useState(todayKey);
  const [monthDate, setMonthDate] = useState(() => new Date(new Date().getFullYear(), new Date().getMonth(), 1));
  const [editingWorkout, setEditingWorkout] = useState<Workout | undefined>();
  const [formOpen, setFormOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Workout | null>(null);
  const { customExercises, addExercise, updateExercise, deleteExercise } = useCustomExercises();

  useEffect(() => {
    saveWorkouts(workouts);
  }, [workouts]);

  const today = new Intl.DateTimeFormat('en-IN', {
    weekday: 'long', day: 'numeric', month: 'long',
  }).format(new Date());

  const selectedWorkouts = useMemo(
    () => workouts.filter((workout) => workout.date === selectedDate),
    [workouts, selectedDate],
  );
  const completedCount = workouts.filter((workout) => workout.status === 'completed').length;
  const plannedCount = workouts.filter((workout) => workout.status === 'planned').length;
  const latestWorkouts = [...workouts].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 3);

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
        id: typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`,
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

  return (
    <main className="app-shell">
      <header className="topbar">
        <div className="brand"><span className="brand-mark"><Dumbbell size={19} /></span><span>Lift<span className="accent">Log</span></span></div>
        <button className="icon-button" aria-label="Settings" onClick={() => setTab('Settings')}><Settings size={19} /></button>
      </header>

      <section className="page-content">
        {tab === 'Home' && <>
          <div className="eyebrow">YOUR PERSONAL WORKOUT DIARY</div>
          <h1>Stay consistent.<br /><span className="muted-heading">See your progress.</span></h1>
          <p className="subtext">{today}</p>

          <div className="hero-card">
            <div className="hero-copy">
              <span className="eyebrow">READY WHEN YOU ARE</span>
              <h2>Log a workout</h2>
              <p>Add a workout for today or choose any past date.</p>
              <button className="primary-button" onClick={() => { setTab('Diary'); openAddForm(); }}><CirclePlus size={17} /> Add workout</button>
            </div>
            <div className="hero-icon"><Dumbbell size={42} strokeWidth={1.4} /></div>
          </div>

          <div className="section-heading"><h2>Your overview</h2><span className="muted small">From your saved diary</span></div>
          <div className="stats-grid">
            <div className="stat-card"><span className="stat-icon"><Activity size={18}/></span><strong>{completedCount}</strong><span>Completed workouts</span></div>
            <div className="stat-card"><span className="stat-icon"><TrendingUp size={18}/></span><strong>{plannedCount}</strong><span>Planned workouts</span></div>
          </div>
          <div className="section-heading"><h2>Recent sessions</h2><button className="link-button" onClick={() => setTab('Diary')}>Open diary <ChevronRight size={14}/></button></div>
          {latestWorkouts.length ? (
            <div className="workout-list">
              {latestWorkouts.map((workout) => (
                <div className="recent-row" key={workout.id}>
                  <div><strong>{workout.type === 'Custom' ? workout.customName : workout.type}</strong><span>{workout.date}</span></div>
                  <span className={`status-pill ${workout.status}`}>{workout.status}</span>
                </div>
              ))}
            </div>
          ) : (
            <div className="empty-card"><div className="empty-symbol"><CalendarDays size={22}/></div><div><strong>Your workout history starts here</strong><p>Once you add workouts, your latest sessions and progress will show up on this screen.</p></div><ChevronRight className="muted" size={18}/></div>
          )}
        </>}

        {tab === 'Diary' && <>
          <div className="eyebrow">YOUR TRAINING RECORDS</div><h1>Workout diary</h1>
          <p className="subtext">Choose any date to add, plan or edit a workout.</p>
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
            onAdd={openAddForm}
            onEdit={openEditForm}
            onDelete={setDeleteTarget}
            onToggleStatus={toggleStatus}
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
          <div className="placeholder-panel"><ChartNoAxesCombined size={30}/><h2>Progress analytics coming next</h2><p>Your workout diary is now collecting completed sessions. Exercise-level weight, reps, volume and personal-record trends can be added in a later version.</p></div>
        </>}

        {tab === 'Settings' && <>
          <div className="eyebrow">MAKE LIFTLOG YOURS</div><h1>Settings</h1><p className="subtext">Preferences and data management.</p>
          <div className="setting-row"><div><strong>Weight unit</strong><p>Default unit for your workout records</p></div><span className="pill">kg</span></div>
          <div className="setting-row"><div><strong>Data storage</strong><p>Your workout diary and custom exercises are saved in this browser on this device.</p></div><span className="pill green-pill">Local-first</span></div>
          <div className="setting-row"><div><strong>Backup and restore</strong><p>Workout export and restore can be added in a later version.</p></div><span className="pill">Coming later</span></div>
        </>}
      </section>

      <nav className="bottom-nav" aria-label="Main navigation">
        {nav.map(({ label, icon: Icon }) => <button key={label} className={`nav-item ${tab === label ? 'active' : ''}`} onClick={() => setTab(label)}><Icon size={20}/><span>{label}</span></button>)}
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
    </main>
  );
}

export default App;
