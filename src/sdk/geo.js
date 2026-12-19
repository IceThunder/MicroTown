import * as THREE from 'three';

const FACING_ROT = {
  south: 0,
  east: Math.PI / 2,
  north: Math.PI,
  west: -Math.PI / 2,
};

const _mat4 = new THREE.Matrix4();
const _mat3 = new THREE.Matrix3();
const _quat = new THREE.Quaternion();
const _euler = new THREE.Euler(0, 0, 0, 'XYZ');
const _pos = new THREE.Vector3();
const _scale = new THREE.Vector3(1, 1, 1);
const _col = new THREE.Color();
const _srcCache = new WeakMap();

function getTemplateSrc(geo) {
  let c = _srcCache.get(geo);
  if (c) return c;
  const g = geo.index ? geo.toNonIndexed() : geo;
  const pos = g.attributes.position.array;
  const nor = g.attributes.normal ? g.attributes.normal.array : null;
  const uv = g.attributes.uv ? g.attributes.uv.array : null;
  c = { pos, nor, uv, count: pos.length / 3 };
  _srcCache.set(geo, c);
  return c;
}

function setColorRGB(out, colorHex) {
  if (typeof colorHex === 'number') {
    out[0] = ((colorHex >> 16) & 255) / 255;
    out[1] = ((colorHex >> 8) & 255) / 255;
    out[2] = (colorHex & 255) / 255;
  } else {
    _col.set(colorHex ?? 0xffffff);
    out[0] = _col.r;
    out[1] = _col.g;
    out[2] = _col.b;
  }
}

const _tmpRgb = [1, 1, 1];

/**
 * Unified local-to-world & world-to-local coordinate frame (right-handed Y-up).
 * Local +Z points outward along `facing`, `rot`, or road tangent `(tx, tz)`.
 */
export function createFrame(opts = {}) {
  const x = opts.x ?? 0;
  const y = opts.y ?? 0;
  const z = opts.z ?? 0;

  let rot = 0;
  if (opts.tx !== undefined && opts.tz !== undefined) {
    const len = Math.hypot(opts.tx, opts.tz);
    rot = len > 1e-8 ? Math.atan2(opts.tx / len, opts.tz / len) : 0;
  } else if (opts.rot !== undefined) {
    rot = opts.rot;
  } else if (opts.facing !== undefined) {
    rot = typeof opts.facing === 'number' ? opts.facing : (FACING_ROT[opts.facing] ?? 0);
  }

  const c = Math.cos(rot);
  const s = Math.sin(rot);
  const tx = s;
  const tz = c;
  const nx = -tz;
  const nz = tx;

  const toWorld = (lx, ly, lz) => [x + lx * c + lz * s, y + ly, z - lx * s + lz * c];
  const toLocal = (wx, wy, wz) => {
    const dx = wx - x;
    const dy = wy - y;
    const dz = wz - z;
    return [dx * c - dz * s, dy, dx * s + dz * c];
  };
  const dirToWorld = (dx, dy, dz) => [dx * c + dz * s, dy, -dx * s + dz * c];
  const aabb = (x0, y0, z0, x1, y1, z1) => {
    const lx0 = Math.min(x0, x1), lx1 = Math.max(x0, x1);
    const lz0 = Math.min(z0, z1), lz1 = Math.max(z0, z1);
    const ly0 = Math.min(y0, y1), ly1 = Math.max(y0, y1);
    const [ax, , az] = toWorld(lx0, 0, lz0);
    const [bx, , bz] = toWorld(lx1, 0, lz0);
    const [cx, , cz] = toWorld(lx0, 0, lz1);
    const [dx, , dz] = toWorld(lx1, 0, lz1);
    return {
      minX: Math.min(ax, bx, cx, dx),
      maxX: Math.max(ax, bx, cx, dx),
      minZ: Math.min(az, bz, cz, dz),
      maxZ: Math.max(az, bz, cz, dz),
      y0: y + ly0,
      y1: y + ly1,
    };
  };

  return { x, y, z, rot, tx, tz, nx, nz, toWorld, toLocal, dirToWorld, aabb };
}

function makeBucket(initVerts = 256, initIdx = 384) {
  return {
    vCap: initVerts,
    vLen: 0,
    iCap: initIdx,
    iLen: 0,
    pos: new Float32Array(initVerts * 3),
    nor: new Float32Array(initVerts * 3),
    uv: new Float32Array(initVerts * 2),
    col: new Float32Array(initVerts * 3),
    idx: new Uint32Array(initIdx),
  };
}

function growVerts(b, addV) {
  const need = b.vLen + addV;
  if (need <= b.vCap) return;
  let cap = b.vCap;
  while (cap < need) cap *= 2;
  const growF = (arr, stride) => {
    const next = new Float32Array(cap * stride);
    next.set(arr.subarray(0, b.vLen * stride));
    return next;
  };
  b.pos = growF(b.pos, 3);
  b.nor = growF(b.nor, 3);
  b.uv = growF(b.uv, 2);
  b.col = growF(b.col, 3);
  b.vCap = cap;
}

function growIdx(b, addI) {
  const need = b.iLen + addI;
  if (need <= b.iCap) return;
  let cap = b.iCap;
  while (cap < need) cap *= 2;
  const next = new Uint32Array(cap);
  next.set(b.idx.subarray(0, b.iLen));
  b.idx = next;
  b.iCap = cap;
}

function resolveMat(matResolver, key) {
  if (!matResolver) return undefined;
  if (typeof matResolver === 'function') return matResolver(key);
  if (typeof matResolver.mat === 'function') return matResolver.mat(key);
  if (typeof matResolver.get === 'function') return matResolver.get(key);
  return matResolver[key];
}

/**
 * Merged indexed + template geometry accumulator per material key.
 * Uses growing typed arrays to avoid per-vertex GC churn.
 */
export class GeoAccumulator {
  constructor() {
    this.buckets = new Map();
    this.tris = 0;
  }

  get triangles() { return this.tris; }
  get empty() { return this.buckets.size === 0; }

  _b(matKey) {
    let b = this.buckets.get(matKey);
    if (!b) {
      b = makeBucket();
      this.buckets.set(matKey, b);
    }
    return b;
  }

  /** v: 4 corners CCW seen from normal side; n: [nx,ny,nz]; colorHex: 0xRRGGBB; uv: 4 [u,v] */
  quad(matKey, v, n, colorHex = 0xffffff, uv = null) {
    const b = this._b(matKey);
    growVerts(b, 4);
    growIdx(b, 6);
    const base = b.vLen;
    setColorRGB(_tmpRgb, colorHex);
    const r = _tmpRgb[0], g = _tmpRgb[1], bl = _tmpRgb[2];
    const nx = n[0], ny = n[1], nz = n[2];
    const P = b.pos, N = b.nor, U = b.uv, C = b.col;
    for (let i = 0; i < 4; i++) {
      const vi = v[i];
      const o3 = (base + i) * 3;
      const o2 = (base + i) * 2;
      P[o3] = vi[0]; P[o3 + 1] = vi[1]; P[o3 + 2] = vi[2];
      N[o3] = nx; N[o3 + 1] = ny; N[o3 + 2] = nz;
      C[o3] = r; C[o3 + 1] = g; C[o3 + 2] = bl;
      if (uv) { U[o2] = uv[i][0]; U[o2 + 1] = uv[i][1]; }
      else { U[o2] = 0; U[o2 + 1] = 0; }
    }
    const io = b.iLen;
    const I = b.idx;
    I[io] = base; I[io + 1] = base + 1; I[io + 2] = base + 2;
    I[io + 3] = base; I[io + 4] = base + 2; I[io + 5] = base + 3;
    b.vLen = base + 4;
    b.iLen = io + 6;
    this.tris += 2;
  }

  /**
   * Axis-aligned (or frame-local when opts.frame is given) box.
   * opts: { color, top, openBottom, skip, uv:[su,sv], uvRect:[u0,v0,u1,v1], uvFace, uvOther, frame }
   */
  box(matKey, x0, y0, z0, x1, y1, z1, opts = {}) {
    const ax0 = Math.min(x0, x1), ax1 = Math.max(x0, x1);
    const ay0 = Math.min(y0, y1), ay1 = Math.max(y0, y1);
    const az0 = Math.min(z0, z1), az1 = Math.max(z0, z1);
    const c = opts.color ?? 0xffffff;
    const ct = opts.top ?? c;
    const sk = (opts.skip || '') + (opts.openBottom ? 'd' : '');
    const su = opts.uv ? opts.uv[0] : 1;
    const sv = opts.uv ? opts.uv[1] : 1;
    const R = opts.uvRect;
    const F = opts.uvFace;
    const O = opts.uvOther || [0.01, 0.01];
    const f = opts.frame;

    const rect = (face) => (R && face === F) ? [[R[0], R[1]], [R[2], R[1]], [R[2], R[3]], [R[0], R[3]]] : null;
    const fix = (face, a) => (R && face !== F) ? [O, O, O, O] : a;
    const emit = (corners, nor, col, uvArr) => {
      if (f) {
        const w = [
          f.toWorld(corners[0][0], corners[0][1], corners[0][2]),
          f.toWorld(corners[1][0], corners[1][1], corners[1][2]),
          f.toWorld(corners[2][0], corners[2][1], corners[2][2]),
          f.toWorld(corners[3][0], corners[3][1], corners[3][2]),
        ];
        this.quad(matKey, w, f.dirToWorld(nor[0], nor[1], nor[2]), col, uvArr);
      } else {
        this.quad(matKey, corners, nor, col, uvArr);
      }
    };

    if (!sk.includes('e')) emit([[ax1, ay0, az1], [ax1, ay0, az0], [ax1, ay1, az0], [ax1, ay1, az1]], [1, 0, 0], c, rect('e') || fix('e', [[az1 / su, ay0 / sv], [az0 / su, ay0 / sv], [az0 / su, ay1 / sv], [az1 / su, ay1 / sv]]));
    if (!sk.includes('w')) emit([[ax0, ay0, az0], [ax0, ay0, az1], [ax0, ay1, az1], [ax0, ay1, az0]], [-1, 0, 0], c, rect('w') || fix('w', [[az0 / su, ay0 / sv], [az1 / su, ay0 / sv], [az1 / su, ay1 / sv], [az0 / su, ay1 / sv]]));
    if (!sk.includes('s')) emit([[ax0, ay0, az1], [ax1, ay0, az1], [ax1, ay1, az1], [ax0, ay1, az1]], [0, 0, 1], c, rect('s') || fix('s', [[ax0 / su, ay0 / sv], [ax1 / su, ay0 / sv], [ax1 / su, ay1 / sv], [ax0 / su, ay1 / sv]]));
    if (!sk.includes('n')) emit([[ax1, ay0, az0], [ax0, ay0, az0], [ax0, ay1, az0], [ax1, ay1, az0]], [0, 0, -1], c, rect('n') || fix('n', [[ax1 / su, ay0 / sv], [ax0 / su, ay0 / sv], [ax0 / su, ay1 / sv], [ax1 / su, ay1 / sv]]));
    if (!sk.includes('u')) emit([[ax0, ay1, az1], [ax1, ay1, az1], [ax1, ay1, az0], [ax0, ay1, az0]], [0, 1, 0], ct, rect('u') || fix('u', [[ax0 / su, az1 / su], [ax1 / su, az1 / su], [ax1 / su, az0 / su], [ax0 / su, az0 / su]]));
    if (!sk.includes('d')) emit([[ax0, ay0, az0], [ax1, ay0, az0], [ax1, ay0, az1], [ax0, ay0, az1]], [0, -1, 0], c, rect('d') || fix('d', [[ax0 / su, az0 / su], [ax1 / su, az0 / su], [ax1 / su, az1 / su], [ax0 / su, az1 / su]]));
  }

  /** Horizontal floor quad facing +Y. */
  floor(matKey, x0, x1, z0, z1, y = 0, colorHex = 0xffffff, opts = {}) {
    const ax0 = Math.min(x0, x1), ax1 = Math.max(x0, x1);
    const az0 = Math.min(z0, z1), az1 = Math.max(z0, z1);
    const su = opts.uv ? opts.uv[0] : 1;
    const sv = opts.uv ? opts.uv[1] : 1;
    const uv = [[ax0 / su, az1 / sv], [ax1 / su, az1 / sv], [ax1 / su, az0 / sv], [ax0 / su, az0 / sv]];
    if (opts.frame) {
      const f = opts.frame;
      this.quad(
        matKey,
        [f.toWorld(ax0, y, az1), f.toWorld(ax1, y, az1), f.toWorld(ax1, y, az0), f.toWorld(ax0, y, az0)],
        f.dirToWorld(0, 1, 0),
        colorHex,
        uv
      );
    } else {
      this.quad(matKey, [[ax0, y, az1], [ax1, y, az1], [ax1, y, az0], [ax0, y, az0]], [0, 1, 0], colorHex, uv);
    }
  }

  /** Bake a template THREE.BufferGeometry at pose {x,y,z,rx,ry,rz,sx,sy,sz} with colorHex. */
  addGeo(matKey, templateBufferGeo, pose = {}, colorHex = 0xffffff) {
    const x = pose.x ?? 0, y = pose.y ?? 0, z = pose.z ?? 0;
    const rx = pose.rx ?? 0, ry = pose.ry ?? pose.rot ?? 0, rz = pose.rz ?? 0;
    const sx = pose.sx ?? 1, sy = pose.sy ?? 1, sz = pose.sz ?? 1;
    _euler.set(rx, ry, rz);
    _quat.setFromEuler(_euler);
    _pos.set(x, y, z);
    _scale.set(sx, sy, sz);
    _mat4.compose(_pos, _quat, _scale);
    _mat3.getNormalMatrix(_mat4);

    const src = getTemplateSrc(templateBufferGeo);
    const count = src.count;
    if (count === 0) return;

    const b = this._b(matKey);
    growVerts(b, count);
    growIdx(b, count);

    setColorRGB(_tmpRgb, colorHex ?? pose.color ?? 0xffffff);
    const cr = _tmpRgb[0], cg = _tmpRgb[1], cb = _tmpRgb[2];
    const e = _mat4.elements;
    const k = _mat3.elements;
    const sp = src.pos, sn = src.nor, suv = src.uv;
    const P = b.pos, N = b.nor, U = b.uv, C = b.col, I = b.idx;
    const base = b.vLen;
    let io = b.iLen;

    for (let i = 0; i < count; i++) {
      const i3 = i * 3, i2 = i * 2;
      const v3 = (base + i) * 3, v2 = (base + i) * 2;
      const X = sp[i3], Y = sp[i3 + 1], Z = sp[i3 + 2];
      P[v3] = e[0] * X + e[4] * Y + e[8] * Z + e[12];
      P[v3 + 1] = e[1] * X + e[5] * Y + e[9] * Z + e[13];
      P[v3 + 2] = e[2] * X + e[6] * Y + e[10] * Z + e[14];
      if (sn) {
        const nx = sn[i3], ny = sn[i3 + 1], nz = sn[i3 + 2];
        const ax = k[0] * nx + k[3] * ny + k[6] * nz;
        const ay = k[1] * nx + k[4] * ny + k[7] * nz;
        const az = k[2] * nx + k[5] * ny + k[8] * nz;
        const l = Math.hypot(ax, ay, az) || 1;
        N[v3] = ax / l; N[v3 + 1] = ay / l; N[v3 + 2] = az / l;
      } else {
        N[v3] = 0; N[v3 + 1] = 1; N[v3 + 2] = 0;
      }
      if (suv) { U[v2] = suv[i2]; U[v2 + 1] = suv[i2 + 1]; }
      else { U[v2] = 0; U[v2 + 1] = 0; }
      C[v3] = cr; C[v3 + 1] = cg; C[v3 + 2] = cb;
      I[io++] = base + i;
    }
    b.vLen = base + count;
    b.iLen = io;
    this.tris += count / 3;
  }

  /** Build one THREE.Mesh per non-empty material bucket into `group`. */
  flush(THREEArg, group, matResolver, { cast = false, receive = true, noCollide = false } = {}) {
    const T = THREEArg || THREE;
    const out = [];
    for (const [matKey, b] of this.buckets) {
      if (b.iLen === 0) continue;
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.BufferAttribute(b.pos.slice(0, b.vLen * 3), 3));
      g.setAttribute('normal', new T.BufferAttribute(b.nor.slice(0, b.vLen * 3), 3));
      g.setAttribute('uv', new T.BufferAttribute(b.uv.slice(0, b.vLen * 2), 2));
      g.setAttribute('color', new T.BufferAttribute(b.col.slice(0, b.vLen * 3), 3));
      const idxArr = b.vLen > 65535 ? b.idx.slice(0, b.iLen) : new Uint16Array(b.idx.subarray(0, b.iLen));
      g.setIndex(new T.BufferAttribute(idxArr, 1));
      g.computeBoundingSphere();

      const m = new T.Mesh(g, resolveMat(matResolver, matKey));
      m.castShadow = Boolean(cast && matKey !== 'glass' && matKey !== 'lamp' && matKey !== 'vertexEmissive');
      m.receiveShadow = Boolean(receive);
      if (noCollide) m.userData.noCollide = true;
      m.matrixAutoUpdate = false;
      m.updateMatrix();
      if (group) group.add(m);
      out.push(m);
    }
    return out;
  }
}

/**
 * Spatial tile bucketing of GeoAccumulator instances (default 480 m tiles).
 */
export class ChunkedBuilder {
  constructor(opts = {}) {
    this.tileSize = typeof opts === 'number' ? opts : (opts.tileSize ?? 480);
    this._tiles = new Map();
  }

  tileAt(wx, wz) {
    const ix = Math.floor(wx / this.tileSize);
    const iz = Math.floor(wz / this.tileSize);
    const key = ix + ',' + iz;
    let tile = this._tiles.get(key);
    if (!tile) {
      tile = { ix, iz, acc: new GeoAccumulator() };
      this._tiles.set(key, tile);
    }
    return tile.acc;
  }

  get triangles() {
    let total = 0;
    for (const tile of this._tiles.values()) total += tile.acc.tris;
    return total;
  }

  flushAll(THREEArg, rootGroup, matResolver, { lod, far = 1400, near, cast = false, receive = true, noCollide = false } = {}) {
    const T = THREEArg || THREE;
    const radius = Math.hypot(this.tileSize * 0.5, this.tileSize * 0.5);
    let tiles = 0, meshes = 0, triangles = 0;

    for (const [key, tile] of this._tiles) {
      if (tile.acc.empty) continue;
      const tileGroup = new T.Group();
      tileGroup.name = 'sdkTile_' + key;
      const flushed = tile.acc.flush(T, tileGroup, matResolver, { cast, receive, noCollide });
      if (flushed.length === 0) continue;
      tileGroup.matrixAutoUpdate = false;
      tileGroup.updateMatrix();
      if (rootGroup) rootGroup.add(tileGroup);

      if (lod && typeof lod.register === 'function') {
        const cx = (tile.ix + 0.5) * this.tileSize;
        const cz = (tile.iz + 0.5) * this.tileSize;
        const center = new T.Vector3(cx, 0, cz);
        lod.register(tileGroup, { far, near, center, radius });
      }
      tiles++;
      meshes += flushed.length;
      triangles += tile.acc.tris;
    }
    return { tiles, meshes, triangles };
  }
}
