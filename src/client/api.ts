import type {
  AiBriefingResponse,
  AiChatRequest,
  AiChatResponse,
  AirQualityReport,
  CityLocation,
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

/**
 * Search cities by name using the backend geocoding proxy.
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
  const payload = await requestJson<
    CityLocation[] | { results?: CityLocation[]; cities?: CityLocation[] }
  >(`/api/cities/search?${params.toString()}`, { signal });

  if (Array.isArray(payload)) {
    return payload;
  }
  return payload.results ?? payload.cities ?? [];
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

  return requestJson<AirQualityReport>(`/api/air-quality?${params.toString()}`, { signal });
}

/**
 * Generate a tailored AI health briefing for the active air quality report and risk profile.
 */
export async function fetchAiBriefing(
  report: AirQualityReport,
  profile: RiskProfile,
  signal?: AbortSignal
): Promise<AiBriefingResponse> {
  return requestJson<AiBriefingResponse>('/api/ai/briefing', {
    method: 'POST',
    body: JSON.stringify({ report, profile }),
    signal,
  });
}

/**
 * Send a conversational air quality question to the Gen AI assistant.
 */
export async function sendAiChat(
  payload: AiChatRequest,
  signal?: AbortSignal
): Promise<AiChatResponse> {
  return requestJson<AiChatResponse>('/api/ai/chat', {
    method: 'POST',
    body: JSON.stringify(payload),
    signal,
  });
}
