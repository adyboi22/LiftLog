# Changelog

## Version 10.1.0 – Independent Audit Fixes

### Fixed
- **Historical Session Edit Synchronization & Validation (`src/utils/sessionStorage.ts`, `src/db/repositories.ts`, `src/components/workout/SessionEditModal.tsx`)**:
  - Updated `syncCompletedSessionToWorkouts` (`syncTitleAndNotes: true` for historical edits) so edited `routineName` updates linked Diary `Workout` `type` (`Push`/`Pull`/`Legs` or `Custom` + `customName`) and cleared `notes` (`""`) update directly while preserving unrelated fields
  - Added strict weight (`0–2000 kg`) and integer reps (`0–999`) validation with inline alerts, blur restoration to the previous valid value, and submit blocking in `SessionEditModal`
- **Progress Analytics Filter Synchronization (`src/components/analytics/ProgressAnalytics.tsx`)**:
  - Kept `selectedExerciseId` strictly synchronized with `filteredOptions` across search & muscle-group changes, reset exercise-specific weight selections cleanly on switch, and displayed `"No logged exercises match your filter."` without falling back to unfiltered exercises
- **Dashboard Completed Workout Counting (`src/utils/analytics.ts`)**:
  - Added `getEffectiveCompletedRecords` shared between `buildDashboardSummary` and `buildActivityHeatmap` so sessions linked to `'planned'` Diary workouts are excluded from completed stats/heatmap, duplicate links to the same `sessionId` are counted once, future-dated completed workouts are excluded from `workoutsThisMonth`, and Monday-based weekly boundaries stay consistent
- **Undo Clearing & Failed Completion Retry (`src/hooks/useLiftLogStore.ts`, `src/App.tsx`)**:
  - Cleared pending `UndoToast` when `restoreBackup` or `rerunMigration` runs and enforced epoch checks inside `performUndo` so stale undo callbacks cannot mutate a newly restored database
  - Added dedicated `pendingCompletionRef` tracking for failed `completeWorkoutAtomically` calls so unrelated collection writes never mask completion failure, and made `retryPendingWrites` genuinely retry atomic completion without duplicates

### Changed / Polish
- Added `Escape`-key closing to `WorkoutForm.tsx`, `SessionEditModal.tsx`, and `DuplicateWorkoutModal.tsx`
- Updated Diary delete confirmation copy in `src/App.tsx` to inform users that Undo is available immediately after deletion
- Replaced the hardcoded SVG gradient ID in `TrendChart.tsx` with `React.useId()`
- Added regression tests in `tests/v101AuditFixes.test.tsx`

## Version 10.0.0 – Analytics, Dashboard & UX Upgrade (Phases 8–10 Complete)

### Added
- **Phase 8 — Progressive Overload Analytics (`src/utils/analytics.ts`, `src/components/analytics/ProgressAnalytics.tsx`, `src/components/analytics/TrendChart.tsx`)**:
  - Replaced the Progress placeholder with interactive exercise-level analytics featuring search, muscle-group filter, exercise selector, and date-range presets (`30D`, `90D`, `6M`, `1Y`, `All`)
  - Implemented Weight progression, Repetition progression (including **Reps at specific weight** filter), Working vs Warm-up training volume, and Epley Estimated 1RM (`weight * (1 + reps / 30)` on weighted working sets between 1 and 12 reps)
  - Added non-duplicating PR calculation (`Max Weight`, `Best Est. 1RM`, `Best Volume`, `Max Reps`) derived dynamically from completed `WorkoutSession` records so historical edits/deletions recalculate automatically
  - Added side-by-side **Exercise Comparison** tab with a weighted-set comparability safeguard
- **Phase 9 — Home Dashboard Expansion (`src/components/dashboard/DashboardHome.tsx`)**:
  - Upgraded the Home tab with quick actions (`Quick-add workout`, `New routine`, `Open diary`), 4 overview cards (Completed, This week, This month, Avg / week 4W), 12-week training consistency heatmap + weekly streak, Weekly/Monthly volume bar trends, muscle group working-set distribution bars, clickable Recent PRs, and clickable Recent activity
- **Phase 10 — UX Improvements (`Calendar.tsx`, `RoutineList.tsx`, `WorkoutCard.tsx`, `WorkoutSummary.tsx`, `SessionEditModal.tsx`, `DuplicateWorkoutModal.tsx`, `UndoToast.tsx`, `useLiftLogStore.ts`, `repositories.ts`, `App.tsx`)**:
  - Added Month/Year dropdown pickers, monthly completed/planned counts, and a `Today` jump button to `Calendar.tsx`
  - Added multi-criteria search & filter panels for **Diary / Workout History** (query across titles/notes/exercise names, workout type, status, muscle group, date range) and **Routines** (search + muscle group)
  - Added **Edit**, **Duplicate**, and **Delete** workflows for historical completed sessions (`SessionEditModal`, `DuplicateWorkoutModal`) synced atomically across IndexedDB `sessions` and `workouts` tables
  - Added a scoped **Undo** toast (`UndoToast.tsx`) for deleted workouts/sessions, deleted routines, and active-workout set/exercise removals
- **V10 Automated Tests (`tests/v10AnalyticsAndUx.test.tsx`)**: added unit and integration tests for Epley 1RM, warm-up vs working separation, PR deduplication, historical recalculation, comparison safeguard, dashboard/heatmap calculations, store Undo & duplication flows, and Phase 8–10 UI components

## Version 7.1.0 – Audit-Driven Bug Fixes & Reliability Release

### Fixed
- **Autosave Error Masking (`src/hooks/useLiftLogStore.ts`, `src/App.tsx`, `src/components/workout/ActiveWorkout.tsx`)**: tracked persistence errors per data slice (`failedSlicesRef`) so unrelated succeeding writes never clear an earlier failure; added a global save-error banner with `Retry` across all tabs and inside `ActiveWorkout`
- **Serialized Backup, Restore & Migration (`src/db/dbQueue.ts`, `src/db/backup.ts`, `src/db/migration.ts`, `src/db/repositories.ts`)**: introduced a shared per-database serialized queue (`runDbTask`) so export flushes pending writes first, restore cannot be overwritten by older queued writes, and forced migration is serialized with normal writes; added `mutationEpochRef` protection in React state
- **Atomic Workout Completion (`src/db/repositories.ts`, `src/hooks/useLiftLogStore.ts`, `src/App.tsx`)**: combined saving the completed session, updating/creating the diary workout, deleting `activeWorkouts/'current'`, and clearing `rest_timer` inside one Dexie `rw` transaction (`completeWorkoutAtomically`) with duplicate-completion guard and rollback safety
- **Expired Rest Timer Recovery (`src/utils/restTimer.ts`, `src/db/repositories.ts`, `src/db/migration.ts`)**: added `recoverTimerStateWithExpiry` so timers that expire while the app is closed settle `pendingRest` at the original `endTimeMs` instead of the later reload timestamp
- **Migration Deterministic IDs & Unavailable LocalStorage (`src/utils/storageHelpers.ts`, `src/db/migration.ts`)**: added deterministic FNV-1a IDs (`createDeterministicId` + `canonicalJson`) for ID-less and duplicate-ID legacy records; prevented marking migration complete when LocalStorage is unavailable or throws `SecurityError`
- **Workout Input Validation & React StrictMode (`src/components/workout/ActiveWorkout.tsx`, `src/hooks/useLiftLogStore.ts`)**: validated negative/out-of-range weights (`0–2000 kg`) and non-integer/out-of-range reps (`0–999`) with inline alerts, disabled set completion while invalid, and reverted invalid text on blur; moved all DB persistence side effects out of React state updater callbacks using synchronous refs
- **Calendar Date Validation (`src/utils/storageHelpers.ts`, `src/utils/storage.ts`, `src/components/workout/WorkoutForm.tsx`)**: added `isValidDateKey` with `Date.UTC` round-trip checking to reject impossible dates (`2026-02-30`, `2026-99-99`)
- **Previous Routine Subset-Matching Bug (`src/utils/sessionStorage.ts`)**: changed `findLastSessionForRoutine` exercise fallback to require an exact exercise-set match rather than a subset match
- **Database Diff Efficiency (`src/db/repositories.ts`)**: replaced full-table `clear()` + `bulkPut()` with transactional `applyCollectionDiffInTx` (deletes only removed keys and writes only new/changed rows)
- **Mobile UI & Stale Recovery Banner (`src/styles.css`, `src/hooks/useLiftLogStore.ts`)**: converted `.set-input-wrap` to flex layout so `kg`/`reps` units never overlap inputs; allowed `.rest-timer-main` controls to wrap cleanly without overlapping status text; aligned `.routine-targets-grid` inputs; fixed `.picker-modal .chip-row` margins and page overflow; cleared `recoveryNotice` on finish, discard, new start, and replace restore

### Added
- **React ErrorBoundary (`src/components/common/ErrorBoundary.tsx`, `src/main.tsx`)**: catches unexpected rendering errors and displays a recovery fallback screen without wiping IndexedDB data
- **Automated Vitest Suite (`vitest.config.ts`, `tests/*.test.ts(x)`)**: added `npm test` covering date validation, routine matching, migration, unavailable LS, expired timer recovery, atomic completion + rollback, queued export/restore, StrictMode writes, autosave error masking/retry, input validation, and ErrorBoundary

## Version 7.0.0 – Local Database & Data Safety (Phases 4–7 Complete)

### Added
- **IndexedDB with Dexie.js (`src/db/liftlogDb.ts`)**: structured local database (`liftlog_db`, schema version 1) with `workouts`, `customExercises`, `routines`, `sessions`, `activeWorkouts`, and `appState` tables
- **Safe LocalStorage Migration (`src/db/migration.ts`)**: idempotent migration of `liftlog_workouts`, `liftlog_custom_exercises`, `liftlog_routines`, `liftlog_sessions`, `liftlog_active_workout`, `liftlog_rest_timer` (plus diagnostic detection of `*_backup` keys); preserves existing LocalStorage data, prevents duplicate imports, handles malformed/partial data gracefully, and surfaces migration/recovery status banners
- **Serialized Autosave & Recovery (`src/db/repositories.ts`, `src/hooks/useLiftLogStore.ts`)**: queued atomic IndexedDB writes with live `Saved` / `Saving…` / `Save error` indicator and automatic reload recovery for unfinished active workouts and rest timers
- **JSON Export & Import / Backup & Restore (`src/db/backup.ts`, `src/components/settings/DataManagement.tsx`)**: downloadable versioned `.json` backups (`formatVersion: 1`), strict schema/entry validation prior to restore, restore preview panel, **Merge** (duplicate-safe) and **Replace** restore modes with confirmation, plus manual `Re-check LocalStorage` action
- **Phase 4 Completion in Active Workout**: mid-workout exercise reordering (`Move exercise earlier` / `Move exercise later`) and inline collapsible `Workout notes` editor alongside per-exercise notes
- **Phase 5 Enhancement**: `findLastSessionForRoutine` now falls back to finding the most recent completed workout containing the same set of exercises when no routine ID/name match exists

### Changed
- `src/App.tsx`: hydrated from `useLiftLogStore` backed by IndexedDB, wired migration/recovery banners, `autosaveStatus`, and Settings `DataManagement`
- `src/hooks/useRestTimer.ts`: accepts `hydrateTimer` and `onPersist` for IndexedDB `appState` persistence (`rest_timer`)
- `src/utils/storage.ts`, `exerciseStorage.ts`, `routineStorage.ts`, `sessionStorage.ts`, `restTimer.ts`: exported unified sanitizers (`sanitizeWorkout`, `sanitizeExercise`, `sanitizeRoutine`, `sanitizeCompletedSession`, `sanitizeActiveWorkout`, `sanitizeTimerState`) shared across LocalStorage, Dexie migration, and JSON backup validation
- `src/styles.css`, `package.json`, `README.md`, `PROJECT_HANDOVER.md`: updated to version 7.0.0; added `dexie` (dependency) and `fake-indexeddb` (devDependency)

## Version 4.1.0 – Workout Engine Completion

### Added
- **Warm-up and Normal Sets**: per-set type toggle (`Warm-up` vs `Normal`) in active workouts with distinct amber warm-up styling (`W` badge) and preserved set types across `liftlog_sessions`, Previous Performance, and Workout Summaries
- **Exercise Notes**: separate per-exercise `notes` field editable during active workouts and displayed inside completed Workout Summaries (for both completed and skipped exercises)
- **Same as Last Time**: finds the most recent completed session matching a selected routine or workout type (`Push`, `Pull`, `Legs`, `Custom`), deep-copies its exercises, set types, weights, and reps into a fresh active workout without modifying historical sessions, and asks for confirmation before overwriting an active workout (available from Routines, Diary cards, and Home recent sessions)
- **Per-Set Rest History**: tracks `restStartedAt`, `restEndedAt`, and `restDurationSeconds` per completed set via `pendingRest` on `ActiveWorkoutSession`, completely independent of global Rest Timer state changes; displayed live on completed set rows and in Workout Summaries (with total recorded rest)
- **Active Workout Exercise Management**: `+ Add` button next to the exercise stepper to append exercises from the V3 Exercise Library while preserving ordering, plus `Remove` exercise with confirmation dialog (preventing removal of the last remaining exercise) alongside existing in-place `Substitute`

### Changed
- `src/types/session.ts`: added `SetType`, rest history fields on `LoggedSet`, `notes` on `SessionExercise`, `pendingRest` and `workoutType` on `ActiveWorkoutSession` / `WorkoutSession`, and `type` on `PreviousPerformanceSet`
- `src/utils/sessionStorage.ts`: added `createSessionExerciseFromLibrary`, `createActiveWorkoutFromSession`, `findLastSessionForRoutine`, `findLastSessionForWorkoutType`, `closePendingRestOnSession`, `recordSetCompletionRest`, `clearSetRestRecord`, `formatRestDuration`, `inferWorkoutType`, and backward-compatible sanitization for V4.0 sessions
- `src/hooks/useRestTimer.ts`: added optional `onNaturalComplete` callback so natural timer expiration closes pending per-set rest at `endTimeMs`
- `src/components/workout/ActiveWorkout.tsx`: added set type toggle, per-exercise notes textarea, live rest-recorded badges, `+ Add` exercise picker, and `Remove` exercise confirmation
- `src/components/workout/WorkoutSummary.tsx`: displays Warm-up tags, per-set rest pills, total recorded rest, and per-exercise notes
- `src/components/routines/RoutineList.tsx`, `src/components/workout/WorkoutCard.tsx`, `src/components/workout/WorkoutList.tsx`, `src/App.tsx`: wired **Same as last time** actions and confirmation flow
- `src/styles.css`, `package.json`, `README.md`, `PROJECT_HANDOVER.md`: updated to version 4.1.0

## Version 4.0.0 – Workout Engine

### Added
- **Routines** tab in bottom navigation (`Home`, `Diary`, `Routines`, `Exercises`, `Progress`, `Settings`)
- **Custom Routine Builder**: create, edit, duplicate, and delete routines (with confirmation); add exercises from the V3 Exercise Library; configure target sets, target reps, and optional target weight; reorder via drag-and-drop or accessible Up/Down buttons; empty routine draft support and validation; safe snapshot rendering if a custom exercise is deleted from the library
- **Active Workout Engine**: launch workouts from saved routines; log actual weight and reps per set; add, edit, and remove sets; mark sets complete; Previous/Next navigation and exercise stepper; skip exercises; substitute exercises from the Exercise Library; view exercise instructions mid-workout; live elapsed duration; Finish workout confirmation with optional notes and Discard confirmation
- **Refresh Recovery**: active workouts persist to `liftlog_active_workout` on every edit and automatically restore on reload, with a persistent Resume banner when minimized
- **Rest Timer**: timestamp-based countdown (`60s`, `90s`, `120s` presets + custom seconds input) that remains accurate when browser tabs are inactive; auto-starts on set completion; pause, resume, skip, reset, and manual start; optional Web Audio API sound chime and `navigator.vibrate` alert gated by browser/device capability detection
- **Previous Performance**: displays the most recent completed sets (weight and reps) from `liftlog_sessions` for the current exercise without fabricating values
- **Workout Summary & Diary Integration**: displays routine name, date, duration, completed exercises, completed sets with weight/reps, total volume, and skipped exercises; saves completed sessions to `liftlog_sessions`; links/updates `liftlog_workouts` without creating duplicate diary entries; allows viewing saved summaries from Home and Diary cards

### Changed
- `src/App.tsx`: added Routines tab, Active Workout mode, Resume banner, Summary modal, and Diary synchronization
- `src/types/workout.ts`: added optional V4 summary/link fields (`sessionId`, `routineId`, `durationSeconds`, `exerciseCount`, `completedSetCount`) while keeping V2/V3 shape intact
- `src/utils/storage.ts`: wrapped `saveWorkouts` in `try/catch` to avoid uncaught quota errors while keeping `liftlog_workouts` format unchanged
- `src/components/workout/WorkoutCard.tsx` & `WorkoutList.tsx`: show session summary stats and "View summary" action when linked to a saved session
- `src/styles.css`: updated `.bottom-nav` to 6 columns and appended V4 styles for Routines, Active Workout, Rest Timer, and Summary
- `package.json`, `README.md`, `PROJECT_HANDOVER.md`: updated to version 4.0.0

### Data compatibility
- Existing `liftlog_workouts` (V2) and `liftlog_custom_exercises` (V3) data remain intact and readable without migration
- New V4 data lives in separate keys: `liftlog_routines`, `liftlog_sessions`, `liftlog_active_workout`, `liftlog_rest_timer`

### New files
- `src/types/routine.ts`
- `src/types/session.ts`
- `src/utils/storageHelpers.ts`
- `src/utils/routineStorage.ts`
- `src/utils/sessionStorage.ts`
- `src/utils/restTimer.ts`
- `src/hooks/useRoutines.ts`
- `src/hooks/useSessions.ts`
- `src/hooks/useRestTimer.ts`
- `src/components/exercises/ExercisePickerModal.tsx`
- `src/components/routines/RoutineList.tsx`
- `src/components/routines/RoutineForm.tsx`
- `src/components/routines/RoutineDeleteDialog.tsx`
- `src/components/timer/RestTimer.tsx`
- `src/components/workout/ActiveWorkout.tsx`
- `src/components/workout/WorkoutSummary.tsx`

## Version 3.0.0 – Exercise Library

### Added
- **Exercises** tab in the bottom navigation (Home, Diary, Exercises, Progress, Settings)
- Exercise library page with search, muscle group filter, equipment filter, a source filter (All / Built-in / Custom), an exercise count and a "Clear filters" action
- 67 built-in exercises, each with a name, muscle group, equipment, short description and step-by-step instructions
- The 11 required muscle groups and 7 required equipment types
- Expandable exercise cards that show the description and numbered instructions
- Custom exercises: create, edit and delete (with confirmation). Custom exercises appear in the main library, are searchable, and work with every filter. They carry a "Custom" tag.
- Duplicate protection: an exercise cannot be saved with the same name and equipment as another exercise
- Empty states for no search results and for no custom exercises, with a shortcut to create an exercise from the searched name
- Search tolerates punctuation and spacing (`pushup` finds Push-Up) and understands everyday muscle terms (`abs`, `quads`, `lats`, `pecs`)
- Safe loading of custom exercise data: invalid entries are skipped, and the original text is copied to `liftlog_custom_exercises_backup` before anything is overwritten
- Escape key closes the exercise form and delete dialog

### Changed
- `src/App.tsx`: new Exercises tab, custom exercise state via `useCustomExercises`, and the Settings "Data storage" text now mentions custom exercises
- `src/styles.css`: bottom navigation now has five columns; new Exercise Library styles added at the end of the file
- `package.json`: version set to 3.0.0
- `README.md`: rewritten for V3 and PowerShell (`npm.cmd`) usage

### Data compatibility
- `liftlog_workouts` and the V2 storage code (`src/utils/storage.ts`) and workout types are unchanged
- Custom exercises use a separate key, `liftlog_custom_exercises`
- No migration is needed. Existing V2 data loads exactly as before.

### New files
- `src/types/exercise.ts`
- `src/data/exercises.ts`
- `src/utils/exerciseStorage.ts`
- `src/utils/exerciseUtils.ts`
- `src/hooks/useCustomExercises.ts`
- `src/components/exercises/ExerciseLibrary.tsx`
- `src/components/exercises/ExerciseCard.tsx`
- `src/components/exercises/ExerciseFilters.tsx`
- `src/components/exercises/ExerciseForm.tsx`
- `src/components/exercises/ExerciseDeleteDialog.tsx`
- `PROJECT_HANDOVER.md`

## Version 2.0.0

- Added typed workout data model
- Added calendar month navigation and date selection
- Added date-specific workout indicators
- Added workout creation and editing
- Added Push, Pull, Legs, and Custom categories
- Added planned and completed statuses
- Added workout deletion with confirmation
- Added localStorage persistence
- Connected saved workout records to the Home dashboard
- Preserved the existing LiftLog dark theme and four-tab navigation

## Carried forward from Phase 1

- React, TypeScript, and Vite application structure
- Home, Diary, Progress, and Settings navigation
- Existing dark visual theme and lime accent
