export interface MissingTimelineDay {
  date: string;
  missing: true;
}

export interface MissingTimelineHour {
  time: string;
  missing: true;
}

export function hasReading<T extends object>(row: T): row is Exclude<T, { missing: true }> {
  return !('missing' in row);
}

/** One row per date, so compared resorts have the same day in the same place. */
export function alignDays<T extends { date: string }>(
  days: T[],
  dates: string[],
): Array<T | MissingTimelineDay> {
  const byDate = new Map(days.map((day) => [day.date, day]));
  return dates.map((date) => byDate.get(date) ?? { date, missing: true });
}

/** One row per hour, so compared resorts have the same hour in the same place. */
export function alignHours<T extends { time: string }>(
  hours: T[],
  times: string[],
): Array<T | MissingTimelineHour> {
  const byTime = new Map(hours.map((hour) => [hour.time, hour]));
  return times.map((time) => byTime.get(time) ?? { time, missing: true });
}

/** Puts every list on the same hours. */
export function alignHourLists<T extends { time: string }>(
  lists: T[][],
): Array<Array<T | MissingTimelineHour>> {
  const times = [...new Set(lists.flatMap((hours) => hours.map(({ time }) => time)))].sort();
  return lists.map((hours) => alignHours(hours, times));
}

/** Every date in the lists, from the latest first day so that they agree on today. */
export function sharedDates(lists: Array<Array<{ date: string }>>): string[] {
  const today = lists.flatMap((days) => days.slice(0, 1).map(({ date }) => date)).sort().pop();
  if (!today) return [];
  const dates = new Set(lists.flatMap((days) => days.map(({ date }) => date)));
  return [...dates].filter((date) => date >= today).sort();
}

/**
 * Where the chosen day is in these dates. A number counts from the first one.
 * A date that isn't here gives the next one, or the last if there is none.
 */
export function dayIndex(dates: string[], day: string | number): number {
  const index = typeof day === 'number' ? day : dates.filter((date) => date < day).length;
  return Math.max(0, Math.min(index, dates.length - 1));
}

/** The days leading up to a date, oldest first. */
export function datesBefore(date: string, count: number): string[] {
  return Array.from({ length: count }, (_, i) => {
    const day = new Date(`${date}T00:00:00Z`);
    day.setUTCDate(day.getUTCDate() - count + i);
    return day.toISOString().slice(0, 10);
  });
}

function parseIsoDate(date: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;

  const parsed = new Date(`${date}T00:00:00Z`);
  return Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date
    ? null
    : parsed;
}

export function fillMissingTimelineDates<T extends { date: string }>(
  days: T[],
  untilDate?: string,
): Array<T | MissingTimelineDay> {
  const result: Array<T | MissingTimelineDay> = [];

  function addMissingDatesBefore(endDate: string) {
    const previousDate = result[result.length - 1]?.date;
    if (!previousDate) return;

    const cursor = parseIsoDate(previousDate);
    if (!cursor || !parseIsoDate(endDate)) return;
    cursor.setUTCDate(cursor.getUTCDate() + 1);

    while (cursor.toISOString().slice(0, 10) < endDate) {
      result.push({ date: cursor.toISOString().slice(0, 10), missing: true });
      cursor.setUTCDate(cursor.getUTCDate() + 1);
    }
  }

  for (const day of days) {
    addMissingDatesBefore(day.date);
    result.push(day);
  }

  if (untilDate) addMissingDatesBefore(untilDate);

  return result;
}
