// City-wide asset registry (ctx.assets): trees, shrubs, flowers, grass and street furniture from bundled CC0 models.
// Any build step calls ctx.assets.add(kind, x, y, z, opts); buildAssets(ctx) (one pipeline step, after districts) loads the
// models and draws everything:
//   near  - the real model, instanced for the closest objects around the camera (one InstancedMesh per kind)
//           and only for what the camera can see (ctx.lod.sees); counts and radii follow ctx.quality
//   far   - trees and shrubs only: 3 crossed quads baked from the same model (impostor-atlas.webp), one draw call per 1280 m tile
// The hand-over radius is shared with the shaders (uFocus), so an object is never drawn twice or missing.
// See src/assets/README.md for the contract and CREDITS.md for sources and licences.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { getColliders } from '../core/colliders.js';
import { buildGroundCover } from './groundcover.js';
import { KINDS, IMPOSTORS } from './kinds.js';
import glbUrl from './city-assets.glb?url';
import atlasUrl from './leaf-atlas.webp?url';
import impostorUrl from './impostor-atlas.webp?url';

const CELL = 40;                                             // lookup grid (m)
// per class: near radius (m) and the most objects drawn as real models; the radius shrinks when there are more
const CLASSES = {
  tree: { r: 110, max: 170, cast: true, far: true },
  shrub: { r: 80, max: 300, cast: false, far: true },
  plant: { r: 55, max: 1400, cast: false, far: false },
  prop: { r: 170, max: 260, cast: true, far: false },
};
const LEAF = { broadA: 0x6f9f45, broadB: 0x639444, maple: 0x7ba044, birch: 0x8fae49 };   // default leaf colours (the leaf texture itself is grey)
const FAR_TILE = 1280;                                       // far trees are culled by the camera in tiles of this size (m)
const STEP = 4;                                              // refill the near pools after the camera moved this far (m)

export function createAssets(ctx) {
  const items = [], grid = new Map(), late = [];
  let built = false, cleared = false;
  const cellKey = (i, j) => i * 4096 + j;
  /** keep ways open: drop trees / furniture standing in the 3 m x 1.8 m lane in front of a street-level door, or on a carriageway */
  function clearWays() {
    const F = { south: [0, 1], north: [0, -1], east: [1, 0], west: [-1, 0] }, seen = new Set(), rq = ctx.roadQuery;
    let doors = 0, road = 0;
    const low = (it) => !it.dead && it.y < 1 && it.cls !== 'plant' && it.cls !== 'shrub';
    for (const d of ctx.plan.doors || []) {
      const f = F[d.facing], k = d.x.toFixed(1) + ',' + d.z.toFixed(1); if (!f || seen.has(k)) continue; seen.add(k);
      for (let i = Math.floor((d.x - 4) / CELL); i <= Math.floor((d.x + 4) / CELL); i++) for (let j = Math.floor((d.z - 4) / CELL); j <= Math.floor((d.z + 4) / CELL); j++)
        for (const it of grid.get(cellKey(i + 2048, j + 2048)) || []) {
          if (!low(it)) continue;
          const dx = it.x - d.x, dz = it.z - d.z, a = dx * f[0] + dz * f[1]; if (a > -0.3 && a < 3 && Math.abs(dx * f[1] - dz * f[0]) < 0.9) { it.dead = true; doors++; }
        }
    }
    for (const it of items) if (low(it) && rq.onCarriageway(it.x, it.z, 0, 1)) { it.dead = true; road++; }
    api.cleared = { doors, road };
  }
  const api = {
    KINDS, items,
    /**
     * Register one object. y = ground level under it.
     * opts: ry (radians), h (height in metres) or s (scale), tint (hex, leaves only), solid (default: trees + props true, rest false)
     * pool: false = no light circle on the ground under a lampPark (the caller paints its own).
     * Callers that register their own collider pass solid: false.
     */
    add(kind, x, y, z, { ry = 0, h = 0, s = 1, tint, solid, pool = true } = {}) {
      const K = KINDS[kind];
      if (!K) throw new Error('unknown asset kind ' + kind);
      if (h) s = h / K.h;
      tint ??= LEAF[kind] ?? 0xffffff;
      const it = { kind, cls: K.cls, x, y, z, ry, s, tint, pool, dead: false }, k = cellKey(Math.floor(x / CELL) + 2048, Math.floor(z / CELL) + 2048);
      items.push(it); (grid.get(k) || grid.set(k, []).get(k)).push(it);
      if (solid ?? (K.cls === 'tree' || K.cls === 'prop')) {
        const c = Math.abs(Math.cos(ry)), n = Math.abs(Math.sin(ry));
        const hx = K.cls === 'tree' ? 0.22 * s : (K.w * c + K.d * n) * s / 2, hz = K.cls === 'tree' ? 0.22 * s : (K.w * n + K.d * c) * s / 2;
        it.box = { minX: x - hx, maxX: x + hx, minZ: z - hz, maxZ: z + hz, y0: y, y1: y + Math.min(K.h * s, 3.2), role: 'prop' };
        late.push(it.box);
      }
      return it;
    },
    /** remove everything (optionally only one class) inside a rectangle; only before the assets step has run */
    removeIn(minX, maxX, minZ, maxZ, cls = null) {
      if (built) throw new Error('assets.removeIn after build');
      let n = 0;
      for (let i = Math.floor(minX / CELL); i <= Math.floor(maxX / CELL); i++) for (let j = Math.floor(minZ / CELL); j <= Math.floor(maxZ / CELL); j++) {
        for (const it of grid.get(cellKey(i + 2048, j + 2048)) || []) if (!it.dead && (!cls || it.cls === cls) && it.x >= minX && it.x <= maxX && it.z >= minZ && it.z <= maxZ) { it.dead = true; n++; }
      }
      return n;
    },
    /** colliders registered so far go live here; called before traffic and again by buildAssets */
    flushColliders() {
      if (!cleared) { cleared = true; clearWays(); }
      const boxes = items.filter(i => i.box && !i.dead).map(i => i.box);
      if (late.length) getColliders(ctx).addSet('assets', boxes);
      late.length = 0;
    },
    _grid: grid, _cellKey: cellKey, _done() { built = true; },
  };
  return api;
}

/** shared by the near materials: vertex colour is sqrt(linear); the instance colour only reaches _tint = 1; _tint = 2 glows at night */
function patchNear(mat, uNight) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uNight = uNight;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float _tint;\nvarying float vGlow;')
      .replace('#include <color_vertex>', `vColor = vec4(color.rgb * color.rgb, 1.0);
        #ifdef USE_INSTANCING_COLOR
          if (_tint > 0.5 && _tint < 1.5) vColor.rgb *= instanceColor.rgb;
        #endif
        vGlow = step(1.5, _tint);`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uNight;\nvarying float vGlow;')
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);')   // no flip on back faces: leaf cards carry crown normals
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vGlow * uNight * vec3(2.6, 2.0, 1.1);');
  };
  return mat;
}

/** 2 crossed vertical quads (0..1 high, -1..1 wide) + 1 horizontal quad; aRow 0 = side view, 1 = top view */
function impostorGeo() {
  const P = [], U = [], R = [], I = [], q = (v, row) => { const b = P.length / 3; v.forEach((p, i) => { P.push(...p); U.push(i === 1 || i === 2 ? 1 : 0, i > 1 ? 1 : 0); R.push(row); }); I.push(b, b + 1, b + 2, b, b + 2, b + 3); };
  q([[-1, 0, 0], [1, 0, 0], [1, 1, 0], [-1, 1, 0]], 0); q([[0, 0, 1], [0, 0, -1], [0, 1, -1], [0, 1, 1]], 0); q([[-1, 0.62, 1], [1, 0.62, 1], [1, 0.62, -1], [-1, 0.62, -1]], 1);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setAttribute('aRow', new THREE.Float32BufferAttribute(R, 1));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(P.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); g.setIndex(I);
  return g;
}

export async function buildAssets(ctx) {
  const A = ctx.assets, { camera } = ctx;
  const T = [performance.now()], lap = (n) => T.push(n, performance.now());
  A.flushColliders(); A._done();
  const tl = new THREE.TextureLoader();
  const [gltf, map, tex] = await Promise.all([new GLTFLoader().loadAsync(glbUrl), tl.loadAsync(atlasUrl), tl.loadAsync(impostorUrl)]);
  map.flipY = false; map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4; map.needsUpdate = true;
  tex.premultiplyAlpha = true; tex.anisotropy = 4; tex.needsUpdate = true;    // sRGB bytes, decoded in the shader after un-premultiplying
  const geos = {}; gltf.scene.traverse(o => { if (o.isMesh) geos[o.name] = o.geometry; });
  lap('load');
  const root = new THREE.Group(); root.name = 'assets';
  const uNight = { value: 0 };
  ctx.onTimeChange(c => { uNight.value = c.nightFactor; });

  const live = A.items.filter(i => !i.dead), byKind = {};
  for (const i of live) byKind[i.kind] = (byKind[i.kind] || 0) + 1;

  // ---- near pools
  const mat = patchNear(new THREE.MeshLambertMaterial({ map, vertexColors: true, alphaTest: 0.4, side: THREE.DoubleSide }), uNight);
  const pools = {};
  for (const [kind, n] of Object.entries(byKind)) {
    const C = CLASSES[KINDS[kind].cls], m = new THREE.InstancedMesh(geos[kind], mat, Math.min(n, C.max));
    m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(m.instanceMatrix.count * 3).fill(1), 3);
    m.count = 0; m.name = 'near_' + kind; m.castShadow = C.cast; m.receiveShadow = false; m.frustumCulled = false; m.matrixAutoUpdate = false; m.userData.noCollide = true;
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.instanceColor.setUsage(THREE.DynamicDrawUsage);
    pools[kind] = m; root.add(m);
  }

  // ---- far impostors
  const focus = { tree: { value: new THREE.Vector4(0, 0, 0, 0) }, shrub: { value: new THREE.Vector4(0, 0, 0, 0) } };
  const farItems = live.filter(i => CLASSES[i.cls].far);
  const obj = new THREE.Object3D(), col = new THREE.Color();
  if (farItems.length) {
    const base = impostorGeo(), tiles = new Map();
    for (const t of farItems) { const k = Math.floor(t.x / FAR_TILE) * 64 + Math.floor(t.z / FAR_TILE); const a = tiles.get(k); if (a) a.push(t); else tiles.set(k, [t]); }
    const fars = [...tiles.values()].map((list) => {
    const g = base.clone(), im = new THREE.InstancedMesh(g, null, list.length);
    const cell = new Float32Array(list.length * 2);
    list.forEach((t, i) => {
      const K = KINDS[t.kind], w = K.r * t.s; obj.position.set(t.x, t.y, t.z); obj.rotation.set(0, t.ry, 0); obj.scale.set(w, K.h * t.s, w); obj.updateMatrix();
      im.setMatrixAt(i, obj.matrix); im.setColorAt(i, col.setHex(t.tint)); cell[i * 2] = IMPOSTORS.indexOf(t.kind); cell[i * 2 + 1] = t.cls === 'tree' ? 0 : 1;
    });
    g.setAttribute('aCell', new THREE.InstancedBufferAttribute(cell, 2));
    im.computeBoundingSphere();
    return im; });
    const patch = (sh) => {
      Object.assign(sh.uniforms, { uImp: { value: tex }, uFocusT: focus.tree, uFocusS: focus.shrub });
      sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
        attribute vec2 aCell; attribute float aRow; varying vec2 vImp; uniform vec4 uFocusT; uniform vec4 uFocusS;`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
        vImp = vec2((aCell.x + uv.x) / ${IMPOSTORS.length}.0, (aRow + clamp(uv.y, 0.004, 0.996)) / 4.0);
        { vec4 f = aCell.y < 0.5 ? uFocusT : uFocusS; if (distance(instanceMatrix[3].xyz, f.xyz) < f.w) transformed = vec3(0.0); }`);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uImp; varying vec2 vImp;');
    };
    const farMat = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
    farMat.onBeforeCompile = (sh) => {
      patch(sh);
      sh.vertexShader = sh.vertexShader.replace('#include <color_vertex>', '#ifdef USE_INSTANCING_COLOR\n vColor = instanceColor;\n#endif');
      // same light on both faces: the quads stand for a round crown
      sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', `vec4 im = texture2D(uImp, vImp); if (im.a < 0.35) discard;
        vec4 mk = texture2D(uImp, vImp + vec2(0.0, 0.5)); vec3 tint = mix(vec3(1.0), vColor.rgb, clamp(mk.r / max(mk.a, 0.35), 0.0, 1.0)); vec3 c = im.rgb / im.a; diffuseColor.rgb = pow(c, vec3(2.2)) * tint;`)
        .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);');
    };
    const farDepth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide });
    farDepth.onBeforeCompile = (sh) => { patch(sh); sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', 'if (texture2D(uImp, vImp).a < 0.35) discard;'); };
    for (const im of fars) {
      im.material = farMat; im.customDepthMaterial = farDepth;
      im.name = 'far'; im.castShadow = true; im.receiveShadow = false; im.matrixAutoUpdate = false; im.userData.noCollide = true;
      root.add(im);
    }
  }

  // ---- warm light on the ground under the park lamps at night (one draw call; callers that paint their own pass pool: false)
  const lit = live.filter(i => i.kind === 'lampPark' && i.pool);
  if (lit.length) {
    const g = new THREE.CircleGeometry(4.6, 14).rotateX(-Math.PI / 2), n = g.attributes.position.count, c = new Float32Array(n * 3);
    c.set([0.42, 0.31, 0.16]);                                // centre vertex; the rim stays black = no light
    g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.deleteAttribute('normal'); g.deleteAttribute('uv');
    const pm = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
    const im = new THREE.InstancedMesh(g, pm, lit.length);
    lit.forEach((t, i) => { obj.position.set(t.x, t.y + 0.13, t.z); obj.rotation.set(0, 0, 0); obj.scale.setScalar(1); obj.updateMatrix(); im.setMatrixAt(i, obj.matrix); });
    im.name = 'lampPools'; im.frustumCulled = false; im.matrixAutoUpdate = false; im.renderOrder = 2; im.userData.noCollide = true; im.visible = false;
    ctx.onTimeChange((c2) => { const k = c2.nightFactor ?? 0; pm.opacity = k; im.visible = k > 0.05; });
    root.add(im);
  }

  // ---- refill the pools around the camera (no allocation: fixed scratch arrays)
  const names = Object.keys(CLASSES), cand = [], last = new THREE.Vector3(1e9, 0, 0), view = { x: 0, z: 1, cos: -1 };
  let version = -1;
  const colors = new Map(); for (const t of live) if (!colors.has(t.tint)) colors.set(t.tint, new THREE.Color(t.tint));
  const byDist = (a, b) => a.d2 - b.d2;
  const matrices = new Map();                                 // item -> Matrix4, made the first time it comes near
  function refill() {
    const p = camera.position, Q = ctx.quality, near = Q ? Q.near : 1, L = ctx.lod; last.copy(p); L.aim(); L.heading(view); version = Q ? Q.version : 0;
    for (const k in pools) pools[k].count = 0;
    for (const cls of names) {
      const C = CLASSES[cls]; const max = Math.ceil(C.max * near); let R = C.r * (0.4 + 0.6 * near); cand.length = 0;
      if (p.y < R + 20) for (let i = Math.floor((p.x - R) / CELL); i <= Math.floor((p.x + R) / CELL); i++) for (let j = Math.floor((p.z - R) / CELL); j <= Math.floor((p.z + R) / CELL); j++) {
        const a = A._grid.get(A._cellKey(i + 2048, j + 2048)); if (!a) continue;
        for (const t of a) { if (t.cls !== cls || t.dead) continue; const dx = t.x - p.x, dy = t.y - p.y, dz = t.z - p.z; t.d2 = dx * dx + dy * dy + dz * dz; if (t.d2 < R * R && L.sees(dx, dz, 25)) cand.push(t); }
      }
      if (cand.length > max) { cand.sort(byDist); R = Math.sqrt(cand[max].d2) - 0.01; cand.length = max; }
      if (focus[cls]) focus[cls].value.set(p.x, p.y, p.z, R);
      for (const t of cand) {
        if (t.d2 >= R * R) continue;
        const m = pools[t.kind]; let M = matrices.get(t);
        if (!M) { obj.position.set(t.x, t.y, t.z); obj.rotation.set(0, t.ry, 0); obj.scale.setScalar(t.s); obj.updateMatrix(); matrices.set(t, M = obj.matrix.clone()); }
        m.setMatrixAt(m.count, M); m.setColorAt(m.count, colors.get(t.tint)); m.count++;
      }
    }
    for (const k in pools) { const m = pools[k]; m.visible = m.count > 0; m.instanceMatrix.needsUpdate = m.instanceColor.needsUpdate = true; }
  }
  // moved, turned by more than ~8 degrees (the view cone has a margin of 11), tilted / zoomed, or another picture quality
  const now = { x: 0, z: 1, cos: -1 };
  ctx.onUpdate(() => {
    if (last.distanceToSquared(camera.position) > STEP * STEP) { refill(); return; }
    if (camera.position.y > 200) return;
    ctx.lod.aim(); ctx.lod.heading(now);
    if (now.x * view.x + now.z * view.z < 0.99 || Math.abs(now.cos - view.cos) > 0.04 || (ctx.quality && ctx.quality.version !== version)) refill();
  });
  A.refill = refill;
  let cover = null; try { cover = buildGroundCover(ctx, root, geos, mat); } catch (e) { console.error('[assets] ground cover', e); }
  ctx.addLayer('assets', root);
  refill();
  lap('far');
  let msg = ''; for (let i = 1; i < T.length; i += 2) msg += ` ${T[i]} ${(T[i + 1] - T[i - 1]).toFixed(0)}ms`;
  ctx.assetReport = { cleared: A.cleared, objects: live.length, byKind, timing: msg.trim(), cover };
}
