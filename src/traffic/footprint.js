// Oriented-box helpers for vehicle footprints (units: m, plane x/z).
// Heading is a unit vector (hx, hz); the box is L long (along heading) and W wide.

/**
 * Separation lower bound between two oriented boxes (separating-axis test).
 * Negative: the boxes intersect. >= 0: the true Euclidean gap is at least this value.
 */
export function obbGap(ax, az, ahx, ahz, aL, aW, bx, bz, bhx, bhz, bL, bW) {
  const dx = bx - ax, dz = bz - az;
  const ahl = aL * 0.5, aw = aW * 0.5, bhl = bL * 0.5, bw = bW * 0.5;
  let best = -1e9;
  // axes: A forward, A lateral, B forward, B lateral
  for (let k = 0; k < 4; k++) {
    let ux, uz;
    if (k === 0) { ux = ahx; uz = ahz; } else if (k === 1) { ux = ahz; uz = -ahx; }
    else if (k === 2) { ux = bhx; uz = bhz; } else { ux = bhz; uz = -bhx; }
    const d = Math.abs(dx * ux + dz * uz);
    // projected radius of each box on axis u
    const ra = ahl * Math.abs(ahx * ux + ahz * uz) + aw * Math.abs(ahz * ux - ahx * uz);
    const rb = bhl * Math.abs(bhx * ux + bhz * uz) + bw * Math.abs(bhz * ux - bhx * uz);
    const g = d - ra - rb;
    if (g > best) best = g;
  }
  return best;
}

/**
 * Smallest footprint gap between an oriented vehicle box and a list of static AABBs
 * ({minX,maxX,minZ,maxZ}). Negative: intersecting. Infinity: list empty / nothing near.
 */
export function staticGap(list, x, z, hx, hz, L, W, y = NaN) {
  let best = Infinity;
  if (!list) return best;
  const rr = 0.5 * L + 0.5 * W + 1;
  for (let k = 0; k < list.length; k++) {
    const b = list[k];
    if (y > b.y1 + 0.5 && !globalThis.__NOSY) continue;                       // the box is entirely below the surface the vehicle drives on (ground props under a deck / ramp)
    const cx = (b.minX + b.maxX) * 0.5, cz = (b.minZ + b.maxZ) * 0.5;
    const sx = b.maxX - b.minX, sz = b.maxZ - b.minZ;
    const dx = cx - x, dz = cz - z, r = rr + 0.5 * Math.hypot(sx, sz);
    if (dx * dx + dz * dz > r * r) continue;
    const g = obbGap(x, z, hx, hz, L, W, cx, cz, 1, 0, sx, sz);
    if (g < best) best = g;
  }
  return best;
}
