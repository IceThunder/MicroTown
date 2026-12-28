// The 34 pavilions. Far layer: recessed cores (patchwork skin / dark glass), roofs, parapets, cantilevered display boxes.
// Near layer: pixel panels, louvres, windows (south), bronze fins and timber screens (north), glass shopfronts with lit interiors, signs.
import { PAVILIONS, DECKS, LINKS, GROUND, L2, FLOOR_H } from './layout.js';
import { C, edgesOf, inset, rect, at, ebox, equad, cap, lit_ } from './geo.js';
import { shopSign, NAME_COUNT } from './signs.js';

const SKIN = {
  lime: { tones: [0xb7d433, 0xa3c428, 0xcbe25a, 0x8aad1f, 0xd9ea8a], core: 0x8ca52c, frame: 0x262b22, led: 0xd2ff4a },
  amber: { tones: [0xf2a51c, 0xe08f10, 0xf9bd3d, 0xc97b0c, 0xffd373], core: 0xc4861c, frame: 0x2b2520, led: 0xffb52e },
  coral: { tones: [0xffc4a0, 0xffb28a, 0xffd6bc, 0xf9a87c, 0xffe4d0], core: 0xffb690, frame: 0xf6f2ec, led: 0xff946c },
  white: { tones: [0xf1f0ea, 0xe2e2dc, 0xfaf9f4, 0xcdd0cc, 0xd9d4c8], core: 0xd0d0ca, frame: 0x22252a, led: 0x9fe4ff },
  charcoal: { tones: [0x3a3e45, 0x2d3036, 0x4a4f57, 0x23262b, 0x646a72], core: 0x33373d, frame: 0xe9e6de, led: 0x6fd8ff },
};
// south massing: neighbours differ
const MASS = { S1: 'chamfer', S2: 'setback', S3: 'notch', S4: 'setback', S5: 'notch', S6: 'chamfer', S7: 'setback', S8: 'chamfer', S9: 'notch', T1: 'notch', T2: 'setback', T3: 'chamfer', T5: 'setback', T6: 'notch', T7: 'chamfer', T8: 'setback', T9: 'chamfer' };
const BRONZE = 0xb8925c, BRONZE_D = 0x73593a, TIMBER = 0xc48a50, TIMBER_D = 0x966338, DARKGLASS = 0x506b7c, STONE = 0x55504a;
const GF_IN = 2.6, FRONT_IN = 0.3, SOFFIT = 5.2;
// night self-glow of a wall: bright where the fittings at the base and under the eaves would wash it, calm in between
const graded = (y0, top, k) => (y) => k * (0.2 + 0.85 * Math.exp(-Math.max(0, y - y0) / 3.4) + 0.6 * Math.exp(-Math.max(0, top - y) / 2.2));
const SKIN_GLOW = { lime: 0.8, amber: 0.8, coral: 0.85, white: 0.5, charcoal: 0.9 };
const LIT_GLOW = 2.2;                                          // far-layer twin of the emissive mesh (same colour at night)

const overlaps = (x0, x1, z0, z1, r, m = 0) => x0 < r.x1 + m && x1 > r.x0 - m && z0 < r.z1 + m && z1 > r.z0 - m;
const insideAny = (x, z) => PAVILIONS.some(p => x > p.x0 && x < p.x1 && z > p.z0 && z < p.z1);

/** which corner of the footprint faces the middle of its block: [sx, sz] = ±1 */
function inward(p) {
  const bx = (p.x0 + p.x1) / 2 < 1320 ? 1262 : 1375, bz = (p.z0 + p.z1) / 2 < -120 ? -178 : -65;
  return [(p.x0 + p.x1) / 2 < bx ? 1 : -1, (p.z0 + p.z1) / 2 < bz ? 1 : -1];
}
/** floor bands above ground: [{poly, y0, y1}] */
function massing(p) {
  const { x0, x1, z0, z1 } = p, kind = MASS[p.id], [sx, sz] = inward(p), full = rect(x0, x1, z0, z1);
  const top = p.h - 0.6, cx = sx > 0 ? x1 : x0, cz = sz > 0 ? z1 : z0;
  let body = full;
  if (kind === 'notch' || kind === 'chamfer') {
    const c = kind === 'notch' ? 6 : 5;
    body = full.flatMap(([x, z]) => {
      if (x !== cx || z !== cz) return [[x, z]];
      const onX = [cx - sx * c, cz], onZ = [cx, cz - sz * c];
      // keep the winding of `full`: corners 0 and 2 are entered along z, corners 1 and 3 along x
      const i = full.findIndex(q => q[0] === cx && q[1] === cz), pair = i % 2 === 0 ? [onZ, onX] : [onX, onZ];
      return kind === 'notch' ? [pair[0], [cx - sx * c, cz - sz * c], pair[1]] : pair;
    });
    return [{ poly: body, y0: L2, y1: top }];
  }
  if (kind === 'setback') {
    const c = 3.5;
    const up = rect(sx > 0 ? x0 : x0 + c, sx > 0 ? x1 - c : x1, sz > 0 ? z0 : z0 + c, sz > 0 ? z1 - c : z1);
    return [{ poly: full, y0: L2, y1: top - FLOOR_H }, { poly: up, y0: top - FLOOR_H, y1: top }];
  }
  return [{ poly: full, y0: L2, y1: top }];
}

export function buildPavilions(K) {
  const { far, gloss, glass, glow, solid, lit, signs, pools, rng, col } = K;
  let nameI = 0, idx = 0;
  const pick = (a) => a[Math.floor(rng() * a.length)];

  for (const p of PAVILIONS) {
    if (p.skin === 'cube' || p.skin === 'diamond') continue;
    idx++;
    const south = p.zone === 'S', sk = south ? SKIN[p.skin] : null, timber = p.skin === 'darkTimber';
    const full = rect(p.x0, p.x1, p.z0, p.z1), bands = massing(p);
    col(p.x0, p.x1, p.z0, p.z1, GROUND, p.h, 'wall');

    groundFloor(p, full, sk, timber);

    // ---------- upper floors ----------
    bands.forEach((band, bi) => {
      const E = edgesOf(band.poly), core = inset(band.poly, 0.45), CE = edgesOf(core);
      if (bi === 0) { cap(far, band.poly, band.y0 - 0.5, C(south ? 0xe9e6df : STONE), -1); for (const e of E) ebox(far, e, 0, e.len, band.y0 - 0.5, band.y0 + 0.1, -0.45, 0, C(south ? sk.frame : BRONZE_D)); cap(far, band.poly, band.y0 + 0.02, C(south ? 0xb9b4aa : 0x55504a)); }
      // core walls (south: drawn cell by cell by pixelSkin, so far and near show the same pattern)
      if (!south) for (const e of CE) equad(gloss, e, 0, e.len, band.y0, band.y1, 0, C(DARKGLASS));
      // roof / terrace
      const isTop = bi === bands.length - 1;
      cap(far, band.poly, band.y1 + 0.02, C(south ? 0xc4c0b6 : 0x8a847a));
      if (isTop) {
        if (south) {
          for (const e of E) {
            ebox(far, e, 0, e.len, band.y1, p.h, -0.35, 0, C(sk.frame === 0xf4f1ec || sk.frame === 0xe9e6de ? sk.frame : sk.tones[1]));
            ebox(glow, e, 0.1, e.len - 0.1, p.h - 0.24, p.h + 0.03, -0.02, 0.1, C(sk.led, 0.62), { sides: false });
            lit_(far, 0.9 * SKIN_GLOW[p.skin], () => {       // coping and inner face of the parapet, washed by a hidden strip
              far.quad(at(e, 0, p.h + 0.07, -0.55), at(e, e.len, p.h + 0.07, -0.55), at(e, e.len, p.h + 0.07, -0.03), at(e, 0, p.h + 0.07, -0.03), C(sk.tones[0]), 0, 1, 0);
              equad(far, e, 0, e.len, band.y1, p.h, -0.37, C(sk.tones[0], 0.8));
            });
          }
        } else {
          // thin roof plane with a deep eave and a timber / bronze soffit
          const eave = inset(band.poly, -1.1), EE = edgesOf(eave);
          cap(far, eave, band.y1 + 0.34, C(0x6f685e));
          {                                                     // standing-seam metal field inside a gravel border
            const xs = band.poly.map(q => q[0]), zs = band.poly.map(q => q[1]), ax = Math.min(...xs) + 1, bx = Math.max(...xs) - 1, az = Math.min(...zs) + 1, bz = Math.max(...zs) - 1;
            far.flat(ax, bx, az, bz, band.y1 + 0.375, C(timber ? 0x5e4c3c : 0x494743));
            for (let x = ax + 0.9; x < bx - 0.2; x += 1.8) far.flat(x, x + 0.09, az, bz, band.y1 + 0.41, C(timber ? 0x9a7a58 : 0x827a6c));
          } cap(far, eave, band.y1 + 0.12, C(timber ? TIMBER : BRONZE_D), -1);
          for (const e of EE) { glow.quad(at(e, 0.2, band.y1 + 0.445, -0.34), at(e, e.len - 0.2, band.y1 + 0.445, -0.34), at(e, e.len - 0.2, band.y1 + 0.445, -0.12), at(e, 0.2, band.y1 + 0.445, -0.12), C(0xffbe6a, 0.42), 0, 1, 0); equad(far, e, 0, e.len, band.y1 + 0.12, band.y1 + 0.34, 0, C(BRONZE)); equad(glow, e, 0.15, e.len - 0.15, band.y1 + 0.14, band.y1 + 0.26, 0.04, C(0xffc47a, 0.62)); }
          for (const e of E) for (let u = 1.2; u < e.len - 1; u += 2.6) { const q = at(e, u, band.y1 + 0.1, 0.55); lit.flat(q[0] - 0.12, q[0] + 0.12, q[2] - 0.12, q[2] + 0.12, q[1], C(0xffd9a0, 0.85), -1); }
        }
        roofKit(p, band, south);
      }
      // near skin
      E.forEach((e, ei) => (south ? pixelSkin(e, CE[ei], band, sk, p) : calmSkin(e, CE[ei], band, timber, ei)));
    });
    if (south) displayBoxes(p, bands, sk); else planes(p, bands, timber);
  }

  /** anodised pixel panels, glass cells, louvres, lit windows. Panels sit between the core (d = -0.45) and the footprint line.
   *  Every cell is also written to the far layer as one flat quad on the core plane, in the same colour and night glow, so
   *  switching the detail layer off at distance changes relief only, not the pattern. */
  function pixelSkin(e, ce, band, sk, p) {
    const nu = Math.max(1, Math.round(e.len / 1.56)), du = e.len / nu, rows = Math.max(1, Math.round((band.y1 - band.y0) / 1.62)), dy = (band.y1 - band.y0) / rows;
    const wash = graded(L2, p.h, SKIN_GLOW[p.skin]), k = ce.len / e.len;
    for (let j = 0; j < rows; j++) {
      const y = band.y0 + j * dy, y1 = y + dy;
      for (let i = 0; i < nu; i++) {
        const u = i * du, r = rng();
        const wide = r > 0.6 && r < 0.88 && i + 1 < nu && rng() < 0.5 ? 2 : 1, u1 = u + du * wide;
        const cell = (col_, glowK) => lit_(far, glowK, () => equad(far, ce, u * k, u1 * k, y, y1, 0, col_));
        if (r < 0.6) {
          const depth = r < 0.22 ? -0.33 : r < 0.44 ? -0.2 : -0.04, hex = pick(sk.tones), own = 0.65 + rng() * 0.7;
          const g = (yy) => wash(yy) * own;
          cell(C(hex), g);
          lit_(solid, g, () => ebox(solid, e, u + 0.03, u1 - 0.03, y + 0.03, y1 - 0.03, -0.45, depth, C(hex), { bottom: depth > -0.1, top: depth > -0.25, sides: depth > -0.25 }));
        } else if (r < 0.75) {                               // window: dark glass with a slim frame
          const hex = rng() < 0.5 ? 0x45687a : 0x2f4652;
          cell(C(hex), 0);
          equad(gloss, e, u + 0.09, u1 - 0.09, y + 0.09, y1 - 0.09, -0.36, C(hex));
          ebox(solid, e, u, u1, y, y + 0.09, -0.45, -0.22, C(sk.frame), { sides: false }); ebox(solid, e, u, u1, y1 - 0.09, y1, -0.45, -0.22, C(sk.frame), { sides: false });
          equad(solid, e, u, u + 0.09, y, y1, -0.3, C(sk.frame)); equad(solid, e, u1 - 0.09, u1, y, y1, -0.3, C(sk.frame));
        } else if (r < 0.88) {                               // lit window
          const hex = rng() < 0.75 ? 0xe6bc80 : 0xbcd6e6;
          cell(C(hex, 0.66), LIT_GLOW);
          equad(lit, e, u + 0.06, u1 - 0.06, y + 0.06, y1 - 0.06, -0.4, C(hex, 0.8));
          equad(solid, e, (u + u1) / 2 - 0.04, (u + u1) / 2 + 0.04, y, y1, -0.34, C(sk.frame));
        } else {                                             // louvre fins
          cell(C(sk.tones[1], 0.55), wash);
          equad(solid, e, u, u1, y, y1, -0.42, C(sk.frame, 0.7));
          lit_(solid, wash, () => { for (let n = 0; n < 3; n++) { const uu = u + (n + 0.3) * du / 3; ebox(solid, e, uu, uu + 0.09, y + 0.04, y1 - 0.04, -0.42, -0.02, C(sk.tones[n % 2 ? 2 : 0]), { top: false, bottom: false }); } });
        }
        if (wide === 2) i++;
      }
    }
    for (let y = band.y0 + FLOOR_H; y < band.y1 - 1; y += FLOOR_H) ebox(solid, e, 0, e.len, y - 0.07, y + 0.07, -0.45, 0.02, C(sk.frame), { sides: false });
  }
  /** dark glass, bronze frames, warm timber screens. Far layer: the same bays as flat quads 3.5 cm before the core glass. */
  function calmSkin(e, ce, band, timber, ei) {
    const h = band.y1 - band.y0, k = ce.len / e.len, wash = graded(band.y0, band.y1 + 0.4, 0.95);
    const nu = Math.max(1, Math.round(e.len / 2.1)), du = e.len / nu;
    const s0 = Math.floor(rng() * nu), sn = timber ? Math.ceil(nu * 0.55) : ei % 2 ? Math.ceil(nu * 0.3) : 0;
    const flat = (u0, u1, y0, y1, col_, glowK) => lit_(far, glowK, () => equad(far, ce, u0 * k, u1 * k, y0, y1, 0.035, col_));
    lit_(solid, wash, () => { for (let i = 0; i <= nu; i++) ebox(solid, e, Math.max(0, i * du - 0.07), Math.min(e.len, i * du + 0.07), band.y0, band.y1, -0.45, -0.12, C(BRONZE), { top: false, bottom: false }); });
    for (let i = 0; i <= nu; i++) flat(Math.max(0, i * du - 0.07), Math.min(e.len, i * du + 0.07), band.y0, band.y1, C(BRONZE), wash);
    lit_(solid, wash, () => { for (let y = band.y0; y <= band.y1 + 0.01; y += FLOOR_H) ebox(solid, e, 0, e.len, y - 0.16, y + 0.08, -0.45, -0.02, C(BRONZE_D), { sides: false }); });
    const screened = (i) => sn && (i - s0 + nu) % nu < sn;
    for (let y = band.y0; y < band.y1 - 1; y += FLOOR_H) {
      // lit rooms behind the glass, unevenly
      for (let i = 0; i < nu; i++) if (rng() < 0.46) {
        const hex = pick([0xd6a466, 0xb08452, 0xe8c088]);
        equad(lit, e, i * du + 0.12, (i + 1) * du - 0.12, y + 0.2, y + 3.4, -0.38, C(hex, 0.62));
        if (!screened(i)) flat(i * du + 0.12, (i + 1) * du - 0.12, y + 0.2, y + 3.4, C(hex, 0.45), LIT_GLOW);
      }
      flat(0, e.len, y - 0.08, y + 0.08, C(BRONZE_D), wash);
      ebox(solid, e, 0, e.len, y + 1.02, y + 1.09, -0.45, -0.28, C(BRONZE), { sides: false });
    }
    for (let n = 0; n < sn; n++) {                            // timber screen over a run of bays
      const i = (s0 + n) % nu;
      flat(i * du + 0.18, (i + 1) * du - 0.15, band.y0 + 0.25, band.y0 + h - 0.3, C(TIMBER, 0.62), wash);
      lit_(solid, wash, () => { for (let u = i * du + 0.18; u < (i + 1) * du - 0.15; u += 0.38) ebox(solid, e, u, u + 0.15, band.y0 + 0.25, band.y0 + h - 0.3, -0.12, 0.04, C(rng() < 0.5 ? TIMBER : TIMBER_D, 1.05), { top: false, bottom: false }); });
    }
  }
  function roofKit(p, band, south) {
    const xs = band.poly.map(q => q[0]), zs = band.poly.map(q => q[1]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs), y = band.y1;
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, w = x1 - x0, d = z1 - z0;
    if (!south) for (let i = 0; i < 2; i++) {                 // roof lights: warm slots that read from the air
      const x = cx + w * 0.08 + i * 2.2;
      far.box(x - 0.6, x + 0.6, y + 0.41, y + 0.56, cz - d * 0.3, cz + d * 0.12, C(0x3a342c));
      glow.flat(x - 0.42, x + 0.42, cz - d * 0.3 + 0.18, cz + d * 0.12 - 0.18, y + 0.6, C(0xffd29a, 0.55));
    }
    far.box(cx - w * 0.22, cx - w * 0.02, y, y + 1.3, cz - d * 0.2, cz + d * 0.05, C(south ? 0x8d8f92 : 0x3c3a36));
    for (let i = 0; i < 3; i++) { const x = cx + w * 0.06 + i * 1.7; far.box(x, x + 1.2, y, y + 0.55, cz - d * 0.22, cz - d * 0.22 + 1.2, C(0xb6babd)); solid.prism(x + 0.6, cz - d * 0.22 + 0.6, y + 0.55, y + 0.62, 0.42, 0.42, 8, C(0x3a3d40)); }
    if (rng() < 0.6 && d > 12) {                              // planted terrace
      const bz = cz + d * 0.22;
      far.box(x0 + 2, x1 - 2, y, y + 0.45, bz, bz + 2.2, C(south ? 0xa8815a : 0x5a4a3a));
      for (let x = x0 + 2.6; x < x1 - 2.4; x += 1.25) { const r = 0.45 + rng() * 0.45; solid.prism(x, bz + 0.7 + rng() * 0.8, y + 0.45, y + 0.45 + r * 1.4, r, r * 0.35, 6, C(pick([0x5f8a3a, 0x76a046, 0x4a7332])), true, rng()); }
    }
  }
  /** 2-4 cantilevered glass display boxes with a contrasting frame */
  function displayBoxes(p, bands, sk) {
    const band = bands[0], E = edgesOf(band.poly), want = 2 + Math.floor(rng() * 3);
    let made = 0;
    const used = new Set();
    for (let tries = 0; tries < 40 && made < want; tries++) {
      const ei = Math.floor(rng() * E.length), e = E[ei];
      if (e.len < 7 || used.has(ei) || (Math.abs(e.nx) < 0.99 && Math.abs(e.nz) < 0.99)) continue;
      const w = 3.6 + rng() * 2.6, u = 0.8 + rng() * (e.len - w - 1.6), floors = Math.floor((band.y1 - band.y0) / FLOOR_H);
      const y = band.y0 + Math.floor(rng() * floors) * FLOOR_H + 1.1, h = 2.8 + rng() * 0.8, out = 0.9 + rng() * 0.45;
      const a = at(e, u - 0.3, 0, 0), b = at(e, u + w + 0.3, 0, out + 0.2);
      const x0 = Math.min(a[0], b[0]), x1 = Math.max(a[0], b[0]), z0 = Math.min(a[2], b[2]), z1 = Math.max(a[2], b[2]);
      if (y < 7.6 && DECKS.some(r => overlaps(x0, x1, z0, z1, r, 0.3))) continue;
      if (LINKS.some(r => overlaps(x0, x1, z0, z1, r, 0.6))) continue;
      used.add(ei); made++;
      const fr = C(sk.frame);
      ebox(far, e, u, u + w, y, y + 0.18, -0.45, out, fr); ebox(far, e, u, u + w, y + h - 0.18, y + h, -0.45, out, fr);
      ebox(far, e, u, u + 0.16, y + 0.18, y + h - 0.18, -0.45, out, fr, { top: false, bottom: false }); ebox(far, e, u + w - 0.16, u + w, y + 0.18, y + h - 0.18, -0.45, out, fr, { top: false, bottom: false });
      equad(glass, e, u + 0.16, u + w - 0.16, y + 0.18, y + h - 0.18, out - 0.06, C(0xbfe2ee));
      equad(glow, e, u + 0.16, u + w - 0.16, y + 0.18, y + h - 0.18, 0.04, C(0xffe0b0, 0.5));
      ebox(solid, e, u + w / 2 - 0.05, u + w / 2 + 0.05, y + 0.18, y + h - 0.18, out - 0.1, out - 0.03, fr);
      for (let k = 0; k < 2; k++) figure(e, u + w * (0.28 + 0.44 * k), y + 0.18, out * 0.45, pick(sk.tones));
    }
  }
  /** north: a projecting timber / bronze bay or a floating sunshade plane */
  function planes(p, bands, timber) {
    const band = bands[0], E = edgesOf(band.poly), [sx, sz] = inward(p);
    E.forEach((e) => {
      if (e.nx * sx + e.nz * sz < 0.5) return;
      const w = Math.min(e.len - 3, 6 + rng() * 5), u = 1.5 + rng() * Math.max(0, e.len - w - 3);
      const a = at(e, u, 0, 0), b = at(e, u + w, 0, 1.3);
      if (LINKS.some(r => overlaps(Math.min(a[0], b[0]), Math.max(a[0], b[0]), Math.min(a[2], b[2]), Math.max(a[2], b[2]), r, 0.5))) return;
      if (timber) { ebox(far, e, u, u + w, band.y1 - 1.2, band.y1 - 1.0, -0.45, 1.2, C(TIMBER_D)); ebox(far, e, u, u + 0.2, band.y0, band.y1 - 1.2, -0.45, 1.2, C(TIMBER), { top: false }); }
      else { ebox(far, e, u, u + w, band.y0 + 1.0, band.y0 + 1.14, -0.45, 1.1, C(BRONZE)); ebox(far, e, u, u + w, band.y0 + 4.2, band.y0 + 4.34, -0.45, 1.1, C(BRONZE)); ebox(far, e, u + w - 0.14, u + w, band.y0 + 1.14, band.y0 + 4.2, -0.45, 1.1, C(BRONZE), { top: false, bottom: false }); equad(glass, e, u, u + w - 0.14, band.y0 + 1.14, band.y0 + 4.2, 1.05, C(0x8a7a66)); }
    });
  }
  /** mannequin-like form: plinth, legs, torso, head */
  function figure(e, u, y, d, hex) {
    const q = at(e, u, y, d), x = q[0], z = q[2];
    lit.prism(x, z, y, y + 0.08, 0.36, 0.36, 8, C(0xfff0d8, 0.8));
    lit.prism(x, z, y + 0.08, y + 0.85, 0.11, 0.14, 4, C(0x45454d, 0.7), false, 0.78);
    lit.prism(x, z, y + 0.85, y + 1.5, 0.17, 0.27, 5, C(hex, 0.62), true, 0.6);
    lit.prism(x, z, y + 1.55, y + 1.82, 0.1, 0.12, 5, C(0xe8ddd0, 0.72));
  }
  /** glass shopfronts with mullions, a recessed entrance, lit back wall, shelves, tables, figures, sign band */
  function groundFloor(p, full, sk, timber) {
    const south = !!sk;
    const E = edgesOf(full), CE = edgesOf(inset(full, GF_IN)), [sx, sz] = inward(p);
    const frame = C(south ? sk.frame : BRONZE), dark = C(south ? 0x2a2a2e : 0x211d19);
    cap(far, inset(full, 0.05), SOFFIT, C(south ? 0xd8d2c6 : timber ? TIMBER_D : 0x3a3128), -1);
    cap(solid, inset(full, 0.35), GROUND + 0.035, C(south ? 0xcbbfa8 : 0x6b5a48));
    CE.forEach((e) => {
      const wallHex = south ? pick([0xf1dcb4, 0xe8e4da, 0xf3cfa0]) : 0xa87c4e;
      lit_(far, LIT_GLOW * 0.85, () => equad(far, e, 0, e.len, GROUND, SOFFIT, 0, C(wallHex, 0.55)));
      equad(lit, e, 0.25, e.len - 0.25, GROUND + 0.3, 4.2, 0.035, C(wallHex, 0.66));
    });
    // corner piers carry the upper floors
    for (const [x, z] of inset(full, 0.45)) far.box(x - 0.22, x + 0.22, GROUND, SOFFIT, z - 0.22, z + 0.22, C(south ? sk.core : BRONZE_D));
    // which edge gets the entrance: the ones facing into the block
    let signsMade = 0;
    E.forEach((e, ei) => {
      const ce = CE[ei];
      const facing = e.nx * sx + e.nz * sz > 0.5;
      const open = !insideAny(e.ax + e.tx * e.len / 2 + e.nx * 2.5, e.az + e.tz * e.len / 2 + e.nz * 2.5);
      const L = e.len, mid = L / 2, door = facing ? 3.4 : 0;
      const nu = Math.max(2, Math.round((L - 0.9) / 2.2)), du = (L - 0.9) / nu;
      // plinth, glass, mullions, transom
      const seg = (a, b, d) => {
        if (b - a < 0.2) return;
        ebox(solid, e, a, b, GROUND, GROUND + 0.22, d - 0.12, d + 0.04, dark, { bottom: false });
        equad(glass, e, a, b, GROUND + 0.22, 4.15, d - 0.04, C(south ? 0xcfe8f0 : 0xb5a184));
        ebox(solid, e, a, b, 3.25, 3.33, d - 0.08, d, frame);
        for (let u = a; u <= b + 0.01; u += (b - a) / Math.max(1, Math.round((b - a) / du))) ebox(solid, e, u - 0.045, u + 0.045, GROUND, 4.2, d - 0.1, d + 0.02, frame, { top: false, bottom: false });
      };
      if (door) {
        seg(0.45, mid - door / 2, -FRONT_IN); seg(mid + door / 2, L - 0.45, -FRONT_IN);
        seg(mid - door / 2 + 0.9, mid + door / 2 - 0.9, -FRONT_IN - 0.9);         // recessed doors
        for (const u of [mid - door / 2, mid + door / 2]) ebox(solid, e, u - 0.09, u + 0.09, GROUND, 4.2, -FRONT_IN - 0.9, -FRONT_IN + 0.06, frame);
        for (const u of [mid - 0.14, mid + 0.14]) ebox(solid, e, u - 0.025, u + 0.025, 1.0, 1.9, -FRONT_IN - 0.9, -FRONT_IN - 0.82, C(0xc9b37a));
        const q = at(e, mid, 0, -0.5); lit.flat(q[0] - 0.6, q[0] + 0.6, q[2] - 0.6, q[2] + 0.6, 4.12, C(0xffe6c0, 0.8), -1);
      } else seg(0.45, L - 0.45, -FRONT_IN);
      // sign band (and its far twin just behind it), a valance of warm light at the head of the glazing
      equad(far, e, 0, L, 4.2, SOFFIT + 0.02, -0.095, C(south ? sk.frame : STONE));
      equad(glow, e, 0.5, L - 0.5, 3.72, 4.14, -FRONT_IN - 0.16, C(south ? 0xffd69a : 0xffb765, 0.42));
      ebox(solid, e, 0, L, 4.2, SOFFIT + 0.02, -0.5, -0.06, C(south ? sk.frame : STONE));
      ebox(glow, e, 0.15, L - 0.15, 4.2, 4.3, -0.06, -0.01, C(south ? sk.led : 0xffc47a, 0.62), { sides: false });
      if (open && (facing || signsMade < 1) && L > 9) {
        const i = nameI++ % NAME_COUNT, h = Math.min(0.82, (L - 1) / 7.2);
        const lightBand = south && (p.skin === 'coral' || p.skin === 'charcoal');
        shopSign(signs, e, mid, 4.34, h, i, -0.03, lightBand ? 0x1b1d20 : south ? (p.skin === 'white' ? 0xffffff : 0xfff3df) : 0xf0cf96);
        signsMade++;
        if (rng() < 0.6) {                                       // blade sign
          const u = facing ? 1.4 : L - 1.4, c = C(south ? pick(sk.tones) : BRONZE_D);
          ebox(solid, e, u - 0.05, u + 0.05, 3.0, 4.1, -0.06, 0.75, c);
          lit.quad(at(e, u + 0.06, 3.3, 0.1), at(e, u + 0.06, 3.3, 0.65), at(e, u + 0.06, 3.8, 0.65), at(e, u + 0.06, 3.8, 0.1), C(0xfff2da, 0.8), e.tx, 0, e.tz);
          lit.quad(at(e, u - 0.06, 3.3, 0.1), at(e, u - 0.06, 3.3, 0.65), at(e, u - 0.06, 3.8, 0.65), at(e, u - 0.06, 3.8, 0.1), C(0xfff2da, 0.8), -e.tx, 0, -e.tz);
        }
      }
      // interior fittings between the back wall (ce) and the glass
      const bays = Math.max(1, Math.round(ce.len / 4.2)), bw = ce.len / bays;
      for (let i = 0; i < bays; i++) {
        const u0 = i * bw + 0.45, u1 = (i + 1) * bw - 0.45, kind = rng();
        if (kind < 0.55) {                                       // shelving with goods
          for (const y of [1.05, 2.15]) {
            ebox(lit, ce, u0, u1, y, y + 0.07, 0.03, 0.42, C(south ? 0x8b6b4a : 0x6d4a30, 0.7), { bottom: false });
            for (let u = u0 + 0.15; u < u1 - 0.3; u += 0.6 + rng() * 0.4) ebox(lit, ce, u, u + 0.24, y + 0.07, y + 0.22 + rng() * 0.28, 0.1, 0.32, C(pick(south ? [0xe8e2d4, 0xd8584a, 0x3f7fa8, 0xe7b23c, 0x6d9a62, 0x2e2e33] : [0xbfa077, 0x4a4440, 0x8a3b32, 0xd9ccb4]), 0.66), { bottom: false, sides: false });
          }
        } else {                                                 // framed feature panel
          equad(lit, ce, u0 + 0.3, u1 - 0.3, 1.2, 3.4, 0.06, C(pick(south ? sk.tones : [BRONZE, 0x8a3b32]), 0.6));
        }
        const q = at(ce, (u0 + u1) / 2, 0, 1.15), cx = q[0], cz = q[2];
        if (i % 2 === 0) {                                       // display table
          const hx = Math.abs(ce.tx) * 0.8 + Math.abs(ce.nx) * 0.4, hz = Math.abs(ce.tz) * 0.8 + Math.abs(ce.nz) * 0.4;
          lit.shaded(cx - hx, cx + hx, 0.82, 0.9, cz - hz, cz + hz, C(south ? 0xb48a60 : 0x8a6040));
          lit.shaded(cx - hx * 0.6, cx + hx * 0.6, GROUND, 0.82, cz - hz * 0.6, cz + hz * 0.6, C(0x55504a));
          for (let k = -1; k <= 1; k++) { const x = cx + ce.tx * k * 0.45, z = cz + ce.tz * k * 0.45; lit.shaded(x - 0.13, x + 0.13, 0.9, 1.0 + rng() * 0.22, z - 0.13, z + 0.13, C(pick([0xf0ece2, 0xd8584a, 0x3f7fa8, 0xe7b23c]))); }
        } else figure(ce, (u0 + u1) / 2, GROUND, 1.45, pick(south ? sk.tones : [0x8a3b32, 0xbfa077, 0x39434b]));
        lit.flat(cx - 0.7, cx + 0.7, cz - 0.09, cz + 0.09, SOFFIT - 0.02, C(0xfff0d4, 0.85), -1);
      }
      // light spilling on the paving
      if (open) for (let u = 3; u < L - 2; u += 5.5) {
        const q = at(e, u, 0, 1.1), x = q[0], z = q[2], rx = 2.6 * Math.abs(e.tx) + 1.7 * Math.abs(e.nx), rz = 2.6 * Math.abs(e.tz) + 1.7 * Math.abs(e.nz);
        K.pool(x, z, rx, rz, south ? 0xffc47e : 0xffaa58, 0.7);
      }
    });
  }
}
