import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { render } from '@testing-library/react';
import { SnowTimeline } from '@/components/SnowTimeline';
import { MiniSnowTimeline } from '@/components/MiniSnowTimeline';
import { UnitsProvider } from '@/context/UnitsContext';
import { TimezoneProvider } from '@/context/TimezoneContext';
import type { DailyMetrics } from '@/types';

function day(date: string, snowfallSum: number): DailyMetrics {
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
    snowfallSum,
    precipitationProbabilityMax: 80,
    windSpeedMax: 20,
    windGustsMax: 35,
  };
}

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem('pow_units', 'metric');
});

afterEach(() => {
  localStorage.removeItem('pow_units');
});

describe('timeline calendar windows', () => {
  it('limits filled past days and excludes older snow from the total in both timelines', () => {
    const past = [
      day('2025-01-07', 50), day('2025-01-08', 1), day('2025-01-09', 1),
      day('2025-01-10', 1), day('2025-01-11', 1), day('2025-01-13', 1),
      day('2025-01-14', 1),
    ];
    const forecast = [day('2025-01-15', 0)];
    const { container } = render(
      <UnitsProvider><TimezoneProvider>
        <SnowTimeline recentDays={past} forecastDays={forecast} />
        <MiniSnowTimeline pastDays={past} forecastDays={forecast} />
      </TimezoneProvider></UnitsProvider>,
    );

    const fullPast = container.querySelectorAll('.snow-timeline__section--past .snow-timeline__bar-col');
    const miniPast = container.querySelectorAll('.mini-timeline__bar--past');
    expect(fullPast).toHaveLength(7);
    expect(miniPast).toHaveLength(7);
    expect(Array.from(fullPast, (bar) => bar.querySelector('.snow-timeline__bar-value')?.textContent))
      .toEqual(['1', '1', '1', '1', '—', '1', '1']);
    expect(container.querySelector('.snow-timeline__total--past .snow-timeline__total-value')?.textContent)
      .toBe('6.0cm');
    expect(container.querySelector('.mini-timeline__col[title="Sun: No data"]')).toBeInTheDocument();
  });

  it('fills the gap after today and caps both future sections at seven calendar days', () => {
    const forecast = [
      day('2025-01-22', 1), day('2025-01-24', 2), day('2025-01-25', 3),
      day('2025-01-26', 4), day('2025-01-27', 5), day('2025-01-28', 6),
      day('2025-01-29', 7), day('2025-01-30', 50),
    ];
    const { container } = render(
      <UnitsProvider><TimezoneProvider>
        <SnowTimeline recentDays={[]} forecastDays={forecast} />
        <MiniSnowTimeline pastDays={[]} forecastDays={forecast} />
      </TimezoneProvider></UnitsProvider>,
    );

    const fullFuture = container.querySelectorAll('.snow-timeline__section--future .snow-timeline__bar-col');
    const miniFuture = container.querySelectorAll('.mini-timeline__col:not(.mini-timeline__col--today)');
    expect(fullFuture).toHaveLength(7);
    expect(miniFuture).toHaveLength(7);
    expect(Array.from(fullFuture, (bar) => bar.querySelector('.snow-timeline__bar-value')?.textContent))
      .toEqual(['—', '2', '3', '4', '5', '6', '7']);
    expect(Array.from(miniFuture, (bar) => bar.querySelector('.mini-timeline__value')?.textContent))
      .toEqual(['—', '2', '3', '4', '5', '6', '7']);
    expect(container.querySelector('.snow-timeline__section--future [title*="No data"]')).toBeInTheDocument();
    expect(container.querySelector('.mini-timeline__col[title="Thu: No data"]')).toBeInTheDocument();
  });
});
