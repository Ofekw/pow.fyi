/**
 * Fetches a mid-mountain forecast for every resort and saves it for
 * build-catalog.ts, which writes the numbers into the static resort pages.
 */
import { getAttributedSnowfallTotal } from '../src/components/snowTimelinePeriods';
import { fetchMultiModelForecast, type OMForecastResponse } from '../src/data/openmeteo';
import { RESORTS } from '../src/data/resorts';
import type { Resort } from '../src/types';
import { modelsForCountry } from '../src/utils/modelAverage';
import { weatherDescription } from '../src/utils/weather';

export const FORECASTS_FILE = '.static-forecasts.json';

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

/**
 * Whether at least one model has every value we publish or derive snowfall from.
 * The shared averaging code turns values that all models lack into 0, which would
 * be published as "no snow" or as rain counted as snow.
 */
function isComplete(models: OMForecastResponse[]): boolean {
  const hours = models[0]?.hourly.time ?? [];
  const days = models[0]?.daily.time ?? [];
  return hours.length > 0 && days.length > 0
    && hours.every((_, i) => (
      (['temperature_2m', 'precipitation', 'freezing_level_height'] as const)
        .every((key) => models.some(({ hourly }) => Number.isFinite(hourly[key][i])))
    ))
    && days.every((_, i) => (
      (['temperature_2m_min', 'temperature_2m_max', 'wind_speed_10m_max', 'weather_code'] as const)
        .every((key) => models.some(({ daily }) => Number.isFinite(daily[key][i])))
    ));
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
  modelTimeoutMs = 10_000,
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
    { maxRetries: 2, timeoutMs: modelTimeoutMs, onModelData: (data) => models.push(data) },
  );
  if (!isComplete(models)) throw new Error('Forecast is incomplete');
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
 * Fetch one resort at a time, starting at most one per `intervalMs`, to stay
 * under Open-Meteo's per-minute limit. Resorts that fail, or that are left when
 * `budgetMs` runs out, are missing from the result.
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
  for (const resort of resorts) {
    if (Date.now() >= deadline) break;
    const interval = Bun.sleep(intervalMs);
    try {
      forecasts[resort.slug] = await fetchStaticForecast(resort, fetchBand);
    } catch (error) {
      console.warn(`No new forecast for ${resort.slug}: ${error}`);
    }
    await interval;
  }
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
  process.exit(0); // Timed-out requests may still be retrying
}
