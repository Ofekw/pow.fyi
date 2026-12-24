import { useMemo } from 'react';
import type { EChartsOption } from 'echarts';
import type { HourlyMetrics } from '@/types';
import { cmToIn, fmtSnow } from '@/utils/weather';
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
  makeBarSeries,
  makeLineSeries,
} from './echarts-theme';

interface Props {
  hourly: HourlyMetrics[];
  /** Label shown above chart, e.g. "Monday 2/10" */
  dayLabel: string;
  /** Snowfall for the selected calendar or ski day, in cm. */
  snowfallSum?: number;
}

export function HourlySnowChart({ hourly, dayLabel, snowfallSum }: Props) {
  const { snow: snowUnit } = useUnits();
  const { fmtDate } = useTimezone();
  const isImperial = snowUnit === 'in';

  const totalSnow = snowfallSum ?? hourly.reduce((s, h) => s + h.snowfall, 0);
  const option = useMemo<EChartsOption>(() => {
    const hours = hourly.map((h) => fmtDate(h.time, { weekday: 'short', hour: 'numeric' }));
    const snowData = hourly.map((h) =>
      isImperial ? +cmToIn(h.snowfall).toFixed(2) : +h.snowfall.toFixed(1),
    );
    const probData = hourly.map((h) => h.precipitationProbability);
    const snowLabel = `Snow (${snowUnit})`;
    const probabilityLabel = 'Precip chance (%)';

    return {
      tooltip: makeTooltip(),
      legend: makeLegend([snowLabel, probabilityLabel]),
      grid: makeGrid(),
      xAxis: [makeCategoryAxis(hours, 'hour')],
      yAxis: [
        makeValueAxis({
          name: snowUnit,
          min: 0,
          max: isImperial ? 1 : 2.5,
          interval: isImperial ? 0.2 : 0.5,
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
  }, [hourly, isImperial, snowUnit, fmtDate]);

  return (
    <div className="hourly-snow-chart">
      <div className="hourly-snow-chart__header">
        <h3 className="section-subtitle">Hourly snow <span className="hourly-snow-chart__label">{dayLabel}</span></h3>
        <span className="hourly-snow-chart__total">
          {totalSnow > 0 ? fmtSnow(totalSnow, snowUnit) : 'No snow expected'}
        </span>
      </div>
      <BaseChart option={option} height={236} group="resort-hourly-snow" />
    </div>
  );
}
