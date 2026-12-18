// =====================================================================
//  City map (hotkey M, HUD button, Esc closes): full-screen 2D-canvas map drawn from the plan.
//  Base layer (zones, roads, water; cached per view, re-rendered when a pan/zoom gesture settles) +
//  overlays (transit lines, stations, landmarks, residence doors, player arrow) repainted on view change only.
//  Nothing runs while the map is closed (no timers, no listeners except the hotkey).
//  Pan = drag, zoom = wheel / trackpad pinch / two-finger pinch, hover = name, click = teleport (confirm).
//    buildCityMap(ctx)  ->  ctx.cityMap = { open, close, toggle }
// =====================================================================
import { S, t, cjkFont } from '../core/i18n.js';
import { ZONE_COLORS } from './minimap.js';
import { getPlaces, goToPlace, placeName, teleportToSpot, pushRecent } from './places.js';
import { ICON_KEYS, ICONS, drawIcon, iconURL } from './uiIcons.js';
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
};
const ZONE_LABELS = {
  cbd: S('中心商务区', 'CBD', '中心業務'), commercial: S('商业区', 'Commercial', '商業'), resHigh: S('高层住宅', 'Res. High', '高層住宅'),
  resLow: S('低层住宅', 'Res. Low', '低層住宅'), industrial: S('工业区', 'Industrial', '工業'), civic: S('公共设施', 'Civic', '公共'),
  park: S('公园 · 河岸', 'Parks', '公園・河畔'), water: S('水域', 'Water', '水域'),
};
const GROUND = '#dcd6c4', BG = '#2a3140';
const ROAD = { arterial: '#f7f4ea', avenue: '#fbf9f2', street: '#fffdf8' };
const ROAD_EDGE = { arterial: '#b9b3a0', avenue: '#c7c1ae', street: '#d4cebb' };
const MAJOR_LM = new Set(['cityHall', 'government', 'policeHQ', 'hospital', 'shoppingMall', 'departmentStore', 'stadium', 'university', 'museum', 'library', 'trainStation', 'shrine', 'temple', 'fireStation']);

function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }

export function buildCityMap(ctx) {
  const { plan } = ctx;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const layers = { transit: true, places: true, doors: false, labels: true };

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
  root.append(canvas, top, side, tools, tip, conf);
  document.body.append(root); // body, not #ui-root: must sit above the player's HUD hints (z 50)

  // ---- side panel: layers, in-world icon toggles, legend ----
  function check(label, checked, fn, iconKey) {
    const l = el('label', 'mt-check'); const c = document.createElement('input'); c.type = 'checkbox'; c.checked = checked;
    c.addEventListener('change', () => fn(c.checked)); l.append(c);
    if (iconKey) { const im = el('img', 'mt-tp-ic'); im.src = iconURL(iconKey, 36); im.alt = ''; l.append(im); }
    l.append(el('span', null, label)); return l;
  }
  side.append(el('div', 'mt-label', TXT.layers),
    check(TXT.transit, layers.transit, (v) => { layers.transit = v; repaint(); }),
    check(TXT.places, layers.places, (v) => { layers.places = v; repaint(); }),
    check(TXT.doors, layers.doors, (v) => { layers.doors = v; repaint(); }),
    check(TXT.labels, layers.labels, (v) => { layers.labels = v; repaint(); }));
  const fold = (title, open) => { const d = el('details', 'mt-map-fold'); d.open = open; d.append(el('summary', null, title)); side.append(d); return d; };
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
        if (l.maxX < x0 || l.minX > x1 || l.maxZ < z0 || l.minZ > z1) continue;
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
    // roads: edge pass then fill pass
    bg.lineCap = 'butt';
    const seg = (pass) => {
      for (const r of plan.roads) {
        if ((Math.max(r.a.x, r.b.x) + r.width < x0) || (Math.min(r.a.x, r.b.x) - r.width > x1) || (Math.max(r.a.z, r.b.z) + r.width < z0) || (Math.min(r.a.z, r.b.z) - r.width > z1)) continue;
        const w = Math.max(1, r.width * s * (r.isBridge ? 0.8 : 1));
        bg.strokeStyle = pass === 0 ? ROAD_EDGE[r.type] : r.isBridge ? '#e4e8ee' : ROAD[r.type];
        bg.lineWidth = pass === 0 ? w + (s > 0.3 ? 1.5 : 0.6) : Math.max(0.8, w - (s > 0.3 ? 0.5 : 0));
        bg.beginPath(); bg.moveTo(X(r.a.x), Y(r.a.z)); bg.lineTo(X(r.b.x), Y(r.b.z)); bg.stroke();
      }
    };
    seg(0); seg(1);
    baseView = { cx: view.cx, cz: view.cz, s: view.s, W, H };
  }

  // ---- overlays ----
  let hits = [];            // [{sx, sy, r, place|null, label, sub}] of the last paint
  const font = (px, w = 600) => `${w} ${px}px ${cjkFont()}`;
  function paintOverlay() {
    const s = view.s;
    hits = [];
    const margin = 40;
    const inView = (sx, sy) => sx > -margin && sx < W + margin && sy > -margin && sy < H + margin;
    const { all } = getPlaces(ctx);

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
    const labels = [];
    const pinS = s < 0.1 ? 0 : s < 0.25 ? 16 : 24;
    for (const p of all) {
      const isT = p.cat === 'transit';
      if (isT ? !layers.transit : !layers.places) continue;
      if (p.cat === 'landmark' && s < 0.12 && !MAJOR_LM.has(p.type)) continue;
      if (p.cat === 'landmark' && s < 0.25 && (p.type === 'schoolElementary' || p.type === 'communityHall' || p.type === 'bank' || p.type === 'postOffice')) continue;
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
      if (layers.labels && s >= lim) labels.push({ sx, sy: sy + (pinS && p.icon && !p.noIcon && !isT ? 6 : rad + 3), text: placeName(p), pri: isT ? 1 : 0 });
    }
    // labels with simple overlap rejection
    if (labels.length) {
      g.font = font(s > 0.5 ? 13 : 11); g.textAlign = 'center'; g.textBaseline = 'top'; g.lineJoin = 'round';
      const boxes = [];
      labels.sort((a, b) => b.pri - a.pri);
      for (const lb of labels) {
        const w = g.measureText(lb.text).width, h = 14;
        const bx = lb.sx - w / 2 - 2, by = lb.sy;
        if (boxes.some((q) => bx < q[0] + q[2] && bx + w + 4 > q[0] && by < q[1] + q[3] && by + h > q[1])) continue;
        boxes.push([bx, by, w + 4, h]);
        g.lineWidth = 3.5; g.strokeStyle = 'rgba(255,255,255,.92)'; g.strokeText(lb.text, lb.sx, lb.sy);
        g.fillStyle = '#1d2330'; g.fillText(lb.text, lb.sx, lb.sy);
      }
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
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    const r = canvas.getBoundingClientRect();
    const f = Math.exp(-e.deltaY * (e.ctrlKey ? 0.012 : e.deltaMode === 1 ? 0.06 : 0.0016));
    zoomAt(e.clientX - r.left, e.clientY - r.top, f);
  }, { passive: false });

  function pick(e) {
    const r = canvas.getBoundingClientRect(); const mx = e.clientX - r.left, my = e.clientY - r.top;
    let best = null, bd = 1e9;
    for (const h of hits) { const d = Math.hypot(h.sx - mx, h.sy - my); if (d < h.r && d < bd) { bd = d; best = h; } }
    return { hit: best, mx, my };
  }
  function hover(e) {
    const { hit, mx, my } = pick(e);
    if (!hit) { tip.hidden = true; canvas.style.cursor = 'grab'; return; }
    canvas.style.cursor = hit.place ? 'pointer' : 'default';
    tip.textContent = hit.place ? `${placeName(hit.place)} · ${hit.place.sub}` : hit.label;
    tip.hidden = false; tip.style.left = Math.min(W - 220, mx + 14) + 'px'; tip.style.top = Math.max(8, my - 8) + 'px';
  }
  function clickAt(e) {
    const { hit, mx, my } = pick(e);
    if (hit && !hit.place) return;
    const place = hit && hit.place;
    const x = wx(mx), z = wz(my);
    if (!place && (Math.abs(x) > plan.HALF || Math.abs(z) > plan.HALF)) return;
    const name = place ? placeName(place) : `${TXT.here} (${Math.round(x)}, ${Math.round(z)})`;
    conf.replaceChildren();
    const msg = el('div', 'mt-map-cmsg'); msg.append(document.createTextNode(TXT.confirm + ' '), el('b', null, name), document.createTextNode(' ?'));
    const ok = el('button', 'mt-qbtn on', TXT.go); ok.type = 'button';
    const no = el('button', 'mt-qbtn', TXT.cancel); no.type = 'button';
    ok.addEventListener('click', () => {
      if (place) goToPlace(ctx, place);
      else { const sp = { x, z, lx: 0, lz: -1 }; teleportToSpot(ctx, sp); pushRecent(name, sp); }
      hide();
    });
    no.addEventListener('click', () => { conf.hidden = true; });
    conf.append(msg, el('div', 'mt-map-cbtns')); conf.lastChild.append(ok, no);
    conf.hidden = false; tip.hidden = true;
    conf.style.left = Math.max(8, Math.min(W - 280, mx - 130)) + 'px'; conf.style.top = Math.max(60, Math.min(H - 100, my + 16)) + 'px';
    ok.focus();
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
    root.hidden = true; conf.hidden = true; tip.hidden = true; ptrs.clear();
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
