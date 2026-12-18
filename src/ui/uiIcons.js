// =====================================================================
//  Shared pictogram set for the door icons (world), the teleport list and the city map.
//  Each icon = coloured pin + white glyph, drawn procedurally on a 2D canvas (no assets).
// =====================================================================
import { S } from '../core/i18n.js';

export const ICON_KEYS = ['residence', 'shop', 'station', 'public', 'link', 'hub'];

export const ICONS = {
  residence: { color: '#2f9e6a', label: S('住宅（E 进入）', 'Residence (E to enter)', '住宅（Eで入る）') },
  shop: { color: '#ee8a1f', label: S('商店', 'Shop', '店舗') },
  station: { color: '#2a74e0', label: S('轨道交通站', 'Metro / LRT station', '駅') },
  public: { color: '#7c55d4', label: S('公共建筑', 'Public building', '公共施設') },
  link: { color: '#12a1a6', label: S('办公楼大堂 / 地下连通', 'Office lobby / underground link', 'オフィス・地下連絡') },
  hub: { color: '#dc4a33', label: S('枢纽 / 客运站', 'Hub / coach station', 'ターミナル') },
};

/** white glyph centred on (0,0), fits in about +-22 */
const GLYPH = {
  residence(g) {
    g.beginPath(); g.moveTo(-23, -2); g.lineTo(0, -23); g.lineTo(23, -2); g.lineTo(17, -2); g.lineTo(17, 18); g.lineTo(-17, 18); g.lineTo(-17, -2); g.closePath(); g.fill();
    g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(-5, 4, 10, 14);
  },
  shop(g) {
    g.beginPath(); g.moveTo(-23, -6); g.lineTo(-17, -22); g.lineTo(17, -22); g.lineTo(23, -6); g.closePath(); g.fill();
    g.fillRect(-18, -2, 36, 22);
    g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(-6, 6, 12, 14); g.fillRect(-15, 2, 7, 7); g.fillRect(8, 2, 7, 7);
  },
  station(g) {
    g.beginPath(); g.roundRect(-17, -22, 34, 36, 8); g.fill();
    g.fillStyle = 'rgba(0,0,0,.4)'; g.fillRect(-12, -17, 24, 14); g.fillRect(-12, 3, 5, 5); g.fillRect(7, 3, 5, 5);
    g.fillStyle = '#fff'; g.fillRect(-20, 18, 6, 5); g.fillRect(14, 18, 6, 5); g.fillRect(-15, 14, 4, 6); g.fillRect(11, 14, 4, 6);
  },
  public(g) {
    g.beginPath(); g.moveTo(-23, -8); g.lineTo(0, -23); g.lineTo(23, -8); g.closePath(); g.fill();
    for (const x of [-16, -5, 6, 16]) g.fillRect(x - 3, -5, 6, 20);
    g.fillRect(-23, 17, 46, 6);
  },
  link(g) { // stairs going down + arrow
    g.beginPath(); g.moveTo(-22, -20); g.lineTo(-8, -20); g.lineTo(-8, -9); g.lineTo(3, -9); g.lineTo(3, 2); g.lineTo(14, 2); g.lineTo(14, 13); g.lineTo(22, 13); g.lineTo(22, 22); g.lineTo(-22, 22); g.closePath(); g.fill();
    g.fillStyle = 'rgba(0,0,0,.35)'; g.beginPath(); g.moveTo(-17, -4); g.lineTo(-8, 8); g.lineTo(-1, 8); g.lineTo(-10, -4); g.closePath(); g.fill();
  },
  hub(g) {
    g.beginPath(); g.roundRect(-21, -22, 42, 37, 7); g.fill();
    g.fillStyle = 'rgba(0,0,0,.4)'; g.fillRect(-16, -17, 32, 14); g.fillRect(-16, 4, 6, 5); g.fillRect(10, 4, 6, 5);
    g.fillStyle = '#fff'; g.beginPath(); g.arc(-12, 18, 5, 0, 6.3); g.arc(12, 18, 5, 0, 6.3); g.fill();
  },
};

/** draw the pin of icon `key` into g; (cx, cy) = centre of the cell, s = cell size in px */
export function drawIcon(g, key, cx, cy, s) {
  const def = ICONS[key]; if (!def) return;
  const k = s / 128;
  g.save(); g.translate(cx, cy); g.scale(k, k);
  g.lineJoin = 'round';
  // pin: disc (0,-12) r40 + tail to (0,58)
  g.fillStyle = '#ffffff';
  g.beginPath(); g.arc(0, -12, 43, 0, Math.PI * 2); g.moveTo(-17, 22); g.lineTo(0, 60); g.lineTo(17, 22); g.closePath(); g.fill();
  g.fillStyle = def.color;
  g.beginPath(); g.arc(0, -12, 37, 0, Math.PI * 2); g.moveTo(-14, 22); g.lineTo(0, 52); g.lineTo(14, 22); g.closePath(); g.fill();
  g.save(); g.translate(0, -12); g.scale(0.92, 0.92); g.fillStyle = '#fff'; GLYPH[key](g); g.restore();
  g.restore();
}

const urlCache = new Map();
/** data URL (PNG) of one icon, for DOM <img> use */
export function iconURL(key, px = 48) {
  const k = key + px;
  if (urlCache.has(k)) return urlCache.get(k);
  const c = document.createElement('canvas'); c.width = c.height = px;
  drawIcon(c.getContext('2d'), key, px / 2, px * 0.42, px * 0.9);
  const u = c.toDataURL('image/png'); urlCache.set(k, u); return u;
}

/** the 4x2 atlas used by the world door icons (cell i = ICON_KEYS[i]); returns the canvas */
export function makeAtlas(cell = 128) {
  const c = document.createElement('canvas'); c.width = cell * 4; c.height = cell * 2;
  const g = c.getContext('2d');
  ICON_KEYS.forEach((key, i) => drawIcon(g, key, (i % 4 + 0.5) * cell, (Math.floor(i / 4) + 0.5) * cell + cell * 0.04, cell * 0.9));
  return c;
}
