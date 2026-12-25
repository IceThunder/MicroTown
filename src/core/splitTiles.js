// Large merged meshes that span the city (park lawns, landmark details, district paving) would be drawn whole as soon as one corner is in
// view. splitLarge() cuts them into tiles the camera can cull one by one. The tiles share the vertex buffers of the original and only get
// their own index, so nothing is copied; the original object stays in place as their parent, visibility toggles keep
// working. From high up everything is in view anyway: there the original is drawn (one call instead of many).
import * as THREE from 'three';

const TILE = 960, MIN_TRIS = 24000, MIN_SPAN = 900, HIGH = 260;     // m

export function splitLarge(ctx) {
  const jobs = [], box = new THREE.Box3(), report = { meshes: 0, tiles: 0 }, split = [];
  ctx.scene.traverse((m) => {
    if (!m.isMesh || m.isInstancedMesh || m.isBatchedMesh || m.isSkinnedMesh || Array.isArray(m.material) || m.children.length || !m.frustumCulled) return;
    const g = m.geometry, pos = g.attributes.position;
    if (!pos || g.groups.length || g.drawRange.count !== Infinity || (g.index ? g.index.count : pos.count) < MIN_TRIS * 3) return;
    if (!g.boundingBox) g.computeBoundingBox();
    m.updateWorldMatrix(true, false);
    box.copy(g.boundingBox).applyMatrix4(m.matrixWorld);
    if (Math.max(box.max.x - box.min.x, box.max.z - box.min.z) > MIN_SPAN) jobs.push(m);
  });
  const c = new THREE.Vector3(), v = new THREE.Vector3();
  for (const m of jobs) {
    const g = m.geometry, pos = g.attributes.position, ix = g.index, n = ix ? ix.count : pos.count, at = (i) => (ix ? ix.getX(i) : i), tiles = new Map();
    for (let t = 0; t < n; t += 3) {
      const a = at(t), b = at(t + 1), d = at(t + 2);
      c.set((pos.getX(a) + pos.getX(b) + pos.getX(d)) / 3, 0, (pos.getZ(a) + pos.getZ(b) + pos.getZ(d)) / 3).applyMatrix4(m.matrixWorld);
      const k = Math.floor(c.x / TILE) * 4096 + Math.floor(c.z / TILE);
      let l = tiles.get(k); if (!l) tiles.set(k, l = []);
      l.push(a, b, d);
    }
    if (tiles.size < 2) continue;
    const parts = new THREE.Group(); parts.name = 'tiles'; parts.matrixAutoUpdate = false; m.add(parts);
    for (const l of tiles.values()) {
      const q = new THREE.BufferGeometry();
      for (const [name, attr] of Object.entries(g.attributes)) q.setAttribute(name, attr);
      q.setIndex(new THREE.BufferAttribute(new Uint32Array(l), 1));
      const bb = new THREE.Box3(); for (const i of l) bb.expandByPoint(v.fromBufferAttribute(pos, i));
      q.boundingBox = bb; q.boundingSphere = bb.getBoundingSphere(new THREE.Sphere());
      const s = new THREE.Mesh(q, m.material);
      s.name = m.name; s.castShadow = m.castShadow; s.receiveShadow = m.receiveShadow; s.renderOrder = m.renderOrder; s.userData.noCollide = true; s.matrixAutoUpdate = false;
      if (m.customDepthMaterial) s.customDepthMaterial = m.customDepthMaterial;
      parts.add(s);
      report.tiles++;
    }
    split.push({ m, parts, mask: m.layers.mask }); report.meshes++;
  }
  let whole = null;
  const update = () => {
    const y = ctx.camera.position.y, w = whole ? y > HIGH - 20 : y > HIGH;
    if (w === whole) return;
    whole = w;
    for (const s of split) { s.m.layers.mask = w ? s.mask : 0; s.parts.visible = !w; if (!w) s.parts.updateWorldMatrix(false, true); }
  };
  update(); ctx.onUpdate(update);
  ctx.splitReport = report;
}
