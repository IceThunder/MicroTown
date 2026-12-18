// =====================================================================
//  Distance-based visibility / LOD manager (ctx.lod).
//  Modules register chunked objects; every few frames the manager shows
//  an object only if near <= distance(camera, object bounds) < far.
//  Pair a detailed chunk (far: D) with a proxy chunk (near: D) for LOD swap.
//  Distances are multiplied by ctx.lod.scale (HUD quality setting).
// =====================================================================
import * as THREE from 'three';

export function createLOD(camera) {
  const items = [];
  const tmpBox = new THREE.Box3();
  const tmpS = new THREE.Sphere();
  let frame = 0;
  const lod = {
    scale: 1,
    items,
    /**
     * @param obj    Object3D (Mesh/InstancedMesh/Group), already positioned & added to the scene graph
     * @param opts   { far = Infinity, near = 0, center?: Vector3, radius?: number }
     */
    register(obj, { far = Infinity, near = 0, center = null, radius = null } = {}) {
      obj.updateWorldMatrix(true, true);
      let c = center, r = radius;
      if (!c) {
        if (obj.isInstancedMesh) {
          obj.computeBoundingSphere();
          tmpS.copy(obj.boundingSphere).applyMatrix4(obj.matrixWorld);
          c = tmpS.center.clone(); r = r ?? tmpS.radius;
        } else {
          tmpBox.setFromObject(obj, true);
          if (tmpBox.isEmpty()) return obj;
          c = tmpBox.getCenter(new THREE.Vector3());
          r = r ?? tmpBox.getSize(new THREE.Vector3()).length() / 2;
        }
      }
      items.push({ obj, center: c, radius: r ?? 0, near, far });
      return obj;
    },
    /** force a visibility update now */
    update() {
      const p = camera.position, s = lod.scale;
      for (const it of items) {
        const d = Math.max(0, p.distanceTo(it.center) - it.radius);
        it.obj.visible = d >= it.near * s && d < it.far * s;
      }
    },
    tick() { if ((frame++ & 7) === 0) lod.update(); },
  };
  return lod;
}
