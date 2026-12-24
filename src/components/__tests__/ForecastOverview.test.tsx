import { afterEach, beforeEach, describe, expect, it, mock, spyOn } from 'bun:test';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DayReading } from '@/components/DayReading';
import { FavoriteCard } from '@/components/FavoriteCard';
import { MiniSnowTimeline, MiniSnowTimelineGroup } from '@/components/MiniSnowTimeline';
import { SnowTimeline } from '@/components/SnowTimeline';
import { SnowWindowToggle } from '@/components/SnowWindowToggle';
import * as charts from '@/components/charts/BaseChart';
import { DailyForecastChart } from '@/components/charts/DailyForecastChart';
import { UVIndexChart } from '@/components/charts/UVIndexChart';
import { useUnits } from '@/context/UnitsContext';
import * as weather from '@/data/openmeteo';
import { getResortBySlug } from '@/data/resorts';
import { renderWithProviders } from '@/test/test-utils';
import type { DailyMetrics, HourlyMetrics } from '@/types';
import { todayIsoInTimezone } from '@/utils/dateKey';

const day: DailyMetrics = {
  date: '2025-01-15', weatherCode: 73, temperatureMax: -2, temperatureMin: -10,
  apparentTemperatureMax: -5, apparentTemperatureMin: -15, uvIndexMax: 3,
  precipitationSum: 5, rainSum: 0, snowfallSum: 8, precipitationProbabilityMax: 80,
  windSpeedMax: 20, windGustsMax: 35,
};

function hour(time: string, snowfall: number): HourlyMetrics {
  return {
    time, snowfall, temperature: -5, apparentTemperature: -10, relativeHumidity: 80,
    precipitation: 2, rain: 0, precipitationProbability: 80, weatherCode: 73,
    windSpeed: 15, windDirection: 270, windGusts: 25, freezingLevelHeight: 1500,
  };
}

beforeEach(() => {
  localStorage.setItem('pow_units', 'metric');
  localStorage.setItem('pow_tz', 'UTC');
  document.cookie = 'pow_snow_attribution=; max-age=0; path=/';
});

afterEach(() => {
  localStorage.clear();
  document.cookie = 'pow_snow_attribution=; max-age=0; path=/';
  mock.restore();
});

describe('forecast overview', () => {
  it('shows the selected mountain band, snow periods and temperatures in the active units', async () => {
    const user = userEvent.setup();
    const hourly = [
      hour('2025-01-14T19:00', 5), hour('2025-01-15T06:00', 2),
      hour('2025-01-15T12:00', 1), hour('2025-01-15T22:00', 5),
    ];
    function UnitsButton() {
      const { toggle } = useUnits();
      return <button onClick={toggle}>Change units</button>;
    }
    renderWithProviders(<>
      <UnitsButton />
      <SnowWindowToggle />
      <DayReading day={day} hourly={hourly} snowfall={8} band="top" elevation={2400} />
    </>);
    const reading = screen.getByRole('complementary', { name: 'Selected forecast' });
    expect(within(reading).getByRole('link')).toHaveAttribute('href', '#forecast-days');
    expect(reading).toHaveTextContent(/top · 2,400m/);
    expect(reading).toHaveTextContent(/Snow8.0 cmMorning2.0 cmDay1.0 cmNight5.0 cm/);
    expect(reading).toHaveTextContent('H -2°C L -10°C');

    await user.click(screen.getByRole('radio', { name: 'Ski day' }));
    expect(reading).toHaveTextContent('Overnight7.0 cmDaytime1.0 cm');
    expect(reading).not.toHaveTextContent('Morning');
    await user.click(screen.getByRole('button', { name: 'Change units' }));
    expect(reading).toHaveTextContent('Snow3.1 inOvernight2.8 in');
    expect(reading).toHaveTextContent('H 28°F L 14°F');
  });

  it('keeps daily fallback snow to scale in both timelines when timing is unavailable', () => {
    const days = [day, { ...day, date: '2025-01-16', snowfallSum: 4 }];
    const { container } = renderWithProviders(<>
      <DayReading day={day} hourly={[]} snowfall={8} band="mid" elevation={1800} />
      <SnowTimeline recentDays={[]} forecastDays={days} forecastHourly={[]} selectedDate="2025-01-16" />
      <MiniSnowTimeline pastDays={[]} forecastDays={days} forecastHourly={[]} />
    </>);
    expect(screen.getByText('Unavailable')).toBeInTheDocument();
    expect(screen.getByText('8.0 cm')).toBeInTheDocument();
    expect(container.querySelector('.snow-timeline [data-selected="true"]')).toHaveTextContent('Thu');
    for (const prefix of ['snow-timeline', 'mini-timeline']) {
      expect(container.querySelector(`.${prefix}__bar--today`)).toHaveStyle({ height: '100%' });
      expect(container.querySelector(`.${prefix}__bar--future`)).toHaveStyle({ height: '50%' });
    }
  });

  it('compares period bars and daily fallback bars on one scale until a favorite is removed', () => {
    const hourly = [hour('2025-01-15T07:00', 4), hour('2025-01-15T15:00', 2)];
    const comparison = (includeSnowier: boolean) => (
      <MiniSnowTimelineGroup>
        <MiniSnowTimeline pastDays={[]} forecastDays={[{ ...day, snowfallSum: 6 }]} forecastHourly={hourly} />
        {includeSnowier && <MiniSnowTimeline pastDays={[]} forecastDays={[day]} />}
      </MiniSnowTimelineGroup>
    );
    const { container, rerender } = renderWithProviders(comparison(true));
    expect(container.querySelector('.mini-timeline__bar--am')).toHaveStyle({ height: '50%' });
    expect(container.querySelector('.mini-timeline__bar--pm')).toHaveStyle({ height: '25%' });
    expect(container.querySelector('.mini-timeline__bar--today')).toHaveStyle({ height: '100%' });
    rerender(comparison(false));
    expect(container.querySelector('.mini-timeline__bar--am')).toHaveStyle({ height: '100%' });
    expect(container.querySelector('.mini-timeline__bar--pm')).toHaveStyle({ height: '50%' });
  });

  it('keeps the temperature traces off the plot edges even during a flat freezing week', () => {
    const chart = spyOn(charts, 'BaseChart').mockReturnValue(<div />);
    for (const range of [{ min: -7, max: 1 }, { min: 0, max: 0 }]) {
      renderWithProviders(
        <DailyForecastChart daily={[{ ...day, temperatureMin: range.min, temperatureMax: range.max }]} />,
      );
      const { yAxis } = chart.mock.lastCall![0].option;
      const temperature = Array.isArray(yAxis) && yAxis[1];
      if (!temperature || typeof temperature.min !== 'function' || typeof temperature.max !== 'function') {
        throw new Error('Expected dynamic temperature bounds');
      }
      expect(temperature.min(range)).toBeLessThan(range.min);
      expect(temperature.max(range)).toBeGreaterThan(range.max);
    }
  });

  it('uses the same UV thresholds for fractional values, colors, legend and tooltip', () => {
    const chart = spyOn(charts, 'BaseChart').mockReturnValue(<div />);
    const daily = [2, 2.03, 5, 5.1].map((uvIndexMax, i) => ({ ...day, date: `2025-01-${15 + i}`, uvIndexMax }));
    renderWithProviders(<UVIndexChart daily={daily} />);
    const { series, tooltip, legend } = chart.mock.lastCall![0].option;
    if (!Array.isArray(series) || Array.isArray(tooltip) || typeof tooltip?.valueFormatter !== 'function') {
      throw new Error('Expected UV series and tooltip');
    }
    expect(legend).toMatchObject({ data: expect.arrayContaining(['Low ≤2', 'Moderate >2 to 5', 'High >5 to 7']) });
    const keys = series.slice(1);
    expect(series[0]).toMatchObject({
      data: [keys[0], keys[1], keys[1], keys[2]].map(key => ({ itemStyle: key?.itemStyle })),
    });
    expect(tooltip.valueFormatter(2.03, 1)).toBe('2.03 (Moderate)');
  });

  it('distinguishes unavailable history from zero predicted snow when comparing favorites', async () => {
    const resort = getResortBySlug('whistler-blackcomb-bc')!;
    const onDataLoaded = mock();
    spyOn(weather, 'fetchMultiModelForecast')
      .mockResolvedValueOnce({
        band: 'mid', elevation: resort.elevation.mid, hourly: [],
        daily: [{ ...day, date: todayIsoInTimezone('UTC'), snowfallSum: 0 }],
      })
      .mockRejectedValueOnce(new Error('History unavailable'));
    const { container } = renderWithProviders(
      <FavoriteCard resort={resort} onToggleFavorite={() => {}} onDataLoaded={onDataLoaded} />,
    );
    await waitFor(() => expect(onDataLoaded).toHaveBeenCalledWith(resort.slug, { past7Snow: null, next7Snow: 0 }));
    expect(container.querySelector('.fav-card__past')).toHaveTextContent('—');
    expect(container.querySelector('.fav-card__next')).toHaveTextContent('0.0cm');
    expect(screen.getByRole('link')).toHaveAttribute('href', `/resort/${resort.slug}`);
    expect(screen.getByRole('link')).not.toContainElement(screen.getByRole('button'));
  });
});
