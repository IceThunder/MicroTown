// Commercial & parking landmarks: bank, shoppingMall, departmentStore, supermarket, convenienceStore, parkingGarage, parkingLot.
import { bi } from "../../core/i18n.js";
import { PAD, ASPH, PAINT, C, pad, fence, fenceRect, treeRow, treeRect, bays, flagPole, lamp, AC, noRec, hollowMass } from "./helpers.js";

// ---------------- Bank ----------------
export function bank(k, L) {
  const { w, d } = L;
  const fl = Math.max(3, L.floors || 4);
  pad(k, L, 0xc6c2b8);
  const bw = Math.min(w - 4, 40), bd = Math.min(d - 8, 36);
  const z0 = -d / 2 + bd / 2 + 2;
  k.box(0, PAD, z0, bw, 5, bd, 0x8c8478, 0, 0x6c675d);             // stone base
  k.fbox('C', 0, PAD + 5, z0, bw - 2, bd - 2, Math.max(1, fl - 1), 3.9, 0xd9e4eb, 0x7a7f84);
  k.box(0, PAD, z0 + bd / 2 + 0.5, bw - 6, 3.6, 0.3, 0x2c3a46);   // ground glass
  for (let i = -2; i <= 2; i++) k.cyl(i * (bw - 8) / 4, PAD, z0 + bd / 2 + 1.2, 0.35, 5, 0xd8d3c6, 8);
  k.box(0, PAD + 4.9, z0 + bd / 2 + 1.2, bw - 4, 0.5, 2.2, 0xd8d3c6);
  k.sign(L.jp, L.en.toUpperCase().slice(0, 20), 'dark', 0, PAD + 6.6, z0 + bd / 2 + 1.0, Math.min(bw - 6, 16), Math.min(bw - 6, 16) / 8, 0, false);
  k.sign(L.jp, '', 'dark', 0, PAD + 5 + (fl - 1) * 3.9 + 2.6, z0 + bd / 2 - 1, 11, 1.4, 0, true);
  k.flat(0, d / 2 - 3, w - 2, 5, PAD + 0.03, 0xdad6ca);
  k.car(-w / 4, d / 2 - 2.5, Math.PI / 2, 0x222428); k.tree(w / 2 - 3, d / 2 - 3, 0.6); k.tree(-w / 2 + 3, d / 2 - 3, 0.6);
}

// ---------------- Shopping mall ----------------
export function shoppingMall(k, L) {
  const { w, d } = L;
  const HO = L.hollow;   // hollow (walk-in) mall: the main box is the shell + interior (src/hollow/city/public.js); roof deck, signs, screens stay
  pad(k, L, 0xbfbcb3);
  const bw = HO ? HO.cfg.W - 1 : w - 14, bd = HO ? HO.cfg.D - 1 : 50, bz = HO ? HO.zc : -d / 2 + 4 + bd / 2, H = HO ? HO.yb + HO.Htot - PAD : 12.5;
  const fz = bz + bd / 2;
  if (HO) hollowMass(k, L);
  else {
  k.box(0, PAD, bz, bw, H, bd, 0xf0eee6, 0, 0xc8c8c4);
  k.box(0, PAD + 7.4, bz, bw + 0.2, 1.6, bd + 0.2, 0xb0147a);       // brand band
  k.box(0, PAD + 4.2, bz + bd / 2 + 0.2, bw - 2, 0.4, 0.5, 0xd8d6cf);
  // roof-deck parapets
  k.box(0, PAD + H, bz - bd / 2 + 0.3, bw, 1.2, 0.5, 0xe0ded6); k.box(0, PAD + H, fz - 0.3, bw, 1.2, 0.5, 0xe0ded6);
  k.box(-bw / 2 + 0.3, PAD + H, bz, 0.5, 1.2, bd, 0xe0ded6); k.box(bw / 2 - 0.3, PAD + H, bz, 0.5, 1.2, bd, 0xe0ded6);
  }
  // rooftop parking (the roof deck is walled by the shell parapet when hollow; decorative only)
  noRec(k, () => {
  bays(k, -bw / 2 + 5, bz - bd / 2 + 6, Math.floor((bw - 10) / 2.5), 2, 2.5, 5, 0.55, 0, { base: H, asph: true });
  bays(k, -bw / 2 + 5, bz + 2, Math.floor((bw - 10) / 2.5), 2, 2.5, 5, 0.55, 0, { base: H, asph: false });
  k.flat(0, bz - 4, bw - 6, 4, ASPH + H, C.asph);
  for (let i = -3; i <= 3; i++) { k.cyl(i * 12, PAD + H, bz - 10, 0.1, 6, 0x666a70, 5); k.box(i * 12, PAD + H + 6, bz - 10, 1, 0.12, 0.4, 0x666a70); }
  });
  if (!HO) {
  // ramp along front facade
  const rx0 = -bw / 2 + 4, rx1 = rx0 + 46;
  k.quad('solid', [[rx0, PAD + 0.1, fz + 1.5], [rx1, PAD + H, fz + 1.5], [rx1, PAD + H, fz + 6.5], [rx0, PAD + 0.1, fz + 6.5]], [0, -5, fz + 4], 0x6c6e72);
  k.quad('solid', [[rx0, PAD, fz + 6.5], [rx1, PAD, fz + 6.5], [rx1, PAD + H, fz + 6.5], [rx1, PAD + H, fz + 6.5]], [0, 3, fz], 0xcfccc2);
  k.quad('solid', [[rx0, PAD, fz + 1.5], [rx1, PAD, fz + 1.5], [rx1, PAD + H, fz + 1.5], [rx1, PAD + H, fz + 1.5]], [0, 3, fz + 3], 0xcfccc2);
  // main entrance
  k.fbox('C', 24, PAD, fz + 4, 30, 8, 1, 6, 0xdce7ee, 0xf0eee6, { par: false });
  k.box(24, PAD + 6, fz + 5, 34, 0.5, 14, 0xf0eee6);
  }
  k.sign(L.jp, L.en.toUpperCase(), 'mall', 0, PAD + H + 4, fz - 0.3, 44, 5.5, 0, true);
  k.sign(L.jp, '', 'mall', HO ? 0 : 24, HO ? PAD + H - 3 : PAD + 9.2, fz + 0.5, 20, 2.5, 0, false);
  // LED screens on both side walls and a neon outline along the roof edge
  k.screen(bw / 2 + 0.14, PAD + 4.2, bz, bd - 8, 4.6, Math.PI / 2, 0.3, 0);
  k.screen(-bw / 2 - 0.14, PAD + 4.2, bz, bd - 8, 4.6, -Math.PI / 2, 0.7, 0.6);
  k.box(0, PAD + H + 0.1, fz + 0.1, bw - 2, 0.22, 0.22, 0xff4fb0, 0, null, 'neon');
  k.box(-20, PAD + H, fz - 0.4, 0.5, 8, 0.5, 0x777b80); k.box(20, PAD + H, fz - 0.4, 0.5, 8, 0.5, 0x777b80);
  // surface parking
  const z0 = fz + 11;
  const cols = Math.floor((w - 8) / 2.5);
  for (let p = 0; p < 2; p++) {
    const zz = z0 + p * 17;
    if (zz + 10 < d / 2 - 1) bays(k, -(cols - 1) * 1.25, zz, cols, 2, 2.5, 5, 0.6, 0, { asph: true });
  }
  for (let i = 0; i < 6; i++) k.tree(-w / 2 + 4 + i * 16, d / 2 - 3, 0.8);
  k.car(HO ? w / 2 - 3 : w / 2 - 6, bz, 0, 0xffffff, 'boxTruck');
}

// ---------------- Department store ----------------
export function departmentStore(k, L) {
  const { w, d } = L;
  const HO = L.hollow;   // hollow (walk-in) department store: 2 walkable floors + 4 closed storeys above (src/hollow/city/public.js)
  const fl = Math.max(6, L.floors || 8);
  pad(k, L, 0xc4c0b6);
  const bw = w - 6, bd = d - 8;
  if (HO) {
    const top = HO.yb + HO.Htot, zf = HO.zf, ex = HO.cfg.W / 2 - 0.5;
    hollowMass(k, L);
    noRec(k, () => {
      k.box(0, 9.0, zf + 0.2, HO.cfg.W - 1, 0.8, 0.4, 0xb0141c);
      k.sign(L.jp, L.en.toUpperCase().slice(0, 24), 'dark', 0, 7.6, zf + 0.3, HO.cfg.W - 10, (HO.cfg.W - 10) / 8, 0, false);
      k.screen(0, 13.2, zf + 0.14, 26, 5, 0, 0.6, 0.1);                                 // LED screen on the podium front
      for (const sx of [-1, 1]) k.box(sx * ex, 0.2, zf + 0.1, 0.22, top - 0.2, 0.22, 0xff3fa0, 0, null, 'neon');
      k.box(0, top - 0.2, zf + 0.1, HO.cfg.W - 1, 0.22, 0.22, 0x52e6ff, 0, null, 'neon');
      k.sign(L.jp, L.en.toUpperCase().slice(0, 24), 'red', 0, top + 2.6, zf - 6, 20, 2.5, 0, true);
      k.box(-8, top, zf - 6, 0.4, 2.5, 0.4, 0x777b80); k.box(8, top, zf - 6, 0.4, 2.5, 0.4, 0x777b80);
      for (let i = 0; i < 4; i++) AC(k, -10 + i * 6, top + 0.6, HO.zc - 8);
    });
  } else {
  k.fbox('B', 0, PAD, -1, bw, bd, 4, 4.4, 0xe9dfd0, 0x8c9094);
  k.fbox('C', 0, PAD + 17.6, -4, bw - 8, bd - 10, fl - 4, 4.4, 0xdfe6eb, 0x80858a);
  k.box(0, PAD + 17.0, -1 + bd / 2 + 0.2, bw + 0.3, 0.8, 0.4, 0xb0141c);
  k.box(0, PAD, bd / 2 - 1 + 1.5, bw - 6, 4.0, 3, 0xcfc6b2);
  k.sign(L.jp, L.en.toUpperCase().slice(0, 24), 'dark', 0, PAD + 15.2, bd / 2 - 1 + 0.35, bw - 8, (bw - 8) / 8, 0, false);
  // LED screen on the podium front; neon outline on the tower corners and top
  k.screen(-6, PAD + 8.6, bd / 2 - 1 + 0.14, 30, 6.4, 0, 0.6, 0.1);
  const tz = -4 + (bd - 10) / 2 + 0.2, tw = (bw - 8) / 2, tTop = PAD + fl * 4.4;
  for (const sx of [-1, 1]) k.box(sx * tw, PAD + 17.6, tz, 0.22, (fl - 4) * 4.4, 0.22, 0xff3fa0, 0, null, 'neon');
  k.box(0, tTop - 0.2, tz, bw - 8, 0.22, 0.22, 0x52e6ff, 0, null, 'neon');
  const top = PAD + fl * 4.4;
  k.sign(L.jp, L.en.toUpperCase().slice(0, 24), 'red', 0, top + 2.6, bd / 2 - 8, 20, 2.5, 0, true);
  k.box(-8, top, bd / 2 - 8, 0.4, 2.5, 0.4, 0x777b80); k.box(8, top, bd / 2 - 8, 0.4, 2.5, 0.4, 0x777b80);
  for (let i = 0; i < 4; i++) AC(k, -10 + i * 6, top + 0.9, -8);
  }
  k.tree(-w / 2 + 2, d / 2 - 2, 0.6); k.tree(w / 2 - 2, d / 2 - 2, 0.6);
}

// ---------------- Supermarket ----------------
export function supermarket(k, L) {
  const { w, d } = L;
  pad(k, L, 0xbfbbb0);
  const bw = w - 4, bd = 11, z0 = -d / 2 + bd / 2 + 1.5;
  k.fbox('B', 0, PAD, z0, bw, bd, 1, 4.6, 0xf2efe4, 0x8e9094);
  k.box(0, PAD + 3.2, z0 + bd / 2 + 0.1, bw + 0.1, 1.5, 0.3, 0xe8730e);
  k.sign(L.jp, 'SUPERMARKET', 'orange', 0, PAD + 3.95, z0 + bd / 2 + 0.3, bw - 2, (bw - 2) / 8, 0, false);
  for (let i = 0; i < 3; i++) AC(k, -4 + i * 4, PAD + 4.6, z0, 1);
  k.cyl(w / 2 - 2, PAD, d / 2 - 3, 0.12, 6.5, 0x666a70, 5);
  k.sign(L.jp, 'SUPER', 'orange', w / 2 - 2, PAD + 6.8, d / 2 - 3, 4.8, 0.8, 0, true);
  k.flat(0, d / 2 - 7.5, w - 2, 15, ASPH, C.asph);
  bays(k, -((Math.floor((w - 3) / 2.5)) - 1) * 1.25, d / 2 - 4.5, Math.floor((w - 3) / 2.5), 1, 2.5, 5, 0.55, 0, { asph: false, flip: true });
  k.car(0, z0 + bd / 2 + 10, 0, 0xffffff, 'boxTruck');
  k.tree(-w / 2 + 1.5, d / 2 - 1.5, 0.6);
}

// ---------------- Convenience store ----------------
const KONBINI = [[0xf08a1c, 0x1a8a3a], [0x1d5fb0, 0xffffff], [0x2a9a4a, 0x2a5fb0]];
export function convenienceStore(k, L) {
  const { w, d } = L;
  pad(k, L, 0xbdb9ae);
  const st = KONBINI[L.seed % 3];
  const bw = w - 7, bd = 8, z0 = -d / 2 + bd / 2 + 1.2;
  k.fbox('C', -1.5, PAD, z0, bw, bd, 1, 3.8, 0xf2f2ee, 0xdcdcd8, { par: false });
  k.box(-1.5, PAD + 3.1, z0, bw + 0.3, 0.55, bd + 0.3, st[0]);
  k.box(-1.5, PAD + 2.6, z0, bw + 0.32, 0.4, bd + 0.32, st[1]);
  k.box(-1.5, PAD + 3.8, z0, bw + 0.3, 0.3, bd + 0.3, 0xe8e8e4);
  k.cyl(w / 2 - 2, PAD, d / 2 - 3.5, 0.1, 7, 0x666a70, 5);
  k.sign(bi('便利店', '24h', 'コンビニ')[0], '24h', L.seed % 3 === 1 ? 'blue' : 'green', w / 2 - 2, PAD + 7.2, d / 2 - 3.5, 3.6, 0.45, 0, true);
  k.flat(0, d / 2 - 7, w - 2, 14, ASPH, C.asph);
  const cols = Math.floor((w - 3) / 2.5);
  bays(k, -(cols - 1) * 1.25, d / 2 - 4.2, cols, 1, 2.5, 5, 0.5, 0, { asph: false, flip: true });
  k.box(-w / 2 + 3, PAD, d / 2 - 9, 0.8, 1.7, 0.6, 0xd24a2a); // vending machine
}

// ---------------- Parking garage ----------------
export function parkingGarage(k, L) {
  const { w, d } = L;
  const fl = Math.max(3, Math.min(8, L.floors || 6)), fh = 3.0;
  pad(k, L, 0xbbb8ae);
  const bw = w - 6, bd = d - 6;
  const body = 0xd8d4c8, dark = 0x8d8a82;
  for (let i = 0; i < fl; i++) {
    const y = PAD + i * fh;
    k.box(0, y + fh - 0.35, 0, bw, 0.35, bd, body, 0, 0xa8a59c);
    // parapet band with gaps (louvers) on each side
    k.box(0, y + 0.0, bd / 2 - 0.15, bw, 1.05, 0.3, body); k.box(0, y + 0.0, -bd / 2 + 0.15, bw, 1.05, 0.3, body);
    k.box(bw / 2 - 0.15, y, 0, 0.3, 1.05, bd, body); k.box(-bw / 2 + 0.15, y, 0, 0.3, 1.05, bd, body);
    // dark void between slabs (recessed look)
    k.box(0, y + 1.05, 0, bw - 0.5, fh - 1.4, bd - 0.5, 0x3a3c3e);
    // cars
    const cols = Math.floor((bw - 4) / 2.5);
    for (let r = 0; r < 2; r++) for (let c = 0; c < cols; c++) if (k.rng() < 0.55)
      k.car(-(cols - 1) * 1.25 + c * 2.5, (r ? 1 : -1) * 6.5, r ? Math.PI : 0, null, 'car', y + 0.3);
  }
  // roof deck cars
  const ty = PAD + fl * fh;
  k.box(0, ty - 0.35, 0, bw, 0.35, bd, body);
  const cols = Math.floor((bw - 4) / 2.5);
  for (let r = 0; r < 2; r++) for (let c = 0; c < cols; c++) if (k.rng() < 0.6) k.car(-(cols - 1) * 1.25 + c * 2.5, (r ? 1 : -1) * 6.5, r ? Math.PI : 0, null, 'car', ty);
  k.box(0, ty - 0.35, bd / 2 - 0.15, bw, 1.2, 0.3, body); k.box(0, ty - 0.35, -bd / 2 + 0.15, bw, 1.2, 0.3, body);
  k.box(bw / 2 - 0.15, ty - 0.35, 0, 0.3, 1.2, bd, body); k.box(-bw / 2 + 0.15, ty - 0.35, 0, 0.3, 1.2, bd, body);
  // columns
  for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) k.box(i * bw / 4, PAD, j * bd / 4, 0.7, fl * fh, 0.7, dark);
  k.box(bw / 2 - 3, PAD, -bd / 2 + 3, 5, fl * fh + 3, 5, 0xc4c0b4);                // stair/elevator tower
  k.sign('P', L.jp, 'p', 0, ty + 2.8, bd / 2 - 0.1, 20, 2.5, 0, true);
  k.sign('P', '', 'p', 0, PAD + fh * 0.6 + 0.5, bd / 2 + 0.2, 8, 1, 0, false);
  k.box(0, PAD, bd / 2 + 1.5, 6, 0.6, 3, 0x6c6e72);
}

// ---------------- Surface parking lot ----------------
export function parkingLot(k, L) {
  const { w, d } = L;
  pad(k, L, 0xaaa79e);
  k.flat(0, 0, w - 1.5, d - 1.5, ASPH, C.asph);
  const cols = Math.floor((w - 3) / 2.5), x0 = -(cols - 1) * 1.25;
  const fill = L.liveParking ? 0 : 0.6;   // traffic-managed lots: bay lines only, real cars park there
  bays(k, x0, -d / 2 + 4.2, cols, 2, 2.5, 5, fill, 0, { asph: false });
  bays(k, x0, d / 2 - 4.2, cols, 1, 2.5, 5, fill, 0, { asph: false, flip: true });
  k.cyl(w / 2 - 1.5, PAD, d / 2 - 1.5, 0.08, 3, 0x666a70, 5);
  k.sign('P', bi('专用', 'PRIVATE', '月極')[0], 'p', w / 2 - 1.5, PAD + 3.1, d / 2 - 1.5, 2.4, 0.3, 0, true);
  fence(k, -w / 2 + 0.6, -d / 2 + 0.6, w / 2 - 0.6, -d / 2 + 0.6, 0x7d8a84, 1.2);
}
