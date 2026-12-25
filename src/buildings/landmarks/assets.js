import * as THREE from 'three';
import { Kit } from './kit.js';
import { cjkFont } from '../../core/i18n.js';

function tex(canvas, srgb = true, rep = true) {
  const t = new THREE.CanvasTexture(canvas);
  if (rep) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  t.anisotropy = 4;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const mk = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

// 2x2 cells of 128px each. lit pattern is shared by albedo/emissive.
function facadeTextures(kind) {
  const S = 256, C = 128;
  const a = mk(S, S), e = mk(S, S);
  const g = a.getContext('2d'), ge = e.getContext('2d');
  ge.fillStyle = '#000'; ge.fillRect(0, 0, S, S);
  let seed = kind.charCodeAt(0) * 97;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let cy = 0; cy < 2; cy++) for (let cx = 0; cx < 2; cx++) {
    const ox = cx * C, oy = cy * C;
    const lit = rnd() < 0.55;
    if (kind === 'A') {
      g.fillStyle = '#efede6'; g.fillRect(ox, oy, C, C);
      g.fillStyle = '#d9d6cc'; g.fillRect(ox, oy + 100, C, 5);
      g.fillStyle = '#5b7186'; g.fillRect(ox + 20, oy + 28, 88, 70);
      g.fillStyle = '#8fa9bf'; g.fillRect(ox + 20, oy + 28, 88, 18);
      g.fillStyle = '#e8e8e8'; g.fillRect(ox + 62, oy + 28, 4, 70);
      g.fillStyle = '#b8b4a8'; g.fillRect(ox + 16, oy + 98, 96, 4);
      if (lit) { ge.fillStyle = '#ffd890'; ge.fillRect(ox + 22, oy + 30, 84, 66); }
    } else if (kind === 'B') {
      g.fillStyle = '#f3f1ea'; g.fillRect(ox, oy, C, C);
      g.fillStyle = '#d6d3c8'; g.fillRect(ox, oy + 106, C, 6);
      g.fillStyle = '#62788d'; g.fillRect(ox, oy + 26, C, 78);
      g.fillStyle = '#9ab3c6'; g.fillRect(ox, oy + 26, C, 14);
      g.fillStyle = '#e6e6e2'; g.fillRect(ox, oy + 26, 3, 78); g.fillRect(ox + 62, oy + 26, 4, 78);
      if (lit) { ge.fillStyle = '#ffe0a0'; ge.fillRect(ox + 4, oy + 28, 58, 74); }
      if (rnd() < 0.5) { ge.fillStyle = '#ffe0a0'; ge.fillRect(ox + 68, oy + 28, 58, 74); }
    } else { // C curtain wall
      g.fillStyle = '#6f8da6'; g.fillRect(ox, oy, C, C);
      g.fillStyle = '#9bb5c8'; g.fillRect(ox, oy, C, 30);
      g.fillStyle = '#4f6679'; g.fillRect(ox, oy + 104, C, 24);
      g.fillStyle = '#d4dade'; g.fillRect(ox, oy, 3, C); g.fillRect(ox + 64, oy, 2, C);
      g.fillRect(ox, oy + 102, C, 3);
      if (lit) { ge.fillStyle = '#ffe6b0'; ge.fillRect(ox + 4, oy + 4, 58, 98); }
      if (rnd() < 0.6) { ge.fillStyle = '#ffe6b0'; ge.fillRect(ox + 68, oy + 4, 58, 98); }
    }
  }
  return { map: tex(a), em: tex(e) };
}

const STYLES = {
  board: ['#f6f4ec', '#1c2026', '#8a8f96'],
  red: ['#c4161c', '#ffffff', '#ffffff'],
  blue: ['#1b4a8a', '#ffffff', '#9ec0ee'],
  navy: ['#12306b', '#f6e6a0', '#f6e6a0'],
  green: ['#1f7a3a', '#ffffff', '#c8f0d0'],
  dark: ['#1b212c', '#f0d890', '#c0a860'],
  orange: ['#e8730e', '#ffffff', '#fff0d0'],
  post: ['#d9101c', '#ffffff', '#ffffff'],
  white: ['#ffffff', '#c4161c', '#c4161c'],
  mall: ['#b0147a', '#ffffff', '#ffd6f0'],
  pink: ['#f4d6e0', '#7a1250', '#7a1250'],
  wood: ['#6a4a2e', '#f5ead0', '#e0c8a0'],
  p: ['#1d4fa0', '#ffffff', '#ffffff'],
};

export function buildSignAtlas(list) {
  const CW = 512, CHh = 64, cols = 4, rows = 64;
  const c = mk(CW * cols, CHh * rows);
  const g = c.getContext('2d');
  g.fillStyle = '#888'; g.fillRect(0, 0, c.width, c.height);
  list.forEach((s, i) => {
    if (i >= cols * rows) return;
    const x = (i % cols) * CW, y = Math.floor(i / cols) * CHh;
    const st = STYLES[s.style] || STYLES.board;
    g.fillStyle = st[0]; g.fillRect(x, y, CW, CHh);
    g.strokeStyle = st[2]; g.lineWidth = 3; g.strokeRect(x + 3, y + 3, CW - 6, CHh - 6);
    g.save();
    g.textBaseline = 'middle';
    const f1 = `bold 38px ${cjkFont()}`;
    const f2 = `600 20px ${cjkFont()}`;
    g.font = f1; const w1 = g.measureText(s.text).width;
    g.font = f2; const w2 = s.sub ? g.measureText(s.sub).width : 0;
    const gap = s.sub ? 14 : 0, tot = w1 + gap + w2, maxW = CW - 28;
    const sc = Math.min(1, maxW / tot);
    g.translate(x + CW / 2, y + CHh / 2 + 1); g.scale(sc, 1); g.translate(-tot / 2, 0);
    g.fillStyle = st[1]; g.font = f1; g.fillText(s.text, 0, 0);
    if (s.sub) { g.fillStyle = st[2]; g.font = f2; g.fillText(s.sub, w1 + gap, 4); }
    g.restore();
  });
  return tex(c, true, false);
}

export function makeMaterials() {
  const m = {};
  m.solid = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0.0 });
  m.facade = {};
  // H = civic office facade (same window pattern as B) that stays partly lit by day and night
  for (const k of ['A', 'B', 'C', 'H']) {
    const t = facadeTextures(k === 'H' ? 'B' : k);
    m.facade[k] = new THREE.MeshStandardMaterial({
      map: t.map, emissiveMap: t.em, emissive: 0xffffff, emissiveIntensity: 0, vertexColors: true,
      roughness: k === 'C' ? 0.35 : 0.75, metalness: k === 'C' ? 0.2 : 0.0,
    });
  }
  m.sign = new THREE.MeshStandardMaterial({ roughness: 0.6, metalness: 0, emissive: 0xffffff, emissiveIntensity: 0 });
  return m;
}
