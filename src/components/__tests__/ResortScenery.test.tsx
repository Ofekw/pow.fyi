import { afterEach, describe, expect, it, setSystemTime } from 'bun:test';
import { ResortSky } from '@/components/ResortSky';
import { getResortBySlug, RESORTS } from '@/data/resorts';
import { renderWithProviders } from '@/test/test-utils';
import type { BandForecast } from '@/types';

afterEach(() => {
  setSystemTime();
  localStorage.clear();
});

describe('resort scenery', () => {
  it('ships a distinct mountain outline for every resort, not just a different ID or color', async () => {
    const svg = await Bun.file(new URL('../../resources/images/resort-ridges.svg', import.meta.url)).text();
    const artwork = new DOMParser().parseFromString(svg, 'image/svg+xml');
    const outlines = RESORTS.map(({ slug }) => {
      const path = artwork.getElementById(slug)?.querySelector('path')?.getAttribute('d');
      expect(path, slug).toBeTruthy();
      return path;
    });
    expect(new Set(outlines).size).toBe(RESORTS.length);
  });

  it('keeps the right mountain while weather loads and changes the scenery when switching resorts', () => {
    setSystemTime(new Date('2024-02-15T15:30Z'));
    localStorage.setItem('pow_tz', 'UTC');
    const whistler = getResortBySlug('whistler-blackcomb-bc');
    const snow: BandForecast = {
      band: 'top', elevation: 2284, hourly: [], daily: [],
      current: { time: '2024-02-15T15:30', weatherCode: 71, isDay: false },
    };
    const { container, rerender } = renderWithProviders(<ResortSky resort={whistler} />);
    const layer = (id: string) => container.querySelector(`use[href$="#${id}"]`);
    expect(layer('whistler-blackcomb-bc')).toBeInTheDocument();
    expect(layer('peak-to-peak')).toBeInTheDocument();
    expect(container.querySelector('.sky')).not.toHaveAttribute('data-weather');

    rerender(<ResortSky resort={whistler} forecast={snow} />);
    expect(layer('whistler-blackcomb-bc')).toBeInTheDocument();
    expect(container.querySelector('.sky__flakes')).toBeInTheDocument();
    expect(container.querySelector('.sky')).toHaveAttribute('data-light', 'night');

    rerender(<ResortSky resort={getResortBySlug('crystal-mountain-wa')} />);
    expect(layer('whistler-blackcomb-bc')).toBeNull();
    expect(layer('peak-to-peak')).toBeNull();
    expect(layer('crystal-mountain-wa')).toBeInTheDocument();
    expect(layer('gondola')).toBeInTheDocument();

    rerender(<ResortSky resort={getResortBySlug('mt-baker-wa')} />);
    expect(layer('mt-baker-wa')).toBeInTheDocument();
    expect(layer('chairs')).toBeInTheDocument();
    rerender(<ResortSky />);
    expect(layer('mt-baker-wa')).toBeNull();
    expect(layer('peaks')).toBeInTheDocument();
  });
});
