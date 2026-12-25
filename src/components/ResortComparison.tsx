import { useEffect, useRef, useState, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { WeatherIcon } from '@/components/icons';
import { RESORTS, getNearbyResorts, getResortBySlug } from '@/data/resorts';
import { useForecast } from '@/hooks/useWeather';
import { useFavorites } from '@/hooks/useFavorites';
import { useUnits } from '@/context/UnitsContext';
import { useTimezone } from '@/context/TimezoneContext';
import { useSnowAttribution } from '@/context/SnowAttributionContext';
import { getAttributedSnowfallTotal } from '@/components/snowTimelinePeriods';
import { weatherDescription, fmtTemp, fmtSnow, fmtElevation } from '@/utils/weather';
import type { BandForecast, ElevationBand, Resort } from '@/types';
import './ResortComparison.css';

/** Most resorts in one comparison, counting the one whose page this is. */
export const MAX_COMPARED_RESORTS = 5;

const REGIONS = [...new Set(RESORTS.map((r) => r.region))].sort();

interface RowProps {
  resort: Resort;
  data: BandForecast | undefined;
  dates: string[];
  selectedDate: string | undefined;
  status?: string;
  action?: ReactNode;
}

function ComparisonRow({ resort, data, dates, selectedDate, status, action }: RowProps) {
  const { temp, snow, elev } = useUnits();
  const { fmtDate } = useTimezone();
  const { mode } = useSnowAttribution();

  const days = dates.map((date) => {
    const day = data?.daily.find((d) => d.date === date);
    return {
      date,
      day,
      snowfall: day && getAttributedSnowfallTotal(date, day.snowfallSum, data?.hourly, mode),
    };
  });
  // A missing day must not count as zero snow, so it leaves the total unknown.
  const total = days.every((d) => d.snowfall !== undefined)
    ? days.reduce((sum, d) => sum + d.snowfall!, 0)
    : undefined;

  return (
    <tr>
      <th scope="row">
        <span className="comparison__name">{resort.name}</span>
        <span className="comparison__meta">
          {resort.region}
          {data && ` · ${fmtElevation(data.elevation, elev)}`}
          {data && status && ` · ${status}`}
        </span>
        {action}
      </th>
      {data ? days.map(({ date, day, snowfall }) => {
        const desc = day && weatherDescription(day.weatherCode);
        return (
          <td key={date} className="comparison__day" data-selected={date === selectedDate}>
            <span className="comparison__date">{fmtDate(`${date}T12:00:00`, { weekday: 'short' })}</span>
            {day && desc ? (
              <>
                <span role="img" aria-label={desc.label} title={desc.label}>
                  <WeatherIcon name={desc.icon} size={20} />
                </span>
                <span className="comparison__snow">{fmtSnow(snowfall!, snow)}</span>
                <span>{fmtTemp(day.temperatureMax, temp)}</span>
                <span className="comparison__low">{fmtTemp(day.temperatureMin, temp)}</span>
              </>
            ) : '—'}
          </td>
        );
      }) : (
        <td className="comparison__status" colSpan={dates.length}>
          <span role="status">{status}</span>
        </td>
      )}
      <td className="comparison__total">
        {data && total !== undefined ? fmtSnow(total, snow) : '—'}
      </td>
    </tr>
  );
}

interface FetchedRowProps extends Pick<RowProps, 'resort' | 'dates' | 'selectedDate' | 'action'> {
  band: ElevationBand;
  refreshCount: number;
}

function FetchedRow({ band, refreshCount, ...row }: FetchedRowProps) {
  const { forecast, loading, error, refetch } = useForecast(row.resort);

  // Reload only on a Refresh pressed after this row was added.
  const seenRefreshCount = useRef(refreshCount);
  useEffect(() => {
    if (refreshCount === seenRefreshCount.current) return;
    seenRefreshCount.current = refreshCount;
    refetch();
  }, [refreshCount, refetch]);

  let status: string | undefined;
  if (loading) status = forecast ? 'Updating…' : 'Loading forecast…';
  else if (error) status = forecast ? 'Update failed' : 'Forecast unavailable. Use Refresh to try again.';

  return <ComparisonRow {...row} data={forecast?.[band]} status={status} />;
}

interface Props {
  resort: Resort;
  /** Forecast already loaded by the resort page, for the selected band. */
  data: BandForecast;
  band: ElevationBand;
  selectedDate: string | undefined;
  refreshCount: number;
}

export function ResortComparison({ resort, data, band, selectedDate, refreshCount }: Props) {
  const [slugs, setSlugs] = useState<string[]>([]);
  const { favorites } = useFavorites();
  const { snow } = useUnits();
  const { fmtDate } = useTimezone();

  const others = slugs.flatMap((slug) => getResortBySlug(slug) ?? []);
  const full = others.length + 1 >= MAX_COMPARED_RESORTS;
  const available = RESORTS.filter((r) => r.slug !== resort.slug && !slugs.includes(r.slug));
  const nearby = getNearbyResorts(resort.lat, resort.lon, 6)
    .filter((r) => r.slug !== resort.slug)
    .slice(0, 5)
    .filter((r) => !slugs.includes(r.slug));
  const groups = [
    { label: 'Nearby', resorts: nearby },
    { label: 'Favorites', resorts: available.filter((r) => favorites.some((f) => f.slug === r.slug)) },
    ...REGIONS.map((region) => ({ label: region, resorts: available.filter((r) => r.region === region) })),
  ].filter((group) => group.resorts.length > 0);
  const dates = data.daily.map((d) => d.date);

  return (
    <div className="comparison">
      <div className="comparison__controls">
        <select
          className="comparison__select"
          aria-label="Add a resort to compare"
          value=""
          disabled={full}
          onChange={(e) => {
            const slug = e.target.value;
            setSlugs((current) => [...current, slug]);
          }}
        >
          <option value="" disabled>Add a resort…</option>
          {groups.map((group) => (
            <optgroup key={group.label} label={group.label}>
              {group.resorts.map((r) => <option key={r.slug} value={r.slug}>{r.name}</option>)}
            </optgroup>
          ))}
        </select>
        <span className="comparison__count">
          {others.length + 1} of {MAX_COMPARED_RESORTS} resorts
        </span>
      </div>

      {others.length > 0 && (
        <table className="comparison__table" aria-label={`Resort comparison, snow in ${snow}`}>
          <thead>
            <tr>
              <th scope="col">Resort</th>
              {dates.map((date) => (
                <th key={date} scope="col" data-selected={date === selectedDate}>
                  {fmtDate(`${date}T12:00:00`, { weekday: 'short', day: 'numeric' })}
                </th>
              ))}
              <th scope="col">Total</th>
            </tr>
          </thead>
          <tbody>
            <ComparisonRow resort={resort} data={data} dates={dates} selectedDate={selectedDate} />
            {others.map((other) => (
              <FetchedRow
                key={other.slug}
                resort={other}
                band={band}
                dates={dates}
                selectedDate={selectedDate}
                refreshCount={refreshCount}
                action={(
                  <button
                    type="button"
                    className="comparison__remove"
                    aria-label={`Remove ${other.name} from comparison`}
                    onClick={() => setSlugs((current) => current.filter((s) => s !== other.slug))}
                  >
                    <X size={14} aria-hidden="true" /> Remove
                  </button>
                )}
              />
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
