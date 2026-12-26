import { useMemo } from 'react';
import type { EChartsOption, LineSeriesOption } from 'echarts';
import type { HourlyMetrics } from '@/types';
import { useComparison, useSharedRange } from '@/context/ComparisonContext';
import { useUnits } from '@/context/UnitsContext';
import { useTimezone } from '@/context/TimezoneContext';
import type { MissingTimelineHour } from '@/components/timelineDates';
import { BaseChart } from './BaseChart';
import {
  COLORS,
  COMPACT_LEGEND,
  makeTooltip,
  makeLegend,
  makeGrid,
  makeCategoryAxis,
  makeValueAxis,
  plotRows,
  rangeOf,
  tidyAxis,
} from './echarts-theme';

interface Props {
  hourly: Array<HourlyMetrics | MissingTimelineHour>;
  /** Optional resort elevation to show as reference line (meters) */
  resortElevation?: number;
}

export function FreezingLevelChart({ hourly, resortElevation }: Props) {
  const { elev } = useUnits();
  const { fmtDate } = useTimezone();
  const comparison = useComparison();
  const compact = comparison?.compact ?? false;
  const comparing = comparison !== null;
  const isImperial = elev === 'ft';

  const freezeData = useMemo(
    () => plotRows(hourly, (h) =>
      isImperial
        ? Math.round(h.freezingLevelHeight * 3.28084)
        : Math.round(h.freezingLevelHeight),
    ),
    [hourly, isImperial],
  );
  const elevValue = resortElevation && isImperial
    ? Math.round(resortElevation * 3.28084)
    : resortElevation;
  const ownRange = rangeOf(freezeData, [elevValue || 0]);
  const sharedRange = useSharedRange('freezing-level', Math.min(0, ownRange.min), ownRange.max);

  const option = useMemo<EChartsOption>(() => {
    const times = hourly.map((h) =>
      fmtDate(h.time, { weekday: 'short', hour: 'numeric' }),
    );

    const legendItems = ['Freezing Level'];
    const series: LineSeriesOption[] = [
      {
        name: 'Freezing Level',
        type: 'line',
        data: freezeData,
        itemStyle: { color: COLORS.freezing },
        lineStyle: { color: COLORS.freezing, width: 2 },
        areaStyle: {
          color: {
            type: 'linear',
            x: 0, y: 0, x2: 0, y2: 1,
            colorStops: [
              { offset: 0, color: 'rgba(140, 219, 239, 0.25)' },
              { offset: 1, color: 'rgba(140, 219, 239, 0.02)' },
            ],
          },
        },
        symbol: 'none',
        smooth: true,
      },
    ];

    // Resort elevation as a constant dashed reference line
    let elevLabel = '';
    if (elevValue) {
      elevLabel = `Resort Elev (${elevValue.toLocaleString()} ${elev})`;
      // Linked legends match series by name, so compared resorts can't each use their own.
      const name = comparing ? 'Resort Elev' : elevLabel;
      legendItems.push(name);
      series.push({
        name,
        type: 'line',
        data: times.map(() => elevValue),
        itemStyle: { color: COLORS.tempHigh },
        lineStyle: { color: COLORS.tempHigh, width: 1.5, type: 'dashed' },
        symbol: 'none',
        smooth: false,
        tooltip: { trigger: 'none' },
      });
    }

    return {
      tooltip: makeTooltip({
        valueFormatter: (value) => typeof value === 'number' ? `${value.toLocaleString()} ${elev}` : '—',
      }),
      legend: makeLegend(legendItems, {
        ...(compact && COMPACT_LEGEND),
        ...(comparing && {
          formatter: (name: string) => (name === 'Resort Elev' ? elevLabel : name),
        }),
      }),
      grid: makeGrid({ bottom: 72, left: 50, right: 16 }),
      xAxis: [makeCategoryAxis(times, 'hour')],
      yAxis: [makeValueAxis({ name: elev, ...(sharedRange && tidyAxis(sharedRange)) })],
      series,
    };
  }, [hourly, freezeData, elevValue, sharedRange, elev, fmtDate, comparing, compact]);

  return <BaseChart option={option} height={260} group="resort-freeze" />;
}
