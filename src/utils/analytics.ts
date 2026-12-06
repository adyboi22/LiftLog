import type { Exercise, MuscleGroup } from '../types/exercise';
import type { LoggedSet, SessionExercise, WorkoutSession } from '../types/session';
import type { Workout } from '../types/workout';
import { fromDateKey, toDateKey } from './date';

export type DateRangePreset = '30d' | '90d' | '180d' | '1y' | 'all';

export interface ExerciseSessionPoint {
  sessionId: string;
  date: string;
  completedAt: string;
  routineName: string;
  maxWorkingWeight: number | null;
  avgWorkingWeight: number | null;
  maxWorkingReps: number | null;
  avgWorkingReps: number | null;
  totalWorkingReps: number;
  workingSetsCount: number;
  warmupSetsCount: number;
  workingVolumeKg: number;
  warmupVolumeKg: number;
  bestEst1RM: number | null;
  weightedWorkingSetsCount: number;
  sets: LoggedSet[];
}

export interface WeightRepsPoint {
  sessionId: string;
  date: string;
  completedAt: string;
  maxReps: number;
  totalReps: number;
  setsAtWeight: number;
}

export type PRCategory = 'max_weight' | 'est_1rm' | 'volume' | 'max_reps';

export interface PersonalRecordItem {
  id: string;
  exerciseId: string;
  exerciseName: string;
  category: PRCategory;
  label: string;
  value: number;
  unit: 'kg' | 'reps';
  secondaryText: string;
  sessionId: string;
  date: string;
  completedAt: string;
}

export interface ExercisePRSummary {
  maxWeight: { value: number; reps: number | null; date: string; sessionId: string } | null;
  bestEst1RM: { value: number; weight: number; reps: number; date: string; sessionId: string } | null;
  bestSessionVolume: { value: number; date: string; sessionId: string } | null;
  maxWorkingReps: { value: number; weight: number | null; date: string; sessionId: string } | null;
  timelinePRs: PersonalRecordItem[];
}

export interface ExerciseAnalyticsSummary {
  exerciseId: string;
  exerciseName: string;
  muscleGroup?: MuscleGroup;
  points: ExerciseSessionPoint[];
  latestWeight: number | null;
  previousWeight: number | null;
  highestWeight: number | null;
  latestReps: number | null;
  previousReps: number | null;
  highestReps: number | null;
  latestEst1RM: number | null;
  previousEst1RM: number | null;
  highestEst1RM: number | null;
  totalWorkingVolumeKg: number;
  latestSessionVolumeKg: number;
  previousSessionVolumeKg: number;
  highestSessionVolumeKg: number;
  availableWeights: number[];
  hasWeightedWorkingSets: boolean;
  hasOnlyWarmups: boolean;
  prs: ExercisePRSummary;
}

export interface VolumeBucket {
  key: string;
  label: string;
  startDate: string;
  workingVolumeKg: number;
  warmupVolumeKg: number;
  workoutCount: number;
  workingSetsCount: number;
}

export interface MuscleDistributionItem {
  muscleGroup: MuscleGroup | 'Other';
  workingSetsCount: number;
  workingVolumeKg: number;
  sharePercent: number;
}

export interface DashboardSummary {
  totalCompletedWorkouts: number;
  totalCompletedSessions: number;
  plannedWorkouts: number;
  workoutsThisWeek: number;
  workoutsThisMonth: number;
  avgWorkoutsPerWeek4W: number;
  currentWeekStreak: number;
  activeDaysLast28: number;
  weeklyBuckets: VolumeBucket[];
  monthlyBuckets: VolumeBucket[];
  muscleDistribution: MuscleDistributionItem[];
  recentPRs: PersonalRecordItem[];
}

export interface ExerciseComparison {
  exerciseA: ExerciseAnalyticsSummary;
  exerciseB: ExerciseAnalyticsSummary;
  bothHaveWeightedSets: boolean;
  ratioWeightAOverB: number | null;
  ratioEst1RMAOverB: number | null;
  ratioVolumeAOverB: number | null;
}

function roundTo(value: number, decimals = 1): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

/**
 * Epley estimated 1RM formula: weight * (1 + reps / 30).
 * Valid strictly for working sets with positive weight and 1 <= reps <= 12.
 * At 1 rep, estimated 1RM equals the lifted weight.
 */
export function calculateEstimated1RM(weight: number | null, reps: number | null): number | null {
  if (weight === null || reps === null) return null;
  if (!Number.isFinite(weight) || !Number.isFinite(reps)) return null;
  if (weight <= 0 || reps < 1 || reps > 12) return null;
  if (reps === 1) return roundTo(weight, 1);
  return roundTo(weight * (1 + reps / 30), 1);
}

export function getDateRangeCutoff(range: DateRangePreset, referenceDate = new Date()): string | null {
  if (range === 'all') return null;
  const daysMap: Record<Exclude<DateRangePreset, 'all'>, number> = {
    '30d': 30,
    '90d': 90,
    '180d': 180,
    '1y': 365,
  };
  const cutoff = new Date(referenceDate.getFullYear(), referenceDate.getMonth(), referenceDate.getDate());
  cutoff.setDate(cutoff.getDate() - (daysMap[range] - 1));
  return toDateKey(cutoff);
}

export function filterSessionsByDateRange(
  sessions: WorkoutSession[],
  range: DateRangePreset,
  referenceDate = new Date(),
): WorkoutSession[] {
  const cutoff = getDateRangeCutoff(range, referenceDate);
  if (!cutoff) return sessions;
  return sessions.filter((session) => session.date >= cutoff);
}

function sortSessionsChronologically(sessions: WorkoutSession[]): WorkoutSession[] {
  return [...sessions].sort((a, b) => {
    const dateCmp = a.date.localeCompare(b.date);
    if (dateCmp !== 0) return dateCmp;
    return a.completedAt.localeCompare(b.completedAt);
  });
}

function summarizeSessionExercise(
  session: WorkoutSession,
  matchedEntries: SessionExercise[],
): ExerciseSessionPoint | null {
  const activeEntries = matchedEntries.filter((ex) => !ex.skipped);
  if (activeEntries.length === 0) return null;

  const allCompletedSets = activeEntries.flatMap((ex) => ex.sets.filter((s) => s.completed));
  if (allCompletedSets.length === 0) return null;

  const workingSets = allCompletedSets.filter((s) => s.type === 'normal');
  const warmupSets = allCompletedSets.filter((s) => s.type === 'warmup');

  const weightedWorking = workingSets.filter(
    (s): s is LoggedSet & { weight: number } => s.weight !== null && s.weight > 0,
  );
  const reppedWorking = workingSets.filter(
    (s): s is LoggedSet & { reps: number } => s.reps !== null && s.reps > 0,
  );

  const workingWeights = weightedWorking.map((s) => s.weight);
  const workingReps = reppedWorking.map((s) => s.reps);

  let workingVolumeKg = 0;
  for (const s of workingSets) {
    if (s.weight !== null && s.weight > 0 && s.reps !== null && s.reps > 0) {
      workingVolumeKg += s.weight * s.reps;
    }
  }

  let warmupVolumeKg = 0;
  for (const s of warmupSets) {
    if (s.weight !== null && s.weight > 0 && s.reps !== null && s.reps > 0) {
      warmupVolumeKg += s.weight * s.reps;
    }
  }

  let bestEst1RM: number | null = null;
  for (const s of workingSets) {
    const est = calculateEstimated1RM(s.weight, s.reps);
    if (est !== null && (bestEst1RM === null || est > bestEst1RM)) {
      bestEst1RM = est;
    }
  }

  const maxWorkingWeight = workingWeights.length > 0 ? Math.max(...workingWeights) : null;
  const avgWorkingWeight = workingWeights.length > 0
    ? roundTo(workingWeights.reduce((sum, w) => sum + w, 0) / workingWeights.length, 1)
    : null;
  const maxWorkingReps = workingReps.length > 0 ? Math.max(...workingReps) : null;
  const totalWorkingReps = workingReps.reduce((sum, r) => sum + r, 0);
  const avgWorkingReps = workingReps.length > 0
    ? roundTo(totalWorkingReps / workingReps.length, 1)
    : null;

  return {
    sessionId: session.id,
    date: session.date,
    completedAt: session.completedAt,
    routineName: session.routineName,
    maxWorkingWeight,
    avgWorkingWeight,
    maxWorkingReps,
    avgWorkingReps,
    totalWorkingReps,
    workingSetsCount: workingSets.length,
    warmupSetsCount: warmupSets.length,
    workingVolumeKg: roundTo(workingVolumeKg, 1),
    warmupVolumeKg: roundTo(warmupVolumeKg, 1),
    bestEst1RM,
    weightedWorkingSetsCount: weightedWorking.length,
    sets: workingSets.length > 0 ? workingSets : warmupSets,
  };
}

/**
 * Computes complete PR history and best records strictly from chronological session points,
 * preventing duplicate PR alerts for identical ties and recalculating whenever sessions change.
 */
export function computeExercisePRs(
  exerciseId: string,
  exerciseName: string,
  chronologicalPoints: ExerciseSessionPoint[],
): ExercisePRSummary {
  let maxWeight: ExercisePRSummary['maxWeight'] = null;
  let bestEst1RM: ExercisePRSummary['bestEst1RM'] = null;
  let bestSessionVolume: ExercisePRSummary['bestSessionVolume'] = null;
  let maxWorkingReps: ExercisePRSummary['maxWorkingReps'] = null;
  const timelinePRs: PersonalRecordItem[] = [];

  for (const point of chronologicalPoints) {
    if (point.workingSetsCount === 0) continue;

    // Inspect individual working sets for weight, est 1RM, and reps PRs in this session
    let sessionTopWeight: { weight: number; reps: number | null } | null = null;
    let sessionTop1RM: { value: number; weight: number; reps: number } | null = null;
    let sessionTopReps: { reps: number; weight: number | null } | null = null;

    for (const set of point.sets) {
      if (set.type !== 'normal' || !set.completed) continue;

      if (set.weight !== null && set.weight > 0) {
        if (
          !sessionTopWeight
          || set.weight > sessionTopWeight.weight
          || (set.weight === sessionTopWeight.weight && (set.reps ?? 0) > (sessionTopWeight.reps ?? 0))
        ) {
          sessionTopWeight = { weight: set.weight, reps: set.reps };
        }
      }

      const est = calculateEstimated1RM(set.weight, set.reps);
      if (est !== null && set.weight !== null && set.reps !== null) {
        if (!sessionTop1RM || est > sessionTop1RM.value) {
          sessionTop1RM = { value: est, weight: set.weight, reps: set.reps };
        }
      }

      if (set.reps !== null && set.reps > 0) {
        if (
          !sessionTopReps
          || set.reps > sessionTopReps.reps
          || (set.reps === sessionTopReps.reps && (set.weight ?? 0) > (sessionTopReps.weight ?? 0))
        ) {
          sessionTopReps = { reps: set.reps, weight: set.weight };
        }
      }
    }

    if (sessionTopWeight && (!maxWeight || sessionTopWeight.weight > maxWeight.value)) {
      maxWeight = {
        value: sessionTopWeight.weight,
        reps: sessionTopWeight.reps,
        date: point.date,
        sessionId: point.sessionId,
      };
      timelinePRs.push({
        id: `${exerciseId}:${point.sessionId}:max_weight`,
        exerciseId,
        exerciseName,
        category: 'max_weight',
        label: 'Max Weight',
        value: sessionTopWeight.weight,
        unit: 'kg',
        secondaryText: sessionTopWeight.reps ? `${sessionTopWeight.reps} reps` : 'Working set',
        sessionId: point.sessionId,
        date: point.date,
        completedAt: point.completedAt,
      });
    }

    if (sessionTop1RM && (!bestEst1RM || sessionTop1RM.value > bestEst1RM.value)) {
      bestEst1RM = {
        value: sessionTop1RM.value,
        weight: sessionTop1RM.weight,
        reps: sessionTop1RM.reps,
        date: point.date,
        sessionId: point.sessionId,
      };
      timelinePRs.push({
        id: `${exerciseId}:${point.sessionId}:est_1rm`,
        exerciseId,
        exerciseName,
        category: 'est_1rm',
        label: 'Est. 1RM',
        value: sessionTop1RM.value,
        unit: 'kg',
        secondaryText: `${sessionTop1RM.weight} kg × ${sessionTop1RM.reps}`,
        sessionId: point.sessionId,
        date: point.date,
        completedAt: point.completedAt,
      });
    }

    if (point.workingVolumeKg > 0 && (!bestSessionVolume || point.workingVolumeKg > bestSessionVolume.value)) {
      bestSessionVolume = {
        value: point.workingVolumeKg,
        date: point.date,
        sessionId: point.sessionId,
      };
      timelinePRs.push({
        id: `${exerciseId}:${point.sessionId}:volume`,
        exerciseId,
        exerciseName,
        category: 'volume',
        label: 'Session Volume',
        value: point.workingVolumeKg,
        unit: 'kg',
        secondaryText: `${point.workingSetsCount} working ${point.workingSetsCount === 1 ? 'set' : 'sets'}`,
        sessionId: point.sessionId,
        date: point.date,
        completedAt: point.completedAt,
      });
    }

    if (sessionTopReps && (!maxWorkingReps || sessionTopReps.reps > maxWorkingReps.value)) {
      maxWorkingReps = {
        value: sessionTopReps.reps,
        weight: sessionTopReps.weight,
        date: point.date,
        sessionId: point.sessionId,
      };
      timelinePRs.push({
        id: `${exerciseId}:${point.sessionId}:max_reps`,
        exerciseId,
        exerciseName,
        category: 'max_reps',
        label: 'Max Reps',
        value: sessionTopReps.reps,
        unit: 'reps',
        secondaryText: sessionTopReps.weight !== null ? `at ${sessionTopReps.weight} kg` : 'Bodyweight / unweighted',
        sessionId: point.sessionId,
        date: point.date,
        completedAt: point.completedAt,
      });
    }
  }

  return {
    maxWeight,
    bestEst1RM,
    bestSessionVolume,
    maxWorkingReps,
    timelinePRs,
  };
}

export function buildExerciseAnalytics(
  sessions: WorkoutSession[],
  exerciseId: string,
  allExercises: Exercise[],
  range: DateRangePreset = 'all',
  referenceDate = new Date(),
): ExerciseAnalyticsSummary {
  const libraryMatch = allExercises.find((ex) => ex.id === exerciseId);
  const chronologicalAll = sortSessionsChronologically(sessions);
  const filteredSessions = filterSessionsByDateRange(chronologicalAll, range, referenceDate);

  let resolvedName = libraryMatch?.name ?? '';
  let resolvedMuscle = libraryMatch?.muscleGroup;
  const points: ExerciseSessionPoint[] = [];

  for (const session of filteredSessions) {
    const matched = session.exercises.filter((ex) => ex.exerciseId === exerciseId);
    if (matched.length === 0) continue;
    if (!resolvedName) resolvedName = matched[0].nameSnapshot;
    if (!resolvedMuscle) resolvedMuscle = matched[0].muscleGroupSnapshot;

    const point = summarizeSessionExercise(session, matched);
    if (point) points.push(point);
  }

  // PR summary uses all sessions matching this exercise so PR badges reflect true historical peaks,
  // while filtered range PRs remain accessible if desired. Using filtered points vs all points:
  // If user filters to 30d, we can still show filtered timeline points AND accurate PRs from the filtered set or overall.
  // Actually: computing PRs on `allPoints` guarantees true all-time PRs! Let's compute PRs across all chronological sessions.
  const allPoints: ExerciseSessionPoint[] = [];
  for (const session of chronologicalAll) {
    const matched = session.exercises.filter((ex) => ex.exerciseId === exerciseId);
    if (matched.length === 0) continue;
    if (!resolvedName) resolvedName = matched[0].nameSnapshot;
    if (!resolvedMuscle) resolvedMuscle = matched[0].muscleGroupSnapshot;
    const point = summarizeSessionExercise(session, matched);
    if (point) allPoints.push(point);
  }

  const workingPoints = points.filter((p) => p.workingSetsCount > 0);
  const weightedPoints = workingPoints.filter((p) => p.maxWorkingWeight !== null);
  const est1RMPoints = workingPoints.filter((p) => p.bestEst1RM !== null);
  const repPoints = workingPoints.filter((p) => p.maxWorkingReps !== null);
  const volumePoints = workingPoints.filter((p) => p.workingVolumeKg > 0);

  const weightsSet = new Set<number>();
  for (const pt of workingPoints) {
    for (const s of pt.sets) {
      if (s.type === 'normal' && s.completed && s.weight !== null && s.weight > 0) {
        weightsSet.add(s.weight);
      }
    }
  }
  const availableWeights = [...weightsSet].sort((a, b) => b - a);

  const latestWeight = weightedPoints.length > 0 ? weightedPoints[weightedPoints.length - 1].maxWorkingWeight : null;
  const previousWeight = weightedPoints.length > 1 ? weightedPoints[weightedPoints.length - 2].maxWorkingWeight : null;
  const highestWeight = weightedPoints.length > 0
    ? Math.max(...weightedPoints.map((p) => p.maxWorkingWeight as number))
    : null;

  const latestReps = repPoints.length > 0 ? repPoints[repPoints.length - 1].maxWorkingReps : null;
  const previousReps = repPoints.length > 1 ? repPoints[repPoints.length - 2].maxWorkingReps : null;
  const highestReps = repPoints.length > 0
    ? Math.max(...repPoints.map((p) => p.maxWorkingReps as number))
    : null;

  const latestEst1RM = est1RMPoints.length > 0 ? est1RMPoints[est1RMPoints.length - 1].bestEst1RM : null;
  const previousEst1RM = est1RMPoints.length > 1 ? est1RMPoints[est1RMPoints.length - 2].bestEst1RM : null;
  const highestEst1RM = est1RMPoints.length > 0
    ? Math.max(...est1RMPoints.map((p) => p.bestEst1RM as number))
    : null;

  const totalWorkingVolumeKg = roundTo(
    workingPoints.reduce((sum, p) => sum + p.workingVolumeKg, 0),
    1,
  );
  const latestSessionVolumeKg = volumePoints.length > 0 ? volumePoints[volumePoints.length - 1].workingVolumeKg : 0;
  const previousSessionVolumeKg = volumePoints.length > 1 ? volumePoints[volumePoints.length - 2].workingVolumeKg : 0;
  const highestSessionVolumeKg = volumePoints.length > 0
    ? Math.max(...volumePoints.map((p) => p.workingVolumeKg))
    : 0;

  const prs = computeExercisePRs(exerciseId, resolvedName || 'Exercise', allPoints);

  return {
    exerciseId,
    exerciseName: resolvedName || 'Exercise',
    muscleGroup: resolvedMuscle,
    points,
    latestWeight,
    previousWeight,
    highestWeight,
    latestReps,
    previousReps,
    highestReps,
    latestEst1RM,
    previousEst1RM,
    highestEst1RM,
    totalWorkingVolumeKg,
    latestSessionVolumeKg,
    previousSessionVolumeKg,
    highestSessionVolumeKg,
    availableWeights,
    hasWeightedWorkingSets: weightedPoints.length > 0,
    hasOnlyWarmups: points.length > 0 && workingPoints.length === 0,
    prs,
  };
}

export function getRepsProgressionAtWeight(
  points: ExerciseSessionPoint[],
  targetWeight: number,
): WeightRepsPoint[] {
  const result: WeightRepsPoint[] = [];
  for (const pt of points) {
    const matchingSets = pt.sets.filter(
      (s) => s.type === 'normal'
        && s.completed
        && s.weight === targetWeight
        && s.reps !== null
        && s.reps > 0,
    );
    if (matchingSets.length === 0) continue;
    const repsList = matchingSets.map((s) => s.reps as number);
    result.push({
      sessionId: pt.sessionId,
      date: pt.date,
      completedAt: pt.completedAt,
      maxReps: Math.max(...repsList),
      totalReps: repsList.reduce((sum, r) => sum + r, 0),
      setsAtWeight: matchingSets.length,
    });
  }
  return result;
}

export function compareExercises(
  sessions: WorkoutSession[],
  exerciseIdA: string,
  exerciseIdB: string,
  allExercises: Exercise[],
  range: DateRangePreset = 'all',
  referenceDate = new Date(),
): ExerciseComparison {
  const exerciseA = buildExerciseAnalytics(sessions, exerciseIdA, allExercises, range, referenceDate);
  const exerciseB = buildExerciseAnalytics(sessions, exerciseIdB, allExercises, range, referenceDate);
  const bothHaveWeightedSets = exerciseA.hasWeightedWorkingSets && exerciseB.hasWeightedWorkingSets;

  const ratioWeightAOverB =
    bothHaveWeightedSets && exerciseA.highestWeight && exerciseB.highestWeight
      ? roundTo(exerciseA.highestWeight / exerciseB.highestWeight, 2)
      : null;

  const ratioEst1RMAOverB =
    bothHaveWeightedSets && exerciseA.highestEst1RM && exerciseB.highestEst1RM
      ? roundTo(exerciseA.highestEst1RM / exerciseB.highestEst1RM, 2)
      : null;

  const ratioVolumeAOverB =
    bothHaveWeightedSets && exerciseA.totalWorkingVolumeKg > 0 && exerciseB.totalWorkingVolumeKg > 0
      ? roundTo(exerciseA.totalWorkingVolumeKg / exerciseB.totalWorkingVolumeKg, 2)
      : null;

  return {
    exerciseA,
    exerciseB,
    bothHaveWeightedSets,
    ratioWeightAOverB,
    ratioEst1RMAOverB,
    ratioVolumeAOverB,
  };
}

export interface LoggedExerciseOption {
  exerciseId: string;
  name: string;
  muscleGroup?: MuscleGroup;
  sessionCount: number;
  lastPerformedDate: string;
}

export function getLoggedExerciseOptions(
  sessions: WorkoutSession[],
  allExercises: Exercise[],
): LoggedExerciseOption[] {
  const exerciseMap = new Map(allExercises.map((ex) => [ex.id, ex]));
  const counts = new Map<string, { name: string; muscleGroup?: MuscleGroup; sessions: Set<string>; lastDate: string }>();

  for (const session of sessions) {
    for (const ex of session.exercises) {
      if (ex.skipped) continue;
      if (!ex.sets.some((s) => s.completed)) continue;
      const lib = exerciseMap.get(ex.exerciseId);
      const current = counts.get(ex.exerciseId);
      if (!current) {
        counts.set(ex.exerciseId, {
          name: lib?.name ?? ex.nameSnapshot,
          muscleGroup: lib?.muscleGroup ?? ex.muscleGroupSnapshot,
          sessions: new Set([session.id]),
          lastDate: session.date,
        });
      } else {
        current.sessions.add(session.id);
        if (session.date > current.lastDate) current.lastDate = session.date;
      }
    }
  }

  return [...counts.entries()]
    .map(([exerciseId, info]) => ({
      exerciseId,
      name: info.name,
      muscleGroup: info.muscleGroup,
      sessionCount: info.sessions.size,
      lastPerformedDate: info.lastDate,
    }))
    .sort((a, b) => b.sessionCount - a.sessionCount || b.lastPerformedDate.localeCompare(a.lastPerformedDate) || a.name.localeCompare(b.name));
}

export function computeSessionVolumeBreakdown(session: WorkoutSession): {
  workingVolumeKg: number;
  warmupVolumeKg: number;
  workingSetsCount: number;
  warmupSetsCount: number;
} {
  let workingVolumeKg = 0;
  let warmupVolumeKg = 0;
  let workingSetsCount = 0;
  let warmupSetsCount = 0;

  for (const ex of session.exercises) {
    if (ex.skipped) continue;
    for (const s of ex.sets) {
      if (!s.completed) continue;
      const vol = s.weight !== null && s.weight > 0 && s.reps !== null && s.reps > 0
        ? s.weight * s.reps
        : 0;
      if (s.type === 'warmup') {
        warmupSetsCount += 1;
        warmupVolumeKg += vol;
      } else {
        workingSetsCount += 1;
        workingVolumeKg += vol;
      }
    }
  }

  return {
    workingVolumeKg: roundTo(workingVolumeKg, 1),
    warmupVolumeKg: roundTo(warmupVolumeKg, 1),
    workingSetsCount,
    warmupSetsCount,
  };
}

function startOfWeekMonday(date: Date): Date {
  const day = (date.getDay() + 6) % 7;
  const start = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  start.setDate(start.getDate() - day);
  return start;
}

function shortMonthDay(date: Date): string {
  return new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short' }).format(date);
}

function shortMonthLabel(date: Date): string {
  return new Intl.DateTimeFormat('en-IN', { month: 'short', year: '2-digit' }).format(date);
}

export function computeAllRecentPRs(
  sessions: WorkoutSession[],
  allExercises: Exercise[],
  limit = 8,
): PersonalRecordItem[] {
  const options = getLoggedExerciseOptions(sessions, allExercises);
  const chronological = sortSessionsChronologically(sessions);
  const allPRs: PersonalRecordItem[] = [];

  for (const opt of options) {
    const points: ExerciseSessionPoint[] = [];
    for (const session of chronological) {
      const matched = session.exercises.filter((ex) => ex.exerciseId === opt.exerciseId);
      if (matched.length === 0) continue;
      const pt = summarizeSessionExercise(session, matched);
      if (pt) points.push(pt);
    }
    const prSummary = computeExercisePRs(opt.exerciseId, opt.name, points);
    allPRs.push(...prSummary.timelinePRs);
  }

  return allPRs
    .sort((a, b) => b.date.localeCompare(a.date) || b.completedAt.localeCompare(a.completedAt))
    .slice(0, limit);
}

interface EffectiveCompletedRecord {
  date: string;
  sessionId?: string;
}

/**
 * Resolves the deduplicated list of genuinely completed workouts across Diary `workouts`
 * and `sessions`:
 * - Excludes any session whose linked Diary workout(s) include `planned` (i.e. marked back to planned).
 * - Deduplicates multiple Diary records pointing to the same `sessionId`.
 * - Includes unlinked `WorkoutSession` records once each.
 */
function getEffectiveCompletedRecords(
  workouts: Workout[],
  sessions: WorkoutSession[],
): {
  records: EffectiveCompletedRecord[];
  plannedLinkedSessionIds: Set<string>;
} {
  const linkedBySessionId = new Map<string, Workout[]>();
  const records: EffectiveCompletedRecord[] = [];

  for (const w of workouts) {
    if (w.sessionId) {
      const list = linkedBySessionId.get(w.sessionId) ?? [];
      list.push(w);
      linkedBySessionId.set(w.sessionId, list);
    } else if (w.status === 'completed') {
      records.push({ date: w.date });
    }
  }

  const plannedLinkedSessionIds = new Set<string>();
  const sessionMap = new Map(sessions.map((s) => [s.id, s]));

  for (const [sessionId, linkedWorkouts] of linkedBySessionId.entries()) {
    const hasPlanned = linkedWorkouts.some((w) => w.status === 'planned');
    if (hasPlanned) {
      plannedLinkedSessionIds.add(sessionId);
      continue;
    }
    const primaryCompleted = linkedWorkouts.find((w) => w.status === 'completed');
    if (primaryCompleted) {
      records.push({
        date: sessionMap.get(sessionId)?.date ?? primaryCompleted.date,
        sessionId,
      });
    }
  }

  for (const s of sessions) {
    if (!linkedBySessionId.has(s.id)) {
      records.push({ date: s.date, sessionId: s.id });
    }
  }

  return { records, plannedLinkedSessionIds };
}

export function buildDashboardSummary(
  workouts: Workout[],
  sessions: WorkoutSession[],
  allExercises: Exercise[],
  referenceDate = new Date(),
  weeksCount = 8,
  monthsCount = 6,
): DashboardSummary {
  const { records: effectiveCompleted, plannedLinkedSessionIds } = getEffectiveCompletedRecords(
    workouts,
    sessions,
  );
  const completedSessions = sessions.filter((s) => !plannedLinkedSessionIds.has(s.id));
  const plannedWorkouts = workouts.filter((w) => w.status === 'planned').length;

  const thisWeekStart = startOfWeekMonday(referenceDate);
  const thisWeekKey = toDateKey(thisWeekStart);
  const todayKey = toDateKey(referenceDate);
  const thisMonthPrefix = todayKey.slice(0, 7);

  const completedDatesWithCount = new Map<string, number>();
  for (const rec of effectiveCompleted) {
    completedDatesWithCount.set(rec.date, (completedDatesWithCount.get(rec.date) ?? 0) + 1);
  }

  let workoutsThisWeek = 0;
  let workoutsThisMonth = 0;
  for (const [dateKey, count] of completedDatesWithCount.entries()) {
    if (dateKey >= thisWeekKey && dateKey <= todayKey) workoutsThisWeek += count;
    if (dateKey.startsWith(thisMonthPrefix) && dateKey <= todayKey) workoutsThisMonth += count;
  }

  // Last 28 days active days & avg weekly frequency (over last 4 rolling weeks)
  const cutoff28 = new Date(referenceDate.getFullYear(), referenceDate.getMonth(), referenceDate.getDate());
  cutoff28.setDate(cutoff28.getDate() - 27);
  const cutoff28Key = toDateKey(cutoff28);

  let activeDaysLast28 = 0;
  let workoutsLast28 = 0;
  for (const [dateKey, count] of completedDatesWithCount.entries()) {
    if (dateKey >= cutoff28Key && dateKey <= todayKey) {
      activeDaysLast28 += 1;
      workoutsLast28 += count;
    }
  }
  const avgWorkoutsPerWeek4W = roundTo(workoutsLast28 / 4, 1);

  // Weekly buckets (last N weeks including current week)
  const weeklyBuckets: VolumeBucket[] = [];
  for (let i = weeksCount - 1; i >= 0; i--) {
    const wkStart = new Date(thisWeekStart);
    wkStart.setDate(thisWeekStart.getDate() - i * 7);
    const wkEnd = new Date(wkStart);
    wkEnd.setDate(wkStart.getDate() + 6);
    const startKey = toDateKey(wkStart);
    const endKey = toDateKey(wkEnd);

    let workingVolumeKg = 0;
    let warmupVolumeKg = 0;
    let workingSetsCount = 0;
    for (const session of completedSessions) {
      if (session.date >= startKey && session.date <= endKey) {
        const vol = computeSessionVolumeBreakdown(session);
        workingVolumeKg += vol.workingVolumeKg;
        warmupVolumeKg += vol.warmupVolumeKg;
        workingSetsCount += vol.workingSetsCount;
      }
    }

    let workoutCount = 0;
    for (const [dateKey, count] of completedDatesWithCount.entries()) {
      if (dateKey >= startKey && dateKey <= endKey) {
        workoutCount += count;
      }
    }

    weeklyBuckets.push({
      key: startKey,
      label: shortMonthDay(wkStart),
      startDate: startKey,
      workingVolumeKg: roundTo(workingVolumeKg, 1),
      warmupVolumeKg: roundTo(warmupVolumeKg, 1),
      workoutCount,
      workingSetsCount,
    });
  }

  // Weekly streak (consecutive weeks up to current week or previous week if current week has 0 so far)
  let currentWeekStreak = 0;
  const startIdx = weeklyBuckets.length > 0 && weeklyBuckets[weeklyBuckets.length - 1].workoutCount === 0
    ? weeklyBuckets.length - 2
    : weeklyBuckets.length - 1;
  for (let idx = startIdx; idx >= 0; idx--) {
    if (weeklyBuckets[idx].workoutCount > 0) {
      currentWeekStreak += 1;
    } else {
      break;
    }
  }

  // Monthly buckets (last M months including current month)
  const monthlyBuckets: VolumeBucket[] = [];
  for (let i = monthsCount - 1; i >= 0; i--) {
    const mDate = new Date(referenceDate.getFullYear(), referenceDate.getMonth() - i, 1);
    const monthPrefix = `${mDate.getFullYear()}-${String(mDate.getMonth() + 1).padStart(2, '0')}`;

    let workingVolumeKg = 0;
    let warmupVolumeKg = 0;
    let workingSetsCount = 0;
    for (const session of completedSessions) {
      if (session.date.startsWith(monthPrefix)) {
        const vol = computeSessionVolumeBreakdown(session);
        workingVolumeKg += vol.workingVolumeKg;
        warmupVolumeKg += vol.warmupVolumeKg;
        workingSetsCount += vol.workingSetsCount;
      }
    }

    let workoutCount = 0;
    for (const [dateKey, count] of completedDatesWithCount.entries()) {
      if (dateKey.startsWith(monthPrefix)) {
        workoutCount += count;
      }
    }

    monthlyBuckets.push({
      key: monthPrefix,
      label: shortMonthLabel(mDate),
      startDate: `${monthPrefix}-01`,
      workingVolumeKg: roundTo(workingVolumeKg, 1),
      warmupVolumeKg: roundTo(warmupVolumeKg, 1),
      workoutCount,
      workingSetsCount,
    });
  }

  // Muscle group distribution (from working sets in completed sessions)
  const exerciseMap = new Map(allExercises.map((ex) => [ex.id, ex]));
  const muscleTotals = new Map<MuscleGroup | 'Other', { sets: number; volume: number }>();
  let totalMuscleSets = 0;

  for (const session of completedSessions) {
    for (const ex of session.exercises) {
      if (ex.skipped) continue;
      const working = ex.sets.filter((s) => s.completed && s.type === 'normal');
      if (working.length === 0) continue;
      const muscle = exerciseMap.get(ex.exerciseId)?.muscleGroup ?? ex.muscleGroupSnapshot ?? 'Other';
      const current = muscleTotals.get(muscle) ?? { sets: 0, volume: 0 };
      current.sets += working.length;
      totalMuscleSets += working.length;
      for (const s of working) {
        if (s.weight !== null && s.weight > 0 && s.reps !== null && s.reps > 0) {
          current.volume += s.weight * s.reps;
        }
      }
      muscleTotals.set(muscle, current);
    }
  }

  const muscleDistribution: MuscleDistributionItem[] = [...muscleTotals.entries()]
    .map(([muscleGroup, stats]) => ({
      muscleGroup,
      workingSetsCount: stats.sets,
      workingVolumeKg: roundTo(stats.volume, 1),
      sharePercent: totalMuscleSets > 0 ? roundTo((stats.sets / totalMuscleSets) * 100, 1) : 0,
    }))
    .sort((a, b) => b.workingSetsCount - a.workingSetsCount || b.workingVolumeKg - a.workingVolumeKg);

  return {
    totalCompletedWorkouts: effectiveCompleted.length,
    totalCompletedSessions: completedSessions.length,
    plannedWorkouts,
    workoutsThisWeek,
    workoutsThisMonth,
    avgWorkoutsPerWeek4W,
    currentWeekStreak,
    activeDaysLast28,
    weeklyBuckets,
    monthlyBuckets,
    muscleDistribution,
    recentPRs: computeAllRecentPRs(completedSessions, allExercises, 6),
  };
}

export interface ActivityHeatmapCell {
  date: string;
  count: number;
  intensity: 0 | 1 | 2;
}

export function buildActivityHeatmap(
  workouts: Workout[],
  sessions: WorkoutSession[],
  weeks = 12,
  referenceDate = new Date(),
): ActivityHeatmapCell[] {
  const { records } = getEffectiveCompletedRecords(workouts, sessions);
  const counts = new Map<string, number>();
  for (const rec of records) {
    counts.set(rec.date, (counts.get(rec.date) ?? 0) + 1);
  }

  const thisWeekStart = startOfWeekMonday(referenceDate);
  const gridStart = new Date(thisWeekStart);
  gridStart.setDate(thisWeekStart.getDate() - (weeks - 1) * 7);

  const cells: ActivityHeatmapCell[] = [];
  const totalDays = weeks * 7;
  for (let i = 0; i < totalDays; i++) {
    const day = new Date(gridStart);
    day.setDate(gridStart.getDate() + i);
    const key = toDateKey(day);
    const count = counts.get(key) ?? 0;
    const intensity: 0 | 1 | 2 = count >= 2 ? 2 : count === 1 ? 1 : 0;
    cells.push({ date: key, count, intensity });
  }
  return cells;
}

export function formatDateShort(dateKey: string): string {
  const d = fromDateKey(dateKey);
  return new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short' }).format(d);
}
