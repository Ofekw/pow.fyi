import { expect, it } from 'bun:test';
import { existsSync } from 'node:fs';
import { decode } from 'fast-png';
import type { ManifestOptions } from 'vite-plugin-pwa';

const android = [
  { src: 'pwa-192x192.png', size: 192, purpose: 'any' },
  { src: 'pwa-512x512.png', size: 512, purpose: 'any' },
  { src: 'pwa-maskable-512x512.png', size: 512, purpose: 'maskable' },
];
const apple = { src: 'apple-touch-icon.png', size: 180 };
const dist = new URL('../dist/', import.meta.url);
const hasBuild = existsSync(dist);

it('ships decodable home screen PNGs at the advertised sizes', async () => {
  for (const { src, size } of [...android, apple]) {
    const bytes = await Bun.file(new URL(`../public/${src}`, import.meta.url)).bytes();
    const { width, height } = decode(bytes, { checkCrc: true });
    expect([width, height], src).toEqual([size, size]);
    if (hasBuild) {
      expect(await Bun.file(new URL(src, dist)).bytes(), src).toEqual(bytes);
    }
  }
});

// CI builds before running tests. Check the final catalog pages, not just the Vite template.
it.if(hasBuild)('links the same installable app from home and resort pages', async () => {
  const manifest: ManifestOptions = await Bun.file(new URL('manifest.webmanifest', dist)).json();
  expect(manifest).toMatchObject({ name: 'Pow.fyi', start_url: '/', scope: '/', display: 'standalone' });
  for (const { src, size, purpose } of android) {
    const icon = manifest.icons?.find(icon => icon.src === src);
    expect(icon, src).toMatchObject({ sizes: `${size}x${size}`, type: 'image/png' });
    expect(icon?.purpose ?? 'any', src).toBe(purpose);
  }
  for (const path of ['index.html', 'resort/crystal-mountain-wa.html']) {
    const html = await Bun.file(new URL(path, dist)).text();
    const { head } = new DOMParser().parseFromString(html, 'text/html');
    expect(head.querySelector('link[rel="manifest"]')?.getAttribute('href')).toBe('/manifest.webmanifest');
    const touch = head.querySelector('link[rel="apple-touch-icon"]');
    expect(touch?.getAttribute('href')).toBe(`/${apple.src}`);
    expect(touch?.getAttribute('sizes')).toBe(`${apple.size}x${apple.size}`);
    expect(head.querySelector('meta[name="apple-mobile-web-app-title"]')?.getAttribute('content')).toBe(manifest.name);
    expect(head.querySelector('meta[name="apple-mobile-web-app-capable"]')?.getAttribute('content')).toBe('yes');
  }
  const azure = await Bun.file(new URL('staticwebapp.config.json', dist)).json();
  expect(azure.mimeTypes?.['.webmanifest']).toBe('application/manifest+json');
});
