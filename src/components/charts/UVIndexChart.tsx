import { useMemo } from 'react';
import type { EChartsOption } from 'echarts';
import type { DailyMetrics } from '@/types';
import { useTimezone } from '@/context/TimezoneContext';
import { BaseChart } from './BaseChart';
import {
  COLORS,
  makeTooltip,
  makeLegend,
  makeGrid,
  makeCategoryAxis,
  makeValueAxis,
} from './echarts-theme';

interface Props {
  daily: DailyMetrics[];
}

const LEVELS = [
  { max: 2, label: 'Low', color: COLORS.uvLow },
  { max: 5, label: 'Moderate', color: COLORS.uvModerate },
  { max: 7, label: 'High', color: COLORS.uvHigh },
  { max: 10, label: 'Very High', color: COLORS.uvVeryHigh },
  { max: Infinity, label: 'Extreme', color: COLORS.uvExtreme },
];
const levelFor = (uv: number) => LEVELS.find((level) => uv <= level.max)!;
const uvFormat = new Intl.NumberFormat('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 2 });
const legendItems = LEVELS.map(({ label, max, color }, index) => {
  const lower = LEVELS[index - 1]?.max;
  const range = lower === undefined ? `≤${max}` : max === Infinity ? `>${lower}` : `>${lower} to ${max}`;
  return { name: `${label} ${range}`, color };
});

export function UVIndexChart({ daily }: Props) {
  const { fmtDate } = useTimezone();

  const option = useMemo<EChartsOption>(() => {
    const dates = daily.map((d) =>
      fmtDate(d.date + 'T12:00:00', { weekday: 'short', month: 'numeric', day: 'numeric' }),
    );
    const uvData = daily.map((d) => ({
      value: d.uvIndexMax,
      itemStyle: { color: levelFor(d.uvIndexMax).color },
    }));

    return {
      tooltip: makeTooltip({
        valueFormatter: (value) => typeof value === 'number'
          ? `${uvFormat.format(value)} (${levelFor(value).label})`
          : '—',
      }),
      legend: makeLegend(legendItems.map(({ name }) => name), {
        itemWidth: 10,
        itemGap: 8,
        selectedMode: false,
      }),
      grid: makeGrid({ top: 24, bottom: 92, left: 28, right: 8 }),
      xAxis: [makeCategoryAxis(dates, 'day')],
      yAxis: [
        makeValueAxis({
          min: 0,
          max: 12,
          interval: 2,
        }),
      ],
      series: [
        {
          name: 'UV Index',
          type: 'bar',
          stack: 'uv',
          data: uvData,
          barMaxWidth: 28,
          itemStyle: { borderRadius: [4, 4, 0, 0] },
          label: {
            show: true,
            position: 'top',
            formatter: ({ value }) => typeof value === 'number' ? uvFormat.format(value) : '—',
            color: COLORS.text,
            fontSize: 12,
          },
        },
        // Share the bar slot so the five legend keys don't displace the daily values.
        ...legendItems.map(({ name, color }) => ({
          name,
          type: 'bar' as const,
          stack: 'uv',
          data: [],
          itemStyle: { color },
        })),
      ],
    };
  }, [daily, fmtDate]);

  return <BaseChart option={option} height={260} />;
}
