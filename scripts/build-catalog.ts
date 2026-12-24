import { RESORTS } from '../src/data/resorts';
import type { Resort } from '../src/types';
import { cmToIn, fmtTemp } from '../src/utils/weather';
import { FORECASTS_FILE, type StaticForecast } from './forecasts';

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

function forecastTable({ fetchedAt, days }: StaticForecast, midElevation: number) {
  const total = days.reduce((sum, day) => sum + day.snowfallCm, 0);
  return `<h2>Pow.fyi daily forecast</h2>
      <p>Mid-mountain (${midElevation} m), fetched ${escape(fetchedAt)}. Dates are local to the resort.
      Don’t rely on it if it was fetched more than a day ago.</p>
      <p>Total snowfall, ${escape(days[0]!.date)} to ${escape(days.at(-1)!.date)}: ${cmToIn(total).toFixed(1)} in (${total.toFixed(1)} cm)</p>
      <table>
      <tr><th>Date</th><th>Weather</th><th>Snowfall</th><th>Rain</th><th>Low</th><th>High</th><th>Max wind</th></tr>
      ${days.map(day => `<tr>${[
        day.date,
        day.weather,
        `${cmToIn(day.snowfallCm).toFixed(1)} in (${day.snowfallCm.toFixed(1)} cm)`,
        `${day.rainMm} mm`,
        `${fmtTemp(day.temperatureMinC)} (${fmtTemp(day.temperatureMinC, 'C')})`,
        `${fmtTemp(day.temperatureMaxC)} (${fmtTemp(day.temperatureMaxC, 'C')})`,
        `${Math.round(day.windSpeedMaxKmh)} km/h`,
      ].map(cell => `<td>${escape(cell)}</td>`).join('')}</tr>`).join('\n')}
      </table>`;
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
    const bands = ['base', 'mid', 'top'] as const;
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
      <p><a href="/resort/${slug}.json">Resort data (JSON)</a>
      ${website ? `<a href="${escape(website)}">Official resort website</a>` : ''}
      ${camsUrl ? `<a href="${escape(camsUrl)}">Mountain cameras</a>` : ''}</p>
      ${latest ? forecastTable(latest, elevation.mid) : ''}
      <h2>Live Open-Meteo forecasts (JSON)</h2>
      <p>14 past days and 7 forecast days in local time. Snow in cm, rain in mm, temperature in °C.
      These are model estimates, not observations or Pow.fyi’s blended forecast. Enable JavaScript for the live blend.</p>
      <ul>${bands.map(band =>
        `<li><a href="${escape(openMeteo[band])}">${band} (${elevation[band]} m)</a></li>`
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
