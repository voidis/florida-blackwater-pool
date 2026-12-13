import * as THREE from 'three';
import { timeUniform } from './shared.js';

// Suspended particles and mulm. Two point clouds: bright motes that catch the
// light, and dark organic specks. Both drift on a slow sine field.

function makeSprite(size = 64, soft = 2.2) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.35, 'rgba(255,255,255,0.55)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createCloud({ min, max, count, size, color, opacity, blending, seed = 1 }) {
  const positions = new Float32Array(count * 3);
  const base = new Float32Array(count * 3);
  const phase = new Float32Array(count * 3);
  const amp = new Float32Array(count * 3);
  const spr = makeSprite();

  let s = seed;
  const rand = () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };

  for (let i = 0; i < count; i++) {
    const x = min.x + rand() * (max.x - min.x);
    const y = min.y + rand() * (max.y - min.y);
    const z = min.z + rand() * (max.z - min.z);
    base[i * 3] = x;
    base[i * 3 + 1] = y;
    base[i * 3 + 2] = z;
    positions[i * 3] = x;
    positions[i * 3 + 1] = y;
    positions[i * 3 + 2] = z;
    phase[i * 3] = rand() * 6.28;
    phase[i * 3 + 1] = rand() * 6.28;
    phase[i * 3 + 2] = rand() * 6.28;
    amp[i * 3] = 0.008 + rand() * 0.02;
    amp[i * 3 + 1] = 0.004 + rand() * 0.012;
    amp[i * 3 + 2] = 0.008 + rand() * 0.02;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));

  const mat = new THREE.PointsMaterial({
    size,
    map: spr,
    color: new THREE.Color(color),
    transparent: true,
    opacity,
    depthWrite: false,
    blending,
    sizeAttenuation: true,
  });

  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;

  function update(time) {
    const p = geo.attributes.position.array;
    for (let i = 0; i < count; i++) {
      p[i * 3] = base[i * 3] + Math.sin(time * 0.09 + phase[i * 3]) * amp[i * 3];
      p[i * 3 + 1] =
        base[i * 3 + 1] + Math.sin(time * 0.06 + phase[i * 3 + 1]) * amp[i * 3 + 1] + time * 0.0004;
      p[i * 3 + 2] = base[i * 3 + 2] + Math.sin(time * 0.08 + phase[i * 3 + 2]) * amp[i * 3 + 2];
    }
    geo.attributes.position.needsUpdate = true;
  }

  return { points, update };
}

export function createParticles({ min, max }) {
  const group = new THREE.Group();

  const motes = createCloud({
    min,
    max,
    count: 260,
    size: 0.0012,
    color: 0xe6efe4,
    opacity: 0.14,
    blending: THREE.AdditiveBlending,
    seed: 7,
  });
  motes.points.renderOrder = 7;

  const mulm = createCloud({
    min,
    max,
    count: 40,
    size: 0.002,
    color: 0x4a4232,
    opacity: 0.18,
    blending: THREE.NormalBlending,
    seed: 19,
  });
  mulm.points.renderOrder = 6;

  group.add(motes.points, mulm.points);

  return {
    group,
    update(time) {
      motes.update(time);
      mulm.update(time);
      timeUniform.value = time;
    },
  };
}
