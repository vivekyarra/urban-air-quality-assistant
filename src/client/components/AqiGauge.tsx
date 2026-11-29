import {
  AlertTriangle,
  CheckCircle2,
  Flame,
  Info,
  Radio,
  ShieldAlert,
  Skull,
  Sun,
} from 'lucide-react';
import { POLLUTANT_META } from '@shared/aqi';
import type { AirQualityReport, AqiCategoryInfo } from '@shared/types';

interface AqiGaugeProps {
  report: AirQualityReport;
}

function CategoryIcon({ iconName }: { iconName: AqiCategoryInfo['iconName'] }) {
  const props = { size: 16, 'aria-hidden': true as const };
  switch (iconName) {
    case 'check-circle':
      return <CheckCircle2 {...props} />;
    case 'info':
      return <Info {...props} />;
    case 'alert-triangle':
      return <AlertTriangle {...props} />;
    case 'shield-alert':
      return <ShieldAlert {...props} />;
    case 'flame':
      return <Flame {...props} />;
    case 'skull':
      return <Skull {...props} />;
  }
}

/**
 * Accessible semicircular SVG gauge displaying US AQI, European AQI, category badge,
 * dominant pollutant, UV index, and live/baseline data source indicator.
 */
export function AqiGauge({ report }: AqiGaugeProps) {
  const clampedAqi = Math.min(350, Math.max(0, Math.round(report.usAqi)));
  const ratio = clampedAqi / 350;

  // Semicircle arc geometry (radius = 100, center = 140, 125)
  const radius = 100;
  const cx = 140;
  const cy = 125;
  const circumference = Math.PI * radius;
  const dashOffset = circumference * (1 - ratio);

  const dominantMeta = POLLUTANT_META[report.dominantPollutant];
  const sourceLabel = report.source === 'open-meteo' ? 'Live Open-Meteo' : 'Baseline';
  const updatedTime = new Date(report.timestamp).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });

  return (
    <section className="card" aria-labelledby="aqi-gauge-heading">
      <div className="card-header">
        <div>
          <h2 id="aqi-gauge-heading" className="card-title">
            Current Air Quality
          </h2>
          <p className="card-subtitle">
            {report.location.name}
            {report.location.admin1 ? `, ${report.location.admin1}` : ''} • {report.location.country}{' '}
            • Updated {updatedTime}
          </p>
        </div>
        <span
          className={`badge ${report.source === 'open-meteo' ? 'badge-good' : 'badge-warn'}`}
          title={report.cached ? 'Served from short-lived cache' : 'Fresh reading'}
        >
          <Radio size={14} aria-hidden="true" />
          {sourceLabel}
        </span>
      </div>

      <div className="gauge-layout">
        <svg
          className="gauge-svg"
          viewBox="0 0 280 165"
          role="img"
          aria-label={`US Air Quality Index is ${Math.round(report.usAqi)}, rated ${report.category.label}. ${report.category.description}`}
        >
          {/* Background track arc */}
          <path
            d={`M ${cx - radius} ${cy} A ${radius} ${radius} 0 0 1 ${cx + radius} ${cy}`}
            fill="none"
            stroke="var(--bg-muted)"
            strokeWidth="20"
            strokeLinecap="round"
          />
          {/* Active value arc */}
          <path
            d={`M ${cx - radius} ${cy} A ${radius} ${radius} 0 0 1 ${cx + radius} ${cy}`}
            fill="none"
            stroke={report.category.color}
            strokeWidth="20"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
          />
          <text x={cx} y={cy - 22} textAnchor="middle" className="gauge-value-text">
            {Math.round(report.usAqi)}
          </text>
          <text x={cx} y={cy + 4} textAnchor="middle" className="gauge-label-text">
            US EPA AQI
          </text>
          <text x={cx - radius} y={cy + 26} textAnchor="middle" className="gauge-label-text">
            0
          </text>
          <text x={cx + radius} y={cy + 26} textAnchor="middle" className="gauge-label-text">
            350+
          </text>
        </svg>

        <div
          className="badge"
          style={{
            backgroundColor: report.category.bgColor,
            color: report.category.textColor,
            borderColor: report.category.color,
            padding: '0.4rem 0.9rem',
            fontSize: '0.9rem',
          }}
        >
          <CategoryIcon iconName={report.category.iconName} />
          <span>
            {report.category.label} ({report.category.range})
          </span>
        </div>

        <p style={{ margin: 0, textAlign: 'center', color: 'var(--text-secondary)', fontSize: '0.92rem' }}>
          {report.category.description}
        </p>

        <div className="aqi-metrics-row">
          <div className="metric-box">
            <span className="metric-box-label">European AQI</span>
            <span className="metric-box-value">{Math.round(report.europeanAqi)}</span>
          </div>
          <div className="metric-box">
            <span className="metric-box-label">Primary Driver</span>
            <span className="metric-box-value">{dominantMeta.formula}</span>
          </div>
          <div className="metric-box">
            <span className="metric-box-label">
              <Sun size={12} aria-hidden="true" style={{ verticalAlign: 'middle', marginRight: 4 }} />
              UV Index
            </span>
            <span className="metric-box-value">{report.uvIndex.toFixed(1)}</span>
          </div>
        </div>
      </div>
    </section>
  );
}
