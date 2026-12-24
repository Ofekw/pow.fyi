import { useEffect, useId, useRef, useState } from 'react';
import { Pause, Play } from 'lucide-react';
import { useTimezone } from '@/context/TimezoneContext';
import alpenglow from '@/resources/images/alpenglow.svg';
import ridges from '@/resources/images/resort-ridges.svg';
import type { BandForecast, Resort } from '@/types';
import { getResortSky, type SkyCondition } from '@/utils/resortSky';
import './ResortSky.css';

const labels: Record<SkyCondition, string> = {
  clear: 'Clear', partly: 'Partly cloudy', overcast: 'Overcast', fog: 'Fog',
  snow: 'Snow', rain: 'Rain', mixed: 'Rain & snow', storm: 'Storm',
};

const landmarks: Record<string, 'peak-to-peak' | 'gondola' | 'ski-jump' | null> = {
  'whistler-blackcomb-bc': 'peak-to-peak',
  'crystal-mountain-wa': 'gondola',
  'jackson-hole-wy': 'gondola',
  'snowbird-ut': 'gondola',
  'grouse-mountain-bc': 'gondola',
  'winsport-calgary-ab': 'ski-jump',
  'sundog-nwt': null,
};

function Precipitation({ condition }: { condition: SkyCondition }) {
  const id = useId();
  const snow = condition === 'snow' || condition === 'mixed';
  const rain = condition === 'rain' || condition === 'storm' || condition === 'mixed';
  if (!snow && !rain) return null;

  return (
    <>
      {snow && (
        <g fill="#f5fbff">
          <defs>
            <pattern id={`${id}-snow`} width="212" height="160" patternUnits="userSpaceOnUse">
              <circle cx="15" cy="27" r="2" /><circle cx="58" cy="9" r="3.1" />
              <circle cx="85" cy="72" r="1.8" /><circle cx="37" cy="115" r="3.6" />
              <circle cx="172" cy="40" r="2.6" /><circle cx="122" cy="22" r="1.8" />
              <circle cx="157" cy="136" r="2.2" /><circle cx="194" cy="97" r="2" />
              <circle cx="118" cy="103" r="3.4" /><circle cx="69" cy="149" r="1.6" />
            </pattern>
          </defs>
          <g transform="rotate(11 850 200)">
            <rect className="sky__flakes" x="-80" y="-340" width="1560" height="960" fill={`url(#${id}-snow)`} />
          </g>
          <g transform="rotate(19 850 200) translate(130 0) scale(.72)" opacity=".6">
            <rect className="sky__flakes sky__flakes--far" x="-350" y="-600" width="2450" height="1600" fill={`url(#${id}-snow)`} />
          </g>
        </g>
      )}
      {rain && (
        <g transform="rotate(21 850 200)">
          <defs>
            <pattern id={`${id}-rain`} width="144" height="160" patternUnits="userSpaceOnUse">
              <path d="M9 12v22m37 41v15m26-48v27m28 57v18m29-109v12M22 128v16m39-35v9m47-110v15m12 60v16" stroke="#dcf1ff" strokeWidth="2.6" strokeLinecap="round" />
            </pattern>
          </defs>
          <rect className="sky__rain" x="-120" y="-480" width="1660" height="1240" fill={`url(#${id}-rain)`} />
        </g>
      )}
    </>
  );
}

function SkyArtwork({ resort, condition, isDay }: {
  resort?: Resort; condition?: SkyCondition; isDay?: boolean;
}) {
  const openSky = condition === 'clear' || condition === 'partly';
  const landmark = resort && landmarks[resort.slug];
  return (
    <svg className="sky__art" viewBox="0 0 1400 400" fill="none" aria-hidden="true">
      {openSky && (
        <g className="sky__light">
          {isDay ? (
            <g className="sky__orb">
              <circle className="sky__halo" cx="620" cy="150" r="85" fill="#fff6d3" opacity=".2" />
              <circle cx="620" cy="150" r="61" fill="#fff6cf" />
            </g>
          ) : (
            <>
              <use href={`${alpenglow}#stars`} />
              <g className="sky__stars" fill="#e5f4ff">
                <path d="m750 113 3 10 10 3-10 3-3 10-3-10-10-3 10-3zm206 25 2 7 7 2-7 2-2 7-2-7-7-2 7-2zm-312-67 2 6 6 2-6 2-2 6-2-6-6-2 6-2z" />
                <circle cx="805" cy="163" r="2.5" /><circle cx="922" cy="94" r="3" />
                <circle cx="1000" cy="114" r="2" /><circle cx="770" cy="90" r="2.5" />
              </g>
              <path className="sky__orb" d="M635 88a55 55 0 1 0 40 79 51 51 0 0 1-40-79Z" fill="#effaff" />
            </>
          )}
        </g>
      )}
      {condition && condition !== 'clear' && (
        <g className="sky__clouds">
          {!openSky && (
            <path fill="var(--cloud-shadow)" d="M0 0h1500v98l-212-8-94 22-207-2-78 26-198-16-76 18-203-46L0 102Z" />
          )}
          <path fill="var(--cloud-light)" d="m349 155 134-9q47-38 102-14 40-29 97-16l52 17 89 9-133 4-69 12zm330 47 70-8q35-24 78-18l61 15 80 4-65 7zm254-68 34-10q49-31 96-14l108-7 164 18-161 6-99 13z" />
          <path fill="var(--cloud-shadow)" d="m487 158 80-7 40-14 91-3 55 10-92 4-50 13zm291 45 48-14 49 3 72 11zm201-67 51-14 65 4 96-6-60 15-55 6z" />
        </g>
      )}
      {condition === 'storm' && <path className="sky__orb" d="m642 96-47 52 25-4-40 61 72-79-29 7 34-37Z" fill="#ffe5ae" />}
      <g className="sky__scenery">
        <use href={`${alpenglow}#horizon`} />
        <use href={resort ? `${ridges}#${resort.slug}` : `${alpenglow}#peaks`} />
        {condition === 'fog' && (
          <g className="sky__mist" fill="var(--cloud-light)">
            <path d="M260 192q227-38 418 3t413-4q158-23 379 1v125H260Z" opacity=".75" />
            <path d="m357 162 280-17 182 22-205 10zm302 65 158-18 196 12 229 4-263 25zm229-67 164-17 234 17-182 16z" />
          </g>
        )}
        <use href={`${alpenglow}#foothills`} y="45" />
        {landmark !== null && <use href={`${alpenglow}#${landmark ?? 'chairs'}`} y="22" />}
        <use href={`${alpenglow}#pines`} y="28" />
      </g>
      {condition && <Precipitation condition={condition} />}
    </svg>
  );
}

export function ResortSky({ resort, forecast }: { resort?: Resort; forecast?: BandForecast }) {
  const { tz } = useTimezone();
  const scene = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(true);
  const [paused, setPaused] = useState(false);
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    let inView = true;
    const update = () => setVisible(inView && !document.hidden);
    const observer = typeof IntersectionObserver !== 'undefined' && new IntersectionObserver(([entry]) => {
      inView = !!entry?.isIntersecting;
      update();
    });
    if (observer && scene.current) observer.observe(scene.current);
    document.addEventListener('visibilitychange', update);
    update();
    return () => {
      if (observer) observer.disconnect();
      document.removeEventListener('visibilitychange', update);
    };
  }, []);

  useEffect(() => {
    if (!visible || !forecast) return;
    const update = () => setNow(new Date());
    update();
    const clock = window.setInterval(update, 60_000);
    return () => window.clearInterval(clock);
  }, [visible, forecast]);

  const sky = forecast && getResortSky(forecast, tz, now);
  const light = sky && (sky.isDay ? 'day' : 'night');
  const band = forecast?.band === 'mid' ? 'mid-mountain' : forecast?.band;
  const action = paused ? 'Play weather animation' : 'Pause weather animation';

  return (
    <>
      <div ref={scene} className="sky" data-weather={sky?.condition} data-light={light} data-paused={paused || !visible}>
        <SkyArtwork resort={resort} condition={sky?.condition} isDay={sky?.isDay} />
      </div>
      {sky && (
        <span className="sky-now">
          <span role="img" aria-label={`Now at ${band}: ${labels[sky.condition]}, ${light}`} title={`Current model estimate at ${band}`}>
            Now: {labels[sky.condition]}
          </span>
          <button type="button" aria-label={action} title={action} onClick={() => setPaused(!paused)}>
            {paused ? <Play size={14} fill="currentColor" /> : <Pause size={14} fill="currentColor" />}
          </button>
        </span>
      )}
    </>
  );
}
