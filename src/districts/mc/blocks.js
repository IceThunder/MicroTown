// MC 中央区 open blocks (issue #128 M2): station lots and mostly-empty cbd / commercial blocks become designed plazas.
// 4 designs (fountain court, station forecourt, green terrace, market square), chosen per block so neighbours differ.
// Blocks are picked from plan data + a 1 m occupancy raster; objects also pass kit.placeable(). 2 draw calls (solid + lights).
import * as THREE from 'three';
import { getColliders } from '../../core/colliders.js';
import { Builder, Frame, bikeDock, totem, sculpture } from './parts.js';

const TINT = { broadA: 0x6f9f45, broadB: 0x639444, maple: 0x7ba044, birch: 0x8fae49, bush: 0x5d8f40, bushFlower: 0x6a9a46, bushSmall: 0x639444 };
const Y0 = 0.2, Y1 = 0.23;                       // paving base / markings on it
const PLANE = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
const BOX = new THREE.BoxGeometry(1, 1, 1), CYL = new THREE.CylinderGeometry(1, 1, 1, 6),
   DISC = new THREE.CylinderGeometry(1, 1, 1, 36);
BOX.setIndex([...BOX.index.array].filter((_, i) => i < 18 || i >= 24));       // no bottom face: everything here stands on the ground (-2 tris each)
const DOME = new THREE.SphereGeometry(1, 20, 5, 0, Math.PI * 2, 0, Math.PI / 2), CONE = new THREE.ConeGeometry(1, 1, 8);
const UNDERGROUND = new Set(['ugs', 'metro', 'basement']);
const DESIGNS = ['forecourt', 'fountain', 'terrace', 'market'];
// tones: three related paving colours, joint colour, joint spacing
const PAL = {
  fountain: { t: ['#b7ad9b', '#a99d89', '#948873'], joint: '#776d5d', step: 4 },
  forecourt: { t: ['#a9adb2', '#989da4', '#7f868f'], joint: '#676e77', step: 6 },
  terrace: { t: ['#b9ab8e', '#ab9c80', '#c6b99d'], joint: '#857961', step: 3 },
  market: { t: ['#a67f6a', '#9a7461', '#b59a86'], joint: '#cdc2ae', step: 5 },
};

export function buildBlocks(kit, { free, scr, plazas }) {
  const { ctx, plan, d, rng, group } = kit;
  const B = new Builder(), E = new Builder(), col = getColliders(ctx), assets = ctx.assets;
  const FX = new Frame(B, E, false, 0, 1, Y0, assets), FZ = new Frame(B, E, true, 0, 1, Y0, assets);   // world frames: u along x / along z
    const stats = { places: 0, props: 0, tris: 0, list: [] };
  const hollows = ctx.hollow ? [...ctx.hollow.entries.values()].filter((e) => e.bounds) : [];
  const stations = plan.transit?.stations || [];

  // ---------------- 1. per-block raster and selection ----------------
  const cands = [];
  for (const b of plan.blocks) {
    if (b.districtId !== d.id) continue;
    const lm = b.landmark != null ? plan.landmarks[b.landmark] : null, station = lm?.type === 'transitStation' ? lm : null;
    if (!station && (lm || (b.zone !== 'cbd' && b.zone !== 'commercial'))) continue;
    if (!station && b.lots.reduce((s, id) => s + plan.lots[id].w * plan.lots[id].d, 0) > 0.56 * b.w * b.d) continue;
    const g = raster(b, station);
    if (!station && g.openShare < 0.45) continue;
    g.main = largestRect(g, g.soft);
    if (!g.main || Math.min(g.main.w, g.main.d) < 24) continue;
    cands.push(g);
  }
  const counts = { forecourt: 0, fountain: 0, terrace: 0, market: 0 };
  const central = (g) => (g.station?.names?.zh === '中央站' ? 0 : 1);
  cands.sort((p, q) => central(p) - central(q));   // the central station picks first, so it gets the forecourt
  for (const g of cands) {                        // fewest-used design that no nearby plaza already has
    const near = new Set(cands.filter((o) => o.design && Math.hypot(o.b.cx - g.b.cx, o.b.cz - g.b.cz) < 270).map((o) => o.design));
    const pool = DESIGNS.filter((k) => !near.has(k));
    const score = (k) => counts[k] + (k === 'forecourt' ? (g.station ? -0.5 : 9) : 0) + DESIGNS.indexOf(k) * 0.01;
    g.design = (pool.length ? pool : DESIGNS).slice().sort((p, q) => score(p) - score(q))[0];
    counts[g.design]++;
  }

  // =============== raster ===============
  function raster(b, station) {
    const x0 = Math.ceil(b.minX), z0 = Math.ceil(b.minZ), nx = Math.floor(b.maxX) - x0, nz = Math.floor(b.maxZ) - z0;
    const g = { b, station, x0, z0, nx, nz, pav: new Uint8Array(nx * nz).fill(1), soft: new Uint8Array(nx * nz).fill(1), obj: new Uint8Array(nx * nz).fill(1), mark: new Uint8Array(nx * nz), ents: [], hall: null };
    const stamp = (a, minX, maxX, minZ, maxZ, v = 0) => {
      const i0 = Math.max(0, Math.floor(minX - x0)), i1 = Math.min(nx, Math.ceil(maxX - x0)), j0 = Math.max(0, Math.floor(minZ - z0)), j1 = Math.min(nz, Math.ceil(maxZ - z0));
      for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) a[j * nx + i] = v;
    };
    const all = (q, m = 0) => { for (const a of [g.pav, g.soft, g.obj]) stamp(a, q.minX - m, q.maxX + m, q.minZ - m, q.maxZ + m); };
    // parking lots, building lots and fill features (courts, parking rows, yards) are in use although placeable() cannot see them: 8 m probe, refined to 2 m
    for (let j = 0; j < nz; j += 8) for (let i = 0; i < nx; i += 8) {
      if (!kit.groundUsed(x0 + i + 4, z0 + j + 4, 4)) continue;
      for (let q = j; q < j + 8; q += 2) for (let p = i; p < i + 8; p += 2) if (kit.groundUsed(x0 + p + 1, z0 + q + 1, 1.2)) all({ minX: x0 + p, maxX: x0 + p + 2, minZ: z0 + q, maxZ: z0 + q + 2 });
    }
    for (const h of hollows) {
      const q = h.bounds; if (q.minX >= b.maxX || q.maxX <= b.minX || q.minZ >= b.maxZ || q.maxZ <= b.minZ) continue;
      if (!UNDERGROUND.has(h.kind) && !UNDERGROUND.has(String(h.id).split(':')[0])) all(q, 0.5);
      else { stamp(g.soft, q.minX, q.maxX, q.minZ, q.maxZ); stamp(g.obj, q.minX, q.maxX, q.minZ, q.maxZ); }
    }
    const roadsClear = kit.roadQuery.clearRect(b.minX, b.maxX, b.minZ, b.maxZ, 1.5) && !col.hasHoles;     // usual case: nothing to sample
    for (let j = 1; !roadsClear && j < nz; j += 3) for (let i = 1; i < nx; i += 3) {          // roads / stair holes, coarse 3 m samples
      const x = x0 + i + 0.5, z = z0 + j + 0.5;
      if (kit.onCarriageway(x, z, 1.5) || (col.hasHoles && col.inHole(x, z))) all({ minX: x - 1.5, maxX: x + 1.5, minZ: z - 1.5, maxZ: z + 1.5 });
    }
    for (const [px, pz] of plazas) if (px > b.minX - 7 && px < b.maxX + 7 && pz > b.minZ - 7 && pz < b.maxZ + 7)   // the sculpture discs placed by mc.js
      for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) if ((x0 + i + 0.5 - px) ** 2 + (z0 + j + 0.5 - pz) ** 2 < 44) g.pav[j * nx + i] = g.soft[j * nx + i] = g.obj[j * nx + i] = 0;
    const seen = new Set();
    for (let i = Math.floor(b.minX / 40); i <= Math.floor(b.maxX / 40); i++) for (let j = Math.floor(b.minZ / 40); j <= Math.floor(b.maxZ / 40); j++)
      for (const q of col.cell(i, j) || []) {
        if (seen.has(q) || !(q.y0 < 2 && q.y1 > 0.3)) continue; seen.add(q);
        stamp(g.obj, q.minX - 0.3, q.maxX + 0.3, q.minZ - 0.3, q.maxZ + 0.3);
        if ((q.maxX - q.minX) * (q.maxZ - q.minZ) > 30) stamp(g.soft, q.minX, q.maxX, q.minZ, q.maxZ);
      }
    for (const q of plan.doors || []) if (q.x > b.minX - 5 && q.x < b.maxX + 5 && q.z > b.minZ - 5 && q.z < b.maxZ + 5) stamp(g.obj, q.x - 3.6, q.x + 3.6, q.z - 3.6, q.z + 3.6);
    // station entrances and concourse faces: a 4 m straight lane to the nearest / facing sidewalk stays free
    const lane = (x, z, side) => {
      const q = side === 'w' ? [b.minX, x, z - 2, z + 2] : side === 'e' ? [x, b.maxX, z - 2, z + 2] : side === 'n' ? [x - 2, x + 2, b.minZ, z] : [x - 2, x + 2, z, b.maxZ];
      stamp(g.obj, ...q);
    };
    if (station) for (const st of stations) if (st.lotId === station.lotId) {
      for (const e of st.entrances) if (e.x > b.minX - 6 && e.x < b.maxX + 6 && e.z > b.minZ - 6 && e.z < b.maxZ + 6) {
        const dl = [['w', e.x - b.minX], ['e', b.maxX - e.x], ['n', e.z - b.minZ], ['s', b.maxZ - e.z]].sort((p, q) => p[1] - q[1])[0];
        const x = Math.min(b.maxX, Math.max(b.minX, e.x)), z = Math.min(b.maxZ, Math.max(b.minZ, e.z));
        lane(x, z, dl[0]); stamp(g.obj, x - 3.6, x + 3.6, z - 3.6, z + 3.6); g.ents.push([x, z]);
      }
      const h = hollows.find((e) => e.id === 'lrt:' + st.id);
      if (h) {
        const q = h.bounds, hx = [Math.max(q.minX, b.minX), Math.min(q.maxX, b.maxX)], hz = [Math.max(q.minZ, b.minZ), Math.min(q.maxZ, b.maxZ)];
        const mx = (hx[0] + hx[1]) / 2, mz = (hz[0] + hz[1]) / 2;
        const faces = [[q.minX - b.minX > 4, q.minX, mz, 'w'], [b.maxX - q.maxX > 4, q.maxX, mz, 'e'], [q.minZ - b.minZ > 4, mx, q.minZ, 'n'], [b.maxZ - q.maxZ > 4, mx, q.maxZ, 's']];
        for (const [ok, x, z, side] of faces) if (ok) { lane(x, z, side); (g.hall ||= []).push([x, z, side]); }
      }
    }
    let n = 0; for (const v of g.obj) n += v; g.openShare = n / (nx * nz);
    return g;
  }
  /** largest all-free rectangle of raster a (histogram stack), optionally outside `skip` */
  function largestRect(g, a, skip) {
    const { nx, nz, x0, z0 } = g, h = new Int16Array(nx + 1), st = new Int16Array(nx + 1);
    let best = null, area = 0;
    for (let j = 0; j < nz; j++) {
      for (let i = 0; i < nx; i++) {
        const inSkip = skip && x0 + i + 1 > skip.x0 - 1 && x0 + i < skip.x1 + 1 && z0 + j + 1 > skip.z0 - 1 && z0 + j < skip.z1 + 1;
        h[i] = a[j * nx + i] && !inSkip ? h[i] + 1 : 0;
      }
      let top = 0;
      for (let i = 0; i <= nx; i++) {
        while (top && h[st[top - 1]] >= h[i]) {
          const hh = h[st[--top]], l = top ? st[top - 1] + 1 : 0, w = i - l;
          if (w * hh * Math.min(w, hh) > area) { area = w * hh * Math.min(w, hh); best = [l, j - hh + 1, w, hh]; }   // favour square-ish
        }
        st[top++] = i;
      }
    }
    if (!best) return null;
    const [i, j, w, dd] = best;
    return { x0: x0 + i, x1: x0 + i + w, z0: z0 + j, z1: z0 + j + dd, w, d: dd, cx: x0 + i + w / 2, cz: z0 + j + dd / 2 };
  }

  // =============== placement ===============
  function fits(g, x, z, hw, hd) {
    const i0 = Math.floor(x - hw - g.x0), i1 = Math.ceil(x + hw - g.x0), j0 = Math.floor(z - hd - g.z0), j1 = Math.ceil(z + hd - g.z0);
    if (i0 < 0 || j0 < 0 || i1 > g.nx || j1 > g.nz) return false;
    for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) if (!g.obj[j * g.nx + i]) return false;
    const r = Math.max(0.3, Math.min(hw, hd));
    return free(x, z, r) && kit.placeable(x, z, r) && !kit.groundUsed(x, z, r);
  }
  /** rect entirely paved and not yet used by another feature */
  function paved(g, x, z, hw, hd, marked = false) {
    for (let j = Math.floor(z - hd - g.z0) - 1; j <= z + hd - g.z0; j++) for (let i = Math.floor(x - hw - g.x0) - 1; i <= x + hw - g.x0; i++)
      if (i < 0 || j < 0 || i >= g.nx || j >= g.nz || !g.pav[j * g.nx + i] || (!marked && g.mark[j * g.nx + i])) return false;
    return true;
  }
  function cells(g, a, x, z, hw, hd, v) {
    const i0 = Math.max(0, Math.floor(x - hw - g.x0)), i1 = Math.min(g.nx, Math.ceil(x + hw - g.x0)), j0 = Math.max(0, Math.floor(z - hd - g.z0)), j1 = Math.min(g.nz, Math.ceil(z + hd - g.z0));
    for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) a[j * g.nx + i] = v;
  }
  function solid(x, z, hw, hd, h) { kit.collider({ minX: x - hw, maxX: x + hw, minZ: z - hd, maxZ: z + hd, y0: Y0, y1: Y0 + h }); }
  /** test + reserve a footprint; h > 0 adds a collider */
  function place(g, x, z, hw, hd, h, draw) {
    if (!fits(g, x, z, hw, hd)) return false;
    cells(g, g.obj, x, z, hw, hd, 0); if (h) solid(x, z, hw, hd, h);
    draw(); stats.props++; return true;
  }
  const box = (x, y, z, sx, sy, sz, c, ry = 0, b = B) => b.add(BOX, x, y, z, c, 0, ry, 0, sx, sy, sz);
  const cyl = (x, y, z, r, h, c, b = B) => b.add(CYL, x, y, z, c, 0, 0, 0, r, h, r);
  const flat = (x, z, sx, sz, c, y = Y1, ry = 0) => B.add(PLANE, x, y, z, c, 0, ry, 0, sx, 1, sz);
  const asset = (kind, x, z, opts, y = Y0) => assets.add(kind, x, y, z, { solid: false, tint: TINT[kind], ...opts });
  const bench = (g, x, z, tx, tz) => { const ry = Math.atan2(tx - x, tz - z), w = Math.abs(Math.cos(ry)) * 0.75 + Math.abs(Math.sin(ry)) * 0.4, dd = Math.abs(Math.sin(ry)) * 0.75 + Math.abs(Math.cos(ry)) * 0.4; return place(g, x, z, w, dd, 0.9, () => asset('bench', x, z, { s: 1.25, ry })); };
  const lamp = (g, x, z) => place(g, x, z, 0.3, 0.3, 3.4, () => asset('lampPark', x, z, { h: 3.8 }));
  /** tree in a square granite pit with a soil centre */
  const pit = (g, x, z, kind = 'broadA', h = 6, tint = TINT[kind]) => place(g, x, z, 0.9, 0.9, 0, () => {
    solid(x, z, 0.35, 0.35, 3); flat(x, z, 2.2, 2.2, '#5d6168'); cells(g, g.mark, x, z, 1.1, 1.1, 1);
    box(x, Y1 + 0.02, z, 1.3, 0.04, 1.3, '#6e5a44'); asset(kind, x, z, { h, tint, ry: rng() * 6.28 }, Y0 + 0.04);
  });
  const planterBox = (g, x, z, lx) => place(g, x, z, lx ? 1.1 : 0.45, lx ? 0.45 : 1.1, 0.8, () => {
    box(x, Y0 + 0.26, z, lx ? 2.2 : 0.8, 0.52, lx ? 0.8 : 2.2, '#8f897c'); box(x, Y0 + 0.6, z, lx ? 2 : 0.62, 0.2, lx ? 0.62 : 2, '#4d8a3c');
    asset('bush', x, z, { s: 0.9, ry: lx ? 0 : Math.PI / 2 }, Y0 + 0.45);
  });
  /** local frame of a rect: a along the long side, b across */
  function axes(R) {
    const lx = R.w >= R.d;
    return { lx, A: (lx ? R.w : R.d) / 2, Bh: (lx ? R.d : R.w) / 2, P: (a, b) => (lx ? [R.cx + a, R.cz + b] : [R.cx + b, R.cz + a]), F: lx ? FX : FZ };
  }

  // =============== paving ===============
  function pave(g, pal) {
    const { nx, nz, x0, z0, pav } = g, tone = new Uint8Array(nx * nz), R = g.main;
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const c = j * nx + i; if (!pav[c]) continue;
      const x = x0 + i, z = z0 + j, S = pal.step;
      const inMain = x >= R.x0 && x < R.x1 && z >= R.z0 && z < R.z1;
      let t;
      if (g.design === 'forecourt') { const k = R.w >= R.d ? i : j; t = k % 9 < 3 ? 3 : k % 9 < 6 ? 1 : 2; }              // 3 m stripes
      else if (g.design === 'market') t = (Math.floor(i / S) + Math.floor(j / S)) % 2 ? 1 : Math.floor(i / S) % 2 ? 3 : 2;
      else if (g.design === 'terrace') { const k = j % 9; t = k < 3 ? 3 : (Math.floor((i + Math.floor(j / 3) * 4) / 8) % 2 ? 1 : 2); }
      else t = (Math.floor(i / S) + Math.floor(j / S)) % 2 ? 1 : 2;
      if (inMain && (x < R.x0 + 2 || x >= R.x1 - 2 || z < R.z0 + 2 || z >= R.z1 - 2)) t = 3;                           // framing band
      tone[c] = t;
    }
    const done = new Uint8Array(nx * nz);
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const c = j * nx + i, t = tone[c]; if (!t || done[c]) continue;
      let w = 1; while (i + w < nx && tone[c + w] === t && !done[c + w]) w++;
      let h = 1; for (; j + h < nz; h++) { let ok = true; for (let k = 0; k < w; k++) if (tone[c + h * nx + k] !== t || done[c + h * nx + k]) { ok = false; break; } if (!ok) break; }
      for (let q = 0; q < h; q++) done.fill(1, c + q * nx, c + q * nx + w);
      flat(x0 + i + w / 2, z0 + j + h / 2, w, h, pal.t[t - 1], Y0);
    }
    const S = pal.step, open = (c) => pav[c] && !g.mark[c];
    for (let j = 0; j < nz; j += S) for (let i = 0, s = -1; i <= nx; i++) {
      const on = i < nx && open(j * nx + i);
      if (on && s < 0) s = i; else if (!on && s >= 0) { flat(x0 + (s + i) / 2, z0 + j + 0.08, i - s, 0.14, pal.joint); s = -1; }
    }
    if (g.design !== 'forecourt') for (let i = 0; i < nx; i += S) for (let j = 0, s = -1; j <= nz; j++) {      // cross joints (cut at the long joints)
      const on = j < nz && open(j * nx + i);
      if (on && s < 0) s = j;
      if (s >= 0 && (!on || j % S === 0 && j > s)) { flat(x0 + i + 0.08, z0 + (s + j) / 2 + 0.08, 0.14, j - s - 0.16, pal.joint); s = on ? j : -1; }
    }
  }
  /** flat annulus on the paving */
  function annulus(g, x, z, r0, r1, c) {
    const geo = new THREE.RingGeometry(r0, r1, 40).rotateX(-Math.PI / 2);
    B.add(geo, x, Y1, z, c); B.cache.delete(geo); geo.dispose();
    for (let j = Math.max(0, Math.floor(z - r1 - g.z0)); j < Math.min(g.nz, z + r1 - g.z0); j++) for (let i = Math.max(0, Math.floor(x - r1 - g.x0)); i < Math.min(g.nx, x + r1 - g.x0); i++)
      if ((g.x0 + i + 0.5 - x) ** 2 + (g.z0 + j + 0.5 - z) ** 2 < (r1 + 0.5) ** 2) g.mark[j * g.nx + i] = 1;
  }
  /** flat strip from p to q (world), width w; clipped to paved cells */
  function strip(g, p, q, w, c) {
    const dx = q[0] - p[0], dz = q[1] - p[1], L = Math.hypot(dx, dz); if (L < 1) return;
    const ry = -Math.atan2(dz, dx), n = Math.ceil(L / 2);
    for (let k = 0; k < n; k++) {
      const x = p[0] + dx * (k + 0.5) / n, z = p[1] + dz * (k + 0.5) / n, i = Math.floor(x - g.x0), j = Math.floor(z - g.z0);
      if (i < 0 || j < 0 || i >= g.nx || j >= g.nz || !g.pav[j * g.nx + i]) continue;
      flat(x, z, L / n + 0.02, w, c, Y1, ry); cells(g, g.mark, x, z, w / 2 + 0.6, w / 2 + 0.6, 1); cells(g, g.obj, x, z, w / 2 + 0.3, w / 2 + 0.3, 0);
    }
  }

  // =============== design 1: fountain court ===============
  function fountain(g, R) {
    const { A, Bh, P } = axes(R);
    let r = Math.min(8, Math.max(4, Bh * 0.28)), cx = R.cx, cz = R.cz, found = false;
    search: for (; r >= 3.5; r -= 0.75) for (let k = 0; k <= 5; k++) for (let i = -k; i <= k; i++) for (let j = -k; j <= k; j++) {   // rings of 3 m offsets around the centre
      if (Math.max(Math.abs(i), Math.abs(j)) !== k || !fits(g, R.cx + i * 3, R.cz + j * 3, r + 0.6, r + 0.6)) continue;
      cx = R.cx + i * 3; cz = R.cz + j * 3; found = true; break search;
    }
    if (found) {
      cells(g, g.obj, cx, cz, r + 0.8, r + 0.8, 0);
      const ringMax = Math.min(Bh, A) - 1.5;
      for (const [a, b, c] of [[r + 0.4, r + 2.4, '#c9c0ac'], [r + 2.4, r + 3.4, '#6f685c'], [r + 3.4, r + 7, '#c2b196'], [r + 7, r + 8.2, '#6f685c'], [r + 10.4, r + 11, '#857b69']]) if (b < ringMax) annulus(g, cx, cz, a, b, c);
      const N = 28, len = (2 * Math.PI * r / N) * 1.06;
      for (let k = 0; k < N; k++) {
        const t = (k + 0.5) / N * Math.PI * 2, x = cx + Math.cos(t) * r, z = cz + Math.sin(t) * r;
        box(x, Y0 + 0.24, z, len, 0.48, 0.6, '#d5d0c4', Math.PI / 2 - t); box(x, Y0 + 0.51, z, len, 0.07, 0.72, '#8d877a', Math.PI / 2 - t);
        if (k % 2 === 0) box(cx + Math.cos(t) * (r - 0.55), Y0 + 0.37, cz + Math.sin(t) * (r - 0.55), 0.3, 0.06, 0.3, '#8fe4ff', -t, E);
      }
      B.add(DISC, cx, Y0 + 0.14, cz, '#2f7f9e', 0, 0, 0, r - 0.2, 0.28, r - 0.2);
      annulus2(cx, cz, r * 0.55, r * 0.62, Y0 + 0.29, '#6fb9d2'); annulus2(cx, cz, r - 0.75, r - 0.45, Y0 + 0.31, '#56c8ea', 32, 0, Math.PI * 2, E);
      annulus2(cx, cz, r + 0.31, r + 0.44, Y0 + 0.56, '#bfe6f4', 32, 0, Math.PI * 2, E);
      cyl(cx, Y0 + 0.55, cz, r * 0.26, 0.6, '#d5d0c4'); cyl(cx, Y0 + 0.9, cz, r * 0.3, 0.12, '#8d877a'); cyl(cx, Y0 + 1.3, cz, 0.35, 0.8, '#d5d0c4');
      cyl(cx, Y0 + 2.7, cz, 0.13, 2.1, '#dff4ff', E); cyl(cx, Y0 + 3.8, cz, 0.24, 0.2, '#eefaff'); cyl(cx, Y0 + 1.75, cz, 0.55, 0.1, '#bfeaff', E);
      for (let k = 0; k < 10; k++) {                                   // arcing side jets
        const t = k / 10 * Math.PI * 2;
        for (let s = 0; s < 5; s++) { const u = s / 4, rr = r * (0.8 - 0.42 * u); box(cx + Math.cos(t) * rr, Y0 + 0.4 + Math.sin(u * Math.PI * 0.8) * 1.5, cz + Math.sin(t) * rr, 0.14, 0.26, 0.14, '#d8f1ff'); }
      }
      solid(cx, cz, r, r * 0.45, 0.55); solid(cx, cz, r * 0.45, r, 0.55); solid(cx, cz, r * 0.75, r * 0.75, 0.55); stats.props++;
      for (let k = 0; k < 8; k++) { const t = (k + 0.5) / 8 * Math.PI * 2; bench(g, cx + Math.cos(t) * (r + 4.6), cz + Math.sin(t) * (r + 4.6), cx, cz); }
      for (let k = 0; k < 4; k++) { const t = k / 2 * Math.PI + Math.PI / 4; lamp(g, cx + Math.cos(t) * (r + 7.6), cz + Math.sin(t) * (r + 7.6)); }
    }
    // tree grid in square pits on both long ends, with benches looking at the water
    const rows = Math.max(1, Math.floor((2 * Bh - 8) / 8));
    for (const s of [-1, 1]) for (let a = r + 11; a <= A - 3; a += 8) for (let k = 0; k <= rows; k++) {
      const b = -Bh + 4 + k * (2 * Bh - 8) / rows;
      if (Math.abs(b) < 2.5) continue;
      pit(g, ...P(s * a, b));
      if (a < r + 12 && k % 2 === 0) bench(g, ...P(s * (a - 2.2), b), cx, cz);
    }
    for (let a = -r - 6; a <= r + 6; a += 6) for (const s of [-1, 1]) {
      const [x, z] = P(a, s * (Bh - 2.5));
      place(g, x, z, 0.7, 0.7, 0.5, () => { asset('planterB', x, z, { h: 0.55 }); asset('bushFlower', x, z, { h: 0.6 }, Y0 + 0.4); });
    }
  }
  function annulus2(x, z, r0, r1, y, c, n = 40, a0 = 0, da = Math.PI * 2, bld = B) { const geo = new THREE.RingGeometry(r0, r1, n, 1, a0, da).rotateX(-Math.PI / 2); bld.add(geo, x, y, z, c); bld.cache.delete(geo); geo.dispose(); }

  // =============== design 2: station forecourt ===============
  function forecourt(g, R) {
    const { A, Bh, P, lx, F } = axes(R);
    // entrance: the concourse face nearest the open rect, else a station door, else the rect side nearest the block centre
    const pts = [...(g.hall || []).map((h) => [h[0], h[1]]), ...g.ents];
    const E0 = pts.sort((p, q) => Math.hypot(p[0] - R.cx, p[1] - R.cz) - Math.hypot(q[0] - R.cx, q[1] - R.cz))[0] || [R.cx, R.z0 + 2];
    const corners = [[g.b.minX + 2, g.b.minZ + 2], [g.b.maxX - 2, g.b.minZ + 2], [g.b.maxX - 2, g.b.maxZ - 2], [g.b.minX + 2, g.b.maxZ - 2]]
      .sort((p, q) => Math.hypot(q[0] - E0[0], q[1] - E0[1]) - Math.hypot(p[0] - E0[0], p[1] - E0[1])).slice(0, 3);
    const hub = [E0[0] + (R.cx - E0[0]) * 0.3, E0[1] + (R.cz - E0[1]) * 0.3];
    // ribbons stop at the hub medallion and their edge lines start further out: flat layers must not overlap at one height (flicker)
    const out = (p, m) => { const l = Math.hypot(p[0] - hub[0], p[1] - hub[1]) || 1; return [hub[0] + (p[0] - hub[0]) * m / l, hub[1] + (p[1] - hub[1]) * m / l]; };
    if (Math.hypot(E0[0] - hub[0], E0[1] - hub[1]) > 6) strip(g, E0, out(E0, 5.2), 6, '#d2a94f');
    for (const c of corners) {
      strip(g, out(c, 5.2), c, 3.2, '#d2a94f');
      const L = Math.hypot(c[0] - hub[0], c[1] - hub[1]) || 1, nx = -(c[1] - hub[1]) / L * 2.1, nz = (c[0] - hub[0]) / L * 2.1;
      for (const s of [-1, 1]) { const q = out(c, 8.5); strip(g, [q[0] + nx * s, q[1] + nz * s], [c[0] + nx * s, c[1] + nz * s], 0.5, '#4f5a68'); }
      for (let t = 0.08; t < 0.93; t += 4.5 / L) for (const s of [-1, 1]) {      // ground studs along the ribbon
        const x = hub[0] + (c[0] - hub[0]) * t + nx * s * 1.18, z = hub[1] + (c[1] - hub[1]) * t + nz * s * 1.18;
        if (paved(g, x, z, 0, 0, true)) box(x, Y1 + 0.02, z, 0.28, 0.04, 0.28, '#ffe6b0', 0, E);
      }
      for (let t = 0.3; t < 0.9; t += 0.2) lamp(g, hub[0] + (c[0] - hub[0]) * t + nx * 1.7, hub[1] + (c[1] - hub[1]) * t + nz * 1.7);
    }
    annulus(g, hub[0], hub[1], 0, 4.2, '#4f5a68'); annulus(g, hub[0], hub[1], 4.2, 5.2, '#d2a94f');
    // canopy pergola with seats along one long side
    const side = Math.hypot(...sub(P(0, Bh), E0)) > Math.hypot(...sub(P(0, -Bh), E0)) ? 1 : -1;
    for (const a of [-A * 0.45, A * 0.05, A * 0.55]) for (const bb of [Bh - 6, Bh - 11, -Bh + 6]) {
      const [x, z] = P(a, side * bb), hw = lx ? 6 : 2.2, hd = lx ? 2.2 : 6;
      if (pergola(g, x, z, hw, hd, lx)) break;
    }
    // bike parking rows at the other side
    let rows = 0;
    for (let bb = Bh - 3; bb > 4 && rows < 2; bb -= 3.6) for (const a of [-A * 0.55, -A * 0.1, A * 0.4]) {
      const [x, z] = P(a, -side * bb), n = 4;
      if (place(g, x, z, lx ? n * 0.75 : 0.6, lx ? 0.6 : n * 0.75, 1, () => { bikeDock(F, a + (lx ? R.cx : R.cz), (lx ? z : x), n); })) { rows++; }
    }
    // wayfinding posts near the corners and the entrance
    const cell = g.station && /中央站$/.test(g.station.names?.zh || '') ? 0 : 3;
    for (const [c, k] of corners.map((c, i) => [c, i])) {
      const t = 1 - 7 / (Math.hypot(c[0] - hub[0], c[1] - hub[1]) || 7), x = hub[0] + (c[0] - hub[0]) * t + 3, z = hub[1] + (c[1] - hub[1]) * t;
      place(g, x, z, 0.5, 0.3, 2.7, () => totem(FX, x, z, k ? 1 : cell, scr));
    }
    place(g, hub[0] + 5.5, hub[1] + 2.5, 0.5, 0.3, 2.7, () => totem(FX, hub[0] + 5.5, hub[1] + 2.5, cell, scr));
    // tree rows framing the court
    for (let a = -A + 4; a <= A - 4; a += 9) for (const s of [-1, 1]) pit(g, ...P(a, s * (Bh - 2)), 'broadA', 5.5);
    for (let a = -A + 8; a <= A - 8; a += 12) { planterBox(g, ...P(a, side * 3), lx); }
  }
  function sub(p, q) { return [p[0] - q[0], p[1] - q[1]]; }
  function pergola(g, x, z, hw, hd, lx) {
    if (!fits(g, x, z, hw, hd)) return false;
    cells(g, g.obj, x, z, hw, hd, 0); cells(g, g.mark, x, z, hw, hd, 1);
    flat(x, z, hw * 2, hd * 2, '#8a7a66');
    const L = lx ? hw : hd, W = lx ? hd : hw, at = (a, b) => (lx ? [x + a, z + b] : [x + b, z + a]);
    const bar = (a, b, y, la, h, lb, c, bl = B) => { const [px, pz] = at(a, b); box(px, y, pz, lx ? la : lb, h, lx ? lb : la, c, 0, bl); };
    for (let a = -L + 0.3; a <= L; a += (2 * L - 0.6) / 3) for (const s of [-1, 1]) { bar(a, s * (W - 0.3), Y0 + 1.6, 0.2, 3.2, 0.2, '#3a4048'); const [px, pz] = at(a, s * (W - 0.3)); solid(px, pz, 0.14, 0.14, 3.2); }
    for (const s of [-1, 1]) bar(0, s * (W - 0.3), Y0 + 3.25, 2 * L + 0.4, 0.2, 0.2, '#3a4048');
    for (let a = -L; a <= L + 0.01; a += 0.75) bar(a, 0, Y0 + 3.42, 0.28, 0.12, 2 * W + 0.6, '#b58a5c');
    bar(0, 0, Y0 + 3.3, 2 * L - 0.8, 0.08, 0.14, '#fff0c8', E);
    for (const a of [-L * 0.5, L * 0.5]) { const [px, pz] = at(a, -W + 0.8), [tx, tz] = at(a, 0); asset('bench', px, pz, { s: 1.35, ry: Math.atan2(tx - px, tz - pz) }); solid(px, pz, lx ? 0.8 : 0.35, lx ? 0.35 : 0.8, 0.9); }
    stats.props++; return true;
  }

  // =============== design 3: green terrace ===============
  function terrace(g, R) {
    const { A, Bh, P, lx } = axes(R);
    // winding path along the long axis (reserved first so mounds stay clear of it)
    const amp = Math.min(7, Bh * 0.28), path = (a) => P(a, Math.sin(a / A * Math.PI * 1.15) * amp);
    for (let a = -A; a < A - 0.1; a += 2.5) {
      const p = path(a), q = path(Math.min(A, a + 2.5));
      strip(g, p, q, 3.2, '#e0d6bf'); cells(g, g.obj, (p[0] + q[0]) / 2, (p[1] + q[1]) / 2, 2, 2, 0);
    }
    strip(g, P(0, -Bh), P(0, Bh), 2.6, '#e0d6bf'); cells(g, g.obj, ...P(0, 0), lx ? 1.5 : Bh, lx ? Bh : 1.5, 0);
    // lawn mounds with seat walls
    let made = 0;
    const spots = [[-0.62, -0.58], [-0.55, 0.6], [0.5, 0.6], [0.55, -0.6], [-0.2, 0.55], [0.22, -0.55], [-0.82, 0.05], [0.8, 0.1]];
    for (const [fa, fb] of spots) {
      if (made >= 6) break;
      for (let s = 1; s > 0.55; s -= 0.15) {
        const ra = Math.min(11, Math.max(4.5, A * 0.23)) * s, rb = Math.min(7.5, Math.max(3.2, Bh * 0.27)) * s;
        const [x, z] = P(fa * A, fb * Bh), rx = lx ? ra : rb, rz = lx ? rb : ra;
        if (!fits(g, x, z, rx + 0.3, rz + 0.3)) continue;
        cells(g, g.obj, x, z, rx + 0.8, rz + 0.8, 0); cells(g, g.mark, x, z, rx, rz, 1);
        B.add(DOME, x, Y0 + 0.2, z, made % 2 ? '#5c9842' : '#68a64a', 0, 0, 0, rx - 0.2, 1.1, rz - 0.2);
        const N = 18;
        for (let k = 0; k < N; k++) {
          const t0 = k / N * Math.PI * 2, t1 = (k + 1) / N * Math.PI * 2, x0 = x + Math.cos(t0) * rx, z0 = z + Math.sin(t0) * rz, x1 = x + Math.cos(t1) * rx, z1 = z + Math.sin(t1) * rz;
          const len = Math.hypot(x1 - x0, z1 - z0) + 0.08, ry = -Math.atan2(z1 - z0, x1 - x0);
          box((x0 + x1) / 2, Y0 + 0.21, (z0 + z1) / 2, len, 0.42, 0.5, '#cfc9bb', ry);
          if (k % 3) box((x0 + x1) / 2, Y0 + 0.45, (z0 + z1) / 2, len, 0.07, 0.56, '#a97e52', ry);
          else box((x0 + x1) / 2, Y0 + 0.3, (z0 + z1) / 2, len * 0.5, 0.06, 0.54, '#ffe2a8', ry, E);
        }
        solid(x, z, rx, rz * 0.6, 0.55); solid(x, z, rx * 0.6, rz, 0.55); solid(x, z, rx * 0.82, rz * 0.82, 0.9);
        asset(made % 3 === 1 ? 'broadB' : made % 3 === 2 ? 'birch' : 'broadA', x, z, { h: 6.5, ry: rng() * 6.28 }, Y0 + 1.1);
        for (let k = 0; k < 6; k++) { const t = k / 6 * Math.PI * 2 + rng(), q = 0.55 + rng() * 0.18; asset(['flowerA', 'flowerB', 'grassTall'][k % 3], x + Math.cos(t) * rx * q, z + Math.sin(t) * rz * q, { s: 1.3, ry: t }, Y0 + 0.2 + 1.1 * Math.sqrt(1 - q * q) - 0.12); }
        made++; stats.props++; break;
      }
    }
    // sculpture court at one end of the path
    for (const a of [A * 0.78, -A * 0.78, A * 0.45, -A * 0.45]) {
      const [x, z] = P(a, -Math.sign(a) * Bh * 0.05);
      if (!fits(g, x, z + 4.5, 2.2, 2.2)) continue;
      place(g, x, z + 4.5, 2, 2, 5, () => { annulus(g, x, z + 4.5, 2, 3.6, '#8f8470'); sculpture(FX, x, z + 4.5, 1); });
      break;
    }
    // clipped hedges along the long sides, with gaps for walking
    for (let a = -A + 4; a <= A - 4; a += 7) for (const s of [-1, 1]) {
      const [x, z] = P(a, s * (Bh - 1.6)), hw = lx ? 2.3 : 0.45, hd = lx ? 0.45 : 2.3;
      place(g, x, z, hw, hd, 0.9, () => { box(x, Y0 + 0.42, z, hw * 2, 0.84, hd * 2, '#3f7a3a'); box(x, Y0 + 0.87, z, hw * 2 - 0.2, 0.08, hd * 2 - 0.2, '#57984a'); });
    }
    for (let a = -A * 0.8; a <= A * 0.8; a += 11) { const [px, pz] = path(a); const [ox, oz] = lx ? [0, 2.6] : [2.6, 0]; cells(g, g.obj, px + ox, pz + oz, 0.9, 0.9, 1); bench(g, px + ox, pz + oz, px, pz); cells(g, g.obj, px - ox, pz - oz, 0.5, 0.5, 1); lamp(g, px - ox, pz - oz); }
  }

  // =============== design 4: market square ===============
  function market(g, R) {
    const { A, Bh, P, lx } = axes(R);
    const AWN = ['#d9534f', '#e8a23a', '#2f9e8f', '#4a78c2', '#c65b9b'];
    const nRows = Math.max(2, Math.min(3, Math.floor((2 * Bh - 8) / 9))), rowB = (k) => (k - (nRows - 1) / 2) * 10;
    for (let k = 0; k < nRows; k++) {                                     // stall rows fill two thirds of the square
      let n = 0;
      for (let a = -A + 4; a <= A * 0.22; a += 5.6) {
        if (++n % 3 === 0) continue;                                       // cross aisle
        const [x, z] = P(a, rowB(k)), hw = lx ? 1.5 : 1.1, hd = lx ? 1.1 : 1.5, c = AWN[(k * 2 + n) % AWN.length], face = k % 2 ? -1 : 1;
        place(g, x, z, hw, hd, 1.1, () => stall(a, rowB(k), c, face, P, lx));
      }
      // string lights strung between posts beside each row
      if (k === 2) continue;
      const b = rowB(k) + 3; let prev = null;
      for (let a = -A + 2; a <= A * 0.34; a += 9) {
        const [x, z] = P(a, b);
        if (!place(g, x, z, 0.2, 0.2, 3.6, () => { cyl(x, Y0 + 1.8, z, 0.08, 3.6, '#2c3238'); cyl(x, Y0 + 0.1, z, 0.22, 0.2, '#2c3238'); })) { prev = null; continue; }
        if (prev) {
          let last = [prev[0], Y0 + 3.55, prev[1]];
          for (let s = 1; s <= 6; s++) {
            const t = s / 6, p = [prev[0] + (x - prev[0]) * t, Y0 + 3.55 - Math.sin(t * Math.PI) * 0.55, prev[1] + (z - prev[1]) * t];
            const len = Math.hypot(p[0] - last[0], p[2] - last[2]);
            box((p[0] + last[0]) / 2, (p[1] + last[1]) / 2, (p[2] + last[2]) / 2, lx ? len : 0.04, 0.04, lx ? 0.04 : len, '#2c3238');
            if (s < 6) box(p[0], p[1] - 0.15, p[2], 0.26, 0.28, 0.26, s % 3 ? '#ffd890' : '#ff9a6a', 0, E);
            last = p;
          }
        }
        prev = [x, z];
      }
    }
    // cafe terrace with parasols at the other end
    const [tx, tz] = P(A * 0.68, 0);
    for (let j = Math.max(0, Math.floor(tz - (lx ? Bh - 2 : A * 0.28) - g.z0)); j < Math.min(g.nz, tz + (lx ? Bh - 2 : A * 0.28) - g.z0); j++)
      for (let i = Math.max(0, Math.floor(tx - (lx ? A * 0.28 : Bh - 2) - g.x0)); i < Math.min(g.nx, tx + (lx ? A * 0.28 : Bh - 2) - g.x0); i++)
        if (g.pav[j * g.nx + i]) g.mark[j * g.nx + i] = 1;
    for (let a = A * 0.45, row = 0; a <= A - 3; a += 5.8, row++) for (let b = -Bh + 4 + (row % 2) * 2.9; b <= Bh - 4; b += 5.8) {
      const [x, z] = P(a, b), c = AWN[(row + Math.round(b)) % AWN.length] || AWN[0];
      if (Math.abs(b) < 2) continue;
      flat(x, z, 3.6, 3.6, '#8a6a50');
      place(g, x, z, 1.1, 1.1, 0.9, () => {
        asset('cafeSet', x, z, { s: 1.15, ry: lx ? 0 : Math.PI / 2 });
        cyl(x, Y0 + 1.25, z, 0.05, 2.5, '#d8d8d4'); B.add(CONE, x, Y0 + 2.55, z, c, 0, rng() * 0.8, 0, 1.7, 0.6, 1.7); box(x, Y0 + 2.18, z, 0.16, 0.12, 0.16, '#ffe2a8', 0, E);
      });
    }
    for (let a = -A + 3; a <= A - 3; a += 7) for (const s of [-1, 1]) {
      const [x, z] = P(a, s * (Bh - 1.5));
      planterBox(g, x, z, lx);
    }
    for (const s of [-1, 1]) for (let a = -A + 5; a <= A - 4; a += 14) pit(g, ...P(a, s * (Bh - 4)), 'broadB', 5.5);
  }
  function stall(a, b, c, face, P, lx) {
    const bx = (da, db, y, la, h, lb, col, bl = B) => { const [x, z] = P(a + da, b + db * face); box(x, y, z, lx ? la : lb, h, lx ? lb : la, col, 0, bl); };
    bx(0, 0.35, Y0 + 0.45, 2.6, 0.9, 0.9, '#8a6a48'); bx(0, 0.35, Y0 + 0.93, 2.8, 0.07, 1.05, '#d9cdb5');
    for (const da of [-1.3, 1.3]) for (const db of [-0.8]) bx(da, db, Y0 + 1.25, 0.09, 2.5, 0.09, '#3a4048');
    for (let i = 0; i < 3; i++) bx(-1 + i, 0.15, Y0 + 2.55 + (i % 2) * 0.012, 1, 0.1, 2.3, i % 2 ? '#f1ede2' : c);   // striped awning
    for (const da of [-1.3]) bx(da, 0.8, Y0 + 1.25, 0.09, 2.5, 0.09, '#3a4048');
    bx(0, 1.3, Y0 + 2.38, 3, 0.28, 0.05, c);
    for (let i = 0; i < 3; i++) bx(-0.8 + i * 0.8, 0.35, Y0 + 1.1, 0.56, 0.26, 0.6, ['#e8603a', '#7fae3f', '#f2c53d', '#b3476a'][Math.floor(rng() * 4)]);
    bx(0, -0.55, Y0 + 0.4, 1.8, 0.8, 0.4, '#6b5138');
    bx(0, 0.9, Y0 + 2.3, 1.6, 0.08, 0.08, '#ffe2a8', E);
  }

  // =============== leftover paving: raised lawn beds, or flat lawn insets where nothing may stand ===============
  function beds(g) {
    const b0 = g.b, R = { x0: b0.minX, z0: b0.minZ, w: b0.w, d: b0.d, cx: b0.cx, cz: b0.cz };
    const { A, Bh, P, lx } = axes(R);
    for (let a = -A + 10, i = 0; a <= A - 10; a += 13, i++) for (let b = -Bh + 10, j = 0; b <= Bh - 10; b += 13, j++) {
      const [x, z] = P(a, b), hw = lx ? 3 : 1.8, hd = lx ? 1.8 : 3;
      if (!paved(g, x, z, hw + 0.8, hd + 0.8)) continue;                 // only ground that no feature uses yet
      const lawn = (i + j) % 2 ? '#5c9842' : '#68a64a';
      place(g, x, z, hw + 0.4, hd + 0.4, 0, () => {
        box(x, Y0 + 0.24, z, hw * 2, 0.48, hd * 2, '#8f897c'); box(x, Y0 + 0.5, z, hw * 2 - 0.5, 0.08, hd * 2 - 0.5, lawn); solid(x, z, hw, hd, 0.55);
        cells(g, g.mark, x, z, hw + 0.2, hd + 0.2, 1);
        asset(j % 2 ? 'birch' : 'broadA', x + (lx ? 1.2 : 0), z + (lx ? 0 : 1.2), { h: 5.5, ry: rng() * 6.28 }, Y0 + 0.5);
        for (let k = 0; k < 3; k++) asset(['flowerA', 'flowerB', 'grassTall'][k], x - (lx ? 1.6 - k * 0.7 : 0), z - (lx ? 0 : 1.6 - k * 0.7), { s: 1.3, ry: k }, Y0 + 0.5);
        box(x + (lx ? 0 : hw - 0.25), Y0 + 0.57, z + (lx ? hd - 0.25 : 0), lx ? hw * 1.4 : 0.45, 0.08, lx ? 0.45 : hd * 1.4, '#a97e52');
      });
    }
    parterres(g);
  }

  /** what is still bare (mostly over underground halls, where nothing may stand): up to two large flat formal gardens, four quarters with cross paths */
  function parterres(g) {
    const bare = new Uint8Array(g.nx * g.nz);
    for (let n = 0; n < 2; n++) {
      for (let c = 0; c < bare.length; c++) bare[c] = g.pav[c] && !g.mark[c] ? 1 : 0;
      const q = largestRect(g, bare); if (!q) return;
      const r = Math.min(14, Math.min(q.w, q.d) / 2 - 1); if (r < 6) return;
      const rings = [[0.93, 1, '#7d776b'], [0.64, 0.93, '#5c9842'], [0.57, 0.64, '#c96f8f'], [0.36, 0.45, '#d9b04a'], [0.45, 0.5, '#68a64a']];
      for (const [r0, r1, c] of rings) for (let k = 0; k < 4; k++) annulus2(q.cx, q.cz, r * r0, r * r1, Y1, c, 8, k * Math.PI / 2 + 0.09 / Math.max(r0, 0.4), Math.PI / 2 - 0.18 / Math.max(r0, 0.4));
      annulus2(q.cx, q.cz, r * 0.14, r * 0.2, Y1, '#7d776b', 24); annulus2(q.cx, q.cz, 0.01, r * 0.14, Y1, '#5c9842', 24);
      cells(g, g.mark, q.cx, q.cz, r + 1, r + 1, 1);
    }
  }

  // =============== secondary area and block edges ===============
  function grove(g, R) {
    const { A, Bh, P } = axes(R);
    for (let a = -A + 3.5, i = 0; a <= A - 3; a += 7.5, i++) for (let b = -Bh + 3.5, j = 0; b <= Bh - 3; b += 7.5, j++) {
      const [x, z] = P(a, b);
      if ((i + j) % 2 === 0) pit(g, x, z, i % 2 ? 'broadA' : 'maple', 5.8);
      else place(g, x, z, 1.4, 1.4, 0.5, () => {
        box(x, Y0 + 0.24, z, 2.8, 0.48, 2.8, '#cfc9bb'); box(x, Y0 + 0.5, z, 2.4, 0.08, 2.4, '#4d8a3c'); cells(g, g.mark, x, z, 1.4, 1.4, 1);
        for (let k = 0; k < 4; k++) asset(k % 2 ? 'flowerC' : 'bushSmall', x + (k < 2 ? -0.6 : 0.6), z + (k % 2 ? -0.6 : 0.6), { s: k % 2 ? 1.4 : 0.6, ry: rng() * 6.28 }, Y0 + 0.5);
      });
    }
  }
  function edge(g) {
    const b = g.b;
    for (const [side, x0, z0, dx, dz, L] of [[0, b.minX + 2.5, b.minZ, 0, 1, b.d], [1, b.maxX - 2.5, b.minZ, 0, 1, b.d], [2, b.minX, b.minZ + 2.5, 1, 0, b.w], [3, b.minX, b.maxZ - 2.5, 1, 0, b.w]]) {
      for (let t = 9, k = side; t <= L - 9; t += 9.5, k++) {
        const x = x0 + dx * t, z = z0 + dz * t;
        if (k % 3 === 0) lamp(g, x, z); else pit(g, x, z, 'broadA', 5.2);
      }
    }
  }

  // ---------------- 2. build + 3. meshes (called here, after every const helper above exists) ----------------
  run();
  function run() {
    for (const g of cands) {
      const R = g.main, pal = PAL[g.design];
      ({ fountain, forecourt, terrace, market })[g.design](g, R, pal);
      const second = largestRect(g, g.soft, R);
      if (second && Math.min(second.w, second.d) >= 12) grove(g, second);
      edge(g); beds(g);
      pave(g, pal);                   // last: joints skip cells covered by the features above
      stats.places++; stats.list.push([g.design, Math.round(g.b.cx), Math.round(g.b.cz)]);
    }

    // ---------------- 3. meshes (2 draw calls) ----------------
    const matS = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0.05 });
    const matE = new THREE.MeshBasicMaterial({ vertexColors: true });
    for (const [bld, mat, cast] of [[B, matS, true], [E, matE, false]]) {
      const geo = bld.build(); if (!geo) continue;
      const m = new THREE.Mesh(geo, mat); m.name = 'mcBlocks'; m.castShadow = cast; m.receiveShadow = cast; m.matrixAutoUpdate = false; m.userData.noCollide = true; group.add(m);
    }
    ctx.onTimeChange((c) => matE.color.setScalar(0.42 + 2.0 * c.nightFactor));
    stats.tris = Math.round(B.tris + E.tris);
    group.userData.blocks = stats;
  }
}
