// =====================================================================
//  Door icons: camera-facing pins above enterable doors within ~60 m of the player.
//  ONE InstancedMesh (<= 1 draw call), billboarded in the vertex shader, icons from one CanvasTexture atlas
//  (src/ui/uiIcons.js). Selection runs at ~8 Hz over a spatial grid of door records; fading is per frame
//  but only touches <= ~56 instances. Hidden (zero work) when player mode is off or inside a room interior.
//    buildDoorIcons(ctx)  ->  ctx.doorIcons = { kinds, setKind(k,on), isKind(k) }, layer 'doorIcons'
//  Room doors (residence) are the only E-enter ones; the E prompt itself comes from src/interaction.
// =====================================================================
import { ICON_KEYS, makeAtlas } from './uiIcons.js';
import { doorKind, doorFacing, FACE, landmarkFront } from './places.js';

const RANGE = 60, FADE0 = 36, MAX = 40, CAP = 64, CELL = 64, HZ = 8;
const LIFT = { residence: 3.0, shop: 3.6, station: 4.2, public: 4.6, link: 3.6, hub: 7 };
const PREF = 'microtown.doorIcons';

export function buildDoorIcons(ctx) {
  const { THREE, plan } = ctx;
  const idx = ICON_KEYS.reduce((o, k, i) => (o[k] = i, o), {});
  const on = Object.fromEntries(ICON_KEYS.map((k) => [k, true]));
  try { Object.assign(on, JSON.parse(localStorage.getItem(PREF) || '{}')); } catch (_) { /* ignore */ }

  // ---- mesh ----
  const tex = new THREE.CanvasTexture(makeAtlas(128));
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const geo = new THREE.PlaneGeometry(1, 1);
  const info = new THREE.InstancedBufferAttribute(new Float32Array(CAP * 3), 3); // cell, size, alpha
  info.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('aInfo', info);
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false, fog: false });
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 aInfo;\nvarying vec3 vInfo;\nvarying vec2 vIc;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vInfo = aInfo;
        vIc = (uv + vec2(mod(aInfo.x, 4.0), 1.0 - floor(aInfo.x / 4.0))) / vec2(4.0, 2.0);`)
      .replace('#include <project_vertex>', `
        vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        mvPosition.xy += position.xy * aInfo.y;
        gl_Position = projectionMatrix * mvPosition;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vInfo;\nvarying vec2 vIc;')
      .replace('#include <map_fragment>', 'diffuseColor *= texture2D(map, vIc); diffuseColor.a *= vInfo.z; if (diffuseColor.a < 0.02) discard;');
  };
  const mesh = new THREE.InstancedMesh(geo, mat, CAP);
  mesh.frustumCulled = false; mesh.count = 0; mesh.renderOrder = 20;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const group = new THREE.Group(); group.add(mesh);
  ctx.addLayer('doorIcons', group, true);

  // ---- door grid (built lazily: door records are final once the hollow step has moved them) ----
  let grid = null;
  const gk = (cx, cz) => cx * 20011 + cz;
  function buildGrid() {
    grid = new Map();
    const put = (e) => { const k = gk(Math.floor(e.x / CELL), Math.floor(e.z / CELL)); (grid.get(k) || grid.set(k, []).get(k)).push(e); };
    for (const d of plan.doors) {
      const kind = doorKind(d); if (!kind) continue;
      const f = FACE[kind === 'residence' ? doorFacing(plan, d) : d.facing] || FACE.south;
      put({ key: 'd' + d.id, kind, x: d.x + f[0] * 0.7, y: (d.y || 0) + LIFT[kind], z: d.z + f[1] * 0.7 });
    }
    for (const lm of plan.landmarks) {
      if (lm.type !== 'trainStation') continue;
      const f = landmarkFront(lm);
      put({ key: 'h' + lm.id, kind: 'hub', x: f.x + f.fx * 1.2, y: LIFT.hub, z: f.z + f.fz * 1.2 });
    }
  }

  // ---- state ----
  const active = new Map();   // key -> { e, a (current alpha), tgt, d }
  let acc = 1, last = { x: 1e9, z: 1e9 }, visible = false, dirty = true;
  const m4 = new THREE.Matrix4();
  const cand = [];
  const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

  function select(px, pz) {
    cand.length = 0;
    const cx = Math.floor(px / CELL), cz = Math.floor(pz / CELL);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const l = grid.get(gk(cx + i, cz + j)); if (!l) continue;
      for (const e of l) {
        if (!on[e.kind]) continue;
        const d = Math.hypot(e.x - px, e.z - pz);
        if (d < RANGE) cand.push({ e, d });
      }
    }
    cand.sort((a, b) => a.d - b.d);
    for (const a of active.values()) a.tgt = 0;
    const n = Math.min(MAX, cand.length);
    for (let i = 0; i < n; i++) {
      const { e, d } = cand[i];
      let a = active.get(e.key);
      if (!a) active.set(e.key, a = { e, a: 0, tgt: 0, d });
      a.d = d; a.tgt = 1 - smooth(FADE0, RANGE, d);
    }
    // keep the buffer bounded: drop the most faded entries beyond CAP
    if (active.size > CAP) {
      const arr = [...active.entries()].sort((p, q) => q[1].a - p[1].a);
      for (let i = CAP; i < arr.length; i++) active.delete(arr[i][0]);
    }
  }

  ctx.onUpdate((dt) => {
    const P = ctx.player;
    const show = !!(P && P.enabled && group.visible && !ctx.interior?.isInside && !ctx.openInterior?.isInside);
    if (!show) { if (visible) { visible = false; mesh.count = 0; active.clear(); } return; }
    visible = true;
    if (!grid) buildGrid();
    const px = P.position.x, pz = P.position.z;
    acc += dt;
    if (acc >= 1 / HZ || P.teleportCount !== last.tc) {
      acc = 0; last.tc = P.teleportCount;
      select(px, pz); dirty = true;
    }
    if (!dirty) return;
    const k = Math.min(1, dt * 7);
    let n = 0, moving = false;
    const arr = info.array;
    for (const [key, a] of active) {
      a.a += (a.tgt - a.a) * k;
      if (a.tgt === 0 && a.a < 0.02) { active.delete(key); continue; }
      if (Math.abs(a.tgt - a.a) > 0.01) moving = true;
      const d = Math.hypot(a.e.x - px, a.e.z - pz);
      m4.makeTranslation(a.e.x, a.e.y, a.e.z);
      mesh.setMatrixAt(n, m4);
      arr[n * 3] = idx[a.e.kind]; arr[n * 3 + 1] = 0.9 + d * 0.022; arr[n * 3 + 2] = a.a;
      n++;
    }
    mesh.count = n;
    mesh.instanceMatrix.needsUpdate = true; info.needsUpdate = true;
    dirty = moving;
  });

  ctx.doorIcons = {
    kinds: ICON_KEYS.slice(),
    isKind: (k) => !!on[k],
    setKind(k, v) { on[k] = !!v; try { localStorage.setItem(PREF, JSON.stringify(on)); } catch (_) { /* ignore */ } acc = 1; },
  };
  return ctx.doorIcons;
}
