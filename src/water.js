import * as THREE from 'three';
import { timeUniform } from './shared.js';

// Water surface: real refraction through a physical material, plus a
// procedural wave field that drives both the vertex height and the shading
// normal. No normal-map sliding, so the pattern never repeats or swims.

const WAVES = [
  // dir x, dir z, wavenumber, amplitude, speed
  [0.94, 0.34, 7.0, 0.0016, 0.55],
  [0.94, 0.34, 18.0, 0.002, 1.25],
  [-0.52, 0.85, 27.0, 0.0015, -1.7],
  [0.71, -0.71, 43.0, 0.0011, 2.3],
  [-0.98, -0.18, 66.0, 0.0007, -3.1],
  [0.2, 0.98, 95.0, 0.00025, 4.0],
  [0.62, 0.78, 140.0, 0.00014, 5.2],
  [-0.3, 0.95, 210.0, 0.00009, -6.4],
  [0.85, -0.53, 300.0, 0.00005, 7.1],
];

function glslFloat(n) {
  return n.toFixed(7);
}

const RIPPLE_GLSL = /* glsl */ `
uniform float uTime;

float rippleH(vec2 p, float t) {
  float h = 0.0;
${WAVES.map(
  ([dx, dz, k, a, s]) =>
    `  h += ${glslFloat(a)} * sin(dot(p, vec2(${glslFloat(dx)}, ${glslFloat(
      dz
    )})) * ${glslFloat(k)} + t * ${glslFloat(s)});`
).join('\n')}
  return h;
}

vec2 rippleGrad(vec2 p, float t) {
  vec2 g = vec2(0.0);
${WAVES.map(
  ([dx, dz, k, a, s]) =>
    `  g += ${glslFloat(a * k)} * vec2(${glslFloat(dx)}, ${glslFloat(
      dz
    )}) * cos(dot(p, vec2(${glslFloat(dx)}, ${glslFloat(dz)})) * ${glslFloat(
      k
    )} + t * ${glslFloat(s)});`
).join('\n')}
  return g;
}
`;

export function createWaterSurfaceMaterial({
  color = 0x0a2426,
  light = new THREE.Vector3(0, 1.0, 0.02),
  panel = new THREE.Vector2(0.55, 0.09),
} = {}) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: timeUniform,
      uColor: { value: new THREE.Color(color) },
      uLight: { value: light.clone() },
      uPanel: { value: panel.clone() },
      uEnv: { value: null },
    },
    vertexShader: /* glsl */ `
      varying vec2 vP;
      varying vec3 vWorld;
      ${RIPPLE_GLSL}
      void main() {
        vec3 p = position;
        p.y += rippleH(p.xz, uTime);
        vP = p.xz;
        vec4 wp = modelMatrix * vec4(p, 1.0);
        vWorld = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform vec3 uLight;
      uniform vec2 uPanel;
      uniform samplerCube uEnv;
      varying vec2 vP;
      varying vec3 vWorld;
      ${RIPPLE_GLSL}

      void main() {
        vec2 g = rippleGrad(vP, uTime);
        vec3 n = normalize(vec3(-g.x, 1.0, -g.y));
        vec3 V = normalize(cameraPosition - vWorld);
        if (dot(n, V) < 0.0) n = -n;

        float facing = clamp(dot(n, V), 0.0, 1.0);
        float F = 0.02 + 0.98 * pow(1.0 - facing, 5.0);
        vec3 R = reflect(-V, n);

        // Reflection of the real room, captured once into a cube map.
        vec3 refl = textureCube(uEnv, R, 1.0).rgb * 1.9 * vec3(0.92, 0.96, 0.94);
        refl += vec3(0.008, 0.012, 0.013);

        // A dark room still puts some light on the surface from above.
        refl += vec3(0.015, 0.02, 0.019) * smoothstep(0.0, 0.55, R.y);

        // Grazing band at the far edge: total internal reflection of the
        // illuminated pool behind the water.
        float far = smoothstep(1.0, -1.4, vWorld.z);
        refl += vec3(0.03, 0.04, 0.038) * far * far;

        vec3 L = normalize(uLight - vWorld);
        vec3 H = normalize(L + V);
        float spec = pow(max(dot(n, H), 0.0), 520.0) * 0.3;

        vec3 col = mix(uColor, refl, clamp(F * 1.15, 0.0, 1.0)) + spec;
        float a = clamp(0.35 + F * 0.65, 0.0, 1.0);
        gl_FragColor = vec4(col, a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

export function animateWaterSurface(material) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = timeUniform;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vWaterWorld;\n${RIPPLE_GLSL}`)
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        transformed.y += rippleH(transformed.xz, uTime);
        vWaterWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vWaterWorld;\n${RIPPLE_GLSL}`)
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        {
          vec2 g = rippleGrad(vWaterWorld.xz, uTime);
          vec3 nW = normalize(vec3(-g.x, 1.0, -g.y));
          normal = normalize((viewMatrix * vec4(nW, 0.0)).xyz);
        }`
      );
  };
  material.customProgramCacheKey = () => 'water-surface-v1';
  return material;
}

// Water body: view-ray path length through the pool box, tinted by
// absorption. This is what makes the pool read as filled with water.
export function createWaterVolume({ min, max, color = 0x0e3a3c, density = 0.75, opacity = 0.85 }) {
  const geo = new THREE.BoxGeometry(max.x - min.x, max.y - min.y, max.z - min.z);
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uMin: { value: min.clone() },
      uMax: { value: max.clone() },
      uColor: { value: new THREE.Color(color) },
      uDensity: { value: density },
      uOpacity: { value: opacity },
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
      uniform vec3 uMin;
      uniform vec3 uMax;
      uniform vec3 uColor;
      uniform float uDensity;
      uniform float uOpacity;
      varying vec3 vWorld;

      void main() {
        vec3 ro = cameraPosition;
        vec3 rd = normalize(vWorld - ro);
        vec3 inv = 1.0 / rd;
        vec3 t0 = (uMin - ro) * inv;
        vec3 t1 = (uMax - ro) * inv;
        vec3 tmin = min(t0, t1);
        vec3 tmax = max(t0, t1);
        float tNear = max(max(tmin.x, tmin.y), tmin.z);
        float tFar = min(min(tmax.x, tmax.y), tmax.z);
        float path = max(0.0, tFar - tNear);
        float a = 1.0 - exp(-path * uDensity);
        gl_FragColor = vec4(uColor, a * uOpacity);
      }
    `,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set((min.x + max.x) / 2, (min.y + max.y) / 2, (min.z + max.z) / 2);
  mesh.renderOrder = 1;
  return mesh;
}
