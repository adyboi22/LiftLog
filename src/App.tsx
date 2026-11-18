import { useState } from 'react';
import {
  Activity, CalendarDays, ChartNoAxesCombined, ChevronRight,
  CirclePlus, Dumbbell, House, Settings, TrendingUp,
} from 'lucide-react';

type Tab = 'Home' | 'Diary' | 'Progress' | 'Settings';

const nav: { label: Tab; icon: typeof House }[] = [
  { label: 'Home', icon: House },
  { label: 'Diary', icon: CalendarDays },
  { label: 'Progress', icon: ChartNoAxesCombined },
  { label: 'Settings', icon: Settings },
];

function App() {
  const [tab, setTab] = useState<Tab>('Home');
  const today = new Intl.DateTimeFormat('en-IN', {
    weekday: 'long', day: 'numeric', month: 'long',
  }).format(new Date());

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
              <button className="primary-button" onClick={() => setTab('Diary')}><CirclePlus size={17} /> Add workout</button>
            </div>
            <div className="hero-icon"><Dumbbell size={42} strokeWidth={1.4} /></div>
          </div>

          <div className="section-heading"><h2>Your overview</h2><span className="muted small">Your records will appear here</span></div>
          <div className="stats-grid">
            <div className="stat-card"><span className="stat-icon"><Activity size={18}/></span><strong>—</strong><span>Workouts logged</span></div>
            <div className="stat-card"><span className="stat-icon"><TrendingUp size={18}/></span><strong>—</strong><span>Personal records</span></div>
          </div>
          <div className="empty-card"><div className="empty-symbol"><CalendarDays size={22}/></div><div><strong>Your workout history starts here</strong><p>Once you add workouts, your latest sessions and progress will show up on this screen.</p></div><ChevronRight className="muted" size={18}/></div>
        </>}

        {tab === 'Diary' && <>
          <div className="eyebrow">YOUR TRAINING RECORDS</div><h1>Workout diary</h1>
          <p className="subtext">Choose a date to add or edit what you did.</p>
          <div className="placeholder-panel"><CalendarDays size={28}/><h2>Your diary is ready</h2><p>In Phase 2, this screen will let you select any date, create a workout, edit old entries and copy your last session.</p><button className="primary-button" onClick={() => setTab('Home')}>Back to home</button></div>
        </>}

        {tab === 'Progress' && <>
          <div className="eyebrow">YOUR TRAINING TRENDS</div><h1>Progress</h1><p className="subtext">Your exercise graphs and overall statistics.</p>
          <div className="placeholder-panel"><ChartNoAxesCombined size={30}/><h2>Your progress will build here</h2><p>Once you have completed workout records, you'll be able to view weight, reps, volume and personal-record trends for each exercise.</p></div>
        </>}

        {tab === 'Settings' && <>
          <div className="eyebrow">MAKE LIFTLOG YOURS</div><h1>Settings</h1><p className="subtext">Preferences and data management.</p>
          <div className="setting-row"><div><strong>Weight unit</strong><p>Default unit for your workout records</p></div><span className="pill">kg</span></div>
          <div className="setting-row"><div><strong>Data storage</strong><p>Designed to keep your records on this device</p></div><span className="pill green-pill">Local-first</span></div>
          <div className="setting-row"><div><strong>Backup and restore</strong><p>We'll add workout export and restore in a later phase.</p></div><span className="pill">Coming later</span></div>
        </>}
      </section>

      <nav className="bottom-nav" aria-label="Main navigation">
        {nav.map(({ label, icon: Icon }) => <button key={label} className={`nav-item ${tab === label ? 'active' : ''}`} onClick={() => setTab(label)}><Icon size={20}/><span>{label}</span></button>)}
      </nav>
    </main>
  );
}

export default App;
