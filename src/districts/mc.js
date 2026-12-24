// District MC 中央区 (theme cbd) — premium CBD street furniture: LED light columns & bollards, tree pits / planters,
// benches, bike-share docks, delivery-rider hub, wayfinding totems, newsstands, plaza sculptures + paving accents.
// Everything is merged into 3 meshes (solid vertex-coloured, emissive LED, text screens) => 3 draw calls.
// Placement: sidewalk furniture strip on arterials/avenues (walk lane >= 3 m kept), plazas/kiosks in open block interior,
// all through kit.placeable + own occupancy + 3.5 m shop-door lanes + crosswalk setbacks.
import * as THREE from 'three';
import { Builder, Frame, C, lightColumn, bollard, planter, treePit, bench, bikeDock, riderArea, totem, sculpture, kiosk, makeAtlas, screenGeometry } from './mc/parts.js';
import { buildBlocks } from './mc/blocks.js';

const DISC = new THREE.CylinderGeometry(1, 1, 1, 24);
const SIDEWALK_Y = 0.18, PAD_Y = 0.1;

export async function refine(kit) {
  const t0 = performance.now(), { ctx, plan, d, rng, group } = kit, rect = d.rect;
  const lineAt = (axis, c) => kit.lineRoad(axis, Math.round((c + plan.HALF) / plan.CELL));   // road along the grid line at coordinate c
  const B = new Builder(), E = new Builder(), scr = [];
  const occ = new Map(), OG = 8;                       // own occupancy {x,z,r}, 8 m grid
  const free = (x, z, r) => {
    for (let i = Math.floor((x - r - 4) / OG); i <= Math.floor((x + r + 4) / OG); i++) for (let j = Math.floor((z - r - 4) / OG); j <= Math.floor((z + r + 4) / OG); j++)
      for (const o of occ.get(i + ',' + j) || []) if ((x - o.x) ** 2 + (z - o.z) ** 2 < (r + o.r) ** 2) return false;
    return true;
  };
  // shop-door lanes (3 m clear + prop radius), read now (door positions can be moved at runtime)
  const doors = new Map(), DG = 8;
  for (const dr of plan.doors || []) {
    if (dr.type !== 'shop' && dr.type !== 'mall') continue;
    if (dr.x < rect.minX - 8 || dr.x > rect.maxX + 8 || dr.z < rect.minZ - 8 || dr.z > rect.maxZ + 8) continue;
    const k = Math.floor(dr.x / DG) + ',' + Math.floor(dr.z / DG); (doors.get(k) || doors.set(k, []).get(k)).push(dr);
  }
  const nearDoor = (x, z, r) => {
    const lim = 3.6 + r;
    for (let i = Math.floor((x - lim) / DG); i <= Math.floor((x + lim) / DG); i++) for (let j = Math.floor((z - lim) / DG); j <= Math.floor((z + lim) / DG); j++)
      for (const q of doors.get(i + ',' + j) || []) if ((q.x - x) ** 2 + (q.z - z) ** 2 < lim * lim) return true;
    return false;
  };
  const ok = (x, z, r) => free(x, z, r) && !nearDoor(x, z, r) && kit.placeable(x, z, r);
  // box footprint -> sampled circle checks along its length; registers collider + occupancy
  const solid = (F, u, v, lu, lv, h = 1, test = true) => {
    const [x, z] = F.w(u, v), hw = (F.vert ? lv : lu) / 2, hd = (F.vert ? lu : lv) / 2, r = Math.min(hw, hd) + 0.05;
    if (test) {
      const n = Math.min(5, Math.max(1, Math.ceil(Math.max(hw, hd) / Math.max(r, 0.3))));
      for (let i = 0; i < n + 1; i++) {
        const t = n ? (i / n) * 2 - 1 : 0, px = x + (hw > hd ? t * (hw - r) : 0), pz = z + (hw > hd ? 0 : t * (hd - r));
        if (!ok(px, pz, r)) return false;
      }
    }
    return { x, z, hw, hd, h, r };
  };
  const commit = (s, y0) => {
    kit.collider({ minX: s.x - s.hw, maxX: s.x + s.hw, minZ: s.z - s.hd, maxZ: s.z + s.hd, y0, y1: y0 + s.h });
    const k = Math.floor(s.x / OG) + ',' + Math.floor(s.z / OG); (occ.get(k) || occ.set(k, []).get(k)).push({ x: s.x, z: s.z, r: Math.max(s.hw, s.hd) });
  };
  const put = (F, u, v, lu, lv, h, draw, y0 = SIDEWALK_Y) => { const s = solid(F, u, v, lu, lv, h); if (!s) return false; draw(); commit(s, y0); return true; };
  const stats = { sidewalkModules: 0, plazas: 0, kiosks: 0, props: 0 };

  // ---------------- sidewalk furniture strip along arterials / avenues ----------------
  const lines = [-480, -240, 0, 240, 480];
  for (const vert of [true, false]) for (const L of lines) {
    const lt = lineAt(vert ? 'z' : 'x', L), art = lt.type === 'arterial', crossAxis = vert ? 'x' : 'z';
    for (const s of [-1, 1]) {
      if ((L === 480 && s === 1) || (L === -480 && s === -1)) continue;        // outside the district
      const F = new Frame(B, E, vert, L, s, SIDEWALK_Y, ctx.assets);
      const off = art ? 11.9 : 7.85;  // furniture centre line distance from road centre
      for (let k = 0; k < 8; k++) {
        const c0 = -480 + 120 * k, c1 = c0 + 120;
        const u0 = c0 + lineAt(crossAxis, c0).width / 2 + 7, u1 = c1 - lineAt(crossAxis, c1).width / 2 - 7;   // crosswalk setbacks
        const mid = (u0 + u1) / 2, r = rng();
        const kind = art
          ? (r < 0.22 ? 'dock' : r < 0.42 ? 'rider' : r < 0.62 ? 'totem' : r < 0.85 ? 'trees' : 'planters')
          : (r < 0.25 ? 'totem' : 'bollards');
        const hue = [C.ledC, C.ledW, C.ledM, C.ledA][Math.floor(rng() * 4)];
        let placed = 0;
        for (let t = 0; t < 3 && !placed; t++) {
          const u = mid + (t === 0 ? 0 : (t % 2 ? 1 : -1) * 5 * Math.ceil(t / 2)) + (rng() - 0.5) * 3;
          if (u < u0 + 4 || u > u1 - 4) continue;
          const v = off;
          if (kind === 'dock') { const n = art ? 4 : 3; if (put(F, u, v - 0.1, n * 1.5, 0.8, 1, () => bikeDock(F, u, v - 0.1, n))) placed++; }
          else if (kind === 'rider' && art) { if (put(F, u, v + 0.1, 7.2, 1.6, 1.2, () => riderArea(F, u, v + 0.1, 4))) placed++; }
          else if (kind === 'totem') { const cell = Math.floor(rng() * 4); if (put(F, u, v, 0.9, 0.4, 2.7, () => totem(F, u, v, cell, scr))) placed++; }
          else if (kind === 'trees' && art) {
            for (let i = 0; i < 3; i++) { const uu = u - 8 + i * 8; if (uu > u0 + 1 && uu < u1 - 1 && put(F, uu, v, 1.2, 1.2, 4.5, () => treePit(F, uu, v, 0.9 + rng() * 0.25))) placed++; }
          } else if (kind === 'planters' && art) {
            for (let i = 0; i < 2; i++) { const uu = u - 3 + i * 6; if (put(F, uu, v, 2.2, 0.8, 1.3, () => planter(F, uu, v, 2.2, 0.8))) placed++; }
            put(F, u, v + 0.1, 1.7, 0.55, 1.0, () => bench(F, u, v + 0.1));
          } else if (kind === 'bollards') {
            for (let i = 0; i < 4; i++) { const uu = u - 4.5 + i * 3; put(F, uu, v - 0.15, 0.2, 0.2, 0.8, () => bollard(F, uu, v - 0.15, hue)) && placed++; }
          }
        }
        // LED light column at one end of the interval (every interval on arterials, every other on avenues)
        if (art || k % 2 === 0) { const u = u0 + 3 + rng() * 3; put(F, u, off - 0.2, 0.4, 0.4, 4.3, () => lightColumn(F, u, off - 0.2, hue)) && placed++; }
        if (placed) { stats.sidewalkModules++; const [mx, mz] = F.w(mid, off); (stats.mod ||= []).push([kind, Math.round(mx), Math.round(mz)]); }
      }
    }
  }

  stats.msSidewalk = +(performance.now() - t0).toFixed(1);
  // ---------------- plazas (sculpture + planters + benches + paving) and newsstands inside the blocks ----------------
  const blocks = plan.blocks.filter(b => b.districtId === d.id && ['cbd', 'commercial', 'resHigh', 'civic'].includes(b.zone));
  const spots = [], kspots = [];
  blocks.sort((a, b) => (b.zone === 'cbd') - (a.zone === 'cbd') || rng() - 0.5);
  for (const b of blocks) {
    if (spots.length > 40 && kspots.length > 30) break;
    for (let x = b.minX + 8; x <= b.maxX - 8; x += 18) for (let z = b.minZ + 8; z <= b.maxZ - 8; z += 18) if (ok(x, z, 6.5)) spots.push({ x, z, r: 6.5, cbd: b.zone === 'cbd' });
    for (let t = 8; t < Math.max(b.w, b.d) - 8; t += 28) for (const [x, z] of [[b.minX + 3.5, b.minZ + t], [b.maxX - 3.5, b.minZ + t], [b.minX + t, b.minZ + 3.5], [b.minX + t, b.maxZ - 3.5]])
      if (x < b.maxX && z < b.maxZ && ok(x, z, 1.8)) kspots.push({ x, z, b });
  }
  // greedy: far-apart plazas, cbd blocks first
  spots.sort((a, b) => (b.cbd - a.cbd) || (rng() - 0.5));
  const chosen = [];
  for (const sp of spots) { if (chosen.length >= 14) break; if (chosen.every(c => Math.hypot(c.x - sp.x, c.z - sp.z) > 70)) chosen.push(sp); }
  chosen.forEach((sp, i) => {
    const F = new Frame(B, E, true, sp.x, 1, PAD_Y, ctx.assets); // origin at spot: u = z offset, v = x offset (vert: x = o + v, z = u)
    const pz = sp.z;
    // paving: round granite disc with a lighter ring and gold centre inset
    const [cx, cz] = [sp.x, pz];
    B.add(DISC, cx, PAD_Y + 0.0175, cz, C.granite, 0, 0, 0, 6.2, 0.035, 6.2);
    B.add(DISC, cx, PAD_Y + 0.0325, cz, '#b9b4a8', 0, 0, 0, 5.0, 0.065, 5.0);
    B.add(DISC, cx, PAD_Y + 0.0475, cz, C.granite, 0, 0, 0, 3.6, 0.095, 3.6);
    F.halo(pz, 0, 0.065, 5.7, i % 2 ? C.ledM : C.ledC); F.halo(pz, 0, 0.065, 6.0, C.ledW);
    sculpture(F, pz, 0, i);                                                    // u = world z, v = world x offset
    const sc = { x: cx, z: cz, hw: 1.9, hd: 1.9, h: 6 }; commit(sc, PAD_Y);
    for (let a = 0; a < 4; a++) {                                              // 4 ring-side benches + 4 LED bollards + planters
      const ang = a * Math.PI / 2 + Math.PI / 4, bx = cx + Math.cos(ang) * 4.6, bz = cz + Math.sin(ang) * 4.6;
      if (free(bx, bz, 1) && kit.placeable(bx, bz, 1)) {
        planter(F, bz, bx - cx, 1.8, 0.9); commit({ x: bx, z: bz, hw: 0.9, hd: 0.9, h: 1.3 }, PAD_Y);
      }
      const px = cx + Math.cos(ang + Math.PI / 4) * 5.4, pz2 = cz + Math.sin(ang + Math.PI / 4) * 5.4;
      if (free(px, pz2, 0.3) && kit.placeable(px, pz2, 0.3)) { bollard(F, pz2, px - cx, i % 2 ? C.ledM : C.ledC); commit({ x: px, z: pz2, hw: 0.12, hd: 0.12, h: 0.8 }, PAD_Y); }
    }
    stats.plazas++; (stats.plazaAt ||= []).push([Math.round(cx), Math.round(cz)]);
  });
  // newsstands: at most 8, >= 90 m apart, kiosk back to the nearest block edge side
  kspots.sort(() => rng() - 0.5);
  const kch = [];
  for (const k of kspots) {
    if (kch.length >= 8) break;
    if (!kch.every(c => Math.hypot(c.x - k.x, c.z - k.z) > 90) || !chosen.every(c => Math.hypot(c.x - k.x, c.z - k.z) > 20)) continue;
    const b = k.b, dl = [k.x - b.minX, b.maxX - k.x, k.z - b.minZ, b.maxZ - k.z], m = Math.min(...dl), side = dl.indexOf(m);
    // frame: v outward from road -> buildings; (vert road at x = edge) west edge: s=+1; east edge: s=-1 ...
    const F = side < 2 ? new Frame(B, E, true, side === 0 ? b.minX : b.maxX, side === 0 ? 1 : -1, PAD_Y, ctx.assets) : new Frame(B, E, false, side === 2 ? b.minZ : b.maxZ, side === 2 ? 1 : -1, PAD_Y, ctx.assets);
    const u = side < 2 ? k.z : k.x, v = side < 2 ? k.x - (side === 0 ? b.minX : b.maxX) : k.z - (side === 2 ? b.minZ : b.maxZ), vv = Math.abs(v);
    const s = solid(F, u, vv, 2.7, 2.4, 3, true); if (!s) continue;
    kiosk(F, u, vv, kch.length % 2, scr); commit(s, PAD_Y); kch.push(k); stats.kiosks++;
  }

  stats.msPlaza = +(performance.now() - t0).toFixed(1);
  buildBlocks(kit, { free, scr, plazas: stats.plazaAt || [] });   // open blocks -> plazas (mc/blocks.js); before the meshes so its totem screens join the text mesh
  // ---------------- meshes (3 draw calls) ----------------
  const matS = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.65, metalness: 0.15 });
  const matE = new THREE.MeshBasicMaterial({ vertexColors: true });
  const gS = B.build(), gE = E.build(), gT = screenGeometry(scr);
  const mk = (g, mat, cast) => { if (!g) return null; const m = new THREE.Mesh(g, mat); m.castShadow = cast; m.receiveShadow = true; m.matrixAutoUpdate = false; m.userData.noCollide = true; group.add(m); return m; };
  mk(gS, matS, true); mk(gE, matE, false);
  const atlas = makeAtlas();
  const matT = new THREE.MeshBasicMaterial({ map: atlas || null, color: 0xffffff, side: THREE.FrontSide });
  mk(gT, matT, false);
  ctx.onTimeChange((c) => { const n = c.nightFactor; matE.color.setScalar(0.22 + 1.05 * n); matT.color.setScalar(0.6 + 0.55 * n); });
  stats.tris = (gS ? gS.attributes.position.count : 0) / 3 + (gE ? gE.attributes.position.count : 0) / 3 + scr.length * 2;
  kit.stats = stats; ctx.mcStats = stats;
}
