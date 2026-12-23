export interface MissingTimelineDay {
  date: string;
  missing: true;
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
