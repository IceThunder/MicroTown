// =====================================================================
//  City map (hotkey M, HUD button, Esc closes): full-screen 2D-canvas map drawn from the plan.
//  Base layer (zones, roads, water; cached per view, re-rendered when a pan/zoom gesture settles) +
//  overlays (transit lines, stations, landmarks, residence doors, player arrow) repainted on view change only.
//  Nothing runs while the map is closed (no timers, no listeners except the hotkey).
//  Pan = drag, zoom = wheel / trackpad pinch / two-finger pinch, hover = name, click = teleport (confirm).
//    buildCityMap(ctx)  ->  ctx.cityMap = { open, close, toggle }
// =====================================================================
import { S, t, cjkFont, pick } from '../core/i18n.js';
import { districtAt } from '../plan/districts.js';
import { buildDistrictHud } from './districtHud.js';
import { ZONE_COLORS } from './minimap.js';
import { roadLayers, isOblique, styleKey } from './roadLayers.js';
import { getPlaces, goToPlace, placeName, teleportToSpot, pushRecent } from './places.js';
import { ICON_KEYS, ICONS, drawIcon, iconURL } from './uiIcons.js';
import { sanlitunOn, inSanlitunBlock, drawSanlitunPlan, sanlitunLabels, ZONE_LABEL_S, PIN_S, SANLITUN_CENTER } from './sanlitunPlan.js';
import { openModal, closeModal, registerHotkey, addQuickButton } from './modal.js';

const TXT = {
  title: S('城市地图', 'City map', '都市マップ'),
  btn: S('地图', 'Map', 'マップ'),
  hint: S('拖动平移 · 滚轮 / 双指缩放 · 点击地点传送 · Esc 关闭', 'Drag to pan · wheel / pinch to zoom · click a place to teleport · Esc closes', 'ドラッグで移動 · ホイール/ピンチで拡大 · クリックで移動 · Escで閉じる'),
  layers: S('地图图层', 'Map layers', 'マップレイヤー'),
  transit: S('轨道交通', 'Transit', '鉄道'),
  places: S('地标 / 地点', 'Landmarks & places', 'ランドマーク'),
  doors: S('住宅门（地图）', 'Residence doors', '住宅の入口'),
  labels: S('名称', 'Labels', '名前'),
  worldIcons: S('世界中的门图标', 'Door icons in the world', 'ワールドの入口アイコン'),
  zones: S('分区', 'Zones', '地区'),
  lines: S('线路', 'Lines', '路線'),
  metro: S('地铁（虚线）', 'Metro (dashed)', '地下鉄（破線）'),
  confirm: S('传送到', 'Teleport to', 'テレポート先'),
  here: S('此处', 'this spot', 'この場所'),
  go: S('传送', 'Teleport', 'テレポート'),
  cancel: S('取消', 'Cancel', 'キャンセル'),
  you: S('当前位置', 'You are here', '現在地'),
  locate: S('定位到我', 'Locate me', '現在地へ'),
  fit: S('全图', 'Fit', '全体'),
  districts: S('行政区', 'Districts', '行政区'),
  tint: S('行政区着色', 'District tint', '地区の色分け'),
  pop: S('人口', 'Population', '人口'), blocks: S('街区', 'Blocks', '街区'), lms: S('地标', 'Landmarks', 'ランドマーク'), sts: S('车站', 'Stations', '駅'),
  zonemix: S('分区构成', 'Zone mix', '地区構成'),
  tpHere: S('传送到点击处', 'Teleport to clicked spot', 'クリック位置へ'),
  places: S('地点', 'Places', '地点'),
};
const ZONE_LABELS = {
  cbd: S('中心商务区', 'CBD', '中心業務'), commercial: S('商业区', 'Commercial', '商業'), resHigh: S('高层住宅', 'Res. High', '高層住宅'),
  resLow: S('低层住宅', 'Res. Low', '低層住宅'), industrial: S('工业区', 'Industrial', '工業'), civic: S('公共设施', 'Civic', '公共'),
  park: S('公园 · 河岸', 'Parks', '公園・河畔'), water: S('水域', 'Water', '水域'),
};
const GROUND = '#dcd6c4', BG = '#2a3140';
const ROAD = { arterial: '#f7f4ea', avenue: '#fbf9f2', street: '#fffdf8', boulevard: '#f4f1e4', ramp: '#f1ecdc' };      // boulevard / ramp: roadsV2 kinds
const ROAD_EDGE = { arterial: '#b9b3a0', avenue: '#c7c1ae', street: '#d4cebb', boulevard: '#b3ad98', ramp: '#a39d88' };
const MAJOR_LM = new Set(['cityHall', 'government', 'policeHQ', 'hospital', 'shoppingMall', 'departmentStore', 'stadium', 'university', 'museum', 'library', 'trainStation', 'shrine', 'temple', 'fireStation', 'lifestyleCenter']);

function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }

export function buildCityMap(ctx) {
  const { plan } = ctx;
  const sanlitun = sanlitunOn(plan);
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const layers = { transit: true, places: true, doors: false, labels: true, districts: true, tint: true };
  buildDistrictHud(ctx);

  // ---- DOM ----
  const root = el('div', 'mt-modal mt-map'); root.hidden = true;
  const canvas = el('canvas', 'mt-map-canvas');
  const g = canvas.getContext('2d');
  const top = el('div', 'mt-glass mt-map-top');
  top.append(el('b', null, TXT.title), el('span', 'mt-hint', TXT.hint));
  const xbtn = el('button', 'mt-x', '×'); xbtn.type = 'button'; xbtn.title = 'Esc'; top.append(xbtn);
  const side = el('div', 'mt-glass mt-map-side');
  const tip = el('div', 'mt-glass mt-map-tip'); tip.hidden = true;
  const conf = el('div', 'mt-glass mt-map-confirm'); conf.hidden = true;
  const tools = el('div', 'mt-map-tools');
  const mk = (label, title, fn) => { const b = el('button', 'mt-qbtn', label); b.type = 'button'; b.title = title; b.addEventListener('click', fn); tools.append(b); return b; };
  mk('+', '+', () => zoomAt(W / 2, H / 2, 1.5)); mk('−', '−', () => zoomAt(W / 2, H / 2, 1 / 1.5));
  mk(TXT.fit, TXT.fit, () => { fit(); repaint(true); }); mk(TXT.locate, TXT.locate, () => { const p = playerPos(); if (p) { view.cx = p.x; view.cz = p.z; view.s = Math.max(view.s, 0.5); repaint(true); } });
  const dcard = el('div', 'mt-glass mt-map-dcard mt-dcard'); dcard.hidden = true;
  root.append(canvas, top, side, dcard, tools, tip, conf);
  document.body.append(root); // body, not #ui-root: must sit above the player's HUD hints (z 50)

  // ---- side panel: layers, in-world icon toggles, legend ----
  function check(label, checked, fn, iconKey) {
    const l = el('label', 'mt-check'); const c = document.createElement('input'); c.type = 'checkbox'; c.checked = checked;
    c.addEventListener('change', () => fn(c.checked)); l.append(c);
    if (iconKey) { const im = el('img', 'mt-tp-ic'); im.src = iconURL(iconKey, 36); im.alt = ''; l.append(im); }
    l.append(el('span', null, label)); return l;
  }
  side.append(el('div', 'mt-label', TXT.layers),
    check(TXT.districts, layers.districts, (v) => { layers.districts = v; if (!v) dcard.hidden = true; repaint(); }),
    check(TXT.tint, layers.tint, (v) => { layers.tint = v; repaint(); }),
    check(TXT.transit, layers.transit, (v) => { layers.transit = v; repaint(); }),
    check(TXT.places, layers.places, (v) => { layers.places = v; repaint(); }),
    check(TXT.doors, layers.doors, (v) => { layers.doors = v; repaint(); }),
    check(TXT.labels, layers.labels, (v) => { layers.labels = v; repaint(); }));
  const fold = (title, open) => { const d = el('details', 'mt-map-fold'); d.open = open; d.append(el('summary', null, title)); side.append(d); return d; };
  const distFold = fold(TXT.districts, false);
  for (const d of plan.districts || []) {
    const b = el('button', 'mt-map-dbtn'); b.type = 'button'; const i = el('i'); i.style.background = d.color;
    b.append(i, el('span', null, pick(d.names))); b.addEventListener('click', () => { zoomToDistrict(d); showCard(d); }); distFold.append(b);
  }
  const worldFold = fold(TXT.worldIcons, true);
  const worldBox = el('div'); worldFold.append(worldBox);
  function buildWorldToggles() {
    worldBox.replaceChildren();
    const di = ctx.doorIcons; if (!di) return;
    for (const k of ICON_KEYS) worldBox.append(check(ICONS[k].label, di.isKind(k), (v) => di.setKind(k, v), k));
  }
  const linesFold = fold(TXT.lines, false);
  for (const l of plan.transit.lines) {
    const r = el('div', 'mt-map-line'); const sw = el('i'); sw.style.background = l.mode === 'metro' ? `repeating-linear-gradient(90deg,${l.color} 0 6px,transparent 6px 9px)` : l.color;
    r.append(sw, el('span', null, l.name || l.id)); linesFold.append(r);
  }
  const zonesFold = fold(TXT.zones, false);
  const zw = el('div', 'mt-lt-wrap');
  for (const k of Object.keys(ZONE_LABELS)) { const s = el('span', 'mt-lt'); const i = el('i', 'mt-sw'); i.style.background = ZONE_COLORS[k]; s.append(i, el('span', null, ZONE_LABELS[k])); zw.append(s); }
  zonesFold.append(zw);

  // ---- view ----
  let W = 800, H = 600;
  const view = { cx: 0, cz: 0, s: 0.2 };
  const fitScale = () => Math.min(W, H) / plan.WORLD_SIZE * 0.96;
  const S_MAX = 4;
  function fit() { // world centred in the area left of the side panel
    view.s = fitScale(); view.cz = 0;
    view.cx = W > 720 ? (side.offsetWidth + 12) / 2 / view.s : 0;
  }
  const X = (x) => (x - view.cx) * view.s + W / 2, Y = (z) => (z - view.cz) * view.s + H / 2;
  const wx = (px) => (px - W / 2) / view.s + view.cx, wz = (py) => (py - H / 2) / view.s + view.cz;
  const playerPos = () => { const P = ctx.player; return P && P.enabled ? P.position : null; };

  // ---- base layer (cached) ----
  const baseC = document.createElement('canvas'); const bg = baseC.getContext('2d');
  let baseView = null, settleT = 0;
  function renderBase() {
    baseC.width = canvas.width; baseC.height = canvas.height;
    bg.setTransform(dpr, 0, 0, dpr, 0, 0);
    const s = view.s;
    bg.fillStyle = BG; bg.fillRect(0, 0, W, H);
    // world square
    bg.fillStyle = GROUND; bg.fillRect(X(-plan.HALF), Y(-plan.HALF), plan.WORLD_SIZE * s, plan.WORLD_SIZE * s);
    const x0 = wx(-20), x1 = wx(W + 20), z0 = wz(-20), z1 = wz(H + 20);
    for (const b of plan.blocks) {
      if (b.maxX < x0 || b.minX > x1 || b.maxZ < z0 || b.minZ > z1) continue;
      bg.fillStyle = ZONE_COLORS[b.zone] || GROUND;
      bg.fillRect(X(b.minX), Y(b.minZ), b.w * s, b.d * s);
    }
    if (s >= 0.45) { // building footprints
      bg.fillStyle = 'rgba(70,60,50,.16)';
      for (const l of plan.lots) {
        if (l.maxX < x0 || l.minX > x1 || l.maxZ < z0 || l.minZ > z1 || (sanlitun && inSanlitunBlock(l))) continue;
        bg.fillRect(X(l.minX) + 0.5, Y(l.minZ) + 0.5, Math.max(1, l.w * s - 1), Math.max(1, l.d * s - 1));
      }
    }
    // water (clipped to the world square: the river centre line runs past the edge)
    bg.save(); bg.beginPath(); bg.rect(X(-plan.HALF), Y(-plan.HALF), plan.WORLD_SIZE * s, plan.WORLD_SIZE * s); bg.clip();
    bg.lineCap = 'round'; bg.lineJoin = 'round';
    bg.strokeStyle = ZONE_COLORS.water; bg.fillStyle = ZONE_COLORS.water;
    bg.lineWidth = Math.max(2, plan.river.halfWidth * 2 * s);
    bg.beginPath(); plan.river.points.forEach((p, i) => (i ? bg.lineTo(X(p.x), Y(p.z)) : bg.moveTo(X(p.x), Y(p.z)))); bg.stroke();
    bg.beginPath(); bg.ellipse(X(plan.lake.cx), Y(plan.lake.cz), plan.lake.rx * s, plan.lake.rz * s, 0, 0, Math.PI * 2); bg.fill();
    bg.restore();
    // roads, layered: grade roads (edge pass, fill pass), then raised surfaces low to high (bridges, viaducts, ramps) on top of them.
    const layers = roadLayers(plan);
    const seg = (list, pass) => {
      for (const r of list) {
        if ((Math.max(r.a.x, r.b.x) + r.width < x0) || (Math.min(r.a.x, r.b.x) - r.width > x1) || (Math.max(r.a.z, r.b.z) + r.width < z0) || (Math.min(r.a.z, r.b.z) - r.width > z1)) continue;
        const w = Math.max(1, r.width * s * (r.isBridge ? 0.8 : 1)), k = styleKey(r, ROAD);
        bg.lineCap = isOblique(r) ? 'round' : 'butt';
        bg.strokeStyle = pass === 0 ? ROAD_EDGE[k] : r.isBridge ? '#e4e8ee' : ROAD[k];
        bg.lineWidth = pass === 0 ? w + (s > 0.3 ? 1.5 : 0.6) : Math.max(0.8, w - (s > 0.3 ? 0.5 : 0));
        bg.beginPath(); bg.moveTo(X(r.a.x), Y(r.a.z)); bg.lineTo(X(r.b.x), Y(r.b.z)); bg.stroke();
      }
    };
    seg(layers.grade, 0); seg(layers.grade, 1);
    seg(layers.raised, 0); seg(layers.raised, 1);
    if (sanlitun) drawSanlitunPlan(bg, X, Y, s);   // over the roads: its skybridge crosses one
    baseView = { cx: view.cx, cz: view.cz, s: view.s, W, H };
  }

  // ---- overlays ----
  function drawLabel(lb) {
    g.lineWidth = 3.5; g.strokeStyle = 'rgba(255,255,255,.92)'; g.strokeText(lb.text, lb.sx, lb.sy);
    g.fillStyle = '#1d2330'; g.fillText(lb.text, lb.sx, lb.sy);
  }
  let hoverDist = -1, cardDist = -1;
  let hits = [];            // [{sx, sy, r, place|null, label, sub}] of the last paint
  const font = (px, w = 600) => `${w} ${px}px ${cjkFont()}`;
  function paintOverlay() {
    const s = view.s;
    hits = [];
    const margin = 40;
    const inView = (sx, sy) => sx > -margin && sx < W + margin && sy > -margin && sy < H + margin;
    const { all } = getPlaces(ctx);

    // districts: tint + boundaries
    const dists = plan.districts && layers.districts ? plan.districts : null;
    if (dists) {
      for (const d of dists) {
        const r = d.rect, x0 = X(r.minX), y0 = Y(r.minZ), w = (r.maxX - r.minX) * s, h = (r.maxZ - r.minZ) * s;
        if (x0 > W || y0 > H || x0 + w < 0 || y0 + h < 0) continue;
        if (layers.tint) { g.globalAlpha = hoverDist === d.id ? 0.3 : 0.17; g.fillStyle = d.color; g.fillRect(x0, y0, w, h); g.globalAlpha = 1; }
      }
      g.lineWidth = 3; g.setLineDash([14, 8]); g.lineJoin = 'miter';
      for (const d of dists) {
        const r = d.rect; g.strokeStyle = d.color; g.globalAlpha = cardDist === d.id ? 1 : 0.85;
        g.strokeRect(X(r.minX) + 0.5, Y(r.minZ) + 0.5, (r.maxX - r.minX) * s - 1, (r.maxZ - r.minZ) * s - 1);
      }
      g.setLineDash([]); g.globalAlpha = 1;
    }
    // transit lines
    if (layers.transit) {
      g.lineJoin = 'round'; g.lineCap = 'round';
      for (const l of plan.transit.lines) {
        g.strokeStyle = l.color; g.lineWidth = Math.max(2, Math.min(9, s * 22));
        g.setLineDash(l.mode === 'metro' ? [Math.max(5, s * 24), Math.max(4, s * 16)] : []);
        g.beginPath();
        l.path.forEach((p, i) => (i ? g.lineTo(X(p.x), Y(p.z)) : g.moveTo(X(p.x), Y(p.z))));
        if (l.loop) g.closePath();
        g.stroke();
      }
      g.setLineDash([]);
    }
    // residence doors (ground-floor room doors)
    if (layers.doors && s >= 0.3) {
      g.fillStyle = ICONS.residence.color; g.strokeStyle = '#fff'; g.lineWidth = 1;
      const r = Math.max(2.2, Math.min(5, s * 4));
      for (const d of plan.doors) {
        if (d.kind !== 'room' || d.floor !== 0) continue;
        const sx = X(d.x), sy = Y(d.z); if (!inView(sx, sy)) continue;
        g.beginPath(); g.arc(sx, sy, r, 0, 6.3); g.fill(); g.stroke();
      }
    }
    // places & stations
    const labels = [], onTop = [];   // onTop: drawn over the big district names
    const pinS = s < 0.1 ? 0 : s < 0.25 ? 16 : 24;
    for (const p of all) {
      const isT = p.cat === 'transit';
      if (isT ? !layers.transit : !layers.places) continue;
      if (p.cat === 'landmark' && s < 0.12 && !MAJOR_LM.has(p.type)) continue;
      if (p.cat === 'landmark' && s < 0.25 && (p.type === 'schoolElementary' || p.type === 'communityHall' || p.type === 'bank' || p.type === 'postOffice')) continue;
      if (p.sanlitunSpot && s < PIN_S) continue;
      const sx = X(p.x), sy = Y(p.z); if (!inView(sx, sy)) continue;
      let rad;
      if (isT && p.icon === 'station') {
        const col = p.lines && p.lines[0] ? p.lines[0].color : '#555';
        rad = p.mode === 'lrt' ? 4 : 6;
        g.beginPath(); g.arc(sx, sy, rad + 1.5, 0, 6.3); g.fillStyle = '#fff'; g.fill();
        g.beginPath(); g.arc(sx, sy, rad, 0, 6.3); g.fillStyle = p.mode === 'lrt' ? col : '#fff'; g.fill();
        g.lineWidth = 2; g.strokeStyle = col; g.stroke();
      } else if (pinS && p.icon && !p.noIcon) {
        drawIcon(g, p.icon, sx, sy - pinS * 0.47, pinS); rad = pinS * 0.45;
      } else {
        rad = 4; g.beginPath(); g.arc(sx, sy, rad, 0, 6.3);
        g.fillStyle = p.cat === 'nature' ? '#3f9b4a' : p.cat === 'residence' ? ICONS.residence.color : '#f2b53a'; g.fill(); g.lineWidth = 1.2; g.strokeStyle = '#2b2f36'; g.stroke();
      }
      hits.push({ sx, sy: pinS && p.icon && !p.noIcon && !(isT && p.icon === 'station') ? sy - pinS * 0.35 : sy, r: Math.max(9, rad + 4), place: p });
      const lim = isT ? (p.mode === 'lrt' ? 0.14 : 0.1) : p.cat === 'landmark' ? (MAJOR_LM.has(p.type) ? 0.14 : 0.4) : 0.2;
      if (layers.labels && s >= lim && !p.sanlitunSpot && !(p.sanlitunGate && s >= ZONE_LABEL_S)) labels.push(p.sanlitunGate ? { sx: X(SANLITUN_CENTER.x), sy: Y(SANLITUN_CENTER.z) - 7, text: placeName(p), pri: 3, onTop: true }
        : { sx, sy: sy + (pinS && p.icon && !p.noIcon && !isT ? 6 : rad + 3), text: placeName(p), pri: isT ? 1 : 0 });
    }
    if (sanlitun && layers.places && layers.labels) labels.push(...sanlitunLabels(s, X, Y));
    // labels with simple overlap rejection
    if (labels.length) {
      g.font = font(s > 0.5 ? 13 : 11); g.textAlign = 'center'; g.textBaseline = 'top'; g.lineJoin = 'round';
      const boxes = [];
      labels.sort((a, b) => b.pri - a.pri);
      for (const lb of labels) {
        const w = g.measureText(lb.text).width, h = 14;
        const bx = lb.sx - w / 2 - 2, by = lb.sy;
        if (!lb.keep && boxes.some((q) => bx < q[0] + q[2] && bx + w + 4 > q[0] && by < q[1] + q[3] && by + h > q[1])) continue;
        boxes.push([bx, by, w + 4, h]);
        if (lb.onTop) onTop.push(lb); else drawLabel(lb);
      }
    }
    // large district names, fading out as you zoom in
    if (dists) {
      const a = Math.max(0, Math.min(1, (0.42 - s) / 0.25));
      if (a > 0.02) {
        g.globalAlpha = a; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
        const fs = Math.max(16, Math.min(46, 1440 * s * 0.11));
        g.font = font(fs, 800);
        for (const d of dists) {
          const sx = X(d.cx), sy = Y(d.cz); if (!inView(sx, sy)) continue;
          const nm = pick(d.names);
          g.lineWidth = 5; g.strokeStyle = 'rgba(255,255,255,.85)'; g.strokeText(nm, sx, sy);
          g.fillStyle = d.color; g.fillText(nm, sx, sy);
        }
        g.globalAlpha = 1;
      }
    }
    if (onTop.length) {
      g.font = font(s > 0.5 ? 13 : 11); g.textAlign = 'center'; g.textBaseline = 'top'; g.lineJoin = 'round';
      onTop.forEach(drawLabel);
    }
    // player (arrow) or camera target
    const P = ctx.player;
    let px, pz, fx, fz;
    if (P && P.enabled) { px = P.position.x; pz = P.position.z; const y = P.getYaw(); fx = -Math.sin(y); fz = -Math.cos(y); }
    else { const c = ctx.controls.target; px = c.x; pz = c.z; const d = new ctx.THREE.Vector3(); ctx.camera.getWorldDirection(d); const l = Math.hypot(d.x, d.z) || 1; fx = d.x / l; fz = d.z / l; }
    const sx = X(px), sy = Y(pz);
    if (inView(sx, sy)) {
      const k = 11, nx = -fz, nz = fx;
      g.beginPath(); g.moveTo(sx + fx * k * 1.5, sy + fz * k * 1.5); g.lineTo(sx - fx * k + nx * k * 0.85, sy - fz * k + nz * k * 0.85); g.lineTo(sx - fx * k * 0.35, sy - fz * k * 0.35); g.lineTo(sx - fx * k - nx * k * 0.85, sy - fz * k - nz * k * 0.85); g.closePath();
      g.fillStyle = '#ff4d3d'; g.fill(); g.lineWidth = 2; g.strokeStyle = '#fff'; g.stroke();
      hits.push({ sx, sy, r: 12, place: null, label: TXT.you });
    }
  }

  // ---- painting ----
  let raf = 0, gesture = false;
  function paint() {
    raf = 0;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const exact = baseView && baseView.W === W && baseView.H === H && baseView.cx === view.cx && baseView.cz === view.cz && baseView.s === view.s;
    if (!exact && !gesture) renderBase();
    if (baseView) {
      if (baseView.cx === view.cx && baseView.cz === view.cz && baseView.s === view.s) g.drawImage(baseC, 0, 0, W, H);
      else {
        g.fillStyle = BG; g.fillRect(0, 0, W, H);
        const r = view.s / baseView.s;
        g.drawImage(baseC, W / 2 - (W / 2) * r + (baseView.cx - view.cx) * view.s, H / 2 - (H / 2) * r + (baseView.cz - view.cz) * view.s, W * r, H * r);
      }
    }
    paintOverlay();
  }
  function repaint(now = false) {
    if (root.hidden) return;
    if (now) { cancelAnimationFrame(raf); paint(); return; }
    if (!raf) raf = requestAnimationFrame(paint);
  }
  function gestureStep() { gesture = true; clearTimeout(settleT); settleT = setTimeout(() => { gesture = false; repaint(); }, 140); repaint(); }

  function zoomAt(px, py, f) {
    const ns = Math.min(S_MAX, Math.max(fitScale() * 0.8, view.s * f));
    const x = wx(px), z = wz(py);
    view.s = ns; view.cx = x - (px - W / 2) / ns; view.cz = z - (py - H / 2) / ns;
    gestureStep();
  }

  // ---- pointer interaction ----
  const ptrs = new Map(); let downAt = null, pinch0 = 0, moved = 0;
  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (ptrs.size === 1) { downAt = { x: e.clientX, y: e.clientY }; moved = 0; conf.hidden = true; }
    if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pinch0 = Math.hypot(a.x - b.x, a.y - b.y); moved = 99; }
  });
  canvas.addEventListener('pointermove', (e) => {
    const p = ptrs.get(e.pointerId);
    if (!p) { hover(e); return; }
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    if (ptrs.size === 1) {
      moved += Math.abs(dx) + Math.abs(dy);
      if (moved > 4) { view.cx -= dx / view.s; view.cz -= dy / view.s; tip.hidden = true; gestureStep(); }
    } else if (ptrs.size === 2) {
      p.x = e.clientX; p.y = e.clientY;
      const [a, b] = [...ptrs.values()]; const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinch0 > 0) zoomAt((a.x + b.x) / 2, (a.y + b.y) / 2 - canvas.getBoundingClientRect().top, d / pinch0);
      pinch0 = d; return;
    }
    p.x = e.clientX; p.y = e.clientY;
  });
  const up = (e) => {
    const was = ptrs.has(e.pointerId); ptrs.delete(e.pointerId);
    if (was && ptrs.size === 0 && downAt && moved <= 4 && e.type === 'pointerup') clickAt(e);
    if (ptrs.size < 2) pinch0 = 0;
    if (ptrs.size === 0) downAt = null;
  };
  canvas.addEventListener('pointerleave', () => { tip.hidden = true; if (hoverDist !== -1) { hoverDist = -1; repaint(); } });
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    const r = canvas.getBoundingClientRect();
    const f = Math.exp(-e.deltaY * (e.ctrlKey ? 0.012 : e.deltaMode === 1 ? 0.06 : 0.0016));
    zoomAt(e.clientX - r.left, e.clientY - r.top, f);
  }, { passive: false });

  function pickHit(e) {
    const r = canvas.getBoundingClientRect(); const mx = e.clientX - r.left, my = e.clientY - r.top;
    let best = null, bd = 1e9;
    for (const h of hits) { const d = Math.hypot(h.sx - mx, h.sy - my); if (d < h.r && d < bd) { bd = d; best = h; } }
    return { hit: best, mx, my };
  }
  function hover(e) {
    const { hit, mx, my } = pickHit(e);
    const dh = layers.districts && !hit ? districtAt(plan, wx(mx), wz(my)) : null;
    const hid = dh ? dh.id : -1;
    if (hid !== hoverDist) { hoverDist = hid; if (layers.tint) repaint(); }
    if (dh) { canvas.style.cursor = 'pointer'; tip.textContent = `${pick(dh.names)} · ${TXT.districts}`; tip.hidden = false; tip.style.left = Math.min(W - 220, mx + 14) + 'px'; tip.style.top = Math.max(8, my - 8) + 'px'; return; }
    if (!hit) { tip.hidden = true; canvas.style.cursor = 'grab'; return; }
    canvas.style.cursor = hit.place ? 'pointer' : 'default';
    tip.textContent = hit.place ? `${placeName(hit.place)} · ${hit.place.sub}` : hit.label;
    tip.hidden = false; tip.style.left = Math.min(W - 220, mx + 14) + 'px'; tip.style.top = Math.max(8, my - 8) + 'px';
  }
  // confirm dialog: ask(name, action, mx, my)
  function ask(name, action, mx, my) {
    conf.replaceChildren();
    const msg = el('div', 'mt-map-cmsg'); msg.append(document.createTextNode(TXT.confirm + ' '), el('b', null, name), document.createTextNode(' ?'));
    const ok = el('button', 'mt-qbtn on', TXT.go); ok.type = 'button';
    const no = el('button', 'mt-qbtn', TXT.cancel); no.type = 'button';
    ok.addEventListener('click', () => { action(); hide(); });
    no.addEventListener('click', () => { conf.hidden = true; });
    conf.append(msg, el('div', 'mt-map-cbtns')); conf.lastChild.append(ok, no);
    conf.hidden = false; tip.hidden = true;
    conf.style.left = Math.max(8, Math.min(W - 280, mx - 130)) + 'px'; conf.style.top = Math.max(60, Math.min(H - 100, my + 16)) + 'px';
    ok.focus();
  }
  const askPlace = (place, mx, my) => ask(placeName(place), () => goToPlace(ctx, place), mx, my);
  const askSpot = (x, z, mx, my) => { const name = `${TXT.here} (${Math.round(x)}, ${Math.round(z)})`; ask(name, () => { const sp = { x, z, lx: 0, lz: -1 }; teleportToSpot(ctx, sp); pushRecent(name, sp); }, mx, my); };

  // ---- district info card ----
  function showCard(d, click) {
    cardDist = d.id; dcard.hidden = false; dcard.replaceChildren();
    const head = el('div', 'mt-dcard-head'); const dot = el('i'); dot.style.background = d.color;
    const x = el('button', 'mt-x', '×'); x.type = 'button'; x.addEventListener('click', () => { dcard.hidden = true; cardDist = -1; repaint(); });
    head.append(dot, el('b', null, pick(d.names)), x);
    const st = d.stats;
    const grid = el('div', 'mt-grid');
    for (const [l, v] of [[TXT.pop, st.population.toLocaleString('en-US')], [TXT.blocks, st.blocks], [TXT.lms, st.landmarks], [TXT.sts, st.stations]]) {
      const tl = el('div', 'mt-tile'); tl.append(el('b', null, String(v)), el('span', null, l)); grid.append(tl);
    }
    // zone mix (riverside / lake parks count as parks)
    const mix = {}; for (const [z, n] of Object.entries(st.zones)) { const k = z === 'riverside' || z === 'lakePark' ? 'park' : z; mix[k] = (mix[k] || 0) + n; }
    const bar = el('div', 'mt-dbar'); const legend = el('div', 'mt-lt-wrap');
    for (const [z, n] of Object.entries(mix).sort((a, b) => b[1] - a[1])) {
      const seg = el('i'); seg.style.background = ZONE_COLORS[z] || '#999'; seg.style.width = (n / st.blocks * 100) + '%'; seg.title = `${ZONE_LABELS[z] || z} ${n}`; bar.append(seg);
      const lt = el('span', 'mt-lt'); const sw = el('i', 'mt-sw'); sw.style.background = ZONE_COLORS[z] || '#999'; lt.append(sw, el('span', null, `${ZONE_LABELS[z] || z} ${Math.round(n / st.blocks * 100)}%`)); legend.append(lt);
    }
    const list = el('div', 'mt-dcard-list');
    const items = getPlaces(ctx).all.filter((p) => p.district === d.id && (p.cat === 'transit' || p.cat === 'landmark' || p.cat === 'residence' || p.cat === 'shopping'));
    let lastSub = null;
    items.sort((a, b) => (a.cat === b.cat ? 0 : ['transit', 'landmark', 'shopping', 'residence'].indexOf(a.cat) - ['transit', 'landmark', 'shopping', 'residence'].indexOf(b.cat)) || (a.subOrder ?? 0) - (b.subOrder ?? 0) || String(a.sub).localeCompare(String(b.sub)));
    for (const p of items) {
      if (p.sub !== lastSub) { lastSub = p.sub; list.append(el('div', 'mt-tp-sub', p.sub)); }
      const b = el('button', 'mt-tp-item'); b.type = 'button'; b.append(el('span', 'mt-tp-name', placeName(p)));
      b.addEventListener('click', () => { const r = b.getBoundingClientRect(); askPlace(p, r.right + 20, r.top); });
      list.append(b);
    }
    dcard.append(head, el('p', null, pick(d.desc)), grid, el('div', 'mt-label', TXT.zonemix), bar, legend);
    if (click) { const tb = el('button', 'mt-qbtn', TXT.tpHere); tb.type = 'button'; tb.addEventListener('click', () => askSpot(click.x, click.z, 330, 200)); dcard.append(tb); }
    dcard.append(list);
    repaint();
  }
  function zoomToDistrict(d) {
    const r = d.rect, freeW = W > 720 ? W - 252 - 320 : W;
    view.s = Math.min(S_MAX, Math.max(fitScale() * 0.8, Math.min(freeW, H - 40) / (r.maxX - r.minX) * 0.95));
    view.cz = d.cz; view.cx = d.cx - (W > 720 ? (320 - 252) / 2 / view.s : 0);
    repaint(true);
  }

  function clickAt(e) {
    const { hit, mx, my } = pickHit(e);
    if (hit && !hit.place) return;
    const x = wx(mx), z = wz(my);
    if (!(hit && hit.place) && (Math.abs(x) > plan.HALF || Math.abs(z) > plan.HALF)) return;
    if (hit && hit.place) { askPlace(hit.place, mx, my); return; }
    const d = layers.districts ? districtAt(plan, x, z) : null;
    if (d) { conf.hidden = true; showCard(d, { x, z }); return; }
    askSpot(x, z, mx, my);
  }

  // ---- open / close ----
  function resize() {
    W = root.clientWidth || window.innerWidth; H = root.clientHeight || window.innerHeight;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
    baseView = null;
  }
  const onResize = () => { resize(); repaint(true); };
  let first = true;
  function show() {
    root.hidden = false; resize();
    openModal('map', hide);
    buildWorldToggles();
    const p = playerPos();
    if (first) { fit(); first = false; if (p) { view.cx = p.x; view.cz = p.z; view.s = Math.max(fitScale() * 2.2, 0.3); } }
    window.addEventListener('resize', onResize);
    repaint(true);
  }
  function hide() {
    root.hidden = true; conf.hidden = true; tip.hidden = true; dcard.hidden = true; cardDist = hoverDist = -1; ptrs.clear();
    cancelAnimationFrame(raf); raf = 0; clearTimeout(settleT); gesture = false;
    window.removeEventListener('resize', onResize);
    closeModal('map');
    baseC.width = baseC.height = 1; baseView = null; // free the cache while closed
  }
  const toggle = () => (root.hidden ? show() : hide());
  xbtn.addEventListener('click', hide);
  registerHotkey('KeyM', toggle);
  addQuickButton(TXT.btn, 'M', TXT.title + ' (M)', toggle);

  ctx.cityMap = { open: show, close: hide, toggle };
  return ctx.cityMap;
}
