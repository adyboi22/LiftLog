# LiftLog – Version 3

LiftLog is a personal workout tracker built with React, TypeScript and Vite. It keeps a workout diary and, from version 3, an exercise library. Everything is stored in your browser. There is no account and no server.

## Features

**Workout diary (V2)**
- Monthly calendar with previous/next month navigation and date selection
- Planned and completed indicators on each date
- Multiple workouts per date; Push, Pull, Legs and Custom categories
- Edit workouts, mark them planned/completed, delete with confirmation, add notes
- Home dashboard with totals and recent sessions

**Exercise library (V3)**
- 67 built-in exercises across Chest, Back, Shoulders, Biceps, Triceps, Forearms, Quadriceps, Hamstrings, Glutes, Calves and Core
- Equipment for every exercise: Bodyweight, Dumbbell, Barbell, Cable, Machine, Kettlebell, Resistance Band
- Search by name, muscle group or equipment. Words can be combined, for example `chest dumbbell`. Common terms such as `abs`, `quads` or `lats` also work.
- Filter by muscle group, equipment, and source (All, Built-in, Custom)
- Tap an exercise to see its description and step-by-step instructions
- Create your own exercises, edit them, and delete them (with confirmation). Built-in exercises cannot be edited or deleted.

## Requirements

- Node.js (a current LTS release) and npm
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

Open the address Vite prints, normally http://localhost:5173.

## Production build

```powershell
npm.cmd run build
```

This runs `tsc -b` (type check) and `vite build`. Output goes to `dist/`. To preview it:

```powershell
npm.cmd run preview
```

## Using the exercise library

1. Open the **Exercises** tab.
2. Type in the search box, or tap a muscle group or equipment chip. Tap **Clear filters** to start over.
3. Tap an exercise to open its details. Tap it again to close it.
4. Tap **Create exercise** to add your own. Name, muscle group and equipment are required; description and instructions are optional. Write instructions one step per line.
5. Open one of your custom exercises to **Edit** or **Delete** it.

## Data storage

Everything is saved in this browser on this device. Clearing site data removes it. There is no backup or export yet.

| localStorage key | Contents |
| --- | --- |
| `liftlog_workouts` | Diary workouts (unchanged since V2) |
| `liftlog_custom_exercises` | Exercises you created (added in V3) |
| `liftlog_custom_exercises_backup` | Only appears if stored custom exercise data was damaged; holds a copy of the original text |

The built-in exercises are part of the source code and are never saved to localStorage.

## Project documents

- `PROJECT_HANDOVER.md` – architecture, status and how to continue development
- `CHANGELOG.md` – version history

## Git workflow

Copy the files from this project into your existing clone. Do not remove or replace the `.git` folder. Check `git status` and `git branch --show-current` before committing, and see `PROJECT_HANDOVER.md` for suggested commands.
