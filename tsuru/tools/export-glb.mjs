// Gera um modelo .glb do estado final de cada passo em ../modelos/.
// Uso: node tools/export-glb.mjs
// Requer Playwright (com Chromium). Se a CDN jsDelivr estiver bloqueada,
// defina LOCAL_THREE=/caminho/para/node_modules/three (versão 0.160.0).
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import path from 'node:path';
import fs from 'node:fs';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const here = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.resolve(here, '../modelos');
fs.mkdirSync(outDir, { recursive: true });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage();
page.on('pageerror', e => console.error('pageerror:', e.message));
if (process.env.LOCAL_THREE) await page.route(/cdn\.jsdelivr\.net\/npm\/three@[^/]+\/(.*)$/, r =>
  r.fulfill({ path: path.join(process.env.LOCAL_THREE, r.request().url().replace(/.*three@[^/]+\//, '')), contentType: 'application/javascript' }));
await page.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
await page.goto(pathToFileURL(path.resolve(here, '../index.html')).href);
await page.waitForFunction(() => window.tsuru);
const titles = await page.evaluate(() => window.tsuru.steps);
const slug = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
for (let i = 0; i < titles.length; i++) {
  const b64 = await page.evaluate(i => window.tsuru.exportGLB(i, 1), i);
  const file = path.join(outDir, `passo-${String(i + 1).padStart(2, '0')}-${slug(titles[i])}.glb`);
  fs.writeFileSync(file, Buffer.from(b64, 'base64'));
  console.log(path.relative(process.cwd(), file), fs.statSync(file).size, 'bytes');
}
await browser.close();
