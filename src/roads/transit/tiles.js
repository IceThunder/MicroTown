// Per-tile geometry buffers (merged meshes) + local-frame box helper for transit structures.
import { GeoBuf } from '../util.js';

export const TILE = 1000;

export class TileSet {
  constructor(kinds) { this.kinds = kinds; this.map = new Map(); }
  /** buffers of one kind ('v' viaduct / 's' station) for the tile containing (x,z) */
  get(kind, x, z) {
    const k = kind + ':' + Math.floor(x / TILE) + ',' + Math.floor(z / TILE);
    let t = this.map.get(k);
    if (!t) {
      t = { kind, tx: Math.floor(x / TILE), tz: Math.floor(z / TILE) };
      for (const [name, us] of Object.entries(this.kinds)) t[name] = new GeoBuf(us);
      this.map.set(k, t);
    }
    return t;
  }
  all() { return [...this.map.values()]; }
}

/** frame F = {x,z,tx,tz,T}: u along tangent, v along (-tz,tx), y relative to F.T. */
export function fbox(buf, F, u0, u1, v0, v1, y0, y1, noBottom = true) {
  if (u1 <= u0 || v1 <= v0 || y1 <= y0) return;
  const nx = -F.tz, nz = F.tx, vc = (v0 + v1) / 2, yc = F.T + (y0 + y1) / 2;
  const px = (u) => F.x + F.tx * u + nx * vc, pz = (u) => F.z + F.tz * u + nz * vc;
  buf.obox([px(u0), yc, pz(u0)], [px(u1), yc, pz(u1)], v1 - v0, y1 - y0, [0, 1, 0], noBottom);
}
export const frameAt = (x, z, tx, tz, T) => ({ x, z, tx, tz, T });
