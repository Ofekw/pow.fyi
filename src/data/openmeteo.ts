/**
 * Open-Meteo API client — works entirely in the browser, no API key needed.
 * https://open-meteo.com/en/docs
 */

import type {
  HourlyMetrics,
  DailyMetrics,
  BandForecast,
  ElevationBand,
  HistoricalSnowDay,
} from '@/types';
import { recalcHourly, recalcDailyFromHourly } from '@/utils/snowRecalc';
import { averageHourlyArrays, averageDailyArrays, mode } from '@/utils/modelAverage';
import type { RawHourly, RawDaily } from '@/utils/modelAverage';
import { fetchJSONWithRetry } from '@/data/retryFetch';

const BASE = 'https://api.open-meteo.com/v1';

/* ── helpers ────────────────────────────────────── */

function qs(params: Record<string, string | number | boolean>): string {
  return Object.entries(params)
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
    .join('&');
}

interface FetchOptions {
  maxRetries?: number;
  /** Stop waiting for a request after this long, retries included. */
  timeoutMs?: number;
  beforeRequest?: () => Promise<void>;
  /** Receives each raw response. The mapped result can't show missing values. */
  onModelData?: (data: OMForecastResponse) => void;
  /**
   * Request only what daily snow, rain, temperature and wind need. Open-Meteo
   * counts a request for over 10 variables as several calls. Other fields of the
   * result are then meaningless.
   */
  essentialOnly?: boolean;
}

/** `fresh` asks the service worker for current data instead of its cached copy. */
async function fetchJSON<T>(
  url: string,
  { maxRetries, timeoutMs, beforeRequest }: FetchOptions = {},
  fresh = false,
): Promise<T> {
  const options = { label: 'Open-Meteo', maxRetries, beforeRequest };
  const init: RequestInit | undefined = fresh ? { cache: 'reload' } : undefined;
  if (timeoutMs === undefined) return fetchJSONWithRetry<T>(url, init, options);

  const controller = new AbortController();
  const request = fetchJSONWithRetry<T>(url, { ...init, signal: controller.signal }, options);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      const error = new Error('Open-Meteo request timed out');
      controller.abort(error);
      reject(error);
    }, timeoutMs);
  });
  return Promise.race([request, timeout]).finally(() => clearTimeout(timer));
}

/* ── Forecast ───────────────────────────────────── */

const CURRENT_VARS = 'weather_code,is_day';

const HOURLY_VARS = [
  'temperature_2m',
  'apparent_temperature',
  'relative_humidity_2m',
  'precipitation',
  'rain',
  'snowfall',
  'precipitation_probability',
  'weather_code',
  'is_day',
  'wind_speed_10m',
  'wind_direction_10m',
  'wind_gusts_10m',
  'freezing_level_height',
  'snow_depth',
].join(',');

const DAILY_VARS = [
  'weather_code',
  'temperature_2m_max',
  'temperature_2m_min',
  'apparent_temperature_max',
  'apparent_temperature_min',
  'uv_index_max',
  'precipitation_sum',
  'rain_sum',
  'snowfall_sum',
  'precipitation_probability_max',
  'wind_speed_10m_max',
  'wind_gusts_10m_max',
].join(',');

const ESSENTIAL_HOURLY_VARS =
  'temperature_2m,relative_humidity_2m,precipitation,wind_speed_10m,freezing_level_height';
const ESSENTIAL_DAILY_VARS = 'weather_code,temperature_2m_max,temperature_2m_min,wind_speed_10m_max';

function variableParams({ essentialOnly }: FetchOptions): Record<string, string> {
  return essentialOnly
    ? { hourly: ESSENTIAL_HOURLY_VARS, daily: ESSENTIAL_DAILY_VARS }
    : { current: CURRENT_VARS, hourly: HOURLY_VARS, daily: DAILY_VARS };
}

export interface OMForecastResponse {
  current?: { time: string; weather_code: number | null; is_day: number | null };
  hourly: RawHourly;
  daily: RawDaily;
}

const REQUIRED_HOURLY_KEYS: Array<keyof OMForecastResponse['hourly']> = [
  'time',
  'temperature_2m',
  'apparent_temperature',
  'relative_humidity_2m',
  'precipitation',
  'rain',
  'snowfall',
  'precipitation_probability',
  'weather_code',
  'wind_speed_10m',
  'wind_direction_10m',
  'wind_gusts_10m',
  'freezing_level_height',
];

const REQUIRED_DAILY_KEYS: Array<keyof OMForecastResponse['daily']> = [
  'time',
  'weather_code',
  'temperature_2m_max',
  'temperature_2m_min',
  'apparent_temperature_max',
  'apparent_temperature_min',
  'uv_index_max',
  'precipitation_sum',
  'rain_sum',
  'snowfall_sum',
  'precipitation_probability_max',
  'wind_speed_10m_max',
  'wind_gusts_10m_max',
];

function hasArrayFields<T extends string>(
  record: unknown,
  requiredKeys: readonly T[],
): record is Record<T, unknown[]> {
  if (!record || typeof record !== 'object') return false;
  return requiredKeys.every((key) => Array.isArray((record as Record<string, unknown>)[key]));
}

export function isForecastResponsePayload(data: unknown): data is OMForecastResponse {
  if (!data || typeof data !== 'object') return false;
  const candidate = data as { hourly?: unknown; daily?: unknown };
  return (
    hasArrayFields(candidate.hourly, REQUIRED_HOURLY_KEYS)
    && hasArrayFields(candidate.daily, REQUIRED_DAILY_KEYS)
  );
}

/** Give fields that `essentialOnly` didn't request empty arrays. Missing essential fields stay missing. */
function fillUnrequested(data: OMForecastResponse): OMForecastResponse {
  const fill = <T extends object>(record: T, required: string[], requested: string) => ({
    ...Object.fromEntries(required
      .filter((key) => key !== 'time' && !requested.split(',').includes(key))
      .map((key) => [key, []])),
    ...record,
  });
  return {
    ...data,
    hourly: fill(data.hourly, REQUIRED_HOURLY_KEYS, ESSENTIAL_HOURLY_VARS),
    daily: fill(data.daily, REQUIRED_DAILY_KEYS, ESSENTIAL_DAILY_VARS),
  };
}

async function fetchRawForecast(
  params: Record<string, string | number | boolean>,
  options: FetchOptions,
  fresh: boolean,
): Promise<OMForecastResponse> {
  const data = await fetchJSON<OMForecastResponse>(`${BASE}/forecast?${qs(params)}`, options, fresh);
  return options.essentialOnly ? fillUnrequested(data) : data;
}

function mapCurrent(models: OMForecastResponse[]): BandForecast['current'] {
  const readings = models.flatMap(({ current }) => {
    if (!current || typeof current.time !== 'string'
      || current.weather_code == null || !Number.isFinite(current.weather_code)
      || (current.is_day !== 0 && current.is_day !== 1)) return [];
    return [{ time: current.time, weatherCode: current.weather_code, isDay: current.is_day === 1 }];
  });
  // Cached responses can span two update intervals. Only vote on the newest one.
  const latest = readings.sort((a, b) => b.time.localeCompare(a.time))[0];
  if (!latest) return undefined;
  const codes = readings.filter((r) => r.time === latest.time).map((r) => r.weatherCode);
  return { ...latest, weatherCode: mode(codes) };
}

function mapHourly(raw: RawHourly, elevation: number): HourlyMetrics[] {
  return raw.time.map((t, i) => {
    const daylight = raw.is_day?.[i];
    const { snowfall, rain } = recalcHourly(
      {
        precipitation: raw.precipitation[i]!,
        rain: raw.rain[i]!,
        snowfall: raw.snowfall[i]!,
        temperature: raw.temperature_2m[i]!,
        freezingLevelHeight: raw.freezing_level_height[i]!,
        relativeHumidity: raw.relative_humidity_2m[i],
        windSpeed: raw.wind_speed_10m[i],
      },
      elevation,
    );
    return {
      time: t,
      temperature: raw.temperature_2m[i]!,
      apparentTemperature: raw.apparent_temperature[i]!,
      relativeHumidity: raw.relative_humidity_2m[i]!,
      precipitation: raw.precipitation[i]!,
      rain,
      snowfall,
      precipitationProbability: raw.precipitation_probability[i]!,
      weatherCode: raw.weather_code[i] ?? null,
      isDay: daylight === 0 || daylight === 1 ? daylight === 1 : undefined,
      windSpeed: raw.wind_speed_10m[i]!,
      windDirection: raw.wind_direction_10m[i]!,
      windGusts: raw.wind_gusts_10m[i]!,
      freezingLevelHeight: raw.freezing_level_height[i]!,
      snowDepth: raw.snow_depth?.[i],
    };
  });
}

function mapDaily(
  raw: OMForecastResponse['daily'],
  hourly: HourlyMetrics[],
): DailyMetrics[] {
  return raw.time.map((t, i) => {
    // Recompute daily snow/rain sums using the 6 AM–6 AM "ski day" window:
    // target-day hours 6-23 + next-day hours 0-5.
    // This matches the period definitions in splitDayPeriods (AM 6-11,
    // PM 12-17, Overnight 18-23 + next-day 0-5).
    const nextDate = new Date(`${t}T00:00:00Z`);
    nextDate.setUTCDate(nextDate.getUTCDate() + 1);
    const nextDateStr = nextDate.toISOString().slice(0, 10);

    const dayHourly = hourly.filter((h) => {
      const hDate = h.time.slice(0, 10);
      const hHour = Number(h.time.slice(11, 13));
      // Target day hours 6-23
      if (hDate === t && hHour >= 6) return true;
      // Next day hours 0-5 (overnight continuation)
      if (hDate === nextDateStr && hHour < 6) return true;
      return false;
    });
    const { snowfallSum, rainSum } = recalcDailyFromHourly(
      dayHourly.map((h) => h.snowfall),
      dayHourly.map((h) => h.rain),
    );

    return {
      date: t,
      weatherCode: raw.weather_code[i]!,
      temperatureMax: raw.temperature_2m_max[i]!,
      temperatureMin: raw.temperature_2m_min[i]!,
      apparentTemperatureMax: raw.apparent_temperature_max[i]!,
      apparentTemperatureMin: raw.apparent_temperature_min[i]!,
      uvIndexMax: raw.uv_index_max[i]!,
      precipitationSum: raw.precipitation_sum[i]!,
      rainSum,
      snowfallSum,
      precipitationProbabilityMax: raw.precipitation_probability_max[i]!,
      windSpeedMax: raw.wind_speed_10m_max[i]!,
      windGustsMax: raw.wind_gusts_10m_max[i]!,
    };
  });
}

function mapForecast(models: OMForecastResponse[], band: ElevationBand, elevation: number): BandForecast {
  const hourly = mapHourly(averageHourlyArrays(models.map((m) => m.hourly)), elevation);
  return {
    band,
    elevation,
    current: mapCurrent(models),
    hourly,
    daily: mapDaily(averageDailyArrays(models.map((m) => m.daily)), hourly),
  };
}

export async function fetchForecast(
  lat: number,
  lon: number,
  elevation: number,
  band: ElevationBand,
  forecastDays: number = 7,
  pastDays: number = 0,
  timezone: string = 'auto',
  options: FetchOptions = {},
  fresh: boolean = false,
): Promise<BandForecast> {
  const params: Record<string, string | number | boolean> = {
    latitude: lat,
    longitude: lon,
    elevation,
    ...variableParams(options),
    timezone,
    forecast_days: forecastDays,
  };
  if (pastDays > 0) params.past_days = pastDays;

  const data = await fetchRawForecast(params, options, fresh);
  options.onModelData?.(data);
  return mapForecast([data], band, elevation);
}

/* ── Multi-Model Forecast ──────────────────────── */

/**
 * Fetch the same location from multiple Open-Meteo models in parallel,
 * average their raw output, then run the SLR recalculation on the averaged
 * data.  Falls back to a single `best_match` call if every model fails.
 */
export async function fetchMultiModelForecast(
  lat: number,
  lon: number,
  elevation: number,
  band: ElevationBand,
  models: string[],
  forecastDays: number = 7,
  pastDays: number = 0,
  timezone: string = 'auto',
  options: FetchOptions = {},
  fresh: boolean = false,
): Promise<BandForecast> {
  // Fire all model fetches in parallel; collect successes
  const results = await Promise.allSettled(
    models.map((model) => {
      const params: Record<string, string | number | boolean> = {
        latitude: lat,
        longitude: lon,
        elevation,
        ...variableParams(options),
        timezone,
        forecast_days: forecastDays,
        models: model,
      };
      if (pastDays > 0) params.past_days = pastDays;
      return fetchRawForecast(params, options, fresh);
    }),
  );

  const successful = results
    .filter(
      (r): r is PromiseFulfilledResult<OMForecastResponse> => (
        r.status === 'fulfilled' && isForecastResponsePayload(r.value)
      ),
    )
    .map((r) => r.value);
  successful.forEach((data) => options.onModelData?.(data));

  // If no model succeeded, fall back to the default best_match call
  if (successful.length === 0) {
    return fetchForecast(lat, lon, elevation, band, forecastDays, pastDays, timezone, options, fresh);
  }

  return mapForecast(successful, band, elevation);
}

/* ── Historical ────────────────────────────────── */

interface OMHistoricalResponse {
  daily: {
    time: string[];
    snowfall_sum: number[];
    snow_depth_max?: number[];
    temperature_2m_max: number[];
    temperature_2m_min: number[];
  };
}

export async function fetchHistorical(
  lat: number,
  lon: number,
  elevation: number,
  startDate: string,
  endDate: string,
  timezone: string = 'auto',
): Promise<HistoricalSnowDay[]> {
  const url = `${BASE}/archive?${qs({
    latitude: lat,
    longitude: lon,
    elevation,
    start_date: startDate,
    end_date: endDate,
    daily: 'snowfall_sum,snow_depth_max,temperature_2m_max,temperature_2m_min',
    timezone,
  })}`;

  const data = await fetchJSON<OMHistoricalResponse>(url);
  return data.daily.time.map((t, i) => ({
    date: t,
    snowfall: data.daily.snowfall_sum[i]!,
    snowDepth: data.daily.snow_depth_max?.[i] ?? 0,
    temperatureMax: data.daily.temperature_2m_max[i]!,
    temperatureMin: data.daily.temperature_2m_min[i]!,
  }));
}
