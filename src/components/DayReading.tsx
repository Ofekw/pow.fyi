import { ChevronDown } from 'lucide-react';
import { useSnowAttribution } from '@/context/SnowAttributionContext';
import { useTimezone } from '@/context/TimezoneContext';
import { useUnits } from '@/context/UnitsContext';
import type { DailyMetrics, ElevationBand, HourlyMetrics } from '@/types';
import { cmToIn, fmtElevation, fmtTemp, weatherDescription } from '@/utils/weather';
import { WeatherIcon } from './icons';
import { splitSnowAttributionPeriods } from './snowTimelinePeriods';
import './DayReading.css';

interface Props {
  day: DailyMetrics;
  hourly: HourlyMetrics[];
  snowfall: number;
  band: ElevationBand;
  elevation: number;
}

export function DayReading({ day, hourly, snowfall, band, elevation }: Props) {
  const { temp, snow, elev } = useUnits();
  const { fmtDate } = useTimezone();
  const { mode } = useSnowAttribution();
  const date = fmtDate(`${day.date}T12:00:00`, { weekday: 'short', month: 'short', day: 'numeric' });
  const weather = weatherDescription(day.weatherCode);
  const periods = hourly.length ? splitSnowAttributionPeriods(day.date, hourly, mode) : [];
  const amount = (cm: number) => `${(snow === 'in' ? cmToIn(cm) : cm).toFixed(1)} ${snow}`;

  return (
    <aside className="day-reading" aria-label="Selected forecast" aria-live="polite" aria-atomic="true">
      <div className="container day-reading__inner">
        <a className="day-reading__date" href="#forecast-days" title="Choose day and elevation">
          <span>{date} <ChevronDown size={15} /></span>
          <span className="day-reading__band">{band} · {fmtElevation(elevation, elev)}</span>
        </a>
        <dl className="day-reading__amounts">
          <div className="day-reading__total">
            <dt>Snow</dt>
            <dd>{amount(snowfall)}</dd>
          </div>
          {periods.map((period) => (
            <div key={period.key} title={period.tooltip}>
              <dt>
                <span className={`day-reading__key day-reading__key--${period.colorClass}`} />
                {period.label}
              </dt>
              <dd>{amount(period.snowfall)}</dd>
            </div>
          ))}
          {!periods.length && <div><dt>Timing</dt><dd>Unavailable</dd></div>}
        </dl>
        <div className="day-reading__weather">
          <WeatherIcon name={weather.icon} size={26} />
          <div>
            <span className="day-reading__description">{weather.label}</span>
            <p>
              <span>H </span>{fmtTemp(day.temperatureMax, temp)}
              <span> L </span>{fmtTemp(day.temperatureMin, temp)}
            </p>
          </div>
        </div>
      </div>
    </aside>
  );
}
