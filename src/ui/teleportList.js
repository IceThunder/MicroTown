// =====================================================================
//  Teleport list (hotkey L, HUD button): destinations grouped by category with a search box.
//  Click = ctx.player.teleport to a spot in front of the entrance, facing it (player mode is enabled when off).
//    buildTeleportList(ctx)  ->  ctx.teleportList = { open, close, toggle }
// =====================================================================
import { S, t, pick } from '../core/i18n.js';
import { districtAt } from '../plan/districts.js';
import { getPlaces, getRecents, goToPlace, teleportToSpot, placeName } from './places.js';
import { iconURL } from './uiIcons.js';
import { openModal, closeModal, registerHotkey, addQuickButton } from './modal.js';

const TXT = {
  title: S('传送列表', 'Teleport', 'テレポート'),
  search: S('搜索名称、类型…', 'Search name or type…', '名前・種類で検索…'),
  none: S('无匹配结果', 'No match', '該当なし'),
  empty: S('暂无记录。传送后会出现在这里。', 'Nothing yet. Places you teleport to appear here.', 'まだありません。'),
  hint: S('点击目的地传送 · Esc 关闭', 'Click a destination to teleport · Esc to close', '行き先をクリックで移動 · Escで閉じる'),
  allDist: S('全部行政区', 'All districts', '全地区'),
  dist: S('行政区', 'District', '地区'),
  btn: S('传送', 'Teleport', 'テレポート'),
};

function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }

export function buildTeleportList(ctx) {
  const root = el('div', 'mt-modal mt-tp'); root.hidden = true;
  const card = el('div', 'mt-glass mt-modal-card');
  const head = el('div', 'mt-modal-head');
  const title = el('b', null, TXT.title);
  const close = el('button', 'mt-x', '×'); close.type = 'button'; close.title = 'Esc';
  const search = el('input', 'mt-input'); search.type = 'search'; search.placeholder = TXT.search; search.setAttribute('aria-label', TXT.title);
  head.append(title, close);
  const list = el('div', 'mt-tp-list');
  const filt = el('label', 'mt-tp-filter'); const sel = el('select'); filt.append(el('span', null, TXT.dist), sel);
  sel.append(new Option(TXT.allDist, ''));
  for (const d of ctx.plan.districts || []) sel.append(new Option(pick(d.names), String(d.id)));
  sel.addEventListener('change', render);
  card.append(head, search, filt, list, el('p', 'mt-hint', TXT.hint));
  root.append(card);
  document.body.append(root); // body, not #ui-root: must sit above the player's HUD hints (z 50)

  const openGroups = new Set(['transit']);  // category / sub-group keys the user expanded

  function itemBtn(name, sub, icon, lines, onclick, dist) {
    const b = el('button', 'mt-tp-item'); b.type = 'button'; b.title = name;
    if (icon) { const im = el('img', 'mt-tp-ic'); im.src = iconURL(icon, 40); im.alt = ''; b.append(im); }
    b.append(el('span', 'mt-tp-name', name));
    if (lines && lines.length) { const w = el('span', 'mt-tp-lines'); for (const l of lines) { const i = el('i'); i.style.background = l.color; i.title = l.name || l.id; w.append(i); } b.append(w); }
    if (dist != null && ctx.plan.districts) { const d = ctx.plan.districts[dist]; if (d) { const w = el('span', 'mt-tp-dist'); const i = el('i'); i.style.background = d.color; w.append(i, document.createTextNode(pick(d.names))); b.append(w); } }
    if (sub) b.append(el('small', null, sub));
    b.addEventListener('click', onclick);
    return b;
  }

  function section(key, label, count, searching) {
    const d = el('details', 'mt-tp-grp'); d.open = searching || openGroups.has(key);
    const s = el('summary'); s.append(el('span', null, label), el('em', null, String(count))); d.append(s);
    d.addEventListener('toggle', () => { if (!searching) (d.open ? openGroups.add(key) : openGroups.delete(key)); });
    return d;
  }

  function render() {
    const q = search.value.trim().toLowerCase();
    const searching = !!q || !!sel.value;
    const dsel = sel.value === '' ? null : +sel.value;
    const { cats } = getPlaces(ctx);
    const frag = document.createDocumentFragment();
    let total = 0;
    for (const cat of cats) {
      if (cat.id === 'recent') {
        const rec = getRecents().filter((r) => (!q || r.label.toLowerCase().includes(q)) && (dsel == null || districtAt(ctx.plan, r.x, r.z)?.id === dsel));
        if (!rec.length && searching) continue;
        const d = section('recent', cat.label, rec.length, searching);
        if (!rec.length) d.append(el('p', 'mt-empty', TXT.empty));
        for (const r of rec) d.append(itemBtn(r.label, `${Math.round(r.x)}, ${Math.round(r.z)}`, null, null, () => { teleportToSpot(ctx, r); hide(); }, districtAt(ctx.plan, r.x, r.z)?.id));
        total += rec.length; frag.append(d); continue;
      }
      const items = cat.items.filter((p) => (dsel == null || p.district === dsel) && (!q || placeName(p).toLowerCase().includes(q) || String(p.sub).toLowerCase().includes(q) || cat.label.toLowerCase().includes(q) || (p.district != null && pick(ctx.plan.districts[p.district].names).toLowerCase().includes(q))));
      if (!items.length) continue;
      total += items.length;
      const d = section(cat.id, cat.label, items.length, searching);
      const subs = new Map();
      for (const p of items) { if (!subs.has(p.sub)) subs.set(p.sub, []); subs.get(p.sub).push(p); }
      const order = [...subs.entries()].sort((a, b) => (a[1][0].subOrder ?? 0) - (b[1][0].subOrder ?? 0));
      for (const [sub, ps] of order) {
        if (order.length > 1) d.append(el('div', 'mt-tp-sub', `${sub} · ${ps.length}`));
        for (const p of ps) d.append(itemBtn(placeName(p), null, p.noIcon ? null : p.icon, p.lines, () => { if (goToPlace(ctx, p)) hide(); }, p.district));
      }
      frag.append(d);
    }
    if (!total) frag.append(el('p', 'mt-empty', TXT.none));
    list.replaceChildren(frag);
  }

  function show() {
    root.hidden = false;
    openModal('teleport', hide);
    search.value = ''; sel.value = ''; render(); search.focus();
  }
  function hide() { root.hidden = true; search.blur(); closeModal('teleport'); }
  const toggle = () => (root.hidden ? show() : hide());
  search.addEventListener('input', render);
  close.addEventListener('click', hide);
  root.addEventListener('pointerdown', (e) => { if (e.target === root) hide(); });
  registerHotkey('KeyL', toggle);
  addQuickButton(TXT.btn, 'L', TXT.btn + ' (L)', toggle);

  ctx.teleportList = { open: show, close: hide, toggle };
  return ctx.teleportList;
}
