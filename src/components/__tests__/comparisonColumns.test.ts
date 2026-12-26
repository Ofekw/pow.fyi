import { describe, it, expect } from 'bun:test';
import { addDayHours, alignPanels } from '@/components/comparisonColumns';
import type { ResortData } from '@/hooks/useResortData';
import type { BandForecast, DailyMetrics, HourlyMetrics, Resort } from '@/types';

const resort = (slug: string) => ({ slug, name: slug }) as Resort;

const day = (date: string, snowfallSum: number) => ({ date, snowfallSum }) as DailyMetrics;

const hours = (date: string, from: number, to: number) =>
  Array.from({ length: to - from }, (_, i) => ({
    time: `${date}T${String(from + i).padStart(2, '0')}:00`,
    snowfall: 1,
  })) as HourlyMetrics[];

function data(
  daily: DailyMetrics[],
  hourly: HourlyMetrics[] = [],
  recentDays: DailyMetrics[] = [],
): ResortData {
  const band = { band: 'mid', elevation: 1500, daily, hourly } as BandForecast;
  return {
    forecast: { fetchedAt: '', base: band, mid: band, top: band } as ResortData['forecast'],
    loading: false,
    error: null,
    recentDays,
    recentLoading: false,
    refresh: () => {},
  };
}

describe('alignPanels', () => {
  it('starts every resort on the same day when one loaded before midnight', () => {
    const { dates, panels } = alignPanels([
      { resort: resort('before'), data: data([day('2024-02-14', 4), day('2024-02-15', 5)]) },
      { resort: resort('after'), data: data([day('2024-02-15', 0), day('2024-02-16', 6)]) },
    ], 'mid', 'calendar');

    expect(dates).toEqual(['2024-02-15', '2024-02-16']);
    // The first resort has no Feb 16 yet. That's unknown, unlike the second one's dry Feb 15.
    expect(panels.map(({ snowfall }) => snowfall)).toEqual([[5, null], [0, 6]]);
    expect(panels[0]!.days[1]).toEqual({ date: '2024-02-16', missing: true });
  });

  it('shows the same two weeks of past snow, with gaps where a resort has no record', () => {
    const { panels } = alignPanels([
      {
        resort: resort('gap'),
        data: data([day('2024-03-02', 0)], [], [day('2024-02-29', 3), day('2024-03-02', 9)]),
      },
      { resort: resort('loading') },
    ], 'mid', 'calendar');

    const [gap, loading] = panels.map(({ pastDays }) => pastDays);
    expect(gap!.map(({ date }) => date)).toEqual(loading!.map(({ date }) => date));
    expect(gap).toHaveLength(14);
    expect(gap!.slice(-2)).toEqual([day('2024-02-29', 3), { date: '2024-03-01', missing: true }]);
  });

  it('waits only for resorts that have neither a forecast nor an error', () => {
    const loaded = data([day('2024-02-15', 1)]);
    const { panels } = alignPanels([
      { resort: resort('not started') },
      { resort: resort('loading'), data: { ...loaded, forecast: null, loading: true } },
      { resort: resort('failed'), data: { ...loaded, forecast: null, error: 'Failed' } },
      { resort: resort('refreshing'), data: { ...loaded, loading: true } },
    ], 'mid', 'calendar');

    expect(panels.map(({ waiting }) => waiting)).toEqual([true, true, false, false]);
  });
});

describe('addDayHours', () => {
  const date = '2024-02-15';
  const { panels } = alignPanels([
    { resort: resort('all'), data: data([day(date, 24)], [...hours('2024-02-14', 18, 24), ...hours(date, 0, 24)]) },
    { resort: resort('some'), data: data([day(date, 4)], [...hours(date, 0, 5), ...hours(date, 6, 24)]) },
  ], 'mid', 'calendar');

  it('puts the same hour in the same place when a resort is missing some', () => {
    const [all, some] = addDayHours(panels, date, 'calendar').map(({ dayHours }) => dayHours);
    expect(some!.map(({ time }) => time)).toEqual(all!.map(({ time }) => time));
    expect(some![5]).toEqual({ time: `${date}T05:00`, missing: true });
    expect(some![6]).toMatchObject({ time: `${date}T06:00`, snowfall: 1 });
  });

  it('includes the evening before in ski-day hours only', () => {
    const [column] = addDayHours(panels, date, 'ski');
    expect(column!.snowHours[0]!.time).toBe('2024-02-14T18:00');
    expect(column!.dayHours[0]!.time).toBe(`${date}T00:00`);
  });
});
