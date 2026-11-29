import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildPollutantReadings,
  classifyUsAqi,
  findBestOutdoorWindow,
  findDominantPollutant,
  generateHealthAdvisories,
} from '../src/shared/aqi.js';
import type {
  AirQualityReport,
  CityLocation,
  HourlyForecastPoint,
  PollutantKey,
  RiskProfile,
} from '../src/shared/types.js';
import {
  fetchAiBriefing,
  fetchAirQuality,
  searchCities,
  sendAiChat,
} from '../src/client/api.js';

function makeForecastPoint(hour: number, usAqi: number): HourlyForecastPoint {
  return {
    time: `2026-11-29T${String(hour % 24).padStart(2, '0')}:00`,
    usAqi,
    pm2_5: 12,
    pm10: 24,
    no2: 18,
    o3: 45,
  };
}

function makeSampleReport(usAqi = 85, dominantPollutant: PollutantKey = 'pm2_5'): AirQualityReport {
  const pollutants = buildPollutantReadings({
    pm2_5: 25,
    pm10: 40,
    no2: 20,
    o3: 50,
    so2: 10,
    co: 500,
  });

  const hourlyForecast: HourlyForecastPoint[] = [
    makeForecastPoint(8, usAqi),
    makeForecastPoint(9, Math.max(10, usAqi - 10)),
    makeForecastPoint(10, Math.max(10, usAqi - 15)),
  ];

  return {
    location: {
      id: '35.68,139.77',
      name: 'Tokyo',
      country: 'Japan',
      admin1: 'Tokyo',
      latitude: 35.6762,
      longitude: 139.6503,
      timezone: 'Asia/Tokyo',
    },
    timestamp: '2026-11-29T08:00:00.000Z',
    source: 'open-meteo',
    cached: false,
    usAqi,
    europeanAqi: 48,
    category: classifyUsAqi(usAqi),
    dominantPollutant,
    uvIndex: 3.2,
    pollutants,
    hourlyForecast,
    bestOutdoorWindow: findBestOutdoorWindow(hourlyForecast),
    advisories: generateHealthAdvisories(usAqi, dominantPollutant),
  };
}

describe('AQI Stress & Boundary Cases', () => {
  describe('classifyUsAqi', () => {
    it.each([
      [0, 'good'],
      [50, 'good'],
      [50.1, 'moderate'],
      [100, 'moderate'],
      [100.1, 'sensitive'],
      [150, 'sensitive'],
      [150.1, 'unhealthy'],
      [200, 'unhealthy'],
      [200.1, 'very_unhealthy'],
      [300, 'very_unhealthy'],
      [300.1, 'hazardous'],
      [500, 'hazardous'],
      [10000, 'hazardous'],
      [Number.MAX_SAFE_INTEGER, 'hazardous'],
    ] as const)('classifies boundary/extreme value %s as %s', (aqi, expectedKey) => {
      const result = classifyUsAqi(aqi);
      expect(result.key).toBe(expectedKey);
      expect(result.label.length).toBeGreaterThan(0);
    });

    it('clamps negative, -0, NaN, and Infinity values to good (0)', () => {
      expect(classifyUsAqi(-0).key).toBe('good');
      expect(classifyUsAqi(-10000).key).toBe('good');
      expect(classifyUsAqi(Number.NEGATIVE_INFINITY).key).toBe('good');
      expect(classifyUsAqi(Number.POSITIVE_INFINITY).key).toBe('good');
      expect(classifyUsAqi(Number.NaN).key).toBe('good');
    });
  });

  describe('buildPollutantReadings', () => {
    it('handles all-zero pollutant readings cleanly', () => {
      const readings = buildPollutantReadings({
        pm2_5: 0,
        pm10: 0,
        no2: 0,
        o3: 0,
        so2: 0,
        co: 0,
      });

      expect(readings).toHaveLength(6);
      for (const reading of readings) {
        expect(reading.value).toBe(0);
        expect(reading.percentOfWhoLimit).toBe(0);
        expect(reading.status).toBe('within_limit');
        expect(reading.healthNote.length).toBeGreaterThan(0);
      }
    });

    it('handles huge values (10000+) without overflow or NaN', () => {
      const readings = buildPollutantReadings({
        pm2_5: 10000,
        pm10: 15000,
        no2: 12000,
        o3: 20000,
        so2: 10500,
        co: 50000,
      });

      expect(readings).toHaveLength(6);
      for (const reading of readings) {
        expect(Number.isFinite(reading.value)).toBe(true);
        expect(Number.isFinite(reading.percentOfWhoLimit)).toBe(true);
        expect(reading.percentOfWhoLimit).toBeGreaterThan(150);
        expect(reading.status).toBe('high');
      }

      const pm25 = readings.find((r) => r.key === 'pm2_5');
      expect(pm25?.percentOfWhoLimit).toBe(66667);
    });

    it('rounds decimals to 1 decimal place and evaluates status thresholds accurately', () => {
      const readings = buildPollutantReadings({
        pm2_5: 15.04, // rounds to 15.0 -> 100% -> within_limit
        pm10: 45.06, // rounds to 45.1 -> 100% -> within_limit
        no2: 25.4, // rounds to 25.4 -> 102% -> elevated
        o3: 150.0, // 150% -> elevated
        so2: 60.4, // 151% -> high
        co: 0.04, // rounds to 0 -> 0% -> within_limit
      });

      const byKey = new Map(readings.map((r) => [r.key, r]));
      expect(byKey.get('pm2_5')).toMatchObject({ value: 15, percentOfWhoLimit: 100, status: 'within_limit' });
      expect(byKey.get('pm10')).toMatchObject({ value: 45.1, percentOfWhoLimit: 100, status: 'within_limit' });
      expect(byKey.get('no2')).toMatchObject({ value: 25.4, percentOfWhoLimit: 102, status: 'elevated' });
      expect(byKey.get('o3')).toMatchObject({ value: 150, percentOfWhoLimit: 150, status: 'elevated' });
      expect(byKey.get('so2')).toMatchObject({ value: 60.4, percentOfWhoLimit: 151, status: 'high' });
      expect(byKey.get('co')).toMatchObject({ value: 0, percentOfWhoLimit: 0, status: 'within_limit' });
    });
  });

  describe('findDominantPollutant', () => {
    it('returns pm2_5 for an empty array', () => {
      expect(findDominantPollutant([])).toBe('pm2_5');
    });

    it('breaks ties deterministically by selecting the first highest-percent pollutant', () => {
      // All at 0% -> first key 'pm2_5'
      const allZero = buildPollutantReadings({
        pm2_5: 0,
        pm10: 0,
        no2: 0,
        o3: 0,
        so2: 0,
        co: 0,
      });
      expect(findDominantPollutant(allZero)).toBe('pm2_5');

      // Tie at 200% between pm10 (90 ug/m3) and o3 (200 ug/m3) -> 'pm10' comes first
      const tiedElevated = buildPollutantReadings({
        pm2_5: 10, // 67%
        pm10: 90, // 200%
        no2: 25, // 100%
        o3: 200, // 200%
        so2: 40, // 100%
        co: 4000, // 100%
      });
      expect(findDominantPollutant(tiedElevated)).toBe('pm10');
    });
  });

  describe('findBestOutdoorWindow', () => {
    it('returns null when fewer than 3 hours are provided', () => {
      expect(findBestOutdoorWindow([])).toBeNull();
      expect(findBestOutdoorWindow([makeForecastPoint(0, 30)])).toBeNull();
      expect(findBestOutdoorWindow([makeForecastPoint(0, 30), makeForecastPoint(1, 20)])).toBeNull();
    });

    it('returns the single window when exactly 3 hours are provided', () => {
      const points = [
        makeForecastPoint(6, 40),
        makeForecastPoint(7, 41),
        makeForecastPoint(8, 43), // avg = 41.33 -> 41
      ];

      expect(findBestOutdoorWindow(points)).toEqual({
        startTime: '2026-11-29T06:00',
        endTime: '2026-11-29T08:00',
        averageAqi: 41,
        qualityLabel: 'Good',
      });
    });

    it('considers up to hour 23 (indices 21..23) and ignores hours beyond 24h', () => {
      const points: HourlyForecastPoint[] = Array.from({ length: 36 }, (_, idx) =>
        makeForecastPoint(idx, idx >= 24 ? 5 : 90)
      );
      // Cleanest window within first 24h is at the very end: indices 21, 22, 23
      points[21] = makeForecastPoint(21, 20);
      points[22] = makeForecastPoint(22, 22);
      points[23] = makeForecastPoint(23, 24); // avg = 22

      const window = findBestOutdoorWindow(points);
      expect(window).toEqual({
        startTime: '2026-11-29T21:00',
        endTime: '2026-11-29T23:00',
        averageAqi: 22,
        qualityLabel: 'Good',
      });
    });
  });

  describe('generateHealthAdvisories', () => {
    const profiles: RiskProfile[] = [
      'general',
      'sensitive_respiratory',
      'children_elderly',
      'outdoor_athlete',
      'daily_commuter',
    ];

    it.each([
      [25, ['Low', 'Moderate', 'Moderate', 'Low', 'Low']],
      [75, ['Moderate', 'Elevated', 'Elevated', 'Moderate', 'Moderate']],
      [125, ['Elevated', 'High', 'High', 'Elevated', 'Elevated']],
      [175, ['High', 'High', 'High', 'High', 'High']],
      [250, ['Severe', 'Severe', 'Severe', 'Severe', 'Severe']],
      [400, ['Severe', 'Severe', 'Severe', 'Severe', 'Severe']],
    ] as const)('computes accurate risk levels for all 5 profiles at AQI %i', (aqi, expectedLevels) => {
      const advisories = generateHealthAdvisories(aqi, 'pm2_5');
      expect(advisories).toHaveLength(5);
      expect(advisories.map((a) => a.profile)).toEqual(profiles);
      expect(advisories.map((a) => a.riskLevel)).toEqual(expectedLevels);

      for (const advisory of advisories) {
        expect(advisory.summary).toContain(`US AQI ${aqi}`);
        expect(advisory.actions.length).toBeGreaterThanOrEqual(2);
        expect(advisory.maskRecommendation.length).toBeGreaterThan(0);
      }
    });

    it('updates mask recommendations across AQI 25, 75, 125, 175, 250, 400', () => {
      expect(generateHealthAdvisories(25, 'pm2_5')[0]?.maskRecommendation).toContain('No mask required');
      expect(generateHealthAdvisories(75, 'no2')[0]?.maskRecommendation).toContain('No mask required');
      expect(generateHealthAdvisories(125, 'pm2_5')[0]?.maskRecommendation).toContain('N95 / KN95');
      expect(generateHealthAdvisories(125, 'no2')[0]?.maskRecommendation).toContain('high-traffic corridors');
      expect(generateHealthAdvisories(175, 'o3')[0]?.maskRecommendation).toContain('N95 / FFP2 respirator');
      expect(generateHealthAdvisories(250, 'pm10')[0]?.maskRecommendation).toContain('N95 / FFP2 respirator');
      expect(generateHealthAdvisories(400, 'pm2_5')[0]?.maskRecommendation).toContain('N95 / FFP2 respirator');
    });
  });
});

describe('Client API Static Fallback & AbortSignal Handling', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('searchCities falls back to Open-Meteo geocoding when /api/cities/search returns 404', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.startsWith('/api/cities/search')) {
        return new Response(JSON.stringify({ error: 'Not found' }), { status: 404 });
      }
      if (url.includes('geocoding-api.open-meteo.com/v1/search')) {
        return new Response(
          JSON.stringify({
            results: [
              {
                id: 1850147,
                name: 'Tokyo',
                country: 'Japan',
                admin1: 'Tokyo',
                latitude: 35.6895,
                longitude: 139.6917,
                timezone: 'Asia/Tokyo',
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(null, { status: 500 });
    });

    vi.stubGlobal('fetch', fetchMock);

    const cities = await searchCities('Tokyo');
    expect(cities).toHaveLength(1);
    expect(cities[0]).toMatchObject({
      id: '1850147',
      name: 'Tokyo',
      country: 'Japan',
      latitude: 35.6895,
      longitude: 139.6917,
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('fetchAirQuality falls back to Open-Meteo air-quality API when /api/air-quality returns 404', async () => {
    const location: CityLocation = {
      id: '1850147',
      name: 'Tokyo',
      country: 'Japan',
      latitude: 35.6895,
      longitude: 139.6917,
      timezone: 'Asia/Tokyo',
    };

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.startsWith('/api/air-quality')) {
        return new Response(JSON.stringify({ error: 'Not found' }), { status: 404 });
      }
      if (url.includes('air-quality-api.open-meteo.com/v1/air-quality')) {
        return new Response(
          JSON.stringify({
            current: {
              time: '2026-11-29T12:00',
              us_aqi: 74,
              european_aqi: 45,
              pm2_5: 22,
              pm10: 38,
              nitrogen_dioxide: 28,
              ozone: 55,
              sulphur_dioxide: 8,
              carbon_monoxide: 410,
              uv_index: 3.1,
            },
            hourly: {
              time: ['2026-11-29T12:00', '2026-11-29T13:00', '2026-11-29T14:00'],
              us_aqi: [74, 62, 58],
              pm2_5: [22, 18, 16],
              pm10: [38, 32, 30],
              nitrogen_dioxide: [28, 24, 20],
              ozone: [55, 52, 50],
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(null, { status: 500 });
    });

    vi.stubGlobal('fetch', fetchMock);

    const report = await fetchAirQuality(location);
    expect(report.source).toBe('open-meteo');
    expect(report.usAqi).toBe(74);
    expect(report.category.key).toBe('moderate');
    expect(report.location.name).toBe('Tokyo');
    expect(report.pollutants).toHaveLength(6);
    expect(report.advisories).toHaveLength(5);
    expect(report.bestOutdoorWindow).toMatchObject({
      startTime: '2026-11-29T12:00',
      endTime: '2026-11-29T14:00',
      averageAqi: 65,
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('fetchAiBriefing and sendAiChat fall back to Expert Engine when /api/ai/* returns 404', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ error: 'Not found' }), { status: 404 }));
    vi.stubGlobal('fetch', fetchMock);

    const report = makeSampleReport(85, 'pm2_5');

    const briefing = await fetchAiBriefing(report, 'outdoor_athlete');
    expect(briefing.provider).toBe('expert-engine');
    expect(briefing.model).toBe('urban-air-expert-v1');
    expect(briefing.headline).toContain('Tokyo');
    expect(briefing.summary).toContain('US AQI 85');
    expect(briefing.keyDrivers.length).toBeGreaterThanOrEqual(2);
    expect(briefing.actionPlan.length).toBeGreaterThanOrEqual(2);

    const chatExercise = await sendAiChat({
      message: 'Can I go for a run outside?',
      profile: 'outdoor_athlete',
      report,
    });
    expect(chatExercise.provider).toBe('expert-engine');
    expect(chatExercise.model).toBe('urban-air-expert-v1');
    expect(chatExercise.reply).toContain('Tokyo');
    expect(chatExercise.reply).toContain('Cleanest 3-hour window');

    const chatGeneral = await sendAiChat({
      message: 'What is driving the air quality today?',
      profile: 'general',
      report,
    });
    expect(chatGeneral.provider).toBe('expert-engine');
    expect(chatGeneral.reply).toContain('PM2.5');
  });

  it('rethrows AbortError without falling back when AbortSignal aborts', async () => {
    const abortError = new DOMException('The operation was aborted.', 'AbortError');
    const fetchMock = vi.fn(async () => {
      throw abortError;
    });
    vi.stubGlobal('fetch', fetchMock);

    const controller = new AbortController();
    controller.abort();

    const report = makeSampleReport();

    await expect(searchCities('London', controller.signal)).rejects.toMatchObject({
      name: 'AbortError',
    });
    await expect(
      fetchAirQuality({ latitude: 35.6762, longitude: 139.6503 }, controller.signal)
    ).rejects.toMatchObject({
      name: 'AbortError',
    });
    await expect(fetchAiBriefing(report, 'general', controller.signal)).rejects.toMatchObject({
      name: 'AbortError',
    });
    await expect(
      sendAiChat({ message: 'Hello', profile: 'general', report }, controller.signal)
    ).rejects.toMatchObject({
      name: 'AbortError',
    });

    // Ensure no fallback fetch was attempted after AbortError
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });
});
