// Shared event bus (ctx.events) for decoupling optional hooks and mods from core gameplay.
//   const events = getEvents(ctx);
//   const off = events.on('door:enter', (payload) => { ... });
//   events.emit('door:enter', { door, actor }); // -> number of listeners called

export function createEvents() {
  const listeners = new Map(); // type -> Set<fn>

  function on(type, fn) {
    if (typeof fn !== 'function') return () => {};
    let set = listeners.get(type);
    if (!set) { set = new Set(); listeners.set(type, set); }
    set.add(fn);
    return () => off(type, fn);
  }

  function once(type, fn) {
    if (typeof fn !== 'function') return () => {};
    const wrap = (payload) => {
      off(type, wrap);
      fn(payload);
    };
    wrap._orig = fn;
    return on(type, wrap);
  }

  function off(type, fn) {
    const set = listeners.get(type);
    if (!set) return;
    set.delete(fn);
    for (const item of set) {
      if (item._orig === fn) set.delete(item);
    }
    if (set.size === 0) listeners.delete(type);
  }

  function emit(type, payload) {
    const set = listeners.get(type);
    if (!set || set.size === 0) return 0;
    let called = 0;
    for (const fn of [...set]) {
      called++;
      try {
        fn(payload);
      } catch (e) {
        console.error(e);
      }
    }
    return called;
  }

  function clear(type) {
    if (type === undefined) listeners.clear();
    else listeners.delete(type);
  }

  return { on, once, off, emit, clear };
}

export function getEvents(ctx) {
  if (!ctx) return createEvents();
  return ctx.events || (ctx.events = createEvents());
}
