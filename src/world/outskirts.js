import * as THREE from 'three';
import { mulberry32 } from '../core/rng.js';
import { extendedRiver, grassTex } from './common.js';

// A single skirt around the playable square. Closely spaced rings at the boundary
// spread out towards the horizon. Keep the existing channel and embankments exposed.
export function addOutskirts(ctx, root) {
  const { HALF, river } = ctx.plan;
  const pts = extendedRiver(ctx.plan);
  const rand = mulberry32(9147);
  const smooth = THREE.MathUtils.smoothstep;
  const grass = new THREE.Color(0x86a05a), woods = new THREE.Color(0x355e49);
  const rock = new THREE.Color(0x77888c), color = new THREE.Color();
  const positions = [], colors = [], uv = [], indices = [];
  const side = 128, count = side * 4;
  const lines = [0, pts.length - 2].map(i => {
    const a = pts[i], b = pts[i + 1];
    const slope = (b.z - a.z) / (b.x - a.x);
    return x => a.z + slope * (x - a.x);
  });
  for (let ring = 0; ring <= 68; ring++) {
    const d = ring * 14 + ring * ring * 1.25;
    const radius = HALF + d;
    for (let i = 0; i < count; i++) {
      const t = 2 * (i % side) / side - 1;
      const x = radius * (i < side ? t : i < side * 2 ? 1 : i < side * 3 ? -t : -1);
      const z = radius * (i < side ? -1 : i < side * 2 ? t : i < side * 3 ? 1 : -t);
      const channel = Math.abs(z - lines[x < 0 ? 0 : 1](x));
      const bank = river.halfWidth + 32 + radius * 0.025;
      const valley = smooth(channel, bank, bank + 220 + d * 0.14);
      const edge = smooth(d, 0, 220 + 95 * Math.sin(x / 104 + z / 83));
      const ridge = Math.sin(x / 287 + 1.6 * Math.sin(z / 410)) * Math.cos(z / 245 - x / 490);
      const grove = Math.sin(x / 91 + z / 77) * Math.cos(z / 53 - x / 117);
      const crag = 0.5 * Math.sin(x / 42 - z / 37) + 0.5 * Math.cos(x / 31 + z / 45);
      const rise = 42 * edge + 160 * smooth(d, 120, 950) + 690 * smooth(d, 700, 2950);
      const valleyFloor = THREE.MathUtils.lerp(ctx.plan.LEVELS.riverBed - 0.15, -0.15, valley);
      const y = valleyFloor + valley * rise * (0.57 + 0.29 * ridge + (0.11 * grove + 0.06 * crag) * (1 - 0.72 * smooth(d, 800, 2500)));
      positions.push(x, y, z);
      uv.push(x / 21, z / 21);
      color.copy(grass).lerp(woods, edge * (0.77 + 0.21 * grove))
        .lerp(rock, smooth(y, 290, 670)).multiplyScalar(1 + crag * 0.17);
      colors.push(color.r, color.g, color.b);
      if (ring) {
        const a = ring * count + i, b = ring * count + (i + 1) % count;
        indices.push(a - count, b - count, a, b - count, b, a);
      }
    }
  }
  // Sample on triangles to break up the regular grid without floating trunks.
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i] * 3, b = indices[i + 1] * 3, c = indices[i + 2] * 3;
    const radius = Math.max(Math.abs(positions[a]), Math.abs(positions[a + 2]));
    if (radius > HALF + 560) break;
    const u = Math.sqrt(rand()), v = rand();
    const at = k => (1 - u) * positions[a + k] + u * ((1 - v) * positions[b + k] + v * positions[c + k]);
    const x = at(0), y = at(1), z = at(2);
    const grove = Math.sin(x / 91 + z / 77) * Math.cos(z / 53 - x / 117);
    if (y < 0.25 || rand() > 0.36 + 0.58 * grove) continue;
    ctx.assets.add(rand() < 0.55 ? 'pineA' : 'broadA', x, y - 0.35, z,
      { h: 9 + 15 * rand(), ry: rand() * 6.28, solid: false, tint: 0x56824e });
  }
  // Riparian groves on the flat strip between the original paths and the slopes.
  for (const sign of [-1, 1]) {
    const center = lines[sign < 0 ? 0 : 1];
    for (const bank of [-1, 1]) {
      for (let i = 0; i < 95; i++) {
        const x = sign * (HALF + 65 + rand() * 1530);
        const shift = 85 + rand() * 34;
        for (let j = 0; j < 8; j++) {
          const tx = x + 70 * (rand() - 0.5);
          const tz = center(tx) + bank * (shift + 28 * (rand() - 0.5));
          if (Math.abs(tz) > Math.abs(tx) - 35) continue;
          ctx.assets.add(rand() < 0.3 ? 'birch' : 'broadB', tx, -0.06, tz,
            { h: 7 + rand() * 13, ry: rand() * 6.28, tint: rand() < 0.6 ? 0x597b42 : 0x789854, solid: false });
        }
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const hills = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ map: grassTex(), vertexColors: true }));
  hills.name = 'outskirts';
  hills.matrixAutoUpdate = false;
  hills.frustumCulled = false; // One distant backdrop, no city tile splitting.
  hills.receiveShadow = true;
  hills.userData.noCollide = true;
  root.add(hills);
}
