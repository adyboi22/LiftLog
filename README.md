# LiftLog – Version 4.1 (Workout Engine Completion)

LiftLog is a mobile-first personal workout tracker built with React, TypeScript and Vite. Everything is stored locally in your browser (`localStorage`) with no account or server required.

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

**Custom Routine Builder (V4)**
- Create fully custom routines (no forced Push/Pull/Legs categories)
- Add exercises directly from the Exercise Library with search and filters
- Configure target sets, target reps, and optional target weight (kg) per exercise
- Reorder exercises via drag-and-drop or accessible Move Up / Move Down controls
- Edit, duplicate, and delete routines (with confirmation)
- Supports empty routines as drafts with validation before starting a workout
- Safely preserves deleted custom exercise name snapshots inside existing routines

**Active Workout Engine, Rest Timer & Summary (V4 / V4.1)**
- Launch an active workout directly from any saved routine or via **Same as last time** (from Routines, Diary workouts of matching type/name, or Home recent sessions)
- Deep-copies previous exercises, set types, weights, and reps into a fresh session without altering historical records, and confirms before overwriting an active workout
- Large, gym-friendly set logging rows with **Warm-up** / **Normal** set type toggles, weight/reps inputs, completion toggle, and add/remove sets
- Per-exercise notes editable mid-workout and preserved in completed sessions and summaries
- Add exercises from the V3 library mid-session, remove exercises with confirmation, substitute exercises in place, skip exercises, and keep exercise ordering intact
- Live elapsed workout duration and automatic refresh recovery (`liftlog_active_workout`)
- Timestamp-based Rest Timer (`60s`, `90s`, `120s`, plus custom duration) that stays accurate across inactive browser tabs, auto-starts when completing a set, and supports pause, resume, skip, reset, optional Web Audio chime, and optional device vibration where supported
- **Per-set Rest History** storing actual `restStartedAt`, `restEndedAt`, and `restDurationSeconds` independently of the global timer's UI state
- **Previous Performance** lookup displaying the most recent completed sets (including Warm-up/Normal tags) for the active exercise
- **Workout Summary** on completion with duration, completed sets, Warm-up indicators, per-set rest history, exercise notes, skipped exercises, and automatic Diary integration without duplicate entries

## Requirements

- Node.js (current LTS release) and npm
- A modern browser

## Run locally

On Windows PowerShell, use `npm.cmd` (PowerShell can block `npm.ps1`):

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

## Production build

```powershell
npm.cmd run build
```

This runs `tsc -b` (strict TypeScript type check) and `vite build`. Output goes to `dist/`. To preview it:

```powershell
npm.cmd run preview
```

## Data storage

All data is saved locally in your browser on this device. Clearing site data removes it.

| localStorage key | Contents |
| --- | --- |
| `liftlog_workouts` | Diary workouts (V2 format, optionally linked to V4 sessions via `sessionId`) |
| `liftlog_custom_exercises` | User-created exercises (V3) |
| `liftlog_custom_exercises_backup` | Created only if stored custom exercise data was malformed |
| `liftlog_routines` | Custom routines and target sets/reps/weights (V4) |
| `liftlog_routines_backup` | Created only if stored routine data was malformed |
| `liftlog_sessions` | Completed workout sessions and set logs (V4) |
| `liftlog_sessions_backup` | Created only if stored session data was malformed |
| `liftlog_active_workout` | In-progress workout state for refresh recovery (V4) |
| `liftlog_rest_timer` | Rest timer state and preferences (V4) |

## Project documents

- `PROJECT_HANDOVER.md` – architecture, storage schema, V1–V4 history and maintenance guide
- `CHANGELOG.md` – version history

## Git workflow

Extract the V4 files into your existing repository folder without removing `.git`. Check `git status` and `git branch --show-current` before committing, and see `PROJECT_HANDOVER.md` for commands.
