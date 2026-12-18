// NE 镜湖区 — prop kinds (local frame: +Z faces the street / the lake, +X runs along the street / shore) and the text atlas.
// Cells: 0 lakeside-promenade signpost, 1 café board, 2 boat dock sign, 3 viewing-deck sign, 4 ice-cream cart, 5 ticket booth.
import * as THREE from 'three';
import { S, bi, cjkFont } from '../../core/i18n.js';

export const ATLAS = { cols: 4, rows: 2 };
export function makeAtlas() {
  const Z = 256, cv = document.createElement('canvas'); cv.width = Z * ATLAS.cols; cv.height = Z * ATLAS.rows;
  const g = cv.getContext('2d'), font = cjkFont();
  const cell = (c, fn) => { g.save(); g.translate((c % ATLAS.cols) * Z, Math.floor(c / ATLAS.cols) * Z); g.beginPath(); g.rect(0, 0, Z, Z); g.clip(); fn(); g.restore(); };
  const txt = (s, x, y, px, col, w = 'bold') => { g.font = `${w} ${px}px ${font}`; g.fillStyle = col; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(s, x, y); };
  cell(0, () => { g.fillStyle = '#2a7fa8'; g.fillRect(0, 0, Z, Z); g.strokeStyle = '#eaf6fb'; g.lineWidth = 6; g.strokeRect(8, 8, Z - 16, Z - 16);
    const [a, b] = bi('湖滨步道', 'Lakeside Promenade', '湖畔遊歩道'); txt(a, Z / 2, 92, 60, '#fff'); txt(b, Z / 2, 158, 21, '#d6ecf5', 'normal'); txt('→ 2.4 km', Z / 2, 210, 28, '#ffe58a'); });
  cell(1, () => { g.fillStyle = '#3b2a20'; g.fillRect(0, 0, Z, Z); g.strokeStyle = '#e8c9a0'; g.lineWidth = 5; g.strokeRect(8, 8, Z - 16, Z - 16);
    const [a, b] = bi('湖畔咖啡', 'Lakeside Café', '湖畔カフェ'); txt(a, Z / 2, 82, 54, '#f7e3c0'); txt(b, Z / 2, 140, 22, '#d9c29c', 'normal'); txt(S('手冲 · 甜点 · 轻食', 'coffee · cake · brunch', 'コーヒー・ケーキ'), Z / 2, 200, 24, '#fff'); });
  cell(2, () => { g.fillStyle = '#f4fbff'; g.fillRect(0, 0, Z, Z); g.fillStyle = '#1f78b4'; g.fillRect(0, 0, Z, 20); g.fillRect(0, Z - 20, Z, 20);
    const [a, b] = bi('游船码头', 'Boat Dock', '遊覧船乗り場'); txt(a, Z / 2, 90, 58, '#165d8c'); txt(S('脚踏天鹅船 · 30 分钟', 'swan pedal boats · 30 min', 'スワンボート・30分'), Z / 2, 160, 21, '#333'); txt(b, Z / 2, 210, 22, '#666', 'normal'); });
  cell(3, () => { g.fillStyle = '#245a3c'; g.fillRect(0, 0, Z, Z); g.strokeStyle = '#f0e6c4'; g.lineWidth = 6; g.strokeRect(8, 8, Z - 16, Z - 16);
    const [a, b] = bi('镜湖观景台', 'Mirror Lake Overlook', '鏡湖展望台'); txt(a, Z / 2, 90, 50, '#fff'); txt(b, Z / 2, 160, 21, '#cfe6cf', 'normal'); txt(S('日落最佳 17:30', 'best at sunset', '夕景おすすめ'), Z / 2, 208, 22, '#ffe58a'); });
  cell(4, () => { g.fillStyle = '#ffd6e5'; g.fillRect(0, 0, Z, Z); g.fillStyle = '#e8588a'; g.fillRect(0, 0, Z, 18);
    const [a, b] = bi('冰淇淋', 'Ice Cream', 'アイス'); txt(a, Z / 2, 100, 62, '#c42a63'); txt(b, Z / 2, 170, 24, '#7a3a50', 'normal'); });
  cell(5, () => { g.fillStyle = '#ffffff'; g.fillRect(0, 0, Z, Z); g.fillStyle = '#ee8a2a'; g.fillRect(0, 0, Z, 20); g.fillRect(0, Z - 20, Z, 20);
    const [a, b] = bi('售票处', 'Tickets', '切符売り場'); txt(a, Z / 2, 100, 62, '#a85a10'); txt(b, Z / 2, 170, 26, '#555', 'normal'); });
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  return tex;
}

const K = { stone: 0xc9c2b2, stone2: 0x9a968c, green: 0x4f9a43, leaf: 0x7fbf5a, blossom: 0xf2a9c4, blossom2: 0xe88aae, wood: 0xa47a52, wood2: 0x6f4e32, dark: 0x2e3a33, steel: 0x8b9298, white: 0xf4f1ea, teal: 0x2a9db0, cream: 0xf6e8c8 };
const PARA = [0xe05a4a, 0x3a8fd0, 0xf2b630, 0x4fae6a, 0xf0f0ea];
const PASTEL = [0xffffff, 0xffe0ec, 0xe0f0ff, 0xfff4c8];

export const PROPS = {
  cafe: { fp: [-2.0, 2.0, -1.0, 1.0], r: 1.8, h: 1.0, len: 4.2, cols: [[-1.45, -0.55, -0.45, 0.45, 0.8], [0.55, 1.45, -0.45, 0.45, 0.8], [-1.0, -0.9, -0.05, 0.05, 2.4], [0.9, 1.0, -0.05, 0.05, 2.4]], draw(g, rng) {
    for (const x of [-1.0, 1.0]) {
      g.cyl(x, 0, 0, 0.35, 0.06, K.dark); g.cyl(x, 0.06, 0, 0.04, 0.7, K.dark); g.cyl(x, 0.76, 0, 0.45, 0.05, K.cream);
      for (const [cx, cz] of [[-0.62, 0], [0.62, 0], [0, 0.62], [0, -0.62]]) { g.box(x + cx, 0, cz, 0.36, 0.45, 0.36, K.wood2); g.box(x + cx, 0.45, cz, 0.4, 0.05, 0.4, K.wood); }
      const c = PARA[Math.floor(rng() * 5)]; g.cyl(x, 0.06, 0, 0.04, 2.35, K.steel); g.roof(x, 2.2, 0, 2.2, 0.35, 2.2, c);
    }
  } },
  cafeBoard: { fp: [-0.4, 0.4, -0.3, 0.3], r: 0.4, h: 1.1, len: 0.9, draw(g) {
    g.box(0, 0, 0.08, 0.75, 1.0, 0.06, K.dark); g.box(0, 0, -0.18, 0.06, 0.95, 0.06, K.dark); g.sign(1, 0, 0.52, 0.115, 0.66, 0.66);
  } },
  bench: { fp: [-0.95, 0.95, -0.3, 0.32], r: 0.5, h: 0.9, len: 1.9, draw(g) {
    g.box(0, 0.42, 0.04, 1.8, 0.06, 0.5, K.wood); g.box(0, 0.62, -0.2, 1.8, 0.36, 0.05, K.wood);
    for (const x of [-0.8, 0.8]) g.box(x, 0, 0.04, 0.08, 0.42, 0.44, K.dark);
  } },
  flowers: { fp: [-1.3, 1.3, -0.35, 0.35], r: 0.5, h: 0.7, len: 2.7, draw(g, rng) {
    g.box(0, 0, 0, 2.5, 0.35, 0.65, K.stone); g.box(0, 0.35, 0, 2.3, 0.05, 0.5, 0x4a3a2a);
    for (let i = 0; i < 9; i++) g.ball(-1.0 + i * 0.25, 0.5, (rng() - 0.5) * 0.25, 0.14, [0xf07aa6, 0xffd24a, 0xffffff, 0xb784d6, 0xff8a5a][Math.floor(rng() * 5)]);
  } },
  blossom: { fp: [-0.4, 0.4, -0.4, 0.4], r: 0.45, h: 3.4, len: 3.0, draw(g) {   // cherry tree
    g.cyl(0, 0, 0, 0.17, 3.4, 0x5a4636); g.ball(0, 4.4, 0, 1.9, K.blossom, 0.8); g.ball(0.8, 3.7, 0.3, 1.1, K.blossom2, 1); g.ball(-0.8, 3.6, -0.3, 1.0, K.blossom, 1); g.box(0, 0, 0, 1.1, 0.1, 1.1, K.stone2);
  } },
  lamp: { fp: [-0.2, 0.2, -0.2, 0.3], r: 0.25, h: 4.0, len: 0.8, draw(g) {
    g.cyl(0, 0, 0, 0.12, 0.3, K.dark); g.cyl(0, 0.3, 0, 0.05, 3.4, K.teal); g.box(0, 3.7, 0.15, 0.05, 0.05, 0.4, K.teal);
    g.ball(0, 3.55, 0.35, 0.2, 0xfff0d0, 1, false, true); g.ball(0, 3.9, 0, 0.17, 0xfff0d0, 1, false, true);
  } },
  signpost: { fp: [-0.5, 0.5, -0.12, 0.16], r: 0.4, h: 2.2, len: 1.2, draw(g) {
    g.box(-0.4, 0, 0, 0.07, 2.0, 0.07, K.dark); g.box(0.4, 0, 0, 0.07, 2.0, 0.07, K.dark); g.box(0, 0.95, -0.02, 0.9, 0.9, 0.05, K.dark); g.sign(0, 0, 1.4, 0.07, 0.8, 0.8);
  } },
  rack: { fp: [-1.3, 1.3, -0.35, 0.35], r: 0.6, h: 1.1, len: 2.7, draw(g) {
    g.box(0, 0, 0, 2.5, 0.04, 0.5, K.dark);
    for (let i = 0; i < 4; i++) { const x = -0.95 + i * 0.63; g.box(x, 0.05, 0, 0.1, 0.5, 0.9, 0x2a9db0); g.box(x, 0.55, 0, 0.1, 0.45, 0.05, K.dark); g.box(x, 0.12, 0.3, 0.06, 0.45, 0.3, 0x222222); g.box(x, 0.12, -0.3, 0.06, 0.45, 0.3, 0x222222); }
  } },
  icecream: { fp: [-0.9, 0.9, -0.6, 0.6], r: 1.0, h: 1.2, len: 2.0, cols: [[-0.85, 0.85, -0.5, 0.5, 1.2], [-0.05, 0.05, -0.05, 0.05, 2.6]], draw(g) {
    g.box(0, 0.25, 0, 1.6, 0.9, 0.9, 0xffe3ee); g.box(0, 1.15, 0, 1.7, 0.08, 1.0, K.white); g.cyl(-0.5, 0.0, 0.3, 0.12, 0.25, 0x222222); g.cyl(0.5, 0.0, 0.3, 0.12, 0.25, 0x222222);
    g.cyl(0, 1.2, 0, 0.04, 1.4, K.steel); g.roof(0, 2.3, 0, 2.0, 0.4, 2.0, 0xf07aa6); g.sign(4, 0, 0.7, 0.46, 1.0, 0.45);
    g.ball(-0.4, 1.4, 0.2, 0.12, 0xf8f0a0, 1, false); g.ball(0.0, 1.4, 0.2, 0.12, 0xf07aa6, 1, false); g.ball(0.4, 1.4, 0.2, 0.12, 0x8ad0a0, 1, false);
  } },
  // ---- lake shore ----
  overlook: { fp: [-3.2, 3.2, -3.0, 3.0], r: 4.2, h: 1.1, cols: [[-3.2, 3.2, -3.0, -2.85, 1.1], [-3.2, -3.05, -3.0, 3.0, 1.1], [3.05, 3.2, -3.0, 3.0, 1.1], [-0.35, 0.35, 0.8, 1.5, 1.6]], draw(g) {   // open to +Z (the water)
    g.box(0, 0, 0, 6.4, 0.18, 6.0, K.wood); for (let i = 0; i < 6; i++) g.box(-2.7 + i * 1.08, 0.18, 0, 0.04, 0.01, 6.0, K.wood2);
    g.box(0, 0.18, -2.93, 6.4, 0.1, 0.14, K.dark); g.box(0, 1.0, -2.93, 6.4, 0.07, 0.12, K.dark);
    for (const s of [-3.12, 3.12]) { g.box(s, 0.18, 0, 0.12, 0.1, 6.0, K.dark); g.box(s, 1.0, 0, 0.1, 0.07, 6.0, K.dark); }
    for (let x = -3.1; x <= 3.15; x += 1.55) { g.box(x, 0.18, -2.93, 0.07, 0.85, 0.07, K.dark); }
    for (const zc of [-2.9, 2.9]) for (const s of [-3.1, 3.1]) g.cyl(s, 0.18, zc, 0.05, 1.4, K.dark);
    g.cyl(0, 0.18, 1.2, 0.07, 1.3, K.steel); g.box(0, 1.35, 1.1, 0.35, 0.3, 0.7, K.teal);               // coin binoculars
    g.box(-1.8, 0.18, -2.3, 1.8, 0.42, 0.45, K.wood2); g.box(1.8, 0.18, -2.3, 1.8, 0.42, 0.45, K.wood2);
    g.box(-2.0, 0.18, 1.9, 0.07, 1.4, 0.07, K.dark); g.sign(3, -2.0, 1.55, 1.93, 0.9, 0.9);
  } },
  dock: { fp: [-3.5, 3.5, -2.2, 2.4], r: 4.0, h: 0.5, cols: [[-3.5, 3.5, -2.2, -2.0, 1.2], [-3.5, -3.3, -2.2, 2.4, 1.2], [3.3, 3.5, -2.2, 2.4, 1.2], [2.0, 3.0, -1.4, -0.4, 2.4]], draw(g) {   // boat dock apron + ticket booth, open towards the water (+Z)
    g.box(0, 0, 0.1, 7.0, 0.14, 4.6, K.wood); for (let i = 0; i < 7; i++) g.box(-3 + i, 0.14, 0.1, 0.04, 0.01, 4.6, K.wood2);
    g.box(2.5, 0.14, -0.9, 1.0, 2.0, 1.0, K.white); g.box(2.5, 2.14, -0.9, 1.4, 0.12, 1.4, 0xee8a2a); g.sign(5, 2.5, 1.35, -0.38, 0.8, 0.8, false);
    g.box(2.5, 1.0, -0.38, 0.8, 0.5, 0.02, 0x9fe8ff, true);
    g.box(-1.5, 0.14, -2.0, 0.1, 2.2, 0.1, K.dark); g.box(1.5, 0.14, -2.0, 0.1, 2.2, 0.1, K.dark); g.box(0, 2.0, -2.0, 3.2, 1.1, 0.08, K.dark); g.sign(2, 0, 2.55, -1.95, 1.0, 1.0, true);
    for (const x of [-3.4, 3.4]) { g.cyl(x, 0.14, 2.3, 0.07, 1.8, K.dark); g.ball(x, 2.0, 2.3, 0.14, 0xffe2a8, 1, false, true); }
    g.box(0, 1.0, -2.1, 7.0, 0.07, 0.12, K.dark); g.box(0, 0.14, -2.1, 7.0, 0.1, 0.14, K.dark);
    for (const s of [-3.4, 3.4]) { g.box(s, 1.0, 0.1, 0.1, 0.07, 4.6, K.dark); g.box(s, 0.14, 0.1, 0.12, 0.1, 4.6, K.dark); }
    for (let x = -3.4; x <= 3.45; x += 1.15) g.box(x, 0.14, -2.1, 0.07, 0.9, 0.07, K.dark);
  } },
  boat: { fp: [-1.0, 1.0, -0.7, 0.7], r: 0.9, h: 0.9, cols: [], draw(g, rng) {   // swan pedal boat afloat (no collider)
    const c = PASTEL[Math.floor(rng() * 4)];
    g.box(0, -0.1, 0, 1.8, 0.5, 1.1, c); g.box(0, 0.4, -0.1, 1.2, 0.08, 0.8, 0xe0b0c0); g.box(0, 0.45, -0.45, 1.3, 0.35, 0.06, c);
    g.box(0, 0.4, 0.55, 0.3, 0.6, 0.3, c); g.ball(0, 1.05, 0.62, 0.17, c, 1); g.box(0, 1.03, 0.82, 0.1, 0.07, 0.18, 0xf0a030);
    g.box(-0.5, 0.3, 0.0, 0.05, 0.6, 0.05, K.dark); g.box(0.5, 0.3, 0.0, 0.05, 0.6, 0.05, K.dark); g.box(0, 0.9, 0.0, 1.2, 0.06, 0.8, [0xe05a4a, 0x3a8fd0, 0xf2b630][Math.floor(rng() * 3)]);
  } },
};
