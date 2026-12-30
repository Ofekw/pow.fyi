import { RESORTS } from '../src/data/resorts';
import type { ElevationBand, Resort } from '../src/types';
import { cmToIn, fmtTemp } from '../src/utils/weather';
import { FORECASTS_FILE, type StaticDay, type StaticForecast, type StaticPart } from './forecasts';

const origin = 'https://pow.fyi';
const escape = Bun.escapeHTML;

function forecast(resort: Resort, elevation: number) {
  const params = new URLSearchParams({
    latitude: String(resort.lat),
    longitude: String(resort.lon),
    elevation: String(elevation),
    timezone: 'auto',
    past_days: '14',
    forecast_days: '7',
    daily: 'snowfall_sum,rain_sum,temperature_2m_min,temperature_2m_max,wind_speed_10m_max,weather_code',
  });
  return `https://api.open-meteo.com/v1/forecast?${params}`;
}

const BANDS = ['base', 'mid', 'top'] as const;
const BAND_LABELS = { base: 'Base', mid: 'Mid-mountain', top: 'Top' };

const snow = (cm: number) => `${cmToIn(cm).toFixed(1)} in (${cm.toFixed(1)} cm)`;
const totalSnow = (days: StaticDay[]) => snow(days.reduce((sum, day) => sum + day.snowfallCm, 0));
const formatDate = (value: string, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', ...options }).format(new Date(value));
/** The full date stays in `datetime` for anything that parses the page. */
const time = (value: string, options: Intl.DateTimeFormatOptions) =>
  `<time datetime="${escape(value)}">${formatDate(value, options)}</time>`;
const shortDate = (date: string) => time(date, { weekday: 'short', month: 'short', day: 'numeric' });
const longDate = (date: string) => time(date, { dateStyle: 'medium' });
const dateRange = (days: StaticDay[]) => `${longDate(days[0]!.date)} to ${longDate(days.at(-1)!.date)}`;
const updated = (fetchedAt: string) =>
  `Updated ${time(fetchedAt, { dateStyle: 'medium', timeStyle: 'short' })} UTC`;
const row = (date: string, cells: string[]) =>
  `<tr><td>${shortDate(date)}</td>${cells.map(cell => `<td>${escape(cell)}</td>`).join('')}</tr>`;
/** Wide tables scroll inside this on a phone. It takes focus so the keyboard can scroll it. */
const table = (label: string, headings: string[], rows: string[]) =>
  `<div class="static-table" role="region" aria-label="${escape(label)}" tabindex="0"><table>
      <thead><tr>${headings.map(heading => `<th scope="col">${escape(heading)}</th>`).join('')}</tr></thead>
      <tbody>${rows.join('\n')}</tbody>
      </table></div>`;

function forecastTable(label: string, { days, fetchedAt }: StaticPart) {
  return `<h3>${label}</h3>
      <p>Total snowfall, ${dateRange(days)}: <strong>${totalSnow(days)}</strong></p>
      ${table(
        `${label} forecast`,
        ['Date', 'Weather', 'Snowfall', 'Rain', 'Low', 'High', 'Max wind'],
        days.map(day => row(day.date, [
          day.weather,
          snow(day.snowfallCm),
          `${day.rainMm} mm`,
          `${fmtTemp(day.temperatureMinC)} (${fmtTemp(day.temperatureMinC, 'C')})`,
          `${fmtTemp(day.temperatureMaxC)} (${fmtTemp(day.temperatureMaxC, 'C')})`,
          `${Math.round(day.windSpeedMaxKmh)} km/h`,
        ])),
      )}
      <p><small>${updated(fetchedAt)}</small></p>`;
}

function pastSnowTable(forecast: StaticForecast, bandLabel: (band: ElevationBand) => string) {
  const past = BANDS.flatMap(band => {
    const part = forecast.past?.[band];
    return part ? [{ label: bandLabel(band), ...part }] : [];
  });
  if (past.length === 0) return '';
  const dates = [...new Set(past.flatMap(({ days }) => days.map(({ date }) => date)))].sort();
  return `<h2>Past snowfall</h2>
      <p>Open-Meteo model estimates, not measured snowfall. The JSON also has weather, rain, temperature and wind for these days.</p>
      <ul>${past.map(({ label, days, fetchedAt }) =>
        `<li>${label}, ${dateRange(days)}: <strong>${totalSnow(days)}</strong> <small>${updated(fetchedAt)}</small></li>`
      ).join('\n')}</ul>
      ${table(
        'Past snowfall',
        ['Date', ...past.map(({ label }) => label)],
        dates.map(date => row(date, past.map(({ days }) => {
          const day = days.find(d => d.date === date);
          return day ? snow(day.snowfallCm) : 'No data';
        }))),
      )}`;
}

function savedForecast(forecast: StaticForecast, bandLabel: (band: ElevationBand) => string) {
  return `<h2>Pow.fyi daily forecast</h2>
      <p>Dates are local to the resort. Don’t rely on numbers updated more than a day ago.</p>
      ${BANDS.map(band => {
        const part = band === 'mid' ? forecast : forecast[band];
        return part ? forecastTable(bandLabel(band), part) : '';
      }).join('\n')}
      ${pastSnowTable(forecast, bandLabel)}`;
}

export function buildCatalog(
  template: string,
  resorts: Resort[],
  forecasts: Record<string, StaticForecast> = {},
) {
  const files = new Map<string, string>();
  const directory = resorts.map(({ slug, name, region, country }) => ({
    slug, name, region, country,
    url: `${origin}/resort/${slug}`,
    json: `${origin}/resort/${slug}.json`,
  }));
  const page = (content: string) => template.replace('<div id="root"></div>', () =>
    `<div id="root"><main class="static-catalog">${content}
      <p><a href="/resorts.json">Resort directory (JSON)</a> · <a href="/llms.txt">Agent guide</a></p>
    </main></div>`);

  files.set('resorts.json', JSON.stringify(directory, null, 2));
  files.set('index.html', page(`<h1>Pow.fyi ski resort snow forecasts</h1>
    <p>Select a resort for its elevation, official links and live Open-Meteo forecasts.</p>
    <ul>${directory.map(r =>
      `<li><a href="${r.url}">${escape(r.name)} — ${escape(r.region)}, ${escape(r.country)}</a></li>`
    ).join('\n')}</ul>`));
  files.set('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${[`${origin}/`, ...directory.map(r => r.url)].map(url => `<url><loc>${url}</loc></url>`).join('\n')}
</urlset>`);

  for (const resort of resorts) {
    const { slug, name, region, country, elevation, website, camsUrl } = resort;
    const latest = forecasts[slug];
    const bandLabel = (band: ElevationBand) => `${BAND_LABELS[band]} (${elevation[band]} m)`;
    const openMeteo = {
      base: forecast(resort, elevation.base),
      mid: forecast(resort, elevation.mid),
      top: forecast(resort, elevation.top),
    };
    files.set(`resort/${slug}.json`, JSON.stringify({
      ...resort, elevationUnit: 'm', verticalDropUnit: 'm', forecast: latest, openMeteo,
    }, null, 2));
    const title = escape(`${name} — ${region}, ${country}`);
    const html = page(`<a href="/">All resorts</a>
      <h1>${title}</h1>
      <p>Coordinates: ${resort.lat}, ${resort.lon}. Vertical drop: ${resort.verticalDrop} m.</p>
      <p class="static-links"><a href="/resort/${slug}.json">Resort data (JSON)</a>
      ${website ? `<a href="${escape(website)}">Official resort website</a>` : ''}
      ${camsUrl ? `<a href="${escape(camsUrl)}">Mountain cameras</a>` : ''}</p>
      ${latest ? savedForecast(latest, bandLabel) : ''}
      <h2>Live Open-Meteo forecasts (JSON)</h2>
      <p>14 past days and 7 forecast days in local time. Snow in cm, rain in mm, temperature in °C.
      These are model estimates, not observations or Pow.fyi’s blended forecast. Enable JavaScript for the live blend.</p>
      <ul>${BANDS.map(band =>
        `<li><a href="${escape(openMeteo[band])}">${bandLabel(band)}</a></li>`
      ).join('\n')}</ul>`);
    files.set(`resort/${slug}.html`, html.replace(/<title>.*?<\/title>/, () =>
      `<title>${title} snow forecast | Pow.fyi</title>`));
  }
  return files;
}

if (import.meta.main) {
  const template = await Bun.file('dist/index.html').text();
  const saved = Bun.file(FORECASTS_FILE);
  const forecasts = await saved.exists() ? await saved.json() : {};
  for (const [path, content] of buildCatalog(template, RESORTS, forecasts)) {
    await Bun.write(`dist/${path}`, content);
  }
}
