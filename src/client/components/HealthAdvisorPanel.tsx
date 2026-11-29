import { useRef } from 'react';
import type { KeyboardEvent } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  HeartPulse,
  Info,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import type { HealthAdvisory, RiskProfile } from '@shared/types';

interface HealthAdvisorPanelProps {
  advisories: HealthAdvisory[];
  selectedProfile: RiskProfile;
  onSelectProfile: (profile: RiskProfile) => void;
}

const PROFILE_LABELS: Record<RiskProfile, string> = {
  general: 'General Public',
  sensitive_respiratory: 'Asthma & Respiratory',
  children_elderly: 'Children & Elderly',
  outdoor_athlete: 'Outdoor Athletes',
  daily_commuter: 'Daily Commuters',
};

function getRiskBadge(riskLevel: HealthAdvisory['riskLevel']) {
  switch (riskLevel) {
    case 'Low':
      return { className: 'badge-good', Icon: CheckCircle2 };
    case 'Moderate':
      return { className: 'badge-warn', Icon: Info };
    case 'Elevated':
      return { className: 'badge-warn', Icon: AlertTriangle };
    case 'High':
    case 'Severe':
      return { className: 'badge-danger', Icon: ShieldAlert };
  }
}

/**
 * Interactive risk-profile selector (accessible tablist) displaying tailored
 * health risk level, mask recommendation, and actionable guidance.
 */
export function HealthAdvisorPanel({
  advisories,
  selectedProfile,
  onSelectProfile,
}: HealthAdvisorPanelProps) {
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const activeAdvisory =
    advisories.find((a) => a.profile === selectedProfile) ?? advisories[0];

  const handleTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>, currentIndex: number) => {
    if (advisories.length === 0) return;
    let nextIndex = currentIndex;
    if (event.key === 'ArrowRight') {
      nextIndex = (currentIndex + 1) % advisories.length;
    } else if (event.key === 'ArrowLeft') {
      nextIndex = (currentIndex - 1 + advisories.length) % advisories.length;
    } else if (event.key === 'Home') {
      nextIndex = 0;
    } else if (event.key === 'End') {
      nextIndex = advisories.length - 1;
    } else {
      return;
    }

    event.preventDefault();
    const nextAdvisory = advisories[nextIndex];
    if (nextAdvisory) {
      onSelectProfile(nextAdvisory.profile);
      tabRefs.current[nextIndex]?.focus();
    }
  };

  if (!activeAdvisory) {
    return null;
  }

  const riskMeta = getRiskBadge(activeAdvisory.riskLevel);
  const RiskIcon = riskMeta.Icon;

  return (
    <section className="card" aria-labelledby="health-advisor-heading">
      <div className="card-header">
        <div>
          <h2 id="health-advisor-heading" className="card-title">
            <HeartPulse size={18} aria-hidden="true" />
            Personalized Health Advisor
          </h2>
          <p className="card-subtitle">
            Select your urban risk profile for tailored exposure and mask guidance.
          </p>
        </div>
      </div>

      <div className="tablist" role="tablist" aria-label="Population risk profiles">
        {advisories.map((advisory, index) => {
          const isSelected = advisory.profile === activeAdvisory.profile;
          return (
            <button
              key={advisory.profile}
              ref={(el) => {
                tabRefs.current[index] = el;
              }}
              type="button"
              role="tab"
              id={`tab-${advisory.profile}`}
              aria-selected={isSelected}
              aria-controls={`panel-${advisory.profile}`}
              tabIndex={isSelected ? 0 : -1}
              className="tab-btn"
              onClick={() => onSelectProfile(advisory.profile)}
              onKeyDown={(e) => handleTabKeyDown(e, index)}
            >
              {PROFILE_LABELS[advisory.profile]}
            </button>
          );
        })}
      </div>

      <div
        role="tabpanel"
        id={`panel-${activeAdvisory.profile}`}
        aria-labelledby={`tab-${activeAdvisory.profile}`}
        tabIndex={0}
        className="advisor-box"
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', flexWrap: 'wrap' }}>
          <h3 style={{ margin: 0, fontSize: '1rem' }}>{activeAdvisory.title}</h3>
          <span className={`badge ${riskMeta.className}`}>
            <RiskIcon size={14} aria-hidden="true" />
            {activeAdvisory.riskLevel} Risk
          </span>
        </div>

        <p style={{ margin: 0, fontSize: '0.92rem', color: 'var(--text-secondary)' }}>
          {activeAdvisory.summary}
        </p>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
            padding: '0.55rem 0.75rem',
            borderRadius: 'var(--radius-sm)',
            backgroundColor: 'var(--bg-surface)',
            border: '1px solid var(--border-subtle)',
            fontSize: '0.86rem',
          }}
        >
          <ShieldCheck size={16} aria-hidden="true" style={{ flexShrink: 0, color: 'var(--accent-primary)' }} />
          <span>
            <strong>Mask Guidance:</strong> {activeAdvisory.maskRecommendation}
          </span>
        </div>

        <div>
          <strong style={{ fontSize: '0.86rem', display: 'block', marginBottom: '0.35rem' }}>
            Recommended Actions:
          </strong>
          <ul className="action-list">
            {activeAdvisory.actions.map((action) => (
              <li key={action} style={{ fontSize: '0.88rem', color: 'var(--text-secondary)' }}>
                {action}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
