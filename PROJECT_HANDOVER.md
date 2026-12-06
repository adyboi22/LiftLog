# LiftLog – Project Handover

Last updated for **Version 10.1.0 (Audit Fixes & Reliability Maintenance Release, Phases 1–10 Complete)**.

## 1. Project overview

LiftLog is a mobile-first personal workout tracking single-page web app with no backend. From V7 onward, primary user data is stored locally in **IndexedDB via Dexie.js** (`liftlog_db`), with idempotent migration from legacy V2–V4.1 `localStorage` keys and validated JSON backup/restore. The UI uses a dark theme with a lime-green accent (`#b8ed62`), capped at `620px` wide and centred on larger screens.

- Local project directory (owner's machine): `D:\liftlog`
- Owner's shell: Windows PowerShell. Use `npm.cmd` instead of `npm` when PowerShell execution policy blocks `npm.ps1`.

## 2. Current version

**10.1.0** – Phases 1–10 complete (V10.1 Audit Fixes & Reliability Maintenance Release). Navigation: `Home`, `Diary`, `Routines`, `Exercises`, `Progress`, `Settings` (plus full-screen `ActiveWorkout` mode while training).

**Boundary:** Phases 11–12 (PWA offline service worker/manifest, Android TWA/Capacitor packaging, final release) are intentionally **not** started in V10.1.

## 3. Version & Phase History (V1–V10 / Phases 1–10)

- **V1 (Phase 1)**: Initial 4-tab layout, dark theme, responsive shell.
- **V2 (Phase 2)**: Monthly Workout Diary calendar, Push/Pull/Legs/Custom workouts, planned/completed status, notes, Home stats (`liftlog_workouts`).
- **V3 (Phase 3)**: 67 built-in exercises, search/aliases/filters, custom exercise CRUD (`liftlog_custom_exercises`).
- **V4 / V4.1 (Phases 4–6)**: Custom Routine Builder (`liftlog_routines`), Active Workout engine (`liftlog_active_workout`), Warm-up/Normal sets, per-exercise & overall workout notes, mid-workout add/remove/substitute/reorder, Same as Last Time, Previous Performance, timestamp-based Rest Timer (`liftlog_rest_timer`) & per-set Rest History, Workout Summary (`liftlog_sessions`), and duplicate-safe Diary sync.
- **V7 / V7.1 (Phase 7 & Reliability Release)**: Dexie.js IndexedDB layer (`liftlog_db`), LocalStorage migration, serialized DB queue, autosave error isolation, atomic workout completion, expired rest timer recovery, deterministic migration IDs, JSON backup/restore, ErrorBoundary, and Vitest suite.
- **V10 (Phases 8–10)**:
  - **Phase 8 (Progressive Overload Analytics)**: Exercise-level Weight, Repetition (including reps-at-specific-weight), Working Volume (`weight × reps`, separating warm-ups from normal working sets), Epley Estimated 1RM (`weight * (1 + reps / 30)` for working weighted sets `1–12` reps; `1RM = weight` at 1 rep), non-duplicating PR calculation (`Max Weight`, `Best Est. 1RM`, `Best Session Volume`, `Max Reps`), side-by-side Exercise Comparison (with weighted-set comparability safeguard), date-range filters (`30D`, `90D`, `6M`, `1Y`, `All`), and interactive responsive SVG charts on the **Progress** tab.
  - **Phase 9 (Dashboard & Insights)**: Upgraded **Home** dashboard with Quick Actions (`Quick-add workout`, `New routine`, `Open diary`), 4 overview cards (Completed, This week, This month, Avg / week 4W), 12-week activity consistency heatmap + weekly streak, Weekly/Monthly volume trends, Muscle group working-set distribution bars, clickable Recent PRs (jumping into Progress), and clickable Recent activity (opening Workout Summary or Diary date).
  - **Phase 10 (UX Upgrade)**: Calendar Month/Year pickers, monthly completed/planned counts, and `Today` jump button; Diary/Workout History search & multi-filter bar (type, status, muscle group, date range); Routine search & muscle filter; historical Workout Session edit (`SessionEditModal`) & delete synced atomically across `sessions` and `workouts`; independent Workout Duplication (`DuplicateWorkoutModal`); and a scoped `UndoToast` for deleted workouts/sessions, deleted routines, and active-workout set/exercise removal.
- **V10.1 (Audit Fixes — Current)**:
  - Fixed historical session edit title/type (`Push`/`Pull`/`Legs`/`Custom`) and cleared-notes sync to linked Diary `Workout` records plus `SessionEditModal` weight/reps validation with inline alerts & blur revert.
  - Fixed `ProgressAnalytics` exercise selector & chart filter synchronization (auto-selecting first matching filtered exercise, resetting weight selection cleanly, and rendering `"No logged exercises match your filter."` without silent fallback).
  - Fixed Dashboard & activity heatmap completed-workout counting to exclude sessions linked to `'planned'` diary entries, deduplicate multiple linked records, preserve Monday-based weekly boundaries, and exclude future-dated workouts from `workoutsThisMonth`.
  - Cleared pending `UndoToast` across `restoreBackup` / `rerunMigration` with epoch guards blocking stale undo callbacks, and added dedicated `pendingCompletionRef` tracking + genuine `completeWorkoutAtomically` retry via `retryPendingWrites` so unrelated saves never clear a failed completion error.
  - Added Escape-key closing to `WorkoutForm`, `SessionEditModal`, and `DuplicateWorkoutModal`; updated Diary delete confirmation copy to reflect Undo availability; and replaced `TrendChart` hardcoded gradient ID with `useId()`.

## 4. Technology stack

| Item | Version / Package |
| --- | --- |
| React / React DOM | `latest` |
| TypeScript | `latest` (strict mode, `noUnusedLocals`, `noUnusedParameters`) |
| Vite | `8.4.1` (`latest`) |
| Dexie.js | `dexie` (`^4.4.7`) |
| Tailwind CSS + @tailwindcss/vite | `latest` (hand-written CSS in `src/styles.css`) |
| lucide-react | `latest` |
| Vitest + jsdom + @testing-library/react + fake-indexeddb | devDependencies (`npm test`) |

## 5. Database Architecture, Tables & Versioning

Implemented in `src/db/liftlogDb.ts` (`LiftLogDatabase extends Dexie`), database name `liftlog_db`, schema version `1`:

| Table | Primary Key & Indexes | Contents |
| --- | --- | --- |
| `workouts` | `id, date, type, status, sessionId, routineId, updatedAt` | Diary workouts (V2/V4 `Workout` objects) |
| `customExercises` | `id, name, muscleGroup, equipment, updatedAt` | User-created exercises (`CustomExercise`) |
| `routines` | `id, name, updatedAt` | Saved custom routines (`Routine`) |
| `sessions` | `id, routineId, workoutType, date, completedAt` | Completed workout sessions (`WorkoutSession`) |
| `activeWorkouts` | `key, updatedAt` | Single `'current'` record (`{ key: 'current', session: ActiveWorkoutSession, updatedAt }`) |
| `appState` | `key, updatedAt` | Key-value state (`'rest_timer'` and `'ls_migration_v1'` report) |

### V7.1 Database Reliability Improvements
1. **Unified Serialization Queue (`src/db/dbQueue.ts`)**: `runDbTask(database, ...)` serializes all table writes, `completeWorkoutAtomically`, `migrateLocalStorageToIndexedDb`, `createBackupPayload`, and `restoreBackupToDb` per `LiftLogDatabase` instance. Export flushes pending writes automatically, and older queued writes can never overwrite a restore.
2. **Granular Diff Sync (`src/db/repositories.ts`)**: `applyCollectionDiffInTx` deletes only removed IDs and `bulkPut`s only new/modified records inside an atomic Dexie `rw` transaction rather than clearing and rewriting entire tables on every edit.
3. **Atomic Workout Completion (`completeWorkoutAtomically`)**: Saves `sessions`, updates/creates `workouts`, deletes `activeWorkouts/'current'`, and clears `rest_timer` inside a single Dexie `rw` transaction with duplicate-completion protection and full rollback on failure.
4. **Autosave Error Isolation (`src/hooks/useLiftLogStore.ts`)**: Tracks `failedSlicesRef` per slice (`workouts`, `customExercises`, `routines`, `sessions`, `activeWorkout`, `restTimer`) and exposes `persistError` globally across all tabs + inside `ActiveWorkout` with a `Retry` button; unrelated succeeding writes no longer mask an earlier failure.
5. **StrictMode-Safe State Updates (`src/hooks/useLiftLogStore.ts`)**: Synchronous state refs compute next values outside `setState`, eliminating duplicate persistence calls under `<React.StrictMode>`.
6. **Expired Rest Timer Recovery (`src/utils/restTimer.ts`, `src/db/repositories.ts`, `src/db/migration.ts`)**: `recoverTimerStateWithExpiry` captures the original `endTimeMs` if a running timer expired while the app was closed, closes `pendingRest` at that timestamp, and persists the recovered state.

## 6. Source Architecture

```
src/
  main.tsx                     Wraps <App /> in <ErrorBoundary> inside <React.StrictMode>
  App.tsx                      Shell, 6-tab navigation, global persist-error & recovery banners, ActiveWorkout mode
  styles.css                   Dark theme + lime accent styles (V2–V7.1 sections)
  db/
    liftlogDb.ts               Dexie database class, schema v1, `db` singleton
    dbQueue.ts                 Per-database FIFO task serializer (`runDbTask`, `flushDbQueue`)
    migration.ts               Deterministic, idempotent LocalStorage -> IndexedDB migration
    repositories.ts            Diff-based collection sync, expired-timer recovery, atomic completion
    backup.ts                  Serialized JSON backup creation, strict validation, Merge & Replace restore
  hooks/
    useLiftLogStore.ts         Central IndexedDB store, per-slice error tracking, historical session edit/delete/duplicate, scoped Undo
    useRestTimer.ts            Timestamp countdown, visibility sync, Dexie `appState` persistence
  components/
    analytics/ProgressAnalytics.tsx Phase 8 analytics UI (Weight, Reps, Volume, Est. 1RM, Compare, PR cards)
    analytics/TrendChart.tsx   Responsive SVG line/bar trend chart with interactive point selection
    dashboard/DashboardHome.tsx Phase 9 Home dashboard (overview stats, consistency heatmap, volume trends, muscle bars, PRs)
    common/ErrorBoundary.tsx   Root render error boundary with recovery & reload actions
    common/UndoToast.tsx       Scoped Undo toast for diary/routine/active-workout deletions
    settings/DataManagement.tsx DB status card, Export JSON, Restore preview & confirmation
    workout/ActiveWorkout.tsx  Validated weight/reps inputs, Warm-up/Normal sets, notes, reorder, rest history, Undo triggers
    workout/WorkoutSummary.tsx Session summary modal with Edit, Duplicate, and Delete actions
    workout/SessionEditModal.tsx Historical completed session editor (updates sessions + linked diary workout)
    workout/DuplicateWorkoutModal.tsx Independent workout duplication modal
    workout/WorkoutForm/Card/List Diary UI & History search/filter results
    routines/, exercises/, timer/, calendar/ (Month/Year pickers & Today jump)
  utils/
    analytics.ts               Pure derived Phase 8 & 9 calculations (Epley 1RM, PRs, volume, muscle distribution, heatmap)
    storageHelpers.ts          Real calendar date validation (`isValidDateKey`), deterministic IDs, `canonicalJson`
    storage.ts, exerciseStorage.ts, routineStorage.ts, sessionStorage.ts, restTimer.ts, date.ts, exerciseUtils.ts
tests/
  setup.ts                     fake-indexeddb/auto + jest-dom setup
  validationAndMatching.test.ts Calendar date validation & exact routine exercise-set matching
  migrationAndDb.test.ts       Fresh DB, deterministic/unavailable LS migration, expired timer, atomic finish & rollback, backup
  reactComponents.test.tsx     StrictMode write count, autosave error masking & retry, set input validation, ErrorBoundary
  v10AnalyticsAndUx.test.tsx   Phase 8-10 analytics, Epley 1RM, PR deduplication, comparison safeguard, dashboard, Undo & UX controls
  v101AuditFixes.test.tsx      V10.1 audit regression tests (historical edit sync, Progress filters, dashboard counting, restore/retry)
```

## 7. LocalStorage Migration & Backup/Restore

- **Legacy Keys Inspected**: `liftlog_workouts`, `liftlog_custom_exercises`, `liftlog_routines`, `liftlog_sessions`, `liftlog_active_workout`, `liftlog_rest_timer` (plus diagnostic detection of `*_backup` keys).
- **Deterministic & Retry-Safe**: ID-less and duplicate-ID records receive deterministic FNV-1a IDs (`createDeterministicId`) so forced re-migration produces identical records with zero duplicates. If `localStorage` is unavailable or throws `SecurityError`, migration does **not** record completion and retries automatically on a future startup when accessible. Legacy keys are never deleted.
- **Backup & Restore**: Settings → Backup & data safety → **Export JSON** / **Choose backup file**. Validates JSON schema (`app === "LiftLog"`, `formatVersion: 1`), rejects impossible dates (`2026-02-30`, `2026-99-99`) and invalid entries, previews counts, and supports **Merge** (skip duplicate IDs) and **Replace** (clear and replace inside one Dexie transaction).

## 8. How to install, test, and run

```powershell
npm.cmd install
npm.cmd test         # run automated Vitest suite (tests/)
npm.cmd run dev      # local development server
npm.cmd run build    # type-check (tsc -b) + production bundle (dist/)
npm.cmd run preview  # preview production bundle
```

## 9. Tests Performed for V10.1

- **`npm.cmd test` (`vitest run`)**: **5 test files / 28 passed (28 total)** across `tests/validationAndMatching.test.ts`, `tests/migrationAndDb.test.ts`, `tests/reactComponents.test.tsx`, `tests/v10AnalyticsAndUx.test.tsx`, and `tests/v101AuditFixes.test.tsx`.
- **`npm.cmd run build`**: `tsc -b && vite build` passed with exit code `0`.
- **Browser End-to-End Verification (`http://127.0.0.1:4174/` across `375×812`, `390×844`, and `1280×800`)**: Verified `0` console errors, `0` uncaught page errors, zero horizontal overflow across viewports, historical session edit title/notes sync & inline weight validation, `ProgressAnalytics` muscle filter sync & empty filter state, Dashboard counting when linked diary workout toggles planned/completed, Escape-key closing across forms/modals, Undo toast & backup replace clearing pending Undo.

## 10. Known Limitations

- Weight unit is currently fixed to `kg` (no `kg`/`lb` switcher).
- Multi-tab live sync across two open tabs in the same browser (`BroadcastChannel`) is not implemented.
- Physical Android/iOS hardware vibration, audio chimes, and Safari/Firefox/Edge browsers were not directly tested.
- Clearing a numeric set input to empty (`""`) immediately updates weight/reps to `null` (intentional for unweighted/bodyweight sets); therefore, in an input where clearing to `""` occurs as an intermediate step before typing an invalid value (such as `-5`), blur restores `""` rather than a value overwritten before `-5`.
- Legacy LocalStorage hooks (`useCustomExercises.ts`, `useRoutines.ts`, `useSessions.ts`) remain in `src/hooks/` untouched for reference; `useLiftLogStore.ts` is the active store.
- Analytics charts and dashboard metrics derive on the fly from `sessions` and `workouts` in IndexedDB (`liftlog_db` schema v1 remains unchanged with zero breaking migrations).

## 11. Future Roadmap (Phases 11–12)

- **Phase 11**: PWA Support (service worker, web app manifest, offline caching).
- **Phase 12**: Android Packaging & Final Release (Capacitor/TWA wrapper, release builds).

## 12. Git workflow

Extract `LiftLog-V10.1.zip` into `D:\liftlog` (keep `.git` untouched), ensure `node_modules/` and `dist/` are in `.gitignore`, then:

```powershell
cd D:\liftlog
git status
git branch --show-current
npm.cmd install
npm.cmd test
npm.cmd run build
git status
git add -A
git commit -m "Release LiftLog V10.1: independent audit fixes & regression tests"
git push
```
