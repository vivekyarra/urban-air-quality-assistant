import { z } from 'zod';
import { classifyUsAqi } from '../shared/aqi.js';
import type { AirQualityReport } from '../shared/types.js';

/**
 * Strip ASCII C0/C1 control characters and collapse runs of whitespace.
 */
export function sanitizeControlChars(value: string): string {
  return value
    .replace(/[\u0000-\u001F\u007F-\u009F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const safeLocationLabelSchema = z
  .string()
  .transform(sanitizeControlChars)
  .pipe(
    z
      .string()
      .min(1)
      .max(100)
      .regex(/^[^<>]*$/, 'Contains disallowed characters')
  );

const nonEmptyNumericParam = (schema: z.ZodNumber) =>
  z.preprocess((val) => (typeof val === 'string' && val.trim() === '' ? NaN : val), schema);

/**
 * Supported urban population risk profiles.
 */
export const riskProfileSchema = z.enum([
  'general',
  'sensitive_respiratory',
  'children_elderly',
  'outdoor_athlete',
  'daily_commuter',
]);

/**
 * Supported tracked pollutant keys.
 */
export const pollutantKeySchema = z.enum(['pm2_5', 'pm10', 'no2', 'o3', 'so2', 'co']);

/**
 * Query parameter validation for GET /api/air-quality.
 */
export const airQualityQuerySchema = z.object({
  lat: nonEmptyNumericParam(
    z.coerce.number().finite().min(-90, 'Latitude must be >= -90').max(90, 'Latitude must be <= 90')
  ),
  lon: nonEmptyNumericParam(
    z.coerce.number().finite().min(-180, 'Longitude must be >= -180').max(180, 'Longitude must be <= 180')
  ),
  name: safeLocationLabelSchema.optional(),
  country: safeLocationLabelSchema.optional(),
  admin1: safeLocationLabelSchema.optional(),
  timezone: z
    .string()
    .transform(sanitizeControlChars)
    .pipe(
      z
        .string()
        .min(1)
        .max(64)
        .regex(/^[A-Za-z0-9_/+ -]+$/, 'Timezone contains unsupported characters')
    )
    .optional(),
});

/**
 * Query parameter validation for GET /api/cities/search.
 */
export const citySearchQuerySchema = z.object({
  q: z
    .string()
    .transform(sanitizeControlChars)
    .pipe(
      z
        .string()
        .min(2, 'Search query must be at least 2 characters')
        .max(80, 'Search query must be at most 80 characters')
        .regex(/^[\p{L}\p{N}\s,.'-]+$/u, 'Search query contains unsupported characters')
        .refine((val) => !val.includes('..'), 'Search query contains unsupported sequence')
    ),
});

const cityLocationSchema = z.object({
  id: z.string().transform(sanitizeControlChars).pipe(z.string().min(1).max(120)),
  name: safeLocationLabelSchema,
  country: safeLocationLabelSchema,
  admin1: safeLocationLabelSchema.optional(),
  latitude: z.number().finite().min(-90).max(90),
  longitude: z.number().finite().min(-180).max(180),
  timezone: z.string().transform(sanitizeControlChars).pipe(z.string().min(1).max(64)).optional(),
});

const pollutantReadingSchema = z.object({
  key: pollutantKeySchema,
  name: z.string().trim().min(1).max(80),
  formula: z.string().trim().min(1).max(20),
  value: z.number().finite().min(0).max(100000),
  unit: z.string().trim().min(1).max(20),
  whoGuideline24h: z.number().finite().positive().max(100000),
  percentOfWhoLimit: z.number().finite().min(0).max(100000),
  status: z.enum(['within_limit', 'elevated', 'high']),
  healthNote: z.string().trim().min(1).max(300),
});

const outdoorWindowSchema = z.object({
  startTime: z.string().trim().min(1).max(64),
  endTime: z.string().trim().min(1).max(64),
  averageAqi: z.number().finite().min(0).max(1000),
  qualityLabel: z.string().trim().min(1).max(64),
});

const hourlyForecastPointSchema = z.object({
  time: z.string().trim().min(1).max(64),
  usAqi: z.number().finite().min(0).max(1000),
  pm2_5: z.number().finite().min(0).max(10000),
  pm10: z.number().finite().min(0).max(10000),
  no2: z.number().finite().min(0).max(10000),
  o3: z.number().finite().min(0).max(10000),
});

const categoryInfoSchema = z.object({
  key: z.enum(['good', 'moderate', 'sensitive', 'unhealthy', 'very_unhealthy', 'hazardous']),
  label: z.string().trim().min(1).max(64),
  range: z.string().trim().min(1).max(32),
  color: z.string().trim().min(1).max(32),
  bgColor: z.string().trim().min(1).max(32),
  textColor: z.string().trim().min(1).max(32),
  description: z.string().trim().min(1).max(300),
  iconName: z.enum(['check-circle', 'info', 'alert-triangle', 'shield-alert', 'flame', 'skull']),
});

const healthAdvisorySchema = z.object({
  profile: riskProfileSchema,
  title: z.string().trim().min(1).max(100),
  riskLevel: z.enum(['Low', 'Moderate', 'Elevated', 'High', 'Severe']),
  summary: z.string().trim().min(1).max(300),
  actions: z.array(z.string().trim().min(1).max(300)).max(10),
  maskRecommendation: z.string().trim().min(1).max(300),
});

/**
 * Validated AirQualityReport payload for AI endpoints.
 */
export const reportPayloadSchema = z
  .object({
    location: cityLocationSchema,
    timestamp: z.string().trim().min(1).max(64).optional(),
    source: z.enum(['open-meteo', 'fallback-baseline']).optional(),
    cached: z.boolean().optional(),
    usAqi: z.number().finite().min(0).max(1000),
    europeanAqi: z.number().finite().min(0).max(1000).optional(),
    category: categoryInfoSchema.optional(),
    dominantPollutant: pollutantKeySchema,
    uvIndex: z.number().finite().min(0).max(25).optional(),
    pollutants: z.array(pollutantReadingSchema).max(10),
    hourlyForecast: z.array(hourlyForecastPointSchema).max(72).optional(),
    bestOutdoorWindow: outdoorWindowSchema.nullable(),
    advisories: z.array(healthAdvisorySchema).max(10).optional(),
  })
  .transform((raw): AirQualityReport => ({
    location: raw.location,
    timestamp: raw.timestamp ?? new Date().toISOString(),
    source: raw.source ?? 'open-meteo',
    cached: raw.cached ?? false,
    usAqi: raw.usAqi,
    europeanAqi: raw.europeanAqi ?? Math.round(raw.usAqi * 0.85),
    category: raw.category ?? classifyUsAqi(raw.usAqi),
    dominantPollutant: raw.dominantPollutant,
    uvIndex: raw.uvIndex ?? 0,
    pollutants: raw.pollutants,
    hourlyForecast: raw.hourlyForecast ?? [],
    bestOutdoorWindow: raw.bestOutdoorWindow,
    advisories: raw.advisories ?? [],
  }));

const chatHistoryItemSchema = z.object({
  role: z.enum(['user', 'assistant']),
  content: z.string().transform(sanitizeControlChars).pipe(z.string().min(1).max(1500)),
});

/**
 * Request body validation for POST /api/ai/chat.
 */
export const aiChatBodySchema = z.object({
  message: z
    .string()
    .transform(sanitizeControlChars)
    .pipe(z.string().min(1, 'Message cannot be empty').max(600, 'Message must be 600 characters or fewer')),
  profile: riskProfileSchema,
  report: reportPayloadSchema,
  history: z.array(chatHistoryItemSchema).max(10).optional(),
});

/**
 * Request body validation for POST /api/ai/briefing.
 */
export const aiBriefingBodySchema = z.object({
  profile: riskProfileSchema,
  report: reportPayloadSchema,
});
