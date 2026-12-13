import * as THREE from 'three';

// Drag-to-pan and wheel dolly zoom through the gallery window. The camera
// slides on the same view ray, so the aim never tilts. The bokeh focus follows
// the fish plane, which keeps the fish sharp as the view moves.
export function createZoomView({ camera, post, params, shot, bench }) {
  const ANCHOR = new THREE.Vector3(0, 0.48, 0.4);
  const OFFSET = camera.position.clone().sub(ANCHOR);
  const MIN = 0.42;
  const MAX = 1.5;
  const PAN_MAX = 0.55;
  const FOCUS = new THREE.Vector3(0, 0.55, 0.68);
  const focusUniform = post.bokeh.uniforms ? post.bokeh.uniforms.focus : null;
  let zoom = 1;
  let target = 1;
  let pan = 0;
  let panTarget = 0;

  function clamp(v, lo, hi) {
    return Math.min(hi, Math.max(lo, v));
  }

  function apply(z) {
    zoom = z;
    camera.position.set(pan, ANCHOR.y, ANCHOR.z).addScaledVector(OFFSET, z);
    camera.lookAt(pan, ANCHOR.y, ANCHOR.z);
    FOCUS.x = pan;
    if (focusUniform) focusUniform.value = camera.position.distanceTo(FOCUS);
  }

  function nudge(factor) {
    target = clamp(target * factor, MIN, MAX);
  }

  function state() {
    return {
      zoom,
      zoomTarget: target,
      pan,
      panTarget,
      pos: camera.position.toArray(),
      focus: focusUniform ? focusUniform.value : null,
    };
  }

  document.body.classList.toggle('shot', shot || bench);
  const hint = document.getElementById('hint');
  if (hint) {
    if (shot || bench) hint.style.display = 'none';
    else setTimeout(() => hint.classList.add('hide'), 6000);
  }

  if (params.has('z')) {
    const z = parseFloat(params.get('z'));
    if (Number.isFinite(z)) {
      zoom = target = clamp(z, MIN, MAX);
      apply(zoom);
    }
  }
  if (params.has('x')) {
    const x = parseFloat(params.get('x'));
    if (Number.isFinite(x)) {
      pan = panTarget = clamp(x, -PAN_MAX, PAN_MAX);
      // A still URL can pan without a zoom value, so re-apply the pose here.
      // Without this, ?shot=1&x=0.3 parsed the pan and never moved the camera.
      apply(zoom);
    }
  }

  if (!shot && !bench) {
    const canvas = document.querySelector('canvas');
    let dragging = false;
    let startX = 0;
    let startPan = 0;
    let pointerId = null;
    // A phone has no wheel: two fingers set the zoom distance instead.
    const pointers = new Map();
    let pinchDist = 0;
    let pinchZoom = 1;

    function pinchDistance() {
      const p = [...pointers.values()];
      return Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y);
    }

    function endDrag() {
      if (!dragging) return;
      dragging = false;
      document.body.classList.remove('dragging');
      try {
        if (pointerId !== null) canvas.releasePointerCapture(pointerId);
      } catch {
        /* capture already released */
      }
      pointerId = null;
    }

    function endAll() {
      pointers.clear();
      pinchDist = 0;
      endDrag();
    }

    if (canvas) {
      canvas.addEventListener('pointerdown', (e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        try {
          canvas.setPointerCapture(e.pointerId);
        } catch {
          /* synthetic pointer */
        }
        if (hint) hint.classList.add('hide');
        if (pointers.size === 1) {
          dragging = true;
          startX = e.clientX;
          startPan = panTarget;
          pointerId = e.pointerId;
          document.body.classList.add('dragging');
        } else if (pointers.size === 2) {
          // The second finger takes over: stop panning and measure the pinch.
          dragging = false;
          pointerId = null;
          document.body.classList.remove('dragging');
          pinchDist = pinchDistance();
          pinchZoom = target;
        }
      });
      canvas.addEventListener('pointermove', (e) => {
        if (!pointers.has(e.pointerId)) return;
        pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (pointers.size >= 2 && pinchDist > 0) {
          const d = pinchDistance();
          if (d > 1) target = clamp(pinchZoom * (pinchDist / d), MIN, MAX);
          return;
        }
        if (!dragging || e.pointerId !== pointerId) return;
        panTarget = clamp(startPan - (e.clientX - startX) * 0.0018, -PAN_MAX, PAN_MAX);
      });
      const release = (e) => {
        pointers.delete(e.pointerId);
        if (pointers.size < 2) pinchDist = 0;
        if (pointers.size === 1) {
          // A finger is still down after the pinch: carry on as a one-finger
          // drag from where it is now, so the view does not jump.
          const [id, p] = [...pointers.entries()][0];
          dragging = true;
          pointerId = id;
          startX = p.x;
          startPan = panTarget;
          document.body.classList.add('dragging');
        } else if (pointers.size === 0) {
          endDrag();
        }
      };
      canvas.addEventListener('pointerup', release);
      canvas.addEventListener('pointercancel', release);
      window.addEventListener('blur', endAll);
    }

    window.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        nudge(Math.exp(e.deltaY * 0.0011));
      },
      { passive: false }
    );
    window.addEventListener('keydown', (e) => {
      if (e.key === '+' || e.key === '=') nudge(0.88);
      else if (e.key === '-' || e.key === '_') nudge(1.12);
      else if (e.key === 'ArrowLeft') panTarget = clamp(panTarget - 0.08, -PAN_MAX, PAN_MAX);
      else if (e.key === 'ArrowRight') panTarget = clamp(panTarget + 0.08, -PAN_MAX, PAN_MAX);
    });
  }

  function update(dt) {
    if (shot || bench) return;
    let dirty = false;
    if (Math.abs(target - zoom) > 1e-4) {
      const next = zoom + (target - zoom) * (1 - Math.exp(-dt * 7));
      zoom = Math.abs(next - target) < 1e-4 ? target : next;
      dirty = true;
    }
    if (Math.abs(panTarget - pan) > 1e-4) {
      const next = pan + (panTarget - pan) * (1 - Math.exp(-dt * 9));
      pan = Math.abs(next - panTarget) < 1e-4 ? panTarget : next;
      dirty = true;
    }
    if (dirty) apply(zoom);
  }

  return { apply, nudge, state, update };
}
