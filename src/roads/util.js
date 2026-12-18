// Shared helpers for roads / bridges / railway: geometry buffer, textures, materials, intersection layout.
import * as THREE from 'three';
import { getRegion } from '../core/region.js';

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/** Simple growable geometry buffer with world-planar UVs. */
export class GeoBuf {
  constructor(us = 0.25) {
    this.pos = []; this.nor = []; this.uv = []; this.col = []; this.idx = []; this.n = 0;
    this.us = us; this.c = [1, 1, 1];
  }
  color(hex) { const c = new THREE.Color(hex); this.c = [c.r, c.g, c.b]; return this; }
  rgb(r, g, b) { this.c = [r, g, b]; return this; }
  get empty() { return this.n === 0; }
  /** quad a,b,c,d (ccw from the visible side); `hint` flips winding if its normal points away. uvs: optional [u,v]x4 */
  quad(a, b, c, d, hint, uvs) {
    let nrm = norm(cross(sub(b, a), sub(d, a)));
    let P = [a, b, c, d];
    let U = uvs;
    if (hint && dot(nrm, hint) < 0) { P = [a, d, c, b]; nrm = [-nrm[0], -nrm[1], -nrm[2]]; if (U) U = [U[0], U[3], U[2], U[1]]; }
    if (!U) {
      const us = this.us;
      if (Math.abs(nrm[1]) > 0.7) U = P.map(p => [p[0] * us, p[2] * us]);
      else if (Math.abs(nrm[0]) > Math.abs(nrm[2])) U = P.map(p => [p[2] * us, p[1] * us]);
      else U = P.map(p => [p[0] * us, p[1] * us]);
    }
    const b0 = this.n;
    for (let i = 0; i < 4; i++) {
      this.pos.push(P[i][0], P[i][1], P[i][2]);
      this.nor.push(nrm[0], nrm[1], nrm[2]);
      this.uv.push(U[i][0], U[i][1]);
      this.col.push(this.c[0], this.c[1], this.c[2]);
    }
    this.idx.push(b0, b0 + 1, b0 + 2, b0, b0 + 2, b0 + 3);
    this.n += 4;
  }
  /** generic box from centre + half-extent frame vectors (right-handed: ex x ey = ez) */
  frameBox(c, ex, ey, ez, noBottom = true) {
    const C = (sx, sy, sz) => [c[0] + sx * ex[0] + sy * ey[0] + sz * ez[0], c[1] + sx * ex[1] + sy * ey[1] + sz * ez[1], c[2] + sx * ex[2] + sy * ey[2] + sz * ez[2]];
    this.quad(C(-1, 1, 1), C(1, 1, 1), C(1, 1, -1), C(-1, 1, -1));
    if (!noBottom) this.quad(C(-1, -1, -1), C(1, -1, -1), C(1, -1, 1), C(-1, -1, 1));
    this.quad(C(-1, -1, 1), C(1, -1, 1), C(1, 1, 1), C(-1, 1, 1));
    this.quad(C(1, -1, -1), C(-1, -1, -1), C(-1, 1, -1), C(1, 1, -1));
    this.quad(C(1, -1, 1), C(1, -1, -1), C(1, 1, -1), C(1, 1, 1));
    this.quad(C(-1, -1, -1), C(-1, -1, 1), C(-1, 1, 1), C(-1, 1, -1));
  }
  box(x0, x1, y0, y1, z0, z1, noBottom = true) {
    if (x1 <= x0 || y1 <= y0 || z1 <= z0) return;
    this.frameBox([(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2], [(x1 - x0) / 2, 0, 0], [0, (y1 - y0) / 2, 0], [0, 0, (z1 - z0) / 2], noBottom);
  }
  /** box along p0->p1 with cross-section w (horizontal) x h (vertical-ish) */
  obox(p0, p1, w, h, up = [0, 1, 0], noBottom = false) {
    const d = sub(p1, p0); const L = Math.hypot(d[0], d[1], d[2]); if (L < 1e-4) return;
    const dir = [d[0] / L, d[1] / L, d[2] / L];
    let ey = sub(up, dir.map(v => v * dot(up, dir)));
    if (Math.hypot(ey[0], ey[1], ey[2]) < 1e-3) ey = [0, 0, 1];
    ey = norm(ey);
    const ez = cross(dir, ey);
    this.frameBox([(p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2, (p0[2] + p1[2]) / 2],
      dir.map(v => v * L / 2), ey.map(v => v * h / 2), ez.map(v => v * w / 2), noBottom);
  }
  cyl(cx, y0, y1, cz, r, seg = 12) {
    for (let i = 0; i < seg; i++) {
      const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2;
      const p0 = [cx + Math.cos(a0) * r, 0, cz + Math.sin(a0) * r], p1 = [cx + Math.cos(a1) * r, 0, cz + Math.sin(a1) * r];
      const mid = [(p0[0] + p1[0]) / 2 - cx, 0, (p0[2] + p1[2]) / 2 - cz];
      this.quad([p0[0], y0, p0[2]], [p1[0], y0, p1[2]], [p1[0], y1, p1[2]], [p0[0], y1, p0[2]], mid);
    }
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setIndex(this.n > 65000 ? new THREE.Uint32BufferAttribute(this.idx, 1) : new THREE.Uint16BufferAttribute(this.idx, 1));
    g.computeBoundingSphere(); g.computeBoundingBox();
    return g;
  }
}

function canvasTex(w, h, draw, opts = {}) {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  draw(cv.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = THREE.RepeatWrapping; t.wrapT = opts.clampT ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = opts.aniso ?? 8;
  return t;
}
function noise(g, w, h, n, a, spread) {
  for (let i = 0; i < n; i++) {
    const v = 128 + (Math.random() - 0.5) * spread;
    g.fillStyle = `rgba(${v},${v},${v},${a})`;
    g.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 2, 1 + Math.random() * 2);
  }
}

const cache = new WeakMap();
/** Materials/textures shared by roads and bridges (cached per ctx). */
export function getShared(ctx) {
  if (cache.has(ctx)) return cache.get(ctx);
  const aniso = Math.min(8, ctx.renderer.capabilities.getMaxAnisotropy());
  const asphaltTex = canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#4a4d51'; g.fillRect(0, 0, w, h);
    noise(g, w, h, 5000, 0.35, 90);
    for (let i = 0; i < 6; i++) { g.strokeStyle = 'rgba(20,20,22,0.25)'; g.lineWidth = 1; g.beginPath(); const x = Math.random() * w, y = Math.random() * h; g.moveTo(x, y); g.lineTo(x + (Math.random() - 0.5) * 80, y + (Math.random() - 0.5) * 80); g.stroke(); }
  }, { aniso });
  const pavingTex = canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#b4b1aa'; g.fillRect(0, 0, w, h);
    const n = 4, s = w / n;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const v = 168 + Math.random() * 22; g.fillStyle = `rgb(${v},${v - 2},${v - 8})`; g.fillRect(i * s + 1.5, j * s + 1.5, s - 3, s - 3);
    }
    noise(g, w, h, 1500, 0.15, 60);
  }, { aniso });
  const concreteTex = canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = '#b8b7b2'; g.fillRect(0, 0, w, h); noise(g, w, h, 1800, 0.22, 50);
    g.fillStyle = 'rgba(60,60,60,0.25)'; g.fillRect(0, h - 2, w, 2); g.fillRect(w - 2, 0, 2, h);
  }, { aniso });
  const dashTex = canvasTex(128, 4, (g, w, h) => { g.fillStyle = '#fff'; g.fillRect(0, 0, 48, h); }, { clampT: true, aniso });
  const zebraTex = canvasTex(32, 4, (g, w, h) => { g.fillStyle = '#fff'; g.fillRect(0, 0, 16, h); }, { clampT: true, aniso });
  const mark = (map) => new THREE.MeshLambertMaterial({ map, transparent: true, depthWrite: false, vertexColors: true });
  const S = {
    asphalt: new THREE.MeshStandardMaterial({ map: asphaltTex, vertexColors: true, roughness: 0.93, metalness: 0 }),
    paving: new THREE.MeshStandardMaterial({ map: pavingTex, vertexColors: true, roughness: 0.9, metalness: 0 }),
    concrete: new THREE.MeshStandardMaterial({ map: concreteTex, vertexColors: true, roughness: 0.88, metalness: 0 }),
    steel: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.5 }),
    dash: mark(dashTex), zebra: mark(zebraTex),
  };
  cache.set(ctx, S);
  return S;
}

/** Per-intersection layout (which arms exist and the cross widths). */
export function layoutIntersections(plan) {
  const lay = new Map();
  for (const ix of plan.intersections) {
    if (!ix.roads.length) continue;
    const arms = { N: null, S: null, E: null, W: null };
    for (const rid of ix.roads) {
      const r = plan.roads[rid];
      // direction of the arm as seen from the intersection: a road starting here leaves along +dir, one ending here along -dir
      const sg = r.from === ix.id ? 1 : -1, d = r.dir || { x: r.axis === 'x' ? 1 : 0, z: r.axis === 'x' ? 0 : 1 };
      const ax = sg * d.x, az = sg * d.z;
      if (Math.abs(ax) > Math.abs(az)) { if (ax > 0) arms.E = r; else arms.W = r; }
      else if (az > 0) arms.S = r; else arms.N = r;
    }
    const ns = arms.N || arms.S, ew = arms.E || arms.W;
    const ar = ns || ew, y = ar ? (ar.from === ix.id ? ar.ya : ar.yb) : undefined;   // paving level at the intersection
    lay.set(ix.id, {
      ix, arms, ns, ew, y,
      Wx: ns ? ns.width : 0, cwX: ns ? ns.carriageway : 0, swX: ns ? ns.sidewalk : 0,
      Wz: ew ? ew.width : 0, cwZ: ew ? ew.carriageway : 0, swZ: ew ? ew.sidewalk : 0,
    });
  }
  return lay;
}

const WHITE = [0.93, 0.93, 0.9], YELLOW = [0.95, 0.72, 0.08];

/** surface height along a road as a function of the absolute along-axis coordinate s (linear ya -> yb, `LV.road` when unset). */
export function roadYFn(r, LV) {
  const ya = r.ya ?? LV.road, yb = r.yb ?? ya;
  if (ya === yb) return () => ya;
  const sa = r.axis === 'x' ? r.a.x : r.a.z, len = r.length || 1;
  return (s) => ya + (yb - ya) * Math.max(0, Math.min(1, (s - sa) / len));
}

/**
 * Emit one road strip (carriageway, sidewalks, markings) along `axis` at line coordinate c, from s0 to s1.
 * yFn(s) gives asphalt height (flat for ground roads). B = {asph, pave, dash}. bridge: sidewalk bottoms follow deck.
 */
export function emitRoad(o) {
  const { axis, c, s0, s1, spec, ss, yFn, B, bridge, hasRail, startCross, endCross, LV } = o;
  const W = spec.width, cw = spec.carriageway, sw = spec.sidewalk;
  const med = hasRail ? 4 : (spec.median || 0);   // raised central strip (rail pier corridor or a real median), part of the carriageway
  const nLane = Math.max(1, Math.max(spec.lanesF ?? 0, spec.lanesB ?? 0, (spec.lanes ?? 2) >> 1)), laneW = cw / (spec.lanes ?? 2);
  const dH = LV.sidewalk - LV.road;
  const P = (s, t, y) => (axis === 'x' ? [s, y, c + t] : [c + t, y, s]);
  const up = [0, 1, 0];
  const asphaltStrip = (t0, t1) => {
    B.asph.rgb(1, 1, 1);
    for (let i = 0; i < ss.length - 1; i++) {
      const a = ss[i], b = ss[i + 1], ya = yFn(a), yb = yFn(b);
      const pa0 = P(a, t0, ya), pb0 = P(b, t0, yb), pb1 = P(b, t1, yb), pa1 = P(a, t1, ya);
      const k = 1 / 8;
      B.asph.quad(pa0, pb0, pb1, pa1, up, [pa0, pb0, pb1, pa1].map(p => [p[0] * k, p[2] * k]));
    }
  };
  const solid = (buf, t0, t1, topOff, botFn, rgb) => {
    buf.rgb(...rgb);
    for (let i = 0; i < ss.length - 1; i++) {
      const a = ss[i], b = ss[i + 1];
      const ta = yFn(a) + topOff, tb = yFn(b) + topOff, ba = botFn(a), bb = botFn(b);
      buf.quad(P(a, t0, ta), P(b, t0, tb), P(b, t1, tb), P(a, t1, ta), up);
      buf.quad(P(a, t0, ba), P(b, t0, bb), P(b, t0, tb), P(a, t0, ta), sub(P(0, t0 - 1, 0), P(0, t0, 0)));
      buf.quad(P(a, t1, ba), P(b, t1, bb), P(b, t1, tb), P(a, t1, ta), sub(P(0, t1 + 1, 0), P(0, t1, 0)));
    }
  };
  const botFn = bridge ? (s) => yFn(s) - 0.03 : () => 0;

  // carriageway
  if (med > 0) { asphaltStrip(-cw / 2, -med / 2); asphaltStrip(med / 2, cw / 2); solid(B.pave, -med / 2, med / 2, dH, botFn, [0.78, 0.78, 0.76]); }
  else asphaltStrip(-cw / 2, cw / 2);
  // sidewalks with kerb stones
  for (const sg of [-1, 1]) {
    const i0 = sg * cw / 2, k1 = sg * (cw / 2 + 0.3), o1 = sg * W / 2;
    solid(B.pave, Math.min(i0, k1), Math.max(i0, k1), dH, botFn, [0.92, 0.92, 0.9]);
    solid(B.pave, Math.min(k1, o1), Math.max(k1, o1), dH, botFn, [0.72, 0.72, 0.7]);
  }
  // markings
  const my = 0.04;
  const strip = (t, wid, rgb, dashed, a0, a1) => {
    B.dash.rgb(...rgb);
    const pts = [a0, ...ss.filter(s => s > a0 + 0.01 && s < a1 - 0.01), a1];
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      const pa0 = P(a, t - wid / 2, yFn(a) + my), pb0 = P(b, t - wid / 2, yFn(b) + my), pb1 = P(b, t + wid / 2, yFn(b) + my), pa1 = P(a, t + wid / 2, yFn(a) + my);
      const ua = dashed ? (a - s0) / 8 : 0.15, ub = dashed ? (b - s0) / 8 : 0.15;
      B.dash.quad(pa0, pb0, pb1, pa1, up, [[ua, 0], [ub, 0], [ub, 1], [ua, 1]]);
    }
  };
  const a0 = s0 + (startCross ? 2.2 : 0.3), a1 = s1 - (endCross ? 2.2 : 0.3);
  const edge = cw / 2 - 1.1;
  const cn = bridge && getRegion().drivingSide !== 'left'; // mainland-China markings on bridge decks (match roads.js)
  if (a1 > a0 && cn) {
    const nl = nLane;
    if (spec.type === 'street') strip(0, 0.15, YELLOW, true, a0, a1);
    else {
      strip(edge, 0.15, WHITE, false, a0, a1); strip(-edge, 0.15, WHITE, false, a0, a1);
      if (med > 0) { strip((med / 2 + edge) / 2, 0.15, WHITE, true, a0, a1); strip(-(med / 2 + edge) / 2, 0.15, WHITE, true, a0, a1); }
      else {
        if (spec.type === 'avenue') strip(0, 0.15, YELLOW, true, a0, a1);
        else { strip(0.2, 0.14, YELLOW, false, a0, a1); strip(-0.2, 0.14, YELLOW, false, a0, a1); }
        for (let k = 1; k < nl; k++) { strip(k * laneW, 0.15, WHITE, true, a0, a1); strip(-k * laneW, 0.15, WHITE, true, a0, a1); }
      }
    }
  } else if (a1 > a0) {
    if (spec.type === 'street') strip(0, 0.15, WHITE, true, a0, a1);
    else if (spec.type === 'avenue') {
      strip(0, 0.15, YELLOW, false, a0, a1);
      strip(edge, 0.15, WHITE, false, a0, a1); strip(-edge, 0.15, WHITE, false, a0, a1);
    } else {
      strip(edge, 0.15, WHITE, false, a0, a1); strip(-edge, 0.15, WHITE, false, a0, a1);
      if (med > 0) { strip((med / 2 + edge) / 2, 0.15, WHITE, true, a0, a1); strip(-(med / 2 + edge) / 2, 0.15, WHITE, true, a0, a1); }
      else { strip(0.2, 0.14, YELLOW, false, a0, a1); strip(-0.2, 0.14, YELLOW, false, a0, a1); strip(edge / 2, 0.15, WHITE, true, a0, a1); strip(-edge / 2, 0.15, WHITE, true, a0, a1); }
    }
  }
  // stop lines (left-hand traffic): heading +s the left side is -t for axis x, +t for axis z
  const leftB = axis === 'x' ? -1 : 1;
  const stop = (sa, sb, side) => {
    const m = med > 0 ? med / 2 + 0.2 : 0.3; const t0 = side * m, t1 = side * (cw / 2 - 0.25);
    B.dash.rgb(...WHITE);
    const y = yFn((sa + sb) / 2) + my;
    B.dash.quad(P(sa, Math.min(t0, t1), y), P(sb, Math.min(t0, t1), y), P(sb, Math.max(t0, t1), y), P(sa, Math.max(t0, t1), y), up, [[0.15, 0], [0.15, 0], [0.15, 1], [0.15, 1]]);
  };
  if (!cn && startCross) stop(s0 + 0.4, s0 + 0.9, -leftB);
  if (!cn && endCross) stop(s1 - 0.9, s1 - 0.4, leftB);
}
