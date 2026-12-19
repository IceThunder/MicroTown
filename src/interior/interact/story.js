// OPTIONAL EVENT-HOOK PLUGIN EXAMPLE (disabled by default on `main`; never imported by default pipeline).
// Forks/mods can call `attachStoryExample(ctx)` to mount saveable story state and react to `ctx.events`.
//   const { story, detach } = attachStoryExample(ctx);
//   story = { flags, set, get, serialize, load, onFlag }
//   onFlag(key, fn(value, prev, key)) -> unsubscribe. Fires on every set() whose value is new.
//   Only JSON-safe values are stored (undefined/functions are dropped to null).
import { getEvents } from '../../core/events.js';

export function createStory(ctx, { mount = false } = {}) {
  const state = { flags: {} };
  const hooks = new Map(); // key -> Set<fn>
  const clean = (v) => { try { const s = JSON.stringify(v); return s === undefined ? null : JSON.parse(s); } catch { return null; } };
  const story = {
    get flags() { return state.flags; },
    set(k, v = true) {
      v = clean(v);
      const prev = state.flags[k]; state.flags[k] = v;
      if (prev !== v) for (const fn of [...(hooks.get(k) || [])]) { try { fn(v, prev, k); } catch (e) { console.error(e); } }
      return v;
    },
    get(k) { return state.flags[k]; },
    onFlag(k, fn) {
      if (!hooks.has(k)) hooks.set(k, new Set());
      hooks.get(k).add(fn);
      return () => hooks.get(k)?.delete(fn);
    },
    serialize() { return JSON.stringify(state); },
    load(obj) {
      const o = typeof obj === 'string' ? JSON.parse(obj) : obj;
      state.flags = { ...(o?.flags || {}) };
    },
  };
  if (mount && ctx) ctx.story = story;
  return story;
}

export function attachStoryExample(ctx) {
  const story = createStory(ctx, { mount: true });
  const events = getEvents(ctx);
  const unsubs = [
    events.on('door:enter', (p) => {
      story.set('doors_entered', (story.get('doors_entered') || 0) + 1);
      story.set('last_door', p?.door?.id ?? null);
      story.set('last_door_event', 'enter');
    }),
    events.on('door:exit', (p) => {
      story.set('last_door', p?.door?.id ?? null);
      story.set('last_door_event', 'exit');
    }),
    events.on('door:denied', (p) => {
      story.set('doors_denied', (story.get('doors_denied') || 0) + 1);
      story.set('last_denied_door', p?.door?.id ?? null);
    }),
    events.on('interact:use', (p) => {
      story.set('last_interaction', {
        id: p?.id ?? null,
        kind: p?.kind ?? null,
        doorId: p?.door?.id ?? null,
        layoutId: p?.layoutId ?? null,
      });
    }),
  ];
  return {
    story,
    detach() {
      for (const unsub of unsubs.splice(0)) unsub();
      if (ctx && ctx.story === story) delete ctx.story;
    },
  };
}
