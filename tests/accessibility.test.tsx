import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { AqiGauge } from '../src/client/components/AqiGauge';
import { ForecastChart } from '../src/client/components/ForecastChart';
import { HealthAdvisorPanel } from '../src/client/components/HealthAdvisorPanel';
import { PollutantGrid } from '../src/client/components/PollutantGrid';
import { buildPollutantReadings, classifyUsAqi, generateHealthAdvisories } from '../src/shared/aqi';
import type { AirQualityReport, HourlyForecastPoint, OutdoorWindow } from '../src/shared/types';

function createMockReport(): AirQualityReport {
  const pollutants = buildPollutantReadings({
    pm2_5: 18.5,
    pm10: 36,
    no2: 32,
    o3: 64,
    so2: 12,
    co: 600,
  });

  const hourlyForecast: HourlyForecastPoint[] = [
    { time: '2026-11-29T08:00:00Z', usAqi: 62, pm2_5: 17.5, pm10: 32, no2: 28, o3: 48 },
    { time: '2026-11-29T09:00:00Z', usAqi: 74, pm2_5: 22.1, pm10: 38, no2: 34, o3: 55 },
    { time: '2026-11-29T10:00:00Z', usAqi: 54, pm2_5: 14.2, pm10: 29, no2: 24, o3: 60 },
    { time: '2026-11-29T11:00:00Z', usAqi: 48, pm2_5: 11.8, pm10: 25, no2: 20, o3: 66 },
  ];

  const bestOutdoorWindow: OutdoorWindow = {
    startTime: '2026-11-29T09:00:00Z',
    endTime: '2026-11-29T11:00:00Z',
    averageAqi: 59,
    qualityLabel: 'Moderate',
  };

  return {
    location: {
      id: 'london-gb',
      name: 'London',
      country: 'United Kingdom',
      admin1: 'England',
      latitude: 51.5074,
      longitude: -0.1278,
    },
    timestamp: '2026-11-29T08:00:00Z',
    source: 'open-meteo',
    cached: false,
    usAqi: 68,
    europeanAqi: 42,
    category: classifyUsAqi(68),
    dominantPollutant: 'no2',
    uvIndex: 2.4,
    pollutants,
    hourlyForecast,
    bestOutdoorWindow,
    advisories: generateHealthAdvisories(68, 'no2'),
  };
}

describe('WCAG 2.1 AA Accessibility Suite', () => {
  it('renders AqiGauge with descriptive role="img" SVG and non-color-only indicators', () => {
    const report = createMockReport();
    render(<AqiGauge report={report} />);

    const svg = screen.getByRole('img', {
      name: /US Air Quality Index is 68, rated Moderate/i,
    });
    expect(svg).toBeInTheDocument();
    expect(svg.tagName.toLowerCase()).toBe('svg');
    expect(screen.getByText(/Moderate \(51–100\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Live Open-Meteo/i)).toBeInTheDocument();
  });

  it('supports keyboard ArrowRight/ArrowLeft/Home/End navigation and data table toggle in ForecastChart', () => {
    const report = createMockReport();
    render(
      <ForecastChart
        hourlyForecast={report.hourlyForecast}
        bestOutdoorWindow={report.bestOutdoorWindow}
      />
    );

    const chartSvg = screen.getByRole('img', {
      name: /24-hour forecast chart showing US AQI ranging from 48 to 74/i,
    });
    expect(chartSvg).toBeInTheDocument();

    const toggleBtn = screen.getByRole('button', { name: /Show Data Table/i });
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('table')).not.toBeInTheDocument();

    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('table')).toBeInTheDocument();

    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('table')).not.toBeInTheDocument();

    const pointButtons = screen
      .getAllByRole('button')
      .filter((el) => el.tagName.toLowerCase() === 'circle');
    expect(pointButtons).toHaveLength(4);

    const tooltip = document.querySelector('.chart-tooltip');
    expect(tooltip).toHaveAttribute('aria-live', 'polite');
    expect(tooltip).toHaveTextContent('62');

    pointButtons[0]!.focus();
    fireEvent.keyDown(pointButtons[0]!, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(pointButtons[1]);
    expect(tooltip).toHaveTextContent('74');

    fireEvent.keyDown(pointButtons[1]!, { key: 'ArrowLeft' });
    expect(document.activeElement).toBe(pointButtons[0]);
    expect(tooltip).toHaveTextContent('62');

    fireEvent.keyDown(pointButtons[0]!, { key: 'End' });
    expect(document.activeElement).toBe(pointButtons[3]);
    expect(tooltip).toHaveTextContent('48');

    fireEvent.keyDown(pointButtons[3]!, { key: 'Home' });
    expect(document.activeElement).toBe(pointButtons[0]);
    expect(tooltip).toHaveTextContent('62');
  });

  it('implements WAI-ARIA tablist, tabpanel, and ArrowLeft/ArrowRight/Home/End keyboard navigation in HealthAdvisorPanel', () => {
    const report = createMockReport();
    const onSelectProfile = vi.fn();

    const { rerender } = render(
      <HealthAdvisorPanel
        advisories={report.advisories}
        selectedProfile="general"
        onSelectProfile={onSelectProfile}
      />
    );

    const tablist = screen.getByRole('tablist', { name: /Population risk profiles/i });
    expect(tablist).toBeInTheDocument();

    const tabs = screen.getAllByRole('tab');
    expect(tabs).toHaveLength(5);
    expect(tabs[0]).toHaveAttribute('aria-selected', 'true');
    expect(tabs[0]).toHaveAttribute('tabindex', '0');
    expect(tabs[0]).toHaveAttribute('aria-controls', 'panel-general');
    expect(tabs[1]).toHaveAttribute('aria-selected', 'false');
    expect(tabs[1]).toHaveAttribute('tabindex', '-1');

    const panel = screen.getByRole('tabpanel');
    expect(panel).toHaveAttribute('id', 'panel-general');
    expect(panel).toHaveAttribute('aria-labelledby', 'tab-general');

    tabs[0]!.focus();
    fireEvent.keyDown(tabs[0]!, { key: 'ArrowRight' });
    expect(onSelectProfile).toHaveBeenCalledWith('sensitive_respiratory');
    expect(document.activeElement).toBe(tabs[1]);

    rerender(
      <HealthAdvisorPanel
        advisories={report.advisories}
        selectedProfile="sensitive_respiratory"
        onSelectProfile={onSelectProfile}
      />
    );
    expect(screen.getByRole('tabpanel')).toHaveAttribute('aria-labelledby', 'tab-sensitive_respiratory');

    fireEvent.keyDown(tabs[1]!, { key: 'ArrowLeft' });
    expect(onSelectProfile).toHaveBeenCalledWith('general');
    expect(document.activeElement).toBe(tabs[0]);

    fireEvent.keyDown(tabs[0]!, { key: 'End' });
    expect(onSelectProfile).toHaveBeenCalledWith('daily_commuter');
    expect(document.activeElement).toBe(tabs[4]);

    fireEvent.keyDown(tabs[4]!, { key: 'Home' });
    expect(onSelectProfile).toHaveBeenCalledWith('general');
    expect(document.activeElement).toBe(tabs[0]);
  });

  it('renders PollutantGrid progressbars with aria-valuemin, aria-valuemax, aria-valuenow, and aria-valuetext', () => {
    const pollutants = buildPollutantReadings({
      pm2_5: 45, // 300% of WHO 15 -> tests clamping of aria-valuenow at 200 while aria-valuetext preserves 300%
      pm10: 36,
      no2: 32,
      o3: 64,
      so2: 12,
      co: 600,
    });

    render(<PollutantGrid pollutants={pollutants} />);

    const bars = screen.getAllByRole('progressbar');
    expect(bars).toHaveLength(6);

    const pm25Bar = bars[0]!;
    expect(pm25Bar).toHaveAttribute('aria-valuemin', '0');
    expect(pm25Bar).toHaveAttribute('aria-valuemax', '200');
    expect(pm25Bar).toHaveAttribute('aria-valuenow', '200');
    expect(pm25Bar).toHaveAttribute('aria-valuetext', '300% of WHO 2021 guideline (High)');

    const no2Bar = bars[2]!;
    expect(no2Bar).toHaveAttribute('aria-valuemin', '0');
    expect(no2Bar).toHaveAttribute('aria-valuemax', '200');
    expect(no2Bar).toHaveAttribute('aria-valuenow', '128');
    expect(no2Bar).toHaveAttribute('aria-valuetext', '128% of WHO 2021 guideline (Elevated)');
  });
});
