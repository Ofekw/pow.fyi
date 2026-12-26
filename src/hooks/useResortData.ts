import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { DailyMetrics, Resort, ResortForecast } from '@/types';
import { fetchForecast } from '@/data/openmeteo';
import { useForecast } from '@/hooks/useWeather';
import { useTimezone } from '@/context/TimezoneContext';
import { todayIsoInTimezone } from '@/utils/dateKey';

export interface ResortData {
  forecast: ResortForecast | null;
  loading: boolean;
  error: string | null;
  /** Up to 14 days before today at mid-mountain, oldest first. */
  recentDays: DailyMetrics[];
  recentLoading: boolean;
  /** Reload everything. Pass true to leave other resorts' cached responses alone. */
  refresh: (keepCache?: boolean) => void;
}

/** One resort's forecast and recent snowfall. */
export function useResortData(resort: Resort | undefined): ResortData {
  const { forecast, loading, error, refetch } = useForecast(resort);
  const { tz } = useTimezone();

  // Bumped on every manual refresh so the recent-days fetch below re-runs too.
  const [refreshCount, setRefreshCount] = useState(0);
  const prevRefreshCountRef = useRef(refreshCount);

  const refresh = useCallback((keepCache?: boolean) => {
    refetch(keepCache);
    setRefreshCount((count) => count + 1);
  }, [refetch]);

  // Recent 14-day snowfall via forecast endpoint's past_days (no archive lag)
  const [recentDays, setRecentDays] = useState<DailyMetrics[]>([]);
  const [recentLoading, setRecentLoading] = useState(false);

  useEffect(() => {
    const fresh = refreshCount !== prevRefreshCountRef.current;
    prevRefreshCountRef.current = refreshCount;
    if (!resort) return;
    let cancelled = false;
    // Keep the last successful history on Refresh, but not across resorts or timezones.
    if (!fresh) setRecentDays([]);
    setRecentLoading(true);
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
      .finally(() => { if (!cancelled) setRecentLoading(false); });
    return () => { cancelled = true; };
  }, [resort, tz, refreshCount]);

  return useMemo(
    () => ({ forecast, loading, error, recentDays, recentLoading, refresh }),
    [forecast, loading, error, recentDays, recentLoading, refresh],
  );
}
