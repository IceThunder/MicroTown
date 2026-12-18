// Underground city (地下層): metro tunnels + stations + trains, sunken-plaza shafts, basement links, 地下商業街.
// Everything lives in ONE lazy group ('underground', hidden by default; geometry is built the first time it is shown).
// Spaces are axis-aligned rects; their walls are generated with openings wherever two spaces connect, then merged.
// Draw calls: structure, platform glass, ghost roofs, lights/signs, trains = 5.
import { Buf, rgb, hash } from './geo.js';
import { buildSunkenPlazas } from './plaza.js';
import { HOLLOW_STATION_ID, isHollowAny, metroFrame, METRO_CONC } from '../../hollow/samples/metroStationInfo.js';
import { metroStreetLayout } from '../../hollow/city/metro.js';

const TF = -12.9;          // metro track bed (platform top = TF + 0.9 = -12.0, matches the open-interior platform; concourse = -6)
const TUN_W = 9, TUN_H = 6, ST_W = 24, ST_H = 6.5, ST_HALF = 70, PLAT_HALF = 50;
const ST_Y = -6, ST_HT = 4.5;   // commercial street floor / height
const CAR_L = 18, CAR_PITCH = 18.4, CAR_W = 2.8;

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

export function buildUnderground(ctx) {
  const { THREE, plan } = ctx;
  const group = new THREE.Group(); group.name = 'underground';
  const plazas = buildSunkenPlazas(ctx);
  let patched = false;
  const tryPatch = () => { if (!patched && ctx.layers.has('terrain')) { patched = true; plazas.patch(); } };
  tryPatch();
  if (!patched) ctx.onUpdate(() => tryPatch());

  let built = false, vis = false, sys = null;
  Object.defineProperty(group, 'visible', {
    configurable: true, get: () => vis,
    set(v) { vis = !!v; if (vis && !built) { built = true; sys = build(); } },
  });
  ctx.onUpdate((dt, el) => { if (vis && sys) sys.update(el); });

  const mats = {};
  ctx.onTimeChange((c) => {
    const n = c.nightFactor || 0;
    if (mats.struct) { mats.struct.color.setScalar(1 + 0.55 * n); mats.lights.color.setScalar(0.85 + 0.9 * n); mats.train?.color.setScalar(1 + 0.5 * n); }
  });

  function build() {
    const tr = plan.transit || {};
    const S = new Buf(), G = new Buf(), R = new Buf(), L = new Buf(), F = new Buf();
    const rects = [];
    const addRect = (x0, x1, z0, z1, yf, h, kind) => {
      if (x1 - x0 < 0.5 || z1 - z0 < 0.5) return null;
      const r = { x0, x1, z0, z1, yf, h, kind }; rects.push(r); return r;
    };
    const stById = new Map((tr.stations || []).map((s) => [s.id, s]));
    const COL = {
      tunnel: rgb('#7b7f86'), station: rgb('#9a9ea4'), link: rgb('#8b8e92'), street: rgb('#d8c9a8'), corridor: rgb('#b9b3a4'), basement: rgb('#8e8c86'),
    };
    const FLOOR = { tunnel: rgb('#55585e'), station: rgb('#a8aaa4'), link: rgb('#9a9c98'), street: rgb('#cfc4ab'), corridor: rgb('#a8a496'), basement: rgb('#76746e'), shaft: rgb('#8a8c90') };

    // ---------------- metro lines ----------------
    const trainSpecs = [];
    for (const line of tr.lines || []) {
      if (!line.underground) continue;
      const P = line.path; if (!P || P.length < 2) continue;
      const lc = rgb(line.color);
      // cumulative length + station stops (s along path)
      const cum = [0]; for (let i = 1; i < P.length; i++) cum.push(cum[i - 1] + Math.hypot(P[i].x - P[i - 1].x, P[i].z - P[i - 1].z));
      const sts = (line.stationIds || []).map((id) => stById.get(id)).filter(Boolean);
      const stops = sts.map((st) => { let bi = 0, bd = 1e9; P.forEach((p, i) => { const d = Math.hypot(p.x - st.x, p.z - st.z); if (d < bd) { bd = d; bi = i; } }); return cum[bi]; });
      // runs of collinear points -> tunnel rects (+ ribbons for the rails)
      let i0 = 0;
      const runs = [];
      for (let i = 1; i < P.length; i++) {
        const dir = (a, b) => (Math.abs(b.x - a.x) > Math.abs(b.z - a.z) ? 'x' : 'z');
        if (i === P.length - 1 || dir(P[i], P[i + 1]) !== dir(P[i - 1], P[i])) { runs.push([i0, i]); i0 = i; }
      }
      for (const [a, b] of runs) {
        const ax = Math.abs(P[b].x - P[a].x) >= Math.abs(P[b].z - P[a].z) ? 'x' : 'z';
        const u0 = Math.min(P[a][ax], P[b][ax]), u1 = Math.max(P[a][ax], P[b][ax]), v = ax === 'x' ? P[a].z : P[a].x;
        const hw = TUN_W / 2;
        addRect(...(ax === 'x' ? [u0, u1, v - hw, v + hw] : [v - hw, v + hw, u0, u1]), TF, TUN_H, 'tunnel');
        // stations on this run
        const stHere = sts.filter((st) => st[ax] >= u0 - 1 && st[ax] <= u1 + 1 && Math.abs((ax === 'x' ? st.z : st.x) - v) < 2);
        for (const st of stHere) {
          if (isHollowAny(st.id, plan)) continue;   // hollow stations (S4 + src/hollow/city/metro.js) build their own station box
          const su = st[ax], hs = ST_W / 2;
          const sr = addRect(...(ax === 'x' ? [su - ST_HALF, su + ST_HALF, v - hs, v + hs] : [v - hs, v + hs, su - ST_HALF, su + ST_HALF]), TF, ST_H, 'station');
          if (sr) metroStation(st, ax, su, v, lc);
        }
        // rails: ribbons with taper inside stations
        const us = new Set([u0, u1]);
        for (const st of stHere) for (const d of [-ST_HALF, ST_HALF]) for (let k = 0; k <= 8; k++) { const q = st[ax] + d - Math.sign(d) * (20 * k / 8); if (q > u0 && q < u1) us.add(q); }
        const arr = [...us].sort((p, q) => p - q);
        const off = (u) => { let m = 1e9; for (const st of stHere) m = Math.min(m, Math.abs(u - st[ax])); return 2.25 + 5.75 * (1 - smooth(50, 70, m)); };
        for (const side of [-1, 1]) for (let k = 0; k < arr.length - 1; k++) {
          const ua = arr[k], ub = arr[k + 1];
          const va = v + side * off(ua), vb = v + side * off(ub);
          ribbon(S, ax, ua, ub, va, vb, 1.55, TF + 0.14, rgb('#3b3a38'));
          for (const rs of [-0.72, 0.72]) ribbon(S, ax, ua, ub, va + rs, vb + rs, 0.06, TF + 0.2, rgb('#b8bcc2'));
        }
        // sleepers (cheap: every 4 m on straight tunnel stretches)
        // tunnel lamps every 16 m
        for (let u = u0 + 8; u < u1 - 4; u += 16) {
          if (stHere.some((st) => Math.abs(u - st[ax]) < ST_HALF)) continue;
          for (const sd of [-1, 1]) lbox(L, ax, u - 0.8, u + 0.8, TF + 4.9, TF + 5.1, v + sd * (hw - 0.25) - 0.1, v + sd * (hw - 0.25) + 0.1, rgb('#fff1c9'));
        }
      }
      trainSpecs.push({ line, P, cum, stops, color: lc });
    }

    function lbox(buf, ax, u0, u1, y0, y1, v0, v1, c) { if (ax === 'x') buf.box(u0, u1, y0, y1, v0, v1, c); else buf.box(v0, v1, y0, y1, u0, u1, c); }
    function ribbon(buf, ax, ua, ub, va, vb, hw, y, c) {
      const q = (u, v) => (ax === 'x' ? [u, y, v] : [v, y, u]);
      buf._q(q(ua, va - hw), q(ub, vb - hw), q(ub, vb + hw), q(ua, va + hw), c, 1);
    }
    function metroStation(st, ax, su, v, lc) {
      const top = TF + 0.9, grey = rgb('#c9ccd0'), yel = rgb('#e8c628');
      lbox(S, ax, su - PLAT_HALF, su + PLAT_HALF, TF, top, v - 5, v + 5, grey);
      for (const sd of [-1, 1]) {
        lbox(S, ax, su - PLAT_HALF, su + PLAT_HALF, top, top + 0.02, v + sd * 4.5 - 0.25, v + sd * 4.5 + 0.25, yel);
        // platform edge doors: glass panels with posts every 3.5 m
        for (let u = su - PLAT_HALF + 1; u < su + PLAT_HALF - 3; u += 3.5) {
          lbox(G, ax, u, u + 3.0, top, top + 2.3, v + sd * 4.7 - 0.04, v + sd * 4.7 + 0.04, rgb('#cfe4ee'));
          lbox(S, ax, u + 3.0, u + 3.5, top, top + 2.45, v + sd * 4.7 - 0.07, v + sd * 4.7 + 0.07, rgb('#dfe3e6'));
        }
        // line-colour band + wall tile on the station walls
        lbox(S, ax, su - ST_HALF, su + ST_HALF, TF + 2.2, TF + 2.8, v + sd * 11.55 - 0.05, v + sd * 11.55 + 0.05, lc);
      }
      // columns + hanging line signs + ceiling lights
      for (let u = su - PLAT_HALF + 5; u <= su + PLAT_HALF - 5; u += 10) {
        lbox(S, ax, u - 0.4, u + 0.4, top, TF + ST_H, v - 0.4, v + 0.4, rgb('#e6e8ea'));
        lbox(L, ax, u - 1.4, u + 1.4, TF + 4.4, TF + 5.2, v - 0.5, v + 0.5, lc);
      }
      for (let u = su - ST_HALF + 6; u < su + ST_HALF - 4; u += 6) for (const sd of [-3.2, 3.2]) lbox(L, ax, u - 1, u + 1, TF + ST_H - 0.15, TF + ST_H - 0.05, v + sd - 0.25, v + sd + 0.25, rgb('#ffffff'));
      // escalators from the platform up to the concourse (street level)
      for (const sd of [-0.9, 0.9]) {
        const a = su + 5, b = su + 5 + 10.4;
        if (ax === 'x') S.ramp(a, top, b, ST_Y - 0.3, v + sd - 0.55, v + sd + 0.55, 0.35, rgb('#606469'));
        else { /* z-axis lines: ramp built in x then mapped */ const t = new Buf(); t.ramp(a, top, b, ST_Y - 0.3, -0.55, 0.55, 0.35, rgb('#606469')); mapRamp(S, t, v + sd, a - 0, 'z'); }
      }
    }
    function mapRamp() { /* z-axis metro lines do not exist in the current plan */ }

    // ---------------- sunken plaza shafts + links; commercial streets; basements ----------------
    const ug = tr.underground?.stations || [];
    const streetSegs = [];
    const hollowLayout = metroStreetLayout(plan);
    for (const u of ug) {
      const st = stById.get(u.stationId); if (!st) continue;
      const stRect = rects.find((r) => r.kind === 'station' && st.x >= r.x0 && st.x <= r.x1 && st.z >= r.z0 && st.z <= r.z1);
      const hollowSt = isHollowAny(st.id, plan);   // hollow station: own station box + entrance stairs (S4 also owns its plaza + shafts)
      const p = st.id === HOLLOW_STATION_ID ? null : u.sunkenPlaza;   // other hollow stations keep the plan's sunken plaza
      if (p) {
        const shaft = addRect(p.x - 4.2, p.x + 4.2, p.z - 3.8, p.z + 3.8, TF, 10.5, 'shaft');
        if (shaft) {
          // two switchback escalators
          const c = rgb('#5d6166'), y1 = -4.5, ym = (TF + y1) / 2;
          S.ramp(p.x - 3, y1 - 0.2, p.x + 3, ym, p.z - 2.4, p.z - 0.9, 0.4, c);
          S.ramp(p.x + 3, ym, p.x - 3, TF + 0.4, p.z + 0.9, p.z + 2.4, 0.4, c);
          S.box(p.x + 3, p.x + 4, ym - 0.4, ym, p.z - 2.5, p.z + 2.5, rgb('#9a9ea4'));
        }
        if (stRect) {
          const T = { x: clamp(p.x, stRect.x0, stRect.x1), z: clamp(p.z, stRect.z0, stRect.z1) };
          T.x += (st.x - T.x) * 0 + Math.sign(st.x - T.x) * (T.x === p.x ? 0 : 2); T.z += Math.sign(st.z - T.z) * (T.z === p.z ? 0 : 2);
          legs(p, T, 8, TF, 5.5, 'link', 4);
        }
      }
      for (const b of u.basementLinks || []) {
        if (hollowSt && b.lobby) continue;
        if (hollowLayout.linkByLot.has(b.lotId)) continue;   // built as a hollow link (src/hollow/city/undergroundLayout.js): its lobby / basement / corridor are drawn by the hollow layer
        const lot = plan.lots[b.lotId]; if (!lot) continue;
        const x0 = lot.minX ?? lot.x - lot.w / 2, x1 = lot.maxX ?? lot.x + lot.w / 2, z0 = lot.minZ ?? lot.z - lot.d / 2, z1 = lot.maxZ ?? lot.z + lot.d / 2;
        if (!rects.some((r) => r.lot === b.lotId)) {
          const r = addRect(x0, x1, z0, z1, -6.5, 5, 'basement'); if (r) { r.lot = b.lotId; }
        }
        const T = { x: clamp(st.x, x0, x1), z: clamp(st.z, z0, z1) };
        const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
        T.x += Math.sign(cx - T.x) * (T.x === st.x ? 0 : 3); T.z += Math.sign(cz - T.z) * (T.z === st.z ? 0 : 3);
        legs({ x: st.x, z: st.z }, T, 5, -6, 4, 'corridor', 2.5);
      }
      // commercial streets that are walk-in hollow spaces (src/hollow/city/undergroundStreets.js): this x-ray view draws the very same rects
      // (the hollow layer is hidden while the x-ray view is on, so nothing is drawn twice); other stations keep the plan's segments
      const hs = hollowLayout.byId.get(st.id);
      if (hs) { for (const r of hs.rects) { const rr = addRect(r.x0, r.x1, r.z0, r.z1, ST_Y, ST_HT, 'street'); if (rr) rr.ax = r.ax; } continue; }
      for (const c of u.commercialStreet || []) { const k = hollowSt && st.id !== HOLLOW_STATION_ID ? clipToConcourse(c, st) : c; if (k) streetSegs.push(k); }
    }
    /** hollow metro stations draw their own concourse + 16 m street stubs: start the plan's commercial street beyond them (axis) / beside them (cross legs) */
    function clipToConcourse(c, st) {
      const F = metroFrame(plan, st), { HL, HW, STUB } = METRO_CONC;
      const toL = (q) => (F.axis === 'x' ? { u: q.x - F.cx, v: q.z - F.cz } : { u: q.z - F.cz, v: F.cx - q.x });
      const toW = (uu, vv) => (F.axis === 'x' ? { x: F.cx + uu, z: F.cz + vv } : { x: F.cx - vv, z: F.cz + uu });
      const a = toL(c.from), b = toL(c.to), W = 8, near = HL + STUB + W + 0.5;
      let a2 = { ...a }, b2 = { ...b };
      if (Math.abs(a.v - b.v) < 0.5) {            // along the tunnel axis: keep the part beyond the stubs
        const sg = Math.sign((a.u + b.u) / 2) || 1, lo = Math.min(Math.abs(a.u), Math.abs(b.u)), hi = Math.max(Math.abs(a.u), Math.abs(b.u));
        if (hi < near) return null;
        const s0 = Math.max(lo, near);
        a2 = { u: sg * s0, v: a.v }; b2 = { u: sg * hi, v: a.v };
      } else if (Math.abs(a.u - b.u) < 0.5 && Math.abs(a.u) < HL + W) {   // across: start beside the concourse
        const clampEnd = (p, o) => { if (Math.abs(p.v) < HW + W) p.v = (Math.sign(o.v - p.v) || 1) * (HW + W); };
        if (Math.abs(a.v) <= Math.abs(b.v)) clampEnd(a2, b); else clampEnd(b2, a);
      }
      const f = toW(a2.u, a2.v), t = toW(b2.u, b2.v);
      return { ...c, from: { x: f.x, z: f.z }, to: { x: t.x, z: t.z } };
    }
    function legs(A, T, w, yf, h, kind, hw0) {
      const hw = w / 2;
      addRect(Math.min(A.x, T.x) - hw, Math.max(A.x, T.x) + hw, A.z - hw, A.z + hw, yf, h, kind);
      addRect(T.x - hw, T.x + hw, Math.min(A.z, T.z) - hw, Math.max(A.z, T.z) + hw, yf, h, kind);
    }
    // commercial streets: union collinear segments, then rects 16 m wide
    {
      const groups = new Map();
      for (const c of streetSegs) {
        const ax = Math.abs(c.to.x - c.from.x) >= Math.abs(c.to.z - c.from.z) ? 'x' : 'z';
        const v = ax === 'x' ? (c.from.z + c.to.z) / 2 : (c.from.x + c.to.x) / 2;
        const key = ax + Math.round(v);
        const a = Math.min(c.from[ax], c.to[ax]), b = Math.max(c.from[ax], c.to[ax]);
        if (!groups.has(key)) groups.set(key, { ax, v, iv: [] });
        groups.get(key).iv.push([a, b]);
      }
      for (const g of groups.values()) {
        g.iv.sort((p, q) => p[0] - q[0]);
        const m = []; for (const iv of g.iv) { const l = m[m.length - 1]; if (l && iv[0] <= l[1] + 0.5) l[1] = Math.max(l[1], iv[1]); else m.push([iv[0], iv[1]]); }
        for (const [a, b] of m) {
          const w = 8;
          const r = g.ax === 'x' ? addRect(a - w, b + w, g.v - w, g.v + w, ST_Y, ST_HT, 'street') : addRect(g.v - w, g.v + w, a - w, b + w, ST_Y, ST_HT, 'street');
          if (r) r.ax = g.ax;
        }
      }
    }

    // ---------------- floors, walls (with openings), ghost roofs, shops ----------------
    const sideOf = (r, s) => (s === 0 ? { c: r.z0, lo: r.x0, hi: r.x1, ax: 'x', inw: 1 } : s === 1 ? { c: r.z1, lo: r.x0, hi: r.x1, ax: 'x', inw: -1 } : s === 2 ? { c: r.x0, lo: r.z0, hi: r.z1, ax: 'z', inw: 1 } : { c: r.x1, lo: r.z0, hi: r.z1, ax: 'z', inw: -1 });
    const wallBox = (buf, r, sd, lo, hi, d0, d1, y0, y1, c) => { // d measured inward from the wall line
      const a = sd.c + sd.inw * d0, b = sd.c + sd.inw * d1, m0 = Math.min(a, b), m1 = Math.max(a, b);
      if (sd.ax === 'x') buf.box(lo, hi, y0, y1, m0, m1, c); else buf.box(m0, m1, y0, y1, lo, hi, c);
    };
    const shopPal = ['#e0584a', '#3d8fd1', '#f2b632', '#4cae6b', '#b46ad6', '#f07fa4', '#38b6b0', '#f08a2e'];
    for (const r of rects) {
      const wc = COL[r.kind] || COL.tunnel, fc = FLOOR[r.kind] || FLOOR.tunnel;
      (r.kind === 'street' ? F : S).box(r.x0, r.x1, r.yf - 0.5, r.yf, r.z0, r.z1, fc, false);
      R.box(r.x0, r.x1, r.yf + r.h, r.yf + r.h + 0.08, r.z0, r.z1, [1, 1, 1], false);
      for (let s = 0; s < 4; s++) {
        const sd = sideOf(r, s);
        // blocked intervals
        const bl = [];
        for (const o of rects) {
          if (o === r) continue;
          if (Math.min(r.yf + r.h, o.yf + o.h) - Math.max(r.yf, o.yf) < 1.5) continue;
          if (sd.ax === 'x') { if (o.z0 <= sd.c + 0.3 && o.z1 >= sd.c - 0.3) bl.push([o.x0, o.x1]); }
          else if (o.x0 <= sd.c + 0.3 && o.x1 >= sd.c - 0.3) bl.push([o.z0, o.z1]);
        }
        bl.sort((p, q) => p[0] - q[0]);
        const pieces = []; let cur = sd.lo;
        for (const [a, b] of bl) { if (a > cur) pieces.push([cur, Math.min(a, sd.hi)]); cur = Math.max(cur, b); if (cur >= sd.hi) break; }
        if (cur < sd.hi) pieces.push([cur, sd.hi]);
        for (const [lo, hi] of pieces) {
          if (hi - lo < 0.3) continue;
          wallBox(S, r, sd, lo - (lo === sd.lo ? 0.5 : 0), hi + (hi === sd.hi ? 0.5 : 0), -0.5, 0, r.yf, r.yf + r.h, wc);
          if (r.kind === 'street' && hi - lo > 7 && (sd.ax === r.ax)) {
            for (let u = lo + 1; u + 6 <= hi - 0.5; u += 6.5) {
              const hv = hash(Math.round(u * 3), Math.round(sd.c));
              if (hv < 0.12) continue; // gap = side alley
              const col = rgb(shopPal[Math.floor(hv * 8) % 8]);
              wallBox(S, r, sd, u + 0.3, u + 5.7, 0, 0.9, r.yf, r.yf + 3.1, rgb(['#e9e1d0', '#d8d2c6', '#cfc6b4'][Math.floor(hv * 3) % 3]));
              wallBox(L, r, sd, u + 0.7, u + 5.3, 0.9, 0.96, r.yf + 0.25, r.yf + 2.7, rgb('#ffe6b0'));
              wallBox(L, r, sd, u + 0.4, u + 5.6, 0.9, 1.1, r.yf + 3.15, r.yf + 3.95, col);
            }
          }
        }
      }
      if (r.kind === 'street') { // ceiling light rows
        const ax = r.ax || (r.x1 - r.x0 >= r.z1 - r.z0 ? 'x' : 'z');
        const cu = ax === 'x' ? [r.x0, r.x1] : [r.z0, r.z1], cv = ax === 'x' ? (r.z0 + r.z1) / 2 : (r.x0 + r.x1) / 2;
        for (let u = cu[0] + 3; u < cu[1] - 2; u += 5) for (const sd of [-3.2, 3.2]) lbox(L, ax, u - 1.1, u + 1.1, r.yf + r.h - 0.15, r.yf + r.h - 0.05, cv + sd - 0.3, cv + sd + 0.3, rgb('#fffbe8'));
      }
      if (r.kind === 'basement') { // column grid
        for (let x = r.x0 + 6; x < r.x1 - 3; x += 9) for (let z = r.z0 + 6; z < r.z1 - 3; z += 9) S.box(x - 0.4, x + 0.4, r.yf, r.yf + r.h, z - 0.4, z + 0.4, rgb('#a9a79f'));
      }
    }

    // ---------------- meshes ----------------
    const mk = (buf, mat, order = 0) => { const g = buf.geometry(); if (!g) return null; const m = new THREE.Mesh(g, mat); m.matrixAutoUpdate = false; m.frustumCulled = false; m.renderOrder = order; group.add(m); return m; };
    mats.struct = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
    mats.lights = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
    mats.glass = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.35, depthWrite: false, side: THREE.DoubleSide });
    mats.roof = new THREE.MeshBasicMaterial({ vertexColors: true, color: 0x9fb8cc, transparent: true, opacity: 0.06, depthWrite: false, side: THREE.DoubleSide });
    mats.floor = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.25, depthWrite: false, side: THREE.DoubleSide });
    mk(S, mats.struct); mk(L, mats.lights); mk(F, mats.floor, 1); mk(G, mats.glass, 2); mk(R, mats.roof, 3);

    // ---------------- trains ----------------
    const trainsAll = [];
    for (const sp of trainSpecs) {
      const T = new Buf(), hl = CAR_L / 2, hw = CAR_W / 2;
      T.box(-hl, hl, 0.5, 3.6, -hw, hw, rgb('#dfe3e7'));
      T.box(-hl - 0.02, hl + 0.02, 1.6, 2.0, -hw - 0.02, hw + 0.02, sp.color);
      T.box(-hl + 0.4, hl - 0.4, 2.2, 3.1, -hw - 0.03, hw + 0.03, rgb('#26343f'));
      T.box(-hl, hl, 0.0, 0.5, -hw + 0.3, hw - 0.3, rgb('#2c2e32'));
      const geo = T.geometry();
      const nT = 4, nCars = 3;
      const mesh = new THREE.InstancedMesh(geo, mats.train = mats.train || new THREE.MeshBasicMaterial({ vertexColors: true }), nT * nCars);
      mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; group.add(mesh);
      // ping-pong timeline through the stops
      const st = sp.stops.slice().sort((a, b) => a - b);
      const seq = [...st, ...st.slice(0, -1).reverse()];
      const vmax = 17, acc = 1.0, dwell = 16;
      const segs = []; let t = 0;
      for (let i = 0; i < seq.length; i++) {
        segs.push({ run: false, t0: t, T: dwell, s: seq[i], dprev: i > 0 ? Math.sign(seq[i] - seq[i - 1]) : Math.sign(seq[1] - seq[0]), dnext: i < seq.length - 1 ? Math.sign(seq[i + 1] - seq[i]) : -Math.sign(seq[i] - seq[i - 1]) }); t += dwell;
        if (i < seq.length - 1) {
          const D = Math.abs(seq[i + 1] - seq[i]), da = vmax * vmax / (2 * acc);
          let vp, ta, tc; if (D >= 2 * da) { vp = vmax; ta = vmax / acc; tc = (D - 2 * da) / vmax; } else { vp = Math.sqrt(acc * D); ta = vp / acc; tc = 0; }
          const T2 = 2 * ta + tc; segs.push({ run: true, t0: t, T: T2, s: seq[i], D, dir: Math.sign(seq[i + 1] - seq[i]), vp, ta, tc }); t += T2;
        }
      }
      const total = t;
      const at = (tt) => {
        tt = ((tt % total) + total) % total;
        for (const g of segs) if (tt <= g.t0 + g.T) {
          if (!g.run) return { s: g.s, dir: tt - g.t0 < g.T / 2 ? g.dprev : g.dnext };
          const tau = tt - g.t0; let d;
          if (tau < g.ta) d = 0.5 * acc * tau * tau; else if (tau < g.ta + g.tc) d = 0.5 * acc * g.ta * g.ta + g.vp * (tau - g.ta); else { const q = g.T - tau; d = g.D - 0.5 * acc * q * q; }
          return { s: g.s + g.dir * d, dir: g.dir };
        }
        return { s: seq[0], dir: 1 };
      };
      trainsAll.push({ sp, mesh, nT, nCars, total, at, st });
    }
    const dummy = new THREE.Object3D();
    const sample = (sp, s) => {
      const { P, cum } = sp; s = clamp(s, 0, cum[cum.length - 1]);
      let i = 1; while (i < cum.length - 1 && cum[i] < s) i++;
      const a = P[i - 1], b = P[i], f = (s - cum[i - 1]) / Math.max(1e-6, cum[i] - cum[i - 1]);
      const dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1;
      return { x: a.x + dx * f, z: a.z + dz * f, tx: dx / l, tz: dz / l };
    };
    const update = (el) => {
      for (const T of trainsAll) {
        let k = 0;
        for (let n = 0; n < T.nT; n++) {
          const { s, dir } = T.at(el + n * T.total / T.nT);
          let m = 1e9; for (const q of T.st) m = Math.min(m, Math.abs(s - q));
          const off = 2.25 + 5.75 * (1 - smooth(50, 70, m));
          for (let c = 0; c < T.nCars; c++) {
            const sc = s + (c - 1) * CAR_PITCH;
            const p = sample(T.sp, sc);
            dummy.position.set(p.x + -p.tz * off * dir, TF + 0.2, p.z + p.tx * off * dir);
            dummy.rotation.set(0, Math.atan2(-p.tz, p.tx) + (dir < 0 ? Math.PI : 0), 0);
            dummy.updateMatrix(); T.mesh.setMatrixAt(k++, dummy.matrix);
          }
        }
        T.mesh.instanceMatrix.needsUpdate = true;
      }
    };
    update(0);
    ctx.onTimeChange((c) => { const n = c.nightFactor || 0; mats.struct.color.setScalar(1 + 0.55 * n); mats.lights.color.setScalar(0.85 + 0.9 * n); mats.train?.color.setScalar(1 + 0.5 * n); });
    group.userData.stats = { tris: F.tris + S.tris + L.tris + G.tris + R.tris };
    return { update };
  }

  ctx.addLayer('underground', group, false);
  return group;
}
