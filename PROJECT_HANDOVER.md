# LiftLog – Project Handover

Last updated for **Version 7.1.0 (Audit-Driven Bug Fixes & Reliability Release, Phases 1–7 Complete)**.

## 1. Project overview

LiftLog is a mobile-first personal workout tracking single-page web app with no backend. From V7 onward, primary user data is stored locally in **IndexedDB via Dexie.js** (`liftlog_db`), with idempotent migration from legacy V2–V4.1 `localStorage` keys and validated JSON backup/restore. The UI uses a dark theme with a lime-green accent (`#b8ed62`), capped at `620px` wide and centred on larger screens.

- Local project directory (owner's machine): `D:\liftlog`
- Owner's shell: Windows PowerShell. Use `npm.cmd` instead of `npm` when PowerShell execution policy blocks `npm.ps1`.

## 2. Current version

**7.1.0** – Phases 1–7 complete (V7 reliability release). Navigation: `Home`, `Diary`, `Routines`, `Exercises`, `Progress`, `Settings` (plus full-screen `ActiveWorkout` mode while training).

**Boundary:** Phases 8–12 (analytics charts/PRs, expanded progress dashboard, UX expansion, PWA offline packaging, Android TWA/Capacitor packaging, final release) are intentionally **not** started in V7.1.

## 3. Version & Phase History (V1–V7.1 / Phases 1–7)

- **V1 (Phase 1)**: Initial 4-tab layout, dark theme, responsive shell.
- **V2 (Phase 2)**: Monthly Workout Diary calendar, Push/Pull/Legs/Custom workouts, planned/completed status, notes, Home stats (`liftlog_workouts`).
- **V3 (Phase 3)**: 67 built-in exercises, search/aliases/filters, custom exercise CRUD (`liftlog_custom_exercises`).
- **V4 / V4.1 (Phases 4–6)**: Custom Routine Builder (`liftlog_routines`), Active Workout engine (`liftlog_active_workout`), Warm-up/Normal sets, per-exercise & overall workout notes, mid-workout add/remove/substitute/reorder, Same as Last Time, Previous Performance, timestamp-based Rest Timer (`liftlog_rest_timer`) & per-set Rest History, Workout Summary (`liftlog_sessions`), and duplicate-safe Diary sync.
- **V7 (Phase 7)**: Dexie.js IndexedDB layer (`liftlog_db`), LocalStorage migration, serialized autosave & reload recovery, JSON export/import & Backup/Restore UI in Settings.
- **V7.1 (Reliability Release — Current)**: Audit-driven fixes for autosave error masking, serialized DB queue across backup/restore/migration, atomic workout completion, expired rest timer recovery using original `endTimeMs`, deterministic migration IDs & unavailable LocalStorage handling, real calendar date validation, set input validation & StrictMode-safe writes, exact exercise-set routine matching, diff-based Dexie collection syncing, React `ErrorBoundary`, mobile UI overlap/alignment fixes, and an automated Vitest suite (`npm test`).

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
    useLiftLogStore.ts         Central IndexedDB store, per-slice error tracking, StrictMode-safe refs
    useRestTimer.ts            Timestamp countdown, visibility sync, Dexie `appState` persistence
  components/
    common/ErrorBoundary.tsx   Root render error boundary with recovery & reload actions
    settings/DataManagement.tsx DB status card, Export JSON, Restore preview & confirmation
    workout/ActiveWorkout.tsx  Validated weight/reps inputs, Warm-up/Normal sets, notes, reorder, rest history
    workout/WorkoutSummary.tsx Session summary modal
    workout/WorkoutForm/Card/List Diary UI (with real calendar date check)
    routines/, exercises/, timer/, calendar/
  utils/
    storageHelpers.ts          Real calendar date validation (`isValidDateKey`), deterministic IDs, `canonicalJson`
    storage.ts, exerciseStorage.ts, routineStorage.ts, sessionStorage.ts, restTimer.ts, date.ts, exerciseUtils.ts
tests/
  setup.ts                     fake-indexeddb/auto + jest-dom setup
  validationAndMatching.test.ts Calendar date validation & exact routine exercise-set matching
  migrationAndDb.test.ts       Fresh DB, deterministic/unavailable LS migration, expired timer, atomic finish & rollback, backup
  reactComponents.test.tsx     StrictMode write count, autosave error masking & retry, set input validation, ErrorBoundary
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

## 9. Tests Performed for V7.1

- **`npm.cmd test` (`vitest run`)**: **14 passed / 14 total** across 3 test files (`tests/validationAndMatching.test.ts`, `tests/migrationAndDb.test.ts`, `tests/reactComponents.test.tsx`) covering real calendar dates, exact routine matching, fresh DB, V2/V3/V4 migration, deterministic ID-less/duplicate-ID migration, repeated migration, unavailable LocalStorage + later retry, expired timer recovery, atomic completion + duplicate guard + rollback on failure, queued export/restore + merge/replace, StrictMode single-write behavior, autosave error non-masking + retry, invalid weight/reps validation + blur revert, and `ErrorBoundary`.
- **`npm.cmd run build`**: `tsc -b && vite build` passed with exit code `0`.
- **Browser End-to-End Verification (`http://127.0.0.1:4176/` at `375×812` mobile viewport)**: Verified all 6 tabs with zero page-level overflow, chip scrolling inside `Exercises` & `ExercisePickerModal`, aligned `RoutineForm` target inputs, non-overlapping Rest Timer controls (`RESTING` / `PAUSED`), non-overlapping flex `kg` / `reps` unit labels (`+2px` gap via bounding-box inspection), invalid weight/reps alerts + complete-button disable + blur revert, reload recovery, clearing of stale `recoveryNotice` after Finish, Diary completion entry, Settings `Export JSON` download, and `0` console errors.

## 10. Known Limitations

- Multi-tab live sync across two open tabs in the same browser (`BroadcastChannel`) is not implemented.
- Physical Android/iOS hardware vibration, physical speaker audio chimes, and Safari/Firefox/Edge browsers were not directly tested.
- When a `reps` set input is completely empty on a `375px` screen, the word `"reps"` placeholder is slightly tight inside `46.66px` (entered digits and the `.set-unit` `reps` label render cleanly with zero overlap).
- Legacy LocalStorage hooks (`useCustomExercises.ts`, `useRoutines.ts`, `useSessions.ts`) remain in `src/hooks/` untouched for reference; `useLiftLogStore.ts` is the active store.

## 11. Future Roadmap (Phases 8–12)

- **Phase 8**: Progress Analytics & Charts (weight, reps, volume trends, estimated 1RM, PR tracking on `Progress`).
- **Phase 9**: Overall Dashboard Expansion (streaks, weekly volume, muscle split summaries).
- **Phase 10**: UX Polish & Accessibility audit (shortcuts, unit switching `kg`/`lb`).
- **Phase 11**: PWA Support (service worker, manifest, offline caching).
- **Phase 12**: Android Packaging & Final Release (Capacitor/TWA wrapper, release builds).

## 12. Git workflow

Extract `LiftLog-V7.1.zip` into `D:\liftlog` (keep `.git` untouched), ensure `node_modules/` and `dist/` are in `.gitignore`, then:

```powershell
cd D:\liftlog
git status
git branch --show-current
npm.cmd install
npm.cmd test
npm.cmd run build
git status
git add -A
git commit -m "Release LiftLog V7.1: reliability, migration, atomic completion, mobile UI & test fixes"
git push
```
