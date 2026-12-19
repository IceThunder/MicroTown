// Religious landmarks (Chinese Taoist & Buddhist temples): shrine (道观), temple (寺庙).
import { PAD, C, pad, hollowMass } from "./helpers.js";
import { T } from "./kit.js";

// ---------------- Chinese temple kit (Taoist 道观 / Buddhist 寺庙) ----------------
const RED = 0xc23020, STONE = 0xc9c4b8, GOLD = 0xd8b04a, BLUEG = 0x2f6f66, DOOR = 0x4a2a1a;
const GREY_T = 0x454a4c, GREEN_T = 0x3b524b, YEL_T = 0xd6a838, YWALL = 0xdcae3c, RWALL = 0xb83024;

// hanging round red lantern (lit at night)
function lantern(k, x, y, z, s = 1, light = false) {
  k.box(x, y + 0.55 * s, z, 0.08, 0.5 * s, 0.08, 0x3a2a1a);
  k.geo(T.sphere(), x, y + 0.1 * s, z, 0.45 * s, 0.5 * s, 0.45 * s, 0, 0xff3a24, 'neon');
  k.box(x, y - 0.5 * s, z, 0.14, 0.5 * s, 0.14, GOLD);
  if (light) k.pool(x, z, 3.2 * s, 0xff7a40);
}
function lanternRow(k, x0, z0, x1, z1, y, n, s = 1, lightEvery = 0) {
  for (let i = 0; i < n; i++) {
    const t = n === 1 ? 0.5 : i / (n - 1);
    lantern(k, x0 + (x1 - x0) * t, y, z0 + (z1 - z0) * t, s, lightEvery && i % lightEvery === 0);
  }
}
// wall run along x or z (axis-aligned), with dark tile cap
function wallRun(k, x1, z1, x2, z2, body, h = 3.2, cap = GREY_T) {
  const alongX = Math.abs(x2 - x1) >= Math.abs(z2 - z1);
  const len = Math.hypot(x2 - x1, z2 - z1), cx = (x1 + x2) / 2, cz = (z1 + z2) / 2;
  const wx = alongX ? len : 0.7, wz = alongX ? 0.7 : len;
  k.box(cx, PAD, cz, wx, 0.5, wz, 0x8d887c);                // stone plinth (slightly wider via cap below)
  k.box(cx, PAD + 0.5, cz, wx, h - 0.5, wz, body);
  k.box(cx, PAD + h, cz, alongX ? len + 0.2 : 1.3, 0.35, alongX ? 1.3 : len + 0.2, cap, 0, 0x2c3032); // tile cap
  k.box(cx, PAD + h + 0.35, cz, alongX ? len : 0.7, 0.2, alongX ? 0.7 : len, cap);
}
function balustrade(k, x, z, w, d, y, gap = 0) {
  const hw = w / 2, hd = d / 2, H = 0.9, S = 0xe4e0d6;
  const run = (x1, z1, x2, z2) => {
    const len = Math.hypot(x2 - x1, z2 - z1); if (len < 0.5) return;
    const ax = Math.abs(x2 - x1) >= Math.abs(z2 - z1);
    k.box((x1 + x2) / 2, y + H, (z1 + z2) / 2, ax ? len : 0.3, 0.16, ax ? 0.3 : len, S);
    k.box((x1 + x2) / 2, y + 0.15, (z1 + z2) / 2, ax ? len : 0.22, 0.5, ax ? 0.22 : len, 0xb9b4a8);
    const n = Math.max(1, Math.round(len / 2.4));
    for (let i = 0; i <= n; i++) k.box(x1 + (x2 - x1) * i / n, y, z1 + (z2 - z1) * i / n, 0.28, H, 0.28, S);
  };
  run(x - hw, z - hd, x + hw, z - hd); run(x - hw, z - hd, x - hw, z + hd); run(x + hw, z - hd, x + hw, z + hd);
  if (gap) { run(x - hw, z + hd, x - gap / 2, z + hd); run(x + gap / 2, z + hd, x + hw, z + hd); } else run(x - hw, z + hd, x + hw, z + hd);
}
// Chinese hall: stone platform, red columns, painted beam, hip-gable (歇山) roof; double = two stacked eaves
function hall(k, x, z, w, d, o = {}) {
  const { base = 1.2, wh = 5, wall = RWALL, roof = GREEN_T, double = false, lift = 1.3, lanterns = 0, stairs = true } = o;
  const by = PAD + base, hw = w / 2, hd = d / 2;
  k.box(x, PAD, z, w + 5, base, d + 5, STONE, 0, 0xd8d3c6);
  balustrade(k, x, z, w + 4, d + 4, by, stairs ? Math.min(7, w * 0.4) : 0);
  if (stairs) { k.box(x, PAD, z + hd + 3.2, Math.min(6, w * 0.35), base * 0.5, 1.6, 0xd2cdc0); k.box(x, PAD, z + hd + 2.7, Math.min(6, w * 0.35) - 0.4, base * 0.8, 1.2, 0xd8d3c6); }
  k.box(x, by, z, w, wh, d, wall);
  const n = Math.max(3, Math.round(w / 3.4));
  for (let i = 0; i <= n; i++) k.cyl(x - hw + w * i / n, by, z + hd + 0.55, 0.3, wh, RED, 8);   // front colonnade
  k.box(x, by + wh - 0.9, z + hd + 0.55, w + 0.8, 0.9, 0.6, BLUEG);                              // painted architrave
  k.box(x, by + wh - 0.35, z + hd + 0.55, w + 0.9, 0.15, 0.65, GOLD);
  k.box(x, by, z + hd + 0.02, w * 0.5, wh - 1.0, 0.15, DOOR);                                    // lattice doors
  k.box(x, by, z + hd + 0.1, 0.12, wh - 1.0, 0.1, GOLD);
  const ew = w + 4.6, ed = d + 4.6;
  k.hipRoof(x, by + wh, z, ew, ed, double ? 2.6 : 3.0, roof, lift);
  if (double) {
    const uw = w * 0.62, ud = d * 0.58, uy = by + wh + 1.0;
    k.box(x, uy, z, uw, 3.6, ud, wall);
    for (let i = 0; i <= 4; i++) k.cyl(x - uw / 2 + uw * i / 4, uy, z + ud / 2 + 0.4, 0.24, 3.0, RED, 8);
    k.box(x, uy + 3.0, z + ud / 2 + 0.4, uw + 0.6, 0.6, 0.5, BLUEG);
    k.hipRoof(x, uy + 3.6, z, uw + 4.2, ud + 4.2, 3.2, roof, lift);
    const ry = uy + 3.6 + 3.2, rl = Math.max(0, (uw - ud) / 2);
    for (const sx of [-1, 1]) k.box(x + sx * (rl + 0.3), ry - 0.3, z, 0.9, 1.6, 0.9, GOLD);        // chiwen ridge ends
    k.cyl(x, ry - 0.2, z, 0.35, 2.2, GOLD, 6, 0.3); k.ball(x, ry + 2.2, z, 0.5, GOLD);
    if (lanterns) lanternRow(k, x - hw - 1.5, z + hd + 3.4, x + hw + 1.5, z + hd + 3.4, by + wh - 3.3, lanterns, 0.9, 3);
  } else {
    const ry = by + wh + 3.0, rl = Math.max(0, (ew - ed) / 2);
    for (const sx of [-1, 1]) k.box(x + sx * rl, ry - 0.3, z, 0.7, 1.1, 0.7, GOLD);
    if (lanterns) lanternRow(k, x - hw - 1, z + hd + 3.0, x + hw + 1, z + hd + 3.0, by + wh - 3.2, lanterns, 0.8, 3);
  }
}
// bell / drum tower: square, two-storey
function tower(k, x, z, roof, wall = RWALL) {
  k.box(x, PAD, z, 8.4, 1.0, 8.4, STONE);
  k.box(x, PAD + 1.0, z, 6.4, 4.6, 6.4, wall);
  k.box(x, PAD + 1.0, z + 3.25, 2.4, 3.2, 0.15, DOOR);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.cyl(x + sx * 3.4, PAD + 1.0, z + sz * 3.4, 0.28, 4.6, RED, 8);
  k.hipRoof(x, PAD + 5.6, z, 11, 11, 2.2, roof, 1.1);
  k.box(x, PAD + 6.6, z, 4.6, 3.0, 4.6, wall);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.cyl(x + sx * 2.5, PAD + 6.6, z + sz * 2.5, 0.22, 3.0, RED, 8);
  k.box(x, PAD + 7.4, z, 2.0, 1.4, 4.7, 0x3a2a1a, 0, null); // open bay
  k.hipRoof(x, PAD + 9.6, z, 8.6, 8.6, 2.8, roof, 1.1);
  k.ball(x, PAD + 12.6, z, 0.45, GOLD);
  lantern(k, x, PAD + 4.2, z + 3.8, 0.8, true);
}
// large bronze incense burner (香炉/鼎)
function censer(k, x, z, s = 1) {
  const BR = 0x6f5a2a, BR2 = 0x8a7236;
  k.box(x, PAD, z, 5 * s, 0.9, 5 * s, STONE, 0, 0xd8d3c6);
  k.box(x, PAD + 0.9, z, 3.8 * s, 0.5, 3.8 * s, 0xb9b4a8);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.cyl(x + sx * 1.1 * s, PAD + 1.4, z + sz * 1.1 * s, 0.22 * s, 1.1 * s, BR, 6);
  k.cyl(x, PAD + 2.4 * s, z, 1.7 * s, 1.9 * s, BR, 12, 1.15);
  k.cyl(x, PAD + 4.3 * s, z, 1.5 * s, 0.4 * s, BR2, 12, 0.9);
  k.cyl(x, PAD + 4.7 * s, z, 1.0 * s, 1.0 * s, BR, 10, 0.55);
  k.ball(x, PAD + 5.9 * s, z, 0.4 * s, GOLD);
  for (const sx of [-1, 1]) k.box(x + sx * 1.75 * s, PAD + 3.9 * s, z, 0.3 * s, 1.1 * s, 0.7 * s, BR2);
  k.pool(x, z, 3.5 * s, 0xff9050);
}
// Chinese multi-storey octagonal pagoda (宝塔)
function pagoda(k, x, z, tiers = 7) {
  const BODY = 0xe0784a, EAVE = 0x5c6366;
  k.cyl(x, PAD, z, 7.6, 1.0, STONE, 8);
  k.cyl(x, PAD + 1.0, z, 6.4, 1.2, 0xd8d3c6, 8);
  k.cyl(x, PAD + 2.2, z, 5.6, 0.4, 0xb9b4a8, 8);
  let y = PAD + 2.6;
  k.cyl(x, y, z, 4.4, 3.8, BODY, 8); // tall first storey
  k.cyl(x, y + 3.8, z, 5.6, 0.9, EAVE, 8, 0.6);
  y += 4.7;
  for (let i = 1; i < tiers; i++) {
    const r = 3.9 - i * 0.36, h = 2.9 - i * 0.08;
    k.cyl(x, y, z, r + 0.5, 0.35, 0xb9b4a8, 8);           // balcony
    k.cyl(x, y + 0.35, z, r, h - 0.35, i % 2 ? BODY : 0xe8c080, 8);
    k.cyl(x, y + h, z, r + 1.1, 0.6, EAVE, 8, 0.6);      // upturned-looking eave
    y += h + 0.8;
  }
  k.cyl(x, y - 0.3, z, 0.3, 6.5, GOLD, 6, 0.5);
  for (let i = 0; i < 4; i++) k.cyl(x, y + 0.8 + i * 1.0, z, 0.9 - i * 0.15, 0.3, GOLD, 8);
  k.ball(x, y + 5.8, z, 0.4, GOLD);
  lantern(k, x, PAD + 6.8, z + 5.6, 0.9, true);
}
function trees(k, n, w, d, skip, hexes) {
  for (let i = 0; i < n; i++) {
    const t = k.rng() * 4, m = 2 + k.rng() * 9;
    let x, z;
    if (t < 1) { x = -w / 2 + m; z = -d / 2 + k.rng() * d; } else if (t < 2) { x = w / 2 - m; z = -d / 2 + k.rng() * d; }
    else if (t < 3) { x = -w / 2 + k.rng() * w; z = -d / 2 + m; } else { x = -w / 2 + k.rng() * w; z = d / 2 - m; }
    if (skip(x, z)) continue;
    k.tree(x, z, 1.1 + k.rng() * 0.6, hexes[Math.floor(k.rng() * hexes.length)]);
  }
}
const CYPRESS = [0x2f5a3a, 0x37663f, 0x2b5236];

// ---------------- Taoist temple 道观 ----------------
export function shrine(k, L) {
  const { w, d } = L;
  pad(k, L, 0xc9c4b6);
  k.flat(0, 0, w - 10, d - 10, PAD + 0.03, 0xb9b4a8);        // courtyard paving
  k.flat(0, 2, 7, d - 14, PAD + 0.06, 0xdcd6c6);             // central axis path
  const fz = d / 2 - 6, hx = w / 2 - 6;
  // 牌坊 / 山门 (three-bay red-lacquer archway) in the front wall gap
  const PZ = fz;
  for (const px of [-8.5, -3, 3, 8.5]) {
    k.box(px, PAD, PZ, 1.5, 1.0, 1.5, STONE);
    k.cyl(px, PAD + 1.0, PZ, 0.5, Math.abs(px) < 5 ? 8 : 6.6, RED, 8);
  }
  k.box(0, PAD + 8.0, PZ, 18.6, 0.7, 0.9, BLUEG);
  k.box(0, PAD + 7.3, PZ, 18.0, 0.5, 0.7, RED);
  k.box(0, PAD + 6.4, PZ, 6.2, 0.45, 0.6, RED);
  for (const sx of [-1, 1]) k.box(sx * 5.8, PAD + 5.7, PZ, 5.8, 0.4, 0.5, RED);
  k.box(0, PAD + 6.9, PZ, 6.0, 1.6, 0.25, 0x2a1a12);          // plaque board backing
  k.hipRoof(0, PAD + 8.7, PZ, 9.4, 3.8, 2.4, GREEN_T, 1.1);
  for (const sx of [-1, 1]) k.hipRoof(sx * 6.2, PAD + 7.8, PZ, 6.4, 3.2, 1.8, GREEN_T, 0.9);
  k.ball(0, PAD + 11.5, PZ, 0.45, GOLD);
  k.sign(L.jp, '', 'wood', 0, PAD + 6.9, PZ + 0.3, 5.6, 1.3, 0, true);
  lantern(k, -6, PAD + 5.6, PZ + 0.8, 1.0, true); lantern(k, 6, PAD + 5.6, PZ + 0.8, 1.0, true);
  // enclosure: red walls, dark tile caps
  wallRun(k, -hx, -d / 2 + 5, hx, -d / 2 + 5, RWALL);
  wallRun(k, -hx, -d / 2 + 5, -hx, fz, RWALL); wallRun(k, hx, -d / 2 + 5, hx, fz, RWALL);
  wallRun(k, -hx, fz, -10.5, fz, RWALL); wallRun(k, 10.5, fz, hx, fz, RWALL);
  // 灵官殿 (gate hall)
  hall(k, 0, 24, 16, 8, { wh: 4.6, roof: GREEN_T, stairs: false, lanterns: 5 });
  // 太极 on the courtyard + 香炉
  k.disc(0, 8, 3.4, 3.4, PAD + 0.1, 0x2b2b2e, 0.03); k.disc(0, 8, 2.9, 2.9, PAD + 0.16, 0xe8e4da, 0.03);
  k.disc(0, 7.0, 1.45, 1.45, PAD + 0.22, 0x2b2b2e, 0.03);
  censer(k, 0, 13, 1.1);
  // 三清殿 (main hall, double eave on raised platform)
  hall(k, 0, -12, 26, 16, { base: 1.8, wh: 6, roof: GREEN_T, double: true, lanterns: 7 });
  // 后殿
  hall(k, 0, -38, 16, 9, { base: 1.0, wh: 4.6, roof: GREEN_T, stairs: false });
  // side halls (east / west) forming the courtyard
  for (const sx of [-1, 1]) {
    hall(k, sx * 27, 2, 8, 14, { base: 0.8, wh: 4.2, roof: GREEN_T, stairs: false });
    hall(k, sx * 27, -22, 8, 14, { base: 0.8, wh: 4.2, roof: GREEN_T, stairs: false });
    tower(k, sx * 21, 22, GREEN_T);       // bell (W) & drum (E) towers
  }
  lanternRow(k, -hx + 1.5, fz - 4, -hx + 1.5, -24, PAD + 3.0, 6, 0.8, 3);
  lanternRow(k, hx - 1.5, fz - 4, hx - 1.5, -24, PAD + 3.0, 6, 0.8, 3);
  // cypress / pine
  trees(k, 55, w, d, (x, z) => Math.abs(x) < 14 && z > -50, CYPRESS);
  for (let i = 0; i < 14; i++) { const x = (k.rng() < 0.5 ? -1 : 1) * (12 + k.rng() * 8), z = -2 + k.rng() * 30; if (Math.abs(x) > 15 && z > 18) continue; k.tree(x, z, 1.0 + k.rng() * 0.4, null); }
  for (const sx of [-1, 1]) for (let i = 0; i < 3; i++) k.tree(sx * 11, 12 - i * 14, 1.5, CYPRESS[i % 3]);
}

// ---------------- Buddhist temple 中式寺庙 ----------------
export function temple(k, L) {
  const { w, d } = L;
  pad(k, L, 0xcbc5b5);
  k.flat(0, 0, w - 14, d - 14, PAD + 0.03, 0xbdb7aa);       // courtyard
  k.flat(0, 2, 7, d - 12, PAD + 0.06, 0xdcd6c6);            // central path
  const hx = w / 2 - 3, hz = d / 2 - 3, gz = d / 2 - 3;
  // 山门 with three openings
  k.box(0, PAD, gz, 22, 1.0, 8, STONE);
  k.box(0, PAD + 1.0, gz, 20, 5.4, 6, YWALL);
  for (const ax of [-6.2, 0, 6.2]) {
    k.box(ax, PAD + 1.0, gz + 3.02, ax ? 3.6 : 4.6, ax ? 3.6 : 4.4, 0.2, 0x3a2418);   // door leaves
    k.box(ax, PAD + 1.0 + (ax ? 3.6 : 4.4), gz + 3.04, ax ? 4.4 : 5.4, 0.4, 0.3, 0x8d887c);
  }
  for (const px of [-10, -3.1, 3.1, 10]) k.cyl(px, PAD + 1.0, gz + 3.6, 0.32, 5.4, RED, 8);
  k.box(0, PAD + 5.4, gz + 3.6, 21, 0.8, 0.6, BLUEG);
  k.hipRoof(0, PAD + 6.4, gz, 26, 11, 3.8, GREY_T, 1.5);
  k.box(0, PAD + 9.2, gz, 8, 0.8, 0.8, GOLD);
  for (const sx of [-1, 1]) k.box(sx * 7.6, PAD + 9.6, gz, 0.8, 1.2, 0.8, GOLD);
  k.sign(L.jp, '', 'wood', 0, PAD + 7.4, gz + 5.3, 9, 1.6, 0, false);
  lanternRow(k, -11, gz + 4.5, 11, gz + 4.5, PAD + 5.0, 6, 1.0, 2);
  // 黄墙 enclosure with grey tile caps
  wallRun(k, -hx, -hz, hx, -hz, YWALL, 3.4);
  wallRun(k, -hx, -hz, -hx, hz, YWALL, 3.4); wallRun(k, hx, -hz, hx, hz, YWALL, 3.4);
  wallRun(k, -hx, hz, -13, hz, YWALL, 3.4); wallRun(k, 13, hz, hx, hz, YWALL, 3.4);
  // 天王殿
  hall(k, 0, 22, 18, 9, { base: 1.0, wh: 5, wall: RWALL, roof: GREY_T, stairs: false, lanterns: 5 });
  // 香炉
  censer(k, 0, 9, 1.2);
  // 大雄宝殿 (double eave, golden roof)
  hall(k, 0, -14, 30, 18, { base: 2.0, wh: 6.4, wall: RWALL, roof: YEL_T, double: true, lanterns: 8, lift: 1.6 });
  // 钟楼 / 鼓楼, 配殿
  tower(k, -20, 22, GREY_T, YWALL); tower(k, 20, 22, GREY_T, YWALL);
  for (const sx of [-1, 1]) {
    hall(k, sx * 31, -2, 8, 14, { base: 0.8, wh: 4.2, wall: YWALL, roof: GREY_T, stairs: false });
    hall(k, sx * 31, -22, 8, 14, { base: 0.8, wh: 4.2, wall: YWALL, roof: GREY_T, stairs: false });
  }
  // 宝塔
  pagoda(k, 0, -40, 7);
  // ginkgo (golden) + cypress
  for (const sx of [-1, 1]) for (let i = 0; i < 3; i++) k.tree(sx * 14, 12 - i * 11, 1.5, 0xe0bb3a);
  k.tree(-24, 10, 1.6, 0xe0bb3a); k.tree(24, 10, 1.6, 0xe0bb3a);
  trees(k, 50, w, d, (x, z) => Math.abs(x) < 14 && z > -50 || (Math.abs(x) < 11 && Math.abs(z + 40) < 12), [...CYPRESS, 0xdcb83a]);
}
