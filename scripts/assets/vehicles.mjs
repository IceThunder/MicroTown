// Offline converter: CC0 vehicle models -> src/assets/vehicles/ (vehicles.glb, <name>.webp, <name>_n.webp, far.webp). See src/assets/CREDITS.md.
// Not part of the build. Needs (outside the repo): @gltf-transform/core, @gltf-transform/extensions, meshoptimizer, sharp.
// Usage: node vehicles.mjs <dir with the source .glb files> <outDir>
// Three levels per model, all in metres, y0 = road, +Z = forward, centred:
//   _hi  the full source mesh (~20k triangles), original UVs + 1024 px colour and normal maps
//   _mid / _far  few triangles, UVs projected from 5 sides (left, right, top, front, back) into one atlas shared by every model
// Colour textures carry the paint mask in alpha: 255 = keep the colour, 128 = paint, where rgb is the shading to multiply the instance colour with.
import v8 from 'node:v8';
import { fork } from 'node:child_process';
import fs from 'node:fs'; import path from 'node:path';
import { createRequire } from 'node:module';
const req = createRequire(path.join(process.cwd(), 'x.js'));
const { Document, NodeIO } = req('@gltf-transform/core');
const { KHRMeshQuantization } = req('@gltf-transform/extensions');
const { MeshoptSimplifier: M } = await import(path.join(process.cwd(), 'node_modules/meshoptimizer/index.js'));
const sharp = req('sharp'); await M.ready;
const [SRC, OUT] = process.argv.slice(2);
const TEX = 2048, TEX_OUT = 1024, CELL_W = 1024, CELL_H = 512, FAR_COLS = 4;

// ---- per model: size in metres, wheels in source units (z, radius; used for the paint mask and to keep wheels round), triangle targets
// paint(c): c = {r,g,b 0..1, l, sat, x, y, z in source units, h 0..1 of the height, n normal, wheel, lamp(side)} -> [mask 0..1, r, g, b]
const grey = (l) => [1, l, l, l];
const inside = (P, u, v) => { let r = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const [a, b] = P[i], [c, d] = P[j]; if ((b > v) !== (d > v) && u < (c - a) * (v - b) / (d - b) + a) r = !r; } return r; };
/**
 * Paint rule for private cars whose source has a light grey body. Outlines are traced on orthographic views, in source units:
 * side (z, y), wind (z, |x|) and rear (z, |x|) from above, back (|x|, y) = windows; lamp (|x|, y) = head lamp, copied from the better side; grille (|x|, y), roof (z, |x|) = unpainted parts, tail(c, |x|) = extra tail lamp area.
 * front (|x|, y) = windscreen seen from the front, for upright ones. The windows need outlines because the source has bright reflections baked into them.
 */
const carPaint = ({ body, ramp = 0.26, side, wind = [], rear = [], front, back, lamp, lampSide = 1, grille, tail = () => false, roof, sideMax = 0.37, tint = true }) => (c) => {
  const ax = Math.abs(c.x), n = c.n;
  if (c.wheel || c.h < 0.1) return [0, c.r, c.g, c.b];
  const red = c.r - c.g > 0.08;
  if (tail(c, ax) || (red && c.z < -0.6)) return [0, 0.62 + 0.25 * c.r, 0.05, 0.06];
  if ((Math.abs(n[0]) > 0.4 && ax < sideMax && inside(side, c.z, c.y)) || (n[1] > 0.1 && (inside(wind, c.z, ax) || inside(rear, c.z, ax))) || (n[2] > 0.15 && front && c.z > 0.3 && inside(front, ax, c.y)) || (n[2] < -0.15 && back && c.z < -0.5 && inside(back, ax, c.y)) || (tint && c.h > 0.6 && c.r - c.b > 0.015 && c.r - c.g < 0.02)) return [0, 0.05 + c.r * 0.05, 0.055 + c.g * 0.055, 0.065 + c.b * 0.06];
  if (roof && n[1] > 0.6 && c.h > 0.85 && inside(roof, c.z, ax)) return [0, 0.045, 0.05, 0.06];
  if (c.z > 0.55 && lamp && inside(lamp, ax, c.y)) { const q = c.lamp(lampSide); return [0, ...q]; }
  if (c.z > 0.7 && grille && inside(grille, ax, c.y)) return [0, c.r * 0.6, c.g * 0.6, c.b * 0.62];
  const l = n[1] > 0.6 && c.h > 0.85 ? body : c.l, m = Math.min(1, Math.max(0, (l - ramp) / 0.14)); return m > 0 ? [m, ...grey(Math.min(1, l / body)).slice(1)] : [0, c.r, c.g, c.b];
};
const DARK = [0, 0.035, 0.04, 0.045], step = (a, b, v) => Math.min(1, Math.max(0, (v - a) / (b - a)));
const glass = (c) => [0, 0.05 + c.r * 0.05, 0.055 + c.g * 0.055, 0.065 + c.b * 0.06];
// The delivery rider without the box, in everyday clothes: the scooter is the paint, jacket and helmet have fixed colours.
const commuter = (jacket, helmet) => ({
  file: 'delivery-rider-on-scooter.glb', L: 1.89, wheels: [], tris: [20000, 2400, 250], cut: ([, y, z]) => z < -0.395 && y > -0.062,
  paint(c) {
    const m = Math.min(1, Math.max(0, (c.r - Math.max(c.g, c.b) - 0.12) / 0.2)), l = Math.min(1, c.r / 0.95); if (m === 0) return [0, c.r, c.g, c.b];
    if (c.z < 0.3 && c.y > 0.02) { const k = c.y > 0.56 ? helmet : jacket; return [0, ...[c.r, c.g, c.b].map((v, i) => v * (1 - m) + k[i] * l * m)]; }
    return [m, ...grey(l).slice(1)];
  },
});
const MODELS = {
  sedan: {
    file: 'silver-sedan-car.glb', L: 4.7, wheels: [[0.597, 0.15], [-0.54, 0.15]], tris: [20000, 2400, 230],
    paint: carPaint({
      body: 0.8, lampSide: -1,
      side: [[0.25, 0.15], [0.15, 0.25], [0.0625, 0.275], [-0.325, 0.27], [-0.475, 0.23], [-0.525, 0.18], [-0.495, 0.12], [-0.1, 0.11], [0.24, 0.105]],
      wind: [[0.165, -0.1], [0.165, 0], [0.145, 0.24], [0.385, 0.297], [0.45, 0.2], [0.48, 0], [0.48, -0.1]], rear: [[-0.46, -0.1], [-0.46, 0], [-0.465, 0.235], [-0.705, 0.24], [-0.74, 0.15], [-0.745, -0.1]],
      lamp: [[0.352, 0.008], [0.289, 0.012], [0.193, -0.016], [0.168, -0.04], [0.248, -0.052], [0.335, -0.035]],
      grille: [[0.012, 0.002], [0.145, 0.002], [0.162, -0.02], [0.14, -0.076], [0.022, -0.076]],
    }),
  },
  suv: {
    file: 'silver-crossover-suv.glb', L: 4.89, wheels: [[0.57, 0.155], [-0.565, 0.155]], tris: [20000, 2400, 250],
    paint: carPaint({
      body: 0.8, ramp: 0.34,
      side: [[0.275, 0.135], [0.22, 0.205], [0.1375, 0.275], [0.0625, 0.3], [-0.35, 0.3], [-0.5, 0.275], [-0.6375, 0.1875], [-0.6, 0.17], [-0.4, 0.1475], [-0.1, 0.1275], [0.1875, 0.12]],
      wind: [[0.165, -0.1], [0.165, 0], [0.155, 0.24], [0.445, 0.3], [0.49, 0.2], [0.505, -0.1]], rear: [[-0.77, -0.1], [-0.77, 0], [-0.74, 0.26], [-0.87, 0.27], [-0.885, -0.1]],
      back: [[-0.1, 0.283], [0.236, 0.283], [0.288, 0.18], [0.26, 0.165], [-0.1, 0.165]], roof: [[0.04, -0.1], [0.04, 0.2], [-0.6, 0.2], [-0.6, -0.1]],
      lamp: [[0.179, 0.0275], [0.275, 0.047], [0.352, 0.055], [0.344, 0.008], [0.275, -0.019], [0.206, -0.0055]],
      grille: [[-0.1, 0.032], [0.15, 0.032], [0.186, 0], [0.155, -0.066], [-0.1, -0.066]],
    }),
  },
  suvEv: {
    file: 'silver-electric-suv.glb', L: 4.89, wheels: [[0.595, 0.155], [-0.6, 0.155]], tris: [20000, 2400, 250],
    paint: carPaint({
      body: 0.72,
      side: [[0.3875, 0.12], [0.25, 0.225], [0.1125, 0.295], [-0.075, 0.3075], [-0.4, 0.3], [-0.5125, 0.2625], [-0.6, 0.1875], [-0.525, 0.1625], [-0.1, 0.13]],
      wind: [[0.18, -0.1], [0.18, 0], [0.17, 0.25], [0.4375, 0.3175], [0.49, 0.2], [0.5175, -0.1]], rear: [[-0.73, -0.1], [-0.73, 0], [-0.715, 0.235], [-0.7, 0.27], [-0.865, 0.24], [-0.875, -0.1]],
      back: [[-0.1, 0.27], [0.24, 0.27], [0.28, 0.17], [0.25, 0.158], [-0.1, 0.158]],
      lamp: [[-0.1, 0.03], [0.345, 0.032], [0.345, 0.004], [-0.1, 0]],
      tail: (c, ax) => c.z < -0.8 && Math.abs(c.y - 0.102) < 0.011 && ax < 0.36,                                        // full-width light bar
    }),
  },
  kei: {
    file: 'white-electric-hatchback.glb', L: 3.4, wheels: [[0.57, 0.165], [-0.66, 0.165]], tris: [20000, 2400, 230],
    paint: carPaint({
      body: 0.88, ramp: 0.34,
      side: [[0.43, 0.1075], [0.2875, 0.225], [0.15, 0.32], [0, 0.355], [-0.4, 0.35], [-0.5, 0.3], [-0.6, 0.17], [-0.125, 0.1375], [0.1875, 0.11]],
      wind: [[0.158, -0.1], [0.158, 0.27], [0.5, 0.345], [0.59, 0.2], [0.62, -0.1]], rear: [[-0.745, -0.1], [-0.745, 0], [-0.735, 0.2], [-0.69, 0.28], [-0.8, 0.305], [-0.84, 0.2], [-0.845, -0.1]],
      back: [[-0.1, 0.311], [0.283, 0.311], [0.315, 0.18], [0.3, 0.165], [-0.1, 0.165]],
      lamp: [[0.371, 0.036], [0.302, 0.033], [0.2, 0], [0.234, -0.0275], [0.33, -0.022]],
      tail: (c, ax) => c.z < -0.7 && ax > 0.24 && c.y > 0.015 && c.y < 0.145 && c.l < 0.76,
    }),
  },
  bus: {
    file: 'electric-city-bus.glb', L: 10.5, W: 2.55, body: 0.577, wheels: [[0.456, 0.15], [-0.45, 0.15]], cap: 0.80, tris: [20000, 2400, 260],
    paint: (c) => [0, c.r, c.g, c.b],                                                                                      // city livery stays as it is
  },
  courier: {
    file: 'delivery-rider-on-scooter.glb', L: 1.9, wheels: [], tris: [20000, 2400, 260],
    paint(c) { const m = Math.min(1, Math.max(0, (c.r - Math.max(c.g, c.b) - 0.12) / 0.2)); return m > 0 ? [m, ...grey(Math.min(1, c.r / 0.95)).slice(1)] : [0, c.r, c.g, c.b]; },
  },
  mpv: {
    file: 'electric-minivan.glb', L: 4.9, wheels: [[0.64, 0.158], [-0.638, 0.158]], tris: [20000, 2400, 230],
    paint: carPaint({
      body: 0.9, ramp: 0.36, sideMax: 0.415,
      side: [[0.707, 0.092], [0.617, 0.181], [0.452, 0.309], [0.35, 0.342], [-0.76, 0.342], [-0.85, 0.33], [-0.845, 0.096]],
      front: [[-0.1, 0.345], [0.306, 0.345], [0.337, 0.09], [-0.1, 0.09]], back: [[-0.1, 0.35], [0.285, 0.35], [0.32, 0.09], [-0.1, 0.09]],
      wind: [[0.3, -0.1], [0.3, 0.3], [0.7, 0.34], [0.78, -0.1]], lamp: [[-0.1, 0.012], [0.372, 0.014], [0.372, -0.032], [-0.1, -0.026]],
    }),
  },
  cargoVan: {
    file: 'compact-cargo-van.glb', L: 4.9, wheels: [[0.587, 0.16], [-0.635, 0.16]], tris: [20000, 2400, 240],
    paint: carPaint({
      body: 0.93, ramp: 0.42, sideMax: 0.42, tint: false,      // tint: warm grey = glass; here it is only shading on the panels
      side: [[0.273, 0.112], [0.26, 0.232], [0.12, 0.372], [-0.122, 0.403], [-0.14, 0.117]],
      front: [[-0.1, 0.41], [0.32, 0.41], [0.362, 0.125], [-0.1, 0.125]], wind: [[0.13, -0.1], [0.13, 0.32], [0.6, 0.37], [0.62, -0.1]],
      lamp: [[0.225, 0.045], [0.36, 0.05], [0.385, -0.06], [0.31, -0.08], [0.25, -0.05]],
    }),
  },
  parcel: {      // courier company van: the coloured lower half is the paint, the white upper half stays
    file: 'electric-delivery-van.glb', L: 5.39, W: 2.1, body: 0.86, cap: 0.80, wheels: [[0.633, 0.15], [-0.607, 0.15]], tris: [20000, 2400, 240],
    paint(c) { if (c.wheel) return [0, c.r, c.g, c.b]; const m = step(0.14, 0.34, c.sat) * (c.b > c.r + 0.06 && c.l > 0.2 ? 1 : 0); return m > 0 ? [m, ...grey(Math.min(1, c.l / 0.6)).slice(1)] : [0, c.r, c.g, c.b]; },
  },
  boxTruck: {    // painted cab, white box; the source has no head lamps
    file: 'white-box-truck.glb', turn: true, L: 7, W: 2.35, body: 0.70, cap: 0.36, wheels: [[0.6225, 0.133], [-0.4475, 0.133]], tris: [20000, 2400, 220],
    paint(c) {
      const ax = Math.abs(c.x), n = c.n;
      if (c.wheel || c.z < 0.355) return [0, c.r, c.g, c.b];
      if (Math.abs(n[0]) > 0.4 && ax < 0.36 && (inside([[0.415, 0.172], [0.56, 0.172], [0.56, 0.012], [0.415, 0.012]], c.z, c.y) || inside([[0.62, 0.172], [0.76, 0.172], [0.8, 0], [0.62, -0.005]], c.z, c.y))) return glass(c);
      if (n[2] > 0.1 && c.z > 0.5 && inside([[-0.1, 0.178], [0.226, 0.178], [0.254, 0.012], [-0.1, 0.012]], ax, c.y)) return glass(c);
      if (n[2] > 0.3 && c.z > 0.8 && inside([[0.17, -0.165], [0.29, -0.16], [0.29, -0.23], [0.17, -0.235]], ax, c.y)) return inside([[0.18, -0.173], [0.28, -0.169], [0.28, -0.221], [0.18, -0.226]], ax, c.y) ? [0, 0.93, 0.94, 0.95] : DARK;
      if (n[2] > 0.3 && c.z > 0.8 && inside([[-0.1, -0.13], [0.15, -0.13], [0.15, -0.22], [-0.1, -0.22]], ax, c.y)) return DARK;
      const m = step(0.36, 0.5, c.l) * (c.sat < 0.2 ? 1 : 0); return m > 0 ? [m, ...grey(Math.min(1, c.l / 0.95)).slice(1)] : [0, c.r, c.g, c.b];
    },
  },
  drinkTruck: {  // the red body is the paint; the crates on the shelves keep their colours
    file: 'beverage-delivery-truck.glb', L: 7, wheels: [[0.574, 0.135], [-0.556, 0.135]], tris: [20000, 2400, 240],
    paint(c) {
      if (c.wheel || (c.y < -0.022 && c.y > -0.18 && [[0.33, 0], [-0.11, -0.39], [-0.475, -0.76]].some(([a, b]) => c.z < a && c.z > b))) return [0, c.r, c.g, c.b];
      const m = step(0.12, 0.3, c.r - Math.max(c.g, c.b)) * (c.g < c.b + 0.12 ? 1 : 0); return m > 0 ? [m, ...grey(Math.min(1, c.r / 0.8)).slice(1)] : [0, c.r, c.g, c.b];
    },
  },
  miniTruck: {   // painted cab, blue bed
    file: 'mini-cargo-truck.glb', L: 5.04, wheels: [[0.5025, 0.158], [-0.515, 0.158]], tris: [20000, 2400, 250],
    paint(c) {
      const ax = Math.abs(c.x); if (c.wheel || c.z < 0.2) return [0, c.r, c.g, c.b];
      if (c.n[2] > 0.2 && c.z > 0.7 && Math.hypot(ax - 0.267, c.y + 0.079) < 0.047) return [0, 0.6 + 0.35 * c.r, 0.6 + 0.35 * c.g, 0.6 + 0.35 * c.b];
      const m = step(0.4, 0.55, c.l) * (c.sat < 0.18 ? 1 : 0); return m > 0 ? [m, ...grey(Math.min(1, c.l / 0.92)).slice(1)] : [0, c.r, c.g, c.b];
    },
  },
  semi: {        // cab-over tractor + container trailer from two sources; the container is the paint
    L: 12.25, wheels: [], tris: [40000, 3000, 300], parts: [
      { file: 'electric-semi-truck.glb', keep: () => true, map: (m) => { const s = 2.45 / m.span([-0.2, 0.2], 0); return ([x, y, z]) => [x * s, (y - m.lo[1]) * s, 6.125 + (z - m.hi[2]) * s]; } },
      { file: 'container-truck.glb', keep: ([, y, z]) => z < 0.232 && !(y < -0.17 && z > -0.03), map: (m) => {
        const s = 2.45 / 0.54, z0 = 0.232, z1 = m.lo[2], a = -0.65, b = -0.85, front = 3.05, end = -6.125, k = ((front - end) - (a - b) * s) / ((z0 - z1) - (a - b));   // round wheels, the rest stretched
        const Z = (z) => front - (z > a ? (z0 - z) * k : z > b ? (z0 - a) * k + (a - z) * s : (z0 - a) * k + (a - b) * s + (b - z) * k);
        return ([x, y, z]) => [x * s, (y - m.lo[1]) * s, Z(z)];
      } },
    ],
    paint(c) {
      const ax = Math.abs(c.x), n = c.n;
      if (c.part === 1) { const m = c.y > -0.125 && c.z < 0.232 ? step(0.12, 0.3, c.b - c.r) : 0; return m > 0 ? [m, ...grey(Math.min(1, c.l / 0.42)).slice(1)] : [0, c.r, c.g, c.b]; }
      if (Math.abs(n[0]) > 0.4 && inside([[0.775, 0.275], [0.5375, 0.27], [0.4625, 0.13], [0.805, 0.0275]], c.z, c.y)) return glass(c);
      if (n[2] > 0.1 && c.z > 0.5 && inside([[-0.1, 0.275], [0.309, 0.275], [0.3, -0.005], [-0.1, -0.005]], ax, c.y)) return glass(c);
      const q = c.l > 0.5 ? 1.12 : 1; return [0, Math.min(1, c.r * q), Math.min(1, c.g * q), Math.min(1, c.b * q)];
    },
  },
  ebike: commuter([0.16, 0.22, 0.34], [0.86, 0.87, 0.88]),
  ebikeB: commuter([0.72, 0.62, 0.5], [0.93, 0.72, 0.16]),
  cityBike: {    // the mint frame is the paint
    file: 'woman-riding-a-bicycle.glb', L: 1.71, wheels: [], tris: [20000, 2400, 240],
    paint(c) { const m = c.y < 0.02 || c.z < 0.3 ? step(0.05, 0.13, Math.min(c.g - c.r, c.g - c.b + 0.05)) : 0; return m > 0 ? [m, ...grey(Math.min(1, c.g / 0.87)).slice(1)] : [0, c.r, c.g, c.b]; },
  },
  roadBike: {    // the jersey is the paint
    file: 'cyclist-riding-road-bike.glb', L: 1.71, wheels: [], tris: [20000, 2400, 240],
    paint(c) { const m = step(0.35, 0.55, c.r - Math.max(c.g, c.b)); return m > 0 ? [m, ...grey(Math.min(1, c.r / 0.95)).slice(1)] : [0, c.r, c.g, c.b]; },
  },
  trike: {       // cargo tricycle + a rider taken from another source; tank and mudguard are the paint
    L: 2.6, wheels: [], tris: [30000, 2800, 260], parts: [
      { file: 'cargo-motor-tricycle.glb', keep: () => true, map: (m) => { const s = 2.6 / (m.hi[2] - m.lo[2]), zc = (m.hi[2] + m.lo[2]) / 2; return ([x, y, z]) => [x * s * 0.88, (y - m.lo[1]) * s * 0.92, (z - zc) * s]; } },
      { file: 'motorcycle-taxi-with-rider.glb', keep: ([x, y, z]) => (y > 0.0 && z < 0.12 && z > -0.36) || (y > 0.2 && z >= 0.12 && z < 0.42 && Math.abs(x) > 0.1) || (y <= 0.0 && Math.abs(x) > 0.165 && z > -0.33 && z < 0.16), map: () => {
        const a = -0.2, ca = Math.cos(a), sa = Math.sin(a);       // lean back about the hip, shorter below it
        return ([x, y, z]) => { const v = y < 0 ? y * 0.72 : y, w = z + 0.13; return [x * 0.95, 0.8 + (v * ca - w * sa) * 0.95, -0.1 + (v * sa + w * ca) * 0.95]; };
      } },
    ],
    paint(c) { const m = c.part === 0 ? step(0.12, 0.25, c.b - c.r) : 0; return m > 0 ? [m, ...grey(Math.min(1, c.b / 0.75)).slice(1)] : [0, c.r, c.g, c.b]; },
  },
  garbage: {     // green body = paint, white cab; head lamps added
    file: 'green-garbage-truck.glb', turn: true, L: 7.35, W: 2.6, body: 0.72, cap: 0.4, wheels: [[0.604, 0.16], [-0.126, 0.16], [-0.462, 0.16]], tris: [20000, 2400, 250],
    paint(c) {
      const ax = Math.abs(c.x), n = c.n; if (c.wheel) return [0, c.r, c.g, c.b];
      if (n[2] > 0.1 && c.z > 0.6 && inside([[-0.1, 0.345], [0.285, 0.345], [0.305, 0.045], [-0.1, 0.045]], ax, c.y)) return glass(c);
      if (n[2] > 0.3 && c.z > 0.8 && inside([[0.19, -0.185], [0.3, -0.185], [0.3, -0.25], [0.19, -0.25]], ax, c.y)) return [0, 0.93, 0.94, 0.95];
      const m = c.z < 0.42 ? step(0.05, 0.14, c.g - Math.max(c.r, c.b)) : 0; return m > 0 ? [m, ...grey(Math.min(1, c.g / 0.5)).slice(1)] : [0, c.r, c.g, c.b];
    },
  },
  sweeper: {     // white cab, painted hopper
    file: 'street-sweeper-truck.glb', L: 5.95, W: 2.1, body: 0.856, cap: 0.62, wheels: [[0.283, 0.16], [-0.494, 0.16]], tris: [20000, 2400, 250],
    paint(c) { const m = !c.wheel && c.z < -0.005 && c.y > -0.46 ? step(0.45, 0.6, c.l) * (c.sat < 0.18 ? 1 : 0) : 0; return m > 0 ? [m, ...grey(Math.min(1, c.l / 0.93)).slice(1)] : [0, c.r, c.g, c.b]; },
  },
  police: {      // the source is black and white: the black becomes navy blue; badge removed
    file: 'japanese-style-police-car.glb', L: 4.8, wheels: [[0.585, 0.147], [-0.517, 0.147]], tris: [20000, 2400, 240],
    paint(c) {
      const ax = Math.abs(c.x), n = c.n; if (c.wheel || c.h < 0.1) return [0, c.r, c.g, c.b];
      if (c.z > 0.8 && ax < 0.05 && c.r - c.b > 0.06) return [0, 0.45, 0.46, 0.47];
      if (c.z < -0.62 && c.y > -0.06 && c.y < 0.03 && ax > 0.2 && c.r - c.g > 0.05) return [0, 0.66, 0.05, 0.06];
      const bonnet = n[1] > 0.3 && c.z > 0.42 && c.y > -0.03, low = c.y < -0.028 && c.y > -0.26 && !(c.z > 0.68 && c.y > -0.095);
      if ((bonnet || low) && c.sat < 0.25 && c.l > 0.045 && c.l < (c.z < -0.55 || bonnet ? 0.8 : 0.5)) { const k = 0.75 + 0.6 * Math.min(0.45, c.l); return [0, 0.05 * k, 0.12 * k, 0.40 * k]; }
      return [0, c.r, c.g, c.b];
    },
  },
  ambulance: {   // head lamps added, the red haze on the bonnet removed
    file: 'white-ambulance.glb', L: 5.2, wheels: [[0.63, 0.16], [-0.52, 0.16]], tris: [20000, 2400, 240],
    paint(c) {
      const ax = Math.abs(c.x), d = c.r - Math.max(c.g, c.b); if (c.wheel) return [0, c.r, c.g, c.b];
      if (c.n[2] > 0.3 && c.z > 0.7 && inside([[0.27, -0.075], [0.385, -0.075], [0.385, -0.175], [0.27, -0.175]], ax, c.y)) return inside([[0.285, -0.088], [0.372, -0.088], [0.372, -0.162], [0.285, -0.162]], ax, c.y) ? [0, 0.93, 0.94, 0.95] : DARK;
      if (d > 0.05 && c.z > 0.55 && (c.n[1] > 0.45 || c.n[2] > 0.45)) return [0, 0.9, 0.91, 0.92];
      return d > 0.3 ? [0, 0.78, 0.08, 0.09] : [0, c.r, c.g, c.b];
    },
  },
  fireEngine: {  // ladder truck; the red is faded on the roof and the back of the source
    file: 'red-fire-truck.glb', L: 8.6, wheels: [[0.496, 0.132], [-0.467, 0.132]], tris: [20000, 2800, 300],
    paint(c) {
      const ax = Math.abs(c.x), n = c.n, d = c.r - Math.max(c.g, c.b); if (c.wheel) return [0, c.r, c.g, c.b];
      if (n[2] > 0.1 && c.z > 0.7 && inside([[0.012, 0.165], [0.27, 0.165], [0.28, 0.022], [0.012, 0.022]], ax, c.y)) return glass(c);
      if (c.z > 0.8 && ax < 0.05 && c.y > -0.05 && c.b - c.r > 0.04) return [0, 0.5, 0.51, 0.52];
      const m = step(0.05, 0.16, d), k = 0.7 + 0.5 * c.r * (1 - 0.5 * Math.min(c.g, c.b)); return [0, c.r * (1 - m) + 0.62 * k * m, c.g * (1 - m) + 0.04 * k * m, c.b * (1 - m) + 0.05 * k * m];
    },
  },
  coach: {       // white body = paint; rear window, head and tail lamps added
    file: 'coach-tour-bus.glb', L: 11.5, wheels: [[0.5145, 0.098], [-0.444, 0.098]], tris: [20000, 2400, 240],
    paint(c) {
      const ax = Math.abs(c.x), n = c.n; if (c.wheel) return [0, c.r, c.g, c.b];
      if (n[2] < -0.3 && c.z < -0.8) { if (ax < 0.165 && c.y > 0.07 && c.y < 0.25) return DARK; if (ax > 0.165 && ax < 0.2 && c.y > -0.17 && c.y < -0.08) return [0, 0.66, 0.05, 0.06]; }
      if (n[2] > 0.3 && c.z > 0.8 && ax > 0.115 && ax < 0.19 && c.y > -0.225 && c.y < -0.19) return [0, 0.93, 0.94, 0.95];
      const m = step(0.4, 0.6, c.l) * (c.sat < 0.2 ? 1 : 0); return m > 0 ? [m, ...grey(Math.min(1, c.l / 0.9)).slice(1)] : [0, c.r, c.g, c.b];
    },
  },
  forklift: {    // orange = paint
    file: 'forklift.glb', L: 3.4, wheels: [], tris: [20000, 2400, 260],
    paint(c) { const m = step(0.15, 0.3, c.r - c.b); return m > 0 ? [m, ...grey(Math.min(1, c.r / 0.88)).slice(1)] : [0, c.r, c.g, c.b]; },
  },
  // two-wheelers without a rider, for racks and sheds
  scooterP: {
    file: 'modern-commuter-scooter.glb', L: 1.85, wheels: [[0.66, 0.29], [-0.6, 0.29]], tris: [12000, 1300, 220],
    paint(c) {      // grey body = paint; the blue badge on the front shield is painted over
      if (c.b > c.r + 0.12 && c.z > 0.3) return [1, ...grey(0.85).slice(1)];
      const m = c.wheel ? 0 : step(0.16, 0.28, c.l) * (1 - step(0.2, 0.32, c.sat)) * (c.h < 0.84 ? 1 : 0); return m > 0 ? [m, ...grey(Math.min(1, c.l / 0.5)).slice(1)] : [0, c.r, c.g, c.b];
    },
  },
  bikeP: {        // black frame -> paint, tyres, saddle and basket stay
    file: 'city-commuter-bicycle.glb', turn: true, L: 1.76, wheels: [[0.56, 0.39], [-0.56, 0.39]], tris: [12000, 1400, 260],
    paint(c) { const m = c.wheel || c.h > 0.8 || c.sat > 0.35 ? 0 : 1 - step(0.2, 0.32, c.l); return m > 0 ? [m, ...grey(Math.min(1, 0.55 + c.l * 1.6)).slice(1)] : [0, c.r, c.g, c.b]; },
  },
  ebikeP: {
    file: 'electric-bike.glb', L: 1.8, wheels: [[0.56, 0.39], [-0.56, 0.39]], tris: [12000, 1400, 260],
    paint(c) { const m = c.wheel || c.sat > 0.3 ? 0 : step(0.24, 0.36, c.l); return m > 0 ? [m, ...grey(Math.min(1, c.l / 0.62)).slice(1)] : [0, c.r, c.g, c.b]; },
  },
};

async function read(file) {
  const b = fs.readFileSync(file), n = b.readUInt32LE(12), j = JSON.parse(b.subarray(20, 20 + n)), bin = b.subarray(28 + n);
  const acc = (i) => { const a = j.accessors[i], v = j.bufferViews[a.bufferView], o = (v.byteOffset || 0) + (a.byteOffset || 0), c = { SCALAR: 1, VEC2: 2, VEC3: 3 }[a.type] * a.count, T = { 5126: Float32Array, 5125: Uint32Array, 5123: Uint16Array }[a.componentType]; return new T(bin.buffer.slice(bin.byteOffset + o, bin.byteOffset + o + c * T.BYTES_PER_ELEMENT)); };
  const p = j.meshes[0].primitives[0], m = j.materials[0];
  const img = (t) => { const v = j.bufferViews[j.images[j.textures[t.index].source].bufferView]; return Buffer.from(bin.subarray(v.byteOffset || 0, (v.byteOffset || 0) + v.byteLength)); };
  return { pos: acc(p.attributes.POSITION), nor: acc(p.attributes.NORMAL), uv: acc(p.attributes.TEXCOORD_0), idx: new Uint32Array(acc(p.indices)), color: img(m.pbrMetallicRoughness.baseColorTexture), normal: img(m.normalTexture) };
}
/** one source file, or several put together (K.parts): textures side by side, positions already in metres */
async function load(K) {
  if (!K.parts) {
    const m = await read(path.join(SRC, K.file));
    if (K.cut) { const P = m.pos, o = []; for (let t = 0; t < m.idx.length; t += 3) { const c = [0, 1, 2].map(a => (P[m.idx[t] * 3 + a] + P[m.idx[t + 1] * 3 + a] + P[m.idx[t + 2] * 3 + a]) / 3); if (!K.cut(c)) o.push(m.idx[t], m.idx[t + 1], m.idx[t + 2]); } m.idx = Uint32Array.from(o); }   // drop a part of the source
    if (K.turn) for (const a of [m.pos, m.nor]) for (let i = 0; i < a.length; i += 3) { a[i] = -a[i]; a[i + 2] = -a[i + 2]; }      // source faces backwards
    return m;
  }
  const o = { pos: [], src: [], nor: [], uv: [], idx: [], part: [] }, N = K.parts.length, w = TEX / N, img = { color: [], normal: [] };
  for (const [k, q] of K.parts.entries()) {
    const m = await read(path.join(SRC, q.file)), P = m.pos, base = o.pos.length / 3; m.lo = [9, 9, 9]; m.hi = [-9, -9, -9];
    for (let i = 0; i < P.length; i++) { m.lo[i % 3] = Math.min(m.lo[i % 3], P[i]); m.hi[i % 3] = Math.max(m.hi[i % 3], P[i]); }
    m.span = ([a, b], axis) => { let l = 9, h = -9; for (let i = 0; i < P.length; i += 3) if (P[i + 1] > a && P[i + 1] < b) { l = Math.min(l, P[i + axis]); h = Math.max(h, P[i + axis]); } return h - l; };
    const f = q.map(m);
    for (let i = 0; i < P.length; i += 3) { const p = [P[i], P[i + 1], P[i + 2]]; o.pos.push(...f(p)); o.src.push(...p); o.nor.push(m.nor[i], m.nor[i + 1], m.nor[i + 2]); o.uv.push((k + Math.min(1, Math.max(0, m.uv[i / 3 * 2]))) / N, m.uv[i / 3 * 2 + 1]); o.part.push(k); }
    for (let t = 0; t < m.idx.length; t += 3) { const c = [0, 1, 2].map(a => (P[m.idx[t] * 3 + a] + P[m.idx[t + 1] * 3 + a] + P[m.idx[t + 2] * 3 + a]) / 3); if (q.keep(c)) o.idx.push(base + m.idx[t], base + m.idx[t + 1], base + m.idx[t + 2]); }
    for (const c of ['color', 'normal']) img[c].push({ input: await sharp(m[c]).removeAlpha().resize(w, TEX, { fit: 'fill' }).png().toBuffer(), left: k * w, top: 0 });
  }
  for (const c of ['color', 'normal']) o[c] = await sharp({ create: { width: TEX, height: TEX, channels: 3, background: '#888' } }).composite(img[c]).png().toBuffer();
  let H = 0, W = 0; for (const i of o.idx) { H = Math.max(H, o.pos[i * 3 + 1]); W = Math.max(W, Math.abs(o.pos[i * 3]) * 2); }
  return { ...o, pos: Float32Array.from(o.pos), src: Float32Array.from(o.src), nor: Float32Array.from(o.nor), uv: Float32Array.from(o.uv), idx: Uint32Array.from(o.idx), done: true, h: 1, y0: 0, H, W, L: K.L };
}
/** source units -> metres; long bodies are stretched only between / behind the wheels, so wheels stay round */
function fit(m, K) {
  if (m.done) return;
  let mn = [9, 9, 9], mx = [-9, -9, -9]; for (let i = 0; i < m.pos.length; i++) { mn[i % 3] = Math.min(mn[i % 3], m.pos[i]); mx[i % 3] = Math.max(mx[i % 3], m.pos[i]); }
  const s = K.W ? K.W / K.body : K.L / (mx[2] - mn[2]), cx = (mn[0] + mx[0]) / 2;
  let map = (z) => (z - (mn[2] + mx[2]) / 2) * s;
  if (K.W) {
    const keep = [...K.wheels.map(([z, r]) => [z - r, z + r]), [K.cap, mx[2]]].sort((a, b) => a[0] - b[0]);
    const kept = (z) => keep.reduce((t, [a, b]) => t + Math.max(0, Math.min(z, b) - a), 0), len = mx[2] - mn[2], K0 = kept(mx[2]);
    const f = (K.L / s - K0) / (len - K0); map = (z) => (kept(z) + (z - mn[2] - kept(z)) * f) * s - K.L / 2;
    console.log('  stretch', f.toFixed(2));
  }
  m.src = m.pos.slice(); m.h = mx[1] - mn[1]; m.y0 = mn[1];
  for (let i = 0; i < m.pos.length; i += 3) { m.pos[i] = (m.pos[i] - cx) * s; m.pos[i + 1] = (m.pos[i + 1] - mn[1]) * s; m.pos[i + 2] = map(m.pos[i + 2]); }
  m.H = m.h * s; m.W = (mx[0] - mn[0]) * s; m.L = K.L;
}
/** rasterise triangles; P(i) -> [x, y, depth] in pixels, put(pixel, a, b, c, w0, w1, w2) for the nearest surface */
function raster(idx, W, H, P, put, depth = null) {
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t], b = idx[t + 1], c = idx[t + 2], A = P(a), B = P(b), C = P(c), D = (B[0] - A[0]) * (C[1] - A[1]) - (C[0] - A[0]) * (B[1] - A[1]); if (Math.abs(D) < 1e-9) continue;
    const x0 = Math.max(0, Math.floor(Math.min(A[0], B[0], C[0]) - 0.5)), x1 = Math.min(W - 1, Math.ceil(Math.max(A[0], B[0], C[0]))), y0 = Math.max(0, Math.floor(Math.min(A[1], B[1], C[1]) - 0.5)), y1 = Math.min(H - 1, Math.ceil(Math.max(A[1], B[1], C[1])));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const px = x + 0.5, py = y + 0.5, w1 = ((px - A[0]) * (C[1] - A[1]) - (C[0] - A[0]) * (py - A[1])) / D, w2 = ((B[0] - A[0]) * (py - A[1]) - (px - A[0]) * (B[1] - A[1])) / D, w0 = 1 - w1 - w2;
      if (w0 < -1e-4 || w1 < -1e-4 || w2 < -1e-4) continue;
      const k = y * W + x; if (depth) { const d = w0 * A[2] + w1 * B[2] + w2 * C[2]; if (d <= depth[k]) continue; depth[k] = d; }
      put(k, a, b, c, w0, w1, w2);
    }
  }
}
/** grow filled pixels into empty ones (full[k] = 1 is filled) */
function dilate(px, full, W, H, steps) {
  for (let s = 0; s < steps; s++) {
    const add = [];
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const k = y * W + x; if (full[k]) continue; let n = 0; const v = [0, 0, 0, 0];
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = x + dx, Y = y + dy, q = Y * W + X; if (X < 0 || Y < 0 || X >= W || Y >= H || !full[q]) continue; n++; for (let c = 0; c < 4; c++) v[c] += px[q * 4 + c]; }
      if (n) add.push(k, v.map(t => t / n));
    }
    if (!add.length) break;
    for (let i = 0; i < add.length; i += 2) { full[add[i]] = 1; px.set(add[i + 1], add[i] * 4); }
  }
}
async function paintMap(m, K) {
  const raw = await sharp(m.color).removeAlpha().resize(TEX, TEX).raw().toBuffer(), out = new Float32Array(TEX * TEX * 4), full = new Uint8Array(TEX * TEX), S = m.src;
  // source colours seen straight from the front (used to copy a head lamp to the other side)
  const FR = 1400, fr = new Uint32Array(FR * FR), fz = new Float32Array(FR * FR).fill(-1e9), scale = FR / 1.4, front = (x, y) => { const t = fr[Math.min(FR - 1, Math.max(0, (0.7 - y) * scale | 0)) * FR + Math.min(FR - 1, Math.max(0, (x + 0.7) * scale | 0))]; return [raw[t * 3] / 255, raw[t * 3 + 1] / 255, raw[t * 3 + 2] / 255]; };
  raster(m.idx, FR, FR, (i) => [(S[i * 3] + 0.7) * scale, (0.7 - S[i * 3 + 1]) * scale, S[i * 3 + 2]], (k, a, b, c, w0, w1, w2) => {
    const u = m.uv[a * 2] * w0 + m.uv[b * 2] * w1 + m.uv[c * 2] * w2, v = m.uv[a * 2 + 1] * w0 + m.uv[b * 2 + 1] * w1 + m.uv[c * 2 + 1] * w2; fr[k] = Math.min(TEX - 1, v * TEX | 0) * TEX + Math.min(TEX - 1, u * TEX | 0);
  }, fz);
  raster(m.idx, TEX, TEX, (i) => [m.uv[i * 2] * TEX, m.uv[i * 2 + 1] * TEX], (k, a, b, c, w0, w1, w2) => {
    const at = (o) => S[a * 3 + o] * w0 + S[b * 3 + o] * w1 + S[c * 3 + o] * w2, nn = [0, 1, 2].map(o => m.nor[a * 3 + o] * w0 + m.nor[b * 3 + o] * w1 + m.nor[c * 3 + o] * w2), r = raw[k * 3] / 255, g = raw[k * 3 + 1] / 255, bl = raw[k * 3 + 2] / 255, x = at(0), y = at(1), z = at(2), l = r * 0.3 + g * 0.59 + bl * 0.11, mx = Math.max(r, g, bl);
    const wheel = K.wheels.some(([wz, wr]) => Math.hypot(z - wz, y - m.y0 - wr * 0.93) < wr * 0.97);
    const [mask, R, G, B] = K.paint({ r, g, b: bl, l, sat: mx ? (mx - Math.min(r, g, bl)) / mx : 0, x, y, z, h: (y - m.y0) / m.h, wheel, n: nn, part: m.part ? m.part[a] : 0, lamp: (s) => front(Math.abs(x) * s, y) });
    out.set([R * 255, G * 255, B * 255, 255 - 127 * mask], k * 4); full[k] = 1;
  });
  dilate(out, full, TEX, TEX, 10);
  for (let k = 0; k < full.length; k++) if (!full[k]) out.set([raw[k * 3], raw[k * 3 + 1], raw[k * 3 + 2], 255], k * 4);
  return out;
}
/** 5 orthographic views of the full model packed into one atlas cell; returns uvOf(pos, normal) for the light meshes */
function bakeViews(m, tex, cell, atlas, AW, AH) {
  const { L, W, H } = m, pad = 6, d = Math.min((CELL_W - 3 * pad) / Math.max(2 * L, L + 2 * W), (CELL_H - 2 * pad) / (H + Math.max(W, H)));
  const ox = (cell % FAR_COLS) * CELL_W, oy = Math.floor(cell / FAR_COLS) * CELL_H, h1 = Math.ceil(H * d) + pad, l1 = Math.ceil(L * d) + pad, w1 = Math.ceil(W * d) + pad;
  // view: origin, u(p), v(p) in metres from the top left, depth(p), size
  const V = [
    { o: [0, 0], u: (x, y, z) => L / 2 - z, v: (x, y) => H - y, d: (x) => x, w: L, h: H },                 // from +X
    { o: [l1, 0], u: (x, y, z) => z + L / 2, v: (x, y) => H - y, d: (x) => -x, w: L, h: H },               // from -X
    { o: [0, h1], u: (x, y, z) => L / 2 - z, v: (x) => W / 2 - x, d: (x, y) => y, w: L, h: W },            // from above
    { o: [l1, h1], u: (x) => x + W / 2, v: (x, y) => H - y, d: (x, y, z) => z, w: W, h: H },               // from the front
    { o: [l1 + w1, h1], u: (x) => W / 2 - x, v: (x, y) => H - y, d: (x, y, z) => -z, w: W, h: H },         // from behind
  ];
  const SS = 2, P = m.pos;
  for (const q of V) {
    const w = Math.ceil(q.w * d), h = Math.ceil(q.h * d), hw = w * SS, hh = h * SS, buf = new Float32Array(hw * hh * 4), full = new Uint8Array(hw * hh), z = new Float32Array(hw * hh).fill(-1e9);
    raster(m.idx, hw, hh, (i) => { const x = P[i * 3], y = P[i * 3 + 1], zz = P[i * 3 + 2]; return [q.u(x, y, zz) * d * SS, q.v(x, y, zz) * d * SS, q.d(x, y, zz)]; }, (k, a, b, c, w0, w1_, w2) => {
      const u = m.uv[a * 2] * w0 + m.uv[b * 2] * w1_ + m.uv[c * 2] * w2, v = m.uv[a * 2 + 1] * w0 + m.uv[b * 2 + 1] * w1_ + m.uv[c * 2 + 1] * w2;
      const t = (Math.min(TEX - 1, Math.max(0, v * TEX | 0)) * TEX + Math.min(TEX - 1, Math.max(0, u * TEX | 0))) * 4; for (let e = 0; e < 4; e++) buf[k * 4 + e] = tex[t + e]; full[k] = 1;
    }, z);
    dilate(buf, full, hw, hh, 400);
    for (let y = -2; y < h + 2; y++) for (let x = -2; x < w + 2; x++) {
      const X = ox + q.o[0] + x + 2, Y = oy + q.o[1] + y + 2; if (X < ox || Y < oy || X >= ox + CELL_W || Y >= oy + CELL_H) continue;
      const cx = Math.min(w - 1, Math.max(0, x)), cy = Math.min(h - 1, Math.max(0, y)), o = (Y * AW + X) * 4;
      for (let e = 0; e < 4; e++) { let s = 0; for (let j = 0; j < SS; j++) for (let i = 0; i < SS; i++) s += buf[((cy * SS + j) * hw + cx * SS + i) * 4 + e]; atlas[o + e] = s / SS / SS; }
    }
  }
  return (p, n) => {
    const s = [n[0], -n[0], n[1] * 1.05, n[2], -n[2]]; let b = 0; for (let i = 1; i < 5; i++) if (s[i] > s[b]) b = i;
    if (n[1] < -0.75) return { b: 5, uv: () => [(ox + CELL_W - 4) / AW, (oy + CELL_H - 4) / AH] };           // underside: one dark texel (cell corner)
    const q = V[b]; return { b, uv: (x, y, z) => [(ox + q.o[0] + 2 + q.u(x, y, z) * d) / AW, (oy + q.o[1] + 2 + q.v(x, y, z) * d) / AH] };
  };
}
/** weld by position, simplify, smooth normals below 50 degrees, projected UVs -> indexed mesh */
function light(m, target, uvOf) {
  const map = new Map(), pos = [], idx = [];
  for (const i of m.idx) { const p = [m.pos[i * 3], m.pos[i * 3 + 1], m.pos[i * 3 + 2]], k = p.map(v => Math.round(v * 1000)).join(); let j = map.get(k); if (j === undefined) { map.set(k, j = pos.length / 3); pos.push(...p); } idx.push(j); }
  const P = new Float32Array(pos); let I = new Uint32Array(idx), e;
  [I, e] = M.simplify(I, P, 3, target * 3, 1, ['Prune']);
  if (I.length > target * 3.6) { console.log('  sloppy', target, I.length / 3); [I, e] = M.simplifySloppy(new Uint32Array(idx), P, 3, null, target * 3, 1); }
  const F = [], by = new Map(), T = I.length / 3, at = (i) => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]], norm = (v) => { const l = Math.hypot(...v) || 1; return v.map(x => x / l); };
  for (let t = 0; t < T; t++) { const [a, b, c] = [0, 1, 2].map(k => at(I[t * 3 + k])), u = b.map((v, i) => v - a[i]), w = c.map((v, i) => v - a[i]); F.push([u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]); for (let k = 0; k < 3; k++) { const q = I[t * 3 + k]; (by.get(q) || by.set(q, []).get(q)).push(t); } }
  const o = { p: [], n: [], uv: [], i: [] }, seen = new Map();
  for (let t = 0; t < T; t++) {
    const f = norm(F[t]), V = uvOf(null, f);
    for (let k = 0; k < 3; k++) {
      const q = I[t * 3 + k], n = [0, 0, 0]; for (const s of by.get(q)) { const g = norm(F[s]); if (g[0] * f[0] + g[1] * f[1] + g[2] * f[2] > 0.64) for (let a = 0; a < 3; a++) n[a] += F[s][a]; }
      const N = norm(n), key = q + '|' + V.b + '|' + N.map(v => v.toFixed(2)); let j = seen.get(key);
      if (j === undefined) { seen.set(key, j = o.p.length / 3); const p = at(q); o.p.push(...p); o.n.push(...N); o.uv.push(...V.uv(...p)); }
      o.i.push(j);
    }
  }
  o.err = e; return o;
}
function high(m, target) {
  const n = m.pos.length / 3, A = new Float32Array(n * 5); for (let i = 0; i < n; i++) A.set([m.nor[i * 3], m.nor[i * 3 + 1], m.nor[i * 3 + 2], m.uv[i * 2], m.uv[i * 2 + 1]], i * 5);
  const [I, e] = M.simplifyWithAttributes(m.idx, m.pos, 3, A, 5, [0.3, 0.3, 0.3, 1, 1], null, Math.min(target * 3, m.idx.length), 1, []);
  const o = { p: [], n: [], uv: [], i: [], err: e }, seen = new Map();
  for (const q of I) { let j = seen.get(q); if (j === undefined) { seen.set(q, j = o.p.length / 3); o.p.push(...m.pos.subarray(q * 3, q * 3 + 3)); o.n.push(...m.nor.subarray(q * 3, q * 3 + 3)); o.uv.push(...m.uv.subarray(q * 2, q * 2 + 2)); } o.i.push(j); }
  return o;
}
const names = Object.keys(MODELS), AW = CELL_W * FAR_COLS, AH = CELL_H * Math.ceil(names.length / FAR_COLS), atlas = new Float32Array(AW * AH * 4).fill(255);
for (let i = 0; i < atlas.length; i += 4) atlas.set([18, 19, 21], i);
fs.mkdirSync(OUT, { recursive: true });
const doc = new Document(), buf = doc.createBuffer(), scene = doc.createScene(); doc.createExtension(KHRMeshQuantization).setRequired(true);
const png = (px, w, h) => sharp(Buffer.from(Uint8ClampedArray.from(px)), { raw: { width: w, height: h, channels: 4 } });
/** one model: writes its two textures, returns the three meshes and its atlas cell */
async function convert(c) {
  const name = names[c], K = MODELS[name], log = [name], m = await load(K); fit(m, K);
  const tex = await paintMap(m, K), uvOf = bakeViews(m, tex, c, atlas, AW, AH);
  await png(tex, TEX, TEX).resize(TEX_OUT, TEX_OUT).webp({ quality: 84, alphaQuality: 100, exact: true }).toFile(path.join(OUT, name + '.webp'));
  await sharp(m.normal).resize(TEX_OUT, TEX_OUT).webp({ quality: 82 }).toFile(path.join(OUT, name + '_n.webp'));
  const lods = [high(m, K.tris[0]), light(m, K.tris[1], uvOf), light(m, K.tris[2], uvOf)];
  log.push(`  size ${m.L.toFixed(2)} x ${m.W.toFixed(2)} (with mirrors) x ${m.H.toFixed(2)} m`);
  const x0 = (c % FAR_COLS) * CELL_W * 4, y0 = Math.floor(c / FAR_COLS) * CELL_H, cell = new Uint8ClampedArray(CELL_W * CELL_H * 4);
  for (let y = 0; y < CELL_H; y++) cell.set(atlas.subarray((y0 + y) * AW * 4 + x0, (y0 + y) * AW * 4 + x0 + CELL_W * 4), y * CELL_W * 4);
  return { name, log, lods, cell };
}
if (process.env.ONE) { process.send(v8.serialize(await convert(+process.env.ONE)).toString('base64'), () => process.exit(0)); await new Promise(() => {}); }
// one child process per model, a few at a time
const done = [], queue = names.map((_, i) => i);
await Promise.all(Array.from({ length: 5 }, async () => {
  for (let c; (c = queue.shift()) !== undefined;) done[c] = await new Promise((ok, no) => {
    const p = fork(process.argv[1], process.argv.slice(2), { env: { ...process.env, ONE: String(c) } }); let r;
    p.on('message', (d) => { r = v8.deserialize(Buffer.from(d, 'base64')); }).on('exit', () => (r ? ok(r) : no(new Error(names[c] + ' failed'))));
  });
}));
for (const [c, { name, log, lods, cell }] of done.entries()) {
  console.log(log.join('\n'));
  const x0 = (c % FAR_COLS) * CELL_W * 4, y0 = Math.floor(c / FAR_COLS) * CELL_H;
  for (let y = 0; y < CELL_H; y++) atlas.set(cell.subarray(y * CELL_W * 4, (y + 1) * CELL_W * 4), (y0 + y) * AW * 4 + x0);
  lods.forEach((o, l) => {
    const R = 2 ** Math.ceil(Math.log2(Math.max(...o.p.map(Math.abs)))), A = (t, a) => doc.createAccessor().setType(t).setArray(a).setBuffer(buf), q4 = (v) => { const r = new Int16Array(v.length / 3 * 4); for (let i = 0; i < v.length; i++) r[(i / 3 | 0) * 4 + i % 3] = Math.round(v[i] / R * 32767); return r; };
    const p = doc.createPrimitive().setIndices(A('SCALAR', new Uint16Array(o.i))).setAttribute('POSITION', A('VEC3', q4(o.p).filter((_, i) => i % 4 < 3)).setNormalized(true))
      .setAttribute('NORMAL', A('VEC3', Int8Array.from(o.n, v => Math.round(v * 127))).setNormalized(true)).setAttribute('TEXCOORD_0', A('VEC2', Uint16Array.from(o.uv, v => Math.round(Math.min(1, Math.max(0, v)) * 65535))).setNormalized(true));
    const nm = name + ['_hi', '_mid', '_far'][l]; scene.addChild(doc.createNode(nm).setMesh(doc.createMesh(nm).addPrimitive(p)).setScale([R, R, R]));
    console.log(' ', nm, 'tris', o.i.length / 3, 'verts', o.p.length / 3, 'err', (o.err * 100).toFixed(2) + '%');
  });
}
await png(atlas, AW, AH).webp({ quality: 86, alphaQuality: 100, exact: true }).toFile(path.join(OUT, 'far.webp'));
await new NodeIO().registerExtensions([KHRMeshQuantization]).write(path.join(OUT, 'vehicles.glb'), doc);
