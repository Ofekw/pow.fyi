import { useMemo } from 'react';
import type { EChartsOption } from 'echarts';
import type { DailyMetrics } from '@/types';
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
  makeDashedLineSeries,
  makeDataZoom,
} from './echarts-theme';

interface Props {
  days: DailyMetrics[];
}

export function RecentSnowChart({ days }: Props) {
  const { temp: tempUnit, snow: snowUnit } = useUnits();
  const { fmtDate } = useTimezone();
  const isImperial = snowUnit === 'in';

  const totalSnow = days.reduce((s, d) => s + d.snowfallSum, 0);

  const option = useMemo<EChartsOption>(() => {
    let runningTotal = 0;
    const dates: string[] = [];
    const snowData: number[] = [];
    const cumulativeData: number[] = [];
    const highData: number[] = [];
    const lowData: number[] = [];

    for (const d of days) {
      dates.push(fmtDate(d.date + 'T12:00:00', { month: 'numeric', day: 'numeric' }));
      const snowVal = isImperial ? +cmToIn(d.snowfallSum).toFixed(1) : +d.snowfallSum.toFixed(1);
      snowData.push(snowVal);
      runningTotal += snowVal;
      cumulativeData.push(+runningTotal.toFixed(1));
      highData.push(isImperial
        ? Math.round(d.temperatureMax * 9 / 5 + 32)
        : Math.round(d.temperatureMax));
      lowData.push(isImperial
        ? Math.round(d.temperatureMin * 9 / 5 + 32)
        : Math.round(d.temperatureMin));
    }

    const snowfall = `Snowfall (${snowUnit})`;
    const cumulative = `Cumulative (${snowUnit})`;
    const high = `High °${tempUnit}`;
    const low = `Low °${tempUnit}`;

    return {
      tooltip: makeTooltip(),
      legend: makeLegend([snowfall, cumulative, high, low], { bottom: 36 }),
      grid: makeGrid({ bottom: 114 }),
      dataZoom: makeDataZoom(0),
      xAxis: [makeCategoryAxis(dates)],
      yAxis: [
        makeValueAxis({ name: snowUnit }),
        makeValueAxis({
          name: `°${tempUnit}`,
          position: 'right',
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
  }, [days, isImperial, snowUnit, tempUnit, fmtDate]);

  return (
    <div className="recent-snow-chart">
      <div className="recent-snow-chart__header">
        <span className="recent-snow-chart__total">
          <strong>{fmtSnow(totalSnow, snowUnit)}</strong>
          <span className="recent-snow-chart__subtitle"> over {days.length} days</span>
        </span>
      </div>
      <BaseChart option={option} height={320} group="resort-recent" />
    </div>
  );
}
