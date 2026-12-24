// MW 河西区 · 空白街区 (issue #128, milestone 2): the lotless resLow / riverside / commercial blocks of the west bank were
// ~100 m striped lawns. Each one with >= 65 % open ground becomes ONE of four places (neighbours never share a use):
//   allot   共享菜园   12 fenced beds in a 4 x 3 grid, crop rows, bean poles, scarecrow, shed and water butt
//   oldGreen 老街坊绿地 paved ring path, lawn with a big tree and round seat, chess tables, pergola, drying racks, benches
//   sports  运动角     one basketball court with hoops, 3 m fence on the two long sides, small bleacher
//   orchard 果园       7 x 7 apple-blossom grid (one kind, one tint), mown paths, crates, ladder, farm stand
// Ground layers are flat boxes (y 0.14 and up, each layer >= 0.03 above the one below). Solid things register kit.collider boxes.
// Trees, benches and lamps go through ctx.assets (solid: false, own colliders). Everything else is one merged vertex-coloured mesh.
import { Builder } from '../builder.js';
import { getColliders } from '../../core/colliders.js';

const ZONES = new Set(['resLow', 'riverside', 'commercial']);
const MIN_OPEN = 0.65, CORE_OK = 0.85;
const USE_KEYS = ['allot', 'oldGreen', 'sports', 'orchard'];
const C = {
  gravel: 0xb8b1a0, soil: 0x5b4331, paving: 0xcfc6b4, lawn: 0x6fa353, mown: 0x8fb35c, mownPath: 0xc4d98c, asphalt: 0x6d7074,
  court: 0xc2643a, line: 0xf4f4f0, wood: 0x9b7a52, woodDark: 0x5e4630, metal: 0x8c949c, seat: 0x2f6fb0, white: 0xf2f2f2,
  stone: 0x9c8a6c, table: 0xe8dcc0, dark: 0x3b3b3b, crate: 0xb08850, shed: 0xd8c8a8, roof: 0x5a4a3a, water: 0x3f6e8c,
  straw: 0xe2c48a, shirt: 0x3d6fb0, hoop: 0xe0582a, post: 0x2f5f6e, rail: 0x7d8a92,
};
const GREENS = [0x3f7d2e, 0x5c9a35, 0x2e6b3a, 0x7fb24a, 0x4d8b4f, 0x8fbf5a, 0x6aa84a];
const CLOTH = [0xc8453a, 0x2f6fb0, 0xf2c14e, 0xf4f4f0, 0x4aa36b];

const inset = (r, m) => ({ minX: r.minX + m, maxX: r.maxX - m, minZ: r.minZ + m, maxZ: r.maxZ - m });
const wOf = (r) => r.maxX - r.minX, dOf = (r) => r.maxZ - r.minZ;

/** build the four block uses of MW. Called last in refine(kit): its kit.rng() draws come after every other district detail. */
export function buildBlocks(kit) {
  const { THREE, ctx, plan, d, rng } = kit;
  const T0 = performance.now(), ph = {};
  const BOX = new THREE.BoxGeometry(1, 1, 1), CYL = new THREE.CylinderGeometry(0.5, 0.5, 1, 10, 1);
  const mb = new Builder();
  let props = 0;
  // ---- geometry helpers (world extents; the builder bakes them into the one mesh) ----
  const box = (x0, x1, y0, y1, z0, z1, col) => mb.add(BOX, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, col, 0, 0, 0, x1 - x0, y1 - y0, z1 - z0);
  const tilt = (x, y, z, w, h, dd, rz, col) => mb.add(BOX, x, y, z, col, 0, 0, rz, w, h, dd);
  const cyl = (x, z, r, y0, y1, col) => mb.add(CYL, x, (y0 + y1) / 2, z, col, 0, 0, 0, 2 * r, y1 - y0, 2 * r);
  const coll = (x0, x1, z0, z1, y0, y1) => kit.collider({ minX: x0, maxX: x1, minZ: z0, maxZ: z1, y0, y1 });
  const fence = (x0, x1, z0, z1, y0, h, col = C.wood) => {          // thin rails and posts every 3 m around a rectangle
    for (const y of [y0 + 0.4, y0 + h - 0.08]) {
      for (const z of [z0, z1]) box(x0, x1, y, y + 0.06, z - 0.03, z + 0.03, col);
      for (const x of [x0, x1]) box(x - 0.03, x + 0.03, y, y + 0.06, z0, z1, col);
    }
    for (let x = x0; x <= x1 + 0.01; x += 3) for (const z of [z0, z1]) box(x - 0.04, x + 0.04, y0, y0 + h, z - 0.04, z + 0.04, col);
    for (let z = z0; z <= z1 + 0.01; z += 3) for (const x of [x0, x1]) box(x - 0.04, x + 0.04, y0, y0 + h, z - 0.04, z + 0.04, col);
  };
  // ---- placement checks: shared kit.placeable + 3.5 m clear of every door (kit.placeable does not know our own boxes) ----
  const doors = (plan.doors || []).filter(o => o.x > d.rect.minX - 10 && o.x < d.rect.maxX + 10 && o.z > d.rect.minZ - 10 && o.z < d.rect.maxZ + 10);
  const DG = 20, dgrid = new Map();                                // doors bucketed in 20 m cells (about 2000 in this district)
  for (const o of doors) { const k = Math.floor(o.x / DG) + ',' + Math.floor(o.z / DG); (dgrid.get(k) || dgrid.set(k, []).get(k)).push(o); }
  const nearDoor = (x, z, r) => {
    const R = r + 3.5;
    for (let i = Math.floor((x - R) / DG); i <= Math.floor((x + R) / DG); i++) for (let j = Math.floor((z - R) / DG); j <= Math.floor((z + R) / DG); j++)
      for (const o of dgrid.get(i + ',' + j) || []) if (Math.hypot(o.x - x, o.z - z) < R) return true;
    return false;
  };
  // kit.placeable() ignores parking asphalt, building lots and fill features (courts, playgrounds, parking rows): kit.groundUsed
  // covers them, grown by 4 m around lots
  // groundUsed walks every lot of the city, so it is memoised on a 2 m grid and only asked after the cheap tests
  // kit.groundUsed: parking / building lots, fill features (courts, playgrounds, parking rows) and facilities; memoised on a 2 m grid
  const guMemo = new Map();
  const groundUsed = (x, z, r) => {
    const k = Math.round(x / 2) + ',' + Math.round(z / 2) + ',' + r; let v = guMemo.get(k);
    if (v === undefined) guMemo.set(k, v = kit.groundUsed(x, z, r)); return v;
  };
  const freeBare = (x, z, r = 0.5) => !nearDoor(x, z, r) && kit.placeable(x, z, r);
  const free = (x, z, r = 0.5) => freeBare(x, z, r) && !groundUsed(x, z, r + 4);
  const frac = (r, step, rad, ok = free) => {                     // share of free sample points on a grid of about `step` metres (at least 2 x 2)
    const nx = Math.max(2, Math.ceil(wOf(r) / step)), nz = Math.max(2, Math.ceil(dOf(r) / step)); let k = 0;
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) if (ok(r.minX + (i + 0.5) * wOf(r) / nx, r.minZ + (j + 0.5) * dOf(r) / nz, rad)) k++;
    return k / (nx * nz);
  };
  // any solid box (trees, fences, walls, props of other modules) overlapping the rectangle: a flat layer must not hide it
  const col = getColliders(ctx), G = 40;
  const boxHit = (r) => {
    for (let i = Math.floor(r.minX / G); i <= Math.floor(r.maxX / G); i++) for (let j = Math.floor(r.minZ / G); j <= Math.floor(r.maxZ / G); j++) {
      const a = col.cell(i, j); if (!a) continue;
      for (const b of a) if (b.y0 < 2 && b.y1 > 0.3 && b.maxX > r.minX && b.minX < r.maxX && b.maxZ > r.minZ && b.minZ < r.maxZ) return true;
    }
    return false;
  };
  const put = (kind, x, y, z, o = {}) => {        // shared CC0 model, solid:false (we register our own collider when needed)
    if (!free(x, z, o.r ?? 0.4)) return false;
    ctx.assets.add(kind, x, y, z, { ry: o.ry || 0, h: o.h || 0, tint: o.tint ?? 0x6f9f45, solid: false }); props++; return true;
  };

  // ---- the four uses. core(R) = rectangles that must be >= 85 % open; emit(R) draws them ----
  const USES = {
    allot: {
      core: (R) => [inset(R, 5), shedRect(R)],
      emit(R, _off) {
        const Q = inset(R, 5), P = 2.4, nx = 4, nz = 3;
        const bw = (wOf(Q) - (nx + 1) * P) / nx, bd = (dOf(Q) - (nz + 1) * P) / nz;
        box(Q.minX, Q.maxX, 0.14, 0.17, Q.minZ, Q.maxZ, C.gravel);
        for (let iz = 0; iz < nz; iz++) for (let ix = 0; ix < nx; ix++) {
          const x0 = Q.minX + P + ix * (bw + P), z0 = Q.minZ + P + iz * (bd + P), x1 = x0 + bw, z1 = z0 + bd;
          box(x0, x1, 0.17, 0.22, z0, z1, C.soil);
          fence(x0, x1, z0, z1, 0.22, 1.0);
          coll(x0, x1, z0, z1, 0, 1.0); props++;
          for (let z = z0 + 0.8; z < z1 - 0.6; z += 0.9) {          // crop rows, each a different green
            const top = 0.34 + rng() * 0.14;
            box(x0 + 0.7, x1 - 0.7, 0.22, top, z, z + 0.5, GREENS[Math.floor(rng() * GREENS.length)]);
          }
          if ((ix + iz) % 3 === 0) {                                   // bean poles with a top wire
            const zc = (z0 + z1) / 2;
            for (let x = x0 + 1; x < x1 - 0.8; x += 0.9) box(x - 0.03, x + 0.03, 0.22, 2.2, zc - 0.03, zc + 0.03, C.woodDark);
            box(x0 + 0.9, x1 - 0.9, 2.0, 2.04, zc - 0.02, zc + 0.02, C.dark);
          }
          if (ix === 3 && iz === 2) {                                  // scarecrow in the last bed
            const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
            box(cx - 0.05, cx + 0.05, 0.22, 2.0, cz - 0.05, cz + 0.05, C.wood);
            box(cx - 0.7, cx + 0.7, 1.55, 1.62, cz - 0.04, cz + 0.04, C.wood);
            box(cx - 0.22, cx + 0.22, 1.0, 1.55, cz - 0.1, cz + 0.1, C.shirt);
            box(cx - 0.15, cx + 0.15, 1.62, 1.95, cz - 0.15, cz + 0.15, C.straw);
            box(cx - 0.22, cx + 0.22, 1.95, 2.0, cz - 0.22, cz + 0.22, C.dark);
          }
        }
        const s = shedRect(R);                                         // shed and water butt in the NW margin
        box(s.minX, s.maxX, 0.14, 0.2, s.minZ, s.maxZ, C.wood);
        box(s.minX + 0.05, s.maxX - 0.05, 0.2, 2.3, s.minZ + 0.05, s.maxZ - 0.05, C.shed);
        box(s.minX - 0.2, s.maxX + 0.2, 2.3, 2.42, s.minZ - 0.2, s.maxZ + 0.2, C.roof);
        coll(s.minX, s.maxX, s.minZ, s.maxZ, 0.14, 2.3); props++;
        const wx = s.maxX + 1.2, wz = s.minZ + 0.6;
        cyl(wx, wz, 0.35, 0.14, 1.0, C.water); coll(wx - 0.35, wx + 0.35, wz - 0.35, wz + 0.35, 0.14, 1.0); props++;
      },
    },
    oldGreen: {
      core: (R) => [R],
      emit(R, _off) {
        const L = inset(R, 14), cx = (R.minX + R.maxX) / 2, cz = (R.minZ + R.maxZ) / 2;
        box(R.minX, R.maxX, 0.14, 0.22, R.minZ, R.maxZ, C.paving);                // paved ring path
        box(L.minX, L.maxX, 0.17, 0.25, L.minZ, L.maxZ, C.lawn);                   // lawn island
        // one big tree with a round stone seat
        if (put('broadA', cx, 0.25, cz, { h: 9, r: 1 })) coll(cx - 0.4, cx + 0.4, cz - 0.4, cz + 0.4, 0.25, 3.0);
        cyl(cx, cz, 2.2, 0.25, 0.7, C.stone); coll(cx - 2.2, cx + 2.2, cz - 2.2, cz + 2.2, 0.25, 0.7);
        // pergola on the south ring, with a chess table under it
        const zc = (L.maxZ + R.maxZ) / 2, px0 = cx - 4, px1 = cx + 4, pz0 = zc - 1.2, pz1 = zc + 1.2;
        for (const x of [px0, px1]) for (const z of [pz0, pz1]) { box(x - 0.07, x + 0.07, 0.22, 2.6, z - 0.07, z + 0.07, C.wood); coll(x - 0.07, x + 0.07, z - 0.07, z + 0.07, 0.22, 2.6); }
        box(px0, px1, 2.45, 2.6, pz0 - 0.07, pz0 + 0.07, C.wood); box(px0, px1, 2.45, 2.6, pz1 - 0.07, pz1 + 0.07, C.wood);
        for (let z = pz0; z <= pz1 + 0.01; z += 0.5) box(px0, px1, 2.6, 2.66, z - 0.04, z + 0.04, C.wood);
        box(px0 - 0.3, px1 + 0.3, 2.66, 2.78, pz0 - 0.3, pz1 + 0.3, 0x4e8a3a);   // climbing plants over the frame
        for (let x = px0; x <= px1 + 0.01; x += 1.0) box(x - 0.12, x + 0.12, 1.2, 2.45, pz1 + 0.08, pz1 + 0.14, 0x3f7d2e);
        // chess tables: one under the pergola, two on the ring
        table(cx, zc); table(R.minX + 4.5, cz - 14); table(cx - 10, R.minZ + 4.5);
        // drying racks on the east ring with coloured cloth
        for (const [z0, z1] of [[cz - 14, cz - 6], [cz + 6, cz + 14]]) {
          const xr = R.maxX - 4.5;
          for (const z of [z0, z1]) coll(xr - 0.06, xr + 0.06, z - 0.06, z + 0.06, 0.22, 1.9);
          for (const z of [z0, z1]) box(xr - 0.03, xr + 0.03, 0.22, 1.9, z - 0.03, z + 0.03, C.wood);
          box(xr - 0.03, xr + 0.03, 1.75, 1.8, z0, z1, C.wood);
          for (let k = 0; k < 4; k++) {
            const z = z0 + 0.6 + k * (z1 - z0 - 1.2) / 3, top = 1.74, bot = 0.9 + rng() * 0.25;
            box(xr - 0.35, xr + 0.35, bot, top, z - 0.01, z + 0.01, CLOTH[Math.floor(rng() * CLOTH.length)]);
          }
        }
        // benches and park lamps on the ring
        if (put('bench', R.minX + 4.5, 0.25, cz + 10, { ry: Math.PI / 2 })) coll(R.minX + 4.2, R.minX + 4.8, cz + 9.4, cz + 10.6, 0.25, 0.9);
        if (put('bench', cx + 10, R.minZ + 4.5, 0, { ry: 0 })) coll(cx + 9.4, cx + 10.6, R.minZ + 4.2, R.minZ + 4.8, 0.25, 0.9);
        for (const [x, z] of [[R.minX + 4.5, R.minZ + 4.5], [R.maxX - 4.5, R.maxZ - 4.5]]) if (put('lampPark', x, 0.2, z)) coll(x - 0.3, x + 0.3, z - 0.3, z + 0.3, 0.2, 3.4);
      },
    },
    sports: {
      offs: [[0, 0], [0, -10], [0, 10], [-10, 0], [10, 0], [-10, -10], [10, 10], [-10, 10], [10, -10]],   // tried in turn: a fill tree may stand in the middle
      core: (R, off) => { const cx = (R.minX + R.maxX) / 2 + off[0], cz = (R.minZ + R.maxZ) / 2 + off[1]; return [{ minX: cx - 12.5, maxX: cx + 12.5, minZ: cz - 20, maxZ: cz + 20 }, { minX: cx - 7.5, maxX: cx + 7.5, minZ: cz - 14, maxZ: cz + 14, strict: true }, { minX: cx + 13, maxX: cx + 17, minZ: cz - 6, maxZ: cz + 6 }]; },
      emit(R, off) {
        const cx = (R.minX + R.maxX) / 2 + off[0], cz = (R.minZ + R.maxZ) / 2 + off[1];
        box(cx - 12.5, cx + 12.5, 0.14, 0.2, cz - 20, cz + 20, C.asphalt);             // pad
        box(cx - 7.5, cx + 7.5, 0.2, 0.24, cz - 14, cz + 14, C.court);                 // court surface
        const L = (x0, x1, z0, z1) => box(x0, x1, 0.24, 0.25, z0, z1, C.line);       // painted lines
        L(cx - 7.56, cx - 7.44, cz - 14, cz + 14); L(cx + 7.44, cx + 7.56, cz - 14, cz + 14);
        L(cx - 7.5, cx + 7.5, cz - 14.06, cz - 13.94); L(cx - 7.5, cx + 7.5, cz + 13.94, cz + 14.06);
        L(cx - 7.5, cx + 7.5, cz - 0.06, cz + 0.06);
        for (const sz of [-1, 1]) {
          L(cx - 2.45, cx + 2.45, cz + sz * 8.2 - 0.06, cz + sz * 8.2 + 0.06);
          L(cx - 2.51, cx - 2.39, Math.min(cz + sz * 8.2, cz + sz * 14), Math.max(cz + sz * 8.2, cz + sz * 14));
          L(cx + 2.39, cx + 2.51, Math.min(cz + sz * 8.2, cz + sz * 14), Math.max(cz + sz * 8.2, cz + sz * 14));
          // hoop: pole behind the baseline, arm, backboard, rim
          const zp = cz + sz * 15.6, zb = cz + sz * 14.5, zr = cz + sz * 14.15;
          box(cx - 0.1, cx + 0.1, 0.24, 3.05, zp - 0.1, zp + 0.1, C.rail); coll(cx - 0.1, cx + 0.1, zp - 0.1, zp + 0.1, 0.24, 3.1); props++;
          box(cx - 0.05, cx + 0.05, 2.98, 3.04, Math.min(zp, zb), Math.max(zp, zb), C.rail);
          box(cx - 0.9, cx + 0.9, 2.9, 3.9, zb - 0.03, zb + 0.03, C.white);
          box(cx - 0.23, cx + 0.23, 3.04, 3.07, zr - 0.23, zr + 0.23, C.hoop);
        }
        // 3 m mesh fence on the two long sides only: posts every 3 m, two thin rails
        for (const sx of [-1, 1]) {
          const xf = cx + sx * 10;
          for (let z = cz - 18; z <= cz + 18.01; z += 3) box(xf - 0.04, xf + 0.04, 0.2, 3.0, z - 0.04, z + 0.04, C.post);
          box(xf - 0.02, xf + 0.02, 2.9, 2.95, cz - 18, cz + 18, C.post);
          box(xf - 0.02, xf + 0.02, 1.4, 1.45, cz - 18, cz + 18, C.post);
          coll(xf - 0.06, xf + 0.06, cz - 18, cz + 18, 0.2, 3.0);
        }
        // small bleacher on the east side (three steps, each higher towards the back)
        for (let i = 0; i < 3; i++) {
          const x0 = cx + 13.5 + i * 1.0, top = 0.14 + 0.45 * (i + 1);
          box(x0, cx + 16.5, 0.14, top, cz - 5, cz + 5, C.metal);
          box(x0, cx + 16.5, top, top + 0.03, cz - 5, cz + 5, C.seat);
        }
        coll(cx + 13.5, cx + 16.5, cz - 5, cz + 5, 0.14, 1.5); props++;
        for (const z of [cz - 19.5, cz + 19.5]) if (put('lampPark', cx - 15.5, 0.2, z)) coll(cx - 15.8, cx - 15.2, z - 0.3, z + 0.3, 0.2, 3.4);
        for (const z of [cz - 6, cz + 6]) if (put('bench', cx - 14, 0.2, z, { ry: Math.PI / 2 })) coll(cx - 14.6, cx - 13.4, z - 0.6, z + 0.6, 0.2, 0.9);
        for (const [x, z] of [[R.minX + 5, R.minZ + 5], [R.maxX - 5, R.maxZ - 5]]) if (put('maple', x, 0, z, { h: 7 })) coll(x - 0.25, x + 0.25, z - 0.25, z + 0.25, 0, 2.5);
      },
    },
    orchard: {
      core: (R) => [inset(R, 1), farmRect(R)],
      emit(R, _off) {
        const cx = (R.minX + R.maxX) / 2, cz = (R.minZ + R.maxZ) / 2, P = 7, n = 7, half = (n - 1) * P / 2;
        box(R.minX, R.maxX, 0.14, 0.2, R.minZ, R.maxZ, C.mown);                       // mown lawn
        const M = (x0, x1, z0, z1) => box(x0, x1, 0.2, 0.23, z0, z1, C.mownPath);      // mown paths: perimeter ring + cross
        const e = half + 3.5, w = 1.2;
        M(cx - e - 1.2, cx + e + 1.2, cz - e - 1.2, cz - e + 1.2); M(cx - e - 1.2, cx + e + 1.2, cz + e - 1.2, cz + e + 1.2);
        M(cx - e - 1.2, cx - e + 1.2, cz - e, cz + e); M(cx + e - 1.2, cx + e + 1.2, cz - e, cz + e);
        M(cx - e, cx + e, cz - w, cz + w); M(cx - w, cx + w, cz - e, cz + e);
        for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
          const x = cx - half + i * P, z = cz - half + j * P;
          if (Math.abs(x - cx) < 1.6 || Math.abs(z - cz) < 1.6) continue;     // keep the cross paths open
          put('broadA', x, 0.2, z, { h: 4.8, tint: 0xf6b8c8, r: 0.5 }) && coll(x - 0.25, x + 0.25, z - 0.25, z + 0.25, 0.2, 1.6);
        }
        // crates stacked by the lawn corner
        const crate = (x, y, z) => { box(x - 0.3, x + 0.3, y, y + 0.4, z - 0.25, z + 0.25, C.crate); };
        crate(cx + 29, 0.2, cz - 29); crate(cx + 29, 0.6, cz - 29); crate(cx + 29.6, 0.2, cz - 29);
        coll(cx + 28.7, cx + 29.9, cz - 29.25, cz - 28.75, 0.2, 1.0); props++;
        // ladder leaning on the tree at (-7, -7) from the centre
        const xb = cx - 7 + 2.0, xt = cx - 7 + 0.3, zl = cz - 7, L = Math.hypot(xb - xt, 3.5), rz = Math.atan2(xb - xt, 3.5);
        for (const dz of [-0.22, 0.22]) tilt((xb + xt) / 2, 0.2 + 1.75, zl + dz, 0.05, L, 0.05, rz, C.wood);
        const ux = (xt - xb) / L, uy = 3.5 / L;
        for (let t = 0.4; t < L - 0.2; t += 0.4) box(xb + ux * t - 0.025, xb + ux * t + 0.025, 0.2 + uy * t - 0.025, 0.2 + uy * t + 0.025, zl - 0.25, zl + 0.25, C.wood);
        // farm stand in the SE corner: striped awning, table, fruit
        const f = farmRect(R), px = [f.minX + 0.2, f.maxX - 0.2], pz = [f.minZ + 0.2, f.maxZ - 0.2];
        for (const x of px) for (const z of pz) box(x - 0.05, x + 0.05, 0.2, 2.4, z - 0.05, z + 0.05, C.wood);
        for (let k = 0; k < 6; k++) box(f.minX + k, f.minX + k + 1, 2.4, 2.5, f.minZ - 0.3, f.maxZ + 0.3, k % 2 ? C.white : CLOTH[0]);
        const tz0 = f.minZ + 0.3, tz1 = f.minZ + 0.9, tx0 = f.minX + 1.0, tx1 = f.maxX - 1.0;
        box(tx0, tx1, 0.85, 0.9, tz0, tz1, C.wood);
        for (const x of [tx0 + 0.05, tx1 - 0.05]) for (const z of [tz0 + 0.05, tz1 - 0.05]) box(x - 0.03, x + 0.03, 0.2, 0.85, z - 0.03, z + 0.03, C.woodDark);
        [0xf08a24, 0xd8402f, 0x78b43a].forEach((c, k) => box(tx0 + 0.2 + k * 1.2, tx0 + 0.9 + k * 1.2, 0.9, 1.15, tz0 + 0.1, tz1 - 0.1, c));
        coll(tx0, tx1, tz0, tz1, 0.2, 0.9); props++;
      },
    },
  };
  // the MW shed corner of the allotment (inside the block margin, outside the beds) and the orchard farm stand rectangle
  function shedRect(R) { return { minX: R.minX + 0.8, maxX: R.minX + 4.0, minZ: R.minZ + 0.8, maxZ: R.minZ + 3.2 }; }
  function farmRect(R) { const cx = (R.minX + R.maxX) / 2, cz = (R.minZ + R.maxZ) / 2; return { minX: cx + 30, maxX: cx + 36, minZ: cz + 28, maxZ: cz + 31 }; }
  function table(x, z) {                                                            // chess table: pedestal, checker top, four stools
    cyl(x, z, 0.1, 0.22, 0.72, C.dark); cyl(x, z, 0.32, 0.22, 0.26, C.dark);
    box(x - 0.45, x + 0.45, 0.72, 0.77, z - 0.45, z + 0.45, C.table);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) if ((i + j) % 2) box(x - 0.45 + i * 0.225, x - 0.225 + i * 0.225, 0.77, 0.78, z - 0.45 + j * 0.225, z - 0.225 + j * 0.225, 0x4a3a2a);
    for (const [sx, sz] of [[0.75, 0], [-0.75, 0], [0, 0.75], [0, -0.75]]) cyl(x + sx, z + sz, 0.17, 0.22, 0.5, C.woodDark);
    coll(x - 0.45, x + 0.45, z - 0.45, z + 0.45, 0.22, 0.8); props++;
  }

  // ---- candidate blocks: lotless, in these zones, >= 65 % open ----
  const lotted = new Set(); for (const l of plan.lots) lotted.add(l.blockId);
  const byIJ = new Map(); for (const b of plan.blocks) byIJ.set(b.i + ',' + b.j, b);
  const cands = [];
  let skipped = 0;
  for (const b of plan.blocks) {
    if (b.districtId !== d.id || !ZONES.has(b.zone) || lotted.has(b.id)) continue;
    const R = inset(b, 3);
    if (frac(R, 6, 0.5, freeBare) < MIN_OPEN) { skipped++; continue; }
    cands.push({ b, R });
  }
  ph.open = +(performance.now() - T0).toFixed(1);
  // greedy choice in block order: a random use order per block (kit.rng), skipping uses of built neighbours and failed cores
  const chosen = new Map(), counts = { allot: 0, oldGreen: 0, sports: 0, orchard: 0 }, fail = [], where = [];
  for (const { b, R } of cands) {
    const order = USE_KEYS.slice();
    for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
    order.sort((p, q) => counts[p] - counts[q]);                                   // balance: least-used layouts first (stable)
    let pick = null, off = null;
    for (const key of order) {
      let clash = false;
      for (let di = -1; di <= 1 && !clash; di++) for (let dj = -1; dj <= 1 && !clash; dj++) {
        const nb = byIJ.get((b.i + di) + ',' + (b.j + dj));
        if (nb && (di || dj) && chosen.get(nb.id) === key) clash = true;
      }
      if (clash) continue;
      // pass 1: no solid trunk on a strict surface (court); pass 2 accepts a trunk there if no offset is clean
      for (const strictPass of [true, false]) {
        for (const o of USES[key].offs || [[0, 0]]) {
          if (USES[key].core(R, o).every(r => frac(r, 6, 0.5) >= CORE_OK && !(strictPass && r.strict && boxHit(r)))) { pick = key; off = o; break; }
        }
        if (pick) break;
      }
      if (pick) break;
    }
    if (!pick) { fail.push(b.id); continue; }
    chosen.set(b.id, pick); counts[pick]++; where.push({ id: b.id, use: pick, x: Math.round(b.cx), z: Math.round(b.cz) });
    USES[pick].emit(R, off);
  }

  ph.choose = +(performance.now() - T0).toFixed(1);
  // ---- one mesh (ground layers + solid things), one draw call ----
  const geo = mb.build();
  if (geo) {
    const mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true }));
    mesh.name = 'mw:blocks'; mesh.castShadow = true; mesh.receiveShadow = true; mesh.matrixAutoUpdate = false; mesh.userData.noCollide = true;
    kit.group.add(mesh);
  }
  const places = cands.length - fail.length;
  kit.group.userData.blocks = { places, props, tris: mb.tris, uses: counts, where, ph, doors: doors.length, ms: +(performance.now() - T0).toFixed(1), lotless: cands.length + skipped, lowOpen: skipped, noCore: fail.length };
  return kit.group.userData.blocks;
}
