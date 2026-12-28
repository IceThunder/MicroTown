// 三里屯 sign atlas: white lettering on transparent cells (tinted per sign by vertex colour). Fictional names only.
import * as THREE from 'three';
import { S, cjkFont } from '../../../core/i18n.js';
import { getRegion } from '../../../core/region.js';
import { C, at } from './geo.js';

const NAMES = [
  ['栖木买手店', 'PERCH SELECT', 'とまり木'], ['白盒画廊', 'WHITE BOX GALLERY', '白箱画廊'], ['一格咖啡', 'GRID COFFEE', 'マス目珈琲'], ['回声唱片', 'ECHO RECORDS', 'こだまレコード'],
  ['跃层球鞋', 'LOFT KICKS', 'ロフトキックス'], ['纸间书店', 'PAPERFOLD BOOKS', '紙間書店'], ['麦野面包', 'WILDWHEAT BAKERY', '麦野ベーカリー'], ['雾屿香氛', 'MIST ISLE PERFUME', '霧島の香り'],
  ['明瞳眼镜', 'CLEARVIEW EYEWEAR', 'ひとみ眼鏡'], ['云针衣舍', 'CLOUDSTITCH', '雲針'], ['拾光古着', 'TIMEPICK VINTAGE', '時拾い古着'], ['山止茶室', 'STILL HILL TEA', '山止茶房'],
  ['盐光美研', 'SALT GLOW BEAUTY', '塩光'], ['积木玩具', 'BLOCKYARD TOYS', 'つみき広場'], ['慢轮单车', 'SLOW WHEEL CYCLES', 'ゆる輪'], ['叠峰户外', 'RIDGEFOLD OUTDOOR', '稜線'],
  ['初雪甜品', 'FIRST SNOW DESSERT', '初雪甘味'], ['墨线设计', 'INKLINE STUDIO', '墨線'], ['杏叶珠宝', 'GINKGO ATELIER', '銀杏工房'], ['弦外琴行', 'OFFSTRING MUSIC', '弦の外'],
  ['绿室花艺', 'GREENROOM FLORAL', '緑の部屋'], ['微芒数码', 'GLIMMER DIGITAL', '微光電器'], ['青柚运动', 'POMELO ATHLETIC', '青柚'], ['南窗家居', 'SOUTHPANE HOME', '南窓'],
];
export const NAME_COUNT = NAMES.length;
const W = 1024, H = 1024, CW = 512, CH = 72;

export function makeSignAtlas() {
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d'), font = cjkFont(), latin = getRegion().lang === 'en';
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff';
  const text = (s, x, y, w, size, weight = 700) => {
    let px = size; g.font = `${weight} ${px}px ${font}`;
    const m = g.measureText(s).width; if (m > w) { px = Math.floor(px * w / m); g.font = `${weight} ${px}px ${font}`; }
    g.fillText(s, x, y);
  };
  NAMES.forEach(([zh, en, ja], i) => text(S(zh, en, ja), (i % 2) * CW + CW / 2, Math.floor(i / 2) * CH + CH / 2 + 2, CW - 20, latin ? 46 : 54, i % 3 ? 700 : 400));
  text(S('三里屯', 'SANLITUN', '三里屯'), 256, 944, 490, 150, 900);
  text(S('三里屯太古里', 'SANLITUN VILLAGE', '三里屯太古里'), 768, 944, 490, 84, 700);
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  return tex;
}
const uvOf = (x, y, w, h) => [x / W, 1 - (y + h) / H, (x + w) / W, 1 - y / H];
/** lettering on an edge, u = centre. The quad always runs towards the viewer's right, whichever way the edge does (never mirrored). */
function letters(g, e, u, y, w, h, d, col, uv) {
  const r = e.nz * e.tx - e.nx * e.tz > 0 ? w / 2 : -w / 2;
  g.quad(at(e, u - r, y, d), at(e, u + r, y, d), at(e, u + r, y + h, d), at(e, u - r, y + h, d), col, e.nx, 0, e.nz, uv);
}
/** shop name i on an edge (y = bottom, h = cell height) */
export function shopSign(g, e, u, y, h, i, d, hex) {
  const k = i % NAMES.length;
  letters(g, e, u, y, h * CW / CH, h, d, C(hex), uvOf((k % 2) * CW, Math.floor(k / 2) * CH, CW, CH));
}
/** big = 0: 三里屯, 1: 三里屯太古里 */
export function titleSign(g, e, u, y, h, big, d, hex) { letters(g, e, u, y, h * 512 / 160, h, d, C(hex), uvOf(big * 512, 864, 512, 160)); }
