# LiftLog – Version 10.1 (Phases 1–10 Maintenance & Audit Fix Release)

LiftLog is a mobile-first personal workout tracker built with React, TypeScript, Vite, and **IndexedDB via Dexie.js**. All data is stored locally in your browser with deterministic LocalStorage migration, serialized autosave & error recovery, atomic workout completion, and validated JSON backup & restore.

## Features

**Workout diary (V2)**
- Monthly calendar with previous/next month navigation and date selection
- Planned and completed indicators on each date
- Multiple workouts per date; Push, Pull, Legs and Custom categories
- Edit workouts, mark them planned/completed, delete with confirmation, add notes
- Home dashboard with totals, quick-start routines and recent sessions

**Exercise library (V3)**
- 67 built-in exercises across 11 muscle groups and 7 equipment types
- Search by name, muscle group, equipment, or everyday muscle aliases (`abs`, `quads`, `lats`, `pecs`)
- Filter by muscle group, equipment, and source (All, Built-in, Custom)
- Expandable exercise cards with descriptions and step-by-step instructions
- Create, edit, and delete custom exercises (with confirmation)

**Custom Routine Builder & Phases 4–6 Workout Engine (V4 / V4.1 / V7)**
- Custom routines (no forced Push/Pull/Legs categories) with target sets, reps, optional target weight, drag-and-drop & Up/Down reordering, edit, duplicate, delete, empty draft support, and safe deleted-exercise snapshots
- Active workout tracking: **Warm-up** / **Normal** set types, weight/reps logging, add/remove sets, add/remove/substitute/reorder exercises mid-workout, skip/unskip, separate per-exercise notes and overall workout notes, and live elapsed duration
- **Same as last time** from Routines, Diary cards, and Home recent sessions (deep-copies previous exercises, set types, weights, and reps without modifying historical sessions, with overwrite confirmation)
- **Previous Performance** comparison for the active exercise
- Timestamp-based **Rest Timer** (`60s`, `90s`, `120s`, custom duration, auto-start, pause, resume, skip, reset, optional Web Audio & vibration) + per-set **Rest History** (`restStartedAt`, `restEndedAt`, `restDurationSeconds`)
- **Workout Summary** with Warm-up badges, per-set rest pills, exercise notes, skipped exercises, and duplicate-safe Diary integration

**Phase 7 — Local Database & Data Safety (V7 / V7.1)**
- **IndexedDB via Dexie.js** (`liftlog_db`, schema v1) storing workouts, custom exercises, routines, sessions, active workout recovery state, and app state (`rest_timer`, migration report)
- **Idempotent LocalStorage migration**: automatically migrates legacy V2/V3/V4/V4.1 keys (`liftlog_workouts`, `liftlog_custom_exercises`, `liftlog_routines`, `liftlog_sessions`, `liftlog_active_workout`, `liftlog_rest_timer`) on first startup without deleting original LocalStorage data and without creating duplicates
- **Serialized Autosave & Recovery**: every edit is queued and persisted atomically to IndexedDB, recovering unfinished workouts and active rest timers across reloads or restarts
- **JSON Export & Import / Backup & Restore** in **Settings**: download complete `.json` backups (`formatVersion: 1`), validate files before mutating state, preview record counts, and restore using **Merge** (skip duplicates) or **Replace** (full reset with confirmation)

**Phase 8 — Progressive Overload Analytics (V10)**
- **Progress Tab (`ProgressAnalytics` + `TrendChart`)**: searchable/filterable exercise analytics with date-range presets (`30D`, `90D`, `6M`, `1Y`, `All`)
- **Weight, Reps & Volume Progression**: tracks latest, previous, and highest working metrics independently per exercise; includes **Reps at specific weight** filtering and separates warm-up sets from normal working volume
- **Estimated 1RM**: calculates Epley estimated 1RM (`weight * (1 + reps / 30)`) across valid weighted working sets (1–12 reps)
- **Personal Records (PRs) & Exercise Comparison**: dynamically detects Max Weight, Best Est. 1RM, Best Session Volume, and Max Reps without duplicate PR alerts on ties; includes side-by-side Exercise Comparison with weighted-set comparability safeguard

**Phase 9 — Home Dashboard & Training Insights (V10)**
- **Overview & Quick Actions**: completed totals, weekly/monthly counts, 4-week average frequency, plus 1-tap `Quick-add workout`, `New routine`, `Open diary`, and quick-start routine chips
- **Consistency & Volume Trends**: 12-week activity consistency heatmap with active streak, toggleable Weekly (8W) / Monthly (6M) working volume bar chart, muscle group distribution bars, clickable Recent PRs, and clickable Recent activity

**Phase 10 — UX & History Management Upgrade (V10)**
- **Enhanced Calendar & Filters**: Month/Year dropdown pickers, monthly completed/planned summary, `Today` jump button, plus Diary history search/filtering (text, workout type, status, muscle group, date range) and Routine search/muscle filtering
- **Historical Editing, Duplication & Scoped Undo**: edit or delete completed sessions directly from `WorkoutSummary` (syncing `sessions` + `workouts` atomically), duplicate workouts onto any target date, and undo deleted workouts/routines or active-workout set/exercise removals via the **Undo** toast

## Requirements

- Node.js (current LTS release) and npm
- A modern browser with IndexedDB support

## Run locally

On Windows PowerShell, use `npm.cmd`:

```powershell
npm.cmd install
npm.cmd run dev
```

On macOS or Linux:

```bash
npm install
npm run dev
```

Open the URL printed by Vite (normally `http://localhost:5173`).

## Production build & automated tests

```powershell
npm.cmd test
npm.cmd run build
```

`npm.cmd test` runs the Vitest suite (validation, Dexie migration, serialized backup/restore, atomic completion & retry recovery, historical edit sync, analytics filter sync, dashboard counting, React StrictMode & component tests). `npm.cmd run build` runs `tsc -b` (strict TypeScript type check) and `vite build` into `dist/`.

## Backup & Restore

1. Open the **Settings** tab and scroll to **Backup & data safety**.
2. Click **Export JSON** to download `liftlog-backup-YYYY-MM-DD.json`.
3. To restore, click **Choose backup file**, review the validated preview counts, choose **Merge with existing data** or **Replace all existing data**, and confirm.

## Project documents

- `PROJECT_HANDOVER.md` – architecture, Dexie schema, migration & backup details, tests, and Phases 8–12 roadmap
- `CHANGELOG.md` – version history

## Git workflow

Extract the V7 files into your existing repository folder without removing `.git`. Check `git status` and `git branch --show-current` before committing, and see `PROJECT_HANDOVER.md` for commands.
