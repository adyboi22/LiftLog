# Changelog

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
