import { Color, MathUtils } from 'three';
import { hash2, mulberry32 } from '../core/rng.js';
import { lakeRise } from './lakeRelief.js';

// Two strips of hillside meet a graded through-path. Each row has an independent
// alignment so that the trail can bend without a second, floating ribbon.
const SIDE = 17, ROWS = 36, W = SIDE * 2 + 2;
const smooth = MathUtils.smoothstep;
const bell = (x, z) => Math.exp(-x * x - z * z);

function survey(block) {
  // Rotate the local survey frame to follow the longer frontage on some sites.
  const turn = block.d > block.w || (block.d === block.w && hash2(block.id, 63) < 0.5);
  const b = turn ? { ...block, minX: block.minZ, maxX: block.maxZ, cx: block.cz,
    minZ: -block.maxX, maxZ: -block.minX, cz: -block.cx, w: block.d, d: block.w } : block;
  const xs = new Float32Array(W * (ROWS + 1)), ys = new Float32Array(xs.length);
  const dz = b.d / ROWS;
  const phase = hash2(b.id, 71) * 6.28;
  // A broken spur runs SW–NE across the eastern park belt. Low areas retain
  // neighbourhood recreation grounds, while woodland extends up the ridge.
  const spur = bell((block.cx - 1340) / 490, (block.cz - 772 + 0.29 * (block.cx - 1340)) / 124);
  const amplitude = 3 + 11 * spur + 4 * hash2(b.id, 22);
  const play = amplitude < 10;
  const summit = (play ? 1 : Math.cos(phase) > 0 ? 1 : -1) * (17 + 8 * hash2(b.id, 5));
  const pathTop = Math.min(3.1, amplitude * 0.32);
  for (let j = 0; j <= ROWS; j++) {
    const t = j / ROWS, z = b.minZ + j * dz;
    const bend = Math.sin(Math.PI * t) * (8 * Math.sin(6.28 * t + phase) - summit * 0.28);
    const mid = b.cx + (play ? Math.max(0, bend + 7 * Math.sin(Math.PI * t)) : bend);
    const grade = pathTop * smooth(Math.min(t, 1 - t), 0.02, 0.45);
    for (let i = 0; i < W; i++) {
      const k = j * W + i;
      const x = xs[k] = i <= SIDE ? MathUtils.lerp(b.minX, mid - 1.8, i / SIDE)
        : MathUtils.lerp(mid + 1.8, b.maxX, (i - SIDE - 1) / SIDE);
      const dx = x - b.cx, v = z - b.cz;
      const edge = Math.min(x - b.minX, b.maxX - x, z - b.minZ, b.maxZ - z);
      const u = dx + 6 * Math.sin(v / 16 + phase);
      const h = amplitude * (bell((u - summit) / 24, (v + 14 * Math.sin(phase)) / 32)
        + 0.52 * bell((u + summit) / 19, (v - 18) / 24));
      // Keep a level play court, cut the street faces and bench the footpath.
      const court = play ? Math.max(x - b.minX - 40, z - b.minZ - 36) : Infinity;
      const limit = Math.max(0, Math.min(edge - 3, court)) * 0.52;
      const offset = Math.abs(x - mid);
      const natural = Math.min(h * smooth(edge, 2, 20), limit);
      const blend = smooth(offset, 4, 23);
      ys[k] = Math.min(limit, MathUtils.lerp(grade, natural, blend),
        grade + Math.max(0, offset - 4) * 0.56);
    }
  }
  // Locate the trapezoid on this scanline, then interpolate on the same
  // NW–SE diagonal used by Acc.quad. No allocations during movement.
  function sample(x, z) {
    const row = (z - b.minZ) / dz, j = Math.min(ROWS - 1, Math.floor(row));
    const t = row - j;
    let a = j * W, c = a + W - 1;
    while (c - a > 1) {
      const m = (a + c) >> 1;
      if (x < xs[m] + t * (xs[m + W] - xs[m])) c = m;
      else a = m;
    }
    const diag = xs[a] + t * (xs[c + W] - xs[a]);
    const top = x > diag;
    const l = top ? a : a + W;
    const f = (x - diag) / (xs[l + 1] - xs[l]);
    return ys[a] + t * (ys[c + W] - ys[a]) + f * (ys[l + 1] - ys[l]);
  }
  return { b, block, turn, xs, ys, dz, play, sample };
}

export function installRelief(ctx) {
  const hills = ctx.parkHills = new Map(), cells = new Map();
  const key = (x, z) => Math.floor(x / 128) * 4096 + Math.floor(z / 128);
  const rq = ctx.roadQuery;
  for (const b of ctx.plan.blocks) {
    // NW parks have their own ground-level pavilions and waterfront decks.
    if (b.zone !== 'park' || b.poly || b.lots.length || b.landmark || b.districtId === 0) continue;
    if (rq.roadsInRect(b.minX + 1, b.maxX - 1, b.minZ + 1, b.maxZ - 1).length) continue;
    const hill = survey(b);
    hills.set(b.id, hill);
    for (let x = Math.floor(b.minX / 128) * 128; x < b.maxX; x += 128) for (let z = Math.floor(b.minZ / 128) * 128; z < b.maxZ; z += 128) {
      const k = key(x, z);
      if (!cells.has(k)) cells.set(k, []);
      cells.get(k).push(hill);
    }
  }
  const rise = ctx.landRise = (x, z) => {
    const list = cells.get(key(x, z));
    if (list) for (let i = 0; i < list.length; i++) {
      const { block: b, turn, sample } = list[i];
      if (x > b.minX && x < b.maxX && z > b.minZ && z < b.maxZ) return turn ? sample(z, -x) : sample(x, z);
    }
    return lakeRise(x, z);
  };
  // The base query owns water, roads and decks. Only road-free dry parcels
  // have positive relief. Keep this adapter local to the rendered city.
  const base = ctx.terrainHeight, ground = rq.groundY;
  ctx.terrainHeight = (x, z) => rise(x, z) || base(x, z);
  rq.groundY = (x, z, hint, split) => rise(x, z) || ground(x, z, hint, split);
}

export function buildHillPark(ctx, hill, grass, gravel, benches, playground) {
  const { b, turn, xs, ys, dz, play, sample } = hill;
  const east = (x, z) => turn ? -z : x;
  const south = (x, z) => turn ? x : z;
  const rng = mulberry32(2117 + b.id);
  const low = new Color(0x739c49), dry = new Color(0xa9b967), leaf = new Color(), path = new Color(0xdecfae);
  for (let j = 0; j <= ROWS; j++) {
    const z = b.minZ + j * dz;
    for (let i = 0; i < W; i++) {
      const k = j * W + i, x = xs[k], h = ys[k];
      leaf.copy(low).lerp(dry, smooth(h, 0, 11)).multiplyScalar(0.94 + 0.08 * Math.sin(x / 8 + z / 13));
      const a = grass.v(east(x, z), h + 0.03, south(x, z), x / 14, z / 14, leaf);
      if (i && j && i !== SIDE + 1) grass.quad(a - W - 1, a - 1, a, a - W);
      if (i === SIDE || i === SIDE + 1) {
        const p = gravel.v(east(x, z), h + 0.03, south(x, z), x / 5, z / 5, path);
        if (j && i === SIDE + 1) gravel.quad(p - 3, p - 1, p, p - 2);
      }
    }
    const center = xs[j * W + SIDE] + 1.8;
    if (j === ROWS / 2) {
      const x = center - 2.85;
      benches.push([east(x, z), sample(x, z) + 0.03, south(x, z), turn ? 0 : Math.PI / 2]);
    }
    if (j % 12 === 6) {
      const x = center + 2.7;
      ctx.assets.add('lampPark', east(x, z), sample(x, z) + 0.03, south(x, z), { h: 3.5, pool: false });
    }
  }
  if (play) {
    const x = turn ? -b.minZ - 32 : b.minX + 12, z = turn ? b.minX + 12 : b.minZ + 12;
    playground(x, z, x + 24, z + 20);
  }
  for (let i = 0; i < 128; i++) {
    const x = b.minX + 4 + rng() * (b.w - 8), z = b.minZ + 4 + rng() * (b.d - 8);
    const j = Math.round((z - b.minZ) / dz);
    if (Math.abs(x - xs[j * W + SIDE] - 1.8) < 6 || (play && x < b.minX + 40 && z < b.minZ + 36)) continue;
    const grove = Math.sin(x / 11 + z / 19) * Math.cos(z / 13);
    if (rng() > 0.53 + grove * 0.45) continue;
    const y = sample(x, z), pine = rng() < 0.13 + y * 0.04;
    ctx.assets.add(pine ? 'pineA' : rng() < 0.5 ? 'birch' : 'broadB', east(x, z), y - 0.05, south(x, z),
      { h: 6 + 8 * rng(), ry: 6.28 * rng(), tint: grove > 0 ? 0x568644 : 0x82a653 });
  }
}
