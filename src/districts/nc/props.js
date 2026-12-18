// NC 北辰区 — prop kinds (local frame: +Z faces the street / front, +X runs along the street) and the text atlas.
// Cells: 0 produce-stall banner, 1 A-frame board, 2 parcel locker, 3 temple banner (vertical), 4 pocket-park notice, 5 market hall sign.
import * as THREE from 'three';
import { S, bi, cjkFont } from '../../core/i18n.js';

export const ATLAS = { cols: 4, rows: 2 };
export function makeAtlas() {
  const Z = 256, cv = document.createElement('canvas'); cv.width = Z * ATLAS.cols; cv.height = Z * ATLAS.rows;
  const g = cv.getContext('2d'), font = cjkFont();
  const cell = (c, fn) => { g.save(); g.translate((c % ATLAS.cols) * Z, Math.floor(c / ATLAS.cols) * Z); g.beginPath(); g.rect(0, 0, Z, Z); g.clip(); fn(); g.restore(); };
  const txt = (s, x, y, px, col, w = 'bold') => { g.font = `${w} ${px}px ${font}`; g.fillStyle = col; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(s, x, y); };
  cell(0, () => { g.fillStyle = '#e8f3d6'; g.fillRect(0, 0, Z, Z); g.fillStyle = '#2f8f3a'; g.fillRect(0, 0, Z, 18); g.fillRect(0, Z - 18, Z, 18);
    const [a, b] = bi('鲜蔬水果', 'Fresh Produce', '新鮮野菜'); txt(a, Z / 2, 100, 62, '#1f6f2a'); txt(S('每日现摘 · 价廉', 'picked daily', '毎日新鮮'), Z / 2, 170, 26, '#444'); txt(b, Z / 2, 212, 20, '#666', 'normal'); });
  cell(1, () => { g.fillStyle = '#2b2b2b'; g.fillRect(0, 0, Z, Z); g.strokeStyle = '#f6e58d'; g.lineWidth = 6; g.strokeRect(8, 8, Z - 16, Z - 16);
    const [a, b] = bi('今日特价', "Today's Deals", '本日特価'); txt(a, Z / 2, 90, 56, '#ffe36a'); txt(S('鸡蛋 · 青菜 · 豆腐', 'eggs · greens · tofu', '卵・青菜・豆腐'), Z / 2, 160, 24, '#fff'); txt(b, Z / 2, 210, 22, '#ccc', 'normal'); });
  cell(2, () => { g.fillStyle = '#1f9d8f'; g.fillRect(0, 0, Z, Z);
    const [a, b] = bi('快递柜', 'Parcel Locker', '宅配ロッカー'); txt(a, Z / 2, 88, 70, '#fff'); txt(S('扫码取件', 'scan to collect', 'QRで受取'), Z / 2, 160, 28, '#e6fffb'); txt(b, Z / 2, 205, 22, '#d0f5ef', 'normal'); });
  cell(3, () => { g.fillStyle = '#e8b820'; g.fillRect(0, 0, Z, Z); g.strokeStyle = '#a3360f'; g.lineWidth = 8; g.strokeRect(10, 10, Z - 20, Z - 20);
    const s1 = S('光明禅寺', 'Guangming Temple', '光明禅寺'); if (/^[　-鿿]/.test(s1)) { [...s1].slice(0, 4).forEach((ch, i) => txt(ch, Z / 2, 50 + i * 52, 46, '#8a1f0c')); } else { g.save(); g.translate(Z / 2, Z / 2); g.rotate(-Math.PI / 2); txt(s1, 0, 0, 34, '#8a1f0c'); g.restore(); } });
  cell(4, () => { g.fillStyle = '#3d8f4a'; g.fillRect(0, 0, Z, Z); g.fillStyle = '#f7f2dc'; g.fillRect(14, 14, Z - 28, 90);
    const [a, b] = bi('口袋公园', 'Pocket Park', 'ポケットパーク'); txt(a, Z / 2, 52, 44, '#245f2c'); txt(S('爱护花草 · 禁止攀爬', 'please care for the plants', '植物を大切に'), Z / 2, 150, 22, '#fff'); txt(b, Z / 2, 205, 22, '#d6efd2', 'normal'); });
  cell(5, () => { g.fillStyle = '#c4361f'; g.fillRect(0, 0, Z, Z); g.fillStyle = '#ffe9a8'; g.fillRect(10, 10, Z - 20, Z - 20);
    g.scale(0.5, 1); const [a, b] = bi('社区菜市场', 'Community Market', '地域市場'); txt(a, Z / 2 / 0.5, 100, 72, '#b3251a'); txt(S('早市 06:00–10:00', 'morning market 6–10', '朝市 6–10時'), Z / 2 / 0.5, 175, 30, '#5a3a12'); });
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  return tex;
}

const K = { stone: 0xb9b4a8, stone2: 0x8f8c84, green: 0x4f9a43, green2: 0x3a7d3a, leaf: 0x7fbf5a, ginkgo: 0xe2c640, ginkgo2: 0xc9b238, wood: 0x9a7248, wood2: 0x6f4e32, red: 0xb3261e, dark: 0x2e3a33, steel: 0x8b9298, gold: 0xd9b34f, yellow: 0xe8b820, white: 0xf0eee6, teal: 0x1f9d8f };
const CRATE = [0xd8452f, 0x5fae3c, 0xf0a030, 0xf2d24a, 0x8a3fa0, 0xe8e0c8];
const AWN = [[0xd8452f, 0xf3ead2], [0x2f8f3a, 0xf3ead2], [0xe8a020, 0xf3ead2], [0x2f6fb8, 0xf3ead2]];

export const PROPS = {
  veg: { fp: [-1.6, 1.6, -0.85, 0.85], r: 1.3, h: 1.0, len: 3.4, cols: [[-1.4, 1.4, -0.5, 0.5, 1.0], [-1.55, -1.4, -0.8, -0.65, 2.4], [1.4, 1.55, -0.8, -0.65, 2.4]], draw(g, rng) {
    g.box(0, 0, 0, 2.8, 0.85, 0.9, K.wood2); g.box(0, 0.85, 0, 2.9, 0.06, 1.0, K.wood);
    for (let i = 0; i < 6; i++) g.box(-1.15 + i * 0.46, 0.91, 0.08, 0.4, 0.22, 0.36, CRATE[Math.floor(rng() * 6)]);
    for (let i = 0; i < 5; i++) g.ball(-1.0 + i * 0.5, 1.2, -0.1, 0.13, CRATE[Math.floor(rng() * 5)], 1, false);
    for (const x of [-1.5, 1.5]) g.box(x, 0, -0.72, 0.07, 2.4, 0.07, K.steel);
    const pair = AWN[Math.floor(rng() * 4)];
    for (let i = 0; i < 6; i++) g.box(-1.25 + i * 0.5, 2.38, 0.02, 0.5, 0.06, 1.7, i % 2 ? pair[1] : pair[0]);
    g.sign(0, 0, 2.0, 0.85, 1.5, 0.5);
  } },
  aframe: { fp: [-0.4, 0.4, -0.3, 0.3], r: 0.4, h: 1.0, len: 0.9, draw(g) {
    g.box(0, 0, 0.1, 0.72, 0.95, 0.06, K.dark); g.box(0, 0, -0.18, 0.06, 0.9, 0.06, K.dark); g.box(-0.3, 0, -0.05, 0.05, 0.1, 0.45, K.dark); g.box(0.3, 0, -0.05, 0.05, 0.1, 0.45, K.dark);
    g.sign(1, 0, 0.5, 0.14, 0.64, 0.64);
  } },
  locker: { fp: [-1.45, 1.45, -0.4, 0.4], r: 0.9, h: 1.9, len: 3.0, draw(g) {
    g.box(0, 0, 0, 2.9, 1.9, 0.7, 0x2e6f6a);
    for (let r = 0; r < 4; r++) for (let c = 0; c < 6; c++) g.box(-1.2 + c * 0.48, 0.12 + r * 0.38, 0.36, 0.42, 0.33, 0.02, (r + c) % 3 ? 0x3fa89d : 0xf0b43a);
    g.box(0.0, 1.55, 0.37, 0.7, 0.3, 0.02, 0x9fe8ff, true); g.box(0, 1.9, 0, 3.0, 0.08, 0.8, K.teal);
    g.box(-0.9, 1.95, 0.3, 1.6, 0.5, 0.03, K.teal); g.sign(2, -0.9, 2.2, 0.33, 1.6, 0.5);
  } },
  bench: { fp: [-0.95, 0.95, -0.3, 0.32], r: 0.5, h: 0.9, len: 1.9, draw(g) {
    g.box(0, 0.42, 0.04, 1.8, 0.06, 0.5, K.wood); g.box(0, 0.62, -0.2, 1.8, 0.36, 0.05, K.wood);
    for (const x of [-0.8, 0.8]) g.box(x, 0, 0.04, 0.08, 0.42, 0.44, K.dark);
  } },
  planter: { fp: [-0.65, 0.65, -0.65, 0.65], r: 0.7, h: 0.8, len: 1.4, draw(g, rng) {
    g.cyl(0, 0, 0, 0.6, 0.5, K.stone); g.cyl(0, 0.5, 0, 0.5, 0.06, 0x5a4636); g.ball(0, 0.85, 0, 0.42, K.green, 0.9);
    for (let i = 0; i < 4; i++) g.ball(-0.3 + (i % 2) * 0.6, 0.95 + (i >> 1) * 0.1, -0.2 + (i >> 1) * 0.4, 0.1, [0xe98aa8, 0xf6d24a, 0xffffff, 0xd96ad0][Math.floor(rng() * 4)]);
  } },
  ginkgo: { fp: [-0.4, 0.4, -0.4, 0.4], r: 0.45, h: 3.4, len: 3.0, draw(g) {
    g.cyl(0, 0, 0, 0.18, 3.4, 0x6b5a48); g.ball(0, 4.5, 0, 1.9, K.ginkgo, 0.85); g.ball(0.8, 3.8, 0.3, 1.1, K.ginkgo2, 1); g.ball(-0.8, 3.7, -0.3, 1.0, K.ginkgo, 1); g.box(0, 0, 0, 1.1, 0.1, 1.1, K.stone2);
  } },
  lamp: { fp: [-0.2, 0.2, -0.2, 0.3], r: 0.25, h: 4.0, len: 0.8, draw(g) {   // community lamp: warm globe pair
    g.cyl(0, 0, 0, 0.12, 0.3, K.dark); g.cyl(0, 0.3, 0, 0.05, 3.5, K.dark); g.box(0, 3.75, 0.2, 0.05, 0.05, 0.5, K.dark);
    g.ball(0, 3.55, 0.45, 0.2, 0xfff0c8, 1, false, true); g.ball(0, 3.85, 0, 0.18, 0xfff0c8, 1, false, true);
  } },
  rack: { fp: [-1.3, 1.3, -0.35, 0.35], r: 0.6, h: 1.1, len: 2.7, draw(g, rng) {
    g.box(0, 0, 0, 2.5, 0.04, 0.5, K.dark);
    for (let i = 0; i < 4; i++) { const x = -0.95 + i * 0.63; g.box(x, 0.05, 0, 0.1, 0.5, 0.9, [0xdfe3e6, 0x3b6fb6, 0xc9453a, 0xe8c445][Math.floor(rng() * 4)]); g.box(x, 0.55, 0, 0.1, 0.45, 0.05, K.dark); g.box(x, 0.12, 0.3, 0.06, 0.45, 0.3, 0x222222); g.box(x, 0.12, -0.3, 0.06, 0.45, 0.3, 0x222222); }
  } },
  // ---- 光明禅寺 forecourt ----
  banner: { fp: [-0.3, 0.3, -0.3, 0.3], r: 0.35, h: 5.6, len: 1.2, draw(g) {
    g.cyl(0, 0, 0, 0.14, 0.3, K.stone2); g.cyl(0, 0.3, 0, 0.05, 5.3, K.dark); g.box(0, 5.5, 0, 0.9, 0.06, 0.06, K.gold);
    g.box(0, 2.4, 0, 0.62, 2.9, 0.03, 0xa3360f); g.sign(3, 0, 3.85, 0.025, 0.56, 2.8); g.sign(3, 0, 3.85, -0.025, 0.56, 2.8, true);
  } },
  stonelamp: { fp: [-0.3, 0.3, -0.3, 0.3], r: 0.35, h: 1.8, len: 0.9, draw(g) {
    g.box(0, 0, 0, 0.55, 0.22, 0.55, K.stone2); g.cyl(0, 0.22, 0, 0.1, 0.8, K.stone); g.box(0, 1.02, 0, 0.38, 0.32, 0.38, 0xffd08a, true); g.box(0, 1.34, 0, 0.6, 0.12, 0.6, K.stone2); g.ball(0, 1.55, 0, 0.1, K.stone2);
  } },
  burner: { fp: [-0.75, 0.75, -0.75, 0.75], r: 0.8, h: 1.7, len: 1.7, draw(g) {   // large bronze incense urn
    g.box(0, 0, 0, 1.3, 0.2, 1.3, K.stone2);
    for (const [x, z] of [[-0.4, -0.4], [0.4, -0.4], [-0.4, 0.4], [0.4, 0.4]]) g.cyl(x, 0.2, z, 0.08, 0.4, 0x6b5a2a);
    g.cyl(0, 0.6, 0, 0.55, 0.7, 0x7d6a2c); g.cyl(0, 1.3, 0, 0.5, 0.06, 0x3a2a14); g.box(0, 1.34, 0, 0.5, 0.2, 0.5, 0x4a3a1a); g.ball(0, 1.55, 0, 0.1, 0xff5a2a, 0.6, false, true);
    g.box(-0.62, 0.9, 0, 0.1, 0.35, 0.1, 0x6b5a2a); g.box(0.62, 0.9, 0, 0.1, 0.35, 0.1, 0x6b5a2a);
  } },
  lion: { fp: [-0.7, 0.7, -0.5, 0.5], r: 0.7, h: 1.5, len: 1.6, draw(g) {   // stone guardian lion on a plinth
    g.box(0, 0, 0, 1.3, 0.5, 0.9, K.stone2); g.box(0, 0.5, -0.05, 0.7, 0.55, 0.5, K.stone); g.box(0, 0.5, 0.25, 0.5, 0.25, 0.3, K.stone); g.ball(0, 1.25, 0.1, 0.3, K.stone, 1, true); g.box(0, 1.0, 0.2, 0.4, 0.1, 0.2, K.stone2);
  } },
  // ---- block interiors ----
  market: { fp: [-7, 7, -5, 5], r: 8.5, h: 4.5, cols: [[-6.9, -6.6, -4.9, -4.6, 4.5], [6.6, 6.9, -4.9, -4.6, 4.5], [-6.9, -6.6, 4.6, 4.9, 4.5], [6.6, 6.9, 4.6, 4.9, 4.5], [-0.15, 0.15, -4.9, -4.6, 4.5], [-0.15, 0.15, 4.6, 4.9, 4.5],
    [-6.2, -2.2, -4.5, -3.5, 1.0], [2.2, 6.2, -4.5, -3.5, 1.0], [-6.2, -2.2, 3.5, 4.5, 1.0], [2.2, 6.2, 3.5, 4.5, 1.0]], draw(g, rng) {
    g.box(0, 0, 0, 14, 0.08, 10, 0xb8b2a4);
    for (const x of [-6.75, 0, 6.75]) for (const z of [-4.75, 4.75]) g.box(x, 0.08, z, 0.3, 4.3, 0.3, K.steel);
    for (let i = 0; i < 7; i++) g.box(-6 + i * 2, 4.38, 0, 2.0, 0.14, 10.4, i % 2 ? 0xf3ead2 : 0x2f6fb8);
    g.box(0, 4.52, 0, 14.4, 0.2, 0.3, K.dark); for (const sd of [1, -1]) { g.box(0, 4.6, sd * 5.2, 2.6, 1.3, 0.1, K.dark); g.sign(5, 0, 5.25, sd * 5.27, 2.4, 1.2, sd < 0); }
    for (const [x, z] of [[-4.2, -4.0], [4.2, -4.0], [-4.2, 4.0], [4.2, 4.0]]) {
      g.box(x, 0.08, z, 4.0, 0.92, 0.9, K.wood2); g.box(x, 1.0, z, 4.1, 0.05, 1.0, K.wood);
      for (let i = 0; i < 8; i++) g.box(x - 1.6 + i * 0.46, 1.05, z + (rng() - 0.5) * 0.2, 0.4, 0.22, 0.34, CRATE[Math.floor(rng() * 6)]);
    }
    for (const x of [-3, 3]) g.box(x, 3.9, 0, 1.4, 0.08, 0.3, 0xfff0c8, true);
  } },
  pocket: { fp: [-4, 4, -3.5, 3.5], r: 5, h: 2.4, cols: [[-3.5, -2.4, -3.0, -1.9, 2.4], [-3.5, -2.4, -1.9, 0.9, 1.0], [1.4, 1.6, -3.1, -2.9, 2.4], [3.4, 3.6, -3.1, -2.9, 2.4], [1.4, 1.6, -0.4, -0.2, 2.4], [3.4, 3.6, -0.4, -0.2, 2.4]], draw(g, rng) {
    g.box(0, 0, 0, 8, 0.07, 7, 0x4f9a5e);
    g.box(-2.95, 0.07, -2.45, 1.1, 1.3, 1.1, 0xd8452f); g.box(-2.95, 1.37, -2.45, 1.3, 0.1, 1.3, 0x2f6fb8);   // slide tower + roof
    g.box(-2.95, 0.5, -0.5, 0.9, 0.12, 2.8, 0xf0c030, true && false);   // ramp (plain colour; not emissive)
    for (const x of [1.5, 3.5]) for (const z of [-3.0, -0.3]) g.box(x, 0.07, z, 0.12, 2.3, 0.12, K.steel);
    g.box(2.5, 2.3, -3.0, 2.2, 0.1, 0.12, K.steel); g.box(2.5, 2.3, -0.3, 2.2, 0.1, 0.12, K.steel); g.box(2.5, 2.3, -1.65, 2.2, 0.1, 0.12, K.steel);
    for (const x of [2.0, 3.0]) { g.box(x, 0.8, -1.65, 0.03, 1.5, 0.03, K.dark); g.box(x, 0.7, -1.65, 0.45, 0.05, 0.3, 0xd8452f); }
    g.box(0, 0.07, 2.7, 1.8, 0.45, 0.5, K.wood); g.box(0, 0.5, 2.9, 1.8, 0.4, 0.06, K.wood);
    g.cyl(-3.4, 0.07, 2.8, 0.35, 0.5, K.stone); g.ball(-3.4, 0.9, 2.8, 0.35, K.green, 0.9);
    g.box(3.3, 0.07, 2.9, 0.07, 1.3, 0.07, K.dark); g.sign(4, 3.3, 1.4, 2.95, 0.8, 0.8);
  } },
};
