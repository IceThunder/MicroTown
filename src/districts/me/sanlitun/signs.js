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
  ['晨野鲜果', 'MORNFIELD FRUIT', '朝野青果'], ['橘光影像', 'AMBER LENS PHOTO', '橘光写真'], ['苔径花园', 'MOSSWAY GARDEN', '苔の小径'], ['玻璃糖铺', 'GLASS CANDY', '硝子飴店'],
  ['远帆旅具', 'FARSAIL LUGGAGE', '遠帆'], ['半糖奶茶', 'HALF SUGAR TEA', '半糖ミルクティー'], ['折角帽屋', 'CORNERFOLD HATS', '折角帽子店'], ['星屿料理', 'STAR ISLE KITCHEN', '星島料理'],
  ['木鱼面馆', 'WOODFISH NOODLES', '木魚麺処'], ['霓裳腕表', 'NEON HOUR WATCHES', '虹時計'], ['川上酒馆', 'UPRIVER BISTRO', '川上酒場'],
  ['松间皮具', 'PINEBOUGH LEATHER', '松間革工房'], ['浅湾泳装', 'SHOALWATER SWIM', '浅瀬水着'], ['鹿角文具', 'ANTLER STATIONERY', '鹿角文具'], ['月白瓷器', 'MOONWHITE CERAMICS', '月白の器'],
  ['3.3 潮流中心', '3.3 FASHION HUB', '3.3 ファッション館'],
];
export const HUB_NAME = NAMES.length - 1;        // the 3.3 hub's own name: not dealt out to shops
export const NAME_COUNT = NAMES.length - 1;
export const POMELO = NAMES.findIndex(n => n[0] === '青柚运动');    // the sports shop behind the murals of S11B
/** the rooftop bar on S8 (fictional): an index for shopSign, drawn twice as sharp in its own cell */
export const BAR_NAME = NAMES.length;
const BAR = ['月台露台', 'MOONDECK', 'ムーンデッキ'], BAR_CELL = [1024, 1744, 1024, 144];
// the tower's lettering, right half of the atlas at about 170 px/m: the same artwork in every language. [x, y, w, h]
const ART = { han: [1024, 0, 512, 1536], latin: [1536, 0, 512, 1536], sub: [1024, 1536, 512, 192] };
const HAN_FONT = '"Noto Sans SC", "Noto Sans CJK SC", "PingFang SC", "Microsoft YaHei", sans-serif';
const W = 2048, H = 2048, CW = 512, CH = 72;
const NUM_Y = 1464, DEST_Y = 1688, ARROW_Y = NUM_Y + 148, ARROW_X = 704, TITLE_Y = 1888, TITLE_X = 1024;
const NUMS = [...Array.from({ length: 11 }, (_, i) => 'S' + (i + 1)), ...Array.from({ length: 8 }, (_, i) => 'N' + (i + 1)), '1F', '2F'];
/** wayfinding destinations, atlas order */
export const DEST = { fountain: ['南区喷泉广场', 'Fountain Plaza', '南区噴水広場'], s7: ['S7 玻璃旗舰馆', 'S7 Flagship', 'S7 ガラス旗艦館'], n1: ['N1 绿璃门户', 'N1 Emerald Gate', 'N1 翠ガラスの門'],
  court: ['北区中央庭院', 'North Courtyard', '北区中央中庭'], diamond: ['钻石中庭', 'Diamond Atrium', 'ダイヤアトリウム'], west: ['太古里西区', 'Taikoo Li West', '太古里西区'],
  fashion: ['3.3 潮街', '3.3 Fashion St', '3.3 ファッション通り'], gongti: ['工体北路', 'Gongti North Rd', '工体北路'], road: ['三里屯路', 'Sanlitun Rd', '三里屯路'], north: ['三里屯北街', 'Sanlitun North St', '三里屯北街'] };
const DEST_KEYS = Object.keys(DEST);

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
  text(S('导览', 'GUIDE', '案内'), TITLE_X + 256, TITLE_Y + 80, 490, 116, 700);
  towerArt(g);
  text(S(...BAR), BAR_CELL[0] + BAR_CELL[2] / 2, BAR_CELL[1] + BAR_CELL[3] / 2 + 4, BAR_CELL[2] - 40, latin ? 104 : 116, 900);
  NUMS.forEach((n, i) => text(n, (i % 8) * 128 + 64, NUM_Y + Math.floor(i / 8) * CH + CH / 2 + 3, 120, 70, 900));
  DEST_KEYS.forEach((k, i) => text(S(...DEST[k]), (i % 2) * CW + CW / 2, DEST_Y + Math.floor(i / 2) * CH + CH / 2 + 2, CW - 24, 58, 700));
  // arrows: up, right, down, left
  for (let i = 0; i < 4; i++) {
    g.save(); g.translate(ARROW_X + i * 64 + 32, ARROW_Y + 32); g.rotate(i * Math.PI / 2);
    g.beginPath(); for (const [x, y] of [[0, -28], [24, -3], [9, -3], [9, 28], [-9, 28], [-9, -3], [-24, -3]]) g.lineTo(x, y); g.closePath(); g.fill(); g.restore();
  }
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  return tex;
}
/** 太古里 stacked, TAI / KOO / LI in a tall condensed light face drawn stroke by stroke (no font dependency), small 三里屯 */
function towerArt(g) {
  g.font = `500 450px ${HAN_FONT}`;
  [...'太古里'].forEach((c, i) => g.fillText(c, ART.han[0] + 256, ART.han[1] + 512 * i + 270, 480));
  g.font = `500 150px ${HAN_FONT}`; g.fillText('三里屯', ART.sub[0] + 256, ART.sub[1] + 100, 490);
  const w = 132, h = 440, s = 36, gap = 34;
  const line = (...pts) => { g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke(); };
  const GLYPH = {
    T: (x, y) => { line([x, y + s / 2], [x + w, y + s / 2]); line([x + w / 2, y], [x + w / 2, y + h]); },
    A: (x, y) => { line([x + s / 2, y + h], [x + w / 2, y], [x + w - s / 2, y + h]); line([x + 30, y + h * 0.68], [x + w - 30, y + h * 0.68]); },
    I: (x, y) => line([x + w / 2, y], [x + w / 2, y + h]),
    K: (x, y) => { line([x + s / 2, y], [x + s / 2, y + h]); line([x + w - s / 2, y], [x + s / 2, y + h * 0.56]); line([x + w * 0.4, y + h * 0.46], [x + w - s / 2, y + h]); },
    O: (x, y) => { g.beginPath(); g.ellipse(x + w / 2, y + h / 2, (w - s) / 2, (h - s) / 2, 0, 0, Math.PI * 2); g.stroke(); },
    L: (x, y) => { line([x + s / 2, y], [x + s / 2, y + h - s / 2], [x + w, y + h - s / 2]); },
  };
  g.save(); g.strokeStyle = '#fff'; g.lineWidth = s; g.lineJoin = 'bevel';
  ['TAI', 'KOO', 'LI'].forEach((word, row) => [...word].forEach((c, i) => GLYPH[c](ART.latin[0] + 14 + i * (w + gap), ART.latin[1] + 512 * row + 36)));
  g.restore();
}
const uvOf = (x, y, w, h) => [x / W, 1 - (y + h) / H, (x + w) / W, 1 - y / H];
/** lettering on an edge, u = centre. The quad always runs towards the viewer's right, whichever way the edge does (never mirrored). */
function letters(g, e, u, y, w, h, d, col, uv) {
  const r = e.nz * e.tx - e.nx * e.tz > 0 ? w / 2 : -w / 2;
  g.quad(at(e, u - r, y, d), at(e, u + r, y, d), at(e, u + r, y + h, d), at(e, u - r, y + h, d), col, e.nx, 0, e.nz, uv);
}
/** shop name i on an edge (y = bottom, h = cell height) */
export function shopSign(g, e, u, y, h, i, d, hex) {
  const k = i % (NAMES.length + 1);
  letters(g, e, u, y, h * CW / CH, h, d, C(hex), k === BAR_NAME ? uvOf(...BAR_CELL) : uvOf((k % 2) * CW, Math.floor(k / 2) * CH, CW, CH));
}
/** the totems' header */
export function guideSign(g, e, u, y, h, d, hex) { letters(g, e, u, y, h * 512 / 160, h, d, C(hex), uvOf(TITLE_X, TITLE_Y, 512, 160)); }
/** raised lettering 'han' | 'latin' | 'sub' (y = bottom, h = height): dark copies behind a white face read as solid letters 0.25 m proud */
export function raisedArt(g, e, u, y, h, key, d = 0.03) {
  const [x, ay, w, ah] = ART[key], uv = uvOf(x, ay, w, ah), side = C(0x30303a);
  for (let k = 0; k < 7; k++) letters(g, e, u, y, h * w / ah, h, d + k * 0.035, side, uv);
  letters(g, e, u, y, h * w / ah, h, d + 0.25, C(0xffffff, 1.3), uv);
}
/** building number 'S1' .. 'N8' */
export function numberSign(g, e, u, y, h, no, d, hex) {
  const i = NUMS.indexOf(no);
  letters(g, e, u, y, h * 128 / CH, h, d, C(hex), uvOf((i % 8) * 128, NUM_Y + Math.floor(i / 8) * CH, 128, CH));
}
export function destSign(g, e, u, y, h, key, d, hex) {
  const i = DEST_KEYS.indexOf(key);
  letters(g, e, u, y, h * CW / CH, h, d, C(hex), uvOf((i % 2) * CW, DEST_Y + Math.floor(i / 2) * CH, CW, CH));
}
/** dir: 0 ahead, 1 right, 2 back, 3 left */
export function arrowSign(g, e, u, y, h, dir, d, hex) { letters(g, e, u, y, h, h, d, C(hex), uvOf(ARROW_X + dir * 64, ARROW_Y, 64, 64)); }
