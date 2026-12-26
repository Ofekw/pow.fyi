/**
 * WMO Weather interpretation codes → human label + icon ID.
 * Icon IDs map to Lucide SVG icons via the WeatherIcon component.
 * https://open-meteo.com/en/docs#weathervariables
 */
import type { HourlyMetrics } from '@/types';

interface WeatherDesc {
  label: string;
  /** Lucide icon identifier — render with <WeatherIcon name={icon} /> */
  icon: string;
}

const WMO_MAP: Record<number, WeatherDesc> = {
  0: { label: 'Clear sky', icon: 'sun' },
  1: { label: 'Mainly clear', icon: 'sun' },
  2: { label: 'Partly cloudy', icon: 'cloud-sun' },
  3: { label: 'Overcast', icon: 'cloud' },
  45: { label: 'Fog', icon: 'cloud-fog' },
  48: { label: 'Rime fog', icon: 'cloud-fog' },
  51: { label: 'Light drizzle', icon: 'cloud-drizzle' },
  53: { label: 'Drizzle', icon: 'cloud-drizzle' },
  55: { label: 'Dense drizzle', icon: 'cloud-rain' },
  56: { label: 'Light freezing drizzle', icon: 'cloud-rain' },
  57: { label: 'Freezing drizzle', icon: 'cloud-rain' },
  61: { label: 'Slight rain', icon: 'cloud-drizzle' },
  63: { label: 'Rain', icon: 'cloud-rain' },
  65: { label: 'Heavy rain', icon: 'cloud-rain' },
  66: { label: 'Light freezing rain', icon: 'cloud-rain' },
  67: { label: 'Freezing rain', icon: 'cloud-rain' },
  71: { label: 'Slight snow', icon: 'cloud-snow' },
  73: { label: 'Snow', icon: 'cloud-snow' },
  75: { label: 'Heavy snow', icon: 'snowflake' },
  77: { label: 'Snow grains', icon: 'snowflake' },
  80: { label: 'Slight rain showers', icon: 'cloud-drizzle' },
  81: { label: 'Rain showers', icon: 'cloud-rain' },
  82: { label: 'Violent rain showers', icon: 'cloud-rain' },
  85: { label: 'Slight snow showers', icon: 'cloud-snow' },
  86: { label: 'Heavy snow showers', icon: 'snowflake' },
  95: { label: 'Thunderstorm', icon: 'cloud-lightning' },
  96: { label: 'Thunderstorm w/ hail', icon: 'cloud-lightning' },
  99: { label: 'Thunderstorm w/ heavy hail', icon: 'cloud-lightning' },
};

export function weatherDescription(code: number): WeatherDesc {
  return WMO_MAP[code] ?? { label: `Code ${code}`, icon: 'help' };
}

/** Format temperature for display */
export function fmtTemp(celsius: number, unit: 'C' | 'F' = 'F'): string {
  if (unit === 'F') {
    return `${Math.round(celsius * 9 / 5 + 32)}°F`;
  }
  return `${Math.round(celsius)}°C`;
}

/** Format elevation for display */
export function fmtElevation(meters: number, unit: 'ft' | 'm' = 'ft'): string {
  if (unit === 'ft') {
    return `${Math.round(meters * 3.28084).toLocaleString()}ft`;
  }
  return `${Math.round(meters).toLocaleString()}m`;
}

/** cm → inches */
export function cmToIn(cm: number): number {
  return cm / 2.54;
}

/** Format snowfall for display */
export function fmtSnow(cm: number, unit: 'in' | 'cm' = 'in'): string {
  if (unit === 'in') {
    return `${cmToIn(cm).toFixed(1)}"`;
  }
  return `${cm.toFixed(1)}cm`;
}

/** Format snowpack depth for display */
export function fmtSnowDepth(cm: number, unit: 'in' | 'cm' = 'in'): string {
  return unit === 'in' ? `${Math.round(cmToIn(cm))}"` : `${Math.round(cm)}cm`;
}

/** Format rainfall for display */
export function fmtRain(mm: number, isImperial = true): string {
  return isImperial ? `${(mm / 25.4).toFixed(1)}"` : `${mm.toFixed(1)}mm`;
}

/** Format wind speed for display */
export function fmtWind(kmh: number, isImperial = true): string {
  return isImperial ? `${Math.round(kmh * 0.621371)}mph` : `${Math.round(kmh)}km/h`;
}

/** Average freezing level over these hours in meters, or null without any hours. */
export function averageFreezingLevel(hours: HourlyMetrics[]): number | null {
  if (hours.length === 0) return null;
  return hours.reduce((sum, h) => sum + h.freezingLevelHeight, 0) / hours.length;
}

/**
 * Deepest snowpack in these hours in cm, or null when none is reported.
 * Snow depth is a grid-cell value, so pass the hours of every elevation band.
 */
export function deepestSnowpack(hours: HourlyMetrics[]): number | null {
  const deepest = Math.max(0, ...hours.map((h) => h.snowDepth ?? 0));
  return deepest > 0 ? deepest * 100 : null;
}
