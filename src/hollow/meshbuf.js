// Tiny merged-geometry writer: boxes / quads grouped by material name, flushed into one Mesh per material.
// colour is per-vertex (materials that use vertexColors tint with it); uv is in metres / tile size for textured boxes.
export class MeshBuf {
  constructor() { this.m = new Map(); this.tris = 0; }
  _b(name) {
    let b = this.m.get(name);
    if (!b) this.m.set(name, b = { pos: [], nor: [], uv: [], col: [], idx: [] });
    return b;
  }
  /** v: 4 corners CCW seen from the normal side; uv: 4 [u,v]; c: 0xRRGGBB */
  quad(name, v, n, c, uv) {
    const b = this._b(name), base = b.pos.length / 3;
    const r = ((c >> 16) & 255) / 255, g = ((c >> 8) & 255) / 255, bl = (c & 255) / 255;
    for (let i = 0; i < 4; i++) {
      b.pos.push(v[i][0], v[i][1], v[i][2]); b.nor.push(n[0], n[1], n[2]); b.col.push(r, g, bl);
      b.uv.push(uv ? uv[i][0] : 0, uv ? uv[i][1] : 0);
    }
    b.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    this.tris += 2;
  }
  /** opts: color, top (top face colour), skip ('udnsew' letters: u=+y d=-y n=-z s=+z e=+x w=-x), uv [metresU, metresV],
   *  uvRect [u0,v0,u1,v1] + uvFace (letter) = stretch that rect over one face, other faces sample uvOther [u,v] */
  box(name, x0, y0, z0, x1, y1, z1, o = {}) {
    const c = o.color ?? 0xcccccc, ct = o.top ?? c, sk = o.skip || '';
    const su = o.uv ? o.uv[0] : 1, sv = o.uv ? o.uv[1] : 1;
    const R = o.uvRect, F = o.uvFace, O = o.uvOther || [0.01, 0.01];
    const rect = (f) => (R && f === F) ? [[R[0], R[1]], [R[2], R[1]], [R[2], R[3]], [R[0], R[3]]] : null;
    const fix = (f, a) => (R && f !== F) ? [O, O, O, O] : a;
    if (!sk.includes('e')) this.quad(name, [[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], [1, 0, 0], c, rect('e') || fix('e', [[z1 / su, y0 / sv], [z0 / su, y0 / sv], [z0 / su, y1 / sv], [z1 / su, y1 / sv]]));
    if (!sk.includes('w')) this.quad(name, [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], [-1, 0, 0], c, rect('w') || fix('w', [[z0 / su, y0 / sv], [z1 / su, y0 / sv], [z1 / su, y1 / sv], [z0 / su, y1 / sv]]));
    if (!sk.includes('s')) this.quad(name, [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [0, 0, 1], c, rect('s') || fix('s', [[x0 / su, y0 / sv], [x1 / su, y0 / sv], [x1 / su, y1 / sv], [x0 / su, y1 / sv]]));
    if (!sk.includes('n')) this.quad(name, [[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], [0, 0, -1], c, rect('n') || fix('n', [[x1 / su, y0 / sv], [x0 / su, y0 / sv], [x0 / su, y1 / sv], [x1 / su, y1 / sv]]));
    if (!sk.includes('u')) this.quad(name, [[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]], [0, 1, 0], ct, rect('u') || fix('u', [[x0 / su, z1 / su], [x1 / su, z1 / su], [x1 / su, z0 / su], [x0 / su, z0 / su]]));
    if (!sk.includes('d')) this.quad(name, [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], [0, -1, 0], c, rect('d') || fix('d', [[x0 / su, z0 / su], [x1 / su, z0 / su], [x1 / su, z1 / su], [x0 / su, z1 / su]]));
  }
  /** horizontal floor quad facing up */
  floor(name, x0, x1, z0, z1, y, c) { this.quad(name, [[x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0]], [0, 1, 0], c); }
  get empty() { return this.m.size === 0; }
  /** build meshes into `group`; returns the meshes */
  flush(THREE, group, lib, { cast = true, receive = true } = {}) {
    const out = [];
    for (const [name, b] of this.m) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(b.nor, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2));
      g.setAttribute('color', new THREE.Float32BufferAttribute(b.col, 3));
      g.setIndex(b.idx.length > 65535 ? new THREE.Uint32BufferAttribute(b.idx, 1) : new THREE.Uint16BufferAttribute(b.idx, 1));
      g.computeBoundingSphere();
      const m = new THREE.Mesh(g, lib.mat(name));
      m.castShadow = cast && name !== 'glass' && name !== 'lamp'; m.receiveShadow = receive;
      m.matrixAutoUpdate = false; m.updateMatrix();
      group.add(m); out.push(m);
    }
    return out;
  }
}
