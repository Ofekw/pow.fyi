import { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import { useParams, useSearchParams, Link } from 'react-router-dom';
import {
  AlertTriangle, RefreshCw, Star, Layers, Sun, Thermometer,
} from 'lucide-react';
import { WeatherIcon } from '@/components/icons';
import { getResortBySlug } from '@/data/resorts';
import { useForecast } from '@/hooks/useWeather';
import { fetchForecast } from '@/data/openmeteo';
import { useFavorites } from '@/hooks/useFavorites';
import { ElevationToggle } from '@/components/ElevationToggle';
import { DayReading } from '@/components/DayReading';
import { ResortSky } from '@/components/ResortSky';
import { SnowWindowToggle } from '@/components/SnowWindowToggle';
import { SnowTimeline } from '@/components/SnowTimeline';
import { ConditionsSummary } from '@/components/ConditionsSummary';
import { ResortComparison } from '@/components/ResortComparison';
import { useShare } from '@/context/ShareContext';
import { useSnowAttribution } from '@/context/SnowAttributionContext';
import { DailyForecastChart } from '@/components/charts/DailyForecastChart';
import { HourlyDetailChart } from '@/components/charts/HourlyDetailChart';
import { HourlySnowChart } from '@/components/charts/HourlySnowChart';
import { RecentSnowChart } from '@/components/charts/RecentSnowChart';
import { FreezingLevelChart } from '@/components/charts/FreezingLevelChart';
import { UVIndexChart } from '@/components/charts/UVIndexChart';
import { weatherDescription, fmtTemp, fmtElevation, fmtSnow, cmToIn } from '@/utils/weather';
import { todayIsoInTimezone } from '@/utils/dateKey';
import { useUnits } from '@/context/UnitsContext';
import { useTimezone } from '@/context/TimezoneContext';
import type { ElevationBand, BandForecast, DailyMetrics } from '@/types';
import type { ShareCardData } from '@/utils/shareCard';
import {
  getAttributedSnowfallTotal,
  getSnowAttributionWindowHours,
} from '@/components/snowTimelinePeriods';
import './ResortPage.css';

export function ResortPage() {
  const { slug } = useParams<{ slug: string }>();
  const [searchParams] = useSearchParams();
  const resort = useMemo(() => getResortBySlug(slug ?? ''), [slug]);
  const { forecast, loading, error, refetch } = useForecast(resort);
  const { toggle: toggleFav, isFav } = useFavorites();
  const { temp, elev, snow } = useUnits();
  const { tz, fmtDate } = useTimezone();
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
  const [selectedDayIdx, setSelectedDayIdx] = useState(initialDay);
  const { mode: snowAttributionMode } = useSnowAttribution();

  // Bumped on every manual refresh so the recent-days fetch below re-runs too.
  const [refreshCount, setRefreshCount] = useState(0);
  const prevRefreshCountRef = useRef(refreshCount);

  const handleRefresh = useCallback(() => {
    refetch();
    setRefreshCount((count) => count + 1);
  }, [refetch]);

  // Recent 14-day snowfall via forecast endpoint's past_days (no archive lag)
  const [recentDays, setRecentDays] = useState<DailyMetrics[]>([]);
  const [histLoading, setHistLoading] = useState(false);

  useEffect(() => {
    const fresh = refreshCount !== prevRefreshCountRef.current;
    prevRefreshCountRef.current = refreshCount;
    if (!resort) return;
    let cancelled = false;
    // Keep the last successful history on Refresh, but not across resorts or timezones.
    if (!fresh) setRecentDays([]);
    setHistLoading(true);
    // Always fetch recent days at mid elevation — this avoids unnecessary
    // refetches when the user toggles the elevation band picker.  The recent
    // snowfall history is a rough reference, so mid-elevation is an acceptable
    // approximation regardless of the selected band.
    fetchForecast(resort.lat, resort.lon, resort.elevation.mid, 'mid', 1, 14, tz, undefined, fresh)
      .then((result) => {
        if (!cancelled) {
          const today = todayIsoInTimezone(tz);
          setRecentDays(result.daily.filter((d) => d.date < today));
        }
      })
      .catch((error) => {
        if (!cancelled) console.warn('Failed to load recent snowfall', error);
      })
      .finally(() => { if (!cancelled) setHistLoading(false); });
    return () => { cancelled = true; };
  }, [resort, tz, refreshCount]);

  // Reset selected day when forecast data is refetched (not on band change).
  // On first load, clamp the deep-linked day index to the valid range.
  const hasAppliedInitialDay = useRef(false);
  useEffect(() => {
    if (!forecast) return;
    if (!hasAppliedInitialDay.current) {
      hasAppliedInitialDay.current = true;
      const maxIdx = forecast[band].daily.length - 1;
      if (initialDay > maxIdx) setSelectedDayIdx(Math.max(0, maxIdx));
    } else {
      setSelectedDayIdx(0);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only reset on new forecast data
  }, [forecast?.fetchedAt]);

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
    const allBands = [forecast.base, forecast.mid, forecast.top].filter(
      (b): b is BandForecast => b != null,
    );
    const first = allBands[0];
    const todayDate = first?.daily[0]?.date;
    if (!todayDate) return null;
    const depths = allBands
      .flatMap((b) => b.hourly.filter((h) => h.time.startsWith(todayDate)))
      .filter((h) => h.snowDepth != null && h.snowDepth > 0)
      .map((h) => h.snowDepth!);
    if (!depths.length) return null;
    return Math.max(...depths) * 100; // m → cm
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
          }
        : null,
    [bandData, resort, displayedDailySnowfall, band, weekTotalSnow, snow, temp, elev],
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

  return (
    <div className="resort-page">
      <header className="resort-page__header">
        <div className="container">
          <div className="resort-page__navigation">
            <Link to="/" className="resort-page__back">← All Resorts</Link>
            <ResortSky
              resort={resort}
              forecast={!loading && !error && forecast?.resort.slug === resort.slug ? bandData : undefined}
            />
            {forecast && (
              <span className="resort-page__last-refreshed">
                <span>Updated </span>{fmtDate(forecast.fetchedAt, { hour: 'numeric', minute: '2-digit' })}
              </span>
            )}
            <button className="resort-page__refresh" onClick={handleRefresh} disabled={loading}>
              <RefreshCw size={14} /> <span>{loading ? 'Loading…' : 'Refresh'}</span>
            </button>
          </div>
          <div className="resort-page__title-row">
            <h1 className="resort-page__name">{resort.name}</h1>
            <button
              className={`resort-page__fav ${isFav(resort.slug) ? 'active' : ''}`}
              onClick={() => toggleFav(resort.slug)}
              aria-label={isFav(resort.slug) ? 'Remove from favorites' : 'Add to favorites'}
            >
              <Star size={24} fill={isFav(resort.slug) ? 'currentColor' : 'none'} />
            </button>
          </div>
          <p className="resort-page__region">
            {resort.region}, {resort.country}
            {resort.website && (
              <>
                {' · '}
                <a href={resort.website} target="_blank" rel="noopener noreferrer">
                  Website ↗
                </a>
              </>
            )}
            {resort.camsUrl && (
              <>
                {' · '}
                <a href={resort.camsUrl} target="_blank" rel="noopener noreferrer">
                  Mountain Cams ↗
                </a>
              </>
            )}
          </p>
        </div>
      </header>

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
                  onClick={() => setSelectedDayIdx(i)}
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

        {bandData && forecast && (
          <section className="resort-page__section">
            <h2 className="section-title">Compare resorts <span>— {band.toUpperCase()} forecast</span></h2>
            <ResortComparison
              key={resort.slug}
              resort={resort}
              data={bandData}
              band={band}
              selectedDate={selectedDay?.date}
              refreshCount={refreshCount}
            />
          </section>
        )}

        <section className="resort-page__section">
          <h2 className="section-title">Recent Snowfall <span>at mid-mountain (past 14 days)</span></h2>
          {histLoading ? (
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
                <dd>
                  {snow === 'in'
                    ? `${Math.round(cmToIn(snowpackDepthCm))}"`
                    : `${Math.round(snowpackDepthCm)}cm`}
                </dd>
              </div>
            )}
          </dl>
        </section>
      </div>
    </div>
  );
}
