// =====================================================================
//  Door interaction: walk to a door (player mode), press E to enter the room,
//  E / Esc inside leaves and puts the player 1.2 m outside the door.
//    buildDoorInteraction(ctx)  -> ctx.doorInteraction = { nearest(), enterDoor(id), canEnterDoor(door, actor), addAccessGuard(fn), busy }
//  Needs ctx.plan.doors, ctx.player, ctx.interior (module order: after both).
//  NOTE: kind 'open' doors go through the same interior.enter flow; the room
//  manager currently rejects them (placeholder until open interiors exist).
// =====================================================================
import { t } from '../core/i18n.js';
import { getEvents } from '../core/events.js';
const lab = (p, k) => { const s = t(p + k); return s === p + k ? k : s; };
const CELL = 40, RANGE = 2.5, OUT = 1.2, HZ = 10;
const FACE = { north: [0, -1], south: [0, 1], east: [1, 0], west: [-1, 0] };

export function buildDoorInteraction(ctx) {
  const events = getEvents(ctx);
  const guards = new Set();
  const addAccessGuard = (fn) => {
    if (typeof fn !== 'function') return () => false;
    guards.add(fn);
    return () => guards.delete(fn);
  };
  function canEnterDoor(door, actor = ctx.player) {
    if (!door) return false;
    if (typeof ctx.canEnterDoor === 'function') {
      try { if (!ctx.canEnterDoor(door, actor)) return false; } catch (e) { console.error(e); return false; }
    }
    for (const fn of [...guards]) {
      try { if (fn(door, actor, ctx) === false) return false; } catch (e) { console.error(e); return false; }
    }
    return true;
  }

  const doors = (ctx.plan?.doors || []).filter(d => d.kind === 'room' || d.kind === 'open');
  const byId = new Map(doors.map(d => [d.id, d]));
  const grid = new Map();
  const key = (cx, cz) => cx * 100003 + cz;
  for (const d of doors) {
    const k = key(Math.floor(d.x / CELL), Math.floor(d.z / CELL));
    (grid.get(k) || grid.set(k, []).get(k)).push(d);
  }

  function nearestTo(x, z) {
    const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
    let best = null, bd = RANGE * RANGE;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const list = grid.get(key(cx + i, cz + j)); if (!list) continue;
      for (const d of list) {
        const dx = x - d.x, dz = z - d.z, f = FACE[d.facing] || FACE.south;
        if (dx * f[0] + dz * f[1] < -0.3) continue; // only the outside approach
        if (ctx.hollow?.ownsDoor(d)) continue; // hollow building: the door is an open doorway, no prompt
        if (d.kind === 'open' && ctx.openInterior?.supports && !ctx.openInterior.supports(d)) continue; // no interior: no prompt
        const q = dx * dx + dz * dz;
        if (q < bd) { bd = q; best = d; }
      }
    }
    return best;
  }

  // ---- prompt (DOM in #ui-root, glass style) ----
  const el = document.createElement('div');
  Object.assign(el.style, {
    position: 'fixed', left: '50%', bottom: '14%', transform: 'translateX(-50%)', padding: '8px 18px',
    background: 'var(--mt-glass, rgba(18,24,34,.56))', color: 'var(--mt-text, #eef3f8)',
    border: '1px solid var(--mt-line, rgba(255,255,255,.14))', borderRadius: '10px',
    backdropFilter: 'blur(14px) saturate(1.4)', webkitBackdropFilter: 'blur(14px) saturate(1.4)',
    font: '14px/1.4 var(--mt-font, system-ui, sans-serif)', display: 'none', pointerEvents: 'none', zIndex: '6',
  });
  (document.getElementById('ui-root') || document.body).append(el);

  const label = (d) => d.kind === 'room'
    ? t('door.enterRoom', { tier: lab('tier.', d.tier), type: lab('type.', d.type) }) : t('door.enter');

  let cur = null, acc = 0, busy = false, active = null; // active = door we are inside of

  // 'open' doors (A class: schools, malls, stations, hospitals) use ctx.openInterior;
  // 'room' doors (B/C class) use ctx.interior. Both report isInside.
  const mgr = (d) => (d.kind === 'open' ? ctx.openInterior : ctx.interior);
  const inside = () => !!(ctx.interior?.isInside || ctx.openInterior?.isInside);

  async function enterDoor(id) {
    const d = typeof id === 'object' ? id : byId.get(id);
    const I = d && mgr(d), P = ctx.player;
    if (!d || !I || busy || inside()) return false;
    if (!canEnterDoor(d, P)) {
      events.emit('door:denied', { door: d, actor: P });
      return false;
    }
    busy = true; el.style.display = 'none';
    const wasOn = P?.enabled;
    if (wasOn) P.setEnabled(false);
    let ok = false;
    events.emit('door:beforeEnter', { door: d, actor: P });
    try { ok = await I.enter(d.kind === 'open' ? d : d.id); } finally { busy = false; }
    if (ok) {
      active = { door: d, restore: wasOn };
      events.emit('door:enter', { door: d, actor: P });
    }
    else if (wasOn) P.setEnabled(true);
    return ok;
  }

  // Detect leaving (manager's own E/Esc or interior.exit()) and teleport back out.
  function afterExit() {
    const { door: d, restore } = active; active = null;
    const f = FACE[d.facing] || FACE.south;
    ctx.interiorOnly = false; ctx.groundOverride = null; // never leave interior-only collision state behind
    ctx.player.teleport(d.x + f[0] * OUT, d.z + f[1] * OUT, undefined, f); // finds a clear, open spot on the facing side
    if (restore) ctx.player.setEnabled(true);
    events.emit('door:exit', { door: d, actor: ctx.player });
  }

  // Door whose prompt is shown (or would be) at x,z right now. Fresh, not the 10 Hz cache.
  // Never while driving (the player stays enabled while the car is driven).
  function reachAt(x, z) {
    if (!ctx.player?.enabled || busy || inside() || ctx.driving?.isDriving || ctx.busRide?.ownsE) return null;
    return nearestTo(x, z);
  }

  function update(dt) {
    const P = ctx.player;
    if (!P) return;
    if (active && !inside() && !busy) { afterExit(); return; }
    if (inside() || busy || !P.enabled || ctx.driving?.isDriving || ctx.busRide?.ownsE) { if (cur) { cur = null; el.style.display = 'none'; } return; }
    acc += dt; if (acc < 1 / HZ) return; acc = 0;
    const d = nearestTo(P.position.x, P.position.z);
    if (d !== cur) {
      cur = d;
      if (d) { el.textContent = label(d); el.style.display = 'block'; } else el.style.display = 'none';
    }
  }

  addEventListener('keydown', (e) => {
    if (e.code !== 'KeyE' || e.repeat) return;
    const t = e.target; if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
    const P = ctx.player;
    const d = P ? reachAt(P.position.x, P.position.z) : null; // same fresh answer driving.js used
    if (d) enterDoor(d);
  });

  ctx.onUpdate?.(update);
  // drop the pending 'walk back out' teleport (used when something else teleports the player out of the interior); returns restore flag
  const cancel = () => { const r = active ? active.restore : false; active = null; return r; };
  const api = { cancel, nearest: () => cur || (ctx.player ? nearestTo(ctx.player.position.x, ctx.player.position.z) : null), reachAt, enterDoor,
    canEnterDoor, addAccessGuard, get busy() { return busy; } };
  ctx.doorInteraction = api;
  return api;
}
