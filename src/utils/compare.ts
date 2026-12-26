import { getResortBySlug } from '@/data/resorts';
import type { Resort } from '@/types';

/** Panels in a comparison, including the resort being viewed. */
export const MAX_COMPARED_RESORTS = 5;

/** Resorts added through ?compare=, skipping unknown, repeated and already viewed ones. */
export function parseComparedResorts(params: URLSearchParams, viewedSlug: string): Resort[] {
  const slugs = new Set((params.get('compare') ?? '').split(',').map((slug) => slug.trim()));
  slugs.delete(viewedSlug);
  return [...slugs]
    .flatMap((slug) => getResortBySlug(slug) ?? [])
    .slice(0, MAX_COMPARED_RESORTS - 1);
}

/** Query string for a comparison, with readable commas instead of %2C. */
export function compareSearch(params: URLSearchParams, slugs: string[]): string {
  const next = new URLSearchParams(params);
  if (slugs.length) next.set('compare', slugs.join(','));
  else next.delete('compare');
  const query = next.toString().replace(/%2C/g, ',');
  return query && `?${query}`;
}
