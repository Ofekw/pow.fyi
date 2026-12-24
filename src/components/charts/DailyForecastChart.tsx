import { useMemo } from 'react';
import type { EChartsOption, SeriesOption } from 'echarts';
import type { DailyMetrics, HourlyMetrics } from '@/types';
import { cmToIn } from '@/utils/weather';
import { useUnits } from '@/context/UnitsContext';
import { useTimezone } from '@/context/TimezoneContext';
import {
  getSnowAttributionPeriods,
  splitSnowAttributionPeriods,
  type SnowAttributionMode,
} from '@/components/snowTimelinePeriods';
import { BaseChart } from './BaseChart';
import {
  COLORS,
  makeTooltip,
  makeLegend,
  makeGrid,
  makeCategoryAxis,
  makeValueAxis,
  makeBarSeries,
  makeLineSeries,
} from './echarts-theme';

interface Props {
  daily: DailyMetrics[];
  /** Optional hourly data — when provided, snow bars are split by attribution periods */
  hourly?: HourlyMetrics[];
  attributionMode?: SnowAttributionMode;
}

const PERIOD_COLORS = {
  am: COLORS.morning,
  pm: COLORS.snow,
  overnight: COLORS.night,
};

export function DailyForecastChart({
  daily,
  hourly,
  attributionMode = 'calendar',
}: Props) {
  const { temp: tempUnit, snow: snowUnit } = useUnits();
  const { fmtDate } = useTimezone();
  const isImperial = tempUnit === 'F';

  const option = useMemo<EChartsOption>(() => {
    const dates = daily.map((d) =>
      fmtDate(d.date + 'T12:00:00', { weekday: 'short', month: 'numeric', day: 'numeric' }),
    );

    const toDisplay = (cm: number) =>
      isImperial ? +cmToIn(cm).toFixed(1) : +cm.toFixed(1);

    const rainData = daily.map((d) =>
      isImperial ? +(d.rainSum / 25.4).toFixed(2) : +(d.rainSum / 10).toFixed(2),
    );
    const highData = daily.map((d) =>
      isImperial ? Math.round(d.temperatureMax * 9 / 5 + 32) : Math.round(d.temperatureMax),
    );
    const lowData = daily.map((d) =>
      isImperial ? Math.round(d.temperatureMin * 9 / 5 + 32) : Math.round(d.temperatureMin),
    );
    const tempPadding = Math.max(1, Math.ceil((Math.max(...highData) - Math.min(...lowData)) / 10));

    const tempLabel = `°${tempUnit}`;
    const series: SeriesOption[] = [];
    const periodDescriptions = new Map<string, string>();
    if (hourly?.length) {
      const splits = daily.map((d) => splitSnowAttributionPeriods(d.date, hourly, attributionMode));
      getSnowAttributionPeriods(attributionMode).forEach((period, index) => {
        const name = `${period.label} (${snowUnit})`;
        const amounts = splits.map((day) => toDisplay(day[index]!.snowfall));
        periodDescriptions.set(name, period.tooltip);
        series.push(makeBarSeries(name, amounts, PERIOD_COLORS[period.colorClass], {
          barGap: '10%',
          barCategoryGap: '25%',
        }));
      });
    } else {
      series.push(makeBarSeries(`Snow (${snowUnit})`, daily.map((d) => toDisplay(d.snowfallSum)), COLORS.snow));
    }

    series.push(
      makeBarSeries(`Rain (${snowUnit})`, rainData, COLORS.rain),
      makeLineSeries(`High ${tempLabel}`, highData, COLORS.tempHigh, { yAxisIndex: 1 }),
      makeLineSeries(`Low ${tempLabel}`, lowData, COLORS.tempLow, { yAxisIndex: 1 }),
    );

    return {
      tooltip: makeTooltip(),
      legend: makeLegend(series.map((item) => String(item.name)), {
        tooltip: {
          show: periodDescriptions.size > 0,
          confine: true,
          formatter: ({ name }) => periodDescriptions.get(name) ?? '',
        },
      }),
      grid: makeGrid({ bottom: 92 }),
      xAxis: [makeCategoryAxis(dates, 'day')],
      yAxis: [
        makeValueAxis({
          name: snowUnit,
          min: 0,
          max: isImperial ? 12 : 30,
          interval: isImperial ? 2 : 5,
        }),
        makeValueAxis({
          name: tempLabel,
          position: 'right',
          min: ({ min }) => min - tempPadding,
          max: ({ max }) => max + tempPadding,
          minInterval: 1,
          splitLine: { show: false },
        }),
      ],
      series,
    };
  }, [daily, hourly, attributionMode, isImperial, tempUnit, snowUnit, fmtDate]);

  return <BaseChart option={option} height={340} group="resort-daily" />;
}
