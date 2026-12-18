// Deterministic RNG helpers (shared by all modules).
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Stable hash of integers -> [0,1)
export function hash2(x, y, seed = 1337) {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(seed, 2246822519)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

export function randRange(rng, a, b) { return a + (b - a) * rng(); }
export function randInt(rng, a, b) { return Math.floor(a + (b - a + 1) * rng()); }
export function pick(rng, arr) { return arr[Math.floor(rng() * arr.length)]; }
