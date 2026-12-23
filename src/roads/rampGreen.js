// =====================================================================
//  rampGreen - planting and safety furniture of the roadsV2 interchanges (issue #114), in the manner of Shanghai / Shenzhen viaducts:
//   - flower boxes hung on the outside of ramp / approach parapets,
//   - creeper on the embankment walls with a clipped hedge at the foot,
//   - crash cushions (yellow / black drums) at the diverge noses,
//   - a round flower bed in the middle of every loop ramp.
//  viaducts.js calls wall() / parapet() for the pieces it really draws, so merge openings and shop door lanes stay free.
//  Two vertex-coloured meshes (leaves, plain) per 480 m tile, hidden beyond FAR (nothing to draw in the overview / far views). Decoration only: no colliders.
// =====================================================================
import { GeoBuf } from './util.js';
import { mulberry32 } from '../core/rng.js';

const TILE = 480, FAR = 620, STEP = 2;
const LEAF = [[0.24, 0.5, 0.16], [0.3, 0.58, 0.19], [0.2, 0.43, 0.16], [0.36, 0.62, 0.22]];
const BLOOM = [[1, 0.2, 0.55], [1, 0.32, 0.66], [0.92, 0.17, 0.64], [1, 0.5, 0.76]];   // bougainvillea
const YELLOW = [0.95, 0.72, 0.08], BLACK = [0.08, 0.08, 0.08], UP = [0, 1, 0];

/** leaf / petal speckle, multiplied with the vertex colours */
function foliageTexture(THREE) {
  const S = 128, cv = document.createElement('canvas'); cv.width = cv.height = S;
  const g = cv.getContext('2d'), rnd = mulberry32(0x1eaf);
  g.fillStyle = '#8c8c8c'; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 620; i++) {
    const x = rnd() * S, y = rnd() * S, r = 2.5 + rnd() * 4, a = rnd() * Math.PI, v = Math.round(90 + 165 * Math.sqrt(i / 620) * (0.6 + 0.4 * rnd()));
    g.fillStyle = `rgb(${v},${v},${v})`;
    for (const dx of [-S, 0, S]) for (const dy of [-S, 0, S]) { g.beginPath(); g.ellipse(x + dx, y + dy, r, r * 0.55, a, 0, Math.PI * 2); g.fill(); }
  }
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

export function createRampGreen(ctx) {
  const { THREE, plan, roadQuery: rq, terrainHeight } = ctx;
  const tiles = new Map(), rnd = mulberry32(0x114a);
  const buf = (x, z, plain) => {       // plain = boxes and drums (no leaf texture)
    const i = Math.floor((x + plan.HALF) / TILE), j = Math.floor((z + plan.HALF) / TILE), k = i + ',' + j;
    let t = tiles.get(k);
    if (!t) tiles.set(k, t = { b: new GeoBuf(0.8), f: new GeoBuf(), x: (i + 0.5) * TILE - plan.HALF, z: (j + 0.5) * TILE - plan.HALF });
    return plain ? t.f : t.b;
  };
  const cushions = [];
  const pick = (a) => a[Math.floor(rnd() * a.length)];
  const lerp = (P, Q, u) => [P[0] + (Q[0] - P[0]) * u, P[1] + (Q[1] - P[1]) * u, P[2] + (Q[2] - P[2]) * u];
  const off = (P, o, d, dy = 0) => [P[0] + o[0] * d, P[1] + dy, P[2] + o[1] * d];
  const steps = (P, Q) => Math.max(1, Math.round(Math.hypot(Q[0] - P[0], Q[2] - P[2]) / STEP));
  const unit = (nx, nz) => { const l = Math.hypot(nx, nz) || 1; return [nx / l, nz / l]; };
  /** plain ground: no road of any level at or near the ground, no water */
  const freeGround = (x, z) => terrainHeight(x, z) > -0.05 && !rq.surfacesAt(x, z, true).some(o => o.y < 2.5);

  /** embankment wall between the deck edge points P, Q (y = deck), foot heights ya, yb, outward normal (nx, nz) */
  function wall(P, Q, ya, yb, nx, nz) {
    const o = unit(nx, nz), n = steps(P, Q), hint = [o[0], 0, o[1]];
    let ta = 0.45 + rnd() * 0.45;
    for (let k = 0; k < n; k++) {
      const a = lerp(P, Q, k / n), b = lerp(P, Q, (k + 1) / n), ga = ya + (yb - ya) * k / n, gb = ya + (yb - ya) * (k + 1) / n;
      const tb = 0.45 + rnd() * 0.45, m = lerp(a, b, 0.5), B = buf(m[0], m[2]);
      const ha = a[1] - 0.12 - ga, hb = b[1] - 0.12 - gb;
      if (ha > 0.5 && hb > 0.5 && freeGround(...((q) => [q[0], q[2]])(off(m, o, 0.8)))) {
        B.rgb(...pick(LEAF));                                                       // creeper
        B.quad(off([a[0], ga, a[2]], o, 0.05), off([b[0], gb, b[2]], o, 0.05), off([b[0], gb + hb * tb, b[2]], o, 0.05), off([a[0], ga + ha * ta, a[2]], o, 0.05), hint);
        const h = 0.55 + rnd() * 0.12;                                              // hedge
        B.rgb(...pick(LEAF)); B.obox(off([a[0], h / 2, a[2]], o, 0.62), off([b[0], h / 2, b[2]], o, 0.62), 0.7, h, UP, true);
      }
      ta = tb;
    }
  }

  /** flower boxes on the outside of the parapet; P, Q on the deck edge at deck height */
  function parapet(P, Q, nx, nz) {
    const o = unit(nx, nz), n = steps(P, Q), hint = [o[0], 0.4, o[1]];
    if (Math.hypot(Q[0] - P[0], Q[2] - P[2]) < 1.5) return;
    const B0 = buf((P[0] + Q[0]) / 2, (P[2] + Q[2]) / 2);
    const F = buf((P[0] + Q[0]) / 2, (P[2] + Q[2]) / 2, true);
    F.rgb(0.52, 0.5, 0.46); F.obox(off(P, o, 0.24, 0.62), off(Q, o, 0.24, 0.62), 0.36, 0.3, UP, false);
    let ha = 1.08 + rnd() * 0.14;
    for (let k = 0; k < n; k++) {
      const a = lerp(P, Q, k / n), b = lerp(P, Q, (k + 1) / n), hb = 1.08 + rnd() * 0.14, dr = 0.3 + rnd() * 0.3;
      B0.rgb(...(rnd() < 0.68 ? pick(BLOOM) : pick(LEAF)));                          // blossoms hanging over the box
      B0.quad(off(a, o, 0.52, dr), off(b, o, 0.52, dr), off(b, o, 0.3, hb), off(a, o, 0.3, ha), hint);
      B0.rgb(...pick(LEAF));
      B0.quad(off(a, o, 0.3, ha), off(b, o, 0.3, hb), off(b, o, 0.02, hb - 0.12), off(a, o, 0.02, ha - 0.12), UP);
      ha = hb;
    }
  }

  // ---- ramp chains: noses and loops ----
  const chains = new Map();
  for (const r of plan.roads) if (r.kind === 'ramp' && r.chainId != null) (chains.get(r.chainId) || chains.set(r.chainId, []).get(r.chainId)).push(r);
  const rails = new Map();   // chainId -> per side the first drawn parapet piece {cum, P, Q}
  /** viaducts.js reports every parapet piece of a ramp; the one nearest to the start of the chain is what drivers face at the nose */
  function rail(chainId, sg, cum, P, Q) {
    if (chainId == null) return;
    const e = rails.get(chainId) || rails.set(chainId, {}).get(chainId);
    if (!e[sg] || cum < e[sg].cum) e[sg] = { cum, P, Q };
  }
  /** two drums in front of the parapet end between the ramp and the road it leaves */
  function cushion(rs) {
    const nd = plan.intersections[rs[0].from], e = rails.get(rs[0].chainId);
    const mn = nd.mainNode != null && plan.intersections[nd.mainNode], main = mn && mn.roads.map(i => plan.roads[i]).find(r => r.kind !== 'ramp');
    if (!main || !e) return;
    const lat = (E) => (E ? Math.abs((E.P[0] - mn.x) * main.dir.z - (E.P[2] - mn.z) * main.dir.x) : Infinity);
    const E = lat(e[1]) < lat(e[-1]) ? e[1] : e[-1];
    if (!E || E.cum > 90) return;
    const dx = E.Q[0] - E.P[0], dz = E.Q[2] - E.P[2], l = Math.hypot(dx, dz) || 1;
    for (const d of [0.5, 1.5]) {
      const px = E.P[0] - dx / l * d, pz = E.P[2] - dz / l * d, sf = rq.surfaceAt(px, pz, E.P[1], true);
      const y = sf ? sf.y : Math.max(0, terrainHeight(px, pz)), B = buf(px, pz, true);
      if (Math.abs(y - E.P[1]) > 0.9) continue;
      for (const [y0, y1, c] of [[0, 0.3, YELLOW], [0.3, 0.55, BLACK], [0.55, 0.95, YELLOW]]) { B.rgb(...c); B.cyl(px, y + y0, y + y1, pz, 0.4, 8); }
      B.rgb(...BLACK); B.box(px - 0.28, px + 0.28, y + 0.95, y + 0.97, pz - 0.28, pz + 0.28);
      cushions.push([px, y, pz, dx / l, dz / l]);
    }
  }
  function loopBed(rs) {
    let turn = 0;
    for (let i = 1; i < rs.length; i++) { const a = rs[i - 1].dir, b = rs[i].dir; turn += Math.atan2(a.x * b.z - a.z * b.x, a.x * b.x + a.z * b.z); }
    if (Math.abs(turn) < 3.3) return;                                                // loops only (> 190 deg)
    // centre of the circle through three points of the ramp
    const P = [0.2, 0.5, 0.8].map(u => rs[Math.floor(u * (rs.length - 1))].a), [p, q, r] = P;
    const D = 2 * (p.x * (q.z - r.z) + q.x * (r.z - p.z) + r.x * (p.z - q.z)); if (Math.abs(D) < 1) return;
    const m = (a) => a.x * a.x + a.z * a.z;
    const cx = (m(p) * (q.z - r.z) + m(q) * (r.z - p.z) + m(r) * (p.z - q.z)) / D, cz = (m(p) * (r.x - q.x) + m(q) * (p.x - r.x) + m(r) * (q.x - p.x)) / D;
    const R = 9;
    for (let k = 0; k < 16; k++) for (const rr of [R + 1, R / 2]) { const a = k / 8 * Math.PI, x = cx + Math.cos(a) * rr, z = cz + Math.sin(a) * rr; if (!freeGround(x, z) || plan.lots.some(l => x > l.minX && x < l.maxX && z > l.minZ && z < l.maxZ)) return; }
    const B = buf(cx, cz), N = 28;
    const ring = (r0, r1, y0, y1, cols) => {
      for (let k = 0; k < N; k++) {
        const a = k / N * Math.PI * 2, b = (k + 1) / N * Math.PI * 2, c0 = [Math.cos(a), Math.sin(a)], c1 = [Math.cos(b), Math.sin(b)];
        const pt = (c, rr, y) => [cx + c[0] * rr, y, cz + c[1] * rr];
        B.rgb(...cols[k % cols.length]);
        B.quad(pt(c0, r1, 0), pt(c1, r1, 0), pt(c1, r1, y1), pt(c0, r1, y1), [c0[0], 0, c0[1]]);
        B.quad(pt(c0, r1, y1), pt(c1, r1, y1), pt(c1, r0, y0), pt(c0, r0, y0), UP);
      }
    };
    ring(R - 1.2, R, 0.6, 0.55, [LEAF[2], LEAF[0]]);
    ring(R - 4, R - 1.2, 0.5, 0.42, [BLOOM[0], BLOOM[1]]);
    ring(R - 6, R - 4, 0.75, 0.62, [[0.95, 0.74, 0.18], [0.93, 0.66, 0.14]]);
    ring(0, R - 6, 1.5, 0.85, [LEAF[1], LEAF[3]]);
  }

  function finish() {
    for (const rs of chains.values()) { cushion(rs); loopBed(rs); }
    const root = new THREE.Group(); root.name = 'rampGreen'; root.userData.noCollide = true;
    const mat = new THREE.MeshLambertMaterial({ map: foliageTexture(THREE), color: 0xffffff, vertexColors: true, side: THREE.DoubleSide });
    const plain = new THREE.MeshLambertMaterial({ vertexColors: true });
    for (const t of tiles.values()) for (const [g, mt] of [[t.b, mat], [t.f, plain]]) {
      if (g.empty) continue;
      const m = new THREE.Mesh(g.geometry(), mt);
      m.receiveShadow = true; m.matrixAutoUpdate = false; m.updateMatrix(); m.userData.noCollide = true;
      root.add(m);
      ctx.lod?.register(m, { far: FAR, center: { x: t.x, y: 0, z: t.z }, radius: TILE * 0.71 });
    }
    root.userData.cushions = cushions;
    return root;
  }
  return { wall, parapet, rail, finish };
}
