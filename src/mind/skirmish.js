import { equip } from './loadout.js';
import { buildDomain } from './arena.js';
import { createWorldQuery } from '../player/collision.js';
import { createLOD } from '../core/lod.js';
import { createCombat } from './combat.js';

export function createSkirmish(ctx, root) {
  const { THREE: T, player } = ctx;
  const world = createWorldQuery(ctx);
  const origin = player.position.clone();
  if (!player.enabled) origin.y = world.groundY(origin.x, origin.z, origin.y);
  origin.y += 1.6;
  const group = new T.Group(), camera = new T.PerspectiveCamera(70, innerWidth / innerHeight, .025, ctx.camera.far);
  group.name = 'mind';
  group.add(camera);
  camera.position.copy(origin);
  camera.rotation.set(0, player.getYaw(), 0, 'YXZ');
  const arena = buildDomain(T, group, origin);
  const combat = createCombat(T, group, world, camera), state = combat.state;
  if (!combat.available) { disposeGroup(); return null; }
  const lod = createLOD(camera);
  lod.scale = ctx.lod.scale;
  const visible = new Map();
  for (const item of ctx.lod.items) {
    lod.items.push(item);
    visible.set(item.obj, item.obj.visible);
  }
  for (const key of ['player','doorIcons','traffic','parkedVehicles','driving','busRide','busSign','transitRide']) {
    const layer = ctx.layers.get(key);
    if (layer) { visible.set(layer, layer.visible); layer.visible = false; }
  }
  ctx.scene.add(group);
  const keys = new Set(), pos = camera.position;
  const get = sel => root.querySelector(sel);
  const visor = get('.visor'), bearing = get('.bearing');
  const kit = equip(T,group,camera,world,combat,root);
  let yaw, pitch, time;
  function release() { keys.clear(); kit.release(); }
  function reset() {
    release();
    pos.copy(origin);
    yaw = player.getYaw();
    camera.rotation.set(0, yaw, 0, 'YXZ');
    camera.fov = 70;
    camera.updateProjectionMatrix();
    combat.reset();
    pitch = time = 0;
    state.direction = 0;
    bearing.hidden = true;
    kit.reset();
  }
  function input(e, locked) {
    kit.input(e);
    if (e.type === 'keydown') keys.add(e.code);
    if (e.type === 'keyup') keys.delete(e.code);
    if (e.type === 'mousemove' && (locked || e.buttons)) {
      const speed = kit.aiming ? .0013 : .0023;
      yaw -= e.movementX * speed;
      pitch = T.MathUtils.clamp(pitch - e.movementY * speed, -1.35, 1.35);
      camera.rotation.set(pitch + kit.recoil, yaw, 0);
    }
  }
  function move(x, z) {
    if ((x - origin.x) ** 2 + (z - origin.z) ** 2 > 39.5 ** 2) return;
    const feet = pos.y - 1.6;
    if (world.waterAt(x, z, feet)) return;
    const y = Math.max(world.groundY(x, z, feet), world.supportY(x, z, feet, .6));
    if (Math.abs(y - feet) > .6 || world.hitBox(x, z, .45, y, 1.8, .05) || world.ceilingY(x,z,y) < y + 1.8) return;
    pos.set(x, y + 1.6, z);
  }
  function step(dt, playing) {
    time += dt;
    arena.update(time);
    if (!playing) return;
    yaw += (keys.has('ArrowLeft') - keys.has('ArrowRight')) * dt * 1.8;
    pitch = T.MathUtils.clamp(pitch + (keys.has('ArrowUp') - keys.has('ArrowDown')) * dt, -1.35, 1.35);
    camera.rotation.set(pitch + kit.recoil, yaw, 0);
    const x = keys.has('KeyD') - keys.has('KeyA'), z = keys.has('KeyS') - keys.has('KeyW');
    const sprint = !!(x || z) && !kit.aiming && !kit.firing && (keys.has('ShiftLeft') || keys.has('ShiftRight'));
    const dist = dt * (kit.aiming ? 2.6 : sprint ? 7.8 : 4.6) / (Math.hypot(x,z) || 1);
    if (x || z) {
      const steps = Math.ceil(dist / .3);
      const dx = dist * (x * Math.cos(yaw) + z * Math.sin(yaw)) / steps;
      const dz = dist * (z * Math.cos(yaw) - x * Math.sin(yaw)) / steps;
      for (let i = 0; i < steps; i++) {
        move(pos.x + dx, pos.z);
        move(pos.x, pos.z + dz);
      }
    }
    const fov = T.MathUtils.damp(camera.fov, kit.aiming ? 50 : sprint ? 76 : 70, 21, dt);
    if (Math.abs(camera.fov-fov)>.001) { camera.fov=fov; camera.updateProjectionMatrix(); }
    const life = state.hp;
    kit.step(dt,!!(x || z),sprint);
    const direction = state.bearing == null || Math.abs(state.bearing) < .52 ? 0 : Math.sign(state.bearing);
    if (direction !== state.direction) {
      state.direction = direction;
      bearing.hidden = !direction;
      bearing.textContent = direction > 0 ? '❯' : '❮';
      bearing.style.left = direction > 0 ? '94%' : '4%';
    }
    if (state.hp < life) {
      visor.animate([{boxShadow:'inset 0 0 110px #ff2646'}, {boxShadow:'none'}], 360);
    }
  }
  function render(renderer) {
    const aspect = innerWidth / innerHeight;
    if (camera.aspect !== aspect) { camera.aspect = aspect; camera.updateProjectionMatrix(); }
    lod.tick();
    renderer.render(ctx.scene, camera);
  }
  function dispose() {
    kit.dispose();
    group.removeFromParent();
    for (const [obj, show] of visible) obj.visible = show;
    disposeGroup();
  }
  function disposeGroup() {
    const resources = new Set();
    group.traverse(o => {
      if (o.isInstancedMesh) resources.add(o);
      if (o.geometry) resources.add(o.geometry);
      if (o.material) {
        resources.add(o.material);
        if (o.material.map) resources.add(o.material.map);
      }
    });
    for (const resource of resources) resource.dispose();
  }
  reset();
  return { state, release, reset, input, step, render, dispose };
}
