import * as THREE from 'three';
import { mulberry32 } from '../core/rng.js';

const W = 2048, H = W / 2, RAD = H / Math.PI;

// Only the upper hemisphere is visible. Bake the galaxy in a narrow strip
// along a tilted great circle, wrapping every noise octave at the west seam.
function galaxy(data, rng) {
  const grid = new Float32Array(256 * 256);
  for (let i = 0; i < grid.length; i++) grid[i] = rng() * 2 - 1;
  function noise(x, y, scale) {
    const u = x / scale, v = y / scale;
    const i = Math.floor(u), j = Math.floor(v);
    const mask = Math.min(255, W / scale - 1);
    const l = i & mask, r = (i + 1) & mask;
    const a = (j & 255) << 8, b = ((j + 1) & 255) << 8;
    const fx = u - i, fy = v - j;
    const s = fx * fx * (3 - 2 * fx), t = fy * fy * (3 - 2 * fy);
    return (1 - t) * (grid[a+l] * (1-s) + grid[a+r] * s)
      + t * (grid[b+l] * (1-s) + grid[b+r] * s);
  }

  for (let x = 0; x < W; x++) {
    const az = (x + 0.5 - W / 4) / RAD;
    const mid = H / 2 + RAD * Math.atan(0.64 * Math.sin(0.1 - az));
    const bulge = 0.52 + 0.48 * Math.max(0, Math.cos(az + 0.55)) ** 5;
    for (let y = Math.max(H / 2, Math.floor(mid - 144)); y < mid + 144; y++) {
      const d = y - mid;
      const warp = noise(x, y, 64) * 17 + noise(x, y, 16) * 5;
      const v = y + warp;
      const fine = noise(x, v, 8) * 0.39 + noise(x, v, 4) * 0.31 + noise(x, v, 2) * 0.26;
      const cloud = noise(x, v, 32) * 0.65 + noise(x, v + 83, 16) * 0.46 + fine;
      const offset = d + warp + 7 * cloud;

      // A broken central dust lane and a thinner fork cut across the bright disk.
      const split = noise(x, v + 125, 32);
      const lane = offset + fine * 10;
      const dust = Math.exp(-((lane / 8) ** 2)) * Math.min(1, 0.88 + split * 0.72);
      const fork = Math.exp(-(((lane - 14 - split * 12) / 4) ** 2));
      const core = Math.exp(-((offset / 31) ** 2)) * (1 - dust) * (1 - 0.72 * fork);
      const halo = Math.exp(-((offset / 54) ** 2));
      const gas = bulge * Math.max(0, 0.95 + cloud) * (0.38 + 1.24 * rng());
      const bright = (36 * core + 6 * halo) * gas;
      const violet = noise(x, y + 342, 64);
      const i = (y * W + x) * 4;
      data[i] = Math.round(bright * (0.57 + 0.22 * violet));
      data[i+1] = Math.round(bright * (0.59 - 0.11 * violet));
      data[i+2] = Math.round(bright);
    }
  }
}

// Linear additive radiance. u = atan(z,x)/(2π)+0.5, v = asin(y)/π+0.5.
export function createStarfield() {
  const data = new Uint8Array(W * H * 4);
  for (let i = 3; i < data.length; i += 4) data[i] = 255;
  galaxy(data, mulberry32(7901));
  const texture = new THREE.DataTexture(data, W, H);
  texture.wrapS = THREE.RepeatWrapping;
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}
