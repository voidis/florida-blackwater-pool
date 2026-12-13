import * as THREE from 'three';
import { createWaterlineTexture } from './textures.js';

// Real glass: transmissive physical material with thickness and IOR. All
// reflections come from the single cube capture of the room that main.js
// assigns as the env map. Nothing is painted on the pane.

export function createTankGlass({ width, height, depth, thickness = 0.007, centerY = 0, waterY }) {
  const group = new THREE.Group();
  const panes = [];
  group.position.y = centerY;

  const mat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    metalness: 0,
    roughness: 0.025,
    transmission: 1.0,
    thickness,
    ior: 1.52,
    attenuationColor: new THREE.Color(0xcfe9dd),
    attenuationDistance: 0.6,
    specularIntensity: 1.0,
    envMapIntensity: 2.2,
    clearcoat: 1.0,
    clearcoatRoughness: 0.02,
    side: THREE.FrontSide,
    depthWrite: false,
  });

  function pane(w, h, pos, rotY = 0) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, thickness), mat);
    m.position.copy(pos);
    m.rotation.y = rotY;
    m.renderOrder = 6;
    group.add(m);
    panes.push(m);
  }

  pane(width, height, new THREE.Vector3(0, 0, depth / 2));
  pane(width, height, new THREE.Vector3(0, 0, -depth / 2));
  pane(depth, height, new THREE.Vector3(-width / 2, 0, 0), Math.PI / 2);
  pane(depth, height, new THREE.Vector3(width / 2, 0, 0), Math.PI / 2);

  const bottom = new THREE.Mesh(new THREE.BoxGeometry(width, depth, thickness), mat);
  bottom.rotation.x = -Math.PI / 2;
  bottom.position.set(0, -height / 2, 0);
  bottom.renderOrder = 6;
  group.add(bottom);
  panes.push(bottom);

  // Black silicone beads in the vertical corners: the way a rimless tank is
  // sealed. They read as thin dark lines from the camera.
  const siliconeMat = new THREE.MeshStandardMaterial({
    color: 0x1c1f1a,
    roughness: 0.22,
    metalness: 0,
  });
  const beadR = 0.0045;
  const beadH = height - 0.008;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const bead = new THREE.Mesh(new THREE.CylinderGeometry(beadR, beadR, beadH, 6), siliconeMat);
      bead.position.set(sx * (width / 2 - 0.009), 0, sz * (depth / 2 - 0.009));
      bead.renderOrder = 9;
      group.add(bead);
    }
  }

  // Polished edges: the bright green-white lines of cut glass.
  const edgeMat = new THREE.MeshBasicMaterial({
    color: 0xb8d8cc,
    transparent: true,
    opacity: 0.07,
    depthWrite: false,
    toneMapped: true,
  });
  const e = 0.0035;
  const hw = width / 2;
  const hd = depth / 2;
  const corners = [
    [-hw, 0, hd],
    [hw, 0, hd],
    [-hw, 0, -hd],
    [hw, 0, -hd],
  ];
  for (const [x, , z] of corners) {
    const geo = new THREE.BoxGeometry(e, height, e);
    const m = new THREE.Mesh(geo, edgeMat);
    m.position.set(x, 0, z);
    m.renderOrder = 7;
    group.add(m);
  }
  const rimY = height / 2;
  const rimParts = [
    [width, e, e, 0, rimY, hd],
    [width, e, e, 0, rimY, -hd],
    [e, e, depth, -hw, rimY, 0],
    [e, e, depth, hw, rimY, 0],
  ];
  for (const [w, h, d, x, y, z] of rimParts) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), edgeMat);
    m.position.set(x, y, z);
    m.renderOrder = 7;
    group.add(m);
  }

  // Waterline: an irregular mineral crust with algae below and dust above.
  // Four textured bands sit just inside the glass at the water height.
  if (waterY !== undefined) {
    const lineY = waterY - centerY;
    const lineMat = new THREE.MeshBasicMaterial({
      map: createWaterlineTexture(),
      transparent: true,
      depthWrite: false,
      opacity: 0.85,
      side: THREE.DoubleSide,
      toneMapped: true,
    });
    // Sit just outside the glass so the tannin water does not hide the line.
    const inset = -0.0025;
    const bandH = 0.08;
    const bands = [
      [width - 0.012, 0, lineY, hd - inset, 0],
      [width - 0.012, 0, lineY, -hd + inset, 0],
      [depth - 0.012, -hw + inset, lineY, 0, Math.PI / 2],
      [depth - 0.012, hw - inset, lineY, 0, -Math.PI / 2],
    ];
    for (const [w, x, y, z, rot] of bands) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, bandH), lineMat);
      m.position.set(x, y, z);
      m.rotation.y = rot;
      m.renderOrder = 8;
      group.add(m);
    }
  }

  return { group, material: mat, panes };
}
