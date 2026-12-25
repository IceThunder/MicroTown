// =====================================================================
//  Distance-based visibility / LOD manager (ctx.lod).
//  Modules register chunked objects; every few frames the manager shows
//  an object only if near <= distance(camera, object bounds) < far.
//  Pair a detailed chunk (far: D) with a proxy chunk (near: D) for LOD swap.
//  Distances are multiplied by ctx.lod.scale (picture quality, src/core/quality.js) and by the lens: what counts is the size on
//  screen, so a wide first-person view switches earlier than a narrow one. Items registered with small: true (street furniture,
//  parked cars, signs) also switch earlier for a camera near the ground, where buildings hide what is far away.
//  Modules that fill pools around the camera ask ctx.lod.sees(dx, dz) and spend detailed models only on what is in view.
// =====================================================================
import * as THREE from 'three';

export function createLOD(camera) {
  const items = [];
  const tmpBox = new THREE.Box3();
  const tmpS = new THREE.Sphere();
  let frame = 0;
  const fwd = new THREE.Vector3(), LENS = Math.tan(25 * Math.PI / 180);
  let vx = 0, vz = 1, cosA = -1;                              // view cone on the ground: direction and cos of the half angle (-1 = everything)
  const lod = {
    scale: 1,
    items,
    /**
     * @param obj    Object3D (Mesh/InstancedMesh/Group), already positioned & added to the scene graph
     * @param opts   { far = Infinity, near = 0, center?: Vector3, radius?: number, small? }
     */
    register(obj, { far = Infinity, near = 0, center = null, radius = null, small = false } = {}) {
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
      items.push({ obj, center: c, radius: r ?? 0, near, far, small });
      return obj;
    },
    /** force a visibility update now */
    update() {
      const p = camera.position, lens = Math.min(1.25, LENS / Math.tan(camera.fov * Math.PI / 360)), base = lod.scale * lens;
      const low = 0.5 + 0.5 * Math.min(1, Math.max(0, (p.y - 20) / 130));
      for (const it of items) {
        const s = it.small ? base * low : base;
        const d = Math.max(0, p.distanceTo(it.center) - it.radius);
        it.obj.visible = d >= it.near * s && d < it.far * s;
      }
    },
    tick() { lod.aim(); if ((frame++ & 7) === 0) lod.update(); },
    /** recompute the view cone; margin (radians) on both sides */
    aim(margin = 0.2) {
      camera.getWorldDirection(fwd);
      const h = Math.hypot(fwd.x, fwd.z), tv = Math.tan(camera.fov * Math.PI / 360), th = tv * camera.aspect;
      const d = h - tv * Math.abs(fwd.y);                     // looking up or down widens the footprint of the picture on the ground
      const a = d > 0.05 ? Math.atan(th / d) + margin : Math.PI;
      cosA = a >= Math.PI ? -1 : Math.cos(a);
      if (h > 1e-4) { vx = fwd.x / h; vz = fwd.z / h; }
    },
    /** can something at camera + (dx, dz) be in the picture? always true close by (its shadow may be) */
    sees(dx, dz, close = 20) {
      const d2 = dx * dx + dz * dz;
      return cosA <= -1 || d2 < close * close || dx * vx + dz * vz > cosA * Math.sqrt(d2);
    },
    /** cos of the turn between the current view direction and (x, z) */
    turned(x, z) { return x * vx + z * vz; },
    heading(out) { out.x = vx; out.z = vz; out.cos = cosA; return out; },
  };
  return lod;
}
