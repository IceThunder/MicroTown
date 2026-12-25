// Inside of a city bus for the player who rides one (busRide.js): low floor, raised rear, seats, poles, two sliding doors, driver, passengers,
// next-stop display and a strip map of the line. Local frame as the traffic bodies: +z = forward, y up from the road, x sideways; k = side of the kerb (doors).
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { cjkFont, S } from '../core/i18n.js';
import { mulberry32 } from '../core/rng.js';

const HW = 1.19, Z0 = -5.08, Z1 = 5.12, FLOOR = 0.38, REAR = 0.6, CEIL = 2.5, STEP_Z = -1.75;
const DOORS = [[3.55, 4.7], [-1.0, 0.3]];      // z from - to: front (boarding), middle (leaving)
export const BUS_CABIN = { HW, FLOOR, zMin: -4.2, zMax: 3.25, doors: DOORS.map(([a, b]) => (a + b) / 2), front: [0, 2.05, 3.0] };
/** height of the floor under a passenger at z */
export const cabinFloor = (z) => (z < STEP_Z ? REAR : FLOOR);
const WALL = 0xe9ecec, PANEL = 0xcfd6d8, TRIM = 0x3b444c, POLE = 0xf0b51f, SEAT = 0x2f74b5, PRIO = 0xe08a2c, FLOORC = 0x7d868c, DARK = 0x23282d, STEEL = 0xaab2b8;

const paint = (g, hex) => { const c = new THREE.Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); g.deleteAttribute('uv'); return g; };
const box = (x0, x1, y0, y1, z0, z1, hex) => paint(new THREE.BoxGeometry(Math.abs(x1 - x0), y1 - y0, z1 - z0).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), hex);
const rod = (x, y0, y1, z, hex = POLE, r = 0.017) => paint(new THREE.CylinderGeometry(r, r, y1 - y0, 10).translate(x, (y0 + y1) / 2, z), hex);
const rail = (x, y, z0, z1, hex = POLE, r = 0.017) => paint(new THREE.CylinderGeometry(r, r, z1 - z0, 10).rotateX(Math.PI / 2).translate(x, y, (z0 + z1) / 2), hex);

/** seated or standing person, looking to +z */
function person(x, y, z, rnd, stand) {
  const coat = [0x3f5573, 0x8c3b3b, 0x4d6b50, 0xb08a4f, 0x59506e, 0x2f3338, 0xc9c4b8, 0x7393a8][Math.floor(rnd() * 8)], leg = [0x2a3140, 0x4a4f57, 0x5a4a3c, 0x1f2226][Math.floor(rnd() * 4)], hair = [0x1b1817, 0x2c2019, 0x54504c][Math.floor(rnd() * 3)], skin = 0xe9bf9b, h = 0.94 + rnd() * 0.1, g = [];
  const hip = stand ? 0.86 * h : 0.5, cap = (r, l, px, py, pz, hex, rx = 0, rz = 0) => paint(new THREE.CapsuleGeometry(r, l, 4, 10).rotateX(rx).rotateZ(rz).translate(px, py, pz), hex);
  const torso = cap(0.165, 0.3, 0, hip + 0.28, 0, coat); torso.scale(1.15, 1, 0.82); g.push(torso);
  g.push(paint(new THREE.CylinderGeometry(0.05, 0.055, 0.1, 10).translate(0, hip + 0.62, 0), skin), paint(new THREE.SphereGeometry(0.105, 14, 12).scale(0.92, 1.18, 1).translate(0, hip + 0.76, 0.01), skin), paint(new THREE.SphereGeometry(0.116, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.56).scale(0.95, 1.12, 1.02).rotateX(-0.35).translate(0, hip + 0.775, -0.008), hair));
  for (const s of [-1, 1]) {
    if (stand) { g.push(cap(0.075, 0.66, s * 0.09, 0.45 * h, 0, leg), box(s * 0.09 - 0.05, s * 0.09 + 0.05, 0, 0.07, -0.09, 0.16, DARK)); g.push(s > 0 ? cap(0.048, 0.5, s * 0.25, hip + 0.72, 0.04, coat, 0, 0.12) : cap(0.05, 0.46, s * 0.23, hip + 0.2, 0.02, coat)); }
    else { g.push(cap(0.08, 0.3, s * 0.1, 0.52, 0.2, leg, Math.PI / 2), cap(0.062, 0.3, s * 0.1, 0.25, 0.4, leg), box(s * 0.1 - 0.05, s * 0.1 + 0.05, 0, 0.07, 0.34, 0.58, DARK), cap(0.05, 0.22, s * 0.22, hip + 0.3, 0.05, coat, -0.35), cap(0.042, 0.2, s * 0.17, hip + 0.16, 0.2, coat, 1.35)); }
  }
  const m = mergeGeometries(g.map((q) => (q.index ? q.toNonIndexed() : q))); return m.translate(x, y, z);
}

/** number and destination on the outside of one bus: above the windscreen and beside the front door */
export function createBusSign(k) {
  const cv = document.createElement('canvas'); cv.width = 768; cv.height = 128; const g = cv.getContext('2d'), map = new THREE.CanvasTexture(cv); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
  const front = new THREE.PlaneGeometry(1.62, 0.27).translate(0, 2.47, 5.29), side = new THREE.PlaneGeometry(1.5, 0.25).rotateY(k * Math.PI / 2).translate(k * 1.29, 2.62, 2.4);
  const mesh = new THREE.Mesh(mergeGeometries([front, side]), new THREE.MeshBasicMaterial({ map, toneMapped: false })); mesh.visible = false; mesh.userData.noCollide = true; mesh.name = 'busSign'; let key = '';
  return { mesh, set(no, to) {
    if (no + to === key) return; key = no + to; const F = cjkFont(); g.fillStyle = '#08090a'; g.fillRect(0, 0, 768, 128); g.textBaseline = 'middle'; g.fillStyle = '#ffa51f';
    g.font = `bold 104px ${F}`; g.textAlign = 'center'; g.fillText(no, 92, 70, 168); g.font = `bold 72px ${F}`; g.textAlign = 'left'; g.fillText(to, 196, 70, 556); map.needsUpdate = true;
  } };
}

export function createBusCabin(k) {
  const root = new THREE.Group(); root.name = 'busCabin'; root.visible = false;
  const glow = { value: 0 }, solidMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0.04 });
  solidMat.onBeforeCompile = (sh) => { sh.uniforms.uGlow = glow; sh.fragmentShader = 'uniform float uGlow;\n' + sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * uGlow;'); };      // the lamps light the inside
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x9fc0c8, transparent: true, opacity: 0.13, roughness: 0.05, metalness: 0.2, depthWrite: false, side: THREE.DoubleSide }), lampMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const G = [], W = [], L = [], add = (...a) => G.push(...a), X = (v) => v * k;      // X(1) = towards the kerb
  const bx = (a, b, ...r) => box(Math.min(X(a), X(b)), Math.max(X(a), X(b)), ...r);
  // floor, step, ceiling, ends
  add(box(-HW, HW, FLOOR - 0.1, FLOOR, STEP_Z, Z1, FLOORC), box(-HW, HW, FLOOR - 0.1, REAR, Z0, STEP_Z, FLOORC), box(-0.45, 0.45, REAR, REAR + 0.006, STEP_Z, STEP_Z + 0.001, POLE), box(-0.5, 0.5, REAR, REAR + 0.004, STEP_Z - 0.06, STEP_Z, POLE));
  add(box(-HW - 0.05, HW + 0.05, CEIL, CEIL + 0.12, Z0, Z1, WALL), box(-HW, HW, CEIL - 0.34, CEIL, Z0, Z0 + 0.08, WALL), box(-HW, HW, FLOOR, 1.45, Z0, Z0 + 0.08, PANEL), box(-HW, HW, CEIL - 0.3, CEIL, Z1 - 0.14, Z1, TRIM), box(-HW, HW, FLOOR, 1.1, Z1 - 0.1, Z1, TRIM));
  for (const s of [-1, 1]) add(box(s > 0 ? HW - 0.09 : -HW, s > 0 ? HW : -HW + 0.09, 1.1, CEIL, Z1 - 0.1, Z1, TRIM), box(s > 0 ? HW - 0.12 : -HW, s > 0 ? HW : -HW + 0.12, 1.4, CEIL, Z0, Z0 + 0.09, WALL));
  W.push(box(-HW, HW, 1.1, CEIL - 0.3, Z1 - 0.05, Z1 - 0.04, 0xffffff), box(-HW, HW, 1.45, CEIL - 0.34, Z0 + 0.03, Z0 + 0.04, 0xffffff));
  // side walls: panel, window band, header; door openings on the kerb side
  const wall = (s, z0, z1) => {
    const a = s * HW, b = s * (HW + 0.05), base = z1 <= STEP_Z + 0.01 ? REAR : FLOOR;
    add(box(Math.min(a, b), Math.max(a, b), base - 0.1, 1.08, z0, z1, PANEL), box(Math.min(a, b), Math.max(a, b), 2.12, CEIL, z0, z1, WALL), box(Math.min(a, a - s * 0.03), Math.max(a, a - s * 0.03), 1.05, 1.1, z0, z1, TRIM)); W.push(box(s * (HW + 0.02) - 0.004, s * (HW + 0.02) + 0.004, 1.08, 2.12, z0, z1, 0xffffff));
    const n = Math.max(1, Math.round((z1 - z0) / 1.45)); for (let i = 0; i <= n; i++) { const z = z0 + (z1 - z0) * i / n; add(box(Math.min(a, b), Math.max(a, b), 1.08, 2.12, Math.max(z0, z - 0.045), Math.min(z1, z + 0.045), TRIM)); }
  };
  wall(-k, Z0, STEP_Z); wall(-k, STEP_Z, Z1); wall(k, Z0, STEP_Z); wall(k, STEP_Z, DOORS[1][0]); wall(k, DOORS[1][1], DOORS[0][0]); wall(k, DOORS[0][1], Z1);
  for (const [a, b] of DOORS) add(bx(HW, HW + 0.05, 2.26, CEIL, a, b, WALL), bx(HW - 0.16, HW, 2.26, CEIL - 0.02, a, b, TRIM), bx(HW - 0.3, HW + 0.04, FLOOR, FLOOR + 0.006, a, b, POLE));
  // seats: y = floor; w seats side by side from the wall
  const seats = [], seat = (x, y, z, hex) => { add(box(x - 0.205, x + 0.205, y + 0.4, y + 0.47, z - 0.2, z + 0.22, hex), box(x - 0.205, x + 0.205, y + 0.47, y + 1.02, z - 0.25, z - 0.19, hex), box(x - 0.13, x + 0.13, y + 1.02, y + 1.09, z - 0.255, z - 0.2, TRIM), box(x - 0.03, x + 0.03, y, y + 0.4, z - 0.05, z + 0.05, STEEL), rail(x, y + 1.0, z - 0.262, z - 0.255, STEEL, 0.1)); seats.push([x, y, z]); };
  for (const z of [2.55, 1.75]) seat(X(0.92), FLOOR, z, PRIO); seat(X(0.92), FLOOR, 0.95, SEAT);
  for (const z of [2.5, 1.7, 0.9]) seat(X(-0.92), FLOOR, z, z > 2 ? PRIO : SEAT);
  for (const z of [-2.15, -2.95, -3.75]) for (const s of [-1, 1]) for (const x of [0.94, 0.5]) seat(s * x, REAR, z, SEAT);
  for (const x of [-0.92, -0.46, 0, 0.46, 0.92]) seat(x, REAR, -4.68, SEAT);
  // wheelchair place opposite the middle door
  add(bx(-HW, -HW + 0.09, FLOOR + 0.75, FLOOR + 1.0, -1.1, 0.35, SEAT), bx(-HW + 0.02, -0.5, FLOOR, FLOOR + 0.004, -1.2, 0.4, 0x3f6fa8));
  // poles, rails, straps
  for (const [x, z, y] of [[0.62, 3.38, FLOOR], [0.62, 0.46, FLOOR], [0.62, -1.16, FLOOR], [-0.6, 0.5, FLOOR], [-0.6, -1.25, FLOOR], [-0.6, 2.05, FLOOR], [0.62, 2.05, FLOOR], [0.28, -2.4, REAR], [-0.28, -3.2, REAR], [0.28, -4.0, REAR]]) add(rod(X(x), y, CEIL, z));
  for (const s of [-1, 1]) { add(rail(s * 0.6, 2.33, STEP_Z, 3.4)); for (let z = -1.5; z < 3.3; z += 0.42) { add(box(s * 0.6 - 0.012, s * 0.6 + 0.012, 2.2, 2.33, z - 0.004, z + 0.004, DARK)); const t = paint(new THREE.TorusGeometry(0.055, 0.01, 6, 14).rotateY(Math.PI / 2).translate(s * 0.6, 2.15, z), 0xf3f3ee); add(t); } }
  for (const x of [0.62, -0.6]) for (const z of [0.46, 2.05]) add(box(X(x) - 0.035, X(x) + 0.035, 1.42, 1.54, z - 0.035, z + 0.035, 0xc73a2b));      // bell buttons
  // driver's place
  add(bx(-HW, -0.12, FLOOR, FLOOR + 0.16, 3.42, Z1 - 0.1, DARK), bx(-HW, -0.1, FLOOR, 1.35, 3.36, 3.42, TRIM), bx(-0.14, -0.1, FLOOR, 1.15, 3.42, 4.3, TRIM), box(-HW, HW, 1.0, 1.16, 4.72, Z1, DARK), bx(-HW + 0.05, -0.2, 1.12, 1.32, 4.6, 4.82, DARK));
  W.push(bx(-HW, -0.1, 1.35, 2.2, 3.385, 3.395, 0xffffff)); seat(X(-0.62), FLOOR + 0.16, 3.85, DARK); seats.pop();
  add(paint(new THREE.TorusGeometry(0.21, 0.016, 8, 26).rotateX(-1.05).translate(X(-0.62), 1.32, 4.48), DARK), paint(new THREE.CylinderGeometry(0.02, 0.03, 0.4, 8).rotateX(0.5).translate(X(-0.62), 1.16, 4.58), DARK), bx(-0.05, 0.2, FLOOR, FLOOR + 0.95, 4.3, 4.55, STEEL), bx(-0.03, 0.18, FLOOR + 0.95, FLOOR + 1.2, 4.36, 4.5, DARK));
  // ceiling: lamps, vents, hatches
  for (const s of [-1, 1]) { L.push(box(s * 0.84 - 0.06, s * 0.84 + 0.06, CEIL - 0.03, CEIL - 0.004, Z0 + 0.4, 3.2, 0xffffff)); add(box(s * 0.42 - 0.11, s * 0.42 + 0.11, CEIL - 0.05, CEIL, Z0 + 0.5, 3.0, PANEL)); for (let z = -4; z < 3; z += 1) add(box(s * 0.42 - 0.06, s * 0.42 + 0.06, CEIL - 0.056, CEIL - 0.05, z - 0.14, z + 0.14, TRIM)); }
  const flat = (a) => mergeGeometries(a.map((g) => (g.index ? g.toNonIndexed() : g)));
  const mesh = (g, m, p = root) => { const o = new THREE.Mesh(g, m); o.userData.noCollide = true; o.frustumCulled = false; p.add(o); return o; };
  const solid = mesh(flat(G), solidMat); solid.castShadow = solid.receiveShadow = true; mesh(flat(W), glassMat).renderOrder = 3; mesh(flat(L), lampMat);
  // doors: two leaves each, sliding apart outside the wall
  const leaves = [], DW = 0.575;
  const leafG = flat([box(-0.02, 0.02, FLOOR - 0.04, FLOOR + 0.35, -DW / 2, DW / 2, PANEL), box(-0.02, 0.02, 2.14, 2.26, -DW / 2, DW / 2, TRIM), box(-0.02, 0.02, FLOOR + 0.35, 2.14, -DW / 2, -DW / 2 + 0.05, TRIM), box(-0.02, 0.02, FLOOR + 0.35, 2.14, DW / 2 - 0.05, DW / 2, TRIM), rod(-k * 0.05, FLOOR + 0.6, FLOOR + 1.3, 0, POLE, 0.013)]), leafW = flat([box(-0.004, 0.004, FLOOR + 0.35, 2.14, -DW / 2 + 0.05, DW / 2 - 0.05, 0xffffff)]);
  for (const [a, b] of DOORS) for (const s of [-1, 1]) { const g = new THREE.Group(), z = (a + b) / 2 + s * (b - a) / 4; mesh(leafG, solidMat, g); mesh(leafW, glassMat, g).renderOrder = 3; g.position.set(X(HW + 0.03), 0, z); g.scale.z = (b - a) / 2 / DW; root.add(g); leaves.push({ g, z, s, w: (b - a) / 2 }); }
  // displays
  const screen = (w, h, pw, ph) => { const cv = document.createElement('canvas'); cv.width = pw; cv.height = ph; const map = new THREE.CanvasTexture(cv); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4; const m = mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map, toneMapped: false })); return { cv, g: cv.getContext('2d'), map, m }; };
  const led = screen(1.3, 0.24, 832, 154); led.m.position.set(0, CEIL - 0.15, Z1 - 0.16); led.m.rotation.y = Math.PI;
  const strip = screen(3.0, 0.3, 2000, 200); strip.m.position.set(X(-HW + 0.012), 2.3, 1.2); strip.m.rotation.y = k * Math.PI / 2;
  let people = null, ledKey = '', stripKey = '';

  return {
    root,
    setNight(n) { glow.value = 0.1 + 0.42 * n; lampMat.color.setScalar(0.85 + 0.35 * n); },
    /** 0 closed .. 1 open */
    setDoors(f) { const e = f * f * (3 - 2 * f); for (const l of leaves) { l.g.position.z = l.z + l.s * e * (l.w - 0.05); l.g.position.x = X(HW + 0.03 + 0.055 * Math.min(1, e * 6)); } },
    /** who sits in the bus: `n` people, the same for the same seed; the seat next to the window view stays free */
    setPeople(seed, n) {
      const rnd = mulberry32(seed >>> 0), free = seats.slice(), g = [person(X(-0.62), FLOOR + 0.16, 3.85, rnd, false)], f0 = free.findIndex((q) => q[0] * k > 0 && q[2] === 0.95); if (f0 >= 0) free.splice(f0, 1);
      for (let i = 0; i < n && free.length; i++) { const [x, y, z] = free.splice(Math.floor(rnd() * free.length), 1)[0]; g.push(person(x, y, z, rnd, false)); }
      const p = person(0, 0, 0, rnd, true).rotateY(-k * Math.PI / 2).translate(X(-0.78), FLOOR, -0.75); g.push(p);
      const geo = mergeGeometries(g); if (people) { people.geometry.dispose(); people.geometry = geo; } else { people = mesh(geo, solidMat); people.receiveShadow = true; }
    },
    /** display above the windscreen */
    setText(no, color, main, sub) {
      const key = [no, main, sub].join('|'); if (key === ledKey) return; ledKey = key; const { g, map } = led, F = cjkFont();
      g.fillStyle = '#07090b'; g.fillRect(0, 0, 832, 154); g.fillStyle = color; g.fillRect(10, 12, 150, 130); g.textBaseline = 'middle'; g.textAlign = 'center'; g.fillStyle = '#fff'; g.font = `bold 84px ${F}`; g.fillText(no, 85, 80, 136);
      g.textAlign = 'left'; g.fillStyle = '#ffb02e'; g.font = `bold 62px ${F}`; g.fillText(main, 182, 54, 636); g.fillStyle = '#7ee08a'; g.font = `bold 34px ${F}`; g.fillText(sub, 182, 118, 636); map.needsUpdate = true;
    },
    /** strip map: names in loop order, cur = index of the next stop */
    setStrip(no, color, names, cur) {
      const key = no + '|' + cur + '|' + names.length + names[0]; if (key === stripKey) return; stripKey = key; const { g, map } = strip, F = cjkFont(), n = names.length, dx = 1780 / n;
      g.fillStyle = '#f5f7f7'; g.fillRect(0, 0, 2000, 200); g.fillStyle = color; g.fillRect(0, 0, 170, 200); g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `bold 88px ${F}`; g.fillText(no, 85, 88, 150); g.font = `bold 28px ${F}`; g.fillText(S('路', 'LINE', '系統'), 85, 160);
      g.fillStyle = color; g.fillRect(210, 150, 1760, 10);
      names.forEach((s, i) => { const x = 210 + dx * (i + 0.5), on = i === cur; g.fillStyle = on ? '#d8281c' : '#fff'; g.strokeStyle = on ? '#d8281c' : color; g.lineWidth = 6; g.beginPath(); g.arc(x, 155, on ? 17 : 12, 0, 7); g.fill(); g.stroke(); g.save(); g.translate(x - 8, 128); g.rotate(-0.5); g.textAlign = 'left'; g.fillStyle = on ? '#d8281c' : '#222b33'; g.font = `bold ${on ? 30 : 26}px ${F}`; g.fillText(s, 0, 0, 215); g.restore(); });
      map.needsUpdate = true;
    },
  };
}
