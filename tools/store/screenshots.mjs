/**
 * Frames the captures of the app for the App Store, in both sizes and both languages.
 *
 *   node tools/store/screenshots.mjs <folder with fr/ and en/ captures>
 *
 * Captures are PNG files of a 6.9" iPhone (1320 × 2868), named like the shots below. They must come
 * from a simulated flight and invented data, without airline logos or aircraft photos.
 * Side by side, the images make one sky, from sunrise to night, crossed by one route.
 * The simulator leaves the Dynamic Island out of its captures: the frame draws it.
 * Needs Google Chrome (or CHROME=path) and ffmpeg.
 */
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { promisify } from 'node:util';

const run = promisify(execFile);
const here = dirname(fileURLToPath(import.meta.url));
const out = resolve(here, '../../apps/mobile/assets/store/app-store');
const chrome = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const source = process.argv[2] && resolve(process.argv[2]);
if (!source) throw new Error('Usage: node tools/store/screenshots.mjs <folder with fr/ and en/>');

const SHOTS = [
  { name: 'inflight-map', fr: ['Ton vol, même<br>en mode avion', 'Suis ta position sans réseau'], en: ['Your flight, even<br>in airplane mode', 'Follow it without a network'] },
  { name: 'cockpit', fr: ['Prends la vue<br>cockpit', 'Vitesse, altitude et cap en direct'], en: ['Take the<br>cockpit view', 'Live speed, altitude and heading'] },
  { name: 'flight', fr: ['Tout ton vol<br>d’un coup d’œil', 'Horaires, retard, terminal, porte'], en: ['Your whole flight<br>at a glance', 'Times, delay, terminal, gate'] },
  { name: 'lock-screen', fr: ['L’arrivée, sans<br>déverrouiller', 'Écran verrouillé et Dynamic Island'], en: ['Arrival time,<br>without unlocking', 'Lock Screen and Dynamic Island'] },
  { name: 'logbook', fr: ['Tous tes vols<br>sur un globe', 'Un carnet qui se remplit tout seul'], en: ['Every flight<br>on a globe', 'A logbook that fills itself in'] },
  { name: 'stickers', fr: ['Collectionne<br>les avions', 'Un sticker par type d’avion'], en: ['Collect<br>the planes', 'One sticker per aircraft type'] },
  { name: 'friends', fr: ['Tes amis<br>dans le ciel', 'Vols chiffrés, sans compte'], en: ['Your friends<br>in the sky', 'Encrypted flights, no account'] },
];
/** App Store Connect: "iPhone with Dynamic Island", large (6.9") and medium (6.3", the required one). */
const SIZES = [{ folder: '6.9', width: 1320, height: 2868 }, { folder: '6.3', width: 1206, height: 2622 }];

const W = 1320;
const H = 2868;
/** Height of the route at each edge between two images, and at both ends: it goes behind the phones. */
const ROUTE = [2250, 1560, 1180, 960, 900, 980, 1240, 1760];

function route() {
  const slope = (i) => (ROUTE[Math.min(i + 1, ROUTE.length - 1)] - ROUTE[Math.max(i - 1, 0)]) / 2;
  let d = `M0 ${ROUTE[0]}`;
  for (let i = 0; i < ROUTE.length - 1; i++) {
    d += ` C${(i + 1 / 3) * W} ${ROUTE[i] + slope(i) / 3} ${(i + 2 / 3) * W} ${ROUTE[i + 1] - slope(i + 1) / 3} ${(i + 1) * W} ${ROUTE[i + 1]}`;
  }
  return d;
}

function page(shot, index, locale, width) {
  const total = W * SHOTS.length;
  const [title, line] = shot[locale];
  const url = (path) => pathToFileURL(path).href;
  return `<!doctype html><html lang="${locale}"><meta charset="utf-8"><style>
@font-face { font-family: Display; src: url("${url(join(here, 'display.woff2'))}"); font-weight: 100 1000; }
* { margin: 0; box-sizing: border-box; }
html { zoom: ${width / W}; overflow: hidden; background: #070b18; }
body { position: relative; width: ${W}px; height: ${H + 4}px; overflow: hidden; color: #fff; text-align: center; font-family: Display, sans-serif; }
.sky { position: absolute; top: 0; left: ${-index * W}px; width: ${total}px; height: 100%;
  background: linear-gradient(180deg, rgb(7 11 24 / .34), transparent 34%, rgb(7 11 24 / .28)),
    linear-gradient(90deg, #d9572f 0%, #d2475f 13%, #8a3f86 26%, #2f5fd0 42%, #1b4aa6 56%, #142f6e 72%, #0e1a3c 87%, #0a1129 100%); }
svg { position: absolute; inset: 0; }
h1 { position: relative; padding-top: 178px; font-size: 128px; line-height: 1.02; letter-spacing: -.02em; font-weight: 700; }
p { position: relative; margin-top: 34px; font-size: 54px; line-height: 1.2; font-weight: 500; opacity: .9; }
.phone { position: absolute; top: 690px; left: 50%; width: 1068px; transform: translateX(-50%); padding: 22px; border-radius: 172px;
  background: #0b0d12; box-shadow: 0 0 0 5px #4a5063, 0 60px 130px rgb(3 6 18 / .5); }
.phone::after { content: ''; position: absolute; top: 57px; left: 50%; width: 220px; height: 85px; transform: translateX(-50%); border-radius: 43px; background: #000; }
.phone img { display: block; width: 100%; border-radius: 150px; }
</style><body><div class="sky"><svg width="${total}" height="${H + 4}" fill="none" stroke="#fff" stroke-linecap="round">
<path d="${route()}" stroke-width="9" stroke-dasharray="2 34" opacity=".8"/></svg></div>
<h1>${title}</h1><p>${line}</p><div class="phone"><img src="${url(join(source, locale, `${shot.name}.png`))}"></div></body></html>`;
}

const tmp = await mkdtemp(join(tmpdir(), 'planar-store-'));
async function render(shot, index, locale, { folder, width, height }) {
  const id = `${locale}-${folder}-${index}`;
  await writeFile(join(tmp, `${id}.html`), page(shot, index, locale, width));
  await run(chrome, ['--headless=new', '--hide-scrollbars', '--allow-file-access-from-files', '--force-device-scale-factor=1', `--user-data-dir=${join(tmp, `chrome-${id}`)}`,
    '--virtual-time-budget=4000', `--window-size=${width},${height}`, `--screenshot=${join(tmp, `${id}.png`)}`, pathToFileURL(join(tmp, `${id}.html`)).href]);
  const file = join(out, locale, folder, `${String(index + 1).padStart(2, '0')}-${shot.name}.jpg`);
  // JPEG: a third of the weight, and no alpha channel, which App Store Connect refuses.
  await run('ffmpeg', ['-v', 'error', '-y', '-i', join(tmp, `${id}.png`), '-pix_fmt', 'yuvj444p', '-q:v', '2', file]);
}

try {
  const jobs = [];
  for (const locale of ['fr', 'en']) {
    for (const size of SIZES) {
      const folder = join(out, locale, size.folder);
      await mkdir(folder, { recursive: true });
      for (const name of await readdir(folder)) if (/^\d\d-.*\.(png|jpg)$/.test(name)) await rm(join(folder, name));
      SHOTS.forEach((shot, index) => {
        if (!existsSync(join(source, locale, `${shot.name}.png`))) throw new Error(`Missing capture: ${locale}/${shot.name}.png`);
        jobs.push(() => render(shot, index, locale, size));
      });
    }
  }
  await Promise.all(Array.from({ length: 4 }, async () => { for (let job; (job = jobs.shift()); ) await job(); }));
} finally {
  await rm(tmp, { recursive: true, force: true });
}
