import { describe, it, expect, beforeEach, afterAll, mock, spyOn } from 'bun:test';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ResortComparison } from '@/components/ResortComparison';
import { getResortBySlug } from '@/data/resorts';
import * as useWeather from '@/hooks/useWeather';
import { renderWithProviders } from '@/test/test-utils';
import type { BandForecast, ElevationBand, Resort, ResortForecast } from '@/types';

const DATES = ['2026-12-21', '2026-12-22'];

function makeBand(band: ElevationBand, snowfallSum: number, dates = DATES): BandForecast {
  return {
    band,
    elevation: 2000,
    hourly: [],
    daily: dates.map((date) => ({
      date,
      weatherCode: 73,
      temperatureMax: -2,
      temperatureMin: -10,
      apparentTemperatureMax: -5,
      apparentTemperatureMin: -15,
      uvIndexMax: 3,
      precipitationSum: 5,
      rainSum: 0,
      snowfallSum,
      precipitationProbabilityMax: 80,
      windSpeedMax: 20,
      windGustsMax: 40,
    })),
  };
}

function makeForecast(resort: Resort, dates = DATES): ResortForecast {
  return {
    resort,
    fetchedAt: '2026-12-21T15:00:00.000Z',
    base: makeBand('base', 2.54, dates),
    mid: makeBand('mid', 5.08, dates),
    top: makeBand('top', 7.62, dates),
  };
}

const current = getResortBySlug('crystal-mountain-wa')!;
const forecasts = new Map<string, ResortForecast>();
const refetch = mock(() => {});
const useForecastSpy = spyOn(useWeather, 'useForecast').mockImplementation((resort) => {
  if (!forecasts.has(resort!.slug)) forecasts.set(resort!.slug, makeForecast(resort!));
  return { forecast: forecasts.get(resort!.slug)!, loading: false, error: null, refetch };
});

function comparison(band: ElevationBand = 'mid', refreshCount = 0) {
  return (
    <ResortComparison
      resort={current}
      data={makeForecast(current)[band]}
      band={band}
      selectedDate={DATES[1]}
      refreshCount={refreshCount}
    />
  );
}

const picker = () => screen.getByRole('combobox', { name: 'Add a resort to compare' });
const row = (name: string) => screen.getByRole('row', { name: new RegExp(name) });

describe('ResortComparison', () => {
  beforeEach(() => {
    localStorage.clear();
    forecasts.clear();
    refetch.mockClear();
  });

  afterAll(() => {
    useForecastSpy.mockRestore();
  });

  it('compares the current resort with at most four others', async () => {
    renderWithProviders(comparison());
    expect(screen.queryByRole('table')).toBeNull();
    expect(within(picker()).queryByRole('option', { name: current.name })).toBeNull();

    for (const slug of ['vail-co', 'alta-ut', 'stowe-vt', 'big-sky-mt']) {
      await userEvent.selectOptions(picker(), slug);
    }

    // Header plus five resorts
    expect(screen.getAllByRole('row')).toHaveLength(6);
    expect(screen.getByText('5 of 5 resorts')).toBeInTheDocument();
    expect(picker()).toBeDisabled();
  });

  it('removes a resort and makes it selectable again', async () => {
    renderWithProviders(comparison());
    await userEvent.selectOptions(picker(), 'vail-co');
    expect(within(picker()).queryByRole('option', { name: 'Vail' })).toBeNull();

    await userEvent.click(screen.getByRole('button', { name: 'Remove Vail from comparison' }));

    expect(screen.queryByRole('table')).toBeNull();
    expect(within(picker()).getByRole('option', { name: 'Vail' })).toBeInTheDocument();
  });

  it('shows daily and total snowfall for the selected band', async () => {
    const { rerender } = renderWithProviders(comparison());
    await userEvent.selectOptions(picker(), 'vail-co');
    expect(within(row('Vail')).getAllByText('2.0"')).toHaveLength(2);
    expect(row('Vail').lastElementChild).toHaveTextContent('4.0"');

    rerender(comparison('top'));

    expect(row('Vail').lastElementChild).toHaveTextContent('6.0"');
  });

  it('does not count a missing day as zero snow', async () => {
    const vail = getResortBySlug('vail-co')!;
    forecasts.set(vail.slug, makeForecast(vail, DATES.slice(0, 1)));
    renderWithProviders(comparison());

    await userEvent.selectOptions(picker(), vail.slug);

    expect(row('Vail').lastElementChild).toHaveTextContent('—');
  });

  it('reloads added resorts when the page is refreshed', async () => {
    const { rerender } = renderWithProviders(comparison('mid', 1));
    await userEvent.selectOptions(picker(), 'vail-co');
    expect(refetch).not.toHaveBeenCalled();

    rerender(comparison('mid', 2));

    expect(refetch).toHaveBeenCalledTimes(1);
  });
});
