import { afterEach, beforeEach, describe, expect, it, mock, spyOn } from 'bun:test';
import { useEffect } from 'react';
import { waitFor } from '@testing-library/react';
import * as echarts from 'echarts';
import * as reactECharts from 'echarts-for-react';
import ReactEChartsCore from 'echarts-for-react/lib/core';
import * as baseChart from '@/components/charts/BaseChart';
import { DailyForecastChart } from '@/components/charts/DailyForecastChart';
import { HourlyDetailChart } from '@/components/charts/HourlyDetailChart';
import { RecentSnowChart } from '@/components/charts/RecentSnowChart';
import { ComparisonProvider } from '@/context/ComparisonContext';
import { renderWithProviders } from '@/test/test-utils';
import type { DailyMetrics, HourlyMetrics } from '@/types';

const day = (date: string, snowfallSum: number, temperatureMax = 0) => ({
  date, snowfallSum, rainSum: 0, temperatureMax, temperatureMin: temperatureMax - 8,
}) as DailyMetrics;

const hour = (time: string) => ({
  time, snowfall: 1, rain: 0, temperature: -5, apparentTemperature: -9, windSpeed: 20, windGusts: 40,
}) as HourlyMetrics;

const hours = [
  hour('2025-01-15T00:00'),
  { time: '2025-01-15T01:00', missing: true as const },
  hour('2025-01-15T02:00'),
];

interface DrawnOption {
  yAxis: { min?: unknown; max?: unknown; interval?: number }[];
  series: { data: (number | null)[] }[];
  dataZoom: { start?: number; end?: number; preventDefaultMouseMove?: boolean }[];
  legend: { selected?: Record<string, boolean> }[];
}

/** Options from the latest render, one per chart in page order. */
function captureOptions() {
  const chart = spyOn(baseChart, 'BaseChart').mockReturnValue(<div />);
  return (count: number) =>
    chart.mock.calls.slice(-count).map(([{ option }]) => option as unknown as DrawnOption);
}

beforeEach(() => localStorage.setItem('pow_units', 'metric'));

afterEach(() => {
  localStorage.clear();
  mock.restore();
});

describe('charts of compared resorts', () => {
  it('share a scale that fits every resort shown', () => {
    const latest = captureOptions();
    const mild = <DailyForecastChart key="mild" daily={[day('2025-01-15', 2, 5)]} />;
    const snowy = <DailyForecastChart key="snowy" daily={[day('2025-01-15', 40, -12)]} />;
    const loading = <DailyForecastChart key="loading" daily={[{ date: '2025-01-15', missing: true }]} />;

    const { rerender } = renderWithProviders(
      <ComparisonProvider>{[mild, snowy, loading]}</ComparisonProvider>,
    );
    const [first, ...others] = latest(3).map(({ yAxis }) => yAxis);
    for (const axes of others) expect(axes).toEqual(first!);
    const [snow, temperature] = first!;
    expect(snow!.max).toBeGreaterThanOrEqual(40);
    expect(temperature!.min).toBeLessThan(-20);
    expect(temperature!.max).toBeGreaterThan(5);

    rerender(<ComparisonProvider>{[mild]}</ComparisonProvider>);
    expect(latest(1)[0]!.yAxis[0]).toMatchObject({ min: 0, max: 30, interval: 5 });
  });

  it('leave gaps for missing days and hours instead of drawing zero', () => {
    const latest = captureOptions();
    renderWithProviders(
      <ComparisonProvider>
        <RecentSnowChart
          days={[day('2025-01-12', 3), { date: '2025-01-13', missing: true }, day('2025-01-14', 0), day('2025-01-15', 5)]}
        />
        <HourlyDetailChart hourly={hours} />
      </ComparisonProvider>,
    );

    const [recent, hourly] = latest(2).map(({ series }) => series.map(({ data }) => data));
    const [snow, total, high] = recent!;
    expect(snow).toEqual([3, null, 0, 5]);
    expect(total).toEqual([3, null, 3, 8]);
    expect(high).toEqual([0, null, 0, 0]);
    for (const data of hourly!) {
      expect(data[1]).toBeNull();
      expect(data[2]).not.toBeNull();
    }
  });

  it('let swipes scroll the page only when panels are narrow', () => {
    const latest = captureOptions();
    const charts = <><HourlyDetailChart hourly={hours} /><RecentSnowChart days={[]} /></>;
    const blocksSwipes = () =>
      latest(2).map(({ dataZoom }) => dataZoom[0]!.preventDefaultMouseMove);

    renderWithProviders(<ComparisonProvider compact>{charts}</ComparisonProvider>);
    expect(blocksSwipes()).toEqual([false, false]);
    renderWithProviders(<ComparisonProvider>{charts}</ComparisonProvider>);
    expect(blocksSwipes()).toEqual([true, true]);
    renderWithProviders(charts);
    expect(blocksSwipes()).toEqual([true, true]);
  });

  it('give an added resort the zoom and hidden series already chosen', () => {
    const drawn: echarts.ECharts[] = [];
    function DrawnChart({ option, onChartReady }: reactECharts.EChartsReactProps) {
      useEffect(() => {
        const chart = echarts.init(null, null, { renderer: 'svg', ssr: true, width: 300, height: 340 });
        chart.setOption(option);
        drawn.push(chart);
        onChartReady?.(chart);
        return () => chart.dispose();
        // Drawn once, like the real component.
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, []);
      return null;
    }
    spyOn(reactECharts, 'default').mockImplementation(DrawnChart as never);

    const panels = (count: number) => (
      <ComparisonProvider>
        {Array.from({ length: count }, (_, i) => <HourlyDetailChart key={i} hourly={hours} />)}
      </ComparisonProvider>
    );
    const { rerender } = renderWithProviders(panels(1));
    drawn[0]!.dispatchAction({ type: 'dataZoom', start: 25, end: 50 });
    drawn[0]!.dispatchAction({ type: 'legendUnSelect', name: 'Snow (cm)' });
    rerender(panels(2));

    expect(drawn).toHaveLength(2);
    const { dataZoom, legend } = drawn[1]!.getOption() as unknown as DrawnOption;
    expect(dataZoom[0]).toMatchObject({ start: 25, end: 50 });
    expect(legend[0]!.selected).toMatchObject({ 'Snow (cm)': false });
  });

  it('stay linked and on one scale as resorts load and join', async () => {
    const svgCharts = {
      ...echarts,
      init: (...[element, theme, options]: Parameters<typeof echarts.init>) =>
        echarts.init(element, theme, { ...options, renderer: 'svg', width: 300, height: 340 }),
    };
    spyOn(reactECharts, 'default').mockImplementation(((props: reactECharts.EChartsReactProps) =>
      <ReactEChartsCore {...props} echarts={svgCharts} />) as never);
    spyOn(window, 'matchMedia').mockReturnValue({ matches: true } as MediaQueryList);

    const panels = (...snowfalls: number[]) => (
      <ComparisonProvider>
        {snowfalls.map((snow) => <DailyForecastChart key={snow} daily={[day('2025-01-15', snow)]} />)}
      </ComparisonProvider>
    );
    const { container, rerender } = renderWithProviders(panels(2, 40));
    const charts = () => [...container.querySelectorAll<HTMLElement>('.echarts-for-react')]
      .map((element) => echarts.getInstanceByDom(element)!);
    const drawn = () => charts().map((chart) => chart.getOption() as unknown as DrawnOption);
    const linked = (count: number) => waitFor(() =>
      expect(charts().map(({ group }) => group)).toEqual(Array(count).fill('resort-daily')));

    await linked(2);
    rerender(panels(2, 40, 90));
    await linked(3);
    const [first, ...others] = drawn().map(({ yAxis }) => yAxis[0]!.max);
    expect(first).toBeGreaterThanOrEqual(90);
    expect(others).toEqual([first, first]);

    charts()[0]!.dispatchAction({ type: 'legendUnSelect', name: 'High °C' });
    for (const { legend } of drawn()) expect(legend[0]!.selected).toMatchObject({ 'High °C': false });
  });
});

it('keeps the usual snow axis on a resort page, however much falls', () => {
  const latest = captureOptions();
  renderWithProviders(<DailyForecastChart daily={[day('2025-01-15', 40)]} />);
  expect(latest(1)[0]!.yAxis[0]).toMatchObject({ min: 0, max: 30, interval: 5 });
});
