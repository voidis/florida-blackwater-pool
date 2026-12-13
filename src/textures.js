import * as THREE from 'three';
import { fbm2 } from './noise.js';

// Procedural grain and bump maps. No image assets: everything is generated
// at load, so the pool can be rebuilt from code only. A fixed seed keeps two
// stills comparable.

let texState = 1234567;
const texRnd = () => {
  texState = (texState * 16807) % 2147483647;
  return texState / 2147483647;
};

function canvas2d(size) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  return { canvas, ctx: canvas.getContext('2d') };
}

function normalFromHeight(height, size, strength) {
  const { canvas, ctx } = canvas2d(size);
  const img = ctx.createImageData(size, size);
  const at = (x, y) => height[((y + size) % size) * size + ((x + size) % size)];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (at(x - 1, y) - at(x + 1, y)) * strength;
      const dy = (at(x, y - 1) - at(x, y + 1)) * strength;
      const len = Math.hypot(dx, dy, 1);
      const i = (y * size + x) * 4;
      img.data[i] = ((dx / len) * 0.5 + 0.5) * 255;
      img.data[i + 1] = ((dy / len) * 0.5 + 0.5) * 255;
      img.data[i + 2] = ((1 / len) * 0.5 + 0.5) * 255;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

export function createSandTextures(size = 1024) {
  const height = new Float32Array(size * size);
  const { canvas, ctx } = canvas2d(size);
  const img = ctx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      const blotch = fbm2(x * 0.018, y * 0.018, 4);
      const mid = fbm2(x * 0.11 + 40, y * 0.11 + 8, 3);
      const grain = texRnd();
      height[i] = blotch * 0.45 + mid * 0.2 + grain * 0.35;

      // Pale Florida sand with darker grains and the odd shell chip.
      let r = 0.73 + blotch * 0.06 - mid * 0.03;
      let g = 0.68 + blotch * 0.06 - mid * 0.03;
      let b = 0.55 + blotch * 0.05 - mid * 0.02;
      const shade = 0.8 + grain * 0.3;
      r *= shade;
      g *= shade;
      b *= shade;
      if (grain > 0.985) {
        r *= 0.35;
        g *= 0.33;
        b *= 0.3;
      } else if (grain < 0.012) {
        r = Math.min(1, r * 1.12);
        g = Math.min(1, g * 1.1);
        b = Math.min(1, b * 1.06);
      }
      const o = i * 4;
      img.data[o] = r * 255;
      img.data[o + 1] = g * 255;
      img.data[o + 2] = b * 255;
      img.data[o + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  // Coarse grains and shell chips, 2-5 px wide. The per-pixel grain above is
  // finer than one screen pixel at the camera distance; these survive.
  for (let i = 0; i < 3400; i++) {
    const x = texRnd() * size;
    const y = texRnd() * size;
    const r = 0.6 + texRnd() * 2.0;
    const dark = texRnd() < 0.6;
    ctx.fillStyle = dark
      ? `rgba(58,50,36,${0.12 + texRnd() * 0.28})`
      : `rgba(238,231,205,${0.1 + texRnd() * 0.22})`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  for (let i = 0; i < 90; i++) {
    const x = texRnd() * size;
    const y = texRnd() * size;
    const rx = 1.2 + texRnd() * 2.2;
    const ry = rx * (0.5 + texRnd() * 0.6);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(texRnd() * Math.PI);
    ctx.fillStyle = texRnd() < 0.5
      ? `rgba(70,60,44,${0.2 + texRnd() * 0.3})`
      : `rgba(240,235,214,${0.2 + texRnd() * 0.3})`;
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 8;

  const normalMap = normalFromHeight(height, size, 2.4);
  normalMap.repeat.set(1, 1);

  return { map, normalMap };
}

export function createAlgaeMap(size = 512) {
  const { canvas, ctx } = canvas2d(size);
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      const n = fbm2(x * 0.015 + 7, y * 0.015 + 3, 4);
      const fine = fbm2(x * 0.09, y * 0.09, 3);
      const mask = Math.max(0, n - 0.45) * 2.2;
      const g = 0.3 + fine * 0.25;
      const r = 0.34 + (1 - fine) * 0.2;
      const b = 0.22 + fine * 0.12;
      const o = i * 4;
      img.data[o] = (0.72 + (r - 0.72) * mask) * 255;
      img.data[o + 1] = (0.7 + (g - 0.7) * mask) * 255;
      img.data[o + 2] = (0.66 + (b - 0.66) * mask) * 255;
      img.data[o + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  return tex;
}

export function createGrimeTexture(w = 1024, h = 512) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, w, h);

  // Green algae film along the waterline and the bottom edges.
  const algae = ctx.createLinearGradient(0, 0, 0, h);
  algae.addColorStop(0.0, 'rgba(60,92,52,0.16)');
  algae.addColorStop(0.12, 'rgba(60,92,52,0.02)');
  algae.addColorStop(0.86, 'rgba(64,88,44,0.04)');
  algae.addColorStop(1.0, 'rgba(64,88,44,0.22)');
  ctx.fillStyle = algae;
  ctx.fillRect(0, 0, w, h);

  // Large fingerprints and old wipe marks.
  for (let i = 0; i < 14; i++) {
    const x = texRnd() * w;
    const y = texRnd() * h;
    const rx = 28 + texRnd() * 70;
    const ry = 12 + texRnd() * 40;
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
    g.addColorStop(0, `rgba(228,236,230,${0.06 + texRnd() * 0.06})`);
    g.addColorStop(0.65, 'rgba(222,232,226,0.03)');
    g.addColorStop(1, 'rgba(220,232,226,0)');
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(1, ry / rx);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Hard-water spots, larger and stronger than before.
  for (let i = 0; i < 110; i++) {
    const x = texRnd() * w;
    const y = texRnd() * h;
    const r = 2 + texRnd() * 11;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(236,244,238,${0.05 + texRnd() * 0.06})`);
    g.addColorStop(0.6, 'rgba(226,236,230,0.04)');
    g.addColorStop(1, 'rgba(220,232,226,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Dust specks.
  for (let i = 0; i < 160; i++) {
    ctx.fillStyle = `rgba(235,240,235,${0.1 + texRnd() * 0.16})`;
    ctx.fillRect(texRnd() * w, texRnd() * h, 1, 1);
  }

  // Drips from the top edge.
  for (let i = 0; i < 7; i++) {
    const x = texRnd() * w;
    const len = 18 + texRnd() * 70;
    ctx.strokeStyle = `rgba(225,235,228,${0.05 + texRnd() * 0.05})`;
    ctx.lineWidth = 1 + texRnd() * 2;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + (texRnd() - 0.5) * 4, len);
    ctx.stroke();
  }

  // Fine scratches.
  ctx.lineWidth = 1;
  for (let i = 0; i < 16; i++) {
    const x = texRnd() * w;
    const y = texRnd() * h;
    const len = 20 + texRnd() * 70;
    const a = (texRnd() - 0.5) * 0.6;
    ctx.strokeStyle = `rgba(255,255,255,${0.02 + texRnd() * 0.03})`;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// A dirty waterline: an irregular mineral crust, algae below, dust above.
// The line sits in the middle of the texture and maps to the water height.
export function createWaterlineTexture(w = 1024, h = 128) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(w, h);
  for (let y = 0; y < h; y++) {
    const v = y / (h - 1);
    for (let x = 0; x < w; x++) {
      const line = 0.5 + (fbm2(x * 0.011, 5.3, 3) - 0.5) * 0.18;
      const d = v - line;
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      if (Math.abs(d) < 0.03) {
        const crust = 0.68 + fbm2(x * 0.07, y * 0.09, 3) * 0.32;
        const edge = 1 - Math.abs(d) / 0.03;
        r = 0.8 * crust;
        g = 0.86 * crust;
        b = 0.7 * crust;
        a = 0.9 * edge * (0.4 + fbm2(x * 0.09, 2.1, 2) * 0.6);
      } else if (d > 0) {
        const n = fbm2(x * 0.05, y * 0.11, 3);
        const alg = Math.exp(-d * 13);
        r = 0.2 + n * 0.12;
        g = 0.26 + n * 0.14;
        b = 0.1 + n * 0.06;
        a = 0.85 * alg * (0.35 + n * 0.65);
        // Long vertical stains below the line.
        const streak = fbm2(x * 0.03, 0.5, 2);
        if (streak > 0.6) a = Math.max(a, 0.4 * Math.exp(-d * 4) * (streak - 0.6) * 3);
        if (fbm2(x * 0.4, y * 0.4, 2) > 0.72) a *= 0.55;
      } else {
        const n = fbm2(x * 0.08, y * 0.03, 3);
        const drop = Math.exp(-(-d) * 10);
        r = 0.8;
        g = 0.84;
        b = 0.8;
        a = 0.16 * n * drop;
      }
      a *= Math.min(1, v / 0.12) * Math.min(1, (1 - v) / 0.12);
      const o = (y * w + x) * 4;
      img.data[o] = r * 255;
      img.data[o + 1] = g * 255;
      img.data[o + 2] = b * 255;
      img.data[o + 3] = a * 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

// Glazed pool tile: a grid of square tiles with grout, tonal variation and
// a few mineral stains. Deep green-grey suits the blackwater pool.
export function createPoolTileTexture(size = 512, tiles = 8) {
  const { canvas, ctx } = canvas2d(size);
  const step = size / tiles;
  ctx.fillStyle = '#101614';
  ctx.fillRect(0, 0, size, size);
  for (let ty = 0; ty < tiles; ty++) {
    for (let tx = 0; tx < tiles; tx++) {
      const tone = 0.72 + texRnd() * 0.52;
      const r = 0.30 * tone;
      const g = 0.37 * tone;
      const b = 0.345 * tone;
      const x = tx * step + 2;
      const y = ty * step + 2;
      const w = step - 4;
      const grad = ctx.createLinearGradient(x, y, x, y + w);
      grad.addColorStop(0, `rgb(${(r * 1.12) * 255},${(g * 1.12) * 255},${(b * 1.1) * 255})`);
      grad.addColorStop(0.55, `rgb(${r * 255},${g * 255},${b * 255})`);
      grad.addColorStop(1, `rgb(${(r * 0.82) * 255},${(g * 0.84) * 255},${(b * 0.84) * 255})`);
      ctx.fillStyle = grad;
      ctx.fillRect(x, y, w, w);
      // Bevel highlight along the top and left edges.
      ctx.fillStyle = 'rgba(220,235,225,0.08)';
      ctx.fillRect(x, y, w, 1.5);
      ctx.fillRect(x, y, 1.5, w);
      // Speckle and mineral cloud inside the tile.
      for (let i = 0; i < 12; i++) {
        const px = x + texRnd() * w;
        const py = y + texRnd() * w;
        const a = 0.03 + texRnd() * 0.07;
        ctx.fillStyle = texRnd() < 0.5
          ? `rgba(12,22,18,${a})`
          : `rgba(200,218,205,${a * 0.7})`;
        ctx.fillRect(px, py, 1 + texRnd() * 3, 1 + texRnd() * 2);
      }
    }
  }
  // Broad stains across several tiles.
  for (let i = 0; i < 26; i++) {
    const x = texRnd() * size;
    const y = texRnd() * size;
    const rr = 12 + texRnd() * 60;
    const g = ctx.createRadialGradient(x, y, 0, x, y, rr);
    const dark = texRnd() < 0.6;
    g.addColorStop(0, dark ? 'rgba(10,18,14,0.10)' : 'rgba(180,200,186,0.05)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, rr, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  return tex;
}

export function createStoneNormalMap(size = 512) {
  const height = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      height[i] =
        fbm2(x * 0.02, y * 0.02, 5) * 0.5 +
        fbm2(x * 0.09 + 12, y * 0.09, 3) * 0.3 +
        Math.random() * 0.2;
    }
  }
  const tex = normalFromHeight(height, size, 3.2);
  tex.anisotropy = 4;
  return tex;
}
