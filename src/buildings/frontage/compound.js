// Sample: surroundings of ONE residential compound block (drive-in lanes, fire lane, car-park ramp, bike shed, waste / express,
// lawns, paths, benches). Pure planning: returns Ops in world coordinates + cull rects for what the compound renderer already drew.
import { Ops, makeFrame, Y } from './kit.js';

const FACE = { north: [0, -1], south: [0, 1], east: [1, 0], west: [-1, 0] };
const hash = (a, b) => { let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263); h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; };

/** the compound with most towers; ties -> nearest to a station */
/** class of the road along a block side (grid rule used by cityPlan: i%4==0 arterial, i%2==0 avenue, else street) */
export function roadClass(plan, b, side) {
  const line = side === 'west' ? b.i : side === 'east' ? b.i + 1 : side === 'north' ? b.j : b.j + 1;
  return line % 4 === 0 ? 'arterial' : line % 2 === 0 ? 'avenue' : 'street';
}

export function pickCompound(plan) {
  const st = plan.transit.stations;
  const dist = (c) => Math.min(...st.map(s => Math.hypot(s.x - c.x, s.z - c.z)));
  return plan.compounds.slice().sort((a, b) => (b.towers.length - a.towers.length) || (dist(a) - dist(b)))[0];
}

export function planCompoundSurroundings(plan, cp, occ = () => false) {
  const ops = new Ops();
  const b = plan.blocks[cp.blockIds[0]], side = cp.frontage;
  const F = makeFrame(b, side), R = F.rect, W = F.W, D = F.D;
  const [gu0] = F.toL(cp.gate.x, cp.gate.z);
  const gu = gu0;                                         // local u of the gate (+u side)
  const sgn = Math.sign(gu) || 1;                         // gate sits on this side of the centre line
  const mu = (u) => u * sgn;                              // mirror so the code below is written for a gate at +u
  const RR = (u0, u1, v0, v1) => R(Math.min(mu(u0), mu(u1)), Math.max(mu(u0), mu(u1)), v0, v1);
  const sw = plan.ROAD_TYPES[roadClass(plan, b, side)].sidewalk;
  const info = { block: b.id, side, gateU: gu };
  const towers = cp.towers.filter(t => t.blockId === b.id).map(t => {
    const [a0, a1, v0, v1] = F.rectL({ x0: t.x - t.w / 2, x1: t.x + t.w / 2, z0: t.z - t.d / 2, z1: t.z + t.d / 2 });
    return { ...t, u0: mu(a0) < mu(a1) ? mu(a0) : mu(a1), u1: Math.max(mu(a0), mu(a1)), v0, v1 };
  });
  const pts = towers.filter(t => t.kind === 'point'), slabs = towers.filter(t => t.kind === 'slab');
  const slabR = slabs.find(t => t.u0 + t.u1 > 0), slabL = slabs.find(t => t.u0 + t.u1 < 0);
  const pod = cp.podium ? F.rectL({ x0: cp.podium.x - cp.podium.w / 2, x1: cp.podium.x + cp.podium.w / 2, z0: cp.podium.z - cp.podium.d / 2, z1: cp.podium.z + cp.podium.d / 2 }) : [0, 0, 0, 16];
  const vA = pod[3] + 2;                                   // drive-in lane A centre (between podium back and slab fronts)
  const LANE = 4, ASPH = 0x75787c, KERB = 0xcfcbbf, PAD = 0xe6dcc6, PATH = 0xd9d3c1, LAWN = 0x6ea153, YEL = 0xe0b020, WHITE = 0xf2f2ee;
  const fireC = 0x8e9296;
  const cull = (u0, u1, v0, v1, ymax = 4.6, m = 0) => ops.cull.push({ r: RR(u0 - m, u1 + m, v0 - m, v1 + m), ymax });
  const lane = (u0, u1, v0, v1) => { ops.flat(RR(u0, u1, v0, v1), Y.lane, ASPH); cull(u0, u1, v0, v1, 4.6, 0.4); };
  const kerb = (u0, u1, v0, v1) => ops.box(RR(u0, u1, v0, v1), 0.2, 0.1, KERB);
  const pad = (u0, u1, v0, v1) => { ops.flat(RR(u0, u1, v0, v1), Y.pad, PAD); cull(u0, u1, v0, v1, 4.6, 0.4); };
  const path = (u0, u1, v0, v1) => { ops.flat(RR(u0, u1, v0, v1), Y.lawn + 0.012, PATH); cull(u0, u1, v0, v1, 4.6, 0.3); };
  const hedge = (u0, u1, v0, v1) => ops.box(RR(u0, u1, v0, v1), 0.19, 0.75, 0x3f7a3a, true);
  const tree = (u, v, s = 1) => { const [x, z] = F.toW(mu(u), v); const rr = { x0: x - 0.9, x1: x + 0.9, z0: z - 0.9, z1: z + 0.9 }; if (occ(rr)) return;
    ops.cyl(x, z, 0.16, 0.19, 3.1, 0x6b4b32, 5, true); ops.tree(x, z, s, hash(x * 7, z * 13)); };
  const bench = (u, v, dir) => {                           // long axis along v, back on the side of `dir` (+1 / -1 in u)
    ops.box(RR(u - 0.25, u + 0.25, v - 0.85, v + 0.85), 0.19, 0.4, 0x8b5a2b, true);
    ops.box(RR(u + dir * 0.22 - 0.05, u + dir * 0.22 + 0.05, v - 0.85, v + 0.85), 0.55, 0.45, 0x6e4724);
  };

  // ---------- 0. what the compound renderer drew that collides with the new layout: hide it ----------
  const lu = (lx) => gu + sgn * lx;                        // gate-local x -> u
  ops.cull.push({ r: RR(mu(lu(-12)) - 5.8, mu(lu(-12)) + 5.8, 3.2, 26.5), ymax: 4, m: 1 });       // old car ramp / portal / barrier
  ops.cull.push({ r: RR(mu(lu(15)) - 7.2, mu(lu(15)) + 7.2, 3.4, 8.8), ymax: 3, m: 1 });         // old bike shed (hangs over the sidewalk)

  // ---------- 1. drive-in lanes (楼前车道): gate road -> lane A -> lane B -> lanes C / D to every tower front ----------
  const uMaxA = 41, uMinA = -W / 2;
  lane(uMinA, uMaxA, vA - 2, vA + 2);                                                     // A  (4 m)
  const cL = slabL ? slabL.u1 : -W / 2 + 4, cR = slabR ? slabR.u0 : W / 2 - 4;            // courtyard side limits
  const vP = pts.length ? Math.min(...pts.map(t => t.v0)) : 60;                           // front of the point towers
  const vC = vP - 5;
  lane(-2, 2, vA + 2, vC - 2);                                                            // B  (centre line)
  lane(cL, cR, vC - 2, vC + 2);                                   // C  across the front of the points
  const vD = slabR ? (slabR.v0 + slabR.v1) / 2 : 40;
  if (slabR) lane(2, cR - 4, vD - 2, vD + 2);
  if (slabL) lane(cL + 4, -2, vD - 2, vD + 2);
  // kerbs (1 m) on the lawn side of B / D
  const k1 = vA + 2, k2 = vD - 2, k3 = vD + 2, k4 = vC - 2;
  kerb(2, 3, k1, k2); kerb(-3, -2, k1, k2); kerb(2, 3, k3, k4); kerb(-3, -2, k3, k4);
  if (slabR) { kerb(3, cR - 4, k2 - 1, k2); kerb(3, cR - 4, k3, k3 + 1); }
  if (slabL) { kerb(cL + 4, -3, k2 - 1, k2); kerb(cL + 4, -3, k3, k3 + 1); }
  // drop-off zones (lighter paving, yellow edge) at every tower front
  const dropoffs = [];
  for (const t of pts) {
    const uc = (t.u0 + t.u1) / 2;
    const u0 = uc < 0 ? Math.max(uc - 4.5, cL) : uc - 4.5, u1 = uc < 0 ? uc + 4.5 : Math.min(uc + 4.5, cR);
    pad(u0, u1, vC + 2, t.v0); ops.paint(RR(u0, u1, vC + 2, vC + 2.18), YEL);
    dropoffs.push({ u: uc, v: t.v0 - 0.5, kind: 'point' });
    door(uc, t.v0, true);
  }
  for (const t of slabs) {
    const vc = (t.v0 + t.v1) / 2, left = t.u0 + t.u1 < 0, uf = left ? t.u1 : t.u0;
    const u0 = left ? uf : uf - 4, u1 = left ? uf + 4 : uf;
    pad(u0, u1, vc - 6, vc + 6); ops.paint(RR(left ? u1 - 0.18 : u0, left ? u1 : u0 + 0.18, vc - 6, vc + 6), YEL);
    dropoffs.push({ u: (u0 + u1) / 2, v: vc, kind: 'slab' });
    door(uf, vc, false, left);
  }
  function door(u, v, front, left) { // dark entrance door + canopy on the tower face
    if (front) {
      ops.box(RR(u - 2.2, u + 2.2, v - 0.25, v + 0.0), 0.2, 2.8, 0x2a3138);
      ops.box(RR(u - 3.4, u + 3.4, v - 2.6, v), 3.3, 0.22, 0xe8e4d8);
      ops.box(RR(u - 3.3, u - 3.1, v - 2.5, v - 2.3), 0.2, 3.1, 0xb8b4a8, true); ops.box(RR(u + 3.1, u + 3.3, v - 2.5, v - 2.3), 0.2, 3.1, 0xb8b4a8, true);
    } else {
      const dir = left ? 1 : -1;                              // canopy extends away from the face (towards the courtyard)
      ops.box(RR(left ? u : u - 0.25, left ? u + 0.25 : u, v - 2.2, v + 2.2), 0.2, 2.8, 0x2a3138);
      ops.box(RR(left ? u : u - 2.6, left ? u + 2.6 : u, v - 3.4, v + 3.4), 3.3, 0.22, 0xe8e4d8);
      const pu = u + dir * 2.4; ops.box(RR(pu - 0.1, pu + 0.1, v - 3.3, v - 3.1), 0.2, 3.1, 0xb8b4a8, true); ops.box(RR(pu - 0.1, pu + 0.1, v + 3.1, v + 3.3), 0.2, 3.1, 0xb8b4a8, true);
    }
  }

  // ---------- 2. underground car park entrance (side of the gate; ramp dips below ground, so only the top is drawn) ----------
  {
    const ru0 = 28.8, ru1 = 33.2, rv0 = 5, rv1 = 14.2;
    ops.flat(RR(ru0, ru1, rv1, vA - 2), Y.lane, ASPH);                                       // mouth (driveway apron) onto lane A
    const P = (u, v, y) => { const [x, z] = F.toW(mu(u), v); return [x, y, z]; };
    ops.quad([P(ru0 + 0.4, rv1, 0.215), P(ru1 - 0.4, rv1, 0.215), P(ru1 - 0.4, rv1 - 3, 0.13), P(ru0 + 0.4, rv1 - 3, 0.13)], 0x8d9094);   // sloping paving (sinks below the ground)
    ops.flat(RR(ru0 + 0.4, ru1 - 0.4, rv1 - 6, rv1 - 3), 0.21, 0x3a3c40);
    ops.flat(RR(ru0 + 0.4, ru1 - 0.4, rv0 + 1.6, rv1 - 6), 0.212, 0x24262a);
    ops.flat(RR(ru0 + 0.4, ru1 - 0.4, rv0, rv0 + 1.6), 0.214, 0x0e0f11);
    for (let i = 0; i < 4; i++) ops.paint(RR(ru0 + 0.7, ru0 + 0.9, rv1 - 0.5 - i * 2.2, rv1 - 0.5 - i * 2.2 - 1.0), WHITE, 0.23);   // chevron-ish lane dashes
    ops.paint(RR(ru0 + 0.4, ru1 - 0.4, rv1 - 0.1, rv1), YEL, 0.23);                          // slope-start line
    ops.box(RR(ru0, ru0 + 0.4, rv0, rv1), 0.19, 0.9, 0xbdb8aa, true); ops.box(RR(ru1 - 0.4, ru1, rv0, rv1), 0.19, 0.9, 0xbdb8aa, true);   // parapet walls
    ops.box(RR(ru0, ru1, rv0 - 2, rv0), 0.19, 3.4, 0xb7b1a2, true);                          // head wall into the underground
    ops.box(RR(ru0 + 0.4, ru1 - 0.4, rv0 - 0.02, rv0 + 0.06), 0.3, 2.3, 0x0a0b0d);            // dark opening
    ops.box(RR(ru0 - 0.2, ru1 + 0.2, rv0 - 0.02, rv0 + 0.7), 2.7, 0.5, 0x6a6e73);            // lintel / height gauge
    ops.paint(RR(ru0 + 1.4, ru1 - 1.4, rv0 + 0.75, rv0 + 0.95), YEL, 0.23);
    // barrier arm (red / white) across the entry lane + housing
    const bv = 12.6;
    ops.box(RR(ru0 - 0.65, ru0 - 0.15, bv - 0.25, bv + 0.25), 0.19, 1.1, 0x555a5f, true);
    for (let i = 0; i < 4; i++) ops.box(RR(ru0 + 0.0 + i * 1.05, ru0 + 1.05 + i * 1.05, bv - 0.06, bv + 0.06), 1.0, 0.1, i % 2 ? WHITE : 0xd42a2a);
    // two sign posts: "P" and height limit
    for (const [v, p] of [[9.0, 0], [11.0, 1]]) {
      ops.cyl(...F.toW(mu(ru0 - 0.9), v), 0.05, 0.19, 2.5, 0x40454a, 5, true);
      const [x, z] = F.toW(mu(ru0 - 0.9), v), face = F.horiz ? { x0: x - 0.32, x1: x + 0.32, z0: z - 0.04, z1: z + 0.04 } : { x0: x - 0.04, x1: x + 0.04, z0: z - 0.32, z1: z + 0.32 };
      ops.box(face, 1.9, 0.64, p ? 0xd42a2a : 0x1f5aa6);
      const f2 = F.horiz ? { x0: x - 0.24, x1: x + 0.24, z0: z - 0.06, z1: z + 0.06 } : { x0: x - 0.06, x1: x + 0.06, z0: z - 0.24, z1: z + 0.24 };
      ops.box(f2, 1.98, 0.48, p ? WHITE : 0xf2f2ee);
    }
    cull(ru0, ru1, rv0, 16, 4, 0.2);
    info.ramp = { u: [ru0, ru1], v: [rv0, rv1] };
  }

  // ---------- 3. fire lane (消防通道): 4 m ring around the towers, red / white hatching along the tower-side edge ----------
  {
    const fu = W / 2, e = 4, E = 0.7;
    const strip = (u0, u1, v0, v1) => { ops.flat(RR(u0, u1, v0, v1), Y.lane, fireC); cull(u0, u1, v0, v1, 4.6, 0.3); };
    const vBack = pts.length ? Math.max(...pts.map(t => t.v1)) : D - 8;
    strip(41, fu, vA - 2, vA + 2);                                           // connector from the gate road
    strip(fu - e, fu, vA + 2, D);                                            // east strip along the slab / points
    strip(-fu, -fu + e, vA + 2, D);                                          // west strip
    strip(-fu + e, fu - e, vBack, D);                                        // back strip behind the points
    if (slabR) ops.hatch(RR(slabR.u1, slabR.u1 + E, slabR.v0, slabR.v1));
    if (slabL) ops.hatch(RR(slabL.u0 - E, slabL.u0, slabL.v0, slabL.v1));
    ops.hatch(RR(-fu + e, fu - e, vBack, vBack + E));
    info.fire = true;
  }

  // ---------- 4. bike / e-bike shed + painted on-street bays along the gate road ----------
  {
    const su0 = 42.8, su1 = 48.6, sv0 = 10.6, sv1 = 15.2;
    ops.flat(RR(su0, su1, sv0, sv1), Y.lane, 0x9a9e9a);
    ops.box(RR(su0 - 0.2, su1 + 0.2, sv0 - 0.2, sv1 + 0.2), 2.7, 0.18, 0x4a8fb0);                // canopy roof
    for (const [u, v] of [[su0, sv0], [su1 - 0.15, sv0], [su0, sv1 - 0.15], [su1 - 0.15, sv1 - 0.15]]) ops.box(RR(u, u + 0.15, v, v + 0.15), 0.2, 2.5, 0x6c7075);
    ops.box(RR(su0, su1, sv1 - 0.1, sv1), 0.2, 1.1, 0xb7b3a6);                                    // low back wall
    ops.box(RR(su0, su1, sv0, sv1), 0.2, 2.6, null, true);                                        // collider only
    const bikeC = [0x2f5d8a, 0xb23a3a, 0x3c3c3c, 0x3d7a4b, 0xc9a227, 0x7a3fa0];
    for (let i = 0; i < 6; i++) ops.box(RR(su0 + 0.4 + i * 0.9, su0 + 0.85 + i * 0.9, sv0 + 0.5, sv0 + 2.3), 0.2, 0.95, bikeC[i % 6]);   // bicycles
    for (let i = 0; i < 4; i++) { ops.box(RR(su0 + 0.4 + i * 1.3, su0 + 0.95 + i * 1.3, sv0 + 2.9, sv0 + 4.4), 0.2, 1.0, i % 2 ? 0x2e8b57 : 0x3d3d3d); ops.box(RR(su0 + 0.62 + i * 1.3, su0 + 0.72 + i * 1.3, sv0 + 4.4, sv0 + 4.5), 0.2, 1.3, 0x26c281); }   // e-bikes + chargers
    ops.box(RR(su0, su1, sv0 - 0.05, sv0 + 0.0), 2.0, 0.55, 0x23303a);
    info.bikeShed = { u: [su0, su1], v: [sv0, sv1] };
  }
  // painted bays on the gate road (arterial) kerb lane: paint only, no cars
  {
    const kerbV = -sw, bayD = 2.3, len = 5.6;
    const bays = [];
    for (let u = -W / 2 + 3; u + len <= 14; u += len) bays.push(u);
    for (const u of bays) {
      ops.road(RR(u, u + len, kerbV - bayD, kerbV - bayD + 0.12), WHITE);            // outer line
      ops.road(RR(u, u + 0.12, kerbV - bayD, kerbV), WHITE);                  // dividers
    }
    ops.road(RR(bays[bays.length - 1] + len - 0.12, bays[bays.length - 1] + len, kerbV - bayD, kerbV), WHITE);
    info.bays = bays.length;
  }

  // ---------- 5. waste cluster + express locker wall near the gate ----------
  {
    const wu0 = 44.4, wu1 = 48.6, wv0 = 3.9, wv1 = 7.9;
    ops.flat(RR(wu0, wu1, wv0, wv1), Y.lane, 0x9a9e9a);
    ops.box(RR(wu0, wu1, wv0, wv0 + 0.2), 0.2, 1.5, 0x8a9a8f, true); ops.box(RR(wu0, wu0 + 0.2, wv0, wv1), 0.2, 1.5, 0x8a9a8f, true); ops.box(RR(wu1 - 0.2, wu1, wv0, wv1), 0.2, 1.5, 0x8a9a8f, true);
    ops.box(RR(wu0 - 0.1, wu1 + 0.1, wv0 - 0.1, wv1 + 0.1), 2.3, 0.12, 0x5a6168);
    for (const [u, v] of [[wu0, wv0], [wu1 - 0.15, wv0], [wu0, wv1 - 0.15], [wu1 - 0.15, wv1 - 0.15]]) ops.box(RR(u, u + 0.15, v, v + 0.15), 0.2, 2.1, 0x6c7075);
    [0x2f6fb0, 0x2e8b57, 0x666b70, 0xc0392b].forEach((c, i) => { ops.box(RR(wu0 + 0.35 + i * 0.95, wu0 + 0.95 + i * 0.95, wv0 + 0.45, wv0 + 1.15), 0.2, 1.05, c); ops.box(RR(wu0 + 0.3 + i * 0.95, wu0 + 1.0 + i * 0.95, wv0 + 0.4, wv0 + 1.2), 1.25, 0.1, 0x3a3f44); });
    const lu0 = 42.8, lu1 = 47.4, lv0 = 8.9, lv1 = 9.6;
    ops.box(RR(lu0, lu1, lv0, lv1), 0.2, 2.0, 0xe8b020, true);
    const dc = [0x2f6fb0, 0xf2f2ee, 0x2e8b57, 0xd42a2a, 0xf2f2ee, 0x2f6fb0, 0xe8b020, 0xf2f2ee];
    for (let i = 0; i < 8; i++) ops.box(RR(lu0 + 0.1 + i * 0.55, lu0 + 0.55 + i * 0.55, lv1, lv1 + 0.06), 0.3 + (i % 2) * 0.9, 0.85, dc[i]);
    ops.box(RR(lu0 - 0.1, lu1 + 0.1, lv0 - 0.1, lv1 + 1.4), 2.3, 0.1, 0x4a4f55);
    info.waste = { u: [wu0, wu1], v: [wv0, wv1] }; info.locker = { u: [lu0, lu1], v: [lv0, lv1] };
  }

  // ---------- 6. lawns, hedges, trees, footpaths, benches ----------
  {
    const uR = cR - 2, uL = cL + 2;                                         // vertical paths run beside the slab faces
    const v1 = vA + 2, v2 = vC - 2;
    // paths: gate -> lane A edge -> courtyard, and tower fronts
    path(40.6, 42.4, 1.8, vA - 2 - 0.1);                                   // from the gate, east of the gate road
    path(cR - 2.6, 42.4, vA - 2 - 1.9, vA - 2 - 0.1);                      // along the north edge of lane A
    for (let i = 0; i < 4; i++) ops.paint(RR(cR - 2.6 + 0.2, cR - 0.8, vA - 2 + 0.3 + i * 1.0, vA - 2 + 0.7 + i * 1.0), WHITE, Y.mark); // crossing bars over lane A
    path(cR - 2.6, cR - 0.8, v1, v2);                                      // east path
    path(cL + 0.8, cL + 2.6, v1, v2);                                      // west path
    path(cL + 0.8, cR - 0.8, v1, v1 + 1.8);                                // east-west path behind lane A
    // lawns (4 quadrants) + hedges + trees
    const lawn = (u0, u1, v0, v1) => ops.flat(RR(u0, u1, v0, v1), Y.lawn, LAWN);
    const qv = [[v1 + 1.8, vD - 3], [vD + 3, v2]];
    for (const [qa, qb] of qv) {
      lawn(3, cR - 2.7, qa, qb); lawn(cL + 2.7, -3, qa, qb);
      hedge(3.1, 3.9, qa + 0.5, qb - 0.5); hedge(-3.9, -3.1, qa + 0.5, qb - 0.5);
      for (const sgu of [1, -1]) { tree(sgu * 11, (qa + qb) / 2 - 3, 1 + 0.1 * sgu); tree(sgu * 19, (qa + qb) / 2 + 2.5, 0.9); }
    }
    for (const [bv] of [[(qv[0][0] + qv[0][1]) / 2], [(qv[1][0] + qv[1][1]) / 2]]) { bench(cR - 3.2, bv, -1); bench(cL + 3.2, bv, 1); }
    // hedge along the shed / lane-A north edge and the podium side
    hedge(26.2, 28.2, 5, 13.5); info.lawns = 8;
  }
  return { ops, info, frame: F, towers, block: b };
}
