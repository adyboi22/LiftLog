# LiftLog – Project Handover

Last updated for **Version 4.1.0 (Workout Engine Completion)**.

## 1. Project overview

LiftLog is a personal workout tracking single-page web app with no backend: all user data is stored locally in the browser's `localStorage`. The design uses a dark theme with a lime-green accent (`#b8ed62`), mobile-first layout, and an app shell capped at `620px` wide centred on larger screens.

- Local project directory (owner's machine): `D:\liftlog`
- Owner's shell: Windows PowerShell. Use `npm.cmd` instead of `npm` when PowerShell execution policy blocks `npm.ps1`.

## 2. Current version

**4.1.0** – Workout Engine Completion. Navigation: `Home`, `Diary`, `Routines`, `Exercises`, `Progress`, `Settings` (plus full-screen `ActiveWorkout` mode while training).

## 3. Version history (V1 through V4)

### V1 – Initial application
- Initial interface, 4-tab navigation (`Home`, `Diary`, `Progress`, `Settings`), dark theme, responsive layout.

### V2 – Workout diary
- Monthly calendar with previous/next month navigation and date selection.
- Multiple workouts per date; `Push`, `Pull`, `Legs`, and `Custom` categories.
- `planned` and `completed` statuses with one-click toggle.
- Workout creation, editing, deletion with confirmation, and notes.
- Calendar dot indicators, Home overview statistics, and recent sessions.
- `localStorage` persistence under `liftlog_workouts`.

### V3 – Exercise library
- `Exercises` tab with search (supporting punctuation tolerance and muscle aliases like `abs`, `quads`, `lats`, `pecs`), muscle group filter, equipment filter, and source filter (`All`, `Built-in`, `Custom`).
- 67 built-in exercises across 11 muscle groups and 7 equipment types, each with description and ordered instructions.
- Custom exercises (`liftlog_custom_exercises`): create, edit, delete with confirmation, duplicate protection, and defensive loading with backup (`liftlog_custom_exercises_backup`).

### V4 / V4.1 – Workout engine & completion (Current)
- **Module A – Custom Routine Builder**:
  - `Routines` tab with fully custom routine names (no forced Push/Pull/Legs categories) and optional notes.
  - Reusable `ExercisePickerModal` pulling from V3's built-in + custom library.
  - Per-exercise target sets, target reps, and optional target weight (`kg`).
  - Reordering via HTML5 drag-and-drop and accessible Move Up / Move Down buttons.
  - Edit, duplicate, and delete with confirmation.
  - Empty routine draft support with validation when starting an empty routine.
  - Safe snapshot handling when a referenced custom exercise is deleted from `liftlog_custom_exercises`.
- **Module B – Active Workout Tracking, Management & Recovery**:
  - Launches an `ActiveWorkoutSession` from any non-empty routine, or via **Same as last time** from a previous completed session of the same routine or workout type (`Push`, `Pull`, `Legs`, `Custom`), deep-copying exercises, set types (`warmup`/`normal`), weights, and reps without mutating historical sessions.
  - Confirms before overwriting an existing in-progress active workout.
  - Log actual weight, reps, and set type (`Warm-up` or `Normal`) per set, add/edit/remove sets, mark sets complete, track completed vs planned sets.
  - Per-exercise `notes` editable mid-workout and preserved in completed sessions and summaries.
  - Exercise stepper pills, `+ Add` exercise from V3 library preserving order, `Remove` exercise with confirmation (guarded when 1 exercise remains), Previous/Next navigation, Skip/Unskip, Substitute from library, and collapsible "How to" instructions.
  - Timestamp-based elapsed workout timer (`startedAt`).
  - Automatic persistence to `liftlog_active_workout` and seamless restoration on page reload; minimize/resume banner when browsing other tabs mid-workout.
  - Finish workout confirmation modal (with session notes and two-step Discard option).
- **Module C – Rest Timer & Per-Set Rest History**:
  - Presets (`60s`, `90s`, `120s`) plus custom duration input (`5`–`3600` seconds).
  - Auto-starts when marking a set complete (toggleable preference).
  - Pause, resume, skip, reset, and manual start controls.
  - Timestamp-based (`endTimeMs - Date.now()`) + `visibilitychange`/`focus` listeners so countdowns never drift when browser tabs become inactive.
  - Optional Web Audio API chime and `navigator.vibrate` alert, strictly gated by capability checks.
  - **Per-set Rest History**: `pendingRest` on `ActiveWorkoutSession` records `restStartedAt`, `restEndedAt`, and `restDurationSeconds` onto each completed `LoggedSet` when the timer expires naturally, is skipped/reset, the next set is completed, or the workout finishes—completely decoupled from the global timer's UI state.
- **Module D – Previous Performance**:
  - Displays the most recent completed sets (including `Warm-up`/`Normal` labels, weight, and reps) for the current exercise from `liftlog_sessions` without inventing data.
- **Module E – Workout Summary & Diary Integration**:
  - Summary modal showing routine name, date, duration, completed exercises, completed sets with Warm-up tags, per-set rest history, total recorded rest, weight/reps, total volume, per-exercise notes, and skipped exercises.
  - Completed sessions saved to `liftlog_sessions` and accessible later via `View summary` in Home and Diary cards.
  - Smart Diary synchronization updates/promotes an existing linked or matching `planned` workout on that date instead of creating duplicate entries.

## 4. Technology stack

| Item | Version observed in V4 build |
| --- | --- |
| React / React DOM | `latest` (installed 19.3.1 in V3/V4 env) |
| TypeScript | `latest` (strict mode, `noUnusedLocals`, `noUnusedParameters`) |
| Vite | `8.4.1` |
| @vitejs/plugin-react | `latest` |
| Tailwind CSS + @tailwindcss/vite | `latest` (hand-written CSS in `src/styles.css`) |
| lucide-react | `latest` |

## 5. Architecture

State is managed in `App.tsx` and dedicated persistence hooks (`useCustomExercises`, `useRoutines`, `useSessions`, `useRestTimer`) without external state libraries or routers.

```
src/
  main.tsx                              App bootstrap
  App.tsx                               Shell, 6-tab navigation, ActiveWorkout mode, Summary & Diary sync
  styles.css                            Dark theme + lime accent styles (V2, V3, V4 sections)
  types/
    workout.ts                          Workout, WorkoutType, WorkoutStatus + optional V4 session link fields
    exercise.ts                         MuscleGroup, Equipment, Exercise union & type guards
    routine.ts                          Routine, RoutineExercise, RoutineFormData
    session.ts                          LoggedSet, SessionExercise, ActiveWorkoutSession, WorkoutSession, PreviousPerformance
  data/
    exercises.ts                        67 built-in exercises
  hooks/
    useCustomExercises.ts               Custom exercises state + localStorage sync
    useRoutines.ts                      Routines state + CRUD + duplicate
    useSessions.ts                      Completed sessions + active workout recovery state
    useRestTimer.ts                     Timestamp-based countdown state, visibility sync, alerts
  utils/
    date.ts                             Date key & calendar helpers
    storageHelpers.ts                   Shared ID, sanitization, backup, and safe JSON load/save helpers
    storage.ts                          Diary workouts (`liftlog_workouts`) load/save
    exerciseStorage.ts                  Custom exercises (`liftlog_custom_exercises`) load/save/backup
    exerciseUtils.ts                    Search, filtering, grouping, duplicate detection
    routineStorage.ts                   Routines (`liftlog_routines`) load/save/duplicate/sanitize
    sessionStorage.ts                   Sessions, active recovery, previous performance, diary sync, duration formatting
    restTimer.ts                        Pure timestamp timer transitions, Web Audio chime, vibration capability checks
  components/
    calendar/Calendar.tsx               Monthly calendar with status dots
    exercises/
      ExerciseLibrary.tsx               Exercises tab
      ExerciseFilters.tsx               Search + muscle/equipment/source filters
      ExerciseCard.tsx                  Expandable exercise card
      ExerciseForm.tsx                  Custom exercise create/edit modal
      ExerciseDeleteDialog.tsx          Custom exercise delete confirmation
      ExercisePickerModal.tsx           Reusable searchable library picker (used by RoutineForm & ActiveWorkout)
    routines/
      RoutineList.tsx                   Routines tab list, validation, duplicate/delete/start actions
      RoutineForm.tsx                   Routine create/edit modal with drag & button reordering
      RoutineDeleteDialog.tsx           Routine delete confirmation
    timer/
      RestTimer.tsx                     SVG ring countdown, presets, custom duration, audio/vibration toggles
    workout/
      WorkoutForm.tsx                   Diary workout add/edit modal
      WorkoutCard.tsx                   Diary card (with optional V4 stats + View summary button)
      WorkoutList.tsx                   Selected date workout list
      ActiveWorkout.tsx                 Live gym-focused workout session screen
      WorkoutSummary.tsx                Completed workout summary modal
```

## 6. localStorage structure & data relationships

| Key | Written by | Format & purpose |
| --- | --- | --- |
| `liftlog_workouts` | `utils/storage.ts` | JSON array of `Workout` (V2 compatible; V4 adds optional `sessionId`, `routineId`, `durationSeconds`, `exerciseCount`, `completedSetCount`) |
| `liftlog_custom_exercises` | `utils/exerciseStorage.ts` | JSON array of `CustomExercise` |
| `liftlog_custom_exercises_backup` | `utils/exerciseStorage.ts` | Raw string backup if custom exercises JSON was malformed |
| `liftlog_routines` | `utils/routineStorage.ts` | JSON array of `Routine` |
| `liftlog_routines_backup` | `utils/routineStorage.ts` | Raw string backup if routines JSON was malformed |
| `liftlog_sessions` | `utils/sessionStorage.ts` | JSON array of completed `WorkoutSession` |
| `liftlog_sessions_backup` | `utils/sessionStorage.ts` | Raw string backup if sessions JSON was malformed |
| `liftlog_active_workout` | `utils/sessionStorage.ts` | Single `ActiveWorkoutSession` JSON object (removed on finish or discard) |
| `liftlog_active_workout_backup` | `utils/sessionStorage.ts` | Raw string backup if active workout JSON was corrupt |
| `liftlog_rest_timer` | `utils/restTimer.ts` | `RestTimerState` JSON object (`status`, `durationSeconds`, `remainingMs`, `endTimeMs`, preferences) |

### Data relationships
- **Routines → Exercises**: `RoutineExercise.exerciseId` references `Exercise.id` (built-in slug or `custom-<uuid>`). `nameSnapshot`, `muscleGroupSnapshot`, and `equipmentSnapshot` are stored alongside it so deleting a custom exercise never breaks saved routines or historical sessions.
- **Routines → Active Workout → Completed Session**: Starting a routine copies its exercises into an `ActiveWorkoutSession` in `liftlog_active_workout` with `targetSets` pre-populated `LoggedSet` rows. Finishing converts it into a `WorkoutSession` in `liftlog_sessions` and clears `liftlog_active_workout`.
- **Completed Session → Diary (`liftlog_workouts`)**: `syncCompletedSessionToWorkouts` checks for an existing workout with matching `sessionId`, an explicit `linkedWorkoutId`, or an unlinked `planned` workout on the same date with a matching name—updating/promoting it instead of creating duplicate diary rows.

## 7. How key systems work

### Active workouts & refresh recovery
Every set edit, completion toggle, exercise switch, skip, substitution, or note change updates `activeWorkout` state, which `useSessions` persists to `liftlog_active_workout`. On app startup, `loadActiveWorkout()` restores the session and `App.tsx` initializes `activeWorkoutOpen = Boolean(activeWorkout)`, returning the user straight to their session. `startedAt` is stored as an ISO timestamp so elapsed duration (`Date.now() - Date.parse(startedAt)`) remains accurate across refreshes and inactive tabs.

### Rest timer
`RestTimerState` stores `endTimeMs` (`Date.now() + remainingMs`) whenever `status === 'running'`. `useRestTimer` updates UI state every 200 ms and also listens to `visibilitychange` and `window.focus` events, computing `Math.max(0, endTimeMs - Date.now())`. If a mobile browser throttles background timers, returning to the tab immediately snaps to the true remaining time or triggers completion. Audio uses a shared Web Audio API `AudioContext` unlocked during user clicks; vibration checks `typeof navigator.vibrate === 'function'` and disables itself cleanly on unsupported devices.

## 8. How to install and run

```powershell
npm.cmd install
npm.cmd run dev      # local development server
npm.cmd run build    # type-check (tsc -b) + production bundle (dist/)
npm.cmd run preview  # preview production bundle
```

## 9. Known limitations

- All data is per-browser and per-device; there is no cloud sync or JSON export/import yet.
- Multi-tab concurrent editing has no cross-tab synchronization (`storage` event listener is not wired).
- Background browser tabs cannot play audio chimes or vibrate reliably on all mobile OSes while the screen is locked or browser is suspended; alerts fire as soon as the tab/timer executes or resumes focus.
- Vibration (`navigator.vibrate`) is unsupported on desktop browsers and iOS Safari; the UI disables the toggle and labels it accordingly.
- The `Progress` tab shows live counts of recorded sessions and completed workouts, while detailed charts/PR graphs remain a future milestone.
- `package.json` uses `"latest"` dependency specifiers (carried over from V2/V3).

## 10. Verification performed for V4.1

- **Production build**: `npm.cmd install` and `npm.cmd run build` (`tsc -b && vite build`) passed with exit code 0.
- **Unit & storage checks**: Ran `verify_v4_1.ts` via `tsc` + Node v24.21.0 verifying V2 `liftlog_workouts` and V3 `liftlog_custom_exercises` preservation, backward-compatible sanitization of V4.0 sessions lacking V4.1 fields, Warm-up/Normal set types, per-exercise notes, per-set rest history independence from global timer state, `Same as last time` deep-cloning & historical immutability (by routine and workout type), active exercise append ordering, and diary sync.
- **Browser end-to-end verification (headless webview at 375×812)**: Verified V2-style planned Diary workout & V3 custom exercise persistence, routine creation, Warm-up/Normal set toggling and visual badges, per-set recorded rest preserved across global preset changes, per-exercise notes, `+ Add` exercise preserving order, `Remove` exercise confirmation, `Substitute` exercise, refresh recovery preserving all V4.1 fields, Workout Summary display, `Same as last time` launching copied exercises/sets/weights/reps, overwrite confirmation modal when an active workout is in progress, historical immutability after modifying and discarding a repeated session, and zero console/page errors.
- **Not verified**: Real Android/iOS physical device touch/vibration hardware tests, audio chime playback on hardware speakers, and Safari/Firefox browsers.

## 11. Suggested future milestones

- **V5 – Progress Analytics & Personal Records**: Per-exercise weight/volume charts, estimated 1RM, PR badges, and weekly volume breakdown built from `liftlog_sessions`.
- **V6 – Backup, Export & Import**: JSON export/import with schema validation and merge options.
- **V7 – Planned Diary Routine Linking**: Start an active workout directly from a planned Diary card linked to a saved routine.

## 12. Git workflow

Extract the V4 files into `D:\liftlog` (keep `.git` untouched), verify `node_modules/` and `dist/` are in `.gitignore`, then:

```powershell
cd D:\liftlog
git status
git branch --show-current
npm.cmd install
npm.cmd run build
git status
git add -A
git commit -m "Upgrade LiftLog to V4 Workout Engine"
git push
```
