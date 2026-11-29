import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildPollutantReadings, classifyUsAqi } from '../src/shared/aqi.js';
import type { AirQualityReport } from '../src/shared/types.js';
import { createApp } from '../src/server/app.js';

function createSampleReport(): AirQualityReport {
  const pollutants = buildPollutantReadings({
    pm2_5: 18,
    pm10: 36,
    no2: 32,
    o3: 64,
    so2: 12,
    co: 450,
  });

  return {
    location: {
      id: '51.507,-0.128',
      name: 'London',
      country: 'United Kingdom',
      admin1: 'England',
      latitude: 51.5074,
      longitude: -0.1278,
      timezone: 'Europe/London',
    },
    timestamp: '2026-11-29T12:00:00.000Z',
    source: 'open-meteo',
    cached: false,
    usAqi: 68,
    europeanAqi: 52,
    category: classifyUsAqi(68),
    dominantPollutant: 'no2',
    uvIndex: 2.4,
    pollutants,
    hourlyForecast: [
      { time: '2026-11-29T12:00', usAqi: 68, pm2_5: 18, pm10: 36, no2: 32, o3: 64 },
      { time: '2026-11-29T13:00', usAqi: 60, pm2_5: 16, pm10: 32, no2: 28, o3: 60 },
      { time: '2026-11-29T14:00', usAqi: 55, pm2_5: 14, pm10: 30, no2: 24, o3: 58 },
    ],
    bestOutdoorWindow: {
      startTime: '2026-11-29T12:00',
      endTime: '2026-11-29T14:00',
      averageAqi: 61,
      qualityLabel: 'Moderate',
    },
    advisories: [],
  };
}

describe('Express API integration tests', () => {
  const app = createApp();
  let originalGeminiKey: string | undefined;

  beforeEach(() => {
    originalGeminiKey = process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEY;

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input.toString();

      if (url.includes('geocoding-api.open-meteo.com')) {
        return new Response(
          JSON.stringify({
            results: [
              {
                id: 2643743,
                name: 'London',
                country: 'United Kingdom',
                admin1: 'England',
                latitude: 51.5074,
                longitude: -0.1278,
                timezone: 'Europe/London',
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      if (url.includes('air-quality-api.open-meteo.com')) {
        return new Response(
          JSON.stringify({
            current: {
              us_aqi: 68,
              european_aqi: 52,
              pm2_5: 18,
              pm10: 36,
              nitrogen_dioxide: 32,
              ozone: 64,
              sulphur_dioxide: 12,
              carbon_monoxide: 450,
              uv_index: 2.4,
            },
            hourly: {
              time: ['2026-11-29T12:00', '2026-11-29T13:00', '2026-11-29T14:00'],
              us_aqi: [68, 60, 55],
              pm2_5: [18, 16, 14],
              pm10: [36, 32, 30],
              nitrogen_dioxide: [32, 28, 24],
              ozone: [64, 60, 58],
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      return new Response(JSON.stringify({ error: 'Unexpected fetch URL in test' }), { status: 500 });
    });

    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    if (originalGeminiKey !== undefined) {
      process.env.GEMINI_API_KEY = originalGeminiKey;
    } else {
      delete process.env.GEMINI_API_KEY;
    }
  });

  it('GET /api/health returns 200 and Helmet security headers', async () => {
    const res = await request(app).get('/api/health');

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      status: 'ok',
      service: 'urban-air-quality-assistant',
    });
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-frame-options']).toBe('SAMEORIGIN');
    expect(res.headers['x-powered-by']).toBeUndefined();
  });

  describe('GET /api/cities/search', () => {
    it('rejects too-short, too-long, or unsafe queries with 400', async () => {
      const shortRes = await request(app).get('/api/cities/search?q=a');
      expect(shortRes.status).toBe(400);
      expect(shortRes.body.error).toBe('Validation error');

      const longQuery = 'a'.repeat(81);
      const longRes = await request(app).get(`/api/cities/search?q=${longQuery}`);
      expect(longRes.status).toBe(400);

      const xssRes = await request(app).get('/api/cities/search?q=%3Cscript%3E');
      expect(xssRes.status).toBe(400);
    });

    it('returns matching cities for a valid query', async () => {
      const res = await request(app).get('/api/cities/search?q=London');
      expect(res.status).toBe(200);
      expect(res.body.cities).toHaveLength(1);
      expect(res.body.cities[0]).toMatchObject({
        name: 'London',
        country: 'United Kingdom',
      });
    });
  });

  describe('GET /api/air-quality', () => {
    it('rejects out-of-range or non-numeric coordinates with 400', async () => {
      const badLat = await request(app).get('/api/air-quality?lat=95&lon=0');
      expect(badLat.status).toBe(400);

      const badLon = await request(app).get('/api/air-quality?lat=10&lon=-185');
      expect(badLon.status).toBe(400);

      const nanLat = await request(app).get('/api/air-quality?lat=abc&lon=10');
      expect(nanLat.status).toBe(400);
    });

    it('returns structured AirQualityReport for valid coordinates', async () => {
      const res = await request(app).get('/api/air-quality?lat=51.5074&lon=-0.1278&name=London&country=United%20Kingdom');
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({
        usAqi: 68,
        source: 'open-meteo',
        location: { name: 'London', country: 'United Kingdom' },
      });
      expect(res.body.pollutants).toHaveLength(6);
      expect(res.body.advisories).toHaveLength(5);
    });
  });

  describe('POST /api/ai/chat & /api/ai/briefing', () => {
    it('rejects empty AI chat message with 400', async () => {
      const res = await request(app).post('/api/ai/chat').send({
        message: '   ',
        profile: 'general',
        report: createSampleReport(),
      });

      expect(res.status).toBe(400);
      expect(res.body.error).toBe('Validation error');
    });

    it('returns deterministic expert-engine reply when GEMINI_API_KEY is absent', async () => {
      const res = await request(app).post('/api/ai/chat').send({
        message: 'Is it safe to go for a 5km run right now?',
        profile: 'outdoor_athlete',
        report: createSampleReport(),
      });

      expect(res.status).toBe(200);
      expect(res.body.provider).toBe('expert-engine');
      expect(typeof res.body.reply).toBe('string');
      expect(res.body.reply.length).toBeGreaterThan(20);
    });

    it('returns structured AI briefing from expert-engine fallback', async () => {
      const res = await request(app).post('/api/ai/briefing').send({
        profile: 'sensitive_respiratory',
        report: createSampleReport(),
      });

      expect(res.status).toBe(200);
      expect(res.body.provider).toBe('expert-engine');
      expect(typeof res.body.headline).toBe('string');
      expect(Array.isArray(res.body.actionPlan)).toBe(true);
    });
  });

  it('returns 404 for unknown API routes', async () => {
    const res = await request(app).get('/api/does-not-exist');
    expect(res.status).toBe(404);
  });
});
