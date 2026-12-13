import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { timeUniform } from './shared.js';

// Everglades planting: sawgrass (Cladium jamaicense) clumps and coontail
// (Ceratophyllum demersum) beds. Both are native to the Everglades.
// Blades grow in uneven clumps, lean, cross and brown at the tips, so no two
// plants read as the same stamp.

function hash(n) {
  const s = Math.sin(n * 127.1) * 43758.5453;
  return s - Math.floor(s);
}

// A sawgrass blade: a folded ribbon, not a flat card. The centre rib sits
// forward of the two edges, so the blade has two facets that catch the light
// and a visible ridge from the side.
function sawBladeGeometry({ length, width, bend, droop = 0, twist = 0, segments = 16 }) {
  const cols = 3;
  const verts = [];
  const uvs = [];
  const faces = [];
  for (let r = 0; r <= segments; r++) {
    const t = r / segments;
    const y = t * length;
    const taper = t < 0.72 ? 1 : 1 - Math.pow((t - 0.72) / 0.28, 1.1) * 0.97;
    const arch = bend * t * t + droop * Math.pow(t, 3);
    const a = twist * 0.12 + t * 0.55;
    for (let c = 0; c < cols; c++) {
      const u = c / (cols - 1) - 0.5;
      const x0 = u * width * taper;
      const z0 = (c === 1 ? width * taper * 0.36 : 0) + (c === 0 || c === 2 ? -width * taper * 0.04 : 0);
      verts.push(
        x0 * Math.cos(a) - (arch + z0) * Math.sin(a) * 0.2,
        y,
        arch + z0 + x0 * Math.sin(a) * 0.45
      );
      uvs.push(c / (cols - 1), t);
    }
  }
  for (let r = 0; r < segments; r++) {
    for (let c = 0; c < cols - 1; c++) {
      const i0 = r * cols + c;
      faces.push(i0, i0 + cols + 1, i0 + 1, i0, i0 + cols, i0 + cols + 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(faces);
  geo.computeVertexNormals();
  return geo;
}

// Coontail: a thin stem with whorls of fine forked leaves. The whorl spacing,
// leaf count and leaf length change up the stem, so the plant looks tangled.
function coontailGeometry({ height, seed }) {
  const parts = [];
  const drift = (hash(seed + 2.7) - 0.5) * 0.1;
  const stem = new THREE.PlaneGeometry(0.0022, height, 1, 10);
  stem.translate(0, height / 2, 0);
  const sp = stem.attributes.position;
  for (let i = 0; i < sp.count; i++) {
    const t = sp.getY(i) / height;
    sp.setX(i, Math.sin(t * 2.2 + seed) * 0.016 * t + drift * t * t);
  }
  parts.push(stem);

  let y = 0.012;
  while (y < height - 0.01) {
    const t = y / height;
    const sx = Math.sin(t * 2.2 + seed) * 0.016 * t + drift * t * t;
          const n = 6 + Math.floor(hash(seed + y * 29.0) * 5);
    for (let i = 0; i < n; i++) {
      const len = 0.014 + hash(seed + y * 41.0 + i * 2.7) * 0.036;
      const leaf = new THREE.PlaneGeometry(0.0018, len, 1, 2);
      leaf.translate(0, len / 2, 0);
      const angle = (i / n) * Math.PI * 2 + hash(seed + y * 7.0) * 2.0 + i * 0.4;
      const tilt = -(Math.PI / 2 - 0.42 - hash(seed + y * 13.0 + i * 3.1) * 0.48);
      const m = new THREE.Matrix4().makeRotationZ(tilt);
      m.premultiply(new THREE.Matrix4().makeRotationY(angle));
      m.setPosition(sx, y, 0);
      leaf.applyMatrix4(m);
      parts.push(leaf);
    }
    y += 0.012 + hash(seed + y * 19.0) * 0.012;
  }
  return mergeGeometries(parts, false);
}

// Per-vertex colour plus a sway weight that follows the plant height, so a
// whole clump bends together instead of each leaf flapping on its own.
const DEAD = new THREE.Color(0x6a5a2a);

function paint(geo, base, tip, seed, height, baseY, age) {
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const sway = new Float32Array(pos.count);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const t = THREE.MathUtils.clamp((pos.getY(i) - baseY) / height, 0, 1);
    c.copy(base).lerp(tip, Math.pow(t, 0.8));
    if (age > 0.86) c.lerp(DEAD, 0.35 + (age - 0.86) * 2.2);
    else if (age < 0.12) c.multiplyScalar(0.82);
    const blotch = 0.86 + hash(seed + i * 0.37) * 0.28;
    colors[i * 3] = c.r * blotch;
    colors[i * 3 + 1] = c.g * blotch;
    colors[i * 3 + 2] = c.b * blotch;
    sway[i] = t;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setAttribute('aSway', new THREE.BufferAttribute(sway, 1));
}

// A field of small clumps. Picking a clump first leaves real gaps between
// tufts instead of an even row of stems.
function clumpField(clumps, seed) {
  return (r, r2, r3) => {
    const c = clumps[Math.floor(hash(seed + r * 71.0) * clumps.length) % clumps.length];
    const a = hash(seed + r2 * 43.0) * Math.PI * 2;
    const rad = Math.pow(hash(seed + r3 * 59.0), 0.55) * c.r;
    return { x: c.x + Math.cos(a) * rad, z: c.z + Math.sin(a) * rad * 0.72 };
  };
}

function buildSawgrass({
  count,
  seed,
  lengthRange,
  widthRange,
  bendRange,
  place,
  palette,
  sandHeightAt,
}) {
  const parts = [];
  for (let i = 0; i < count; i++) {
    const r = hash(seed + i * 3.17);
    const r2 = hash(seed + i * 7.71 + 1.7);
    const r3 = hash(seed + i * 1.93 + 4.1);
    const r4 = hash(seed + i * 11.3 + 2.9);
    const r5 = hash(seed + i * 17.9 + 0.3);
    const len = THREE.MathUtils.lerp(lengthRange[0], lengthRange[1], r) * (0.8 + r4 * 0.45);
    const droopy = r5 < 0.3;
    const geo = sawBladeGeometry({
      length: len,
      width: THREE.MathUtils.lerp(widthRange[0], widthRange[1], r2) * (0.85 + r5 * 0.3),
      bend: THREE.MathUtils.lerp(bendRange[0], bendRange[1], r3) * (droopy ? 1.7 : 0.8),
      droop: droopy ? 0.05 + r4 * 0.12 : 0.005 + r3 * 0.03,
      twist: r2 * 6.28,
    });
    const p = place(r, r2, r3, r4);
    const y = sandHeightAt(p.x, p.z) + 0.003;
    const leanX = (hash(seed + i * 23.7) - 0.5) * 0.8;
    const leanZ = (hash(seed + i * 29.1) - 0.5) * 0.8;
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(p.x, y, p.z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(leanX, r2 * 6.28, leanZ)),
      new THREE.Vector3(1, 1, 1)
    );
    geo.applyMatrix4(m);
    const tint = 0.86 + r3 * 0.26;
    paint(
      geo,
      palette[0].clone().multiplyScalar(tint),
      palette[1].clone().multiplyScalar(tint),
      seed + i * 0.7,
      len,
      y,
      r5
    );
    parts.push(geo);
  }
  return mergeGeometries(parts, false);
}

function buildCoontail({ count, seed, heightRange, place, palette, sandHeightAt }) {
  const parts = [];
  for (let i = 0; i < count; i++) {
    const r = hash(seed + i * 2.7);
    const r2 = hash(seed + i * 5.3);
    const r3 = hash(seed + i * 9.1);
    const h = THREE.MathUtils.lerp(heightRange[0], heightRange[1], r);
    const geo = coontailGeometry({ height: h, seed: seed + i * 1.7 });
    const p = place(r, r2, r3);
    const y = sandHeightAt(p.x, p.z) + 0.002;
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(p.x, y, p.z),
      new THREE.Quaternion().setFromEuler(
        new THREE.Euler(
          (hash(seed + i * 13.3) - 0.5) * (r2 < 0.2 ? 1.4 : 0.4),
          r * 6.28,
          (hash(seed + i * 15.7) - 0.5) * (r2 < 0.2 ? 1.4 : 0.4)
        )
      ),
      new THREE.Vector3(1, 1, 1)
    );
    geo.applyMatrix4(m);
    paint(geo, palette[0], palette[1], seed + i, h, y, r3);
    parts.push(geo);
  }
  return mergeGeometries(parts, false);
}

function addSway(material) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = timeUniform;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;\nattribute float aSway;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        {
          float t = aSway * aSway;
          float phase = position.x * 4.2 + position.z * 5.7;
          transformed.x += sin(uTime * 0.85 + phase) * 0.045 * t;
          transformed.z += cos(uTime * 0.65 + phase * 1.3) * 0.028 * t;
        }`
      );
  };
  material.customProgramCacheKey = () => 'plant-sway-v3';
  return material;
}

export function createPlants({ sandY, sandHeightAt = () => sandY }) {
  const group = new THREE.Group();

  const mat = addSway(
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.62,
      metalness: 0,
      emissive: new THREE.Color(0x0a1a06),
      emissiveIntensity: 0.18,
      side: THREE.DoubleSide,
      envMapIntensity: 0.3,
    })
  );

  const saw = (opts) => buildSawgrass({ ...opts, sandHeightAt });
  const coon = (opts) => buildCoontail({ ...opts, sandHeightAt });

  const sawBase = new THREE.Color(0x33401a);
  const sawTip = new THREE.Color(0x7e8c42);
  const coonBase = new THREE.Color(0x1e3a16);
  const coonTip = new THREE.Color(0x4a6628);

  // Tall sawgrass along the far wall of the pool, where it frames the view
  // through the window and reaches toward the surface.
  // Only the two ends of the far wall carry tall sawgrass; the centre stays
  // open so the fish read against the lit pool tile.
  const backClumps = [
    { x: -1.9, z: -1.2, r: 0.11 },
    { x: -1.55, z: -1.22, r: 0.11 },
    { x: -1.2, z: -1.18, r: 0.1 },
    { x: 1.15, z: -1.2, r: 0.1 },
    { x: 1.5, z: -1.19, r: 0.1 },
    { x: 1.85, z: -1.2, r: 0.09 },
  ];
  const backRow = saw({
    count: 100,
    seed: 12.3,
    lengthRange: [0.55, 0.85],
    widthRange: [0.012, 0.022],
    bendRange: [0.04, 0.12],
    palette: [sawBase, sawTip],
    place: clumpField(backClumps, 3.7),
  });

  const leftClump = saw({
    count: 55,
    seed: 44.7,
    lengthRange: [0.75, 1.05],
    widthRange: [0.014, 0.024],
    bendRange: [0.04, 0.12],
    palette: [sawBase.clone().multiplyScalar(0.9), sawTip.clone().multiplyScalar(0.92)],
    place: clumpField(
      [
        { x: -1.95, z: -1.0, r: 0.12 },
        { x: -1.86, z: -0.4, r: 0.13 },
        { x: -1.92, z: 0.25, r: 0.12 },
        { x: -1.82, z: 0.9, r: 0.1 },
      ],
      8.1
    ),
  });

  const rightClump = saw({
    count: 40,
    seed: 71.2,
    lengthRange: [0.6, 0.95],
    widthRange: [0.012, 0.022],
    bendRange: [0.03, 0.1],
    palette: [sawBase.clone().multiplyScalar(0.95), sawTip.clone().multiplyScalar(0.9)],
    place: clumpField(
      [
        { x: 1.92, z: -1.0, r: 0.11 },
        { x: 1.86, z: -0.45, r: 0.1 },
        { x: 1.9, z: 0.1, r: 0.08 },
      ],
      14.9
    ),
  });

  // A shorter mid clump behind the fish breaks up the open pool floor.
  const midClump = saw({
    count: 20,
    seed: 101.3,
    lengthRange: [0.4, 0.6],
    widthRange: [0.01, 0.018],
    bendRange: [0.03, 0.09],
    palette: [sawBase.clone().multiplyScalar(0.95), sawTip.clone().multiplyScalar(0.95)],
    place: clumpField(
      [
        { x: -0.85, z: -1.05, r: 0.1 },
        { x: 0.8, z: -1.06, r: 0.09 },
      ],
      27.1
    ),
  });

  // Coontail beds: loose, bushy, dark green.
  const centerTangle = coon({
    count: 26,
    seed: 121.7,
    heightRange: [0.35, 0.6],
    palette: [coonBase.clone().multiplyScalar(0.92), coonTip.clone().multiplyScalar(0.92)],
    place: clumpField(
      [
        { x: -0.55, z: -0.45, r: 0.14 },
        { x: 0.1, z: -0.3, r: 0.1 },
      ],
      33.3
    ),
  });

  const coontailBack = coon({
    count: 24,
    seed: 5.1,
    heightRange: [0.35, 0.6],
    palette: [coonBase, coonTip],
    place: clumpField(
      [
        { x: -1.6, z: -0.95, r: 0.18 },
        { x: -0.9, z: -0.88, r: 0.16 },
        { x: -0.1, z: -0.92, r: 0.15 },
        { x: 0.7, z: -0.9, r: 0.16 },
        { x: 1.4, z: -0.95, r: 0.14 },
      ],
      2.3
    ),
  });

  const coontailMid = coon({
    count: 16,
    seed: 17.9,
    heightRange: [0.35, 0.55],
    palette: [coonBase.clone().multiplyScalar(0.95), coonTip.clone().multiplyScalar(0.95)],
    place: clumpField(
      [
        { x: -1.7, z: -0.3, r: 0.13 },
        { x: -1.55, z: 0.35, r: 0.12 },
      ],
      6.7
    ),
  });

  const coontailRight = coon({
    count: 14,
    seed: 29.3,
    heightRange: [0.3, 0.5],
    palette: [coonBase.clone().multiplyScalar(0.9), coonTip.clone().multiplyScalar(0.9)],
    place: clumpField(
      [
        { x: 1.55, z: -0.55, r: 0.13 },
        { x: 1.7, z: 0.1, r: 0.1 },
      ],
      11.1
    ),
  });

  const coontailFront = coon({
    count: 14,
    seed: 41.7,
    heightRange: [0.2, 0.4],
    palette: [coonBase.clone().multiplyScalar(0.85), coonTip.clone().multiplyScalar(0.85)],
    place: clumpField(
      [
        { x: -1.75, z: 1.05, r: 0.08 },
        { x: 1.7, z: 0.9, r: 0.07 },
      ],
      18.5
    ),
  });

  for (const geo of [
    backRow,
    leftClump,
    rightClump,
    midClump,
    coontailBack,
    coontailMid,
    centerTangle,
    coontailRight,
    coontailFront,
  ]) {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  }

  return group;
}
