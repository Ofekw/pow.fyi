import type {
  BarSeriesOption,
  DataZoomComponentOption,
  GridComponentOption,
  LegendComponentOption,
  LineSeriesOption,
  TooltipComponentOption,
  TooltipComponentPositionCallback,
  XAXisComponentOption,
  YAXisComponentOption,
} from 'echarts';
import * as echarts from 'echarts/core';
import { hasReading } from '@/components/timelineDates';

const FONT = "'Archivo Variable', sans-serif";

// Canvas colors mirror the timeline and conditions tokens in styles/index.css.
export const COLORS = {
  surface: '#1c2135',
  surfaceRaised: '#22293f',
  border: '#39415b',
  text: '#f7f8ff',
  textMuted: '#bac3dc',
  axis: '#707c9d',
  snow: '#9eddf7',
  morning: '#ffd183',
  night: '#b398ff',
  rain: '#63d4ba',
  tempHigh: '#ff997b',
  tempLow: '#86a5ff',
  feels: '#ffd183',
  freezing: '#8cdbef',
  cumulative: '#c8a8ff',
  wind: '#76e6a2',
  gusts: '#ff98ce',
  uvLow: '#77dba1',
  uvModerate: '#ffdc72',
  uvHigh: '#ff9d51',
  uvVeryHigh: '#ff6e81',
  uvExtreme: '#c598ff',
} as const;

const TOOLTIP_STYLE: TooltipComponentOption = {
  backgroundColor: COLORS.surfaceRaised,
  borderColor: COLORS.axis,
  borderWidth: 1,
  borderRadius: 6,
  padding: [8, 10],
  textStyle: { color: COLORS.text, fontSize: 13, fontFamily: FONT },
  confine: true,
  transitionDuration: 0,
  extraCssText: 'max-width:calc(100% - 8px);box-shadow:0 6px 18px rgb(0 0 0 / 30%);',
};

// Keep the selected column clear. Near the middle of a phone chart there
// may not be room on either side, so also move away from the touch vertically.
const positionTooltip: TooltipComponentPositionCallback = (
  [x, y], _params, _element, _rect, { contentSize: [w, h], viewSize: [width, height] },
) => {
  const gap = 12;
  const left = x < width / 2 ? x + gap : x - w - gap;
  const fits = left >= 0 && left + w <= width;
  const top = fits ? y - h / 2 : y < height / 2 ? y + gap : y - h - gap;
  return [Math.max(0, Math.min(left, width - w)), Math.max(0, Math.min(top, height - h))];
};

const AXIS_LABEL = { color: COLORS.textMuted, fontSize: 12, fontFamily: FONT, hideOverlap: true };
const AXIS_LINE = { lineStyle: { color: COLORS.axis } };
const SPLIT_LINE = { lineStyle: { color: COLORS.border, type: 'dashed' as const } };

echarts.registerTheme('pow', {
  color: [
    COLORS.snow,
    COLORS.rain,
    COLORS.tempHigh,
    COLORS.tempLow,
    COLORS.freezing,
    COLORS.cumulative,
    COLORS.wind,
    COLORS.gusts,
  ],
  backgroundColor: 'transparent',
  textStyle: { fontFamily: FONT, color: COLORS.text },
  tooltip: TOOLTIP_STYLE,
  animationDuration: 350,
  animationDurationUpdate: 200,
});

export function makeTooltip(opts: TooltipComponentOption = {}): TooltipComponentOption {
  return {
    trigger: 'axis',
    position: positionTooltip,
    axisPointer: {
      type: 'cross',
      crossStyle: { color: COLORS.textMuted },
      lineStyle: { color: COLORS.textMuted, type: 'dashed' },
      label: { backgroundColor: COLORS.surfaceRaised, color: COLORS.text, fontFamily: FONT },
    },
    ...TOOLTIP_STYLE,
    ...opts,
  };
}

/** Wrap on narrow canvases so all series stay visible and toggleable. */
export function makeLegend(
  data: string[],
  opts: LegendComponentOption = {},
): LegendComponentOption {
  return {
    type: 'plain',
    data,
    bottom: 0,
    left: 'center',
    textStyle: { color: COLORS.textMuted, fontSize: 12, fontFamily: FONT },
    inactiveColor: COLORS.axis,
    itemGap: 12,
    itemWidth: 16,
    itemHeight: 10,
    ...opts,
  };
}

export function makeGrid(opts: GridComponentOption = {}): GridComponentOption {
  return { left: 36, right: 36, top: 32, bottom: 58, ...opts };
}

/** For compared charts too narrow for the usual side margins and legend spacing. */
export const COMPACT_SIDES: GridComponentOption = { left: 30, right: 32 };
export const COMPACT_LEGEND: LegendComponentOption = { itemGap: 8, itemWidth: 10 };

// Compact ticks only; tooltips and zoom handles keep the full category.
export function makeCategoryAxis(
  data: string[],
  format?: 'day' | 'compact-day' | 'hour',
): XAXisComponentOption {
  return {
    type: 'category',
    data,
    axisLine: AXIS_LINE,
    axisTick: { show: false },
    axisLabel: {
      ...AXIS_LABEL,
      // The short labels fit every day in the narrowest panel, so none should be dropped.
      hideOverlap: format !== 'compact-day',
      interval: format === 'day' || format === 'compact-day' ? 0 : 'auto',
      lineHeight: 15,
      margin: 9,
      formatter: (label: string) => {
        if (format === 'day') return label.replace(', ', '\n');
        // "Thu, 2/15" becomes "Th" above "15".
        if (format === 'compact-day') return label.replace(/^(\w\w)\w*, \d+\//, '$1\n');
        if (format === 'hour') return label.replace(/^\D+/, '');
        return label;
      },
    },
  };
}

export function makeValueAxis(opts: Extract<YAXisComponentOption, { type?: 'value' }> = {}): YAXisComponentOption {
  return {
    type: 'value',
    nameLocation: 'end',
    nameGap: 12,
    nameTextStyle: {
      color: COLORS.textMuted,
      fontFamily: FONT,
      fontWeight: 600,
      align: opts.position === 'right' ? 'right' : 'left',
    },
    axisLine: { show: false },
    axisTick: { show: false },
    axisLabel: AXIS_LABEL,
    splitLine: SPLIT_LINE,
    ...opts,
  };
}

/** The usual snow axis, stretched by whole multiples when a compared resort exceeds it. */
export function growingAxis(max: number, interval: number, peak = 0) {
  const scale = Math.max(1, Math.ceil(peak / max));
  return { min: 0, max: max * scale, interval: +(interval * scale).toFixed(2) };
}

/** Round limits and steps, so 17 to 43 runs from 15 to 45 in fives. */
export function tidyAxis({ min, max }: { min: number; max: number }) {
  const top = Math.max(max, min + 1);
  const rough = (top - min) / 6;
  const magnitude = 10 ** Math.floor(Math.log10(rough));
  const interval = [1, 2, 5, 10].map((n) => n * magnitude).find((step) => step >= rough)!;
  const round = (steps: number) => +(steps * interval).toFixed(6);
  return {
    min: round(Math.floor(min / interval)),
    max: round(Math.ceil(top / interval)),
    interval: round(1),
  };
}

/** One value per row, with a gap where a compared resort has no data for that day or hour. */
export function plotRows<T extends object>(
  rows: T[],
  value: (row: Exclude<T, { missing: true }>) => number,
): (number | null)[] {
  return rows.map((row) => (hasReading(row) ? value(row) : null));
}

/** Lowest and highest reading. Without any, min is above max. */
export function rangeOf(...lists: (number | null)[][]) {
  const values = lists.flat().filter((value) => value !== null);
  return { min: Math.min(...values), max: Math.max(...values) };
}

/** Standard bar series config */
export function makeBarSeries(
  name: string,
  data: (number | null)[],
  color: string,
  opts: BarSeriesOption = {},
): BarSeriesOption {
  return {
    name,
    type: 'bar',
    data,
    itemStyle: {
      color,
      borderRadius: [3, 3, 0, 0],
    },
    barMaxWidth: 28,
    emphasis: { focus: 'series' },
    ...opts,
  };
}

/** Standard line series config */
export function makeLineSeries(
  name: string,
  data: (number | null)[],
  color: string,
  opts: LineSeriesOption = {},
): LineSeriesOption {
  return {
    name,
    type: 'line',
    data,
    itemStyle: { color },
    lineStyle: { color, width: 2 },
    symbol: 'none',
    smooth: true,
    emphasis: {
      focus: 'series',
      lineStyle: { width: 3 },
    },
    ...opts,
  };
}

/** Dashed line variant */
export function makeDashedLineSeries(
  name: string,
  data: (number | null)[],
  color: string,
  opts: LineSeriesOption = {},
): LineSeriesOption {
  return makeLineSeries(name, data, color, {
    lineStyle: { color, width: 2, type: 'dashed' },
    ...opts,
  });
}

/**
 * Standard dataZoom for slider + inside zoom.
 * Panels narrow enough to scroll sideways leave swipes to the page; the slider still pans.
 */
export function makeDataZoom(
  axisIndex: number | number[] = 0,
  preventDefaultMouseMove = true,
): DataZoomComponentOption[] {
  return [
    {
      type: 'inside',
      xAxisIndex: axisIndex,
      filterMode: 'none',
      preventDefaultMouseMove,
    },
    {
      type: 'slider',
      xAxisIndex: axisIndex,
      height: 24,
      bottom: 4,
      backgroundColor: COLORS.surface,
      borderColor: COLORS.border,
      fillerColor: 'rgba(158, 221, 247, 0.12)',
      handleStyle: { color: COLORS.snow, borderColor: COLORS.snow },
      textStyle: { color: COLORS.textMuted, fontSize: 12, fontFamily: FONT },
      dataBackground: {
        lineStyle: { color: COLORS.snow, opacity: 0.3 },
        areaStyle: { color: COLORS.snow, opacity: 0.08 },
      },
      selectedDataBackground: {
        lineStyle: { color: COLORS.snow },
        areaStyle: { color: COLORS.snow, opacity: 0.15 },
      },
    },
  ];
}
