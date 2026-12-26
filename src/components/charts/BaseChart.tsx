/**
 * BaseChart — Thin wrapper around ReactECharts applying the Pow.fyi theme.
 *
 * Handles: theme registration, responsive resize, loading skeleton,
 * and consistent container styling across all charts.
 */
import { useRef } from 'react';
import ReactECharts from 'echarts-for-react';
import type {
  DataZoomComponentOption,
  ECharts,
  EChartsOption,
  LegendComponentOption,
} from 'echarts';
import * as echarts from 'echarts/core';
import { useComparison } from '@/context/ComparisonContext';
// Side-effect: registers the 'pow' theme on first import
import './echarts-theme';

interface Props {
  option: EChartsOption;
  height?: number | string;
  /** ECharts group id for cross-chart sync (tooltip + dataZoom) */
  group?: string;
  loading?: boolean;
  className?: string;
  style?: React.CSSProperties;
}

const linkedCharts = new Map<string, ECharts[]>();

function linkChart(chart: ECharts, group: string) {
  const peers = (linkedCharts.get(group) ?? []).filter((peer) => !peer.isDisposed());
  linkedCharts.set(group, [...peers, chart]);
  chart.group = group;
  echarts.connect(group);

  // ECharts only links later changes, so a resort added to a comparison
  // starts with the zoom and hidden series the other panels already have.
  if (!peers[0]) return;
  const { dataZoom = [], legend = [] } = peers[0].getOption() as {
    dataZoom?: DataZoomComponentOption[];
    legend?: LegendComponentOption[];
  };
  chart.setOption({
    dataZoom: dataZoom.map(({ start, end }) => ({ start, end })),
    legend: legend.map(({ selected }) => ({ selected })),
  });
}

export function BaseChart({
  option,
  height = 320,
  group,
  loading = false,
  className,
  style,
}: Props) {
  const comparing = useComparison() !== null;
  const readyChart = useRef<ECharts | null>(null);

  return (
    <div
      className={`base-chart ${className ?? ''}`}
      style={{
        width: '100%',
        height: typeof height === 'number' ? `${height}px` : height,
        position: 'relative',
        ...style,
      }}
    >
      {loading ? (
        <div className="base-chart__skeleton" />
      ) : (
        <ReactECharts
          option={{
            aria: { enabled: true },
            animation: !window.matchMedia('(prefers-reduced-motion: reduce)').matches,
            ...option,
          }}
          theme="pow"
          style={{ height: '100%', width: '100%' }}
          opts={{ renderer: 'canvas' }}
          // Another resort can change this chart's scale, which shouldn't undo zoom or hidden series.
          notMerge={!comparing}
          replaceMerge={comparing ? 'series' : undefined}
          lazyUpdate
          // The wrapper starts with a temporary chart, then draws the real one from the latest
          // option. Updating the temporary one animates the graph twice or, with reduced
          // motion, leaves it in place: never linked and never resized.
          shouldSetOption={() => readyChart.current !== null && !readyChart.current.isDisposed()}
          onChartReady={(chart) => {
            readyChart.current = chart;
            if (group) linkChart(chart, group);
          }}
        />
      )}
    </div>
  );
}
