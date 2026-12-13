import * as THREE from 'three';
import { timeUniform } from './shared.js';

// Pool aerator: a small air stone on the sand, a supply tube, and a
// column of rising bubbles. Bubbles are one Points draw with a vertex shader,
// so the whole stream costs almost nothing.
export function createAerator({ x, z, sandY, waterY }) {
  const group = new THREE.Group();
  const height = waterY - sandY - 0.004;

  const stone = new THREE.Mesh(
    new THREE.CylinderGeometry(0.016, 0.019, 0.055, 14),
    new THREE.MeshStandardMaterial({ color: 0x70766c, roughness: 0.95, metalness: 0 })
  );
  stone.rotation.z = Math.PI / 2;
  stone.position.set(x, sandY + 0.019, z);
  stone.castShadow = false;
  group.add(stone);

  const tube = new THREE.Mesh(
    new THREE.CylinderGeometry(0.0032, 0.0032, waterY - sandY + 0.03, 6),
    // Pale silicone airline, the way a real aerator hose reads in water. The
    // old near-black tube looked like a scratch across the glass.
    new THREE.MeshStandardMaterial({ color: 0x8e968c, roughness: 0.42, metalness: 0 })
  );
  tube.position.set(x + 0.005, (sandY + waterY) / 2 + 0.012, z + 0.004);
  group.add(tube);

  const COUNT = 260;
  const pos = new Float32Array(COUNT * 3);
  const phase = new Float32Array(COUNT);
  const speed = new Float32Array(COUNT);
  const size = new Float32Array(COUNT);
  for (let i = 0; i < COUNT; i++) {
    const r = Math.sqrt(Math.random()) * 0.05;
    const a = Math.random() * Math.PI * 2;
    pos[i * 3] = Math.cos(a) * r;
    pos[i * 3 + 1] = Math.random() * height;
    pos[i * 3 + 2] = Math.sin(a) * r;
    phase[i] = Math.random() * 6.283;
    speed[i] = 0.07 + Math.random() * 0.1;
    size[i] = 0.0012 + Math.random() * 0.0026;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1));
  geo.setAttribute('aSpeed', new THREE.BufferAttribute(speed, 1));
  geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));

  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
    uniforms: {
      uTime: timeUniform,
      uHeight: { value: height },
      uOrigin: { value: new THREE.Vector3(x, sandY + 0.026, z) },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uHeight;
      uniform vec3 uOrigin;
      attribute float aPhase;
      attribute float aSpeed;
      attribute float aSize;
      varying float vAlpha;
      void main() {
        float y = mod(position.y + uTime * aSpeed, uHeight);
        float k = y / uHeight;
        vec3 p = uOrigin + vec3(
          position.x + sin(uTime * 2.3 + aPhase) * (0.003 + 0.014 * k),
          y,
          position.z + cos(uTime * 1.9 + aPhase) * (0.003 + 0.011 * k)
        );
        vec4 mv = viewMatrix * vec4(p, 1.0);
        gl_PointSize = aSize * 2500.0 / max(0.2, -mv.z);
        gl_Position = projectionMatrix * mv;
        vAlpha = smoothstep(0.0, 0.05, k) * (1.0 - smoothstep(0.9, 1.0, k));
      }
    `,
    fragmentShader: /* glsl */ `
      varying float vAlpha;
      void main() {
        vec2 c = gl_PointCoord - 0.5;
        float r = length(c);
        if (r > 0.5) discard;
        float body = smoothstep(0.5, 0.24, r);
        float rim = smoothstep(0.46, 0.38, r) * smoothstep(0.26, 0.34, r);
        float a = (body * 0.42 + rim * 0.5) * vAlpha;
        vec3 col = mix(vec3(0.82, 0.9, 0.9), vec3(1.0), rim);
        gl_FragColor = vec4(col, a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });

  const bubbles = new THREE.Points(geo, mat);
  bubbles.frustumCulled = false;
  bubbles.renderOrder = 4;
  group.add(bubbles);

  return { group };
}
