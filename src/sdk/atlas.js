import * as THREE from 'three';
import { N, S, pair, cjkFont } from '../core/i18n.js';
import { mulberry32 } from '../core/rng.js';

function makeBrand(id, category, zh, en, ja, bg, fg = '#ffffff', accent = '#ffd166') {
  const names = N(zh, en, ja);
  return {
    id,
    category,
    names,
    get name() { return S(zh, en, ja); },
    bg,
    fg,
    accent,
  };
}

/** Deterministic catalog of fictional MicroTown shop & civic brands. */
export const FICTIONAL_BRANDS = [
  makeBrand('aoba_coffee', 'cafe', '青叶咖啡', 'Aoba Coffee', '青葉コーヒー', '#2f5d50', '#ffffff', '#d9f0c7'),
  makeBrand('morning_mist', 'cafe', '晨雾茶寮', 'Morning Mist Tea', '朝霧茶寮', '#3b6e5c', '#ffffff', '#fde68a'),
  makeBrand('ginkgo_ramen', 'food', '银杏拉面', 'Ginkgo Ramen', '銀杏ラーメン', '#b83b2b', '#ffffff', '#fcd34d'),
  makeBrand('southwind_bakery', 'food', '南风面包房', 'Southwind Bakery', '南風ベーカリー', '#c97a2b', '#ffffff', '#fff7ed'),
  makeBrand('seagull_fresh', 'food', '海鸥鲜果', 'Seagull Fresh', 'かもめ青果', '#2e8b57', '#ffffff', '#bbf7d0'),
  makeBrand('tide_izakaya', 'food', '潮汐夜食', 'Tide Bistro', '潮汐食堂', '#283c5f', '#ffffff', '#fca5a5'),
  makeBrand('glimmer_books', 'retail', '微光书局', 'Glimmer Books', '微光書店', '#364966', '#ffffff', '#bae6fd'),
  makeBrand('starweave', 'retail', '织星服饰', 'Starweave Apparel', '織星アパレル', '#6b3fa0', '#ffffff', '#e9d5ff'),
  makeBrand('clearsky_mart', 'retail', '晴空百货', 'ClearSky Mart', '晴空マート', '#1d7a8c', '#ffffff', '#cffafe'),
  makeBrand('amber_florist', 'retail', '琥珀花房', 'Amber Florist', '琥珀花店', '#c74b6f', '#ffffff', '#ffe4e6'),
  makeBrand('prism_optical', 'tech', '棱镜光学', 'Prism Optical', 'プリズム眼鏡', '#2d6cc8', '#ffffff', '#dbeafe'),
  makeBrand('pulse_digital', 'tech', '脉冲数码', 'Pulse Digital', 'パルス電器', '#1c4e80', '#ffffff', '#7dd3fc'),
  makeBrand('anhe_pharmacy', 'health', '安和药房', 'Anhe Pharmacy', '安和薬局', '#248f6e', '#ffffff', '#d1fae5'),
  makeBrand('spruce_cleaners', 'service', '云杉洗衣', 'Spruce Cleaners', '杉クリーニング', '#3d7ab8', '#ffffff', '#e0f2fe'),
  makeBrand('microtown_hub', 'civic', '微町驿站', 'MicroTown Hub', '微町ステーション', '#334155', '#ffffff', '#fde047'),
  makeBrand('civic_culture', 'civic', '市民文化馆', 'Civic Culture Hall', '市民文化館', '#7c2d12', '#ffffff', '#fed7aa'),
];

/** Deterministically pick a fictional brand, optionally filtered by category. */
export function pickBrand(rng, category) {
  const rand = typeof rng === 'function' ? rng : mulberry32(1);
  let pool = category ? FICTIONAL_BRANDS.filter((b) => b.category === category) : FICTIONAL_BRANDS;
  if (pool.length === 0) pool = FICTIONAL_BRANDS;
  const idx = Math.min(pool.length - 1, Math.floor(rand() * pool.length));
  return pool[idx];
}

/** Normalized UV rectangle for cell `index` in a `cols x rows` atlas (Three.js flipY=true). */
export function uvRect(index, cols, rows, inset = 0.002) {
  const col = index % cols;
  const row = Math.floor(index / cols);
  const u0 = col / cols + inset;
  const u1 = (col + 1) / cols - inset;
  const v0 = 1 - (row + 1) / rows + inset;
  const v1 = 1 - row / rows - inset;
  return { u0, v0, u1, v1 };
}

const FALLBACK_COLORS = ['#c8372d', '#2d6cc8', '#2f9e5b', '#d98a1c', '#7a3fb0', '#1a9aa0', '#c74b6f', '#3c4a57'];

function resolveEntryLabels(entry) {
  if (entry && typeof entry === 'object' && entry.primary !== undefined) {
    return [String(entry.primary), String(entry.secondary ?? '')];
  }
  if (entry && typeof entry === 'object' && entry.names) {
    return pair(entry.names);
  }
  if (entry && typeof entry === 'object' && ('zh' in entry || 'en' in entry || 'ja' in entry)) {
    return pair(entry);
  }
  return pair(String(entry ?? ''));
}

/**
 * Build sign atlas layout + cell UVs (and CanvasTexture when `document` exists).
 */
export function buildSignAtlas(entries = FICTIONAL_BRANDS, { cols = 4, cellW = 256, cellH = 128 } = {}) {
  const list = Array.isArray(entries) ? entries : [];
  const rows = Math.max(1, Math.ceil(Math.max(1, list.length) / cols));
  const width = cols * cellW;
  const height = rows * cellH;

  const cells = list.map((entry, index) => {
    const [primary, secondary] = resolveEntryLabels(entry);
    const rect = uvRect(index, cols, rows);
    return { index, ...rect, primary, secondary };
  });

  let texture = null;
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const g = canvas.getContext('2d');
    g.fillStyle = '#1c1f22';
    g.fillRect(0, 0, width, height);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const font = cjkFont();

    for (let i = 0; i < list.length; i++) {
      const entry = list[i];
      const cell = cells[i];
      const col = i % cols;
      const row = Math.floor(i / cols);
      const cx = col * cellW;
      const cy = row * cellH;

      g.fillStyle = (entry && entry.bg) || FALLBACK_COLORS[i % FALLBACK_COLORS.length];
      g.fillRect(cx + 4, cy + 4, cellW - 8, cellH - 8);
      g.strokeStyle = (entry && entry.accent) || '#ffffff';
      g.lineWidth = 3;
      g.strokeRect(cx + 8, cy + 8, cellW - 16, cellH - 16);

      g.fillStyle = (entry && entry.fg) || '#ffffff';
      if (cell.secondary) {
        g.font = `bold ${Math.round(cellH * 0.34)}px ${font}`;
        g.fillText(cell.primary, cx + cellW / 2, cy + cellH * 0.4);
        g.font = `600 ${Math.round(cellH * 0.16)}px ${font}`;
        g.fillText(cell.secondary, cx + cellW / 2, cy + cellH * 0.75);
      } else {
        g.font = `bold ${Math.round(cellH * 0.38)}px ${font}`;
        g.fillText(cell.primary, cx + cellW / 2, cy + cellH * 0.52);
      }
    }

    texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;
  }

  return { cols, rows, width, height, cells, texture };
}
