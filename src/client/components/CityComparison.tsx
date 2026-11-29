import { ArrowRightLeft, Globe2, Pin, PinOff } from 'lucide-react';
import { POLLUTANT_META } from '@shared/aqi';
import type { AirQualityReport, CityLocation } from '@shared/types';

interface CityComparisonProps {
  pinnedReports: AirQualityReport[];
  activeCityId: string;
  canPinCurrent: boolean;
  isLoadingPin: boolean;
  onPinCurrent: () => void;
  onUnpinCity: (cityId: string) => void;
  onSwitchCity: (location: CityLocation) => void;
}

/**
 * Side-by-side comparison of up to 4 pinned cities with AQI, category label,
 * dominant pollutant, and one-click city switching.
 */
export function CityComparison({
  pinnedReports,
  activeCityId,
  canPinCurrent,
  isLoadingPin,
  onPinCurrent,
  onUnpinCity,
  onSwitchCity,
}: CityComparisonProps) {
  return (
    <section className="card" aria-labelledby="comparison-heading">
      <div className="card-header">
        <div>
          <h2 id="comparison-heading" className="card-title">
            <Globe2 size={18} aria-hidden="true" />
            City Comparison ({pinnedReports.length}/4)
          </h2>
          <p className="card-subtitle">
            Pin up to 4 cities side-by-side to benchmark urban air quality.
          </p>
        </div>
        <button
          type="button"
          className="btn btn-chip"
          disabled={!canPinCurrent || isLoadingPin}
          onClick={onPinCurrent}
        >
          <Pin size={14} aria-hidden="true" />
          Pin Current City
        </button>
      </div>

      {pinnedReports.length === 0 ? (
        <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: '0.9rem' }}>
          No cities pinned yet. Use &ldquo;Pin Current City&rdquo; to start comparing.
        </p>
      ) : (
        <div className="comparison-grid">
          {pinnedReports.map((item) => {
            const isActive = item.location.id === activeCityId;
            const dominantFormula = POLLUTANT_META[item.dominantPollutant].formula;
            return (
              <article
                key={item.location.id}
                className={`comparison-card ${isActive ? 'comparison-card-active' : ''}`}
                aria-label={`${item.location.name} comparison card`}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.5rem' }}>
                  <div>
                    <h3 style={{ margin: 0, fontSize: '0.98rem' }}>{item.location.name}</h3>
                    <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                      {item.location.country}
                    </span>
                  </div>
                  <button
                    type="button"
                    className="btn btn-chip"
                    style={{ padding: '0.25rem 0.45rem' }}
                    aria-label={`Unpin ${item.location.name}`}
                    onClick={() => onUnpinCity(item.location.id)}
                  >
                    <PinOff size={13} aria-hidden="true" />
                  </button>
                </div>

                <div style={{ display: 'flex', alignItems: 'baseline', gap: '0.5rem' }}>
                  <span style={{ fontFamily: 'var(--font-mono)', fontSize: '1.5rem', fontWeight: 800 }}>
                    {Math.round(item.usAqi)}
                  </span>
                  <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>US AQI</span>
                </div>

                <span
                  className="badge"
                  style={{
                    backgroundColor: item.category.bgColor,
                    color: item.category.textColor,
                    borderColor: item.category.color,
                    alignSelf: 'flex-start',
                  }}
                >
                  {item.category.label}
                </span>

                <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                  Driver: <strong style={{ fontFamily: 'var(--font-mono)' }}>{dominantFormula}</strong>
                </div>

                <button
                  type="button"
                  className="btn"
                  style={{ marginTop: 'auto', width: '100%' }}
                  disabled={isActive}
                  onClick={() => onSwitchCity(item.location)}
                >
                  <ArrowRightLeft size={14} aria-hidden="true" />
                  {isActive ? 'Viewing Now' : 'Switch to City'}
                </button>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
