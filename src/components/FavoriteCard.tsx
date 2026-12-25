import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight, Star } from 'lucide-react';
import { WeatherIcon } from '@/components/icons';
import type { Resort, DailyMetrics, HourlyMetrics } from '@/types';
import { fetchMultiModelForecast } from '@/data/openmeteo';
import { fetchNWSSnowfall, nwsToSnowMap } from '@/data/nws';
import { modelsForCountry, blendWithNWS } from '@/utils/modelAverage';
import { weatherDescription, fmtTemp, fmtSnow, fmtElevation } from '@/utils/weather';
import { todayIsoInTimezone } from '@/utils/dateKey';
import { useUnits } from '@/context/UnitsContext';
import { useTimezone } from '@/context/TimezoneContext';
import { useSnowAttribution } from '@/context/SnowAttributionContext';
import { MiniSnowTimeline } from '@/components/MiniSnowTimeline';
import './FavoriteCard.css';

interface Props {
  resort: Resort;
  onToggleFavorite: () => void;
  isFavorite?: boolean;
  /** Stagger delay in ms to spread API requests across favorites */
  loadDelay?: number;
  /** Called once snow data is loaded, so the parent can sort by these values */
  onDataLoaded?: (slug: string, data: SnowTotals) => void;
}

export interface SnowTotals {
  past7Snow: number | null;
  next7Snow: number | null;
}

interface SummaryData extends SnowTotals {
  tomorrow: DailyMetrics | null;
  /** Past days for the mini timeline (chronological, oldest → newest) */
  timelinePast: DailyMetrics[];
  /** Today + future days for the mini timeline (chronological) */
  timelineForecast: DailyMetrics[];
  /** Hourly forecast data for AM/PM/Overnight splits */
  timelineHourly: HourlyMetrics[];
}

export function FavoriteCard({ resort, onToggleFavorite, isFavorite = true, loadDelay = 0, onDataLoaded }: Props) {
  const [summary, setSummary] = useState<SummaryData | null>(null);
  const [loading, setLoading] = useState(true);
  const { temp, snow, elev } = useUnits();
  const { tz } = useTimezone();
  const { mode: attributionMode } = useSnowAttribution();

  useEffect(() => {
    let cancelled = false;

    async function load() {
      setLoading(true);
      try {
        // Match ResortPage algorithm: country-aware multi-model forecast.
        const models = modelsForCountry(resort.country);
        const [futureResult, pastResult] = await Promise.allSettled([
          fetchMultiModelForecast(
            resort.lat,
            resort.lon,
            resort.elevation.mid,
            'mid',
            models,
            14,
            0,
            tz,
          ),
          fetchMultiModelForecast(
            resort.lat,
            resort.lon,
            resort.elevation.mid,
            'mid',
            models,
            5,
            14,
            tz,
          ),
        ]);

        const futureData = futureResult.status === 'fulfilled' ? futureResult.value : null;
        const pastData = pastResult.status === 'fulfilled' ? pastResult.value : null;
        const byDate = new Map<string, DailyMetrics>();
        for (const day of pastData?.daily ?? []) byDate.set(day.date, day);
        for (const day of futureData?.daily ?? []) byDate.set(day.date, day);
        const dailyDays = [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
        if (!dailyDays.length) throw new Error('Forecast unavailable');

        // US resorts: apply the same optional NWS blend used by useForecast.
        if (resort.country === 'US') {
          try {
            const nwsDays = await fetchNWSSnowfall(resort.lat, resort.lon);
            const nwsMap = nwsToSnowMap(nwsDays);
            if (nwsMap.size > 0) {
              const blended = blendWithNWS(dailyDays, nwsMap);
              for (const day of dailyDays) {
                const blendedValue = blended.get(day.date);
                if (blendedValue !== undefined) {
                  day.snowfallSum = blendedValue;
                }
              }
            }
          } catch {
            // NWS is optional — continue with model-only data.
          }
        }

        if (cancelled) return;

        const today = todayIsoInTimezone(tz);

        // Split into past and future days (ISO date strings can be compared lexicographically)
        const pastDays = dailyDays.filter((d) => d.date < today);
        const futureDays = dailyDays.filter((d) => d.date >= today);

        // Summary windows: past 7d + next 7d
        const total = (days: DailyMetrics[]) =>
          days.length ? days.reduce((sum, d) => sum + d.snowfallSum, 0) : null;
        const past7Snow = total(pastDays.slice(-7));
        const next7Snow = total(futureDays.slice(0, 7));

        // Tomorrow: second element in futureDays (first is today)
        const tomorrow = futureDays[1] ?? null;

        // Mini timeline: yesterday + today + next 3 future = 5 columns
        const timelinePast = pastDays.slice(-1);
        const timelineForecast = futureDays.slice(0, 4);
        const timelineHourly = futureData?.hourly ?? pastData?.hourly ?? [];

        setSummary({ past7Snow, next7Snow, tomorrow, timelinePast, timelineForecast, timelineHourly });
        onDataLoaded?.(resort.slug, { past7Snow, next7Snow });
      } catch {
        if (cancelled) return;
        setSummary(null);
        onDataLoaded?.(resort.slug, { past7Snow: null, next7Snow: null });
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    // NOTE: loadDelay is intentionally excluded from deps — it's a stable mount-time
    // stagger value that shouldn't re-trigger fetches if the parent re-renders.
    // Changing tz will re-fetch all cards with their stagger delays again.
    const timer = setTimeout(() => { void load(); }, loadDelay);
    return () => { cancelled = true; clearTimeout(timer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resort, tz]);

  const tomorrowDesc = summary?.tomorrow
    ? weatherDescription(summary.tomorrow.weatherCode)
    : null;

  return (
    <article className="fav-card">
      <button
        className={`fav-card__fav${isFavorite ? '' : ' fav-card__fav--inactive'}`}
        onClick={onToggleFavorite}
        aria-label={`${isFavorite ? 'Remove' : 'Add'} ${resort.name} ${isFavorite ? 'from' : 'to'} favorites`}
        title={isFavorite ? 'Remove from favorites' : 'Add to favorites'}
      >
        <Star size={18} fill={isFavorite ? 'currentColor' : 'none'} />
      </button>
      <Link className="fav-card__link" to={`/resort/${resort.slug}`} aria-label={`${resort.name} forecast`}>
        <div className="fav-card__header">
          <h3 className="fav-card__name">{resort.name}</h3>
          <p className="fav-card__region">
            {resort.region}, {resort.country}
            <span className="fav-card__elev">
              {fmtElevation(resort.elevation.base, elev)} – {fmtElevation(resort.elevation.top, elev)}
            </span>
          </p>
        </div>
        {loading ? (
          <div className="fav-card__status" role="status">
            <span className="sr-only">Loading forecast for {resort.name}</span>
            <div className="skeleton skeleton--text" />
          </div>
        ) : summary ? (
          <>
            <div className="fav-card__past">
              <span className="fav-card__label">Past 7 days</span>
              <strong>{summary.past7Snow === null ? '—' : fmtSnow(summary.past7Snow, snow)}</strong>
            </div>
            <div className="fav-card__next">
              <span className="fav-card__label">Next 7 days</span>
              <strong>{summary.next7Snow === null ? '—' : fmtSnow(summary.next7Snow, snow)}</strong>
            </div>
            {summary.timelineForecast.length > 0 ? (
              <MiniSnowTimeline
                pastDays={summary.timelinePast}
                forecastDays={summary.timelineForecast}
                forecastHourly={summary.timelineHourly}
                attributionMode={attributionMode}
              />
            ) : <span className="fav-card__missing">Forecast unavailable</span>}
            <div className="fav-card__tomorrow">
              <span className="fav-card__label">Tomorrow</span>
              {summary.tomorrow && tomorrowDesc ? (
                <>
                  <span className="fav-card__tomorrow-weather">
                    <WeatherIcon name={tomorrowDesc.icon} size={18} /> {tomorrowDesc.label}
                  </span>
                  <span className="fav-card__tomorrow-temps">
                    {fmtTemp(summary.tomorrow.temperatureMin, temp)} / {fmtTemp(summary.tomorrow.temperatureMax, temp)}
                  </span>
                </>
              ) : '—'}
            </div>
          </>
        ) : (
          <span className="fav-card__status">Forecast unavailable</span>
        )}
        <ChevronRight className="fav-card__arrow" size={18} aria-hidden="true" />
      </Link>
    </article>
  );
}
