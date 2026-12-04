# LiftLog – Project Handover

Last updated for **Version 3.0.0 (Exercise Library)**.

## 1. Project overview

LiftLog is a personal workout tracking app. It is a client-side single-page app with no backend: all data is stored in the browser's `localStorage`. The design is a dark theme with a lime-green accent (`#b8ed62`), mobile-first, with the app shell capped at 620 px wide and centred on larger screens.

- Local project directory (owner's machine): `D:\liftlog`
- Owner's shell: Windows PowerShell. Use `npm.cmd` instead of `npm` (PowerShell previously blocked `npm.ps1`).

## 2. Current version

**3.0.0** – Exercise Library. Navigation: Home, Diary, Exercises, Progress, Settings.

## 3. Completed features

### V1 – Initial application
- Initial interface, navigation, dark theme, responsive layout

### V2 – Workout diary
- Monthly calendar with previous/next month and date selection
- Multiple workouts per date
- Push, Pull, Legs and Custom categories
- Planned and Completed status (one-click toggle)
- Edit workouts; delete with confirmation; notes
- Calendar status indicators (dots)
- Dashboard statistics and recent sessions on Home
- localStorage persistence

### V3 – Exercise library
- Exercises tab with search, muscle group filter, equipment filter, source filter (All / Built-in / Custom), exercise count and empty states
- 67 built-in exercises. Each has a name, muscle group, equipment, description and 5 ordered steps.
- Required muscle groups: Chest, Back, Shoulders, Biceps, Triceps, Forearms, Quadriceps, Hamstrings, Glutes, Calves, Core
- Required equipment: Bodyweight, Dumbbell, Barbell, Cable, Machine, Kettlebell, Resistance Band
- Expandable cards showing description and numbered instructions
- Custom exercises: create, edit, delete with confirmation, searchable and filterable, stored separately from workouts. Built-ins cannot be edited or deleted.
- Duplicate protection (same normalised name and equipment)
- Defensive loading of stored custom exercises

## 4. Technology stack

| Item | Version installed during V3 testing |
| --- | --- |
| React / React DOM | 19.3.1 |
| TypeScript | 7.0.2 |
| Vite | 8.4.1 |
| @vitejs/plugin-react | 6.3.1 |
| Tailwind CSS + @tailwindcss/vite | 4.3.5 (only `@import "tailwindcss"` is used; styling is hand-written CSS) |
| lucide-react | 1.87.0 |

`package.json` pins every dependency to `"latest"` (as in V2), so a fresh install may resolve newer versions. There is no lock file in the V2 project ZIP. If the repository has `package-lock.json`, keep it.

TypeScript is strict with `noUnusedLocals` and `noUnusedParameters`, so unused imports fail the build.

## 5. Architecture

State lives in `App.tsx` (tab, workouts, calendar selection, forms) and in one hook for custom exercises. There is no router and no state library. Tabs are a `useState` string, and each tab is rendered conditionally, so a tab's local state (such as library filters) resets when you leave it.

```
src/
  main.tsx                      entry point
  App.tsx                       shell, tabs, workout state, wires in the exercise hook
  styles.css                    all styles (V2 first, V3 section at the end)
  types/
    workout.ts                  Workout, WorkoutType, WorkoutStatus
    exercise.ts                 muscle groups, equipment, Exercise types, type guards
  data/
    exercises.ts                BUILT_IN_EXERCISES (source of truth for built-ins)
  hooks/
    useCustomExercises.ts       custom exercise state + save-on-change
  utils/
    date.ts                     date helpers (V2)
    storage.ts                  workouts load/save (V2, unchanged)
    exerciseStorage.ts          custom exercises load/save, validation, backup
    exerciseUtils.ts            search, filters, sorting, grouping, duplicate check
  components/
    calendar/Calendar.tsx
    workout/WorkoutForm.tsx, WorkoutCard.tsx, WorkoutList.tsx
    exercises/
      ExerciseLibrary.tsx       page logic: filters, expansion, form and delete flow
      ExerciseFilters.tsx       search box, chip rows, source toggle
      ExerciseCard.tsx          collapsed/expanded card, Edit/Delete for custom only
      ExerciseForm.tsx          create/edit modal
      ExerciseDeleteDialog.tsx  delete confirmation
```

### Exercise model

```ts
type Exercise = BuiltInExercise | CustomExercise;   // discriminated by isCustom
// shared: id, name, muscleGroup, equipment, description, instructions: string[]
// CustomExercise adds: isCustom: true, createdAt, updatedAt
```

- Built-in ids are stable kebab-case slugs (for example `barbell-bench-press`). Do not rename them once workouts reference them.
- Custom ids look like `custom-<uuid>`.
- `instructions` is an array of steps without numbering. The UI numbers them. The form accepts one step per line and removes typed numbers or bullets.

### Search and filters
Implemented in `utils/exerciseUtils.ts`. Every word typed must match the exercise name, muscle group, equipment, or a muscle alias (`abs`, `quads`, `lats`, and so on). Punctuation is ignored. Results are ordered by muscle group, then name, and grouped under muscle headings when no single muscle is selected.

### Styling
Colours are written as hex values directly in `styles.css` (there are no CSS variables beyond `--page-pad`). Exercise marks and tags reuse the diary's colour idea: Push muscles lime, Pull muscles blue, Legs amber, Custom purple. Core uses teal (new in V3).

## 6. localStorage structure

| Key | Written by | Format |
| --- | --- | --- |
| `liftlog_workouts` | V2 (`utils/storage.ts`) | JSON array of `Workout` |
| `liftlog_custom_exercises` | V3 (`utils/exerciseStorage.ts`) | JSON array of `CustomExercise` |
| `liftlog_custom_exercises_backup` | V3, only if data was damaged | raw text copy of the damaged value, written once |

Workout shape (unchanged):

```json
{ "id": "…", "date": "2026-12-04", "type": "Push|Pull|Legs|Custom",
  "customName": null, "status": "planned|completed", "notes": "",
  "createdAt": "ISO", "updatedAt": "ISO" }
```

Custom exercise shape:

```json
{ "id": "custom-…", "name": "Cable Woodchop", "muscleGroup": "Core",
  "equipment": "Cable", "description": "", "instructions": ["…"],
  "isCustom": true, "createdAt": "ISO", "updatedAt": "ISO" }
```

On load, entries with a missing name, an unknown muscle group or equipment, or a non-object value are dropped. Missing ids are generated and duplicate ids are repaired. If anything is dropped, or the JSON is unreadable, the original text is copied to the backup key first. Because the hook saves after each change, the cleaned list replaces the stored value after loading.

## 7. Current development status

V3 is complete and builds cleanly. See section 9 for what was and was not tested.

## 8. Known limitations

- Exercises are not yet connected to diary workouts. A workout still has only a type, a status and notes.
- No backup, export or import of data.
- Data is per browser and per device. Clearing site data removes it.
- If the app is open in two tabs, the last tab to save wins. There is no cross-tab sync.
- `saveWorkouts` in `utils/storage.ts` (V2) has no error handling. If the browser refuses the write (storage full, some private modes), React would throw inside an effect. Custom exercise saving handles this case, but the failure is silent.
- Search is plain substring matching. It does not rank results and does not search descriptions or instructions.
- The built-in list is a general-purpose set. There are no images or videos, and no secondary muscles.
- Exercise-library filters reset when you switch tabs.
- Deleting a custom exercise cannot affect workouts yet, because workouts do not reference exercises. When they do, store a name snapshot with each reference.
- Dependencies use `"latest"`, so builds are not reproducible without a lock file.
- Progress is still a placeholder page.

## 9. Testing performed for V3

Tests were run once, during development, with Playwright driving headless Chromium against the Vite dev server and the production build (`vite preview`). The test script is **not** part of this repository.

**Performed and passed (125 checks)**
- `npm install` and the production build (`tsc -b && vite build`) completed without errors
- Built-in data checks: 67 exercises; unique ids; unique names; no duplicate name and equipment pair; every entry has a description and at least 4 steps; all 11 muscle groups and 7 equipment types are used
- V2 compatibility: seeded a V2-format `liftlog_workouts` value; Home counts, Diary list and calendar dots were correct; adding, editing, status toggling and deleting workouts still worked; `liftlog_workouts` was byte-identical after creating a custom exercise
- Search: by name, by muscle group, by equipment, by alias (`pecs`), without punctuation (`PUSHUP`), and with several words
- Filters: every muscle group, every equipment type, combined filters, source filter, clear filters, empty states
- Custom exercises: required-field validation, duplicate rejection, create, optional fields left empty, persistence after reload, search and filtering of custom exercises, edit (including moving to another muscle group), delete with Cancel and with confirmation, and persistence of deletions
- Built-in cards never show Edit or Delete (all 67 inspected)
- Stored data handling: no data, corrupt JSON, non-array JSON, a mixed valid and invalid array, duplicate ids, instructions stored as a string
- Layout at 320, 375, 768 and 1280 px: no page-level horizontal overflow, five nav tabs fit, the create form fits. Screenshots were reviewed by eye.
- No uncaught page errors or console errors during these runs

**Not performed**
- Real phones or tablets, Safari, Firefox, Edge
- Running the commands in Windows PowerShell with `npm.cmd`
- Screen reader testing and a full keyboard-only walkthrough (only Escape-to-close and initial focus were checked)
- Cross-tab behaviour
- Upgrade test against the owner's real browser data (a realistic V2 data sample was used instead)
- `git` commands and pushing to GitHub

## 10. Next development milestone

Suggested **V4 – Log exercises inside workouts**:
1. Add an optional `exercises` array to `Workout` (for example `{ exerciseId, nameSnapshot, sets: [{ reps, weight }] }`). Keeping it optional means V2 workouts load unchanged.
2. Add an exercise picker to `WorkoutForm` that reuses the library search and filters.
3. Show logged exercises on `WorkoutCard`.
4. Decide how to treat a deleted custom exercise that is referenced in a workout. The name snapshot lets the workout still display correctly.

After that: Progress charts (weight, reps, volume, personal records), then backup/export and import.

## 11. Git workflow

Check the state first. Do not assume the branch.

```powershell
cd D:\liftlog
git status
git branch --show-current
```

The branch was previously `feature/workout-diary`. Confirm it before committing. Then copy the V3 files into the folder (keep `.git` and `node_modules`), and:

```powershell
npm.cmd install
npm.cmd run build
git status
git add -A
git commit -m "Add V3 exercise library"
git push
```

Before `git add -A`, read `git status` and make sure `node_modules/` and `dist/` are not listed. If the repository has no `.gitignore`, create one containing `node_modules/` and `dist/`.

If the branch has no upstream yet, use `git push -u origin <branch>`. Never rewrite history or delete `.git`.

## 12. How another AI developer can continue

1. Read this file, then `src/types/`, `src/App.tsx` and `src/utils/storage.ts`.
2. Do not change existing localStorage keys or the shape of stored workouts without a migration that keeps old data readable. Add new optional fields instead.
3. Keep the visual identity: dark surfaces, lime accent, 620 px column, rounded cards. Reuse existing classes (`.workout-card`, `.primary-button`, `.secondary-button`, `.danger-button`, `.modal-backdrop`, `.confirm-dialog`, `.field-label`, `.empty-day`).
4. New persisted data gets its own key and its own `load…` function that never throws.
5. Run `npm.cmd run build` after every change. It type-checks and rejects unused variables.
6. Test in a browser, including upgrade from existing data, before declaring something done.
7. Update `CHANGELOG.md` and this file with every milestone.
