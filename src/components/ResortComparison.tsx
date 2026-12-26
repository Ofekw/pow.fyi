/**
 * ResortComparison — up to five resorts side by side.
 *
 * Keeps the single resort page's order. One day, elevation and snow window apply to every
 * panel, and graphs of the same kind share one scale.
 */
import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, ChevronDown, X } from 'lucide-react';
import type { ElevationBand, Resort } from '@/types';
import { ComparisonProvider } from '@/context/ComparisonContext';
import { useSnowAttribution } from '@/context/SnowAttributionContext';
import { useTimezone } from '@/context/TimezoneContext';
import { useUnits } from '@/context/UnitsContext';
import {
  averageFreezingLevel,
  deepestSnowpack,
  fmtElevation,
  fmtRain,
  fmtSnow,
  fmtSnowDepth,
  fmtTemp,
  fmtWind,
  weatherDescription,
} from '@/utils/weather';
import { DailyForecastChart } from './charts/DailyForecastChart';
import { FreezingLevelChart } from './charts/FreezingLevelChart';
import { HourlyDetailChart } from './charts/HourlyDetailChart';
import { HourlySnowChart } from './charts/HourlySnowChart';
import { RecentSnowChart } from './charts/RecentSnowChart';
import { UVIndexChart } from './charts/UVIndexChart';
import {
  addDayHours,
  alignPanels,
  type ComparedPanel,
  type ComparisonColumn,
} from './comparisonColumns';
import { ElevationToggle } from './ElevationToggle';
import { WeatherIcon } from './icons';
import { SnowTimeline, SnowTimelineLegend } from './SnowTimeline';
import { SnowWindowToggle } from './SnowWindowToggle';
import { hasReading } from './timelineDates';
import './ResortComparison.css';

/** Panels narrower than this many pixels get the charts' narrow layout. */
const COMPACT_BELOW = 346;

interface Props {
  /** The resort being viewed, then the ones added to it. */
  panels: ComparedPanel[];
  band: ElevationBand;
  onBandChange: (band: ElevationBand) => void;
  selectedDayIdx: number;
  onSelectDay: (index: number) => void;
  onRemove: (slug: string) => void;
}

export function ResortComparison({
  panels,
  band,
  onBandChange,
  selectedDayIdx,
  onSelectDay,
  onRemove,
}: Props) {
  const { snow, elev } = useUnits();
  const { fmtDate } = useTimezone();
  const { mode } = useSnowAttribution();
  const names = useRef<HTMLUListElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const follower = useRef<HTMLElement | null>(null);
  const [compact, setCompact] = useState(true);

  const aligned = useMemo(() => alignPanels(panels, band, mode), [panels, band, mode]);
  const { dates } = aligned;
  const dayIdx = Math.max(0, Math.min(selectedDayIdx, dates.length - 1));
  const date = dates[dayIdx];
  const columns = useMemo(
    () => addDayHours(aligned.panels, date, mode),
    [aligned, date, mode],
  );

  const waiting = columns.some((column) => column.waiting);
  const failed = columns.filter(({ data }) => data?.error && !data.loading);
  const dayLabel = date
    && fmtDate(`${date}T12:00:00`, { weekday: 'long', month: 'short', day: 'numeric' });
  const dayDetail = dayLabel && `— ${dayLabel}`;

  const title = `Compare ${panels.map(({ resort }) => resort.name).join(', ')} | Pow.fyi`;
  useEffect(() => {
    const previous = document.title;
    document.title = title;
    return () => { document.title = previous; };
  }, [title]);

  const count = panels.length;
  useLayoutEffect(() => {
    const list = names.current;
    if (!list) return;
    const measure = () => setCompact((list.firstElementChild?.clientWidth ?? 0) < COMPACT_BELOW);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(list);
    return () => observer.disconnect();
  }, [count]);

  const previousCount = useRef(count);
  useEffect(() => {
    // Bring a newly added resort into view.
    if (count > previousCount.current && sheet.current) {
      sheet.current.scrollLeft = sheet.current.scrollWidth;
    }
    previousCount.current = count;
  }, [count]);

  /** Names and graphs scroll sideways together. */
  function scrollWith(source: HTMLElement, target: HTMLElement | null) {
    // This scroll came from the lines below, so passing it on would fight the one being dragged.
    if (follower.current === source) {
      follower.current = null;
    } else if (target && target.scrollLeft !== source.scrollLeft) {
      follower.current = target;
      target.scrollLeft = source.scrollLeft;
    }
  }

  return (
    <div
      className="comparison"
      data-panels={count}
      style={{ '--panels': count } as CSSProperties}
    >
      <div className="comparison__bar">
        <div className="container">
          <p className="comparison__chosen" aria-live="polite" aria-atomic="true">
            {date && (
              <a href="#forecast-days" title="Choose day and elevation">
                {fmtDate(`${date}T12:00:00`, { weekday: 'short', month: 'short', day: 'numeric' })}
                {' '}<ChevronDown size={15} />
              </a>
            )}
            <span>{band} elevation</span>
          </p>
          <ul
            className="comparison__columns comparison__names"
            ref={names}
            onScroll={({ currentTarget }) => scrollWith(currentTarget, sheet.current)}
          >
            {columns.map((column, i) => (
              <li key={column.resort.slug}>
                <Link to={`/resort/${column.resort.slug}`}>{column.resort.name}</Link>
                {i > 0 && (
                  <button
                    type="button"
                    onClick={() => onRemove(column.resort.slug)}
                    aria-label={`Remove ${column.resort.name}`}
                    title="Remove"
                  >
                    <X size={16} />
                  </button>
                )}
                <Reading column={column} dayIdx={dayIdx} />
              </li>
            ))}
          </ul>
        </div>
      </div>

      <div className="container">
        {failed.length > 0 && (
          <div role="alert" className="resort-page__error comparison__failed">
            <AlertTriangle size={18} />
            <span>
              Couldn’t load the latest forecast for {failed.map(({ resort }) => resort.name).join(', ')}.
            </span>
            <button type="button" onClick={() => failed.forEach(({ data }) => data?.refresh(true))}>
              Try again
            </button>
          </div>
        )}
        <span className="sr-only" role="status">{waiting && 'Loading forecasts'}</span>

        <div
          className="comparison__scroller"
          ref={sheet}
          onScroll={({ currentTarget }) => scrollWith(currentTarget, names.current)}
        >
          <div className="comparison__sheet">
            <div className="comparison__columns comparison__rules" aria-hidden="true">
              {columns.map(({ resort }) => <span key={resort.slug} />)}
            </div>

            <ComparisonProvider compact={compact}>
              <Section
                title="Snow Timeline"
                detail={`(${snow})`}
                controls={<><SnowWindowToggle /><SnowTimelineLegend attributionMode={mode} /></>}
              >
                <Cells columns={columns} height={226}>
                  {({ pastDays, days, forecast }) => (
                    <SnowTimeline
                      recentDays={pastDays}
                      forecastDays={days}
                      forecastHourly={forecast?.hourly}
                      attributionMode={mode}
                      selectedDate={date}
                    />
                  )}
                </Cells>
              </Section>

              <Section
                id="forecast-days"
                title="Daily forecast"
                controls={<ElevationToggle value={band} onChange={onBandChange} />}
              >
                {dates.length === 0 ? (
                  <Cells columns={columns} height={308}>{() => null}</Cells>
                ) : (
                  <div role="group" aria-label="Forecast day">
                    {dates.map((day, i) => (
                      <button
                        key={day}
                        type="button"
                        className="comparison__columns comparison__day"
                        aria-pressed={i === dayIdx}
                        onClick={() => onSelectDay(i)}
                      >
                        {columns.map((column, position) => (
                          <span key={column.resort.slug}>
                            <span className="comparison__day-label" aria-hidden={position > 0 || undefined}>
                              {fmtDate(`${day}T12:00:00`, { weekday: 'short' })}
                              {' '}<span>{fmtDate(`${day}T12:00:00`, { day: 'numeric' })}</span>
                            </span>
                            <span className="sr-only">{column.resort.name}</span>
                            <DaySummary column={column} dayIdx={i} />
                          </span>
                        ))}
                      </button>
                    ))}
                  </div>
                )}
              </Section>

              <Section title="Conditions" detail={dayDetail}>
                <Cells columns={columns} height={320}>
                  {(column) => <DayConditions column={column} dayIdx={dayIdx} />}
                </Cells>
              </Section>

              <Section title="7-Day Snow" detail={`— ${band.toUpperCase()}`}>
                <Cells columns={columns} height={390}>
                  {({ days, snowfall, forecast }) => (
                    <>
                      <WeekTotal snowfall={snowfall} />
                      <DailyForecastChart daily={days} hourly={forecast?.hourly} attributionMode={mode} />
                    </>
                  )}
                </Cells>
              </Section>

              {(waiting || columns.some(({ snowHours }) => snowHours.length > 0)) && (
                <Section title="Hourly snow" detail={dayDetail}>
                  <Cells columns={columns} height={286}>
                    {({ snowHours, snowfall }) => snowHours.some(hasReading)
                      ? <HourlySnowChart hourly={snowHours} snowfallSum={snowfall[dayIdx] ?? undefined} />
                      : <NoHours />}
                  </Cells>
                </Section>
              )}

              <Section title="Hourly Detail" detail={dayDetail}>
                <Cells columns={columns} height={360}>
                  {({ dayHours }) => dayHours.some(hasReading)
                    ? <HourlyDetailChart hourly={dayHours} />
                    : <NoHours />}
                </Cells>
              </Section>

              <Section title="UV Index">
                <Cells columns={columns} height={302}>
                  {({ days }) => <UVIndexChart daily={days} />}
                </Cells>
              </Section>

              <Section title="Freezing Level" detail={dayDetail}>
                <Cells columns={columns} height={260}>
                  {({ dayHours, resort }) => dayHours.some(hasReading)
                    ? <FreezingLevelChart hourly={dayHours} resortElevation={resort.elevation[band]} />
                    : <NoHours />}
                </Cells>
              </Section>

              <Section title="Recent Snowfall" detail="at mid-mountain (past 14 days)">
                <Cells columns={columns}>
                  {({ data, pastDays, waiting: waitingForForecast }) => {
                    if (data?.recentDays.length) return <RecentSnowChart days={pastDays} />;
                    return waitingForForecast || data?.recentLoading
                      ? <div className="skeleton" style={{ height: 370 }} />
                      : <p className="resort-page__muted">No recent data available.</p>;
                  }}
                </Cells>
              </Section>

              <Section title="Resort facts">
                <Cells columns={columns}>
                  {({ resort }) => (
                    <Facts
                      rows={[
                        ['Location', `${resort.region}, ${resort.country}`],
                        ['Base', fmtElevation(resort.elevation.base, elev)],
                        ['Mid', fmtElevation(resort.elevation.mid, elev)],
                        ['Top', fmtElevation(resort.elevation.top, elev)],
                        ['Vertical', fmtElevation(resort.verticalDrop, elev)],
                        ['Lifts', resort.lifts],
                        ['Acres', resort.acres?.toLocaleString()],
                        ['Links', <ResortLinks resort={resort} />],
                      ]}
                    />
                  )}
                </Cells>
              </Section>
            </ComparisonProvider>
          </div>
        </div>
      </div>
    </div>
  );
}

interface SectionProps {
  id?: string;
  title: string;
  detail?: string;
  controls?: ReactNode;
  children: ReactNode;
}

function Section({ id, title, detail, controls, children }: SectionProps) {
  const heading = useId();
  return (
    <section id={id} aria-labelledby={heading}>
      <div className="comparison__heading">
        <h2 className="section-title" id={heading}>
          {title}{detail && <> <span>{detail}</span></>}
        </h2>
        {controls}
      </div>
      {children}
    </section>
  );
}

interface CellsProps {
  columns: ComparisonColumn[];
  /** Height to hold until the forecast arrives. Leave out for content that doesn't need one. */
  height?: number;
  children: (column: ComparisonColumn) => ReactNode;
}

/** One section's content for every resort, each in its own panel. */
function Cells({ columns, height, children }: CellsProps) {
  return (
    <div className="comparison__columns">
      {columns.map((column) => {
        let content = children(column);
        if (height !== undefined && !column.forecast) {
          content = column.waiting
            ? <div className="skeleton" style={{ height }} />
            : <p className="resort-page__muted">No forecast</p>;
        }
        return (
          <div key={column.resort.slug} role="group" aria-label={column.resort.name}>
            {content}
          </div>
        );
      })}
    </div>
  );
}

interface DayProps {
  column: ComparisonColumn;
  dayIdx: number;
}

/** The day's forecast with its snowfall, or null when this resort has none for that date. */
function readDay({ days, snowfall }: ComparisonColumn, dayIdx: number) {
  const day = days[dayIdx];
  const snow = snowfall[dayIdx];
  return day && hasReading(day) && snow != null ? { ...day, snowfall: snow } : null;
}

/** The chosen day under the resort's name, so it stays in view while scrolling. */
function Reading({ column, dayIdx }: DayProps) {
  const { temp, snow, elev } = useUnits();
  const day = readDay(column, dayIdx);
  if (column.waiting) return <span className="skeleton skeleton--text" />;
  if (!column.forecast) return <p className="comparison__reading">No forecast</p>;
  return (
    <p className="comparison__reading">
      <strong>{day ? fmtSnow(day.snowfall, snow) : '—'}</strong>
      {day && <span>{fmtTemp(day.temperatureMax, temp)} / {fmtTemp(day.temperatureMin, temp)}</span>}
      <span>{fmtElevation(column.forecast.elevation, elev)}</span>
    </p>
  );
}

function DaySummary({ column, dayIdx }: DayProps) {
  const { temp, snow } = useUnits();
  const day = readDay(column, dayIdx);
  if (column.waiting) return <span className="skeleton skeleton--text" />;
  if (!day) return <span className="comparison__no-day">—</span>;
  const weather = weatherDescription(day.weatherCode);
  return (
    <>
      <span className="day-card__icon" role="img" aria-label={weather.label} title={weather.label}>
        <WeatherIcon name={weather.icon} size={20} />
      </span>
      <span className="comparison__day-snow">{fmtSnow(day.snowfall, snow)}</span>
      <span className="comparison__day-temps">
        <span>{fmtTemp(day.temperatureMax, temp)}</span>{' '}
        <span>{fmtTemp(day.temperatureMin, temp)}</span>
      </span>
    </>
  );
}

function WeekTotal({ snowfall }: Pick<ComparisonColumn, 'snowfall'>) {
  const { snow } = useUnits();
  const known = snowfall.filter((cm): cm is number => cm !== null);
  const missing = snowfall.length - known.length;
  return (
    <p className="resort-page__week-total">
      {known.length > 0 ? fmtSnow(known.reduce((sum, cm) => sum + cm, 0), snow) : '—'}
      {' '}next {snowfall.length} days
      {missing > 0 && <span className="resort-page__muted"> ({missing} missing)</span>}
    </p>
  );
}

function DayConditions({ column, dayIdx }: DayProps) {
  const { temp, snow, elev } = useUnits();
  const imperial = snow === 'in';
  const day = readDay(column, dayIdx);
  const weather = day && weatherDescription(day.weatherCode);
  const hoursAt = (band: ElevationBand) =>
    column.data?.forecast?.[band].hourly.filter(({ time }) => day && time.startsWith(day.date)) ?? [];
  const freezing = averageFreezingLevel(hoursAt('mid'));
  const snowpack = deepestSnowpack([...hoursAt('base'), ...hoursAt('mid'), ...hoursAt('top')]);

  return (
    <Facts
      rows={[
        ['Weather', weather && (
          <span className="comparison__weather">
            <WeatherIcon name={weather.icon} size={20} /> {weather.label}
          </span>
        )],
        ['Temp', day && (
          <>
            <span className="conditions-summary__temp-high">{fmtTemp(day.temperatureMax, temp)}</span>
            {' / '}
            <span className="conditions-summary__temp-low">{fmtTemp(day.temperatureMin, temp)}</span>
          </>
        )],
        ['Snow', day && <strong>{fmtSnow(day.snowfall, snow)}</strong>],
        ['Rain', day && <span className="conditions-summary__rain">{fmtRain(day.rainSum, imperial)}</span>],
        ['Wind', day && (
          <>
            {fmtWind(day.windSpeedMax, imperial)}{' '}
            <span className="conditions-summary__gusts">gusts {fmtWind(day.windGustsMax, imperial)}</span>
          </>
        )],
        ['Precip %', day && `${day.precipitationProbabilityMax}%`],
        ['Freeze lvl', freezing === null ? null : `~${fmtElevation(freezing, elev)}`],
        ['Total Snow', snowpack === null ? null : fmtSnowDepth(snowpack, snow)],
      ]}
    />
  );
}

/** Labeled values in the same rows for every resort. A missing value shows as a dash. */
function Facts({ rows }: { rows: Array<[label: string, value: ReactNode]> }) {
  return (
    <dl className="comparison__facts">
      {rows.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value ?? '—'}</dd>
        </div>
      ))}
    </dl>
  );
}

function ResortLinks({ resort }: { resort: Resort }) {
  return (
    <>
      {resort.website && (
        <a href={resort.website} target="_blank" rel="noopener noreferrer">Website ↗</a>
      )}
      {resort.camsUrl && (
        <a href={resort.camsUrl} target="_blank" rel="noopener noreferrer">Mountain Cams ↗</a>
      )}
    </>
  );
}

function NoHours() {
  return <p className="resort-page__muted">No hourly forecast for this day.</p>;
}
