// Procedural sign atlas (one 4096x2048 canvas): shop fascia cells, blade cells, billboard cells, solid swatches.
//   y 0..1024    : 8x8 cells of 512x128   (shop fascia, 4:1)
//   y 1024..1536 : 31 cells of 128x512    (blade signs, 1:4) + solid swatch column at x 3968
//   y 1536..2048 : 8x2 cells of 512x256   (billboards / LED content, 2:1)
export const ATLAS = { W: 4096, H: 2048, BB_Y: 1536, BB_COLS: 8, BB_ROWS: 2 };

const FONT = '"Noto Sans CJK SC","Noto Sans SC","Source Han Sans SC","Microsoft YaHei","PingFang SC","WenQuanYi Micro Hei",sans-serif';
const COLS = ['#d8232a', '#f08a00', '#ffc400', '#12a150', '#0aa5a8', '#1f6fe0', '#7a3fd1', '#e0338a', '#f2542d', '#00a6e6'];
const NAMES = ['蜀香', '川味', '阿福', '老街', '小满', '福满楼', '鼎盛', '悦来', '星辰', '鲜到家', '拾味', '一品', '云顶', '初见', '柒号', '乐享', '优选', '康源', '明月', '双喜', '金鼎', '锦绣', '清欢', '喜来', '百味', '八方', '聚缘'];
const CATS = [['火锅', 'HOT POT'], ['奶茶', 'MILK TEA'], ['便利店', '24H MART'], ['药房', 'PHARMACY'], ['面馆', 'NOODLES'], ['烧烤', 'BBQ'],
  ['超市', 'SUPERMARKET'], ['咖啡', 'COFFEE'], ['书店', 'BOOKS'], ['眼镜', 'OPTICAL'], ['手机', 'MOBILE'], ['美发', 'HAIR SALON'],
  ['酒店', 'HOTEL'], ['银行', 'BANK'], ['网吧', 'NET CAFE'], ['健身', 'FITNESS'], ['麻辣烫', 'SPICY SOUP'], ['烘焙', 'BAKERY'], ['水果', 'FRESH FRUIT'], ['珠宝', 'JEWELRY']];
const ADS = [['夏日特惠', 'SUMMER SALE'], ['新品上市', 'NEW ARRIVAL'], ['全城热恋', 'LOVE CITY'], ['极速 5G', 'ULTRA FAST'], ['潮流之巅', 'TREND'], ['鲜美一夏', 'FRESH'],
  ['悦享生活', 'ENJOY LIFE'], ['焕新出发', 'RENEW'], ['星河影城', 'GALAXY CINEMA'], ['云朵手机', 'CLOUD PHONE'], ['鲸鱼出行', 'WHALE RIDE'], ['满月茶饮', 'FULL MOON TEA'],
  ['极光美妆', 'AURORA BEAUTY'], ['全场五折', '50% OFF'], ['美好生活', 'BETTER LIFE'], ['未来已来', 'FUTURE NOW']];

function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

function fitText(g, text, font, maxW, size) {
  g.font = `bold ${size}px ${font}`;
  const w = g.measureText(text).width;
  if (w > maxW) size *= maxW / w;
  g.font = `bold ${size}px ${font}`;
  return size;
}

function shopCell(g, x, y, w, h, r) {
  const col = COLS[Math.floor(r() * COLS.length)];
  const col2 = COLS[Math.floor(r() * COLS.length)];
  const nm = NAMES[Math.floor(r() * NAMES.length)], cat = CATS[Math.floor(r() * CATS.length)];
  const text = nm + cat[0];
  const style = Math.floor(r() * 5);
  g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.translate(x, y);
  g.textBaseline = 'middle';
  if (style === 1 || style === 4) { // neon on dark
    g.fillStyle = '#10121a'; g.fillRect(0, 0, w, h);
    g.strokeStyle = col; g.lineWidth = 5; g.shadowColor = col; g.shadowBlur = 14; g.strokeRect(8, 8, w - 16, h - 16);
    g.shadowBlur = 18; g.shadowColor = col2; g.fillStyle = '#fff';
    const s = fitText(g, text, FONT, w * 0.8, h * 0.62); g.textAlign = 'center'; g.fillText(text, w / 2, h * 0.5 + s * 0.04);
    g.shadowBlur = 0;
  } else if (style === 2) { // badge + name
    g.fillStyle = '#fff6e0'; g.fillRect(0, 0, w, h);
    g.fillStyle = col; g.fillRect(0, 0, w * 0.3, h);
    g.fillStyle = '#fff'; g.textAlign = 'center';
    fitText(g, cat[0], FONT, w * 0.26, h * 0.5); g.fillText(cat[0], w * 0.15, h * 0.4);
    g.font = `bold ${h * 0.17}px ${FONT}`; g.fillText(cat[1].slice(0, 12), w * 0.15, h * 0.8);
    g.fillStyle = col2 === col ? '#222' : col2; fitText(g, nm + cat[0], FONT, w * 0.62, h * 0.62); g.fillText(nm + cat[0], w * 0.65, h * 0.52);
    g.fillStyle = col; g.fillRect(0, h - 8, w, 8);
  } else if (style === 3) { // gradient
    const gr = g.createLinearGradient(0, 0, w, 0); gr.addColorStop(0, col); gr.addColorStop(1, col2);
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(255,255,255,0.9)'; g.fillRect(0, 0, w, 7); g.fillRect(0, h - 7, w, 7);
    g.fillStyle = '#fff'; g.textAlign = 'center'; g.shadowColor = 'rgba(0,0,0,0.5)'; g.shadowBlur = 6;
    const s = fitText(g, text, FONT, w * 0.62, h * 0.6); g.fillText(text, w * 0.4, h * 0.46);
    g.shadowBlur = 0; g.font = `bold ${h * 0.2}px ${FONT}`; g.textAlign = 'right'; g.fillText(cat[1], w - 16, h * 0.72);
    g.fillStyle = '#ffe14a'; g.font = `bold ${h * 0.2}px ${FONT}`; g.textAlign = 'right'; g.fillText('24H', w - 16, h * 0.3);
  } else { // solid colour, white text, English subline
    g.fillStyle = col; g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(255,255,255,0.35)'; g.fillRect(0, h - 10, w, 10);
    g.fillStyle = '#fff'; g.textAlign = 'center';
    const s = fitText(g, text, FONT, w * 0.86, h * 0.58); g.fillText(text, w / 2, h * 0.42);
    g.font = `bold ${h * 0.2}px ${FONT}`; g.fillText(cat[1], w / 2, h * 0.8);
  }
  g.restore();
  // solid border pixels (mip-bleed safety, also used for box sides)
  g.strokeStyle = '#15171c'; g.lineWidth = 6; g.strokeRect(x + 3, y + 3, w - 6, h - 6);
}

function bladeCell(g, x, y, w, h, r) {
  const col = COLS[Math.floor(r() * COLS.length)];
  const nm = NAMES[Math.floor(r() * NAMES.length)].slice(0, 2), cat = CATS[Math.floor(r() * 16)];
  const text = (r() < 0.75 ? nm + cat[0] : cat[0] + '店').slice(0, 5);
  const neon = r() < 0.4;
  g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.translate(x, y);
  g.fillStyle = neon ? '#10121a' : col; g.fillRect(0, 0, w, h);
  if (neon) { g.strokeStyle = col; g.shadowColor = col; g.shadowBlur = 12; g.lineWidth = 5; g.strokeRect(10, 10, w - 20, h - 20); g.shadowBlur = 14; }
  else { g.strokeStyle = '#fff'; g.lineWidth = 4; g.strokeRect(10, 10, w - 20, h - 20); }
  g.fillStyle = neon ? '#fff' : '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
  const n = text.length, step = (h - 40) / Math.max(4, n);
  g.font = `bold ${Math.min(w * 0.7, step * 0.92)}px ${FONT}`;
  if (!neon) { g.shadowColor = 'rgba(0,0,0,0.4)'; g.shadowBlur = 4; }
  for (let i = 0; i < n; i++) g.fillText(text[i], w / 2, 20 + step * (i + 0.5) + (h - 40 - step * n) / 2);
  g.shadowBlur = 0;
  g.restore();
  g.strokeStyle = '#15171c'; g.lineWidth = 6; g.strokeRect(x + 3, y + 3, w - 6, h - 6);
}

function bbCell(g, x, y, w, h, r) {
  const c1 = COLS[Math.floor(r() * COLS.length)], c2 = COLS[Math.floor(r() * COLS.length)];
  const ad = ADS[Math.floor(r() * ADS.length)];
  g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.translate(x, y);
  const gr = g.createLinearGradient(0, 0, w, h); gr.addColorStop(0, c1); gr.addColorStop(1, c2);
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
  g.fillStyle = 'rgba(255,255,255,0.14)';
  for (let i = 0; i < 6; i++) { g.beginPath(); g.arc(r() * w, r() * h, 20 + r() * 80, 0, 7); g.fill(); }
  g.fillStyle = 'rgba(0,0,0,0.18)'; g.beginPath(); g.moveTo(w * 0.55, 0); g.lineTo(w, 0); g.lineTo(w, h); g.lineTo(w * 0.35, h); g.fill();
  g.fillStyle = '#fff'; g.textAlign = 'left'; g.textBaseline = 'middle'; g.shadowColor = 'rgba(0,0,0,0.45)'; g.shadowBlur = 8;
  fitText(g, ad[0], FONT, w * 0.84, h * 0.34); g.fillText(ad[0], w * 0.08, h * 0.38);
  g.shadowBlur = 0; g.font = `bold ${h * 0.12}px ${FONT}`; g.fillStyle = '#ffe9a8'; g.fillText(ad[1], w * 0.08, h * 0.66);
  g.fillStyle = '#fff'; g.beginPath(); g.arc(w * 0.84, h * 0.78, h * 0.13, 0, 7); g.fill();
  g.fillStyle = c1; g.font = `bold ${h * 0.12}px ${FONT}`; g.textAlign = 'center'; g.fillText('GO', w * 0.84, h * 0.78);
  g.restore();
  g.strokeStyle = '#15171c'; g.lineWidth = 6; g.strokeRect(x + 3, y + 3, w - 6, h - 6);
}

export function makeAtlas(THREE) {
  const W = ATLAS.W, H = ATLAS.H;
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d');
  g.fillStyle = '#15171c'; g.fillRect(0, 0, W, H);
  const r = rng(77123);
  const uvr = (x, y, w, h, inset) => {
    const ix = w * inset, iy = h * inset;
    return { u0: (x + ix) / W, u1: (x + w - ix) / W, v1: 1 - (y + iy) / H, v0: 1 - (y + h - iy) / H };
  };
  const shop = [], blade = [], bb = [];
  for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) { shopCell(g, i * 512, j * 128, 512, 128, r); shop.push(uvr(i * 512, j * 128, 512, 128, 0.012)); }
  for (let i = 0; i < 31; i++) { bladeCell(g, i * 128, 1024, 128, 512, r); blade.push(uvr(i * 128, 1024, 128, 512, 0.02)); }
  for (let j = 0; j < 2; j++) for (let i = 0; i < 8; i++) { bbCell(g, i * 512, ATLAS.BB_Y + j * 256, 512, 256, r); bb.push(uvr(i * 512, ATLAS.BB_Y + j * 256, 512, 256, 0.012)); }
  // solid swatches
  g.fillStyle = '#23262e'; g.fillRect(3968, 1024, 128, 128);
  g.fillStyle = '#fff6e6'; g.fillRect(3968, 1152, 128, 128);
  const solid = { dark: uvr(3968 + 40, 1024 + 40, 48, 48, 0), white: uvr(3968 + 40, 1152 + 40, 48, 48, 0) };
  const texture = new THREE.CanvasTexture(cv);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  return {
    texture, shop, blade, bb, solid,
    shopCell: (s) => s % shop.length, bladeCell: (s) => s % blade.length, bbCell: (s) => s % bb.length,
  };
}
