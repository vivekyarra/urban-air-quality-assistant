import {
  buildPollutantReadings,
  classifyUsAqi,
  findBestOutdoorWindow,
  findDominantPollutant,
  generateHealthAdvisories,
} from '../shared/aqi.js';
import type {
  AirQualityReport,
  CityLocation,
  HourlyForecastPoint,
  PollutantKey,
} from '../shared/types.js';
import { TtlCache } from './cache.js';

const ALLOWED_EXTERNAL_HOSTS = new Set([
  'air-quality-api.open-meteo.com',
  'geocoding-api.open-meteo.com',
]);

const UPSTREAM_TIMEOUT_MS = 6000;

const citySearchCache = new TtlCache<CityLocation[]>(200, 60 * 60 * 1000);
const airQualityCache = new TtlCache<AirQualityReport>(200, 5 * 60 * 1000);

/**
 * Curated fallback list of major global cities used when upstream geocoding is unreachable.
 */
const FALLBACK_CITIES: CityLocation[] = [
  {
    id: 'fallback-new-delhi',
    name: 'New Delhi',
    country: 'India',
    admin1: 'Delhi',
    latitude: 28.6139,
    longitude: 77.209,
    timezone: 'Asia/Kolkata',
  },
  {
    id: 'fallback-london',
    name: 'London',
    country: 'United Kingdom',
    admin1: 'England',
    latitude: 51.5074,
    longitude: -0.1278,
    timezone: 'Europe/London',
  },
  {
    id: 'fallback-new-york',
    name: 'New York',
    country: 'United States',
    admin1: 'New York',
    latitude: 40.7128,
    longitude: -74.006,
    timezone: 'America/New_York',
  },
  {
    id: 'fallback-tokyo',
    name: 'Tokyo',
    country: 'Japan',
    admin1: 'Tokyo',
    latitude: 35.6762,
    longitude: 139.6503,
    timezone: 'Asia/Tokyo',
  },
  {
    id: 'fallback-bengaluru',
    name: 'Bengaluru',
    country: 'India',
    admin1: 'Karnataka',
    latitude: 12.9716,
    longitude: 77.5946,
    timezone: 'Asia/Kolkata',
  },
  {
    id: 'fallback-beijing',
    name: 'Beijing',
    country: 'China',
    admin1: 'Beijing',
    latitude: 39.9042,
    longitude: 116.4074,
    timezone: 'Asia/Shanghai',
  },
  {
    id: 'fallback-paris',
    name: 'Paris',
    country: 'France',
    admin1: 'Île-de-France',
    latitude: 48.8566,
    longitude: 2.3522,
    timezone: 'Europe/Paris',
  },
  {
    id: 'fallback-los-angeles',
    name: 'Los Angeles',
    country: 'United States',
    admin1: 'California',
    latitude: 34.0522,
    longitude: -118.2437,
    timezone: 'America/Los_Angeles',
  },
  {
    id: 'fallback-singapore',
    name: 'Singapore',
    country: 'Singapore',
    latitude: 1.3521,
    longitude: 103.8198,
    timezone: 'Asia/Singapore',
  },
  {
    id: 'fallback-sao-paulo',
    name: 'São Paulo',
    country: 'Brazil',
    admin1: 'São Paulo',
    latitude: -23.5505,
    longitude: -46.6333,
    timezone: 'America/Sao_Paulo',
  },
];

interface OpenMeteoGeocodingResult {
  id?: number;
  name?: string;
  country?: string;
  admin1?: string;
  latitude?: number;
  longitude?: number;
  timezone?: string;
}

interface OpenMeteoGeocodingResponse {
  results?: OpenMeteoGeocodingResult[];
}

interface OpenMeteoCurrentAirQuality {
  time?: string;
  pm10?: number | null;
  pm2_5?: number | null;
  carbon_monoxide?: number | null;
  nitrogen_dioxide?: number | null;
  sulphur_dioxide?: number | null;
  ozone?: number | null;
  us_aqi?: number | null;
  european_aqi?: number | null;
  uv_index?: number | null;
}

interface OpenMeteoHourlyAirQuality {
  time?: string[];
  pm10?: Array<number | null>;
  pm2_5?: Array<number | null>;
  carbon_monoxide?: Array<number | null>;
  nitrogen_dioxide?: Array<number | null>;
  sulphur_dioxide?: Array<number | null>;
  ozone?: Array<number | null>;
  us_aqi?: Array<number | null>;
  european_aqi?: Array<number | null>;
  uv_index?: Array<number | null>;
}

interface OpenMeteoAirQualityResponse {
  timezone?: string;
  current?: OpenMeteoCurrentAirQuality;
  hourly?: OpenMeteoHourlyAirQuality;
}

/**
 * Enforce SSRF allowlist on all outbound HTTP requests.
 */
function assertAllowedUrl(rawUrl: string): URL {
  const parsed = new URL(rawUrl);
  const hasCredentials = Boolean(parsed.username || parsed.password);
  const hasDisallowedPort = parsed.port !== '' && parsed.port !== '443';
  if (
    parsed.protocol !== 'https:' ||
    !ALLOWED_EXTERNAL_HOSTS.has(parsed.hostname) ||
    hasCredentials ||
    hasDisallowedPort
  ) {
    throw new Error(`Blocked outbound request to disallowed host: ${parsed.hostname}`);
  }
  return parsed;
}

/**
 * Execute an SSRF-hardened GET request against an allowlisted HTTPS endpoint.
 */
async function fetchAllowlistedJson<T>(endpoint: URL, label: string): Promise<T> {
  const safeUrl = assertAllowedUrl(endpoint.toString());
  const response = await fetch(safeUrl.toString(), {
    method: 'GET',
    headers: { Accept: 'application/json' },
    redirect: 'error',
    signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
  });

  if (!response.ok) {
    throw new Error(`${label} upstream responded with ${response.status}`);
  }

  return (await response.json()) as T;
}

function safeNumber(value: number | null | undefined, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function filterFallbackCities(query: string): CityLocation[] {
  const normalized = query.trim().toLowerCase();
  const matches = FALLBACK_CITIES.filter((city) => {
    const haystack = `${city.name} ${city.country} ${city.admin1 ?? ''}`.toLowerCase();
    return haystack.includes(normalized);
  });
  return matches.length > 0 ? matches : FALLBACK_CITIES.slice(0, 5);
}

/**
 * Search cities using Open-Meteo Geocoding API with 1-hour caching and curated fallback.
 */
export async function searchCities(query: string): Promise<CityLocation[]> {
  const cacheKey = query.trim().toLowerCase();
  const cached = citySearchCache.get(cacheKey);
  if (cached) {
    return cached;
  }

  const endpoint = new URL('https://geocoding-api.open-meteo.com/v1/search');
  endpoint.searchParams.set('name', query.trim());
  endpoint.searchParams.set('count', '8');
  endpoint.searchParams.set('language', 'en');
  endpoint.searchParams.set('format', 'json');

  try {
    const data = await fetchAllowlistedJson<OpenMeteoGeocodingResponse>(endpoint, 'Geocoding');
    const rawResults = Array.isArray(data.results) ? data.results : [];

    const cities: CityLocation[] = rawResults
      .filter(
        (item): item is OpenMeteoGeocodingResult & {
          name: string;
          latitude: number;
          longitude: number;
        } =>
          typeof item.name === 'string' &&
          typeof item.latitude === 'number' &&
          typeof item.longitude === 'number'
      )
      .map((item) => ({
        id: String(item.id ?? `${item.latitude.toFixed(3)},${item.longitude.toFixed(3)}`),
        name: item.name,
        country: item.country ?? 'Unknown',
        admin1: item.admin1,
        latitude: item.latitude,
        longitude: item.longitude,
        timezone: item.timezone,
      }));

    citySearchCache.set(cacheKey, cities);
    return cities;
  } catch {
    return filterFallbackCities(query);
  }
}

function buildBaselineReport(location: CityLocation): AirQualityReport {
  // Deterministic urban baseline seeded from coordinates so fallback output is consistent per city
  const seed = Math.abs(Math.round((location.latitude * 17 + location.longitude * 31) * 10)) % 100;
  const baseAqi = 42 + (seed % 68);
  const rawPollutants: Record<PollutantKey, number> = {
    pm2_5: Number((10 + (seed % 26) * 0.9).toFixed(1)),
    pm10: Number((22 + (seed % 34) * 1.1).toFixed(1)),
    no2: Number((18 + (seed % 24) * 0.8).toFixed(1)),
    o3: Number((48 + (seed % 38) * 0.9).toFixed(1)),
    so2: Number((6 + (seed % 14) * 0.6).toFixed(1)),
    co: Number((320 + (seed % 25) * 18).toFixed(1)),
  };

  const pollutants = buildPollutantReadings(rawPollutants);
  const dominantPollutant = findDominantPollutant(pollutants);
  const category = classifyUsAqi(baseAqi);

  const now = new Date();
  now.setMinutes(0, 0, 0);

  const hourlyForecast: HourlyForecastPoint[] = Array.from({ length: 24 }, (_, idx) => {
    const pointTime = new Date(now.getTime() + idx * 60 * 60 * 1000);
    const hourOfDay = pointTime.getUTCHours();
    // Simulate realistic diurnal dip overnight/early morning and rush-hour peak
    const diurnalOffset = Math.round(Math.sin(((hourOfDay - 5) / 24) * Math.PI * 2) * 14);
    const pointAqi = Math.max(18, baseAqi + diurnalOffset);

    return {
      time: pointTime.toISOString(),
      usAqi: pointAqi,
      pm2_5: Number(Math.max(4, rawPollutants.pm2_5 + diurnalOffset * 0.3).toFixed(1)),
      pm10: Number(Math.max(8, rawPollutants.pm10 + diurnalOffset * 0.45).toFixed(1)),
      no2: Number(Math.max(6, rawPollutants.no2 + diurnalOffset * 0.28).toFixed(1)),
      o3: Number(Math.max(15, rawPollutants.o3 - diurnalOffset * 0.2).toFixed(1)),
    };
  });

  return {
    location,
    timestamp: new Date().toISOString(),
    source: 'fallback-baseline',
    cached: false,
    usAqi: baseAqi,
    europeanAqi: Math.round(baseAqi * 0.88),
    category,
    dominantPollutant,
    uvIndex: 3.2,
    pollutants,
    hourlyForecast,
    bestOutdoorWindow: findBestOutdoorWindow(hourlyForecast),
    advisories: generateHealthAdvisories(baseAqi, dominantPollutant),
  };
}

function extractHourlyForecast(
  hourly: OpenMeteoHourlyAirQuality | undefined,
  currentTimeIso?: string
): HourlyForecastPoint[] {
  if (!hourly || !Array.isArray(hourly.time) || hourly.time.length === 0) {
    return [];
  }

  const times = hourly.time;
  let startIndex = 0;

  if (currentTimeIso) {
    const currentPrefix = currentTimeIso.slice(0, 13);
    const foundIdx = times.findIndex((t) => t.startsWith(currentPrefix));
    if (foundIdx >= 0) {
      startIndex = foundIdx;
    }
  }

  const endIndex = Math.min(times.length, startIndex + 24);
  const points: HourlyForecastPoint[] = [];

  for (let i = startIndex; i < endIndex; i++) {
    const time = times[i];
    if (!time) continue;

    points.push({
      time,
      usAqi: Math.round(safeNumber(hourly.us_aqi?.[i], 0)),
      pm2_5: Number(safeNumber(hourly.pm2_5?.[i], 0).toFixed(1)),
      pm10: Number(safeNumber(hourly.pm10?.[i], 0).toFixed(1)),
      no2: Number(safeNumber(hourly.nitrogen_dioxide?.[i], 0).toFixed(1)),
      o3: Number(safeNumber(hourly.ozone?.[i], 0).toFixed(1)),
    });
  }

  return points;
}

/**
 * Fetch real-time and 24-hour forecast air quality data for a location,
 * with 5-minute coordinate caching and deterministic baseline fallback.
 */
export async function getAirQuality(location: CityLocation): Promise<AirQualityReport> {
  const cacheKey = `${location.latitude.toFixed(2)},${location.longitude.toFixed(2)}`;
  const cached = airQualityCache.get(cacheKey);
  if (cached) {
    return { ...cached, cached: true };
  }

  const endpoint = new URL('https://air-quality-api.open-meteo.com/v1/air-quality');
  endpoint.searchParams.set('latitude', location.latitude.toString());
  endpoint.searchParams.set('longitude', location.longitude.toString());
  endpoint.searchParams.set(
    'hourly',
    'pm10,pm2_5,carbon_monoxide,nitrogen_dioxide,sulphur_dioxide,ozone,us_aqi,european_aqi,uv_index'
  );
  endpoint.searchParams.set(
    'current',
    'pm10,pm2_5,carbon_monoxide,nitrogen_dioxide,sulphur_dioxide,ozone,us_aqi,european_aqi,uv_index'
  );
  endpoint.searchParams.set('timezone', 'auto');
  endpoint.searchParams.set('forecast_days', '2');

  try {
    const data = await fetchAllowlistedJson<OpenMeteoAirQualityResponse>(endpoint, 'Air quality');
    if (!data.current) {
      throw new Error('Air quality upstream payload missing current block');
    }

    const current = data.current;
    const rawPollutants: Record<PollutantKey, number> = {
      pm2_5: safeNumber(current.pm2_5),
      pm10: safeNumber(current.pm10),
      no2: safeNumber(current.nitrogen_dioxide),
      o3: safeNumber(current.ozone),
      so2: safeNumber(current.sulphur_dioxide),
      co: safeNumber(current.carbon_monoxide),
    };

    const usAqi = Math.round(safeNumber(current.us_aqi));
    const europeanAqi = Math.round(safeNumber(current.european_aqi));
    const uvIndex = Number(safeNumber(current.uv_index).toFixed(1));
    const pollutants = buildPollutantReadings(rawPollutants);
    const dominantPollutant = findDominantPollutant(pollutants);
    const category = classifyUsAqi(usAqi);
    const hourlyForecast = extractHourlyForecast(data.hourly, current.time);
    const bestOutdoorWindow = findBestOutdoorWindow(hourlyForecast);
    const advisories = generateHealthAdvisories(usAqi, dominantPollutant);

    const report: AirQualityReport = {
      location: {
        ...location,
        timezone: location.timezone ?? data.timezone,
      },
      timestamp: new Date().toISOString(),
      source: 'open-meteo',
      cached: false,
      usAqi,
      europeanAqi,
      category,
      dominantPollutant,
      uvIndex,
      pollutants,
      hourlyForecast,
      bestOutdoorWindow,
      advisories,
    };

    airQualityCache.set(cacheKey, report);
    return report;
  } catch {
    const fallback = buildBaselineReport(location);
    airQualityCache.set(cacheKey, fallback);
    return fallback;
  }
}
