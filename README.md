# LiftLog – Version 2

LiftLog is a React + TypeScript workout diary built with Vite.

## Version 2 features

- Monthly calendar with previous/next navigation and date selection
- Workout indicators for planned and completed sessions
- Add workouts to past, present, or future dates
- Push, Pull, Legs, and Custom workout categories
- Multiple workouts on the same date
- Planned/completed status with one-click toggle
- Edit and delete historical workouts
- Browser `localStorage` persistence
- Home dashboard summary and recent sessions

## Requirements

- Node.js and npm

## Run locally

```bash
npm install
npm run dev
```

## Production build

```bash
npm run build
```

## Data storage

Workout records are stored in the browser under the localStorage key `liftlog_workouts`. Data is local to the browser and device. Clearing browser site data can remove it, so backup/export is a future feature.

## Git workflow

The project is intended to be merged into the existing `feature/workout-diary` branch. Keep the repository's `.git` directory when copying these files into an existing clone.
