import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { BokehPass } from 'three/addons/postprocessing/BokehPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

// Camera optics and film: ground-truth ambient occlusion, depth of field, a
// little bloom, vignette, grain, a split-tone grade and SMAA. OutputPass
// applies ACES and sRGB once, at the end, after SMAA has cleaned the linear
// image (SMAA expects linear-srgb input).

const GradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    varying vec2 vUv;

    void main() {
      vec2 p = vUv - 0.5;
      float r2 = dot(p, p);
      // Very slight lateral colour fringing toward the frame edge.
      vec2 ca = p * r2 * 0.0022;
      vec3 c;
      c.r = texture2D(tDiffuse, vUv + ca).r;
      c.g = texture2D(tDiffuse, vUv).g;
      c.b = texture2D(tDiffuse, vUv - ca).b;

      // Split tone: cool shadows, warm highlights.
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c = mix(c * vec3(0.94, 1.0, 1.06), c * vec3(1.05, 1.01, 0.94), smoothstep(0.03, 0.5, l));

      // Gentle contrast around a low pivot keeps the dark water dark.
      c = max(vec3(0.0), (c - 0.012) * 1.06 + 0.012);

      c *= 1.0 - dot(p, p) * 0.38;

      float g = fract(sin(dot(vUv * 1024.0 + uTime * 13.0, vec2(12.9898, 78.233))) * 43758.5453);
      c += (g - 0.5) * 0.012;

      gl_FragColor = vec4(c, 1.0);
    }
  `,
};

export function createComposer(
  renderer,
  scene,
  camera,
  {
    focus = 1.52,
    width = renderer.domElement.width,
    height = renderer.domElement.height,
    gtao = true,
    smaa = true,
    aoHide = [],
    aoScale = 1,
  } = {}
) {
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));

  // Ground-truth AO. It runs on its own normal/depth prepass, so the
  // transparent sheets in the scene (glass, water surface, water volume,
  // light shafts) are hidden while that prepass runs: a transparent box has
  // no business writing occlusion.
  let ao = null;
  if (gtao) {
    ao = new GTAOPass(
      scene,
      camera,
      Math.max(2, Math.round(width * aoScale)),
      Math.max(2, Math.round(height * aoScale))
    );
    ao.output = GTAOPass.OUTPUT.Default;
    ao.blendIntensity = 0.92;
    ao.updateGtaoMaterial({
      radius: 0.11,
      distanceExponent: 1.35,
      thickness: 0.55,
      scale: 1.05,
      samples: 16,
      distanceFallOff: 1.0,
      screenSpaceRadius: false,
    });
    ao.updatePdMaterial({
      lumaPhi: 10,
      depthPhi: 2,
      normalPhi: 3,
      radius: 6,
      radiusExponent: 1,
      rings: 2,
      samples: 16,
    });
    // Occlusion is a soft, low-frequency signal that gets denoised anyway, so
    // the live view can compute it at half resolution and still keep every
    // contact shadow. Only the pixel work drops; the picture stays full size.
    const sizeAo = ao.setSize.bind(ao);
    ao.setSize = (w, h) =>
      sizeAo(
        Math.max(2, Math.round(w * aoScale)),
        Math.max(2, Math.round(h * aoScale))
      );
    const renderAo = ao.render.bind(ao);
    ao.render = function patchedRender(rendererRef, writeBuffer, readBuffer, dt, maskActive) {
      const hidden = [];
      for (const obj of aoHide) {
        if (obj && obj.visible) {
          obj.visible = false;
          hidden.push(obj);
        }
      }
      renderAo(rendererRef, writeBuffer, readBuffer, dt, maskActive);
      for (const obj of hidden) obj.visible = true;
    };
    composer.addPass(ao);
  }

  // A real lens behind 22 mm of glass: the fish plane is sharp, the far tile
  // wall and the gallery fall away softly.
  const bokeh = new BokehPass(scene, camera, {
    focus,
    aperture: 0.0024,
    maxblur: 0.0016,
  });
  composer.addPass(bokeh);

  const bloom = new UnrealBloomPass(
    new THREE.Vector2(width, height),
    0.14,
    0.5,
    0.9
  );
  composer.addPass(bloom);

  const grade = new ShaderPass(GradeShader);
  composer.addPass(grade);

  // SMAA runs in linear space, before tone mapping and the sRGB transfer.
  const smaaPass = smaa ? new SMAAPass() : null;
  if (smaaPass) composer.addPass(smaaPass);

  composer.addPass(new OutputPass());

  return { composer, bokeh, bloom, grade, ao, smaa: smaaPass };
}
