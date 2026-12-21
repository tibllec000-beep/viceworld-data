// Uso: node tools/shots.mjs <pasta-saida> [node_modules local opcional]
// Abre a página, mostra cada passo em alguns instantes e salva screenshots.
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
import path from 'node:path';
import fs from 'node:fs';
const out = process.argv[2] || 'shots';
const localThree = process.env.LOCAL_THREE; // pasta node_modules/three (se a CDN estiver bloqueada)
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
page.on('console', m => { if (m.type() === 'error') console.log('console:', m.text()); });
page.on('pageerror', e => console.log('pageerror:', e.message));
if (localThree) await page.route(/cdn\.jsdelivr\.net\/npm\/three@[^/]+\/(.*)$/, (r) => {
  const rel = r.request().url().replace(/.*three@[^/]+\//, '');
  r.fulfill({ path: path.join(localThree, rel), contentType: 'application/javascript' });
});
await page.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
await page.goto(pathToFileURL(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../index.html')).href);
await page.waitForFunction(() => window.tsuru);
const times = (process.env.TIMES || '0.5,1').split(',').map(Number);
const only = process.env.STEPS ? process.env.STEPS.split(',').map(Number) : null;
const n = await page.evaluate(() => window.tsuru.steps.length);
for (let i = 0; i < n; i++) {
  if (only && !only.includes(i + 1)) continue;
  for (const t of times) {
    await page.evaluate(([i, t]) => window.tsuru.show(i, t), [i, t]);
    await page.waitForTimeout(250);
    await page.locator('#stage').screenshot({ path: `${out}/p${String(i + 1).padStart(2, '0')}-${t}.png` });
  }
}
await browser.close();
