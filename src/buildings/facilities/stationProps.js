// Detailed CC0 props of filling / charging stations (scripts/assets/props.mjs): pump, charger, vending. Front = +z, y0 = ground.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import glbUrl from '../../assets/stations/props.glb?url';
import texUrl from '../../assets/stations/props.webp?url';

export const PROP_KINDS = ['pump', 'charger', 'vending'];
const NEAR = 45, FAR = 300;

/** -> { mat, geo: { pump, charger, vending } } or null when the files cannot be loaded */
export async function loadStationProps() {
  try {
    const [gltf, map] = await Promise.all([new GLTFLoader().loadAsync(glbUrl), new THREE.TextureLoader().loadAsync(texUrl)]);
    map.flipY = false; map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
    const geo = {};
    gltf.scene.traverse((o) => {
      if (!o.isMesh) return;
      const g = o.geometry, p = g.attributes.position, a = new Float32Array(p.count * 3);
      for (let i = 0; i < p.count; i++) { a[i * 3] = p.getX(i) * o.scale.x; a[i * 3 + 1] = p.getY(i) * o.scale.x; a[i * 3 + 2] = p.getZ(i) * o.scale.x; }
      g.setAttribute('position', new THREE.BufferAttribute(a, 3)); g.boundingBox = g.boundingSphere = null; geo[o.name] = g;
    });
    // emissive = own colours: the lamps of the station light them at night
    return { geo, mat: new THREE.MeshStandardMaterial({ map, roughness: 0.5, metalness: 0.15, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0 }) };
  } catch (e) { console.error('[facilities] station props unavailable', e); return null; }
}

/** plain coloured boxes for the distance: [w, h, d, x, y, z, colour] */
const BOXES = {
  pump: [[1.3, 0.12, 0.6, 0, 0, 0, 0x4a4c50], [1, 1.93, 0.46, 0, 0.12, 0, 0xc9cbcc], [0.68, 0.75, 0.48, 0, 0.18, 0, 0xc01c1c], [0.62, 0.34, 0.48, 0, 1.55, 0, 0x26292d], [1.22, 0.75, 0.2, 0, 0.6, 0.02, 0x2b2d30]],
  charger: [[0.44, 1.9, 0.44, 0, 0, 0, 0xd4d6d7], [0.45, 0.12, 0.45, 0, 1.79, 0, 0x2b3036], [0.45, 0.14, 0.45, 0, 0, 0, 0x2b3036], [0.34, 0.6, 0.2, 0, 0.5, 0.22, 0x2b3036]],
  vending: [[1.1, 1.95, 1, 0, 0, 0, 0xb01c18], [0.72, 0.9, 0.04, -0.1, 0.92, 0.5, 0x3a5a78]],
};
function farGeo(boxes) {
  const c = new THREE.Color();
  return mergeGeometries(boxes.map(([w, h, d, x, y, z, hex]) => {
    const g = new THREE.BoxGeometry(w, h, d).translate(x, y + h / 2, z), n = g.attributes.position.count, a = new Float32Array(n * 3); c.set(hex); for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3);
    g.deleteAttribute('uv'); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g;
  }));
}

/** items: [{ kind, x, y, z, ry }]. Two pools per kind around the camera, refilled a few times per second. */
export function drawStationProps(ctx, P, items, root) {
  const farMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }), pools = {}, M = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1), v = new THREE.Vector3();
  for (const it of items) it.m = M.compose(v.set(it.x, it.y, it.z), q.setFromAxisAngle(up, it.ry), one).toArray();
  for (const kind of PROP_KINDS) {
    const n = items.filter((i) => i.kind === kind).length; if (!n) continue;
    const far = farGeo(BOXES[kind]);
    pools[kind] = [P?.geo[kind] || far, far].map((g, l) => {
      const m = new THREE.InstancedMesh(g, g === far ? farMat : P.mat, n); m.count = 0; m.visible = false; m.frustumCulled = false; m.castShadow = l === 0; m.receiveShadow = true; m.userData.noCollide = true; root.add(m); return m;
    });
  }
  let frame = 0, lx = 1e9, lz = 0;
  const update = () => {
    const c = ctx.camera.position; if (frame++ % 6 && Math.abs(c.x - lx) + Math.abs(c.z - lz) < 4) return;
    lx = c.x; lz = c.z; const s = ctx.lod ? ctx.lod.scale : 1, near = (NEAR * s) ** 2, far = (FAR * s) ** 2;
    for (const k in pools) for (const m of pools[k]) m.count = 0;
    for (let i = 0; i < items.length; i++) {
      const it = items[i], dx = it.x - c.x, dy = it.y - c.y, dz = it.z - c.z, d = dx * dx + dy * dy + dz * dz;
      if (d > far || (ctx.lod && !ctx.lod.sees(dx, dz, 30))) continue;
      const m = pools[it.kind][d < near ? 0 : 1]; m.instanceMatrix.array.set(it.m, m.count++ * 16);
    }
    for (const k in pools) for (const m of pools[k]) { m.visible = m.count > 0; if (m.visible) m.instanceMatrix.needsUpdate = true; }
  };
  update(); ctx.onUpdate(update);
  ctx.onTimeChange((c) => { if (P) P.mat.emissiveIntensity = 0.42 * (c.nightFactor ?? 0); });
}
