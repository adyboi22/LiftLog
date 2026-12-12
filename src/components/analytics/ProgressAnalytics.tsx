import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  Award,
  ChartNoAxesCombined,
  Dumbbell,
  Flame,
  Info,
  Layers,
  Repeat,
  Search,
} from 'lucide-react';
import { MUSCLE_GROUPS, type Exercise, type MuscleGroup } from '../../types/exercise';
import type { WorkoutSession } from '../../types/session';
import {
  type DateRangePreset,
  buildExerciseAnalytics,
  compareExercises,
  formatDateShort,
  getLoggedExerciseOptions,
  getRepsProgressionAtWeight,
} from '../../utils/analytics';
import TrendChart, { type ChartDataPoint } from './TrendChart';

type AnalyticsMetric = 'weight' | 'reps' | 'volume' | '1rm' | 'compare';

interface ProgressAnalyticsProps {
  sessions: WorkoutSession[];
  allExercises: Exercise[];
  initialExerciseId?: string | null;
  onStartWorkout?: () => void;
}

const RANGE_OPTIONS: { id: DateRangePreset; label: string }[] = [
  { id: '30d', label: '30D' },
  { id: '90d', label: '90D' },
  { id: '180d', label: '6M' },
  { id: '1y', label: '1Y' },
  { id: 'all', label: 'All' },
];

function formatKg(value: number | null): string {
  if (value === null) return '—';
  return `${value % 1 === 0 ? value : value.toFixed(1)} kg`;
}

export default function ProgressAnalytics({
  sessions,
  allExercises,
  initialExerciseId,
  onStartWorkout,
}: ProgressAnalyticsProps) {
  const [query, setQuery] = useState('');
  const [muscleFilter, setMuscleFilter] = useState<MuscleGroup | 'All'>('All');
  const [range, setRange] = useState<DateRangePreset>('all');
  const [metric, setMetric] = useState<AnalyticsMetric>('weight');
  const [selectedExerciseId, setSelectedExerciseId] = useState<string>(initialExerciseId ?? '');
  const [compareExerciseId, setCompareExerciseId] = useState<string>('');
  const [weightSelection, setWeightSelection] = useState<{
    exerciseId: string;
    choice: number | 'all';
  } | null>(null);

  const loggedOptions = useMemo(
    () => getLoggedExerciseOptions(sessions, allExercises),
    [sessions, allExercises],
  );

  const filteredOptions = useMemo(() => {
    const q = query.trim().toLowerCase();
    return loggedOptions.filter((opt) => {
      if (muscleFilter !== 'All' && opt.muscleGroup !== muscleFilter) return false;
      if (q && !opt.name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [loggedOptions, muscleFilter, query]);

  useEffect(() => {
    if (initialExerciseId && loggedOptions.some((o) => o.exerciseId === initialExerciseId)) {
      setQuery('');
      setMuscleFilter('All');
      setSelectedExerciseId(initialExerciseId);
    }
  }, [initialExerciseId, loggedOptions]);

  const effectiveSelectedExerciseId = useMemo(() => {
    if (filteredOptions.length === 0) return '';
    if (filteredOptions.some((o) => o.exerciseId === selectedExerciseId)) {
      return selectedExerciseId;
    }
    return filteredOptions[0].exerciseId;
  }, [filteredOptions, selectedExerciseId]);

  useEffect(() => {
    if (selectedExerciseId !== effectiveSelectedExerciseId) {
      setSelectedExerciseId(effectiveSelectedExerciseId);
    }
  }, [effectiveSelectedExerciseId, selectedExerciseId]);

  useEffect(() => {
    if (loggedOptions.length === 0) {
      setCompareExerciseId('');
      return;
    }
    if (!compareExerciseId || !loggedOptions.some((o) => o.exerciseId === compareExerciseId)) {
      const alt = loggedOptions.find((o) => o.exerciseId !== effectiveSelectedExerciseId);
      setCompareExerciseId(alt?.exerciseId ?? loggedOptions[0].exerciseId);
    }
  }, [loggedOptions, effectiveSelectedExerciseId, compareExerciseId]);

  const analytics = useMemo(() => {
    if (!effectiveSelectedExerciseId) return null;
    return buildExerciseAnalytics(sessions, effectiveSelectedExerciseId, allExercises, range);
  }, [sessions, effectiveSelectedExerciseId, allExercises, range]);

  const selectedWeightForReps: number | 'all' = useMemo(() => {
    if (!analytics || analytics.availableWeights.length === 0) return 'all';
    if (weightSelection && weightSelection.exerciseId === analytics.exerciseId) {
      if (weightSelection.choice === 'all') return 'all';
      if (analytics.availableWeights.includes(weightSelection.choice)) {
        return weightSelection.choice;
      }
    }
    return analytics.latestWeight ?? analytics.availableWeights[0];
  }, [analytics, weightSelection]);

  const comparison = useMemo(() => {
    if (metric !== 'compare' || !effectiveSelectedExerciseId || !compareExerciseId) return null;
    return compareExercises(sessions, effectiveSelectedExerciseId, compareExerciseId, allExercises, range);
  }, [metric, sessions, effectiveSelectedExerciseId, compareExerciseId, allExercises, range]);

  const weightChartPoints: ChartDataPoint[] = useMemo(() => {
    if (!analytics) return [];
    return analytics.points
      .filter((p) => p.maxWorkingWeight !== null)
      .map((p) => ({
        id: p.sessionId,
        label: formatDateShort(p.date),
        value: p.maxWorkingWeight as number,
        secondaryValue: p.avgWorkingWeight ?? undefined,
        tooltipTitle: formatDateShort(p.date),
        tooltipDetail: `${formatKg(p.maxWorkingWeight)} top · ${p.workingSetsCount} working ${p.workingSetsCount === 1 ? 'set' : 'sets'}`,
      }));
  }, [analytics]);

  const repsChartPoints: ChartDataPoint[] = useMemo(() => {
    if (!analytics) return [];
    if (typeof selectedWeightForReps === 'number') {
      return getRepsProgressionAtWeight(analytics.points, selectedWeightForReps).map((pt) => ({
        id: pt.sessionId,
        label: formatDateShort(pt.date),
        value: pt.maxReps,
        tooltipTitle: formatDateShort(pt.date),
        tooltipDetail: `${pt.maxReps} max reps · ${pt.totalReps} total across ${pt.setsAtWeight} ${pt.setsAtWeight === 1 ? 'set' : 'sets'} at ${selectedWeightForReps} kg`,
      }));
    }
    return analytics.points
      .filter((p) => p.maxWorkingReps !== null)
      .map((p) => ({
        id: p.sessionId,
        label: formatDateShort(p.date),
        value: p.maxWorkingReps as number,
        tooltipTitle: formatDateShort(p.date),
        tooltipDetail: `${p.maxWorkingReps} max reps · ${p.totalWorkingReps} total reps`,
      }));
  }, [analytics, selectedWeightForReps]);

  const volumeChartPoints: ChartDataPoint[] = useMemo(() => {
    if (!analytics) return [];
    return analytics.points
      .filter((p) => p.workingVolumeKg > 0)
      .map((p) => ({
        id: p.sessionId,
        label: formatDateShort(p.date),
        value: p.workingVolumeKg,
        tooltipTitle: formatDateShort(p.date),
        tooltipDetail: `${p.workingVolumeKg.toLocaleString()} kg working${p.warmupVolumeKg > 0 ? ` (+${p.warmupVolumeKg.toLocaleString()} kg warm-up)` : ''}`,
      }));
  }, [analytics]);

  const est1RMChartPoints: ChartDataPoint[] = useMemo(() => {
    if (!analytics) return [];
    return analytics.points
      .filter((p) => p.bestEst1RM !== null)
      .map((p) => ({
        id: p.sessionId,
        label: formatDateShort(p.date),
        value: p.bestEst1RM as number,
        tooltipTitle: formatDateShort(p.date),
        tooltipDetail: `Est. 1RM ${formatKg(p.bestEst1RM)} (${p.routineName})`,
      }));
  }, [analytics]);

  if (sessions.length === 0 || loggedOptions.length === 0) {
    return (
      <div className="placeholder-panel analytics-empty-panel">
        <ChartNoAxesCombined size={30} />
        <h2>No completed exercise history yet</h2>
        <p>
          Complete a workout session with logged sets to unlock progression graphs, working volume trends,
          estimated 1RM tracking, and personal records.
        </p>
        {onStartWorkout && (
          <button type="button" className="primary-button" onClick={onStartWorkout}>
            <Dumbbell size={15} /> Go to Routines & start
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="analytics-stack">
      <div className="analytics-controls-card">
        <div className="filter-search-row">
          <div className="search-input-wrap">
            <Search size={14} />
            <input
              type="search"
              aria-label="Search logged exercises"
              placeholder="Search logged exercises…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <select
            aria-label="Filter by muscle group"
            value={muscleFilter}
            onChange={(e) => setMuscleFilter(e.target.value as MuscleGroup | 'All')}
          >
            <option value="All">All muscles</option>
            {MUSCLE_GROUPS.map((m) => (
              <option key={m} value={m}>{m}</option>
            ))}
          </select>
        </div>

        <label className="field-label analytics-select-label">
          Exercise
          <select
            aria-label="Select exercise for analytics"
            value={effectiveSelectedExerciseId}
            disabled={filteredOptions.length === 0}
            onChange={(e) => setSelectedExerciseId(e.target.value)}
          >
            {filteredOptions.length === 0 ? (
              <option value="">No matching exercises</option>
            ) : (
              filteredOptions.map((opt) => (
                <option key={opt.exerciseId} value={opt.exerciseId}>
                  {opt.name} ({opt.sessionCount} {opt.sessionCount === 1 ? 'session' : 'sessions'})
                </option>
              ))
            )}
          </select>
        </label>

        <div className="chip-row" role="group" aria-label="Date range filter">
          {RANGE_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              className={`filter-chip ${range === opt.id ? 'active' : ''}`}
              onClick={() => setRange(opt.id)}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="analytics-metric-tabs" role="tablist" aria-label="Analytics metric">
          <button type="button" role="tab" aria-selected={metric === 'weight'} className={metric === 'weight' ? 'active' : ''} onClick={() => setMetric('weight')}>
            <Dumbbell size={13} /> Weight
          </button>
          <button type="button" role="tab" aria-selected={metric === 'reps'} className={metric === 'reps' ? 'active' : ''} onClick={() => setMetric('reps')}>
            <Repeat size={13} /> Reps
          </button>
          <button type="button" role="tab" aria-selected={metric === 'volume'} className={metric === 'volume' ? 'active' : ''} onClick={() => setMetric('volume')}>
            <Layers size={13} /> Volume
          </button>
          <button type="button" role="tab" aria-selected={metric === '1rm'} className={metric === '1rm' ? 'active' : ''} onClick={() => setMetric('1rm')}>
            <Flame size={13} /> Est. 1RM
          </button>
          <button type="button" role="tab" aria-selected={metric === 'compare'} className={metric === 'compare' ? 'active' : ''} onClick={() => setMetric('compare')}>
            <ArrowLeftRight size={13} /> Compare
          </button>
        </div>
      </div>

      {filteredOptions.length === 0 && (
        <div className="empty-day">
          <div className="empty-symbol"><Search size={20} /></div>
          <strong>No logged exercises match your filter.</strong>
          <p>Try clearing your search query or choosing a different muscle group.</p>
          <button
            type="button"
            className="secondary-button"
            onClick={() => {
              setQuery('');
              setMuscleFilter('All');
            }}
          >
            Clear filters
          </button>
        </div>
      )}

      {analytics && analytics.hasOnlyWarmups && metric !== 'compare' && (
        <div className="analytics-notice">
          <Info size={14} />
          <span>Only warm-up sets were logged for this exercise in the selected range. Working-set metrics exclude warm-ups.</span>
        </div>
      )}

      {analytics && metric === 'weight' && (
        <>
          <div className="analytics-kpi-grid">
            <div className="analytics-kpi-card">
              <span>Latest weight</span>
              <strong>{formatKg(analytics.latestWeight)}</strong>
            </div>
            <div className="analytics-kpi-card">
              <span>Previous weight</span>
              <strong>{formatKg(analytics.previousWeight)}</strong>
            </div>
            <div className="analytics-kpi-card highlight">
              <span>Highest recorded</span>
              <strong>{formatKg(analytics.highestWeight)}</strong>
            </div>
          </div>

          <TrendChart
            title={`${analytics.exerciseName} — Working Weight`}
            unit="kg"
            points={weightChartPoints}
            secondaryLabel="Session avg"
            emptyMessage="No weighted working sets logged for this exercise in the selected date range."
          />
        </>
      )}

      {analytics && metric === 'reps' && (
        <>
          <div className="analytics-kpi-grid">
            <div className="analytics-kpi-card">
              <span>Latest max reps</span>
              <strong>{analytics.latestReps ?? '—'}</strong>
            </div>
            <div className="analytics-kpi-card">
              <span>Previous max reps</span>
              <strong>{analytics.previousReps ?? '—'}</strong>
            </div>
            <div className="analytics-kpi-card highlight">
              <span>Best reps</span>
              <strong>{analytics.highestReps ?? '—'}</strong>
            </div>
          </div>

          {analytics.availableWeights.length > 0 && (
            <div className="analytics-subfilter">
              <span>Reps at specific weight:</span>
              <div className="chip-row">
                <button
                  type="button"
                  className={`filter-chip ${selectedWeightForReps === 'all' ? 'active' : ''}`}
                  onClick={() =>
                    setWeightSelection({ exerciseId: analytics.exerciseId, choice: 'all' })
                  }
                >
                  All weights
                </button>
                {analytics.availableWeights.map((w) => (
                  <button
                    key={w}
                    type="button"
                    className={`filter-chip ${selectedWeightForReps === w ? 'active' : ''}`}
                    onClick={() =>
                      setWeightSelection({ exerciseId: analytics.exerciseId, choice: w })
                    }
                  >
                    {w} kg
                  </button>
                ))}
              </div>
            </div>
          )}

          <TrendChart
            title={typeof selectedWeightForReps === 'number' ? `Reps Progression at ${selectedWeightForReps} kg` : 'Working Rep Progression'}
            unit="reps"
            points={repsChartPoints}
            emptyMessage="No working set repetitions recorded in this date range."
          />
        </>
      )}

      {analytics && metric === 'volume' && (
        <>
          <div className="analytics-kpi-grid">
            <div className="analytics-kpi-card">
              <span>Latest session</span>
              <strong>{analytics.latestSessionVolumeKg > 0 ? `${analytics.latestSessionVolumeKg.toLocaleString()} kg` : '—'}</strong>
            </div>
            <div className="analytics-kpi-card">
              <span>Best session</span>
              <strong>{analytics.highestSessionVolumeKg > 0 ? `${analytics.highestSessionVolumeKg.toLocaleString()} kg` : '—'}</strong>
            </div>
            <div className="analytics-kpi-card highlight">
              <span>Total working vol</span>
              <strong>{analytics.totalWorkingVolumeKg > 0 ? `${analytics.totalWorkingVolumeKg.toLocaleString()} kg` : '—'}</strong>
            </div>
          </div>

          <TrendChart
            title={`${analytics.exerciseName} — Working Volume`}
            unit="kg"
            kind="bar"
            points={volumeChartPoints}
            emptyMessage="Volume requires completed working sets with weight and reps."
          />
        </>
      )}

      {analytics && metric === '1rm' && (
        <>
          <div className="analytics-kpi-grid">
            <div className="analytics-kpi-card">
              <span>Latest est. 1RM</span>
              <strong>{formatKg(analytics.latestEst1RM)}</strong>
            </div>
            <div className="analytics-kpi-card">
              <span>Previous est. 1RM</span>
              <strong>{formatKg(analytics.previousEst1RM)}</strong>
            </div>
            <div className="analytics-kpi-card highlight">
              <span>Peak est. 1RM</span>
              <strong>{formatKg(analytics.highestEst1RM)}</strong>
            </div>
          </div>

          <div className="analytics-notice">
            <Info size={14} />
            <span>
              Estimated 1RM uses Epley: weight × (1 + reps / 30) on weighted working sets between 1 and 12 reps.
            </span>
          </div>

          <TrendChart
            title={`${analytics.exerciseName} — Estimated 1RM`}
            unit="kg"
            points={est1RMChartPoints}
            emptyMessage="Log weighted working sets (1–12 reps) to calculate estimated 1RM."
          />
        </>
      )}

      {metric === 'compare' && comparison && (
        <div className="analytics-compare-card">
          <div className="compare-picker-row">
            <span className="eyebrow">COMPARE EXERCISES</span>
            <label className="field-label">
              Compare {comparison.exerciseA.exerciseName} against
              <select
                aria-label="Select second exercise to compare"
                value={compareExerciseId}
                onChange={(e) => setCompareExerciseId(e.target.value)}
              >
                {loggedOptions.map((opt) => (
                  <option key={opt.exerciseId} value={opt.exerciseId}>
                    {opt.name}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {!comparison.bothHaveWeightedSets && (
            <div className="analytics-notice">
              <Info size={14} />
              <span>
                Weight and estimated 1RM ratios are hidden because one or both exercises lack weighted working sets.
              </span>
            </div>
          )}

          <div className="compare-table">
            <div className="compare-row compare-head">
              <span>Metric</span>
              <span>{comparison.exerciseA.exerciseName}</span>
              <span>{comparison.exerciseB.exerciseName}</span>
            </div>
            <div className="compare-row">
              <span>Best weight</span>
              <strong>{formatKg(comparison.exerciseA.highestWeight)}</strong>
              <strong>{formatKg(comparison.exerciseB.highestWeight)}</strong>
            </div>
            <div className="compare-row">
              <span>Best est. 1RM</span>
              <strong>{formatKg(comparison.exerciseA.highestEst1RM)}</strong>
              <strong>{formatKg(comparison.exerciseB.highestEst1RM)}</strong>
            </div>
            <div className="compare-row">
              <span>Best reps</span>
              <strong>{comparison.exerciseA.highestReps ?? '—'}</strong>
              <strong>{comparison.exerciseB.highestReps ?? '—'}</strong>
            </div>
            <div className="compare-row">
              <span>Working volume</span>
              <strong>{comparison.exerciseA.totalWorkingVolumeKg.toLocaleString()} kg</strong>
              <strong>{comparison.exerciseB.totalWorkingVolumeKg.toLocaleString()} kg</strong>
            </div>
            <div className="compare-row">
              <span>Sessions</span>
              <strong>{comparison.exerciseA.points.length}</strong>
              <strong>{comparison.exerciseB.points.length}</strong>
            </div>
          </div>

          {comparison.bothHaveWeightedSets && comparison.ratioEst1RMAOverB !== null && (
            <p className="compare-ratio-note">
              Est. 1RM ratio: <strong>{comparison.ratioEst1RMAOverB}×</strong> · Total volume ratio:{' '}
              <strong>{comparison.ratioVolumeAOverB ?? '—'}×</strong>
            </p>
          )}
        </div>
      )}

      {analytics && (
        <section className="pr-section-card">
          <div className="section-heading tight-heading">
            <h2>Personal Records (PRs)</h2>
            <span className="muted small">All-time working sets</span>
          </div>

          <div className="pr-badges-grid">
            <div className="pr-badge-card">
              <Award size={15} className="accent" />
              <div>
                <span>Max Weight</span>
                <strong>{analytics.prs.maxWeight ? `${analytics.prs.maxWeight.value} kg` : '—'}</strong>
                <small>
                  {analytics.prs.maxWeight
                    ? `${analytics.prs.maxWeight.reps ? `${analytics.prs.maxWeight.reps} reps · ` : ''}${formatDateShort(analytics.prs.maxWeight.date)}`
                    : 'No weighted PR yet'}
                </small>
              </div>
            </div>

            <div className="pr-badge-card">
              <Flame size={15} className="accent" />
              <div>
                <span>Best Est. 1RM</span>
                <strong>{analytics.prs.bestEst1RM ? `${analytics.prs.bestEst1RM.value} kg` : '—'}</strong>
                <small>
                  {analytics.prs.bestEst1RM
                    ? `${analytics.prs.bestEst1RM.weight} kg × ${analytics.prs.bestEst1RM.reps} · ${formatDateShort(analytics.prs.bestEst1RM.date)}`
                    : '1–12 rep sets only'}
                </small>
              </div>
            </div>

            <div className="pr-badge-card">
              <Layers size={15} className="accent" />
              <div>
                <span>Best Volume</span>
                <strong>
                  {analytics.prs.bestSessionVolume
                    ? `${analytics.prs.bestSessionVolume.value.toLocaleString()} kg`
                    : '—'}
                </strong>
                <small>
                  {analytics.prs.bestSessionVolume
                    ? formatDateShort(analytics.prs.bestSessionVolume.date)
                    : 'No session volume'}
                </small>
              </div>
            </div>

            <div className="pr-badge-card">
              <Repeat size={15} className="accent" />
              <div>
                <span>Max Reps</span>
                <strong>{analytics.prs.maxWorkingReps ? `${analytics.prs.maxWorkingReps.value} reps` : '—'}</strong>
                <small>
                  {analytics.prs.maxWorkingReps
                    ? `${analytics.prs.maxWorkingReps.weight !== null ? `${analytics.prs.maxWorkingReps.weight} kg · ` : ''}${formatDateShort(analytics.prs.maxWorkingReps.date)}`
                    : 'No rep PR yet'}
                </small>
              </div>
            </div>
          </div>

          {analytics.points.length > 0 && (
            <div className="history-table-block">
              <span className="eyebrow">SESSION LOG ({analytics.points.length})</span>
              <div className="session-history-mini-list">
                {[...analytics.points].reverse().slice(0, 8).map((pt) => (
                  <div key={pt.sessionId} className="session-history-mini-row">
                    <div>
                      <strong>{formatDateShort(pt.date)} · {pt.routineName}</strong>
                      <span>
                        {pt.workingSetsCount} working{pt.warmupSetsCount > 0 ? ` + ${pt.warmupSetsCount} warm-up` : ''} sets
                      </span>
                    </div>
                    <div className="session-history-mini-metrics">
                      <strong>
                        {pt.maxWorkingWeight !== null ? `${pt.maxWorkingWeight} kg` : 'BW'} × {pt.maxWorkingReps ?? '—'}
                      </strong>
                      {pt.workingVolumeKg > 0 && <span>{pt.workingVolumeKg.toLocaleString()} kg vol</span>}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
