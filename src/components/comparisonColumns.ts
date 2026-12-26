import type { BandForecast, DailyMetrics, ElevationBand, HourlyMetrics, Resort } from '@/types';
import type { ResortData } from '@/hooks/useResortData';
import {
  getAttributedSnowfallTotal,
  getSnowAttributionWindowHours,
  type SnowAttributionMode,
} from './snowTimelinePeriods';
import {
  alignDays,
  alignHourLists,
  datesBefore,
  hasReading,
  sharedDates,
  type MissingTimelineDay,
  type MissingTimelineHour,
} from './timelineDates';

const RECENT_DAYS = 14;

export interface ComparedPanel {
  resort: Resort;
  /** Undefined until the resort starts loading. */
  data?: ResortData;
}

export interface AlignedPanel extends ComparedPanel {
  /** Nothing to show yet, but the forecast is on its way. */
  waiting: boolean;
  /** Forecast at the chosen elevation. */
  forecast?: BandForecast;
  /** One entry per shared date. */
  days: Array<DailyMetrics | MissingTimelineDay>;
  /** Snowfall per shared date in the chosen snow window, null when missing. */
  snowfall: Array<number | null>;
  /** The two weeks before the first shared date. */
  pastDays: Array<DailyMetrics | MissingTimelineDay>;
}

export interface ComparisonColumn extends AlignedPanel {
  /** Hours of the chosen date. */
  dayHours: Array<HourlyMetrics | MissingTimelineHour>;
  /** Hours of the chosen date's snow window, which can start the evening before. */
  snowHours: Array<HourlyMetrics | MissingTimelineHour>;
}

/** True from the start until the forecast arrives or fails, and again while it reloads. */
export function isLoading(data: ResortData | undefined): boolean {
  return !data || data.loading || !(data.forecast || data.error);
}

/** The forecast days these resorts show together. */
export function panelDates(panels: ComparedPanel[], band: ElevationBand): string[] {
  return sharedDates(panels.map(({ data }) => data?.forecast?.[band].daily ?? []));
}

/** Puts every resort's days on the same dates, so a row or bar is the same day in each panel. */
export function alignPanels(
  panels: ComparedPanel[],
  band: ElevationBand,
  mode: SnowAttributionMode,
): { dates: string[]; panels: AlignedPanel[] } {
  const dates = panelDates(panels, band);
  const pastDates = dates[0]
    ? datesBefore(dates[0], RECENT_DAYS)
    : sharedDates(panels.map(({ data }) => data?.recentDays ?? []));

  return {
    dates,
    panels: panels.map(({ resort, data }) => {
      const forecast = data?.forecast?.[band];
      const days = alignDays(forecast?.daily ?? [], dates);
      return {
        resort,
        data,
        waiting: !forecast && isLoading(data),
        forecast,
        days,
        snowfall: days.map((day) => hasReading(day)
          ? getAttributedSnowfallTotal(day.date, day.snowfallSum, forecast?.hourly, mode)
          : null),
        pastDays: alignDays(data?.recentDays ?? [], pastDates),
      };
    }),
  };
}

/** Adds the chosen day's hours, lined up the same way. */
export function addDayHours(
  panels: AlignedPanel[],
  date: string | undefined,
  mode: SnowAttributionMode,
): ComparisonColumn[] {
  if (!date) return panels.map((panel) => ({ ...panel, dayHours: [], snowHours: [] }));
  const hours = panels.map(({ forecast }) => forecast?.hourly ?? []);
  const dayHours = alignHourLists(hours.map((list) => list.filter((h) => h.time.startsWith(date))));
  const snowHours = alignHourLists(
    hours.map((list) => getSnowAttributionWindowHours(date, list, mode)),
  );
  return panels.map((panel, i) => ({
    ...panel,
    dayHours: dayHours[i] ?? [],
    snowHours: snowHours[i] ?? [],
  }));
}
