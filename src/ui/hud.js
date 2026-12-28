// =====================================================================
//  HUD: DOM overlay inside #ui-root (pure DOM + CSS, no framework).
//  City card, time controls, layer toggles, landmark search/teleport,
//  zone legend, optional traffic density. H toggles the whole UI.
// =====================================================================
import './ui.css';
import { ZONE_COLORS } from './minimap.js';
import { S, t } from '../core/i18n.js';
import { getRegion, LANGS, setLangAndReload } from '../core/region.js';

// Landmark types hidden by default (visible with "show all")
const HIDDEN_TYPES = new Set(['parkingLot', 'convenienceStore', 'policeBox', 'supermarket']);

const TYPE_LABELS = {
  trainStation: S('交通枢纽 / 客运站', 'Hub / coach station', 'ターミナル'),
  cityHall: S('市政府', 'City Hall', '市役所'),
  government: S('政府机关', 'Government', '官公庁'),
  policeHQ: S('公安局', 'Police HQ', '警察署'),
  policeBox: S('警务亭', 'Police Box', '交番'),
  fireStation: S('消防站', 'Fire Station', '消防署'),
  hospital: S('医院', 'Hospital', '病院'),
  bank: S('银行', 'Bank', '銀行'),
  postOffice: S('邮政局', 'Post Office', '郵便局'),
  schoolHigh: S('高中', 'High School', '高校'),
  schoolJunior: S('初中', 'Junior High', '中学校'),
  schoolElementary: S('小学/幼儿园', 'Elementary', '小学校'),
  university: S('大学', 'University', '大学'),
  shoppingMall: S('购物中心', 'Mall', 'ショッピングモール'),
  departmentStore: S('百货商场', 'Dept. Store', 'デパート'),
  lifestyleCenter: S('潮流街区', 'Lifestyle district', 'ライフスタイル街区'),
  supermarket: S('超市', 'Supermarket', 'スーパー'),
  convenienceStore: S('便利店', 'Convenience Store', 'コンビニ'),
  parkingGarage: S('立体停车楼', 'Parking Garage', '立体駐車場'),
  parkingLot: S('停车场', 'Parking', '月極駐車場'),
  library: S('图书馆', 'Library', '図書館'),
  museum: S('美术馆', 'Museum', '美術館'),
  shrine: S('道观', 'Taoist temple', '道観'),
  temple: S('寺庙', 'Temple', '寺院'),
  stadium: S('体育公园', 'Stadium', '運動公園'),
  transitStation: S('轨道交通站', 'Transit Station', '駅'),
  communityHall: S('社区活动中心', 'Community Hall', '公民館'),
  parkHouse: S('公园管理处', 'Park House', '公園館'),
};

const LEGEND = [
  ['cbd', S('中心商务区', 'CBD', '中心業務')],
  ['commercial', S('商业区', 'Commercial', '商業')],
  ['resHigh', S('高层住宅', 'Res. High', '高層住宅')],
  ['resLow', S('低层住宅', 'Res. Low', '低層住宅')],
  ['industrial', S('工业区', 'Industrial', '工業')],
  ['civic', S('公共设施', 'Civic', '公共')],
  ['park', S('公园·河岸', 'Parks', '公園・河畔')],
  ['water', S('水域', 'Water', '水域')],
];

const SPEEDS = [
  { label: '‖', sub: S('暂停', 'Pause', '停止'), v: 0 },
  { label: '1×', sub: S('正常', 'normal', '通常'), v: 0.02 },
  { label: '10×', sub: S('快速', 'fast', '高速'), v: 0.2 },
  { label: '60×', sub: S('极速', 'very fast', '超高速'), v: 1.2 },
];

const QUICK = [
  { label: S('早晨', 'Morning', '朝'), sub: '', h: 7 },
  { label: S('正午', 'Noon', '昼'), sub: '', h: 12 },
  { label: S('傍晚', 'Evening', '夕'), sub: '', h: 17 },
];

// ---- tiny DOM helper ----------------------------------------------------
function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === false || v == null) continue;
    if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  for (const c of kids.flat()) if (c != null && c !== false) el.append(c);
  return el;
}

const fmt = (n) => Math.round(n).toLocaleString('en-US');
const pad2 = (n) => String(n).padStart(2, '0');

function panel(title, body, { open = true, cls = '', count = null } = {}) {
  const head = h('button', { class: 'mt-head', type: 'button', 'aria-expanded': open ? 'true' : 'false' },
    h('span', { text: title }),
    count != null ? h('span', { class: 'mt-count', text: count }) : null,
    h('i', { class: 'mt-chev' }));
  const root = h('section', { class: `mt-glass mt-panel ${cls}${open ? '' : ' collapsed'}` },
    head, h('div', { class: 'mt-body' }, body));
  head.addEventListener('click', () => {
    const collapsed = root.classList.toggle('collapsed');
    head.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
  });
  return root;
}

function cityCard(plan) {
  const s = plan.stats;
  const tile = (label, value) => h('div', { class: 'mt-tile' }, h('b', { text: value }), h('span', { text: label }));
  return h('section', { class: 'mt-glass mt-card' },
    h('h1', { text: S('微城 MicroTown', 'MicroTown', '微町 MicroTown') }),
    h('p', { class: 'mt-sub', text: S('现代化城市 · 绿川 · 镜湖 · 微城线', 'Modern city · Midori River · Kagami Lake · MicroTown Line', '現代都市 · 緑川 · 鏡湖 · 微町線') }),
    h('div', { class: 'mt-pop' }, h('b', { text: fmt(s.population) }), h('span', { text: S('人口', 'Population', '人口') })),
    h('div', { class: 'mt-grid' },
      tile(S('就业岗位', 'Jobs', '雇用'), fmt(s.jobs)),
      tile(S('建筑', 'Buildings', '建物'), fmt(s.buildings)),
      tile(S('道路', 'Roads', '道路'), `${s.roadsKm}km`),
      tile(S('桥梁', 'Bridges', '橋'), String(s.bridges)),
      tile(S('地标', 'Landmarks', '名所'), String(plan.landmarks.length))),
    h('p', { class: 'mt-hint' }, S('按 ', 'Press ', 'Hキーで '), h('kbd', { text: 'H' }), S(' 显示/隐藏界面', ' to hide / show the UI', ' UIの表示/非表示')));
}

function phaseLabel(t) {
  if (t >= 19 || t < 5) return S('夜晚', 'Night', '夜');
  if (t < 10) return S('早晨', 'Morning', '朝');
  if (t < 16) return S('白天', 'Day', '昼');
  return S('傍晚', 'Evening', '夕');
}

function timePanel(ctx) {
  const clockEl = h('span', { class: 'mt-clock', text: '--:--' });
  const phaseEl = h('span', { class: 'mt-phase' });
  let dragging = false;
  const slider = h('input', { type: 'range', min: '0', max: '24', step: '0.05', class: 'mt-slider', 'aria-label': 'Time of day' });
  slider.addEventListener('pointerdown', () => { dragging = true; });
  window.addEventListener('pointerup', () => { dragging = false; });
  slider.addEventListener('input', () => ctx.setTime(parseFloat(slider.value)));

  const speedBtns = SPEEDS.map(({ label, sub, v }) => {
    const b = h('button', { class: 'mt-btn', type: 'button', title: sub },
      h('span', { text: label }), h('small', { text: sub }));
    b.addEventListener('click', () => { ctx.timeSpeed = v; refreshSpeed(); });
    b._v = v;
    return b;
  });
  const refreshSpeed = () => {
    for (const b of speedBtns) b.classList.toggle('on', Math.abs(b._v - ctx.timeSpeed) < 1e-6);
  };

  const quick = QUICK.map(({ label, sub, h: hour }) => {
    const b = h('button', { class: 'mt-btn', type: 'button', title: `${hour}:00` },
      h('span', { text: label }), h('small', { text: sub }));
    b.addEventListener('click', () => ctx.setTime(hour));
    return b;
  });

  const nightBtn = h('button', { class: 'mt-btn mt-night', type: 'button', title: S('20:30 · 时间暂停', '20:30 · time paused', '20:30 · 時間停止') },
    h('span', { text: S('夜景', 'Night view', '夜景') }), h('small', { text: S('20:30 · 时间暂停', '20:30 · paused', '20:30 · 時間停止') }));
  nightBtn.addEventListener('click', () => { ctx.setTime(20.5); ctx.timeSpeed = 0; refreshSpeed(); });

  const tick = () => {
    const t = ctx.time;
    const hh = Math.floor(t) % 24;
    const mm = Math.min(59, Math.floor((t - Math.floor(t)) * 60));
    clockEl.textContent = `${pad2(hh)}:${pad2(mm)}`;
    phaseEl.textContent = phaseLabel(t);
    if (!dragging) slider.value = t.toFixed(2);
    refreshSpeed();
  };

  const body = h('div', {},
    h('div', { class: 'mt-clock-row' }, clockEl, phaseEl),
    slider,
    h('div', { class: 'mt-seg' }, speedBtns),
    h('div', { class: 'mt-seg' }, quick),
    h('div', { class: 'mt-seg' }, nightBtn));
  return { el: panel(S('时间', 'Time', '時間'), body), tick };
}

function layersPanel(ctx) {
  const rows = new Map();          // layer name -> checkbox
  const list = h('div', { class: 'mt-layers' });
  const empty = h('p', { class: 'mt-hint', text: S('加载中…', 'Loading…', '読み込み中…') });
  const head = h('div', {});
  head.append(list, empty);
  const root = panel(S('图层', 'Layers', 'レイヤー'), head, { open: false, count: '0' });
  const countEl = root.querySelector('.mt-count');

  const scan = () => {
    for (const [name, obj] of ctx.layers) {
      let cb = rows.get(name);
      if (!cb) {
        cb = h('input', { type: 'checkbox' });
        cb.addEventListener('change', () => { const o = ctx.layers.get(name); if (o) o.visible = cb.checked; });
        rows.set(name, cb);
        list.append(h('label', { class: 'mt-check', title: name }, cb, h('span', { text: name })));
      }
      cb.checked = !!obj.visible;
    }
    empty.hidden = rows.size > 0;
    countEl.textContent = String(rows.size);
  };
  return { el: root, scan };
}

function landmarkPanel(ctx) {
  const { plan } = ctx;
  const byType = new Map();
  for (const lm of plan.landmarks) {
    if (!byType.has(lm.type)) byType.set(lm.type, []);
    byType.get(lm.type).push(lm);
  }
  const typeOrder = [...new Set([...Object.keys(TYPE_LABELS), ...byType.keys()])].filter(t => byType.has(t));

  const search = h('input', { class: 'mt-input', type: 'search', placeholder: S('搜索名称或类型…', 'Search name or type…', '名前・種類で検索…'), 'aria-label': 'Search landmarks' });
  const showAll = h('input', { type: 'checkbox' });
  const list = h('div', { class: 'mt-list' });
  const body = h('div', {},
    search,
    h('label', { class: 'mt-optrow' }, showAll, h('span', { text: t('showAll') })),
    list);
  const root = panel(S('地标', 'Landmarks', 'ランドマーク'), body, { open: false, cls: 'mt-landmarks', count: '0' });
  const countEl = root.querySelector('.mt-count');

  const render = () => {
    const q = search.value.trim().toLowerCase();
    const frag = document.createDocumentFragment();
    let n = 0;
    for (const type of typeOrder) {
      if (!showAll.checked && HIDDEN_TYPES.has(type)) continue;
      const label = TYPE_LABELS[type] || type;
      const items = byType.get(type).filter(lm => !q || lm.name.toLowerCase().includes(q) || label.toLowerCase().includes(q));
      if (!items.length) continue;
      n += items.length;
      frag.append(h('div', { class: 'mt-group', text: `${label} · ${items.length}` }));
      for (const lm of items) {
        frag.append(h('button', { class: 'mt-item', type: 'button', title: lm.name, text: lm.name,
          onclick: () => ctx.focusOn(lm.x, lm.z, 350) }));
      }
    }
    if (!n) frag.append(h('p', { class: 'mt-empty', text: t('noMatch') }));
    list.replaceChildren(frag);
    countEl.textContent = String(n);
  };
  search.addEventListener('input', render);
  showAll.addEventListener('change', render);
  render();
  return root;
}

function legendEl() {
  const items = LEGEND.map(([key, label]) => h('span', { class: 'mt-lt' },
    h('i', { class: 'mt-sw', style: `background:${ZONE_COLORS[key]}` }), h('span', { text: label })));
  return panel(S('分区', 'Zones', '地区'), h('div', { class: 'mt-lt-wrap' }, items), { open: false, cls: 'mt-legend' });
}

function trafficPanel(ctx) {
  const value = h('span', { class: 'mt-count', text: '100%' });
  const slider = h('input', { type: 'range', min: '0', max: '100', step: '5', value: '100', class: 'mt-slider', 'aria-label': 'Traffic density' });
  slider.addEventListener('input', () => {
    value.textContent = `${slider.value}%`;
    ctx.traffic?.setDensity?.(slider.value / 100);
  });
  const root = panel(S('交通', 'Traffic', '交通'), slider, { open: false });
  root.querySelector('.mt-head').insertBefore(value, root.querySelector('.mt-chev'));
  root.hidden = true;
  return root;
}

function qualityPanel(ctx) {
  const Q = ctx.quality;
  const PRESETS = [[S('自动', 'Auto', '自動'), 'auto'], [S('低', 'Low', '低'), 'low'], [S('中', 'Medium', '中'), 'medium'], [S('高', 'High', '高'), 'high']];
  const presetBtns = PRESETS.map(([label, v]) => {
    const b = h('button', { class: 'mt-btn', type: 'button' }, h('span', { text: label }), h('small', { text: '' }));
    b._v = v;
    b.addEventListener('click', () => { Q.set(v); refreshPresets(); });
    return b;
  });
  const refreshPresets = () => {
    for (const b of presetBtns) {
      b.classList.toggle('on', b._v === Q.mode);
      if (b._v === 'auto') b.lastChild.textContent = Q.mode === 'auto' ? `${Q.step + 1}/${Q.steps}` : '';     // step the automatic mode has settled on
    }
  };

  const bloomCb = h('input', { type: 'checkbox' });
  bloomCb.checked = !!ctx.postfx.enabled;
  bloomCb.addEventListener('change', () => { ctx.postfx.enabled = bloomCb.checked; });

  const shadowCb = h('input', { type: 'checkbox' });
  shadowCb.checked = !!ctx.renderer.shadowMap.enabled;
  shadowCb.addEventListener('change', () => {
    const on = shadowCb.checked;
    ctx.renderer.shadowMap.enabled = on;
    ctx.sun.castShadow = on;
    // shadow-casting is a shader variant: force every material to recompile
    ctx.scene.traverse((o) => {
      if (!o.material) return;
      for (const m of (Array.isArray(o.material) ? o.material : [o.material])) m.needsUpdate = true;
    });
  });

  const LANG_LABEL = { 'zh-CN': '简体中文', en: 'English', ja: '日本語', 'zh-en': '中/EN' };
  const langBtns = LANGS.map((lg) => {
    const b = h('button', { class: 'mt-btn' + (getRegion().lang === lg ? ' on' : ''), type: 'button', title: lg }, h('span', { text: LANG_LABEL[lg] }));
    b.addEventListener('click', () => { if (getRegion().lang !== lg) setLangAndReload(lg); });
    return b;
  });
  const fpsEl = h('b', { text: '--' }), callsEl = h('b', { text: '--' }), trisEl = h('b', { text: '--' });
  const readout = h('div', { class: 'mt-grid mt-qstats' },
    h('div', { class: 'mt-tile' }, fpsEl, h('span', { text: 'FPS' })),
    h('div', { class: 'mt-tile' }, callsEl, h('span', { text: S('绘制调用', 'Draw calls', '描画コール') })),
    h('div', { class: 'mt-tile' }, trisEl, h('span', { text: S('三角面', 'Triangles', '三角形') })));

  // own rAF counter for FPS (the render loop lives in main.js)
  let frames = 0, last = performance.now();
  const count = () => { frames++; requestAnimationFrame(count); };
  requestAnimationFrame(count);
  const tick = () => {
    const now = performance.now();
    const fps = frames * 1000 / Math.max(1, now - last);
    frames = 0; last = now;
    fpsEl.textContent = String(Math.round(fps));
    const info = ctx.renderer.info.render;
    callsEl.textContent = fmt(info.calls);
    trisEl.textContent = fmt(info.triangles);
    refreshPresets();
    bloomCb.checked = !!ctx.postfx.enabled;
  };

  const body = h('div', {},
    h('span', { class: 'mt-label', text: S('画质档位', 'Quality level', '画質レベル') }),
    h('div', { class: 'mt-seg' }, presetBtns),
    h('label', { class: 'mt-check' }, bloomCb, h('span', { text: t('bloom') })),
    h('label', { class: 'mt-check' }, shadowCb, h('span', { text: S('阴影', 'Shadows', '影') })),
    h('span', { class: 'mt-label', text: t('language') }),
    h('div', { class: 'mt-seg' }, langBtns),
    readout);
  refreshPresets();
  return { el: panel(S('画质', 'Quality', '画質'), body, { open: false }), tick };
}

export function buildHUD(ctx) {
  const uiRoot = document.getElementById('ui-root') || document.body.appendChild(h('div', { id: 'ui-root' }));

  const time = timePanel(ctx);
  const layers = layersPanel(ctx);
  const traffic = trafficPanel(ctx);
  const quality = qualityPanel(ctx);
  const left = h('div', { class: 'mt-col' }, cityCard(ctx.plan), time.el, layers.el, traffic, quality.el);
  const right = h('div', { class: 'mt-col mt-col-right' }, landmarkPanel(ctx));
  const hud = h('div', { class: 'mt-hud' }, left, right, legendEl());
  setInterval(quality.tick, 500);  // FPS / draw-call readout: twice per second
  uiRoot.append(hud);

  const syncSlow = () => {
    layers.scan();
    // traffic module may register itself after the HUD was built
    if (ctx.traffic && traffic.hidden) traffic.hidden = false;
  };
  time.tick();
  syncSlow();
  setInterval(time.tick, 250);     // clock: 4 DOM updates per second
  setInterval(syncSlow, 2000);     // pick up layers / traffic added late

  window.addEventListener('keydown', (e) => {
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key !== 'h' && e.key !== 'H') return;
    const t = e.target;
    if (t && t.matches && t.matches('input[type=text], input[type=search], textarea, select, [contenteditable]')) return;
    uiRoot.classList.toggle('mt-off');
  });
}
