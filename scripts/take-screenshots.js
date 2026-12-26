/**
 * Screenshot generation script for PR CI
 * Takes screenshots of key pages in desktop and mobile viewports
 * Uses mocked API responses for consistent, deterministic screenshots
 */

import { chromium } from 'playwright';
import { resolve, dirname } from 'path';
import { mkdir, readFile } from 'fs/promises';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const SCREENSHOT_DIR = resolve(__dirname, '../screenshots');
const MOCKS_DIR = resolve(__dirname, 'mocks');
const BASE_URL = process.env.BASE_URL || 'http://localhost:4173';
const FAVORITES = ['crystal-mountain-wa', 'stevens-pass-wa', 'mt-baker-wa', 'summit-at-snoqualmie-wa'];

// Viewport configurations
const VIEWPORTS = {
  desktop: { width: 1920, height: 1080 },
  mobile: { width: 375, height: 667 },
};

const RESORT = '/resort/crystal-mountain-wa';
const ADDED = ['stevens-pass-wa', 'mt-baker-wa', 'summit-at-snoqualmie-wa', 'timberline-or'];
const MT_BAKER_WEATHER = /open-meteo\.com\/.*latitude=48\.862&/;

// Pages to screenshot: whole and in every viewport, unless an entry says otherwise.
// `act` runs once the page has loaded. `mtBaker` answers that resort's weather requests.
// A page captured while `loading` has no snow timeline yet.
const PAGES = [
  { name: 'home', path: '/', waitFor: '.fav-card:last-child .mini-timeline' },
  { name: 'crystal-mountain', path: RESORT, waitFor: '.recent-snow-chart canvas' },
  comparison('comparison', 5),

  // Choosing resorts to compare
  {
    name: 'compare-search',
    path: RESORT,
    waitFor: '.recent-snow-chart canvas',
    act: (page) => openSearch(page),
    fullPage: false,
  },
  comparison('compare-search-typed', 2, {
    viewports: ['desktop'],
    act: (page) => openSearch(page, 'ste'),
    fullPage: false,
  }),
  comparison('compare-search-empty', 2, {
    viewports: ['desktop'],
    act: (page) => openSearch(page, 'zermatt'),
    fullPage: false,
  }),
  comparison('compare-search-again', 3, {
    viewports: ['desktop'],
    act: (page) => openSearch(page),
    fullPage: false,
  }),

  // Comparing them
  comparison('comparison-2', 2, { viewports: ['desktop'] }),
  comparison('comparison-3', 3, { viewports: ['desktop'] }),
  comparison('comparison-4', 4, { viewports: ['desktop'] }),
  comparison('comparison-choices', 3, { viewports: ['desktop'], act: changeEveryChoice }),
  comparison('comparison-hover', 5, { viewports: ['desktop'], act: hoverGraph, fullPage: false }),
  comparison('comparison-zoom', 5, { viewports: ['desktop'], act: zoomGraph, fullPage: false }),
  comparison('comparison-swiped', 5, { viewports: ['mobile'], act: swipeToNextResort, fullPage: false }),
  comparison('comparison-sideways', 5, { viewports: ['mobile'], act: turnPhone, fullPage: false }),

  // Weather that is late, fails to load or lacks its last two days
  comparison('comparison-loading', 3, { viewports: ['desktop'], act: reloadWithoutWeather, loading: true }),
  comparison('comparison-adding', 2, { viewports: ['desktop'], mtBaker: () => {}, act: addMtBaker }),
  comparison('comparison-failed', 4, {
    viewports: ['desktop'],
    mtBaker: (route) => route.fulfill({ status: 400 }),
  }),
  comparison('comparison-missing', 4, {
    viewports: ['desktop'],
    mtBaker: shortForecast,
    act: (page) => page.locator('.comparison__day').last().click(),
  }),
];

function comparison(name, resorts, options) {
  return {
    name,
    path: `${RESORT}?compare=${ADDED.slice(0, resorts - 1).join(',')}`,
    waitFor: '.comparison__columns > :last-child .recent-snow-chart canvas',
    ...options,
  };
}

async function openSearch(page, text = '') {
  await page.getByRole('button', { name: /^(Compare|Add resort)$/ }).click();
  await page.getByRole('combobox', { name: 'Search resorts to compare' }).fill(text);
}

async function reloadWithoutWeather(page) {
  await page.route(/open-meteo\.com/, () => {});
  await page.reload();
}

async function addMtBaker(page) {
  await openSearch(page);
  await page.getByRole('option', { name: 'Mt. Baker' }).click();
}

async function changeEveryChoice(page) {
  await page.getByRole('button', { name: 'Switch to metric units' }).click();
  await page.getByRole('radio', { name: 'Ski day' }).check();
  await page.getByRole('radio', { name: 'Top' }).check();
  await page.locator('.comparison__day').nth(3).click();
}

/** Scroll to a graph. Returns where the first resort's is on the screen. */
async function showGraph(page, title) {
  const section = page.locator('.comparison__sheet > section')
    .filter({ has: page.getByRole('heading', { name: title }) });
  await section.evaluate((element) => element.scrollIntoView());
  return section.locator('canvas').first().boundingBox();
}

async function hoverGraph(page) {
  const { x, y, width, height } = await showGraph(page, 'Hourly Detail');
  await page.mouse.move(x + width / 2, y + height / 3);
}

async function zoomGraph(page) {
  const { x, y, width, height } = await showGraph(page, 'Hourly Detail');
  await page.mouse.click(x + 40, y + height - 72); // "Snow" in the legend
  await page.mouse.move(x + width / 2, y + height / 3);
  for (let i = 0; i < 8; i++) await page.mouse.wheel(0, -300);
  await page.mouse.move(0, 0);
}

async function swipeToNextResort(page) {
  await showGraph(page, '7-Day Snow');
  await page.locator('.comparison__scroller').evaluate((panels) => {
    panels.scrollLeft = panels.querySelector('.comparison__columns > *').offsetWidth;
  });
}

async function turnPhone(page) {
  await page.setViewportSize({ width: 667, height: 375 });
  await showGraph(page, '7-Day Snow');
}

// Load mock data
async function loadMockData() {
  const mockFile = resolve(MOCKS_DIR, 'crystal-mountain-forecast.json');
  const content = await readFile(mockFile, 'utf-8');
  return JSON.parse(content);
}

// The fixture belongs to Crystal Mountain, which gets it as it is. Other resorts get their own
// snowfall, temperatures and wind, so graphs that should share a scale look wrong when they don't.
const FIXTURE_LOCATION = { latitude: 46.9282, longitude: -121.5045 };

function localWeather(searchParams) {
  const distance = Math.round(50 * (
    Math.abs(Number(searchParams.get('latitude')) - FIXTURE_LOCATION.latitude)
    + Math.abs(Number(searchParams.get('longitude')) - FIXTURE_LOCATION.longitude)
  ));
  return {
    daysAhead: distance % 7,
    snow: [1, 0.3, 2.2, 0.6, 1.5][distance % 5],
    wind: [1, 1.7, 0.6][distance % 3],
    warmth: [0, -7, 1, -3][distance % 4],
  };
}

// Repeat the fixture week across the requested history and forecast windows.
// The browser clock and all three model responses share the same "today".
function forecastWindow(sample, url) {
  const { searchParams } = new URL(url);
  const past = Number(searchParams.get('past_days'));
  const days = past + Number(searchParams.get('forecast_days'));
  const today = Date.parse(sample.daily.time[0]);
  const elevation = Number(searchParams.get('elevation'));
  const temperatureOffset = (sample.elevation - elevation) * 0.0065;
  const local = localWeather(searchParams);

  function rows(fields, perDay) {
    return Object.fromEntries(Object.entries(fields).map(([key, values]) => {
      const rows = Array.from({ length: days * perDay }, (_, i) => {
        const offset = i - past * perDay;
        if (key === 'time') {
          const time = new Date(today + offset * 86400000 / perDay);
          return time.toISOString().slice(0, perDay === 1 ? 10 : 16);
        }
        const source = offset + local.daysAhead * perDay;
        const value = values[(source % values.length + values.length) % values.length];
        if (/^(precipitation|snowfall|rain)(_sum)?$/.test(key)) {
          // Use a drier history so the two weekly totals are distinguishable.
          return value * local.snow * (offset < 0 ? 0.6 : 1);
        }
        if (key.startsWith('wind_') && !key.includes('direction')) return value * local.wind;
        if (key === 'freezing_level_height') return value + local.warmth * 150;
        return key.includes('temperature') ? value + temperatureOffset + local.warmth : value;
      });
      return [key, rows];
    }));
  }

  const hourly = rows(sample.hourly, 24);
  hourly.is_day = hourly.time.map(time => Number(time.slice(11, 13) >= '07' && time.slice(11, 13) < '17'));
  const current = {
    time: `${sample.daily.time[0]}T07:30`,
    weather_code: sample.hourly.weather_code[7],
    is_day: 1,
  };
  return { ...sample, elevation, current, daily: rows(sample.daily, 1), hourly };
}

/** A forecast without its last two days. */
async function shortForecast(route) {
  const forecast = forecastWindow(await loadMockData(), route.request().url());
  for (const values of Object.values(forecast.daily)) values.splice(-2);
  for (const values of Object.values(forecast.hourly)) values.splice(-2 * 24);
  await route.fulfill({ json: forecast });
}

export async function createForecastPage(browser, viewport) {
  const sample = await loadMockData();
  const page = await browser.newPage({ viewport, timezoneId: sample.timezone, serviceWorkers: 'block' });
  await page.clock.install({ time: new Date(`${sample.daily.time[0]}T15:30:00Z`) });
  await page.addInitScript((slugs) => {
    if (localStorage.getItem('pow_favorites') === null) {
      const favorites = slugs.map((slug) => ({ slug, addedAt: new Date().toISOString() }));
      localStorage.setItem('pow_favorites', JSON.stringify(favorites));
    }
  }, FAVORITES);
  await page.route('**/*open-meteo.com/**', (route) =>
    route.fulfill({ json: forecastWindow(sample, route.request().url()) }));
  await page.route('https://api.weather.gov/**', (route) => {
    const properties = route.request().url().includes('/points/')
      ? { gridId: 'SEW', gridX: 1, gridY: 1 }
      : { snowfallAmount: { uom: 'wmoUnit:mm', values: [] } };
    return route.fulfill({ json: { properties } });
  });
  return page;
}

async function takeScreenshots() {
  console.log('Starting screenshot generation...');
  console.log(`Base URL: ${BASE_URL}`);
  console.log(`Screenshot directory: ${SCREENSHOT_DIR}`);
  console.log('Using mocked API responses for deterministic screenshots');

  // Ensure screenshot directory exists
  await mkdir(SCREENSHOT_DIR, { recursive: true });

  const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL });

  try {
    for (const viewport of Object.keys(VIEWPORTS)) {
      console.log(`\nTaking ${viewport} screenshots...`);

      for (const pageConfig of PAGES) {
        if (pageConfig.viewports && !pageConfig.viewports.includes(viewport)) continue;
        const url = `${BASE_URL}${pageConfig.path}`;
        console.log(`  📸 ${pageConfig.name} (${viewport}): ${url}`);
        
        // A new page each time, so one screenshot's units and other choices don't affect the next.
        const page = await createForecastPage(browser, VIEWPORTS[viewport]);
        try {
          // Capture finished graphs, not ones partway through an animation.
          await page.emulateMedia({ reducedMotion: 'reduce' });
          if (pageConfig.mtBaker) await page.route(MT_BAKER_WEATHER, pageConfig.mtBaker);

          // Navigate to page
          await page.goto(url, { waitUntil: 'networkidle' });
          
          // Wait for main content to be visible
          await page.waitForSelector(pageConfig.waitFor, { timeout: 10000 });
          
          await page.evaluate(() => document.fonts.ready);
          await page.waitForTimeout(500);

          const fullPage = pageConfig.fullPage ?? true;
          if (pageConfig.act) {
            await pageConfig.act(page);
            // The pinned bar would cover the middle of a page that has been scrolled.
            if (fullPage) await page.evaluate(() => window.scrollTo(0, 0));
            await page.waitForTimeout(500);
          }

          // DOM unit tests cannot detect a legend or total squeezing the day columns to zero.
          const columns = page.locator('.mini-timeline__col, .snow-timeline__bar-col, .snow-timeline__today');
          await columns.evaluateAll((days, loading) => {
            if (!days.length && !loading) throw new Error('Missing snow timeline');
            for (const day of days) {
              if (!day.clientWidth || day.scrollWidth > day.clientWidth + 1) {
                throw new Error(`Snow timeline column does not fit: ${day.innerText}`);
              }
            }
          }, pageConfig.loading);
          
          // Take screenshot
          const filename = `${pageConfig.name}-${viewport}.png`;
          const filepath = resolve(SCREENSHOT_DIR, filename);
          await page.screenshot({ path: filepath, fullPage });
          
          console.log(`     ✓ Saved to ${filename}`);
        } catch (error) {
          console.error(`     ✗ Failed: ${error.message}`);
          throw error;
        }
        await page.close();
      }
    }
  } finally {
    await browser.close();
  }
  
  console.log('\n✓ All screenshots generated successfully!');
}

if (import.meta.main) {
  takeScreenshots().catch((error) => {
    console.error('Screenshot generation failed:', error);
    process.exit(1);
  });
}
