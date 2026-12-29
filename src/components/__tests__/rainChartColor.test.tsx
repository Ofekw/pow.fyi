import { afterEach, describe, expect, it, mock, spyOn } from 'bun:test';
import { readFileSync } from 'node:fs';
import * as baseChart from '@/components/charts/BaseChart';
import { DailyForecastChart } from '@/components/charts/DailyForecastChart';
import { HourlyDetailChart } from '@/components/charts/HourlyDetailChart';
import { COLORS } from '@/components/charts/echarts-theme';
import { renderWithProviders } from '@/test/test-utils';
import type { DailyMetrics, HourlyMetrics } from '@/types';

afterEach(() => mock.restore());

describe('rain chart color', () => {
  it('uses the same red for daily and hourly rain bars and the CSS token', () => {
    const chart = spyOn(baseChart, 'BaseChart').mockReturnValue(<div />);
    const daily = [{ date: '2025-01-15', snowfallSum: 2, rainSum: 5, temperatureMax: 1, temperatureMin: -2 }] as DailyMetrics[];
    const hourly = [{ time: '2025-01-15T12:00', snowfall: 1, rain: 5, temperature: 1, apparentTemperature: 0, windSpeed: 2, windGusts: 3 }] as HourlyMetrics[];

    renderWithProviders(<><DailyForecastChart daily={daily} /><HourlyDetailChart hourly={hourly} /></>);

    const colors = chart.mock.calls.map(([{ option }]) => {
      const series = option.series as { name: string; itemStyle: { color: string } }[];
      return series.find(({ name }) => name.startsWith('Rain ('))?.itemStyle.color;
    });
    expect(colors).toEqual(['#ff6e81', '#ff6e81']);
    expect(COLORS.rain).toBe('#ff6e81');
    expect(readFileSync('src/styles/index.css', 'utf8')).toContain(`--chart-rain: ${COLORS.rain};`);
  });
});
