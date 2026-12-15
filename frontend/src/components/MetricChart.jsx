import React, { useId } from 'react';

/**
 * Lightweight responsive SVG area/line chart for CPU, memory, and throughput time-series.
 */
export function TimeSeriesChart({ title, subtitle, series, data, unit = '' }) {
  const chartId = useId().replace(/:/g, '');
  const width = 520;
  const height = 186;
  const padX = 38;
  const padY = 20;
  const plotW = width - padX * 2;
  const plotH = height - padY * 2;

  if (!data || data.length === 0) {
    return (
      <div className="chart-box">
        <div className="section-header" style={{ marginBottom: 8 }}>
          <div>
            <h3 className="section-title">{title}</h3>
            {subtitle && <p className="section-subtitle">{subtitle}</p>}
          </div>
          <span className="badge badge-neutral">No Samples</span>
        </div>
        <div style={{ padding: '36px 12px', textAlign: 'center', color: '#9fb0c9', fontSize: 13 }}>
          No Prometheus time-series samples available yet. Start Prometheus in Minikube and
          port-forward <span className="mono">:9090</span> to populate live metrics.
        </div>
      </div>
    );
  }

  const allValues = series.flatMap((s) => data.map((point) => Number(point[s.key] || 0)));
  const maxVal = Math.max(...allValues, 1);
  const latestPoint = data[data.length - 1];

  const getPoints = (key) =>
    data.map((point, index) => {
      const x = padX + (data.length <= 1 ? 0 : (index / (data.length - 1)) * plotW);
      const y = padY + plotH - (Number(point[key] || 0) / maxVal) * plotH;
      return { x, y, val: Number(point[key] || 0) };
    });

  const buildLinePath = (pts) =>
    pts.map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');

  const buildAreaPath = (pts) => {
    if (pts.length === 0) return '';
    const line = buildLinePath(pts);
    const last = pts[pts.length - 1];
    const first = pts[0];
    const baseY = (padY + plotH).toFixed(1);
    return `${line} L ${last.x.toFixed(1)} ${baseY} L ${first.x.toFixed(1)} ${baseY} Z`;
  };

  return (
    <div className="chart-box">
      <div className="section-header" style={{ marginBottom: 8 }}>
        <div>
          <h3 className="section-title">{title}</h3>
          {subtitle && <p className="section-subtitle">{subtitle}</p>}
        </div>
        <div className="filter-row">
          {series[0] && (
            <span className="badge badge-info">
              Latest: {Number(latestPoint?.[series[0].key] || 0).toFixed(1)} {unit}
            </span>
          )}
          <span className="badge badge-neutral">
            Peak: {maxVal.toFixed(1)} {unit}
          </span>
        </div>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        width="100%"
        height="186"
        role="img"
        aria-label={title}
      >
        <defs>
          {series.map((s) => (
            <linearGradient key={s.key} id={`${chartId}-${s.key}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={s.color} stopOpacity="0.28" />
              <stop offset="100%" stopColor={s.color} stopOpacity="0.02" />
            </linearGradient>
          ))}
        </defs>

        {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
          const y = padY + plotH - ratio * plotH;
          return (
            <g key={ratio}>
              <line
                x1={padX}
                y1={y}
                x2={width - padX}
                y2={y}
                stroke="#22314a"
                strokeDasharray="3 3"
              />
              <text x={4} y={y + 4} fill="#70829d" fontSize="10">
                {(maxVal * ratio).toFixed(0)}
              </text>
            </g>
          );
        })}

        {series.map((s) => {
          const pts = getPoints(s.key);
          return (
            <g key={s.key}>
              <path d={buildAreaPath(pts)} fill={`url(#${chartId}-${s.key})`} />
              <path
                d={buildLinePath(pts)}
                fill="none"
                stroke={s.color}
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              {pts.map((p, idx) => (
                <circle
                  key={`${s.key}-${idx}`}
                  cx={p.x}
                  cy={p.y}
                  r="3"
                  fill={s.color}
                  stroke="#101827"
                  strokeWidth="1.5"
                />
              ))}
            </g>
          );
        })}

        {data.map((point, index) => {
          const x = padX + (data.length <= 1 ? 0 : (index / (data.length - 1)) * plotW);
          return (
            <text
              key={`${point.label}-${index}`}
              x={x}
              y={height - 4}
              textAnchor="middle"
              fill="#70829d"
              fontSize="10"
            >
              {point.label}
            </text>
          );
        })}
      </svg>

      <div className="chart-legend">
        {series.map((s) => (
          <span className="legend-item" key={s.key}>
            <span className="legend-swatch" style={{ backgroundColor: s.color }} />
            {s.label}
          </span>
        ))}
      </div>
    </div>
  );
}

/**
 * Simple horizontal bar chart for per-NF CPU or Memory comparison.
 */
export function BarComparisonChart({ title, items, valueKey, maxValue, unit, color = '#3b82f6' }) {
  return (
    <div className="chart-box">
      <div className="section-header" style={{ marginBottom: 10 }}>
        <h3 className="section-title">{title}</h3>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {items.map((item) => {
          const val = Number(item[valueKey] || 0);
          const max = maxValue || Math.max(...items.map((i) => Number(i[valueKey] || 0)), 1);
          const pct = Math.min(100, Math.round((val / max) * 100));
          return (
            <div key={item.id}>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  fontSize: 12,
                  marginBottom: 4,
                }}
              >
                <span>{item.name}</span>
                <span className="mono">
                  {val} {unit}
                </span>
              </div>
              <div
                style={{
                  height: 8,
                  borderRadius: 999,
                  background: '#0b111b',
                  overflow: 'hidden',
                }}
              >
                <div
                  style={{
                    width: `${pct}%`,
                    height: '100%',
                    background: item.status === 'Running' ? color : '#ef4444',
                    borderRadius: 999,
                  }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
