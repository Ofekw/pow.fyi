import { describe, expect, it, mock, spyOn } from 'bun:test';
import type { fetchMultiModelForecast, OMForecastResponse } from '../src/data/openmeteo';
import { getResortBySlug } from '../src/data/resorts';
import { clearFetchCache } from '../src/data/retryFetch';
import type { BandForecast, DailyMetrics, HourlyMetrics } from '../src/types';
import { buildCatalog } from './build-catalog';
import { fetchPublishedForecast, fetchStaticForecast, fetchStaticForecasts } from './forecasts';

const vail = getResortBySlug('vail-co')!;
const alta = getResortBySlug('alta-ut')!;

const band = {
  band: 'mid',
  elevation: vail.elevation.mid,
  daily: [{
    date: '2026-12-24',
    weatherCode: 73,
    snowfallSum: 99,
    rainSum: 99,
    temperatureMax: -1,
    temperatureMin: -9,
    windSpeedMax: 40,
  } as DailyMetrics],
  hourly: [
    { time: '2026-12-24T03:00', temperature: -5, snowfall: 2, rain: 1.23 },
    { time: '2026-12-24T20:00', temperature: -5, snowfall: 3, rain: 0 },
    { time: '2026-12-25T03:00', temperature: -5, snowfall: 7, rain: 4 },
  ] as HourlyMetrics[],
} satisfies BandForecast;

const raw = JSON.parse(
  await Bun.file(new URL('./mocks/crystal-mountain-forecast.json', import.meta.url)).text(),
) as OMForecastResponse;

/** Stands in for fetchMultiModelForecast, reporting one complete model. */
const fetchComplete = (async (...args) => {
  args[8]?.onModelData?.(raw);
  return band;
}) as typeof fetchMultiModelForecast;

/** Answers each Open-Meteo request by its `models` parameter. */
function stubModels(reply: (model: string) => Response | Promise<Response>) {
  clearFetchCache();
  return spyOn(globalThis, 'fetch').mockImplementation((async (url: string) => (
    reply(new URL(url).searchParams.get('models') ?? 'best_match')
  )) as unknown as typeof fetch);
}

describe('static forecasts', () => {
  it('uses the mid-mountain models and the calendar-day totals', async () => {
    const fetchBand = mock(fetchComplete);
    const forecast = await fetchStaticForecast(vail, fetchBand);

    expect(fetchBand).toHaveBeenCalledWith(
      vail.lat, vail.lon, vail.elevation.mid, 'mid',
      ['gfs_seamless', 'ecmwf_ifs025', 'ncep_hrrr_conus'],
      7, 0, 'auto', expect.anything(),
    );
    expect(forecast.days).toEqual([{
      date: '2026-12-24',
      weather: 'Snow',
      snowfallCm: 5,
      rainMm: 1.2,
      temperatureMinC: -9,
      temperatureMaxC: -1,
      windSpeedMaxKmh: 40,
    }]);
  });

  it('rejects values that no model has instead of publishing zeros', async () => {
    const gaps = [
      ...(['temperature_2m', 'precipitation', 'freezing_level_height'] as const).map((key) => {
        const gap = structuredClone(raw);
        (gap.hourly[key] as Array<number | null>)[100] = null;
        return gap;
      }),
      ...(['temperature_2m_min', 'weather_code', 'wind_speed_10m_max'] as const).map((key) => {
        const gap = structuredClone(raw);
        (gap.daily[key] as Array<number | null>)[6] = null;
        return gap;
      }),
    ];
    for (const gap of gaps) {
      const fetchSpy = stubModels(() => Response.json(gap));
      await expect(fetchStaticForecast(vail)).rejects.toThrow('incomplete');
      fetchSpy.mockRestore();

      const covered = stubModels((model) => Response.json(model === 'gfs_seamless' ? raw : gap));
      expect((await fetchStaticForecast(vail)).days).toHaveLength(7);
      covered.mockRestore();
    }
  });

  it('uses the remaining models when one is down or hangs', async () => {
    const replies = [() => new Response('', { status: 400 }), () => new Promise<never>(() => {})];
    for (const reply of replies) {
      const fetchSpy = stubModels((model) => (
        model === 'ncep_hrrr_conus' ? reply() : Response.json(raw)
      ));
      expect((await fetchStaticForecast(vail, undefined, 20)).days).toHaveLength(7);
      fetchSpy.mockRestore();
    }
  });

  it('uses the best_match fallback when every named model is down', async () => {
    const fetchSpy = stubModels((model) => (
      model === 'best_match' ? Response.json(raw) : new Response('', { status: 400 })
    ));
    expect((await fetchStaticForecast(vail)).days).toHaveLength(7);
    fetchSpy.mockRestore();
  });

  it('skips a resort that fails and keeps the rest', async () => {
    const warn = spyOn(console, 'warn').mockImplementation(() => {});
    const forecasts = await fetchStaticForecasts([vail, alta], {
      intervalMs: 0,
      fetchBand: async (...args) => {
        if (args[0] === vail.lat) throw new Error('down');
        return fetchComplete(...args);
      },
    });
    expect(Object.keys(forecasts)).toEqual(['alta-ut']);
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });

  it('stops when the time budget is spent', async () => {
    const fetchBand = mock(fetchComplete);
    expect(await fetchStaticForecasts([vail, alta], { budgetMs: 0, fetchBand })).toEqual({});
    expect(fetchBand).not.toHaveBeenCalled();
  });

  it('reuses a published forecast only while it is recent and usable', async () => {
    const forecast = await fetchStaticForecast(vail, fetchComplete);
    const old = { ...forecast, fetchedAt: '2020-01-01T00:00:00.000Z' };
    const fetchSpy = spyOn(globalThis, 'fetch');
    const reply = (body: unknown) => fetchSpy.mockResolvedValueOnce(Response.json(body));

    reply({ forecast });
    expect(await fetchPublishedForecast('vail-co')).toEqual(forecast);
    reply({ forecast: old });
    expect(await fetchPublishedForecast('vail-co')).toBeUndefined();
    reply({ forecast: { ...forecast, days: [{ date: '2026-12-24' }] } });
    expect(await fetchPublishedForecast('vail-co')).toBeUndefined();
    reply({});
    expect(await fetchPublishedForecast('vail-co')).toBeUndefined();
    fetchSpy.mockRejectedValueOnce(new Error('offline'));
    expect(await fetchPublishedForecast('vail-co')).toBeUndefined();
    fetchSpy.mockRestore();
  });

  it('puts the numbers in the resort HTML and JSON, only where there is a forecast', async () => {
    const template = await Bun.file(new URL('../index.html', import.meta.url)).text();
    const forecast = await fetchStaticForecast(vail, fetchComplete);
    const files = buildCatalog(template, [vail, alta], { [vail.slug]: forecast });

    const html = files.get('resort/vail-co.html');
    expect(html).toContain('Total snowfall, 2026-12-24 to 2026-12-24: 2.0 in (5.0 cm)');
    expect(html).toContain('<td>2026-12-24</td><td>Snow</td><td>2.0 in (5.0 cm)</td>');
    expect(html).toContain(forecast.fetchedAt);
    expect(JSON.parse(files.get('resort/vail-co.json')!).forecast).toEqual(forecast);

    expect(files.get('resort/alta-ut.html')).not.toContain('<table>');
    expect(JSON.parse(files.get('resort/alta-ut.json')!)).not.toHaveProperty('forecast');
    // The service worker precaches the home page, so it must not change on every refresh
    expect(files.get('index.html')).toBe(buildCatalog(template, [vail, alta]).get('index.html'));
  });
});
