// Sample: one commercial block beside a station: awnings + dining strip on the shop side, zebra crossing from the entrance plaza,
// painted kerb bays + one taxi bay, bus lay-by with shelter / bench / timetable. Pure planning (world-space Ops).
import { Ops, makeFrame, Y, inter } from './kit.js';
import { roadClass } from './compound.js';
import { hollowShopLots } from '../../hollow/lots.js';
import { getRegion } from '../../core/region.js';

/** direction (+1 / -1) in which the kerb lane in front of a block side flows along the frame's u axis, from the driving side */
export function kerbFlowU(side) {
  const n = { south: [0, 1], north: [0, -1], west: [-1, 0], east: [1, 0] }[side];          // outward normal (towards the road)
  const sgn = getRegion().drivingSide === 'left' ? -1 : 1;                                   // right-hand: the kerb is on the driver's right
  const tx = sgn * n[1], tz = -sgn * n[0];                                                   // travel dir T with right-of-T = n
  return (side === 'south' || side === 'north') ? Math.sign(tx) : Math.sign(tz);             // u runs +x (south/north) or +z (west/east)
}

// walk-in lanes: every hollow shop door keeps a SHOP_LANE_W clear strip (door centre +- W/2) from the facade out over the sidewalk
export const SHOP_LANE_W = 3.0, SHOP_LANE_D = 8.0;
const OUT = { south: [0, 1], north: [0, -1], east: [1, 0], west: [-1, 0] };

/** world rects (x0,x1,z0,z1) of the walk-in lanes in front of the hollow shop doors of the given block (door x/z = facade centre, set by buildings.js) */
export function shopLanes(plan, blockId) {
  const out = [], W = SHOP_LANE_W / 2;
  for (const [lotId, doors] of hollowShopLots(plan)) {
    if (plan.lots[lotId].blockId !== blockId) continue;
    for (const d of doors) {
      const o = OUT[d.facing] || OUT.south, ns = o[0] === 0;
      const ex = d.x + o[0] * SHOP_LANE_D, ez = d.z + o[1] * SHOP_LANE_D;
      out.push(ns ? { x0: d.x - W, x1: d.x + W, z0: Math.min(d.z, ez), z1: Math.max(d.z, ez) } : { x0: Math.min(d.x, ex), x1: Math.max(d.x, ex), z0: d.z - W, z1: d.z + W });
    }
  }
  return out;
}

/** commercial block with stationDir + shop frontage whose road has the widest sidewalk, nearest to an interchange / metro station */
export function pickShopBlock(plan) {
  const st = plan.transit.stations;
  const cand = plan.blocks.filter(b => b.zone === 'commercial' && b.stationDir).map(b => {
    const rc = plan.ROAD_TYPES[roadClass(plan, b, b.stationDir)];
    const fr = b.lots.map(i => plan.lots[i]).filter(l => l.frontage === b.stationDir && l.use === 'commercial').length;
    const s = st.reduce((a, q) => Math.hypot(q.x - b.cx, q.z - b.cz) < Math.hypot(a.x - b.cx, a.z - b.cz) ? q : a);
    const entr = (s.entrances || []).some(e => e.x >= b.minX - 1 && e.x <= b.maxX + 1 && e.z >= b.minZ - 1 && e.z <= b.maxZ + 1);
    return { b, s, score: rc.sidewalk * 100 + fr * 20 + (entr ? 200 : 0) + (s.mode === 'interchange' ? 30 : 0) - Math.hypot(s.x - b.cx, s.z - b.cz) * 0.2 };
  }).sort((a, b) => b.score - a.score);
  return cand[0];
}

export function planShops(plan, pick, occ = () => false) {
  const ops = new Ops(), { b, s } = pick, side = b.stationDir;
  const F = makeFrame(b, side), R = F.rect;
  const rt = plan.ROAD_TYPES[roadClass(plan, b, side)], sw = rt.sidewalk, cw = rt.carriageway;
  const flow = kerbFlowU(side);                                        // traffic on the near kerb lane moves towards +u (flow = 1) or -u
  const info = { block: b.id, side, station: s.id, sidewalk: sw, carriageway: cw, flowU: flow };
  const WHITE = 0xf2f2ee, YEL = 0xe6c200;
  const ents = (s.entrances || []).filter(e => e.x >= b.minX - 1 && e.x <= b.maxX + 1 && e.z >= b.minZ - 1 && e.z <= b.maxZ + 1).map(e => F.toL(e.x, e.z)[0]);
  const eMin = ents.length ? Math.min(...ents) : -F.W / 2 + 6, eMax = ents.length ? Math.max(...ents) : eMin + 7;
  const uStart = -F.W / 2;
  const P = (u, v, y) => { const [x, z] = F.toW(u, v); return [x, y, z]; };
  const kerb = -sw, far = -sw - cw;                                   // v of the near / far carriageway edge
  const hw = (u, v, w, d) => R(u - w / 2, u + w / 2, v - d / 2, v + d / 2);
  // street furniture must stay out of the walk-in lanes (taxi pole, shelter, timetable, dining strips): lanes of every hollow shop door of this block
  const lanes = shopLanes(plan, b.id);
  const hit = (r) => lanes.some(l => inter(l, r));
  const blocked = (r, pad) => hit(r) || occ({ x0: r.x0 - pad, x1: r.x1 + pad, z0: r.z0 - pad, z1: r.z1 + pad });

  // ---- entrance plaza + zebra link to the opposite sidewalk ----
  const zu0 = eMax + 4.5, zu1 = zu0 + 4;
  ops.flat(R(eMin - 3.5, zu1 + 1.2, -sw, 0), 0.19, 0xddd7c9);                              // plaza paving (lighter tiles)
  ops.flat(R(zu0 - 0.2, zu1 + 0.2, -sw, -sw + 0.6), 0.2, 0xe2c23a);                      // tactile strip, near kerb
  for (let k = 0; k < Math.floor(cw - 1); k++) ops.road(R(zu0, zu1, kerb - 0.4 - k, kerb - 0.9 - k), WHITE);   // zebra bars (paint)
  ops.flat(R(zu0 - 1.2, zu1 + 1.2, far - sw, far), 0.19, 0xddd7c9);                       // landing on the opposite sidewalk
  ops.flat(R(zu0 - 0.2, zu1 + 0.2, far - 0.6, far), 0.2, 0xe2c23a);
  info.zebra = { u: [zu0, zu1], entrances: ents };

  // ---- taxi stand (one painted bay) in front of the entrances ----
  const tu0 = eMin - 1.5, tu1 = tu0 + 9, tv = kerb - 2.5;
  ops.road(R(tu0, tu1, tv, tv + 0.14), YEL); ops.road(R(tu0, tu0 + 0.14, tv, kerb), YEL); ops.road(R(tu1 - 0.14, tu1, tv, kerb), YEL);
  ops.road(R(tu0 + 2.5, tu1 - 2.5, tv + 1.1, tv + 1.3), YEL);
  { // taxi sign pole on the sidewalk edge
    for (const du of [4.5, 3, 6, 1.5, 7.5]) {
      const u = tu0 + du, x = P(u, kerb + 0.5, 0), r = hw(u, kerb + 0.5, 0.9, 0.5);
      if (blocked(r, 0.3)) continue;
      ops.cyl(x[0], x[2], 0.05, 0.19, 2.5, 0x40454a, 5, true);
      ops.box(hw(u, kerb + 0.5, 0.06, 0.8), 2.0, 0.55, 0xf2c200); ops.box(hw(u, kerb + 0.5, 0.07, 0.5), 2.1, 0.35, 0x23303a);
      info.taxiSign = u; break;
    }
  }
  info.taxi = [tu0, tu1];

  // ---- bus lay-by (painted recess in the kerb lane) + shelter, bench, timetable ----
  const bu0 = zu1 + 6, bu1 = bu0 + 17, bv = kerb - 3.2;
  ops.road(R(bu0, bu1, bv, bv + 0.15), YEL); ops.road(R(bu0, bu0 + 0.15, bv, kerb), YEL); ops.road(R(bu1 - 0.15, bu1, bv, kerb), YEL);
  for (let i = 0; i < 4; i++) ops.road(R(bu0 + 2 + i * 3.8, bu0 + 2.6 + i * 3.8, bv + 0.8, bv + 1.4), WHITE);     // "BUS" block marks
  info.layby = [bu0, bu1];
  const shW = 4.4, shD = 1.4, sv0 = -2.2;
  let shU = null;
  for (const du of [8.5, 7, 10, 5.5, 11.5, 4]) {
    const u = bu0 + du, r = R(u - shW / 2, u + shW / 2, sv0, sv0 + shD);
    if (!blocked(r, 0.4)) { shU = u; break; }
  }
  if (shU != null) {
    const u = shU;
    for (const du of [-shW / 2 + 0.05, shW / 2 - 0.15]) for (const dv of [sv0, sv0 + shD - 0.1]) ops.box(R(u + du, u + du + 0.1, dv, dv + 0.1), 0.18, 2.4, 0x5a6168);
    ops.box(R(u - shW / 2 - 0.15, u + shW / 2 + 0.15, sv0 - 0.15, sv0 + shD + 0.1), 2.55, 0.14, 0x3f5f78);              // roof
    ops.box(R(u - shW / 2 + 0.1, u + shW / 2 - 0.1, sv0 + shD - 0.08, sv0 + shD - 0.04), 0.7, 1.7, 0xa9cfe0);          // glazed back
    ops.box(R(u - 1.3, u + 1.3, sv0 + shD - 0.6, sv0 + shD - 0.15), 0.45, 0.07, 0x8b5a2b);                             // bench seat
    ops.box(R(u - 1.2, u - 1.1, sv0 + shD - 0.55, sv0 + shD - 0.2), 0.18, 0.28, 0x4a4a4a); ops.box(R(u + 1.1, u + 1.2, sv0 + shD - 0.55, sv0 + shD - 0.2), 0.18, 0.28, 0x4a4a4a);
    ops.box(R(u - 1.3, u + 1.3, sv0 + shD - 0.22, sv0 + shD - 0.15), 0.52, 0.4, 0x6e4724);                             // bench back
    ops.box(R(u - shW / 2, u + shW / 2, sv0, sv0 + shD), 0.18, 2.4, null, true);
    for (const du of [-flow * 3.1, flow * 3.1, -flow * 3.6, flow * 3.6]) {                                                  // bus-stop sign post: upstream end of the shelter (where the bus pulls up)
      const uu = u + du, r = hw(uu, sv0 + 0.5, 0.6, 0.6);
      if (blocked(r, 0.3)) continue;
      const q = P(uu, sv0 + 0.5, 0);
      ops.cyl(q[0], q[2], 0.05, 0.19, 2.4, 0x40454a, 5, true);
      ops.box(hw(uu, sv0 + 0.5, 0.06, 0.62), 1.45, 0.85, WHITE); ops.box(hw(uu, sv0 + 0.5, 0.07, 0.62), 2.3, 0.28, 0x1f5aa6);
      for (let r2 = 0; r2 < 4; r2++) ops.box(hw(uu, sv0 + 0.5, 0.08, 0.5), 1.55 + r2 * 0.18, 0.06, 0x6b7076);
      info.timetable = uu; break;
    }
    info.shelter = { u, v: [sv0, sv0 + shD] };
  }

  // ---- painted parking bays along the kerb (no cars) ----
  {
    const len = 5.6, bayD = 2.3; let n = 0;
    const u0 = bu1 + 4;
    for (let u = u0; u + len <= F.W / 2 - 3; u += len, n++) {
      ops.road(R(u, u + len, kerb - bayD, kerb - bayD + 0.12), WHITE); ops.road(R(u, u + 0.12, kerb - bayD, kerb), WHITE);
      if (u + 2 * len > F.W / 2 - 3) ops.road(R(u + len - 0.12, u + len, kerb - bayD, kerb), WHITE);
    }
    info.bays = n;
  }

  // ---- shop frontage: striped awnings + dining strip (tables, chairs, planters) ----
  {
    const cs = [0xc33a2d, 0x23508c, 0x2d7a4f, 0xd9a22b], centers = [];
    const au = Math.max(bu1 + 5, 4);
    for (let c = au + 3; c + 3 < F.W / 2 - 1 && centers.length < 5; c += 13.5) centers.push(c);
    centers.forEach((c, i) => {
      const col = cs[i % 4], u0 = c - 2.9, n = 8, sw1 = 5.8 / n;
      for (let k = 0; k < n; k++) {
        const a = u0 + k * sw1, bb = a + sw1, cc = k % 2 ? 0xf3efe4 : col;
        ops.quad([P(a, 1.2, 3.4), P(bb, 1.2, 3.4), P(bb, -1.1, 2.75), P(a, -1.1, 2.75)], cc);
        ops.box(R(a, bb, -1.12, -1.0), 2.5, 0.27, cc);
      }
      // dining strip: two tables, four chairs, planter screen on the walkway side
      const row = [];
      for (const du of [-1.5, 1.5]) {
        const u = c + du, foot = R(u - 1.1, u + 1.1, -1.25, -0.2);
        if (blocked(foot, 0.15)) continue;
        const t = P(u, -0.72, 0);
        ops.cyl(t[0], t[2], 0.04, 0.19, 0.55, 0x4a4f55, 5); ops.cyl(t[0], t[2], 0.36, 0.74, 0.05, 0xf2efe6, 8);
        for (const dc of [-0.72, 0.72]) {
          ops.box(R(u + dc - 0.21, u + dc + 0.21, -0.93, -0.51), 0.19, 0.28, col);
          ops.box(R(u + dc + (dc > 0 ? 0.17 : -0.21), u + dc + (dc > 0 ? 0.21 : -0.17), -0.93, -0.51), 0.19 + 0.28, 0.36, col);
        }
        ops.box(foot, 0.19, 0.9, null, true); row.push(u);
      }
      if (row.length) {
        const a = Math.min(...row) - 1.1, bb = Math.max(...row) + 1.1;
        const pl = R(a, bb, -1.55, -1.25);
        if (!hit(pl)) { ops.box(pl, 0.19, 0.42, 0x4f7a3f, true); ops.box(pl, 0.61, 0.12, 0x3f6a34); }
      }
    });
    info.awnings = centers.length;
  }
  return { ops, info, frame: F, block: b, station: s };
}
