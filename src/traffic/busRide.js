// =====================================================================
//  Riding the city buses — buildBusRide(ctx) -> ctx.busRide
//  At a stop: panel with the real lines, where they go and when the next bus comes; the same on the display of the shelter.
//  A bus is sent when none is on its way. Doors open: walk in or press E. On board: walk about, window seat, front view, outside view;
//  E rings the bell (get off at the next stop) or gets off while the doors are open. The bus stays a normal vehicle of the traffic
//  simulation (ctx.traffic.buses): it queues, waits at red lights and stops where every other bus stops.
//  Local frame of a bus: z = forward, x sideways; kerb side = K * x.
// =====================================================================
import * as THREE from 'three';
import { S, pick } from '../core/i18n.js';
import { getRegion } from '../core/region.js';
import { createWorldQuery } from '../player/collision.js';
import { createTransitAudio } from '../roads/transit/audio.js';
import { createCarAudio } from './carAudio.js';
import { createBusCabin, createBusSign, cabinFloor, BUS_CABIN as BC } from './busCabin.js';
import { drawBusBoards, createStopDisplay } from '../props/busStops.js';
import { nextStopOf, terminusOf } from './busLines.js';

const ZONE_U = 9, ZONE_V = 2.6, CALL_AFTER = 130, HOLD_MAX = 14, JAM = 45;      // m, m, s, s, s
const MODES = ['cabin', 'window', 'front', 'chase'];

export function buildBusRide(ctx) {
  const T = ctx.traffic?.buses, stops = ctx.busStops; if (!T || !stops?.length) return;
  drawBusBoards(ctx, T.serving, (L, s) => { const j = L.stops.findIndex((q) => q.stop === s); return terminusOf(L, (j + 1) % L.stops.length); });
  const { camera, controls } = ctx, K = getRegion().drivingSide === 'right' ? -1 : 1;
  const world = createWorldQuery(ctx), chime = createTransitAudio(), engine = createCarAudio(), cabin = createBusCabin(K), display = createStopDisplay(ctx);
  engine.setVoice([30, 0.7]);
  ctx.addLayer('busRide', cabin.root); cabin.root.visible = false;
  const sign = createBusSign(K); ctx.addLayer('busSign', sign.mesh); sign.mesh.visible = false;
  /** the sign rides on one bus: the next one at the stop, or the player's seen from outside */
  const putSign = (b, L, to) => { sign.set(L.no, name(to)); sign.mesh.position.set(b.x, b.y, b.z); sign.mesh.rotation.y = Math.atan2(b.hx, b.hz); sign.mesh.visible = true; };
  ctx.onTimeChange((c) => cabin.setNight(c.nightFactor || 0));
  const name = (i) => pick(stops[i].name);

  let riding = null, zone = -1, list = [], listT = 0, waitT = 0, callT = 0, ready = null, heldFor = -1, heldT = 0, cool = 0, uiKey = '', toastT = 0;
  const bus = {}, tmp = {}, at = {};

  // ---------- panels (look shared with the rail ride: .mt-tr-* in roads/transit/ride.js) ----------
  const css = document.createElement('style');
  css.textContent = `#mt-bus-wait,#mt-bus-ride{position:fixed;left:50%;transform:translateX(-50%);z-index:65;display:none;font-family:system-ui,"Noto Sans SC","Noto Sans JP",sans-serif;color:#f0f5fa;background:rgba(14,21,32,.88);border:1px solid rgba(255,255,255,.16);border-radius:12px;box-shadow:0 10px 28px rgba(0,0,0,.42);padding:10px 14px;user-select:none;box-sizing:border-box}
    #mt-bus-wait{bottom:44px;width:min(440px,94vw)}#mt-bus-ride{bottom:16px;width:min(560px,94vw)}
    .mt-bus-line{display:flex;align-items:center;gap:10px;margin-top:8px;font-size:13px}.mt-bus-line>div{flex:1;min-width:0}.mt-bus-line .mt-tr-sub{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.mt-bus-line b{min-width:26px;text-align:center}.mt-bus-eta{font-weight:600;color:#ffd666;white-space:nowrap}.mt-bus-eta.open{color:#52e59b}
    #mt-bus-toast{position:fixed;left:50%;top:18%;transform:translateX(-50%);z-index:70;padding:9px 16px;border-radius:10px;background:rgba(14,21,32,.9);color:#fff;font:600 14px system-ui,"Noto Sans SC",sans-serif;pointer-events:none;opacity:0;transition:opacity .25s;max-width:92vw}`;
  document.head.appendChild(css);
  const ui = document.getElementById('ui-root') || document.body, el = (tag, cls, txt, p) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; if (p) p.appendChild(e); return e; };
  const waitEl = el('div', '', null, ui), rideEl = el('div', '', null, ui), toastEl = el('div', '', null, ui); waitEl.id = 'mt-bus-wait'; rideEl.id = 'mt-bus-ride'; toastEl.id = 'mt-bus-toast';
  const wTitle = el('div', 'mt-tr-title', '', waitEl), wList = el('div', '', null, waitEl), wTip = el('div', 'mt-tr-sub', '', waitEl); wTip.style.marginTop = '8px';
  const rTop = el('div', 'mt-tr-row', null, rideEl), rNo = el('div', 'mt-tr-badge', '', rTop), rMid = el('div', '', null, rTop), rMain = el('div', 'mt-tr-title', '', rMid), rSub = el('div', 'mt-tr-sub', '', rMid), rV = el('div', 'mt-tr-speed', '', rTop); rMid.style.cssText = 'flex:1;min-width:0';
  const rAct = el('div', 'mt-tr-actions', null, rideEl), camB = MODES.map((m, i) => { const b = el('button', 'mt-tr-btn', [S('车厢漫步', 'Walk about', '車内'), S('靠窗观景', 'Window', '窓側'), S('车头视野', 'Front', '前方'), S('车外跟随', 'Outside', '外から')][i], rAct); b.onclick = () => setCamera(m); return b; });
  const skipB = el('button', 'mt-tr-btn', S('R 快进到下一站', 'R Skip to next stop', 'R 次の停留所へ'), rAct); skipB.onclick = () => pressR();
  const muteB = el('button', 'mt-tr-btn', '', rAct), offB = el('button', 'mt-tr-btn primary', '', rAct); offB.style.marginLeft = 'auto'; offB.onclick = () => pressE(); muteB.onclick = () => { const m = !chime.isMuted(); chime.setMuted(m); engine.setMuted(m); if (!m && riding) engine.startEngine(); uiKey = ''; };
  // R: skip the wait / the way to the next stop behind a dark screen; the bus then drives up to the stop as usual
  const dark = el('div', '', null, document.body); dark.style.cssText = 'position:fixed;inset:0;z-index:60;background:#05070a;opacity:0;pointer-events:none;transition:opacity .35s';
  let skip = null;      // { t, go, done }
  function pressR() {
    if (skip) return false; let go;
    if (riding) { const r = riding; T.get(r.i, bus); if (bus.at >= 0 || bus.m < 0) return false; const j = bus.next, L = r.L; if ((L.stops[j].at - bus.m + L.len) % L.len < 90) return false; go = () => T.call(L.stops[j].stop, L.id, { jump: true, own: r.i, j }); toast(S('打个盹，快到下一站了…', 'Dozing off until the next stop…', 'うとうと…まもなく次の停留所…'), 2.4); }
    else { const a = pickLine(); if (!a || ready) return false; const z = zone; go = () => T.call(z, a.id, { jump: true }); toast(S(`${a.no} 路即将进站…`, `Line ${a.no} is coming…`, `${a.no}系統がまもなく到着…`), 2.4); }
    dark.style.opacity = '1'; skip = { t: 0, go, sent: false }; return true;
  }
  let picked = -1;      // line chosen by a click on its row
  const pickLine = () => (list.find((a) => a.line.id === picked) || list[0])?.line;
  function skipping(dt) {
    skip.t += dt; if (!skip.sent) { if (skip.t > 0.4) { skip.sent = true; if (!skip.go()) skip.t = 9; } return; }
    const wait = riding && !T.get(riding.i, tmp).act; if ((skip.t > 1.3 && !wait) || skip.t > 9) { skip = null; dark.style.opacity = '0'; listT = 0; }
  }
  const toast = (s, t = 2.8) => { toastEl.textContent = s; toastEl.style.opacity = '1'; toastT = t; };

  // ---------- at the stop ----------
  function findStop(p) {
    for (let i = 0; i < stops.length; i++) {
      const s = stops[i], dx = p.x - s.x, dz = p.z - s.z; if (dx * dx + dz * dz > 115 || Math.abs(p.y - s.y) > 1.6) continue;
      if (Math.abs(dx * s.tx + dz * s.tz) < ZONE_U && dx * s.ix + dz * s.iz > -ZONE_V && dx * s.ix + dz * s.iz < (i === zone && ready ? 5.5 : ZONE_V)) return i;      // the way to an open door leads over the kerb
    }
    return -1;
  }
  const eta = (a) => (a.i >= 0 && a.i === ready?.i ? S('已到站 · 可上车', 'Here · board now', '到着・乗車できます') : a.i < 0 || a.sec > 900 ? S('等待发车', 'Not under way', '発車待ち') : a.dist < 25 ? S('即将进站', 'Arriving', 'まもなく到着') : a.sec < 60 ? S(`不到 1 分钟 · ${Math.round(a.dist / 10) * 10} 米`, `under 1 min · ${Math.round(a.dist / 10) * 10} m`, `1分以内・${Math.round(a.dist / 10) * 10} m`) : S(`约 ${Math.round(a.sec / 60)} 分钟 · ${Math.round(a.dist / 10) * 10} 米`, `${Math.round(a.sec / 60)} min · ${Math.round(a.dist / 10) * 10} m`, `約${Math.round(a.sec / 60)}分・${Math.round(a.dist / 10) * 10} m`));
  /** the next stops of a line after this one, up to the terminus */
  function via(L, s) {
    const j = L.stops.findIndex((q) => q.stop === s), n = L.stops.length, end = terminusOf(L, (j + 1) % n), o = [];
    for (let a = 1; a < n; a++) { const q = L.stops[(j + a) % n].stop; if (q === end) break; o.push(name(q)); }
    return o.length ? S('经 ', 'via ', '経由：') + o.join(' · ') : S('直达', 'direct', '直行');
  }
  function waiting(dt, p) {
    const z = findStop(p.position);
    if (z !== zone) { zone = z; picked = -1; listT = 0; waitT = 0; callT = 3; uiKey = ''; heldFor = -1; ready = null; }
    if (zone < 0) { waitEl.style.display = 'none'; display.show(-1); return; }
    waitT += dt; callT -= dt;
    if ((listT -= dt) <= 0) {
      listT = 0.5; list = T.arrivals(zone); ready = null;
      if (list.length && T.get(list[0].i < 0 ? 0 : list[0].i, tmp).at === zone && list[0].i >= 0) ready = { i: list[0].i, line: list[0].line };
      if (callT <= 0) { const a = list.find((q) => q.i < 0 || q.sec > CALL_AFTER); if (a) callT = T.call(zone, a.line.id) ? 12 : 3; }
      display.show(zone, list.map((a) => ({ no: a.line.no, to: name(a.to), text: eta(a), here: a.i === ready?.i })));
    }
    { const a = list[0]; if (a && a.i >= 0 && T.get(a.i, tmp).act && tmp.line === a.line.id && (tmp.x - p.position.x) ** 2 + (tmp.z - p.position.z) ** 2 < 10000) putSign(tmp, a.line, a.to); }
    if (ready) {
      T.get(ready.i, bus);
      if (bus.at !== zone) { ready = null; listT = 0; }
      else {
        if (heldFor !== ready.i) { heldFor = ready.i; heldT = 0; chime.playDoorSlide(); uiKey = ''; }
        if (bus.left < 2 && heldT < HOLD_MAX) { T.hold(ready.i, 2.5); heldT += 2.5; }      // the driver sees somebody at the stop
        // walked in through a door
        const dx = p.position.x - bus.x, dz = p.position.z - bus.z, lx = (dx * bus.hz - dz * bus.hx) * K, lz = dx * bus.hx + dz * bus.hz;
        if (cool <= 0 && lx < 1.35 && lx > -1.2 && Math.abs(lz) < 5.2) { board(ready.i, lz); return; }
      }
    }
    const key = zone + '|' + list.map((a) => a.line.no + eta(a)).join() + '|' + (ready ? ready.i : '');
    if (key !== uiKey) {
      uiKey = key; wTitle.textContent = S(`公交站 · ${name(zone)}`, `Bus stop · ${name(zone)}`, `バス停・${name(zone)}`); wList.textContent = '';
      for (const a of list.slice(0, 4)) { const r = el('div', 'mt-bus-line', null, wList); r.style.cursor = 'pointer'; r.onclick = () => { picked = a.line.id; pressR(); }; const b = el('b', 'mt-tr-badge', a.line.no, r), m = el('div', '', null, r); b.style.background = a.line.color; el('div', '', S(`开往 ${name(a.to)}`, `To ${name(a.to)}`, `${name(a.to)} 行き`), m); el('div', 'mt-tr-sub', via(a.line, zone), m).title = via(a.line, zone); el('div', 'mt-bus-eta' + (a.i === ready?.i ? ' open' : ''), eta(a), r); }
      wTip.textContent = !list.length ? S('本站暂无线路停靠，请到附近车站乘车', 'No line stops here at present; please use a stop nearby', '現在この停留所に停まる路線はありません') : ready ? S(`按 E 上 ${ready.line.no} 路，或直接走进车门`, `Press E to board line ${ready.line.no}, or walk in`, `Eキーで${ready.line.no}系統に乗車、またはそのまま乗車`) : S('请在站内候车，按 R 或点击线路可快进到车进站', 'Wait here, or press R / click a line to skip the wait', 'お待ちください。Rキーか路線をクリックで待ち時間を省略');
    }
    waitEl.style.display = 'block';
  }

  // ---------- on board ----------
  function board(i, z) {
    const p = ctx.player; if (riding || !p?.enabled) return false;
    T.get(i, bus); if (bus.at < 0) return false;
    const h = Math.atan2(bus.hx, bus.hz);
    riding = { i, L: T.lines[bus.line], x: 0.2, z: THREE.MathUtils.clamp(z ?? BC.doors[0] - 0.9, BC.zMin, BC.zMax), mode: 'cabin', h, y: bus.y, door: 1, bell: false, atStop: bus.at, said: -1, bob: 0 };
    if (z == null) { p.setYaw(h + Math.PI); p.setPitch?.(0); }
    T.hold(i, 3); T.setRider(i, true); p.resetMotion?.(); p.group.visible = false;
    cabin.setPeople(i * 7919 + 17, 5 + (i * 5) % 9); cabin.setNight(ctx.nightFactor || 0);
    zone = -1; ready = null; waitEl.style.display = 'none'; display.show(-1); uiKey = ''; chime.playArrivalChime(false); engine.startEngine();
    toast(S(`已上 ${riding.L.no} 路 · WASD 走动，C 换视角，E 按铃下车`, `On line ${riding.L.no} · WASD walk, C view, E ring to get off`, `${riding.L.no}系統に乗車・WASD移動、C視点、E降車ボタン`), 4);
    return true;
  }
  function leave() {
    const r = riding; riding = null; T.setRider(-1); cabin.root.visible = false; rideEl.style.display = 'none'; engine.stopEngine(); uiKey = ''; cool = 2.5; return r;
  }
  /** free spot on the sidewalk beside the middle door */
  function doorSpot(s) {
    const st = stops[s];
    for (const v of [0.95, 0.6, 0.3]) for (const u of [-1.05, 0, 1.2, -2.1, 2.4, 3.4, 4.6, -4.4, 6]) {
      const x = st.x + st.tx * u + st.ix * v, z = st.z + st.tz * u + st.iz * v, y = Math.max(world.groundY(x, z, st.y + 0.3), world.supportY(x, z, st.y + 0.3, 0.45));
      if (Math.abs(y - st.y) < 0.35 && !world.hitBox(x, z, 0.5, y, 1.8, 0.6)) return { x, y, z };
    }
    return null;
  }
  function alight() {
    if (!riding) return false;
    const p = ctx.player, s = T.get(riding.i, bus).at;
    if (s < 0) {
      if (bus.still < JAM || bus.y > 1) return false;      // stuck in a jam at street level: the driver lets people out
      const x = bus.x, z = bus.z; leave(); p.teleport(x + bus.hz * K * 4, z - bus.hx * K * 4); toast(S('路上堵车，已提前下车', 'Held up in traffic: you got off early', '渋滞のため途中で降車しました')); return true;
    }
    const q = doorSpot(s), st = stops[s]; leave();
    if (q) { p.position.set(q.x, q.y, q.z); p.resetMotion?.(); p.setYaw(Math.atan2(st.ix, st.iz)); p.setPitch?.(0); } else p.teleport(st.x, st.z, undefined, [-st.ix, -st.iz]);
    p.group.visible = p.enabled && !p.firstPerson; controls.target.copy(p.position); chime.playDoorSlide();
    toast(S(`已在 ${name(s)} 下车`, `Got off at ${name(s)}`, `${name(s)}で降車しました`)); return true;
  }
  function pressE() {
    if (!riding) return ready ? board(ready.i) : false;
    if (alight()) return true;
    riding.bell = !riding.bell; chime.playDoorCloseBeep(); uiKey = '';
    toast(riding.bell ? S('已按铃，下一站下车', 'Bell rung: you get off at the next stop', '次で降車します') : S('已取消下车', 'Bell cancelled', '降車を取り消しました'), 1.8); return true;
  }
  function setCamera(m) {
    if (!riding || !MODES.includes(m)) return false;
    riding.mode = m; T.setRider(riding.i, m !== 'chase'); uiKey = '';
    const p = ctx.player; if (m === 'window') p.setYaw(riding.h + Math.PI + K * Math.PI / 2 * 0.8); else p.setYaw(riding.h + Math.PI); p.setPitch?.(m === 'chase' ? -0.1 : 0); return true;
  }
  function onPlayerLeave() { if (riding) leave(); }

  function ride(dt) {
    const r = riding, p = ctx.player; T.get(r.i, bus);
    if (!bus.act && skip) return;      // on its way to the next stop behind the dark screen
    if (skip && skip.sent) r.y = bus.y;
    if (!bus.act) { const x = bus.x, z = bus.z; leave(); p.teleport(x, z); return; }      // must not happen: the rider's bus is never taken off the road
    // stops and doors
    if (bus.at !== r.atStop) {
      r.atStop = bus.at;
      if (bus.at >= 0) { chime.playArrivalChime(false); chime.playDoorSlide(); if (r.bell) { alight(); return; } toast(S(`${name(bus.at)} 到了`, `This is ${name(bus.at)}`, `${name(bus.at)}です`), 2.4); }
      else chime.playDoorCloseBeep();
    }
    const want = bus.at >= 0 && bus.left > 1.2 ? 1 : 0; r.door += THREE.MathUtils.clamp(want - r.door, -dt / 0.9, dt / 0.9); cabin.setDoors(r.door);
    engine.updateEngine(bus.v, bus.v > (r.v ?? 0) + 0.01); r.v = bus.v;
    const L = r.L, off = bus.m < 0, next = off ? -1 : bus.at >= 0 ? (nextStopOf(L, bus.m - 4) + 1) % L.stops.length : bus.next, term = terminusOf(L, off ? 1 : next);
    if (next !== r.said && next >= 0) { r.said = next; cabin.setStrip(L.no, L.color, L.stops.map((q) => name(q.stop)), next); }

    // pose; the view turns with the bus
    const h = Math.atan2(bus.hx, bus.hz); let d = h - r.h; d -= Math.round(d / 6.28318531) * 6.28318531; r.h = h; if (d) p.setYaw(p.getYaw() + d);
    r.y += (bus.y - r.y) * Math.min(1, dt * 12); r.bob += bus.v * dt; const bob = Math.sin(r.bob * 1.9) * 0.006 * Math.min(1, bus.v / 6);
    cabin.root.position.set(bus.x, r.y, bus.z); cabin.root.rotation.y = h; cabin.root.visible = r.mode !== 'chase'; if (r.mode === 'chase') { putSign(bus, L, term); sign.mesh.position.y = r.y; }
    const keys = p.keys, on = (c) => (keys?.has(c) ? 1 : 0);
    const ty = (on('ArrowLeft') - on('ArrowRight')) * 1.8 * dt, tp = (on('ArrowUp') - on('ArrowDown')) * dt; if (ty) p.setYaw(p.getYaw() + ty); if (tp) p.setPitch(p.getPitch() + tp);
    const yaw = p.getYaw();
    if (r.mode === 'cabin') {
      const ix = on('KeyD') - on('KeyA'), iz = on('KeyW') - on('KeyS');
      if (ix || iz) {
        const n = 2.2 * dt / Math.hypot(ix, iz), wx = (-Math.sin(yaw) * iz + Math.cos(yaw) * ix) * n, wz = (-Math.cos(yaw) * iz - Math.sin(yaw) * ix) * n;
        const lx = (wx * bus.hz - wz * bus.hx) * K, lz = wx * bus.hx + wz * bus.hz;
        r.z = THREE.MathUtils.clamp(r.z + lz, BC.zMin, r.x > 0.24 ? 4.1 : BC.zMax);      // beside the driver only on the door side
        const byDoor = BC.doors.some((q) => Math.abs(r.z - q) < 0.6), aisle = r.z < -1.75 ? 0.2 : 0.4, x = r.x + lx;
        if (r.door > 0.7 && byDoor && x > 1.05) { alight(); return; }      // walked out
        r.x = THREE.MathUtils.clamp(x, r.z > BC.zMax ? 0.25 : -aisle, Math.abs(r.z - BC.doors[1]) < 0.6 || r.z > 3.0 ? 1.1 : aisle);
      }
    }
    // feet and camera; X towards the kerb
    let cx = r.x * K, cz = r.z, eye = 1.62; if (r.mode === 'window') { cx = K * 0.84; cz = 1.02; eye = 1.24; } else if (r.mode === 'front') { cx = K * BC.front[0]; cz = BC.front[2]; eye = 1.55; }
    const fx = bus.x + bus.hz * cx + bus.hx * cz, fz = bus.z - bus.hx * cx + bus.hz * cz, fy = r.y + cabinFloor(cz);
    p.position.set(fx, fy, fz); p.group.visible = false; controls.target.set(fx, fy + 1.2, fz);
    const pt = p.getPitch?.() ?? 0, cp = Math.cos(pt);
    if (r.mode === 'chase') {
      const e = THREE.MathUtils.clamp(0.24 - pt, 0.06, 1.2), ux = Math.sin(yaw) * Math.cos(e), uy = Math.sin(e), uz = Math.cos(yaw) * Math.cos(e), oy = r.y + 2.4, D = 15;
      const t = Math.max(3.5, Math.min(D, world.rayBoxes(bus.x, oy + 1, bus.z, ux, uy, uz, D) - 0.6)); let y = oy + uy * t; const c = world.ceilingY(bus.x + ux * t, bus.z + uz * t, r.y + 1); if (y > c - 0.4) y = c - 0.4;
      camera.position.set(bus.x + ux * t, y, bus.z + uz * t); camera.lookAt(bus.x, oy, bus.z);
    } else { const ey = fy + eye + bob; camera.position.set(fx, ey, fz); camera.lookAt(fx - Math.sin(yaw) * cp, ey + Math.sin(pt), fz - Math.cos(yaw) * cp); }

    // panel and the display in the bus
    const jam = bus.at < 0 && bus.still > JAM && bus.y < 1, here = bus.at >= 0 ? name(bus.at) : '', nx = next >= 0 ? name(L.stops[next].stop) : '';
    const main = here ? S(`${here}（车门已开）`, `${here} (doors open)`, `${here}（ドア開）`) : off ? S('绕行中，即将回到线路', 'Diverted, returning to the route', '迂回中、まもなく路線に戻ります') : S(`下一站：${nx}`, `Next stop: ${nx}`, `次は ${nx}`);
    const dist = !here && next >= 0 ? Math.max(0, (L.stops[next].at - bus.m + L.len) % L.len) : 0, sub = S(`开往 ${name(term)}`, `To ${name(term)}`, `${name(term)} 行き`) + (dist > 0 && dist < L.len / 2 ? ` · ${Math.round(dist / 10) * 10} ${S('米', 'm', 'm')}` : '') + (jam ? S(' · 前方堵车，可按 E 提前下车', ' · Traffic jam: E to get off here', '・渋滞中、Eで途中降車可') : '');
    const key = [main, sub, Math.round(bus.v * 3.6), r.mode, r.bell, chime.isMuted(), jam].join('|');
    if (key !== uiKey) {
      uiKey = key; rNo.textContent = L.no; rNo.style.background = L.color; rMain.textContent = main; rSub.textContent = sub; rV.textContent = `${Math.round(bus.v * 3.6)} km/h`;
      camB.forEach((b, i) => b.classList.toggle('active', MODES[i] === r.mode)); muteB.textContent = chime.isMuted() ? S('音效：关', 'Sound: Off', '音声：OFF') : S('音效：开', 'Sound: On', '音声：ON');
      offB.textContent = here || jam ? S('E 下车', 'E Get off', 'E 降車') : r.bell ? S('E 取消下车', 'E Cancel', 'E 取消') : S('E 按铃下车', 'E Ring bell', 'E 降車ボタン');
      cabin.setText(L.no, L.color, here || (off ? S('绕行中', 'Diverted', '迂回中') : nx), r.bell && !here ? S('有人下车 · 请稍候', 'STOPPING', '次、止まります') : S(`开往 ${name(term)}`, `To ${name(term)}`, `${name(term)} 行き`));
    }
    rideEl.style.display = 'block';
  }

  ctx.onUpdate((dt) => {
    sign.mesh.visible = false; dt = Math.min(dt, 0.1); if (cool > 0) cool -= dt; if (toastT > 0 && (toastT -= dt) <= 0) toastEl.style.opacity = '0';
    if (skip) skipping(dt);
    const p = ctx.player;
    if (!p?.enabled || ctx.interior?.isInside || ctx.openInterior?.isInside) { if (riding) { leave(); } zone = -1; ready = null; waitEl.style.display = 'none'; display.show(-1); return; }
    if (riding) { ride(dt); return; }
    if (p.mode === 'fly' || ctx.driving?.isDriving) { zone = -1; ready = null; waitEl.style.display = 'none'; display.show(-1); return; }
    waiting(dt, p);
  });
  // registered before driving and the doors: a bus with open doors owns E
  window.addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.repeat || !ctx.player?.enabled || /^(INPUT|TEXTAREA)$/.test(e.target?.tagName)) return;
    const take = () => { e.preventDefault(); e.stopImmediatePropagation(); };
    if (riding && (e.code === 'KeyC' || e.code === 'KeyG')) { take(); setCamera(MODES[(MODES.indexOf(riding.mode) + 1) % MODES.length]); }
    else if (e.code === 'KeyE' && (riding || ready)) { take(); if (!skip) pressE(); }
    else if (e.code === 'KeyR' && (riding || zone >= 0)) { take(); pressR(); }
  }, true);

  ctx.busRide = {
    get isRiding() { return !!riding; },
    /** a bus with open doors stands in front of the player: E boards it (no car or door prompts then) */
    get ownsE() { return !!riding || !!ready; },
    board: () => (ready ? board(ready.i) : false), alight, pressE, pressR, setCamera, onPlayerLeave, doorSpot,
    state: () => (riding ? { ...T.get(riding.i, at), status: 'riding', bus: riding.i, line: riding.L.no, mode: riding.mode, bell: riding.bell, door: riding.door, inX: riding.x, inZ: riding.z } : zone >= 0 ? { status: 'waiting', stop: zone, ready: ready?.i ?? -1, list: list.map((a) => ({ no: a.line.no, i: a.i, sec: a.sec, dist: a.dist, to: name(a.to) })) } : { status: 'idle' }),
  };
}
