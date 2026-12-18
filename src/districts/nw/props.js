// NW 绿川区 — prop kinds (local frame: +Z faces the street / front, +X runs along the street) and the text atlas.
// Cells: 0 greenway signpost, 1 incense-street direction, 2 paifang plaque, 3 incense stall, 4 waterfront notice, 5 fortune sign.
import * as THREE from 'three';
import { S, bi, cjkFont } from '../../core/i18n.js';

export const ATLAS = { cols: 4, rows: 2 };
export function makeAtlas() {
  const Z = 256, cv = document.createElement('canvas'); cv.width = Z * ATLAS.cols; cv.height = Z * ATLAS.rows;
  const g = cv.getContext('2d'), font = cjkFont();
  const cell = (c, fn) => { g.save(); g.translate((c % ATLAS.cols) * Z, Math.floor(c / ATLAS.cols) * Z); g.beginPath(); g.rect(0, 0, Z, Z); g.clip(); fn(); g.restore(); };
  const txt = (s, x, y, px, col, w = 'bold') => { g.font = `${w} ${px}px ${font}`; g.fillStyle = col; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(s, x, y); };
  cell(0, () => { g.fillStyle = '#2f7d4f'; g.fillRect(0, 0, Z, Z); g.strokeStyle = '#eaf5e4'; g.lineWidth = 6; g.strokeRect(8, 8, Z - 16, Z - 16);
    const [a, b] = bi('绿川绿道', 'Green River Greenway', '緑川グリーンウェイ'); txt(a, Z / 2, 92, 60, '#fff'); txt(b, Z / 2, 160, 21, '#d6ecd2', 'normal'); txt('→ 3.2 km', Z / 2, 210, 28, '#f6e58d'); });
  cell(1, () => { g.fillStyle = '#7a1c16'; g.fillRect(0, 0, Z, Z); g.strokeStyle = '#e6c15a'; g.lineWidth = 6; g.strokeRect(8, 8, Z - 16, Z - 16);
    const [a, b] = bi('清虚观 香火街', 'Qingxu Incense Street', '清虚観 参道'); txt(a, Z / 2, 86, 44, '#f6d777'); txt(b, Z / 2, 150, 20, '#f0d9a0', 'normal'); txt(S('平安 · 祈福', 'Peace & Blessings', '平安・祈願'), Z / 2, 205, 26, '#fff1c8'); });
  cell(2, () => { g.fillStyle = '#18332a'; g.fillRect(0, 0, Z, Z); g.strokeStyle = '#d9b34f'; g.lineWidth = 8; g.strokeRect(10, 10, Z - 20, Z - 20);
    g.scale(0.57, 1);   // plaque quad is wider than the cell is: pre-squeeze so the text is not stretched
    const [a, b] = bi('清虚古观', 'Qingxu Temple', '清虚観'); txt(a, Z / 2 / 0.57, 105, 82, '#f1d36b'); txt(b, Z / 2 / 0.57, 190, 28, '#f1d36b', 'normal'); });
  cell(3, () => { g.fillStyle = '#fff1d0'; g.fillRect(0, 0, Z, Z); g.fillStyle = '#b3261e'; g.fillRect(0, 0, Z, 16); g.fillRect(0, Z - 16, Z, 16);
    const [a, b] = bi('香烛 · 平安符', 'Incense & Charms', '線香・お守り'); txt(a, Z / 2, 96, 48, '#a31c14'); txt(b, Z / 2, 166, 22, '#444', 'normal'); });
  cell(4, () => { g.fillStyle = '#1f6f8f'; g.fillRect(0, 0, Z, Z); g.fillStyle = '#f4fbff'; g.fillRect(14, 14, Z - 28, 70);
    const [a, b] = bi('亲水平台', 'Riverside Deck', '親水テラス'); txt(a, Z / 2, 48, 40, '#12506b');
    txt(S('请勿翻越栏杆', 'Stay behind the rail', '柵を越えないで'), Z / 2, 130, 26, '#fff'); txt(b, Z / 2, 190, 22, '#cfe8f2', 'normal'); });
  cell(5, () => { g.fillStyle = '#f2d36b'; g.fillRect(0, 0, Z, Z); g.strokeStyle = '#8a1d14'; g.lineWidth = 6; g.strokeRect(8, 8, Z - 16, Z - 16);
    const [a, b] = bi('求签 · 解签', 'Fortune Sticks', 'おみくじ'); txt(a, Z / 2, 100, 54, '#8a1d14'); txt(b, Z / 2, 170, 24, '#6a3a12', 'normal'); });
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  return tex;
}

const K = { stone: 0xb9b4a8, stone2: 0x8f8c84, green: 0x4f9a43, green2: 0x3a7d3a, leaf: 0x7fbf5a, wood: 0x9a7248, wood2: 0x6f4e32, red: 0xb3261e, red2: 0x8e1d17, gold: 0xd9b34f, dark: 0x2e3a33, tile: 0x39434a, white: 0xf0eee6, pink: 0xe98aa8 };
const FLOWERS = [0xe98aa8, 0xf6d24a, 0xffffff, 0xd96ad0];

export const PROPS = {
  hedge: { fp: [-1.6, 1.6, -0.3, 0.3], r: 0.4, h: 0.9, len: 3.2, draw(g, rng) {
    g.box(0, 0, 0, 3.1, 0.22, 0.55, K.stone); g.box(0, 0.22, 0, 2.9, 0.62, 0.42, K.green2);
    for (let i = 0; i < 5; i++) g.ball(-1.2 + i * 0.6, 0.9, (rng() - 0.5) * 0.2, 0.17, FLOWERS[Math.floor(rng() * 4)]);
  } },
  bench: { fp: [-0.95, 0.95, -0.3, 0.32], r: 0.5, h: 0.9, len: 1.9, draw(g) {
    g.box(0, 0.42, 0.04, 1.8, 0.06, 0.5, K.wood); g.box(0, 0.62, -0.2, 1.8, 0.36, 0.05, K.wood);
    for (const x of [-0.8, 0.8]) g.box(x, 0, 0.04, 0.08, 0.42, 0.44, K.dark);
  } },
  bamboo: { fp: [-0.9, 0.9, -0.9, 0.9], r: 0.9, h: 5, len: 1.9, draw(g, rng) {
    for (let i = 0; i < 6; i++) {
      const x = (rng() - 0.5) * 1.2, z = (rng() - 0.5) * 1.2, h = 3.6 + rng() * 2;
      g.cyl(x, 0, z, 0.05, h, 0x7aa84a, false, 5); g.ball(x, h - 0.5, z, 0.45, i % 2 ? K.leaf : K.green, 1.5);
    }
    g.box(0, 0, 0, 1.7, 0.18, 1.7, K.stone2);
  } },
  willow: { fp: [-0.45, 0.45, -0.45, 0.45], r: 0.5, h: 3.4, len: 3.4, draw(g, rng) {
    g.cyl(0, 0, 0, 0.2, 3.4, 0x6b5a48); g.ball(0, 4.6, 0, 2.1, 0x8cc05a, 0.75, false); g.ball(0.8, 3.7, 0.3, 1.2, K.leaf, 1.3);
    g.ball(-0.9, 3.5, -0.2, 1.1, 0x9acb62, 1.4); g.box(0, 0, 0, 1.2, 0.1, 1.2, K.stone2);
  } },
  lantern: { fp: [-0.3, 0.3, -0.3, 0.3], r: 0.35, h: 1.6, len: 0.9, draw(g) {   // stone garden lantern, warm lamp at night
    g.box(0, 0, 0, 0.5, 0.2, 0.5, K.stone2); g.cyl(0, 0.2, 0, 0.1, 0.7, K.stone); g.box(0, 0.9, 0, 0.36, 0.3, 0.36, 0xffd9a0, true);
    g.roof(0, 1.2, 0, 0.62, 0.3, 0.62, K.stone2); g.ball(0, 1.55, 0, 0.06, K.stone2);
  } },
  rack: { fp: [-1.3, 1.3, -0.35, 0.35], r: 0.6, h: 1.1, len: 2.7, draw(g) {   // shared-bike rack (green bikes)
    g.box(0, 0, 0, 2.5, 0.04, 0.5, K.dark);
    for (let i = 0; i < 4; i++) { const x = -0.95 + i * 0.63; g.box(x, 0.05, 0, 0.1, 0.5, 0.9, 0x2f8f4a); g.box(x, 0.55, 0, 0.1, 0.45, 0.05, K.dark); g.box(x, 0.12, 0.3, 0.06, 0.45, 0.3, 0x222222); g.box(x, 0.12, -0.3, 0.06, 0.45, 0.3, 0x222222); }
  } },
  sign: { fp: [-0.5, 0.5, -0.12, 0.16], r: 0.4, h: 2.2, len: 1.2, draw(g) {
    g.box(-0.4, 0, 0, 0.07, 2.0, 0.07, K.dark); g.box(0.4, 0, 0, 0.07, 2.0, 0.07, K.dark); g.box(0, 0.95, -0.02, 0.9, 0.9, 0.05, K.dark); g.sign(0, 0, 1.4, 0.07, 0.8, 0.8);
  } },
  // ---- 清虚观 incense street ----
  stall: { fp: [-1.5, 1.5, -0.85, 0.85], r: 1.3, h: 1.1, len: 3.2, cols: [[-1.2, 1.2, -0.45, 0.45, 1.0], [-1.45, -1.3, -0.8, -0.65, 2.4], [1.3, 1.45, -0.8, -0.65, 2.4]], draw(g, rng) {
    g.box(0, 0, 0, 2.4, 0.95, 0.8, K.red2); g.box(0, 0.95, 0, 2.5, 0.06, 0.9, K.wood);
    for (let i = 0; i < 6; i++) g.box(-0.9 + i * 0.36, 1.01, 0.1, 0.22, 0.28, 0.2, i % 2 ? K.red : K.gold);
    for (const x of [-1.4, 1.4]) g.box(x, 0, -0.72, 0.08, 2.4, 0.08, K.dark);
    g.box(0, 2.35, -0.1, 3.0, 0.07, 1.6, K.red); g.box(0, 2.31, 0.72, 3.0, 0.08, 0.06, K.gold);
    g.sign(3, 0, 1.95, 0.8, 1.7, 0.5);
    for (const x of [-1.3, 1.3]) { g.box(x, 2.15, 0.7, 0.01, 0.2, 0.01, K.dark); g.ball(x, 2.0, 0.7, 0.14, 0xff3b2a, 1.2, false, true); }
  } },
  pole: { fp: [-0.25, 0.25, -0.25, 0.25], r: 0.3, h: 4.6, len: 0.9, draw(g) {   // red-lantern pole
    g.cyl(0, 0, 0, 0.12, 0.25, K.dark); g.cyl(0, 0.25, 0, 0.05, 4.3, K.dark); g.box(0, 4.5, 0.35, 0.05, 0.05, 0.8, K.dark);
    for (const z of [0.3, 0.75]) { g.ball(0, 3.9, z, 0.28, 0xff2f22, 1.25, true, true); g.box(0, 4.15, z, 0.14, 0.05, 0.14, K.gold); }
    g.box(0, 3.4, 0.5, 0.05, 0.3, 0.02, K.gold);
  } },
  burner: { fp: [-0.6, 0.6, -0.6, 0.6], r: 0.7, h: 1.4, len: 1.5, draw(g) {   // bronze incense cauldron
    g.box(0, 0, 0, 1.0, 0.18, 1.0, K.stone2);
    for (const [x, z] of [[-0.3, -0.3], [0.3, -0.3], [-0.3, 0.3], [0.3, 0.3]]) g.cyl(x, 0.18, z, 0.07, 0.3, 0x6b5a2a);
    g.cyl(0, 0.46, 0, 0.42, 0.55, 0x7d6a2c); g.cyl(0, 1.0, 0, 0.35, 0.05, 0x3a2a14); g.ball(0, 1.03, 0, 0.12, 0xff5a2a, 0.5, false, true);
    g.box(-0.5, 0.7, 0, 0.08, 0.3, 0.08, 0x6b5a2a); g.box(0.5, 0.7, 0, 0.08, 0.3, 0.08, 0x6b5a2a);
  } },
  fortune: { fp: [-0.6, 0.6, -0.12, 0.18], r: 0.5, h: 2.1, len: 1.3, draw(g) {
    g.box(-0.45, 0, 0, 0.07, 1.9, 0.07, K.dark); g.box(0.45, 0, 0, 0.07, 1.9, 0.07, K.dark); g.box(0, 0.9, -0.03, 1.0, 0.95, 0.05, K.red2); g.sign(5, 0, 1.38, 0.0, 0.9, 0.9);
    g.box(0, 1.93, 0, 1.2, 0.06, 0.28, K.tile);
  } },
  // ---- block interiors by the river ----
  pavilion: { fp: [-2.6, 2.6, -2.6, 2.6], r: 3.4, h: 3.2, cols: [[-2.4, -2.1, -2.4, -2.1, 3.2], [2.1, 2.4, -2.4, -2.1, 3.2], [-2.4, -2.1, 2.1, 2.4, 3.2], [2.1, 2.4, 2.1, 2.4, 3.2]], draw(g) {
    g.box(0, 0, 0, 5.4, 0.16, 5.4, K.stone);
    for (const x of [-2.25, 2.25]) for (const z of [-2.25, 2.25]) g.box(x, 0.16, z, 0.28, 3.0, 0.28, K.red);
    g.box(0, 3.0, 0, 5.2, 0.22, 5.2, K.red2); g.roof(0, 3.2, 0, 6.8, 1.6, 6.8, K.tile); g.box(0, 4.75, 0, 0.14, 0.5, 0.14, K.gold);
    for (const z of [-2.0, 2.0]) g.box(0, 0.16, z, 3.6, 0.5, 0.4, K.wood2);
    for (const x of [-2.0, 2.0]) g.box(x, 0.16, 0, 0.4, 0.5, 3.6, K.wood2);
  } },
  deck: { fp: [-4, 4, -3, 3.4], r: 4.6, h: 1.0, cols: [[-4, 4, -3, -2.85, 1.0], [-4, -3.85, -3, 3.4, 1.0], [3.85, 4, -3, 3.4, 1.0]], draw(g) {   // open to +Z (the water side)
    g.box(0, 0, 0.2, 8, 0.14, 6.4, K.wood);
    for (let i = 0; i < 8; i++) g.box(-3.5 + i, 0.14, 0.2, 0.04, 0.01, 6.4, K.wood2);
    g.box(0, 0.14, -2.9, 8, 0.1, 0.18, K.dark); g.box(0, 0.9, -2.9, 8, 0.07, 0.12, K.dark);
    for (let x = -3.9; x <= 3.95; x += 1.3) g.box(x, 0.14, -2.9, 0.07, 0.8, 0.07, K.dark);
    for (const s of [-3.9, 3.9]) { g.box(s, 0.14, 0.3, 0.12, 0.1, 6.4, K.dark); g.box(s, 0.9, 0.3, 0.1, 0.07, 6.4, K.dark); }
    for (const x of [-2, 2]) { g.box(x, 0.14, -2.3, 1.7, 0.42, 0.45, K.wood2); }
    g.box(-3.3, 0.14, 2.6, 0.07, 1.4, 0.07, K.dark); g.sign(4, -3.3, 1.55, 2.6, 0.9, 0.9);
    for (const x of [-3.9, 3.9]) { g.cyl(x, 0.14, -2.9, 0.07, 1.6, K.dark); g.ball(x, 1.8, -2.9, 0.14, 0xffe2a8, 1, false, true); }
  } },
};

/** paifang arch spanning a lane: columns at x = ±hw on the sidewalks, beam + tiled roofs at 5-7 m (front faces +Z) */
PROPS.arch = (hw) => ({
  fp: [-hw - 0.4, hw + 0.4, -0.4, 0.4], r: 0.5, h: 6.5, len: 0, cols: [[-hw - 0.35, -hw + 0.35, -0.35, 0.35, 6.5], [hw - 0.35, hw + 0.35, -0.35, 0.35, 6.5]],
  draw(g) {
    for (const x of [-hw, hw]) { g.box(x, 0, 0, 0.9, 0.5, 0.9, K.stone2); g.box(x, 0.5, 0, 0.5, 5.6, 0.5, K.red); g.box(x, 6.1, 0, 0.8, 0.12, 0.8, K.gold); }
    g.box(0, 5.2, 0, 2 * hw, 0.5, 0.45, K.red2); g.box(0, 5.7, 0, 2 * hw + 0.8, 0.14, 0.7, K.gold);
    g.box(0, 5.84, 0, 1.8, 0.9, 0.3, K.dark); g.sign(2, 0, 6.29, 0.17, 1.7, 0.85); g.sign(2, 0, 6.29, -0.17, 1.7, 0.85, true);
    g.box(0, 6.74, 0, 2 * hw + 1.2, 0.2, 1.1, K.tile); g.box(0, 6.94, 0, 2 * hw * 0.35, 0.3, 0.8, K.tile);
    for (const x of [-hw + 0.9, hw - 0.9]) { g.ball(x, 4.5, 0.4, 0.3, 0xff2f22, 1.25, true, true); g.box(x, 4.9, 0.4, 0.04, 0.5, 0.04, K.gold); }
  },
});
