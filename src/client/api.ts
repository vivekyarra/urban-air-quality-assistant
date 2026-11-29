import {
  buildPollutantReadings,
  classifyUsAqi,
  findBestOutdoorWindow,
  findDominantPollutant,
  generateHealthAdvisories,
  POLLUTANT_META,
} from '@shared/aqi';
import type {
  AiBriefingResponse,
  AiChatRequest,
  AiChatResponse,
  AirQualityReport,
  CityLocation,
  HourlyForecastPoint,
  RiskProfile,
} from '@shared/types';

export class ApiError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

async function parseErrorMessage(response: Response): Promise<string> {
  try {
    const data = (await response.json()) as { error?: string; message?: string };
    return data.error ?? data.message ?? `Request failed with status ${response.status}`;
  } catch {
    return `Request failed with status ${response.status}`;
  }
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...init?.headers,
    },
  });

  if (!response.ok) {
    throw new ApiError(await parseErrorMessage(response), response.status);
  }

  return (await response.json()) as T;
}

function shouldFallbackToStatic(err: unknown): boolean {
  if (err instanceof DOMException && err.name === 'AbortError') return false;
  if (err instanceof ApiError) {
    return err.status === 404 || err.status === 405 || err.status >= 500;
  }
  return true;
}

async function searchCitiesDirect(query: string, signal?: AbortSignal): Promise<CityLocation[]> {
  const url = new URL('https://geocoding-api.open-meteo.com/v1/search');
  url.searchParams.set('name', query);
  url.searchParams.set('count', '6');
  url.searchParams.set('language', 'en');
  url.searchParams.set('format', 'json');

  const res = await fetch(url.toString(), { signal });
  if (!res.ok) return [];
  const data = (await res.json()) as {
    results?: Array<{
      id?: number;
      name: string;
      country?: string;
      admin1?: string;
      latitude: number;
      longitude: number;
      timezone?: string;
    }>;
  };
  return (data.results ?? []).map((item) => ({
    id: String(item.id ?? `${item.latitude.toFixed(2)},${item.longitude.toFixed(2)}`),
    name: item.name,
    country: item.country ?? 'Unknown',
    admin1: item.admin1,
    latitude: item.latitude,
    longitude: item.longitude,
    timezone: item.timezone,
  }));
}

async function fetchAirQualityDirect(
  location: Pick<CityLocation, 'latitude' | 'longitude'> &
    Partial<Pick<CityLocation, 'id' | 'name' | 'country' | 'admin1' | 'timezone'>>,
  signal?: AbortSignal
): Promise<AirQualityReport> {
  const url = new URL('https://air-quality-api.open-meteo.com/v1/air-quality');
  url.searchParams.set('latitude', String(location.latitude));
  url.searchParams.set('longitude', String(location.longitude));
  url.searchParams.set(
    'current',
    'pm10,pm2_5,carbon_monoxide,nitrogen_dioxide,sulphur_dioxide,ozone,us_aqi,european_aqi,uv_index'
  );
  url.searchParams.set(
    'hourly',
    'pm10,pm2_5,nitrogen_dioxide,ozone,us_aqi'
  );
  url.searchParams.set('timezone', 'auto');
  url.searchParams.set('forecast_days', '2');

  const res = await fetch(url.toString(), { signal });
  if (!res.ok) {
    throw new ApiError('Failed to fetch air quality data from Open-Meteo', res.status);
  }

  const data = (await res.json()) as {
    current?: {
      time?: string;
      pm10?: number;
      pm2_5?: number;
      carbon_monoxide?: number;
      nitrogen_dioxide?: number;
      sulphur_dioxide?: number;
      ozone?: number;
      us_aqi?: number;
      european_aqi?: number;
      uv_index?: number;
    };
    hourly?: {
      time?: string[];
      pm10?: number[];
      pm2_5?: number[];
      nitrogen_dioxide?: number[];
      ozone?: number[];
      us_aqi?: number[];
    };
  };

  const current = data.current ?? {};
  const usAqi = Math.round(current.us_aqi ?? 50);
  const europeanAqi = Math.round(current.european_aqi ?? 30);
  const uvIndex = Number((current.uv_index ?? 0).toFixed(1));

  const pollutants = buildPollutantReadings({
    pm2_5: current.pm2_5 ?? 0,
    pm10: current.pm10 ?? 0,
    no2: current.nitrogen_dioxide ?? 0,
    o3: current.ozone ?? 0,
    so2: current.sulphur_dioxide ?? 0,
    co: current.carbon_monoxide ?? 0,
  });

  const dominantPollutant = findDominantPollutant(pollutants);
  const times = data.hourly?.time ?? [];
  const hourlyForecast: HourlyForecastPoint[] = times.slice(0, 24).map((time, idx) => ({
    time,
    usAqi: Math.round(data.hourly?.us_aqi?.[idx] ?? usAqi),
    pm2_5: Number((data.hourly?.pm2_5?.[idx] ?? 0).toFixed(1)),
    pm10: Number((data.hourly?.pm10?.[idx] ?? 0).toFixed(1)),
    no2: Number((data.hourly?.nitrogen_dioxide?.[idx] ?? 0).toFixed(1)),
    o3: Number((data.hourly?.ozone?.[idx] ?? 0).toFixed(1)),
  }));

  return {
    location: {
      id: location.id ?? `${location.latitude.toFixed(2)},${location.longitude.toFixed(2)}`,
      name: location.name ?? 'Selected Location',
      country: location.country ?? 'Coordinates',
      admin1: location.admin1,
      latitude: location.latitude,
      longitude: location.longitude,
      timezone: location.timezone,
    },
    timestamp: current.time ?? new Date().toISOString(),
    source: 'open-meteo',
    cached: false,
    usAqi,
    europeanAqi,
    category: classifyUsAqi(usAqi),
    dominantPollutant,
    uvIndex,
    pollutants,
    hourlyForecast,
    bestOutdoorWindow: findBestOutdoorWindow(hourlyForecast),
    advisories: generateHealthAdvisories(usAqi, dominantPollutant),
  };
}

function buildStaticBriefing(report: AirQualityReport, profile: RiskProfile): AiBriefingResponse {
  const top = report.pollutants.find((p) => p.key === report.dominantPollutant) ?? report.pollutants[0];
  const advisory = report.advisories.find((a) => a.profile === profile) ?? report.advisories[0];
  const windowText = report.bestOutdoorWindow
    ? `Best 3h outdoor window: ${report.bestOutdoorWindow.startTime.slice(11, 16)}–${report.bestOutdoorWindow.endTime.slice(11, 16)} (avg AQI ${report.bestOutdoorWindow.averageAqi}).`
    : 'Monitor hourly forecast before prolonged outdoor activity.';

  return {
    headline: `${report.location.name}: ${report.category.label} Air Quality (US AQI ${report.usAqi})`,
    summary: `${advisory?.summary ?? report.category.description} ${windowText}`,
    keyDrivers: [
      top
        ? `Primary driver: ${top.formula} at ${top.value} ${top.unit} (${top.percentOfWhoLimit}% of WHO 24h guideline).`
        : `Primary driver: ${POLLUTANT_META[report.dominantPollutant].formula}.`,
      `European AQI is ${report.europeanAqi} with UV Index ${report.uvIndex}.`,
    ],
    actionPlan: advisory?.actions ?? ['Check local AQI trends before outdoor exercise.'],
    provider: 'expert-engine',
    model: 'urban-air-expert-v1',
    generatedAt: new Date().toISOString(),
  };
}

function buildStaticChatReply(payload: AiChatRequest): AiChatResponse {
  const { message, profile, report } = payload;
  const q = message.toLowerCase();
  const top = report.pollutants.find((p) => p.key === report.dominantPollutant) ?? report.pollutants[0];
  const advisory = report.advisories.find((a) => a.profile === profile) ?? report.advisories[0];

  const lines: string[] = [];
  if (q.includes('jog') || q.includes('run') || q.includes('exercise') || q.includes('outside')) {
    lines.push(
      report.usAqi <= 100
        ? `In ${report.location.name}, current US AQI is ${report.usAqi} (${report.category.label}), which is generally suitable for outdoor exercise.`
        : `In ${report.location.name}, US AQI is ${report.usAqi} (${report.category.label}). Consider moving high-intensity cardio indoors.`
    );
    if (report.bestOutdoorWindow) {
      lines.push(
        `Cleanest 3-hour window: ${report.bestOutdoorWindow.startTime.slice(11, 16)}–${report.bestOutdoorWindow.endTime.slice(11, 16)} (avg AQI ${report.bestOutdoorWindow.averageAqi}).`
      );
    }
  } else {
    lines.push(
      `${report.location.name} currently has US AQI ${report.usAqi} (${report.category.label}), driven primarily by ${top?.formula ?? POLLUTANT_META[report.dominantPollutant].formula}${top ? ` (${top.value} ${top.unit}, ${top.percentOfWhoLimit}% of WHO 24h limit)` : ''}.`
    );
  }

  if (advisory) {
    lines.push(`Guidance for ${advisory.title}: ${advisory.actions.join(' ')} ${advisory.maskRecommendation}`);
  }

  return {
    reply: lines.join('\n\n'),
    provider: 'expert-engine',
    model: 'urban-air-expert-v1',
    generatedAt: new Date().toISOString(),
  };
}

/**
 * Search cities by name using the backend geocoding proxy (with direct Open-Meteo fallback for static hosting).
 */
export async function searchCities(
  query: string,
  signal?: AbortSignal
): Promise<CityLocation[]> {
  const trimmed = query.trim();
  if (trimmed.length < 2) {
    return [];
  }

  const params = new URLSearchParams({ q: trimmed });
  try {
    const payload = await requestJson<
      CityLocation[] | { results?: CityLocation[]; cities?: CityLocation[] }
    >(`/api/cities/search?${params.toString()}`, { signal });

    if (Array.isArray(payload)) {
      return payload;
    }
    return payload.results ?? payload.cities ?? [];
  } catch (err) {
    if (!shouldFallbackToStatic(err)) throw err;
    return searchCitiesDirect(trimmed, signal);
  }
}

/**
 * Fetch real-time and 24h forecast air quality data for a city or coordinates.
 */
export async function fetchAirQuality(
  location: Pick<CityLocation, 'latitude' | 'longitude'> &
    Partial<Pick<CityLocation, 'id' | 'name' | 'country' | 'admin1' | 'timezone'>>,
  signal?: AbortSignal
): Promise<AirQualityReport> {
  const params = new URLSearchParams({
    lat: String(location.latitude),
    lon: String(location.longitude),
  });
  if (location.id) params.set('id', location.id);
  if (location.name) params.set('name', location.name);
  if (location.country) params.set('country', location.country);
  if (location.admin1) params.set('admin1', location.admin1);
  if (location.timezone) params.set('timezone', location.timezone);

  try {
    return await requestJson<AirQualityReport>(`/api/air-quality?${params.toString()}`, { signal });
  } catch (err) {
    if (!shouldFallbackToStatic(err)) throw err;
    return fetchAirQualityDirect(location, signal);
  }
}

/**
 * Generate a tailored AI health briefing for the active air quality report and risk profile.
 */
export async function fetchAiBriefing(
  report: AirQualityReport,
  profile: RiskProfile,
  signal?: AbortSignal
): Promise<AiBriefingResponse> {
  try {
    return await requestJson<AiBriefingResponse>('/api/ai/briefing', {
      method: 'POST',
      body: JSON.stringify({ report, profile }),
      signal,
    });
  } catch (err) {
    if (!shouldFallbackToStatic(err)) throw err;
    return buildStaticBriefing(report, profile);
  }
}

/**
 * Send a conversational air quality question to the Gen AI assistant.
 */
export async function sendAiChat(
  payload: AiChatRequest,
  signal?: AbortSignal
): Promise<AiChatResponse> {
  try {
    return await requestJson<AiChatResponse>('/api/ai/chat', {
      method: 'POST',
      body: JSON.stringify(payload),
      signal,
    });
  } catch (err) {
    if (!shouldFallbackToStatic(err)) throw err;
    return buildStaticChatReply(payload);
  }
}
