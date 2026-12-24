import { afterAll, beforeEach, describe, expect, it, mock } from 'bun:test';
import { clearFetchCache, fetchJSONWithRetry } from '@/data/retryFetch';

const originalFetch = globalThis.fetch;
const fetchMock = mock<(url: string, init?: RequestInit) => Promise<Response>>(() =>
  Promise.resolve(new Response('{}', { status: 200 })));

describe('fetchJSONWithRetry with cache: reload', () => {
  beforeEach(() => {
    clearFetchCache();
    fetchMock.mockClear();
    globalThis.fetch = fetchMock as unknown as typeof fetch;
  });

  afterAll(() => {
    globalThis.fetch = originalFetch;
  });

  it('passes the cache mode through to fetch', async () => {
    await fetchJSONWithRetry('https://example.test/fresh', { cache: 'reload' });
    expect(fetchMock.mock.calls[0]?.[1]).toEqual({ cache: 'reload' });
  });

  it('shares the in-memory entry with normal requests for the same URL', async () => {
    await fetchJSONWithRetry('https://example.test/shared', { cache: 'reload' });
    await fetchJSONWithRetry('https://example.test/shared');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
