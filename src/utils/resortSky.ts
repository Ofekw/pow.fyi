import type { BandForecast, HourlyMetrics } from '@/types';
import { isoDateInTimezone } from './dateKey';
import { weatherDescription } from './weather';

export type SkyCondition = 'clear' | 'partly' | 'overcast' | 'fog' | 'snow' | 'rain' | 'mixed' | 'storm';

function conditionFor(code: number | null, hour: HourlyMetrics | undefined, hasCurrent: boolean): SkyCondition | null {
  const icon = code == null ? null : weatherDescription(code).icon;
  if (icon === 'cloud-lightning') return 'storm';

  const snow = icon === 'snowflake' || icon === 'cloud-snow';
  const rain = icon === 'cloud-drizzle' || icon === 'cloud-rain';
  // Current codes tell us if it's precipitating. The elevation-corrected
  // split can turn grid-cell rain into snow at the top of the mountain.
  if (hour && (snow || rain || !hasCurrent)) {
    if (hour.snowfall > 0 && hour.rain > 0) return 'mixed';
    if (hour.snowfall > 0) return 'snow';
    if (hour.rain > 0) return 'rain';
  }
  if (snow) return 'snow';
  if (rain) return 'rain';
  switch (icon) {
    case 'sun': return 'clear';
    case 'cloud-sun': return 'partly';
    case 'cloud': return 'overcast';
    case 'cloud-fog': return 'fog';
    default: return null;
  }
}

export function getResortSky(forecast: BandForecast, tz: string, now: Date) {
  // Open-Meteo returns wall times in the requested timezone, but is_day
  // describes the sun at the resort's coordinates, even when viewing in UTC.
  const hour = now.toLocaleTimeString('en-US', { timeZone: tz, hour: '2-digit', hourCycle: 'h23' });
  const key = `${isoDateInTimezone(now, tz)}T${hour}`;
  const current = forecast.current?.time.startsWith(key) ? forecast.current : undefined;
  const hourly = forecast.hourly.find((row) => row.time.startsWith(key));
  const isDay = current?.isDay ?? hourly?.isDay;
  if (isDay == null) return null;

  const condition = conditionFor(current?.weatherCode ?? hourly?.weatherCode ?? null, hourly, !!current);
  return condition ? { condition, isDay } : null;
}
