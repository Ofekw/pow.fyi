import { describe, expect, it } from 'bun:test';
import { act, renderHook } from '@testing-library/react';
import { makeTooltip } from '@/components/charts/echarts-theme';
import { TimezoneProvider, useTimezone } from '@/context/TimezoneContext';

describe('forecast chart labels', () => {
  it('preserves forecast wall hours while converting absolute refresh times', () => {
    const { result } = renderHook(() => useTimezone(), { wrapper: TimezoneProvider });
    const format = { hour: 'numeric', hour12: true };
    act(() => result.current.setTz('America/Los_Angeles'));
    expect(result.current.fmtDate('2025-01-15T12:00', format)).toBe('12 PM');
    expect(result.current.fmtDate('2025-01-15T12:00:00Z', format)).toBe('4 AM');
    act(() => result.current.setTz('America/New_York'));
    expect(result.current.fmtDate('2025-01-15T12:00:00', format)).toBe('12 PM');
    expect(result.current.fmtDate('2025-01-15T12:00:00Z', format)).toBe('7 AM');
    localStorage.removeItem('pow_tz');
  });

  it('keeps a multi-series tooltip in the phone canvas and clear of the touch point', () => {
    const { position } = makeTooltip();
    if (typeof position !== 'function') throw new Error('Expected dynamic tooltip placement');
    for (const point of [[24, 9], [144, 310], [263, 170]] as const) {
      const placed = position([...point], [], null, null, { contentSize: [162, 144], viewSize: [288, 320] });
      if (!Array.isArray(placed)) throw new Error('Expected tooltip coordinates');
      const [x, y] = placed.map(Number);
      expect(x).toBeGreaterThanOrEqual(0);
      expect(y).toBeGreaterThanOrEqual(0);
      expect(x! + 162).toBeLessThanOrEqual(288);
      expect(y! + 144).toBeLessThanOrEqual(320);
      expect(x! > point[0] || x! + 162 < point[0] || y! > point[1] || y! + 144 < point[1]).toBe(true);
    }
  });
});
