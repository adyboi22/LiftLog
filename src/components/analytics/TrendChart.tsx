import { useId, useMemo, useState } from 'react';

export interface ChartDataPoint {
  id: string;
  label: string;
  value: number;
  secondaryValue?: number;
  tooltipTitle: string;
  tooltipDetail: string;
}

interface TrendChartProps {
  title: string;
  unit: string;
  points: ChartDataPoint[];
  kind?: 'line' | 'bar';
  secondaryLabel?: string;
  emptyMessage?: string;
}

export default function TrendChart({
  title,
  unit,
  points,
  kind = 'line',
  secondaryLabel,
  emptyMessage = 'No data recorded for this filter yet.',
}: TrendChartProps) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const gradientId = useId().replace(/:/g, '');

  const selectedPoint = useMemo(() => {
    if (points.length === 0) return null;
    return points.find((p) => p.id === selectedId) ?? points[points.length - 1];
  }, [points, selectedId]);

  if (points.length === 0) {
    return (
      <div className="analytics-chart-card">
        <div className="chart-header">
          <h3>{title}</h3>
        </div>
        <div className="chart-empty-inline">{emptyMessage}</div>
      </div>
    );
  }

  const width = 360;
  const height = 166;
  const padLeft = 42;
  const padRight = 14;
  const padTop = 16;
  const padBottom = 26;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const allValues = points.flatMap((p) =>
    p.secondaryValue !== undefined ? [p.value, p.secondaryValue] : [p.value],
  );
  const rawMin = Math.min(...allValues);
  const rawMax = Math.max(...allValues);

  const minVal = kind === 'bar'
    ? 0
    : rawMin === rawMax
      ? Math.max(0, rawMin * 0.8)
      : Math.max(0, rawMin - (rawMax - rawMin) * 0.15);
  const maxVal = rawMax === minVal ? Math.max(10, rawMax * 1.2) : rawMax + (rawMax - minVal) * 0.12;
  const span = Math.max(1e-6, maxVal - minVal);

  const getX = (index: number) => {
    if (points.length === 1) return padLeft + plotW / 2;
    return padLeft + (index / (points.length - 1)) * plotW;
  };
  const getY = (val: number) => padTop + plotH - ((val - minVal) / span) * plotH;

  const formatTick = (val: number) => {
    if (val >= 1000) return `${(val / 1000).toFixed(1)}k`;
    return Number.isInteger(val) ? String(val) : val.toFixed(1);
  };

  const gridValues = [minVal, minVal + span * 0.5, maxVal];
  const barWidth = Math.max(10, Math.min(28, (plotW / Math.max(points.length, 1)) * 0.56));

  const primaryPath = points
    .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${getX(idx).toFixed(1)} ${getY(p.value).toFixed(1)}`)
    .join(' ');
  const areaPath = points.length > 1
    ? `${primaryPath} L ${getX(points.length - 1).toFixed(1)} ${(padTop + plotH).toFixed(1)} L ${getX(0).toFixed(1)} ${(padTop + plotH).toFixed(1)} Z`
    : '';

  const hasSecondary = points.some((p) => p.secondaryValue !== undefined);
  const secondaryPath = hasSecondary
    ? points
      .filter((p) => p.secondaryValue !== undefined)
      .map((p, idx) => {
        const origIdx = points.indexOf(p);
        return `${idx === 0 ? 'M' : 'L'} ${getX(origIdx).toFixed(1)} ${getY(p.secondaryValue as number).toFixed(1)}`;
      })
      .join(' ')
    : '';

  const labelStep = points.length <= 5 ? 1 : Math.ceil(points.length / 4);

  return (
    <div className="analytics-chart-card">
      <div className="chart-header">
        <div>
          <h3>{title}</h3>
          {points.length === 1 && (
            <span className="chart-hint">Single session logged — log another to view trend</span>
          )}
        </div>
        {selectedPoint && (
          <div className="chart-selected-badge" aria-live="polite">
            <strong>
              {selectedPoint.value.toLocaleString()} {unit}
            </strong>
            <span>{selectedPoint.tooltipTitle}</span>
          </div>
        )}
      </div>

      <div className="chart-svg-wrap">
        <svg viewBox={`0 0 ${width} ${height}`} className="trend-svg" role="img" aria-label={title}>
          <defs>
            <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#b8ed62" stopOpacity="0.28" />
              <stop offset="100%" stopColor="#b8ed62" stopOpacity="0" />
            </linearGradient>
          </defs>

          {gridValues.map((gv, i) => {
            const y = getY(gv);
            return (
              <g key={i}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={width - padRight}
                  y2={y}
                  stroke="#272d23"
                  strokeDasharray="3 3"
                  strokeWidth="1"
                />
                <text x={padLeft - 6} y={y + 3} textAnchor="end" className="chart-axis-text">
                  {formatTick(gv)}
                </text>
              </g>
            );
          })}

          {kind === 'line' && areaPath && (
            <path d={areaPath} fill={`url(#${gradientId})`} />
          )}

          {kind === 'line' && points.length > 1 && (
            <path
              d={primaryPath}
              fill="none"
              stroke="#b8ed62"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}

          {kind === 'line' && hasSecondary && secondaryPath && (
            <path
              d={secondaryPath}
              fill="none"
              stroke="#7cc9f2"
              strokeWidth="2"
              strokeDasharray="4 3"
              strokeLinecap="round"
            />
          )}

          {points.map((pt, idx) => {
            const cx = kind === 'bar' && points.length > 1
              ? padLeft + ((idx + 0.5) / points.length) * plotW
              : getX(idx);
            const cy = getY(pt.value);
            const isSelected = selectedPoint?.id === pt.id;
            const showXLabel = idx === 0 || idx === points.length - 1 || idx % labelStep === 0;

            return (
              <g
                key={pt.id}
                className="chart-point-group"
                onClick={() => setSelectedId(pt.id)}
                onMouseEnter={() => setSelectedId(pt.id)}
              >
                {kind === 'bar' ? (
                  <rect
                    x={cx - barWidth / 2}
                    y={cy}
                    width={barWidth}
                    height={Math.max(2, padTop + plotH - cy)}
                    rx="4"
                    fill={isSelected ? '#d4fa92' : '#9ed44b'}
                  />
                ) : (
                  <>
                    <circle cx={cx} cy={cy} r={isSelected ? 5.5 : 3.8} fill={isSelected ? '#e8ffba' : '#b8ed62'} />
                    {pt.secondaryValue !== undefined && (
                      <circle
                        cx={cx}
                        cy={getY(pt.secondaryValue)}
                        r={3.2}
                        fill="#7cc9f2"
                      />
                    )}
                    <circle cx={cx} cy={cy} r={14} fill="transparent" />
                  </>
                )}

                {showXLabel && (
                  <text x={cx} y={height - 6} textAnchor="middle" className="chart-axis-text">
                    {pt.label}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>

      {selectedPoint && (
        <div className="chart-detail-footer">
          <span>{selectedPoint.tooltipTitle}: {selectedPoint.tooltipDetail}</span>
          {secondaryLabel && selectedPoint.secondaryValue !== undefined && (
            <span className="chart-secondary-legend">
              {secondaryLabel}: {selectedPoint.secondaryValue} {unit}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
