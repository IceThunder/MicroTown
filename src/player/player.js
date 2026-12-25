// =====================================================================
//  Third-person test character: WASD / sprint / jump, fly mode, teleport,
//  follow camera with wall-avoiding ray pull-in.   buildPlayer(ctx)
//  Keys: V player mode on/off, G first-person view, F fly, +/- fly speed, T teleport prompt,
//  RMB drag = orbit camera, wheel = follow distance.   URL ?player = start on.
// =====================================================================
import { S } from '../core/i18n.js';
import { createWorldQuery } from './collision.js';
import { createCharacter } from './character.js';

const RADIUS = 0.6, HEIGHT = 1.8, STEP = 0.6;
const WALK = 6, SPRINT = 3, GRAV = 24, JUMP_V = 8.5;

export function buildPlayer(ctx) {
  const { THREE, camera, renderer, controls } = ctx;
  const world = createWorldQuery(ctx);
  const dom = renderer.domElement;

  const char = createCharacter(THREE);
  const group = new THREE.Group();
  group.add(char.root);
  ctx.addLayer('player', group, false);

  const pos = new THREE.Vector3(0, 0, 60); // feet position
  const keys = new Set();
  let enabled = false, everOn = false, fly = false;
  let vy = 0, grounded = true, facing = Math.PI, moveAmt = 0, phase = 0;
  let yaw = 0, pitch = 0.35, distWant = 14, dist = 14;
  const pivot = new THREE.Vector3(), pivotS = new THREE.Vector3();
  let snap = true, saved = null;
  let fp = false, fpPitch = 0; // first-person view (key G); fpPitch > 0 looks up
  const EYE = 1.65, FP_LIM = 70 * Math.PI / 180;

  const P = {
    group, position: pos, mode: 'walk', enabled: false,
    /** fly speed (m/s, 10..400); walk speed is P.walkSpeed */
    speed: 25, walkSpeed: WALK,
    getYaw: () => yaw, setYaw: (y) => { yaw = y; },
    getPitch: () => fpPitch, setPitch: (p) => { fpPitch = THREE.MathUtils.clamp(p, -FP_LIM, FP_LIM); },
    resetMotion: () => { vy = 0; grounded = true; snap = true; stuckT = 0; },
    keys,
    teleportCount: 0, // incremented by every teleport (interior auto-enter ignores landings)
    firstPerson: false, setEnabled, toggleFly, toggleFirstPerson, teleport,
  };
  ctx.player = P;

  // ---------- status label + teleport prompt ----------
  const label = document.createElement('div');
  label.style.cssText = 'position:fixed;left:50%;bottom:10px;transform:translateX(-50%);padding:3px 10px;border-radius:10px;background:rgba(0,0,0,.45);color:#fff;font:12px/1.4 sans-serif;pointer-events:none;z-index:50;display:none;white-space:nowrap';
  document.body.appendChild(label);
  const prompt = document.createElement('div');
  prompt.style.cssText = 'position:fixed;left:50%;top:14%;transform:translateX(-50%);padding:8px 12px;border-radius:8px;background:rgba(20,24,32,.9);color:#fff;font:13px sans-serif;z-index:60;display:none';
  prompt.innerHTML = 'Teleport x,z (e.g. 120,-40): <input type="text" style="width:130px;margin-left:6px" placeholder="x,z">';
  document.body.appendChild(prompt);
  const hint = document.createElement('div');
  hint.style.cssText = 'position:fixed;left:10px;bottom:10px;padding:3px 9px;border-radius:8px;background:rgba(0,0,0,.45);color:#fff;font:12px/1.4 sans-serif;pointer-events:none;z-index:50;display:none;white-space:nowrap';
  hint.textContent = S('G：第一人称视角', 'G: first-person view', 'G: 一人称視点');
  document.body.appendChild(hint);
  const input = prompt.querySelector('input');
  let lastLabel = '';
  function refreshLabel() {
    const s = (!enabled || ctx.transitRide?.isRiding || ctx.driving?.isDriving) ? '' : fly
      ? S(`飞行 ${Math.round(P.speed)} m/s（F 步行，+/- 调速，空格/Ctrl 升降）`, `FLY ${Math.round(P.speed)} m/s  (F walk, +/- speed, Space/Ctrl up/down)`, `飛行 ${Math.round(P.speed)} m/s（F 歩行、+/- 速度、Space/Ctrl 上下）`) + '  ' + fmt()
      : S('步行（V 俯视，F 飞行，T 传送，L 传送列表，M 地图）', 'WALK  (V map, F fly, T teleport, L places, M map)', '歩行（V 俯瞰、F 飛行、T テレポート、L 一覧、M 地図）') + '  ' + fmt();
    if (s !== lastLabel) { lastLabel = s; label.textContent = s; label.style.display = s ? 'block' : 'none'; }
  }
  const fmt = () => `[${pos.x.toFixed(0)}, ${pos.z.toFixed(0)}]`;
  function openPrompt() { exitLock(); paused = true; prompt.style.display = 'block'; input.value = ''; input.focus(); keys.clear(); updateLockHint(); }
  function closePrompt() { prompt.style.display = 'none'; input.blur(); updateLockHint(); }
  input.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Escape') closePrompt();
    else if (e.key === 'Enter') {
      const m = input.value.match(/(-?\d+(?:\.\d+)?)\s*[,\s]\s*(-?\d+(?:\.\d+)?)/);
      if (m) { teleport(parseFloat(m[1]), parseFloat(m[2])); closePrompt(); } else input.style.outline = '2px solid #e55';
    }
  });
  input.addEventListener('keyup', (e) => e.stopPropagation());

  // ---------- API ----------
  // ---- pointer lock: the view follows the mouse directly (drag-to-rotate stays as the fallback) ----
  const mkHint = (txt, css) => { const d = document.createElement('div'); d.textContent = txt; d.style.cssText = 'position:fixed;padding:8px 16px;border-radius:10px;background:rgba(0,0,0,.55);color:#fff;font:14px/1.4 sans-serif;pointer-events:none;z-index:50;display:none;white-space:nowrap;' + css; document.body.appendChild(d); return d; };
  const lockHint = mkHint(S('点击画面开始', 'Click to start', 'クリックで開始'), 'left:50%;top:50%;transform:translate(-50%,-50%)');
  const freeHint = mkHint(S('鼠标视角：ESC 暂停', 'Mouse look: ESC to pause', 'マウス視点：ESCで一時停止'), 'right:12px;top:12px;padding:3px 10px;font-size:12px;background:rgba(0,0,0,.4)');
  const isLocked = () => document.pointerLockElement === dom;
  const promptOpen = () => prompt.style.display !== 'none';
  let lockFailed = false, paused = false, reqTimer = 0, failLogged = false, prevX = null, prevY = null;
  const freeLookOn = () => enabled && lockFailed && !paused && !promptOpen() && !isLocked();
  function updateLockHint() {
    const showCenter = enabled && !isLocked() && !promptOpen() && !freeLookOn() && (lockFailed ? paused : !!dom.requestPointerLock);
    lockHint.textContent = paused ? S('点击画面继续', 'Click to resume', 'クリックで再開') : S('点击画面开始', 'Click to start', 'クリックで開始');
    lockHint.style.display = showCenter ? 'block' : 'none';
    freeHint.style.display = freeLookOn() ? 'block' : 'none';
  }
  function lockFail(why) {
    if (!failLogged) { failLogged = true; console.info('[player] pointer lock unavailable (' + why + '): using free-look mouse fallback'); }
    lockFailed = true; prevX = prevY = null; updateLockHint();
  }
  function requestLock() {
    if (!enabled || isLocked() || promptOpen() || !dom.requestPointerLock) return;
    try {
      const r = dom.requestPointerLock();
      if (r && r.catch) r.catch((err) => lockFail('rejected: ' + (err && err.message || err)));
    } catch (err) { lockFail('threw: ' + (err && err.message || err)); return; }
    clearTimeout(reqTimer);
    reqTimer = setTimeout(() => { if (enabled && !isLocked()) lockFail('not locked 300 ms after request'); }, 300);
  }
  function exitLock() { clearTimeout(reqTimer); try { if (isLocked()) document.exitPointerLock(); } catch (_) {} }
  document.addEventListener('pointerlockchange', () => {
    if (isLocked()) { lockFailed = false; paused = false; clearTimeout(reqTimer); }
    else window.__plUnlockT = performance.now(); // interiors ignore the ESC that released the lock
    updateLockHint();
  });
  document.addEventListener('pointerlockerror', () => lockFail('pointerlockerror'));
  const SENS = 0.0022;
  const turn = (dx, dy) => {
    yaw -= dx * SENS;
    if (fp || ctx.transitRide?.isRiding || ctx.driving?.isDriving) fpPitch = THREE.MathUtils.clamp(fpPitch - dy * SENS, -FP_LIM, FP_LIM);
    else pitch = THREE.MathUtils.clamp(pitch + dy * SENS, -10 * Math.PI / 180, 70 * Math.PI / 180);
  };
  window.addEventListener('mousemove', (e) => {
    if (!enabled) return;
    if (isLocked()) { turn(e.movementX, e.movementY); return; }
    if (!freeLookOn() || drag) { prevX = prevY = null; return; }
    if (e.target && e.target.closest && e.target.closest('#ui-root')) { prevX = prevY = null; return; }
    if (prevX !== null) turn(e.clientX - prevX, e.clientY - prevY);
    prevX = e.clientX; prevY = e.clientY;
  });
  document.addEventListener('mouseleave', () => { prevX = prevY = null; });
  window.addEventListener('mouseout', (e) => { if (!e.relatedTarget) prevX = prevY = null; });
  // canvas clicks (never HUD) resume / request the lock; several events because browsers honour different ones
  const onCanvasClick = (e) => {
    if (!e.isTrusted || !enabled || inUI(e.target)) return;
    if (paused) { paused = false; prevX = prevY = null; updateLockHint(); }
    requestLock();
  };
  for (const n of ['pointerdown', 'mousedown', 'click']) dom.addEventListener(n, onCanvasClick);

  function setEnabled(on) {
    on = !!on; if (on === enabled) return;
    enabled = P.enabled = on;
    if (on) {
      everOn = true; snap = true; saved = { d: controls.enableDamping, m: controls.minDistance, p: controls.maxPolarAngle };
      controls.enabled = false; controls.enableDamping = false; controls.minDistance = 0; controls.maxPolarAngle = Math.PI;
      enabled = true; paused = false; prevX = prevY = null; requestLock();
      ctx.camera.near = 0.15; ctx.camera.updateProjectionMatrix();   // walking: walls right in front of the eye must not clip (log depth buffer)
    } else {
      ctx.transitRide?.onPlayerLeave?.();
      ctx.driving?.onPlayerLeave?.();
      exitLock(); endDrag(); fp = P.firstPerson = false; char.root.visible = true; controls.enabled = true; keys.clear(); closePrompt();
      if (saved) { controls.enableDamping = saved.d; controls.minDistance = saved.m; controls.maxPolarAngle = saved.p; }
      controls.target.set(pos.x, pos.y, pos.z);
      ctx.camera.near = 1; ctx.camera.updateProjectionMatrix();
    }
    group.visible = everOn;
    hint.style.display = on ? 'block' : 'none';
    updateLockHint();
    refreshLabel();
  }
  function toggleFirstPerson() {
    if (!enabled) return fp;
    fp = P.firstPerson = !fp; fpPitch = 0; snap = true; char.root.visible = !fp;
    return fp;
  }
  function toggleFly() {
    fly = !fly; P.mode = fly ? 'fly' : 'walk'; vy = 0; grounded = false; refreshLabel();
  }
  // ---- free-spot search (never leave the player inside / wedged between colliders) ----
  // refFeet: level the free-spot search works on (0 = street; the player's own level while unsticking underground / on a platform,
  // so a player stuck in a metro concourse or on an LRT platform is freed on that level, not lifted to the street)
  let refFeet = 0;
  const gY = (x, z) => Math.max(world.groundY(x, z, refFeet), world.supportY(x, z, refFeet, STEP));
  const clearAt = (x, z, r) => (refFeet === 0 || Math.abs(gY(x, z) - refFeet) < 1) && !world.waterAt(x, z, refFeet) && !world.hitBox(x, z, r, gY(x, z), HEIGHT, STEP);
  // strict = also at least 6 of 8 points 1.8 m around are clear, so the spot is not a closed pocket
  function openAt(x, z) {
    if (!clearAt(x, z, RADIUS + 0.15)) return false;
    let n = 0; for (let a = 0; a < 8; a++) if (clearAt(x + Math.cos(a * 0.7854) * 1.8, z + Math.sin(a * 0.7854) * 1.8, RADIUS)) n++;
    return n >= 6;
  }
  // flood fill on a 0.5 m grid (0.5 m clearance): can we get from (x,z) to the road (>= 6 m away) within 40 m?
  // dead: areas already searched without finding a road (cells of one search: { x, z, cells }); a start inside one of them gets the same answer
  function reaches(x, z, dead) {
    const ROAD = ctx.plan.LEVELS.road, S = 0.5, key = (i, j) => (i + 200) * 400 + (j + 200);
    for (const d of dead) if (d.cells.has(key(Math.round((x - d.x) / S), Math.round((z - d.z) / S)))) return false;
    const seen = new Set([key(0, 0)]), q = [[0, 0]]; let cut = false;
    for (let h = 0; h < q.length && q.length < 21000; h++) {
      const [i, j] = q[h], wx = x + i * S, wz = z + j * S;
      if (Math.hypot(i, j) * S >= 6 && Math.abs(world.groundY(wx, wz, refFeet) - ROAD) < 0.02) return true;
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const ni = i + di, nj = j + dj, k = key(ni, nj);
        if (seen.has(k)) continue;
        if (Math.hypot(ni, nj) * S > 40) { cut = true; continue; }
        seen.add(k);
        if (clearAt(x + ni * S, z + nj * S, 0.5)) q.push([ni, nj]);
      }
    }
    dead.push({ x, z, cells: new Set((cut ? q.filter(([i, j]) => Math.hypot(i, j) * S < 2) : q).map(([i, j]) => key(i, j))) });      // cut off at 40 m: a start further on may still get there
    return false;
  }
  /** nearest free spot around (x,z): rings of 0.5 m up to maxR, the (fx,fz) side first; roadOnly = road surface only */
  function findFree(x, z, fx = 0, fz = 0, maxR = 6, roadOnly = false, looseOnly = false) {
    const dead = [];
    const y0 = gY(x, z) + 1.0;
    const seen = (qx, qz) => { const dx = qx - x, dz = qz - z, L = Math.hypot(dx, dz); return L < 0.01 || world.rayBoxes(x, y0, z, dx / L, 0, dz / L, L) >= L; };
    const ok = (qx, qz, strict) => (!looseOnly || seen(qx, qz)) && (!roadOnly || Math.abs(world.groundY(qx, qz, refFeet) - ctx.plan.LEVELS.road) < 0.02) && (strict ? openAt(qx, qz) && reaches(qx, qz, dead) : clearAt(qx, qz, RADIUS + 0.1));
    const fa = fx || fz ? Math.atan2(fz, fx) : 0;
    for (const strict of looseOnly ? [false] : [true, false]) for (let r = 0; r <= maxR; r += 0.5) {
      const n = r === 0 ? 1 : Math.max(8, Math.round(r * 8));
      const cand = [];
      for (let i = 0; i < n; i++) {
        const ang = fa + (i / n) * 6.2832;
        let d = Math.abs(((i / n) * 6.2832 + Math.PI) % 6.2832 - Math.PI); // angular distance from facing side
        cand.push([d, x + Math.cos(ang) * r, z + Math.sin(ang) * r]);
      }
      cand.sort((p, q) => p[0] - q[0]);
      for (const c of cand) if (ok(c[1], c[2], strict)) return { x: c[1], z: c[2] };
    }
    return null;
  }
  function placeFree(p, fx, fz) {
    const q = findFree(p.x, p.z, fx, fz, 6);
    if (q) { p.x = q.x; p.z = q.z; return; }
    world.pushOut(p, RADIUS + 0.1);
    const q2 = findFree(p.x, p.z, fx, fz, 60);
    if (q2) { p.x = q2.x; p.z = q2.z; }
  }
  function leaveInteriors() {
    if (ctx.openInterior?.isInside) ctx.openInterior.exit();            // restores clip, colliders, ground override, registry (teleports out to the door)
    if (ctx.interior?.isInside) {                                       // room interior: async fade-out; cancel the door-exit teleport
      const restore = ctx.doorInteraction?.cancel?.();
      ctx.interior.exit();
      if (restore && !enabled) setEnabled(true);
    }
    ctx.interiorOnly = false; ctx.groundOverride = null;
  }
  function teleport(x, z, y, face) {
    hasSafe = false; safeT = 0;
    const H = ctx.plan.HALF - 2;
    x = THREE.MathUtils.clamp(+x || 0, -H, H); z = THREE.MathUtils.clamp(+z || 0, -H, H);
    if (face !== false) {
      ctx.transitRide?.onPlayerLeave?.();
      ctx.driving?.onPlayerLeave?.();
      leaveInteriors(); // a teleport while inside any interior first exits it cleanly
    }
    const p = { x, z };
    if (face === false) { P.teleportCount++; pos.set(p.x, y ?? world.groundY(p.x, p.z), p.z); vy = 0; grounded = y == null; snap = true; return pos; } // exact placement (interiors)
    // level of the destination: an explicit y > 2 means a deck; a point that is open water at grade but has a deck over it
    // (a bridge landmark) lands on the deck instead of being pushed to the bank; anything else is street level
    const lvl = (y != null && +y > 2 ? +y : world.waterAt(p.x, p.z, 0) ? (world.deckBelowY(p.x, p.z, 40) ?? 0) : 0);
    refFeet = lvl > 2 ? lvl : 0;
    if (world.waterAt(p.x, p.z, refFeet)) { // spiral outwards to the nearest dry spot
      search: for (let r = 4; r < 400; r += 4) for (let a = 0; a < 16; a++) {
        const qx = x + Math.cos(a / 16 * 6.283) * r, qz = z + Math.sin(a / 16 * 6.283) * r;
        if (!world.waterAt(qx, qz, refFeet)) { p.x = qx; p.z = qz; break search; }
      }
    }
    placeFree(p, face ? face[0] : 0, face ? face[1] : 0);
    pos.x = p.x; pos.z = p.z;
    // inside a hollow-building terrain hole groundY is the -40 kill floor: stand on the street slab / floor collider instead
    let g = gY(pos.x, pos.z);
    if (g < -30) g = ctx.terrainHeight(pos.x, pos.z);
    refFeet = 0;
    pos.y = y !== undefined && y !== null ? +y : fly ? g + 2 : g;
    vy = 0; grounded = y === undefined || y === null; snap = true; P.teleportCount++;
    return pos;
  }
  /** push out to the nearest free spot (keeps height); returns true if moved */
  function unstick(roadOnly = false) {
    const level = !roadOnly && (pos.y < -1 || pos.y > 2);   // underground / elevated: stay on this level
    refFeet = level ? pos.y : 0;
    // first a short local search without the 'reaches the road' test, so a player wedged inside a building is freed
    // inside it (next to the obstacle), never thrown out through a wall; then the wide search
    const near = roadOnly ? null : findFree(pos.x, pos.z, 0, 0, 2.5, false, true);
    const q = near || findFree(pos.x, pos.z, 0, 0, roadOnly ? 250 : level ? 12 : 40, roadOnly);
    if (!q) { refFeet = 0; return false; }
    pos.x = q.x; pos.z = q.z; pos.y = fly ? pos.y : gY(q.x, q.z); vy = 0; grounded = !fly; snap = true; stuckT = 0;
    refFeet = 0;
    return true;
  }
  let stuckT = 0;
  P.unstick = unstick; P.findFree = findFree;

  // ---------- input ----------
  const typing = (e) => e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.isContentEditable);
  window.addEventListener('keydown', (e) => {
    if (typing(e) || e.metaKey) return;
    const c = e.code;
    if (c === 'KeyV' && !e.repeat) { setEnabled(!enabled); return; }
    if (!enabled) return;
    if (c === 'Escape') { if (!isLocked()) { paused = true; prevX = prevY = null; updateLockHint(); } return; }
    if (c === 'KeyF' && !e.repeat) { if (!ctx.transitRide?.isRiding && !ctx.driving?.isDriving) toggleFly(); }
    else if (c === 'KeyG' && !e.repeat) { if (!ctx.transitRide?.isRiding && !ctx.driving?.isDriving) toggleFirstPerson(); }
    else if (c === 'KeyT' && !e.repeat) { e.preventDefault(); openPrompt(); }
    else if (c === 'KeyU' && !e.repeat) { if (!ctx.transitRide?.isRiding && !ctx.driving?.isDriving) unstick(true); }
    else if (c === 'Equal' || c === 'NumpadAdd') P.speed = Math.min(400, P.speed * 1.25);
    else if (c === 'Minus' || c === 'NumpadSubtract') P.speed = Math.max(10, P.speed / 1.25);
    else {
      keys.add(c);
      if (c === 'Space' || c.startsWith('Arrow') || c.startsWith('Control')) e.preventDefault();
    }
  });
  window.addEventListener('keyup', (e) => keys.delete(e.code));
  window.addEventListener('blur', () => keys.clear());

  // Right-drag orbit. Uses clientX/Y deltas (movementX is unreliable under pointer capture / scaled
  // displays) and window-level move/up so a lost capture or a mouse-up off-canvas cannot stick or kill the drag.
  const PITCH_MIN = -10 * Math.PI / 180, PITCH_MAX = 70 * Math.PI / 180;
  let dragMask = 2, drag = false, lastX = 0, lastY = 0, dragId = -1;
  const inUI = (t) => t && t.closest && t.closest('#ui-root');
  const endDrag = () => { if (drag) { drag = false; try { dom.releasePointerCapture(dragId); } catch (_) {} } };
  dom.addEventListener('pointerdown', (e) => {
    if (!enabled || (e.button !== 2 && e.button !== 0) || inUI(e.target)) return;
    // inside an open interior its manager mirrors real left-drags as synthetic right-drags: ignore the real one
    if (e.isTrusted && e.button === 0 && ctx.openInterior?.isInside) return;
    dragMask = e.button === 2 ? 2 : 1;
    drag = true; lastX = e.clientX; lastY = e.clientY; dragId = e.pointerId;
    e.preventDefault(); // no pointer capture here: it must not interfere with requestPointerLock on the same press
  });
  window.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const syn = !e.isTrusted; // synthetic drags (open-interior manager) carry movementX/Y only
    if (!enabled || (!syn && !(e.buttons & dragMask))) { endDrag(); return; }
    const mx = syn ? e.movementX : e.clientX - lastX, my = syn ? e.movementY : e.clientY - lastY;
    yaw -= mx * 0.005;
    if (fp || ctx.transitRide?.isRiding || ctx.driving?.isDriving) fpPitch = THREE.MathUtils.clamp(fpPitch - my * 0.005, -FP_LIM, FP_LIM);
    else pitch = THREE.MathUtils.clamp(pitch + my * 0.005, PITCH_MIN, PITCH_MAX);
    lastX = e.clientX; lastY = e.clientY;
  });
  window.addEventListener('pointerup', (e) => { if (drag) endDrag(); });
  window.addEventListener('pointercancel', endDrag);
  window.addEventListener('blur', endDrag);
  window.addEventListener('contextmenu', (e) => { if (enabled && !inUI(e.target)) e.preventDefault(); }, true);
  // Wheel: trackpad two-finger swipe (deltaX / shift+wheel = orbit yaw, deltaY = zoom), mouse wheel = zoom.
  const unit = (e, d) => d * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? window.innerHeight : 1);
  const zoomBy = (f) => { distWant = THREE.MathUtils.clamp(distWant * f, 4, 120); };
  dom.addEventListener('wheel', (e) => {
    if (!enabled || inUI(e.target)) return;
    e.preventDefault(); e.stopPropagation();
    let dx = unit(e, e.deltaX), dy = unit(e, e.deltaY);
    if (e.ctrlKey) { if (!fp) zoomBy(Math.exp(THREE.MathUtils.clamp(dy, -50, 50) * 0.01)); return; } // pinch
    if (e.shiftKey && dx === 0) { dx = dy; dy = 0; }
    dx = THREE.MathUtils.clamp(dx, -200, 200); dy = THREE.MathUtils.clamp(dy, -200, 200);
    if (dx) yaw -= dx * 0.005;
    if (dy && !fp) zoomBy(Math.exp(dy * 0.0012));
  }, { passive: false });
  // Safari trackpad pinch
  let gScale = 1;
  for (const n of ['gesturestart', 'gesturechange', 'gestureend']) dom.addEventListener(n, (e) => {
    if (!enabled) return;
    e.preventDefault();
    if (n === 'gesturestart') gScale = 1;
    else if (n === 'gesturechange' && e.scale && !fp) { zoomBy(gScale / e.scale); gScale = e.scale; }
  }, { passive: false });

  // ---------- movement ----------
  function tryMove(dx, dz) {
    const nx = pos.x + dx, nz = pos.z + dz;
    if (fly) { pos.x = nx; pos.z = nz; return; }
    if (world.waterAt(nx, nz, pos.y)) return;
    if (world.hitBox(nx, nz, RADIUS, pos.y, HEIGHT, STEP)) return;
    const g = Math.max(world.groundY(nx, nz, pos.y), world.supportY(nx, nz, pos.y, STEP));
    if (g - pos.y > STEP) return;
    pos.x = nx; pos.z = nz;
  }

  const fwd = new THREE.Vector3(), rgt = new THREE.Vector3(), tmp = new THREE.Vector3();
  const lastSafe = new THREE.Vector3(); let hasSafe = false, safeT = 0;
  function update(dt, elapsed) {
    if (!enabled) return;
    if (ctx.transitRide?.isRiding || ctx.driving?.isDriving) { refreshLabel(); return; }
    dt = Math.min(dt, 0.1);
    const k = (c) => keys.has(c);
    const sprint = k('ShiftLeft') || k('ShiftRight');
    yaw += ((k('ArrowLeft') ? 1 : 0) - (k('ArrowRight') ? 1 : 0)) * 1.8 * dt;
    if (fp) fpPitch = THREE.MathUtils.clamp(fpPitch + ((k('ArrowUp') ? 1 : 0) - (k('ArrowDown') ? 1 : 0)) * 1.0 * dt, -FP_LIM, FP_LIM);
    else pitch = THREE.MathUtils.clamp(pitch + ((k('ArrowDown') ? 1 : 0) - (k('ArrowUp') ? 1 : 0)) * 1.0 * dt, PITCH_MIN, PITCH_MAX);
    // camera-relative axes (camera sits at +sin(yaw), +cos(yaw) from the player)
    fwd.set(-Math.sin(yaw), 0, -Math.cos(yaw)); rgt.set(-fwd.z, 0, fwd.x);
    let ix = (k('KeyD') ? 1 : 0) - (k('KeyA') ? 1 : 0);
    let iz = (k('KeyW') ? 1 : 0) - (k('KeyS') ? 1 : 0);
    const il = Math.hypot(ix, iz);
    let hspeed = 0;
    if (il > 0) {
      ix /= il; iz /= il;
      const sp = (fly ? P.speed : P.walkSpeed) * (sprint ? SPRINT : 1);
      const mx = (fwd.x * iz + rgt.x * ix) * sp, mz = (fwd.z * iz + rgt.z * ix) * sp;
      hspeed = sp;
      const x0 = pos.x, z0 = pos.z;
      const n = Math.max(1, Math.ceil(sp * dt / 0.35));
      for (let s = 0; s < n; s++) { tryMove(mx * dt / n, 0); tryMove(0, mz * dt / n); }
      if (!fly && Math.hypot(pos.x - x0, pos.z - z0) < 0.15 * sp * dt) stuckT += dt; else stuckT = 0;
      if (!fp) facing = lerpAngle(facing, Math.atan2(mx, mz), 1 - Math.exp(-dt * 14));
    }
    else stuckT = 0;
    if (!fly && !(ctx.openInterior?.isInside || ctx.interior?.isInside) && (stuckT > 3 || world.hitBox(pos.x, pos.z, RADIUS * 0.8, pos.y, HEIGHT, STEP)) && !unstick()) stuckT = 0;
    // vertical
    if (fly) {
      const up = (k('Space') ? 1 : 0) - (k('ControlLeft') || k('ControlRight') ? 1 : 0);
      const y0 = pos.y;
      pos.y += up * P.speed * (sprint ? SPRINT : 1) * dt;
      let floor = world.floorY(pos.x, pos.z) + 0.2;   // terrain, or the hole floor (hollow stations)
      const deck = world.deckBelowY(pos.x, pos.z, y0); if (deck !== null && deck + 0.2 > floor) floor = deck + 0.2;   // flying down onto a deck lands on it
      if (pos.y < floor) pos.y = floor;
      const ceil = world.ceilingY(pos.x, pos.z, y0); if (ceil !== Infinity) pos.y = Math.min(pos.y, Math.max(y0, ceil - HEIGHT));   // the deck underside is a ceiling
      grounded = false; vy = 0;
    } else {
      const g = Math.max(world.groundY(pos.x, pos.z, pos.y), world.supportY(pos.x, pos.z, pos.y, STEP));
      if (grounded && k('Space')) { vy = JUMP_V; grounded = false; }
      if (grounded) {
        if (pos.y - g <= 0.5) pos.y = g; else { grounded = false; vy = 0; }
      }
      if (!grounded) {
        vy -= GRAV * dt; pos.y += vy * dt;
        if (pos.y <= g && vy <= 0) { pos.y = g; vy = 0; grounded = true; }
      }
    }
    // safety net: nothing walkable is deeper than the metro platforms (-12). Falling below -30 means a hole without a floor
    // (or an interior that lost its ground): put the player back where they last stood firmly, outside any interior.
    if (!fly && grounded && pos.y > -30 && !(ctx.openInterior?.isInside || ctx.interior?.isInside)) { safeT += dt; if (safeT > 0.5) { safeT = 0; lastSafe.set(pos.x, pos.y, pos.z); hasSafe = true; } }
    if (!fly && pos.y < -30) {
      if (ctx.openInterior?.isInside || ctx.interior?.isInside) leaveInteriors();
      if (hasSafe) { pos.copy(lastSafe); vy = 0; grounded = true; snap = true; stuckT = 0; }
      else teleport(pos.x, pos.z);
      console.warn('[player] fell below the world at', pos.x.toFixed(1), pos.z.toFixed(1), '- restored');
    }
    // keep inside the world
    const H = ctx.plan.HALF - 1; pos.x = Math.max(-H, Math.min(H, pos.x)); pos.z = Math.max(-H, Math.min(H, pos.z));

    // character visuals
    moveAmt += ((il > 0 ? 1 : 0) - moveAmt) * (1 - Math.exp(-dt * 10));
    phase += dt * (hspeed > 0 ? Math.min(hspeed, 18) * 1.5 : 4);
    char.pose(group, pos, facing, phase, moveAmt * (grounded || fly ? 1 : 0.3), grounded, fly, elapsed);

    if (fp) facing = yaw + Math.PI;
    // camera
    if (fp) {
      camera.position.set(pos.x, pos.y + EYE, pos.z);
      const cf = Math.cos(fpPitch);
      camera.lookAt(pos.x - Math.sin(yaw) * cf, pos.y + EYE + Math.sin(fpPitch), pos.z - Math.cos(yaw) * cf);
      snap = false; controls.target.copy(pos); group.visible = true; refreshLabel();
      return;
    }
    pivot.set(pos.x, pos.y + 1.5, pos.z);
    if (snap) pivotS.copy(pivot); else pivotS.lerp(pivot, 1 - Math.exp(-dt * 14));
    const cp = Math.cos(pitch);
    tmp.set(Math.sin(yaw) * cp, Math.sin(pitch), Math.cos(yaw) * cp);
    let want = distWant;
    const hit = world.rayBoxes(pivotS.x, pivotS.y, pivotS.z, tmp.x, tmp.y, tmp.z, want + 0.5);
    if (hit < want + 0.5) want = Math.max(0.8, hit - 0.5);
    if (snap || want < dist) dist = want; else dist += (want - dist) * (1 - Math.exp(-dt * 5));
    camera.position.copy(pivotS).addScaledVector(tmp, dist);
    const floorY = Math.max(world.groundY(camera.position.x, camera.position.z, pos.y + 1.5), world.floorY(camera.position.x, camera.position.z)) + 0.6;   // the deck the player stands on, not one far above
    if (camera.position.y < floorY) camera.position.y = floorY;
    const ceilY = world.ceilingY(camera.position.x, camera.position.z, pos.y);   // camera behind a player under a bridge stays below the deck
    if (ceilY !== Infinity && pivotS.y < ceilY && camera.position.y > ceilY - 0.1) camera.position.y = ceilY - 0.1;
    camera.lookAt(pivotS);
    snap = false;
    controls.target.copy(pos); // keeps the sun/shadow frustum (main.js) centred on the player
    group.visible = true;
    refreshLabel();
  }
  ctx.onUpdate(update);

  teleport(0, 60);
  if (new URLSearchParams(location.search).has('player')) setEnabled(true);
  return P;
}

function lerpAngle(a, b, t) {
  let d = ((b - a + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;
  return a + d * t;
}
