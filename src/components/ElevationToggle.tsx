import type { ElevationBand } from '@/types';
import { fmtElevation } from '@/utils/weather';
import { useUnits } from '@/context/UnitsContext';
import './ElevationToggle.css';

interface Props {
  value: ElevationBand;
  onChange: (band: ElevationBand) => void;
  /** Leave out when the choice applies to several resorts. */
  elevations?: { base: number; mid: number; top: number };
}

const BANDS: ElevationBand[] = ['base', 'mid', 'top'];

export function ElevationToggle({ value, onChange, elevations }: Props) {
  const { elev } = useUnits();
  return (
    <div className="elev-toggle" role="radiogroup" aria-label="Elevation band">
      {BANDS.map((b) => (
        <label
          key={b}
          className={`elev-toggle__btn ${value === b ? 'active' : ''}`}
        >
          <input
            type="radio"
            name="forecast-elevation"
            value={b}
            checked={value === b}
            aria-checked={value === b}
            onChange={() => onChange(b)}
          />
          <span className="elev-toggle__label">{b.charAt(0).toUpperCase() + b.slice(1)}</span>
          {elevations && <span className="elev-toggle__elev">{fmtElevation(elevations[b], elev)}</span>}
        </label>
      ))}
    </div>
  );
}
