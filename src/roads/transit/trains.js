// 3-car LRT trains: instanced meshes, per-line loop timelines with 20 s station dwell, distance culling.
import { GeoBuf } from '../util.js';

export const CAR_LEN = 13.0, CAR_PITCH = 13.4, CAR_W = 2.65;

function timeline(stops, vmax, a, dwell) {
  const segs = []; let t = dwell;
  segs.push({ run: false, t0: 0, s0: stops[0], T: dwell });
  for (let i = 0; i < stops.length - 1; i++) {
    const D = stops[i + 1] - stops[i], da = vmax * vmax / (2 * a);
    let vp, ta, tc;
    if (D >= 2 * da) { vp = vmax; ta = vmax / a; tc = (D - 2 * da) / vmax; } else { vp = Math.sqrt(a * D); ta = vp / a; tc = 0; }
    const T = 2 * ta + tc;
    segs.push({ run: true, t0: t, s0: stops[i], D, vp, ta, tc, T }); t += T;
    if (i + 1 < stops.length - 1) { segs.push({ run: false, t0: t, s0: stops[i + 1], T: dwell }); t += dwell; }
  }
  const total = t;
  return { total, pos(tt) {
    tt = ((tt % total) + total) % total;
    for (const g of segs) {
      if (tt <= g.t0 + g.T) {
        if (!g.run) return g.s0;
        const tau = tt - g.t0; let s;
        if (tau < g.ta) s = 0.5 * a * tau * tau;
        else if (tau < g.ta + g.tc) s = 0.5 * a * g.ta * g.ta + g.vp * (tau - g.ta);
        else { const u = g.T - tau; s = g.D - 0.5 * a * u * u; }
        return g.s0 + s;
      }
    }
    return stops[stops.length - 1];
  } };
}

export function buildCarGeo() {
  const body = new GeoBuf(), glass = new GeoBuf(), stripe = new GeoBuf(), dark = new GeoBuf();
  const hl = CAR_LEN / 2, hw = CAR_W / 2;
  body.rgb(0.9, 0.91, 0.92); body.box(-hl, hl, 0.9, 3.3, -hw, hw);
  body.rgb(0.8, 0.82, 0.84); body.box(-hl + 0.3, hl - 0.3, 3.3, 3.42, -hw + 0.3, hw - 0.3);
  stripe.rgb(1, 1, 1); stripe.box(-hl - 0.02, hl + 0.02, 0.35, 0.95, -hw - 0.02, hw + 0.02);
  stripe.box(-hl - 0.02, hl + 0.02, 3.0, 3.3, -hw - 0.02, hw + 0.02);
  dark.rgb(0.16, 0.17, 0.19);
  for (const bx of [-4.2, 4.2]) dark.box(bx - 1.2, bx + 1.2, 0.0, 0.4, -hw + 0.3, hw - 0.3);
  dark.box(-1.2, 1.2, 3.42, 3.95, -0.7, 0.7); dark.box(-0.1, 0.1, 3.42, 4.1, -0.4, 0.4);
  for (const sg of [-1, 1]) {
    const za = sg > 0 ? hw : -hw - 0.03, zb = sg > 0 ? hw + 0.03 : -hw;
    glass.rgb(1, 1, 1);
    for (const wx of [-4.6, -1.5, 1.5, 4.6]) glass.box(wx - 1.0, wx + 1.0, 1.4, 2.8, za, zb);
    dark.rgb(0.45, 0.47, 0.5);
    for (const dx of [-3.0, 3.0]) dark.box(dx - 0.6, dx + 0.6, 0.95, 2.9, za, zb);
    const a = sg > 0 ? hl : -hl - 0.03, b = sg > 0 ? hl + 0.03 : -hl;
    glass.box(a, b, 1.3, 2.9, -1.0, 1.0);
    glass.box(a, b, 0.75, 1.0, -1.0, -0.7); glass.box(a, b, 0.75, 1.0, 0.7, 1.0);
  }
  return { body, glass, stripe, dark };
}

export function createTrains(ctx, P, line, count = 2) {
  const stops = P.stIdx.map(i => i * P.ds).sort((a, b) => a - b);
  const L = P.L;
  const mk = (st) => timeline(st.length ? [...st, st[0] + L] : [0, L], 15, 0.9, 20);
  const tlF = mk(stops);
  const tlR = mk(stops.map(s => L - s).sort((a, b) => a - b));
  const trains = [];
  for (let k = 0; k < count; k++) {
    const dir = k % 2 === 0 ? 1 : -1, tl = dir > 0 ? tlF : tlR;
    trains.push({ dir, tl, phase: tl.total * (0.37 * k + 0.1 * line.idx), cars: 3, line });
  }
  return trains;
}

export function trainSystem(ctx, trainList) {
  const { THREE } = ctx;
  const total = trainList.reduce((s, t) => s + t.cars, 0);
  const geo = buildCarGeo();
  const glassMat = new THREE.MeshStandardMaterial({ vertexColors: true, color: 0x1a2a3a, roughness: 0.15, metalness: 0.4, emissive: 0xffe8b0, emissiveIntensity: 0 });
  const mats = {
    body: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 0.5 }),
    glass: glassMat,
    stripe: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.1 }),
    dark: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0.3 }),
  };
  const meshes = {};
  for (const k of Object.keys(geo)) {
    const m = new THREE.InstancedMesh(geo[k].geometry(), mats[k], Math.max(1, total));
    m.castShadow = true; m.frustumCulled = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.count = 0;
    meshes[k] = m;
  }
  const list = Object.values(meshes), stripeM = meshes.stripe;
  const col = new THREE.Color(), m4 = new THREE.Matrix4(), pv = new THREE.Vector3(), sc = new THREE.Vector3(1, 1, 1);
  const q = new THREE.Quaternion(), qy = new THREE.Quaternion(), qz = new THREE.Quaternion();
  const Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
  for (const t of trainList) t.col = new THREE.Color(t.line.color);
  const update = (elapsed) => {
    const cam = ctx.camera.position, far = 1200 * (ctx.lod?.scale ?? 1);
    let n = 0;
    for (const t of trainList) {
      const P = t.P, s = t.tl.pos(elapsed + t.phase), sc0 = t.dir > 0 ? s : P.L - s;
      const head = P.at(sc0);
      if (Math.hypot(head.x - cam.x, head.z - cam.z) > far + 40) continue;
      const side = t.dir > 0 ? 1.9 : -1.9;
      for (let k = 0; k < t.cars; k++) {
        const off = (k - (t.cars - 1) / 2) * CAR_PITCH * t.dir;
        const p = P.at(sc0 + off);
        const nx = -p.tz, nz = p.tx;
        pv.set(p.x + nx * side, p.h + 0.45, p.z + nz * side);
        const fw = t.dir > 0 ? 0 : Math.PI;
        qy.setFromAxisAngle(Y, Math.atan2(-p.tz, p.tx) + fw);
        qz.setFromAxisAngle(Z, Math.atan(p.dh) * (t.dir > 0 ? 1 : -1));
        q.copy(qy).multiply(qz);
        m4.compose(pv, q, sc);
        for (const m of list) m.setMatrixAt(n, m4);
        stripeM.setColorAt(n, t.col);
        n++;
      }
    }
    for (const m of list) { m.count = n; m.visible = n > 0; m.instanceMatrix.needsUpdate = true; }
    if (stripeM.instanceColor) stripeM.instanceColor.needsUpdate = true;
  };
  return { meshes: list, glassMat, update };
}
