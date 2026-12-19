// Station interactables (open interiors have no room interactables): ticket machine, board (board), alight.
// Session flags (optional ctx.story sync): ticket_bought, boarded, alighted, last_station, next_station.
import { t, nameOf } from '../../core/i18n.js';

export function createStationUI(ctx) {
  const flags = ctx ? (ctx._sessionFlags || (ctx._sessionFlags = {})) : {};
  const state = {
    get: (k) => (ctx?.story ? ctx.story.get(k) : flags[k]),
    set: (k, v = true) => { flags[k] = v; if (ctx?.story) return ctx.story.set(k, v); return v; },
  };
  const css = {
    background: 'var(--mt-glass, rgba(18,24,34,.56))', color: 'var(--mt-text, #eef3f8)',
    border: '1px solid var(--mt-line, rgba(255,255,255,.14))', borderRadius: '10px',
    backdropFilter: 'blur(14px) saturate(1.4)', webkitBackdropFilter: 'blur(14px) saturate(1.4)',
    font: '14px/1.5 var(--mt-font, system-ui, sans-serif)', position: 'fixed', left: '50%', transform: 'translateX(-50%)',
    zIndex: '60', display: 'none', pointerEvents: 'none',
  };
  let prompt, sub, veil;
  const mk = (extra) => { const e = document.createElement('div'); Object.assign(e.style, css, extra); (document.getElementById('ui-root') || document.body).append(e); return e; };
  function ensure() {
    if (prompt) return;
    prompt = mk({ bottom: '18%', padding: '8px 18px' });
    sub = mk({ bottom: '28%', padding: '6px 16px' });
    veil = mk({ top: '0', bottom: '0', left: '0', transform: 'none', width: '100%', border: 'none', borderRadius: '0', background: '#000',
      backdropFilter: 'none', webkitBackdropFilter: 'none', opacity: '0', display: 'block', zIndex: '70', visibility: 'hidden' });
  }
  const wait = (ms) => new Promise(r => setTimeout(r, ms));
  async function fadeTo(v, sec) {
    veil.style.visibility = 'visible'; veil.style.transition = `opacity ${sec}s linear`;
    void veil.offsetWidth; veil.style.opacity = String(v); await wait(sec * 1000 + 30);
    if (!v) veil.style.visibility = 'hidden';
  }
  let subTimer = 0;
  function say(text) {
    ensure(); sub.textContent = [].concat(text).join('\n'); sub.style.whiteSpace = 'pre-line'; sub.style.display = 'block';
    clearTimeout(subTimer); subTimer = setTimeout(() => { sub.style.display = 'none'; }, 3500);
  }

  let cur = null, entry = null, busy = false, acc = 0;
  const nextOf = (meta, mode) => {
    const T = meta.transit, st = meta.station;
    const line = (T?.lines || []).find(l => (st.lineIds || []).includes(l.id) && (mode === 'interchange' || l.mode === mode)) || (T?.lines || []).find(l => (st.lineIds || []).includes(l.id));
    if (!line || !line.stationIds?.length) return null;
    const i = line.stationIds.indexOf(st.id);
    const nid = line.stationIds[(i + 1) % line.stationIds.length];
    return { line, station: (T.stations || []).find(s => s.id === nid) || null };
  };

  const ACTIONS = {
    ticket() {
      state.set('ticket_bought', true);
      say(t('st.ticketBought'));
    },
    async board(it) {
      const meta = entry.meta, nx = nextOf(meta, it.mode);
      busy = true; prompt.style.display = 'none';
      try {
        state.set('boarded', true); state.set('last_station', meta.station.id); state.set('alighted', false);
        state.set('next_station', nx?.station?.id ?? null);
        const hint = state.get('ticket_bought') ? '' : t('st.noTicket');
        await fadeTo(1, 0.8);
        say([t('st.departing', { line: nameOf(nx?.line) }), t('st.nextStop', { name: nameOf(nx?.station) || t('st.terminus') }) + hint]);
        await wait(1400); await fadeTo(0, 0.8);
      } finally { busy = false; }
    },
    alight() {
      state.set('alighted', true); state.set('boarded', false);
      say(t('st.arrived', { name: nameOf(entry.meta.station) }));
    },
  };

  function pick(lx, lz, fy) {
    let best = null, bd = 1e9;
    for (const it of entry.items) {
      if (Math.abs(fy - it.level * entry.S) > 1.6) continue;
      const d = Math.hypot(lx - it.x, lz - it.z);
      if (d < it.radius && d < bd) { bd = d; best = it; }
    }
    return best;
  }

  function update(e, lx, lz, fy, dt) {
    if (!e.items?.length) { if (cur) reset(); return; }
    ensure(); entry = e;
    acc += dt; if (acc < 0.1) return; acc = 0;
    const n = busy ? null : pick(lx, lz, fy);
    if (n !== cur) { cur = n; if (n) { prompt.textContent = 'E: ' + n.label; prompt.style.display = 'block'; } else prompt.style.display = 'none'; }
  }
  function reset() { cur = null; if (prompt) { prompt.style.display = 'none'; sub.style.display = 'none'; veil.style.visibility = 'hidden'; veil.style.opacity = '0'; } busy = false; }
  function use(it = cur) { if (!it || busy || !entry) return false; ACTIONS[it.kind]?.(it); return true; }

  addEventListener('keydown', (e) => {
    if (e.code !== 'KeyE' || e.repeat || !cur || !entry || !ctx.openInterior?.isInside) return;
    e.stopImmediatePropagation(); e.preventDefault(); use(cur);
  }, true);

  return { update, reset, use, nearest: () => cur, get busy() { return busy; }, state, get story() { return ctx?.story || state; } };
}
