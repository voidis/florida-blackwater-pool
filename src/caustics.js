import * as THREE from 'three';
import { causticTime } from './shared.js';

// Caustics are injected into the standard materials that sit under water,
// so the pattern is lit like light and survives tone mapping.

export const causticUniforms = {
  uWaterY: { value: 0.85 },
  uCausticStrength: { value: 0.5 },
  uCausticScale: { value: 8.0 },
};

const CAUSTIC_GLSL = /* glsl */ `
uniform float uCausticTime;
uniform float uWaterY;
uniform float uCausticStrength;
uniform float uCausticScale;

// Iterative caustic field. Slow, but only used on the substrate, rock and
// back panel.
float causticField(vec2 uv, float time) {
  vec2 p = mod(uv * 6.2831853, 6.2831853) - 250.0;
  vec2 i = p;
  float c = 1.0;
  float inten = 0.005;
  for (int n = 0; n < 3; n++) {
    float t = time * (1.0 - (3.5 / float(n + 1)));
    i = p + vec2(cos(t - i.x) + sin(t + i.y), sin(t - i.y) + cos(t + i.x));
    c += 1.0 / length(vec2(p.x / (sin(i.x + t) / inten), p.y / (cos(i.y + t) / inten)));
  }
  c /= 3.0;
  c = 1.17 - pow(c, 1.4);
  return pow(abs(c), 7.0);
}
`;

export function addCaustics(material, { strength = 0.5, skinned = false } = {}) {
  const uniforms = {
    uCausticTime: causticTime,
    uWaterY: causticUniforms.uWaterY,
    uCausticStrength: { value: strength },
    uCausticScale: causticUniforms.uCausticScale,
  };

  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    // A skinned fish must use its posed vertex position, which only exists
    // after the skinning chunk. Static geometry is fine at begin_vertex.
    const anchor = skinned ? '#include <skinning_vertex>' : '#include <begin_vertex>';
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vCWorld;')
      .replace(
        anchor,
        `${anchor}\nvCWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vCWorld;\n${CAUSTIC_GLSL}`)
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
        {
          float under = smoothstep(0.0, 0.03, uWaterY - vCWorld.y);
          if (under > 0.0) {
            float c = causticField(vCWorld.xz * uCausticScale, uCausticTime);
            reflectedLight.directDiffuse +=
              diffuseColor.rgb * vec3(1.0, 0.97, 0.9) * c * uCausticStrength * under;
          }
        }`
      );
  };
  material.customProgramCacheKey = () => (skinned ? 'caustics-fish-v1' : 'caustics-v1');
  return material;
}
