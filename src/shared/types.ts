/**
 * Shared TypeScript contracts for Urban Air Quality Assistant.
 */

/** US EPA AQI category key. */
export type AqiCategoryKey =
  | 'good'
  | 'moderate'
  | 'sensitive'
  | 'unhealthy'
  | 'very_unhealthy'
  | 'hazardous';

/** Accessible display metadata for a classified US AQI category. */
export interface AqiCategoryInfo {
  key: AqiCategoryKey;
  label: string;
  range: string;
  color: string;
  bgColor: string;
  textColor: string;
  description: string;
  iconName: 'check-circle' | 'info' | 'alert-triangle' | 'shield-alert' | 'flame' | 'skull';
}

/** Supported atmospheric pollutant keys tracked by the assistant. */
export type PollutantKey = 'pm2_5' | 'pm10' | 'no2' | 'o3' | 'so2' | 'co';

/** Measured pollutant concentration normalized against WHO 2021 guidelines. */
export interface PollutantReading {
  key: PollutantKey;
  name: string;
  formula: string;
  value: number;
  unit: string;
  whoGuideline24h: number;
  percentOfWhoLimit: number;
  status: 'within_limit' | 'elevated' | 'high';
  healthNote: string;
}

/** Single hourly point in the 24-hour air quality forecast series. */
export interface HourlyForecastPoint {
  time: string;
  usAqi: number;
  pm2_5: number;
  pm10: number;
  no2: number;
  o3: number;
}

/** Target urban population risk profile for personalized health advisories. */
export type RiskProfile =
  | 'general'
  | 'sensitive_respiratory'
  | 'children_elderly'
  | 'outdoor_athlete'
  | 'daily_commuter';

/** Actionable health guidance tailored to a specific population risk profile. */
export interface HealthAdvisory {
  profile: RiskProfile;
  title: string;
  riskLevel: 'Low' | 'Moderate' | 'Elevated' | 'High' | 'Severe';
  summary: string;
  actions: string[];
  maskRecommendation: string;
}

/** Cleanest contiguous 3-hour outdoor window in the upcoming forecast. */
export interface OutdoorWindow {
  startTime: string;
  endTime: string;
  averageAqi: number;
  qualityLabel: string;
}

/** Geocoded urban location metadata. */
export interface CityLocation {
  id: string;
  name: string;
  country: string;
  admin1?: string;
  latitude: number;
  longitude: number;
  timezone?: string;
}

/** Complete air quality report returned by the backend API. */
export interface AirQualityReport {
  location: CityLocation;
  timestamp: string;
  source: 'open-meteo' | 'fallback-baseline';
  cached: boolean;
  usAqi: number;
  europeanAqi: number;
  category: AqiCategoryInfo;
  dominantPollutant: PollutantKey;
  uvIndex: number;
  pollutants: PollutantReading[];
  hourlyForecast: HourlyForecastPoint[];
  bestOutdoorWindow: OutdoorWindow | null;
  advisories: HealthAdvisory[];
}

/** Single chat turn in the AI Air Quality Advisor conversation. */
export interface AiChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  provider?: 'gemini' | 'expert-engine';
}

/** Request payload for the AI advisor chat endpoint. */
export interface AiChatRequest {
  message: string;
  profile: RiskProfile;
  report: AirQualityReport;
  history?: Array<{ role: 'user' | 'assistant'; content: string }>;
}

/** Response payload from the AI advisor chat endpoint. */
export interface AiChatResponse {
  reply: string;
  provider: 'gemini' | 'expert-engine';
  model: string;
  generatedAt: string;
}

/** Structured AI-generated air quality briefing for a city and risk profile. */
export interface AiBriefingResponse {
  headline: string;
  summary: string;
  keyDrivers: string[];
  actionPlan: string[];
  provider: 'gemini' | 'expert-engine';
  model: string;
  generatedAt: string;
}
