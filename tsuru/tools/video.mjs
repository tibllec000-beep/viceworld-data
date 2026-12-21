// Renderiza o tutorial do tsuru como vídeo MP4, quadro a quadro.
// Uso: node tools/video.mjs [largura] [altura] [saida.mp4] [cor do papel] [velocidade] [cenário]
//   cor do papel: shu | ai | kin | midori | momo (rosa);  cenário: simples | praca
//   velocidade 1 = ritmo de aula; 2 = ritmo de redes sociais (≈ 50 s)
//   node tools/video.mjs 1280 720  videos/tsuru-tutorial.mp4
//   node tools/video.mjs 720  1280 videos/tsuru-tutorial-vertical.mp4
// Requer Playwright (Chromium) e ffmpeg. Se a CDN jsDelivr estiver bloqueada,
// defina LOCAL_THREE=/caminho/para/node_modules/three (versão 0.160.0).
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import path from 'node:path';
import fs from 'node:fs';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const W = +(process.argv[2] || 1280), H = +(process.argv[3] || 720);
const out = path.resolve(process.argv[4] || 'videos/tsuru-tutorial.mp4');
const paper = process.argv[5] || 'shu';
const SPEED = +(process.argv[6] || 1);
const CENARIO = process.argv[7] || 'simples';   // cenário da abertura e do final: simples | praca
const FPS = 30, SLOW = 1.15 / SPEED;        // 1.15: um pouco mais lento que a página, para dar tempo de acompanhar
const BLEND = 1.6 / SPEED;                  // tempo da transição de câmera entre passos
fs.mkdirSync(path.dirname(out), { recursive: true });

const here = path.dirname(fileURLToPath(import.meta.url));
// RENDER_GPU=1 usa a placa de vídeo do computador (Windows: Direct3D 11); sem ele, renderiza na CPU (SwiftShader)
const GL_ARGS = process.env.RENDER_GPU
  ? ['--use-angle=' + (process.platform === 'win32' ? 'd3d11' : 'default'), '--enable-gpu', '--ignore-gpu-blocklist']
  : ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'];
const browser = await chromium.launch({ args: GL_ARGS });
const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
page.on('pageerror', e => console.error('pageerror:', e.message));
if (process.env.LOCAL_THREE) await page.route(/cdn\.jsdelivr\.net\/npm\/three@[^/]+\/(.*)$/, r =>
  r.fulfill({ path: path.join(process.env.LOCAL_THREE, r.request().url().replace(/.*three@[^/]+\//, '')), contentType: 'application/javascript' }));
await page.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
await page.goto(pathToFileURL(path.resolve(here, '../index.html')).href);
await page.waitForFunction(() => window.tsuru);
// só o palco 3D, ocupando a tela toda
await page.addStyleTag({ content: `.top,.panel,.badge,.hint{display:none!important} .app{display:block!important} .stage{position:fixed!important;inset:0!important;height:auto!important}` });
await page.evaluate(o => { window.CENAS_OPTS = o; }, { paper, cenario: CENARIO });
await page.addScriptTag({ path: path.resolve(here, 'cenas.js') });   // personagens da abertura e do final
await page.waitForTimeout(300);
const meta = await page.evaluate(() => ({ titles: window.tsuru.steps, durs: window.tsuru.durations, texts: window.tsuru.texts, views: window.tsuru.views }));
const N = meta.titles.length;

// Composição: quadro 3D + legendas desenhadas num canvas 2D, devolvido como JPEG.
await page.evaluate(() => {
  const vc = document.createElement('canvas'), g = vc.getContext('2d');
  const wrap = (text, maxW) => {
    const words = text.split(' '), lines = []; let line = '';
    for (const w of words) { const t = line ? line + ' ' + w : w; if (g.measureText(t).width > maxW && line) { lines.push(line); line = w; } else line = t; }
    if (line) lines.push(line); return lines;
  };
  const rr = (x, y, w, h, r) => { g.beginPath(); g.roundRect(x, y, w, h, r); };
  window.__shot = (i, t, cam, cap) => {
    if (cam.scene) window.cenas.render(cam.scene, cam.st); else window.tsuru.videoFrame(i, t, cam);
    const src = document.querySelector('#stage canvas');
    const W = src.width, H = src.height, u = Math.min(W, H) / 720, portrait = H > W;
    vc.width = W; vc.height = H;
    const sky = g.createLinearGradient(0, 0, 0, H); sky.addColorStop(0, '#1f4238'); sky.addColorStop(1, '#2d5a4c');
    g.fillStyle = sky; g.fillRect(0, 0, W, H);   // o canvas 3D é transparente; o céu tem a cor da névoa
    g.drawImage(src, 0, 0);
    const M = 36 * u;
    if (cap.dim) { g.fillStyle = `rgba(10,14,20,${0.55 * cap.dim})`; g.fillRect(0, 0, W, H); }
    g.globalAlpha = cap.alpha ?? 1;
    g.shadowColor = 'rgba(0,0,0,.55)'; g.shadowBlur = 10 * u; g.fillStyle = '#fff';
    if (cap.card) {
      g.textAlign = 'center';
      g.font = `700 ${120 * u}px "IPAGothic", sans-serif`; g.fillText('鶴', W / 2, H / 2 - 40 * u);
      g.font = `700 ${(portrait ? 50 : 56) * u}px "Inter Display", "Inter", sans-serif`; g.fillText(cap.card, W / 2, H / 2 + 50 * u);
      g.font = `500 ${24 * u}px "Inter", sans-serif`; g.fillStyle = 'rgba(255,255,255,.85)';
      wrap(cap.sub, W - 2 * M).forEach((l, k) => g.fillText(l, W / 2, H / 2 + (95 + k * 34) * u));
      g.textAlign = 'left';
    }
    if (cap.title) {
      g.font = `600 ${17 * u}px "DejaVu Sans Mono", monospace`; g.fillStyle = 'rgba(255,255,255,.85)';
      g.fillText(cap.kicker, M, M + 14 * u);
      g.font = `700 ${(portrait ? 40 : 44) * u}px "Inter Display", "Inter", sans-serif`; g.fillStyle = '#fff';
      g.fillText(cap.title, M, M + 62 * u);
    }
    g.shadowBlur = 0;
    if (cap.text) {
      g.font = `500 ${(portrait ? 25 : 23) * u}px "Inter", sans-serif`;
      const maxW = Math.min(W - 2 * M - 40 * u, 980 * u), lines = wrap(cap.text, maxW), lh = 33 * u;
      const bh = lines.length * lh + 30 * u, bw = Math.max(...lines.map(l => g.measureText(l).width)) + 40 * u;
      const bx = (W - bw) / 2, by = H - M - bh - 10 * u;
      g.fillStyle = 'rgba(12,17,24,.72)'; rr(bx, by, bw, bh, 12 * u); g.fill();
      g.fillStyle = '#fff'; g.textAlign = 'center';
      lines.forEach((l, k) => g.fillText(l, W / 2, by + 15 * u + (k + 0.78) * lh));
      g.textAlign = 'left';
    }
    g.globalAlpha = 1;
    if (cap.big) {   // legenda grande, estilo redes sociais, com contorno e entrada em "pop"
      const sz = (portrait ? 60 : 54) * u, k = cap.bigPop ?? 1;
      g.font = `800 ${sz}px "Inter Display", "Inter", sans-serif`;
      const lines = wrap(cap.big, W - 2 * M - 20 * u), cy = H * (portrait ? 0.15 : 0.13);
      g.save(); g.translate(W / 2, cy); g.scale(k, k);
      g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
      lines.forEach((l, j) => {
        const y = (j - (lines.length - 1) / 2) * sz * 1.12;
        g.lineWidth = 11 * u; g.strokeStyle = '#1d2340'; g.strokeText(l, 0, y);
        g.fillStyle = j === lines.length - 1 && cap.accent ? '#ffd34d' : '#ffffff'; g.fillText(l, 0, y);
      });
      g.restore(); g.textAlign = 'left'; g.textBaseline = 'alphabetic';
    }
    if (cap.flash) { g.fillStyle = `rgba(255,255,255,${cap.flash})`; g.fillRect(0, 0, W, H); }
    if (cap.progress != null) {
      g.fillStyle = 'rgba(255,255,255,.25)'; g.fillRect(0, H - 5 * u, W, 5 * u);
      g.fillStyle = '#f3c969'; g.fillRect(0, H - 5 * u, W * cap.progress, 5 * u);
    }
    return vc.toDataURL('image/jpeg', 0.93).slice(23);
  };
});

// ---------- roteiro ----------
const ease = x => x * x * (3 - 2 * x), clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const shots = [];   // cada item: função (k, n) -> [i, t, cam, cap]
const add = (seconds, fn) => shots.push({ n: Math.round(seconds * FPS), fn });
const sway = s => Math.sin(s * 0.35) * 0.22;           // balanço lento da câmera
let clock = 0;
const total = () => shots.reduce((a, s) => a + s.n, 0);

// abertura com personagem: legendas em três tempos, "pop" a cada troca
const bigPop = (t, a) => Math.min(1, 0.6 + 0.4 * Math.sin(Math.min(1, (t - a) / 0.22) * Math.PI / 2) + Math.sin(Math.min(1, (t - a) / 0.22) * Math.PI) * 0.08);
const INTRO = [[0.15, 'Quer dar um presente pro seu amigo?'], [2.1, 'E não sabe o quê?'], [3.3, 'Faça um tsuru de origami!', true]];
const OUTRO = [[0.1, 'Feito à mão, com carinho'], [2.7, 'O presente perfeito!'], [4.6, 'Agora é a sua vez!', true]];
const bigAt = (list, t) => { let cur = null; for (const c of list) if (t >= c[0]) cur = c; return cur && { big: cur[1], accent: !!cur[2], bigPop: bigPop(t, cur[0]) }; };
add(5.0, (k, n) => { const st = k / FPS; return [0, 0, { scene: 'intro', st }, { ...(bigAt(INTRO, st) || {}), flash: Math.max(0, (st - 4.75) / 0.25) }]; });
let prevView = meta.views[0];
for (let i = 0; i < N; i++) {
  const from = prevView, dur = meta.durs[i] * SLOW;
  const cap = a => ({ kicker: `PASSO ${String(i + 1).padStart(2, '0')} / ${N}`, title: meta.titles[i], text: meta.texts[i], alpha: a });
  // afasta a câmera onde o modelo é largo para o quadro (papel aberto no vertical) ou encosta na legenda
  const zoom = H > W ? (meta.views[i] === 'flat' ? 1.32 : meta.views[i] === 'base' ? 1.12 : 1.05) : (meta.views[i] === 'base' ? 1.25 : meta.views[i] === 'flat' ? 1.18 : 1.04);
  const cam = (s, blend) => ({ from, blend, yaw: sway(s), paper, zoom, dy: H > W ? 0.35 : 0.4 });
  const pre = Math.max(0.35, 1.0 / SPEED), post = Math.max(0.45, 1.1 / SPEED);
  add(pre, (k, n) => { const s = (clock += 1 / FPS); return [i, 0, cam(s, (k / FPS) / BLEND), { ...cap(Math.min(1, k / 9)), progress: i / N, flash: i === 0 ? Math.max(0, 1 - k / 8) : 0 }]; });
  add(dur, (k, n) => { const s = (clock += 1 / FPS); return [i, k / (n - 1), cam(s, (pre + k / FPS) / BLEND), { ...cap(1), progress: (i + k / n) / N }]; });
  add(post, (k, n) => { const s = (clock += 1 / FPS); return [i, 1, cam(s, 1), { ...cap(1), progress: (i + 1) / N }]; });
  prevView = meta.views[i];
}
// o tsuru pronto girando, depois a cena final com os personagens
add(Math.max(2.2, 3.4 / SPEED), (k, n) => [N - 1, 1, { yaw: sway(clock) + ease(k / (n - 1)) * Math.PI, flap: Math.sin(k / FPS * 1.6) * 0.1, paper, dy: H > W ? 0.35 : 0.3 },
  { title: 'Pronto!', kicker: 'TSURU DE ORIGAMI', alpha: 1, progress: 1, flash: Math.max(0, (k - n + 6) / 6) }]);
add(6.5, (k, n) => { const st = k / FPS; return [0, 0, { scene: 'outro', st }, { ...(bigAt(OUTRO, st) || {}), flash: Math.max(0, 1 - k / 8) }]; });

// ---------- renderização ----------
const frames = total();
console.log(`${W}×${H}, ${frames} quadros (${(frames / FPS).toFixed(1)} s) → ${path.relative(process.cwd(), out)}`);
const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', '-',
  '-c:v', 'libx264', '-preset', 'slow', '-crf', '20', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', out], { stdio: ['pipe', 'inherit', 'inherit'] });
let done = 0;
for (const s of shots) for (let k = 0; k < s.n; k++) {
  const [i, t, cam, cap] = s.fn(k, s.n);
  const b64 = await page.evaluate(([i, t, cam, cap]) => window.__shot(i, t, cam, cap), [i, t, cam, cap]);
  if (!ff.stdin.write(Buffer.from(b64, 'base64'))) await new Promise(r => ff.stdin.once('drain', r));
  if (++done % 300 === 0) console.log(`  ${done}/${frames}`);
}
ff.stdin.end();
await new Promise((res, rej) => ff.on('close', c => c === 0 ? res() : rej(new Error('ffmpeg saiu com código ' + c))));
await browser.close();
console.log('ok', (fs.statSync(out).size / 1e6).toFixed(1), 'MB');
