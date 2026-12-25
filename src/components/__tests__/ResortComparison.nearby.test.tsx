import { afterAll, beforeEach, describe, expect, it, spyOn } from 'bun:test';
import { fireEvent, screen, within } from '@testing-library/react';
import { ResortComparison } from '@/components/ResortComparison';
import { getResortBySlug } from '@/data/resorts';
import * as useWeather from '@/hooks/useWeather';
import { renderWithProviders } from '@/test/test-utils';
import type { BandForecast } from '@/types';

const data: BandForecast = { band: 'mid', elevation: 2000, daily: [], hourly: [] };
const useForecastSpy = spyOn(useWeather, 'useForecast').mockImplementation(() => ({
  forecast: null, loading: true, error: null, refetch: () => {},
}));

function comparison(slug: string) {
  return (
    <ResortComparison
      resort={getResortBySlug(slug)!}
      data={data}
      band="mid"
      selectedDate={undefined}
      refreshCount={0}
    />
  );
}

function nearbyOptions() {
  return within(screen.getByRole('group', { name: 'Nearby' })).getAllByRole('option');
}

describe('ResortComparison nearby suggestions', () => {
  beforeEach(() => localStorage.clear());
  afterAll(() => useForecastSpy.mockRestore());

  it('lists the five closest other resorts in distance order', () => {
    renderWithProviders(comparison('crystal-mountain-wa'));

    expect(nearbyOptions().map((option) => option.textContent)).toEqual([
      'The Summit at Snoqualmie',
      'Stevens Pass',
      'Mount Hood Meadows',
      'Timberline',
      'Mt. Baker',
    ]);
    expect(screen.getByRole('group', { name: 'Washington' })).toBeInTheDocument();
  });

  it('removes selected suggestions and restores them when removed', () => {
    renderWithProviders(comparison('vail-co'));
    const picker = screen.getByRole('combobox', { name: 'Add a resort to compare' });

    expect(nearbyOptions().map((option) => option.textContent)).toEqual([
      'Beaver Creek', 'Copper Mountain', 'Breckenridge', 'Keystone', 'Loveland Ski Area',
    ]);
    fireEvent.change(picker, { target: { value: 'beaver-creek-co' } });
    expect(nearbyOptions().map((option) => option.textContent)).toEqual([
      'Copper Mountain', 'Breckenridge', 'Keystone', 'Loveland Ski Area',
    ]);

    fireEvent.click(screen.getByRole('button', { name: 'Remove Beaver Creek from comparison' }));
    expect(nearbyOptions()[0]).toHaveTextContent('Beaver Creek');
    expect(nearbyOptions()).toHaveLength(5);
  });
});
