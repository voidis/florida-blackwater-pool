import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { fbm2, fbm3 } from './noise.js';
import { timeUniform, causticTime } from './shared.js';
import { createWaterSurfaceMaterial, createWaterVolume } from './water.js';
import { addCaustics, causticUniforms } from './caustics.js';
import { createLightShafts } from './shafts.js';
import { createPlants } from './plants.js';
import {
  createSandTextures,
  createStoneNormalMap,
  createAlgaeMap,
  createWaterlineTexture,
  createPoolTileTexture,
} from './textures.js';
import { createParticles } from './particles.js';
import { createAerator } from './bubbles.js';
import { createFishSchool } from './fish.js';
import { createComposer } from './post.js';
import { createZoomView } from './view.js';

// Florida blackwater pool: a 4.2 m tiled basin set behind a 2 m viewing
// window in a dark stone gallery. The pool holds many times the water of the
// old 120 cm tank, so the gar, bass, bluegill and molly school have real room.
// The camera sits in the gallery, below the waterline, and looks through the
// glass at the pool: fish, sand, plants and the lit far wall.

const params = new URLSearchParams(location.search);
const SHOT = params.has('shot');
const SHOT_W = 3840;
const SHOT_H = 2160;
const FIXED_TIME = parseFloat(params.get('t') || '7.4');
const CAUSTICS = !params.has('nocaus');
// Debug switches that restore the old live path, so the two can be measured
// back to back on the same machine: a transmissive pane and full-res AO.
const GLASS_FULL = params.has('glassfull');
const AO_FULL = params.has('aofull');
// ?fixtier=0 holds one quality tier, so a frame-rate check does not drift
// while the auto tier moves the resolution.
const FIX_TIER = params.has('fixtier') ? parseInt(params.get('fixtier'), 10) || 0 : null;

const POOL = {
  hx: 2.1, // half length, x
  hz: 1.4, // half depth, z
  bottom: -0.45,
  waterY: 0.86,
};
const WATER_Y = POOL.waterY;
const SAND_Y = POOL.bottom + 0.07;
const WINDOW = {
  hx: 1.0,
  y0: 0.03,
  y1: 0.87,
  z: 1.42,
};

const app = document.getElementById('app');
const loading = document.getElementById('loading');
let loadingGone = false;

// Anti-aliasing comes from SMAA at the end of the post chain, and nothing
// reads the canvas pixels back, so the context does not need MSAA or a
// preserved drawing buffer. Both cost a copy of the frame on AMD drivers.
const renderer = new THREE.WebGLRenderer({
  antialias: false,
  alpha: false,
  powerPreference: 'high-performance',
});
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.02;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
// The camera looks through the gallery glass, so a transmissive pane would
// make the transmission buffer the whole image. The still keeps it; the live
// view uses a cheap reflection pane instead (see the glass material).
if ((SHOT || GLASS_FULL) && 'transmissionResolutionScale' in renderer) {
  renderer.transmissionResolutionScale = 0.95;
}
app.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x030405);

const HIDE = new Set((params.get('hide') || '').split(',').filter(Boolean));
const roomGroup = new THREE.Group();
const poolGroup = new THREE.Group();
const galleryGroup = new THREE.Group();
const waterGroup = new THREE.Group();
const hardscapeGroup = new THREE.Group();
scene.add(roomGroup, poolGroup, galleryGroup, waterGroup, hardscapeGroup);

// A close near plane wrecked depth precision at the far wall: the two lamp
// discs, 2 mm apart, z-fought into a bullseye. 5 cm is still well inside the
// first zoom stop.
const camera = new THREE.PerspectiveCamera(31, 1, 0.05, 40);
camera.position.set(0.0, 0.74, 3.55);
camera.lookAt(0.0, 0.48, 0.4);

// ---------------------------------------------------------------- textures
const stoneNormal = createStoneNormalMap(512);
stoneNormal.repeat.set(3, 3);
const tileMap = createPoolTileTexture(1024, 8);
tileMap.repeat.set(3.4, 1.5);
const tileMat = new THREE.MeshStandardMaterial({
  map: tileMap,
  color: 0xffffff,
  roughness: 0.42,
  metalness: 0.02,
  normalMap: stoneNormal,
  normalScale: new THREE.Vector2(0.35, 0.35),
  envMapIntensity: 0.35,
});
if (CAUSTICS) addCaustics(tileMat, { strength: 0.10 });

const galleryStone = new THREE.MeshStandardMaterial({
  color: 0x35322c,
  roughness: 0.82,
  metalness: 0.02,
  normalMap: stoneNormal,
  normalScale: new THREE.Vector2(0.9, 0.9),
  envMapIntensity: 0.22,
});
const galleryStoneDark = new THREE.MeshStandardMaterial({
  color: 0x1c1b18,
  roughness: 0.88,
  metalness: 0.02,
  normalMap: stoneNormal,
  normalScale: new THREE.Vector2(0.6, 0.6),
  envMapIntensity: 0.15,
});
const bronze = new THREE.MeshStandardMaterial({
  color: 0x3a2f20,
  roughness: 0.34,
  metalness: 0.78,
  envMapIntensity: 0.9,
});

// ---------------------------------------------------------------- pool room
// The room above and behind the water. The camera only sees it reflected in
// the surface, but it gives the blackwater surface a real ceiling to mirror.
const poolRoom = new THREE.Mesh(
  new THREE.BoxGeometry(9, 4.4, 7),
  new THREE.MeshStandardMaterial({
    color: 0x191816,
    roughness: 0.9,
    metalness: 0,
    side: THREE.BackSide,
  })
);
poolRoom.position.set(0, 1.25, -2.0); // z -5.5 .. 1.5
poolRoom.receiveShadow = true;
roomGroup.add(poolRoom);

// A cool skylight over the pool, plus two warm wall lights. These are what
// the water surface reflects at the top of the window.
const skylight = new THREE.Mesh(
  new THREE.PlaneGeometry(2.6, 1.9),
  new THREE.MeshBasicMaterial({ color: 0x9faea8 })
);
skylight.rotation.x = Math.PI / 2;
skylight.position.set(0, 3.42, -0.2);
roomGroup.add(skylight);

const skylightGlow = new THREE.PointLight(0xe4f0e8, 1.4, 8, 2);
skylightGlow.position.set(0, 2.9, -0.2);
roomGroup.add(skylightGlow);

const sconceMat = new THREE.MeshBasicMaterial({ color: 0xffc98a });
for (const sx of [-1, 1]) {
  const panel = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.7), sconceMat);
  panel.position.set(sx * 1.7, 1.45, -5.48);
  roomGroup.add(panel);
  const l = new THREE.PointLight(0xffb877, 2.6, 7.0, 2);
  l.position.set(sx * 1.7, 1.45, -5.15);
  roomGroup.add(l);
}

// ---------------------------------------------------------------- pool shell
// Far wall and two side walls. The near wall is the gallery wall with the
// window cut through it.
function tileWall(width, height, x, y, z, ry) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(width, height), tileMat);
  m.position.set(x, y, z);
  m.rotation.y = ry;
  m.receiveShadow = true;
  poolGroup.add(m);
  return m;
}
const wallH = 0.95 - POOL.bottom;
const wallY = (0.95 + POOL.bottom) / 2;
tileWall(POOL.hx * 2, wallH, 0, wallY, -POOL.hz, 0);
tileWall(POOL.hz * 2, wallH, -POOL.hx, wallY, 0, Math.PI / 2);
tileWall(POOL.hz * 2, wallH, POOL.hx, wallY, 0, -Math.PI / 2);

// Dark pool floor under the sand.
const poolFloor = new THREE.Mesh(
  new THREE.PlaneGeometry(POOL.hx * 2 - 0.01, POOL.hz * 2 - 0.01),
  new THREE.MeshStandardMaterial({ color: 0x0a0c0a, roughness: 1 })
);
poolFloor.rotation.x = -Math.PI / 2;
poolFloor.position.set(0, POOL.bottom, 0);
poolFloor.receiveShadow = true;
poolGroup.add(poolFloor);

// Waterline: a mineral scum line and a row of small tiles at the water edge.
{
  const lineTex = createWaterlineTexture(1024, 128);
  const lineMat = new THREE.MeshBasicMaterial({
    map: lineTex,
    transparent: true,
    depthWrite: false,
    opacity: 0.7,
    side: THREE.DoubleSide,
  });
  const bandH = 0.13;
  const bandY = WATER_Y - 0.01;
  const far = new THREE.Mesh(new THREE.PlaneGeometry(POOL.hx * 2 - 0.02, bandH), lineMat);
  far.position.set(0, bandY, -POOL.hz + 0.004);
  far.renderOrder = 5;
  poolGroup.add(far);
  const left = new THREE.Mesh(new THREE.PlaneGeometry(POOL.hz * 2 - 0.02, bandH), lineMat);
  left.position.set(-POOL.hx + 0.004, bandY, 0);
  left.rotation.y = Math.PI / 2;
  left.renderOrder = 5;
  poolGroup.add(left);
  const right = new THREE.Mesh(new THREE.PlaneGeometry(POOL.hz * 2 - 0.02, bandH), lineMat);
  right.position.set(POOL.hx - 0.004, bandY, 0);
  right.rotation.y = -Math.PI / 2;
  right.renderOrder = 5;
  poolGroup.add(right);
}

// Underwater pool lights on the far wall.
for (const lx of [-1.15, 1.15]) {
  const ring = new THREE.Mesh(
    new THREE.CircleGeometry(0.075, 24),
    new THREE.MeshStandardMaterial({ color: 0x17150f, roughness: 0.72, metalness: 0.25 })
  );
  ring.position.set(lx, 0.34, -POOL.hz + 0.004);
  poolGroup.add(ring);
  const lens = new THREE.Mesh(
    new THREE.CircleGeometry(0.058, 24),
    // Emissive, not unlit white: it still glows, but ACES rolls the highlight
    // off instead of clipping it into a hard white disc.
    new THREE.MeshStandardMaterial({
      color: 0x3a2f20,
      emissive: 0xffc98a,
      emissiveIntensity: 1.1,
      roughness: 0.35,
      metalness: 0.1,
    })
  );
  lens.position.set(lx, 0.34, -POOL.hz + 0.016);
  poolGroup.add(lens);
}

// A teal mosaic band at the waterline, the way a tiled pool marks the water
// height, and a chrome ladder at the far right. These two details make the
// basin read as a pool at a glance.
const wlTileTex = createPoolTileTexture(256, 16);
wlTileTex.repeat.set(12, 0.5);
const wlMat = new THREE.MeshStandardMaterial({
  map: wlTileTex,
  color: 0x5f9a94,
  roughness: 0.34,
  metalness: 0.03,
  normalMap: stoneNormal,
  normalScale: new THREE.Vector2(0.3, 0.3),
  envMapIntensity: 0.4,
  side: THREE.DoubleSide,
});
const wlFar = new THREE.Mesh(new THREE.PlaneGeometry(POOL.hx * 2 - 0.02, 0.1), wlMat);
wlFar.position.set(0, 0.82, -POOL.hz + 0.006);
poolGroup.add(wlFar);
for (const sx of [-1, 1]) {
  const band = new THREE.Mesh(new THREE.PlaneGeometry(POOL.hz * 2 - 0.02, 0.1), wlMat);
  band.position.set(sx * (POOL.hx - 0.006), 0.82, 0);
  band.rotation.y = sx * Math.PI / 2;
  poolGroup.add(band);
}

const chrome = new THREE.MeshStandardMaterial({
  color: 0x9aa09c,
  metalness: 0.85,
  roughness: 0.36,
  envMapIntensity: 0.8,
});
const ladder = new THREE.Group();
for (const lx of [1.52, 1.68]) {
  const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 1.35, 8), chrome);
  rail.position.set(lx, 0.42, -1.3);
  ladder.add(rail);
}
for (const ly of [0.0, 0.25, 0.5, 0.75]) {
  const step = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.16, 8), chrome);
  step.rotation.z = Math.PI / 2;
  step.position.set(1.6, ly, -1.3);
  ladder.add(step);
}
ladder.traverse((o) => {
  if (o.isMesh) {
    o.castShadow = true;
    o.receiveShadow = true;
  }
});
poolGroup.add(ladder);

// ---------------------------------------------------------------- window wall
// Dark stone wall with a 2.0 x 0.84 m hole. The gallery is on the +z side;
// the pool is behind it.
const wallZ0 = 1.38;
const wallZ1 = 1.50;
const wallDepth = wallZ1 - wallZ0;
const wallMidZ = (wallZ0 + wallZ1) / 2;
const wallTop = 2.6;

function wallBlock(w, h, x, y) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, wallDepth), galleryStone);
  m.position.set(x, y, wallMidZ);
  m.castShadow = true;
  m.receiveShadow = true;
  galleryGroup.add(m);
  return m;
}
wallBlock(2.2, wallTop + 0.55, -2.1, (wallTop - 0.5) / 2);
wallBlock(2.2, wallTop + 0.55, 2.1, (wallTop - 0.5) / 2);
wallBlock(2.0, 0.55 + WINDOW.y0, 0, (WINDOW.y0 - 0.55) / 2);
wallBlock(2.0, wallTop - WINDOW.y1, 0, (wallTop + WINDOW.y1) / 2);

// Gallery floor and sill.
const galleryFloor = new THREE.Mesh(
  new THREE.PlaneGeometry(6.4, 4.2),
  galleryStoneDark
);
galleryFloor.rotation.x = -Math.PI / 2;
galleryFloor.position.set(0, 0, 3.5);
galleryFloor.receiveShadow = true;
galleryGroup.add(galleryFloor);

const sill = new THREE.Mesh(new THREE.BoxGeometry(2.42, 0.07, 0.24), galleryStone);
sill.position.set(0, 0.0, 1.56);
sill.castShadow = true;
sill.receiveShadow = true;
galleryGroup.add(sill);

// Thick glass pane and a dark bronze frame.
//
// The still keeps a physical transmissive pane. In the live view that pane
// costs a full second render of the pool every frame: the fish alone added
// about 15 ms on an integrated GPU. At IOR 1.52 through 22 mm the refraction
// is roughly a centimetre, so the live pane is instead a thin additive layer
// that keeps the room reflection and the light highlights at almost no cost.
// The pool itself is then drawn once, at full resolution, and comes out a
// little sharper than the transmissive path.
const glassMatFull = new THREE.MeshPhysicalMaterial({
  color: 0xffffff,
  metalness: 0,
  roughness: 0.02,
  transmission: 1.0,
  thickness: 0.05,
  ior: 1.52,
  attenuationColor: new THREE.Color(0xd8ece5),
  attenuationDistance: 2.0,
  specularIntensity: 1.0,
  envMapIntensity: 1.8,
  clearcoat: 1.0,
  clearcoatRoughness: 0.02,
  dispersion: 0.22,
  side: THREE.FrontSide,
  depthWrite: false,
});
const glassMatLive = new THREE.MeshPhysicalMaterial({
  color: 0x000000,
  metalness: 0,
  roughness: 0.02,
  transparent: true,
  blending: THREE.AdditiveBlending,
  envMapIntensity: 1.2,
  clearcoat: 1.0,
  clearcoatRoughness: 0.02,
  specularIntensity: 1.0,
  side: THREE.FrontSide,
  depthWrite: false,
});
const glassMat = SHOT || GLASS_FULL ? glassMatFull : glassMatLive;
const glass = new THREE.Mesh(
  new THREE.BoxGeometry(WINDOW.hx * 2, WINDOW.y1 - WINDOW.y0, 0.022),
  glassMat
);
glass.position.set(0, (WINDOW.y0 + WINDOW.y1) / 2, 1.465);
glass.renderOrder = 7;
galleryGroup.add(glass);

function frameBar(w, h, x, y) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.055), bronze);
  m.position.set(x, y, 1.492);
  m.castShadow = true;
  galleryGroup.add(m);
}
frameBar(WINDOW.hx * 2 + 0.16, 0.07, 0, WINDOW.y1 + 0.035);
frameBar(WINDOW.hx * 2 + 0.16, 0.07, 0, WINDOW.y0 - 0.035);
frameBar(0.07, WINDOW.y1 - WINDOW.y0 + 0.14, -WINDOW.hx - 0.035, (WINDOW.y0 + WINDOW.y1) / 2);
frameBar(0.07, WINDOW.y1 - WINDOW.y0 + 0.14, WINDOW.hx + 0.035, (WINDOW.y0 + WINDOW.y1) / 2);

// ---------------------------------------------------------------- water
const surfaceMat = createWaterSurfaceMaterial({
  color: 0x2a1a0c,
  light: new THREE.Vector3(0, 1.0, 0.08),
});
const surfaceGeo = new THREE.PlaneGeometry(POOL.hx * 2 - 0.008, POOL.hz * 2 - 0.04, 320, 180);
surfaceGeo.rotateX(-Math.PI / 2);
const waterSurface = new THREE.Mesh(surfaceGeo, surfaceMat);
waterSurface.position.set(0, WATER_Y, 0);
waterSurface.renderOrder = 5;
waterGroup.add(waterSurface);

const waterMin = new THREE.Vector3(-POOL.hx + 0.012, SAND_Y, -POOL.hz + 0.012);
const waterMax = new THREE.Vector3(POOL.hx - 0.012, WATER_Y, 1.45);
const waterVolume = createWaterVolume({
  min: waterMin,
  max: waterMax,
  // Tannin tea, but the pool view path is about 3 m. A lower density than the
  // old tank keeps the fish readable across the greater water depth.
  color: 0x4a2b13,
  density: 0.34,
  opacity: 0.48,
});
waterGroup.add(waterVolume);

// ---------------------------------------------------------------- substrate
function sandHeightAt(x, z) {
  const dune = fbm2(x * 1.6 + 11, z * 1.6 + 4, 4) - 0.5;
  const ripple = Math.sin((x * 13 + fbm2(x * 4, z * 4) * 7) * Math.PI) * 0.0012;
  const slope = 0.012 * (1 - Math.abs(x) / POOL.hx);
  return SAND_Y + dune * 0.035 + ripple + slope;
}

const sandGeo = new THREE.PlaneGeometry(POOL.hx * 2 - 0.02, POOL.hz * 2 - 0.02, 220, 130);
sandGeo.rotateX(-Math.PI / 2);
{
  const pos = sandGeo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    pos.setY(i, sandHeightAt(x, z));
    const g = fbm2(x * 18, z * 18, 3);
    c.setRGB(0.62 + g * 0.14, 0.57 + g * 0.13, 0.44 + g * 0.11, THREE.SRGBColorSpace);
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  sandGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  sandGeo.computeVertexNormals();
}
const sandTex = createSandTextures(2048);
sandTex.map.repeat.set(6.0, 3.6);
sandTex.normalMap.repeat.set(6.0, 3.6);
const sandMat = new THREE.MeshStandardMaterial({
  vertexColors: true,
  map: sandTex.map,
  normalMap: sandTex.normalMap,
  normalScale: new THREE.Vector2(0.8, 0.8),
  roughness: 1.0,
  metalness: 0,
  envMapIntensity: 0.35,
});
if (CAUSTICS) addCaustics(sandMat, { strength: 0.72 });
const sand = new THREE.Mesh(sandGeo, sandMat);
sand.receiveShadow = true;
hardscapeGroup.add(sand);

let seedState = 7;
const rnd = () => {
  seedState = (seedState * 16807) % 2147483647;
  return seedState / 2147483647;
};

const gravelGeo = new THREE.IcosahedronGeometry(0.0042, 0);
const gravelMat = new THREE.MeshStandardMaterial({
  roughness: 0.92,
  metalness: 0,
  envMapIntensity: 0.4,
});
const gravel = new THREE.InstancedMesh(gravelGeo, gravelMat, 360);
{
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const s = new THREE.Vector3();
  const p = new THREE.Vector3();
  const c = new THREE.Color();
  const clusters = [
    { x: -1.25, z: -0.55, r: 0.5 },
    { x: 1.3, z: -0.45, r: 0.45 },
    { x: -0.15, z: 0.45, r: 0.55 },
  ];
  for (let i = 0; i < 360; i++) {
    const cl = clusters[i % 3];
    const a = rnd() * Math.PI * 2;
    const rad = Math.sqrt(rnd()) * cl.r;
    const x = cl.x + Math.cos(a) * rad;
    const z = cl.z + Math.sin(a) * rad;
    let sc = 0.45 + rnd() * 0.9;
    if (rnd() < 0.1) sc *= 1.9;
    p.set(x, sandHeightAt(x, z) + 0.0007 - 0.0014 * sc, z);
    e.set(rnd() * 3, rnd() * 6, rnd() * 3);
    q.setFromEuler(e);
    s.set(sc, sc * (0.5 + rnd() * 0.5), sc);
    m.compose(p, q, s);
    gravel.setMatrixAt(i, m);
    const pale = 0.36 + rnd() * 0.26;
    c.setRGB(pale, pale * 0.9, pale * 0.72);
    if (rnd() < 0.3) c.multiplyScalar(0.45);
    if (rnd() < 0.22) c.setRGB(0.3 + rnd() * 0.1, 0.22 + rnd() * 0.07, 0.11 + rnd() * 0.04);
    gravel.setColorAt(i, c);
  }
  gravel.instanceMatrix.needsUpdate = true;
  if (gravel.instanceColor) gravel.instanceColor.needsUpdate = true;
  gravel.castShadow = true;
  gravel.receiveShadow = true;
  gravel.frustumCulled = false;
}
hardscapeGroup.add(gravel);

const bigGeo = new THREE.IcosahedronGeometry(0.009, 0);
const bigStones = new THREE.InstancedMesh(bigGeo, gravelMat, 95);
{
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const s = new THREE.Vector3();
  const p = new THREE.Vector3();
  const c = new THREE.Color();
  const spots = [
    { x: -0.7, z: 0.4, r: 0.55 },
    { x: 0.75, z: 0.35, r: 0.5 },
    { x: -1.55, z: -0.6, r: 0.4 },
    { x: 1.5, z: -0.5, r: 0.35 },
  ];
  for (let i = 0; i < 95; i++) {
    const cl = spots[i % spots.length];
    const a = rnd() * Math.PI * 2;
    const rad = Math.sqrt(rnd()) * cl.r;
    const x = cl.x + Math.cos(a) * rad;
    const z = cl.z + Math.sin(a) * rad;
    const sc = 0.6 + rnd() * 1.0;
    p.set(x, sandHeightAt(x, z) + 0.0008 - 0.0022 * sc, z);
    e.set(rnd() * 3, rnd() * 6, rnd() * 3);
    q.setFromEuler(e);
    s.set(sc, sc * (0.4 + rnd() * 0.4), sc);
    m.compose(p, q, s);
    bigStones.setMatrixAt(i, m);
    const pale = 0.42 + rnd() * 0.3;
    c.setRGB(pale, pale * 0.92, pale * 0.76);
    if (rnd() < 0.3) c.multiplyScalar(0.5);
    if (rnd() < 0.16) c.setRGB(0.72, 0.69, 0.58);
    bigStones.setColorAt(i, c);
  }
  bigStones.instanceMatrix.needsUpdate = true;
  if (bigStones.instanceColor) bigStones.instanceColor.needsUpdate = true;
  bigStones.castShadow = true;
  bigStones.receiveShadow = true;
  bigStones.frustumCulled = false;
}
hardscapeGroup.add(bigStones);

const litterGeo = new THREE.PlaneGeometry(1, 1);
const litterMat = new THREE.MeshStandardMaterial({
  color: 0xffffff,
  roughness: 0.9,
  metalness: 0,
  side: THREE.DoubleSide,
});
const litter = new THREE.InstancedMesh(litterGeo, litterMat, 80);
{
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const s = new THREE.Vector3();
  const p = new THREE.Vector3();
  const c = new THREE.Color();
  for (let i = 0; i < 80; i++) {
    const x = -1.9 + rnd() * 3.8;
    const z = -1.25 + rnd() * 2.0;
    const twig = i % 8 === 0;
    const w = twig ? 0.004 : 0.03 + rnd() * 0.06;
    const h = twig ? 0.08 + rnd() * 0.05 : w * (0.5 + rnd() * 0.7);
    p.set(x, sandHeightAt(x, z) + 0.0008, z);
    e.set(-Math.PI / 2 + (rnd() - 0.5) * 0.3, rnd() * 6.28, (rnd() - 0.5) * 0.25);
    q.setFromEuler(e);
    s.set(w, h, 1);
    m.compose(p, q, s);
    litter.setMatrixAt(i, m);
    if (twig) c.setRGB(0.16, 0.11, 0.05);
    else if (rnd() < 0.3) c.setRGB(0.3 + rnd() * 0.1, 0.22 + rnd() * 0.08, 0.1 + rnd() * 0.05);
    else c.setRGB(0.16 + rnd() * 0.12, 0.11 + rnd() * 0.08, 0.04 + rnd() * 0.04);
    litter.setColorAt(i, c);
  }
  litter.instanceMatrix.needsUpdate = true;
  if (litter.instanceColor) litter.instanceColor.needsUpdate = true;
  litter.receiveShadow = true;
  litter.frustumCulled = false;
}
hardscapeGroup.add(litter);

// ---------------------------------------------------------------- rock
const algaeMap = createAlgaeMap(512);
function makeRock(radius, seed, color, causticStrength) {
  const geo = mergeVertices(new THREE.IcosahedronGeometry(radius, 5), 1e-5);
  const pos = geo.attributes.position;
  const v = new THREE.Vector3();
  const colors = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const n = fbm3(v.x * 9 + seed, v.y * 9 + seed, v.z * 9 + seed, 4);
    const n2 = fbm3(v.x * 34 + seed, v.y * 34, v.z * 34, 3);
    const n3 = fbm3(v.x * 90 + seed, v.y * 90, v.z * 90, 3);
    v.multiplyScalar(0.7 + n * 0.46 + n2 * 0.16 + n3 * 0.1);
    v.y *= 0.78;
    pos.setXYZ(i, v.x, v.y, v.z);
    const patch = fbm3(v.x * 5 + seed, v.y * 5, v.z * 5, 3);
    let tone = 0.55 + patch * 0.7 + n2 * 0.2 + n3 * 0.1;
    tone = Math.min(1.25, Math.max(0.35, tone));
    c.setRGB(color.r * tone, color.g * tone, color.b * tone * 0.97);
    const algae = THREE.MathUtils.clamp((0.015 - v.y) / 0.075, 0, 1);
    c.lerp(new THREE.Color(0x36432a), algae * 0.5);
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.95,
    metalness: 0,
    envMapIntensity: 0.25,
    normalMap: stoneNormal,
    normalScale: new THREE.Vector2(1.6, 1.6),
    map: algaeMap,
  });
  if (CAUSTICS) addCaustics(mat, { strength: causticStrength });
  return new THREE.Mesh(geo, mat);
}

const rockA = makeRock(0.26, 3.1, new THREE.Color(0xa8a294), 0.12);
rockA.position.set(-1.35, SAND_Y + 0.10, -0.78);
rockA.scale.set(1.25, 1, 0.95);
rockA.castShadow = true;
rockA.receiveShadow = true;
hardscapeGroup.add(rockA);

const rockB = makeRock(0.2, 8.7, new THREE.Color(0x9a9385), 0.12);
rockB.position.set(1.5, SAND_Y + 0.07, -0.62);
rockB.rotation.y = 1.1;
rockB.scale.set(1.3, 0.9, 1);
rockB.castShadow = true;
rockB.receiveShadow = true;
hardscapeGroup.add(rockB);

// ---------------------------------------------------------------- plants
const plants = createPlants({ sandY: SAND_Y, sandHeightAt });
hardscapeGroup.add(plants);

// ---------------------------------------------------------------- fish
const fish = createFishSchool({
  fixedTime: SHOT ? FIXED_TIME : null,
  maxAnisotropy: Math.min(8, renderer.capabilities.getMaxAnisotropy()),
});
waterGroup.add(fish.group);
if (params.has('fishdebug')) window.__fishState = () => fish.debugState();

// ---------------------------------------------------------------- particles
const particles = createParticles({
  min: new THREE.Vector3(-POOL.hx + 0.08, SAND_Y + 0.05, -POOL.hz + 0.08),
  max: new THREE.Vector3(POOL.hx - 0.08, WATER_Y - 0.02, 1.3),
});
waterGroup.add(particles.group);

const aerator = createAerator({ x: 0.84, z: 0.8, sandY: SAND_Y, waterY: WATER_Y });
waterGroup.add(aerator.group);

// ---------------------------------------------------------------- lights
// Daylight through the skylight: cool, so the fish keep their real olive,
// blue and silver instead of turning gold under the gallery lamps.
const topLight = new THREE.SpotLight(0xe6f2ec, 3.4, 0, 1.0, 0.92, 0);
topLight.position.set(0, 2.5, 0.1);
topLight.target.position.set(0, 0.25, 0);
topLight.castShadow = true;
topLight.shadow.mapSize.set(4096, 4096);
topLight.shadow.bias = -0.0006;
topLight.shadow.normalBias = 0.02;
topLight.shadow.camera.near = 0.5;
topLight.shadow.camera.far = 6.0;
scene.add(topLight, topLight.target);

// Pool lights behind the far wall lenses.
for (const lx of [-1.15, 1.15]) {
  const l = new THREE.PointLight(0xffc98a, 1.35, 3.0, 2);
  l.position.set(lx, 0.34, -1.15);
  scene.add(l);
}

// Cool fill from the gallery side, so the flanks facing the camera read.
const keyFill = new THREE.DirectionalLight(0xdfe8e0, 1.1);
keyFill.position.set(0.9, 1.1, 3.2);
keyFill.target.position.set(0, 0.45, 0.5);
scene.add(keyFill, keyFill.target);

// A soft fill on the flanks that face the glass. Kept weak and high: at 0.75
// it burned a white disc into the sand under the window.
const waterFill = new THREE.PointLight(0xffe2c6, 0.32, 2.6, 2);
waterFill.position.set(0, 0.7, 1.08);
scene.add(waterFill);

const bluegillFill = new THREE.PointLight(0xffd8b8, 0.5, 2.2, 2);
bluegillFill.position.set(-0.55, 0.52, 1.0);
scene.add(bluegillFill);

// Warm wall wash in the gallery, and a soft uplight under the sill.
const wallWash = new THREE.SpotLight(0xffbd84, 3.6, 0, 0.72, 0.9, 0);
wallWash.position.set(-2.4, 2.2, 3.0);
wallWash.target.position.set(0, 1.15, 1.5);
scene.add(wallWash, wallWash.target);

const rightWash = new THREE.PointLight(0xffca96, 0.8, 4, 2);
rightWash.position.set(2.2, 1.8, 2.6);
scene.add(rightWash);

// No lamp under the sill: even clear of the stone it bloomed into a hard
// white dot at the bottom centre of the window.

scene.add(new THREE.AmbientLight(0x182022, 0.9));
scene.add(new THREE.HemisphereLight(0x8fa8a0, 0x120e0a, 0.35));

// ---------------------------------------------------------------- shafts
const shaftMesh = createLightShafts({
  min: waterMin.clone().add(new THREE.Vector3(0.006, 0.006, 0.006)),
  max: waterMax.clone().add(new THREE.Vector3(-0.006, -0.006, -0.006)),
  lightPos: new THREE.Vector3(0, WATER_Y, 0.1),
  waterY: WATER_Y,
  sandY: SAND_Y,
  intensity: parseFloat(params.get('si') || '0.14'),
  color: 0xe8f2ea,
});
if (params.has('nosh')) shaftMesh.visible = false;
waterGroup.add(shaftMesh);

// ---------------------------------------------------------------- environment
{
  const envScene = new THREE.Scene();
  envScene.add(
    new THREE.Mesh(
      new THREE.BoxGeometry(8, 4, 8),
      new THREE.MeshBasicMaterial({ color: 0x0b0e11, side: THREE.BackSide })
    )
  );
  const panel = new THREE.Mesh(
    new THREE.PlaneGeometry(2.2, 1.2),
    new THREE.MeshBasicMaterial({ color: 0xfff2dc })
  );
  panel.rotation.x = Math.PI / 2;
  panel.position.y = 1.9;
  envScene.add(panel);
  const gl = new THREE.PointLight(0xffd9a8, 1.0, 4, 2);
  gl.position.set(1.6, 1.4, 1.2);
  envScene.add(gl);
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(envScene, 0.04).texture;
  pmrem.dispose();
}

// One cube capture of the pool room for the water surface. The fish and the
// water are hidden so the surface only reflects the room, skylight and lamps.
const reflectionRT = new THREE.WebGLCubeRenderTarget(1024, { type: THREE.HalfFloatType });
{
  const cubeCam = new THREE.CubeCamera(0.05, 20, reflectionRT);
  cubeCam.position.set(0, 1.05, 0.0);
  const wv = waterGroup.visible;
  const gv = glass.visible;
  waterGroup.visible = false;
  glass.visible = false;
  cubeCam.update(renderer, scene);
  waterGroup.visible = wv;
  glass.visible = gv;
}
surfaceMat.uniforms.uEnv.value = reflectionRT.texture;
glassMat.envMap = reflectionRT.texture;
glassMat.envMapIntensity = 1.2;
glassMat.needsUpdate = true;

causticUniforms.uWaterY.value = WATER_Y;
causticUniforms.uCausticScale.value = 5.0;

// ---------------------------------------------------------------- debug
roomGroup.visible = !HIDE.has('room');
poolGroup.visible = !HIDE.has('pool');
galleryGroup.visible = !HIDE.has('gallery');
waterGroup.visible = !HIDE.has('water');
hardscapeGroup.visible = !HIDE.has('hardscape');

const hideTargets = {
  sand,
  poolFloor,
  poolRoom,
  skylight,
  galleryFloor,
  sill,
  plants,
  fish: fish.group,
  particles: particles.group,
  gravel,
  bigStones,
  litter,
  rockA,
  rockB,
  surface: waterSurface,
  volume: waterVolume,
  shafts: shaftMesh,
  glass,
  windowFrame: galleryGroup,
};
for (const key of HIDE) {
  if (hideTargets[key]) hideTargets[key].visible = false;
}
if (params.has('nospot')) topLight.visible = false;
if (params.has('redfish')) {
  fish.group.traverse((o) => {
    if (o.isMesh) o.material = new THREE.MeshBasicMaterial({ color: 0xff0000 });
  });
}
if (params.has('plainfish')) {
  fish.group.traverse((o) => {
    if (o.isMesh) {
      o.material = new THREE.MeshStandardMaterial({ color: 0x304030, roughness: 1, metalness: 0 });
    }
  });
}
if (params.has('nocolor')) sand.material.vertexColors = false;

// ---------------------------------------------------------------- size + loop
let qualityScale = 1;
let qualityTier = 0;

const post = createComposer(renderer, scene, camera, {
  focus: 3.05,
  width: SHOT ? SHOT_W : window.innerWidth,
  height: SHOT ? SHOT_H : window.innerHeight,
  gtao: !params.has('noao'),
  smaa: !params.has('noaa'),
  // Occlusion is computed against the solid scene only.
  aoHide: [waterSurface, waterVolume, shaftMesh, glass],
  // The still keeps full-resolution AO; the live view halves that pixel work.
  aoScale: SHOT || AO_FULL ? 1 : 0.5,
});
const FORCE = {
  bloom: !params.has('nobloom'),
  bokeh: !params.has('nobokeh'),
  ao: !params.has('noao'),
  smaa: !params.has('noaa'),
  trans: !params.has('notrans'),
};
if (!FORCE.bokeh) post.bokeh.enabled = false;
if (!FORCE.bloom) post.bloom.enabled = false;
if (post.ao && !FORCE.ao) post.ao.enabled = false;
if (post.smaa && !FORCE.smaa) post.smaa.enabled = false;
if (!FORCE.trans) glass.visible = false;
if (params.has('nofish')) fish.group.visible = false;
if (params.has('nogrime')) sill.visible = false;

function resize(w, h) {
  renderer.setPixelRatio(1);
  renderer.setSize(w, h, true);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  post.composer.setSize(Math.round(w * qualityScale), Math.round(h * qualityScale));
}

// Ambient occlusion and anti-aliasing stay on at every tier, so the live view
// keeps clean edges and contact shadow. Bloom goes first: it is the cheapest
// thing to lose and it does not change how sharp the pool looks. Resolution
// only starts to step down after that, and it stops at 0.84 instead of 0.72,
// because a soft full-window image was the thing the tiers kept getting wrong.
function applyTier(tier) {
  qualityTier = tier;
  qualityScale = tier >= 3 ? 0.84 : tier >= 2 ? 0.92 : 1;
  window.__quality = { tier, scale: qualityScale };
  if (FORCE.bloom) post.bloom.enabled = tier < 1;
  if (FORCE.bokeh) post.bokeh.enabled = tier < 2;
  if (post.ao) post.ao.enabled = FORCE.ao;
  if (post.smaa) post.smaa.enabled = FORCE.smaa;
  shaftMesh.visible = tier < 2 && !params.has('nosh');

  // The live pane is a cheap additive reflection layer, so it can stay on at
  // every tier. Hiding it at tier 3 no longer buys anything.
  glass.visible = FORCE.trans;
}

function setQuality(tier) {
  applyTier(tier);
  resize(window.innerWidth, window.innerHeight);
  console.log('quality tier', tier, 'scale', qualityScale);
}

if (params.has('tier')) applyTier(parseInt(params.get('tier'), 10) || 0);
if (FIX_TIER !== null) applyTier(FIX_TIER);

const BENCH = params.has('bench');
const BENCH_W = 1920;
const BENCH_H = 1080;
if (BENCH) {
  resize(BENCH_W, BENCH_H);
} else if (SHOT) {
  resize(SHOT_W, SHOT_H);
} else {
  resize(window.innerWidth, window.innerHeight);
  window.addEventListener('resize', () => resize(window.innerWidth, window.innerHeight));
}

const view = createZoomView({ camera, post, params, shot: SHOT, bench: BENCH });
if (params.has('fishdebug')) window.__viewState = () => view.state();

const t0 = performance.now();
let frames = 0;
let benchDone = false;
let lastFrame = performance.now();
let frameAcc = 0;
let frameSamples = 0;

function frame() {
  const now = performance.now();
  const frameDt = Math.min(0.05, Math.max(0, (now - lastFrame) / 1000));
  if (!SHOT && !BENCH && FIX_TIER === null) {
    frameAcc += now - lastFrame;
    frameSamples++;
    if (frameSamples >= 120) {
      const avg = frameAcc / frameSamples;
      // Hold full resolution down to about 42 fps. The old 18 ms threshold
      // dropped to 0.92 and then 0.84 scale on a GPU that was still keeping
      // up, which softened the whole pool for no gain. The gap to the raise
      // threshold stops the tiers from flapping.
      if (avg > 24 && qualityTier < 3) setQuality(++qualityTier);
      else if (avg < 15 && qualityTier > 0) setQuality(--qualityTier);
      frameAcc = 0;
      frameSamples = 0;
    }
  }
  lastFrame = now;
  view.update(frameDt);
  const elapsed = (now - t0) / 1000;
  const time = SHOT ? FIXED_TIME : elapsed;
  timeUniform.value = time;
  causticTime.value = time * 0.55;
  fish.update(time);
  particles.update(time);
  post.grade.uniforms.uTime.value = time;

  post.composer.render();
  // Clear the loading message on the first real frame. A still removes it at
  // once, so the fade can never get into the picture.
  if (loading && !loadingGone) {
    loadingGone = true;
    if (SHOT) {
      loading.remove();
    } else {
      loading.classList.add('hide');
      setTimeout(() => loading.remove(), 700);
    }
  }

  if (BENCH && !benchDone) {
    benchDone = true;
    for (let i = 0; i < 6; i++) post.composer.render();
    // Median of 32 frames: this GPU throttles under load, so one slow frame
    // must not decide the number. The median tracks the sustained cost.
    const N = 32;
    const samples = [];
    let prev = performance.now();
    for (let i = 0; i < N; i++) {
      post.composer.render();
      const now = performance.now();
      samples.push(now - prev);
      prev = now;
    }
    samples.sort((a, b) => a - b);
    const ms = samples[Math.floor(N / 2)];
    const worst = samples[N - 1];
    const gl = renderer.getContext();
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    window.__glInfo = {
      webgl2: true,
      renderer: dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
      size: [renderer.domElement.width, renderer.domElement.height],
    };
    // ?ab=1 alternates the old transmissive glass and the new reflection pane
    // in this one session, so GPU clock and heat stay the same for both
    // numbers. AO stays at half resolution in both. The frames are rendered
    // back to back, so the times are queue-saturated and only compare to each
    // other, not to the live view.
    let ab = null;
    if (params.has('ab')) {
      const timeIt = () => {
        for (let i = 0; i < 4; i++) post.composer.render();
        const s = [];
        let p = performance.now();
        for (let i = 0; i < 12; i++) {
          post.composer.render();
          const n = performance.now();
          s.push(n - p);
          p = n;
        }
        s.sort((a, b) => a - b);
        return Number(s[6].toFixed(2));
      };
      const useNew = () => {
        glass.material = glassMatLive;
      };
      const useOld = () => {
        glass.material = glassMatFull;
        renderer.transmissionResolutionScale = 0.95;
      };
      const a = [];
      const b = [];
      for (let r = 0; r < 4; r++) {
        useNew();
        a.push(timeIt());
        useOld();
        b.push(timeIt());
      }
      const med = (v) => {
        v.sort((x, y) => x - y);
        return Number(v[v.length >> 1].toFixed(2));
      };
      ab = { newMs: med(a), oldMs: med(b), newRounds: a, oldRounds: b };
    }
    window.__bench = {
      ms: Number(ms.toFixed(2)),
      fps: Number((1000 / ms).toFixed(1)),
      worstMs: Number(worst.toFixed(2)),
      ab,
      size: [renderer.domElement.width, renderer.domElement.height],
    };
    window.__shotReady = true;
    return;
  }

  if (SHOT) {
    frames++;
    if (frames >= 3) {
      const gl = renderer.getContext();
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      window.__glInfo = {
        webgl2: typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext,
        renderer: dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
        size: [renderer.domElement.width, renderer.domElement.height],
        calls: renderer.info.render.calls,
        tris: renderer.info.render.triangles,
      };
      window.__shotReady = true;
      return;
    }
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
