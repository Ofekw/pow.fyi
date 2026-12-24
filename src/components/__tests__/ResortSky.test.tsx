import { afterEach, describe, expect, it, mock, setSystemTime, spyOn } from 'bun:test';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ResortSky } from '@/components/ResortSky';
import { fetchForecast, fetchMultiModelForecast } from '@/data/openmeteo';
import * as requests from '@/data/retryFetch';
import { renderWithProviders } from '@/test/test-utils';
import type { BandForecast } from '@/types';
import { getResortSky } from '@/utils/resortSky';
import sample from '../../../scripts/mocks/crystal-mountain-forecast.json';

const now = new Date('2024-02-15T15:30:00Z');
const current = { time: '2024-02-15T07:30', weather_code: 0, is_day: 0 };

afterEach(() => {
  setSystemTime();
  localStorage.clear();
  mock.restore();
});

describe('resort sky', () => {
  it('uses current mountain daylight and weather, then advances to the next local hour without a request', async () => {
    const hourly = { ...sample.hourly, is_day: sample.hourly.time.map(() => 1) };
    const fetch = spyOn(requests, 'fetchJSONWithRetry')
      .mockResolvedValueOnce({ ...sample, hourly, current: { ...current, weather_code: 71 } })
      .mockResolvedValueOnce({ ...sample, current })
      .mockResolvedValueOnce({ ...sample, current });
    const band = await fetchMultiModelForecast(47, -121, 1805, 'mid', ['gfs', 'ecmwf', 'gem'], 7, 0, sample.timezone);

    expect(getResortSky(band, sample.timezone, now)).toEqual({ condition: 'clear', isDay: false });
    expect(getResortSky(band, sample.timezone, new Date('2024-02-15T16:01Z')))
      .toEqual({ condition: 'snow', isDay: true });
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it('respects the elevation-corrected precipitation split when the grid reports rain', async () => {
    spyOn(requests, 'fetchJSONWithRetry').mockResolvedValue({
      ...sample, current: { ...current, weather_code: 63, is_day: 1 },
    });
    const top = await fetchForecast(47, -121, 2100, 'top', 7, 0, sample.timezone);
    expect(getResortSky(top, sample.timezone, now)).toEqual({ condition: 'snow', isDay: true });
  });

  it('keeps the newest local reading across UTC midnight instead of mixing cached model times', async () => {
    const cached = { ...sample, current: { ...current, time: '2024-02-15T16:45', is_day: 1 } };
    spyOn(requests, 'fetchJSONWithRetry')
      .mockResolvedValueOnce(cached)
      .mockResolvedValueOnce(cached)
      .mockResolvedValueOnce({ ...sample, current: { ...current, time: '2024-02-15T17:00', weather_code: 45 } });
    const band = await fetchMultiModelForecast(47, -121, 1805, 'mid', ['gfs', 'ecmwf', 'gem'], 7, 0, sample.timezone);
    expect(getResortSky(band, sample.timezone, new Date('2024-02-16T01:02Z')))
      .toEqual({ condition: 'fog', isDay: false });
  });

  it('does not turn missing weather or an old reading into a clear sky', async () => {
    const hourly = {
      ...sample.hourly, precipitation: [0], time: ['2024-02-15T07:00'], weather_code: [null], is_day: [1],
    };
    spyOn(requests, 'fetchJSONWithRetry').mockResolvedValue({
      ...sample, hourly, current: { ...current, time: '2024-02-14T07:30' },
    });
    const band = await fetchMultiModelForecast(47, -121, 1805, 'mid', ['gfs', 'ecmwf']);
    expect(getResortSky(band, sample.timezone, now)).toBeNull();
  });

  it('updates the scene and keeps a manual pause when the elevation changes', async () => {
    setSystemTime(now);
    localStorage.setItem('pow_tz', 'UTC');
    const user = userEvent.setup();
    const base: BandForecast = {
      band: 'base', elevation: 1300, hourly: [], daily: [],
      current: { time: '2024-02-15T15:30', weatherCode: 3, isDay: true },
    };
    const { container, rerender } = renderWithProviders(<ResortSky />);
    expect(screen.queryByRole('img')).toBeNull();
    rerender(<ResortSky forecast={base} />);
    expect(screen.getByRole('img')).toHaveAccessibleName('Now at base: Overcast, day');
    await user.click(screen.getByRole('button', { name: 'Pause weather animation' }));
    rerender(<ResortSky forecast={{
      ...base, band: 'top', elevation: 2100,
      current: { time: '2024-02-15T15:30', weatherCode: 85, isDay: false },
    }} />);
    expect(screen.getByRole('img')).toHaveAccessibleName('Now at top: Snow, night');
    expect(container.querySelector('.sky')).toHaveAttribute('data-paused', 'true');
    expect(container.querySelector('.sky__flakes')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Play weather animation' }));
    expect(container.querySelector('.sky')).toHaveAttribute('data-paused', 'false');
  });
});
