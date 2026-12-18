// =====================================================================
//  Parametric dwellings: recipes (plans) + assembly for every layoutId that is not
//  one of the two hand-built prototypes.
//    aptHigh    large 3LDK / penthouse with terrace            apartment_high_*  / villa_high_* (single storey)
//    dup        two-storey with an internal stair              *_duplex (apartment mid/high, house mid, villa)
//    houseMid   single-storey detached 3LDK                    house_mid_*
//    houseLow   old wooden house (tatami, tiny kitchen)        house_low_*
//  Variant 'b' is mirrored in x; palette and furniture picks are seeded from the layoutId.
//  Duplex: the stair is a real ramp. The room root is lowered while the player is on the stair
//  (camera position is read in onBeforeRender), colliders are swapped per storey.
// =====================================================================
import * as THREE from 'three';
import { createBuilder, createBackdrop, SKY_DAY, SKY_NIGHT } from './common.js';
import { makeMats, floorKey, frame, FURN, hashStr } from './parts.js';
import { mulberry32 } from '../../core/rng.js';

const win = (a, b, y0 = 0.9, y1 = 2.1) => ({ a, b, y0, y1, glass: true, mullion: b - a > 1.3 });
const fl = (a, b) => ({ a, b, y0: 0, y1: 2.5, glass: true, mullion: true });
const door = (a, b) => ({ a, b, y1: 2.1 });
const front = (a, b) => ({ a, b, y0: 0, y1: 2.15, frame: false, front: true });

// ---------------------------------------------------------------- recipes
function aptHigh({ villa }) {
  const W = 13, D = 9.5, H = 3.0;
  const ext = [
    ['x', 0, -0.11, W + 0.11, 'e', [fl(0.7, 5.6), fl(6.4, 8.6), win(9.6, 12.2, 1.0, 2.3)]],
    ['x', D, -0.11, W + 0.11, 'e', [front(0.7, 1.8), win(3.4, 6.6, 0.6, 2.4), win(8.0, 9.6, 1.0, 2.2), win(11.2, 12.0, 1.4, 2.2)]],
    ['z', 0, 0, D, 'e', [fl(0.8, 4.8), win(6.6, 8.4, 1.2, 2.2)]],
    ['z', W, 0, D, 'e', [win(0.8, 3.0, 1.0, 2.3), win(4.0, 5.0, 1.0, 2.2), win(6.4, 8.6, 0.8, 2.2)]],
  ];
  const int = [
    ['x', 5.6, 0.11, W - 0.11, 'i', [{ a: 0.6, b: 1.5, y1: 2.2 }, { a: 4.4, b: 5.3 }, { a: 8.2, b: 9.1 }, { a: 11.9, b: 12.8 }]],
    ['z', 2.6, 5.66, D - 0.11, 'i', []], ['z', 7.4, 5.66, D - 0.11, 'i', []], ['z', 10.2, 5.66, D - 0.11, 'i', []],
    ['z', 9, 3.66, 5.54, 'i', [{ a: 4.2, b: 5.1 }]], ['x', 3.6, 9.06, 11.4, 'i', []], ['z', 11.4, 3.66, 5.54, 'i', []],
  ];
  const rooms = [
    [0, 0, 6, 5.6, 'living', 'n'], [6, 0, 9, 5.6, 'dining', 's'], [9, 0, 13, 3.6, 'kitchen', 's'], [9, 3.6, 11.4, 5.6, 'study', 'w'],
    [11.4, 3.6, 13, 5.6, 'hall', 's'], [0, 5.6, 2.6, 9.5, 'genkan', 's'], [2.6, 5.6, 7.4, 9.5, 'bed', 'n'],
    [7.4, 5.6, 10.2, 9.5, villa ? 'tatami' : 'bed2', 'n'], [10.2, 5.6, 13, 9.5, 'bath', 'n'],
    [0, -2.6, 9, 0, 'terrace', 's'],
  ];
  // roomier high tier: every plan coordinate along the floor grows by K (heights stay), windows widen with it
  const K = 1.12, sc = (v) => +(v * K).toFixed(3);
  const sops = (ops) => ops.map(o => ({ ...o, a: sc(o.a), b: sc(o.b) }));
  const sExt = ext.map(([ax, f, a0, a1, kd, ops]) => [ax, f ? sc(f) : 0, sc(a0), sc(a1), kd, sops(ops)]);
  const sInt = int.map(([ax, f, a0, a1, kd, ops]) => [ax, sc(f), sc(a0), sc(a1), kd, sops(ops)]);
  const sRooms = rooms.map(([a, b, c, d, ...rest]) => [sc(a), sc(b), sc(c), sc(d), ...rest]);
  const Ws = sc(W), Ds = sc(D), tD = sc(2.6), tW = sc(9);
  const r = { W: Ws, D: Ds, H, frontX: sc(1.25), floors: [{ ext: sExt, int: sInt, rooms: sRooms }], stair: null, terrace: true, terraceD: tD,
    extras(B) { B.box('wall', -0.1, 0, -tD, 0.0, 1.1, 0); B.box('wall', tW, 0, -tD, tW + 0.1, 1.1, 0); } };
  if (villa) { r.garden = { rect: [0, Ds, Ws, Ds + 4.6, 'garden', 's', { pathU: sc(1.25) }], depth: 4.6 }; r.floors[0].rooms.push(r.garden.rect); }
  return r;
}

function dup({ W, D, villa, house }) {
  const H = villa ? 2.9 : 2.7, FH = H + 0.3;
  const a = W - 3.8, g = D - 2.5, sx = W - 1.25, sw = 1.05, bx1 = sx - 0.05, zTop = 3.0, zBot = D - 0.9, c = a - 0.6, bx2 = sx - 0.15;
  const gExt = [
    ['x', 0, -0.11, W + 0.11, 'e', [villa ? fl(0.8, a - 0.8) : win(0.9, a - 1.0, 0.9, 2.3), win(a + 0.8, W - 0.8, 1.0, 2.2)]],
    ['x', D, -0.11, W + 0.11, 'e', [front(0.7, 1.8), win(4.2, 6.0, 1.2, 2.2), ...(villa ? [win(W - 5, W - 3.4, 1.2, 2.2)] : [])]],
    ['z', 0, 0, D, 'e', [villa ? fl(0.8, g - 0.8) : win(1.0, g - 1.0, 0.9, 2.3)]],
    ['z', W, 0, D, 'e', [win(0.8, 2.4, 1.0, 2.2), win(5.0, 6.6, 1.2, 2.2)]],
  ];
  const gInt = [
    ['x', g, 0.11, 2.54, 'i', []],
    ['x', g, 2.66, bx1, 'i', [{ a: a - 1.6, b: a - 0.4 }, { a: (a + bx1) / 2 - 0.45, b: (a + bx1) / 2 + 0.45 }]],
    ['z', a, 0.11, 2.94, 'i', [{ a: 0.5, b: 2.5 }]], ['z', a, 3.06, g - 0.06, 'i', []],
    ['x', zTop, a + 0.06, bx1, 'i', []], ['x', zTop, bx1, W - 0.11, 'i', [], { h: FH }],
    ['z', bx1, 3.06, g - 0.06, 'i', []],
    ['z', 2.6, g + 0.06, D - 0.11, 'i', [{ a: D - 1.7, b: D - 0.8 }]],
  ];
  const gRooms = [
    [0, g, 2.6, D, 'genkan', 's'], [0, 0, a, g, 'living', 'n'], [a, 0, W, 3.0, 'kitchen', 's'], [a, 3.0, bx1, g, 'bath', 's'], [2.6, g, W, D, 'hall', 's'],
  ];
  const uExt = [
    ['x', 0, -0.11, W + 0.11, 'e', [win(1.0, c - 1.0, 0.9, 2.3), win(c + 0.8, W - 1.0, 0.9, 2.3)]],
    ['x', D, -0.11, W + 0.11, 'e', [win(3.0, c - 1.0, 1.0, 2.2), villa ? win(c + 0.6, bx2 - 0.5, 0.9, 2.3) : win(0.6, 1.8, 1.4, 2.2)]],
    ['z', 0, 0, D, 'e', villa ? [win(1.0, 3.0, 0.9, 2.3)] : []],
    ['z', W, 0, D, 'e', [win(0.8, 2.4, 1.0, 2.2), win(4.4, 6.4, 1.0, 2.3)]],
  ];
  const uInt = [
    ['z', c, 0.11, D - 0.11, 'i', [{ a: 1.2, b: 2.1 }, { a: 5.8, b: 6.7 }]],
    ['x', 4.6, 0.11, 2.34, 'i', [{ a: 0.5, b: 1.4 }]], ['x', 4.6, 2.46, c - 0.06, 'i', []], ['z', 2.4, 4.66, D - 0.11, 'i', []],
  ];
  const uRooms = [
    [0, 0, c, 4.6, 'bed', 'e'], [0, 4.6, 2.4, D, 'bath', 'n'], [2.4, 4.6, c, D, 'study', 'e'],
    [c, 3.0, bx2, D, villa ? 'tatami' : 'loft', 'n'], [c, 0, W, 3.0, 'landing', 's'],
  ];
  if (villa) uInt.push(['x', 3.0, c + 0.06, bx2, 'i', [{ a: c + 0.5, b: c + 1.5 }]], ['z', bx2, 3.06, D - 0.11, 'i', []]);
  const r = { W, D, H, FH, frontX: 1.25, stair: { sx, sw, zTop, zBot, N: 16 },
    floors: [{ ext: gExt, int: gInt, rooms: gRooms, extH: FH }, { ext: uExt, int: uInt, rooms: uRooms }], house };
  if (villa) { r.garden = { rect: [0, D, W, D + 4.6, 'garden', 's', { pathU: 1.25 }], depth: 4.6 }; gRooms.push(r.garden.rect); }
  return r;
}

function houseMid() {
  const W = 9.6, D = 8.0, H = 2.6;
  const ext = [
    ['x', 0, -0.11, W + 0.11, 'e', [win(0.8, 4.2, 0.9, 2.3), win(6.0, 8.4, 1.0, 2.2)]],
    ['x', D, -0.11, W + 0.11, 'e', [front(0.6, 1.6), win(2.8, 4.4, 0.9, 2.1), win(5.4, 6.8, 1.0, 2.1), win(8.2, 9.0, 1.4, 2.1)]],
    ['z', 0, 0, D, 'e', [win(1.0, 3.6, 0.9, 2.3)]],
    ['z', W, 0, D, 'e', [win(1.0, 3.2, 1.0, 2.2), win(5.4, 6.6, 1.4, 2.1)]],
  ];
  const int = [
    ['x', 4.8, 0.11, W - 0.11, 'i', [{ a: 0.6, b: 1.6, y1: 2.1 }, { a: 3.9, b: 4.7 }, { a: 5.6, b: 6.5 }, { a: 8.0, b: 8.9 }]],
    ['z', 2.2, 4.86, D - 0.11, 'i', []], ['z', 5.0, 4.86, D - 0.11, 'i', []], ['z', 7.2, 4.86, D - 0.11, 'i', []],
    ['z', 5.0, 0.11, 4.74, 'i', [{ a: 0.4, b: 3.6 }]],
  ];
  const rooms = [
    [0, 0, 5.0, 4.8, 'living', 'n'], [5, 0, 9.6, 2.2, 'kitchen', 's'], [5, 2.2, 9.6, 4.8, 'dining', 'n'],
    [0, 4.8, 2.2, 8, 'genkan', 's'], [2.2, 4.8, 5.0, 8, 'bed', 'n'], [5, 4.8, 7.2, 8, 'bed2', 'n'], [7.2, 4.8, 9.6, 8, 'bath', 'n'],
  ];
  return { W, D, H, frontX: 1.1, floors: [{ ext, int, rooms }], stair: null, house: true };
}

function houseLow() {
  const W = 8.4, D = 7.2, H = 2.35;
  const ext = [
    ['x', 0, -0.1, W + 0.1, 'e', [win(0.6, 2.8, 0.9, 1.9), win(4.4, 7.2, 0.9, 1.9)]],
    ['x', D, -0.1, W + 0.1, 'e', [front(0.5, 1.5), win(3.0, 4.4, 1.2, 1.9), win(6.0, 7.0, 1.4, 1.9)]],
    ['z', 0, 0, D, 'e', [win(1.0, 2.6, 0.9, 1.9)]],
    ['z', W, 0, D, 'e', [win(0.8, 2.4, 0.9, 1.9), win(3.8, 4.8, 1.4, 1.9)]],
  ];
  const int = [
    ['x', 3.4, 0.1, W - 0.1, 'i', [{ a: 0.5, b: 1.5, y1: 2.0 }, { a: 2.8, b: 3.8, y1: 2.0 }]],
    ['z', 3.8, 0.1, 3.34, 'i', [{ a: 0.4, b: 2.4, y1: 2.0 }]],
    ['z', 2.0, 3.46, D - 0.1, 'i', [{ a: 4.4, b: 5.3, y1: 2.0 }]],
    ['z', 5.2, 3.46, D - 0.1, 'i', [{ a: 3.9, b: 4.7, y1: 2.0 }, { a: 6.0, b: 6.8, y1: 2.0 }]], ['x', 5.4, 5.26, W - 0.1, 'i', []],
  ];
  const rooms = [
    [0, 0, 3.8, 3.4, 'tatami', 's'], [3.8, 0, W, 3.4, 'tatami', 's'], [0, 3.4, 2.0, D, 'genkan', 's'], [2.0, 3.4, 5.2, D, 'kitchen', 'n'],
    [5.2, 3.4, W, 5.4, 'bath', 'w'], [5.2, 5.4, W, D, 'toilet', 'w'],
  ];
  return { W, D, H, frontX: 1.0, floors: [{ ext, int, rooms }], stair: null, house: true };
}

// ---------------------------------------------------------------- ceiling fixtures
function fixture(C, rect, type, tier, H, rnd) {
  if (type === 'terrace' || type === 'garden') return;
  const x = (rect[0] + rect[2]) / 2, z = (rect[1] + rect[3]) / 2, area = (rect[2] - rect[0]) * (rect[3] - rect[1]);
  if (tier === 'high') {
    if (type === 'living' || type === 'dining' || type === 'loft') {
      C.cyl('steel', x, H - 0.9, z, 0.012, 0.9, 5); C.cyl('lamp', x, H - 1.0, z, 0.55, 0.06, 20); C.cyl('steel', x, H - 1.04, z, 0.58, 0.03, 20);
      for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; C.sphere('lamp', x + Math.cos(a) * 0.55, H - 1.06, z + Math.sin(a) * 0.55, 0.06); }
    } else { for (const k of area > 14 ? [-1, 1] : [0]) C.cyl('lamp', x + k * 1.2, H - 0.05, z, 0.2, 0.05, 16); }
  } else if (tier === 'mid') {
    C.cyl('lamp', x, H - 0.05, z, 0.22, 0.05, 16);
    if (type === 'dining') { C.cyl('lamp', x, H - 0.85, z, 0.28, 0.1, 14); C.cyl('black', x, H - 0.75, z, 0.01, 0.75, 4); }
  } else { // bare bulb on a cord
    C.cyl('black', x, H - 0.4, z, 0.008, 0.4, 4); C.sphere('lamp', x, H - 0.45, z, 0.07);
  }
  void rnd;
}

// ---------------------------------------------------------------- assembly
export function buildDwelling(layoutId, door0) {
  const m = layoutId.match(/^([a-z]+)_(high|mid|low)_([abc])(_duplex)?$/);
  const [, type, tier, vch, dupS] = m || [, 'apartment', 'mid', 'a', ''];
  const vi = 'abc'.indexOf(vch), isDup = !!dupS, mirror = vch === 'b';
  const rnd = mulberry32(hashStr(layoutId) ^ ((door0 && door0.id) | 0));
  let R;
  if (type === 'villa') R = isDup ? dup({ W: 13, D: 10.2, villa: true }) : aptHigh({ villa: true });
  else if (type === 'house') R = tier === 'low' ? houseLow() : isDup ? dup({ W: 9.2, D: 8.2, house: true }) : houseMid();
  else R = isDup ? dup(tier === 'high' ? { W: 11.2, D: 9.2 } : { W: 10, D: 8.5 }) : aptHigh({});
  const { W, D, H } = R;
  const mats = makeMats(tier, vi);
  const duplex = !!R.stair;
  const FH = R.FH || H;

  const B = createBuilder(mats), BU = duplex ? createBuilder(mats) : null, BC = createBuilder(mats);
  const G = [], U = [], S = [];
  const lightSpots = [[], []];

  R.floors.forEach((fl_, fi) => {
    const b = fi === 0 ? B : BU;
    b.dy = fi === 0 ? 0 : FH; b.useColliders(fi === 0 ? G : U);
    const wallH = fi === 0 ? (fl_.extH || H) : H;
    // floors first (rooms tile the plan)
    for (const rc of fl_.rooms) b.floor(floorKey(rc[4], tier), rc[0], rc[1], rc[2], rc[3], 0.01, rc[4] === 'tatami' ? 1.8 : 2);
    if (fi === 0) b.floor('concrete', -0.2, -0.2, W + 0.2, D + 0.2, -0.01);
    for (const [ax, fx, a0, a1, kind, ops, extra] of [...fl_.ext, ...fl_.int]) {
      const e = kind === 'e';
      b.wall(ax, fx, a0, a1, { t: e ? 0.22 : 0.12, h: extra?.h || (e ? wallH : H), key: 'wall', openings: ops });
      for (const o of ops) if (o.front) { // front door leaf: ajar for villas (entered from the garden), closed otherwise
        if (R.garden) b.box('darkWood', o.a, 0, fx - 1.0, o.a + 0.05, 2.1, fx);
        else b.box('darkWood', o.a, 0, fx - 0.06, o.b, 2.1, fx - 0.02);
        b.box('steel', o.b - 0.15, 0.95, fx - 0.1, o.b - 0.08, 1.05, fx - 0.03);
      }
    }
    // furniture + ceiling fixtures
    for (const rc of fl_.rooms) {
      const [x0, z0, x1, z1, rtype, side, opts] = rc;
      // furniture frame uses its own rng stream per room so edits stay local
      const F = frame(b, [x0, z0, x1, z1], side, rnd, tier, H);
      let kind = rtype;
      if (kind === 'toilet' && tier === 'low' && F.w < 1.0) kind = 'toilet';
      (FURN[kind] || (() => {}))(F, opts || {});
      if (fi === 0 && !duplex) fixture(BC, rc, rtype, tier, H, rnd); else if (fi === 0) fixture(BC, rc, rtype, tier, H, rnd); else fixture(BU, rc, rtype, tier, H, rnd);
      if (rtype !== 'terrace' && rtype !== 'garden' && rtype !== 'genkan' && rtype !== 'hall' && rtype !== 'landing')
        lightSpots[fi].push({ x: (x0 + x1) / 2, z: (z0 + z1) / 2, area: (x1 - x0) * (z1 - z0), type: rtype });
    }
    if (fi === 0 && R.extras) R.extras(b);
  });

  // ceiling / slab + stairs
  B.dy = 0;
  let ceiling;
  if (!duplex) {
    BC.dy = 0; BC.box('ceil', -0.11, H, -0.11, W + 0.11, H + 0.1, D + 0.11); BC.floor('ceil', -0.11, -0.11, W + 0.11, D + 0.11, H, 2, true);
  } else {
    const { sx, sw, zTop, zBot, N } = R.stair, rise = FH, L = zBot - zTop, tr = L / N;
    B.useColliders(G);
    for (let i = 0; i < N; i++) B.box('wood', sx, 0, zBot - (i + 1) * tr, sx + sw, (i + 1) * rise / N, zBot - i * tr);
    const ang = Math.atan2(rise, L), len = Math.hypot(rise, L);
    for (const x of [sx - 0.04, sx + sw + 0.04]) {
      const rg = new THREE.BoxGeometry(0.05, 0.05, len).rotateX(ang).translate(x, rise / 2 + 0.95, (zTop + zBot) / 2);
      B.add('steel', rg);
      for (let i = 1; i < N; i += 3) B.box('steel', x - 0.015, (i + 1) * rise / N, zBot - (i + 0.5) * tr - 0.015, x + 0.015, (i + 1) * rise / N + 0.95, zBot - (i + 0.5) * tr + 0.015);
    }
    S.push({ minX: sx - 0.08, maxX: sx - 0.0, minZ: zTop, maxZ: zBot }, { minX: sx + sw, maxX: sx + sw + 0.08, minZ: zTop, maxZ: zBot });
    // slab with the stair well cut out (belongs to the upper storey group so the doll-house view can hide it)
    BU.dy = FH; BU.useColliders(U);
    const hx0 = sx - 0.08, hx1 = sx + sw + 0.08;
    BU.box('ceil', -0.11, -0.3, -0.11, hx0, 0, D + 0.11); BU.box('ceil', hx1, -0.3, -0.11, W + 0.11, 0, D + 0.11);
    BU.box('ceil', hx0, -0.3, -0.11, hx1, 0, zTop); BU.box('ceil', hx0, -0.3, zBot, hx1, 0, D + 0.11);
    BU.box('ceil', -0.11, H, -0.11, W + 0.11, H + 0.1, D + 0.11); BU.floor('ceil', -0.11, -0.11, W + 0.11, D + 0.11, H, 2, true);
    for (const x of [hx0 + 0.02, hx1 - 0.02]) { BU.box('steel', x - 0.02, 0.92, zTop, x + 0.02, 0.96, zBot); for (let z = zTop; z <= zBot; z += 0.75) BU.box('steel', x - 0.015, 0, z - 0.015, x + 0.015, 0.95, z + 0.015); }
    BU.box('steel', hx0, 0.92, zBot, hx1, 0.96, zBot + 0.04);
    U.push({ minX: hx0, maxX: hx1, minZ: zBot, maxZ: zBot + 0.06 });
    BC.dy = 0;
  }
  if (R.garden) { // big lawn around the villa
    const lg = new THREE.PlaneGeometry(90, 90).rotateX(-Math.PI / 2).translate(W / 2, -0.03, D / 2 + 6);
    const uv = lg.attributes.uv, ps = lg.attributes.position;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, ps.getX(i) / 2, ps.getZ(i) / 2);
    B.add('grass', lg);
  }
  const gB = B.finish(), uB = duplex ? BU.finish() : null, cB = BC.finish();
  const inner = new THREE.Group();            // lowered while climbing
  const outer = new THREE.Group(); outer.add(inner);
  inner.add(gB.root); if (uB) inner.add(uB.root);
  ceiling = cB.root; ceiling.name = 'ceiling'; inner.add(ceiling);
  let drawCalls = Object.keys(gB.meshes).length + Object.keys(cB.meshes).length + 2 + (uB ? Object.keys(uB.meshes).length : 0);

  // ---- lights + backdrop ----
  const hemi = new THREE.HemisphereLight(tier === 'low' ? 0xe8e0c8 : 0xfff4e0, 0x806a50, 0.5);
  const nl = tier === 'high' ? 3 : tier === 'mid' ? 2 : 1;
  const lights = [];
  lightSpots.forEach((spots, fi) => {
    if (fi && !duplex) return;
    spots.sort((p, q) => q.area - p.area);
    const n = tier === 'low' && !fi ? 2 : nl;
    for (const sp of spots.slice(0, n)) {
      const l = new THREE.PointLight(tier === 'low' ? 0xe6e0b8 : 0xffd9a8, 0, tier === 'high' ? 11 : 9, 1.6);
      l.position.set(sp.x, (fi ? FH : 0) + H - 0.5, sp.z); l.userData.base = tier === 'high' ? 2.8 : tier === 'mid' ? 2.4 : 1.4; lights.push(l);
    }
  });
  const backdrop = createBackdrop(40, 46, 11 + vi);
  backdrop.group.position.set(W / 2 - 4.5, 0, D / 2 - 4);
  inner.add(hemi, ...lights, backdrop.group);
  drawCalls += 0;

  // ---- mirroring (variant b) ----
  const mx = (x) => (mirror ? W - x : x);
  const mc = (c) => (mirror ? { minX: W - c.maxX, maxX: W - c.minX, minZ: c.minZ, maxZ: c.maxZ } : c);
  if (mirror) { outer.scale.x = -1; outer.position.x = W; }
  const G2 = G.map(mc), U2 = U.map(mc), S2 = S.map(mc);
  const colliders = [...G2, ...S2];
  const gardenD = R.garden ? R.garden.depth : 0;
  const bx = { minX: -0.3, maxX: W + 0.3 };
  const bounds = { minX: mirror ? W - bx.maxX : bx.minX, maxX: mirror ? W - bx.minX : bx.maxX, minZ: R.terrace ? -R.terraceD + 0.15 : -0.3, maxZ: D + (gardenD ? gardenD - 0.25 : 0.1) };
  const fxw = mx(R.frontX);
  const spawn = gardenD ? { x: fxw, z: D + gardenD - 0.9, yaw: 0 } : { x: fxw, z: D - 1.1, yaw: 0 };
  const exit = gardenD ? { x: fxw, z: D + gardenD - 0.35, r: 1.2 } : { x: fxw, z: D - 0.5, r: 1.1 };

  // ---- stair / storey state ----
  let floor = 0, off = 0, camValid = false, lastT = -9;
  const camPos = new THREE.Vector3();
  const hook = (r, s, cam) => { camPos.copy(cam.position); camValid = true; };
  for (const mesh of Object.values(gB.meshes)) mesh.onBeforeRender = hook;
  const setFloor = (f) => {
    if (f === floor) return; floor = f;
    colliders.length = 0; colliders.push(...(f ? U2 : G2), ...S2);
  };

  let night = 0, flick = 1, nextDip = 2, dipT = 0;
  const lo = tier === 'low';
  const apply = () => {
    hemi.intensity = (lo ? 0.34 : 1.0) - (lo ? 0.24 : 0.85) * night;
    lights.forEach((l, i) => { l.intensity = l.userData.base * (lo ? 0.3 + 0.7 * night : 0.25 + 0.75 * night) * (lo && i === 0 ? flick : 1); });
    const k = lo ? 0.7 : 1;
    mats.lamp.color.setRGB((1.4 + 0.5 * night) * k, (1.25 + 0.35 * night) * k, (0.95 + 0.2 * night) * k).multiplyScalar(lo && flick < 0.6 ? 0.5 : 1);
    mats.screen.color.setRGB(0.18 + 0.4 * night, 0.3 + 0.55 * night, 0.5 + 0.9 * night);
    backdrop.setNight(night);
  };

  const decor = { W, D, H, tier, bounds: { minX: -0.3, maxX: W + 0.3, minZ: R.terrace ? -R.terraceD + 0.15 : -0.3, maxZ: D + (gardenD ? gardenD - 0.25 : 0.1) },
    interactables: [],
    storeys: R.floors.map((f, fi) => ({ colliders: [...(fi ? U : G), ...S], windows: (fi ? BU : B).windows, parent: fi ? uB.root : gB.root,
      dy: fi ? FH : 0, rooms: f.rooms })) };
  const api = {
    decor, id: 'dwelling', layoutId, root: outer, ceiling, tier, drawCalls, duplex,
    colliders, bounds, spawn, exit, bgDay: SKY_DAY, bgNight: SKY_NIGHT,
    dollhouse: { x: mx(W / 2), z: D / 2 - 0.5, size: Math.max(W, D) * 1.3 },
    setNight(f) { night = f; apply(); },
    update(dt, t) {
      if (lo) {
        nextDip -= dt;
        if (nextDip <= 0) { dipT = 0.12 + Math.random() * 0.25; nextDip = 1.5 + Math.random() * 4; }
        if (dipT > 0) { dipT -= dt; flick = Math.random() < 0.5 ? 0.25 : 0.9; } else flick = 0.94 + 0.06 * Math.sin(t * 90);
        apply();
      }
      if (!duplex) return;
      if (t - lastT > 0.3) { floor = 1; setFloor(0); off = 0; inner.position.y = 0; camValid = false; }  // (re-)entered
      lastT = t;
      if (!camValid) return;
      const { sx, sw, zTop, zBot, N } = R.stair, L = zBot - zTop;
      const doll = camPos.y > 3.5;
      uB.root.visible = !doll;
      let target;
      if (doll) target = 0;
      else {
        const xl = mx(camPos.x), z = camPos.z;
        if (xl > sx - 0.1 && xl < sx + sw + 0.1 && z < zBot + 0.02 && z > zTop - 0.1) {
          const tt = Math.min(1, Math.max(0, (zBot - z) / L));
          target = (Math.min(N - 1, Math.floor(tt * N)) + 1) * FH / N;
          if (tt > 0.86) setFloor(1); else if (tt < 0.14) setFloor(0);
        } else target = floor * FH;
      }
      off += (target - off) * (1 - Math.exp(-14 * dt));
      inner.position.y = -off;
    },
    dispose() {
      outer.traverse(o => { if (o.isMesh) o.geometry.dispose(); });
      backdrop.geos.forEach(g => g.dispose()); backdrop.mats.forEach(mm => mm.dispose());
      for (const mm of Object.values(mats)) { mm.map?.dispose(); mm.dispose(); }
    },
  };
  api.setNight(0);
  return api;
}
export default { id: 'dwelling', build: buildDwelling };
export const build = buildDwelling;
