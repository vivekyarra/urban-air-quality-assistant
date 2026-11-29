/**
 * Shared TypeScript contracts for Urban Air Quality Assistant.
 */

export type AqiCategoryKey =
  | 'good'
  | 'moderate'
  | 'sensitive'
  | 'unhealthy'
  | 'very_unhealthy'
  | 'hazardous';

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

export type PollutantKey = 'pm2_5' | 'pm10' | 'no2' | 'o3' | 'so2' | 'co';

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

export interface HourlyForecastPoint {
  time: string;
  usAqi: number;
  pm2_5: number;
  pm10: number;
  no2: number;
  o3: number;
}

export type RiskProfile =
  | 'general'
  | 'sensitive_respiratory'
  | 'children_elderly'
  | 'outdoor_athlete'
  | 'daily_commuter';

export interface HealthAdvisory {
  profile: RiskProfile;
  title: string;
  riskLevel: 'Low' | 'Moderate' | 'Elevated' | 'High' | 'Severe';
  summary: string;
  actions: string[];
  maskRecommendation: string;
}

export interface OutdoorWindow {
  startTime: string;
  endTime: string;
  averageAqi: number;
  qualityLabel: string;
}

export interface CityLocation {
  id: string;
  name: string;
  country: string;
  admin1?: string;
  latitude: number;
  longitude: number;
  timezone?: string;
}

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

export interface AiChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  provider?: 'gemini' | 'expert-engine';
}

export interface AiChatRequest {
  message: string;
  profile: RiskProfile;
  report: AirQualityReport;
  history?: Array<{ role: 'user' | 'assistant'; content: string }>;
}

export interface AiChatResponse {
  reply: string;
  provider: 'gemini' | 'expert-engine';
  model: string;
  generatedAt: string;
}

export interface AiBriefingResponse {
  headline: string;
  summary: string;
  keyDrivers: string[];
  actionPlan: string[];
  provider: 'gemini' | 'expert-engine';
  model: string;
  generatedAt: string;
}
