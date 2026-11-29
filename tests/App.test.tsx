import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  buildPollutantReadings,
  classifyUsAqi,
  generateHealthAdvisories,
} from '../src/shared/aqi.js';
import type { AirQualityReport } from '../src/shared/types.js';
import { App } from '../src/client/App.js';

function createMockReport(): AirQualityReport {
  const pollutants = buildPollutantReadings({
    pm2_5: 42,
    pm10: 78,
    no2: 38,
    o3: 62,
    so2: 14,
    co: 620,
  });

  return {
    location: {
      id: 'new-delhi',
      name: 'New Delhi',
      country: 'India',
      admin1: 'Delhi',
      latitude: 28.6139,
      longitude: 77.209,
      timezone: 'Asia/Kolkata',
    },
    timestamp: '2026-11-29T12:00:00.000Z',
    source: 'open-meteo',
    cached: false,
    usAqi: 118,
    europeanAqi: 86,
    category: classifyUsAqi(118),
    dominantPollutant: 'pm2_5',
    uvIndex: 4.1,
    pollutants,
    hourlyForecast: [
      { time: '2026-11-29T12:00', usAqi: 118, pm2_5: 42, pm10: 78, no2: 38, o3: 62 },
      { time: '2026-11-29T13:00', usAqi: 108, pm2_5: 38, pm10: 72, no2: 34, o3: 58 },
      { time: '2026-11-29T14:00', usAqi: 96, pm2_5: 32, pm10: 64, no2: 30, o3: 54 },
    ],
    bestOutdoorWindow: {
      startTime: '2026-11-29T12:00',
      endTime: '2026-11-29T14:00',
      averageAqi: 107,
      qualityLabel: 'Unhealthy for Sensitive Groups',
    },
    advisories: generateHealthAdvisories(118, 'pm2_5'),
  };
}

describe('App', () => {
  beforeEach(() => {
    document.documentElement.removeAttribute('data-theme');

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input.toString();

      if (url.startsWith('/api/air-quality')) {
        return new Response(JSON.stringify(createMockReport()), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      if (url === '/api/ai/chat') {
        return new Response(
          JSON.stringify({
            reply: 'At US AQI 118 (PM2.5 dominant), shift intense runs indoors or to your cleanest 3-hour window.',
            provider: 'expert-engine',
            model: 'urban-air-expert-v1',
            generatedAt: '2026-11-29T12:01:00.000Z',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      if (url === '/api/ai/briefing') {
        return new Response(
          JSON.stringify({
            headline: 'Moderate-to-Sensitive PM2.5 Advisory for New Delhi',
            summary: 'Fine particulate matter is above WHO 24-hour guidelines.',
            keyDrivers: ['PM2.5 at 280% of WHO 24h limit'],
            actionPlan: ['Use an N95/KN95 mask for prolonged outdoor exposure.'],
            provider: 'expert-engine',
            model: 'urban-air-expert-v1',
            generatedAt: '2026-11-29T12:01:00.000Z',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      return new Response(JSON.stringify({ cities: [] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('renders semantic landmarks, skip link, heading hierarchy, and aria-live region', async () => {
    render(<App />);

    expect(screen.getByRole('banner')).toBeInTheDocument();
    expect(screen.getByRole('main')).toBeInTheDocument();
    expect(screen.getByRole('contentinfo')).toBeInTheDocument();

    const skipLink = screen.getByRole('link', { name: /skip to main content/i });
    expect(skipLink).toHaveAttribute('href', '#main-content');

    const h1 = screen.getByRole('heading', { level: 1, name: /aeropulse ai/i });
    expect(h1).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText(/loaded air quality for new delhi/i)).toBeInTheDocument();
    });

    const liveRegion = screen.getByText(/loaded air quality for new delhi/i);
    expect(liveRegion).toHaveAttribute('aria-live', 'polite');

    // Pollutant cards and h2 headings render once data loads
    const h2Headings = screen.getAllByRole('heading', { level: 2 });
    expect(h2Headings.length).toBeGreaterThanOrEqual(4);
    expect(screen.getByText('Fine Particulate Matter')).toBeInTheDocument();
    expect(screen.getByText('Nitrogen Dioxide')).toBeInTheDocument();
  });

  it('toggles between light and dark high-contrast themes', async () => {
    render(<App />);
    await waitFor(() => {
      expect(screen.getByText('Fine Particulate Matter')).toBeInTheDocument();
    });

    expect(document.documentElement.getAttribute('data-theme')).toBe('light');

    const themeBtn = screen.getByRole('button', { name: /switch to dark high-contrast theme/i });
    fireEvent.click(themeBtn);
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');

    const lightBtn = screen.getByRole('button', { name: /switch to light theme/i });
    fireEvent.click(lightBtn);
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
  });

  it('switches risk profile tabs and updates advisory content', async () => {
    render(<App />);
    await waitFor(() => {
      expect(screen.getByRole('tablist')).toBeInTheDocument();
    });

    const athleteTab = screen.getByRole('tab', { name: /outdoor athletes/i });
    fireEvent.click(athleteTab);

    expect(athleteTab).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByText(/move high-intensity cardio indoors/i)).toBeInTheDocument();
  });

  it('sends an AI chat prompt and renders the assistant response', async () => {
    render(<App />);
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /is it safe to jog right now\?/i })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /is it safe to jog right now\?/i }));

    await waitFor(() => {
      expect(
        screen.getByText(/shift intense runs indoors or to your cleanest 3-hour window/i)
      ).toBeInTheDocument();
    });
  });
});
