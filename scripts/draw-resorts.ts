import { join } from 'node:path';
import { contours } from 'd3-contour';
import { decode } from 'fast-png';
import simplify from 'simplify-js';
import { RESORTS } from '../src/data/resorts';
import { views, type View } from './resort-views';

const radians = Math.PI / 180;
const tileSize = 256;
const output = join('src', 'resources', 'images', 'resort-ridges.svg');

async function readTile(zoom: number, x: number, y: number) {
  const file = Bun.file(join('node_modules', '.cache', 'pow-terrain', `${zoom}-${x}-${y}.png`));
  const cached = await file.exists();
  let bytes: Uint8Array;
  if (cached) {
    bytes = await file.bytes();
  } else {
    const url = `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${zoom}/${x}/${y}.png`;
    const response = await fetch(url);
    if (!response.ok) throw new Error(`${response.status} fetching ${url}`);
    bytes = await response.bytes();
  }

  const { width, height, depth, channels, data } = decode(bytes);
  if (width !== tileSize || height !== tileSize || depth !== 8 || channels < 3) {
    throw new Error(`Unexpected Terrarium tile format: ${file.name}`);
  }
  if (!cached) await Bun.write(file, bytes);
  // Mapzen Terrarium encodes metres as unsigned, fixed-point RGB with a 32768 m offset.
  return Float32Array.from({ length: width * height }, (_, i) => {
    const p = i * channels;
    return data[p]! * 256 + data[p + 1]! + data[p + 2]! / 256 - 32768;
  });
}

/** Sample the local terrain in kilometres east and north of the subject. */
async function terrain(lat: number, lon: number, widthKm: number) {
  const latitude = lat * radians;
  const circumference = 40075 * Math.cos(latitude);
  const zoom = Math.round(Math.log2(circumference / widthKm));
  const world = tileSize * 2 ** zoom;
  const pixelsPerKm = world / circumference;
  const cx = (lon + 180) / 360 * world - 0.5;
  const cy = (1 - Math.asinh(Math.tan(latitude)) / Math.PI) / 2 * world - 0.5;
  const radius = widthKm * pixelsPerKm * 0.75 + 2;
  const tiles = new Map<number, Float32Array>();
  const key = (x: number, y: number) => y * world + x;
  const tasks = [];
  for (let x = Math.floor((cx - radius) / tileSize); x <= (cx + radius) / tileSize; x++) {
    for (let y = Math.floor((cy - radius) / tileSize); y <= (cy + radius) / tileSize; y++) {
      tasks.push(readTile(zoom, x, y).then(data => tiles.set(key(x, y), data)));
    }
  }
  await Promise.all(tasks);

  function height(x: number, y: number) {
    const tile = tiles.get(key(Math.floor(x / tileSize), Math.floor(y / tileSize)))!;
    return tile[(y % tileSize) * tileSize + x % tileSize]!;
  }
  return (east: number, north: number) => {
    const x = cx + east * pixelsPerKm;
    const y = cy - north * pixelsPerKm;
    const i = Math.floor(x);
    const j = Math.floor(y);
    const row = (k: number) => height(i, k) * (1 - (x - i)) + height(i + 1, k) * (x - i);
    return row(j) * (1 - (y - j)) + row(j + 1) * (y - j);
  };
}

// The right side of the 1400 x 400 weather scene, in four-unit cells.
const left = 540;
const step = 4;
const columns = (1400 - left) / step;
const rows = 100;
const span = 192;
const center = 119;

async function project([lat, lon, bearing, widthKm, ice]: View) {
  const sample = await terrain(lat, lon, widthKm);
  const sin = Math.sin(bearing * radians);
  const cos = Math.cos(bearing * radians);
  const heights: number[] = [];
  function elevation(x: number, depth: number) {
    const across = x - center;
    const km = widthKm / span;
    return sample((across * cos + depth * sin) * km, (depth * cos - across * sin) * km);
  }
  // Look across the front face and just past the crest. Keep distant ranges
  // out of the silhouette, especially on opposite sides of a narrow valley.
  const near = -74;
  const far = 14;
  for (let depth = near; depth <= far; depth++) {
    for (let x = 0; x < columns; x++) heights.push(elevation(x, depth));
  }
  const at = (x: number, depth: number) => heights[(depth - near) * columns + x]!;
  const sorted = heights.filter((_, i) => i % columns >= 40).sort((a, b) => a - b);
  const relief = sorted[sorted.length - 1]! - sorted[Math.floor(sorted.length * 0.1)]!;
  if (!(relief > 0)) throw new Error(`Missing terrain at ${lat}, ${lon}`);

  // Compress the range of relief without making a small ski hill as tall as Rainier.
  const rise = Math.min(51, 12 + Math.sqrt(relief) * 1.24);
  const scale = rise / relief;
  const snowline = ice === 'glacier' ? 1.38 : 1.06;
  const projected = heights.map((height, i) => {
    const depth = near + Math.floor(i / columns);
    const west = Math.max(0, 1 - (i % columns) / 54);
    return height * scale - Math.abs(depth) * 0.22 - west ** 2 * 57;
  });
  const summit = Math.max(...projected);
  const pixels = new Array<number>(columns * rows).fill(-1);
  for (let x = 0; x < columns; x++) {
    let bottom = rows;
    for (let depth = near; depth <= far; depth++) {
      const altitude = projected[(depth - near) * columns + x]!;
      const y = Math.min(85, Math.round(76 - rise + summit - altitude));
      if (y >= bottom) continue;

      // March toward the horizon: only newly visible terrain gets painted.
      // A raking light from the left picks out real spurs, bowls and gullies.
      const across = (at(Math.min(columns - 1, x + 2), depth) - at(Math.max(0, x - 2), depth)) * scale / 4;
      const uphill = (at(x, Math.min(far, depth + 2)) - at(x, Math.max(near, depth - 2))) * scale / 4;
      const light = (across - uphill * 0.24) / Math.hypot(0.65, across, uphill);
      while (bottom > y) {
        bottom--;
        const snow = (76 - bottom) / rise;
        pixels[bottom * columns + x] = Math.max(0, snow * snowline + light * 0.8);
      }
    }
  }
  return pixels;
}

function outline(ring: number[][]) {
  const points = simplify(ring.map(([x, y]) => ({
    x: Math.round(x! * step), y: Math.round(y! * step),
  })), 3.5, true);
  const start = points[0]!;
  let area = 0;
  let path = `M${left + start.x} ${start.y}l`;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!;
    const b = points[i]!;
    area += a.x * b.y - b.x * a.y;
    if (i < points.length - 1) path += ` ${b.x - a.x} ${b.y - a.y}`;
  }
  return Math.abs(area) < 128 ? '' : `${path}Z`.replace(/ -/g, '-').replace(/l /g, 'l');
}

const layers = ['rock', 'facet', 'slope', 'ice'];
const trace = contours().size([columns, rows]).thresholds([-0.5, 0.25, 0.62, 0.88]);

async function draw(slug: string) {
  const view = views[slug];
  if (!view) throw new Error(`Add a view for ${slug} to scripts/resort-views.ts`);
  const bands = trace(await project(view));
  const paths = bands.map(({ coordinates }, i) => {
    const d = coordinates.flat().map(outline).join('');
    if (!d) throw new Error(`No ${layers[i]} layer for ${slug}`);
    return `    <path fill="var(--ridge-${layers[i]})" d="${d}"/>`;
  });
  return `  <g id="${slug}" fill-rule="evenodd">\n${paths.join('\n')}\n  </g>`;
}

if (import.meta.main) {
  const ridges = [];
  for (const { slug } of RESORTS) ridges.push(await draw(slug));
  await Bun.write(output, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1400 400">
  <!-- Generated with bun run draw:resorts. Mapzen elevation data credits in README.md. -->
  <defs>
${ridges.join('\n')}
  </defs>
</svg>
`);
  console.log(`Drew ${ridges.length} resort views in ${output}`);
}
