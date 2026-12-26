import { LAKE } from '../plan/cityPlan.js';

// Sample once on the existing lawn grid. The hills sit between the lake's
// radial paths and outer walk, clear of the NE garden and SW play area.
export const LAKE_CELL = 4;
const half = (LAKE.park.maxX - LAKE.park.minX) / 2;
const stride = 2 * half / LAKE_CELL + 1;
const heights = new Float32Array(stride * stride);

// Lake-relative centre, radii, height and cross-slope of the long axis.
function ridge(cx, cz, rx, rz, h, tilt) {
  for (let i = 0; i < stride; i++) {
    const dx = i * LAKE_CELL - half - cx;
    if (Math.abs(dx) >= rx) continue;
    for (let j = 0; j < stride; j++) {
      const dz = j * LAKE_CELL - half - cz - tilt * dx;
      const f = 1 - (dx / rx) ** 2 - (dz / rz) ** 2;
      if (f > 0) heights[j * stride + i] += h * f * f;
    }
  }
}

ridge(-89, -169, 72, 34, 9.7, -0.12);
ridge(-125, -161, 39, 30, 3.5, 0.14);
ridge(-44, -174, 31, 27, 3.4, 0.1);
ridge(58, -173, 37, 27, 4.6, -0.12);
ridge(93, 169, 66, 34, 8.9, -0.12);
ridge(53, 174, 39, 26, 4.8, 0.1);
ridge(-69, 171, 62, 30, 5.3, 0.1);

// Match the NW–SE diagonal of grass.quad so tree roots and feet follow
// the actual triangles, including the transition from hillside to lawn.
export function lakeRise(x, z) {
  const u = (x - LAKE.park.minX) / LAKE_CELL, v = (z - LAKE.park.minZ) / LAKE_CELL;
  if (u < 0 || v < 0 || u >= stride - 1 || v >= stride - 1) return 0;
  const i = Math.floor(u), j = Math.floor(v), k = j * stride + i;
  const a = u - i, b = v - j;
  return heights[k] * (1 - Math.max(a, b)) + heights[k + stride + 1] * Math.min(a, b)
    + heights[k + (a > b ? 1 : stride)] * Math.abs(a - b);
}
