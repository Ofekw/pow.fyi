import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { X } from 'lucide-react';
import { getResortBySlug, searchResorts } from '@/data/resorts';
import { useForecast } from '@/hooks/useWeather';
import { useSnowAttribution } from '@/context/SnowAttributionContext';
import { useTimezone } from '@/context/TimezoneContext';
import { SnowWindowToggle } from '@/components/SnowWindowToggle';
import { DailyForecastChart } from '@/components/charts/DailyForecastChart';
import { HourlySnowChart } from '@/components/charts/HourlySnowChart';
import { HourlyDetailChart } from '@/components/charts/HourlyDetailChart';
import { UVIndexChart } from '@/components/charts/UVIndexChart';
import { FreezingLevelChart } from '@/components/charts/FreezingLevelChart';
import { getAttributedSnowfallTotal, getSnowAttributionWindowHours } from '@/components/snowTimelinePeriods';
import type { ElevationBand, Resort } from '@/types';
import './ComparePage.css';

const MAX_RESORTS = 5;

function ComparePanel({ resort, band, dayIndex, onRemove }: {
  resort: Resort;
  band: ElevationBand;
  dayIndex: number;
  onRemove: () => void;
}) {
  const { forecast, loading, error, refetch } = useForecast(resort);
  const { mode } = useSnowAttribution();
  const { fmtDate } = useTimezone();
  const data = forecast?.[band];
  const day = data?.daily[dayIndex];
  const hourly = day && data ? data.hourly.filter((h) => h.time.startsWith(day.date)) : [];
  const snowHourly = day && data ? getSnowAttributionWindowHours(day.date, data.hourly, mode) : [];
  const dayLabel = day ? fmtDate(`${day.date}T12:00:00`, { weekday: 'short', month: 'short', day: 'numeric' }) : '';

  return (
    <article className="compare-panel" aria-label={`${resort.name} forecast`}>
      <header className="compare-panel__header">
        <div>
          <p>{resort.region}, {resort.country}</p>
          <h2><Link to={`/resort/${resort.slug}`}>{resort.name}</Link></h2>
        </div>
        <button type="button" onClick={onRemove} aria-label={`Remove ${resort.name} from comparison`}><X size={18} /></button>
      </header>
      {loading && !forecast && <p className="compare-panel__status" role="status">Loading forecast…</p>}
      {error && <div className="compare-panel__status" role="alert">{error}. <button onClick={refetch}>Try again</button></div>}
      {data && (
        <div className="compare-panel__charts">
          <section>
            <h3>7-day overview</h3>
            <DailyForecastChart daily={data.daily} hourly={data.hourly} attributionMode={mode} />
          </section>
          {day ? (
            <>
              <section>
                <HourlySnowChart
                  hourly={snowHourly}
                  dayLabel={dayLabel}
                  snowfallSum={getAttributedSnowfallTotal(day.date, day.snowfallSum, data.hourly, mode)}
                />
              </section>
              <section>
                <h3>Hourly detail <span>— {dayLabel}</span></h3>
                <HourlyDetailChart hourly={hourly} />
              </section>
              <section>
                <h3>Freezing level <span>— {dayLabel}</span></h3>
                <FreezingLevelChart hourly={hourly} resortElevation={resort.elevation[band]} />
              </section>
            </>
          ) : <p className="compare-panel__status">No forecast available for this day.</p>}
          <section>
            <h3>UV index</h3>
            <UVIndexChart daily={data.daily} />
          </section>
        </div>
      )}
    </article>
  );
}

export function ComparePage() {
  const [params, setParams] = useSearchParams();
  const [query, setQuery] = useState('');
  const [band, setBand] = useState<ElevationBand>('mid');
  const [dayIndex, setDayIndex] = useState(0);
  const slugs = [...new Set(params.getAll('resort'))]
    .filter((slug) => getResortBySlug(slug))
    .slice(0, MAX_RESORTS);
  const resorts = slugs.map((slug) => getResortBySlug(slug)!);
  const results = query.trim()
    ? searchResorts(query.trim()).filter((resort) => !slugs.includes(resort.slug)).slice(0, 8)
    : [];

  function updateResorts(next: string[]) {
    const updated = new URLSearchParams(params);
    updated.delete('resort');
    next.forEach((slug) => updated.append('resort', slug));
    setParams(updated);
  }

  return (
    <div className="compare">
      <header className="compare__intro">
        <Link to="/">← All resorts</Link>
        <p className="compare__eyebrow">Forecast / Side by side</p>
        <h1>Compare mountains</h1>
        <p>Choose up to five resorts to explore their forecasts together.</p>
      </header>
      <div className="compare__controls">
        <div className="compare__picker">
          <label htmlFor="compare-search">Add a resort <span>{resorts.length} / {MAX_RESORTS}</span></label>
          <input
            id="compare-search"
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search resorts…"
            disabled={resorts.length >= MAX_RESORTS}
            autoComplete="off"
          />
          {query.trim() && resorts.length < MAX_RESORTS && (
            <div className="compare__results">
              {results.length ? results.map((resort) => (
                <button key={resort.slug} type="button" onClick={() => {
                  updateResorts([...slugs, resort.slug]);
                  setQuery('');
                }}>
                  {resort.name} <span>{resort.region}, {resort.country}</span>
                </button>
              )) : <p>No matching resorts to add.</p>}
            </div>
          )}
        </div>
        <label>Elevation
          <select value={band} onChange={(event) => setBand(event.target.value as ElevationBand)}>
            <option value="base">Base</option>
            <option value="mid">Mid-mountain</option>
            <option value="top">Top</option>
          </select>
        </label>
        <label>Forecast day
          <select value={dayIndex} onChange={(event) => setDayIndex(Number(event.target.value))}>
            {Array.from({ length: 7 }, (_, index) => (
              <option key={index} value={index}>{index === 0 ? 'Today' : `Day ${index + 1}`}</option>
            ))}
          </select>
        </label>
        <SnowWindowToggle />
      </div>
      {resorts.length ? (
        <div className="compare__scroll" tabIndex={0} aria-label="Comparison panels">
          <div className="compare__panels" style={{ '--panel-count': resorts.length } as React.CSSProperties}>
            {resorts.map((resort) => (
              <ComparePanel
                key={resort.slug}
                resort={resort}
                band={band}
                dayIndex={dayIndex}
                onRemove={() => updateResorts(slugs.filter((slug) => slug !== resort.slug))}
              />
            ))}
          </div>
        </div>
      ) : (
        <div className="compare__empty">
          <strong>Your mountains, one view.</strong>
          <p>Search above to add a resort and start comparing.</p>
        </div>
      )}
    </div>
  );
}
