// =====================================================================
//  In-room interaction foundation.
//    const it = createInteractables(ctx, roomScene);  // also sets ctx.interactables
//    it.update(dt)   -> call every frame while inside (internally ~10 Hz)
//    it.nearest()    -> current prompted interactable or null
//  Reads ctx.interior (.isInside .room .current .camera). DOM only; nothing is added to the city.
// =====================================================================
import * as THREE from 'three';
import { getEvents } from '../../core/events.js';
import { lookup, register } from './registry.js';
import { t as tr } from '../../core/i18n.js';

const HZ = 10, FOV_COS = Math.cos(Math.PI / 3);
const ON = new THREE.Color(0.5, 0.85, 1.0), OFF = new THREE.Color(0, 0, 0);

const KIND_DEFAULT = {
  tv: { get label() { return tr('i.tv'); }, flag: 'tv_on' },
  fridge: { get label() { return tr('i.fridge'); } }, note: { get label() { return tr('i.note'); } },
  bed: { get label() { return tr('i.bed'); } }, desk: { get label() { return tr('i.desk'); } }, bath: { get label() { return tr('i.bath'); } },
  window: { get label() { return tr('i.window'); } }, door: { get label() { return tr('i.door'); } }, custom: { get label() { return tr('i.custom'); } },
};

export function createInteractables(ctx, roomScene) {
  const events = getEvents(ctx);
  const flags = ctx ? (ctx._sessionFlags || (ctx._sessionFlags = {})) : {};
  const state = {
    get: (k) => (ctx?.story ? ctx.story.get(k) : flags[k]),
    set: (k, v = true) => { flags[k] = v; if (ctx?.story) return ctx.story.set(k, v); return v; },
  };
  const css = {
    background: 'var(--mt-glass, rgba(18,24,34,.56))', color: 'var(--mt-text, #eef3f8)',
    border: '1px solid var(--mt-line, rgba(255,255,255,.14))', borderRadius: '10px',
    backdropFilter: 'blur(14px) saturate(1.4)', webkitBackdropFilter: 'blur(14px) saturate(1.4)',
    font: '14px/1.5 var(--mt-font, system-ui, sans-serif)', position: 'fixed', left: '50%', transform: 'translateX(-50%)', zIndex: '60',
    display: 'none', pointerEvents: 'none',
  };
  const mk = (extra) => { const e = document.createElement('div'); Object.assign(e.style, css, extra); (document.getElementById('ui-root') || document.body).append(e); return e; };
  const prompt = mk({ bottom: '18%', padding: '8px 18px' });
  const sub = mk({ bottom: '28%', padding: '6px 16px' });
  const panel = mk({ top: '30%', padding: '16px 22px', minWidth: '240px', maxWidth: '420px', whiteSpace: 'pre-line' });

  let list = [], listKey = null, cur = null, acc = 0, panelOpen = false;

  const camera = () => ctx.interior?.camera || roomScene?.camera;
  const inside = () => !!ctx.interior?.isInside && !!ctx.interior.room;

  function applyScreens() {
    for (const r of list) if (r.kind === 'tv' && r.screen?.material) {
      const on = !!state.get(r.flag || 'tv_on');
      r.screen.visible = on; r.screen.material.emissive.copy(on ? ON : OFF);
    }
  }
  function refreshList() {
    const room = ctx.interior.room, d = ctx.interior.current;
    const k = room.layoutId + '|' + (d?.id || '');
    if (k === listKey) return;
    listKey = k; cur = null;
    list = lookup(room.layoutId, d?.id, room).map(r => ({ ...KIND_DEFAULT[r.kind], ...r }));
    for (const r of list) if (r.kind === 'tv' && r.screen?.material) r.flag = r.flag || 'tv_on';
    closePanel(); applyScreens();
  }
  const met = (r) => !r.requires || Object.entries(r.requires).every(([f, v]) => (v === true ? !!state.get(f) : state.get(f) === v));

  function pick() {
    const cam = camera(); if (!cam) return null;
    const p = cam.position, fx = -Math.sin(cam.rotation.y), fz = -Math.cos(cam.rotation.y);
    let best = null, bs = -1;
    for (const r of list) {
      if (!met(r)) continue;
      const dx = r.position.x - p.x, dz = r.position.z - p.z, d = Math.hypot(dx, dz);
      if (d > r.radius) continue;
      const c = d < 0.25 ? 1 : (dx * fx + dz * fz) / d;
      if (c < FOV_COS) continue;
      const s = c * 2 - d / r.radius; if (s > bs) { bs = s; best = r; }
    }
    return best;
  }

  // ---- subtitle / dialogue queue: E or 3 s advances ----
  const queue = []; let qUntil = 0;
  const LINE_MS = 3000;
  function nextLine() {
    if (!queue.length) { sub.style.display = 'none'; qUntil = 0; return; }
    sub.textContent = queue.shift(); sub.style.display = 'block'; qUntil = performance.now() + LINE_MS;
  }
  /** showSub('a') or showSub(['line1','line2']); lines are queued in order. */
  function showSub(text) { queue.push(...[].concat(text)); if (!qUntil) nextLine(); }
  function clearSub() { queue.length = 0; qUntil = 0; sub.style.display = 'none'; }
  function openPanel(html) { panel.innerHTML = html + '<div style="opacity:.6;margin-top:8px;font-size:12px">' + tr('closePanel') + '</div>'; panel.style.display = 'block'; panelOpen = true; prompt.style.display = 'none'; }
  function closePanel() { panel.style.display = 'none'; panelOpen = false; }
  const esc = (s) => String(s).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));

  // ---- fade overlay (own; room manager's fade is private) ----
  const veil = mk({ inset: '0', left: '0', transform: 'none', border: 'none', borderRadius: '0', background: '#000', backdropFilter: 'none', webkitBackdropFilter: 'none',
    opacity: '0', display: 'block', zIndex: '70' });
  veil.style.visibility = 'hidden';
  const wait = (ms) => new Promise(r => setTimeout(r, ms));
  async function fadeTo(v, sec) {
    veil.style.visibility = 'visible'; veil.style.transition = `opacity ${sec}s linear`;
    void veil.offsetWidth; veil.style.opacity = String(v); await wait(sec * 1000 + 30);
    if (!v) veil.style.visibility = 'hidden';
  }
  let busy = false;

  // ---- game day counter (flag 'day'); increments when the clock wraps past midnight ----
  let lastT = ctx.time ?? 0;
  const day = () => state.get('day') ?? 0;
  function trackDay() {
    const t = ctx.time ?? 0;
    if (t < lastT - 12) state.set('day', day() + 1);
    lastT = t;
  }
  const isNight = () => { const t = ctx.time ?? 12; return t >= 19 || t < 5.5; };
  const canSleep = () => { const t = ctx.time ?? 12; return t >= 21 || t < 6; };
  let restArmedUntil = 0;

  const ACTIONS = {
    tv(r) {
      const f = r.flag, on = !state.get(f); state.set(f, on); applyScreens();
      showSub(on ? (r.subtitle || tr('tv.news')) : tr('tv.off'));
    },
    fridge(r) {
      const items = r.items || tr('fridge.items');
      state.set((r.id || 'fridge') + '_opened', true);
      openPanel('<b>' + esc(r.label) + '</b><br>' + items.map(i => '· ' + esc(i)).join('<br>'));
    },
    note(r) {
      state.set((r.id || 'note') + '_read', true);
      openPanel(esc(r.text || tr('note.late')));
    },
    async bed(r) {
      const now = performance.now(), night = canSleep();
      if (!night && now > restArmedUntil) {
        restArmedUntil = now + 4000;
        showSub(tr('bed.notSleepy')); return;
      }
      restArmedUntil = 0; busy = true; clearSub(); closePanel();
      try {
        await fadeTo(1, 1.2);
        const t = ctx.time ?? 12;
        if (night) { ctx.setTime(7); if (t >= 7) state.set('day', day() + 1); }   // slept past midnight -> next day
        else { const n = t + 2; ctx.setTime(n); if (n >= 24) state.set('day', day() + 1); }
        lastT = ctx.time;
        state.set('slept', true); state.set('lastSleepDay', day());
        await wait(250); await fadeTo(0, 0.6);
        showSub(night ? tr('bed.night') : tr('bed.day'));
      } finally { busy = false; }
    },
    desk(r) {
      const first = !state.get('note_read'); state.set('note_read', true);
      openPanel(esc(r.text || tr('note.homework')));
      if (first) showSub(r.hint || tr('note.hint'));
    },
    async bath(r) {
      if (state.get('lastBathDay') === day() && state.get('bathed')) { showSub(tr('bath.done')); return; }
      busy = true; clearSub();
      try {
        await fadeTo(1, 0.4); await wait(150);
        state.set('bathed', true); state.set('lastBathDay', day());
        await fadeTo(0, 0.4);
        showSub(r.subtitle || tr('bath.ok'));
      } finally { busy = false; }
    },
    window(r) {
      state.set('looked_out', true);
      showSub(r.subtitle || (isNight() ? tr('win.night') : tr('win.day')));
    },
  };
  function use(r) {
    if (busy || !r) return;
    if (r.onUse) r.onUse(ctx, ctx?.story || state, r); else ACTIONS[r.kind]?.(r);
    events.emit('interact:use', { id: r.id, kind: r.kind, item: r, door: ctx.interior?.current, layoutId: ctx.interior?.room?.layoutId });
  }

  addEventListener('keydown', (e) => {
    if (!inside() || e.repeat) return;
    if (panelOpen && (e.code === 'KeyE' || e.code === 'Escape')) { closePanel(); e.stopImmediatePropagation(); e.preventDefault(); return; }
    if (busy) { if (e.code === 'KeyE') { e.stopImmediatePropagation(); e.preventDefault(); } return; }
    if (e.code === 'KeyE' && qUntil) {   // more lines pending -> advance; last line -> dismiss and fall through to use
      if (queue.length || !cur) { e.stopImmediatePropagation(); e.preventDefault(); nextLine(); return; }
      clearSub();
    }
    if (e.code === 'KeyE' && cur && !panelOpen) { e.stopImmediatePropagation(); use(cur); }
  }, true);

  function update(dt) {
    trackDay();
    if (qUntil && performance.now() > qUntil) nextLine();
    if (!inside()) {
      if (cur || panelOpen || list.length) { cur = null; list = []; listKey = null; closePanel(); prompt.style.display = 'none'; clearSub(); }
      return;
    }
    acc += dt; if (acc < 1 / HZ) return; acc = 0;
    refreshList();
    const n = panelOpen || busy ? null : pick();
    if (n !== cur) {
      cur = n;
      if (n) { prompt.textContent = 'E: ' + n.label; prompt.style.display = 'block'; } else prompt.style.display = 'none';
    }
  }

  const api = { update, nearest: () => cur, use, register, state, get story() { return ctx?.story || state; }, get list() { return list; }, closePanel,
    dispose() { prompt.remove(); sub.remove(); panel.remove(); veil.remove(); } };
  ctx.interactables = api;
  return api;
}
