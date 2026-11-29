import { describe, expect, it } from 'vitest';
import {
  POLLUTANT_META,
  buildPollutantReadings,
  classifyUsAqi,
  findBestOutdoorWindow,
  findDominantPollutant,
  generateHealthAdvisories,
} from '../src/shared/aqi.js';
import type { HourlyForecastPoint, PollutantKey, RiskProfile } from '../src/shared/types.js';

describe('classifyUsAqi', () => {
  it.each([
    [0, 'good', 'Good'],
    [50, 'good', 'Good'],
    [51, 'moderate', 'Moderate'],
    [100, 'moderate', 'Moderate'],
    [101, 'sensitive', 'Unhealthy for Sensitive Groups'],
    [150, 'sensitive', 'Unhealthy for Sensitive Groups'],
    [151, 'unhealthy', 'Unhealthy'],
    [200, 'unhealthy', 'Unhealthy'],
    [201, 'very_unhealthy', 'Very Unhealthy'],
    [300, 'very_unhealthy', 'Very Unhealthy'],
    [301, 'hazardous', 'Hazardous'],
    [450, 'hazardous', 'Hazardous'],
  ] as const)('classifies AQI %i as %s (%s)', (aqi, expectedKey, expectedLabel) => {
    const result = classifyUsAqi(aqi);
    expect(result.key).toBe(expectedKey);
    expect(result.label).toBe(expectedLabel);
    expect(result.color).toMatch(/^#/);
    expect(result.bgColor).toMatch(/^#/);
    expect(result.textColor).toMatch(/^#/);
    expect(result.description.length).toBeGreaterThan(0);
  });

  it('safely clamps negative, NaN, and non-finite AQI values to Good (0)', () => {
    expect(classifyUsAqi(-25).key).toBe('good');
    expect(classifyUsAqi(Number.NaN).key).toBe('good');
    expect(classifyUsAqi(Number.POSITIVE_INFINITY).key).toBe('good');
  });
});

describe('buildPollutantReadings', () => {
  it('normalizes all 6 pollutants against WHO 2021 24h guidelines', () => {
    const raw: Record<PollutantKey, number> = {
      pm2_5: 15, // 100% -> within_limit
      pm10: 54, // 120% -> elevated
      no2: 50, // 200% -> high
      o3: 80, // 80% -> within_limit
      so2: 60, // 150% -> elevated
      co: 6400, // 160% -> high
    };

    const readings = buildPollutantReadings(raw);
    expect(readings).toHaveLength(6);

    const byKey = new Map(readings.map((item) => [item.key, item]));

    expect(byKey.get('pm2_5')).toMatchObject({
      value: 15,
      whoGuideline24h: POLLUTANT_META.pm2_5.whoGuideline24h,
      percentOfWhoLimit: 100,
      status: 'within_limit',
    });
    expect(byKey.get('pm10')).toMatchObject({
      percentOfWhoLimit: 120,
      status: 'elevated',
    });
    expect(byKey.get('no2')).toMatchObject({
      percentOfWhoLimit: 200,
      status: 'high',
    });
    expect(byKey.get('so2')).toMatchObject({
      percentOfWhoLimit: 150,
      status: 'elevated',
    });
    expect(byKey.get('co')).toMatchObject({
      percentOfWhoLimit: 160,
      status: 'high',
    });
  });

  it('clamps negative readings to 0 and rounds to 1 decimal place', () => {
    const readings = buildPollutantReadings({
      pm2_5: -4.2,
      pm10: 12.345,
      no2: 0,
      o3: 0,
      so2: 0,
      co: 0,
    });

    const pm25 = readings.find((r) => r.key === 'pm2_5');
    const pm10 = readings.find((r) => r.key === 'pm10');
    expect(pm25?.value).toBe(0);
    expect(pm25?.percentOfWhoLimit).toBe(0);
    expect(pm10?.value).toBe(12.3);
  });
});

describe('findDominantPollutant', () => {
  it('returns pm2_5 as default when given an empty array', () => {
    expect(findDominantPollutant([])).toBe('pm2_5');
  });

  it('selects the pollutant with the highest percentage of its WHO limit', () => {
    const readings = buildPollutantReadings({
      pm2_5: 15, // 100%
      pm10: 45, // 100%
      no2: 75, // 300%
      o3: 120, // 120%
      so2: 20, // 50%
      co: 2000, // 50%
    });

    expect(findDominantPollutant(readings)).toBe('no2');
  });
});

describe('findBestOutdoorWindow', () => {
  const makePoint = (hour: number, usAqi: number): HourlyForecastPoint => ({
    time: `2026-11-29T${String(hour).padStart(2, '0')}:00`,
    usAqi,
    pm2_5: 10,
    pm10: 20,
    no2: 15,
    o3: 40,
  });

  it('returns null when fewer than 3 forecast points are provided', () => {
    expect(findBestOutdoorWindow([])).toBeNull();
    expect(findBestOutdoorWindow([makePoint(0, 40), makePoint(1, 45)])).toBeNull();
  });

  it('finds the cleanest 3-hour sliding window within the first 24 hours', () => {
    const points: HourlyForecastPoint[] = [
      makePoint(0, 90),
      makePoint(1, 80),
      makePoint(2, 30),
      makePoint(3, 25),
      makePoint(4, 35), // avg (30+25+35)/3 = 30
      makePoint(5, 70),
      makePoint(6, 85),
    ];

    const window = findBestOutdoorWindow(points);
    expect(window).toEqual({
      startTime: '2026-11-29T02:00',
      endTime: '2026-11-29T04:00',
      averageAqi: 30,
      qualityLabel: 'Good',
    });
  });

  it('ignores hours beyond the first 24-hour horizon', () => {
    const points: HourlyForecastPoint[] = Array.from({ length: 28 }, (_, idx) =>
      makePoint(idx % 24, idx >= 24 ? 5 : 80)
    );
    // Make hours 10..12 moderately cleaner within first 24h (avg = 50)
    points[10] = makePoint(10, 50);
    points[11] = makePoint(11, 50);
    points[12] = makePoint(12, 50);

    const window = findBestOutdoorWindow(points);
    expect(window?.averageAqi).toBe(50);
    expect(window?.startTime).toBe('2026-11-29T10:00');
  });
});

describe('generateHealthAdvisories', () => {
  const expectedProfiles: RiskProfile[] = [
    'general',
    'sensitive_respiratory',
    'children_elderly',
    'outdoor_athlete',
    'daily_commuter',
  ];

  it('generates advisories for all 5 urban risk profiles', () => {
    const advisories = generateHealthAdvisories(42, 'pm2_5');
    expect(advisories).toHaveLength(5);
    expect(advisories.map((a) => a.profile)).toEqual(expectedProfiles);
    for (const advisory of advisories) {
      expect(advisory.actions.length).toBeGreaterThanOrEqual(2);
      expect(advisory.summary).toContain('US AQI 42');
      expect(advisory.summary).toContain('PM2.5');
      expect(advisory.maskRecommendation).toContain('No mask required');
    }
  });

  it('tailors mask recommendations for sensitive and high AQI levels', () => {
    const sensitivePm = generateHealthAdvisories(125, 'pm2_5');
    expect(sensitivePm[0]?.maskRecommendation).toContain('N95 / KN95');

    const sensitiveO3 = generateHealthAdvisories(125, 'o3');
    expect(sensitiveO3[0]?.maskRecommendation).toContain('high-traffic corridors');

    const unhealthy = generateHealthAdvisories(175, 'pm10');
    expect(unhealthy[0]?.maskRecommendation).toContain('N95 / FFP2 respirator');
  });
});
