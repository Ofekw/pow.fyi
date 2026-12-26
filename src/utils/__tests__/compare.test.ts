import { describe, expect, it } from 'bun:test';
import { compareSearch, parseComparedResorts } from '@/utils/compare';

const slugsFrom = (search: string, viewed = 'crystal-mountain-wa') =>
  parseComparedResorts(new URLSearchParams(search), viewed).map((resort) => resort.slug);

describe('parseComparedResorts', () => {
  it('keeps the order in the link', () => {
    expect(slugsFrom('compare=vail-co,stevens-pass-wa')).toEqual(['vail-co', 'stevens-pass-wa']);
  });

  it('skips unknown, repeated, blank and already viewed resorts', () => {
    expect(
      slugsFrom('compare=vail-co,,not-a-resort,crystal-mountain-wa, stevens-pass-wa,vail-co'),
    ).toEqual(['vail-co', 'stevens-pass-wa']);
    expect(slugsFrom('')).toEqual([]);
    expect(slugsFrom('compare=')).toEqual([]);
  });

  it('stops at five resorts including the one being viewed', () => {
    expect(
      slugsFrom('compare=not-a-resort,vail-co,stevens-pass-wa,mt-baker-wa,alta-ut,snowbird-ut'),
    ).toHaveLength(4);
  });
});

describe('compareSearch', () => {
  it('writes readable commas and keeps the other parameters', () => {
    expect(compareSearch(new URLSearchParams('band=top&day=2'), ['vail-co', 'alta-ut'])).toBe(
      '?band=top&day=2&compare=vail-co,alta-ut',
    );
  });

  it('drops the parameter when no resorts are left', () => {
    expect(compareSearch(new URLSearchParams('compare=vail-co&day=2'), [])).toBe('?day=2');
    expect(compareSearch(new URLSearchParams('compare=vail-co'), [])).toBe('');
  });
});
