// MW 河西区 — old-town street-life geometry (vertex-coloured, one shared atlas texture). Local frame: +Z = front (faces the
// street), +X runs along the street, origin on the ground at the footprint centre. Every builder returns one merged geometry.
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { S, bi, cjkFont } from '../../core/i18n.js';

const COLS = 4, ROWS = 2;
const cellUV = (c, fu, fv) => {          // fu/fv in 0..1 inside cell c (fv up)
  const col = c % COLS, row = Math.floor(c / COLS);
  return [(col + 0.03 + fu * 0.94) / COLS, 1 - (row + 1) / ROWS + (0.03 + fv * 0.94) / ROWS];
};

/** the atlas: cell 0 white, 1 notice board, 2 shrine plaque, 3 breakfast stall sign, 4 mahjong/tea sign */
export function makeAtlas(THREE) {
  const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 512;
  const g = cv.getContext('2d'), font = cjkFont(), Z = 256;
  const cell = (c, fn) => { g.save(); g.translate((c % COLS) * Z, Math.floor(c / COLS) * Z); g.beginPath(); g.rect(0, 0, Z, Z); g.clip(); fn(); g.restore(); };
  const txt = (s, x, y, px, col, w = 'bold') => { g.font = `${w} ${px}px ${font}`; g.fillStyle = col; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(s, x, y); };
  cell(0, () => { g.fillStyle = '#fff'; g.fillRect(0, 0, Z, Z); });
  cell(1, () => {                                    // community notice board
    g.fillStyle = '#2f5d46'; g.fillRect(0, 0, Z, Z);
    g.fillStyle = '#f4efe0'; g.fillRect(10, 10, Z - 20, 44);
    const [a, b] = bi('社区公告栏', 'Community Notices', '町内掲示板');
    txt(a, Z / 2, 26, 26, '#7a1f1f'); txt(b, Z / 2, 45, 12, '#444', 'normal');
    const notes = [bi('周六 免费义诊', 'Sat: free check-up', '土曜 無料健診'), bi('周三 停水通知', 'Wed: water cut', '水曜 断水'), bi('寻猫启事 · 橘色', 'Lost cat (orange)', '迷い猫'), bi('绿川西 · 广场舞', 'Square dance 7pm', '広場ダンス')];
    const cols = ['#f6e58d', '#bfe3f2', '#f3c4c4', '#d8efc2'];
    notes.forEach(([zh, en], i) => {
      const x = 14 + (i % 2) * 118, y = 66 + Math.floor(i / 2) * 92;
      g.fillStyle = cols[i]; g.fillRect(x, y, 110, 84);
      txt(zh, x + 55, y + 30, 15, '#222'); txt(en, x + 55, y + 58, 11, '#555', 'normal');
    });
  });
  cell(2, () => {                                    // 土地庙 plaque
    g.fillStyle = '#9d1f1a'; g.fillRect(0, 0, Z, Z);
    g.strokeStyle = '#e6c15a'; g.lineWidth = 8; g.strokeRect(10, 10, Z - 20, Z - 20);
    const [a, b] = bi('土地庙', 'Earth God Shrine', '土地廟');
    txt(a, Z / 2, 100, 84, '#f2d27a'); txt(b, Z / 2, 188, 24, '#f2d27a', 'normal');
  });
  cell(3, () => {                                    // breakfast stall sign
    g.fillStyle = '#fff4d6'; g.fillRect(0, 0, Z, Z); g.fillStyle = '#c8453a'; g.fillRect(0, 0, Z, 14); g.fillRect(0, Z - 14, Z, 14);
    const [a, b] = bi('早点', 'Breakfast', '朝ごはん');
    txt(a, Z / 2, 92, 96, '#c8231b'); txt(S('豆浆 · 油条 · 包子', 'soy milk · dough sticks', '豆乳・揚げパン'), Z / 2, 178, 26, '#333'); txt(b, Z / 2, 218, 20, '#777', 'normal');
  });
  cell(4, () => {                                    // mahjong / tea sign
    g.fillStyle = '#2d6b4d'; g.fillRect(0, 0, Z, Z); g.strokeStyle = '#f0e6c4'; g.lineWidth = 6; g.strokeRect(8, 8, Z - 16, Z - 16);
    const [a, b] = bi('棋牌 · 茶水', 'Cards & Tea', '麻雀・お茶');
    txt(a, Z / 2, 100, 60, '#f7efd0'); txt(b, Z / 2, 180, 26, '#d8e8c8', 'normal');
  });
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  return tex;
}

/** tiny part collector -> merged geometry */
function Parts(THREE) {
  const a = [];
  const paint = (g, col, uv) => {
    const n = g.attributes.position.count, c = new THREE.Color(col), cc = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { cc[i * 3] = c.r; cc[i * 3 + 1] = c.g; cc[i * 3 + 2] = c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(cc, 3));
    if (!uv) { const u = g.attributes.uv; const [pu, pv] = cellUV(0, 0.5, 0.5); for (let i = 0; i < n; i++) u.setXY(i, pu, pv); }
    a.push(g);
  };
  return {
    box(w, h, d, x, y, z, col, rx = 0, rz = 0) { const g = new THREE.BoxGeometry(w, h, d); if (rx) g.rotateX(rx); if (rz) g.rotateZ(rz); g.translate(x, y + h / 2, z); paint(g, col); },
    cyl(rt, rb, h, x, y, z, col, seg = 6, axis = 'y') { const g = new THREE.CylinderGeometry(rt, rb, h, seg, 1); if (axis === 'z') g.rotateX(Math.PI / 2); g.translate(x, y + h / 2, z); paint(g, col); },
    sph(r, x, y, z, col, sy = 1, detail = 0) { const g = new THREE.IcosahedronGeometry(r, detail); g.scale(1, sy, 1); g.translate(x, y, z); paint(g, col); },
    quad(w, h, x, yc, z, cell) {
      const g = new THREE.PlaneGeometry(w, h), u = g.attributes.uv;
      for (let i = 0; i < u.count; i++) { const [pu, pv] = cellUV(cell, u.getX(i), u.getY(i)); u.setXY(i, pu, pv); }
      g.translate(x, yc, z); paint(g, 0xffffff, true);
    },
    done() { const m = mergeGeometries(a.map(g => (g.index ? g.toNonIndexed() : g))); a.forEach(g => g.dispose()); return m; },
  };
}

/** geometry + local footprint [x0,x1,z0,z1] + collider boxes (local, y0..y1) + glow points + depth/len for placement */
export function buildItems(THREE) {
  const K = {};
  const def = (name, fp, build, extra = {}) => { const p = Parts(THREE); build(p); const geo = p.done(); K[name] = { geo, fp, glow: [], cols: [], ...extra, tri: extra.tri ?? geo.attributes.position.count / 3 }; };

  def('stall', [-1.65, 1.55, -0.75, 0.75], (p) => {
    p.box(1.6, 0.78, 0.8, -0.7, 0.18, 0, 0xd8d2c4); p.box(1.62, 0.1, 0.82, -0.7, 0.4, 0, 0x4a6a8a);
    p.box(1.7, 0.05, 0.88, -0.7, 0.96, 0, 0x9b7a52);
    for (const z of [-0.42, 0.42]) p.cyl(0.18, 0.18, 0.06, -1.2, 0, z, 0x2b2b2b, 6, 'z');
    for (let i = 0; i < 2; i++) p.cyl(0.22, 0.22, 0.14, -1.0, 1.01 + i * 0.14, 0, 0xc9a46a, 6);
    p.cyl(0.2, 0.2, 0.3, -0.35, 1.01, 0, 0xb9bec2, 6);
    for (const [x, z, h] of [[-1.55, -0.5, 2.3], [0.15, -0.5, 2.3], [-1.55, 0.55, 2.1], [0.15, 0.55, 2.1]]) p.box(0.04, h, 0.04, x, 0, z, 0x8a8f94);
    for (let k = 0; k < 4; k++) p.box(0.45, 0.04, 1.3, -1.45 + k * 0.45, 2.15, 0.02, k % 2 ? 0xf1ead8 : 0xc8453a, 0.17);
    p.quad(1.0, 0.5, -0.7, 1.66, 0.62, 3);
    p.box(0.8, 0.04, 0.8, 0.95, 0.72, 0, 0xe9e2d0); p.box(0.1, 0.72, 0.1, 0.95, 0, 0, 0x777777);
    for (const [x, z, c] of [[0.5, 0.6, 0xd2453b], [1.4, 0.6, 0x3b6fb6], [0.95, -0.62, 0xd2453b], [0.2, 0.0, 0x3b6fb6]]) p.box(0.28, 0.32, 0.28, x, 0, z, c);
  }, { cols: [[-1.55, 0.15, -0.45, 0.45, 1.1], [0.35, 1.55, -0.75, 0.75, 0.8]], glow: [[-1.2, 2.05, 0.3], [-0.2, 2.05, 0.3]], r: 1.2, len: 3.2, cast: true });

  def('mahjong', [-1.2, 1.5, -1.0, 1.0], (p) => {
    p.box(0.9, 0.05, 0.9, 0, 0.72, 0, 0x2f6b4a); p.box(0.12, 0.72, 0.12, 0, 0, 0, 0x6f4e32);
    for (const [x, z] of [[-0.75, 0], [0.75, 0], [0, -0.75], [0, 0.75]]) p.box(0.3, 0.4, 0.3, x, 0, z, 0xd9ccb0);
    p.cyl(0.12, 0.17, 3.0, 1.3, 0, -0.2, 0x6b5240, 6);
    p.sph(1.5, 0.6, 3.5, 0, 0x4f8f3c, 0.65, 1); p.sph(1.1, 1.3, 3.9, 0.4, 0x5da048, 0.7); p.sph(1.0, -0.2, 3.7, -0.5, 0x437f35, 0.7);
    p.quad(0.5, 0.5, 1.3, 1.5, 0.0, 4);
  }, { cols: [[-0.95, 0.95, -0.95, 0.95, 0.8], [1.15, 1.45, -0.35, -0.05, 3.2]], glow: [[0.3, 2.4, 0.4]], r: 1.1, len: 2.7 });

  def('ebike', [-0.85, 0.85, -0.3, 0.3], (p) => {
    for (const x of [-0.62, 0.62]) p.cyl(0.27, 0.27, 0.08, x, 0, 0, 0x222222, 6, 'z');
    p.box(0.9, 0.08, 0.34, 0, 0.28, 0, 0xffffff); p.box(0.1, 0.7, 0.3, 0.55, 0.3, 0, 0xffffff); p.box(0.55, 0.1, 0.28, -0.2, 0.58, 0, 0x2a2a2a);
    p.box(0.4, 0.3, 0.26, -0.5, 0.3, 0, 0xffffff); p.box(0.06, 0.06, 0.62, 0.5, 1.0, 0, 0x2a2a2a);
  }, { cols: [[-0.85, 0.85, -0.3, 0.3, 1.1]], r: 0.3, len: 1.7, tint: [0xdfe3e6, 0xc9453a, 0x3b6fb6, 0xe8c445, 0x4aa36b, 0x777777] });

  def('trike', [-1.3, 1.1, -0.6, 0.6], (p) => {
    p.box(1.4, 0.12, 1.0, -0.45, 0.35, 0, 0x6a6a66); p.box(1.4, 0.4, 0.06, -0.45, 0.47, -0.5, 0xffffff); p.box(1.4, 0.4, 0.06, -0.45, 0.47, 0.5, 0xffffff);
    p.box(1.2, 0.5, 0.86, -0.45, 0.6, 0, 0xcfc3a0);                                  // tarp-covered load
    for (const z of [-0.5, 0.5]) p.cyl(0.3, 0.3, 0.07, -0.8, 0, z, 0x222222, 6, 'z');
    p.cyl(0.28, 0.28, 0.07, 0.85, 0, 0, 0x222222, 6, 'z'); p.box(0.06, 0.8, 0.06, 0.7, 0.3, 0, 0x333333); p.box(0.06, 0.06, 0.6, 0.7, 1.1, 0, 0x333333);
    p.box(0.4, 0.1, 0.34, 0.25, 0.7, 0, 0x2a2a2a);
  }, { cols: [[-1.3, 1.1, -0.6, 0.6, 1.1]], r: 0.6, len: 2.4, tint: [0xffffff, 0xe0b46a, 0x88b6d8, 0xd77a6a] });

  def('planter', [-0.9, 1.3, -0.25, 0.25], (p) => {
    for (const [x, c] of [[-0.6, 0x3e8f3a], [0, 0x6aa84f], [0.6, 0x2f7d46]]) { p.box(0.55, 0.34, 0.38, x, 0, 0, 0xf2f2ee); p.sph(0.22, x, 0.5, 0, c, 0.9); }
    p.cyl(0.18, 0.13, 0.3, 1.1, 0, 0, 0xb5603c, 6); p.sph(0.2, 1.1, 0.5, 0, 0xe36a8a, 0.8);
  }, { cols: [[-0.9, 1.3, -0.25, 0.25, 0.7]], r: 0.25, len: 2.2 });

  def('rack', [-0.8, 0.8, -0.4, 0.4], (p) => {
    for (const x of [-0.6, 0.6]) { p.box(0.03, 1.5, 0.03, x, 0, -0.2, 0x9aa0a6, -0.15); p.box(0.03, 1.5, 0.03, x, 0, 0.2, 0x9aa0a6, 0.15); }
    p.box(1.3, 0.03, 0.03, 0, 1.42, 0, 0x9aa0a6);
    [[-0.5, 0xf2f2f2], [-0.15, 0x8fb8de], [0.2, 0xf1c9d0], [0.5, 0xf5e08a]].forEach(([x, c]) => p.box(0.3, 0.55, 0.02, x, 0.85, 0, c));
    p.box(0.8, 0.4, 0.02, 0, 0.45, 0.05, 0xdde8c8);
  }, { cols: [[-0.8, 0.8, -0.35, 0.35, 1.5]], r: 0.4, len: 1.7 });

  def('shrine', [-0.55, 0.55, -0.43, 0.55], (p) => {
    p.box(0.9, 0.5, 0.7, 0, 0, 0, 0x8f5a43); p.box(0.8, 0.55, 0.6, 0, 0.5, 0, 0xb73a2c); p.box(0.5, 0.4, 0.05, 0, 0.58, 0.3, 0x2a1a14);
    p.box(0.6, 0.05, 0.28, 0, 0.5, 0.45, 0x9a9a92); p.quad(0.5, 0.2, 0, 0.28, 0.355, 2);
    p.box(1.1, 0.07, 0.85, 0, 1.08, 0, 0x3d3d44); p.box(0.9, 0.09, 0.12, 0, 1.15, 0, 0x2b2b30);
    p.box(1.1, 0.05, 0.12, 0, 1.0, 0.43, 0x3d3d44, 0.45); p.box(1.1, 0.05, 0.12, 0, 1.0, -0.43, 0x3d3d44, -0.45);
    p.cyl(0.1, 0.08, 0.18, 0, 0.55, 0.45, 0xc9a23a, 6); p.box(0.1, 0.2, 0.01, 0, 0.73, 0.45, 0xb02a20);
    p.sph(0.06, -0.2, 0.58, 0.5, 0xe8872a, 1, 0); p.sph(0.06, 0.2, 0.58, 0.5, 0xe8872a, 1, 0);
  }, { cols: [[-0.55, 0.55, -0.43, 0.55, 1.2]], glow: [[0, 0.75, 0.2], [0, 0.62, 0.52]], r: 0.55, len: 1.1 });

  def('lamp', [-0.15, 0.15, -0.15, 0.6], (p) => {
    p.cyl(0.14, 0.17, 0.3, 0, 0, 0, 0x2f3d35, 6); p.cyl(0.05, 0.07, 3.6, 0, 0.3, 0, 0x3a4a3f, 6);
    p.box(0.05, 0.05, 0.55, 0, 3.78, 0.28, 0x3a4a3f); p.sph(0.2, 0, 3.6, 0.5, 0xf0e6c8, 1.1, 1); p.cyl(0.05, 0.24, 0.12, 0, 3.75, 0.5, 0x3a4a3f, 6);
  }, { cols: [[-0.15, 0.15, -0.15, 0.15, 3.9]], glow: [[0, 3.6, 0.5]], r: 0.2, len: 0.4, gs: 1.6 });

  def('board', [-0.75, 0.75, -0.15, 0.2], (p) => {
    for (const x of [-0.55, 0.55]) p.box(0.07, 1.9, 0.07, x, 0, 0, 0x6d747a);
    p.box(1.3, 1.0, 0.08, 0, 0.9, 0, 0x5a3d28); p.quad(1.14, 0.88, 0, 1.4, 0.045, 1);
    p.box(1.5, 0.06, 0.32, 0, 1.97, 0.05, 0x3d4a52, 0.2);
  }, { cols: [[-0.75, 0.75, -0.12, 0.15, 2.05]], glow: [[0, 1.95, 0.22]], r: 0.3, len: 1.6 });

  // clothes line across a 12 m lane, hung between two poles at the lane edges (no collision at line height; poles are solid)
  def('laundry', [-6.5, 6.5, -0.3, 0.3], (p) => {
    for (const x of [-6.2, 6.2]) p.box(0.12, 6.0, 0.12, x, 0, 0, 0x6b6f72);
    p.box(12.4, 0.02, 0.02, 0, 5.0, 0, 0x555555); p.box(12.4, 0.02, 0.02, 0, 4.99, 0.3, 0x555555);
    const pal = [0xf6f6f6, 0x5fa0d8, 0xf08aa0, 0xf5d24a, 0x6fc383, 0xb784d6, 0xee7a50, 0xffffff];
    for (let i = 0; i < 7; i++) { const x = -5.0 + i * 1.6 + (i % 3) * 0.1, h = 0.8 + (i % 3) * 0.2; p.box(0.6 + (i % 2) * 0.15, h, 0.03, x, 5.0 - h, 0, pal[i]); }
    for (let i = 0; i < 3; i++) { const x = -4.2 + i * 2.8; p.box(0.5, 1.0, 0.03, x, 4.0, 0.3, pal[(i * 2 + 1) % 8]); p.box(0.5, 0.9, 0.03, x + 0.6, 4.1, 0.3, 0x3f66a0); }
    p.box(1.9, 1.3, 0.03, 4.0, 3.7, 0.3, 0xf0ead8);
  }, { r: 0.3, len: 0 });
  return K;
}
