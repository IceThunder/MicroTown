// Train station: double-height concourse (ticket machines, gates, kiosks) + a platform mezzanine behind the gates,
// reached by three walkable staircases.
import { VolumeBuilder } from './builder.js';
import { S, bi, t } from '../../core/i18n.js';

/** text sign (rendered by the hollow adapter from a sign atlas; the scene-cut manager ignores b.textSigns). dir = normal: '+z' '-z' '+x' '-x'. Positions are builder-local; y includes the level offset. */
export function textSign(b, x, y, z, w, h, dir, text, style = 'blue', sub = '') { (b.textSigns ??= []).push({ x, y: y + b.oy, z, w, h, dir, text, style, sub }); }

export function buildStation(W, D, role = 'hub') {
  const H = 4.6, b = new VolumeBuilder(W, D, H, 2);
  b.shell({ floorHex: 0xd0cdc4, wallHex: 0xe4e9ec, winEvery: 10, gate: 12 });
  const x0 = -W / 2 + 1, x1 = W / 2 - 1, z0 = -D / 2 + 1, z1 = D / 2 - 1;
  const gz = z0 + D * 0.4;           // gate line
  // pillars on a grid
  for (let x = x0 + 8; x < x1 - 4; x += 16) for (let z = z0 + 10; z < z1 - 6; z += 18)
    b.box(x, z, 1.2, 1.2, 0, b.H, 0xd8d8d4, { c: true });
  // ticket gates: 8 gates, end rails, emissive info board over them
  const nG = 8, gw = 2.0;   // 0.5 m posts: 1.5 m clear gaps (the player is 1.2 m wide)
  for (let i = 0; i <= nG; i++) {
    const x = (i - nG / 2) * gw;
    b.box(x, gz, 0.5, 1.4, 0, 1.0, 0x8c9aa6, { c: true });
    if (i < nG) b.box(x + gw / 2, gz, 0.1, 0.1, 1.0, 0.1, i % 2 ? 0x40ff80 : 0xff4040, { k: 'light', m: 2 });
  }
  b.box(-(nG / 2 * gw + (x1 - nG / 2 * gw) / 2) , gz, x1 - nG / 2 * gw, 0.3, 0, 1.5, 0x9aa7b1, { c: true });
  b.box((nG / 2 * gw + (x1 - nG / 2 * gw) / 2), gz, x1 - nG / 2 * gw, 0.3, 0, 1.5, 0x9aa7b1, { c: true });
  b.sign(0, 5.2, gz + 0.2, 16, 1.6, 0.15, 0xfff0c0, 1.8);
  // ticket machines row + fare board
  for (let i = -5; i <= 5; i++) if (Math.abs(i) > 1) b.box(i * 3, z1 - 9, 1.0, 0.7, 0, 1.5, 0x3a6ea5, { c: true });
  b.sign(0, 4.4, z1 - 9.7, 18, 1.4, 0.12, 0xb0e0ff, 1.7);
  // three staircases up to the platform mezzanine behind the gates
  const holes = [];
  for (const sx of [-14, 0, 14]) holes.push(b.stairs({ axis: 'z', a0: gz - 3, dir: -1, p: sx, w: 4, level: 0 }));
  const zEdge = gz - 1.5;
  b.slab(1, holes, { rect: { x0: x0, x1: x1, z0: z0, z1: zEdge }, edgeRails: ['+z'], hex: 0xd2cec4 });
  b.at(1, () => {
    for (const sx of [-14, 0, 14]) b.sign(sx, 3.4, gz - 4, 3, 0.7, 0.1, 0x3fe08a, 1.8);
    b.box(0, z0 + 4, x1 - x0 - 4, 0.4, 0, 0.02, 0xf2c200, { skip: 'd' });                       // safety line
    for (let x = x0 + 10; x < x1 - 6; x += 12) { b.box(x, z0 + 7, 3, 0.8, 0, 0.5, 0x7a5a3a, { c: true }); b.box(x + 6, z0 + 14, 3, 0.8, 0, 0.5, 0x7a5a3a, { c: true }); }
    b.box(0, z0 + 1.2, x1 - x0 - 2, 1.0, 0, 0.1, 0x303840);                                      // track bed
    b.sign(0, 3.2, z0 + 0.4, 20, 0.9, 0.1, 0xb0e0ff, 1.7);
    b.lightGridRect(x0 + 6, x1 - 6, z0 + 4, zEdge - 2, 9, 5, 0.9);
    if (role === 'hub') {   // transfer concourse / waiting hall: wayfinding + extra seating along the side walls
      for (const sx of [-1, 1]) for (let z = z0 + 8; z < zEdge - 8; z += 7) b.box(sx * (x1 - 1.4), z, 1.0, 3, 0, 0.5, 0x7a5a3a, { c: true });
      textSign(b, 0, 3.3, z0 + 0.55, 12, 0.9, '+z', S('候车大厅 · 换乘', 'Waiting Hall · Transfers', '待合室・乗換'), 'green');
      for (const sx of [-14, 0, 14]) {
        textSign(b, sx, 3.5, gz - 4.6, 5.2, 0.75, '+z', t('st.exit'), 'blue');
        textSign(b, sx, 2.7, gz - 4.6, 5.2, 0.75, '+z', t('st.metro') + ' M1  /  ' + t('st.lrt') + ' L5  ↓', 'green');
      }
      textSign(b, -(x1 - 0.5), 2.6, -12, 9, 0.8, '+x', t('st.metro') + ' M1 · ' + t('st.lrt') + ' L5  →  ↓', 'green');
    }
  });
  if (role === 'hub') {   // ground hall: wayfinding at the stair + escalator pair down to the underground street (hole x -1.6..4.1, z 4.3..14.3)
    textSign(b, 1.25, 3.75, 14.8, 5.6, 0.7, '+z', t('st.metro') + ' M1  ' + S('地下商业街', 'Underground Street', '地下街') + '  ↓', 'green');
    textSign(b, 1.25, 2.95, 14.8, 5.6, 0.7, '+z', t('st.lrt') + ' L5  ' + S('换乘', 'Transfer', '乗換') + '  ↓', 'blue');
    textSign(b, 0, 3.95, z1 - 0.15, 7, 0.7, '-z', S('出口 EXIT', 'Exit', '出口'), 'blue');
  }
  // kiosks + benches along the side walls
  for (const s of [-1, 1]) {
    b.box(s * (x1 - 5), z1 - 20, 5, 3, 0, 2.6, 0xe6a340, { c: true });
    b.sign(s * (x1 - 5), 2.7, z1 - 18.4, 4.4, 0.6, 0.1, 0xffffff, 1.4);
    for (let z = z1 - 28; z > gz + 4; z -= 7) b.box(s * (x1 - 3), z, 1.2, 3, 0, 0.5, 0x7a5a3a, { c: true });
  }
  // lights: long strips + clerestory
  for (let x = x0 + 8; x < x1 - 4; x += 14) for (let z = gz + 8; z < z1 - 4; z += 14) b.box(x, z, 6, 0.9, b.H - 0.08, 0.06, 0xfff2d8, { k: 'light', m: 2.6, skip: 'u' });
  b.lightGridRect(x0 + 6, x1 - 6, z0 + 3, gz - 2, 9, 6, 0.9);
  return b;
}
export { buildTransitStation, STATION_SIZE } from './station_transit.js';

/**
 * Long-distance coach station hall (客运站): ticket hall, waiting seats, departure board; a 12 m doorway in the back wall leads to the bus bay apron
 * (drawn by the landmark). 1 level, front doorway (+z) and back doorway (-z). Colliders are local AABBs as usual.
 */
export function buildCoachStation(W, D) {
  const H = 5.0, b = new VolumeBuilder(W, D, H, 1);
  b.shell({ floorHex: 0xd0cdc4, wallHex: 0xe8e4da, winEvery: 8, gate: 8 });
  const x0 = -W / 2 + 1, x1 = W / 2 - 1, z0 = -D / 2 + 1, z1 = D / 2 - 1;
  // columns
  for (const x of [-18, -6, 6, 18]) for (const z of [z0 + 6, z0 + 18]) b.box(x, z, 1.0, 1.0, 0, H, 0xd8d8d4, { c: true });
  // ticket counters (two groups beside the entrance aisle), facing the aisle; glass screens + sign pylons
  for (const sx of [-1, 1]) for (let i = 0; i < 3; i++) {
    const cx = sx * (11 + i * 5), cz = z1 - 6;
    b.box(cx, cz, 4.2, 1.2, 0, 1.1, 0x3a6ea5, { c: true });
    b.box(cx, cz, 4.4, 0.3, 1.1, 0.06, 0xe8e8e4);
    b.box(cx, cz - 0.9, 0.5, 0.5, 1.1, 0.4, 0x2a2d30);                                    // terminal
    b.box(cx, cz - 0.1, 3.4, 0.08, 1.3, 1.0, 0xbfe3f5, { k: 'glass' });
  }
  textSign(b, -8.3, 3.2, z1 - 6, 5.5, 0.8, '+x', S('售票厅', 'Ticket Hall', 'きっぷ売り場'), 'blue');
  textSign(b, 8.3, 3.2, z1 - 6, 5.5, 0.8, '-x', S('售票厅', 'Ticket Hall', 'きっぷ売り場'), 'blue');
  b.box(-8.3, z1 - 6, 0.4, 0.4, 0, 3.6, 0x9aa7b1); b.box(8.3, z1 - 6, 0.4, 0.4, 0, 3.6, 0x9aa7b1);
  // waiting seats: back-to-back bench rows in the middle
  for (const sx of [-1, 1]) for (let r = 0; r < 3; r++) {
    const zc = z0 + 8 + r * 4.4 + 7;
    b.box(sx * 16, zc, 12, 0.7, 0, 0.45, 0x3b6e8f, { c: true });
    b.box(sx * 16, zc - 0.4, 12, 0.15, 0.45, 0.55, 0x3b6e8f);
  }
  textSign(b, 0, 3.7, z0 + 11, 7, 0.9, '+z', S('候车厅', 'Waiting Hall', '待合室'), 'green');
  textSign(b, 0, 3.7, z0 + 11, 7, 0.9, '-z', S('候车厅', 'Waiting Hall', '待合室'), 'green');
  b.box(0, z0 + 11, 0.3, 0.3, 0, 3.7, 0x9aa7b1);
  // departure board on the west wall (header + 6 rows) and gate board above the back doorway
  const dest = [['海滨市', 'Haibin', '海浜市'], ['青岭', 'Qingling', '青嶺'], ['云桥镇', 'Yunqiao', '雲橋'], ['东湖', 'Donghu', '東湖'], ['临川', 'Linchuan', '臨川'], ['白石山', 'Baishi Mt.', '白石山']];
  const times = ['08:10', '08:45', '09:20', '10:05', '10:40', '11:15'];
  textSign(b, x0 + 0.15, 4.45, 0, 11, 0.5, '+x', S('长途客运 · 发车时刻', 'Coach Departures', '高速バス 発車時刻'), 'green');
  dest.forEach((d, i) => textSign(b, x0 + 0.15, 3.9 - i * 0.5, 0, 11, 0.46, '+x', times[i] + '   ' + S(...d) + '   ' + S('检票口', 'Gate', '乗場') + ' ' + (i + 1), 'dark'));
  textSign(b, 0, 3.95, z0 + 0.2, 10, 0.8, '+z', S('检票口 → 候车站台', 'Boarding Gates → Bays', '乗り場 →'), 'blue');
  textSign(b, 0, 3.95, z1 - 0.15, 7, 0.7, '-z', S('出口 EXIT', 'Exit', '出口'), 'blue');
  // kiosk + luggage lockers on the east side
  b.box(x1 - 3, z1 - 12, 4, 3, 0, 2.6, 0xe6a340, { c: true });
  b.sign(x1 - 3, 2.7, z1 - 10.4, 3.6, 0.6, 0.1, 0xffffff, 1.4);
  for (let z = z0 + 6; z < z0 + 20; z += 2.2) b.box(x1 - 0.7, z, 0.9, 2.0, 0, 2.0, 0x8c9aa6, { c: true });
  // lights
  b.lightGridRect(x0 + 4, x1 - 4, z0 + 4, z1 - 3, 10, 5, 0.9);
  return b;
}
