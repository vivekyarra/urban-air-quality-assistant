import type {
  AqiCategoryInfo,
  HealthAdvisory,
  HourlyForecastPoint,
  OutdoorWindow,
  PollutantKey,
  PollutantReading,
  RiskProfile,
} from './types.js';

interface PollutantMetadata {
  name: string;
  formula: string;
  unit: string;
  whoGuideline24h: number;
  healthNote: string;
}

interface AqiCategoryThreshold {
  max: number;
  info: AqiCategoryInfo;
}

/**
 * Clamp a numeric input to a finite non-negative number (returns 0 for NaN/Infinity/negative).
 */
function sanitizeNonNegative(value: number | undefined): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return 0;
  }
  return Math.max(0, value);
}

/**
 * WHO 2021 Air Quality Guideline reference thresholds (24-hour or 8-hour peak mean).
 * CO is converted/evaluated in ug/m3 (WHO 24h guideline = 4000 ug/m3).
 */
export const POLLUTANT_META: Record<PollutantKey, PollutantMetadata> = {
  pm2_5: {
    name: 'Fine Particulate Matter',
    formula: 'PM2.5',
    unit: 'µg/m³',
    whoGuideline24h: 15,
    healthNote: 'Penetrates deep into alveoli and bloodstream; primary driver of cardiovascular and respiratory stress.',
  },
  pm10: {
    name: 'Coarse Particulate Matter',
    formula: 'PM10',
    unit: 'µg/m³',
    whoGuideline24h: 45,
    healthNote: 'Road dust, construction, and pollen particles that irritate upper airways and eyes.',
  },
  no2: {
    name: 'Nitrogen Dioxide',
    formula: 'NO₂',
    unit: 'µg/m³',
    whoGuideline24h: 25,
    healthNote: 'Traffic and combustion indicator; inflames airways and increases asthma susceptibility.',
  },
  o3: {
    name: 'Ground-Level Ozone',
    formula: 'O₃',
    unit: 'µg/m³',
    whoGuideline24h: 100,
    healthNote: 'Photochemical smog peaking on sunny afternoons; reduces lung capacity during exercise.',
  },
  so2: {
    name: 'Sulfur Dioxide',
    formula: 'SO₂',
    unit: 'µg/m³',
    whoGuideline24h: 40,
    healthNote: 'Industrial and fossil-fuel emission; triggers bronchoconstriction in sensitive individuals.',
  },
  co: {
    name: 'Carbon Monoxide',
    formula: 'CO',
    unit: 'µg/m³',
    whoGuideline24h: 4000,
    healthNote: 'Incomplete combustion gas; reduces oxygen delivery in dense traffic corridors.',
  },
};

const AQI_CATEGORY_THRESHOLDS: readonly AqiCategoryThreshold[] = [
  {
    max: 50,
    info: {
      key: 'good',
      label: 'Good',
      range: '0–50',
      color: '#0f766e',
      bgColor: '#ccfbf1',
      textColor: '#134e4a',
      description: 'Air quality is satisfactory with minimal health risk.',
      iconName: 'check-circle',
    },
  },
  {
    max: 100,
    info: {
      key: 'moderate',
      label: 'Moderate',
      range: '51–100',
      color: '#b45309',
      bgColor: '#fef3c7',
      textColor: '#78350f',
      description: 'Acceptable air quality; unusually sensitive individuals should monitor symptoms.',
      iconName: 'info',
    },
  },
  {
    max: 150,
    info: {
      key: 'sensitive',
      label: 'Unhealthy for Sensitive Groups',
      range: '101–150',
      color: '#c2410c',
      bgColor: '#ffedd5',
      textColor: '#7c2d12',
      description: 'Sensitive groups (asthma, children, elderly) may experience respiratory effects.',
      iconName: 'alert-triangle',
    },
  },
  {
    max: 200,
    info: {
      key: 'unhealthy',
      label: 'Unhealthy',
      range: '151–200',
      color: '#b91c1c',
      bgColor: '#fee2e2',
      textColor: '#7f1d1d',
      description: 'Everyone may begin to experience adverse health effects.',
      iconName: 'shield-alert',
    },
  },
  {
    max: 300,
    info: {
      key: 'very_unhealthy',
      label: 'Very Unhealthy',
      range: '201–300',
      color: '#7e22ce',
      bgColor: '#f3e8ff',
      textColor: '#581c87',
      description: 'Health alert: increased risk of serious respiratory and cardiac symptoms.',
      iconName: 'flame',
    },
  },
];

const HAZARDOUS_CATEGORY: AqiCategoryInfo = {
  key: 'hazardous',
  label: 'Hazardous',
  range: '301+',
  color: '#881337',
  bgColor: '#ffe4e6',
  textColor: '#4c0519',
  description: 'Health emergency: everyone should avoid outdoor exertion.',
  iconName: 'skull',
};

/**
 * Classify a US EPA AQI value (0-500+) into accessible category metadata.
 * Non-finite or negative values are safely clamped to 0 ("Good").
 */
export function classifyUsAqi(aqi: number): AqiCategoryInfo {
  const safeAqi = sanitizeNonNegative(aqi);
  const matched = AQI_CATEGORY_THRESHOLDS.find((entry) => safeAqi <= entry.max);
  return matched ? matched.info : HAZARDOUS_CATEGORY;
}

/**
 * Build structured pollutant readings normalized against WHO 2021 guidelines.
 */
export function buildPollutantReadings(raw: Record<PollutantKey, number>): PollutantReading[] {
  const keys: PollutantKey[] = ['pm2_5', 'pm10', 'no2', 'o3', 'so2', 'co'];

  return keys.map((key) => {
    const meta = POLLUTANT_META[key];
    const value = Number(sanitizeNonNegative(raw[key]).toFixed(1));
    const percentOfWhoLimit = Math.round((value / meta.whoGuideline24h) * 100);

    let status: PollutantReading['status'] = 'within_limit';
    if (percentOfWhoLimit > 150) {
      status = 'high';
    } else if (percentOfWhoLimit > 100) {
      status = 'elevated';
    }

    return {
      key,
      name: meta.name,
      formula: meta.formula,
      value,
      unit: meta.unit,
      whoGuideline24h: meta.whoGuideline24h,
      percentOfWhoLimit,
      status,
      healthNote: meta.healthNote,
    };
  });
}

/**
 * Identify the dominant pollutant based on highest percentage relative to WHO 2021 limits.
 * Defaults to `'pm2_5'` when the input array is empty.
 */
export function findDominantPollutant(pollutants: PollutantReading[]): PollutantKey {
  const first = pollutants[0];
  if (!first) return 'pm2_5';

  let top = first;
  for (const item of pollutants) {
    if (Number.isFinite(item.percentOfWhoLimit) && item.percentOfWhoLimit > top.percentOfWhoLimit) {
      top = item;
    }
  }
  return top.key;
}

/**
 * Find the cleanest 3-hour outdoor window in the upcoming 24h forecast.
 * Returns `null` if fewer than 3 hourly points are available.
 */
export function findBestOutdoorWindow(hourly: HourlyForecastPoint[]): OutdoorWindow | null {
  if (hourly.length < 3) return null;

  let bestStartIdx = 0;
  let bestAvg = Number.POSITIVE_INFINITY;

  const limit = Math.min(hourly.length, 24) - 2;
  for (let i = 0; i < limit; i++) {
    const a = hourly[i];
    const b = hourly[i + 1];
    const c = hourly[i + 2];
    if (!a || !b || !c) continue;

    const avg =
      (sanitizeNonNegative(a.usAqi) + sanitizeNonNegative(b.usAqi) + sanitizeNonNegative(c.usAqi)) / 3;
    if (avg < bestAvg) {
      bestAvg = avg;
      bestStartIdx = i;
    }
  }

  const startPoint = hourly[bestStartIdx];
  const endPoint = hourly[bestStartIdx + 2];
  if (!startPoint || !endPoint || !Number.isFinite(bestAvg)) {
    return null;
  }

  const roundedAvg = Math.round(bestAvg);
  const category = classifyUsAqi(roundedAvg);

  return {
    startTime: startPoint.time,
    endTime: endPoint.time,
    averageAqi: roundedAvg,
    qualityLabel: category.label,
  };
}

/**
 * Format an ISO-8601 timestamp into a concise local time label (e.g. "2:00 PM").
 * Returns the trimmed input (or "--:--" if blank) when the timestamp is invalid.
 */
export function formatTimeWindow(isoString: string): string {
  const trimmed = isoString.trim();
  if (!trimmed) return '--:--';

  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) {
    return trimmed;
  }

  return parsed.toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
  });
}

function classifyRiskLevel(effectiveAqi: number): HealthAdvisory['riskLevel'] {
  if (effectiveAqi <= 50) return 'Low';
  if (effectiveAqi <= 100) return 'Moderate';
  if (effectiveAqi <= 150) return 'Elevated';
  if (effectiveAqi <= 220) return 'High';
  return 'Severe';
}

function resolveMaskAdvice(safeAqi: number, dominantPollutant: PollutantKey): string {
  if (safeAqi > 150) {
    return 'Wear a well-fitted N95 / FFP2 respirator outdoors.';
  }
  if (safeAqi > 100) {
    const isHighParticulate = dominantPollutant === 'pm2_5' || dominantPollutant === 'pm10';
    return isHighParticulate
      ? 'N95 / KN95 mask recommended for prolonged outdoor exposure.'
      : 'Consider a mask near high-traffic corridors.';
  }
  return 'No mask required for routine outdoor activity.';
}

/**
 * Generate tailored health advisories for 5 urban population profiles.
 */
export function generateHealthAdvisories(
  usAqi: number,
  dominantPollutant: PollutantKey
): HealthAdvisory[] {
  const safeAqi = sanitizeNonNegative(usAqi);
  const maskAdvice = resolveMaskAdvice(safeAqi, dominantPollutant);
  const formula = POLLUTANT_META[dominantPollutant]?.formula ?? 'PM2.5';

  const profiles: Array<{ profile: RiskProfile; title: string; offset: number; actions: string[] }> = [
    {
      profile: 'general',
      title: 'General Urban Public',
      offset: 0,
      actions:
        safeAqi <= 100
          ? ['Normal outdoor activities are safe.', 'Ventilate indoor spaces during lower-traffic hours.']
          : ['Reduce prolonged heavy outdoor exertion.', 'Run indoor HEPA air purification if available.'],
    },
    {
      profile: 'sensitive_respiratory',
      title: 'Asthma & Respiratory Care',
      offset: 35,
      actions:
        safeAqi <= 75
          ? ['Keep rescue inhaler accessible during exercise.', 'Monitor local pollen and NO₂ spikes.']
          : ['Avoid outdoor exertion near main roads.', 'Keep windows closed and use recirculated indoor air.'],
    },
    {
      profile: 'children_elderly',
      title: 'Children & Older Adults',
      offset: 30,
      actions:
        safeAqi <= 80
          ? ['Outdoor play and walks are safe.', 'Prefer parks away from arterial traffic.']
          : ['Shift playtime and walks indoors.', 'Monitor for coughing, wheezing, or fatigue.'],
    },
    {
      profile: 'outdoor_athlete',
      title: 'Runners & Outdoor Athletes',
      offset: 25,
      actions:
        safeAqi <= 100
          ? ['Schedule high-intensity workouts during the cleanest 3-hour window.', 'Hydrate well and avoid peak rush-hour routes.']
          : ['Move high-intensity cardio indoors.', 'Substitute with low-intensity mobility or indoor cycling.'],
    },
    {
      profile: 'daily_commuter',
      title: 'Urban Commuters',
      offset: 15,
      actions:
        safeAqi <= 100
          ? ['Use greenway or side-street routes to cut NO₂ exposure by up to 40%.', 'Set vehicle climate control to recirculate in tunnels.']
          : ['Prefer enclosed transit or filtered cabin air.', 'Avoid cycling directly behind diesel/heavy vehicles.'],
    },
  ];

  return profiles.map((item) => {
    const level = classifyRiskLevel(safeAqi + item.offset);
    return {
      profile: item.profile,
      title: item.title,
      riskLevel: level,
      summary: `${level} exposure risk at US AQI ${Math.round(safeAqi)} (primary driver: ${formula}).`,
      actions: item.actions,
      maskRecommendation: maskAdvice,
    };
  });
}
