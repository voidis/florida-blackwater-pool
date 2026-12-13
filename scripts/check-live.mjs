// Live check for drag-to-pan and fish collisions.
// Usage: bun scripts/check-live.mjs [url]
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const url = process.argv[2] || 'http://127.0.0.1:5173/?fishdebug=1';
const W = 1280;
const H = 800;

const candidates = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  `${process.env.LOCALAPPDATA}/Google/Chrome/Application/chrome.exe`,
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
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

const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'aquarium-check-'));
const browser = await puppeteer.launch({
  executablePath: exe,
  headless: 'new',
  args: [
    '--hide-scrollbars',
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

const errors = [];
try {
  const page = await browser.newPage();
  await page.setViewport({ width: W, height: H, deviceScaleFactor: 1 });
  page.on('console', (m) => {
    const t = m.text();
    if (m.type() === 'error' || t.includes('THREE.')) console.log('[page]', m.type(), t.slice(0, 300));
    if (m.type() === 'error') errors.push(t.slice(0, 300));
  });
  page.on('pageerror', (e) => {
    console.log('[page error]', e.message);
    errors.push(e.message);
  });

  await page.goto(url, { waitUntil: 'load', timeout: 60000 });
  await page.waitForFunction('typeof window.__fishState === "function"', { timeout: 60000 });
  // Let the opening tier and the first poses settle.
  await new Promise((r) => setTimeout(r, 2500));

  const before = await page.evaluate(() => window.__viewState());
  const canvas = await page.$('canvas');
  const box = await canvas.boundingBox();
  const cx = box.x + box.width * 0.62;
  const cy = box.y + box.height * 0.5;

  // Grab and pull the scene left: grab-style pan moves the camera right.
  await page.mouse.move(cx, cy);
  await page.mouse.down({ button: 'left' });
  for (let i = 1; i <= 12; i++) {
    await page.mouse.move(cx - i * 24, cy, { steps: 1 });
    await new Promise((r) => setTimeout(r, 16));
  }
  await page.mouse.up({ button: 'left' });
  await new Promise((r) => setTimeout(r, 900));
  const after = await page.evaluate(() => window.__viewState());

  // Sample the fish for six seconds and check every capsule pair.
  const samples = [];
  const t0 = Date.now();
  while (Date.now() - t0 < 6000) {
    samples.push(await page.evaluate(() => window.__fishState()));
    await new Promise((r) => setTimeout(r, 120));
  }

  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const len = (a) => Math.hypot(a[0], a[1], a[2]);
  function closest(p1, q1, p2, q2) {
    const d1 = sub(q1, p1);
    const d2 = sub(q2, p2);
    const r = sub(p1, p2);
    const a = dot(d1, d1);
    const e = dot(d2, d2);
    const f = dot(d2, r);
    let s = 0;
    let t = 0;
    if (a <= 1e-9 && e <= 1e-9) {
      return [p1, p2];
    }
    if (a <= 1e-9) {
      s = 0;
      t = clamp(f / e, 0, 1);
    } else {
      const c = dot(d1, r);
      if (e <= 1e-9) {
        t = 0;
        s = clamp(-c / a, 0, 1);
      } else {
        const b = dot(d1, d2);
        const denom = a * e - b * b;
        s = denom !== 0 ? clamp((b * f - c * e) / denom, 0, 1) : 0;
        t = (b * s + f) / e;
        if (t < 0) {
          t = 0;
          s = clamp(-c / a, 0, 1);
        } else if (t > 1) {
          t = 1;
          s = clamp((b - c) / a, 0, 1);
        }
      }
    }
    return [
      [p1[0] + d1[0] * s, p1[1] + d1[1] * s, p1[2] + d1[2] * s],
      [p2[0] + d2[0] * t, p2[1] + d2[1] * t, p2[2] + d2[2] * t],
    ];
  }

  let minGap = Infinity;
  let worstPair = null;
  let outOfBounds = 0;
  let maxSpeed = 0;
  let speciesCount = {};
  for (const fish of samples) {
    for (const f of fish) speciesCount[f.species] = (speciesCount[f.species] || 0) + 1;
  }
  for (const fish of samples) {
    for (const f of fish) {
      const [x, y, z] = f.pos;
      if (Math.abs(x) > 1.93 || y < 0.11 || y > 0.81 || Math.abs(z) > 1.31) outOfBounds++;
      maxSpeed = Math.max(maxSpeed, f.speed);
    }
    for (let i = 0; i < fish.length; i++) {
      const a = fish[i];
      const a0 = [a.pos[0] - a.heading[0] * a.halfLength, a.pos[1] - a.heading[1] * a.halfLength, a.pos[2] - a.heading[2] * a.halfLength];
      const a1 = [a.pos[0] + a.heading[0] * a.halfLength, a.pos[1] + a.heading[1] * a.halfLength, a.pos[2] + a.heading[2] * a.halfLength];
      for (let j = i + 1; j < fish.length; j++) {
        const b = fish[j];
        const b0 = [b.pos[0] - b.heading[0] * b.halfLength, b.pos[1] - b.heading[1] * b.halfLength, b.pos[2] - b.heading[2] * b.halfLength];
        const b1 = [b.pos[0] + b.heading[0] * b.halfLength, b.pos[1] + b.heading[1] * b.halfLength, b.pos[2] + b.heading[2] * b.halfLength];
        const [ca, cb] = closest(a0, a1, b0, b1);
        const gap = len(sub(ca, cb)) - (a.radius + b.radius);
        if (gap < minGap) {
          minGap = gap;
          worstPair = [a.species, b.species];
        }
      }
    }
  }

  const counts = Object.fromEntries(Object.entries(speciesCount).map(([k, v]) => [k, v / samples.length]));
  console.log(
    JSON.stringify(
      {
        panBefore: Number(before.pan.toFixed(3)),
        panAfter: Number(after.pan.toFixed(3)),
        panTarget: Number(after.panTarget.toFixed(3)),
        cameraXBefore: Number(before.pos[0].toFixed(3)),
        cameraXAfter: Number(after.pos[0].toFixed(3)),
        focusBefore: Number((before.focus || 0).toFixed(3)),
        focusAfter: Number((after.focus || 0).toFixed(3)),
        samples: samples.length,
        counts,
        minGap: Number(minGap.toFixed(4)),
        worstPair,
        outOfBounds,
        maxSpeed: Number(maxSpeed.toFixed(2)),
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
