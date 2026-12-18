// Transit stations (plan.transit): 'station' (LRT / metro) and 'interchange'.
//  L0 entrance hall (+z, door, street level) -> ticket machines (券売機) -> ticket gates (改札).
//  LRT station (elevated, above ground): concourse -> stairs / escalators UP -> L1 platform (glass roof + windows).
//  METRO station (underground, plan depth 12): L0 hall -> stairs / escalators DOWN -> L-1 concourse (-6 m) -> DOWN -> L-2 platform
//     (-12 m, platform screen doors, dark tracks). Levels sit at negative y (builder opt {down:true, S:6}).
//  INTERCHANGE: L0 hall + LRT platform (ground-level concourse side, glass roof) ; L-1 concourse / transfer (乗換); L-2 metro platform.
//  Interactables (kind ticket / board / alight) are listed in b.items and driven by station_ui.js.
import { t, nameOf, bt } from '../../core/i18n.js';
import { VolumeBuilder } from './builder.js';
import { TextSigns } from './station_text.js';

const hash = (s) => { let h = 2166136261; for (const ch of String(s)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return (h >>> 0) / 4294967295; };
const PALS = [
  { floor: 0xd0cdc4, wall: 0xe4e9ec, ceil: 0xf1efe8, bench: 0x7a5a3a },
  { floor: 0xb9bec3, wall: 0xcfd8de, ceil: 0xe4e8ea, bench: 0x3d5a7a },
  { floor: 0xcdbfa8, wall: 0xe8dfcf, ceil: 0xf3eee2, bench: 0x4a6b4a },
];
export const STATION_SIZE = { station: { W: 30, D: 60 }, interchange: { W: 50, D: 90 } };

export function buildTransitStation(W, D, door, station, transit) {
  const inter = station.mode === 'interchange';
  const mode = inter ? 'interchange' : (station.mode || 'lrt');
  const down = mode === 'metro' || inter;      // metro goes DOWN (levels 0, -1, -2); LRT-only stays above ground
  const levels = down || inter ? 3 : 2, H = 4.6, LV = down ? { S: 6, down: true } : {};
  const lines = (station.lineIds || []).map(id => (transit?.lines || []).find(l => l.id === id)).filter(Boolean);
  const pal = PALS[Math.floor(hash(door.id + '|' + station.id) * PALS.length)];
  const accent = lines[0]?.color ?? 0x2a7de1;
  const sname = nameOf(station) || t('st.station');
  const b = new VolumeBuilder(W, D, H, levels, LV);
  b.items = []; b.signs = new TextSigns(b);
  const T = b.signs, S = b.S;
  const ix = W / 2 - 1, iz = D / 2 - 1, x0 = -ix, x1 = ix, z0 = -iz, z1 = iz, gz = z1 - 14;
  const nextName = (m) => {
    const l = lines.find(q => q.mode === m) || lines[0];
    if (!l?.stationIds?.length) return t('st.terminus');
    const nid = l.stationIds[(l.stationIds.indexOf(station.id) + 1) % l.stationIds.length];
    return nameOf(transit.stations.find(s => s.id === nid)) || t('st.terminus');
  };
  b.meta = { station, mode, transit };
  const lrtTop = mode !== 'metro';
  b.shell({ floorHex: pal.floor, ceilHex: pal.ceil, wallHex: pal.wall, gate: 6, winEvery: 1e5, roofGlass: lrtTop, noFloor: down });
  const win = (lvl) => { b.oy = lvl * S; for (let z = -iz + 5; z < iz - 3; z += 8) { b.pane('x', -ix + 0.03, z, 5, 1.2, 2.2); b.pane('x', ix - 0.03, z, 5, 1.2, 2.2); } b.oy = 0; };
  win(0);

  // ---------- L0: entrance hall ----------
  T.add(bt('出口', 'EXIT', '出口'), '#1b7f4a', 0, 2.5, z1 - 0.3, 5, 0.6, 'z', -1);
  T.add(sname, '#1a4f8a', 0, 3.3, z1 - 0.3, 5, 0.7, 'z', -1);
  // ticket machines along both side walls
  for (const sx of [-1, 1]) for (let i = 0; i < 3; i++) {
    const z = z1 - 4 - i * 3, x = sx * (x1 - 0.9);
    b.box(x, z, 1.2, 1.0, 0, 1.6, 0x3a6ea5, { c: true });
    b.sign(x - sx * 0.62, 1.0, z, 0.06, 0.45, 0.7, 0xb0e0ff, 1.5);
    b.items.push({ id: `ticket${sx}${i}`, kind: 'ticket', label: t('st.buyTicket'), x: sx * (x1 - 2.4), z, level: 0, radius: 2.3 });
  }
  for (const sx of [-1, 1]) T.add(bt('售票机', 'Tickets', '券売機'), '#2a6ea5', sx * (x1 - 0.15), 2.5, z1 - 7.5, 5, 0.6, 'x', -sx);
  // ticket gates (改札)
  const nG = 7, gp = 1.7;
  for (let i = 0; i <= nG; i++) {
    const x = (i - nG / 2) * gp;
    b.box(x, gz, 0.5, 1.6, 0, 1.0, 0x8c9aa6, { c: true });
    if (i < nG) b.box(x + gp / 2, gz, 0.1, 0.1, 1.0, 0.1, i % 2 ? 0x40ff80 : 0xff4040, { k: 'light', m: 2 });
  }
  const fw = x1 - nG / 2 * gp;
  for (const sx of [-1, 1]) b.box(sx * (nG / 2 * gp + fw / 2), gz, fw, 0.3, 0, 1.5, 0x9aa7b1, { c: true });
  T.add(bt('检票口', 'Ticket Gates', '改札口'), '#1a4f8a', 0, 3.4, gz + 0.25, 7, 0.8, 'z', 1);
  T.add(bt('前往站台 ↑', 'Platforms ↑', 'ホームへ ↑'), '#1b7f4a', 0, 3.4, gz - 0.25, 7, 0.8, 'z', -1);
  T.add(bt('出口 ↑', 'Exit ↑', '出口 ↑'), '#1b7f4a', 0, 3.4, gz + 0.45, 4, 0.7, 'z', -1);

  // ---------- concourse ----------
  const cx = inter ? [-14, -7, -4] : [0, -7.5, 7.5];
  const concourse = (holes) => {
    const busy = (x, z, r) => holes.some(h => x > h.x0 - r && x < h.x1 + r && z > h.z0 - r && z < h.z1 + r);
    for (let x = x0 + 7; x < x1 - 3; x += 16) for (let z = z0 + 10; z < gz - 6; z += 16) if (!busy(x, z, 1.5)) b.box(x, z, 1.1, 1.1, 0, H, 0xd8d8d4, { c: true });
    for (const sx of [-1, 1]) {
      b.box(sx * (x1 - 3), z0 + 7, 4, 2.6, 0, 2.4, 0xe6a340, { c: true });
      T.add(bt('小卖部', 'Kiosk', '売店'), '#c97a1a', sx * (x1 - 3), 2.5, z0 + 7 + 1.35, 3.6, 0.55, 'z', 1);
      for (let z = gz - 8; z > z0 + 14; z -= 8) if (!busy(sx * (x1 - 1.4), z, 2)) b.box(sx * (x1 - 1.4), z, 1.0, 3, 0, 0.5, pal.bench, { c: true });
    }
    T.add(lines.map(l => nameOf(l)).join(' · ') || sname, '#' + (typeof accent === 'number' ? accent.toString(16).padStart(6, '0') : String(accent).replace('#', '')), 0, 2.2, z0 + 0.4, 8, 0.8, 'z', 1);
  };
  const lvlS = b.S, S6 = b.S, nE = Math.ceil(lvlS / 0.18), nS = Math.ceil(lvlS / 0.19);
  const runE = (nE - 1) * 0.32, runS = (nS - 1) * 0.3;     // horizontal run of one escalator / stair flight
  let a0 = gz - 3, zf1, platBack = a0 - 9;
  if (!down) {
    const holes1 = [
      b.stairs({ axis: 'z', a0, dir: -1, p: cx[0], w: 4, level: 0 }),
      b.escalator({ axis: 'z', a0, dir: -1, p: cx[1], level: 0, move: 1 }),
      b.escalator({ axis: 'z', a0, dir: -1, p: cx[2], level: 0, move: -1 }),
    ];
    concourse(holes1);
    zf1 = a0 + 1.5;
    b.slab(1, holes1, { rect: { x0, x1, z0, z1: zf1 }, edgeRails: ['+z'], hex: pal.floor });
    b.at(1, () => { for (const x of [cx[0], cx[1]]) T.add(bt('站台 ↑', 'Platform ↑', 'ホーム ↑ のりば'), '#1b7f4a', x, 3.4, zf1 - 1.6, 3, 0.6, 'z', -1); });
    b.at(0, () => T.add(bt('站台 ↑', 'Platform ↑', 'のりば ↑'), '#1b7f4a', cx[0], 3.5, gz - 4, 3.6, 0.6, 'z', 1));
    b.lightGridRect(x0 + 4, x1 - 4, z0 + 3, gz - 2, 10, 4, 0.8);
    b.at(1, () => b.lightGridRect(x0 + 6, x1 - 6, zf1 + 2, z1 - 2, 10, 4, 0.8));   // atrium over the hall
  }

  // ---------- platform area ----------
  const platform = (lvl, m, zb, zf) => {
    b.at(lvl, () => {
      const metro = m === 'metro', col = (lines.find(l => l.mode === m) || lines[0])?.color ?? accent;
      const pit = down && metro, yb = pit ? -0.9 : 0;                                              // underground tracks sit 0.9 m below the platform
      b.box(0, zb + 1.5, W - 2, 3, yb, 0.04, 0x2b2f35, { skip: 'd' });                            // track bed (dark)
      if (pit) b.box(0, zb + 3.0, W - 2, 0.1, yb, 0.9, 0x1d2025, { skip: 'd' });                   // platform lip
      for (const dz of [0.9, 2.1]) b.box(0, zb + dz, W - 2, 0.1, yb + 0.04, 0.06, 0x8e959c);       // rails
      if (metro) b.box(0, zb + 3.3, W - 2, 0.12, 0, 2.3, 0xbfe3f5, { k: 'glass', c: true });      // platform screen doors
      else b.box(0, zb + 3.3, W - 2, 0.12, 0, 1.0, 0xe0b000, { c: true });                        // safety fence
      b.box(0, zb + 4.0, W - 3, 0.3, 0, 0.03, 0xf2c200);                                          // safety line
      b.box(0, zb + 3.6, W - 4, 0.14, 0, 0.03, 0xffb000, { k: 'light', m: 1.5 });                 // train-approach strip
      b.box(0, zb + 0.2, W - 2, 0.1, 1.0, 0.3, col, { k: 'light', m: 1.2 });                      // line colour band
      for (const sx of [-1, 0, 1]) {
        const bx = sx * W * 0.28;
        for (const dz of [9, 14]) {
          b.box(bx, zb + dz, 2.6, 0.8, 0, 0.45, pal.bench, { c: true });
          b.box(bx, zb + dz - 0.4, 2.6, 0.1, 0.45, 0.5, pal.bench);
        }
      }
      const nm = nextName(m), cs = '#' + Number(typeof col === 'number' ? col : 0x2a7de1).toString(16).padStart(6, '0');
      for (const sx of [-1, 1]) T.add(t('st.next', { to: nm }), '#101820', sx * W * 0.28, 3.2, zb + 5, 6.5, 0.8, 'z', 1);
      T.add(t('st.platformLine', { mode: m === 'metro' ? t('st.metro') : t('st.lrt'), name: sname }), cs, 0, 3.2, zb + 11.5, 7, 0.8, 'z', 1);
      T.add(bt('请站在黄线以内', 'Stand behind the line', '黄色い線の内側へ'), '#a07800', 0, 0.5, zb + 3.8, 8, 0.5, 'z', 1);
      if (!metro) win(lvl);
      b.lightGridRect(x0 + 4, x1 - 4, zb + 5, zf - 1, 8, 4, 0.8);
      const lab = m === 'metro' ? t('st.metro') : t('st.lrt');
      b.items.push({ id: `board_${m}`, kind: 'board', mode: m, label: t('st.boardMode', { mode: lab }), x: -W * 0.14, z: zb + 6.5, level: lvl, radius: 3.2 });
      b.items.push({ id: `alight_${m}`, kind: 'alight', mode: m, label: t('st.alight'), x: W * 0.14, z: zb + 6.5, level: lvl, radius: 3.2 });
    });
  };

  if (down) downStation();
  else platform(1, mode, z0, a0 - 9);

  /** metro / interchange: hall (street) -> flight A -> concourse (-6) -> flight B -> platform (-12). Levels at negative y. */
  function downStation() {
    const topA = gz - 3, eA = topA - runE, sA = topA - runS;       // flight tops are flush with the hall floor edge
    const topB = eA - 3, eB = topB - runE, sB = topB - runS;       // 3 m landing on the concourse between the flights
    const flight = (lvl, e, s) => [
      b.stairs({ axis: 'z', a0: s, dir: 1, p: cx[0], w: 4, level: lvl }),
      b.escalator({ axis: 'z', a0: e, dir: 1, p: cx[1], level: lvl, move: 1 }),     // carries up (+z)
      b.escalator({ axis: 'z', a0: e, dir: 1, p: cx[2], level: lvl, move: -1 }),    // carries down (-z)
    ];
    const hA = flight(-1, eA, sA), hB = flight(-2, eB, sB);        // flight n at level n has its foot on floor n, its head on floor n+1
    const bot = -2 * S6 - 0.3, wl = 0xaeb6bd;
    b.slab(0, hA, { hex: pal.floor });                             // hall floor (walkable) with the stair / escalator openings
    b.slab(-1, hB, { hex: pal.floor });                            // concourse floor
    // platform floor only under the platform + flight B (the rest of the footprint is solid rock, closed by a wall under the concourse)
    b.slab(-2, [{ x0: -W, x1: W, z0: -D, z1: z0 + 3, open: '+z' }], { hex: pal.floor, rect: { x0, x1, z0, z1: topB + 0.5 } });   // + track pit along the back
    b.box(0, topB + 0.75, W - 1, 0.5, -2 * S6 - 0.3, S6, wl, { c: true });                            // platform floor
    // underground shaft walls (below street level)
    b.box(0, -iz - 0.25, W - 1, 0.5, bot, -bot, wl, { c: true });
    b.box(0, iz + 0.25, W - 1, 0.5, bot, -bot, wl, { c: true });
    b.box(-ix - 0.25, 0, 0.5, D - 1, bot, -bot, wl, { c: true });
    b.box(ix + 0.25, 0, 0.5, D - 1, bot, -bot, wl, { c: true });
    const lights = (lvl, za, zb, holes) => b.at(lvl, () => {
      for (let x = x0 + 6; x < x1 - 4; x += 10) for (let z = za; z < zb; z += 10) {
        if (holes.some(h => x + 2 > h.x0 && x - 2 < h.x1 && z + 0.5 > h.z0 && z - 0.5 < h.z1)) continue;
        b.panel(x, z, 4, 0.8);
      }
    });
    // L0 hall
    b.at(0, () => T.add(bt('站台 ↓ 地下', 'Platform ↓ Underground', 'のりば ↓ 地下'), '#1b7f4a', cx[0], 3.5, gz - 4, 3.6, 0.6, 'z', 1));
    lights(0, z0 + 3, gz - 1, []);
    // L-1 concourse
    b.at(-1, () => concourse([...hA, ...hB]));
    lights(-1, z0 + 3, gz - 2, [...hA, ...hB]);
    b.at(-1, () => {
      T.add(bt('地铁站台 ↓', 'Metro Platform ↓', '地下鉄 のりば ↓'), '#1a4f8a', cx[0], 3.4, topB + 1.0, 3.6, 0.6, 'z', 1);
      T.add(bt('出口 · 检票 ↑', 'Exit / Gates ↑', '出口・改札 ↑'), '#1b7f4a', cx[0], 3.4, eA + 6.0, 3.6, 0.6, 'z', -1);
      if (inter) {
        for (const sx of [-1, 1]) T.add(bt('换乘 LRT ↑ / 地铁 ↓', 'Transfer  LRT ↑ / Metro ↓', '乗換 LRT ↑ / 地下鉄 ↓'), '#1b7f4a', sx * (x1 - 0.15), 2.6, -6, 6, 0.6, 'x', -sx);
        for (let z = z0 + 6; z < topB - 6; z += 3) b.box(cx[2] + 7, z, 1.2, 0.5, 0, 0.03, 0x40e080, { k: 'light', m: 1.4 });   // direction chevrons
      }
    });
    // L-2 metro platform (tracks are the dark strip at the back)
    platform(-2, 'metro', z0, eB - 1);
    b.at(-2, () => {
      T.add(bt('出口 · 检票 ↑', 'Exit / Gates ↑', '出口・改札 ↑'), '#1b7f4a', cx[0], 3.4, topB - 6.5 - 5.2, 3.6, 0.6, 'z', -1);
    });
    // interchange: the LRT platform sits at ground level, behind the gates (L0 back area)
    if (inter) platform(0, 'lrt', z0, eA - 4);
  }

  // text mesh (one draw call), appended by the manager
  const t = T.build();
  b.extraMeshes = t ? [t.mesh] : [];
  b.textMats = t ? [t.mat] : [];
  b.extraDispose = t ? [t.geo, t.mat, t.tex] : [];
  const base = VolumeBuilder.prototype.stats.call(b);
  b.stats = () => ({ ...base, text: t ? t.tris : 0 });
  return b;
}
