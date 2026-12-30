/**
 * Fetches forecasts and the past 14 days for every resort and saves them for
 * build-catalog.ts, which writes the numbers into the static resort pages.
 */
import { getAttributedSnowfallTotal } from '../src/components/snowTimelinePeriods';
import { fetchForecast, fetchMultiModelForecast, type OMForecastResponse } from '../src/data/openmeteo';
import { RESORTS } from '../src/data/resorts';
import type { BandForecast, ElevationBand, Resort } from '../src/types';
import { indexModelTimes, modelsForCountry } from '../src/utils/modelAverage';
import { weatherDescription } from '../src/utils/weather';

export const FORECASTS_FILE = '.static-forecasts.json';
const MODEL_TIMEOUT_MS = 10_000;
const MAX_CONCURRENT_RESORTS = 8;
const MAX_AGE_MS = 24 * 60 * 60_000;
/** How long a push build reuses base, top and past days before fetching them again. */
const REUSE_DETAILS_MS = 5 * 60 * 60_000;

/** Dates are local to the resort. */
export interface StaticDay {
  date: string;
  weather: string;
  snowfallCm: number;
  rainMm: number;
  temperatureMinC: number;
  temperatureMaxC: number;
  windSpeedMaxKmh: number;
}

export interface StaticPart {
  fetchedAt: string;
  days: StaticDay[];
}

/** Optional parts are left out when there are no numbers under a day old. */
export interface StaticForecast extends StaticPart {
  band: 'mid';
  base?: StaticPart;
  top?: StaticPart;
  /** Up to 14 days before the fetch, oldest first. Model estimates, not measurements. */
  past?: Partial<Record<ElevationBand, StaticPart>>;
}

/** Check raw values at the same timestamps used by averaging, before gaps become zeros. */
function validatedTimes<K extends string>(
  models: Array<{ time: string[] } & Record<K, number[]>>,
  fields: K[],
  before?: string,
): string[] {
  const { times: allTimes, modelTimeIndex } = indexModelTimes(models);
  const times = before ? allTimes.filter((time) => time < before) : allTimes;
  const complete = times.length > 0 && times.every((time) =>
    fields.every((key) => models.some((model, m) => {
      const i = modelTimeIndex[m]!.get(time);
      return i !== undefined && Number.isFinite(model[key][i]);
    })),
  );
  if (!complete) throw new Error('Forecast is incomplete');
  return times;
}

/** Pass `before` to check only the dates before it. */
function validateForecast(models: OMForecastResponse[], before?: string): void {
  const hours = new Set(validatedTimes(models.map((m) => m.hourly), [
    'temperature_2m', 'precipitation', 'freezing_level_height', 'relative_humidity_2m', 'wind_speed_10m',
  ], before));
  const days = validatedTimes(models.map((m) => m.daily), [
    'temperature_2m_min', 'temperature_2m_max', 'wind_speed_10m_max', 'weather_code',
  ], before);

  // A timestamp omitted by every model is invisible to the union above.
  for (const day of days) {
    for (let hour = 0; hour < 24; hour++) {
      const time = `${day}T${String(hour).padStart(2, '0')}:00`;
      if (!hours.has(time)) throw new Error(`Forecast is incomplete: missing ${time}`);
    }
  }
}

const ageMs = (fetchedAt: string | undefined) => Date.now() - Date.parse(fetchedAt ?? '');

/** Guards the build against old numbers, or a live record written by another version of this script. */
function isUsable(part: StaticPart | undefined): part is StaticPart {
  return ageMs(part?.fetchedAt) < MAX_AGE_MS
    && Array.isArray(part?.days) && part.days.length > 0
    && part.days.every((day) => (
      /^\d{4}-\d{2}-\d{2}$/.test(day.date) && Number.isFinite(Date.parse(day.date)) && typeof day.weather === 'string'
      && [day.snowfallCm, day.rainMm, day.temperatureMinC, day.temperatureMaxC, day.windSpeedMaxKmh]
        .every(Number.isFinite)
    ));
}

/** The parts fetched after the mid-mountain forecast. */
type Details = Pick<StaticForecast, 'base' | 'top' | 'past'>;
const BANDS = ['base', 'mid', 'top'] as const;
const DETAILS = [
  { band: 'base', past: false },
  { band: 'top', past: false },
  { band: 'base', past: true },
  { band: 'mid', past: true },
  { band: 'top', past: true },
] as const;
type Detail = typeof DETAILS[number];

function getDetail(details: Details | undefined, { band, past }: Detail): StaticPart | undefined {
  return past ? details?.past?.[band] : details?.[band];
}

function setDetail(details: Details, { band, past }: Detail, part: StaticPart): void {
  if (past) (details.past ??= {})[band] = part;
  else details[band] = part;
}

/** Copies the parts that are complete and under a day old. */
function usableDetails(details: Details | undefined): Details {
  const usable: Details = {};
  for (const detail of DETAILS) {
    const part = getDetail(details, detail);
    if (isUsable(part)) setDetail(usable, detail, part);
  }
  return usable;
}

const round = (value: number) => Math.round(value * 10) / 10;

/** Uses the same daily snowfall totals the app shows by default. */
function toStaticDays({ daily, hourly }: BandForecast): StaticDay[] {
  return daily.map((day) => ({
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
  }));
}

interface RequestLimits {
  maxRetries: number;
  timeoutMs: number;
  beforeRequest?: () => Promise<void>;
}

async function fetchForecastDays(
  resort: Resort,
  band: ElevationBand,
  fetchBand: typeof fetchMultiModelForecast,
  limits: RequestLimits,
): Promise<StaticDay[]> {
  const models: OMForecastResponse[] = [];
  const forecast = await fetchBand(
    resort.lat,
    resort.lon,
    resort.elevation[band],
    band,
    modelsForCountry(resort.country),
    7,
    0,
    'auto',
    { ...limits, essentialOnly: true, onModelData: (data) => models.push(data) },
  );
  validateForecast(models);
  return toStaticDays(forecast);
}

/** Like the app's recent snowfall, this uses Open-Meteo's best_match instead of the model blend. */
async function fetchPastDays(
  resort: Resort,
  band: ElevationBand,
  fetchPast: typeof fetchForecast,
  limits: RequestLimits,
): Promise<StaticDay[]> {
  const models: OMForecastResponse[] = [];
  const past = await fetchPast(
    resort.lat,
    resort.lon,
    resort.elevation[band],
    band,
    1,
    14,
    'auto',
    { ...limits, essentialOnly: true, onModelData: (data) => models.push(data) },
  );
  // The last date is today, which the forecast covers
  const today = models.flatMap((model) => model.daily.time).sort().at(-1);
  if (!today) throw new Error('Forecast is incomplete');
  validateForecast(models, today);
  return toStaticDays(past).filter((day) => day.date < today);
}

export async function fetchStaticForecast(
  resort: Resort,
  fetchBand = fetchMultiModelForecast,
  modelTimeoutMs = MODEL_TIMEOUT_MS,
  beforeRequest?: () => Promise<void>,
): Promise<StaticForecast> {
  // Give up on a failing model quickly, so the others can still be used
  const limits = { maxRetries: 2, timeoutMs: modelTimeoutMs, beforeRequest };
  const days = await fetchForecastDays(resort, 'mid', fetchBand, limits);
  return { fetchedAt: new Date().toISOString(), band: 'mid', days };
}

/** Everything but the mid-mountain forecast. Leaves out any part that fails. */
export async function fetchStaticDetails(
  resort: Resort,
  { fetchBand = fetchMultiModelForecast, fetchPast = fetchForecast } = {},
  timeoutMs = MODEL_TIMEOUT_MS,
  beforeRequest?: () => Promise<void>,
): Promise<Details> {
  const limits = { maxRetries: 1, timeoutMs, beforeRequest };
  const details: Details = {};
  await Promise.all(DETAILS.map(async (detail) => {
    try {
      const days = detail.past
        ? await fetchPastDays(resort, detail.band, fetchPast, limits)
        : await fetchForecastDays(resort, detail.band, fetchBand, limits);
      setDetail(details, detail, { fetchedAt: new Date().toISOString(), days });
    } catch (error) {
      const label = detail.past ? 'past days' : 'forecast';
      console.warn(`No new ${detail.band} ${label} for ${resort.slug}: ${error}`);
    }
  }));
  return details;
}

/**
 * Overlap slow resorts without starting more than one per interval. Stops
 * starting resorts and requests once the budget is spent.
 */
async function paceResorts(
  resorts: Resort[],
  { intervalMs, budgetMs, requestsPerInterval }: {
    intervalMs: number;
    budgetMs: number;
    requestsPerInterval: number;
  },
  run: (resort: Resort, timeoutMs: number, beforeRequest: () => Promise<void>) => Promise<void>,
): Promise<void> {
  const deadline = Date.now() + budgetMs;
  const inFlight = new Set<Promise<void>>();

  // Share the request rate across models, retries and best_match.
  let nextRequest = Promise.resolve();
  async function beforeRequest() {
    const turn = nextRequest;
    nextRequest = turn.then(() => Bun.sleep(Math.ceil(intervalMs / requestsPerInterval)));
    await turn;
    if (Date.now() >= deadline) throw new Error('Forecast fetch budget exhausted');
  }

  for (const resort of resorts) {
    if (inFlight.size >= MAX_CONCURRENT_RESORTS) await Promise.race(inFlight);
    const remaining = deadline - Date.now();
    if (remaining <= 0) break;
    const task = run(resort, Math.min(MODEL_TIMEOUT_MS, remaining), beforeRequest)
      .catch((error) => console.warn(`No new forecast for ${resort.slug}: ${error}`))
      .finally(() => inFlight.delete(task));
    inFlight.add(task);
    if (intervalMs >= remaining) break;
    await Bun.sleep(intervalMs);
    // Let retries catch up, or new requests would time out waiting for a turn
    await nextRequest;
  }
  await Promise.all(inFlight);
}

/** Failed or unstarted resorts stay out of the result so the published fallback can run. */
export async function fetchStaticForecasts(
  resorts: Resort[],
  {
    intervalMs = 1000,
    budgetMs = 6 * 60_000,
    fetchBand = fetchMultiModelForecast,
  } = {},
): Promise<Record<string, StaticForecast>> {
  const forecasts: Record<string, StaticForecast> = {};
  await paceResorts(
    resorts,
    { intervalMs, budgetMs, requestsPerInterval: 3 },
    async (resort, timeoutMs, beforeRequest) => {
      forecasts[resort.slug] = await fetchStaticForecast(resort, fetchBand, timeoutMs, beforeRequest);
    },
  );
  return forecasts;
}

const nextDate = (date: string) =>
  new Date(Date.parse(date) + 24 * 60 * 60_000).toISOString().slice(0, 10);

/**
 * Add base, top and past days to forecasts just fetched. This runs after every
 * mid-mountain forecast, so it can only use time those didn't need.
 */
export async function addStaticDetails(
  resorts: Resort[],
  forecasts: Record<string, StaticForecast>,
  {
    published = {} as Record<string, StaticForecast>,
    reuseRecent = false,
    intervalMs = 1500,
    budgetMs = 5 * 60_000,
    fetchBand = fetchMultiModelForecast,
    fetchPast = fetchForecast,
  } = {},
): Promise<void> {
  const outdated: Resort[] = [];
  for (const resort of resorts) {
    const forecast = forecasts[resort.slug];
    if (!forecast) continue;
    // Start from the live numbers, so a failed or unstarted fetch can't drop them
    Object.assign(forecast, usableDetails(published[resort.slug]));
    const today = forecast.days[0]!.date;
    const isCurrent = reuseRecent && DETAILS.every((detail) => {
      const part = getDetail(forecast, detail);
      if (!part || ageMs(part.fetchedAt) >= REUSE_DETAILS_MS) return false;
      return detail.past
        ? nextDate(part.days.at(-1)!.date) === today
        : part.days[0]!.date === today;
    });
    if (!isCurrent) outdated.push(resort);
  }

  // Each resort needs nine requests: two elevations of three models, and three
  // of past days. Twelve leaves room for retries. Each counts as about one call,
  // so eight per second stays below Open-Meteo's 600 calls/min.
  await paceResorts(
    outdated,
    { intervalMs, budgetMs, requestsPerInterval: 12 },
    async (resort, timeoutMs, beforeRequest) => {
      const fresh = await fetchStaticDetails(resort, { fetchBand, fetchPast }, timeoutMs, beforeRequest);
      for (const detail of DETAILS) {
        const part = getDetail(fresh, detail);
        if (part) setDetail(forecasts[resort.slug]!, detail, part);
      }
    },
  );
}

/** The forecast already on the live site, without any parts over a day old. */
export async function fetchPublishedForecast(
  slug: string,
  resort?: Resort,
): Promise<StaticForecast | undefined> {
  try {
    const response = await fetch(`https://pow.fyi/resort/${slug}.json`, {
      signal: AbortSignal.timeout(10_000),
    });
    const live = await response.json() as Partial<Resort> & { forecast?: StaticForecast };
    // Numbers for a corrected location or elevation would be mislabeled
    if (resort && (live.lat !== resort.lat || live.lon !== resort.lon
      || BANDS.some((band) => live.elevation?.[band] !== resort.elevation[band]))) return undefined;
    const { forecast } = live;
    if (!isUsable(forecast)) return undefined;
    const { fetchedAt, band, days } = forecast;
    return { fetchedAt, band, days, ...usableDetails(forecast) };
  } catch {
    return undefined;
  }
}

if (import.meta.main) {
  const forecasts = await fetchStaticForecasts(RESORTS);
  console.log(`Fetched ${Object.keys(forecasts).length} of ${RESORTS.length} forecasts`);

  // Keep the live site's recent numbers rather than dropping them
  const published: Record<string, StaticForecast> = {};
  await Promise.all(RESORTS.map(async (resort) => {
    const { slug } = resort;
    const live = await fetchPublishedForecast(slug, resort);
    if (!live) return;
    published[slug] = live;
    if (forecasts[slug]) Object.assign(forecasts[slug], usableDetails(live));
  }));
  const save = () => Bun.write(FORECASTS_FILE, JSON.stringify({ ...published, ...forecasts }));
  await save(); // In case the next step is stopped

  // Every push to main also runs this. Reusing recent parts keeps a busy day
  // inside Open-Meteo's daily limit.
  const reuseRecent = process.env.GITHUB_EVENT_NAME === 'push';
  await addStaticDetails(RESORTS, forecasts, { published, reuseRecent });
  const complete = Object.values(forecasts).filter((forecast) => (
    DETAILS.every((detail) => getDetail(forecast, detail))
  ));
  console.log(`Every elevation and past days for ${complete.length} of ${RESORTS.length}`);
  await save();
  process.exit(0); // A cancelled request can still have a retry delay pending
}
