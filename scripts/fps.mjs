// Measures the live view's real frame rate in a browser on this machine.
// Usage: bun scripts/fps.mjs [url] [seconds]
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// Hold one quality tier by default, so the rate does not drift while the
// auto tier moves the resolution during the sample.
const url =
  process.argv[2] || 'http://127.0.0.1:5173/?fishdebug=1&fixtier=0';
const seconds = Number(process.argv[3]) || 6;
const W = Number(process.env.FPS_W) || 1920;
const H = Number(process.env.FPS_H) || 1080;

const candidates = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  `${process.env.LOCALAPPDATA}/Google/Chrome/Application/chrome.exe`,
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
];
const shellDir = path.join(os.homedir(), '.cache', 'puppeteer', 'chrome-headless-shell');
function findShell() {
  if (!fs.existsSync(shellDir)) return null;
  for (const d of fs.readdirSync(shellDir)) {
    const p = path.join(shellDir, d, 'chrome-headless-shell-win64', 'chrome-headless-shell.exe');
    if (fs.existsSync(p)) return p;
  }
  return null;
}
const exe = findShell() || candidates.find((p) => fs.existsSync(p));
if (!exe) {
  console.error('No capture browser found.');
  process.exit(1);
}

const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'aquarium-fps-'));
// Headless Chrome presents at about 15 Hz no matter how fast the scene is, so
// HEADED=1 opens a real window for a true on-screen rate. The window is put
// off screen and occlusion throttling is off, so it does not disturb the user.
const headed = process.env.HEADED === '1';
const browser = await puppeteer.launch({
  executablePath: exe,
  headless: headed ? false : 'new',
  args: [
    ...(headed
      ? [
          '--window-position=80,80',
          '--disable-backgrounding-occluded-windows',
          '--disable-renderer-backgrounding',
          '--disable-features=CalculateNativeWinOcclusion',
        ]
      : []),
    '--hide-scrollbars',
    '--force-device-scale-factor=1',
    '--enable-gpu',
    '--use-angle=d3d11',
    '--enable-unsafe-swiftshader',
    '--ignore-gpu-blocklist',
    `--window-size=${W},${H}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--no-sandbox',
    `--user-data-dir=${profile}`,
  ],
});

const tiers = [];
const errors = [];
try {
  const page = await browser.newPage();
  await page.setViewport({ width: W, height: H, deviceScaleFactor: 1 });
  page.on('console', (m) => {
    const t = m.text();
    if (t.startsWith('quality tier')) tiers.push(t);
    if (m.type() === 'error') errors.push(t.slice(0, 200));
  });
  page.on('pageerror', (e) => errors.push(e.message));

  await page.goto(url, { waitUntil: 'load', timeout: 60000 });
  await page.waitForFunction('typeof window.__viewState === "function"', { timeout: 60000 });
  // Give the tier logic time to settle on this machine.
  await new Promise((r) => setTimeout(r, 10000));

  const deltas = await page.evaluate(async (ms) => {
    const out = [];
    let last = performance.now();
    const end = last + ms;
    await new Promise((resolve) => {
      function tick(t) {
        out.push(t - last);
        last = t;
        if (t >= end) resolve();
        else requestAnimationFrame(tick);
      }
      requestAnimationFrame(tick);
    });
    return out;
  }, seconds * 1000);

  const info = await page.evaluate(() => {
    const c = document.querySelector('canvas');
    const quality = window.__quality || null;
    const gl = c.getContext('webgl2');
    const dbg = gl && gl.getExtension('WEBGL_debug_renderer_info');
    return {
      canvas: [c.width, c.height],
      css: [c.clientWidth, c.clientHeight],
      dpr: devicePixelRatio,
      gpu: dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : null,
      quality,
    };
  });

  const d = deltas.slice(3).sort((a, b) => a - b);
  const at = (p) => d[Math.min(d.length - 1, Math.floor(p * d.length))];
  const mean = d.reduce((a, b) => a + b, 0) / d.length;
  const slow = d.filter((v) => v > 20).length;

  console.log(
    JSON.stringify(
      {
        ...info,
        frames: d.length,
        mode: headed ? 'headed' : 'headless',
        fpsMean: Number((1000 / mean).toFixed(1)),
        fpsMedian: Number((1000 / at(0.5)).toFixed(1)),
        msMedian: Number(at(0.5).toFixed(2)),
        // The 95th-percentile frame TIME. Its inverse is the worst 5% rate,
        // not a 95th-percentile frame rate.
        msP95: Number(at(0.95).toFixed(2)),
        fpsWorst5pct: Number((1000 / at(0.95)).toFixed(1)),
        msMax: Number(at(1).toFixed(2)),
        framesOver20ms: slow,
        // Headless Chrome presents at about 15 Hz even when the scene is
        // faster; use HEADED=1 for a true on-screen rate.
        headlessCap: headed ? null : 'about 15 Hz presentation floor',
        tiers,
        errors,
      },
      null,
      2
    )
  );
} finally {
  await browser.close();
  try {
    fs.rmSync(profile, { recursive: true, force: true });
  } catch {}
}
