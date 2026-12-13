import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkeleton } from 'three/addons/utils/SkeletonUtils.js';
import { addCaustics } from './caustics.js';

// All four species are hand-built for this scene in Blender from reference
// anatomy. See CREDITS.md and scripts/make-*.py.
//
// Each species moves in its own way:
//   gar      - slow, stiff glide on long shallow arcs, tail sculls lazily
//   bass     - deliberate patrol that slows almost to a stop, then surges
//   bluegill - hovers over cover with quick fin work and short flicks
//   molly    - small silver school that drifts and shimmers together
// Speed also drives the tail beat, so a hovering fish does not wag hard.

const loader = new GLTFLoader();
// Build the URLs from the page base: the same files then load from the dev
// server root and from a GitHub Pages project path such as /pool/.
const MODEL_BASE = `${import.meta.env.BASE_URL}models/`;
// The four models are about 35 MB together. Report how much has arrived, so
// the loading message on a slow link is not a still black screen.
const loadingEl = document.getElementById('loading');
const progress = new Map();
const MODEL_COUNT = 4;
function trackModel(name) {
  return (e) => {
    if (!e || !e.lengthComputable || !e.total) return;
    progress.set(name, e.loaded / e.total);
    if (!loadingEl) return;
    let sum = 0;
    for (const v of progress.values()) sum += v;
    const pct = Math.min(99, Math.round((sum / MODEL_COUNT) * 100));
    loadingEl.textContent = `Loading the pool\u2026 ${pct}%`;
  };
}
const [bassGltf, bluegillGltf, garGltf, mollyGltf] = await Promise.all([
  loader.loadAsync(`${MODEL_BASE}largemouth-bass.glb`, trackModel('bass')),
  loader.loadAsync(`${MODEL_BASE}bluegill.glb`, trackModel('bluegill')),
  loader.loadAsync(`${MODEL_BASE}florida-gar.glb`, trackModel('gar')),
  loader.loadAsync(`${MODEL_BASE}sailfin-molly.glb`, trackModel('molly')),
]);

function hash(n) {
  const s = Math.sin(n * 127.1) * 43758.5453;
  return s - Math.floor(s);
}

function measure(gltf) {
  const box = new THREE.Box3().setFromObject(gltf.scene);
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  return { length: size.z, center };
}

const SPECIES = [
  {
    // Three bass share the pool: one adult and two younger fish.
    name: 'largemouth bass',
    gltf: bassGltf,
    count: 3,
    size: [0.28, 0.31],
    behavior: 'bass',
  },
  {
    name: 'bluegill',
    gltf: bluegillGltf,
    count: 8,
    size: [0.125, 0.145],
    behavior: 'bluegill',
  },
  {
    // Two Florida gars, the gar of the Everglades. Alligator gar are not
    // native to the Everglades, so this pool stays with the local species.
    name: 'florida gar',
    gltf: garGltf,
    count: 2,
    size: [0.36, 0.43],
    behavior: 'gar',
  },
  {
    // Sailfin mollies are native to Florida fresh water. A dozen small fish
    // give the open water a moving silver school around the larger fish.
    name: 'sailfin molly',
    gltf: mollyGltf,
    count: 12,
    size: [0.062, 0.076],
    behavior: 'molly',
  },
];

// Fixed stations put the fish where the lens can read them. The numbers are
// pool coordinates, chosen against the plant beds in plants.js.
const STATIONS = {
  'florida gar': [
    // Broadside to the window at t = 7.4 s, high in the open water above the
    // coontail and clear of the planted far wall.
    { x: -0.28, y: 0.66, z: 0.42, phase: -Math.PI / 2 - 7.4 * 0.3, length: 0.43 },
    // A second, younger gar farther back and to the right. The phase puts it
    // broadside too, so the still shows both long bodies.
    { x: 0.75, y: 0.6, z: -0.35, phase: Math.PI / 2 - 7.4 * 0.3, length: 0.36 },
  ],
  'largemouth bass': [
    // Right of the gar, nose toward the centre of the pool. The phase puts the
    // still at the middle of a leftward pass through the window view.
    { x: 0.6, y: 0.49, z: 0.55, phase: Math.PI / 2 - 7.4 * 0.17 - 0.85 * Math.sin(7.4 * 0.17), length: 0.3 },
    // A younger bass lower and farther back, under the molly school.
    { x: -0.05, y: 0.38, z: 0.2, phase: -0.3, length: 0.28 },
    // A third bass on the far right, near the ladder.
    { x: 1.0, y: 0.52, z: -0.05, phase: -0.676, length: 0.29 },
  ],
  bluegill: [
    // A loose school in the left half of the window view, 0.5-1 m behind the
    // glass. Phases keep the t = 7.4 headings mixed left and right.
    { x: -0.86, y: 0.53, z: 0.62, phase: -2.851 },
    { x: -0.72, y: 0.45, z: 0.58, phase: 0.649 },
    { x: -0.6, y: 0.58, z: 0.66, phase: -2.201 },
    { x: -0.46, y: 0.48, z: 0.6, phase: 0.349 },
    { x: -0.32, y: 0.56, z: 0.64, phase: -2.651 },
    { x: -0.06, y: 0.43, z: 0.58, phase: 0.849 },
    { x: 0.07, y: 0.54, z: 0.62, phase: -2.451 },
    { x: -0.2, y: 0.61, z: 0.7, phase: 0.499 },
  ],
  'sailfin molly': [
    // A loose silver school in the open centre-right. The phases are nearly
    // shared, so the group drifts together; small offsets keep it from
    // looking like a rigid grid.
    { x: 0.12, y: 0.58, z: 0.7, phase: 0.02 },
    { x: 0.18, y: 0.62, z: 0.66, phase: 0.08 },
    { x: 0.24, y: 0.55, z: 0.62, phase: -0.04 },
    { x: 0.3, y: 0.6, z: 0.74, phase: 0.1 },
    { x: 0.36, y: 0.56, z: 0.66, phase: 0.0 },
    { x: 0.42, y: 0.62, z: 0.78, phase: 0.06 },
    { x: 0.15, y: 0.6, z: 0.62, phase: -0.06 },
    { x: 0.21, y: 0.53, z: 0.76, phase: 0.12 },
    { x: 0.27, y: 0.63, z: 0.7, phase: -0.02 },
    { x: 0.33, y: 0.55, z: 0.78, phase: 0.04 },
    { x: 0.39, y: 0.61, z: 0.64, phase: 0.09 },
    { x: 0.45, y: 0.57, z: 0.72, phase: -0.05 },
  ],
};

// Motion envelope per species. amp is in metres, rate in radians per second.
const GAIT = {
  gar: {
    // A 1.2 m glide across the pool window, three times the old tank path.
    amp: { x: 0.6, y: 0.012, z: 0.12 },
    rate: 0.3,
    yRate: 0.21,
    turn: 0.8,
    bank: 0.45,
    bankMax: 0.07,
    tailBase: 0.42,
    tailGain: 9,
    pitch: 0.4,
    pitchMax: 0.08,
  },
  bass: {
    // A 1.1 m pass with a long slow phase at each end: the surge term makes
    // the angular rate swing from 0.02 to 0.31 rad/s without ever reversing.
    amp: { x: 0.55, y: 0.016, z: 0.08 },
    rate: 0.17,
    surge: 0.85,
    surgeRate: 0.17,
    yRate: 0.31,
    turn: 2.4,
    bank: 0.7,
    bankMax: 0.13,
    tailBase: 0.78,
    tailGain: 6,
    pitch: 0.5,
    pitchMax: 0.12,
  },
  bluegill: {
    // A 16 cm hover orbit with a fast surge phase. Scaling the pool path did
    // not change the shape: each fish still slows, hovers, then darts along
    // the same smooth arc.
    amp: { x: 0.08, y: 0.008, z: 0.03 },
    rate: 0.5,
    surge: 0.42,
    surgeRate: 1.1,
    yRate: 0.8,
    turn: 5.0,
    bank: 0.8,
    bankMax: 0.16,
    tailBase: 1.5,
    tailGain: 16,
    pitch: 0.4,
    pitchMax: 0.1,
  },
  molly: {
    // Sailfin mollies: a school of 6-8 cm fish with a short, slow drift and a
    // fast tail. The group stays together, but the small bodies shimmer.
    amp: { x: 0.26, y: 0.012, z: 0.08 },
    rate: 0.34,
    surge: 0.18,
    surgeRate: 0.55,
    yRate: 0.75,
    turn: 3.0,
    bank: 0.8,
    bankMax: 0.1,
    tailBase: 2.1,
    tailGain: 15,
    pitch: 0.4,
    pitchMax: 0.08,
  },
};

export function createFishSchool({ fixedTime = null, maxAnisotropy = 8 }) {
  const group = new THREE.Group();
  const school = [];
  let seed = 1;

  // Shared textures: sharpen the scale and normal maps at grazing angles.
  // Without this the flank turns to mush on a fish seen down the length.
  for (const species of SPECIES) {
    species.gltf.scene.traverse((o) => {
      if (!o.isMesh || !o.material) return;
      for (const key of ['map', 'normalMap']) {
        const tex = o.material[key];
        if (tex && tex.anisotropy !== maxAnisotropy) {
          tex.anisotropy = maxAnisotropy;
          tex.needsUpdate = true;
        }
      }
    });
  }

  for (const species of SPECIES) {
    const { length: modelLen, center } = measure(species.gltf);
    const stations = STATIONS[species.name];

    for (let i = 0; i < species.count; i++) {
      seed += 1.7;
      const r = hash(seed * 2.1);
      const r2 = hash(seed * 4.7);
      const r3 = hash(seed * 6.3);
      const st = stations[i % stations.length];
      const length =
        st.length ??
        (species.count === 1
          ? species.size[0]
          : THREE.MathUtils.lerp(species.size[0], species.size[1], r));
      // Oriented capsule for collisions: the body is long and thin, so a
      // sphere per fish would either miss the nose/tail or push too hard.
      const radius = Math.max(0.007, length * 0.085);
      const halfLength = length * 0.35;

      // SkeletonUtils keeps skinned meshes independent per clone.
      const root = cloneSkeleton(species.gltf.scene);
      root.traverse((o) => {
        if (o.isMesh) {
          // Eyes, lips and mouths are a few millimetres across. Their shadows
          // land on the fish itself, but each one is another draw call in the
          // 4096 shadow map, so they stay out of it.
          o.castShadow = !/^(Eye_|Mouth|Lip)/.test(o.material?.name || '');
          o.receiveShadow = false;
          if (o.material) {
            const m = o.material.clone();
            m.envMapIntensity = 0.25;
            // Wet skin and fins: a thin clear coat over the painted scales.
            if (m.name === 'Skin_Gar') {
              // Ganoid armour: glossy enamel plates over dark olive skin. The
              // texture carries the diamond scales; keep the normal map soft.
              const armour = new THREE.MeshPhysicalMaterial({
                map: m.map || null,
                normalMap: m.normalMap || null,
                // The pool light is top-down; lift the flank a little and push
                // the hue toward olive so the gar is not a black silhouette.
                color: new THREE.Color(1.24, 1.33, 1.08),
                // Wet ganoid enamel: hard, glassy plates over matte skin.
                roughness: 0.46,
                metalness: 0,
                clearcoat: 0.28,
                clearcoatRoughness: 0.22,
                specularIntensity: 0.45,
                envMapIntensity: 0.8,
                normalScale: new THREE.Vector2(1.1, 1.1),
                name: m.name,
              });
              o.material = armour;
            } else if (m.name === 'Fin_Gar') {
              // Dark olive membranes with pale rays. Never let the fins turn
              // into pale sheets under the pool light.
              const fin = new THREE.MeshPhysicalMaterial({
                map: m.map || null,
                color: new THREE.Color(1.45, 1.55, 1.3),
                roughness: 0.62,
                metalness: 0,
                clearcoat: 0.08,
                clearcoatRoughness: 0.42,
                specularIntensity: 0.22,
                envMapIntensity: 0.34,
                sheen: 0.55,
                sheenColor: new THREE.Color(0.82, 0.74, 0.52),
                sheenRoughness: 0.6,
                side: THREE.DoubleSide,
                name: m.name,
              });
              o.material = fin;
            } else if (m.name && m.name.startsWith('Skin_')) {
              // Baked scale colour and normal maps from the build references.
              // The bluegill needs the most lift: its bars sit in dark olive,
              // and tannin water swallows the flank.
              // The bluegill lift keeps blue low: an even lift plus the cool
              // iridescence had turned its olive flank silver-blue.
              const lift =
                m.name === 'Skin_Bass'
                  ? [1.26, 1.29, 1.16]
                  : m.name === 'Skin_Bluegill'
                    ? [1.14, 1.22, 1.06]
                    : [1, 1, 1];
              const isMolly = m.name === 'Skin_Molly';
              // A real fish flank is a wet, slightly translucent dielectric:
              // a clear mucous coat over scale relief, a soft sheen from the
              // dermis, and in the molly and bluegill a silver-blue structural
              // iridescence that shifts with the viewing angle.
              const wet = new THREE.MeshPhysicalMaterial({
                map: m.map || null,
                normalMap: m.normalMap || null,
                color: new THREE.Color(...lift),
                // Enough gloss to read wet, not so much that the white
                // reflection erases the bars, spots and lateral stripe.
                roughness: isMolly ? 0.46 : 0.44,
                metalness: 0,
                clearcoat: isMolly ? 0.12 : 0.1,
                clearcoatRoughness: 0.3,
                specularIntensity: 0.4,
                envMapIntensity: isMolly ? 0.9 : 0.78,
                iridescence: isMolly ? 0.55 : m.name === 'Skin_Bluegill' ? 0.24 : 0.16,
                iridescenceIOR: 1.34,
                iridescenceThicknessMinimum: 110,
                iridescenceThicknessMaximum: 480,
                sheen: isMolly ? 0.45 : 0.25,
                sheenColor: new THREE.Color(0.62, 0.7, 0.72),
                sheenRoughness: 0.55,
                side: m.side,
                name: m.name,
              });
              // The scale relief is the whole point of the 3K bake: let it
              // read at 1:1 instead of hiding under a smooth clear coat.
              wet.normalScale.set(1.9, 1.9);
              // Dapples of skylight bent by the surface, fixed in the water.
              addCaustics(wet, { strength: 0.16, skinned: true });
              o.material = wet;
            } else if (m.name && m.name.startsWith('Fin_')) {
              const isMolly = m.name.startsWith('Fin_Molly');
              const isBluegill = m.name.startsWith('Fin_Bluegill');
              const finMat = new THREE.MeshPhysicalMaterial({
                map: m.map || null,
                // Bluegill fins are dusky olive-amber, not bright gold. Tint
                // the baked orange down toward the real membrane colour.
                color: isMolly
                  ? new THREE.Color(0.98, 0.94, 0.82)
                  : isBluegill
                    ? new THREE.Color(0.84, 0.94, 0.7)
                    : new THREE.Color(0.95, 0.98, 0.84),
                roughness: 0.56,
                metalness: 0,
                clearcoat: 0.12,
                clearcoatRoughness: 0.4,
                specularIntensity: 0.3,
                envMapIntensity: 0.42,
                // Thin, wet membranes catch light along the rays. Additive
                // sheen reads as translucency without alpha-sort artefacts.
                sheen: isMolly ? 0.55 : 0.7,
                sheenColor: new THREE.Color(0.8, 0.79, 0.6),
                sheenRoughness: 0.52,
                side: THREE.DoubleSide,
                name: m.name,
              });
              addCaustics(finMat, { strength: 0.1, skinned: true });
              o.material = finMat;
            } else if (m.name && m.name.startsWith('Eye_')) {
              // A hard coat over the curved iris cap caught the top light and
              // turned the dark amber ring into a white doughnut. Only the
              // sclera keeps the wet coat; iris, limbal ring and pupil stay
              // matte so the eye reads dark with one small catchlight.
              const matte = /Iris|Limbal/.test(m.name);
              const pupil = /Pupil/.test(m.name);
              // Older gar builds name the iris material Eye_Gar.
              const iris = /Iris/.test(m.name) || m.name === 'Eye_Gar';
              o.material = new THREE.MeshPhysicalMaterial({
                map: m.map || null,
                // The baked iris is bright amber; at 6 mm it read as an orange
                // LED. Knock it back so the eye stays dark with a warm ring.
                // The gar iris is pale yellow in the reference photos, not
                // the dark amber of the bass and bluegill, so it keeps more
                // of its baked colour.
                color: iris
                  ? m.name === 'Eye_Iris_Gar' || m.name === 'Eye_Gar'
                    ? new THREE.Color(0.46, 0.36, 0.16)
                    : new THREE.Color(0.2, 0.19, 0.18)
                  : m.color
                    ? m.color.clone()
                    : new THREE.Color(0xffffff),
                // The iris is dark amber under a wet cornea, so it keeps a
                // small hard catchlight instead of reading as a flat dot.
                roughness: pupil ? 0.12 : matte ? 0.38 : 0.2,
                metalness: 0,
                clearcoat: pupil ? 0.85 : matte ? 0.28 : 0.6,
                clearcoatRoughness: pupil ? 0.06 : matte ? 0.3 : 0.1,
                specularIntensity: pupil ? 0.75 : matte ? 0.3 : 0.55,
                envMapIntensity: pupil ? 1.0 : matte ? 0.3 : 0.7,
                name: m.name,
              });
            } else if (m.name && /^(Mouth|Lip|Gill|Seam|Tooth|EarFlap)/.test(m.name)) {
              // Matte mouth, lip, gill and ear-flap materials. A glossy clear
              // coat turned these thin surfaces into pale wires.
              o.material = new THREE.MeshPhysicalMaterial({
                color: m.color ? m.color.clone() : new THREE.Color(0xffffff),
                roughness: 0.64,
                metalness: 0,
                clearcoat: 0.12,
                clearcoatRoughness: 0.42,
                envMapIntensity: 0.3,
                side: THREE.DoubleSide,
                name: m.name,
              });
            } else if (m.name) {
              // Solid eye rims and other small parts.
              o.material = new THREE.MeshPhysicalMaterial({
                color: m.color ? m.color.clone() : new THREE.Color(0xffffff),
                roughness: 0.52,
                metalness: 0,
                clearcoat: 0.3,
                clearcoatRoughness: 0.3,
                envMapIntensity: 0.35,
                side: m.side,
                name: m.name,
              });
            } else {
              o.material = m;
            }
          }
        }
      });
      // Centre the model on its own bounding box, then turn its nose (+Z)
      // to the school's forward axis (+X).
      root.position.sub(center);
      const holder = new THREE.Group();
      holder.add(root);
      holder.rotation.y = Math.PI / 2;
      holder.scale.setScalar(length / modelLen);

      const fish = new THREE.Group();
      fish.add(holder);

      const mixer = new THREE.AnimationMixer(root);
      const clip = THREE.AnimationClip.findByName(species.gltf.animations, 'Swim');
      let action = null;
      let clipOffset = 0;
      if (clip) {
        action = mixer.clipAction(clip);
        action.play();
        clipOffset = r2 * clip.duration;
      }

      const gait = GAIT[species.behavior];
      school.push({
        group: fish,
        mixer,
        action,
        clipOffset,
        gait,
        species: species.name,
        base: new THREE.Vector3(st.x, st.y, st.z),
        phase: st.phase,
        p2: r2 * 6.28,
        p3: r3 * 6.28,
        length,
        radius,
        halfLength,
        offset: new THREE.Vector3(),
        tailRate: gait.tailBase,
        lastSpeed: 0,
        lastPitch: 0,
        heading: new THREE.Vector3(1, 0, 0),
        bank: 0,
      });
      group.add(fish);
    }
  }

  // Analytic station for each species. Same function feeds the still pose and
  // the live loop, so the frame at t = 7.4 is exactly this motion.
  function stationAt(f, u, out) {
    const g = f.gait;
    const b = f.base;
    if (g === GAIT.gar) {
      const th = u * g.rate + f.phase;
      out.set(
        b.x + Math.cos(th) * g.amp.x,
        b.y + Math.sin(u * 0.21 + f.p2) * g.amp.y,
        b.z + Math.sin(th) * g.amp.z
      );
    } else {
      // Bass and bluegill share a hover-and-surge orbit. The surge term makes
      // the angular rate swing but never reverse, so the fish slows to a
      // near-hover and then pushes on along the same smooth arc.
      const th = u * g.rate + g.surge * Math.sin(u * g.surgeRate) + f.phase;
      out.set(
        b.x + Math.cos(th) * g.amp.x,
        b.y + Math.sin(u * g.yRate + f.p2) * g.amp.y,
        b.z + Math.sin(th) * g.amp.z
      );
    }
    return out;
  }

  const next = new THREE.Vector3();
  const prev = new THREE.Vector3();
  const dir = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const right = new THREE.Vector3();
  const trueUp = new THREE.Vector3();
  const basis = new THREE.Matrix4();
  let lastTime = 0;

  // Put every fish on its path heading before the first frame. Starting from a
  // constant +X made the first live second and every still face the same way.
  {
    const u0 = fixedTime !== null ? fixedTime : 0;
    for (const f of school) {
      stationAt(f, u0, prev);
      stationAt(f, u0 + 0.08, next);
      dir.subVectors(next, prev);
      dir.y = 0;
      if (dir.lengthSq() > 1e-8) f.heading.copy(dir.normalize());
      f.bank = 0;
      f.pitch = 0;
    }
  }

  function poseAt(f, u, dt, snap) {
    stationAt(f, u, prev);
    stationAt(f, u + 0.08, next);
    dir.subVectors(next, prev);
    const speed = dir.length() / 0.08;
    // Heading is always horizontal. At a slow point in the path the vertical
    // bob can be larger than the horizontal step, and a 3D heading would tip
    // the fish up on its tail. Climb and dive belong in the pitch below.
    dir.y = 0;
    if (dir.lengthSq() > 1e-8) dir.normalize();
    else dir.copy(f.heading);

    if (snap) {
      // A still is a true frame of the motion, not a smoothing start-up.
      f.heading.copy(dir);
      f.bank = 0;
    } else {
      // Species turning ability. A gar carves wide, slow arcs; a bluegill
      // snaps around in a fraction of a second.
      const k = 1 - Math.exp(-dt * f.gait.turn);
      f.heading.lerp(dir, k).normalize();
      const turn = dir.x * f.heading.z - dir.z * f.heading.x;
      const bankTarget = THREE.MathUtils.clamp(
        turn * f.gait.bank,
        -f.gait.bankMax,
        f.gait.bankMax
      );
      f.bank += (bankTarget - f.bank) * (1 - Math.exp(-dt * 5));
    }

    // Slopes in metres per second. The old code divided a step length by a
    // speed floor, which flattened every climb into a level glide.
    const vy = (next.y - prev.y) / 0.08;
    const hs = Math.hypot(next.x - prev.x, next.z - prev.z) / 0.08;
    const pitchTarget = THREE.MathUtils.clamp(
      Math.atan2(vy, Math.max(hs, 0.02)) * f.gait.pitch,
      -f.gait.pitchMax,
      f.gait.pitchMax
    );
    if (snap) f.pitch = pitchTarget;
    else f.pitch += (pitchTarget - f.pitch) * (1 - Math.exp(-dt * 4));

    f.group.position.copy(prev).add(f.offset);
    right.crossVectors(f.heading, up).normalize();
    trueUp.crossVectors(right, f.heading).normalize();
    basis.makeBasis(f.heading, trueUp, right);
    f.group.quaternion.setFromRotationMatrix(basis);
    f.group.rotateZ(f.pitch);
    f.group.rotateX(f.bank);

    const rate = THREE.MathUtils.clamp(
      f.gait.tailBase + speed * f.gait.tailGain,
      f.gait.tailBase * 0.8,
      2.6
    );
    f.tailRate = rate;
    f.lastSpeed = speed;
    f.lastPitch = f.pitch;
    return speed;
  }

  // Collision solver. Each fish is an oriented capsule along its heading.
  // Pairs that touch are pushed apart, and the push is added to a decaying
  // offset so the fish keeps the correction for a few frames instead of
  // snapping back onto the analytic path and into its neighbour again.
  const segA0 = new THREE.Vector3();
  const segA1 = new THREE.Vector3();
  const segB0 = new THREE.Vector3();
  const segB1 = new THREE.Vector3();
  const closeA = new THREE.Vector3();
  const closeB = new THREE.Vector3();
  const d1 = new THREE.Vector3();
  const d2 = new THREE.Vector3();
  const rr = new THREE.Vector3();
  const n = new THREE.Vector3();

  function segmentEnds(f, a, b) {
    a.copy(f.group.position).addScaledVector(f.heading, -f.halfLength);
    b.copy(f.group.position).addScaledVector(f.heading, f.halfLength);
  }

  // Closest points between two 3D segments. Standard clamped solution; no
  // allocations in the hot path.
  function closestOnSegments(p1, q1, p2, q2) {
    d1.subVectors(q1, p1);
    d2.subVectors(q2, p2);
    rr.subVectors(p1, p2);
    const a = d1.dot(d1);
    const e = d2.dot(d2);
    const f = d2.dot(rr);
    let s;
    let t;
    if (a <= 1e-9 && e <= 1e-9) {
      closeA.copy(p1);
      closeB.copy(p2);
      return;
    }
    if (a <= 1e-9) {
      s = 0;
      t = Math.min(1, Math.max(0, f / e));
    } else {
      const c = d1.dot(rr);
      if (e <= 1e-9) {
        t = 0;
        s = Math.min(1, Math.max(0, -c / a));
      } else {
        const b = d1.dot(d2);
        const denom = a * e - b * b;
        s = denom !== 0 ? Math.min(1, Math.max(0, (b * f - c * e) / denom)) : 0;
        t = (b * s + f) / e;
        if (t < 0) {
          t = 0;
          s = Math.min(1, Math.max(0, -c / a));
        } else if (t > 1) {
          t = 1;
          s = Math.min(1, Math.max(0, (b - c) / a));
        }
      }
    }
    closeA.copy(p1).addScaledVector(d1, s);
    closeB.copy(p2).addScaledVector(d2, t);
  }

  function resolveCollisions() {
    for (let iter = 0; iter < 3; iter++) {
      for (let i = 0; i < school.length; i++) {
        const a = school[i];
        segmentEnds(a, segA0, segA1);
        for (let j = i + 1; j < school.length; j++) {
          const b = school[j];
          segmentEnds(b, segB0, segB1);
          closestOnSegments(segA0, segA1, segB0, segB1);
          const minDist = a.radius + b.radius;
          n.subVectors(closeA, closeB);
          const dist = n.length();
          if (dist >= minDist) continue;
          if (dist < 1e-5) {
            n.set(a.phase - b.phase, 0.3, a.p2 - b.p2).normalize();
            if (n.lengthSq() < 1e-6) n.set(1, 0, 0);
          } else {
            n.multiplyScalar(1 / dist);
          }
          const push = (minDist - dist) * 0.5;
          a.group.position.addScaledVector(n, push);
          b.group.position.addScaledVector(n, -push);
          a.offset.addScaledVector(n, push);
          b.offset.addScaledVector(n, -push);
        }
      }
      // Keep the correction inside the pool and away from the walls, sand,
      // waterline and window glass.
      for (const f of school) {
        f.group.position.x = Math.min(1.92, Math.max(-1.92, f.group.position.x));
        f.group.position.y = Math.min(0.8, Math.max(0.12, f.group.position.y));
        f.group.position.z = Math.min(1.3, Math.max(-1.3, f.group.position.z));
        f.offset.x = Math.min(0.32, Math.max(-0.32, f.offset.x));
        f.offset.y = Math.min(0.16, Math.max(-0.16, f.offset.y));
        f.offset.z = Math.min(0.32, Math.max(-0.32, f.offset.z));
      }
    }
  }

  function update(time) {
    const dt = Math.min(0.05, Math.max(0, time - lastTime));
    lastTime = time;

    for (const f of school) {
      // The collision offset decays, so every fish eases back onto its path.
      f.offset.multiplyScalar(Math.exp(-dt * 1.4));
      poseAt(f, time, dt, fixedTime !== null);
    }
    resolveCollisions();

    for (const f of school) {

      if (f.action && fixedTime !== null) {
        // Stills use a fixed clock, so drive the clip from that clock at the
        // cadence the motion would have at the same instant.
        f.mixer.setTime(fixedTime * f.tailRate + f.clipOffset);
      } else if (f.action) {
        f.action.timeScale = f.tailRate;
        f.mixer.update(dt);
      } else {
        f.group.rotateY(Math.sin(time * 2.2 + f.p2) * 0.05);
      }
    }
  }

  // Read-only state for the ?fishdebug=1 motion check. No render effect.
  function debugState() {
    return school.map((f) => ({
      species: f.species,
      pos: f.group.position.toArray(),
      heading: f.heading.toArray(),
      speed: f.lastSpeed,
      pitch: f.lastPitch,
      bank: f.bank,
      tail: f.tailRate,
      radius: f.radius,
      halfLength: f.halfLength,
      offset: f.offset.toArray(),
    }));
  }

  return { group, update, count: school.length, debugState };
}
