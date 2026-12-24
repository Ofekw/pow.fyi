import { useEffect, useId, useRef, useState } from 'react';
import { Info } from 'lucide-react';
import { useSnowAttribution } from '@/context/SnowAttributionContext';
import './SnowWindowToggle.css';

const WINDOWS = [
  {
    value: 'calendar',
    label: 'Calendar day',
    periods: ['Morning: 12 am–8 am', 'Day: 8 am–6 pm', 'Night: 6 pm–12 am'],
  },
  {
    value: 'ski',
    label: 'Ski day',
    periods: ['Overnight: 6 pm previous day–8 am today', 'Daytime: 8 am–6 pm today'],
  },
] as const;

const MINI_CALENDAR = {
  ...WINDOWS[0],
  periods: ['AM: 6 am–12 pm', 'PM: 12 pm–6 pm', 'Night: 6 pm–6 am the next day'],
};

export function SnowWindowToggle({ mini = false }: { mini?: boolean }) {
  const options = mini ? [MINI_CALENDAR, WINDOWS[1]] : WINDOWS;
  const ranges = options.map(({ label, periods }) => [label, ...periods].join('\n')).join('\n\n');
  const { mode, setMode } = useSnowAttribution();
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const id = useId();

  useEffect(() => {
    if (!open) return;
    panel.current?.focus();
    function closeOutside(event: MouseEvent) {
      if (event.target instanceof Node && !panel.current?.contains(event.target)
        && !trigger.current?.contains(event.target)) setOpen(false);
    }
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key !== 'Escape') return;
      setOpen(false);
      trigger.current?.focus();
    }
    document.addEventListener('mousedown', closeOutside);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('mousedown', closeOutside);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [open]);

  return (
    <div className="snow-window">
      <fieldset className="snow-window__options">
        <legend className="sr-only">Daily snow attribution</legend>
        {options.map(({ value, label }) => (
          <label key={value}>
            <input
              type="radio"
              name={`snow-attribution-${id}`}
              value={value}
              checked={mode === value}
              onChange={() => setMode(value)}
            />
            <span>{label}</span>
          </label>
        ))}
      </fieldset>
      <button
        className="snow-window__info"
        type="button"
        ref={trigger}
        aria-label="Snow attribution time ranges"
        aria-expanded={open}
        aria-controls={id}
        title={ranges}
        onClick={() => setOpen(!open)}
      >
        <Info size={16} />
      </button>
      {open && (
        <div
          className="snow-window__panel"
          id={id}
          ref={panel}
          role="dialog"
          tabIndex={-1}
          aria-label="Snow attribution time ranges"
          onBlur={(event) => {
            if (event.relatedTarget !== trigger.current) setOpen(false);
          }}
        >
          {options.map(({ value, label, periods }) => (
            <section key={value}>
              <h3>{label}</h3>
              <ul>{periods.map((period) => <li key={period}>{period}</li>)}</ul>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
