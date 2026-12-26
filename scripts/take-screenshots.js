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

// Pages to screenshot
const PAGES = [
  { name: 'home', path: '/', waitFor: '.fav-card:last-child .mini-timeline' },
  { name: 'crystal-mountain', path: '/resort/crystal-mountain-wa', waitFor: '.recent-snow-chart canvas' },
  {
    name: 'comparison',
    path: '/resort/crystal-mountain-wa?compare=stevens-pass-wa,mt-baker-wa,summit-at-snoqualmie-wa,timberline-or',
    waitFor: '.comparison__columns > :last-child .recent-snow-chart canvas',
  },
];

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
      const page = await createForecastPage(browser, VIEWPORTS[viewport]);

      for (const pageConfig of PAGES) {
        const url = `${BASE_URL}${pageConfig.path}`;
        console.log(`  📸 ${pageConfig.name} (${viewport}): ${url}`);
        
        try {
          // Navigate to page
          await page.goto(url, { waitUntil: 'networkidle' });
          
          // Wait for main content to be visible
          await page.waitForSelector(pageConfig.waitFor, { timeout: 10000 });
          
          await page.evaluate(() => document.fonts.ready);
          await page.waitForTimeout(500);

          // DOM unit tests cannot detect a legend or total squeezing the day columns to zero.
          const columns = page.locator('.mini-timeline__col, .snow-timeline__bar-col, .snow-timeline__today');
          await columns.evaluateAll((days) => {
            if (!days.length) throw new Error('Missing snow timeline');
            for (const day of days) {
              if (!day.clientWidth || day.scrollWidth > day.clientWidth + 1) {
                throw new Error(`Snow timeline column does not fit: ${day.innerText}`);
              }
            }
          });
          
          // Take screenshot
          const filename = `${pageConfig.name}-${viewport}.png`;
          const filepath = resolve(SCREENSHOT_DIR, filename);
          await page.screenshot({ path: filepath, fullPage: true });
          
          console.log(`     ✓ Saved to ${filename}`);
        } catch (error) {
          console.error(`     ✗ Failed: ${error.message}`);
          throw error;
        }
      }
      
      await page.close();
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
