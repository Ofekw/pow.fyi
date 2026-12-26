import { useMemo } from 'react';
import type { EChartsOption } from 'echarts';
import type { HourlyMetrics } from '@/types';
import { cmToIn, fmtSnow } from '@/utils/weather';
import { useComparison, useSharedRange } from '@/context/ComparisonContext';
import { useUnits } from '@/context/UnitsContext';
import { useTimezone } from '@/context/TimezoneContext';
import { hasReading, type MissingTimelineHour } from '@/components/timelineDates';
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
} from './echarts-theme';

interface Props {
  hourly: Array<HourlyMetrics | MissingTimelineHour>;
  /** Heading above the chart, e.g. "Monday 2/10". Leave out when the section already has one. */
  dayLabel?: string;
  /** Snowfall for the selected calendar or ski day, in cm. */
  snowfallSum?: number;
}

export function HourlySnowChart({ hourly, dayLabel, snowfallSum }: Props) {
  const { snow: snowUnit } = useUnits();
  const { fmtDate } = useTimezone();
  const compact = useComparison()?.compact ?? false;
  const isImperial = snowUnit === 'in';

  const totalSnow = snowfallSum ?? hourly.filter(hasReading).reduce((s, h) => s + h.snowfall, 0);

  const snowData = useMemo(
    () => plotRows(hourly, (h) => isImperial ? +cmToIn(h.snowfall).toFixed(2) : +h.snowfall.toFixed(1)),
    [hourly, isImperial],
  );
  const sharedSnow = useSharedRange('hourly-snow', 0, rangeOf(snowData).max);

  const option = useMemo<EChartsOption>(() => {
    const hours = hourly.map((h) => fmtDate(h.time, { weekday: 'short', hour: 'numeric' }));
    const probData = plotRows(hourly, (h) => h.precipitationProbability);
    const snowLabel = `Snow (${snowUnit})`;
    const probabilityLabel = 'Precip chance (%)';

    return {
      tooltip: makeTooltip(),
      legend: makeLegend([snowLabel, probabilityLabel], compact ? COMPACT_LEGEND : undefined),
      grid: makeGrid(compact ? { ...COMPACT_SIDES, bottom: 76 } : undefined),
      xAxis: [makeCategoryAxis(hours, 'hour')],
      yAxis: [
        makeValueAxis({
          name: snowUnit,
          ...growingAxis(isImperial ? 1 : 2.5, isImperial ? 0.2 : 0.5, sharedSnow?.max),
        }),
        makeValueAxis({
          name: '%',
          min: 0,
          max: 100,
          interval: 25,
          position: 'right',
          splitLine: { show: false },
        }),
      ],
      series: [
        makeBarSeries(snowLabel, snowData, COLORS.snow, { barMaxWidth: 20 }),
        makeLineSeries(probabilityLabel, probData, COLORS.cumulative, {
          yAxisIndex: 1,
          lineStyle: { color: COLORS.cumulative, width: 2.5, type: 'dotted' },
        }),
      ],
    };
  }, [hourly, snowData, sharedSnow, isImperial, snowUnit, fmtDate, compact]);

  return (
    <div className="hourly-snow-chart">
      <div className="hourly-snow-chart__header">
        {dayLabel && (
          <h3 className="section-subtitle">Hourly snow <span className="hourly-snow-chart__label">{dayLabel}</span></h3>
        )}
        <span className="hourly-snow-chart__total">
          {totalSnow > 0 ? fmtSnow(totalSnow, snowUnit) : 'No snow expected'}
        </span>
      </div>
      <BaseChart option={option} height={compact ? 254 : 236} group="resort-hourly-snow" />
    </div>
  );
}
