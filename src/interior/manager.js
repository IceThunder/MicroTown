// =====================================================================
//  Interior manager (INTERIORS.md section 3, B/C class rooms).
//    const interior = createInteriorManager(ctx);   // also sets ctx.interior
//    interior.enter(doorId) / exit() / isInside / current (door) / render(dt) / update(dt)
//  Integration (supervisor): in the main loop call
//      if (ctx.interior.render(dt)) { /* handled: skip city render */ } else { ...city render... }
//  update() is registered through ctx.onUpdate automatically. Keys while inside:
//  WASD move, drag = look, Tab = dollhouse view, E near the door / Esc = leave.
//  Room shells are cached (LRU, 4) by layoutId; only ONE room is attached to the room scene.
//  Per-door variation (tint + small decor group, seeded from door.id) is built on enter and disposed on exit.
// =====================================================================
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { t as tr } from '../core/i18n.js';
import { resolveRoom } from './rooms/index.js';
import { decorate } from './rooms/variation.js';

const FADE_MS = 300;
const EYE = 1.6, RADIUS = 0.28, SPEED = 2.2;

export function createInteriorManager(ctx) {
  const { renderer } = ctx;
  const doorById = new Map();
  const getDoor = (id) => {
    if (!doorById.size && ctx.plan?.doors) for (const d of ctx.plan.doors) doorById.set(d.id, d);
    return doorById.get(id);
  };

  // ---- separate scene / camera ----
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, 0.05, 300);
  let composer = null, bloom = null;
  const ensureComposer = () => {
    if (composer) return;
    composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));
    bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth / 2, innerHeight / 2), 0.35, 0.5, 0.86);
    composer.addPass(bloom);
    composer.addPass(new OutputPass());
  };

  // ---- DOM: fade overlay + hint ----
  const fade = document.createElement('div');
  Object.assign(fade.style, { position: 'fixed', inset: '0', background: '#000', opacity: '0', pointerEvents: 'none',
    transition: `opacity ${FADE_MS}ms linear`, zIndex: '50' });
  const hint = document.createElement('div');
  Object.assign(hint.style, { position: 'fixed', left: '50%', bottom: '8%', transform: 'translateX(-50%)', padding: '6px 14px',
    background: 'rgba(0,0,0,.55)', color: '#fff', font: '14px system-ui,sans-serif', borderRadius: '6px', display: 'none',
    zIndex: '40', pointerEvents: 'none' });
  document.body.append(fade, hint);
  const fadeTo = (v) => new Promise(res => { fade.style.opacity = String(v); fade.style.pointerEvents = v ? 'all' : 'none'; setTimeout(res, FADE_MS + 20); });

  // ---- template cache (LRU) ----
  const cache = new Map();
  const getTemplate = (layoutId, tier, doorObj) => {
    let t = cache.get(layoutId);
    if (t) { cache.delete(layoutId); cache.set(layoutId, t); return t; }
    t = resolveRoom(layoutId, tier).build(layoutId, doorObj);
    cache.set(layoutId, t);
    while (cache.size > 4) {
      const [k, old] = cache.entries().next().value;
      if (old === room) break;
      cache.delete(k); old.dispose();
    }
    return t;
  };

  // ---- state ----
  let room = null, door = null, busy = false, inside = false, decor = null;
  let saved = null;
  const st = { x: 0, z: 0, yaw: 0, pitch: 0, doll: false, keys: new Set(), drag: false };
  let elapsed = 0;

  function applyCamera() {
    if (!room) return;
    if (st.doll) {
      const d = room.dollhouse;
      camera.position.set(d.x, d.size * 0.85, d.z + d.size * 0.5);
      camera.lookAt(d.x, 0, d.z);
    } else {
      camera.position.set(st.x, EYE, st.z);
      camera.rotation.set(st.pitch, st.yaw, 0, 'YXZ');
    }
  }
  function setDoll(on) { st.doll = on; if (room) room.ceiling.visible = !on; applyCamera(); }

  function move(dt) {
    if (st.doll || !room) return;
    const k = st.keys;
    const f = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0);
    const s = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0);
    if (!f && !s) return;
    const sp = SPEED * (k.has('ShiftLeft') ? 1.8 : 1) * dt;
    const fx = -Math.sin(st.yaw), fz = -Math.cos(st.yaw);
    let dx = (fx * f + -fz * s) * sp, dz = (fz * f + fx * s) * sp;
    // axis-separated circle-vs-AABB collision
    const hit = (x, z) => {
      for (const c of room.colliders) {
        const px = Math.max(c.minX, Math.min(x, c.maxX)), pz = Math.max(c.minZ, Math.min(z, c.maxZ));
        if ((x - px) ** 2 + (z - pz) ** 2 < RADIUS * RADIUS) return true;
      }
      const b = room.bounds; return x < b.minX || x > b.maxX || z < b.minZ || z > b.maxZ;
    };
    if (!hit(st.x + dx, st.z)) st.x += dx;
    if (!hit(st.x, st.z + dz)) st.z += dz;
  }

  function nearExit() {
    if (!room || st.doll) return false;
    const e = room.exit; return Math.hypot(st.x - e.x, st.z - e.z) < e.r;
  }

  // ---- input ----
  const onKey = (e) => {
    if (!inside) return;
    if (e.type === 'keyup') { st.keys.delete(e.code); return; }
    st.keys.add(e.code);
    if (e.code === 'Escape') { e.preventDefault(); if (performance.now() - (window.__plUnlockT || -1e9) > 150) exit(); }
    else if (e.code === 'KeyE' && nearExit()) exit();
    else if (e.code === 'Tab') { e.preventDefault(); setDoll(!st.doll); }
  };
  const el = renderer.domElement;
  const onDown = () => { if (inside) st.drag = true; };
  const onUp = () => { st.drag = false; };
  const onMove = (e) => {
    if (!inside || !st.drag || st.doll) return;
    st.yaw -= e.movementX * 0.003;
    st.pitch = Math.max(-1.3, Math.min(1.3, st.pitch - e.movementY * 0.003));
  };
  addEventListener('keydown', onKey); addEventListener('keyup', onKey);
  el.addEventListener('pointerdown', onDown); addEventListener('pointerup', onUp); addEventListener('pointermove', onMove);
  addEventListener('resize', () => {
    camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
    if (composer) { composer.setSize(innerWidth, innerHeight); bloom.resolution.set(innerWidth / 2, innerHeight / 2); }
  });

  // ---- city layers ----
  function hideCity() {
    saved = { layers: [], controls: ctx.controls?.enabled, bg: null };
    for (const [name, obj] of ctx.layers || []) { saved.layers.push([obj, obj.visible]); obj.visible = false; }
    if (ctx.controls) ctx.controls.enabled = false;
  }
  function showCity() {
    if (!saved) return;
    for (const [obj, v] of saved.layers) obj.visible = v;
    if (ctx.controls) ctx.controls.enabled = saved.controls ?? true;
    saved = null;
  }
  const nightOf = () => THREE.MathUtils.clamp(ctx.nightFactor ?? 0, 0, 1);
  function skyFor(r) { return new THREE.Color().lerpColors(r.bgDay, r.bgNight, nightOf()); }

  function detachRoom() {
    if (!room) return;
    if (decor) { decor.dispose(); decor = null; }               // per-door group + palette tint
    scene.remove(room.root); room.ceiling.visible = true;   // template stays cached, scene holds nothing
    room = null; scene.background = null;
  }

  // ---- public API ----
  async function enter(doorId) {
    const d = typeof doorId === 'object' ? doorId : getDoor(doorId);
    if (busy || inside || !d || d.kind !== 'room') return false;
    busy = true;
    try {
      await fadeTo(1);
      hideCity();
      const layoutId = d.layoutId || (d.type ? `${d.type}_${d.tier || 'mid'}_a` : undefined);
      const tpl = getTemplate(layoutId, d.tier, d);
      detachRoom();
      room = tpl; door = d;
      decor = decorate(tpl, d);
      tpl.applyDoor?.(d); // modular kit: per-door furniture variant (no-op for old templates)
      scene.add(room.root);
      st.x = room.spawn.x; st.z = room.spawn.z; st.yaw = room.spawn.yaw; st.pitch = 0; st.doll = false; st.keys.clear();
      room.ceiling.visible = true;
      room.setNight(nightOf()); scene.background = skyFor(room);
      ensureComposer();
      inside = true; ctx.insideRoom = true;
      camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
      applyCamera();
      await new Promise(r => requestAnimationFrame(() => r()));
      await fadeTo(0);
    } finally { busy = false; }
    return true;
  }
  async function exit() {
    if (busy || !inside) return false;
    busy = true;
    try {
      await fadeTo(1);
      inside = false; ctx.insideRoom = false; hint.style.display = 'none';
      detachRoom(); door = null;
      showCity();
      await new Promise(r => requestAnimationFrame(() => r()));
      await fadeTo(0);
    } finally { busy = false; }
    return true;
  }

  function update(dt, t) {
    if (!inside || !room) return;
    elapsed += dt;
    move(dt);
    room.setNight(nightOf()); scene.background = skyFor(room);
    room.update(dt, elapsed);
    applyCamera();
    const n = nearExit();
    hint.textContent = n ? tr('exitHint') : tr('walkHint');
    hint.style.display = busy ? 'none' : 'block';
  }
  /** Render the room if inside. Returns true when it handled the frame. */
  function render(dt = 0.016) {
    if (!inside || !room) return false;
    if (ctx.postfx?.enabled === false) renderer.render(scene, camera); else composer.render(dt);
    return true;
  }

  const manager = {
    enter, exit, update, render, scene, camera,
    get isInside() { return inside; },
    get current() { return door; },
    get room() { return room; },
    get cacheSize() { return cache.size; },
    get decor() { return decor; },
    setDollhouse: setDoll,
    dispose() { detachRoom(); for (const t of cache.values()) t.dispose(); cache.clear(); fade.remove(); hint.remove(); },
  };
  ctx.interior = manager;
  ctx.onUpdate?.((dt, t) => update(dt, t));
  return manager;
}
