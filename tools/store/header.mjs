/**
 * Draws the App Store header (iOS 27): the plane of the icon above the Earth, at sunrise.
 *
 *   node tools/store/header.mjs
 *
 * `header` is for the product page, `universal` also serves the search results. No text, so one
 * image fits every language. The App Store crops the edges: the plane and its route stay in Apple's
 * art safe area. Add --guides to draw that area, for a check only.
 * city-lights.webp is NASA Black Marble (public domain), as baked by the landing page.
 * Needs Google Chrome (or CHROME=path) and ffmpeg.
 */
import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { promisify } from 'node:util';

const run = promisify(execFile);
const here = dirname(fileURLToPath(import.meta.url));
const mobile = resolve(here, '../../apps/mobile');
const chrome = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const guides = process.argv.includes('--guides');

/** Canvas and art safe area, from Apple's "Creative assets specifications". */
const SIZES = [
  { name: 'header', width: 3840, height: 1646, safe: [1097, 493, 1646, 661] },
  { name: 'universal', width: 5244, height: 2950, safe: [1921, 660, 1402, 962] },
];

/** Runs in the page. */
function draw({ width, height, safe, land, guides }, lights) {
  const canvas = document.querySelector('canvas');
  canvas.width = width;
  canvas.height = height;
  const c = canvas.getContext('2d');
  // One unit is a thousandth of the height of the art, centred on the safe area.
  const u = Math.min(safe[3] / 1000, safe[2] / 1450);
  const cx = safe[0] + safe[2] / 2;
  const cy = safe[1] + safe[3] / 2;
  let seed = 7;
  const random = () => ((seed = (seed * 48271) % 2147483647) / 2147483647);
  const radial = (x, y, r, stops) => {
    const g = c.createRadialGradient(x, y, 0, x, y, r);
    for (const [at, color] of stops) g.addColorStop(at, color);
    c.fillStyle = g;
    c.fillRect(0, 0, width, height);
  };

  const R = 3700 * u;
  const ex = cx;
  const ey = cy + 400 * u + R;
  const sun = { x: cx - 470 * u, y: 0 };
  sun.y = ey - Math.sqrt(R * R - (sun.x - ex) ** 2);

  // Sky
  c.fillStyle = '#070d20';
  c.fillRect(0, 0, width, height);
  for (let i = 0; i < 1500; i++) {
    c.fillStyle = `rgb(214 226 255 / ${0.1 + 0.6 * random() ** 3})`;
    c.beginPath();
    c.arc(random() * width, random() * height, (0.8 + 1.7 * random() ** 4) * u * 1.3, 0, 7);
    c.fill();
  }
  c.globalCompositeOperation = 'screen';
  // Air along the horizon, then the light of the sun in it.
  radial(ex, ey, R + 900 * u, [[0, '#2f5fd0'], [R / (R + 900 * u), '#2f5fd0'], [(R + 130 * u) / (R + 900 * u), 'rgb(42 70 160 / .55)'], [(R + 420 * u) / (R + 900 * u), 'rgb(40 48 120 / .22)'], [1, 'transparent']]);
  radial(sun.x, sun.y, 2500 * u, [[0, 'rgb(255 130 70 / .95)'], [0.12, 'rgb(240 88 84 / .75)'], [0.32, 'rgb(190 62 110 / .45)'], [0.62, 'rgb(96 50 130 / .2)'], [1, 'transparent']]);
  radial(sun.x, sun.y, 520 * u, [[0, 'rgb(255 226 170 / 1)'], [0.16, 'rgb(255 176 96 / .85)'], [0.5, 'rgb(255 120 70 / .3)'], [1, 'transparent']]);
  c.globalCompositeOperation = 'source-over';

  // Earth: orthographic, Europe under the plane.
  const rad = Math.PI / 180;
  const lat0 = -9 * rad;
  const lon0 = 11 * rad;
  const project = (lon, lat) => {
    const l = lon * rad - lon0;
    const p = lat * rad;
    const z = Math.sin(lat0) * Math.sin(p) + Math.cos(lat0) * Math.cos(p) * Math.cos(l);
    return [ex + R * Math.cos(p) * Math.sin(l), ey - R * (Math.cos(lat0) * Math.sin(p) - Math.sin(lat0) * Math.cos(p) * Math.cos(l)), z];
  };
  c.save();
  c.beginPath();
  c.arc(ex, ey, R, 0, 7);
  c.clip();
  radial(ex, ey, R, [[0, '#050a1c'], [0.7, '#071028'], [0.93, '#0b1a44'], [0.985, '#17398c'], [1, '#4f86f0']]);
  c.beginPath();
  for (const ring of land) {
    let open = false;
    for (const [lon, lat] of ring) {
      let [x, y, z] = project(lon, lat);
      if (z < 0) { // Behind: slide to the limb.
        const d = Math.hypot(x - ex, y - ey);
        x = ex + ((x - ex) / d) * R;
        y = ey + ((y - ey) / d) * R;
      }
      if (open) c.lineTo(x, y); else c.moveTo(x, y);
      open = true;
    }
    c.closePath();
  }
  c.filter = `blur(${5 * u}px)`;
  c.fillStyle = 'rgb(74 112 190 / .24)';
  c.fill('evenodd');
  c.filter = 'none';

  // City lights, redrawn as points so that they stay sharp at this size.
  c.globalCompositeOperation = 'lighter';
  const sprite = document.createElement('canvas');
  sprite.width = sprite.height = 64;
  const s = sprite.getContext('2d');
  const g = s.createRadialGradient(32, 32, 0, 32, 32, 32);
  for (const [at, color] of [[0, 'rgb(255 214 150)'], [0.16, 'rgb(255 170 84 / .7)'], [0.36, 'rgb(255 120 44 / .14)'], [1, 'transparent']]) g.addColorStop(at, color);
  s.fillStyle = g;
  s.fillRect(0, 0, 64, 64);
  for (let j = 0; j < lights.height; j++) {
    for (let i = 0; i < lights.width; i++) {
      const v = lights.data[(j * lights.width + i) * 4] / 255;
      if (v < 0.06) continue;
      for (let n = 0; n < 2; n++) {
        const lon = ((i + random()) / lights.width) * 360 - 180;
        const [x, y, z] = project(lon, 90 - ((j + random()) / lights.height) * 180);
        if (z < 0.03 || x < 0 || x > width || y > height) continue;
        const size = (5 + 13 * random() ** 3) * u * (0.6 + 0.6 * v);
        c.globalAlpha = Math.min(1, (0.2 + 0.6 * v) * (0.25 + 0.75 * random()) * Math.min(1, z * 3));
        c.drawImage(sprite, x - size, y - size, size * 2, size * 2);
      }
    }
  }
  c.globalAlpha = 1;
  // Dawn spilling over the edge of the Earth.
  radial(sun.x, sun.y, 900 * u, [[0, 'rgb(255 170 100 / .8)'], [0.1, 'rgb(255 110 70 / .4)'], [0.4, 'rgb(200 60 90 / .14)'], [1, 'transparent']]);
  c.restore();
  const rim = c.createRadialGradient(sun.x, sun.y, 0, sun.x, sun.y, 2600 * u);
  for (const [at, color] of [[0, '#fff3d6'], [0.14, '#ffb377'], [0.4, 'rgb(150 160 255 / .8)'], [1, 'rgb(90 140 255 / .35)']]) rim.addColorStop(at, color);
  c.strokeStyle = rim;
  c.lineWidth = 5 * u;
  c.beginPath();
  c.arc(ex, ey, R, 0, 7);
  c.stroke();

  // Route: starts at the sun, thickens up to the plane.
  const P = [[sun.x, sun.y - 14 * u], [cx - 400 * u, cy - 60 * u], [cx - 90 * u, cy - 150 * u], [cx + 240 * u, cy - 160 * u]];
  const at = (t, k) => (1 - t) ** 3 * P[0][k] + 3 * (1 - t) ** 2 * t * P[1][k] + 3 * (1 - t) * t * t * P[2][k] + t ** 3 * P[3][k];
  const left = [];
  const right = [];
  for (let i = 0; i <= 200; i++) {
    const t = i / 200;
    const dx = at(t + 0.001, 0) - at(t - 0.001, 0);
    const dy = at(t + 0.001, 1) - at(t - 0.001, 1);
    const d = Math.hypot(dx, dy);
    const w = (7 + 20 * t) * u;
    left.push([at(t, 0) - (dy / d) * w, at(t, 1) + (dx / d) * w]);
    right.unshift([at(t, 0) + (dy / d) * w, at(t, 1) - (dx / d) * w]);
  }
  const route = new Path2D(`M${[...left, ...right].map((p) => p.join(' ')).join('L')}Z`);
  const color = c.createLinearGradient(P[0][0], 0, P[3][0], 0);
  for (const [stop, value] of [[0, '#ffd9a0'], [0.2, '#ff9a3c'], [0.6, '#ff5f6d'], [1, '#ff5f9e']]) color.addColorStop(stop, value);
  c.fillStyle = color;
  c.save();
  c.filter = `blur(${38 * u}px)`;
  c.globalAlpha = 0.6;
  c.fill(route);
  c.restore();
  c.fill(route);
  // The sun hides the start of the route, and the Earth hides the bottom of the sun.
  c.save();
  c.beginPath();
  c.rect(0, 0, width, height);
  c.arc(ex, ey, R, 0, 7);
  c.clip('evenodd');
  c.fillStyle = '#fff6e2';
  c.shadowColor = '#ffc680';
  c.shadowBlur = 50 * u;
  c.beginPath();
  c.arc(sun.x, sun.y - 14 * u, 62 * u, 0, 7);
  c.fill();
  c.restore();

  // Plane of the icon.
  const plane = new Path2D('M62 0L54 -7L40 -9L20 -9L-10 -52L-25 -52L-13 -9L-40 -7L-52 -22L-62 -22L-55 0L-62 22L-52 22L-40 7L-13 9L-25 52L-10 52L20 9L40 9L54 7Z');
  c.save();
  c.translate(P[3][0] + 30 * u, P[3][1]);
  c.rotate(-8 * rad);
  c.scale(5.2 * u, 5.2 * u);
  const metal = c.createLinearGradient(-40, 52, 20, -52);
  for (const [stop, value] of [[0, '#ffd7c4'], [0.42, '#ffffff'], [1, '#e6eeff']]) metal.addColorStop(stop, value);
  c.shadowColor = 'rgb(4 8 28 / .55)';
  c.shadowBlur = 90 * u;
  c.shadowOffsetY = 30 * u;
  c.fillStyle = c.strokeStyle = metal;
  c.lineWidth = 5;
  c.lineJoin = 'round';
  c.stroke(plane);
  c.shadowColor = 'transparent';
  c.fill(plane);
  c.restore();

  // Fine grain instead of the regular dither of the gradients, which shows as a grid once scaled down.
  const pixels = c.getImageData(0, 0, width, height);
  for (let i = 0; i < pixels.data.length; i += 4) {
    const n = (random() + random() - 1) * 2.2;
    for (let k = 0; k < 3; k++) pixels.data[i + k] += n;
  }
  c.putImageData(pixels, 0, 0);

  if (guides) {
    c.strokeStyle = '#0f0';
    c.lineWidth = 6;
    c.strokeRect(...safe);
  }
}

const tmp = await mkdtemp(join(tmpdir(), 'planar-header-'));
const out = guides ? resolve('.') : join(mobile, 'assets/store/app-store/header');
try {
  const { EARTH_LAND_RINGS: land } = await import(pathToFileURL(join(mobile, 'src/components/logbook/earth-land.ts')).href);
  const lights = `data:image/webp;base64,${(await readFile(join(here, 'city-lights.webp'))).toString('base64')}`;
  await mkdir(out, { recursive: true });
  await Promise.all(SIZES.map(async (size) => {
    const html = join(tmp, `${size.name}.html`);
    const png = join(tmp, `${size.name}.png`);
    await writeFile(html, `<!doctype html><meta charset="utf-8"><style>*{margin:0}body{overflow:hidden}canvas{display:block}</style><canvas></canvas><img hidden src="${lights}"><script>
${draw}
onload = () => {
  const img = document.querySelector('img');
  const t = document.createElement('canvas');
  t.width = img.naturalWidth; t.height = img.naturalHeight;
  const c = t.getContext('2d');
  c.drawImage(img, 0, 0);
  draw(${JSON.stringify({ ...size, land, guides })}, c.getImageData(0, 0, t.width, t.height));
};
</script>`);
    await run(chrome, ['--headless=new', '--hide-scrollbars', '--force-device-scale-factor=1', `--user-data-dir=${join(tmp, `chrome-${size.name}`)}`, '--virtual-time-budget=20000',
      `--window-size=${size.width},${size.height}`, `--screenshot=${png}`, pathToFileURL(html).href]);
    // PNG without alpha channel: the only format App Store Connect takes here.
    await run('ffmpeg', ['-v', 'error', '-y', '-i', png, '-pix_fmt', 'rgb24', join(out, `${size.name}-${size.width}x${size.height}.png`)]);
  }));
} finally {
  await rm(tmp, { recursive: true, force: true });
}
