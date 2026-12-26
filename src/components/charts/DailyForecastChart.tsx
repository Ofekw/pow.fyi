import { useMemo } from 'react';
import type { EChartsOption, SeriesOption } from 'echarts';
import type { DailyMetrics, HourlyMetrics } from '@/types';
import { cmToIn } from '@/utils/weather';
import { useComparison, useSharedRange } from '@/context/ComparisonContext';
import { useUnits } from '@/context/UnitsContext';
import { useTimezone } from '@/context/TimezoneContext';
import {
  getSnowAttributionPeriods,
  splitSnowAttributionPeriods,
  type SnowAttributionMode,
} from '@/components/snowTimelinePeriods';
import type { MissingTimelineDay } from '@/components/timelineDates';
import { BaseChart } from './BaseChart';
import {
  COLORS,
  COMPACT_LEGEND,
  COMPACT_SIDES,
  growingAxis,
  makeTooltip,
  makeLegend,
  makeGrid,
  makeCategoryAxis,
  makeValueAxis,
  makeBarSeries,
  makeLineSeries,
  plotRows,
  rangeOf,
  tidyAxis,
} from './echarts-theme';

interface Props {
  daily: Array<DailyMetrics | MissingTimelineDay>;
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
  const compact = useComparison()?.compact ?? false;
  const isImperial = tempUnit === 'F';

  const { snowData, rainData, highData, lowData } = useMemo(() => {
    const toDisplay = (cm: number) =>
      isImperial ? +cmToIn(cm).toFixed(1) : +cm.toFixed(1);
    const toTemp = (celsius: number) =>
      isImperial ? Math.round(celsius * 9 / 5 + 32) : Math.round(celsius);

    return {
      snowData: hourly?.length
        ? getSnowAttributionPeriods(attributionMode).map((_, index) =>
            plotRows(daily, (d) =>
              toDisplay(splitSnowAttributionPeriods(d.date, hourly, attributionMode)[index]!.snowfall),
            ),
          )
        : [plotRows(daily, (d) => toDisplay(d.snowfallSum))],
      rainData: plotRows(daily, (d) =>
        isImperial ? +(d.rainSum / 25.4).toFixed(2) : +(d.rainSum / 10).toFixed(2),
      ),
      highData: plotRows(daily, (d) => toTemp(d.temperatureMax)),
      lowData: plotRows(daily, (d) => toTemp(d.temperatureMin)),
    };
  }, [daily, hourly, attributionMode, isImperial]);

  const ownTemps = rangeOf(highData, lowData);
  const sharedTemps = useSharedRange('daily-temp', ownTemps.min, ownTemps.max);
  const sharedSnow = useSharedRange('daily-snow', 0, rangeOf(rainData, ...snowData).max);
  const temps = sharedTemps ?? ownTemps;
  const tempPadding = Math.max(1, Math.ceil((temps.max - temps.min) / 10));

  const option = useMemo<EChartsOption>(() => {
    const dates = daily.map((d) =>
      fmtDate(d.date + 'T12:00:00', { weekday: 'short', month: 'numeric', day: 'numeric' }),
    );

    const tempLabel = `°${tempUnit}`;
    const series: SeriesOption[] = [];
    const periodDescriptions = new Map<string, string>();
    if (hourly?.length) {
      getSnowAttributionPeriods(attributionMode).forEach((period, index) => {
        const name = `${period.label} (${snowUnit})`;
        periodDescriptions.set(name, period.tooltip);
        series.push(makeBarSeries(name, snowData[index]!, PERIOD_COLORS[period.colorClass], {
          barGap: '10%',
          barCategoryGap: '25%',
        }));
      });
    } else {
      series.push(makeBarSeries(`Snow (${snowUnit})`, snowData[0]!, COLORS.snow));
    }

    series.push(
      makeBarSeries(`Rain (${snowUnit})`, rainData, COLORS.rain),
      makeLineSeries(`High ${tempLabel}`, highData, COLORS.tempHigh, { yAxisIndex: 1 }),
      makeLineSeries(`Low ${tempLabel}`, lowData, COLORS.tempLow, { yAxisIndex: 1 }),
    );

    return {
      tooltip: makeTooltip(),
      legend: makeLegend(series.map((item) => String(item.name)), {
        ...(compact && COMPACT_LEGEND),
        tooltip: {
          show: periodDescriptions.size > 0,
          confine: true,
          formatter: ({ name }) => periodDescriptions.get(name) ?? '',
        },
      }),
      grid: makeGrid(compact ? { ...COMPACT_SIDES, bottom: 112 } : { bottom: 92 }),
      xAxis: [makeCategoryAxis(dates, compact ? 'compact-day' : 'day')],
      yAxis: [
        makeValueAxis({
          name: snowUnit,
          ...growingAxis(isImperial ? 12 : 30, isImperial ? 2 : 5, sharedSnow?.max),
        }),
        makeValueAxis({
          name: tempLabel,
          position: 'right',
          ...(sharedTemps
            ? tidyAxis({ min: sharedTemps.min - tempPadding, max: sharedTemps.max + tempPadding })
            : {
                min: ({ min }) => min - tempPadding,
                max: ({ max }) => max + tempPadding,
                minInterval: 1,
              }),
          splitLine: { show: false },
        }),
      ],
      series,
    };
  }, [
    daily, hourly?.length, snowData, rainData, highData, lowData, sharedSnow, sharedTemps, tempPadding,
    attributionMode, isImperial, tempUnit, snowUnit, fmtDate, compact,
  ]);

  return <BaseChart option={option} height={compact ? 360 : 340} group="resort-daily" />;
}
