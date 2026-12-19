// Pure Node unit test for ctx.events, doorInteraction access policy hooks,
// interactables/station_ui decoupling from story.js, and attachStoryExample.
//   node scripts/eventsHookCheck.mjs
import assert from 'node:assert/strict';

// Minimal DOM & window stubs before importing DOM-touching modules
function makeEl() {
  return {
    style: {},
    textContent: '',
    innerHTML: '',
    offsetWidth: 0,
    append() {},
    remove() {},
  };
}
const uiRoot = makeEl();
globalThis.document = {
  createElement: () => makeEl(),
  getElementById: (id) => (id === 'ui-root' ? uiRoot : null),
  body: makeEl(),
};
globalThis.addEventListener = () => {};

const { createEvents, getEvents } = await import('../src/core/events.js');
const { buildDoorInteraction } = await import('../src/interaction/doorInteraction.js');
const { createInteractables } = await import('../src/interior/interact/interactables.js');
const { createStationUI } = await import('../src/interior/open/station_ui.js');
const { createStory, attachStoryExample } = await import('../src/interior/interact/story.js');

// ---- 1. createEvents / getEvents ----
{
  const standalone = createEvents();
  let sum = 0;
  const unsub = standalone.on('ping', (v) => { sum += v; });
  assert.equal(standalone.emit('ping', 3), 1);
  assert.equal(sum, 3);
  unsub();
  assert.equal(standalone.emit('ping', 5), 0);
  assert.equal(sum, 3);

  const ctx = {};
  const ev = getEvents(ctx);
  assert.equal(ctx.events, ev);
  assert.equal(getEvents(ctx), ev);

  let onceCount = 0;
  ev.once('boot', (p) => { onceCount += p; });
  assert.equal(ev.emit('boot', 2), 1);
  assert.equal(ev.emit('boot', 2), 0);
  assert.equal(onceCount, 2);

  const fnOffOnce = () => { onceCount += 99; };
  ev.once('boot', fnOffOnce);
  ev.off('boot', fnOffOnce);
  assert.equal(ev.emit('boot', 1), 0);
  assert.equal(onceCount, 2);

  let a = 0, b = 0;
  const fnA = (v) => { a += v; };
  ev.on('multi', fnA);
  ev.on('multi', (v) => { b += v; });
  assert.equal(ev.emit('multi', 4), 2);
  assert.equal(a, 4);
  assert.equal(b, 4);
  ev.off('multi', fnA);
  assert.equal(ev.emit('multi', 4), 1);
  assert.equal(a, 4);
  assert.equal(b, 8);

  // Error isolation: throwing listener must not stop subsequent listeners
  const origErr = console.error;
  const logged = [];
  console.error = (...args) => logged.push(args);
  let afterThrow = false;
  try {
    ev.on('boom', () => { throw new Error('bad listener'); });
    ev.on('boom', () => { afterThrow = true; });
    const called = ev.emit('boom', {});
    assert.equal(called, 2);
    assert.equal(afterThrow, true);
    assert.equal(logged.length, 1);
  } finally {
    console.error = origErr;
  }

  ev.clear('multi');
  assert.equal(ev.emit('multi', 1), 0);
  ev.clear();
  assert.equal(ev.emit('boom', {}), 0);
}

// ---- 2. doorInteraction access policy + lifecycle events ----
{
  const door1 = { id: 'd1', kind: 'room', x: 0, z: 0, facing: 'south', tier: 'low', type: 'house' };
  const door2 = { id: 'd2', kind: 'room', x: 20, z: 0, facing: 'north', tier: 'low', type: 'house' };
  let updateFn = null;
  let insideFlag = false;
  const ctx = {
    plan: { doors: [door1, door2] },
    player: {
      enabled: true,
      position: { x: 0, z: 1 },
      setEnabled(v) { this.enabled = v; },
      teleport() {},
    },
    interior: {
      get isInside() { return insideFlag; },
      async enter() { insideFlag = true; return true; },
    },
    onUpdate(fn) { updateFn = fn; },
  };

  const di = buildDoorInteraction(ctx);
  assert.equal(typeof di.canEnterDoor, 'function');
  assert.equal(typeof di.addAccessGuard, 'function');
  assert.equal(ctx.doorInteraction, di);
  assert.ok(ctx.events);

  assert.equal(di.canEnterDoor(null), false);
  assert.equal(di.canEnterDoor(door1), true);

  const trace = [];
  ctx.events.on('door:denied', (p) => trace.push(['denied', p.door.id, p.actor === ctx.player]));
  ctx.events.on('door:beforeEnter', (p) => trace.push(['beforeEnter', p.door.id]));
  ctx.events.on('door:enter', (p) => trace.push(['enter', p.door.id]));
  ctx.events.on('door:exit', (p) => trace.push(['exit', p.door.id]));

  // Guard blocks door1 only
  const removeGuard = di.addAccessGuard((door) => door.id !== 'd1');
  assert.equal(di.canEnterDoor(door1), false);
  assert.equal(di.canEnterDoor(door2), true);

  const blockedOk = await di.enterDoor('d1');
  assert.equal(blockedOk, false);
  assert.equal(insideFlag, false);
  assert.deepEqual(trace, [['denied', 'd1', true]]);

  // Remove guard -> allow door1
  removeGuard();
  assert.equal(di.canEnterDoor(door1), true);

  const enteredOk = await di.enterDoor('d1');
  assert.equal(enteredOk, true);
  assert.equal(insideFlag, true);
  assert.deepEqual(trace, [
    ['denied', 'd1', true],
    ['beforeEnter', 'd1'],
    ['enter', 'd1'],
  ]);

  // Simulate exit and update tick -> afterExit() -> door:exit
  insideFlag = false;
  updateFn(0.016);
  assert.deepEqual(trace, [
    ['denied', 'd1', true],
    ['beforeEnter', 'd1'],
    ['enter', 'd1'],
    ['exit', 'd1'],
  ]);
  assert.equal(ctx.player.enabled, true);

  // Also test ctx.canEnterDoor hook
  ctx.canEnterDoor = (door) => door.id !== 'd2';
  assert.equal(di.canEnterDoor(door2), false);
  assert.equal(await di.enterDoor('d2'), false);
}

// ---- 3. createInteractables & createStationUI leave ctx.story undefined by default ----
{
  const currentDoor = { id: 'room_door_1', kind: 'room' };
  const ctx = {
    time: 14,
    setTime(t) { this.time = t; },
    interior: {
      isInside: true,
      current: currentDoor,
      room: { layoutId: 'studio_a' },
    },
    openInterior: { isInside: false },
  };

  const it = createInteractables(ctx, {});
  assert.equal(ctx.story, undefined, 'createInteractables must leave ctx.story undefined by default');
  assert.ok(ctx.events, 'createInteractables must initialize ctx.events');

  const used = [];
  ctx.events.on('interact:use', (p) => used.push(p));

  const tvItem = { id: 'tv_main', kind: 'tv', flag: 'tv_on', label: 'TV' };
  it.use(tvItem);
  assert.equal(ctx.story, undefined, 'using interactables must not create ctx.story');
  assert.equal(it.state.get('tv_on'), true);
  assert.equal(it.story.get('tv_on'), true);
  assert.equal(used.length, 1);
  assert.deepEqual(used[0], {
    id: 'tv_main',
    kind: 'tv',
    item: tvItem,
    door: currentDoor,
    layoutId: 'studio_a',
  });

  // Toggle TV off
  it.use(tvItem);
  assert.equal(it.state.get('tv_on'), false);
  assert.equal(used.length, 2);

  // station_ui also leaves ctx.story undefined and stores session flags
  const stUI = createStationUI(ctx);
  assert.equal(ctx.story, undefined, 'createStationUI must leave ctx.story undefined by default');
  const ticketItem = { kind: 'ticket', label: 'Ticket', level: 0, x: 0, z: 0, radius: 2 };
  stUI.update({ items: [ticketItem], S: 1, meta: { station: { id: 's1' } } }, 0, 0, 0, 0.2);
  assert.equal(stUI.use(), true);
  assert.equal(ctx.story, undefined);
  assert.equal(stUI.state.get('ticket_bought'), true);
  assert.equal(stUI.story.get('ticket_bought'), true);
}

// ---- 4. story.js optional plugin example ----
{
  const ctxStandalone = {};
  const s0 = createStory(ctxStandalone);
  assert.equal(ctxStandalone.story, undefined, 'createStory() without mount=true must not set ctx.story');
  s0.set('k', 1);
  assert.equal(s0.get('k'), 1);

  const doorA = { id: 'dA', kind: 'room', x: 0, z: 0, facing: 'south', tier: 'low', type: 'house' };
  let insideFlag = false;
  let updateFn = null;
  const ctx = {
    time: 10,
    setTime(t) { this.time = t; },
    plan: { doors: [doorA] },
    player: {
      enabled: true,
      position: { x: 0, z: 1 },
      setEnabled(v) { this.enabled = v; },
      teleport() {},
    },
    interior: {
      get isInside() { return insideFlag; },
      current: doorA,
      room: { layoutId: 'apt_1' },
      async enter() { insideFlag = true; return true; },
    },
    onUpdate(fn) { updateFn = fn; },
  };

  const di = buildDoorInteraction(ctx);
  const it = createInteractables(ctx, {});
  assert.equal(ctx.story, undefined);

  const { story, detach } = attachStoryExample(ctx);
  assert.equal(ctx.story, story);

  assert.equal(await di.enterDoor('dA'), true);
  assert.equal(story.get('doors_entered'), 1);
  assert.equal(story.get('last_door'), 'dA');
  assert.equal(story.get('last_door_event'), 'enter');

  it.use({ id: 'fridge_1', kind: 'fridge', label: 'Fridge' });
  assert.equal(story.get('fridge_1_opened'), true, 'interactables state.set syncs to mounted ctx.story');
  assert.deepEqual(story.get('last_interaction'), {
    id: 'fridge_1',
    kind: 'fridge',
    doorId: 'dA',
    layoutId: 'apt_1',
  });

  insideFlag = false;
  updateFn(0.016);
  assert.equal(story.get('last_door_event'), 'exit');

  // Detach cleanly removes hooks and ctx.story
  detach();
  assert.equal(ctx.story, undefined);

  assert.equal(await di.enterDoor('dA'), true);
  it.use({ id: 'win_1', kind: 'window', label: 'Window' });
  assert.equal(story.get('doors_entered'), 1, 'detached story must no longer receive door:enter');
  assert.equal(story.get('last_interaction').id, 'fridge_1', 'detached story must no longer receive interact:use');
  assert.equal(it.state.get('looked_out'), true, 'local session flags still work after detach');
}

console.log('eventsHookCheck OK');
