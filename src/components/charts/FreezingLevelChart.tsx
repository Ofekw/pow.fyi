import { useMemo } from 'react';
import type { EChartsOption, LineSeriesOption } from 'echarts';
import type { HourlyMetrics } from '@/types';
import { useUnits } from '@/context/UnitsContext';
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
  hourly: HourlyMetrics[];
  /** Optional resort elevation to show as reference line (meters) */
  resortElevation?: number;
}

export function FreezingLevelChart({ hourly, resortElevation }: Props) {
  const { elev } = useUnits();
  const { fmtDate } = useTimezone();
  const isImperial = elev === 'ft';

  const option = useMemo<EChartsOption>(() => {
    const times = hourly.map((h) =>
      fmtDate(h.time, { weekday: 'short', hour: 'numeric' }),
    );
    const freezeData = hourly.map((h) =>
      isImperial
        ? Math.round(h.freezingLevelHeight * 3.28084)
        : Math.round(h.freezingLevelHeight),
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
    if (resortElevation) {
      const elevValue = isImperial
        ? Math.round(resortElevation * 3.28084)
        : resortElevation;
      const elevLabel = `Resort Elev (${elevValue.toLocaleString()} ${elev})`;
      legendItems.push(elevLabel);
      series.push({
        name: elevLabel,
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
      legend: makeLegend(legendItems),
      grid: makeGrid({ bottom: 72, left: 50, right: 16 }),
      xAxis: [makeCategoryAxis(times, 'hour')],
      yAxis: [makeValueAxis({ name: elev })],
      series,
    };
  }, [hourly, isImperial, elev, fmtDate, resortElevation]);

  return <BaseChart option={option} height={260} group="resort-freeze" />;
}
