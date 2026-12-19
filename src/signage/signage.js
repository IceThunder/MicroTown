// =====================================================================
//  Signage: shop fascia signs, blade signs, rooftop / freestanding billboards,
//  LED screens, animated LED facade lighting on towers. All procedural;
//  fictional brands only. See AGENTS.md (round 2).
// =====================================================================
import { mulberry32 } from '../core/rng.js';
import { isWater } from '../plan/cityPlan.js';
import { makeAtlas, ATLAS } from './atlas.js';
import { Mesher, makeStripMaterial, makeScreenMaterial } from './geo.js';
import { buildRoadSigns } from './roadSigns.js';

const TILE = 480;
const FACE_N = { north: [0, -1], south: [0, 1], east: [1, 0], west: [-1, 0] };

export function buildSignage(ctx) {
  const { THREE, plan } = ctx;
  const group = new THREE.Group();
  const atlas = makeAtlas(THREE);
  const rng = mulberry32(20240607);
  const pickc = (a) => a[Math.floor(rng() * a.length)];

  // ---------- building list (registry, with fallback from plan.lots) ----------
  let reg = ctx.buildingRegistry && ctx.buildingRegistry.length ? ctx.buildingRegistry : null;
  const lotById = new Map(plan.lots.map(l => [l.id, l]));
  if (!reg) {
    reg = [];
    for (const l of plan.lots) {
      const z = plan.blocks[l.blockId].zone;
      if (!['commercial', 'mixed', 'office', 'hotel', 'residentialTower'].includes(l.use)) continue;
      const tw = l.height > 55;
      const m = tw ? 2.5 : 1.2;
      reg.push({
        lotId: l.id, use: l.use, zone: z, front: l.frontage || 'south', shopfront: l.use === 'commercial' || l.use === 'mixed',
        roofY: l.height, supertall: l.supertall || 0,
        boxes: [{ minX: l.minX + m, maxX: l.maxX - m, minZ: l.minZ + m, maxZ: l.maxZ - m, y0: 0, y1: l.height, role: 'main' }],
      });
    }
  }

  // spatial hash of boxes (for billboard collision tests)
  const hash = new Map();
  const hk = (i, j) => i * 100003 + j;
  for (const e of reg) for (const b of e.boxes) {
    for (let i = Math.floor(b.minX / 40); i <= Math.floor(b.maxX / 40); i++)
      for (let j = Math.floor(b.minZ / 40); j <= Math.floor(b.maxZ / 40); j++) {
        const k = hk(i, j); let a = hash.get(k); if (!a) hash.set(k, a = []); a.push(b);
      }
  }
  const hitsBuilding = (x0, z0, x1, z1, yLo, yHi) => {
    for (let i = Math.floor(x0 / 40); i <= Math.floor(x1 / 40); i++)
      for (let j = Math.floor(z0 / 40); j <= Math.floor(z1 / 40); j++) {
        const a = hash.get(hk(i, j)); if (!a) continue;
        for (const b of a) if (b.maxX > x0 && b.minX < x1 && b.maxZ > z0 && b.minZ < z1 && b.y1 > yLo && b.y0 < yHi) return true;
      }
    return false;
  };

  // ---------- tiled meshers ----------
  const small = new Map(), big = new Map(), strips = new Map();
  const tileOf = (m, x, z) => {
    const T = m === small ? TILE : TILE * 2;
    const k = Math.floor(x / T) + ',' + Math.floor(z / T);
    let t = m.get(k); if (!t) m.set(k, t = new Mesher());
    return t;
  };

  const faceGeom = (b, face) => {
    const [nx, nz] = FACE_N[face];
    const L = nx ? b.maxZ - b.minZ : b.maxX - b.minX;
    const px = nx > 0 ? b.maxX : nx < 0 ? b.minX : (b.minX + b.maxX) / 2;
    const pz = nz > 0 ? b.maxZ : nz < 0 ? b.minZ : (b.minZ + b.maxZ) / 2;
    return { nx, nz, rx: nz, rz: -nx, L, px, pz };
  };
  const oppositeSides = { north: ['east', 'west'], south: ['east', 'west'], east: ['north', 'south'], west: ['north', 'south'] };

  // ---------- 1+2: shop fascia & blade signs ----------
  let nShop = 0, nBlade = 0, nRoofBB = 0;
  const roofCandidates = [];
  for (const e of reg) {
    const lot = lotById.get(e.lotId);
    const block = lot ? plan.blocks[lot.blockId] : null;
    const shopUse = e.use === 'commercial' || e.use === 'mixed';
    const shop = (e.shopfront || shopUse) && !e.supertall;
    if (!shop) continue;
    // ground-level box (podium / main)
    let gb = e.gf || null;   // hollow shop row: ground-floor footprint (the registry has no solid podium box there)
    if (!gb) for (const b of e.boxes) if (b.y0 < 1 && b.y1 > 3 && (!gb || (b.maxX - b.minX) * (b.maxZ - b.minZ) > (gb.maxX - gb.minX) * (gb.maxZ - gb.minZ))) gb = b;
    if (!gb) continue;
    const r = mulberry32((e.lotId * 2654435761) >>> 0);
    const faces = [e.front];
    // side faces lying on the block boundary (corner shops)
    if (block && shopUse) {
      for (const f of oppositeSides[e.front]) {
        const g = faceGeom(gb, f);
        const edge = f === 'east' ? block.maxX - gb.maxX : f === 'west' ? gb.minX - block.minX : f === 'north' ? gb.minZ - block.minZ : block.maxZ - gb.maxZ;
        if (edge < 6 && g.L > 9) faces.push(f);
      }
    }
    for (let fi = 0; fi < faces.length; fi++) {
      const face = faces[fi];
      const g = faceGeom(gb, face);
      if (g.L < 5) continue;
      const M = tileOf(small, (gb.minX + gb.maxX) / 2, (gb.minZ + gb.maxZ) / 2);
      const nUnit = fi === 0 ? Math.max(1, Math.round((g.L - 1.6) / 6)) : Math.max(1, Math.min(2, Math.floor(g.L / 8)));
      const uw = (g.L - (fi === 0 ? 1.6 : 1.0)) / nUnit;
      const sy0 = gb.y1 <= 6 ? gb.y1 + 0.2 : 4.65;
      for (let i = 0; i < nUnit; i++) {
        const w = uw - 0.5;
        const h = Math.min(2.6, Math.max(1.3, w / 4));
        const cell = atlas.shopCell(Math.floor(r() * 1e6));
        const s = (fi === 0 ? 0.8 : 0.5) + uw * (i + 0.5);
        const cx = g.px + g.rx * (s - g.L / 2) + g.nx * 0.28, cz = g.pz + g.rz * (s - g.L / 2) + g.nz * 0.28;
        const br = 0.75 + r() * 0.5;
        // sign height 4:1 aspect is stretched to w x h; box is a lightbox 0.3 deep
        M.box(cx, sy0 + h / 2, cz, g.rx, g.rz, g.nx, g.nz, w / 2, h / 2, 0.14, atlas.shop[cell], atlas.solid.dark, br);
        // glowing under-strip (lightbox edge)
        M.box(cx, sy0 - 0.1, cz, g.rx, g.rz, g.nx, g.nz, w / 2, 0.06, 0.16, atlas.solid.white, atlas.solid.white, br * 0.9);
        nShop++;
      }
      // blade signs (竖招牌) on the front face, perpendicular to wall
      if (fi === 0 || r() < 0.5) {
        const nb = g.L > 18 ? 3 : g.L > 9 ? 2 : 1;
        const maxTop = Math.min(e.roofY - 1, 16.5);
        for (let i = 0; i < nb; i++) {
          const bw = 1.3 + r() * 0.5, bh = Math.min(bw * 4.4, maxTop - 5.2);
          if (bh < 4.5) continue;
          // blades hang near the ends of the facade, evenly spread
          const s = 1.2 + (g.L - 2.4) * (nb === 1 ? (r() < 0.5 ? 0.12 : 0.88) : i / (nb - 1));
          const wx = g.px + g.rx * (s - g.L / 2), wz = g.pz + g.rz * (s - g.L / 2);
          const proj = 0.15 + bw / 2 + 0.1;
          // axes: U along outward normal, W along tangent
          const cx = wx + g.nx * proj, cz = wz + g.nz * proj;
          const cell = atlas.bladeCell(Math.floor(r() * 1e6));
          tileOf(small, wx, wz).bladeBox(cx, 5.2 + bh / 2, cz, g.nx, g.nz, g.rx, g.rz, bw / 2, bh / 2, 0.12, atlas.blade[cell], atlas.solid.dark, 0.8 + r() * 0.5);
          nBlade++;
        }
      }
    }
    // rooftop billboard candidates
    if ((e.use === 'commercial' || e.use === 'mixed') && e.roofY > 14 && e.roofY < 40) roofCandidates.push({ e, gb });
  }

  // ---------- 3a: rooftop billboards ----------
  for (const { e, gb } of roofCandidates) {
    const r = mulberry32((e.lotId * 40503) >>> 0);
    if (r() > 0.18) continue; // rarer: rooftop boards read as out-of-place when tall
    // top box
    let tb = gb;
    for (const b of e.boxes) if (b.y1 > tb.y1 - 0.5 && (b.maxX - b.minX) * (b.maxZ - b.minZ) > 80) tb = b;
    const g = faceGeom(tb, e.front);
    if (g.L < 10) continue;
    const w = Math.min(g.L * 0.6, 6 + r() * 4), h = w * 0.45; // smaller
    const cell = atlas.bbCell(Math.floor(r() * 1e6));
    const M = tileOf(big, g.px, g.pz);
    const inset = 0.8 + 0.3;
    const cx = g.px - g.nx * inset, cz = g.pz - g.nz * inset, y0 = tb.y1 + 2.2;
    // frame (dark), panel, legs
    M.box(cx, y0 + h / 2, cz, g.rx, g.rz, g.nx, g.nz, w / 2 + 0.3, h / 2 + 0.3, 0.2, atlas.solid.dark, atlas.solid.dark, 1);
    M.box(cx + g.nx * 0.24, y0 + h / 2, cz + g.nz * 0.24, g.rx, g.rz, g.nx, g.nz, w / 2, h / 2, 0.05, atlas.bb[cell], atlas.solid.dark, 0.9 + r() * 0.4);
    for (const sgn of [-0.35, 0.35]) {
      const lx = cx + g.rx * w * sgn, lz = cz + g.rz * w * sgn;
      M.box(lx, tb.y1 + 1.1, lz, g.rx, g.rz, g.nx, g.nz, 0.18, 1.1, 0.18, atlas.solid.dark, atlas.solid.dark, 1);
    }
    // a second, back-to-back panel looking the other way on tall wide roofs
    nRoofBB++;
  }

  // ---------- 3b: freestanding billboards along arterials ----------
  let nFree = 0;
  {
    const rr = mulberry32(9917);
    for (const road of plan.roads) {
      if (road.type === 'street' || road.isBridge || road.hasRailAbove || road.length < 120) continue;
      if (plan.roadsV2 && road.structure && road.structure !== 'grade') continue;   // roadsV2: no hoardings floating beside bridge / viaduct decks
      const nPer = Math.max(1, Math.round(road.length / 420)); // was /200
      for (let k = 0; k < nPer; k++) {
        if (rr() < 0.6) continue;
        const t = 0.25 + 0.5 * ((k + rr() * 0.6) / Math.max(1, nPer));
        const side = rr() < 0.5 ? -1 : 1;
        const off = road.width / 2 - 0.9;
        let x = road.a.x + (road.b.x - road.a.x) * t, z = road.a.z + (road.b.z - road.a.z) * t;
        if (isWater(x, z)) continue;
        // outside kerb: a->b normal flipped so x + z > 0 (south of E-W roads, east of N-S roads), by direction not axis
        const dl = Math.hypot(road.b.x - road.a.x, road.b.z - road.a.z) || 1, dirx = road.dir?.x ?? (road.b.x - road.a.x) / dl, dirz = road.dir?.z ?? (road.b.z - road.a.z) / dl;      // panel faces along the road (readable by approaching drivers)
        let snx = -dirz, snz = dirx; if (snx + snz < 0) { snx = -snx; snz = -snz; }
        x += snx * side * off; z += snz * side * off;
        // panel normal along the road axis, panel plane perpendicular to road, set outside kerb
        const w = 8 + rr() * 3, h = w * 0.45, y0 = 4.5 + rr() * 1.5; // low, street-scale hoardings
        // keep clear of buildings
        const hw = 6;
        if (hitsBuilding(x - hw, z - hw, x + hw, z + hw, 4, y0 + h)) continue;
        const M = tileOf(big, x, z);
        const cell = atlas.bbCell(Math.floor(rr() * 1e6));
        const brt = 0.9 + rr() * 0.4;
        for (const dir of [1, -1]) { // V-shaped double face
          const fx = dirx * dir, fz = dirz * dir;
          const rxx = fz, rzz = -fx;
          const ox = x + fx * 0.2, oz = z + fz * 0.2;
          M.box(ox, y0 + h / 2, oz, rxx, rzz, fx, fz, w / 2 + 0.25, h / 2 + 0.25, 0.2, atlas.solid.dark, atlas.solid.dark, 1);
          M.box(ox + fx * 0.25, y0 + h / 2, oz + fz * 0.25, rxx, rzz, fx, fz, w / 2, h / 2, 0.05, atlas.bb[(cell + (dir > 0 ? 0 : 5)) % atlas.bb.length], atlas.solid.dark, brt);
        }
        M.box(x, y0 / 2, z, 1, 0, 0, 1, 0.45, y0 / 2, 0.45, atlas.solid.dark, atlas.solid.dark, 1);
        nFree++;
      }
    }
  }

  // ---------- 4: LED screens ----------
  const screens = new Mesher({ screen: true });
  let nScreen = 0;
  {
    const cbd = plan.blocks.filter(b => b.zone === 'cbd');
    const cx0 = 0, cz0 = -60;
    // roadsV2: only real grid crossings host screens (not shape / nose / tee nodes), and never a face with a deck, ramp or pier in front of it
    const rq = plan.roadsV2 ? ctx.roadQuery : null;
    const deckInFront = (g, w) => {
      for (let u = -w / 2; u <= w / 2; u += 6) for (const d of [2, 6, 12]) for (const o of rq.surfacesAt(g.px + g.rx * u + g.nx * d, g.pz + g.rz * u + g.nz * d)) if (o.structure !== 'grade') return true;
      return false;
    };
    const ixs = plan.intersections.filter(i => !i.inWater && (!plan.roadsV2 || !i.kind || i.kind === 'grid')).map(i => {
      const arterial = i.typeX === 'arterial' || i.typeZ === 'arterial';
      const d = Math.hypot(i.x - cx0, i.z - cz0) - (arterial ? 250 : 0);
      return { i, d };
    }).sort((a, b) => a.d - b.d);
    const used = new Set();
    for (const { i } of ixs) {
      if (nScreen >= 18) break;
      // gather nearby buildings
      let got = 0;
      const cands = [];
      for (const e of reg) {
        if (e.roofY < 22) continue;
        for (const b of e.boxes) {
          if (b.y0 > 6 || b.y1 < 22) continue;
          const bx = (b.minX + b.maxX) / 2, bz = (b.minZ + b.maxZ) / 2;
          const d = Math.hypot(bx - i.x, bz - i.z);
          if (d > 90) continue;
          cands.push({ e, b, d, bx, bz });
        }
      }
      cands.sort((a, b) => a.d - b.d);
      for (const c of cands) {
        if (got >= 2 || nScreen >= 18) break;
        if (used.has(c.e.lotId)) continue;
        const dx = i.x - c.bx, dz = i.z - c.bz;
        // face toward the intersection along the dominant axis offset
        const opts = [];
        if (Math.abs(dx) > 4) opts.push(dx > 0 ? 'east' : 'west');
        if (Math.abs(dz) > 4) opts.push(dz > 0 ? 'south' : 'north');
        let best = null;
        for (const f of opts) { const g = faceGeom(c.b, f); if (!best || g.L > best.g.L) best = { f, g }; }
        if (!best || best.g.L < 16) continue;
        const { g } = best;
        const w = Math.min(g.L * 0.75, 24), h = Math.min(w * 0.56, c.b.y1 - 9);
        if (h < 7) continue;
        const w2 = h / 0.56 < w ? h / 0.56 : w;
        const y0 = 7;
        if (rq && deckInFront(g, w2)) continue;
        const px = g.px, pz = g.pz;
        const M = tileOf(big, px, pz);
        M.box(px + g.nx * 0.3, y0 + h / 2, pz + g.nz * 0.3, g.rx, g.rz, g.nx, g.nz, w2 / 2 + 0.4, h / 2 + 0.4, 0.15, atlas.solid.dark, atlas.solid.dark, 1);
        screens.screen(px + g.nx * 0.52, y0 + h / 2, pz + g.nz * 0.52, g.rx, g.rz, w2 / 2, h / 2, g.nx, g.nz, rng());
        used.add(c.e.lotId); got++; nScreen++;
      }
    }
  }

  // ---------- 5: facade LED lighting ----------
  // Supertalls: strips are generated from the towers' true stage profiles (mirrors buildings.js:
  // superMeridian / superTerraces / superHalo), so every strip sits on a real facade edge or ledge.
  const lerp = (a, b, t) => a + (b - a) * t;
  const knots = (kn) => (y) => { // kn: [y, hw, ch] -> linear profile
    let i = 0; while (i < kn.length - 2 && y > kn[i + 1][0]) i++;
    const t = Math.min(1, Math.max(0, (y - kn[i][0]) / (kn[i + 1][0] - kn[i][0])));
    return { ox: 0, oz: 0, hw: lerp(kn[i][1], kn[i + 1][1], t), hd: lerp(kn[i][1], kn[i + 1][1], t), ch: lerp(kn[i][2], kn[i + 1][2], t) };
  };
  const fixed = (ox, oz, hw, hd, ch) => () => ({ ox, oz, hw, hd, ch });
  const superDefs = {
    1: { // Meridian: tapering chamfered shaft in 3 stages + louvre bands, cap at 400
      prof: knots([[0, 21, 5], [24, 20, 5.5], [160, 16.6, 7], [300, 13.6, 6.5], [400, 9.5, 5.2]]),
      stages: [{ y0: 24, y1: 160, band: 8 }, { y0: 168, y1: 300, band: 8 }, { y0: 308, y1: 400 }],
      cap: { y: 401.2, hw: 9.9 },
    },
    2: { // Terraces: stepped, vertical walls, slab ledge on each setback
      secs: [[0, 38, 0, 0, 22, 22], [38, 100, -2, 1.5, 20, 19], [100, 160, 2.5, -1.5, 17.5, 17], [160, 214, -2, 2, 15.5, 15],
        [214, 262, 1.5, -2, 13.5, 13], [262, 304, -1.5, 1.5, 11.5, 11.5], [304, 340, 1, 0, 9.5, 9.5]],
    },
    3: { // Halo: slender tapering shaft, bands at 92 / 176, cap at 250
      prof: knots([[0, 17, 6], [30, 16, 6], [150, 14.2, 6.4], [250, 12.4, 6.4]]),
      stages: [{ y0: 30, y1: 150, bands: [92] }, { y0: 150, y1: 250, bands: [176] }],
      cap: { y: 251.2, hw: 12.9 },
    },
  };
  const ringPts = (c, p, scale, add) => { // chamfered ring, scaled about its centre, pushed outward by `add` (true normal offset)
    const cx = c.x + p.ox, cz = c.z + p.oz;
    const hw = p.hw * scale, hd = p.hd * scale, ch = Math.min(p.ch * scale, hw * 0.9, hd * 0.9);
    const base = ch < 0.01 ? [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]]
      : [[-hw + ch, -hd], [hw - ch, -hd], [hw, -hd + ch], [hw, hd - ch], [hw - ch, hd], [-hw + ch, hd], [-hw, hd - ch], [-hw, -hd + ch]];
    const n = base.length;
    const en = base.map((q, i) => { // outward edge normals
      const r = base[(i + 1) % n]; let ex = r[0] - q[0], ez = r[1] - q[1];
      const l = Math.hypot(ex, ez) || 1; let nx = ez / l, nz = -ex / l;
      if (nx * (q[0] + r[0]) + nz * (q[1] + r[1]) < 0) { nx = -nx; nz = -nz; }
      return [nx, nz];
    });
    return base.map((q, i) => {
      const a = en[(i + n - 1) % n], b = en[i];
      let bx = a[0] + b[0], bz = a[1] + b[1]; const l = Math.hypot(bx, bz) || 1; bx /= l; bz /= l;
      const k = add / Math.max(0.5, bx * b[0] + bz * b[1]);
      return [cx + q[0] + bx * k, cz + q[1] + bz * k];
    });
  };
  const OFF = 0.15, TS = 0.55;
  let nTowers = 0;
  const lightSuper = (e, lot) => {
    const def = superDefs[e.supertall]; if (!def) return false;
    const c = { x: lot.x, z: lot.z };
    const seed = mulberry32((e.lotId * 7919) >>> 0)();
    const M = tileOf(strips, c.x, c.z), boost = 1.6;
    const ring = (y, p, scale, add, t) => {
      const pts = ringPts(c, p, scale, add);
      for (let i = 0; i < pts.length; i++) { const q = pts[(i + 1) % pts.length]; M.segBox([pts[i][0], y, pts[i][1]], [q[0], y, q[1]], t, seed, boost, 1); }
    };
    const vert = (ya, yb, pa, pb, scale) => { // strips on each chamfer-edge vertex (tiny chamfers: on the chamfer face centre)
      const A = ringPts(c, pa, scale, OFF), B = ringPts(c, pb, scale, OFF);
      const small = pa.ch < 2;
      const idx = A.length === 4 ? [0, 1, 2, 3] : small ? [0, 2, 4, 6] : [0, 1, 2, 3, 4, 5, 6, 7];
      for (const i of idx) {
        let a = A[i], b = B[i];
        if (small && A.length === 8) { const j = (i + 7) % 8; a = [(A[i][0] + A[j][0]) / 2, (A[i][1] + A[j][1]) / 2]; b = [(B[i][0] + B[j][0]) / 2, (B[i][1] + B[j][1]) / 2]; }
        M.segBox([a[0], ya, a[1]], [b[0], yb, b[1]], TS, seed, boost, 0);
      }
    };
    const capRingAt = (cp) => { // square roof cap slab (top-stage roof edge)
      const h = cp.hw + OFF; const p = { ox: 0, oz: 0, hw: h, hd: h, ch: 0 };
      ring(cp.y, p, 1, 0, TS * 1.1);
    };
    if (def.secs) {
      def.secs.forEach(([y0, y1, ox, oz, hw, hd], i) => {
        const p = { ox, oz, hw, hd, ch: i === 0 ? 3 : 1.2 };
        if (y1 - y0 >= 25) vert(Math.max(y0, 4.5), y1, p, p, 1);
        // slab ledge at the stage top (rib slab sticks out 0.25 m, top at y1+0.6)
        ring(y1 + 0.6, p, 1, 0.25 + OFF - 0.05, TS);
        // intermediate floor-slab rings (slabs every 12 m, sticking out 0.15 m)
        const step = 12 * 4;
        for (let y = y0 + 12 + step; y < y1 - 14; y += step) ring(y + 0.2, p, 1, 0.15 + OFF - 0.05, TS * 0.8);
      });
      nTowers++; return true;
    }
    for (const st of def.stages) {
      const pa = def.prof(st.y0), pb = def.prof(st.y1);
      vert(Math.max(st.y0, 4.5), st.y1, pa, pb, 1);
      const bands = st.band ? [[st.y1, st.y1 + st.band]] : (st.bands || []).map(y => [y, y + 6]);
      for (const [b0, b1] of bands) { // louvre band (1.2-1.5 % larger): ring on its top edge
        const sc = st.band ? 1.012 : 1.015;
        ring(b1, def.prof(b0), sc, OFF, TS);
      }
      for (let y = st.y0 + 55; y < st.y1 - 14; y += 55) { // mid-stage rings on the facade
        if (st.bands && st.bands.some(b => y > b - 3 && y < b + 9)) continue;
        ring(y, def.prof(y), 1, OFF, TS * 0.8);
      }
    }
    capRingAt(def.cap); // crown lighting: roof edge of the top stage only
    nTowers++; return true;
  };

  const wl = (e) => e.use === 'office' || e.use === 'hotel' || e.use === 'residentialTower' || e.use === 'commercial';
  for (const e of reg) {
    if (e.supertall) { const lot = lotById.get(e.lotId); if (lot && lightSuper(e, lot)) continue; }
    if (!wl(e)) continue;
    if (e.roofY < 55) continue;
    const r = mulberry32((e.lotId * 7919) >>> 0);
    if (e.zone !== 'cbd' && r() > 0.55) continue;
    const seed = r();
    for (const b of e.boxes) {
      if (b.role === 'podium' || b.y1 - b.y0 < 25) continue;
      if (b.maxX - b.minX < 8 || b.maxZ - b.minZ < 8) continue;
      const M = tileOf(strips, (b.minX + b.maxX) / 2, (b.minZ + b.maxZ) / 2);
      const t = 0.4, o = t * 0.55 + 0.06, boost = 1.0;
      const x0 = b.minX - o, x1 = b.maxX + o, z0 = b.minZ - o, z1 = b.maxZ + o;
      const ya = Math.max(b.y0, 4.5), yb = b.y1;
      for (const [sx, sz] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1]]) M.stripBox(sx, ya, sz, sx, yb, sz, t, seed, boost, 0);
      const ring = (y, th) => {
        M.stripBox(x0, y, z0, x1, y, z0, th, seed, boost, 1); M.stripBox(x0, y, z1, x1, y, z1, th, seed, boost, 1);
        M.stripBox(x0, y, z0, x0, y, z1, th, seed, boost, 1); M.stripBox(x1, y, z0, x1, y, z1, th, seed, boost, 1);
      };
      ring(yb, t);
      if (b.y1 - b.y0 > 90) ring(yb - 10, t * 0.8);
      nTowers++;
    }
  }

  // ---------- materials & mesh creation ----------
  const signMat = new THREE.MeshBasicMaterial({ map: atlas.texture, vertexColors: true, side: THREE.DoubleSide, toneMapped: true });
  const stripMat = makeStripMaterial(THREE);
  const screenMat = makeScreenMaterial(THREE, atlas);
  let draw = 0, tris = 0;
  const addMeshes = (map, mat, opts, vc) => {
    for (const [, M] of map) {
      const g = M.build(THREE);
      if (!g) continue;
      const mesh = new THREE.Mesh(g, mat);
      mesh.matrixAutoUpdate = false;
      group.add(mesh);
      if (opts) ctx.lod.register(mesh, opts);
      draw++; tris += g.index.count / 3;
    }
  };
  addMeshes(small, signMat, { far: 900 });
  addMeshes(big, signMat, { far: 2200 });
  addMeshes(strips, stripMat, null);
  {
    const g = screens.build(THREE);
    if (g) {
      const m = new THREE.Mesh(g, screenMat); m.frustumCulled = false; m.matrixAutoUpdate = false;
      group.add(m); draw++; tris += g.index.count / 3;
    }
  }
  if (plan.roadsV2) { try { buildRoadSigns(ctx, group); } catch (e) { console.warn('[roadSigns]', e); } }   // RFC 0001 P5: ramp / exit guide signs
  ctx.addLayer('signage', group);

  // ---------- night glow & animation ----------
  ctx.onTimeChange((c) => {
    const n = c.nightFactor;
    const k = 0.8 + 0.4 * n;
    signMat.color.setRGB(k, k, k);
    stripMat.uniforms.uNight.value = n;
    screenMat.uniforms.uNight.value = n;
  });
  ctx.onUpdate((dt, el) => {
    stripMat.uniforms.uTime.value = el;
    screenMat.uniforms.uTime.value = el;
  });

  console.info(`[signage] shop ${nShop}, blades ${nBlade}, roofBB ${nRoofBB}, freeBB ${nFree}, screens ${nScreen}, ledTowers ${nTowers}, draw ${draw}, tris ${tris}, registry ${ctx.buildingRegistry.length ? 'real' : 'fallback'}`);
  return group;
}
