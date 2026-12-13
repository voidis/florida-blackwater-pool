import * as THREE from 'three';
import { timeUniform } from './shared.js';

// Volumetric light shafts: a box inside the water, ray-marched in the
// fragment shader, additive. The beam is soft-edged and broken by noise.

const NOISE_GLSL = /* glsl */ `
float hash31(vec3 p) {
  p = fract(p * 0.3183099 + vec3(0.1, 0.2, 0.3));
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}

float vnoise(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(hash31(i + vec3(0,0,0)), hash31(i + vec3(1,0,0)), f.x),
        mix(hash31(i + vec3(0,1,0)), hash31(i + vec3(1,1,0)), f.x), f.y),
    mix(mix(hash31(i + vec3(0,0,1)), hash31(i + vec3(1,0,1)), f.x),
        mix(hash31(i + vec3(0,1,1)), hash31(i + vec3(1,1,1)), f.x), f.y),
    f.z);
}

float fbm2(vec3 p) {
  return 0.62 * vnoise(p) + 0.38 * vnoise(p * 2.13 + vec3(11.3, 7.1, 3.7));
}
`;

export function createLightShafts({
  min,
  max,
  lightPos,
  waterY,
  sandY,
  intensity = 0.8,
  color = 0xfff0d4,
  steps = 12,
}) {
  const geo = new THREE.BoxGeometry(max.x - min.x, max.y - min.y, max.z - min.z);
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    // FrontSide: the fragment depth is the near face of the volume, so the
    // shafts are not rejected by the sand and rocks behind them.
    side: THREE.FrontSide,
    uniforms: {
      uTime: timeUniform,
      uLightPos: { value: lightPos.clone() },
      uWaterY: { value: waterY },
      uSandY: { value: sandY },
      uIntensity: { value: intensity },
      uColor: { value: new THREE.Color(color) },
      uMin: { value: min.clone() },
      uMax: { value: max.clone() },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorld;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorld = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uLightPos;
      uniform float uWaterY;
      uniform float uSandY;
      uniform float uIntensity;
      uniform vec3 uColor;
      uniform vec3 uMin;
      uniform vec3 uMax;
      varying vec3 vWorld;
      ${NOISE_GLSL}

      void main() {
        vec3 ro = cameraPosition;
        vec3 rd = normalize(vWorld - ro);

        // March only inside the water box. Without this the samples sit in
        // front of the tank and the beam is missed.
        vec3 inv = 1.0 / rd;
        vec3 t0 = (uMin - ro) * inv;
        vec3 t1 = (uMax - ro) * inv;
        vec3 tmin = min(t0, t1);
        vec3 tmax = max(t0, t1);
        float tn = max(max(tmin.x, tmin.y), tmin.z);
        float tf = min(min(tmax.x, tmax.y), tmax.z);
        tn = max(tn, 0.0);
        float span = max(tf - tn, 0.0);
        float dt = span / float(${steps});
        float acc = 0.0;

        for (int i = 0; i < ${steps}; i++) {
          vec3 p = ro + rd * (tn + dt * (float(i) + 0.5));
          float inside = step(uSandY, p.y) * step(p.y, uWaterY);
          float axial = max(0.0, uLightPos.y - p.y);
          // The fixture is a bar, not a point: a sheet of light across x.
          float across = abs(p.z - uLightPos.z);
          float along = abs(p.x - uLightPos.x);
          float sheetHalf = 0.08 + axial * 0.45;
          float sheet = exp(-pow(across / sheetHalf, 2.0) * 2.4);
          float barMask = smoothstep(0.64, 0.4, along);

          // Stretch the noise vertically so the sheet breaks into filaments.
          float n = fbm2(vec3(p.x * 38.0, p.y * 7.0, p.z * 38.0) + vec3(0.0, -uTime * 0.12, uTime * 0.02));
          float shard = smoothstep(0.52, 0.76, n);
          // Discrete emitters along the bar break the sheet into beams.
          float slats = 0.35 + 0.65 * sin(along * 46.0 + n * 4.0);

          float vert = smoothstep(0.0, 0.05, axial) * (1.0 - smoothstep(0.54, 0.64, axial));
          acc += inside * sheet * barMask * shard * slats * vert;
        }

        vec3 col = uColor * acc * dt * uIntensity;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set((min.x + max.x) / 2, (min.y + max.y) / 2, (min.z + max.z) / 2);
  mesh.renderOrder = 4;
  return mesh;
}
