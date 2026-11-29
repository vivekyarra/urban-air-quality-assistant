import { AlertTriangle, CheckCircle2, Flame, Microscope } from 'lucide-react';
import type { PollutantReading } from '@shared/types';

interface PollutantGridProps {
  pollutants: PollutantReading[];
}

function getStatusMeta(status: PollutantReading['status']) {
  switch (status) {
    case 'within_limit':
      return {
        label: 'Within Limit',
        badgeClass: 'badge-good',
        barColor: 'var(--status-good-border)',
        Icon: CheckCircle2,
      };
    case 'elevated':
      return {
        label: 'Elevated',
        badgeClass: 'badge-warn',
        barColor: 'var(--status-warn-border)',
        Icon: AlertTriangle,
      };
    case 'high':
      return {
        label: 'High',
        badgeClass: 'badge-danger',
        barColor: 'var(--status-danger-border)',
        Icon: Flame,
      };
  }
}

/**
 * Displays cards for all 6 urban pollutants normalized against WHO 2021 24-hour guidelines,
 * with accessible progress bars, status badges (icon + text), and health notes.
 */
export function PollutantGrid({ pollutants }: PollutantGridProps) {
  return (
    <section className="card span-full" aria-labelledby="pollutants-heading">
      <div className="card-header">
        <div>
          <h2 id="pollutants-heading" className="card-title">
            <Microscope size={18} aria-hidden="true" />
            Pollutant Breakdown vs. WHO 2021 Guidelines
          </h2>
          <p className="card-subtitle">
            All 6 key urban pollutants measured against World Health Organization 24-hour reference thresholds.
          </p>
        </div>
      </div>

      <div className="pollutant-grid">
        {pollutants.map((item) => {
          const meta = getStatusMeta(item.status);
          const StatusIcon = meta.Icon;
          const clampedPercent = Math.min(200, Math.max(0, item.percentOfWhoLimit));
          const visualWidth = Math.min(100, Math.round((clampedPercent / 200) * 100));

          return (
            <article key={item.key} className="pollutant-card" aria-label={`${item.name} (${item.formula})`}>
              <div className="pollutant-top">
                <div>
                  <span className="pollutant-formula">{item.formula}</span>
                  <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>{item.name}</div>
                </div>
                <span className={`badge ${meta.badgeClass}`}>
                  <StatusIcon size={13} aria-hidden="true" />
                  {meta.label}
                </span>
              </div>

              <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: '0.5rem' }}>
                <span className="pollutant-value">
                  {item.value.toFixed(1)}{' '}
                  <span style={{ fontSize: '0.8rem', fontWeight: 500, color: 'var(--text-muted)' }}>
                    {item.unit}
                  </span>
                </span>
                <span style={{ fontSize: '0.78rem', fontFamily: 'var(--font-mono)', color: 'var(--text-muted)' }}>
                  WHO: {item.whoGuideline24h} {item.unit} ({item.percentOfWhoLimit}%)
                </span>
              </div>

              <div
                className="progress-track"
                role="progressbar"
                aria-label={`${item.formula} percentage of WHO 2021 guideline`}
                aria-valuenow={clampedPercent}
                aria-valuemin={0}
                aria-valuemax={200}
                aria-valuetext={`${item.percentOfWhoLimit}% of WHO 2021 guideline (${meta.label})`}
              >
                <div
                  className="progress-fill"
                  style={{
                    width: `${visualWidth}%`,
                    backgroundColor: meta.barColor,
                  }}
                />
              </div>

              <p style={{ margin: 0, fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                {item.healthNote}
              </p>
            </article>
          );
        })}
      </div>
    </section>
  );
}
