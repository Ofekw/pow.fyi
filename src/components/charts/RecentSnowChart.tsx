import { useMemo } from 'react';
import type { EChartsOption } from 'echarts';
import type { DailyMetrics } from '@/types';
import { cmToIn, fmtSnow } from '@/utils/weather';
import { useComparison, useSharedRange } from '@/context/ComparisonContext';
import { useUnits } from '@/context/UnitsContext';
import { useTimezone } from '@/context/TimezoneContext';
import { hasReading, type MissingTimelineDay } from '@/components/timelineDates';
import { BaseChart } from './BaseChart';
import {
  COLORS,
  COMPACT_LEGEND,
  COMPACT_SIDES,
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
  days: Array<DailyMetrics | MissingTimelineDay>;
}

export function RecentSnowChart({ days }: Props) {
  const { temp: tempUnit, snow: snowUnit } = useUnits();
  const { fmtDate } = useTimezone();
  const compact = useComparison()?.compact ?? false;
  const isImperial = snowUnit === 'in';

  const readings = days.filter(hasReading);
  const totalSnow = readings.reduce((s, d) => s + d.snowfallSum, 0);

  const { snowData, cumulativeData, highData, lowData } = useMemo(() => {
    let runningTotal = 0;
    const toTemp = (celsius: number) => isImperial
      ? Math.round(celsius * 9 / 5 + 32)
      : Math.round(celsius);
    const snowData = plotRows(days, (d) =>
      isImperial ? +cmToIn(d.snowfallSum).toFixed(1) : +d.snowfallSum.toFixed(1),
    );

    return {
      snowData,
      cumulativeData: snowData.map((snow) =>
        snow === null ? null : +(runningTotal += snow).toFixed(1),
      ),
      highData: plotRows(days, (d) => toTemp(d.temperatureMax)),
      lowData: plotRows(days, (d) => toTemp(d.temperatureMin)),
    };
  }, [days, isImperial]);

  const sharedSnow = useSharedRange('recent-snow', 0, rangeOf(snowData, cumulativeData).max);
  const ownTemps = rangeOf(highData, lowData);
  const sharedTemps = useSharedRange(
    'recent-temp', Math.min(0, ownTemps.min), Math.max(0, ownTemps.max),
  );

  const option = useMemo<EChartsOption>(() => {
    const dates = days.map((d) =>
      fmtDate(d.date + 'T12:00:00', { month: 'numeric', day: 'numeric' }),
    );

    const snowfall = `Snowfall (${snowUnit})`;
    const cumulative = `Cumulative (${snowUnit})`;
    const high = `High °${tempUnit}`;
    const low = `Low °${tempUnit}`;

    return {
      tooltip: makeTooltip(),
      legend: makeLegend([snowfall, cumulative, high, low], {
        ...(compact && COMPACT_LEGEND),
        bottom: 36,
      }),
      grid: makeGrid(compact ? { ...COMPACT_SIDES, bottom: 134 } : { bottom: 114 }),
      dataZoom: makeDataZoom(0, !compact),
      xAxis: [makeCategoryAxis(dates)],
      yAxis: [
        makeValueAxis({ name: snowUnit, ...(sharedSnow && tidyAxis(sharedSnow)) }),
        makeValueAxis({
          name: `°${tempUnit}`,
          position: 'right',
          ...(sharedTemps && tidyAxis(sharedTemps)),
          splitLine: { show: false },
        }),
      ],
      series: [
        makeBarSeries(snowfall, snowData, COLORS.snow, { barMaxWidth: 18 }),
        makeDashedLineSeries(cumulative, cumulativeData, COLORS.cumulative),
        makeLineSeries(high, highData, COLORS.tempHigh, { yAxisIndex: 1 }),
        makeLineSeries(low, lowData, COLORS.tempLow, { yAxisIndex: 1 }),
      ],
    };
  }, [
    days, snowData, cumulativeData, highData, lowData, sharedSnow, sharedTemps,
    snowUnit, tempUnit, fmtDate, compact,
  ]);

  return (
    <div className="recent-snow-chart">
      <div className="recent-snow-chart__header">
        <span className="recent-snow-chart__total">
          <strong>{fmtSnow(totalSnow, snowUnit)}</strong>
          <span className="recent-snow-chart__subtitle"> over {readings.length} days</span>
        </span>
      </div>
      <BaseChart option={option} height={compact ? 340 : 320} group="resort-recent" />
    </div>
  );
}
