import { useMemo } from 'react';
import type { EChartsOption } from 'echarts';
import type { HourlyMetrics } from '@/types';
import { cmToIn } from '@/utils/weather';
import { useComparison, useSharedRange } from '@/context/ComparisonContext';
import { useUnits } from '@/context/UnitsContext';
import { useTimezone } from '@/context/TimezoneContext';
import type { MissingTimelineHour } from '@/components/timelineDates';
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
  makeDashedLineSeries,
  makeDataZoom,
  plotRows,
  rangeOf,
  tidyAxis,
} from './echarts-theme';

interface Props {
  hourly: Array<HourlyMetrics | MissingTimelineHour>;
}

export function HourlyDetailChart({ hourly }: Props) {
  const { temp: tempUnit, snow: snowUnit } = useUnits();
  const { fmtDate } = useTimezone();
  const compact = useComparison()?.compact ?? false;
  const isImperial = tempUnit === 'F';

  const { snowData, rainData, tempData, feelsData, windData, gustsData } = useMemo(() => {
    const toTemp = (celsius: number) =>
      isImperial ? Math.round(celsius * 9 / 5 + 32) : Math.round(celsius);
    const toSpeed = (kmh: number) =>
      isImperial ? Math.round(kmh * 0.621371) : Math.round(kmh);

    return {
      snowData: plotRows(hourly, (h) =>
        isImperial ? +cmToIn(h.snowfall).toFixed(2) : +h.snowfall.toFixed(1),
      ),
      rainData: plotRows(hourly, (h) =>
        isImperial ? +(h.rain / 25.4).toFixed(2) : +(h.rain / 10).toFixed(2),
      ),
      tempData: plotRows(hourly, (h) => toTemp(h.temperature)),
      feelsData: plotRows(hourly, (h) => toTemp(h.apparentTemperature)),
      windData: plotRows(hourly, (h) => toSpeed(h.windSpeed)),
      gustsData: plotRows(hourly, (h) => toSpeed(h.windGusts)),
    };
  }, [hourly, isImperial]);

  const sharedPrecip = useSharedRange('hourly-precip', 0, rangeOf(snowData, rainData).max);
  const ownValues = rangeOf(tempData, feelsData, windData, gustsData);
  const sharedValues = useSharedRange(
    'hourly-values', Math.min(0, ownValues.min), Math.max(0, ownValues.max),
  );

  const option = useMemo<EChartsOption>(() => {
    const times = hourly.map((h) =>
      fmtDate(h.time, { weekday: 'short', hour: 'numeric' }),
    );

    const precipLabel = isImperial ? 'in' : snowUnit;
    const tempLabel = `°${tempUnit}`;
    const windLabel = isImperial ? 'mph' : 'km/h';

    return {
      tooltip: makeTooltip(),
      legend: makeLegend(
        [`Snow (${precipLabel})`, `Rain (${precipLabel})`, `Temp ${tempLabel}`, `Feels ${tempLabel}`, `Wind (${windLabel})`, `Gusts (${windLabel})`],
        { ...(compact && COMPACT_LEGEND), bottom: 36 },
      ),
      grid: makeGrid(compact ? { ...COMPACT_SIDES, bottom: 134 } : { bottom: 114 }),
      dataZoom: makeDataZoom(0, !compact),
      xAxis: [makeCategoryAxis(times, 'hour')],
      yAxis: [
        makeValueAxis({
          name: precipLabel,
          ...growingAxis(isImperial ? 1 : 2.5, isImperial ? 0.2 : 0.5, sharedPrecip?.max),
        }),
        makeValueAxis({
          name: `${tempLabel} / ${windLabel}`,
          position: 'right',
          ...(sharedValues && tidyAxis(sharedValues)),
          splitLine: { show: false },
        }),
      ],
      series: [
        makeBarSeries(`Snow (${precipLabel})`, snowData, COLORS.snow, { yAxisIndex: 0 }),
        makeBarSeries(`Rain (${precipLabel})`, rainData, COLORS.rain, { yAxisIndex: 0 }),
        makeLineSeries(`Temp ${tempLabel}`, tempData, COLORS.tempHigh, { yAxisIndex: 1 }),
        makeDashedLineSeries(`Feels ${tempLabel}`, feelsData, COLORS.feels, { yAxisIndex: 1 }),
        makeLineSeries(`Wind (${windLabel})`, windData, COLORS.wind, { yAxisIndex: 1 }),
        makeDashedLineSeries(`Gusts (${windLabel})`, gustsData, COLORS.gusts, {
          yAxisIndex: 1,
        }),
      ],
    };
  }, [
    hourly, snowData, rainData, tempData, feelsData, windData, gustsData, sharedPrecip, sharedValues,
    isImperial, tempUnit, snowUnit, fmtDate, compact,
  ]);

  return <BaseChart option={option} height={compact ? 360 : 340} group="resort-hourly" />;
}
