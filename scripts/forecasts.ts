/**
 * Fetches a mid-mountain forecast for every resort and saves it for
 * build-catalog.ts, which writes the numbers into the static resort pages.
 */
import { getAttributedSnowfallTotal } from '../src/components/snowTimelinePeriods';
import { fetchMultiModelForecast, type OMForecastResponse } from '../src/data/openmeteo';
import { RESORTS } from '../src/data/resorts';
import type { Resort } from '../src/types';
import { indexModelTimes, modelsForCountry } from '../src/utils/modelAverage';
import { weatherDescription } from '../src/utils/weather';

export const FORECASTS_FILE = '.static-forecasts.json';
const MODEL_TIMEOUT_MS = 10_000;
const MAX_CONCURRENT_RESORTS = 8;

export interface StaticForecast {
  fetchedAt: string;
  band: 'mid';
  /** Dates are local to the resort */
  days: Array<{
    date: string;
    weather: string;
    snowfallCm: number;
    rainMm: number;
    temperatureMinC: number;
    temperatureMaxC: number;
    windSpeedMaxKmh: number;
  }>;
}

/** Check raw values at the same timestamps used by averaging, before gaps become zeros. */
function validatedTimes<K extends string>(
  models: Array<{ time: string[] } & Record<K, number[]>>,
  fields: K[],
): string[] {
  const { times, modelTimeIndex } = indexModelTimes(models);
  const complete = times.length > 0 && times.every((time) =>
    fields.every((key) => models.some((model, m) => {
      const i = modelTimeIndex[m]!.get(time);
      return i !== undefined && Number.isFinite(model[key][i]);
    })),
  );
  if (!complete) throw new Error('Forecast is incomplete');
  return times;
}

function validateForecast(models: OMForecastResponse[]): void {
  const hours = new Set(validatedTimes(models.map((m) => m.hourly), [
    'temperature_2m', 'precipitation', 'freezing_level_height', 'relative_humidity_2m', 'wind_speed_10m',
  ]));
  const days = validatedTimes(models.map((m) => m.daily), [
    'temperature_2m_min', 'temperature_2m_max', 'wind_speed_10m_max', 'weather_code',
  ]);

  // A timestamp omitted by every model is invisible to the union above.
  for (const day of days) {
    for (let hour = 0; hour < 24; hour++) {
      const time = `${day}T${String(hour).padStart(2, '0')}:00`;
      if (!hours.has(time)) throw new Error(`Forecast is incomplete: missing ${time}`);
    }
  }
}

/** Guards the build against a live record written by an older version of this script. */
function isUsable(forecast: StaticForecast | undefined): forecast is StaticForecast {
  return Array.isArray(forecast?.days) && forecast.days.length > 0
    && forecast.days.every((day) => (
      typeof day.date === 'string' && typeof day.weather === 'string'
      && [day.snowfallCm, day.rainMm, day.temperatureMinC, day.temperatureMaxC, day.windSpeedMaxKmh]
        .every(Number.isFinite)
    ));
}

/** Uses the same daily snowfall totals the app shows by default. */
export async function fetchStaticForecast(
  resort: Resort,
  fetchBand = fetchMultiModelForecast,
  modelTimeoutMs = MODEL_TIMEOUT_MS,
  beforeRequest?: () => Promise<void>,
): Promise<StaticForecast> {
  const models: OMForecastResponse[] = [];
  const { daily, hourly } = await fetchBand(
    resort.lat,
    resort.lon,
    resort.elevation.mid,
    'mid',
    modelsForCountry(resort.country),
    7,
    0,
    'auto',
    // Give up on a failing model quickly, so the others can still be used
    { maxRetries: 2, timeoutMs: modelTimeoutMs, beforeRequest, onModelData: (data) => models.push(data) },
  );
  validateForecast(models);
  const round = (value: number) => Math.round(value * 10) / 10;
  return {
    fetchedAt: new Date().toISOString(),
    band: 'mid',
    days: daily.map((day) => ({
      date: day.date,
      weather: weatherDescription(day.weatherCode).label,
      snowfallCm: round(getAttributedSnowfallTotal(day.date, day.snowfallSum, hourly, 'calendar')),
      // day.rainSum covers 6 AM to 6 AM, unlike the calendar-day snowfall above
      rainMm: round(hourly
        .filter((hour) => hour.time.startsWith(day.date))
        .reduce((sum, hour) => sum + hour.rain, 0)),
      temperatureMinC: round(day.temperatureMin),
      temperatureMaxC: round(day.temperatureMax),
      windSpeedMaxKmh: round(day.windSpeedMax),
    })),
  };
}

/**
 * Overlap slow resorts without starting more than one per interval. Failed or
 * unstarted resorts stay out of the result so the published fallback can run.
 */
export async function fetchStaticForecasts(
  resorts: Resort[],
  {
    intervalMs = 1000,
    budgetMs = 6 * 60_000,
    fetchBand = fetchMultiModelForecast,
  } = {},
): Promise<Record<string, StaticForecast>> {
  const forecasts: Record<string, StaticForecast> = {};
  const deadline = Date.now() + budgetMs;
  const inFlight = new Set<Promise<void>>();

  // Share three starts per second across models, retries and best_match. At 28
  // variables per request this leaves headroom below Open-Meteo's 600 calls/min.
  let nextRequest = Promise.resolve();
  async function beforeRequest() {
    const turn = nextRequest;
    nextRequest = turn.then(() => Bun.sleep(Math.ceil(intervalMs / 3)));
    await turn;
    if (Date.now() >= deadline) throw new Error('Forecast fetch budget exhausted');
  }

  for (const resort of resorts) {
    if (inFlight.size >= MAX_CONCURRENT_RESORTS) await Promise.race(inFlight);
    const remaining = deadline - Date.now();
    if (remaining <= 0) break;
    const task = fetchStaticForecast(resort, fetchBand, Math.min(MODEL_TIMEOUT_MS, remaining), beforeRequest)
      .then((forecast) => { forecasts[resort.slug] = forecast; })
      .catch((error) => console.warn(`No new forecast for ${resort.slug}: ${error}`))
      .finally(() => inFlight.delete(task));
    inFlight.add(task);
    if (intervalMs >= remaining) break;
    await Bun.sleep(intervalMs);
  }
  await Promise.all(inFlight);
  return forecasts;
}

/** The forecast already on the live site, if it is under a day old. */
export async function fetchPublishedForecast(slug: string): Promise<StaticForecast | undefined> {
  try {
    const response = await fetch(`https://pow.fyi/resort/${slug}.json`, {
      signal: AbortSignal.timeout(10_000),
    });
    const { forecast } = await response.json() as { forecast?: StaticForecast };
    const age = Date.now() - Date.parse(forecast?.fetchedAt ?? '');
    return age < 24 * 60 * 60_000 && isUsable(forecast) ? forecast : undefined;
  } catch {
    return undefined;
  }
}

if (import.meta.main) {
  const forecasts = await fetchStaticForecasts(RESORTS);
  const missing = RESORTS.filter(({ slug }) => !forecasts[slug]);
  console.log(`Fetched ${RESORTS.length - missing.length} of ${RESORTS.length} forecasts`);

  // Keep the live site's recent numbers rather than dropping them
  await Promise.all(missing.map(async ({ slug }) => {
    const published = await fetchPublishedForecast(slug);
    if (published) forecasts[slug] = published;
  }));
  await Bun.write(FORECASTS_FILE, JSON.stringify(forecasts));
  process.exit(0); // A cancelled request can still have a retry delay pending
}
