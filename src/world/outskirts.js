import * as THREE from 'three';
import { hash2, mulberry32 } from '../core/rng.js';
import { extendedRiver, grassTex } from './common.js';

// Smooth lattice noise in metres. Independent seeds keep the valleys, spurs and
// tree cover from tracing the same contours.
function noise(x, z, scale, seed) {
  const u = x / scale, v = z / scale, i = Math.floor(u), j = Math.floor(v);
  const a = THREE.MathUtils.smoothstep(u - i, 0, 1), b = THREE.MathUtils.smoothstep(v - j, 0, 1);
  const lo = hash2(i, j, seed) * (1 - a) + hash2(i + 1, j, seed) * a;
  const hi = hash2(i, j + 1, seed) * (1 - a) + hash2(i + 1, j + 1, seed) * a;
  return 2 * (lo * (1 - b) + hi * b) - 1;
}

// Off-centre ranges leave broad passes between them. Each row gives centre,
// half-length, half-width, crest height and heading in radians.
const ranges = [
  [-3570, -4300, 3550, 1570, 880, -0.33],
  [-1180, -3070, 2150,  920, 440,  0.49],
  [ 2740, -3990, 3280, 1750, 690, -0.64],
  [ 3620,  -680, 2850, 1300, 460,  1.03],
  [ 1120,  4200, 3100, 1620, 530, -0.42],
  [-3030,  2970, 2700, 1250, 640,  0.76],
  [-4390,   310, 3120, 1670, 810, -0.19],
].map(([x, z, length, width, height, angle]) =>
  ({ x, z, length, width, height, c: Math.cos(angle), s: Math.sin(angle) }));

function mountainHeight(x, z) {
  const u = x + 335 * noise(x, z, 970, 11) + 87 * noise(x, z, 380, 17);
  const v = z + 310 * noise(x, z, 830, 29) + 75 * noise(x, z, 290, 41);
  let height = 0;
  for (const r of ranges) {
    const dx = u - r.x, dz = v - r.z;
    const along = (dx * r.c + dz * r.s) / r.length, across = (dz * r.c - dx * r.s) / r.width;
    const f = Math.max(0, 1 - along * along - across * across);
    height += r.height * f * f;
  }
  return height * (1 + 0.25 * noise(u, v, 590, 53) + 0.1 * noise(u, v, 265, 59));
}

const canopy = (x, z) => 0.72 * noise(x, z, 206, 67) + 0.45 * noise(x, z, 84, 71);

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
      const edge = smooth(d, 0, 350 + 210 * noise(x, z, 503, 73));
      const grove = canopy(x, z);
      const spur = noise(x + z * 0.42, z - x * 0.42, 685, 79);
      const foothills = (0.97 + spur) ** 2 * 53 + (1 + noise(x, z, 210, 83)) * 19;
      const rise = foothills * d / (d + 290) + mountainHeight(x, z) * smooth(d, 0, 1070);
      const valleyFloor = THREE.MathUtils.lerp(ctx.plan.LEVELS.riverBed - 0.15, -0.15, valley);
      const y = valleyFloor + valley * rise;
      positions.push(x, y, z);
      uv.push(x / 21, z / 21);
      color.copy(grass).lerp(woods, edge * (0.67 + 0.28 * grove + 0.1 * spur))
        .lerp(rock, smooth(y, 290, 670)).multiplyScalar(1 + noise(x, z, 109, 89) * 0.16);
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
    const grove = canopy(x, z);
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
