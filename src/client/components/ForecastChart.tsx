import { useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { Clock, Table2, TrendingUp } from 'lucide-react';
import type { HourlyForecastPoint, OutdoorWindow } from '@shared/types';

interface ForecastChartProps {
  hourlyForecast: HourlyForecastPoint[];
  bestOutdoorWindow: OutdoorWindow | null;
}

function formatHour(isoTime: string): string {
  const date = new Date(isoTime);
  if (Number.isNaN(date.getTime())) {
    return isoTime;
  }
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

/**
 * Accessible 24-hour AQI & PM2.5 trend chart with interactive keyboard/mouse point inspection,
 * Best 3-Hour Outdoor Window highlight band, and a toggleable accessible data table.
 */
export function ForecastChart({ hourlyForecast, bestOutdoorWindow }: ForecastChartProps) {
  const points = hourlyForecast.slice(0, 24);
  const [activeIndex, setActiveIndex] = useState<number>(0);
  const [showTable, setShowTable] = useState<boolean>(false);
  const pointRefs = useRef<Array<SVGCircleElement | null>>([]);

  if (points.length === 0) {
    return (
      <section className="card" aria-labelledby="forecast-heading">
        <h2 id="forecast-heading" className="card-title">
          <TrendingUp size={18} aria-hidden="true" />
          24-Hour Air Quality Forecast
        </h2>
        <p className="card-subtitle">No hourly forecast points available for this location.</p>
      </section>
    );
  }

  const width = 640;
  const height = 220;
  const padLeft = 42;
  const padRight = 18;
  const padTop = 20;
  const padBottom = 34;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const maxAqi = Math.max(100, ...points.map((p) => p.usAqi));
  const maxPm = Math.max(25, ...points.map((p) => p.pm2_5));

  const xFor = (idx: number) =>
    points.length === 1 ? padLeft + plotW / 2 : padLeft + (idx / (points.length - 1)) * plotW;
  const yAqiFor = (val: number) => padTop + plotH - (val / maxAqi) * plotH;
  const yPmFor = (val: number) => padTop + plotH - (val / maxPm) * plotH;

  const aqiPolyline = points.map((p, i) => `${xFor(i).toFixed(1)},${yAqiFor(p.usAqi).toFixed(1)}`).join(' ');
  const pmPolyline = points.map((p, i) => `${xFor(i).toFixed(1)},${yPmFor(p.pm2_5).toFixed(1)}`).join(' ');

  let bestBandStartX: number | null = null;
  let bestBandWidth = 0;
  if (bestOutdoorWindow) {
    const startIdx = points.findIndex((p) => p.time === bestOutdoorWindow.startTime);
    const endIdx = points.findIndex((p) => p.time === bestOutdoorWindow.endTime);
    if (startIdx >= 0 && endIdx >= startIdx) {
      bestBandStartX = xFor(startIdx);
      bestBandWidth = Math.max(16, xFor(endIdx) - xFor(startIdx));
    }
  }

  const safeIdx = Math.min(activeIndex, points.length - 1);
  const activePoint = points[safeIdx]!;

  const handlePointKeyDown = (event: KeyboardEvent<SVGCircleElement>, idx: number) => {
    let nextIdx: number | null = null;
    if (event.key === 'ArrowRight') {
      nextIdx = Math.min(points.length - 1, idx + 1);
    } else if (event.key === 'ArrowLeft') {
      nextIdx = Math.max(0, idx - 1);
    } else if (event.key === 'Home') {
      nextIdx = 0;
    } else if (event.key === 'End') {
      nextIdx = points.length - 1;
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      setActiveIndex(idx);
      return;
    }

    if (nextIdx !== null) {
      event.preventDefault();
      setActiveIndex(nextIdx);
      pointRefs.current[nextIdx]?.focus();
    }
  };

  return (
    <section className="card" aria-labelledby="forecast-heading">
      <div className="card-header">
        <div>
          <h2 id="forecast-heading" className="card-title">
            <TrendingUp size={18} aria-hidden="true" />
            24-Hour AQI &amp; PM2.5 Forecast
          </h2>
          <p className="card-subtitle">
            Hover or focus any data point to inspect hourly values.
          </p>
        </div>
        <button
          type="button"
          className="btn btn-chip"
          aria-expanded={showTable}
          aria-controls="forecast-data-table"
          onClick={() => setShowTable((prev) => !prev)}
        >
          <Table2 size={14} aria-hidden="true" />
          {showTable ? 'Hide Data Table' : 'Show Data Table'}
        </button>
      </div>

      {bestOutdoorWindow && (
        <div
          className="badge badge-good"
          style={{ marginBottom: '0.85rem', borderRadius: 'var(--radius-sm)', padding: '0.45rem 0.75rem' }}
        >
          <Clock size={15} aria-hidden="true" />
          <span>
            Best 3-Hour Outdoor Window: {formatHour(bestOutdoorWindow.startTime)} –{' '}
            {formatHour(bestOutdoorWindow.endTime)} (Avg AQI {bestOutdoorWindow.averageAqi} •{' '}
            {bestOutdoorWindow.qualityLabel})
          </span>
        </div>
      )}

      <div className="chart-wrapper">
        <svg
          className="chart-svg"
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label={`24-hour forecast chart showing US AQI ranging from ${Math.min(...points.map((p) => p.usAqi))} to ${Math.max(...points.map((p) => p.usAqi))}, and PM2.5 concentrations.`}
        >
          {/* Best 3-hour window highlight band */}
          {bestBandStartX !== null && (
            <rect
              x={bestBandStartX}
              y={padTop}
              width={bestBandWidth}
              height={plotH}
              fill="var(--accent-primary)"
              opacity="0.14"
              rx="4"
            />
          )}

          {/* Horizontal grid lines */}
          {[0, 0.5, 1].map((frac) => {
            const y = padTop + plotH * (1 - frac);
            const labelVal = Math.round(maxAqi * frac);
            return (
              <g key={frac}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={width - padRight}
                  y2={y}
                  stroke="var(--border-subtle)"
                  strokeDasharray="4 4"
                />
                <text
                  x={padLeft - 8}
                  y={y + 4}
                  textAnchor="end"
                  fontSize="11"
                  fill="var(--text-muted)"
                  fontFamily="var(--font-mono)"
                >
                  {labelVal}
                </text>
              </g>
            );
          })}

          {/* PM2.5 dashed secondary line */}
          <polyline
            fill="none"
            stroke="var(--accent-secondary)"
            strokeWidth="2"
            strokeDasharray="5 4"
            points={pmPolyline}
          />

          {/* US AQI primary line */}
          <polyline
            fill="none"
            stroke="var(--accent-primary)"
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
            points={aqiPolyline}
          />

          {/* Interactive data points */}
          {points.map((pt, idx) => {
            const cx = xFor(idx);
            const cy = yAqiFor(pt.usAqi);
            const isSelected = idx === safeIdx;
            return (
              <g key={pt.time}>
                <circle
                  ref={(el) => {
                    pointRefs.current[idx] = el;
                  }}
                  cx={cx}
                  cy={cy}
                  r={isSelected ? 6 : 4}
                  fill={isSelected ? 'var(--accent-primary)' : 'var(--bg-surface)'}
                  stroke="var(--accent-primary)"
                  strokeWidth="2.5"
                  tabIndex={0}
                  role="button"
                  aria-label={`${formatHour(pt.time)}: US AQI ${Math.round(pt.usAqi)}, PM2.5 ${pt.pm2_5.toFixed(1)} micrograms per cubic meter`}
                  onMouseEnter={() => setActiveIndex(idx)}
                  onFocus={() => setActiveIndex(idx)}
                  onClick={() => setActiveIndex(idx)}
                  onKeyDown={(e) => handlePointKeyDown(e, idx)}
                  style={{ cursor: 'pointer' }}
                />
                {idx % 4 === 0 && (
                  <text
                    x={cx}
                    y={height - 8}
                    textAnchor="middle"
                    fontSize="11"
                    fill="var(--text-muted)"
                    fontFamily="var(--font-mono)"
                  >
                    {formatHour(pt.time)}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>

      <div className="chart-tooltip" aria-live="polite">
        <span>
          <strong>Selected Hour:</strong> {formatHour(activePoint.time)}
        </span>
        <span>
          <strong>US AQI:</strong>{' '}
          <span style={{ fontFamily: 'var(--font-mono)' }}>{Math.round(activePoint.usAqi)}</span>
        </span>
        <span>
          <strong>PM2.5:</strong>{' '}
          <span style={{ fontFamily: 'var(--font-mono)' }}>{activePoint.pm2_5.toFixed(1)} µg/m³</span>
        </span>
        <span>
          <strong>NO₂:</strong>{' '}
          <span style={{ fontFamily: 'var(--font-mono)' }}>{activePoint.no2.toFixed(1)} µg/m³</span>
        </span>
        <span>
          <strong>O₃:</strong>{' '}
          <span style={{ fontFamily: 'var(--font-mono)' }}>{activePoint.o3.toFixed(1)} µg/m³</span>
        </span>
      </div>

      {showTable && (
        <div style={{ overflowX: 'auto' }} id="forecast-data-table">
          <table className="data-table">
            <caption className="sr-only">24-Hour Air Quality Forecast Data Table</caption>
            <thead>
              <tr>
                <th scope="col">Time</th>
                <th scope="col">US AQI</th>
                <th scope="col">PM2.5 (µg/m³)</th>
                <th scope="col">PM10 (µg/m³)</th>
                <th scope="col">NO₂ (µg/m³)</th>
                <th scope="col">O₃ (µg/m³)</th>
              </tr>
            </thead>
            <tbody>
              {points.map((pt) => (
                <tr key={pt.time}>
                  <td>{formatHour(pt.time)}</td>
                  <td>{Math.round(pt.usAqi)}</td>
                  <td>{pt.pm2_5.toFixed(1)}</td>
                  <td>{pt.pm10.toFixed(1)}</td>
                  <td>{pt.no2.toFixed(1)}</td>
                  <td>{pt.o3.toFixed(1)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
