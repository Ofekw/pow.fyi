/**
 * MiniSnowTimeline — Compact snow bar for favorite cards.
 *
 * Favorites pass yesterday, today and the next three days. Future days
 * show period sub-bars when hourly data is available.
 */
import { createContext, useCallback, useContext, useLayoutEffect, useMemo, useState, type ReactNode } from 'react';
import type { DailyMetrics, HourlyMetrics } from '@/types';
import { useUnits } from '@/context/UnitsContext';
import { useTimezone } from '@/context/TimezoneContext';
import { cmToIn } from '@/utils/weather';
import { splitDayPeriods, splitSnowAttributionPeriods, type SnowAttributionMode } from './snowTimelinePeriods';
import { fillMissingTimelineDates } from './timelineDates';
import './MiniSnowTimeline.css';

const ComparisonScale = createContext<{
  maxSnow: number;
  register: (snow: number) => () => void;
} | null>(null);

/** Only the bars currently shown should set the scale, even as favorites load or disappear. */
export function MiniSnowTimelineGroup({ children }: { children: ReactNode }) {
  const [peaks, setPeaks] = useState<{ snow: number }[]>([]);
  const register = useCallback((snow: number) => {
    const peak = { snow };
    setPeaks(current => [...current, peak]);
    return () => setPeaks(current => current.filter(item => item !== peak));
  }, []);
  const maxSnow = Math.max(0, ...peaks.map(peak => peak.snow));
  return <ComparisonScale.Provider value={{ maxSnow, register }}>{children}</ComparisonScale.Provider>;
}

interface Props {
  /** All past days (chronological oldest→newest). Last element = yesterday. */
  pastDays: DailyMetrics[];
  /** Today + future days (chronological). First = today. */
  forecastDays: DailyMetrics[];
  /** Hourly forecast data — used to split future days into AM/PM/Overnight */
  forecastHourly?: HourlyMetrics[];
  /** Snow attribution mode: 'calendar' (default) or 'ski' */
  attributionMode?: SnowAttributionMode;
}

export function MiniSnowTimeline({ pastDays, forecastDays, forecastHourly, attributionMode = 'calendar' }: Props) {
  const { snow } = useUnits();
  const { fmtDate } = useTimezone();
  const isImperial = snow === 'in';
  const isSkiMode = attributionMode === 'ski';

  const { pastBars, todayBar, futureBars, localMax } = useMemo(() => {
    const toDisplay = (cm: number) =>
      isImperial ? +cmToIn(cm).toFixed(1) : +cm.toFixed(1);

    // Last 7 past days
    const past = fillMissingTimelineDates(pastDays.slice(-7), forecastDays[0]?.date).slice(-7);
    const pastBars = past.map((d) => ({
      date: d.date,
      snow: 'missing' in d ? null : toDisplay(d.snowfallSum),
    }));

    // Today = first forecast day
    const [todayDay] = forecastDays;
    const future = fillMissingTimelineDates(forecastDays.slice(0, 8)).slice(1, 8); // next 7 days

    // Compute per-day period bars — ski mode uses attribution periods, calendar uses AM/PM/Overnight
    function getPeriods(date: string) {
      if (!forecastHourly?.length) return null;
      if (attributionMode === 'ski') {
        const skiPeriods = splitSnowAttributionPeriods(date, forecastHourly, 'ski');
        const overnightCm = skiPeriods.find((p) => p.key === 'overnight')?.snowfall ?? 0;
        const daytimeCm = skiPeriods.find((p) => p.key === 'daytime')?.snowfall ?? 0;
        const totalCm = daytimeCm + overnightCm;
        return {
          am: 0,
          pm: toDisplay(daytimeCm),
          overnight: toDisplay(overnightCm),
          total: toDisplay(totalCm),
        };
      }
      const p = splitDayPeriods(date, forecastHourly);
      const totalCm = p.am + p.pm + p.overnight;
      return {
        am: toDisplay(p.am),
        pm: toDisplay(p.pm),
        overnight: toDisplay(p.overnight),
        total: toDisplay(totalCm),
      };
    }

    const todayPeriods = todayDay ? getPeriods(todayDay.date) : null;

    const todayBar = todayDay
      ? {
          date: todayDay.date,
          snow:
            attributionMode === 'ski' && forecastHourly && todayPeriods
              ? todayPeriods.total
              : toDisplay(todayDay.snowfallSum),
          am: todayPeriods?.am ?? 0,
          pm: todayPeriods?.pm ?? 0,
          overnight: todayPeriods?.overnight ?? 0,
        }
      : null;

    const futureBars = future.map((d) => {
      if ('missing' in d) {
        return { date: d.date, snow: null, am: 0, pm: 0, overnight: 0 };
      }

      const periods = getPeriods(d.date);
      return {
        date: d.date,
        snow:
          attributionMode === 'ski' && forecastHourly && periods
            ? periods.total
            : toDisplay(d.snowfallSum),
        am: periods?.am ?? 0,
        pm: periods?.pm ?? 0,
        overnight: periods?.overnight ?? 0,
      };
    });

    // Compute max for scaling
    const allSnow = [
      ...pastBars.flatMap((b) => b.snow === null ? [] : [b.snow]),
      ...[todayBar, ...futureBars].flatMap((bar) => {
        if (!bar || bar.snow === null) return [];
        const values = [bar.am, bar.pm, bar.overnight];
        return values.some((value) => value > 0) ? values : [bar.snow];
      }),
    ];
    return { pastBars, todayBar, futureBars, localMax: Math.max(...allSnow, 0.1) };
  }, [pastDays, forecastDays, forecastHourly, isImperial, attributionMode]);

  const scale = useContext(ComparisonScale);
  const register = scale?.register;
  useLayoutEffect(() => register?.(localMax), [register, localMax]);
  const maxSnow = Math.max(localMax, scale?.maxSnow ?? 0);

  const fmtDay = (dateStr: string) =>
    fmtDate(dateStr + 'T12:00:00', { weekday: 'short' });

  const unit = isImperial ? '"' : 'cm';

  const renderPeriodBars = (
    bar: { am: number; pm: number; overnight: number },
    isToday = false,
  ) => {
    const classes = isToday
      ? 'mini-timeline__track mini-timeline__track--periods mini-timeline__track--today-border'
      : 'mini-timeline__track mini-timeline__track--periods';

    if (isSkiMode) {
      return (
        <div className={classes}>
          <div
            className="mini-timeline__bar mini-timeline__bar--overnight"
            style={{ height: `${Math.max((bar.overnight / maxSnow) * 100, bar.overnight > 0 ? 4 : 0)}%` }}
          />
          <div
            className="mini-timeline__bar mini-timeline__bar--pm"
            style={{ height: `${Math.max((bar.pm / maxSnow) * 100, bar.pm > 0 ? 4 : 0)}%` }}
          />
        </div>
      );
    }

    return (
      <div className={classes}>
        <div
          className="mini-timeline__bar mini-timeline__bar--am"
          style={{ height: `${Math.max((bar.am / maxSnow) * 100, bar.am > 0 ? 4 : 0)}%` }}
        />
        <div
          className="mini-timeline__bar mini-timeline__bar--pm"
          style={{ height: `${Math.max((bar.pm / maxSnow) * 100, bar.pm > 0 ? 4 : 0)}%` }}
        />
        <div
          className="mini-timeline__bar mini-timeline__bar--overnight"
          style={{ height: `${Math.max((bar.overnight / maxSnow) * 100, bar.overnight > 0 ? 4 : 0)}%` }}
        />
      </div>
    );
  };

  /** Render a future-style bar (with optional AM/PM/Overnight sub-bars) */
  const renderFutureBar = (bar: {
    date: string;
    snow: number | null;
    am: number;
    pm: number;
    overnight: number;
  }) => {
    const hasPeriods = forecastHourly && (bar.am > 0 || bar.pm > 0 || bar.overnight > 0);
    const snowText = bar.snow === null ? '—' : bar.snow;
    return (
      <div
        key={bar.date}
        className="mini-timeline__col"
        title={`${fmtDay(bar.date)}: ${bar.snow === null ? 'No data' : `${bar.snow}${unit}`}`}
      >
        <span className="mini-timeline__value">
          {snowText}
        </span>
        {hasPeriods ? (
          renderPeriodBars(bar)
        ) : (
          <div className="mini-timeline__track">
            <div
              className="mini-timeline__bar mini-timeline__bar--future"
              style={{ height: `${Math.max(((bar.snow ?? 0) / maxSnow) * 100, (bar.snow ?? 0) > 0 ? 4 : 0)}%` }}
            />
          </div>
        )}
        <span className="mini-timeline__label">{fmtDay(bar.date)}</span>
      </div>
    );
  };

  return (
    <div className="mini-timeline" role="figure" aria-label="Snow timeline showing past and upcoming snowfall">
      <div className="mini-timeline__days">
        {pastBars.map((bar) => (
          <div
            key={bar.date}
            className="mini-timeline__col"
            title={`${fmtDay(bar.date)}: ${bar.snow === null ? 'No data' : `${bar.snow}${unit}`}`}
          >
            <span className="mini-timeline__value">
              {bar.snow ?? '—'}
            </span>
            <div className="mini-timeline__track">
              <div
                className="mini-timeline__bar mini-timeline__bar--past"
                style={{ height: `${Math.max(((bar.snow ?? 0) / maxSnow) * 100, (bar.snow ?? 0) > 0 ? 4 : 0)}%` }}
              />
            </div>
            <span className="mini-timeline__label">{fmtDay(bar.date)}</span>
          </div>
        ))}

        {todayBar && (
          <div
            className="mini-timeline__col mini-timeline__col--today"
            title={`Today: ${todayBar.snow}${unit}`}
          >
            <span className="mini-timeline__value mini-timeline__value--today">
              {todayBar.snow}
            </span>
            {forecastHourly && (todayBar.am > 0 || todayBar.pm > 0 || todayBar.overnight > 0) ? (
              renderPeriodBars(todayBar, true)
            ) : (
              <div className="mini-timeline__track">
                <div
                  className="mini-timeline__bar mini-timeline__bar--today"
                  style={{ height: `${Math.max((todayBar.snow / maxSnow) * 100, todayBar.snow > 0 ? 4 : 0)}%` }}
                />
              </div>
            )}
            <span className="mini-timeline__label mini-timeline__label--today">Today</span>
          </div>
        )}

        {futureBars.map(renderFutureBar)}
      </div>
      <MiniSnowLegend attributionMode={attributionMode} />
    </div>
  );
}

export function MiniSnowLegend({ attributionMode }: { attributionMode: SnowAttributionMode }) {
  const periods = attributionMode === 'ski'
    ? [
        { label: 'Overnight', color: 'overnight', range: '6 pm previous day to 8 am' },
        { label: 'Daytime', color: 'pm', range: '8 am to 6 pm' },
      ]
    : [
        { label: 'AM', color: 'am', range: '6 am to 12 pm' },
        { label: 'PM', color: 'pm', range: '12 pm to 6 pm' },
        { label: 'Night', color: 'overnight', range: '6 pm to 6 am' },
      ];
  return (
    <div className="mini-timeline__legend" aria-label="Legend">
      {periods.map(({ label, color, range }) => (
        <span className="mini-timeline__legend-item" key={label} title={`${label} — ${range}`}>
          <span className={`mini-timeline__legend-swatch mini-timeline__legend-swatch--${color}`} />
          {label}
        </span>
      ))}
    </div>
  );
}
