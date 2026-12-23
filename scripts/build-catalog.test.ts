import { expect, it } from 'bun:test';
import { RESORTS } from '../src/data/resorts';
import { buildCatalog } from './build-catalog';

const template = await Bun.file(new URL('../index.html', import.meta.url)).text();
const files = buildCatalog(template, RESORTS);

it('links every resort from HTML, JSON and the sitemap without JavaScript', () => {
  const directory = JSON.parse(files.get('resorts.json')!);
  expect(directory).toHaveLength(RESORTS.length);
  expect(files.size).toBe(3 + 2 * RESORTS.length);
  for (const { slug, url, json } of directory) {
    expect(slug).toMatch(/^[a-z0-9-]+$/);
    expect(files.get('index.html')).toContain(`href="${url}"`);
    expect(files.get('sitemap.xml')).toContain(`<loc>${url}</loc>`);
    const html = files.get(`resort/${slug}.html`);
    expect(html).toContain(`href="${new URL(json).pathname}"`);
    expect(html).toContain('/src/main.tsx');
    const data = JSON.parse(files.get(`resort/${slug}.json`)!);
    expect(data.slug).toBe(slug);
    for (const band of ['base', 'mid', 'top']) {
      const url = new URL(data.openMeteo[band]);
      expect(html).toContain(Bun.escapeHTML(url.href));
      expect(url.origin).toBe('https://api.open-meteo.com');
      expect(url.searchParams.get('latitude')).toBe(String(data.lat));
      expect(url.searchParams.get('longitude')).toBe(String(data.lon));
      expect(url.searchParams.get('elevation')).toBe(String(data.elevation[band]));
      expect(url.searchParams.get('daily')).toContain('snowfall_sum');
    }
  }
});

it('escapes resort text and omits missing official links', () => {
  const resort = { ...RESORTS[0]!, name: 'A & <B>', website: undefined, camsUrl: undefined };
  const html = buildCatalog(template, [resort]).get(`resort/${resort.slug}.html`);
  expect(html).toContain('A &amp; &lt;B&gt;');
  expect(html).not.toContain('undefined');
});
