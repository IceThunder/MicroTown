// Low-poly character: merged vertex-coloured torso/head/hair/backpack + 4 swinging limbs.
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export function createCharacter(THREE) {
  const colored = (geo, hex, x = 0, y = 0, z = 0) => {
    geo.translate(x, y, z);
    const c = new THREE.Color(hex), n = geo.attributes.position.count, a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
    geo.setAttribute('color', new THREE.BufferAttribute(a, 3));
    return geo;
  };
  const JACKET = 0xe8532f, PANTS = 0x2d3a55, SKIN = 0xf2c9a4, HAIR = 0x1c1a1a, PACK = 0xf2c14e, SHOE = 0xf4f4f4;
  const bodyGeo = mergeGeometries([
    colored(new THREE.CapsuleGeometry(0.23, 0.36, 3, 8), JACKET, 0, 1.2, 0),
    colored(new THREE.SphereGeometry(0.17, 10, 8), SKIN, 0, 1.76, 0),
    colored(new THREE.SphereGeometry(0.185, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.55), HAIR, 0, 1.79, -0.01),
    colored(new THREE.BoxGeometry(0.34, 0.42, 0.16), PACK, 0, 1.2, -0.27),
  ]);
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const root = new THREE.Group();
  const body = new THREE.Mesh(bodyGeo, mat); body.castShadow = true;
  root.add(body);

  const limb = (w, h, d, hex, hipY, x, tipHex) => {
    const g = new THREE.Group(); g.position.set(x, hipY, 0);
    const geos = [colored(new THREE.BoxGeometry(w, h, d), hex, 0, -h / 2, 0)];
    if (tipHex) geos.push(colored(new THREE.BoxGeometry(w * 1.05, 0.1, d * 1.5), tipHex, 0, -h + 0.05, d * 0.2));
    const m = new THREE.Mesh(mergeGeometries(geos), mat); m.castShadow = true; g.add(m); root.add(g); return g;
  };
  const legL = limb(0.17, 0.82, 0.2, PANTS, 0.84, -0.11, SHOE), legR = limb(0.17, 0.82, 0.2, PANTS, 0.84, 0.11, SHOE);
  const armL = limb(0.12, 0.6, 0.14, JACKET, 1.48, -0.31), armR = limb(0.12, 0.6, 0.14, JACKET, 1.48, 0.31);
  root.scale.setScalar(0.95);

  return {
    root,
    pose(group, pos, facing, phase, amt, grounded, fly, t) {
      group.position.copy(pos);
      root.rotation.y = facing;
      const s = Math.sin(phase) * 0.9 * amt;
      legL.rotation.x = s; legR.rotation.x = -s; armL.rotation.x = -s; armR.rotation.x = s;
      if (!grounded && !fly) { armL.rotation.x = armR.rotation.x = -2.4; legL.rotation.x = 0.4; legR.rotation.x = -0.3; }
      root.position.y = grounded ? Math.abs(Math.sin(phase)) * 0.07 * amt : 0;
      root.rotation.x = fly ? 0.5 : 0; // lean forward when flying
    },
  };
}
