# LiftLog – Project Handover

Last updated for **Version 11.1.0 (V11.1 Independent Audit Fixes — PWA + Android Capacitor Release, Phases 1–11 Complete)**.

## 1. Project overview

LiftLog is a mobile-first personal workout tracking single-page web app with no backend. From V7 onward, primary user data is stored locally in **IndexedDB via Dexie.js** (`liftlog_db`), with idempotent migration from legacy V2–V4.1 `localStorage` keys and validated JSON backup/restore. The UI uses a dark theme with a lime-green accent (`#b8ed62`), capped at `620px` wide and centred on larger screens.

- Local project directory (owner's machine): `D:\liftlog`
- Owner's shell: Windows PowerShell. Use `npm.cmd` instead of `npm` when PowerShell execution policy blocks `npm.ps1`.

## 2. Current version

**11.1.0** – Phases 1–11 complete with V11.1 audit fixes applied (PWA + Native Android Capacitor Project). Navigation: `Home`, `Diary`, `Routines`, `Exercises`, `Progress`, `Settings` (plus full-screen `ActiveWorkout` mode while training).

**Boundary:** Phase 12 (final signed release testing & store packaging) is intentionally **not** started in V11.1.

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
- **V10.1 (Audit Fixes)**:
  - Fixed historical session edit title/type (`Push`/`Pull`/`Legs`/`Custom`) and cleared-notes sync to linked Diary `Workout` records plus `SessionEditModal` weight/reps validation with inline alerts & blur revert.
  - Fixed `ProgressAnalytics` exercise selector & chart filter synchronization (auto-selecting first matching filtered exercise, resetting weight selection cleanly, and rendering `"No logged exercises match your filter."` without silent fallback).
  - Fixed Dashboard & activity heatmap completed-workout counting to exclude sessions linked to `'planned'` diary entries, deduplicate multiple linked records, preserve Monday-based weekly boundaries, and exclude future-dated workouts from `workoutsThisMonth`.
  - Cleared pending `UndoToast` across `restoreBackup` / `rerunMigration` with epoch guards blocking stale undo callbacks, and added dedicated `pendingCompletionRef` tracking + genuine `completeWorkoutAtomically` retry via `retryPendingWrites` so unrelated saves never clear a failed completion error.
  - Added Escape-key closing to `WorkoutForm`, `SessionEditModal`, and `DuplicateWorkoutModal`; updated Diary delete confirmation copy to reflect Undo availability; and replaced `TrendChart` hardcoded gradient ID with `useId()`.
- **V11 (Phase 11 — PWA & Native Android Capacitor Integration)**:
  - **Installable PWA**: `public/manifest.webmanifest` (`name: "LiftLog"`, `display: "standalone"`, `#10120f` theme/background, portrait orientation, `192×192`, `512×512`, `maskable`, SVG & `apple-touch-icon.png` assets), Workbox Service Worker (`vite-plugin-pwa`, outdated cache cleanup, prompt-mode update flow, offline shell fallback), `usePwaStatus`, and Settings install/update UI (`AppInstallCard.tsx`).
  - **Screen Wake Lock**: Unified `src/utils/wakeLock.ts` + `src/hooks/useWakeLock.ts` using Web `navigator.wakeLock` on browsers and `@capacitor-community/keep-awake` on native Android; automatically acquires only while actively training, releases on minimize/finish/discard/hide, reacquires on return, and degrades cleanly when unsupported or denied.
  - **Capacitor & Android Project (`android/`)**: `capacitor.config.ts` (`appId: "com.liftlog.app"`, `appName: "LiftLog"`, `webDir: "dist"`, `server.androidScheme: "https"`), generated native Android project with custom dark/lime launcher icons, splash screen drawables & `Theme.SplashScreen` configuration, `@capacitor/app` hardware back navigation (`resolveAndroidBackDecision`), and verified WebView `setDomStorageEnabled(true)` for persistent Dexie/IndexedDB storage.
- **V11.1 (Independent Audit Fixes — Current)**:
  - **Fix 1 — SW First-Visit Reload & Registration Races (`vite.config.ts`, `src/utils/pwa.ts`)**: Removed `clientsClaim: true`, excluded `/^\/sw\.js$/` and `/^\/workbox-.*\.js$/` in `navigateFallbackDenylist`, bumped `PWA_CACHE_ID` to `'liftlog-v11.1'`, guarded `controllerchange` reloads behind explicit `userApprovedUpdate` (zero first-visit auto-reloads), watched pre-existing `registration.installing` on resolve with `WeakSet` deduplication, and returned clear boolean/status results from `applyUpdate()` & `checkForUpdates()`.
  - **Fix 2 — Native Android JSON Backup Export (`src/utils/backupExport.ts`, `src/components/settings/DataManagement.tsx`)**: Added `@capacitor/filesystem@9.0.0` (`Directory.Cache`, `Encoding.UTF8`) + `@capacitor/share@9.0.2` native backup share sheet flow on Android (distinguishing user share cancellation from I/O errors without false export success) while preserving web `<a download>` Blob downloads.
  - **Fix 3 — Safe-Area Layout Spacing (`src/styles.css`)**: Added `env(safe-area-inset-*, 0px)` padding/heights across `.topbar`, `.active-topbar`, `.bottom-nav`, `.app-shell`, `.active-workout-body`, `.modal-backdrop`, `.workout-form`/`.confirm-dialog`, `.active-resume-banner`, `.db-loading-shell`, and `.undo-toast` for Android edge-to-edge / cutout and standalone PWA viewports.
  - **Fix 4 — Hardware Back Overlay Routing (`src/utils/platform.ts`, `src/App.tsx`, `RoutineList.tsx`, `RoutineForm.tsx`, `ExerciseLibrary.tsx`, `DataManagement.tsx`)**: Added `tabBackOverlayRef` + nested `formBackOverlayRef` so Android Back closes `ExercisePickerModal` before `RoutineForm` without losing unsaved routine drafts, closes Routine/Exercise/DataManagement overlays before leaving the active tab, and only exits on Home root.
  - **Fix 5 — PWA Settings Controls (`src/hooks/usePwaStatus.ts`, `src/components/settings/AppInstallCard.tsx`, `src/App.tsx`)**: Added forced manual **Check for updates**, accurate offline/precache readiness indicators (`Cached & ready`, `Caching shell…`, `Online · SW active`, `Online only`, `Offline ready`), non-waiting `applyUpdate` feedback, and active/minimized workout update gating (`Finish workout first`).
  - **Fix 6 — Android Manifest Permission (`android/app/src/main/AndroidManifest.xml`)**: Added `<uses-permission android:name="android.permission.VIBRATE" />` alongside `INTERNET` for rest-timer vibration feedback.
  - **Fix 7 — Dependency & Lockfile Alignment (`package.json`, `package-lock.json`, `android/app/build.gradle`)**: Aligned `11.1.0` across `package.json`, `package-lock.json`, and Android `versionName "11.1.0"` (`versionCode 2`); kept `vite-plugin-pwa@^2.0.0` and Vite `8.4.1` intact (`npm audit --omit=dev` shows `0` production vulnerabilities).
  - **Fix 8 — Unused Resource Cleanup**: Removed leftover unused default Capacitor Bugdroid/template drawables (`drawable-v24/ic_launcher_foreground.xml` and `drawable/ic_launcher_background.xml`).

## 4. Technology stack

| Item | Version / Package |
| --- | --- |
| React / React DOM | `latest` |
| TypeScript | `latest` (strict mode, `noUnusedLocals`, `noUnusedParameters`) |
| Vite | `8.4.1` (`latest`) |
| PWA Plugin | `vite-plugin-pwa` (`2.0.0`, Workbox `generateSW`) |
| Capacitor | `@capacitor/core` & `@capacitor/android` (`9.1.0`), `@capacitor/app`, `@capacitor/share` & `@capacitor/splash-screen` (`9.0.2`), `@capacitor/filesystem` (`9.0.0`), `@capacitor-community/keep-awake` (`8.0.1`), `@capacitor/cli` (`9.1.0`) |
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
    usePwaStatus.ts            Online/offline status, beforeinstallprompt/standalone state, SW update prompts
    useRestTimer.ts            Timestamp countdown, visibility sync, Dexie `appState` persistence
    useWakeLock.ts             Active-workout screen wake lock lifecycle & visibilitychange reacquire
  components/
    analytics/ProgressAnalytics.tsx Phase 8 analytics UI (Weight, Reps, Volume, Est. 1RM, Compare, PR cards)
    analytics/TrendChart.tsx   Responsive SVG line/bar trend chart with interactive point selection
    dashboard/DashboardHome.tsx Phase 9 Home dashboard (overview stats, consistency heatmap, volume trends, muscle bars, PRs)
    common/ErrorBoundary.tsx   Root render error boundary with recovery & reload actions
    common/UndoToast.tsx       Scoped Undo toast for diary/routine/active-workout deletions
    settings/AppInstallCard.tsx PWA offline readiness, install prompt/instructions, update banner, wake-lock toggle
    settings/DataManagement.tsx DB status card, Export JSON, Restore preview & confirmation
    workout/ActiveWorkout.tsx  Validated weight/reps inputs, Warm-up/Normal sets, notes, reorder, rest history, Undo triggers
    workout/WorkoutSummary.tsx Session summary modal with Edit, Duplicate, and Delete actions
    workout/SessionEditModal.tsx Historical completed session editor (updates sessions + linked diary workout)
    workout/DuplicateWorkoutModal.tsx Independent workout duplication modal
    workout/WorkoutForm/Card/List Diary UI & History search/filter results
    routines/, exercises/, timer/, calendar/ (Month/Year pickers & Today jump)
  utils/
    analytics.ts               Pure derived Phase 8 & 9 calculations (Epley 1RM, PRs, volume, muscle distribution, heatmap)
    backupExport.ts            Platform-aware JSON backup export (Blob on web, Capacitor Filesystem + Share on Android)
    platform.ts                Capacitor runtime detection, standalone detection, Android back decision helper
    pwa.ts                     Service worker registration (web-only), visibility & forced update checks, approved SKIP_WAITING reload guard
    wakeLock.ts                Shared Web Wake Lock API / Capacitor KeepAwake wrapper
    storageHelpers.ts          Real calendar date validation (`isValidDateKey`), deterministic IDs, `canonicalJson`
    storage.ts, exerciseStorage.ts, routineStorage.ts, sessionStorage.ts, restTimer.ts, date.ts, exerciseUtils.ts
public/
  manifest.webmanifest         PWA Web App Manifest (standalone, portrait-primary, #10120f theme/bg)
  icons/                       icon-192.png, icon-512.png, icon-maskable-192.png, icon-maskable-512.png, apple-touch-icon.png, icon.svg
android/                       Native Capacitor Android Gradle project (com.liftlog.app, LiftLog icons/splash/dark theme)
tests/
  setup.ts                     fake-indexeddb/auto + jest-dom setup
  validationAndMatching.test.ts Calendar date validation & exact routine exercise-set matching
  migrationAndDb.test.ts       Fresh DB, deterministic/unavailable LS migration, expired timer, atomic finish & rollback, backup
  reactComponents.test.tsx     StrictMode write count, autosave error masking & retry, set input validation, ErrorBoundary
  v10AnalyticsAndUx.test.tsx   Phase 8-10 analytics, Epley 1RM, PR deduplication, comparison safeguard, dashboard, Undo & UX controls
  v101AuditFixes.test.tsx      V10.1 audit regression tests (historical edit sync, Progress filters, dashboard counting, restore/retry)
  v11PwaAndAndroid.test.tsx    V11 tests: manifest, PNG icons, SW update lifecycle, Wake Lock, Capacitor config, back nav & DB persistence
  v111AuditFixes.test.tsx      V11.1 audit regression tests: SW zero first-visit reload, native backup export/cancel, safe-area CSS, tab/nested back nav, update deferral, VIBRATE permission, unused asset removal & lockfile alignment
```

## 7. LocalStorage Migration & Backup/Restore

- **Legacy Keys Inspected**: `liftlog_workouts`, `liftlog_custom_exercises`, `liftlog_routines`, `liftlog_sessions`, `liftlog_active_workout`, `liftlog_rest_timer` (plus diagnostic detection of `*_backup` keys).
- **Deterministic & Retry-Safe**: ID-less and duplicate-ID records receive deterministic FNV-1a IDs (`createDeterministicId`) so forced re-migration produces identical records with zero duplicates. If `localStorage` is unavailable or throws `SecurityError`, migration does **not** record completion and retries automatically on a future startup when accessible. Legacy keys are never deleted.
- **Backup & Restore**: Settings → Backup & data safety → **Export JSON** / **Choose backup file**. Validates JSON schema (`app === "LiftLog"`, `formatVersion: 1`), rejects impossible dates (`2026-02-30`, `2026-99-99`) and invalid entries, previews counts, and supports **Merge** (skip duplicate IDs) and **Replace** (clear and replace inside one Dexie transaction).

## 7a. PWA Architecture & Caching Strategy

- **Manifest & Icons**: `public/manifest.webmanifest` defines `LiftLog` (`display: "standalone"`, `orientation: "portrait-primary"`, `theme_color: "#10120f"`, `background_color: "#10120f"`), backed by generated PNGs in `public/icons/` (`192×192`, `512×512`, `maskable` variants, `180×180` Apple touch icon, and `icon.svg`).
- **Service Worker (`vite-plugin-pwa` Workbox `generateSW`)**:
  - Registers `/sw.js` only on standard Web runtimes (`!isNativeApp()` in `src/utils/pwa.ts`). Inside Capacitor Android, assets load from `android/app/src/main/assets/public/` directly from APK storage without web SW interference.
  - Cache prefix `liftlog-v11.1` with `cleanupOutdatedCaches: true` cleans obsolete caches automatically.
  - Precaches built static assets (`**/*.{js,css,html,ico,png,svg,webmanifest}`) and uses `navigateFallback: '/index.html'` (excluding `/api/`, `/sw.js`, and `/workbox-*.js`). Dexie/IndexedDB (`liftlog_db`) records are never cached as HTTP assets.
  - Uses `registerType: 'prompt'` without `clientsClaim: true`: first-visit installations never claim clients or trigger automatic reloads; updates activate strictly upon explicit user confirmation (`SKIP_WAITING` + `userApprovedUpdate`), and remain gated while an active or minimized workout is in progress (`hasActiveWorkout`).

## 7b. Screen Wake Lock & Capacitor Android Architecture

- **Screen Wake Lock (`src/utils/wakeLock.ts`, `src/hooks/useWakeLock.ts`)**:
  - Uses `navigator.wakeLock.request('screen')` on web browsers and `@capacitor-community/keep-awake` (`KeepAwake.keepAwake()` / `allowSleep()`) on Capacitor Android.
  - Enabled only while `Boolean(activeWorkout && activeWorkoutOpen && keepScreenAwake)`. Releases immediately when minimizing, finishing, discarding, switching tabs/apps, or toggling off in Settings; reacquires on returning `visible` while still in an active workout. Unsupported browsers and `NotAllowedError` degrade cleanly without blocking workout logging.
- **Capacitor Config (`capacitor.config.ts`)**:
  - `appId: 'com.liftlog.app'`, `appName: 'LiftLog'`, `webDir: 'dist'`, `server.androidScheme: 'https'`, dark `#10120f` SplashScreen configuration.
- **Android Native Project (`android/`)**:
  - Targets `compileSdkVersion = 37`, `targetSdkVersion = 37`, `minSdkVersion = 26`, Gradle wrapper `9.8.2`, AGP `9.4.1`, `applicationId "com.liftlog.app"`.
  - Capacitor's `Bridge.java` sets `settings.setDomStorageEnabled(true)` alongside `https://localhost` scheme so Dexie IndexedDB (`liftlog_db`) persists cleanly across restarts.
  - Declares minimal permissions (`INTERNET` + `VIBRATE` for rest-timer feedback) in `AndroidManifest.xml`; no unnecessary camera, location, contacts, or external storage permissions. Backup sharing writes UTF-8 JSON to app `Cache` via `@capacitor/filesystem` and hands a temporary `FileProvider` URI to `@capacitor/share`.
  - Hardware Back Button listener (`@capacitor/app` + `resolveAndroidBackDecision` in `src/utils/platform.ts`) closes top-level & tab-level forms/pickers/dialogs inner-to-outer without losing unsaved drafts, minimizes an open ActiveWorkout without losing data, returns non-Home tabs to Home, and only exits on Home root.

## 8. How to install, test, build & generate Debug APK

### Web & Automated Tests (Windows PowerShell)

```powershell
npm.cmd install
npm.cmd test         # run automated Vitest suite (tests/)
npm.cmd run dev      # local development server
npm.cmd run build    # type-check (tsc -b) + production bundle (dist/ + sw.js)
npm.cmd run preview  # preview production bundle + PWA locally
```

### Android Studio & Debug APK Build Procedure (Manual on developer workstation)

Note: Java JDK and Android Studio / Android SDK are **not** installed in the cloud build container, so Gradle APK compilation must be run locally on a workstation with Android tooling:

1. **Prerequisites**:
   - **Node.js**: `v24.x` (or current LTS `>= 20.19`).
   - **Java / JDK**: **JDK 21** (bundled with recent Android Studio JetBrains Runtime, required by Gradle `9.8.2` / Android Gradle Plugin `9.4.1`).
   - **Android Studio**: Android Studio Meerkat / Narwhal or newer with Android SDK Platform **API 36/37** (matching `compileSdkVersion = 37`), Android SDK Build-Tools, and Android SDK Platform-Tools (`adb`).
2. **Build web assets & sync Capacitor Android**:
   ```powershell
   npm.cmd install
   npm.cmd run build
   npx.cmd cap sync android
   ```
3. **Open in Android Studio & build Debug APK**:
   ```powershell
   npx.cmd cap open android
   ```
   - Wait for Gradle sync to finish, then select **Build → Build Bundle(s) / APK(s) → Build APK(s)** (or run `./gradlew.bat assembleDebug` inside `android/`).
   - Output Debug APK location: `android/app/build/outputs/apk/debug/app-debug.apk`.
   - Install on an Android emulator or USB-debugging Android phone: `adb install android/app/build/outputs/apk/debug/app-debug.apk` (or click **Run ▶** directly in Android Studio).

## 9. Tests & Security Checks Performed for V11.1

- **`npm.cmd ci`**: Clean lockfile install succeeded (`added 516 packages, audited 523 packages`).
- **`npm.cmd test` (`vitest run`)**: **7 test files / 51 passed (51 total)** across `validationAndMatching.test.ts` (5), `migrationAndDb.test.ts` (6), `reactComponents.test.tsx` (3), `v10AnalyticsAndUx.test.tsx` (6), `v101AuditFixes.test.tsx` (8), `v11PwaAndAndroid.test.tsx` (13), and `v111AuditFixes.test.tsx` (10).
- **`npm.cmd run build`**: `tsc -b && vite build` passed (`PWA v2.0.0 generateSW`, 15 precached entries including `dist/sw.js` and `dist/workbox-*.js`, with zero `clientsClaim` emission).
- **`npx.cmd cap sync android`**: copied `dist/` assets into `android/app/src/main/assets/public/` cleanly and linked all **5 Capacitor plugins**: `@capacitor-community/keep-awake@8.0.1`, `@capacitor/app@9.0.2`, `@capacitor/filesystem@9.0.0`, `@capacitor/share@9.0.2`, `@capacitor/splash-screen@9.0.2`.
- **Dependency Security Audit**:
  - `npm.cmd audit --omit=dev`: **`found 0 vulnerabilities`** in shipped runtime dependencies.
  - `npm.cmd audit`: `5` devDependency-only advisories remain without unsafe `--force` overrides (`4 moderate` in `workbox-build` -> `glob`/`minimatch` inside `vite-plugin-pwa@2.0.0`, where `--force` would downgrade to `1.1.0`; `1 high` in `@capacitor/cli@9.1.0` -> `tar@7.5.24`, latest `7.x` permitted by `"tar": "^7.5.3"`).
- **Browser End-to-End Verification (`http://127.0.0.1:4177/` & pristine `http://127.0.0.1:4179/` across `375×812`, `390×844`, and `1280×800`)**:
  - Pristine first visit at `375×812` (`127.0.0.1:4179`): strictly `1` document navigation, zero automatic second reload on initial `/sw.js` install, zero spurious update banners, Settings reported `"Cached & ready"` and `"LiftLog is up to date — latest cached version active."` on manual check.
  - Cached update activation (`127.0.0.1:4177`): upgraded cleanly from prior V11 assets via `"Update now"` preserving IndexedDB workouts, verified `"Export JSON"` download, active workout at `390×844`, minimize/resume/discard, reload persistence, and zero horizontal overflow/console/HTTP errors across all 6 tabs at `1280×800`.

## 10. Known Limitations

- Weight unit is currently fixed to `kg` (no `kg`/`lb` switcher).
- Multi-tab live sync across two open tabs in the same browser (`BroadcastChannel`) is not implemented.
- Android Debug APK compilation (`gradlew assembleDebug`), Android Emulator execution, physical Android device back-button / status-bar notch insets, and Android Share chooser tests were **not** executed here because JDK and Android SDK/Android Studio are not present in this environment (verified in code/Vitest mocks, manifest, XML/asset state, and `npx cap sync android` only).
- Clearing a numeric set input to empty (`""`) immediately updates weight/reps to `null` (intentional for unweighted/bodyweight sets); therefore, in an input where clearing to `""` occurs as an intermediate step before typing an invalid value (such as `-5`), blur restores `""` rather than a value overwritten before `-5`.
- Legacy LocalStorage hooks (`useCustomExercises.ts`, `useRoutines.ts`, `useSessions.ts`) remain in `src/hooks/` untouched for reference; `useLiftLogStore.ts` is the active store.

## 11. Future Roadmap (Phase 12)

- **Phase 12**: Final Release Preparation & Verification (Android signed release APK/AAB build, physical device & offline matrix sign-off).

## 12. Git workflow

Extract `LiftLog-V11.1.zip` into `D:\liftlog` (keep `.git` untouched), ensure `node_modules/`, `dist/`, and Android Gradle build artifacts (`android/.gradle/`, `android/build/`, `android/app/build/`) are in `.gitignore`, then:

```powershell
cd D:\liftlog
git status
git branch --show-current
npm.cmd ci
npm.cmd test
npm.cmd run build
npx.cmd cap sync android
```
