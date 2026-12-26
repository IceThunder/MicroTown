import * as THREE from 'three';
import { mulberry32 } from '../core/rng.js';

// Approximate the near-side basins in projected disc coordinates, north up.
const seas = [
  [-0.26, 0.48, 0.30, 0.25], [-0.63, 0.26, 0.23, 0.38],
  [-0.49, 0.06, 0.21, 0.16], [-0.31, -0.22, 0.20, 0.18],
  [-0.56, -0.37, 0.11, 0.11], [0.25, 0.41, 0.19, 0.18],
  [0.45, 0.14, 0.24, 0.18], [0.78, 0.30, 0.11, 0.12],
  [0.66, -0.10, 0.12, 0.17], [0.49, -0.25, 0.09, 0.09],
  [-0.09, 0.79, 0.40, 0.06],
];

export function createMoonMap() {
  const size = 128, random = mulberry32(197207);
  const field = new Float32Array(size * size);
  const grid = Float32Array.from({ length: 128 * 128 }, () => random() - 0.5);
  const sample = (x, y) => grid[(x & 127) + (y & 127) * 128];
  const mix = THREE.MathUtils.lerp;
  function noise(x, y) {
    const i = Math.floor(x), j = Math.floor(y);
    return mix(mix(sample(i, j), sample(i + 1, j), x - i),
      mix(sample(i, j + 1), sample(i + 1, j + 1), x - i), y - j);
  }
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const x = (i + 0.5) * 2 / size - 1, y = (j + 0.5) * 2 / size - 1;
      const grain = noise(32*x, 32*y) + 0.7 * (random() - 0.5);
      const hills = noise(8*x, 8*y) + 0.6 * noise(16*x, 16*y) + 0.35 * grain;
      const u = x + 0.16 * hills, v = y + 0.14 * noise(11*x, 11*y) + 0.05 * grain;
      let basin = 2;
      for (let k = 0; k < seas.length; k++) {
        const sea = seas[k];
        const dx = (u - sea[0]) / sea[2], dy = (v - sea[1]) / sea[3];
        basin = Math.min(basin, dx * dx + dy * dy);
      }
      const highland = THREE.MathUtils.smoothstep(basin, 0.28, 1.65);
      field[j * size + i] = 0.33 + 0.53 * highland + 0.26 * hills + 0.17 * grain;
    }
  }

  // Small impact bowls with bright rims. Limit work to each crater's footprint.
  function crater(x, y, r) {
    for (let j = Math.max(0, Math.floor(y - r)); j <= Math.min(size - 1, y + r); j++) {
      for (let i = Math.max(0, Math.floor(x - r)); i <= Math.min(size - 1, x + r); i++) {
        const d = ((i - x) ** 2 + (j - y) ** 2) / (r * r);
        if (d < 1) field[j * size + i] += d < 0.28 ? -0.23 : 0.31 * (1 - d);
      }
    }
  }
  for (let k = 0; k < 480; k++) crater(random() * size, random() * size, 0.8 + 2.1 * random() ** 4);
  crater(54, 20, 3.7); // Tycho
  crater(42, 74, 3.2); // Copernicus
  const data = Uint8Array.from(field, f => THREE.MathUtils.clamp(f, 0.19, 1) * 255);
  const map = new THREE.DataTexture(data, size, size, THREE.RedFormat);
  map.generateMipmaps = true;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.magFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  return map;
}

export const moonGLSL = `
  uniform sampler2D moonMap;
  vec3 moon(vec3 dir, vec3 background) {
    float r = length(dir - moonDir) / 0.035;
    float aa = max(0.008, 0.55 * fwidth(r));
    float edge = max(0.0, r - 1.0);
    vec3 glow = vec3(0.51, 0.72, 1.0) * (0.105 * exp(-0.75 * edge) + 0.17 * exp(-5.0 * edge));
    if (r > 1.0 + aa) return background + glow;
    vec3 right = normalize(cross(moonDir, vec3(0., 1., 0.)));
    vec2 p = vec2(dot(dir, right), dot(dir, cross(right, moonDir))) / 0.035;
    float rock = texture2D(moonMap, p * 0.5 + 0.5).r;
    float light = 0.83 + 0.17 * sqrt(max(0., 1. - r*r));
    vec3 surface = vec3(1.0, 0.956, 0.84) * (0.06 + 0.76 * rock) * light;
    return mix(surface, background + glow, smoothstep(1.0 - aa, 1.0 + aa, r));
  }
`;
