import { describe, expect, it, jest, mock, spyOn } from 'bun:test';
import { fetchForecast, fetchMultiModelForecast, type OMForecastResponse } from '../src/data/openmeteo';
import { getResortBySlug, RESORTS } from '../src/data/resorts';
import { clearFetchCache } from '../src/data/retryFetch';
import type { BandForecast } from '../src/types';
import { buildCatalog } from './build-catalog';
import {
  addStaticDetails,
  fetchPublishedForecast,
  fetchStaticDetails,
  type StaticDay,
  type StaticForecast,
} from './forecasts';

const vail = getResortBySlug('vail-co')!;
const alta = getResortBySlug('alta-ut')!;
const raw = JSON.parse(
  await Bun.file(new URL('./mocks/crystal-mountain-forecast.json', import.meta.url)).text(),
) as OMForecastResponse;
const dates = raw.daily.time;
const today = dates[4]!;

const day = (date: string, snowfallCm: number): StaticDay => ({
  date, snowfallCm, weather: 'Snow', rainMm: 0, temperatureMinC: -9, temperatureMaxC: -1, windSpeedMaxKmh: 40,
});
const mid = (): StaticForecast => ({
  fetchedAt: new Date().toISOString(), band: 'mid', days: [day(today, 5)],
});

const hoursAgo = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString();
const withDetails = (fetchedAt: string, date = today): StaticForecast => {
  const next = { fetchedAt, days: [day(date, 7)] };
  const past = { fetchedAt, days: [day(dates[3]!, 7)] };
  return { ...next, band: 'mid', base: next, top: next, past: { base: past, mid: past, top: past } };
};

/** Answers like Open-Meteo: only the requested variables come back. */
function stubOpenMeteo(status: (params: URLSearchParams) => number = () => 200) {
  clearFetchCache();
  const requests: URLSearchParams[] = [];
  const pick = (record: object, names: string | null) => Object.fromEntries(
    Object.entries(record).filter(([key]) => ['time', ...(names ?? '').split(',')].includes(key)),
  );
  const spy = spyOn(globalThis, 'fetch').mockImplementation((async (url: string) => {
    const params = new URL(url).searchParams;
    requests.push(params);
    if (status(params) !== 200) return new Response('', { status: status(params) });
    return Response.json({
      hourly: pick(raw.hourly, params.get('hourly')),
      daily: pick(raw.daily, params.get('daily')),
    });
  }) as unknown as typeof fetch);
  return { requests, restore: () => { spy.mockRestore(); clearFetchCache(); } };
}

describe('base, top and past days', () => {
  it('asks for at most ten variables and gets the same numbers as a full request', async () => {
    const { requests, restore } = stubOpenMeteo();
    const models = ['gfs_seamless', 'ecmwf_ifs025'];
    const totals = ({ hourly, daily }: BandForecast) => ({
      hourly: hourly.map(({ time, snowfall, rain }) => ({ time, snowfall, rain })),
      daily: daily.map((d) => [d.date, d.weatherCode, d.temperatureMin, d.temperatureMax, d.windSpeedMax]),
    });
    const args = [vail.lat, vail.lon, vail.elevation.top, 'top'] as const;
    const full = await fetchMultiModelForecast(...args, models);
    const full1 = await fetchForecast(...args);
    requests.length = 0;
    const essential = await fetchMultiModelForecast(...args, models, 7, 0, 'auto', { essentialOnly: true });
    const essential1 = await fetchForecast(...args, 7, 0, 'auto', { essentialOnly: true });
    restore();

    expect(totals(essential)).toEqual(totals(full));
    expect(totals(essential1)).toEqual(totals(full1));
    expect(requests).toHaveLength(3);
    for (const params of requests) {
      const variables = ['current', 'hourly', 'daily'].flatMap((key) => params.get(key)?.split(',') ?? []);
      expect(variables.length).toBeLessThanOrEqual(10);
    }
  });

  it('fetches each elevation and only the days before the last one', async () => {
    const { requests, restore } = stubOpenMeteo();
    const details = await fetchStaticDetails(vail);
    restore();

    expect(details.base!.days!.map((d) => d.date)).toEqual(dates);
    expect(details.top!.days!.map((d) => d.date)).toEqual(dates);
    for (const band of ['base', 'mid', 'top'] as const) {
      expect(details.past![band]!.days.map((d) => d.date)).toEqual(dates.slice(0, -1));
    }
    const count = (elevation: number, past: boolean) => requests.filter((params) => (
      params.get('elevation') === String(elevation) && params.has('past_days') === past
    )).length;
    const { base, mid: middle, top } = vail.elevation;
    expect([count(base, false), count(middle, false), count(top, false)]).toEqual([3, 0, 3]);
    expect([count(base, true), count(middle, true), count(top, true)]).toEqual([1, 1, 1]);
    expect(requests.every((params) => !params.has('past_days')
      || (params.get('past_days') === '14' && !params.has('models')))).toBe(true);
  });

  it('leaves out only the part that fails', async () => {
    const warn = spyOn(console, 'warn').mockImplementation(() => {});
    const { restore } = stubOpenMeteo((params) => {
      const isTop = params.get('elevation') === String(vail.elevation.top);
      const isPast = params.has('past_days');
      return (isTop && !isPast) || (!isTop && isPast) ? 400 : 200;
    });
    const details = await fetchStaticDetails(vail);
    restore();
    expect(Object.keys(details).sort()).toEqual(['base', 'past']);
    expect(Object.keys(details.past!)).toEqual(['top']);
    expect(warn).toHaveBeenCalledTimes(3);
    warn.mockRestore();
  });

  it('leaves out past days with missing hours instead of publishing zeros', async () => {
    const warn = spyOn(console, 'warn').mockImplementation(() => {});
    const gap = structuredClone(raw);
    (gap.hourly.freezing_level_height as Array<number | null>)[10] = null;
    const fetchPast = (async (...args) => {
      args[7]?.onModelData?.(gap);
      return { band: 'mid', elevation: 0, daily: [], hourly: [] };
    }) as typeof fetchForecast;
    const { restore } = stubOpenMeteo();
    const details = await fetchStaticDetails(vail, { fetchPast });
    restore();
    expect(details.past).toBeUndefined();
    expect(warn.mock.calls.flat().join()).toContain('incomplete');
    warn.mockRestore();
  });

  it('keeps the mid-mountain forecast when the time budget is spent', async () => {
    const fetchBand = mock(fetchMultiModelForecast);
    const forecasts = { [vail.slug]: mid() };
    const before = structuredClone(forecasts);
    await addStaticDetails([vail, alta], forecasts, { budgetMs: 0, fetchBand });
    expect(forecasts).toEqual(before);
    expect(fetchBand).not.toHaveBeenCalled();
  });

  it('adds details only to resorts with a new forecast', async () => {
    const { requests, restore } = stubOpenMeteo();
    const forecasts = { [vail.slug]: mid() };
    await addStaticDetails([vail, alta], forecasts, { intervalMs: 0 });
    restore();
    expect(Object.keys(forecasts)).toEqual([vail.slug]);
    expect(Object.keys(forecasts[vail.slug]!).sort()).toEqual(['band', 'base', 'days', 'fetchedAt', 'past', 'top']);
    expect(requests).toHaveLength(9);
  });

  it('ignores gaps in today when checking past days', async () => {
    const gap = structuredClone(raw);
    const todayHour = gap.hourly.time.findIndex((time) => time.startsWith(dates.at(-1)!));
    (gap.hourly.wind_speed_10m as Array<number | null>)[todayHour] = null;
    (gap.daily.weather_code as Array<number | null>)[dates.length - 1] = null;
    const { restore } = stubOpenMeteo();
    const fetchPast = (async (...args) => {
      const result = await fetchForecast(...args.slice(0, 7) as Parameters<typeof fetchForecast>);
      args[7]?.onModelData?.(gap);
      return result;
    }) as typeof fetchForecast;
    const details = await fetchStaticDetails(vail, { fetchPast });
    restore();
    expect(details.past!.mid!.days).toHaveLength(dates.length - 1);
  });

  it('reuses live details under five hours old only when asked', async () => {
    const { requests, restore } = stubOpenMeteo();
    const live = withDetails(hoursAgo(2));
    const forecasts = { [vail.slug]: mid() };
    await addStaticDetails([vail], forecasts, { published: { [vail.slug]: live }, reuseRecent: true, intervalMs: 0 });
    expect(requests).toHaveLength(0);
    expect(forecasts[vail.slug]!.base).toEqual(live.base!);
    expect(forecasts[vail.slug]!.past).toEqual(live.past!);

    for (const [old, reuseRecent] of [
      [withDetails(hoursAgo(6)), true], [withDetails(hoursAgo(2), dates[3]!), true], [live, false],
    ] as const) {
      requests.length = 0;
      clearFetchCache();
      await addStaticDetails([vail], { [vail.slug]: mid() }, { published: { [vail.slug]: old }, reuseRecent, intervalMs: 0 });
      expect(requests).toHaveLength(9);
    }
    restore();
  });

  it('keeps live details under a day old when new ones fail or never start', async () => {
    const warn = spyOn(console, 'warn').mockImplementation(() => {});
    const { restore } = stubOpenMeteo(() => 400);
    for (const budgetMs of [0, 60_000]) {
      const live = withDetails(hoursAgo(8));
      const kept = { [vail.slug]: mid() };
      await addStaticDetails([vail], kept, { published: { [vail.slug]: live }, intervalMs: 0, budgetMs });
      expect(kept[vail.slug]!.top).toEqual(live.top!);
      expect(kept[vail.slug]!.past).toEqual(live.past!);
      expect(kept[vail.slug]!.fetchedAt).not.toBe(live.fetchedAt);

      const stale = { ...withDetails(hoursAgo(30)), fetchedAt: hoursAgo(1) };
      const dropped = { [vail.slug]: mid() };
      await addStaticDetails([vail], dropped, { published: { [vail.slug]: stale }, intervalMs: 0, budgetMs });
      expect(Object.keys(dropped[vail.slug]!)).toEqual(['fetchedAt', 'band', 'days']);
    }
    restore();
    warn.mockRestore();
  });

  for (const failure of ['hangs', 'returns 503'] as const) {
    it(`finishes the whole catalog in five minutes when one model ${failure}`, async () => {
      const warn = spyOn(console, 'warn').mockImplementation(() => {});
      const realSetImmediate = setImmediate;
      clearFetchCache();
      jest.useFakeTimers();
      const start = Date.now();
      const starts: number[] = [];
      const spy = spyOn(globalThis, 'fetch').mockImplementation((async (url: string, init?: RequestInit) => {
        starts.push(Date.now());
        if (new URL(url).searchParams.get('models') !== 'gfs_seamless') return Response.json(raw);
        if (failure === 'returns 503') return new Response('', { status: 503 });
        return new Promise<never>((_, reject) => {
          init?.signal?.addEventListener('abort', () => reject(init.signal!.reason));
        });
      }) as unknown as typeof fetch);
      const forecasts = Object.fromEntries(RESORTS.map(({ slug }) => [slug, mid()]));
      try {
        const pending = addStaticDetails(RESORTS, forecasts);
        for (;;) {
          await new Promise<void>((resolve) => realSetImmediate(resolve));
          if (!jest.getTimerCount()) break;
          jest.advanceTimersToNextTimer();
        }
        await pending;
        expect(Date.now() - start).toBeLessThanOrEqual(5 * 60_000 + 10_000);
        const busiest = Math.max(...starts.map((t, i) => (
          starts.slice(i).filter((later) => later < t + 60_000).length
        )));
        expect(busiest).toBeLessThan(600);
        expect(Object.values(forecasts).every(({ base, top, past }) => (
          base && top && past?.base && past.mid && past.top
        ))).toBe(true);
      } finally {
        spy.mockRestore();
        warn.mockRestore();
        clearFetchCache();
        jest.useRealTimers();
      }
    }, 20_000);
  }

  it('replaces only the parts that were fetched', async () => {
    const warn = spyOn(console, 'warn').mockImplementation(() => {});
    const { restore } = stubOpenMeteo((params) => (params.has('past_days') ? 200 : 400));
    const live = withDetails(hoursAgo(8));
    const before = structuredClone(live);
    const forecasts = { [vail.slug]: mid() };
    await addStaticDetails([vail], forecasts, { published: { [vail.slug]: live }, intervalMs: 0 });
    restore();
    warn.mockRestore();
    expect(forecasts[vail.slug]!.base).toEqual(before.base!);
    expect(forecasts[vail.slug]!.past!.base!.days).toHaveLength(dates.length - 1);
    expect(live).toEqual(before);
  });

  it('drops only the malformed or old parts of a published forecast', async () => {
    const good = withDetails(hoursAgo(1));
    const live = {
      ...good,
      base: { ...good.base!, fetchedAt: hoursAgo(25) },
      past: { ...good.past, mid: { fetchedAt: hoursAgo(1), days: [{ date: today }] } },
    };
    const spy = spyOn(globalThis, 'fetch').mockResolvedValueOnce(Response.json({ forecast: live }));
    const { base: _, ...rest } = good;
    expect(await fetchPublishedForecast('vail-co')).toEqual({
      ...rest, past: { base: good.past!.base!, top: good.past!.top! },
    });
    spy.mockRestore();
  });

  it('ignores a published forecast for another location or elevation', async () => {
    const forecast = withDetails(hoursAgo(1));
    const spy = spyOn(globalThis, 'fetch');
    spy.mockResolvedValueOnce(Response.json({ ...vail, forecast }));
    expect(await fetchPublishedForecast('vail-co', vail)).toEqual(forecast);
    const elevation = { ...vail.elevation, top: vail.elevation.top + 100 };
    spy.mockResolvedValueOnce(Response.json({ ...vail, elevation, forecast }));
    expect(await fetchPublishedForecast('vail-co', vail)).toBeUndefined();
    spy.mockRestore();
  });

  it('writes every elevation and past snowfall into the page', async () => {
    const template = await Bun.file(new URL('../index.html', import.meta.url)).text();
    const forecast: StaticForecast = {
      ...mid(),
      top: { fetchedAt: hoursAgo(2), days: [day(today, 10)] },
      past: {
        mid: { fetchedAt: hoursAgo(1), days: [day(dates[2]!, 2.54), day(dates[3]!, 5.08)] },
        top: { fetchedAt: hoursAgo(1), days: [day(dates[3]!, 7.62)] },
      },
    };
    const shortDate = (date: string) => `<time datetime="${date}">${new Date(date).toLocaleDateString(
      'en-US', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric' },
    )}</time>`;
    const files = buildCatalog(template, [vail], { [vail.slug]: forecast });
    const html = files.get('resort/vail-co.html')!;
    expect(html).toContain(`<h3>Mid-mountain (${vail.elevation.mid} m)</h3>`);
    expect(html).toContain(`<h3>Top (${vail.elevation.top} m)</h3>`);
    expect(html).toContain(`Updated <time datetime="${forecast.top!.fetchedAt}">`);
    expect(html).not.toContain('<h3>Base');
    expect(html).toContain('<strong>3.0 in (7.6 cm)</strong>');
    expect(html).toContain(`<td>${shortDate(dates[2]!)}</td><td>1.0 in (2.5 cm)</td><td>No data</td>`);
    expect(html).toContain(`<td>${shortDate(dates[3]!)}</td><td>2.0 in (5.1 cm)</td><td>3.0 in (7.6 cm)</td>`);
    expect(JSON.parse(files.get('resort/vail-co.json')!).forecast).toEqual(forecast);
  });
});
