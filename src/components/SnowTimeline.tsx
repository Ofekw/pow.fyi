/**
 * SnowTimeline — At-a-glance past + future snowfall bar.
 *
 * Shows the past and upcoming weeks with today and the selected day marked.
 * Forecast days can be broken into attribution-period sub-bars
 * (calendar day or ski day) for more granular visibility into
 * when snowfall is expected.
 */
import { useMemo } from 'react';
import type { DailyMetrics, HourlyMetrics } from '@/types';
import { useComparison, useSharedRange } from '@/context/ComparisonContext';
import { useUnits } from '@/context/UnitsContext';
import { useTimezone } from '@/context/TimezoneContext';
import { fmtSnow, cmToIn } from '@/utils/weather';
import {
  getSnowAttributionPeriods,
  getAttributedSnowfallTotal,
  splitSnowAttributionPeriods,
  type SnowAttributionMode,
} from './snowTimelinePeriods';
import { fillMissingTimelineDates, type MissingTimelineDay } from './timelineDates';
import './SnowTimeline.css';

interface Props {
  /** Past days (up to 7, chronological order oldest→newest) */
  recentDays: Array<DailyMetrics | MissingTimelineDay>;
  /** Forecast days (up to 7, chronological order) */
  forecastDays: Array<DailyMetrics | MissingTimelineDay>;
  /** Hourly forecast data — used to split forecast days into the active attribution periods */
  forecastHourly?: HourlyMetrics[];
  attributionMode?: SnowAttributionMode;
  selectedDate?: string;
}

export function SnowTimeline({
  recentDays,
  forecastDays,
  forecastHourly,
  attributionMode = 'calendar',
  selectedDate,
}: Props) {
  const { snow } = useUnits();
  const { fmtDate } = useTimezone();
  const comparing = useComparison() !== null;
  const isImperial = snow === 'in';

  const { pastBars, todayBar, futureBars, localMax, pastTotal, futureTotal } = useMemo(() => {
    // Take last 7 past days
    const past = fillMissingTimelineDates(recentDays.slice(-7), forecastDays[0]?.date).slice(-7);

    const toDisplay = (cm: number) =>
      isImperial ? +cmToIn(cm).toFixed(1) : +cm.toFixed(1);

    const pastBars = past.map((d) => ({
      date: d.date,
      snow: 'missing' in d ? null : toDisplay(d.snowfallSum),
      raw: 'missing' in d ? 0 : d.snowfallSum,
    }));

    const toDisplayPeriods = (date: string) =>
      forecastHourly
        ? splitSnowAttributionPeriods(date, forecastHourly, attributionMode).map((period) => ({
            ...period,
            snow: toDisplay(period.snowfall),
          }))
        : [];

    const buildForecastBar = (date: string, dailySnowfallSum: number) => {
      const periods = toDisplayPeriods(date);
      const raw = getAttributedSnowfallTotal(date, dailySnowfallSum, forecastHourly, attributionMode);

      return {
        date,
        snow: toDisplay(raw),
        raw,
        periods,
      };
    };

    // First forecast day is today; the rest are future
    const forecastBars = fillMissingTimelineDates(forecastDays.slice(0, 8)).slice(0, 8).map((d) =>
      'missing' in d
        ? { date: d.date, snow: null, raw: 0, periods: [] }
        : buildForecastBar(d.date, d.snowfallSum),
    );
    const [todayBar, ...futureBars] = forecastBars;

    // Scale the actual bars, including daily fallbacks when no split is available.
    const allSnow = [
      ...pastBars.flatMap((b) => b.snow === null ? [] : [b.snow]),
      ...forecastBars.flatMap((bar) => {
        if (bar.snow === null) return [];
        const values = bar.periods.map((period) => period.snow);
        return values.some((value) => value > 0) ? values : [bar.snow];
      }),
    ];
    const localMax = Math.max(...allSnow, 0.1); // avoid 0 max

    const totalOf = (bars: { snow: number | null; raw: number }[]) =>
      bars.some((bar) => bar.snow !== null) ? bars.reduce((sum, bar) => sum + bar.raw, 0) : null;

    return {
      pastBars,
      todayBar,
      futureBars,
      localMax,
      pastTotal: totalOf(pastBars),
      futureTotal: totalOf(forecastBars),
    };
  }, [recentDays, forecastDays, forecastHourly, attributionMode, isImperial]);

  const maxSnow = useSharedRange('timeline', 0, localMax)?.max ?? localMax;

  const fmtDay = (dateStr: string) =>
    fmtDate(dateStr + 'T12:00:00', { weekday: 'short' });

  const fmtFull = (dateStr: string) =>
    fmtDate(dateStr + 'T12:00:00', { weekday: 'short', month: 'short', day: 'numeric' });

  const unit = isImperial ? '"' : 'cm';

  return (
    <div
      className={`snow-timeline${comparing ? ' snow-timeline--stacked' : ''}`}
      role="figure"
      aria-label="Snow timeline showing past and upcoming snowfall"
    >
      <div className="snow-timeline__past">
        <div className="snow-timeline__total snow-timeline__total--past">
          <span className="snow-timeline__total-label">Past 7d</span>
          <span className="snow-timeline__total-value">{pastTotal === null ? '—' : fmtSnow(pastTotal, snow)}</span>
          <span>Mid-mountain</span>
        </div>
        <div className="snow-timeline__section snow-timeline__section--past">
          {pastBars.map((bar) => {
            const pct = bar.snow === null ? 0 : (bar.snow / maxSnow) * 100;
            return (
              <div
                key={bar.date}
                className="snow-timeline__bar-col"
                title={`${fmtFull(bar.date)}: ${bar.snow === null ? 'No data' : `${bar.snow}${unit}`}`}
              >
                <span className="snow-timeline__bar-value">
                  {bar.snow ?? '—'}
                </span>
                <div className="snow-timeline__bar-track">
                  <div
                    className="snow-timeline__bar snow-timeline__bar--past"
                    style={{ height: `${Math.max(pct, bar.snow !== null && bar.snow > 0 ? 4 : 0)}%` }}
                  />
                </div>
                <span className="snow-timeline__bar-label">{fmtDay(bar.date)}</span>
              </div>
            );
          })}
        </div>
      </div>

      <div className="snow-timeline__forecast">
        <div className="snow-timeline__total snow-timeline__total--future">
          <span className="snow-timeline__total-label">Next 7d</span>
          <span className="snow-timeline__total-value">{futureTotal === null ? '—' : fmtSnow(futureTotal, snow)}</span>
        </div>
        <div className="snow-timeline__days">
          <div className="snow-timeline__today" aria-label="Today" data-selected={!!todayBar && todayBar.date === selectedDate}>
            <span className="snow-timeline__bar-value snow-timeline__bar-value--today">
              {todayBar ? todayBar.snow ?? '—' : ''}
            </span>
            {todayBar ? (
              forecastHourly && todayBar.periods.some((period) => period.snow > 0) ? (
                <div className="snow-timeline__bar-track snow-timeline__bar-track--periods snow-timeline__bar-track--today">
                  {todayBar.periods.map((period) => (
                    <div
                      key={period.key}
                      className={`snow-timeline__bar snow-timeline__bar--${period.colorClass}`}
                      style={{ height: `${Math.max((period.snow / maxSnow) * 100, period.snow > 0 ? 4 : 0)}%` }}
                      title={`${period.label} snow: ${period.snow}${unit}`}
                    />
                  ))}
                </div>
              ) : (
                <div className="snow-timeline__bar-track">
                  <div
                    className="snow-timeline__bar snow-timeline__bar--today"
                    style={{
                      height: `${Math.max(((todayBar.snow ?? 0) / maxSnow) * 100, (todayBar.snow ?? 0) > 0 ? 4 : 0)}%`,
                    }}
                  />
                </div>
              )
            ) : (
              <div className="snow-timeline__bar-track">
                <div className="snow-timeline__divider-line" />
              </div>
            )}
            <span className="snow-timeline__divider-label">Today</span>
          </div>

          <div className="snow-timeline__section snow-timeline__section--future">
            {futureBars.map((bar) => {
              const hasPeriods = bar.snow !== null
                && forecastHourly
                && bar.periods.some((period) => period.snow > 0);
              return (
                <div
                  key={bar.date}
                  className="snow-timeline__bar-col"
                  data-selected={bar.date === selectedDate}
                  title={`${fmtFull(bar.date)}: ${bar.snow === null ? 'No data' : `${bar.snow}${unit}`}`}
                >
                  <span className="snow-timeline__bar-value">
                    {bar.snow ?? '—'}
                  </span>
                  {hasPeriods ? (
                    <div className="snow-timeline__bar-track snow-timeline__bar-track--periods">
                      {bar.periods.map((period) => (
                        <div
                          key={period.key}
                          className={`snow-timeline__bar snow-timeline__bar--${period.colorClass}`}
                          style={{ height: `${Math.max((period.snow / maxSnow) * 100, period.snow > 0 ? 4 : 0)}%` }}
                          title={`${period.label} snow: ${period.snow}${unit}`}
                        />
                      ))}
                    </div>
                  ) : (
                    <div className="snow-timeline__bar-track">
                      <div
                        className="snow-timeline__bar snow-timeline__bar--future"
                        style={{
                          height: `${Math.max(((bar.snow ?? 0) / maxSnow) * 100, (bar.snow ?? 0) > 0 ? 4 : 0)}%`,
                        }}
                      />
                    </div>
                  )}
                  <span className="snow-timeline__bar-label">{fmtDay(bar.date)}</span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Compared resorts share one legend. */}
      {!comparing && <SnowTimelineLegend attributionMode={attributionMode} />}
    </div>
  );
}

export function SnowTimelineLegend({ attributionMode }: { attributionMode: SnowAttributionMode }) {
  return (
    <div className="snow-timeline__legend" aria-label="Legend">
      {getSnowAttributionPeriods(attributionMode).map((period) => (
        <span key={period.key} className="snow-timeline__legend-item" title={period.tooltip}>
          <span className={`snow-timeline__legend-swatch snow-timeline__legend-swatch--${period.colorClass}`} />
          {period.shortLabel}
        </span>
      ))}
    </div>
  );
}
