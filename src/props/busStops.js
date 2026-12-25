// Bus stops: long shelter with light-box advert, route board, arrival display, seats and a stop pole with the stop's name.
// addBusStop() collects them (street props, shop frontage), drawBusStops() builds them once: 3 meshes per 960 m tile.
// Local frame of a stop: u = along the travel direction of the near lane, v = towards the road, y = up from the sidewalk; (0, 0) = 1.5 m from the kerb.
import * as THREE from 'three';
import { N, pick, pair, cjkFont } from '../core/i18n.js';
import { getRegion } from '../core/region.js';

const LEN = 5.6, H = 2.55, BACK = -0.82, FRONT = 0.85, TILE = 960, FAR = 900;
const STEEL = 0x59636d, DARK = 0x2b3138, ROOF = 0xe4e8ea, BLUE = 0x1f6fb2, SEAT = 0xb98a56, TACT = 0xe3b62c, LAMP = 0xfff4dc;
export const STOP_HALF = 3.4;      // half length with the pole, for keeping other street furniture away

/** x, z: 1.5 m from the kerb on the sidewalk; ix, iz: unit vector towards the road. Also gives traffic the place where buses pull up. */
export function addBusStop(ctx, x, z, ix, iz, y = 0.18) {
  const q = ctx.roadQuery.nearestRoad(x + ix * 4, z + iz * 4, { maxDist: 30 }); if (!q) return null;
  const r = ctx.plan.roads[q.roadId], L = Math.hypot(r.b.x - r.a.x, r.b.z - r.a.z), dir = (q.lat > 0) === (getRegion().drivingSide === 'right') ? 1 : -1;
  const tx = (r.b.x - r.a.x) / L * dir, tz = (r.b.z - r.a.z) / L * dir;
  const st = { x, y, z, ix, iz, tx, tz, road: q.roadId, dir, s: dir > 0 ? q.s : L - q.s };      // s: metres along the travel direction
  const e = Math.abs(tx) * 3.8 + Math.abs(ix) * 1.4, f = Math.abs(tz) * 3.8 + Math.abs(iz) * 1.4; ctx.assets?.removeIn(x - e, x + e, z - f, z + f);      // trees of parks and outskirts
  (ctx.busStops ||= []).push(st); return st;
}

const ADS = [
  [N('清泉茶饮', 'QINGQUAN TEA', '清泉ティー'), N('第二杯半价', 'Second cup half price', '2杯目半額'), '#1d7a5f', '#f6d77a'],
  [N('星河影城', 'GALAXY CINEMA', '星河シネマ'), N('周末通宵场', 'All-night weekends', '週末オールナイト'), '#2a1c5c', '#ff8fb8'],
  [N('云岭便利店', 'YUNLING SHOP', '雲嶺ストア'), N('24 小时陪你', 'Here for you 24 hours', '24時間営業'), '#d3610f', '#fff3d6'],
  [N('微町公交', 'MICROTOWN BUS', '微町バス'), N('绿色出行每一天', 'Ride green every day', '毎日エコ移動'), '#1565a8', '#bff0ff'],
];
const ROUTES = [['3', '18', '205'], ['7', '26', 'K1'], ['12', '31', '309'], ['5', '22', 'K2']];
const TERM = [N('中央站', 'Central Stn', '中央駅'), N('滨河公园', 'Riverside', '川辺公園'), N('镜湖', 'Mirror Lake', '鏡湖'), N('东镇', 'East Town', '東町'), N('西镇', 'West Town', '西町')];
const AW = 1024, NAME_Y = 832;

function atlas(names) {
  const h = NAME_Y + Math.ceil(names.length / 4) * 48, cv = document.createElement('canvas'); cv.width = AW; cv.height = h;
  const g = cv.getContext('2d'), F = cjkFont(), text = (s, x, y, size, col, al = 'center', max = 236, w = 'bold') => { g.font = `${w} ${size}px ${F}`; g.fillStyle = col; g.textAlign = al; g.fillText(s, x, y, max); };
  g.textBaseline = 'middle'; g.fillStyle = '#20262c'; g.fillRect(0, 0, AW, h);
  ADS.forEach(([a, b, bg, fg], i) => {      // 256 x 384
    const x = i * 256, gr = g.createLinearGradient(x, 0, x + 256, 384); gr.addColorStop(0, bg); gr.addColorStop(1, '#0d1722'); g.fillStyle = gr; g.fillRect(x, 0, 256, 384);
    g.save(); g.beginPath(); g.rect(x, 0, 256, 384); g.clip(); g.globalAlpha = 0.9; g.fillStyle = fg;
    if (i === 0) { g.beginPath(); g.moveTo(x + 86, 150); g.lineTo(x + 170, 150); g.lineTo(x + 156, 285); g.lineTo(x + 100, 285); g.fill(); g.fillRect(x + 78, 138, 100, 12); g.fillRect(x + 134, 92, 7, 50); g.fillStyle = '#7a4a24'; for (let k = 0; k < 9; k++) { g.beginPath(); g.arc(x + 108 + (k % 4) * 13, 274 - Math.floor(k / 4) * 13, 5, 0, 7); g.fill(); } }
    if (i === 1) { g.beginPath(); g.arc(x + 128, 195, 66, 0, 7); g.fill(); g.fillStyle = bg; g.beginPath(); g.arc(x + 152, 180, 56, 0, 7); g.fill(); g.fillStyle = '#fff'; for (let k = 0; k < 24; k++) g.fillRect(x + (k * 71) % 250, 95 + (k * 47) % 215, 3, 3); }
    if (i === 2) { g.fillRect(x + 48, 160, 160, 110); g.fillStyle = bg; g.fillRect(x + 62, 190, 60, 80); g.fillRect(x + 134, 190, 60, 48); g.fillStyle = '#17325c'; g.fillRect(x + 40, 146, 176, 26); }
    if (i === 3) { g.fillRect(x + 34, 165, 188, 88); g.fillStyle = bg; for (let k = 0; k < 4; k++) g.fillRect(x + 46 + k * 43, 178, 34, 32); g.fillStyle = '#10202c'; for (const k of [74, 182]) { g.beginPath(); g.arc(x + k, 256, 17, 0, 7); g.fill(); } }
    g.restore(); text(pick(a), x + 128, 46, 40, '#ffffff'); text(pick(b), x + 128, 335, 25, fg);
  });
  ROUTES.forEach((rs, i) => {      // 256 x 256, white route board
    const x = i * 256, y = 384; g.fillStyle = '#f4f6f7'; g.fillRect(x, y, 256, 256); g.fillStyle = '#1f6fb2'; g.fillRect(x, y, 256, 30); text(pick(N('公交线路', 'BUS ROUTES', 'バス路線')), x + 128, y + 16, 19, '#fff');
    rs.forEach((n, k) => {
      const yy = y + 38 + k * 72; g.fillStyle = ['#d8442f', '#1c8a56', '#b0701a'][k]; g.fillRect(x + 8, yy, 54, 30); text(n, x + 35, yy + 16, 22, '#fff', 'center', 50);
      text(`${pick(TERM[(i + k) % 5])} — ${pick(TERM[(i + k * 2 + 2) % 5])}`, x + 70, yy + 10, 16, '#1b242c', 'left', 178); text('6:00 – 22:30', x + 70, yy + 26, 12, '#5a6670', 'left', 178, 'normal');
      g.fillStyle = '#8b98a3'; g.fillRect(x + 14, yy + 45, 228, 3); for (let q = 0; q < 9; q++) { g.fillStyle = q === 3 + i % 4 ? '#d8442f' : '#ffffff'; g.strokeStyle = '#5a6670'; g.lineWidth = 2; g.beginPath(); g.arc(x + 18 + q * 27.5, yy + 46, 5, 0, 7); g.fill(); g.stroke(); }
    });
  });
  ROUTES.forEach((rs, i) => {      // 512 x 96, arrival display
    const x = (i % 2) * 512, y = 640 + (i >> 1) * 96; g.fillStyle = '#0b0e10'; g.fillRect(x, y, 512, 96);
    rs.slice(0, 2).forEach((n, k) => { const m = 2 + (i * 3 + k * 4) % 9; text(pick(N(`${n} 路`, `Bus ${n}`, `${n} 系統`)), x + 18, y + 26 + k * 44, 34, '#ffb02e', 'left', 190); text(pick(N(`约 ${m} 分钟`, `${m} min`, `約 ${m} 分`)), x + 494, y + 26 + k * 44, 34, k ? '#ffb02e' : '#5dff8a', 'right', 270); });
  });
  names.forEach((n, i) => {      // 256 x 48, name of the stop
    const x = (i % 4) * 256, y = NAME_Y + (i >> 2) * 48, [a, b] = pair(n); g.fillStyle = '#1f6fb2'; g.fillRect(x, y, 256, 48); text(a, x + 128, y + (b && b !== a ? 18 : 25), 27, '#fff', 'center', 246); if (b && b !== a) text(b, x + 128, y + 39, 13, '#d5e8f6', 'center', 246, 'normal');
  });
  const map = new THREE.CanvasTexture(cv); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8; map.generateMipmaps = true;
  const R = (x, y, w, q) => [x / AW + 0.001, 1 - (y + q) / h + 0.001, (x + w) / AW - 0.001, 1 - y / h - 0.001];
  return { map, ad: (i) => R(i % 4 * 256, 0, 256, 384), board: (i) => R(i % 4 * 256, 384, 256, 256), led: (i) => R(i % 2 * 512, 640 + (i % 4 >> 1) * 96, 512, 96), name: (i) => R(i % 4 * 256, NAME_Y + (i >> 2) * 48, 256, 48) };
}

// made-up crossing names for stops without a landmark worth naming
const W1 = [['文昌', 'Wenchang'], ['青云', 'Qingyun'], ['朝阳', 'Chaoyang'], ['桂花', 'Guihua'], ['长宁', 'Changning'], ['和平', 'Heping'], ['翠竹', 'Cuizhu'], ['明月', 'Mingyue'], ['锦绣', 'Jinxiu'], ['松涛', 'Songtao'], ['广福', 'Guangfu'], ['望江', 'Wangjiang']];
const W2 = [['路口', ' Rd', '路口'], ['新村', ' Village', '新村'], ['里', ' Lane', '里'], ['桥', ' Bridge', '橋'], ['坊', ' Court', '坊']];

/** named after the nearest landmark; two stops at the same one are told apart by compass side */
function stopNames(plan, stops) {
  const L = plan.landmarks.filter((l) => l.names && !/parking|Lot|Garage|supermarket|convenience|police|kindergarten|toilet/i.test(l.type)), used = new Map(), hits = stops.map((s) => { let b = null, bd = 300 ** 2; for (const l of L) { const d = (l.x - s.x) ** 2 + (l.z - s.z) ** 2; if (d < bd) { bd = d; b = l; } } if (b) used.set(b, (used.get(b) || 0) + 1); return b; });
  const SIDE = { e: N('东', ' East', '東'), w: N('西', ' West', '西'), n: N('北', ' North', '北'), s: N('南', ' South', '南') };
  let k = 0;
  return stops.map((s, i) => {
    const l = hits[i]; if (!l) { const a = W1[k % 12], b = W2[(k + Math.floor(k / 12)) % 5], n = Math.floor(k / 60); k++; return N(a[0] + b[0] + (n ? ` ${n + 1}` : ''), a[1] + b[1] + (n ? ` ${n + 1}` : ''), a[0] + b[2] + (n ? ` ${n + 1}` : '')); }
    const dx = s.x - l.x, dz = s.z - l.z, q = used.get(l) > 1 ? SIDE[Math.abs(dx) > Math.abs(dz) ? (dx > 0 ? 'e' : 'w') : (dz > 0 ? 's' : 'n')] : N('', '', ''); return N(l.names.zh + q.zh, l.names.en + q.en, l.names.ja + q.ja);
  });
}

class Mesh3 {      // non-indexed triangles in world space
  constructor(uv) { this.p = []; this.n = []; this.c = uv ? null : []; this.u = uv ? [] : null; }
  geo() { const g = new THREE.BufferGeometry(), A = (a, k) => new THREE.Float32BufferAttribute(a, k); g.setAttribute('position', A(this.p, 3)); g.setAttribute('normal', A(this.n, 3)); if (this.c) g.setAttribute('color', A(this.c, 3)); if (this.u) g.setAttribute('uv', A(this.u, 2)); g.computeBoundingSphere(); return g; }
}
const FACES = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]], col = new THREE.Color();

function build(st, i, A, out, colliders) {
  const { solid, glow, glass, tex } = out, W = (u, y, v) => [st.x + st.tx * u + st.ix * v, st.y + y, st.z + st.tz * u + st.iz * v], flip = st.tx * st.iz - st.tz * st.ix < 0;      // flip: (u, y, v) is a left-handed frame here
  const quad = (b, a, n, hex, uv) => {      // a: four corners, counter-clockwise seen from the tip of n in a right-handed frame
    const o = flip ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3], w = W(...n), nx = w[0] - st.x, nz = w[2] - st.z; col.set(hex);
    for (const k of o) { b.p.push(...W(...a[k])); b.n.push(nx, n[1], nz); if (b.c) b.c.push(col.r, col.g, col.b); if (uv) b.u.push(uv[k][0], uv[k][1]); }
  };
  const box = (u, y, v, w, h, d, hex, b = solid) => {      // centred on (u, v), standing on y
    for (const n of FACES) {
      const k = n[0] ? 0 : n[1] ? 1 : 2, s = n[k], c = [u, y + h / 2, v], e = [w / 2, h / 2, d / 2], p = (k + 1) % 3, q = (k + 2) % 3;
      quad(b, [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([f, g]) => { const r = c.slice(); r[k] += s * e[k]; r[p] += f * s * e[p]; r[q] += g * e[q]; return r; }), n, hex);
    }
  };
  /** picture facing the road (f = 1) or the buildings (f = -1); never mirrored */
  const picture = (u, y, v, w, h, uv, f = 1) => {
    const [u0, v0, u1, v1] = uv, m = f * (flip ? -1 : 1), a = u - w / 2 * f, b = u + w / 2 * f, L = m * f > 0;      // L: the reader's left is the low-u side for f = 1
    const x0 = L ? u0 : u1, x1 = L ? u1 : u0; quad(tex, [[a, y, v], [b, y, v], [b, y + h, v], [a, y + h, v]], [0, 0, f], 0xffffff, f > 0 ? [[x0, v0], [x1, v0], [x1, v1], [x0, v1]] : [[x1, v0], [x0, v0], [x0, v1], [x1, v1]].map((q) => [u0 + u1 - q[0], q[1]]));
  };
  const hit = (u, v, w, d, h) => { const n = Math.max(1, Math.round(w / 0.7)); for (let k = 0; k < n; k++) { const c = W(u - w / 2 + w * (k + 0.5) / n, 0, v), e = Math.abs(st.tx) * w / n / 2 + Math.abs(st.ix) * d / 2, f = Math.abs(st.tz) * w / n / 2 + Math.abs(st.iz) * d / 2; colliders.push({ minX: c[0] - e, maxX: c[0] + e, minZ: c[2] - f, maxZ: c[2] + f, y0: st.y, y1: st.y + h, role: 'prop' }); } };
  const h2 = LEN / 2;
  // frame and roof
  for (const u of [-h2 + 0.15, -0.95, h2 - 0.15]) { box(u, 0, BACK, 0.11, H, 0.11, STEEL); box(u, 0, BACK, 0.24, 0.03, 0.24, DARK); box(u, H - 0.12, (BACK + FRONT) / 2 - 0.05, 0.07, 0.12, FRONT - BACK - 0.1, STEEL); }
  box(0, H, (BACK + FRONT) / 2 - 0.06, LEN, 0.07, FRONT - BACK + 0.3, ROOF); box(0, H - 0.09, FRONT - 0.02, LEN + 0.04, 0.3, 0.08, BLUE); box(0, H - 0.13, FRONT - 0.02, LEN + 0.04, 0.045, 0.085, DARK); box(0, H - 0.02, BACK - 0.2, LEN, 0.1, 0.05, DARK);
  box(0, H - 0.035, 0.15, LEN - 0.7, 0.03, 0.12, LAMP, glow);
  picture(-1.55, H - 0.075, FRONT + 0.025, 1.75, 0.27, A.name(i)); picture(1.2, H - 0.075, FRONT + 0.025, 2.6, 0.27, A.name(i));
  // light box at the downstream end, glass and route board beside it
  const au = h2 - 0.95; box(au, 0.22, BACK, 1.38, 2.02, 0.17, DARK); picture(au, 0.3, BACK + 0.092, 1.24, 1.86, A.ad(i)); picture(au, 0.3, BACK - 0.092, 1.24, 1.86, A.ad(i + 1), -1); hit(au, BACK, 1.4, 0.2, 2.3);
  const g0 = -h2 + 0.25, g1 = au - 0.72; box((g0 + g1) / 2, 0.42, BACK, g1 - g0, 1.75, 0.02, 0xffffff, glass); box((g0 + g1) / 2, 0.38, BACK, g1 - g0, 0.05, 0.06, STEEL); box((g0 + g1) / 2, 2.17, BACK, g1 - g0, 0.05, 0.06, STEEL); box((g0 + g1) / 2, 1.2, BACK, g1 - g0, 0.09, 0.024, 0xeef3f5); hit((g0 + g1) / 2, BACK, g1 - g0, 0.12, 2.2);
  box(-2.0, 0.98, BACK + 0.04, 1.02, 1.02, 0.04, STEEL); picture(-2.0, 1.02, BACK + 0.066, 0.94, 0.94, A.board(i));
  box(0.1, 2.02, 0.32, 1.66, 0.34, 0.1, DARK); for (const u of [-0.6, 0.8]) box(u, 2.36, 0.32, 0.03, H - 2.36, 0.03, STEEL); picture(0.1, 2.04, 0.375, 1.6, 0.3, A.led(i)); picture(0.1, 2.04, 0.265, 1.6, 0.3, A.led(i), -1);
  // seats with arm rests
  for (let k = 0; k < 3; k++) box(-0.05, 0.44, BACK + 0.2 + k * 0.13, 2.5, 0.04, 0.11, SEAT); for (const u of [-1.2, -0.05, 1.1]) { box(u, 0, BACK + 0.33, 0.06, 0.44, 0.3, DARK); box(u, 0.48, BACK + 0.33, 0.04, 0.18, 0.34, DARK); } hit(-0.05, BACK + 0.33, 2.5, 0.42, 0.5);
  // tactile strip and waiting line
  box(0, 0.002, 1.05, LEN + 1, 0.012, 0.32, TACT);
  // stop pole at the upstream end, waste bin
  const pu = -h2 - 0.42, PV = 1.02; box(pu, 0, PV, 0.07, 2.75, 0.07, STEEL); box(pu, 0, PV, 0.3, 0.05, 0.3, DARK); box(pu, 2.1, PV, 0.74, 0.62, 0.05, BLUE); box(pu, 1.2, PV, 0.52, 0.8, 0.04, DARK); hit(pu, PV, 0.14, 0.14, 2.7);
  for (const f of [1, -1]) { picture(pu, 2.52, PV + f * 0.028, 0.72, 0.16, A.name(i), f); picture(pu, 1.24, PV + f * 0.024, 0.48, 0.72, A.board(i), f); box(pu, 2.18, PV + f * 0.028, 0.34, 0.24, 0.012, 0xffffff); box(pu, 2.27, PV + f * 0.036, 0.27, 0.1, 0.01, BLUE); for (const w of [-0.09, 0.09]) box(pu + w, 2.13, PV + f * 0.03, 0.06, 0.06, 0.014, 0xffffff); }
  box(h2 + 0.3, 0, BACK + 0.1, 0.42, 0.85, 0.36, 0x3f6b52); box(h2 + 0.3, 0.85, BACK + 0.1, 0.46, 0.05, 0.4, DARK); box(h2 + 0.3, 0.62, BACK + 0.285, 0.26, 0.09, 0.012, DARK); hit(h2 + 0.3, BACK + 0.1, 0.42, 0.36, 0.9);
}

/** builds every collected stop; call once, after the last addBusStop() */
export function drawBusStops(ctx) {
  const stops = ctx.busStops || []; if (!stops.length) return;
  const names = stopNames(ctx.plan, stops), A = atlas(names), tiles = new Map(), root = new THREE.Group(), cols = (ctx.colliders ||= []);
  stops.forEach((s, i) => {
    s.name = names[i]; const k = Math.floor(s.x / TILE) + ',' + Math.floor(s.z / TILE);
    if (!tiles.has(k)) tiles.set(k, { solid: new Mesh3(), glow: new Mesh3(), glass: new Mesh3(), tex: new Mesh3(true) }); build(s, i, A, tiles.get(k), cols);
  });
  const M = {
    solid: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.2 }), glow: new THREE.MeshBasicMaterial({ vertexColors: true }),
    glass: new THREE.MeshStandardMaterial({ color: 0xa9cdd6, transparent: true, opacity: 0.24, roughness: 0.08, metalness: 0.3, depthWrite: false }),
    tex: new THREE.MeshStandardMaterial({ map: A.map, emissiveMap: A.map, emissive: 0xffffff, emissiveIntensity: 0.12, roughness: 0.35 }),
  };
  for (const t of tiles.values()) for (const k in t) {
    const m = new THREE.Mesh(t[k].geo(), M[k]); m.matrixAutoUpdate = false; m.castShadow = k === 'solid'; m.receiveShadow = k !== 'glow'; m.userData.noCollide = true; root.add(m); ctx.lod.register(m, { far: k === 'solid' || k === 'tex' ? FAR : 300 });
  }
  ctx.addLayer('busStops', root);
  ctx.onTimeChange((c) => { const n = c.nightFactor ?? 0; M.tex.emissiveIntensity = 0.12 + 0.68 * n; M.glow.color.setScalar(0.6 + 0.4 * n); });
}
