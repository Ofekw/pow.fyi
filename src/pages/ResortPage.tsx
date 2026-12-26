import { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import { useParams, useSearchParams, useNavigate, Link } from 'react-router-dom';
import {
  AlertTriangle, RefreshCw, Star, Layers, Sun, Thermometer,
} from 'lucide-react';
import { WeatherIcon } from '@/components/icons';
import { getResortBySlug } from '@/data/resorts';
import { useResortData, type ResortData } from '@/hooks/useResortData';
import { useFavorites } from '@/hooks/useFavorites';
import { compareSearch, parseComparedResorts } from '@/utils/compare';
import { ComparePicker } from '@/components/ComparePicker';
import { ComparedResortLoader } from '@/components/ComparedResortLoader';
import { isLoading, panelDates, type ComparedPanel } from '@/components/comparisonColumns';
import { ResortComparison } from '@/components/ResortComparison';
import { ElevationToggle } from '@/components/ElevationToggle';
import { DayReading } from '@/components/DayReading';
import { ResortSky } from '@/components/ResortSky';
import { SnowWindowToggle } from '@/components/SnowWindowToggle';
import { SnowTimeline } from '@/components/SnowTimeline';
import { ConditionsSummary } from '@/components/ConditionsSummary';
import { useShare } from '@/context/ShareContext';
import { useSnowAttribution } from '@/context/SnowAttributionContext';
import { DailyForecastChart } from '@/components/charts/DailyForecastChart';
import { HourlyDetailChart } from '@/components/charts/HourlyDetailChart';
import { HourlySnowChart } from '@/components/charts/HourlySnowChart';
import { RecentSnowChart } from '@/components/charts/RecentSnowChart';
import { FreezingLevelChart } from '@/components/charts/FreezingLevelChart';
import { UVIndexChart } from '@/components/charts/UVIndexChart';
import {
  deepestSnowpack, fmtElevation, fmtSnow, fmtSnowDepth, fmtTemp, weatherDescription,
} from '@/utils/weather';
import { useUnits } from '@/context/UnitsContext';
import { useTimezone } from '@/context/TimezoneContext';
import type { ElevationBand, BandForecast } from '@/types';
import type { ShareCardData } from '@/utils/shareCard';
import {
  getAttributedSnowfallTotal,
  getSnowAttributionWindowHours,
} from '@/components/snowTimelinePeriods';
import { dayIndex } from '@/components/timelineDates';
import './ResortPage.css';

export function ResortPage() {
  const { slug } = useParams<{ slug: string }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const resort = useMemo(() => getResortBySlug(slug ?? ''), [slug]);
  const compared = useMemo(() => parseComparedResorts(searchParams, slug ?? ''), [searchParams, slug]);
  const comparedSlugs = compared.map((r) => r.slug);
  const comparing = compared.length > 0;
  const viewed = useResortData(resort);
  const { forecast, loading, error, recentDays, recentLoading, refresh } = viewed;
  const [addedData, setAddedData] = useState<Record<string, ResortData | undefined>>({});
  const keepAddedData = useCallback((added: string, data: ResortData | undefined) => {
    setAddedData((current) => ({ ...current, [added]: data }));
  }, []);
  const compareButton = useRef<HTMLButtonElement>(null);
  const { toggle: toggleFav, isFav } = useFavorites();
  const { temp, elev, snow } = useUnits();
  const { fmtDate } = useTimezone();
  const { setShareData } = useShare();

  // Initialise elevation band and selected day from URL query params (deep-link support)
  const initialBand = useMemo(() => {
    const b = searchParams.get('band');
    return b === 'base' || b === 'mid' || b === 'top' ? b : 'mid';
  }, [searchParams]);
  const initialDay = useMemo(() => {
    const d = Number(searchParams.get('day'));
    return Number.isInteger(d) && d >= 0 ? d : 0;
  }, [searchParams]);

  const [band, setBand] = useState<ElevationBand>(initialBand);
  // A link's day counts from the first day shown. A day picked here is a date, because
  // adding or removing a resort can change which days are shown.
  const [chosenDay, setChosenDay] = useState<string | number>(initialDay);
  const { mode: snowAttributionMode } = useSnowAttribution();

  // Go back to today when forecast data is refetched (not on band change),
  // but keep a link's day on the first load.
  const fetchedAt = forecast?.fetchedAt;
  const hasLoaded = useRef(false);
  useEffect(() => {
    if (!fetchedAt) return;
    if (hasLoaded.current) setChosenDay(0);
    hasLoaded.current = true;
  }, [fetchedAt]);

  const panels = useMemo<ComparedPanel[]>(
    () => (resort
      ? [
          { resort, data: viewed },
          ...compared.map((added) => ({ resort: added, data: addedData[added.slug] })),
        ]
      : []),
    [resort, compared, viewed, addedData],
  );
  const dates = useMemo(() => panelDates(panels, band), [panels, band]);
  const selectedDayIdx = dayIndex(dates, chosenDay);
  const selectedDate = dates[selectedDayIdx];

  const bandData: BandForecast | undefined = forecast?.[band];

  // The two requests finish independently, so after a refresh the recent days can
  // briefly be newer than the forecast. Drop any overlap so no day shows twice.
  const firstForecastDate = bandData?.daily[0]?.date;
  const timelinePastDays = useMemo(
    () => (firstForecastDate
      ? recentDays.filter((d) => d.date < firstForecastDate)
      : recentDays),
    [recentDays, firstForecastDate],
  );
  const displayedDailySnowfall = useMemo(
    () =>
      bandData
        ? bandData.daily.map((d) =>
            getAttributedSnowfallTotal(d.date, d.snowfallSum, bandData.hourly, snowAttributionMode))
        : [],
    [bandData, snowAttributionMode],
  );

  // Compute hourly data for selected day
  const selectedDay = bandData?.daily[selectedDayIdx];
  const selectedDayHourly = useMemo(() => {
    if (!bandData || !selectedDay) return [];
    return bandData.hourly.filter((h) => h.time.startsWith(selectedDay.date));
  }, [bandData, selectedDay]);
  const selectedDaySnowHourly = useMemo(() => {
    if (!bandData || !selectedDay) return [];
    return getSnowAttributionWindowHours(selectedDay.date, bandData.hourly, snowAttributionMode);
  }, [bandData, selectedDay, snowAttributionMode]);

  // Compute snowpack depth — max snow_depth across ALL bands for today.
  // snow_depth is a grid-cell value so we take the max across bands to match
  // the Conditions table (which also uses all bands).
  const snowpackDepthCm = useMemo(() => {
    if (!forecast) return null;
    const today = forecast.base.daily[0]?.date;
    if (!today) return null;
    return deepestSnowpack(
      [forecast.base, forecast.mid, forecast.top]
        .flatMap(({ hourly }) => hourly.filter((h) => h.time.startsWith(today))),
    );
  }, [forecast]);

  // Compute 7-day total snowfall
  const weekTotalSnow = displayedDailySnowfall.reduce((sum, dailySnowfall) => sum + dailySnowfall, 0);
  const selectedDaySnowfall = displayedDailySnowfall[selectedDayIdx] ?? selectedDay?.snowfallSum ?? 0;

  const shareCardData: ShareCardData | null = useMemo(
    () =>
      resort && bandData
        ? {
            resort,
            daily: bandData.daily,
            displayedDailySnowfall,
            band,
            elevation: bandData.elevation,
            weekTotalSnow,
            snowUnit: snow,
            tempUnit: temp,
            elevUnit: elev,
            compared: compared.map((added) => added.slug),
          }
        : null,
    [bandData, resort, displayedDailySnowfall, band, weekTotalSnow, snow, temp, elev, compared],
  );

  useEffect(() => {
    setShareData(shareCardData, selectedDayIdx);
  }, [shareCardData, selectedDayIdx, setShareData]);

  useEffect(() => {
    // Include setShareData in deps to satisfy exhaustive-deps lint. The callback
    // is memoized in ShareProvider, and this cleanup clears the global share FAB
    // when the resort page unmounts.
    return () => setShareData(null);
  }, [setShareData]);

  if (!resort) {
    return (
      <div className="resort-page__empty">
        <h2>Resort not found</h2>
        <Link to="/">← Back to all resorts</Link>
      </div>
    );
  }

  const selectedDayLabel = selectedDay
    ? fmtDate(selectedDay.date + 'T12:00:00', { weekday: 'long', month: 'short', day: 'numeric' })
    : '';

  const busy = comparing ? panels.some(({ data }) => isLoading(data)) : loading;
  // Compared resorts load at different times, so this is the oldest.
  const updated = comparing
    ? panels.flatMap(({ data }) => data?.forecast?.fetchedAt ?? []).sort()[0]
    : fetchedAt;

  function showCompared(slugs: string[]) {
    // Stay on the date a link opened, even if the first day changes.
    if (selectedDate) setChosenDay(selectedDate);
    navigate({ search: compareSearch(searchParams, slugs) });
  }

  function refreshAll() {
    refresh();
    // That emptied the cache the resorts share, so the others don't need to.
    for (const { slug: added } of compared) addedData[added]?.refresh(true);
  }

  // First in the page either way, so the search box keeps its place as resorts are added.
  const header = (
    <header className={`resort-page__header ${comparing ? 'resort-page__header--comparing' : ''}`}>
      <div className="container">
        <div className="resort-page__navigation">
          <Link to="/" className="resort-page__back">← All Resorts</Link>
          {!comparing && (
            <ResortSky
              resort={resort}
              forecast={!loading && !error && forecast?.resort.slug === resort.slug ? bandData : undefined}
            />
          )}
          {updated && (
            <span className="resort-page__last-refreshed">
              <span>Updated </span>{fmtDate(updated, { hour: 'numeric', minute: '2-digit' })}
            </span>
          )}
          <button className="resort-page__refresh" onClick={refreshAll} disabled={busy}>
            <RefreshCw size={14} /> <span>{busy ? 'Loading…' : 'Refresh'}</span>
          </button>
        </div>
        <div className="resort-page__title-row">
          <h1 className="resort-page__name">{comparing ? 'Compare resorts' : resort.name}</h1>
          {!comparing && (
            <button
              className={`resort-page__fav ${isFav(resort.slug) ? 'active' : ''}`}
              onClick={() => toggleFav(resort.slug)}
              aria-label={isFav(resort.slug) ? 'Remove from favorites' : 'Add to favorites'}
            >
              <Star size={24} fill={isFav(resort.slug) ? 'currentColor' : 'none'} />
            </button>
          )}
        </div>
        <div className="resort-page__place">
          <p className="resort-page__region">
            {comparing ? 'Every graph uses the same scale.' : `${resort.region}, ${resort.country}`}
            {!comparing && resort.website && (
              <>
                {' · '}
                <a href={resort.website} target="_blank" rel="noopener noreferrer">
                  Website ↗
                </a>
              </>
            )}
            {!comparing && resort.camsUrl && (
              <>
                {' · '}
                <a href={resort.camsUrl} target="_blank" rel="noopener noreferrer">
                  Mountain Cams ↗
                </a>
              </>
            )}
          </p>
          <ComparePicker
            resort={resort}
            compared={compared}
            onAdd={({ slug: added }) => showCompared([...comparedSlugs, added])}
            trigger={compareButton}
          />
        </div>
      </div>
    </header>
  );

  if (comparing) {
    const starting = compared.filter((added) => !addedData[added.slug]);
    return (
      <div className="resort-page">
        {header}
        {compared.map((added) => (
          <ComparedResortLoader
            key={added.slug}
            resort={added}
            delay={200 * (starting.indexOf(added) + (forecast ? 0 : 1))}
            onData={keepAddedData}
          />
        ))}
        <ResortComparison
          panels={panels}
          band={band}
          onBandChange={setBand}
          date={selectedDate}
          onSelectDay={setChosenDay}
          onRemove={(removed) => {
            showCompared(comparedSlugs.filter((other) => other !== removed));
            compareButton.current?.focus({ preventScroll: true });
          }}
        />
      </div>
    );
  }

  return (
    <div className="resort-page">
      {header}

      {selectedDay && bandData && (
        <DayReading
          day={selectedDay}
          hourly={selectedDaySnowHourly}
          snowfall={selectedDaySnowfall}
          band={band}
          elevation={bandData.elevation}
        />
      )}

      <div className="container">
        {error && (
          <p role="alert" className="resort-page__error">
            <AlertTriangle size={18} /> {error}. Use Refresh to try again.
          </p>
        )}
        {loading && !forecast && (
          <div className="resort-page__loader-skeleton" role="status">
            <span className="sr-only">Loading forecast</span>
            <div className="skeleton skeleton--chart" />
            <div className="skeleton skeleton--card" />
          </div>
        )}

        <section className="resort-page__timeline">
          <div className="resort-page__section-header">
            <h2 className="section-title">Snow Timeline <span>({snow})</span></h2>
            <SnowWindowToggle />
          </div>
          {bandData && (
            <SnowTimeline
              recentDays={timelinePastDays}
              forecastDays={bandData.daily}
              forecastHourly={bandData.hourly}
              attributionMode={snowAttributionMode}
              selectedDate={selectedDay?.date}
            />
          )}
        </section>

        <div className="resort-page__toggle-row" id="forecast-days">
          <h2 className="section-title">Daily forecast</h2>
          <ElevationToggle value={band} onChange={setBand} elevations={resort.elevation} />
        </div>

        {bandData && (
          <div className="daily-cards" role="group" aria-label="Forecast day">
            {bandData.daily.map((d, i) => {
              const desc = weatherDescription(d.weatherCode);
              const displayedSnow = displayedDailySnowfall[i] ?? d.snowfallSum;
              const date = d.date + 'T12:00:00';
              return (
                <button
                  key={d.date}
                  className="day-card"
                  onClick={() => setChosenDay(d.date)}
                  aria-pressed={i === selectedDayIdx}
                >
                  <span className="day-card__date">
                    {fmtDate(date, { weekday: 'short' })}
                    <span>{fmtDate(date, { day: 'numeric' })}</span>
                  </span>
                  <span className="day-card__icon" role="img" aria-label={desc.label} title={desc.label}>
                    <WeatherIcon name={desc.icon} size={24} />
                  </span>
                  <span className="day-card__snow">{fmtSnow(displayedSnow, snow)}</span>
                  <span className="day-card__temps">
                    <span>{fmtTemp(d.temperatureMax, temp)}</span>
                    <span>{fmtTemp(d.temperatureMin, temp)}</span>
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {bandData && forecast && (
          <>
            <section className="resort-page__section">
              <h2 className="section-title">Conditions <span>— {selectedDayLabel}</span></h2>
              <ConditionsSummary
                bands={forecast}
                selectedDayIdx={selectedDayIdx}
                selectedBand={band}
                elevations={resort.elevation}
                attributionMode={snowAttributionMode}
              />
            </section>

            <section className="resort-page__section">
              <div className="resort-page__section-header">
                <h2 className="section-title">
                  7-Day Snow <span>— {band.toUpperCase()} ({fmtElevation(bandData.elevation, elev)})</span>
                </h2>
                <span className="resort-page__week-total">
                  {fmtSnow(weekTotalSnow, snow)} next 7 days
                </span>
              </div>
              <h3 className="section-subtitle">7-Day Overview</h3>
              <DailyForecastChart
                daily={bandData.daily}
                hourly={bandData.hourly}
                attributionMode={snowAttributionMode}
              />
              {selectedDaySnowHourly.length > 0 && selectedDay && (
                <HourlySnowChart
                  hourly={selectedDaySnowHourly}
                  dayLabel={selectedDayLabel}
                  snowfallSum={selectedDaySnowfall}
                />
              )}
            </section>

            <section className="resort-page__section">
              <h2 className="section-title">
                Hourly Detail <span>— {selectedDayLabel}</span>
              </h2>
              <HourlyDetailChart hourly={selectedDayHourly.length > 0 ? selectedDayHourly : bandData.hourly.slice(0, 24)} />
            </section>

            <div className="resort-page__section resort-page__conditions-grid">
              <section>
                <h2 className="section-subtitle"><Sun size={18} /> UV Index</h2>
                <UVIndexChart daily={bandData.daily} />
              </section>
              <section>
                <h2 className="section-subtitle"><Thermometer size={18} /> Freezing Level</h2>
                <FreezingLevelChart
                  hourly={selectedDayHourly.length > 0 ? selectedDayHourly : bandData.hourly.slice(0, 24)}
                  resortElevation={resort.elevation[band]}
                />
              </section>
            </div>
          </>
        )}

        <section className="resort-page__section">
          <h2 className="section-title">Recent Snowfall <span>at mid-mountain (past 14 days)</span></h2>
          {recentLoading ? (
            <div className="resort-page__muted" role="status">Loading history…</div>
          ) : recentDays.length > 0 ? (
            <RecentSnowChart days={recentDays} />
          ) : (
            <p className="resort-page__muted">No recent data available.</p>
          )}
        </section>

        <section className="resort-page__section">
          <h2 className="section-title">Resort facts</h2>
          <dl className="resort-page__stats">
            <div><dt>Base</dt><dd>{fmtElevation(resort.elevation.base, elev)}</dd></div>
            <div><dt>Mid</dt><dd>{fmtElevation(resort.elevation.mid, elev)}</dd></div>
            <div><dt>Top</dt><dd>{fmtElevation(resort.elevation.top, elev)}</dd></div>
            <div><dt>Vertical</dt><dd>{fmtElevation(resort.verticalDrop, elev)}</dd></div>
            {resort.lifts != null && <div><dt>Lifts</dt><dd>{resort.lifts}</dd></div>}
            {resort.acres != null && <div><dt>Acres</dt><dd>{resort.acres.toLocaleString()}</dd></div>}
            {snowpackDepthCm !== null && (
              <div>
                <dt><Layers size={14} /> Total Snow</dt>
                <dd>{fmtSnowDepth(snowpackDepthCm, snow)}</dd>
              </div>
            )}
          </dl>
        </section>
      </div>
    </div>
  );
}
