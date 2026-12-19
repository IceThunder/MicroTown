// =====================================================================
//  roadSigns - ramp / exit guide signs for the riverside boulevard (roadsV2 only; RFC 0001 P5, issue #54).
//  Per exit (diverge node, see roadSignPlan.js): a roadside advance sign (230 m), an overhead gantry with an "ahead" panel and an
//  "exit" panel (100 m). Green guide-sign panels, white text: destination = fictional district name from plan.districts (names via
//  i18n pair(), tags via bi()), direction arrows drawn as vector shapes. Right / left traffic from getRegion().drivingSide:
//  the signs stand over / beside the lane group the driver actually uses and the exit arrow points to the side the ramp leaves.
//  One shared canvas atlas (generated for the active language), one mesh per ~960 m tile, LOD far 800 m.
// =====================================================================
import { getRegion } from '../core/region.js';
import { pair, bi, cjkFont } from '../core/i18n.js';
import { Mesher } from './geo.js';
import { poseAt, roadAt } from '../props/curves.js';
import { planRoadSigns, GANTRY_D, ADVANCE_D } from './roadSignPlan.js';

const CW = 512, CH = 256, COLS = 4, TILE = 960;
const GREEN = '#0b6e47', GREEN2 = '#0f8a5a';

function arrow(g, cx, cy, s, deg) {            // vector arrow, 0 deg = up, +45 = up-right
  g.save(); g.translate(cx, cy); g.rotate(deg * Math.PI / 180);
  g.fillStyle = '#fff';
  g.beginPath(); g.moveTo(0, -s * 0.55); g.lineTo(s * 0.42, -s * 0.05); g.lineTo(s * 0.16, -s * 0.05); g.lineTo(s * 0.16, s * 0.55);
  g.lineTo(-s * 0.16, s * 0.55); g.lineTo(-s * 0.16, -s * 0.05); g.lineTo(-s * 0.42, -s * 0.05); g.closePath(); g.fill();
  g.restore();
}
function fit(g, text, px, maxW, font) {
  g.font = `bold ${px}px ${font}`;
  const w = g.measureText(text).width;
  if (w > maxW) { px *= maxW / w; g.font = `bold ${px}px ${font}`; }
  return px;
}
function chip(g, x, y, text, font, fg, bg) {
  g.font = `bold 34px ${font}`;
  const w = g.measureText(text).width + 26;
  g.fillStyle = bg; g.beginPath(); g.roundRect(x, y, w, 46, 8); g.fill();
  g.fillStyle = fg; g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillText(text, x + 13, y + 24);
}
/** draw one sign cell: kind 'ahead' | 'exit' | 'adv'; dir deg of the arrow; dest names object; extra = tag text */
function drawCell(g, x, y, c, font) {
  g.save(); g.beginPath(); g.rect(x, y, CW, CH); g.clip(); g.translate(x, y);
  g.fillStyle = GREEN; g.fillRect(0, 0, CW, CH);
  const gr = g.createLinearGradient(0, 0, 0, CH); gr.addColorStop(0, 'rgba(255,255,255,0.10)'); gr.addColorStop(1, 'rgba(0,0,0,0.12)');
  g.fillStyle = gr; g.fillRect(0, 0, CW, CH);
  g.strokeStyle = '#fff'; g.lineWidth = 7; g.beginPath(); g.roundRect(10, 10, CW - 20, CH - 20, 18); g.stroke();
  const [name, sub] = pair(c.dest);
  const [tag] = bi(c.kind === 'ahead' ? '直行' : '出口', c.kind === 'ahead' ? 'Ahead' : 'Exit', c.kind === 'ahead' ? '直進' : '出口');
  arrow(g, 96, 138, 150, c.deg);
  g.textBaseline = 'middle'; g.textAlign = 'left';
  chip(g, 190, 26, tag, font, GREEN2, '#fff');
  if (c.extra) { const [ex] = c.extraBi; g.font = `bold 30px ${font}`; g.fillStyle = '#ffe27a'; g.textAlign = 'right'; g.fillText(ex, CW - 28, 50); }
  g.fillStyle = '#fff'; g.textAlign = 'left';
  const px = fit(g, name, 92, CW - 200 - 24, font);
  g.fillText(name, 190, 132);
  if (sub) { g.fillStyle = '#d6f0e1'; fit(g, sub, 36, CW - 214, font); g.fillText(sub, 190, 132 + px * 0.55 + 22); }
  g.restore();
}

export function buildRoadSigns(ctx, group) {
  const { THREE, plan } = ctx;
  const region = getRegion(), font = cjkFont();
  const { exits } = planRoadSigns(plan, region.drivingSide);
  if (!exits.length) return null;

  // ---- cells ----
  const cells = [], cellIdx = new Map();
  const cellFor = (kind, deg, dest, extraKey, extraBi) => {
    if (!dest) return 0;
    const key = `${kind}|${deg}|${dest.key}|${extraKey || ''}`;
    if (!cellIdx.has(key)) { cellIdx.set(key, cells.length + 1); cells.push({ kind, deg, dest: dest.names || { zh: dest.name, en: dest.name }, extra: extraKey, extraBi }); }
    return cellIdx.get(key);
  };
  const jobs = exits.map(e => {
    const deg = e.rampSide > 0 ? 45 : -45;
    const exitDest = e.exitDest || e.aheadDest, aheadDest = e.aheadDest || e.exitDest;
    const viaBridge = e.viaBridge ? bi('过河', 'Cross river', '川を渡る') : null;
    return {
      e, ahead: cellFor('ahead', 0, aheadDest), exit: cellFor('exit', deg, exitDest, viaBridge ? 'bridge' : '', viaBridge),
      adv: cellFor('adv', deg, exitDest, '200', bi('200 米', '200 m', '200 m')),
    };
  });
  const rows = Math.ceil((cells.length + 1) / COLS);
  const cv = document.createElement('canvas'); cv.width = COLS * CW; cv.height = rows * CH;
  const g = cv.getContext('2d');
  g.fillStyle = '#23262e'; g.fillRect(0, 0, cv.width, cv.height);
  g.fillStyle = '#80868e'; g.fillRect(CW / 2, 0, CW / 2, CH);       // cell 0: left half dark, right half grey (structure)
  cells.forEach((c, i) => { const k = i + 1; drawCell(g, (k % COLS) * CW, Math.floor(k / COLS) * CH, c, font); });
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8; tex.generateMipmaps = true; tex.minFilter = THREE.LinearMipmapLinearFilter;
  const W = cv.width, H = cv.height;
  const rect = (k, ins = 0.012) => {
    const col = k % COLS, row = Math.floor(k / COLS), ix = CW * ins, iy = CH * ins;
    return { u0: (col * CW + ix) / W, u1: ((col + 1) * CW - ix) / W, v1: 1 - (row * CH + iy) / H, v0: 1 - ((row + 1) * CH - iy) / H };
  };
  const dark = { u0: 40 / W, u1: 200 / W, v1: 1 - 40 / H, v0: 1 - 200 / H }, grey = { u0: (CW / 2 + 40) / W, u1: (CW - 40) / W, v1: 1 - 40 / H, v0: 1 - 200 / H };

  // ---- geometry ----
  const tiles = new Map();
  const mesher = (x, z) => {
    const k = Math.floor((x + plan.HALF) / TILE) + ',' + Math.floor((z + plan.HALF) / TILE);
    let m = tiles.get(k); if (!m) tiles.set(k, m = new Mesher()); return m;
  };
  let nSigns = 0;
  for (const j of jobs) {
    const e = j.e, c = e.chain, sg = e.sigma, dsg = e.dsg, len = c.curve.len;
    const at = (d, lat) => {       // pose d metres before the nose along the travel direction, lat > 0 right of TRAVEL
      const S = Math.max(2, Math.min(len - 2, e.Sn - sg * d));
      const P = poseAt(c.curve, S, sg * lat);
      const Tx = sg * P.tx, Tz = sg * P.tz;
      return { x: P.x, y: P.y, z: P.z, nx: -Tx, nz: -Tz, rx: -Tz, rz: Tx };      // n faces the approaching driver, r = driver's right
    };
    const r0 = roadAt(c, Math.max(2, Math.min(len - 2, e.Sn - sg * GANTRY_D))), cw = r0.carriageway / 2, med = (r0.median || 0) / 2;
    // overhead gantry: posts in the median edge and on the outer kerb, a beam, two panels (inner = ahead, outer = exit)
    {
      const latIn = dsg * (med + 0.3), latOut = dsg * (cw + 1.9);
      const A = at(GANTRY_D, latIn), B = at(GANTRY_D, latOut), M = mesher(A.x, A.z);
      const y = A.y;
      for (const P of [A, B]) M.box(P.x, y + 3.9, P.z, P.rx, P.rz, P.nx, P.nz, 0.25, 3.9, 0.25, grey, grey, 1);
      const mx = (A.x + B.x) / 2, mz = (A.z + B.z) / 2, half = Math.hypot(B.x - A.x, B.z - A.z) / 2, F = at(GANTRY_D, (latIn + latOut) / 2);
      M.box(mx, y + 7.2, mz, F.rx, F.rz, F.nx, F.nz, half + 0.25, 0.28, 0.28, grey, grey, 1);
      for (const [cell, lat] of [[j.ahead, dsg * 6.0], [j.exit, dsg * 12.0]]) {
        if (!cell) continue;
        const P = at(GANTRY_D, lat);
        M.box(P.x + P.nx * 0.45, y + 5.9, P.z + P.nz * 0.45, P.rx, P.rz, P.nx, P.nz, 2.2, 1.1, 0.06, rect(cell), dark, 1);
        nSigns++;
      }
    }
    // roadside advance sign (driver's side verge)
    if (j.adv) {
      const P = at(ADVANCE_D, dsg * (cw + 4.8)), M = mesher(P.x, P.z), y = P.y;
      for (const o of [-1.4, 1.4]) M.box(P.x + P.rx * o, y + 2.2, P.z + P.rz * o, P.rx, P.rz, P.nx, P.nz, 0.1, 2.2, 0.1, grey, grey, 1);
      M.box(P.x + P.nx * 0.14, y + 3.5, P.z + P.nz * 0.14, P.rx, P.rz, P.nx, P.nz, 1.9, 0.95, 0.06, rect(j.adv), dark, 1);
      nSigns++;
    }
  }

  // ---- mesh ----
  const mat = new THREE.MeshBasicMaterial({ map: tex, vertexColors: true, side: THREE.DoubleSide, toneMapped: true });
  let draw = 0;
  for (const M of tiles.values()) {
    const geo = M.build(THREE); if (!geo) continue;
    const mesh = new THREE.Mesh(geo, mat); mesh.matrixAutoUpdate = false; mesh.name = 'roadSigns';
    mesh.castShadow = true;
    group.add(mesh); ctx.lod.register(mesh, { far: 800 }); draw++;
  }
  ctx.onTimeChange((c) => { const k = 1 - 0.18 * c.nightFactor; mat.color.setRGB(k, k, k); });
  console.info(`[roadSigns] exits ${exits.length}, signs ${nSigns}, cells ${cells.length}, draw ${draw}, side ${region.drivingSide}`);
  return { exits: exits.length, signs: nSigns, draw };
}
