// Global story state: plain JSON, saveable.
//   ctx.story = { flags, set, get, serialize, load, onFlag }
//   onFlag(key, fn(value, prev, key)) -> unsubscribe. Fires on every set() whose value is new.
//   Only JSON-safe values are stored (undefined/functions are dropped to null).
export function createStory(ctx) {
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
  if (ctx) ctx.story = story;
  return story;
}
