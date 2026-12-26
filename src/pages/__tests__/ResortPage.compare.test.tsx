import { afterAll, beforeEach, describe, expect, it, mock } from 'bun:test';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useCallback, useReducer } from 'react';
import { Route, Routes, useLocation } from 'react-router-dom';
import { renderWithProviders } from '@/test/test-utils';
import type { BandForecast, DailyMetrics, Resort, ResortForecast } from '@/types';

const FIRST_DAY = Date.UTC(2026, 11, 21);

/** Daily snowfall per resort, in cm. A resort with fewer days than the others is missing the rest. */
const snowfall: Record<string, number[]> = {
  'crystal-mountain-wa': [5, 0, 12],
  'stevens-pass-wa': [20, 30],
  'timberline-or': [7, 8, 9, 10],
};
/** Loaded after midnight, so its first day is the others' second. */
const LOADED_LATER = 'timberline-or';
const failing = new Set<string>();
const refetched = mock<(slug: string, keepCache?: boolean) => void>(() => {});

function makeBand(band: BandForecast['band'], elevation: number, slug: string): BandForecast {
  return {
    band,
    elevation,
    hourly: [],
    daily: (snowfall[slug] ?? [1]).map((snowfallSum, i) => ({
      date: new Date(FIRST_DAY + (slug === LOADED_LATER ? i + 1 : i) * 86_400_000)
        .toISOString().slice(0, 10),
      weatherCode: 73, temperatureMax: -2, temperatureMin: -10, apparentTemperatureMax: -5,
      apparentTemperatureMin: -15, uvIndexMax: 3, precipitationSum: 5, rainSum: 0, snowfallSum,
      precipitationProbabilityMax: 80, windSpeedMax: 20, windGustsMax: 40,
    }) as DailyMetrics),
  };
}

// One object per resort, because the page's effects depend on a stable forecast.
const forecasts = new Map<string, ResortForecast>();
function forecastFor(resort: Resort): ResortForecast {
  const forecast = forecasts.get(resort.slug) ?? {
    resort,
    fetchedAt: '2026-12-21T15:00:00.000Z',
    base: makeBand('base', 1000, resort.slug),
    mid: makeBand('mid', 1500, resort.slug),
    top: makeBand('top', 2000, resort.slug),
  };
  forecasts.set(resort.slug, forecast);
  return forecast;
}

mock.module('@/hooks/useWeather', () => ({
  useForecast: (resort: Resort | undefined) => {
    const [, update] = useReducer((count: number) => count + 1, 0);
    const slug = resort?.slug ?? '';
    const refetch = useCallback((keepCache?: boolean) => {
      refetched(slug, keepCache);
      failing.delete(slug);
      update();
    }, [slug]);
    return {
      forecast: resort && !failing.has(slug) ? forecastFor(resort) : null,
      loading: false,
      error: failing.has(slug) ? 'Open-Meteo HTTP 500' : null,
      refetch,
    };
  },
}));
mock.module('@/data/openmeteo', () => ({
  fetchForecast: mock(() => Promise.resolve(makeBand('mid', 1500, ''))),
  fetchHistorical: mock(() => Promise.resolve([])),
}));
mock.module('@/components/charts/DailyForecastChart', () => ({ DailyForecastChart: () => <div /> }));
mock.module('@/components/charts/HourlyDetailChart', () => ({ HourlyDetailChart: () => <div /> }));
mock.module('@/components/charts/HourlySnowChart', () => ({ HourlySnowChart: () => <div /> }));
mock.module('@/components/charts/RecentSnowChart', () => ({ RecentSnowChart: () => <div /> }));
mock.module('@/components/charts/FreezingLevelChart', () => ({ FreezingLevelChart: () => <div /> }));
mock.module('@/components/charts/UVIndexChart', () => ({ UVIndexChart: () => <div /> }));

const { ResortPage } = await import('@/pages/ResortPage');

function Search() {
  return <output data-testid="search">{useLocation().search}</output>;
}

function openPage(search = '') {
  renderWithProviders(
    <>
      <Search />
      <Routes><Route path="/resort/:slug" element={<ResortPage />} /></Routes>
    </>,
    { initialEntries: [`/resort/crystal-mountain-wa${search}`] },
  );
  return userEvent.setup();
}

/** A resort's name, remove button and chosen-day summary at the top of its panel. */
const panel = (name: string) => screen.getByRole('link', { name }).closest('li')!;
/** The date that stays at the top of the page, with one resort or several. */
const chosenDate = () => screen.getByTitle('Choose day and elevation');

describe('comparing resorts', () => {
  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem('pow_units', 'metric');
    failing.clear();
    refetched.mockClear();
  });

  afterAll(() => {
    mock.restore();
  });

  it('adds a nearby resort beside the one being viewed, then removes it', async () => {
    document.title = 'Crystal Mountain | Pow.fyi';
    const user = openPage();
    await user.click(screen.getByRole('button', { name: 'Compare' }));
    const options = screen.getAllByRole('option');
    expect(options).toHaveLength(5);
    expect(options.some((option) => option.textContent?.startsWith('Crystal Mountain'))).toBe(false);

    await user.click(screen.getByRole('combobox'));
    await user.keyboard('stevens pass');
    await user.click(screen.getByRole('option'));
    expect(screen.getByTestId('search')).toHaveTextContent('?compare=stevens-pass-wa');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Compare resorts');
    expect(document.title).toBe('Compare Crystal Mountain, Stevens Pass | Pow.fyi');
    expect(panel('Crystal Mountain')).toHaveTextContent('5.0cm');
    await waitFor(() => expect(panel('Stevens Pass')).toHaveTextContent('20.0cm'));

    await user.click(screen.getByRole('button', { name: 'Remove Stevens Pass' }));
    expect(screen.getByTestId('search')).toBeEmptyDOMElement();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Crystal Mountain');
    expect(document.title).toBe('Crystal Mountain | Pow.fyi');
    expect(screen.getByRole('button', { name: 'Compare' })).toHaveFocus();
  });

  it('applies one day and elevation to every resort, without inventing snow for a missing day', async () => {
    const user = openPage('?compare=stevens-pass-wa&day=1');
    await waitFor(() => expect(panel('Stevens Pass')).toHaveTextContent('30.0cm-2°C / -10°C1,500m'));
    expect(panel('Crystal Mountain')).toHaveTextContent('0.0cm-2°C / -10°C1,500m');

    const days = within(screen.getByRole('group', { name: 'Forecast day' })).getAllByRole('button');
    expect(days).toHaveLength(3);
    await user.click(days[2]!);
    await user.click(screen.getByRole('radio', { name: /top/i }));
    expect(panel('Crystal Mountain')).toHaveTextContent('12.0cm-2°C / -10°C2,000m');
    expect(panel('Stevens Pass')).toHaveTextContent('Stevens Pass—2,000m');
    expect(screen.getByText(/50\.0cm next 3 days/)).toHaveTextContent('(1 missing)');
  });

  it('opens a linked day that only an added resort has', async () => {
    openPage('?compare=timberline-or&day=3');
    await waitFor(() => expect(panel('Timberline')).toHaveTextContent('10.0cm'));
    expect(chosenDate()).toHaveTextContent('Fri, Dec 25');
    expect(panel('Crystal Mountain')).toHaveTextContent('Crystal Mountain—');
  });

  it('keeps the chosen date when adding or removing a resort changes the days shown', async () => {
    const user = openPage('?compare=timberline-or&day=1');
    await waitFor(() => expect(chosenDate()).toHaveTextContent('Wed, Dec 23'));
    const remove = () => user.click(screen.getByRole('button', { name: 'Remove Timberline' }));
    await remove();
    expect(chosenDate()).toHaveTextContent('Wed, Dec 23');

    await user.click(screen.getByRole('button', { name: 'Compare' }));
    await user.keyboard('timberline');
    await user.click(screen.getByRole('option'));
    await waitFor(() => expect(panel('Timberline')).toHaveTextContent('8.0cm'));
    expect(chosenDate()).toHaveTextContent('Wed, Dec 23');

    // Crystal Mountain's forecast ends on the 23rd, so that's the closest it has to the 25th.
    await user.click(within(screen.getByRole('group', { name: 'Forecast day' })).getByRole('button', { name: /^Fri/ }));
    expect(chosenDate()).toHaveTextContent('Fri, Dec 25');
    await remove();
    expect(chosenDate()).toHaveTextContent('Wed, Dec 23');
  });

  it('keeps the other forecasts when one fails and retries only that one', async () => {
    failing.add('stevens-pass-wa');
    const user = openPage('?compare=stevens-pass-wa');
    expect(await screen.findByRole('alert')).toHaveTextContent('forecast for Stevens Pass.');
    expect(panel('Stevens Pass')).toHaveTextContent('No forecast');
    expect(panel('Crystal Mountain')).toHaveTextContent('5.0cm');

    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(refetched.mock.calls).toEqual([['stevens-pass-wa', true]]);
    await waitFor(() => expect(panel('Stevens Pass')).toHaveTextContent('20.0cm'));
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('refreshes every resort but empties the cache they share only once', async () => {
    const user = openPage('?compare=stevens-pass-wa,mt-baker-wa');
    await waitFor(() => expect(panel('Mt. Baker')).toHaveTextContent('1.0cm'));
    await user.click(screen.getByRole('button', { name: 'Refresh' }));
    expect(refetched.mock.calls).toEqual([
      ['crystal-mountain-wa', undefined], ['stevens-pass-wa', true], ['mt-baker-wa', true],
    ]);
  });
});
