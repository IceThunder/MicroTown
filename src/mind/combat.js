import { mulberry32 } from '../core/rng.js';
import { createHorde } from './zombies.js';

const CAP = 24;
const opening = [0, -.28, .31, -.54, .58];
const ranges = [14, 18, 12, 21, 16, 10];

export function createCombat(T, group, world, camera) {
  const models = createHorde(T, group, CAP);
  const enemies = Array.from({ length: CAP }, () => ({
    active: false, pos: new T.Vector3(), yaw: 0, phase: 0, attack: 0, hit: 0, runner: false, dead: 0,
  }));
  const state = { hp: 100, kills: 0, wave: 1, bearing: null, nearest: Infinity, result: null, phase: 'build', elapsed: 0 };
  const ray = new T.Ray(), head = new T.Sphere(), body = new T.Box3();
  const contact = new T.Vector3(), aim = new T.Vector3(), delta = new T.Vector3();
  const forward = new T.Vector3(), feet = new T.Vector3();
  const trail = Array.from({ length: 256 }, () => new T.Vector3());
  const view = new T.Frustum(), vp = new T.Matrix4(), bounds = new T.Sphere();
  let rng, fx, cursor, latest, scout, pressure, delay, phaseTime, invulnerability, available, blockedSince;

  function obstruction(p, dir, limit) {
    return world.rayBoxes(p.x, p.y, p.z, dir.x, dir.y, dir.z, limit);
  }
  function clear(a, b) {
    delta.subVectors(b, a);
    const length = delta.length();
    return length < .001 || obstruction(a, delta.normalize(), length) >= length;
  }
  function floor(x, z, y) {
    if (world.waterAt(x, z, y)) return NaN;
    const h = Math.max(world.groundY(x, z, y), world.supportY(x, z, y, .5));
    if (Math.abs(h - y) > .5 || world.hitBox(x, z, .3, h, 1.78, .04) ||
        world.ceilingY(x, z, h) < h + 1.78) return NaN;
    return h;
  }
  function inView(p) {
    bounds.center.copy(p).y += .95;
    bounds.radius = 1.35;
    return view.intersectsSphere(bounds);
  }
  function track(cam) {
    cam.getWorldDirection(forward);
    view.setFromProjectionMatrix(vp.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    feet.copy(cam.position).y -= 1.6;
    if (latest < 0 || trail[latest % trail.length].distanceToSquared(feet) > .36)
      trail[++latest % trail.length].copy(feet);
  }

  // Validate the whole approach, including curbs, water edges and thin walls.
  // The approach joins the player's recorded route at its most recent sample.
  const candidate = new T.Vector3();
  function spawn(e, slot = -1, emerge = false) {
    const first = slot >= 0, origin = trail[latest % trail.length];
    const facing = Math.atan2(forward.x, forward.z);
    for (let i = 0; i < (first ? 36 : emerge ? 10 : 5); i++) {
      const angle = first ? facing + opening[slot] + (i % 2 ? -1 : 1) * Math.ceil(i / 2) * .034
        : emerge ? facing + (i % 3 ? (rng() - .5) * 2.1 : 0)
        : facing + (rng() < .5 ? -1 : 1) * (1.1 + rng() * 2.04);
      const range = first ? ranges[(slot + Math.floor(i / 6)) % ranges.length]
        : emerge ? 21 - i * 1.5 : 12 + rng() * 15;
      const dx = Math.sin(angle) * range, dz = Math.cos(angle) * range;
      candidate.set(origin.x + dx, origin.y, origin.z + dz);
      if ((candidate.x - center.x) ** 2 + (candidate.z - center.z) ** 2 > 39 ** 2 || (!first && !emerge && inView(candidate))) continue;
      let crowded = false;
      for (const other of enemies) {
        if (other.active && (other.pos.x - candidate.x) ** 2 + (other.pos.z - candidate.z) ** 2 < 2.25) {
          crowded = true;
          break;
        }
      }
      if (crowded) continue;
      const n = Math.ceil(range / .49);
      let y = origin.y;
      for (let k = 1; k <= n && Number.isFinite(y); k++)
        y = floor(origin.x + dx * k / n, origin.z + dz * k / n, y);
      if (!Number.isFinite(y)) continue;
      candidate.y = y;
      if (!emerge && first !== inView(candidate)) continue;
      aim.copy(candidate).y += 1.4;
      if (first && !clear(camera.position, aim)) continue;
      e.pos.copy(candidate);
      e.ground = y;
      e.rise = emerge ? 1 : 0;
      if (emerge) {
        burst(candidate, 15, false);
        e.pos.y -= 1.95;
      }
      e.yaw = Math.atan2(-dx, -dz);
      e.runner = !first && rng() < Math.min(.65, .08 + state.elapsed / 300 + (state.phase === 'rush' ? .2 : 0));
      e.speed = (e.runner ? 4.35 : 1.55) * (.9 + rng() * .24) * (1 + Math.min(.35, state.elapsed / 450));
      e.hp = e.runner ? 80 : 100;
      e.phase = rng() * 6.28;
      e.next = latest;
      e.attack = e.hit = e.dead = e.stun = e.cool = e.stalled = 0;
      e.active = true;
      return true;
    }
    return false;
  }

  const sparks = new T.InstancedMesh(new T.BoxGeometry(), new T.MeshBasicMaterial(), 192);
  sparks.frustumCulled = false;
  group.add(sparks);
  const dust = Array.from({ length: sparks.instanceMatrix.count }, () =>
    ({ pos: new T.Vector3(), v: new T.Vector3(), life: 0, blood: false }));
  const stamp = new T.Object3D(), color = new T.Color();
  function burst(p, n, blood) {
    for (let i = 0; i < n; i++) {
      const e = dust[cursor++ % dust.length];
      e.pos.copy(p);
      e.v.set(fx() - .5, fx() - .3, fx() - .5).multiplyScalar(blood ? 4 : 7);
      e.life = .1 + fx() * .26;
      e.blood = blood;
    }
  }
  function effects(dt) {
    sparks.count = 0;
    for (const e of dust) {
      if (e.life <= 0) continue;
      e.v.y -= dt * 13;
      e.pos.addScaledVector(e.v, dt);
      stamp.position.copy(e.pos);
      stamp.rotation.set(e.v.x, e.life * 9, e.v.z);
      stamp.scale.set(.11, .1, .25).multiplyScalar(e.life);
      stamp.updateMatrix();
      sparks.setMatrixAt(sparks.count, stamp.matrix);
      sparks.setColorAt(sparks.count++, e.blood ? color.setRGB(.4, .008, .006) : color.setRGB(1, .57, .18));
      e.life -= dt;
    }
    if (sparks.count) sparks.instanceMatrix.needsUpdate = sparks.instanceColor.needsUpdate = true;
  }
  function hurt(e, damage, p) {
    e.hp -= damage;
    e.hit = 1;
    burst(p, e.hp > 0 ? 9 : 19, true);
    if (e.hp > 0) return false;
    e.dead = .001;
    state.kills++;
    pressure += .035;
    return true;
  }
  function fire(cam, damage = 36, spread = 0) {
    if (state.result) return 'miss';
    ray.origin.copy(cam.position);
    const angle = rng() * Math.PI * 2, radius = Math.tan(spread * Math.sqrt(rng()));
    ray.direction.set(radius * Math.sin(angle), radius * Math.cos(angle), -1).normalize().applyQuaternion(cam.quaternion);
    let nearest = Math.min(140, obstruction(ray.origin, ray.direction, 140)), victim = null, critical = false;
    for (const e of enemies) {
      if (!e.active || e.dead) continue;
      const p = e.pos, lean = (e.runner ? .25 : .19) + .16 * e.attack;
      head.center.set(p.x + Math.sin(e.yaw) * lean, p.y + 1.62 - .1 * e.attack, p.z + Math.cos(e.yaw) * lean);
      head.radius = .205;
      body.min.set(p.x - .27, p.y, p.z - .27);
      body.max.set(p.x + .27, p.y + 1.44, p.z + .27);
      if (ray.intersectBox(body, contact) && contact.distanceTo(ray.origin) < nearest) {
        nearest = contact.distanceTo(ray.origin); victim = e; critical = false;
      }
      if (ray.intersectSphere(head, contact) && contact.distanceTo(ray.origin) < nearest) {
        nearest = contact.distanceTo(ray.origin); victim = e; critical = true;
      }
    }
    ray.at(nearest, contact);
    if (!victim) {
      if (nearest < 140) burst(contact, 6, false);
      return 'miss';
    }
    if (!hurt(victim, damage * (critical ? 3 : 1), contact)) return 'hit';
    if (critical) state.headshots++;
    return critical ? 'headshot' : 'kill';
  }
  function blast(pos, kind) {
    if (state.result) return 0;
    const before = state.kills, flash = kind === 'flash';
    for (const e of enemies) {
      if (!e.active || e.dead) continue;
      aim.copy(e.pos).y += 1;
      const dist = aim.distanceTo(pos);
      if (dist > (flash ? 12 : 7) || !clear(pos, aim)) continue;
      if (flash) { e.stun = 4; e.attack = 0; }
      else hurt(e, 215 - dist * 26, aim);
    }
    return state.kills - before;
  }

  function direct(dt, count, close, reserve) {
    state.elapsed += dt;
    phaseTime += dt;
    delay -= dt;
    const level = Math.min(1, state.elapsed / 180);
    if (state.phase === 'rest') {
      blockedSince = Infinity;
      if (phaseTime > 8 - level * 3) {
        state.phase = 'build';
        state.wave++;
        phaseTime = pressure = 0;
      }
      return;
    }
    pressure += dt * (.043 + level * .03 + .013 * close);
    if (state.phase === 'build' && pressure >= 1) {
      state.phase = 'rush';
      phaseTime = delay = 0;
    } else if (state.phase === 'rush' && (phaseTime > 11 + level * 5 ||
        (phaseTime > 5 && (close >= 6 || state.hp < 30)))) {
      state.phase = 'rest';
      phaseTime = 0;
      return;
    }
    const rush = state.phase === 'rush';
    const target = rush ? 15 + level * 9 : 6 + level * 8;
    if (!reserve || count >= target) blockedSince = Infinity;
    else if (delay <= 0) {
      // A dead end can leave every reachable approach inside the frustum.
      // Keep preferring unseen approaches even after the fallback unlocks.
      const hidden = spawn(reserve);
      if (hidden) blockedSince = Infinity;
      else blockedSince = Math.min(blockedSince, state.elapsed);
      const placed = hidden || (state.elapsed - blockedSince >= 3 && spawn(reserve, -1, true));
      delay = placed ? (rush ? .48 : 1.65) / (1 + level) : .25;
    }
  }
  function step(p, x, z) {
    const y = floor(x, z, p.y);
    if (!Number.isFinite(y)) return false;
    p.set(x, y, z);
    return true;
  }
  // Amortise shortcuts over the horde. Keep the existing route when a
  // shortcut would clip cover or jump to another level.
  function shortcut(e) {
    if (!e.active || e.dead || e.rise || e.next >= latest - 2) return;
    const p = e.pos, goal = trail[latest % trail.length];
    const dx = goal.x - p.x, dz = goal.z - p.z;
    const n = Math.ceil(Math.hypot(dx, dz) / .49);
    if (n > 24) return;
    let y = p.y;
    for (let i = 1; i <= n; i++) {
      y = floor(p.x + dx * i / n, p.z + dz * i / n, y);
      if (!Number.isFinite(y)) return;
    }
    if (Math.abs(y - goal.y) < .2) e.next = latest;
  }
  function chase(e, dt, distance) {
    const p = e.pos;
    // Advance through breadcrumbs in order so following a player round a
    // blind corner never requires a straight path through the building.
    e.next = Math.max(e.next, latest - trail.length + 1);
    while (e.next <= latest && p.distanceToSquared(trail[e.next % trail.length]) < .16) e.next++;
    const goal = e.next <= latest ? trail[e.next % trail.length] : feet;
    const dx = goal.x - p.x, dz = goal.z - p.z, len = Math.hypot(dx, dz) || 1;
    let vx = dx / len, vz = dz / len;
    for (const other of enemies) {
      if (other === e || !other.active || other.dead) continue;
      const d2 = p.distanceToSquared(other.pos);
      if (d2 >= .81) continue;
      const push = Math.min(6, (.81 - d2) * 3);
      vx += (p.x - other.pos.x) * push;
      vz += (p.z - other.pos.z) * push;
    }
    const speed = Math.min(.24, len, e.speed * dt * (1 - e.hit * .65));
    const s = speed / Math.max(1, Math.hypot(vx, vz));
    const x = p.x + vx * s, z = p.z + vz * s;
    const moved = step(p, x, z) || (Math.abs(x - p.x) > .001 && step(p, x, p.z)) ||
      (Math.abs(z - p.z) > .001 && step(p, p.x, z));
    if (moved) {
      e.phase += speed * (e.runner ? 4.4 : 5.6);
      e.yaw = Math.atan2(dx, dz);
    }
    e.stalled = moved && distance < 50 ? 0 : e.stalled + dt;
    if (e.stalled > 5 && !inView(p)) e.active = false;
  }
  function update(dt, cam = camera) {
    effects(dt);
    if (!state.result) {
      track(cam);
      shortcut(enemies[scout++ % CAP]);
      invulnerability -= dt;
      let count = 0, close = 0, reserve = null;
      for (const e of enemies) {
        if (!e.active) { reserve = e; continue; }
        e.hit = Math.max(0, e.hit - dt * 5);
        if (e.dead) {
          e.dead = Math.min(1, e.dead + dt * 1.35);
          if (e.dead === 1) e.active = false;
          continue;
        }
        count++;
        const p = e.pos, distance = p.distanceTo(feet);
        if (e.rise > 0) {
          e.rise = Math.max(0, e.rise - dt / 1.45);
          p.y = e.ground - 1.95 * e.rise * e.rise * (3 - 2 * e.rise);
          e.attack = Math.sin(Math.PI * e.rise);
          continue;
        }
        if (e.stun > 0) { e.stun -= dt; continue; }
        if (distance < 4) close++;
        e.cool -= dt;
        aim.copy(p).y += 1.3;
        if (distance < 1.42 && clear(aim, cam.position)) {
          e.yaw = Math.atan2(feet.x - p.x, feet.z - p.z);
          if (e.cool <= 0) {
            e.attack = Math.min(1, e.attack + dt * 2.8);
            if (e.attack >= 1) {
              e.cool = 1.05;
              if (invulnerability <= 0) {
                state.hp = Math.max(0, state.hp - (e.runner ? 9 : 13));
                invulnerability = .45;
                if (!state.hp) { state.result = 'lose'; break; }
              }
            }
          } else e.attack = Math.max(0, e.attack - dt * 3);
        } else {
          e.attack = Math.max(0, e.attack - dt * 4);
          chase(e, dt, distance);
        }
      }
      if (!state.result) direct(dt, count, close, reserve);
      state.bearing = null;
      state.nearest = Infinity;
      for (const e of enemies) {
        if (!e.active || e.dead) continue;
        const distance = e.pos.distanceTo(feet);
        if (distance >= state.nearest) continue;
        state.nearest = distance;
        const x = e.pos.x - feet.x, z = e.pos.z - feet.z;
        state.bearing = Math.atan2(forward.x * z - forward.z * x, forward.x * x + forward.z * z);
      }
    }
    models.update(enemies, dt);
  }
  function reset() {
    state.hp = 100;
    state.wave = 1;
    state.kills = state.headshots = state.elapsed = 0;
    state.phase = 'build';
    state.bearing = state.result = null;
    pressure = cursor = phaseTime = invulnerability = sparks.count = 0;
    delay = 5;
    blockedSince = Infinity;
    scout = 0;
    latest = -1;
    rng = mulberry32(147);
    fx = mulberry32(749);
    for (const e of enemies) e.active = false;
    for (const particle of dust) particle.life = 0;
    track(camera);
    center.copy(feet);
    available = false;
    for (let i = 0; i < opening.length; i++) if (spawn(enemies[i], i)) available = true;
    update(0, camera);
  }
  const center = new T.Vector3();
  reset();
  return { update, fire, blast, reset, state, get available() { return available; } };
}
