// Renders one 4K PNG with a real browser (Edge/Chrome) and records GPU info.
// Override the size with SHOT_W / SHOT_H.
// Usage: bun scripts/shot.mjs [outfile] [url]
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const out = process.argv[2] || 'shots/phase0.png';
const url = process.argv[3] || 'http://127.0.0.1:5173/?shot=1';
const W = Number(process.env.SHOT_W) || 3840;
const H = Number(process.env.SHOT_H) || 2160;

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
console.log('browser:', exe);

fs.mkdirSync(path.dirname(out), { recursive: true });
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'aquarium-shot-'));

const browser = await puppeteer.launch({
  executablePath: exe,
  headless: 'new',
  args: [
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
    '--disable-dev-shm-usage',
    `--user-data-dir=${profile}`,
  ],
});

try {
  const page = await browser.newPage();
  await page.setViewport({ width: W, height: H, deviceScaleFactor: 1 });
  page.on('console', (m) => {
    const t = m.text();
    if (!t.includes('[vite]')) console.log('[page]', m.type(), t);
  });
  page.on('pageerror', (e) => console.error('[page error]', e.message));
  await page.goto(url, { waitUntil: 'load', timeout: 60000 });
  if (process.env.LIVE === '1') {
    // Plain live frame (no ?shot): let the tier logic settle, then capture.
    await new Promise((r) => setTimeout(r, Number(process.env.WAIT_MS) || 8000));
  } else {
    await page.waitForFunction('window.__shotReady === true', { timeout: 180000 });
  }
  const info = await page.evaluate(() => window.__glInfo);
  console.log('GL:', JSON.stringify(info));
  const bench = await page.evaluate(() => window.__bench || null);
  if (bench) console.log('BENCH:', JSON.stringify(bench));

  const canvas = await page.$('canvas');
  const box = await canvas.boundingBox();
  console.log('canvas box:', JSON.stringify(box));

  await page.screenshot({ path: out, type: 'png' });
  console.log('wrote', out);
} finally {
  await browser.close();
  try {
    fs.rmSync(profile, { recursive: true, force: true });
  } catch {}
}
