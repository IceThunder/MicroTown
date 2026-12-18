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
  m.inst = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, metalness: 0.1 });
  return m;
}

// ---- instanced vehicle / tree geometries
function build(fn) {
  const k = new Kit(Math.random);
  k.setFrame(0, 0, 0);
  fn(k);
  const bk = [...k.chunks.values()][0].solid;
  return bk.geometry();
}
export function makeInstGeos() {
  const car = build(k => {
    k.box(0, 0.35, 0, 1.7, 0.6, 4.0, 0xffffff);
    k.box(0, 0.95, -0.15, 1.55, 0.5, 2.3, 0x28323a, 0, 0xffffff);
    k.box(0, 1.45, -0.15, 1.4, 0.08, 2.0, 0xffffff);
    for (const sx of [-0.85, 0.85]) for (const sz of [-1.3, 1.3]) k.box(sx, 0.0, sz, 0.22, 0.6, 0.62, 0x15171a);
  });
  const patrol = build(k => {
    k.box(0, 0.35, 0, 1.7, 0.38, 4.1, 0x15171a);
    k.box(0, 0.73, 0, 1.7, 0.3, 4.1, 0xffffff);
    k.box(0, 1.03, -0.15, 1.55, 0.5, 2.3, 0x28323a, 0, 0xffffff);
    k.box(0, 1.53, -0.15, 1.4, 0.08, 2.0, 0xffffff);
    k.box(0, 1.6, -0.15, 1.2, 0.14, 0.35, 0xe02020);
    for (const sx of [-0.85, 0.85]) for (const sz of [-1.3, 1.3]) k.box(sx, 0.0, sz, 0.22, 0.6, 0.62, 0x15171a);
  });
  const truck = build(k => {
    k.box(0, 0.5, -0.8, 2.5, 2.5, 7.0, 0xd02424);
    k.box(0, 0.5, 3.4, 2.5, 2.0, 2.0, 0xd02424);
    k.box(0, 1.9, 4.05, 2.2, 0.7, 0.1, 0x28323a);
    k.box(0, 1.2, -0.8, 2.52, 0.3, 7.0, 0xf2f2f2);
    k.box(0, 3.0, -0.8, 0.9, 0.35, 6.0, 0xb8bcc4);
    k.box(0, 2.5, 3.2, 1.2, 0.15, 0.3, 0xe02020);
    for (const sx of [-1.1, 1.1]) for (const sz of [-3, 0, 3.2]) k.box(sx, 0.0, sz, 0.3, 1.0, 1.0, 0x15171a);
  });
  const bus = build(k => {
    k.box(0, 0.45, 0, 2.5, 3.0, 10.5, 0xffffff);
    k.box(0, 1.4, 0, 2.52, 1.0, 9.6, 0x28323a);
    k.box(0, 0.45, 0, 2.52, 0.5, 10.5, 0x2f7a4a);
    for (const sx of [-1.15, 1.15]) for (const sz of [-3.4, 3.4]) k.box(sx, 0.0, sz, 0.3, 0.9, 1.0, 0x15171a);
  });
  const tree = build(k => {
    k.cyl(0, 0, 0, 0.22, 2.8, 0x7a5a3a, 6);
    k.geo(new THREE.IcosahedronGeometry(1, 0), 0, 3.9, 0, 2.2, 2.3, 2.2, 0, 0xffffff);
    k.geo(new THREE.IcosahedronGeometry(1, 0), 0.5, 5.0, 0.3, 1.5, 1.6, 1.5, 1, 0xf0ffe8);
  });
  return { car, patrol, truck, bus, tree };
}
