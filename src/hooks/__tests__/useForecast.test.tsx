import { afterAll, beforeEach, describe, expect, it, mock, spyOn } from 'bun:test';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { TimezoneProvider } from '@/context/TimezoneContext';
import { getResortBySlug } from '@/data/resorts';
import { fetchJSONWithRetry } from '@/data/retryFetch';
import type { BandForecast } from '@/types';

const emptyBand: BandForecast = { band: 'mid', elevation: 0, hourly: [], daily: [] };
let releaseRefresh: Array<() => void> = [];

// Normal loads resolve at once; fresh ones (last argument true) wait to be released.
const fetchMultiModelForecastMock = mock<(...args: unknown[]) => Promise<BandForecast>>((...args) => {
  if (args.at(-1) !== true) return Promise.resolve(emptyBand);
  return new Promise((resolve) => {
    releaseRefresh.push(() => resolve(emptyBand));
  });
});

mock.module('@/data/openmeteo', () => ({
  fetchMultiModelForecast: fetchMultiModelForecastMock,
  fetchForecast: mock(() => Promise.resolve(emptyBand)),
  fetchHistorical: mock(() => Promise.resolve([])),
}));
const { useForecast } = await import('@/hooks/useWeather');

const wrapper = ({ children }: { children: ReactNode }) => (
  <TimezoneProvider>{children}</TimezoneProvider>
);

// Canadian resorts, so the US-only NWS lookup stays out of the way.
describe('useForecast', () => {
  beforeEach(() => {
    localStorage.clear();
    releaseRefresh = [];
  });

  afterAll(() => {
    mock.restore();
  });

  it('asks for current data on refetch and ignores it once another resort is picked', async () => {
    const { result, rerender } = renderHook(({ resort }) => useForecast(resort), {
      wrapper,
      initialProps: { resort: getResortBySlug('whistler-blackcomb-bc') },
    });
    await waitFor(() => expect(result.current.forecast?.resort.slug).toBe('whistler-blackcomb-bc'));

    act(() => { void result.current.refetch(); });
    await waitFor(() => expect(releaseRefresh).toHaveLength(3));

    rerender({ resort: getResortBySlug('revelstoke-bc') });
    await waitFor(() => expect(result.current.forecast?.resort.slug).toBe('revelstoke-bc'));

    await act(async () => {
      releaseRefresh.forEach((release) => release());
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(result.current.forecast?.resort.slug).toBe('revelstoke-bc');
    expect(result.current.loading).toBe(false);
  });

  it("has no forecast for a resort that fails to load, not the previous resort's", async () => {
    const { result, rerender } = renderHook(({ resort }) => useForecast(resort), {
      wrapper,
      initialProps: { resort: getResortBySlug('whistler-blackcomb-bc') },
    });
    await waitFor(() => expect(result.current.forecast).not.toBeNull());

    fetchMultiModelForecastMock.mockImplementationOnce(() => Promise.reject(new Error('Open-Meteo 500')));
    rerender({ resort: getResortBySlug('revelstoke-bc') });
    await waitFor(() => expect(result.current.error).toBe('Open-Meteo 500'));
    expect(result.current.forecast).toBeNull();
  });

  it('can refetch without discarding the responses other resorts loaded', async () => {
    const fetchMock = spyOn(globalThis, 'fetch').mockImplementation(
      (() => Promise.resolve(Response.json({}))) as unknown as typeof fetch,
    );
    const loadOther = () => fetchJSONWithRetry('https://example.com/another-resort');
    const { result } = renderHook(() => useForecast(getResortBySlug('whistler-blackcomb-bc')), { wrapper });
    await waitFor(() => expect(result.current.forecast).not.toBeNull());
    await loadOther();

    act(() => { result.current.refetch(true); });
    await loadOther();
    expect(fetchMock).toHaveBeenCalledTimes(1);

    act(() => { result.current.refetch(); });
    await loadOther();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    fetchMock.mockRestore();
  });
});
