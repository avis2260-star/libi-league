// ייצוא הפלייר ל-PNG חד, מוכן לוואטסאפ ולאינסטגרם.
//
//   node flyers/export-flyer.mjs                       → flyers/out/cup-flyer.png (1080×1350)
//   node flyers/export-flyer.mjs --scale 2             → 2160×2700 (מאסטר להדפסה/ארכיון)
//   node flyers/export-flyer.mjs --data flyers/cup-final.json --out flyers/out/final.png
//
// קובץ ה-JSON הוא מפת שדות → טקסט (ראו flyers/cup-final.example.json).
import { createRequire } from 'node:module';
import { readFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright'); // npm i -D playwright && npx playwright install chromium
const here = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const opt = (name, dflt) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : dflt; };

const scale = Number(opt('scale', '1'));
const out = resolve(opt('out', resolve(here, 'out', 'cup-flyer.png')));
const dataFile = opt('data');
const fields = dataFile ? JSON.parse(readFileSync(resolve(dataFile), 'utf8')) : {};

const url = pathToFileURL(resolve(here, 'cup-flyer.html'));
for (const [k, v] of Object.entries(fields)) url.searchParams.set(k, String(v));

mkdirSync(dirname(out), { recursive: true });
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1080, height: 1350 }, deviceScaleFactor: scale });
  await page.goto(url.href, { waitUntil: 'networkidle' });
  await page.waitForSelector('body[data-ready="1"]', { timeout: 20000 });
  const flyer = page.locator('#flyer');
  await flyer.screenshot({ path: out, type: 'png', animations: 'disabled' });
  console.log(`✔ ${out}  (${1080 * scale}×${1350 * scale})`);
} finally {
  await browser.close();
}
