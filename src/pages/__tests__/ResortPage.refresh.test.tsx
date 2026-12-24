import { describe, it, expect, beforeEach, afterAll, mock, spyOn } from 'bun:test';
import { act, screen, waitFor, render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { Link, Routes, Route, MemoryRouter } from 'react-router-dom';
import { UnitsProvider } from '@/context/UnitsContext';
import { TimezoneProvider, useTimezone } from '@/context/TimezoneContext';
import { SnowAttributionProvider } from '@/context/SnowAttributionContext';
import { ShareProvider } from '@/context/ShareContext';
import { getResortBySlug } from '@/data/resorts';
import * as dateKey from '@/utils/dateKey';
import type { BandForecast, DailyMetrics, ResortForecast } from '@/types';

const DAY_MS = 24 * 60 * 60 * 1000;
const calls: string[] = [];
let today = '2026-12-21';
// First day of the loaded forecast; it can lag behind today while a refresh is pending.
let forecastStart = today;

function addDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

function makeDay(date: string): DailyMetrics {
  return {
    date,
    weatherCode: 73,
    temperatureMax: -2,
    temperatureMin: -10,
    apparentTemperatureMax: -5,
    apparentTemperatureMin: -15,
    uvIndexMax: 3,
    precipitationSum: 5,
    rainSum: 0,
    snowfallSum: 5,
    precipitationProbabilityMax: 80,
    windSpeedMax: 20,
    windGustsMax: 40,
  };
}

function makeBand(band: BandForecast['band'], firstDay: string, days: number): BandForecast {
  return {
    band,
    elevation: 3050,
    hourly: [],
    daily: Array.from({ length: days }, (_, i) => makeDay(addDays(firstDay, i))),
  };
}

const fetchForecastMock = mock<(...args: unknown[]) => Promise<BandForecast>>(() => {
  calls.push('recent');
  return Promise.resolve(makeBand('mid', addDays(today, -14), 15));
});
const refetchMock = mock(() => { calls.push('forecast'); });

spyOn(dateKey, 'todayIsoInTimezone').mockImplementation(() => today);
mock.module('@/data/openmeteo', () => ({
  fetchForecast: fetchForecastMock,
  fetchHistorical: mock(() => Promise.resolve([])),
}));
function makeForecast(firstDay: string): ResortForecast {
  return {
    resort: getResortBySlug('crystal-mountain-wa')!,
    fetchedAt: `${firstDay}T15:00:00.000Z`,
    base: makeBand('base', firstDay, 7),
    mid: makeBand('mid', firstDay, 7),
    top: makeBand('top', firstDay, 7),
  };
}

// Keep one object per day: the page's effects depend on a stable reference.
const forecasts: Record<string, ReturnType<typeof makeForecast>> = {
  '2026-12-21': makeForecast('2026-12-21'),
  '2026-12-23': makeForecast('2026-12-23'),
};

mock.module('@/hooks/useWeather', () => ({
  useForecast: () => ({
    forecast: forecasts[forecastStart],
    loading: false,
    error: null,
    refetch: refetchMock,
  }),
}));

mock.module('@/components/charts/RecentSnowChart', () => ({
  RecentSnowChart: ({ days }: { days: DailyMetrics[] }) => (
    <div data-testid="last-recent-day">{days[days.length - 1]?.date}</div>
  ),
}));
mock.module('@/components/charts/DailyForecastChart', () => ({ DailyForecastChart: () => <div /> }));
mock.module('@/components/charts/HourlyDetailChart', () => ({ HourlyDetailChart: () => <div /> }));
mock.module('@/components/charts/HourlySnowChart', () => ({ HourlySnowChart: () => <div /> }));
mock.module('@/components/charts/FreezingLevelChart', () => ({ FreezingLevelChart: () => <div /> }));
mock.module('@/components/charts/UVIndexChart', () => ({ UVIndexChart: () => <div /> }));

const { ResortPage } = await import('@/pages/ResortPage');

function ChangeTimezone() {
  const { setTz } = useTimezone();
  return <button onClick={() => setTz('America/Denver')}>Change timezone</button>;
}

describe('ResortPage refresh', () => {
  beforeEach(() => {
    localStorage.clear();
    today = '2026-12-21';
    forecastStart = '2026-12-21';
    calls.length = 0;
  });

  afterAll(() => {
    mock.restore();
  });

  function renderPage(controls?: ReactNode) {
    return render(
      <UnitsProvider>
        <TimezoneProvider>
          <ShareProvider>
            <SnowAttributionProvider>
              <MemoryRouter initialEntries={['/resort/crystal-mountain-wa']}>
                {controls}
                <Routes>
                  <Route path="/resort/:slug" element={<ResortPage />} />
                </Routes>
              </MemoryRouter>
            </SnowAttributionProvider>
          </ShareProvider>
        </TimezoneProvider>
      </UnitsProvider>,
    );
  }

  function pastLabels(container: HTMLElement) {
    return Array.from(
      container.querySelectorAll('.snow-timeline__section--past .snow-timeline__bar-label'),
    ).map((label) => label.textContent);
  }

  // Opens the page on Monday and presses Refresh on Wednesday.
  async function openMondayRefreshWednesday() {
    const { container } = renderPage();
    await waitFor(() => {
      expect(screen.getByTestId('last-recent-day')).toHaveTextContent('2026-12-20');
    });

    today = '2026-12-23';
    calls.length = 0;
    await act(async () => {
      await userEvent.click(screen.getByText('Refresh'));
    });
    await waitFor(() => {
      expect(screen.getByTestId('last-recent-day')).toHaveTextContent('2026-12-22');
    });
    return container;
  }

  it('reloads recent days along with the forecast', async () => {
    refetchMock.mockImplementationOnce(() => {
      calls.push('forecast');
      forecastStart = today;
    });

    const container = await openMondayRefreshWednesday();

    expect(calls).toEqual(['forecast', 'recent']);
    // The last argument asks for current data rather than a cached copy.
    expect(fetchForecastMock.mock.lastCall?.at(-1)).toBe(true);
    expect(pastLabels(container)).toEqual(['Wed', 'Thu', 'Fri', 'Sat', 'Sun', 'Mon', 'Tue']);
    expect(container.querySelector('.snow-timeline [title*="No data"]')).toBeNull();
  });

  it('keeps the timeline and recent snowfall chart when a refresh fails', async () => {
    const { container } = renderPage();
    expect(await screen.findByTestId('last-recent-day')).toHaveTextContent('2026-12-20');
    const labels = pastLabels(container);
    expect(labels).toHaveLength(7);

    const refresh = Promise.withResolvers<BandForecast>();
    fetchForecastMock.mockReturnValueOnce(refresh.promise);
    await userEvent.click(screen.getByText('Refresh'));
    expect(screen.getByText('Loading history…')).toBeInTheDocument();
    expect(pastLabels(container)).toEqual(labels);
    await act(async () => { refresh.reject(new Error('Open-Meteo HTTP 429')); });

    expect(pastLabels(container)).toEqual(labels);
    expect(screen.getByTestId('last-recent-day')).toHaveTextContent('2026-12-20');
  });

  it.each(['resort', 'timezone'])('uses the normal cache for a %s change after Refresh', async (change) => {
    localStorage.setItem('pow_tz', 'UTC');
    fetchForecastMock.mockClear();
    const user = userEvent.setup();
    renderPage(
      change === 'resort' ? <Link to="/resort/vail-co">Change resort</Link> : <ChangeTimezone />,
    );

    await user.click(screen.getByText('Refresh'));
    await user.click(screen.getByText(`Change ${change}`));
    await user.click(screen.getByText('Refresh'));

    const freshFlags = fetchForecastMock.mock.calls.map((args) => args.at(-1));
    expect(freshFlags).toEqual([false, true, false, true]);
  });

  it('does not repeat days when recent days arrive before the new forecast', async () => {
    // forecastStart stays on Monday: the refreshed forecast has not arrived yet.
    const container = await openMondayRefreshWednesday();

    expect(pastLabels(container).slice(-2)).toEqual(['Sat', 'Sun']);
  });
});
