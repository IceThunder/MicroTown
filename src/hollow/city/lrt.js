// City-wide hollow rollout: elevated LRT stations (HOLLOW.md). Parametric builder generalised from the S2 "Kitamachi" sample.
// Called from buildHollowSamples in src/hollow/index.js. Owner: the lrt rollout agent.
//
// Every station is the same structure in a LOCAL frame (lx along the track, lz across it, y up):
//   lz = 0 is the track centre line, the lot (and the ground concourse) lies at negative lz, the street at positive lz.
//   concourse: x X0..X0+46 (hall 30 m | core 16 m), front wall at lz = ZF (lot edge - 2.3 m), 25 m deep; wide stair + escalator + lift
//   inside the core; glazed footbridge from the core landing across the sidewalk to the lot-side platform (portal at x = X0+q).
//   platforms: lz -7.6..-3.6 and 3.6..7.6, x -26..+37 around the platform centre, canopy, benches, LED boards, railings; at the +x end
//   of each platform a stair + escalator climbs 5 m to an enclosed glazed footbridge (天桥) over the tracks.
// Two signed-axis transforms map local -> world: Tc (concourse: sa = dc) and Tp (platform: sa = ds, origin shifted by cp along the
// track), both with lz -> sb (toward the street). Mirrored transforms are fine: faces / skip letters are remapped, signs keep reading.
// See src/hollow/samples/lrtStation.js (lrtLayouts) for the planning step and the exported hooks.
import { cjkFont, S, pair, pick } from '../../core/i18n.js';
import { lrtLayouts } from '../samples/lrtStation.js';
import { patchInterior } from '../materials.js';

const WT = 0.3, HW = 5.6, HK = 13.4;
const CW = 0xd8d5cc, TEAL = 0x1e8a92, CONC = 0xcfcdc6;
const hexNum = (s, d = 0x2fa84f) => { try { return parseInt(String(s).replace('#', ''), 16) || d; } catch { return d; } };

// ------------------------------------------------------------------ local -> world writer
function writer(api, T) {
  const lx = T.sa > 0 ? { e: T.ax === 'x' ? 'e' : 's', w: T.ax === 'x' ? 'w' : 'n' } : { e: T.ax === 'x' ? 'w' : 'n', w: T.ax === 'x' ? 'e' : 's' };
  const lz = T.sb > 0 ? { s: T.ax === 'x' ? 's' : 'e', n: T.ax === 'x' ? 'n' : 'w' } : { s: T.ax === 'x' ? 'n' : 'w', n: T.ax === 'x' ? 's' : 'e' };
  const L = { e: lx.e, w: lx.w, s: lz.s, n: lz.n, u: 'u', d: 'd' };
  const mapL = (s) => { let o = ''; for (const ch of s) o += L[ch] || ch; return o; };
  const rng = (a0, a1, c0, c1) => {
    const A0 = T.Oa + T.sa * a0, A1 = T.Oa + T.sa * a1, C0 = T.Oc + T.sb * c0, C1 = T.Oc + T.sb * c1;
    const a = [Math.min(A0, A1), Math.max(A0, A1)], c = [Math.min(C0, C1), Math.max(C0, C1)];
    return T.ax === 'x' ? [a[0], a[1], c[0], c[1]] : [c[0], c[1], a[0], a[1]];
  };
  return {
    box(name, x0, y0, z0, x1, y1, z1, o) {
      const [wx0, wx1, wz0, wz1] = rng(x0, x1, z0, z1);
      let oo = o;
      if (o && (o.skip || o.uvFace)) { oo = { ...o }; if (o.skip) oo.skip = mapL(o.skip); if (o.uvFace) oo.uvFace = L[o.uvFace]; }
      api.box(name, wx0, y0, wz0, wx1, y1, wz1, oo);
    },
    floor(name, x0, x1, z0, z1, y, c) { const [wx0, wx1, wz0, wz1] = rng(x0, x1, z0, z1); api.floor(name, wx0, wx1, wz0, wz1, y, c); },
    col(x0, x1, z0, z1, y0, y1, role = 'wall') {
      const [wx0, wx1, wz0, wz1] = rng(x0, x1, z0, z1);
      api.addCollider({ minX: wx0, maxX: wx1, minZ: wz0, maxZ: wz1, y0, y1, role });
    },
    rng,
  };
}
/** LRT-only materials: clones of the shared 'wall' / 'metal' (outdoor buildings keep the originals, untouched). Patched like the
 *  hospital interiors so the downward faces (canopies, stair soffits, platform undersides) take the neutral ceiling level, not the brown ground bounce. */
function lrtMats(lib) {
  const m = lib.mats;
  if (!m.lrtWall) {
    m.lrtWall = patchInterior(m.wall.clone());
    m.lrtWall.color.setHex(0xe4edf4);          // cool neutral multiplier: the station's beige vertex colours read as light grey, not brown
    m.lrtMetal = patchInterior(m.metal.clone());
    m.lrtMetal.color.setHex(0xdde4ea);
    m.lrtMetal.metalness = 0.2; m.lrtMetal.roughness = 0.5;
  }
  return m;
}
const tools = (api, T, metal = 'lrtMetal', wall = 'lrtWall') => {
  lrtMats(api.lib);
  const w = writer(api, T);
  return {
    w,
    C: w.col,
    W: (x0, y0, z0, x1, y1, z1, c, o) => w.box(wall, x0, y0, z0, x1, y1, z1, { color: c, ...o }),
    M: (x0, y0, z0, x1, y1, z1, c, o) => w.box(metal, x0, y0, z0, x1, y1, z1, { color: c, ...o }),
    V: (x0, y0, z0, x1, y1, z1, c, o) => w.box('vc', x0, y0, z0, x1, y1, z1, { color: c, ...o }),
    Lm: (x0, y0, z0, x1, y1, z1, c, o) => w.box('lamp', x0, y0, z0, x1, y1, z1, { color: c, ...o }),
    GL: (x0, y0, z0, x1, y1, z1) => w.box('glass', x0, y0, z0, x1, y1, z1, { color: 0xffffff }),
  };
};

// ------------------------------------------------------------------ station info (names, lines, neighbours)
function stationInfo(plan, lay, line = lay.line) {
  const tr = plan.transit, st = lay.st;
  const [main, alt] = pair(st.names || st.name);
  const strip = (s) => String(s).replace(/\s*(Station|Interchange)$/i, '').replace(/[站駅]$/, '');
  const lines = lay.lineIds.map(id => tr.lines.find(l => l.id === id)).filter(Boolean).map(l => ({ id: l.id, names: l.names || l.name, color: l.color, colorN: hexNum(l.color) }));
  const ln = line;
  const ids = ln.stationIds || [], k = ids.indexOf(st.id), n = ids.length;
  const by = (id) => tr.stations.find(s => s.id === id);
  const prevId = k > 0 ? ids[k - 1] : (ln.loop ? ids[n - 1] : null), nextId = k >= 0 && k < n - 1 ? ids[k + 1] : (ln.loop ? ids[0] : null);
  const nb = (id) => { const s = id && by(id); return s ? { names: s.names || s.name, x: s.x, z: s.z } : null; };
  return { main, alt, shortMain: strip(main), shortAlt: strip(alt || ''), lines, primary: lines.find(l => l.id === ln.id) || lines[0], prev: nb(prevId), next: nb(nextId) };
}

// ------------------------------------------------------------------ shell sign atlas (shared by all stations: header 8:1 + facade 4:1 per slot)
const SA = { W: 2048, H: 2048, cw: 512, ch: 192, cols: 4 };
function badges(g, F, lines, x, y, w, h, fs) {
  const n = Math.max(1, Math.min(2, lines.length)), bw = (w - (n - 1) * 8) / n;
  lines.slice(0, 2).forEach((l, i) => {
    const bx = x + i * (bw + 8);
    g.fillStyle = l.color; g.fillRect(bx, y, bw, h); g.fillStyle = '#fff'; g.font = `bold ${fs}px ${F}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(l.id, bx + bw / 2, y + h / 2 + 2, bw - 8);
  });
}
function drawShellSlot(g, F, info, slot) {
  const cx = (slot % SA.cols) * SA.cw, cy = Math.floor(slot / SA.cols) * SA.ch;
  g.save(); g.translate(cx, cy); g.scale(0.5, 0.5);
  g.beginPath(); g.rect(0, 0, 1024, 384); g.clip();
  g.fillStyle = '#0c3f45'; g.fillRect(0, 0, 1024, 384);
  // A: header 1024x128
  g.fillStyle = '#12727a'; g.fillRect(0, 0, 1024, 128);
  g.strokeStyle = '#fff'; g.lineWidth = 5; g.strokeRect(8, 8, 1008, 112);
  g.fillStyle = '#fff'; g.textBaseline = 'middle'; g.textAlign = 'left';
  g.font = `bold 92px ${F}`; g.fillText(info.main, 40, 66, 280);
  if (info.alt) { g.font = `bold 50px ${F}`; g.fillText(info.alt.toUpperCase(), 330, 66, 490); }
  badges(g, F, info.lines, 836, 22, 150, 84, 58);
  // B: facade 1024x256
  g.fillStyle = '#0e6169'; g.fillRect(0, 128, 1024, 256);
  g.strokeStyle = '#fff'; g.lineWidth = 6; g.strokeRect(10, 138, 1004, 236);
  g.fillStyle = '#fff'; g.textAlign = 'center'; g.font = `bold 170px ${F}`; g.fillText(info.main, 430, 248, 560);
  if (info.alt) { g.font = `bold 58px ${F}`; g.fillText(info.alt, 430, 343, 560); }
  badges(g, F, info.lines, 790, 178, 190, 156, 90);
  g.restore();
}
const slotRect = (slot, k) => {      // k 'A' | 'B'
  const x0 = (slot % SA.cols) * SA.cw + 2, y0 = Math.floor(slot / SA.cols) * SA.ch + (k === 'A' ? 1 : 64) + 1, x1 = x0 + SA.cw - 4, y1 = y0 + (k === 'A' ? 62 : 126);
  return [x0 / SA.W, 1 - y1 / SA.H, x1 / SA.W, 1 - y0 / SA.H];
};
function makeShellSigns(ctx, H, infos) {
  const { THREE } = ctx;
  const cv = document.createElement('canvas'); cv.width = SA.W; cv.height = SA.H;
  const g = cv.getContext('2d'), F = cjkFont();
  g.fillStyle = '#0c3f45'; g.fillRect(0, 0, SA.W, SA.H);
  const slots = new Map();
  infos.forEach((it, i) => { slots.set(it.id, i); drawShellSlot(g, F, it.info, i); });
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  const m = new THREE.MeshStandardMaterial({ map: t, emissiveMap: t, emissive: 0xffffff, emissiveIntensity: 0.35, roughness: 0.55 });
  H.lib.mats.lrtSignS = m;
  ctx.onTimeChange?.((c) => { m.emissiveIntensity = 0.3 + 0.5 * c.nightFactor; });
  return slots;
}

// ------------------------------------------------------------------ interior sign atlas (one small texture per station, created when its interior streams in)
// rows in 1024-wide space, drawn at half scale: Cs / Cn platform name boards (8:1), D LED (3:1), F kiosk (8:1), E / G footbridge signs (4:1)
const TH = 1232;
const ROWS = { Cs: [0, 128], Cn: [128, 256], D: [256, 592], F: [592, 720], E: [720, 976], G: [976, 1232] };
const rect = (k) => [0.004, 1 - ROWS[k][1] / TH + 0.004, 0.996, 1 - ROWS[k][0] / TH - 0.004];
const mkSign = (key) => (T, x0, y0, z0, x1, y1, z1, k, face, extra) => T.w.box(key, x0, y0, z0, x1, y1, z1, { color: 0xffffff, uvRect: rect(k), uvFace: face, uvOther: [0.01, 0.99], ...extra });
function intSigns(api, L) {
  const key = L.key, { THREE, lib } = api;
  if (lib.mats[key]) return key;
  const info = L.info, F = cjkFont();
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = TH / 2;
  const g = cv.getContext('2d');
  g.scale(0.5, 0.5);
  g.fillStyle = '#0c3f45'; g.fillRect(0, 0, 1024, TH);
  const cell = (k, bg) => { const [a, b] = ROWS[k]; g.fillStyle = bg; g.fillRect(0, a, 1024, b - a); return [a, b]; };
  const pr = info.primary || { id: '', color: '#2fa84f', names: '' };
  const lineName = pick(pr.names);
  // neighbour names left / right of a board seen from a platform (u of a neighbour = side along the platform)
  const up = (nb) => nb ? L.ds * ((L.axis === 'x' ? nb.x : nb.z) - L.pc) : 0;
  const nbs = [info.prev, info.next].filter(Boolean).sort((a, b) => up(a) - up(b));
  const side = (flip) => { const l = nbs[flip ? nbs.length - 1 : 0], r = nbs[flip ? 0 : nbs.length - 1]; return nbs.length > 1 ? [l, r] : (up(nbs[0]) < 0) !== flip ? [nbs[0], null] : [null, nbs[0]]; };
  for (const [k, flip] of [['Cs', false], ['Cn', true]]) {
    const [a] = cell(k, '#f4f4f0');
    g.fillStyle = pr.color; g.fillRect(0, a, 1024, 16);
    g.fillStyle = '#16191c'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `bold 66px ${F}`;
    g.fillText(info.shortAlt ? info.shortMain + '  ' + info.shortAlt : info.shortMain, 512, a + 74, 520);
    const [l, r] = side(flip);
    g.font = `bold 34px ${F}`;
    if (l) { g.textAlign = 'left'; g.fillText('◀ ' + pick(l.names), 24, a + 74, 230); }
    if (r) { g.textAlign = 'right'; g.fillText(pick(r.names) + ' ▶', 1000, a + 74, 230); }
  }
  { const [a] = cell('D', '#050607');
    g.textBaseline = 'middle'; g.fillStyle = '#ffb000'; g.textAlign = 'left'; g.font = `bold 96px ${F}`; g.fillText(lineName + ' ' + pr.id, 40, a + 80, 940);
    const to = info.next || info.prev, tz = to && to.names ? to.names : null;
    g.font = `bold 84px ${F}`;
    g.fillText(tz ? S('往 ' + tz.zh + ' 方向', 'To ' + (tz.en || tz.zh), (tz.ja || tz.zh) + '方面') : '', 40, a + 190, 940);
    g.fillText(S('下一班 3分钟', 'Next 3 min', '次発 3分'), 40, a + 290, 940);
    g.fillStyle = '#4cd964'; g.textAlign = 'right'; g.font = `bold 60px ${F}`; g.fillText(S('可以上车', 'Now boarding', 'ご乗車できます'), 1000, a + 60, 560); }
  { const [a] = cell('F', '#d9822b'); g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `bold 78px ${F}`; g.fillText(S('小卖部', 'KIOSK', '売店'), 512, a + 68); }
  { const [a, b] = cell('E', '#0e6169');
    g.strokeStyle = '#fff'; g.lineWidth = 6; g.strokeRect(10, a + 10, 1004, b - a - 20);
    g.fillStyle = '#fff'; g.textAlign = 'left'; g.textBaseline = 'middle'; g.font = `bold 120px ${F}`; g.fillText('↑', 50, a + 128);
    g.font = `bold 84px ${F}`; g.fillText(S('往 站厅 出口 方向', 'To Concourse / Exit', '改札・出口方面'), 190, a + 88, 800);
    g.font = `bold 66px ${F}`; g.fillStyle = '#ffd24a'; g.fillText(S('出口', 'Exit', '出口') + '  EXIT', 190, a + 190, 800); }
  { const [a, b] = cell('G', '#12727a');
    g.strokeStyle = '#fff'; g.lineWidth = 6; g.strokeRect(10, a + 10, 1004, b - a - 20);
    g.fillStyle = '#fff'; g.textAlign = 'left'; g.textBaseline = 'middle'; g.font = `bold 120px ${F}`; g.fillText('↓', 50, a + 128);
    g.font = `bold 84px ${F}`; g.fillText(S('往 对侧站台', 'To opposite platform', '反対側ホームへ'), 190, a + 88, 800);
    g.font = `bold 60px ${F}`; g.fillStyle = '#ffd24a'; g.fillText(lineName + ' ' + pr.id, 190, a + 190, 800); }
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  const m = new THREE.MeshStandardMaterial({ map: t, emissiveMap: t, emissive: 0xffffff, emissiveIntensity: 0.35, roughness: 0.55 });
  lib.mats[key] = m;
  api.ctx.onTimeChange?.((c) => { m.emissiveIntensity = 0.3 + 0.5 * c.nightFactor; });
  return key;
}

// ------------------------------------------------------------------ geometry
function geom(L) {
  const { X0, q, ZF, h, cp, dc, ds } = L;
  const G = {
    X0, XK: X0 + 30, X1: X0 + 46, DX: X0 + 22.5, ZF, ZB: ZF - 25, bxc: X0 + q, h, PT: h + 0.95, PB: h - 1.4,
    ac: { ax: L.axis, Oa: L.Oa, Oc: L.Oc, sa: dc, sb: L.sb },
    ap: { ax: L.axis, Oa: L.Oa + cp, Oc: L.Oc, sa: ds, sb: L.sb },
  };
  G.bxP = ds * (dc * G.bxc - cp);       // footbridge portal centre in platform coordinates
  G.gaps = [];
  const X = L.cross;
  if (X) {   // upper crossing line (own deck level): platforms on top of the lower one, a stair + landing on each side joins the two levels
    const Oap = L.Oa + cp;
    G.hu = X.h; G.PTu = X.h + 0.95; G.PBu = X.h - 1.4;
    const uc = X.ds * (L.Oc - X.Oa);                     // lower track line in the upper platform's coordinates
    const NS = Math.ceil((G.PTu - G.PT) / 0.19), RUN = 0.30, u0s = uc + 7.6, uend = u0s + NS * RUN;
    G.up = { NS, RUN, u0s, uend, rise: (G.PTu - G.PT) / NS };
    G.gapsB = [[uend - 0.3, uend + 2.3]];
    // lanes of the stairs (upper platform lz +-[7.7, 9.7]) in the lower platform's frame: openings in its street-side outer rail
    for (const sg of [-1, 1]) { const w0 = X.Oc + sg * 7.7, w1 = X.Oc + sg * 9.7, a = ds * (w0 - Oap), b = ds * (w1 - Oap); G.gaps.push([Math.min(a, b), Math.max(a, b)]); }
    G.bp = { ax: X.axis, Oa: X.Oa, Oc: X.Oc, sa: X.ds, sb: 1 };
  }
  return G;
}

function bounds(L, G) {
  const pts = [];
  const add = (T, x0, x1, z0, z1) => { const w = writer({}, T).rng(x0, x1, z0, z1); pts.push(w); };
  add(G.ac, G.X0 - 0.5, G.X1 + 0.5, G.ZB - 0.5, G.ZF + 0.6);
  add(G.ac, G.bxc - 2.5, G.bxc + 2.5, G.ZF, -7.6);
  add(G.ap, -27, 38, -8.6, 8.6);
  if (G.bp) add(G.bp, -27, 38, -10.6, 10.6);
  return {
    minX: Math.min(...pts.map(p => p[0])) - 1, maxX: Math.max(...pts.map(p => p[1])) + 1,
    minZ: Math.min(...pts.map(p => p[2])) - 1, maxZ: Math.max(...pts.map(p => p[3])) + 1, y0: 0, y1: (G.PTu || G.PT) + 9,
  };
}

/** interval [a,b] minus the intervals in `cuts` -> list of pieces */
function sub(a, b, cuts) {
  let r = [[a, b]];
  for (const [c0, c1] of cuts) { const n = []; for (const [x, y] of r) { if (c1 <= x || c0 >= y) n.push([x, y]); else { if (c0 > x) n.push([x, c0]); if (c1 < y) n.push([c1, y]); } } r = n; }
  return r.filter(([x, y]) => y - x > 0.05);
}

/** one pair of side platforms + stairs + footbridge over the tracks, in the platform frame (track at lz 0, platform x -26..37).
 *  o: PT, PB, lc (accent colour), bxP (concourse footbridge portal, or null), gaps (intervals with openings in the outer rail, no column / bench; only on
 *  side gapSg (+1 street side, 0 = both)), cut (unused: interval of the platform to omit) */
function platformShell(p, o) {
  const { PT, PB, lc, bxP, gaps, cut, gapSg = 0 } = o;
  const gapsOf = (sg) => (gapSg === 0 || gapSg === sg ? gaps : []);
  const { W: PW, M: PM, GL: PGL, C: PC } = p;
  const XA = -26, XB = 26, XE = 37;
  const cuts = cut ? [cut] : [], cuts14 = cut ? [[cut[0] - 1.4, cut[1] + 1.4]] : [];
  const nearGap = (u, m, sg) => gapsOf(sg).some(g => u > g[0] - m && u < g[1] + m) || (cut && u > cut[0] - m && u < cut[1] + m);
  for (const sg of [-1, 1]) {
    const za = sg < 0 ? -7.6 : 3.6, zb = sg < 0 ? -3.6 : 7.6;
    for (const [a, b] of sub(XA, XE, cuts)) { PW(a, PB, za, b, PT, zb, 0xc9c7bf, { top: 0xd9d6cc }); PC(a, b, za, zb, PB, PT, 'floor'); }
    const ya = sg < 0 ? -4.1 : 3.6, yb = sg < 0 ? -3.6 : 4.1;
    for (const [a, b] of sub(XA, XB, cuts)) PW(a, PT, ya, b, PT + 0.02, yb, 0xf2c218, { top: 0xf2c218, skip: 'dnsewn' });     // edge safety line
    // canopy
    const ca = sg < 0 ? -8.2 : 3.9, cb = sg < 0 ? -3.9 : 8.2;
    for (const [a, b] of sub(-23, 23, cuts14)) {
      PM(a, PT + 3.4, ca, b, PT + 3.7, cb, 0xeef0f1, { top: 0xcfd3d6 });
      PM(a, PT + 3.2, sg < 0 ? ca : cb - 0.3, b, PT + 3.7, sg < 0 ? ca + 0.3 : cb, lc);
    }
    const zc = sg * 7.2;
    for (let u = -20; u <= 20; u += 8) {
      if (sg < 0 && bxP !== null && Math.abs(u - bxP) < 3.2) continue;
      if (nearGap(u, 0.6, sg)) continue;
      PM(u - 0.15, PT, zc - 0.15, u + 0.15, PT + 3.4, zc + 0.15, 0x5d6269); PC(u - 0.15, u + 0.15, zc - 0.15, zc + 0.15, PT, PT + 3.4);
    }
    // outer railing (glass + rail) with the footbridge gap on the lot side and gaps where the crossing line's platform arms join; end rails
    const rz0 = sg < 0 ? -7.6 : 7.3, rz1 = sg < 0 ? -7.3 : 7.6;
    const rc = [...cuts, ...gapsOf(sg)]; if (sg < 0 && bxP !== null) rc.push([bxP - 1.7, bxP + 1.7]);
    for (const [a, b] of sub(XA, XE, rc)) {
      PGL(a, PT + 0.1, rz0 + 0.1, b, PT + 1.05, rz1 - 0.1); PM(a, PT + 1.05, rz0 + 0.07, b, PT + 1.15, rz1 - 0.07, 0x2a2d30);
      PC(a, b, rz0, rz1, PT, PT + 1.15);
    }
    PGL(XA + 0.1, PT + 0.1, Math.min(za, zb) + 0.05, XA + 0.2, PT + 1.05, Math.max(za, zb) - 0.05); PC(XA, XA + 0.3, za, zb, PT, PT + 1.15);
  }
  // ---- track-side railings (platform edges XB..XE) + platform end rails: nobody can step onto the tracks
  for (const sg of [-1, 1]) {
    const ea = sg < 0 ? -3.75 : 3.6, eb = sg < 0 ? -3.6 : 3.75, rx0 = 24;
    PGL(rx0, PT + 0.1, ea + 0.05, XE, PT + 1.05, eb - 0.05); PM(rx0, PT + 1.05, ea, XE, PT + 1.15, eb, 0x2a2d30); PC(rx0, XE, ea, eb, PT, PT + 1.15);
    const za = sg < 0 ? -7.6 : 3.6, zb = sg < 0 ? -3.6 : 7.6;
    PGL(XE - 0.2, PT + 0.1, za + 0.1, XE - 0.1, PT + 1.05, zb - 0.1); PM(XE - 0.27, PT + 1.05, za, XE - 0.03, PT + 1.15, zb, 0x2a2d30); PC(XE - 0.3, XE, za, zb, PT, PT + 1.15);
  }
  // ---- platform stairs + escalators (+x end of each platform) up to the footbridge deck 5 m above the platform
  const YD = PT + 5, bx0 = 32.1, bx1 = 35.6, xs = 24;
  const N = Math.ceil(5 / 0.19), rise = 5 / N, run = (bx0 - xs) / N;
  const top = (k) => PT + rise * (k + 1);
  for (const sg of [-1, 1]) {
    const zr = (d0, d1) => sg < 0 ? [-d1, -d0] : [d0, d1];
    const [sa, sb] = zr(5.2, 7.2), [ea, eb] = zr(4.0, 5.0);
    for (let k = 0; k < N; k++) {
      const x0 = xs + k * run, x1 = x0 + run, y = top(k), sk = k < N - 1 ? 'de' : 'd';
      PW(x0, PT, sa, x1, y, sb, 0x6b6e72, { top: k % 2 ? 0xd3d4d2 : 0xe2e2df, skip: sk }); PC(x0, x1, sa, sb, PT, y, 'stair');
      PM(x0, PT, ea, x1, y, eb, 0x4a4f54, { top: k % 2 ? 0x9aa0a6 : 0x7b8187, skip: sk }); PC(x0, x1, ea, eb, PT, y, 'stair');
    }
    for (let k = 0; k < N; k += 4) {
      const k1 = Math.min(N - 1, k + 3), x0 = xs + k * run, x1 = xs + (k1 + 1) * run, y1 = top(k1) + 0.95;
      for (const [d0, d1, glass] of [[7.2, 7.4, true], [5.0, 5.2, true], [3.85, 4.0, false]]) {
        const [a, b] = zr(d0, d1);
        if (glass) { PGL(x0, PT + 0.1, a + 0.05, x1, y1 - 0.05, b - 0.05); PM(x0, y1 - 0.05, a, x1, y1 + 0.05, b, 0x2a2d30); }
        else { PM(x0, PT, a, x1, y1 - 0.05, b, 0x1d2023, { skip: 'd' }); PM(x0, y1 - 0.05, a - 0.02, x1, y1 + 0.05, b + 0.02, 0x111315); }
        PC(x0, x1, a, b, PT, y1 + 0.05);
      }
    }
  }
  // ---- footbridge (天桥) over the tracks: deck, enclosed glazed walls (stair openings on the west side), roof, columns
  const bz0 = -7.6, bz1 = 7.6, YG = YD + 3.1;
  PW(bx0, YD - 0.5, bz0, bx1, YD, bz1, 0x9a9d9e, { top: 0x5b5e60 }); PC(bx0, bx1, bz0, bz1, YD - 0.5, YD, 'floor');
  PW(bx0 - 0.15, YG, bz0 - 0.1, bx1 + 0.15, YG + 0.3, bz1 + 0.1, 0xe9eef0, { top: 0xaaa9a3 });
  const wall = (x0, x1, z0, z1) => {      // knee wall + glass + head rail
    PW(x0, YD, z0, x1, YD + 0.9, z1, 0xb9b6ae); PGL(x0 + 0.04, YD + 0.9, z0, x1 - 0.04, YG, z1); PM(x0, YG - 0.12, z0, x1, YG, z1, 0x2a2d30);
    PC(x0, x1, z0, z1, YD, YG);
  };
  wall(bx1 - 0.2, bx1, bz0, bz1);                              // far wall
  wall(bx0, bx0 + 0.2, -3.85, 3.85);                            // near wall over the tracks
  wall(bx0, bx0 + 0.2, bz0, -7.2); wall(bx0, bx0 + 0.2, 7.2, bz1);   // corner posts (stair openings between)
  wall(bx0, bx1, bz0, bz0 + 0.2); wall(bx0, bx1, bz1 - 0.2, bz1);             // end caps
  for (const sg of [-1, 1]) {      // header over each stair opening
    const zo0 = sg < 0 ? -7.2 : 3.85, zo1 = sg < 0 ? -3.85 : 7.2;
    PW(bx0, YD + 2.4, zo0, bx0 + 0.2, YG, zo1, TEAL);
    const zc = sg * 7.35; PM(bx1 - 0.5, PT, zc - 0.25, bx1 - 0.1, YD - 0.5, zc + 0.25, 0x5d6269); PC(bx1 - 0.5, bx1 - 0.1, zc - 0.25, zc + 0.25, PT, YD - 0.5);
  }
  for (let z = bz0 + 3.5; z < bz1 - 1; z += 3.5) PM(bx0, YG - 0.14, z - 0.06, bx1, YG, z + 0.06, 0x2a2d30, { skip: 'u' });   // ceiling ribs
}

/** stairs from the lower platform's street-side edge up to the upper platform (upper frame: lanes lz +-[7.7, 9.7] beside each upper platform, rising along +x
 *  to a landing next to the upper platform's outer edge; opening in its outer rail there). Risers <= 0.19 m, 'stair' colliders. */
function upStairs(t, G) {
  const { W, M, GL, C } = t, { NS, RUN, u0s, uend, rise } = G.up, PTl = G.PT, PTu = G.PTu;
  for (const sg of [-1, 1]) {
    const z0 = sg > 0 ? 7.7 : -9.7, z1 = sg > 0 ? 9.7 : -7.7;
    for (let k = 0; k < NS; k++) {
      const x0 = u0s + k * RUN, x1 = x0 + RUN, y = PTl + rise * (k + 1);
      W(x0, PTl, z0, x1, y, z1, 0x6b6e72, { top: k % 2 ? 0xd3d4d2 : 0xe2e2df, skip: k < NS - 1 ? 'de' : 'd' }); C(x0, x1, z0, z1, PTl, y, 'stair');
    }
    // landing joined to the upper platform (z 7.6 / -7.6 edge)
    const lz0 = sg > 0 ? 7.6 : -9.7, lz1 = sg > 0 ? 9.7 : -7.6;
    W(uend, PTl, lz0, uend + 2, PTu, lz1, 0x9a9d9e, { top: 0xbab8b0 }); C(uend, uend + 2, lz0, lz1, PTl, PTu, 'floor');
    // outer balustrade along the flight (chunks of 4 steps) and around the landing
    const oz0 = sg > 0 ? 9.7 : -9.9, oz1 = sg > 0 ? 9.9 : -9.7;
    for (let k = 0; k < NS; k += 4) {
      const k1 = Math.min(NS - 1, k + 3), x0 = u0s + k * RUN, x1 = u0s + (k1 + 1) * RUN, y0 = PTl + rise * (k + 1) - 0.05, y1 = PTl + rise * (k1 + 1) + 0.95;
      GL(x0, y0, oz0 + 0.05, x1, y1 - 0.05, oz1 - 0.05); M(x0, y1 - 0.05, oz0, x1, y1 + 0.05, oz1, 0x2a2d30); C(x0, x1, oz0, oz1, PTl, y1 + 0.05);
    }
    GL(uend, PTu + 0.1, oz0 + 0.05, uend + 2, PTu + 1.05, oz1 - 0.05); M(uend, PTu + 1.05, oz0, uend + 2, PTu + 1.15, oz1, 0x2a2d30); C(uend, uend + 2, oz0, oz1, PTu, PTu + 1.15);
    const ez0 = sg > 0 ? 7.6 : -9.9, ez1 = sg > 0 ? 9.9 : -7.6;
    GL(uend + 1.9, PTu + 0.1, ez0, uend + 2, PTu + 1.05, ez1); M(uend + 1.85, PTu + 1.05, ez0, uend + 2.05, PTu + 1.15, ez1, 0x2a2d30); C(uend + 1.85, uend + 2.05, ez0, ez1, PTu, PTu + 1.15);
  }
}

// ---- shell
function shell(api, L, G, slot) {
  const { X0, XK, X1, ZF, ZB, DX, PT, PB, bxc, bxP } = G;
  // shell: metal parts share the 'wall' material (one draw call less per 480 m chunk); the interior keeps the shiny 'metal'
  const c = tools(api, G.ac, 'lrtWall'), p = tools(api, G.ap, 'lrtWall');
  const { W, M, GL, C } = c;
  const lc = L.info.primary ? L.info.primary.colorN : 0x2fa84f;
  const XP = XK - WT;     // partition wall x0

  // ---- ground concourse: floor slab, back / side walls, roofs
  W(X0, 0, ZB, X1, 0.2, ZF, 0x8e8f8c, { top: 0xb9b7b0 }); C(X0, X1, ZB, ZF, 0, 0.2, 'floor');
  W(X0, 0.2, ZB, XK, HW, ZB + WT, CW); C(X0, XK, ZB, ZB + WT, 0.2, HW);
  W(XK, 0.2, ZB, X1, HK, ZB + WT, CW); C(XK, X1, ZB, ZB + WT, 0.2, HK);
  W(X0, 0.2, ZB + WT, X0 + WT, HW, ZF, CW); C(X0, X0 + WT, ZB + WT, ZF, 0.2, HW);
  W(X1 - WT, 0.2, ZB + WT, X1, HK, ZF, CW); C(X1 - WT, X1, ZB + WT, ZF, 0.2, HK);
  W(X0, HW - 0.3, ZB, XK, HW, ZF, 0x9a9d9e, { top: 0xb4b4b0 });             // hall roof slab
  W(XK, HK - 0.3, ZB, X1, HK, ZF, 0x9a9d9e, { top: 0xb4b4b0 });             // core roof slab
  W(XP, HW, ZB + WT, XK, HK - 0.3, ZF, CW);                                  // core west wall above the hall roof
  W(XP, 0.2, ZF - 10.3, XK, HW, ZF - WT, CW); C(XP, XK, ZF - 10.3, ZF - WT, 0.2, HW);   // partition: unpaid hall | core (paid side open)
  // glass front of the hall: door opening 6 m wide (DX +- 3), knee wall, glass, mullions, header; collider = whole wall except the door
  for (const [a, b] of [[X0 + WT, DX - 3], [DX + 3, XP]]) {
    W(a, 0.2, ZF - WT, b, 0.8, ZF, CONC); W(a, 4.5, ZF - WT, b, HW, ZF, TEAL);
    GL(a + 0.05, 0.8, ZF - 0.2, b - 0.05, 4.5, ZF - 0.1);
    const n = Math.max(1, Math.round((b - a) / 3.2));
    for (let i = 0; i <= n; i++) { const x = a + (b - a) * i / n; M(x - 0.09, 0.8, ZF - WT, x + 0.09, 4.5, ZF, 0x2a2d30); }
    C(a, b, ZF - WT, ZF, 0.2, HW);
  }
  W(X0, 0.2, ZF - WT, X0 + WT, HW, ZF, CW);
  W(DX - 3, 3.5, ZF - WT, DX + 3, HW, ZF, TEAL); C(DX - 3, DX + 3, ZF - WT, ZF, 3.5, HW);
  M(DX - 3.1, 0.2, ZF - WT, DX - 2.9, 3.5, ZF, 0x2a2d30); M(DX + 2.9, 0.2, ZF - WT, DX + 3.1, 3.5, ZF, 0x2a2d30);
  // station name board on the hall roof (8:1, ~26 m wide) + the big facade board on the core (4:1)
  const sx0 = X0 + 2, sx1 = XK - 2;
  c.w.box('lrtSignS', sx0, HW + 0.1, ZF - 1.0, sx1, HW + 0.1 + (sx1 - sx0) / 8, ZF - 0.8, { color: 0xffffff, uvRect: slotRect(slot, 'A'), uvFace: 's', uvOther: [0.01, 0.99] });
  for (const x of [sx0 + 0.5, (sx0 + sx1) / 2, sx1 - 0.8]) M(x, HW, ZF - 1.05, x + 0.3, HW + 0.12, ZF - 0.75, 0x44484d);
  // ---- core: solid landing mass up to the platform level (its top is the walkable landing), glazed front above, front board
  W(XK, 0.2, ZF - 5.3, X1, PT, ZF, CONC, { top: 0xdedcd4 }); C(XK, X1, ZF - 5.3, ZF, 0.2, PT, 'floor');
  const bw = X1 - XK - 2.4;
  c.w.box('lrtSignS', XK + 1.2, 2.2, ZF, X1 - 1.2, 2.2 + bw / 4, ZF + 0.25, { color: 0xffffff, uvRect: slotRect(slot, 'B'), uvFace: 's', uvOther: [0.01, 0.99] });
  const bo0 = bxc - 2, bo1 = bxc + 2;      // bridge portal in the glazed upper front
  for (const [a, b] of [[XK, bo0], [bo1, X1 - WT]]) {
    GL(a, PT, ZF - 0.2, b, HK - 1.0, ZF - 0.1); C(a, b, ZF - WT, ZF, PT, HK);
    W(a, PT, ZF - WT, b, PT + 0.15, ZF, 0x777a7c);
  }
  W(XK, HK - 1.0, ZF - WT, X1, HK, ZF, TEAL); W(bo0, 12.4, ZF - WT, bo1, HK - 1.0, ZF, TEAL);
  for (const x of [XK + 3, bo0 - 0.1, bo1 + 0.1, X1 - 3.4]) M(x - 0.1, PT, ZF - WT, x + 0.1, HK - 1.0, ZF, 0x2a2d30);

  // ---- footbridge (天桥): concourse landing -> lot-side platform, enclosed, glazed, walkable
  const zb0 = -7.6;
  W(bo0, PT - 0.5, ZF, bo1, PT, zb0, 0x9a9d9e, { top: 0xbab8b0 }); C(bo0 + WT, bo1 - WT, ZF, zb0, PT - 0.5, PT, 'floor');
  for (const [a, b] of [[bo0, bo0 + WT], [bo1 - WT, bo1]]) {
    W(a, PT, ZF, b, PT + 0.9, zb0, 0xb9b6ae); GL(a + 0.05, PT + 0.9, ZF, b - 0.05, 12.4, zb0);
    M(a, 12.4, ZF, b, 12.55, zb0, 0x2a2d30); C(a, b, ZF, zb0, PT, 12.7);
  }
  W(bo0, 12.4, ZF, bo1, 12.7, zb0, 0xe9eef0, { top: 0xaaa9a3 });
  for (let z = ZF + 1.5; z < zb0 - 1; z += 3.5) M(bo0, PT + 0.9, z - 0.08, bo1, 12.4, z + 0.08, 0xe9eef0, { skip: 'dn' });

  platformShell(p, { PT, PB, lc, bxP, gaps: G.gaps, cut: null, gapSg: 1 });
  if (G.bp) {   // upper line: its own platform pair at deck level + the two stairs down to the lower platform
    const bw = tools(api, G.bp, 'lrtWall');
    platformShell(bw, { PT: G.PTu, PB: G.PBu, lc: L.cross.info.primary ? L.cross.info.primary.colorN : lc, bxP: null, gaps: G.gapsB, cut: null, gapSg: 0 });
    upStairs(bw, G);
  }
}

// ---- interior (streams)
function interior(api, L, G) {
  const { X0, XK, X1, ZF, ZB, DX, PT, bxc, bxP } = G;
  const c = tools(api, G.ac), p = tools(api, G.ap);
  const { V, M, Lm: LL, GL, C } = c;
  const sigKey = intSigns(api, { key: 'lrtSignI:' + L.st.id, info: L.info, axis: L.axis, ds: L.ds, pc: L.Oa + L.cp });
  const sign = mkSign(sigKey);
  const hx0 = X0 + WT, hx1 = XK - WT, cx0 = XK, cx1 = X1 - WT, zN = ZB + WT, zS = ZF - WT;
  const GATE_Z = ZF - 10;

  // floors: 3 m checker in the hall, plain in the core, tactile guide strip door -> gates
  for (let x = hx0, i = 0; x < hx1 - 0.01; x += 3, i++) for (let z = zN, j = 0; z < zS - 0.01; z += 3, j++)
    c.w.floor('vc', x, Math.min(hx1, x + 3), z, Math.min(zS, z + 3), 0.203, (i + j) % 2 ? 0xd6d3ca : 0xbfbcb2);
  c.w.floor('vc', cx0, cx1, zN, ZF - 5.3, 0.203, 0xc9c6bc);
  c.w.floor('vc', DX - 0.6, DX + 0.6, GATE_Z + 0.4, zS, 0.206, 0xe8c02a);
  c.w.floor('vc', DX - 0.6, DX + 0.6, zN, GATE_Z - 0.4, 0.206, 0xe8c02a);
  // ceiling lights (hall + core)
  for (let x = hx0 + 3; x < hx1 - 1; x += 5) for (let z = zN + 3; z < zS - 1; z += 5) LL(x - 0.8, HW - 0.34, z - 0.4, x + 0.8, HW - 0.3, z + 0.4, 0xfff4e0, { skip: 'unsew' });
  for (let x = cx0 + 3; x < cx1 - 1; x += 5) for (const z of [zN + 3, zN + 8]) LL(x - 0.8, HK - 0.34, z - 0.4, x + 0.8, HK - 0.3, z + 0.4, 0xfff4e0, { skip: 'unsew' });

  // ticket machines along the glass front (facing into the hall)
  for (const mx of [DX - 14, DX - 11.8, DX - 9.6, DX - 7.4, DX + 4.4]) {
    M(mx - 0.5, 0.2, zS - 0.7, mx + 0.5, 1.85, zS, 0x31506a, { skip: 'dns' });
    LL(mx - 0.38, 1.05, zS - 0.72, mx + 0.38, 1.55, zS - 0.7, 0x9fe0ff, { skip: 'udsew' });
    M(mx - 0.3, 0.85, zS - 0.8, mx + 0.3, 0.95, zS - 0.7, 0x1b2733, { skip: 'd' });
    C(mx - 0.5, mx + 0.5, zS - 0.8, zS, 0.2, 1.85, 'prop');
  }
  // gate row: 6 pillars, 5 gaps of 1.6 m; fences either side
  const gx0 = DX - 5.5;
  for (let i = 0; i < 6; i++) {
    const a = gx0 + i * 2.1;
    M(a, 0.2, GATE_Z - 0.6, a + 0.5, 1.15, GATE_Z + 0.6, 0xcfd3d6, { skip: 'd' });
    LL(a + 0.1, 1.15, GATE_Z - 0.4, a + 0.4, 1.17, GATE_Z + 0.4, 0x44dd77, { skip: 'dnsew' });
    C(a, a + 0.5, GATE_Z - 0.6, GATE_Z + 0.6, 0.2, 1.15, 'prop');
  }
  for (const [a, b] of [[hx0, gx0], [gx0 + 5 * 2.1 + 0.5, hx1]]) {
    M(a, 0.2, GATE_Z - 0.1, b, 1.1, GATE_Z + 0.1, 0xcfd3d6, { skip: 'd' }); GL(a, 1.1, GATE_Z - 0.05, b, 1.5, GATE_Z + 0.05);
    C(a, b, GATE_Z - 0.1, GATE_Z + 0.1, 0.2, 1.5);
  }
  // kiosk on the west wall (unpaid side): counter window toward the street
  { const a = X0 + 1.2, b = X0 + 6.2, z0 = ZF - 8.9, z1 = ZF - 5.3;
    V(a, 0.2, z0, b, 2.7, z1, 0x2a7f86, { skip: 'd' });
    V(a - 0.1, 1.0, z1 - 0.05, b + 0.1, 1.1, z1 + 0.5, 0xe8e4dc);
    GL(a + 0.3, 1.1, z1 - 0.02, b - 0.3, 2.3, z1 - 0.01);
    for (let i = 0; i < 6; i++) V(a + 0.5 + i * 0.7, 1.1, z1 + 0.05, a + 0.9 + i * 0.7, 1.1 + 0.2 + (i % 3) * 0.08, z1 + 0.35, [0xd9534f, 0xe3b341, 0x56b06e, 0x4f8fd9, 0xb06ac9, 0xe07a3c][i], { skip: 'd' });
    LL(a + 0.2, 2.4, z1 - 0.03, b - 0.2, 2.5, z1 + 0.01, 0xffe9b8, { skip: 'udnew' });
    sign(c, a, 2.7, z1 - 0.05, b, 2.7 + (b - a) / 8, z1 + 0.05, 'F', 's');
    C(a, b + 0.1, z0, z1 + 0.5, 0.2, 2.7, 'prop'); }
  // paid hall: benches, planters, advert lightboxes on the back wall
  for (const bx of [X0 + 4, X0 + 8, X0 + 12]) {
    V(bx, 0.2, zN + 0.3, bx + 2.4, 0.5, zN + 0.85, 0x6a4a30, { skip: 'd' }); V(bx, 0.5, zN + 0.3, bx + 2.4, 0.95, zN + 0.38, 0x6a4a30);
    C(bx, bx + 2.4, zN + 0.3, zN + 0.85, 0.2, 0.95, 'prop');
  }
  for (let i = 0; i < 5; i++) { const x = X0 + 4 + i * 4.4; LL(x, 1.2, zN, x + 2.2, 2.7, zN + 0.06, [0xffd9a0, 0xa0d9ff, 0xc9ffa0, 0xffa0c9, 0xfff0a0][i], { skip: 'nsewd' }); }
  for (const px of [DX - 3.6, DX + 3.6]) { V(px - 0.4, 0.2, zS - 1.2, px + 0.4, 0.8, zS - 0.4, 0x6b4a2f); V(px - 0.5, 0.8, zS - 1.3, px + 0.5, 1.5, zS - 0.3, 0x3f8f4a); C(px - 0.5, px + 0.5, zS - 1.3, zS - 0.3, 0.2, 1.5, 'prop'); }

  // ---- vertical circulation: wide stair + escalator + lift
  const N = Math.ceil((PT - 0.2) / 0.19), rise = (PT - 0.2) / N, run = 0.3, zs = zN + 3.8;
  const sx0 = bxc - 2.1, sx1 = bxc + 2.1, ex0 = bxc + 2.7, ex1 = ex0 + 1.9;
  const top = (k) => 0.2 + rise * (k + 1);
  for (let k = 0; k < N; k++) {
    const z0 = zs + k * run, z1 = z0 + run, y = top(k);
    V(sx0, 0.2, z0, sx1, y, z1, 0x6b6e72, { top: k % 2 ? 0xd3d4d2 : 0xe2e2df, skip: k < N - 1 ? 'ds' : 'd' });
    C(sx0, sx1, z0, z1, 0.2, y, 'stair');
    M(ex0 + 0.2, 0.2, z0, ex1 - 0.2, y, z1, 0x4a4f54, { top: k % 2 ? 0x9aa0a6 : 0x7b8187, skip: k < N - 1 ? 'dsew' : 'dew' });
    C(ex0 + 0.2, ex1 - 0.2, z0, z1, 0.2, y, 'stair');
  }
  // balustrades / skirts in chunks of 4 steps (stepped), colliders follow
  for (let k = 0; k < N; k += 4) {
    const k1 = Math.min(N - 1, k + 3), z0 = zs + k * run, z1 = zs + (k1 + 1) * run, y0 = top(k) - 0.05, y1 = top(k1) + 0.95;
    for (const [a, b] of [[sx0, sx0 + 0.2], [sx1 - 0.2, sx1]]) {
      GL(a + 0.05, y0, z0, b - 0.05, y1 - 0.05, z1); M(a, y1 - 0.05, z0, b, y1 + 0.05, z1, 0x2a2d30, { skip: 'd' });
      C(a, b, z0, z1, 0.2, y1 + 0.05);
    }
    for (const [a, b] of [[ex0, ex0 + 0.2], [ex1 - 0.2, ex1]]) {
      M(a, 0.2, z0, b, y1 - 0.25, z1, 0x1d2023, { skip: 'd' }); LL(a + 0.04, y1 - 0.25, z0, b - 0.04, y1 - 0.2, z1, 0x7fd0ff, { skip: 'dnsew' });
      M(a - 0.02, y1 - 0.2, z0, b + 0.02, y1 + 0.05, z1, 0x111315, { skip: 'd' });
      C(a, b, z0, z1, 0.2, y1 + 0.05);
    }
  }
  // lift box (decoration): glass-fronted cab against the side wall, doors at the paid-hall floor
  { const lx0 = cx1 - 2.4, lz0 = ZF - 14.2, lz1 = ZF - 11.2;
    V(lx0, 0.2, lz0, cx1, 11.0, lz1, 0xc9c6bc, { skip: 'dw' });
    GL(lx0 + 0.04, 0.5, lz0 + 0.3, lx0 + 0.1, 11.0 - 0.3, lz1 - 0.3);
    M(lx0 - 0.04, 0.2, lz0 + 0.4, lx0, 2.3, lz1 - 0.4, 0xb8bec4, { skip: 'd' }); LL(lx0 - 0.06, 1.2, lz1 - 0.38, lx0 - 0.04, 1.5, lz1 - 0.3, 0xff7a3a);
    LL(lx0 - 0.04, 2.35, lz0 + 0.4, lx0, 2.6, lz1 - 0.4, 0x9fe0ff, { skip: 'dnsew' });
    C(lx0 - 0.04, cx1, lz0, lz1, 0.2, 11.0); }
  // core info board over the stair foot
  sign(c, cx0 + 0.6, 6.5, zN + 0.05, cx0 + 5.6, 6.5 + 5 / 3.05, zN + 0.15, 'D', 's');

  platformInterior(p, sign, { PT, bxP, gaps: G.gaps, cut: null, gapSg: 1 });
  if (G.bp) { const kx = intSigns(api, { key: 'lrtSignI:' + L.st.id + ':x', info: L.cross.info, axis: L.cross.axis, ds: L.cross.ds, pc: L.cross.Oa }); platformInterior(tools(api, G.bp), mkSign(kx), { PT: G.PTu, bxP: null, gaps: G.gapsB, cut: null, gapSg: 0 }); }
}

/** platform interior: footbridge lights + signs, benches, LED boards, name boards, canopy lights (platform frame; options as platformShell) */
function platformInterior(p, sign, o) {
  const { PT, bxP, gaps, cut, gapSg = 0 } = o;
  const ov = (a, b, c, m) => a < c[1] + m && b > c[0] - m;
  const blocked = (a, b, m, sg) => (gapSg === 0 || gapSg === sg ? gaps : []).some(g => ov(a, b, g, m)) || (cut && ov(a, b, [cut[0], cut[1]], m + 0.4));
  { const bx0 = 32.1, bx1 = 35.6, YG = PT + 5 + 3.1, xm = (bx0 + bx1) / 2, { Lm } = p;
    for (let z = -6.3; z <= 6.4; z += 2.1) for (const x of [bx0 + 0.9, bx1 - 0.9]) Lm(x - 0.45, YG - 0.2, z - 0.35, x + 0.45, YG - 0.14, z + 0.35, 0xfff4e0, { skip: 'unsew' });
    sign(p, xm - 1.5, YG - 1.2, -7.4, xm + 1.5, YG - 0.45, -7.32, 'E', 's', { skip: 'ud' });
    sign(p, xm - 1.5, YG - 1.2, 7.32, xm + 1.5, YG - 0.45, 7.4, 'G', 'n', { skip: 'ud' }); }

  // ---- platforms: benches, LED boards (both faces), name boards on the columns, canopy lights
  { const { M: PM, C: PC, Lm: PL } = p;
    for (const sg of [-1, 1]) {
      const zc = sg * 6.5, zl = sg * 5.5, zcol = sg * 7.2;
      for (const u of [-16, -4, 10]) {
        if ((sg < 0 && bxP !== null && Math.abs(u - bxP) < 3.6) || blocked(u - 1.1, u + 1.1, 1.0, sg)) continue;     // keep the footbridge mouth and crossing arms clear
        PM(u - 1.1, PT + 0.4, zc - 0.25, u + 1.1, PT + 0.48, zc + 0.25, 0xb08a5a, { skip: 'd' });
        PM(u - 1.1, PT + 0.48, zc + sg * 0.27 - 0.03, u + 1.1, PT + 1.0, zc + sg * 0.27 + 0.03, 0xb08a5a);
        for (const q of [-0.9, 0.9]) PM(u + q - 0.05, PT, zc - 0.2, u + q + 0.05, PT + 0.4, zc + 0.2, 0x333538, { skip: 'd' });
        PC(u - 1.1, u + 1.1, zc - 0.3, zc + 0.3, PT, PT + 1.0, 'prop');
      }
      for (const u of [-16, 0, 16]) {
        if (cut && ov(u - 0.1, u + 0.1, cut, 1)) continue;
        for (const r of [-0.9, 0.9]) PM(u - 0.04, PT + 3.25, zl + r - 0.03, u + 0.04, PT + 3.4, zl + r + 0.03, 0x2a2d30, { skip: 'd' });
        sign(p, u - 0.1, PT + 2.45, zl - 1.2, u, PT + 3.25, zl + 1.2, 'D', 'w', { skip: 'ud' });
        sign(p, u, PT + 2.45, zl - 1.2, u + 0.1, PT + 3.25, zl + 1.2, 'D', 'e', { skip: 'ud' });
      }
      for (let u = -20; u <= 20; u += 8) {
        if (!(cut && ov(u + 2.8, u + 5.2, cut, 1.4))) PL(u + 2.8, PT + 3.35, zl - 0.15, u + 5.2, PT + 3.4, zl + 0.15, 0xfff4e0, { skip: 'unsew' });
        if ((sg < 0 && bxP !== null && Math.abs(u - bxP) < 3.2) || blocked(u - 0.6, u + 0.6, 0.6, sg)) continue;
        // name board on the column, facing the track
        const fa = zcol - sg * 0.15, fb = zcol - sg * 0.2, face = sg < 0 ? 's' : 'n';
        sign(p, u - 1.1, PT + 2.5, Math.min(fa, fb), u + 1.1, PT + 2.78, Math.max(fa, fb), sg < 0 ? 'Cs' : 'Cn', face);
      }
    }
  }
}

// ------------------------------------------------------------------ entry
export function buildCityLrtStations(ctx, H) {
  const plan = ctx.plan;
  const lays = [...lrtLayouts(plan).byId.values()];
  if (!lays.length) return;
  const infos = lays.map(L => { L.info = stationInfo(plan, L); if (L.cross) L.cross.info = stationInfo(plan, L, L.cross.line); return { id: L.st.id, info: L.info }; });
  const slots = makeShellSigns(ctx, H, infos);
  for (const L of lays) {
    const G = geom(L), slot = slots.get(L.st.id);
    H.register({
      id: 'lrt:' + L.st.id, kind: 'lrtStation', bounds: bounds(L, G), streamRadius: 90, disposeRadius: 130,
      lotIds: L.st.mode === 'lrt' && L.st.lotId !== undefined ? [L.st.lotId] : undefined,
      buildShell: (api) => shell(api, L, G, slot),
      buildInterior: (api) => interior(api, L, G),
    });
  }
}
