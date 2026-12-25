// Multi-storey car parks one can really use: every level is reached by a two-way ramp and by a stair, cars stand on every level.
// One building = one merged mesh (own material) + box colliders + slopes in decks.js. Called by facilities.js for `parking_garage`.
//
// Building frame (u, v): u runs along the longer side, v = -V/2 is the ramp side. Ramps lie above each other and all climb towards +u:
//
//   v-   |  end A   |======= ramp up =======>|  end B   |
//        |          |  bays | aisle | bays (| aisle | bays)     drive back along the aisle to end A for the next ramp
//   v+   |          |[stair] bays                       |
//
// The gate is in end A: in the short side (u-) or, when the long side faces the street, in the v+ side.
import * as THREE from 'three';
import { S, cjkFont } from '../core/i18n.js';
import { getDecks } from './decks.js';

export const LEVEL_H = 4.2, MAX_H = 3.7, MAX_L = 9;            // floor to floor (3.9 m clear); largest vehicle let in: medium lorries yes, buses no
const Y0 = 0.2, SLAB = 0.3, WALL = 0.3, BAY = 2.5, ROW = 5, STAIR = 7.5, SDEEP = 3.65;
const TURN = { south: 0, east: Math.PI / 2, north: Math.PI, west: -Math.PI / 2 }, NEXT = ['south', 'east', 'north', 'west'];
const THEME = [[0x2f9e8f, 0x9fd8cf], [0xe08a2c, 0xf3cf9c], [0x3f78c4, 0xb3cdee], [0xc9503f, 0xefb9ae], [0x6aa23c, 0xcfe3b4]];   // fins, bay floor

// ---- texture atlas: 8 x 4 cells of 128 px, plain white in the last one
const CELL = { white: 31, arrow: 8, ev: 9, walk: 10, limit: 11, level: (i) => i, name: [16, 5], gate: [24, 3], stair: [21, 2], down: 12 };
let shared = null;
function material() {
  if (shared) return shared;
  const c = document.createElement('canvas'); c.width = 1024; c.height = 512; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 1024, 512);
  const cell = (i, n, bg, draw) => { const x = i % 8 * 128, y = (i >> 3) * 128; g.save(); g.beginPath(); g.rect(x, y, n * 128, 128); g.clip(); g.fillStyle = bg; g.fillRect(x, y, n * 128, 128); g.translate(x + n * 64, y + 64); draw(n * 128); g.restore(); };
  g.textAlign = 'center'; g.textBaseline = 'middle';
  const text = (t, size, col, y = 0, w = 1e3) => { g.fillStyle = col; g.font = `bold ${size}px ${cjkFont()}`; g.fillText(t, 0, y, w); };
  for (let i = 0; i < 8; i++) cell(i, 1, '#20344c', () => text(i + 1 + 'F', 74, '#fff', 4));
  const arrow = () => { g.fillStyle = '#fff'; g.beginPath(); for (const [x, y] of [[0, -56], [30, -14], [11, -14], [11, 56], [-11, 56], [-11, -14], [-30, -14]]) g.lineTo(x, y); g.fill(); };
  cell(CELL.arrow, 1, '#4b4e52', arrow);
  cell(CELL.ev, 1, '#1d8a5c', () => text('EV', 72, '#fff', 4));
  cell(CELL.walk, 1, '#1f5fae', () => { g.fillStyle = '#fff'; g.beginPath(); g.arc(2, -42, 11, 0, 7); g.fill(); g.lineWidth = 13; g.lineCap = 'round'; g.strokeStyle = '#fff'; g.beginPath(); g.moveTo(2, -20); g.lineTo(-2, 12); g.lineTo(-20, 48); g.moveTo(-2, 12); g.lineTo(20, 46); g.moveTo(-26, 6); g.lineTo(0, -18); g.lineTo(24, 4); g.stroke(); });
  cell(CELL.limit, 1, '#fff', () => { g.lineWidth = 13; g.strokeStyle = '#d02020'; g.beginPath(); g.arc(0, 0, 54, 0, 7); g.stroke(); text(MAX_H + 'm', 38, '#111', 3); });
  cell(CELL.name[0], CELL.name[1], '#16457f', (w) => { g.fillStyle = '#fff'; g.fillRect(-w / 2 + 18, -46, 92, 92); g.save(); g.translate(-w / 2 + 64, 4); text('P', 84, '#16457f'); g.restore(); g.translate(56, 4); text(S('立体停车楼', 'Car Park', '立体駐車場'), 80, '#fff', 0, w - 150); });
  cell(CELL.gate[0], CELL.gate[1], '#1f5fae', (w) => text(S('车辆出入口', 'Entrance / Exit', '車両出入口'), 62, '#fff', 4, w - 24));
  cell(CELL.stair[0], CELL.stair[1], '#1c7a4a', (w) => text(S('楼梯', 'Stairs', '階段'), 66, '#fff', 4, w - 24));
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  const uLit = { value: 0.1 }, mat = new THREE.MeshStandardMaterial({ map, vertexColors: true, roughness: 0.85, metalness: 0 });
  // `lit`: share of its own colour a surface gives back under the building's lamps (deep floors get hardly any sky light); > 1 = the lamps and signs themselves
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uLit = uLit;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float lit;\nvarying float vLit;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvLit = lit;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uLit;\nvarying float vLit;').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vLit * uLit;');
  };
  mat.customProgramCacheKey = () => 'carPark';
  return (shared = { mat, setNight: (f) => { uLit.value = 0.34 + 0.12 * f; } });
}

/** one lot -> plan of the building in its (u, v) frame, or null when the lot is too small */
export function carParkLayout(ctx, lot, frontage, floors) {
  const long = Math.max(lot.w, lot.d), short = Math.min(lot.w, lot.d), m = short > 34 ? 3 : short > 22 ? 1.3 : 0.8, U = long - 2 * Math.max(m, 1.3), V = short - 2 * m;
  if (U < 38 || V < 15) return null;
  const alongX = lot.w >= lot.d, r = Math.min(27, U - 0.6 - 16.8) / 2, R = V > 20 ? 6 : 4.7;
  // rows of bays: [v of the back wall / line, direction the bay opens to]; aisles: [centre, width]
  const a0 = -V / 2 + WALL + R + 0.1, a1 = V / 2 - WALL, A = a1 - a0, rows = [], aisles = []; let v = a0;
  const row = (dir) => { rows.push([dir > 0 ? v : v + ROW, dir]); v += ROW; }, aisle = (w) => { aisles.push([v + w / 2, w]); v += w; };
  if (A >= 32) { const w = (A - 20) / 2; row(1); aisle(w); row(-1); row(1); aisle(w); row(-1); }
  else if (A >= 27) { const w = (A - 15) / 2; row(1); aisle(w); row(-1); aisle(w); row(-1); }
  else if (A >= 15.8) { row(1); aisle(A - 10); row(-1); }
  else { v += 2.3; aisle(A - ROW - 2.3); row(-1); }
  // gate: the first side of the lot that meets a road close by, starting with the frontage
  const k0 = NEXT.indexOf(frontage) < 0 ? 0 : NEXT.indexOf(frontage);
  let best = null;
  for (const k of [0, 1, 3, 2]) for (const mir of [1, -1]) for (const [narrow, shift] of [[0, 0], [1.4, 0.7], [1.4, -0.7], [2.6, 1.3], [2.6, -1.3], [2.6, 2.2], [2.6, -2.2], ['row', 0], ['row', 1], ['row', 2], ['row', 3], ['row', 4]]) {      // 'row': through the outer row of bays, next to the stair
    const face = NEXT[(k0 + k) % 4], fx = face === 'east' ? 1 : face === 'west' ? -1 : 0, fz = face === 'south' ? 1 : face === 'north' ? -1 : 0, side = (fz !== 0) === alongX;
    // axes of u and v in the world: side = the gate is in the long side (+v faces the street), else in the short side (-u faces it)
    const F = side ? { ux: fz * mir, uz: fx * mir, vx: fx, vz: fz } : { ux: -fx, uz: -fz, vx: fz * mir, vz: fx * mir };
    const row = narrow === 'row'; if (row && !side) continue;
    const gu = row ? -r + STAIR + BAY * (1.5 + shift) : side ? -(r + U / 2) / 2 - 0.1 + shift : -U / 2, gv = side ? V / 2 : aisles[aisles.length - 1][0] + shift, gw = row ? 6.4 : (side ? Math.min(7, U / 2 - r - 0.9) : Math.min(7, aisles[aisles.length - 1][1])) - narrow;
    if (side && !row && (gu - gw / 2 < -U / 2 + 0.4 || gu + gw / 2 > -r - 0.1)) continue;
    const x = lot.x + F.ux * gu + F.vx * gv, z = lot.z + F.uz * gu + F.vz * gv;
    let reach = 15;      // to the kerb; the nearest point counts where the road runs at an angle
    for (const o of [-gw / 2 - 0.3, 0, gw / 2 + 0.3]) { let d = 0; while (d < 15 && !ctx.roadQuery.onCarriageway(x + fx * d - fz * o, z + fz * d + fx * o, 0)) d += 0.25; reach = Math.min(reach, d); }
    if (reach >= 15 || (best && best.k !== k)) continue;
    // trees, stations and shelters in front count against a place
    let bad = row ? 1 + shift * 0.1 : narrow * 0.1; const q = gateRect({ gw, x, z, fx, fz, reach }, 0);
    for (const b of ctx.colliders || []) if (b.y0 < 4 && b.y1 > 0.5 && b.maxX > q.minX && b.minX < q.maxX && b.maxZ > q.minZ && b.minZ < q.maxZ) bad += 4;      // viaduct columns
    for (const s of ctx.plan.transit?.stations || []) for (const e of s.entrances || []) if (Math.hypot(e.x - x, e.z - z) < 9) bad += 5;
    for (const s of ctx.buildingRegistry || []) for (const b of s.boxes) if (b.y0 < 4 && b.y1 > 0.5 && b.maxX > x - 4 && b.minX < x + 4 && b.maxZ > z - 4 && b.minZ < z + 4 && s.lotId !== lot.id) bad += 3;
    if (!best || bad < best.bad) best = { k, bad, F, side, gu, gv, gw, x, z, fx, fz, reach, mir };
  }
  if (!best) return null;
  return { lot, U, V, r, R, rows, aisles, n: floors, ...best };
}

/** gate corridor from the kerb to the middle of end A: other driveways, trees and street furniture stay out of it */
export function gateRect(L, inside = 6) {
  const h = L.gw / 2 + 0.6, x1 = L.x + L.fx * (L.reach + 0.5), z1 = L.z + L.fz * (L.reach + 0.5), x0 = L.x - L.fx * inside, z0 = L.z - L.fz * inside, ex = Math.abs(L.fz) * h, ez = Math.abs(L.fx) * h;
  return { minX: Math.min(x0, x1) - ex, maxX: Math.max(x0, x1) + ex, minZ: Math.min(z0, z1) - ez, maxZ: Math.max(z0, z1) + ez };
}

export function buildCarPark(ctx, L, { rng, parked, index = 0 }) {
  const { U, V, r, R, F, lot, n } = L, H = LEVEL_H, top = Y0 + n * H, [FIN, FLOOR] = THEME[index % THEME.length];
  const pos = [], nor = [], colr = [], uvs = [], lit = [], idx = [], boxes = [], slopes = [], C = new Map();
  const rgb = (h) => { let c = C.get(h); if (!c) { const q = new THREE.Color(h); C.set(h, c = [q.r, q.g, q.b]); } return c; };
  const W = (u, v) => [lot.x + F.ux * u + F.vx * v, lot.z + F.uz * u + F.vz * v];
  const uvOf = (c, w = 1) => { const x = c % 8 / 8, y = 1 - (c >> 3) / 4, e = 0.002; return [x + e, x + w / 8 - e, y - 0.25 + e, y - e]; }, WHITE = (() => { const q = uvOf(CELL.white); return [(q[0] + q[1]) / 2, (q[2] + q[3]) / 2]; })();
  /** p: four corners [u, y, v]; o: outward direction [u, y, v]; tex: [u, v] of each corner */
  function quad(p, o, hex, glow, tex) {
    const b = pos.length / 3, w = p.map(([u, y, v]) => { const q = W(u, v); return [q[0], y, q[1]]; }), ox = F.ux * o[0] + F.vx * o[2], oz = F.uz * o[0] + F.vz * o[2];
    const e = [0, 1, 2].map((i) => w[1][i] - w[0][i]), f = [0, 1, 2].map((i) => w[2][i] - w[0][i]), N = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]], l = Math.hypot(...N) || 1, s = N[0] * ox + N[1] * o[1] + N[2] * oz < 0 ? -1 : 1, c = rgb(hex);
    w.forEach((q, i) => { pos.push(...q); nor.push(N[0] / l * s, N[1] / l * s, N[2] / l * s); colr.push(...c); uvs.push(...(tex ? tex[i] : WHITE)); lit.push(glow); });
    idx.push(...(s > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]).map((i) => b + i));
  }
  const flat = (u0, u1, v0, v1, y, hex, g = 1, o = 1) => quad([[u0, y, v0], [u1, y, v0], [u1, y, v1], [u0, y, v1]], [0, o, 0], hex, g);
  /** box; g: lit of the sides; faces: which of 'udlrfb' (up, down, u-, u+, v-, v+) */
  function box(u0, u1, y0, y1, v0, v1, hex, g = 0.5, faces = 'udlrfb', topHex = hex, dy = 0) {      // dy: extra height at u1 (sloping)
    const a = y0 + dy, b = y1 + dy;
    if (faces.includes('u')) quad([[u0, y1, v0], [u1, b, v0], [u1, b, v1], [u0, y1, v1]], [0, 1, 0], topHex, g);
    if (faces.includes('d')) quad([[u0, y0, v0], [u1, a, v0], [u1, a, v1], [u0, y0, v1]], [0, -1, 0], hex, 1);
    if (faces.includes('l')) quad([[u0, y0, v0], [u0, y1, v0], [u0, y1, v1], [u0, y0, v1]], [-1, 0, 0], hex, g);
    if (faces.includes('r')) quad([[u1, a, v0], [u1, b, v0], [u1, b, v1], [u1, a, v1]], [1, 0, 0], hex, g);
    if (faces.includes('f')) quad([[u0, y0, v0], [u1, a, v0], [u1, b, v0], [u0, y1, v0]], [0, 0, -1], hex, g);
    if (faces.includes('b')) quad([[u0, y0, v1], [u1, a, v1], [u1, b, v1], [u0, y1, v1]], [0, 0, 1], hex, g);
  }
  const rect = (u0, u1, v0, v1) => { const p = W(u0, v0), q = W(u1, v1); return { minX: Math.min(p[0], q[0]), maxX: Math.max(p[0], q[0]), minZ: Math.min(p[1], q[1]), maxZ: Math.max(p[1], q[1]) }; };
  const solid = (u0, u1, y0, y1, v0, v1, role = 'wall') => boxes.push({ ...rect(u0, u1, v0, v1), y0, y1, role });
  /** upright picture facing (du, dv), centred at (u, v), bottom y */
  function sign(cell, span, u, v, y, w, h, du, dv, g = 1.6) {
    const t = uvOf(cell, span), nx = F.ux * du + F.vx * dv, nz = F.uz * du + F.vz * dv;      // the reader looks along -n: their right hand is (nz, -nx)
    const ru = nz * F.ux - nx * F.uz, rv = nz * F.vx - nx * F.vz, a = -w / 2, b = w / 2;
    quad([[u + ru * a, y, v + rv * a], [u + ru * b, y, v + rv * b], [u + ru * b, y + h, v + rv * b], [u + ru * a, y + h, v + rv * a]], [du, 0, dv], 0xffffff, g, [[t[0], t[2]], [t[1], t[2]], [t[1], t[3]], [t[0], t[3]]]);
  }
  /** picture on the floor, its top pointing along (du, dv) */
  function decal(cell, u, v, y, w, h, du, dv, hex = 0xffffff, dy = 0) {
    const t = uvOf(cell), nx = F.ux * du + F.vx * dv, nz = F.uz * du + F.vz * dv, ru = -nz * F.ux + nx * F.uz, rv = -nz * F.vx + nx * F.vz;
    const at = (a, b) => { const p = [u + ru * a + du * b, 0, v + rv * a + dv * b]; p[1] = y + dy * (p[0] - u); return p; };
    quad([at(-w / 2, -h / 2), at(w / 2, -h / 2), at(w / 2, h / 2), at(-w / 2, h / 2)], [0, 1, 0], hex, 1, [[t[0], t[2]], [t[1], t[2]], [t[1], t[3]], [t[0], t[3]]]);
  }

  const CONC = 0xd9d5ca, IN = 0xc9c7c0, DECK = 0x6e7174, WHITEP = 0xf0efe9, YEL = 0xe3b021, LAMP = 0xfff3d6, STEEL = 0x555b61;
  const vr = -V / 2 + WALL + R, uw = U / 2, vw = V / 2;           // vr: inner side of the ramp
  // stair: at the A end of the outermost row, 3 bays wide
  const s0 = -r + 0.15, s1 = s0 + STAIR - 0.3, svo = vw - WALL, svi = svo - SDEEP, lane = (SDEEP - 0.25) / 2, land = 1.8, f0 = s0 + land, f1 = s1 - land;
  const floorRects = (hole) => [[-uw, -r, -vw, vr], [r, uw, -vw, vr], [-uw, uw, vr, hole ? svi : vw], ...(hole ? [[-uw, f0, svi, vw], [s1, uw, svi, vw], [f0, s1, svo, vw]] : [])];

  // ---- ground floor, driveway
  flat(-uw, uw, -vw, vw, Y0, DECK); solid(-uw, uw, -0.5, Y0, -vw, vw, 'floor');
  { // driveway: gate -> kerb, dropping to the road over the last metre
    const gu = (a) => (L.side ? [L.gu - L.gw / 2 - 0.3, L.gu + L.gw / 2 + 0.3, L.gv + a[0], L.gv + a[1]] : [L.gu - a[1], L.gu - a[0], L.gv - L.gw / 2 - 0.3, L.gv + L.gw / 2 + 0.3]), q = gu([0, L.reach - 0.9]);
    flat(...q, Y0 + 0.02, 0x85878a, 0.2); const e = gu([L.reach - 0.9, L.reach]), y = Y0 + 0.02, l = 0.075;
    quad(L.side ? [[e[0], y, e[2]], [e[1], y, e[2]], [e[1], l, e[3]], [e[0], l, e[3]]] : [[e[0], l, e[2]], [e[1], y, e[2]], [e[1], y, e[3]], [e[0], l, e[3]]], [0, 1, 0], 0x9a9b98, 0.2);
  }
  // ---- slabs with the ramp and stair openings
  for (let i = 1; i <= n; i++) {
    const y = Y0 + i * H;
    for (const [a, b, c, d] of floorRects(true)) { flat(a, b, c, d, y, i === n ? 0x85878a : DECK, i === n ? 0.25 : 1); flat(a, b, c, d, y - SLAB, IN, 1, -1); solid(a, b, y - SLAB, y, c, d, 'floor'); }
    box(-r, r, y - SLAB, y, vr - 0.02, vr, IN, 0.8, 'f'); for (const [u, f] of [[-r, 'r'], [r, 'l']]) box(u, u, y - SLAB, y, -vw, vr, IN, 0.8, f);
  }
  // ---- ramps
  for (let i = 0; i < n; i++) {
    const y = Y0 + i * H, k = H / (2 * r), at = (u) => y + (u + r) * k, vm = (-vw + WALL + vr) / 2, half = (R - 0.4) / 2;
    box(-r, r, y - SLAB, y, -vw + WALL, vr, IN, 0.9, 'ud', 0x8a8d8f, H);
    box(-r, r, y, y + 0.95, vr - 0.16, vr, CONC, 0.7, 'ufblr', CONC, H);                                       // parapet that climbs with the ramp
    for (let u = -r + 1; u < r - 1; u += 3) quad([[u, at(u) + 0.03, vm - 0.06], [u + 1.6, at(u + 1.6) + 0.03, vm - 0.06], [u + 1.6, at(u + 1.6) + 0.03, vm + 0.06], [u, at(u) + 0.03, vm + 0.06]], [0, 1, 0], YEL, 1);
    const up = L.driveUp === -1 ? -1 : 1;                                       // lane that goes up (set by the caller from the driving side)
    for (const u of [-r * 0.55, r * 0.45]) { decal(CELL.arrow, u, vm + up * half * 0.52, at(u) + 0.04, 1.1, 2.6, 1, 0, 0xffffff, k); decal(CELL.arrow, u, vm - up * half * 0.52, at(u) + 0.04, 1.1, 2.6, -1, 0, 0xffffff, k); }
  }
  slopes.push({ ...rect(-r, r, -vw, vr), ax: F.ux, az: F.uz, ya: Y0, yb: Y0 + H, n, step: H });
  solid(-r, r, Y0, top + 1.2, vr - 0.16, vr);
  solid(r - 0.2, r, Y0, Y0 + H - 0.35, -vw, vr); box(r - 0.2, r, Y0, Y0 + H - SLAB, -vw + WALL, vr, CONC, 0.8, 'r');      // closed space under the lowest ramp
  solid(-r - 0.2, -r, top, top + 1.2, -vw, vr); box(-r - 0.2, -r, top, top + 1.05, -vw + WALL, vr, CONC, 0.3); box(-r, r, top, top + 1.05, vr - 0.16, vr, CONC, 0.3);   // roof: edge of the opening

  // ---- outer walls: parapets on every level, the gate and a street door for the stair on the ground
  const gap = L.side ? [[L.gu - L.gw / 2, L.gu + L.gw / 2], [s0, f0 + 0.1]] : [[L.gv - L.gw / 2, L.gv + L.gw / 2]];
  const seg = (lo, hi, holes) => { const out = []; let a = lo; for (const [p, q] of [...holes].sort((x, y) => x[0] - y[0])) { if (p > a) out.push([a, p]); a = q; } if (a < hi) out.push([a, hi]); return out; };
  for (let i = 0; i <= n; i++) {
    const y = Y0 + i * H, lo = i ? y - SLAB : 0, hi = y + 1.05, c = i ? CONC : 0xb9b5aa;
    for (const [a, b] of seg(-uw, uw, i ? [] : (L.side ? gap : []))) { box(a, b, lo, hi, vw - WALL, vw, c, 0.25); solid(a, b, lo, hi + 0.25, vw - WALL, vw); }
    box(-uw, uw, lo, hi, -vw, -vw + WALL, c, 0.25); solid(-uw, uw, lo, hi + 0.25, -vw, -vw + WALL);
    for (const [a, b] of seg(-vw, vw, i || L.side ? [] : gap)) { box(-uw, -uw + WALL, lo, hi, a, b, c, 0.25); solid(-uw, -uw + WALL, lo, hi + 0.25, a, b); }
    box(uw - WALL, uw, lo, hi, -vw, vw, c, 0.25); solid(uw - WALL, uw, lo, hi + 0.25, -vw, vw);
  }
  // ---- columns: along the walls and between rows that stand back to back
  const cu = []; for (let u = -r; u <= r + 0.1; u += BAY * 3) cu.push(u); cu.unshift(-uw + 0.5); cu.push(uw - 0.5);
  const column = (u, v, s = 0.25) => { box(u - s, u + s, Y0, top - SLAB, v - s, v + s, IN, 0.8, 'lrfb'); solid(u - s, u + s, Y0, top - SLAB, v - s, v + s); };
  const blocked = (u, v) => (L.side && v > 0 && u > L.gu - L.gw / 2 - 0.4 && u < L.gu + L.gw / 2 + 0.4) || (v > svi - 0.3 && u > s0 && u < s1);
  for (const u of cu) for (const v of [-vw + WALL + 0.25, vw - WALL - 0.25]) if (!blocked(u, v) && !(v < 0 && Math.abs(u) < r + 0.3)) column(u, v);
  for (let i = 1; i < L.rows.length; i++) if (L.rows[i][1] === 1) for (const u of cu.slice(1, -1)) column(u, L.rows[i][0], 0.2);
  // ---- facade fins, taller on the street side
  const fins = (lo, hi, put, hTop, skip) => { const c = Math.round((hi - lo) / 1.25); for (let i = 0; i <= c; i++) { const a = lo + (hi - lo) * i / c; if (!skip || !skip(a)) put(a, hTop - (i * 7 % 5) * 0.35); } };
  const yF = Y0 + H - SLAB, street = L.side ? 'v' : 'u';
  fins(-uw + 0.4, uw - 0.4, (a, t) => box(a - 0.04, a + 0.04, yF, t, vw, vw + 0.35, FIN, street === 'v' ? 0.3 : 0.2, 'lrbu'), street === 'v' ? top + 1.6 : top + 0.9);
  fins(-vw + 0.4, vw - 0.4, (a, t) => box(-uw - 0.35, -uw, yF, t, a - 0.04, a + 0.04, FIN, street === 'u' ? 0.3 : 0.2, 'fblu'), street === 'u' ? top + 1.6 : top + 0.9);

  // ---- stair tower
  const roof = top + 2.9;
  const tower = (a, b, c, d, y0 = Y0, y1 = roof) => { box(a, b, y0, y1, c, d, 0xe4e1d8, 0.6, 'lrfb'); solid(a, b, y0, y1, c, d); };
  tower(s0 - 0.15, s0, svi, svo); tower(s1, s1 + 0.15, svi, svo); tower(f0, s1, svi - 0.15, svi);
  const mid = svi + lane + 0.125; box(f0 + 0.1, f1 - 0.1, Y0, top + 1, mid - 0.05, mid + 0.05, 0xaeb6bb, 0.6, 'ulrfb'); solid(f0, f1, Y0, top + 1.2, mid - 0.06, mid + 0.06);
  for (let i = 0; i < n; i++) {
    const y = Y0 + i * H, st = 12, dy = H / 2 / st, du = (f1 - f0) / st;
    for (let k = 0; k < st; k++) {
      const a = f0 + k * du, b = y + (k + 1) * dy, c = y + H / 2 + (k + 1) * dy, e = f1 - k * du;
      flat(a, a + du, svi, mid - 0.05, b, 0xb7b9ba); box(a, a, b - dy, b, svi, mid - 0.05, 0x9b9ea0, 0.9, 'l');
      flat(e - du, e, mid + 0.05, svo, c, 0xb7b9ba); box(e, e, c - dy, c, mid + 0.05, svo, 0x9b9ea0, 0.9, 'r');
    }
    quad([[f0, y - 0.15, svi], [f1, y + H / 2 - 0.15, svi], [f1, y + H / 2 - 0.15, mid], [f0, y - 0.15, mid]], [0, -1, 0], IN, 1); quad([[f1, y + H / 2 - 0.15, mid], [f0, y + H - 0.15, mid], [f0, y + H - 0.15, svo], [f1, y + H / 2 - 0.15, svo]], [0, -1, 0], IN, 1);
    flat(f1, s1, svi, svo, y + H / 2, 0xb7b9ba); flat(f1, s1, svi, svo, y + H / 2 - 0.15, IN, 1, -1); solid(f1, s1, y + H / 2 - 0.15, y + H / 2, svi, svo, 'floor');
    box(s1 - 0.12, s1 - 0.06, y + H / 2 + 2.2, y + H / 2 + 2.3, svi + 0.6, svo - 0.6, LAMP, 4);
    sign(CELL.level(i), 1, s1 - 0.02, svi + 0.9, y + H / 2 + 1.1, 0.9, 0.9, -1, 0);
  }
  slopes.push({ ...rect(f0, f1, svi, mid), ax: F.ux, az: F.uz, ya: Y0, yb: Y0 + H / 2, n, step: H }, { ...rect(f0, f1, mid, svo), ax: -F.ux, az: -F.uz, ya: Y0 + H / 2, yb: Y0 + H, n, step: H });
  solid(f0, f0 + 0.1, top, top + 1.2, svi, mid); box(f0, f0 + 0.08, top, top + 1, svi, mid, STEEL, 0.6);                      // no way up from the roof
  solid(f0, f0 + 0.1, Y0, Y0 + 2.4, mid, svo); box(f0, f0 + 0.08, Y0, Y0 + 2.4, mid, svo, 0xe4e1d8, 0.8);                     // nor under the first flight
  box(s0 - 0.3, s1 + 0.3, roof, roof + 0.2, svi - 0.3, svo + 0.3, 0x8f9498, 0.2); box(f0, f1, top, roof, svo, vw, 0xe4e1d8, 0.4, 'b'); box(s0, s1, top + 1.05, roof, svo - 0.05, svo, 0xe4e1d8, 0.6, 'fb');

  // ---- every level: bay floor, lines, lamps, signs, cars
  const vLast = L.rows.length - 1, cars = []; let bays = 0;
  for (let i = 0; i <= n; i++) {
    const y = Y0 + i * H, open = i === n, g = open ? 0.25 : 1;
    L.rows.forEach(([v0, dir], ri) => {
      const vb = v0 + dir * ROW, lo = Math.min(v0, vb), hi = Math.max(v0, vb), first = ri === vLast ? 3 : 0, cols = Math.floor(2 * r / BAY + 0.01), ev = i === 0 && ri === 0;
      flat(-r + first * BAY, -r + cols * BAY, lo + (dir > 0 ? 0.2 : 0.05), hi - (dir < 0 ? 0.3 : 0.05), y + 0.03, ev ? 0x86cfa4 : FLOOR, g * 0.8);
      for (let c = first; c <= cols; c++) { const u = -r + c * BAY; flat(u - 0.05, u + 0.05, lo + 0.1, hi - 0.1, y + 0.06, WHITEP, g); }
      for (let c = first; c < cols; c++) {
        const u = -r + (c + 0.5) * BAY; if (i === 0 && ri === vLast && L.side && Math.abs(u - L.gu) < L.gw / 2 + 0.6) continue;      // the gate
        bays++;
        box(u - 0.8, u + 0.8, y, y + 0.1, v0 + dir * 0.75 - 0.07, v0 + dir * 0.75 + 0.07, 0x3c3f42, 0.6, 'ulrfb');                                    // wheel stop
        if (ev && c % 2 === 0) { const e = u + BAY / 2; box(e - 0.18, e + 0.18, y, y + 1.55, v0 + dir * 0.35 - 0.13, v0 + dir * 0.35 + 0.13, 0xeef1f1, 0.8); sign(CELL.ev, 1, e, v0 + dir * 0.49, y + 1.0, 0.3, 0.3, 0, dir); }
        if (rng() < (open ? 0.3 : 0.62 - i * 0.05)) cars.push([rng(), u + (rng() - 0.5) * 0.2, y, v0 + dir * (2.6 + rng() * 0.15), rng() < 0.25 ? dir : -dir]); else rng();
      }
    });
    // waiting zone in front of the stair
    for (let u = s0; u < s1 - 0.4; u += 0.9) quad([[u, y + 0.04, svi - 0.2], [u + 0.35, y + 0.04, svi - 0.2], [u + 0.95, y + 0.04, svi - 1.3], [u + 0.6, y + 0.04, svi - 1.3]], [0, 1, 0], YEL, g);
    box(s0 - 0.15, f0, y + 2.5, Math.min(y + H - SLAB, roof), svi - 0.15, svi, 0xe4e1d8, 0.6); sign(CELL.stair[0], 2, (s0 + f0) / 2, svi - 0.17, y + 2.6, 1.7, 0.75, 0, -1); sign(CELL.walk, 1, f0 + 0.7, svi - 0.17, y + 1.4, 0.8, 0.8, 0, -1);
    sign(CELL.level(i), 1, f0 + 2.6, svi - 0.17, y + 1.05, 1.7, 1.7, 0, -1);
    for (const [vc, w] of L.aisles) { decal(CELL.arrow, -r * 0.2, vc - (w > 6 ? 0.9 : 0), y + 0.05, 1.1, 2.8, -1, 0, 0xffffff); if (w > 6) decal(CELL.arrow, r * 0.3, vc + 0.9, y + 0.05, 1.1, 2.8, 1, 0, 0xffffff); }
    if (!open) { sign(CELL.level(i), 1, -r - 0.02, vr - 0.08, y + 1.5, 1.3, 1.3, -1, 0); box(-r, -r + 0.12, y + 1.2, y + H - SLAB, vr - 0.3, vr, CONC, 0.8); }
    if (!open) for (const [vc] of L.aisles) for (let u = -uw + 3; u < uw - 2; u += 6) box(u, u + 2.6, y + H - SLAB - 0.1, y + H - SLAB - 0.02, vc - 0.09, vc + 0.09, LAMP, 4, 'dlrfb');
    if (!open) for (const u of [-r * 0.6, 0, r * 0.6]) { const t = y + (u + r) * H / (2 * r) + H - SLAB; if (i < n - 1) box(u - 0.6, u + 0.6, t - 0.3, t - 0.22, -vw + WALL + 0.1, -vw + WALL + 0.22, LAMP, 4); }
    if (open) for (const u of [-r, r]) for (const [vc] of L.aisles.slice(-1)) { const v = vc + (L.aisles[0][1] / 2 + 0.2); box(u - 0.06, u + 0.06, y, y + 4.5, v - 0.06, v + 0.06, STEEL, 0.1); box(u - 0.5, u + 0.5, y + 4.5, y + 4.58, v - 0.12, v + 0.12, LAMP, 3); solid(u - 0.1, u + 0.1, y, y + 4.5, v - 0.1, v + 0.1, 'prop'); }
  }
  // ---- gate: height bar, raised booms, signs
  const G = (a, out, y0, y1, w, d, hex, g = 0.4) => (L.side ? box(L.gu + a - w / 2, L.gu + a + w / 2, y0, y1, L.gv + out - d / 2, L.gv + out + d / 2, hex, g) : box(L.gu - out - d / 2, L.gu - out + d / 2, y0, y1, L.gv + a - w / 2, L.gv + a + w / 2, hex, g));
  const du = L.side ? 0 : -1, dv = L.side ? 1 : 0, gs = (cell, span, a, out, y, w, h, g) => sign(cell, span, L.side ? L.gu + a : L.gu - out, L.side ? L.gv + out : L.gv + a, y, w, h, du, dv, g), hw = L.gw / 2;
  for (let q = 0; q < 10; q++) G(-hw + L.gw * (q + 0.5) / 10, 0.45, Y0 + MAX_H - 0.02, Y0 + MAX_H + 0.16, L.gw / 10, 0.14, q % 2 ? 0x22262a : YEL, 0.6);
  for (const s of [-1, 1]) {
    G(s * (hw + 0.12), 0.45, 0, Y0 + MAX_H + 0.3, 0.2, 0.2, STEEL); G(s * (hw - 0.25), -1.6, Y0, Y0 + 1.1, 0.4, 0.4, 0xe0a81c, 0.7);
    for (let q = 0; q < 6; q++) G(s * (hw - 0.25), -1.6, Y0 + 1.1 + q * 0.42, Y0 + 1.52 + q * 0.42, 0.1, 0.1, q % 2 ? 0xffffff : 0xd22a22, 0.8);
    const c = L.side ? [L.gu + s * (hw - 0.25), L.gv - 1.6] : [L.gu + 1.6, L.gv + s * (hw - 0.25)]; solid(c[0] - 0.2, c[0] + 0.2, Y0, Y0 + 3.5, c[1] - 0.2, c[1] + 0.2, 'prop');
  }
  gs(CELL.gate[0], 3, 0, 0.4, Y0 + MAX_H + 0.4, Math.min(4.6, L.gw - 1), 1.35, 2.2); gs(CELL.limit, 1, hw - 0.7, 0.56, Y0 + MAX_H - 0.9, 0.95, 0.95, 1.6);
  { const w = Math.min(15, (L.side ? U : V) * 0.42), a = L.side ? 0 : 0; sign(CELL.name[0], 5, L.side ? a : -uw - 0.42, L.side ? vw + 0.42 : a, top - 1.6, w, w / 5, du, dv, 2.2); }

  // ---- mesh, colliders, slopes, cars
  const geo = new THREE.BufferGeometry();
  for (const [k, a, s] of [['position', pos, 3], ['normal', nor, 3], ['color', colr, 3], ['uv', uvs, 2], ['lit', lit, 1]]) geo.setAttribute(k, new THREE.Float32BufferAttribute(a, s));
  geo.setIndex(idx); geo.computeBoundingSphere();
  const mesh = new THREE.Mesh(geo, material().mat); mesh.name = 'carPark'; mesh.castShadow = mesh.receiveShadow = true; mesh.matrixAutoUpdate = false; mesh.userData.noCollide = true;
  (ctx.colliders ||= []).push(...boxes);
  getDecks(ctx).add({ ...rect(-uw, uw, -vw, vw), slopes, roofY: top, maxH: MAX_H, maxL: MAX_L });
  let placed = 0;
  for (const [q, u, y, v, d] of cars) {
    const [x, z] = W(u, v), ry = Math.atan2(F.vx * d, F.vz * d), kind = q < 0.1 ? 'van' : q < 0.15 ? 'miniTruck' : 'car', P = [0xf2f2f0, 0xd9dbdf, 0x31363d, 0x8d949c, 0xb8201f, 0x2a4f94, 0x3f7a5a, 0xc9b68f, 0x15191d, 0xe9e9e6, 0x7a4c32];
    if (parked.add(kind, x, y, z, ry, P[Math.floor(q * 997) % P.length])) placed++;
  }
  const gate = gateRect(L); ctx.assets?.removeIn(gate.minX, gate.maxX, gate.minZ, gate.maxZ);
  (ctx.carParks ||= []).push({ ...L, gate, levels: n + 1, bays, cars: placed, W, stair: { u: (s0 + f0) / 2, v: svi - 0.8, s0, f0, f1, s1, svi, mid, svo } });
  return mesh;
}
export const carParkNight = (f) => material().setNight(f);
