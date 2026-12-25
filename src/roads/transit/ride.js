// =====================================================================
//  Rideable LRT & Metro System — buildTransitRide(ctx)
//  - Detects player waiting on any LRT or Metro station platform
//  - Dynamic LRT platform-edge safety barrier (while waiting) & walkable
//    floor bridge (when doors open) so players NEVER fall off the edge
//  - Seamless walk-in boarding & walk-out alighting on LRT + E-key/HUD
//    boarding & alighting on both LRT and Metro
//  - 4 camera modes while riding: Cabin Walk (WASD + 360° look),
//    Window Seat, Front Cab panoramic view, and Exterior Chase
//  - LRT offers unobstructed elevated city views; Metro shows dark
//    streaking tunnel walls between stations and real hollow stations
//    when docking.
// =====================================================================
import { S, nameOf } from '../../core/i18n.js';
import { getColliders } from '../../core/colliders.js';
import { evalLrtTrain, CAR_PITCH } from './trains.js';
import {
  createMetroSchedule, evalMetroTrain, nextMetroAt,
  METRO_YT, METRO_YP,
} from './metroSchedule.js';
import { createDetailedTrain, createTunnelSleeve, CABIN_SPECS } from './cabin.js';
import { createTransitAudio } from './audio.js';
import { createWorldQuery } from '../../player/collision.js';

const CAR_OFFSETS_LRT = [-CAR_PITCH, 0, CAR_PITCH];
const CAR_OFFSETS_METRO = [-18.4, 0, 18.4];
const EDGE_COL_ID = 'transit_ride_lrt_edge';

/**
 * Sample guideway path P at distance sc with a guaranteed unit tangent (tx, tz),
 * even at folded non-loop terminal U-turn vertices where P.at(sc) has tx=0, tz=0.
 */
function safePathAt(P, sc, dir = 1) {
  const L = P.L;
  const s = ((sc % L) + L) % L;
  const p = P.at(s);
  let tx = p.tx, tz = p.tz;
  if (Math.hypot(tx, tz) < 0.25) {
    const pA = P.at((((s + 12 * dir) % L) + L) % L);
    const pB = P.at((((s - 12 * dir) % L) + L) % L);
    let dx = pA.x - p.x, dz = pA.z - p.z;
    let d = Math.hypot(dx, dz);
    if (d < 0.5) {
      dx = p.x - pB.x; dz = p.z - pB.z;
      d = Math.hypot(dx, dz);
    }
    if (d >= 0.5) {
      tx = (dx / d) * dir;
      tz = (dz / d) * dir;
    } else {
      tx = 1; tz = 0;
    }
  }
  return { x: p.x, z: p.z, h: p.h, tx, tz, dh: p.dh || 0 };
}

/** Build an axis-aligned collider box in world XZ from platform-local (along0..along1, lat0..lat1). */
function platLocalBox(plat, a0, a1, l0, l1, y0, y1, role) {
  const c0x = plat.x + plat.fx * a0 + plat.rx * l0;
  const c0z = plat.z + plat.fz * a0 + plat.rz * l0;
  const c1x = plat.x + plat.fx * a1 + plat.rx * l0;
  const c1z = plat.z + plat.fz * a1 + plat.rz * l0;
  const c2x = plat.x + plat.fx * a0 + plat.rx * l1;
  const c2z = plat.z + plat.fz * a0 + plat.rz * l1;
  const c3x = plat.x + plat.fx * a1 + plat.rx * l1;
  const c3z = plat.z + plat.fz * a1 + plat.rz * l1;
  return {
    minX: Math.min(c0x, c1x, c2x, c3x),
    maxX: Math.max(c0x, c1x, c2x, c3x),
    minZ: Math.min(c0z, c1z, c2z, c3z),
    maxZ: Math.max(c0z, c1z, c2z, c3z),
    y0,
    y1,
    role,
  };
}

export function buildTransitRide(ctx) {
  const { THREE, camera, controls, plan } = ctx;
  const runtime = ctx.transitRuntime;
  if (!runtime || !plan.transit) return;

  const world = createWorldQuery(ctx);
  const colliders = getColliders(ctx);
  const metroSchedule = createMetroSchedule(plan);
  const audio = createTransitAudio();

  // Build detailed 3-car walk-in trains (hidden until player waits on platform or rides -> 0 overview draw calls)
  const lrtCabin = createDetailedTrain(THREE, 'lrt');
  const metroCabin = createDetailedTrain(THREE, 'metro');
  const tunnelSleeve = createTunnelSleeve(THREE);

  const rideGroup = new THREE.Group();
  rideGroup.name = 'transitRide';
  rideGroup.add(lrtCabin.root, metroCabin.root, tunnelSleeve.root);
  ctx.addLayer('transitRide', rideGroup, true);

  ctx.onTimeChange((c) => {
    const nf = c.nightFactor || 0;
    lrtCabin.setNightFactor(nf);
    metroCabin.setNightFactor(nf);
  });

  // ---------- Precompute LRT platform zones (one per station × side per line, including terminal both sides) ----------
  const lrtPlatforms = [];
  for (const entry of runtime.lrtLines) {
    const { line, P, trains } = entry;
    const seen = new Set();
    const stopCountBySt = new Map();
    for (const tr of trains) {
      for (const st of tr.tl.stops) {
        if (!st.station) continue;
        stopCountBySt.set(st.station.id, (stopCountBySt.get(st.station.id) || 0) + 1);
      }
    }
    for (const tr of trains) {
      for (let si = 0; si < tr.tl.stops.length; si++) {
        const stop = tr.tl.stops[si];
        if (!stop.station) continue;
        const stopSc = tr.dir > 0 ? stop.s : (((P.L - stop.s) % P.L) + P.L) % P.L;
        const p = safePathAt(P, stopSc, tr.dir);
        const fx = p.tx * tr.dir;
        const fz = p.tz * tr.dir;
        const rx = -fz;
        const rz = fx;
        const addSide = (sideSign) => {
          const srx = rx * sideSign, srz = rz * sideSign;
          const key = `${line.id}:${stop.station.id}:${tr.dir}:${Math.round(stopSc)}:${sideSign}`;
          if (seen.has(key)) return;
          seen.add(key);
          lrtPlatforms.push({
            entry,
            line,
            P,
            station: stop.station,
            dir: tr.dir,
            stopSc,
            stopTlS: stop.s,
            stopIdx: si,
            x: p.x,
            z: p.z,
            h: p.h,
            platY: p.h + 0.95,
            fx,
            fz,
            rx: srx,
            rz: srz,
            mirroredTerminal: sideSign < 0,
          });
        };
        addSide(1);
        // On non-loop terminal stations (stop appears only once per cycle), register the opposite platform side too
        if (!line.loop && (si === 0 || Math.abs(stop.s - P.L * 0.5) < 25)) {
          addSide(-1);
        }
      }
    }
  }

  // Reusable evaluation scratch objects (zero per-frame allocations)
  const _ev = {};
  const _ev2 = {};
  const _mEv = {};

  let simTime = 0;
  function getSimTime() {
    return simTime + (ctx.transitTimeOffset || 0);
  }

  // Find next / currently docked LRT train for a specific platform stop
  function findNextLrt(plat, now) {
    let bestTrain = null;
    let bestWait = Infinity;
    let bestDoor = 0;
    let bestCanBoard = false;
    let bestDist = Infinity;
    let bestState = 'move';
    let bestNextSt = null;
    let bestCurSt = null;
    let bestTimeToDepart = 0;

    const L = plat.P.L;
    for (const tr of plat.entry.trains) {
      if (tr.dir !== plat.dir) continue;
      evalLrtTrain(tr, now, _ev);

      const ds = (((plat.stopTlS - _ev.s) % L) + L) % L;
      const distDirect = Math.min(ds, L - ds);

      const atThisStop = _ev.state === 'dwell' && distDirect < 6;
      if (atThisStop) {
        bestTrain = tr;
        bestWait = 0;
        bestDoor = _ev.doorOpen;
        bestCanBoard = _ev.canBoard;
        bestDist = distDirect;
        bestState = 'dwell';
        bestNextSt = _ev.nextStation;
        bestCurSt = _ev.curStation;
        bestTimeToDepart = _ev.timeToDepart;
        break;
      }

      const tl = tr.tl;
      let segWait = Infinity;
      const dwellSeg = tl.segs.find((sg) => !sg.run && sg.stopIdx === plat.stopIdx);
      if (dwellSeg) {
        segWait = dwellSeg.t0 - _ev.tt;
        if (segWait < 0) segWait += tl.total;
      }
      if (segWait < bestWait) {
        bestWait = segWait;
        bestTrain = tr;
        bestDoor = 0;
        bestCanBoard = false;
        bestDist = distDirect;
        bestState = _ev.state;
        bestNextSt = _ev.nextStation;
        bestCurSt = _ev.curStation;
        bestTimeToDepart = 0;
      }
    }

    return {
      train: bestTrain,
      wait: bestWait,
      doorOpen: bestDoor,
      canBoard: bestCanBoard,
      dist: bestDist,
      state: bestState,
      curStation: bestCurSt,
      nextStation: bestNextSt,
      timeToDepart: bestTimeToDepart,
    };
  }

  // ---------- Dynamic LRT platform edge safety barrier / boarding floor bridge ----------
  let lastEdgeColKey = '';
  function syncLrtEdgeColliders(ap) {
    if (!ap || ap.mode !== 'lrt' || !ap.plat) {
      if (lastEdgeColKey) {
        colliders.removeSet(EDGE_COL_ID);
        lastEdgeColKey = '';
      }
      return;
    }
    const plat = ap.plat;
    const key = `${plat.line.id}:${plat.station.id}:${plat.dir}:${plat.mirroredTerminal ? -1 : 1}:${ap.canBoard ? 1 : 0}`;
    if (key === lastEdgeColKey) return;
    lastEdgeColKey = key;

    const py = plat.platY;
    const boxes = [];
    if (ap.canBoard && !plat.mirroredTerminal) {
      // Doors open: solid walkable floor bridge from platform edge across gap into the 3-car train!
      boxes.push(platLocalBox(plat, -21.0, 21.0, 0.45, 3.85, py - 0.6, py, 'floor'));
      // Opposite side carriage wall + end stops so player cannot walk through the far side of the train
      boxes.push(platLocalBox(plat, -21.5, 21.5, 0.15, 0.55, py, py + 2.4, 'wall'));
      boxes.push(platLocalBox(plat, -21.8, -21.0, 0.45, 3.65, py, py + 2.4, 'wall'));
      boxes.push(platLocalBox(plat, 21.0, 21.8, 0.45, 3.65, py, py + 2.4, 'wall'));
      // Track-edge guard beyond the 3-car train ends
      boxes.push(platLocalBox(plat, -38.0, -21.0, 3.15, 3.62, py, py + 2.2, 'wall'));
      boxes.push(platLocalBox(plat, 21.0, 38.0, 3.15, 3.62, py, py + 2.2, 'wall'));
    } else {
      // If doors just closed while player stood on the threshold, nudge them safely back onto the platform
      if (ctx.player && ap.lat < 4.25) {
        const push = 4.35 - ap.lat;
        ctx.player.position.x += plat.rx * push;
        ctx.player.position.z += plat.rz * push;
        ctx.player.position.y = py;
        ctx.player.resetMotion?.();
      }
      // Waiting / doors closed: continuous invisible safety edge guard so player cannot fall off the platform
      boxes.push(platLocalBox(plat, -38.0, 38.0, 3.15, 3.62, py, py + 2.2, 'wall'));
    }
    colliders.addSet(EDGE_COL_ID, boxes);
  }

  // ---------- Detailed train placement helpers ----------
  function placeLrtCabin(train, ev) {
    const P = train.P;
    const L = P.L;
    const dir = train.dir;
    lrtCabin.setLineColor(train.line.color);
    lrtCabin.setDoors(0, ev.doorOpen);

    let midHeading = 0;
    let midX = 0, midY = 0, midZ = 0;

    for (let ci = 0; ci < 3; ci++) {
      const sc = (((ev.sc0 + CAR_OFFSETS_LRT[ci] * dir) % L) + L) % L;
      const p = safePathAt(P, sc, dir);
      const fx = p.tx * dir;
      const fz = p.tz * dir;
      const rx = -fz;
      const rz = fx;
      const cx = p.x + rx * 1.9;
      const cz = p.z + rz * 1.9;
      const cy = p.h + 0.45;

      const pAhead = P.at((((sc + 3 * dir) % L) + L) % L);
      const pBehind = P.at((((sc - 3 * dir) % L) + L) % L);
      const pitchZ = Math.atan2(pAhead.h - pBehind.h, 6);

      const ang = Math.atan2(-fz, fx);
      const carObj = lrtCabin.cars[ci].car;
      carObj.rotation.order = 'YXZ';
      carObj.position.set(cx, cy, cz);
      carObj.rotation.set(0, ang, pitchZ);

      if (ci === 1) {
        midHeading = ang;
        midX = cx; midY = cy; midZ = cz;
      }
    }

    const terminus = getLrtTerminus(train, ev);
    lrtCabin.updateDisplay({
      lineId: train.line.id,
      lineColor: train.line.color,
      curStation: ev.curStation,
      nextStation: ev.nextStation,
      terminus,
      state: ev.state,
      doorOpen: ev.doorOpen,
    });
    lrtCabin.root.visible = true;
    return { x: midX, y: midY, z: midZ, heading: midHeading };
  }

  function placeMetroCabin(train, ev) {
    const lineColor = metroSchedule.line?.color || '#d6336c';
    const lineId = metroSchedule.line?.id || 'M1';
    metroCabin.setLineColor(lineColor);
    metroCabin.setDoors(0, ev.doorOpen);

    const dir = ev.dir;
    const zTrack = ev.z;
    const baseY = METRO_YT + 0.3;
    const ang = dir > 0 ? 0 : Math.PI;

    for (let ci = 0; ci < 3; ci++) {
      const cx = ev.u + CAR_OFFSETS_METRO[ci] * dir;
      const carObj = metroCabin.cars[ci].car;
      carObj.rotation.order = 'YXZ';
      carObj.position.set(cx, baseY, zTrack);
      carObj.rotation.set(0, ang, 0);
    }

    const sts = metroSchedule.stations;
    const terminus = dir > 0 ? sts[sts.length - 1] : sts[0];
    metroCabin.updateDisplay({
      lineId,
      lineColor,
      curStation: ev.curStation,
      nextStation: ev.nextStation,
      terminus,
      state: ev.state,
      doorOpen: ev.doorOpen,
    });
    metroCabin.root.visible = true;

    let minDist = Infinity;
    for (let i = 0; i < sts.length; i++) {
      const d = Math.abs(ev.u - sts[i].u);
      if (d < minDist) minDist = d;
    }
    const showSleeve = riding && riding.mode === 'metro' && minDist >= 74;
    tunnelSleeve.update(ev.u, dir, ev.u, METRO_YT, zTrack, showSleeve);

    return { x: ev.u, y: baseY, z: zTrack, heading: ang, minDist };
  }

  function getLrtTerminus(train, ev) {
    const line = train.line;
    if (line.loop) {
      return train.dir > 0
        ? { names: { zh: '外环方向', en: 'Outer Loop', ja: '外回り' } }
        : { names: { zh: '内环方向', en: 'Inner Loop', ja: '内回り' } };
    }
    const sts = train.P.stations || runtime.lrtLines.find((e) => e.line.id === line.id)?.stations || [];
    if (!sts.length) return ev.nextStation;
    const halfL = train.P.L * 0.5;
    return ev.s < halfL ? sts[sts.length - 1] : sts[0];
  }

  // ---------- Riding & Platform Waiting State ----------
  let activePlatform = null;
  let riding = null;
  let detailedLrtTrain = null;
  let detailedMetroTrain = null;
  let lastPlatDoorState = false;
  let walkInCooldown = 0; // brief cooldown after walking out so player isn't immediately sucked back in
  let toastTimer = 0;

  function showToast(msg, dur = 2.6) {
    toastTimer = dur;
    toastEl.textContent = msg;
    toastEl.style.opacity = '1';
  }

  // ---------- HUD UI ----------
  const uiRoot = document.getElementById('ui-root') || document.body;
  const styleEl = document.createElement('style');
  styleEl.textContent = `
    #mt-transit-wait, #mt-transit-ride {
      position: fixed; left: 50%; transform: translateX(-50%);
      z-index: 65; pointer-events: auto; display: none;
      font-family: system-ui, "Noto Sans SC", "Noto Sans JP", sans-serif;
      color: #f0f5fa;
      background: rgba(14, 21, 32, 0.88);
      border: 1px solid rgba(255, 255, 255, 0.16);
      border-radius: 12px;
      box-shadow: 0 10px 28px rgba(0, 0, 0, 0.42);
      padding: 10px 14px;
      user-select: none;
    }
    #mt-transit-wait { bottom: 44px; min-width: 310px; max-width: 92vw; }
    #mt-transit-ride { bottom: 16px; min-width: 440px; max-width: 94vw; }
    .mt-tr-row { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
    .mt-tr-badge {
      font-weight: 800; font-size: 12px; letter-spacing: 0.4px;
      padding: 3px 8px; border-radius: 6px; color: #fff; flex-shrink: 0;
    }
    .mt-tr-title { font-weight: 700; font-size: 14px; color: #ffffff; }
    .mt-tr-sub { font-size: 12px; color: #a8bdd2; }
    .mt-tr-status { font-size: 13px; font-weight: 600; color: #ffd666; margin-left: auto; }
    .mt-tr-status.open { color: #52e59b; }
    .mt-tr-actions { display: flex; align-items: center; gap: 6px; margin-top: 8px; flex-wrap: wrap; }
    .mt-tr-btn {
      appearance: none; border: 1px solid rgba(255,255,255,0.18);
      background: rgba(255,255,255,0.08); color: #eef5fc;
      font-size: 12px; font-weight: 600; padding: 5px 10px;
      border-radius: 7px; cursor: pointer; transition: background .15s, border-color .15s;
    }
    .mt-tr-btn:hover { background: rgba(255,255,255,0.18); }
    .mt-tr-btn.active { background: rgba(68, 168, 255, 0.32); border-color: #66b8ff; color: #fff; }
    .mt-tr-btn.primary { background: #1e9e5c; border-color: #36c97c; color: #fff; }
    .mt-tr-btn.primary:hover { background: #26b56b; }
    .mt-tr-sep { width: 1px; height: 18px; background: rgba(255,255,255,0.16); margin: 0 2px; }
    .mt-tr-speed { font-variant-numeric: tabular-nums; font-size: 12px; color: #9ec5ea; font-weight: 700; margin-left: auto; }
    #mt-transit-toast {
      position: fixed; left: 50%; top: 68px; transform: translateX(-50%);
      z-index: 70; pointer-events: none; opacity: 0; transition: opacity .35s;
      background: rgba(14, 21, 32, 0.88); color: #fff;
      border: 1px solid rgba(255,255,255,0.18); border-radius: 10px;
      padding: 7px 16px; font-size: 13px; font-weight: 600;
      font-family: system-ui, "Noto Sans SC", "Noto Sans JP", sans-serif;
    }
  `;
  document.head.appendChild(styleEl);

  const waitEl = document.createElement('div');
  waitEl.id = 'mt-transit-wait';
  waitEl.innerHTML = `
    <div class="mt-tr-row">
      <span class="mt-tr-badge" data-k="badge">L1</span>
      <div>
        <div class="mt-tr-title" data-k="station"></div>
        <div class="mt-tr-sub" data-k="dir"></div>
      </div>
      <div class="mt-tr-status" data-k="status"></div>
    </div>
    <div class="mt-tr-actions">
      <button class="mt-tr-btn primary" data-act="board" style="display:none">${S('E 上车', 'E Board', 'E 乗車')}</button>
      <button class="mt-tr-btn" data-act="ff" style="display:none">${S('R 快进等车', 'R Fast-forward', 'R 待ち時間スキップ')}</button>
      <span class="mt-tr-sub" data-k="tip" style="margin-left:auto"></span>
    </div>
  `;
  uiRoot.appendChild(waitEl);

  const rideEl = document.createElement('div');
  rideEl.id = 'mt-transit-ride';
  rideEl.innerHTML = `
    <div class="mt-tr-row">
      <span class="mt-tr-badge" data-k="badge">L1</span>
      <div>
        <div class="mt-tr-title" data-k="route"></div>
        <div class="mt-tr-sub" data-k="sub"></div>
      </div>
      <div class="mt-tr-speed" data-k="speed">0 km/h</div>
    </div>
    <div class="mt-tr-actions">
      <button class="mt-tr-btn" data-cam="cabin">${S('车厢漫步', 'Cabin', '車内')}</button>
      <button class="mt-tr-btn" data-cam="window">${S('靠窗观景', 'Window', '窓側')}</button>
      <button class="mt-tr-btn" data-cam="front">${S('车头全景', 'Front Cab', '先頭')}</button>
      <button class="mt-tr-btn" data-cam="chase">${S('车外跟随', 'Chase', '外部')}</button>
      <span class="mt-tr-sep"></span>
      <button class="mt-tr-btn" data-act="auto">${S('下一站下车', 'Auto-alight', '次駅で降車')}</button>
      <button class="mt-tr-btn" data-act="mute">${S('音效：开', 'Sound: On', '音声：ON')}</button>
      <button class="mt-tr-btn primary" data-act="alight" style="display:none;margin-left:auto">${S('E 下车', 'E Alight', 'E 降車')}</button>
    </div>
  `;
  uiRoot.appendChild(rideEl);

  const toastEl = document.createElement('div');
  toastEl.id = 'mt-transit-toast';
  uiRoot.appendChild(toastEl);

  const wBadge = waitEl.querySelector('[data-k="badge"]');
  const wStation = waitEl.querySelector('[data-k="station"]');
  const wDir = waitEl.querySelector('[data-k="dir"]');
  const wStatus = waitEl.querySelector('[data-k="status"]');
  const wTip = waitEl.querySelector('[data-k="tip"]');
  const wBoardBtn = waitEl.querySelector('[data-act="board"]');
  const wFfBtn = waitEl.querySelector('[data-act="ff"]');

  const rBadge = rideEl.querySelector('[data-k="badge"]');
  const rRoute = rideEl.querySelector('[data-k="route"]');
  const rSub = rideEl.querySelector('[data-k="sub"]');
  const rSpeed = rideEl.querySelector('[data-k="speed"]');
  const rAlightBtn = rideEl.querySelector('[data-act="alight"]');
  const rAutoBtn = rideEl.querySelector('[data-act="auto"]');
  const rMuteBtn = rideEl.querySelector('[data-act="mute"]');
  const rCamBtns = Array.from(rideEl.querySelectorAll('[data-cam]'));

  let lastWaitKey = '';
  let lastRideKey = '';

  // ---------- Actions: Fast-forward wait, Board, Alight, Camera switch ----------
  function fastForward() {
    if (riding || !activePlatform || activePlatform.canBoard) return false;
    const wait = activePlatform.wait;
    if (!Number.isFinite(wait) || wait <= 4) return false;
    const jump = Math.max(0, wait - 2.5);
    ctx.transitTimeOffset = (ctx.transitTimeOffset || 0) + jump;
    showToast(S('列车即将进站…', 'Train approaching…', 'まもなく電車が参ります…'), 2.0);
    return true;
  }

  function setCameraMode(mode) {
    if (!riding) return false;
    const valid = ['cabin', 'window', 'front', 'chase'];
    if (!valid.includes(mode)) return false;
    riding.camMode = mode;
    const p = ctx.player;
    const spec = CABIN_SPECS[riding.mode];
    if (mode === 'window') {
      riding.localZ = -spec.hw + 0.56;
      p.setYaw(riding.prevHeading + Math.PI);
      p.setPitch?.(0);
    } else if (mode === 'front') {
      p.setYaw(riding.prevHeading - Math.PI * 0.5);
      p.setPitch?.(-0.04);
    } else if (mode === 'cabin') {
      riding.localZ = 0;
    }
    syncCamButtons();
    return true;
  }

  function cycleCameraMode() {
    if (!riding) return;
    const order = ['cabin', 'window', 'front', 'chase'];
    const idx = (order.indexOf(riding.camMode) + 1) % order.length;
    setCameraMode(order[idx]);
  }

  function syncCamButtons() {
    if (!riding) return;
    for (const b of rCamBtns) {
      b.classList.toggle('active', b.dataset.cam === riding.camMode);
    }
    rAutoBtn.classList.toggle('active', !!riding.autoAlight);
    rMuteBtn.textContent = audio.isMuted()
      ? S('音效：关', 'Sound: Off', '音声：OFF')
      : S('音效：开', 'Sound: On', '音声：ON');
  }

  function board(opts = null) {
    if (riding || !activePlatform || !activePlatform.canBoard || !activePlatform.train) return false;
    const ap = activePlatform;
    const p = ctx.player;
    if (!p || !p.enabled) return false;

    const now = getSimTime();
    let ev, heading;
    if (ap.mode === 'lrt') {
      evalLrtTrain(ap.train, now, _ev);
      ev = _ev;
      const pose = placeLrtCabin(ap.train, ev);
      heading = pose.heading;
    } else {
      evalMetroTrain(ap.train, now, _mEv);
      ev = _mEv;
      const pose = placeMetroCabin(ap.train, ev);
      heading = pose.heading;
    }

    const spec = CABIN_SPECS[ap.mode];
    const maxTrainX = spec.pitch + spec.hl - 1.2;
    const walkIn = !!(opts && opts.walkIn);
    const startTrainX = walkIn && Number.isFinite(opts.along)
      ? THREE.MathUtils.clamp(opts.along, -maxTrainX, maxTrainX)
      : 0;
    const startLocalZ = walkIn ? (spec.hw - 0.68) : 0.15;

    riding = {
      mode: ap.mode,
      train: ap.train,
      line: ap.line,
      trainX: startTrainX,
      localZ: startLocalZ,
      camMode: 'cabin',
      prevHeading: heading,
      prevVel: ev.vel || 0,
      sway: 0,
      autoAlight: false,
      lastDoorState: ev.doorOpen > 0.3,
      beeped: false,
    };

    // Clear platform edge collider & any residual falling velocity immediately
    syncLrtEdgeColliders(null);
    p.resetMotion?.();
    p.group.visible = false;

    if (!walkIn) {
      // Face across the cabin out the opposite panoramic window
      p.setYaw(heading);
      p.setPitch?.(0);
    }

    waitEl.style.display = 'none';
    rideEl.style.display = 'block';
    lastRideKey = '';
    syncCamButtons();
    audio.playArrivalChime(ap.mode === 'metro');

    const lineName = nameOf(ap.line) || ap.line.id;
    showToast(
      ap.mode === 'lrt'
        ? S(`已登上 ${ap.line.id} ${lineName} · WASD 车厢漫步 / C 切换视角`, `Boarded ${ap.line.id} ${lineName} · WASD walk / C camera`, `${ap.line.id} ${lineName}に乗車しました・WASD移動 / C視点切替`)
        : S(`已登上地铁 ${ap.line.id} ${lineName} · WASD 车厢漫步 / C 切换视角`, `Boarded Metro ${ap.line.id} ${lineName} · WASD walk / C camera`, `地下鉄${ap.line.id} ${lineName}に乗車しました`),
      3.4,
    );
    return true;
  }

  function alight(force = false, opts = null) {
    if (!riding) return false;
    const now = getSimTime();
    let ev;
    if (riding.mode === 'lrt') {
      evalLrtTrain(riding.train, now, _ev);
      ev = _ev;
    } else {
      evalMetroTrain(riding.train, now, _mEv);
      ev = _mEv;
    }
    if (!force && !ev.canBoard) {
      showToast(S('列车运行中，请等待到站开门后下车', 'Train in motion — wait for station doors to open', '走行中です。駅でドアが開いてから降車してください'), 2.0);
      return false;
    }

    const p = ctx.player;
    const wasMode = riding.mode;
    const curSt = ev.curStation;
    const walkOut = !!(opts && opts.walkOut);
    const outAlong = walkOut && Number.isFinite(opts.trainX) ? THREE.MathUtils.clamp(opts.trainX, -20, 20) : 0;

    let ax = p.position.x, ay = p.position.y, az = p.position.z;
    let faceYaw = riding.prevHeading + Math.PI;

    if (wasMode === 'lrt') {
      const tr = riding.train;
      const pt = safePathAt(tr.P, ev.sc0, tr.dir);
      const fx = pt.tx * tr.dir;
      const fz = pt.tz * tr.dir;
      const rx = -fz;
      const rz = fx;
      const platY = pt.h + 0.95;
      // Step onto the right-hand platform well clear of the track edge (lat = 5.2 m)
      ax = pt.x + fx * outAlong + rx * 5.2;
      az = pt.z + fz * outAlong + rz * 5.2;
      ay = platY;
      const sup = world.supportY(ax, az, platY, 0.8);
      if (Math.abs(sup - platY) > 1.2) {
        const altX = pt.x + fx * outAlong - rx * 5.2;
        const altZ = pt.z + fz * outAlong - rz * 5.2;
        if (Math.abs(world.supportY(altX, altZ, platY, 0.8) - platY) < 1.2) {
          ax = altX; az = altZ;
        }
      }
      faceYaw = Math.atan2(-rx, -rz);
    } else {
      ax = ev.u;
      az = ev.dir > 0 ? -3.0 : 3.0;
      ay = METRO_YP;
      faceYaw = ev.dir > 0 ? Math.PI : 0;
    }

    riding = null;
    walkInCooldown = 1.6;
    tunnelSleeve.root.visible = false;
    rideEl.style.display = 'none';
    audio.updateRideHum(0, false, false, 0.016);

    if (p) {
      p.position.set(ax, ay, az);
      p.resetMotion?.();
      if (!walkOut) {
        p.setYaw(faceYaw);
        p.setPitch?.(0);
      }
      p.group.visible = p.enabled && !p.firstPerson;
      controls.target.copy(p.position);
    }

    if (curSt) {
      showToast(S(`已在 ${nameOf(curSt)} 下车`, `Alighted at ${nameOf(curSt)}`, `${nameOf(curSt)}で降車しました`), 2.4);
    }
    return true;
  }

  function onPlayerLeave() {
    ctx.busRide?.onPlayerLeave();
    syncLrtEdgeColliders(null);
    if (!riding) return;
    riding = null;
    tunnelSleeve.root.visible = false;
    rideEl.style.display = 'none';
    waitEl.style.display = 'none';
    audio.updateRideHum(0, false, false, 0.016);
  }

  // ---------- HUD button listeners ----------
  wBoardBtn.addEventListener('click', () => board());
  wFfBtn.addEventListener('click', () => fastForward());
  rAlightBtn.addEventListener('click', () => alight(false));
  rAutoBtn.addEventListener('click', () => {
    if (!riding) return;
    riding.autoAlight = !riding.autoAlight;
    syncCamButtons();
    if (riding.autoAlight) {
      showToast(S('已开启下一站自动下车', 'Auto-alight at next station enabled', '次の駅で自動降車します'), 1.8);
    }
  });
  rMuteBtn.addEventListener('click', () => {
    audio.setMuted(!audio.isMuted());
    syncCamButtons();
  });
  for (const b of rCamBtns) {
    b.addEventListener('click', () => setCameraMode(b.dataset.cam));
  }

  // ---------- Keyboard shortcuts ----------
  const typing = (e) => e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.isContentEditable);
  window.addEventListener('keydown', (e) => {
    if (typing(e) || e.metaKey || e.repeat) return;
    if (!ctx.player?.enabled) return;

    if (riding) {
      if (e.code === 'KeyE') {
        e.preventDefault();
        e.stopPropagation();
        alight(false);
      } else if (e.code === 'KeyC' || e.code === 'KeyG') {
        e.preventDefault();
        e.stopPropagation();
        cycleCameraMode();
      }
      return;
    }

    if (activePlatform) {
      if (e.code === 'KeyE' && activePlatform.canBoard) {
        e.preventDefault();
        e.stopPropagation();
        board();
      } else if (e.code === 'KeyR' && !activePlatform.canBoard) {
        e.preventDefault();
        e.stopPropagation();
        fastForward();
      }
    }
  }, true);

  // ---------- Hook called by hollow metro stations to sync platform trains with global M1 schedule ----------
  function placeStationMetro(stationId, meshes, frame) {
    if (!metroSchedule.stations.length || !meshes || meshes.length < 2) return false;
    const st = metroSchedule.byId.get(stationId);
    if (!st) return false;

    const now = getSimTime();
    const rotBase = frame.axis === 'z' ? -Math.PI / 2 : 0;

    for (let trackIdx = 0; trackIdx < 2; trackIdx++) {
      const dir = trackIdx === 0 ? 1 : -1;
      const m = meshes[trackIdx];
      let bestTrain = null;
      let bestAbsDu = Infinity;
      let bestDu = 999;

      for (const tr of metroSchedule.trains) {
        evalMetroTrain(tr, now, _mEv);
        if (_mEv.dir !== dir) continue;
        const du = _mEv.u - st.u;
        const adu = Math.abs(du);
        if (adu < bestAbsDu) {
          bestAbsDu = adu;
          bestDu = du;
          bestTrain = tr;
        }
      }

      if (!bestTrain || bestAbsDu > 110 || bestTrain === detailedMetroTrain) {
        m.visible = false;
        continue;
      }

      m.visible = true;
      const tv = dir > 0 ? -6.4 : 6.4;
      if (frame.axis === 'x') {
        m.position.set(frame.cx + bestDu, METRO_YT + 0.3, frame.cz + tv);
      } else {
        m.position.set(frame.cx - tv, METRO_YT + 0.3, frame.cz + bestDu);
      }
      m.rotation.y = rotBase + (dir > 0 ? 0 : Math.PI);
    }
    return true;
  }

  // ---------- Platform detection when player is walking ----------
  function detectPlatform(pos, now) {
    // 1. Underground Metro platforms (y ≈ -12.0)
    if (Math.abs(pos.y - METRO_YP) < 2.2) {
      for (const st of metroSchedule.stations) {
        const du = pos.x - st.u;
        const dv = pos.z - st.cz;
        if (Math.abs(du) < 46 && Math.abs(dv) < 6.2) {
          const prefDir = dv < 0 ? 1 : -1;
          let info = nextMetroAt(metroSchedule, st.id, prefDir, now);
          let dir = prefDir;
          if (!info.canBoard && Math.abs(dv) < 2.2) {
            const alt = nextMetroAt(metroSchedule, st.id, -prefDir, now);
            if (alt.canBoard) { info = alt; dir = -prefDir; }
          }
          const sts = metroSchedule.stations;
          const terminus = dir > 0 ? sts[sts.length - 1] : sts[0];
          return {
            mode: 'metro',
            line: metroSchedule.line,
            station: st,
            dir,
            train: info.train,
            wait: info.wait,
            doorOpen: info.doorOpen,
            canBoard: info.canBoard,
            dist: info.dist,
            terminus,
            along: du * dir,
            lat: Math.abs(dv),
          };
        }
      }
    }

    // 2. Elevated LRT platforms (y ≈ 9.95 or 18.45) — covers cp-shifted platforms up to ±48 m AND open-door floor bridge down to lat 0.2
    if (pos.y > 7.2 && pos.y < 21.5) {
      let best = null;
      let bestAlong = 0;
      let bestLat = 0;
      let bestScore = Infinity;
      for (const plat of lrtPlatforms) {
        if (Math.abs(pos.y - plat.platY) > 2.5) continue;
        const dx = pos.x - plat.x;
        const dz = pos.z - plat.z;
        const along = dx * plat.fx + dz * plat.fz;
        const lat = dx * plat.rx + dz * plat.rz;
        if (Math.abs(along) > 48) continue;
        if (lat < 0.2 || lat > 11.2) continue;
        const score = Math.abs(lat - 5.2) + Math.abs(along) * 0.08 + (plat.mirroredTerminal ? 2.0 : 0);
        if (score < bestScore) {
          bestScore = score;
          best = plat;
          bestAlong = along;
          bestLat = lat;
        }
      }
      if (best) {
        const info = findNextLrt(best, now);
        const terminus = info.train ? getLrtTerminus(info.train, { s: best.stopTlS, nextStation: info.nextStation }) : null;
        return {
          mode: 'lrt',
          line: best.line,
          station: best.station,
          dir: best.dir,
          plat: best,
          train: info.train,
          wait: info.wait,
          doorOpen: info.doorOpen,
          canBoard: info.canBoard,
          dist: info.dist,
          terminus,
          along: bestAlong,
          lat: bestLat,
        };
      }
    }

    return null;
  }

  // ---------- Main per-frame update ----------
  function update(dt) {
    dt = Math.min(dt, 0.1);
    simTime += dt;
    if (walkInCooldown > 0) walkInCooldown = Math.max(0, walkInCooldown - dt);
    const now = getSimTime();

    if (toastTimer > 0) {
      toastTimer -= dt;
      if (toastTimer <= 0) toastEl.style.opacity = '0';
    }

    if (detailedLrtTrain) {
      detailedLrtTrain.detailed = false;
      detailedLrtTrain = null;
    }
    detailedMetroTrain = null;

    const p = ctx.player;
    if (!p || !p.enabled || ctx.interior?.isInside || ctx.openInterior?.isInside || ctx.busRide?.isRiding) {
      if (riding) onPlayerLeave();
      else syncLrtEdgeColliders(null);
      lrtCabin.root.visible = false;
      metroCabin.root.visible = false;
      tunnelSleeve.root.visible = false;
      waitEl.style.display = 'none';
      rideEl.style.display = 'none';
      activePlatform = null;
      return;
    }

    // ==================== RIDING MODE ====================
    if (riding) {
      syncLrtEdgeColliders(null);
      activePlatform = null;
      waitEl.style.display = 'none';
      rideEl.style.display = 'block';

      const isMetro = riding.mode === 'metro';
      const spec = CABIN_SPECS[riding.mode];
      const pitch = spec.pitch;
      let ev, pose;

      if (isMetro) {
        evalMetroTrain(riding.train, now, _mEv);
        ev = _mEv;
        detailedMetroTrain = riding.train;
        lrtCabin.root.visible = false;
        pose = placeMetroCabin(riding.train, ev);
      } else {
        evalLrtTrain(riding.train, now, _ev);
        ev = _ev;
        detailedLrtTrain = riding.train;
        riding.train.detailed = true;
        metroCabin.root.visible = false;
        tunnelSleeve.root.visible = false;
        pose = placeLrtCabin(riding.train, ev);
      }

      // Hanging hand-strap inertial sway
      const accel = dt > 0.001 ? (ev.vel - riding.prevVel) / dt : 0;
      riding.prevVel = ev.vel;
      const targetSway = THREE.MathUtils.clamp(-accel * 0.085, -0.22, 0.22);
      riding.sway += (targetSway - riding.sway) * (1 - Math.exp(-dt * 7));
      (isMetro ? metroCabin : lrtCabin).setStrapSway(riding.sway);

      // Door audio cues + auto-alight trigger
      const doorsOpenNow = ev.doorOpen > 0.35;
      if (doorsOpenNow && !riding.lastDoorState) {
        audio.playArrivalChime(isMetro);
        audio.playDoorSlide();
        riding.beeped = false;
        if (ev.curStation) {
          showToast(S(`已到达 ${nameOf(ev.curStation)} · 车门已开`, `Arrived at ${nameOf(ev.curStation)} · Doors Open`, `${nameOf(ev.curStation)}に到着・ドア開`), 2.6);
        }
        if (riding.autoAlight && ev.canBoard) {
          riding.lastDoorState = doorsOpenNow;
          alight(false);
          return;
        }
      } else if (!doorsOpenNow && riding.lastDoorState) {
        audio.playDoorSlide();
      }
      if (ev.doorClosing && !riding.beeped) {
        riding.beeped = true;
        audio.playDoorCloseBeep();
      }
      riding.lastDoorState = doorsOpenNow;

      audio.updateRideHum(ev.vel, true, isMetro, dt);

      // Rotate player view naturally with train curves
      let dHead = pose.heading - riding.prevHeading;
      while (dHead > Math.PI) dHead -= Math.PI * 2;
      while (dHead < -Math.PI) dHead += Math.PI * 2;
      if (Math.abs(dHead) > 0.00001) {
        p.setYaw(p.getYaw() + dHead);
      }
      riding.prevHeading = pose.heading;

      const keys = p.keys;
      if (keys) {
        const yDelta = ((keys.has('ArrowLeft') ? 1 : 0) - (keys.has('ArrowRight') ? 1 : 0)) * 1.8 * dt;
        if (yDelta) p.setYaw(p.getYaw() + yDelta);
        const pDelta = ((keys.has('ArrowUp') ? 1 : 0) - (keys.has('ArrowDown') ? 1 : 0)) * 1.0 * dt;
        if (pDelta && p.setPitch && p.getPitch) {
          p.setPitch(THREE.MathUtils.clamp(p.getPitch() + pDelta, -1.15, 1.15));
        }
      }

      // WASD walking inside the 3-car train in 'cabin' mode (+ walk-out alighting on LRT when doors open!)
      if (riding.camMode === 'cabin' && keys) {
        const ix = (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0);
        const iz = (keys.has('KeyW') ? 1 : 0) - (keys.has('KeyS') ? 1 : 0);
        if (ix || iz) {
          const len = Math.hypot(ix, iz);
          const yaw = p.getYaw();
          const wfx = -Math.sin(yaw), wfz = -Math.cos(yaw);
          const wrx = -wfz, wrz = wfx;
          const mvx = (wfx * (iz / len) + wrx * (ix / len)) * 3.4 * dt;
          const mvz = (wfz * (iz / len) + wrz * (ix / len)) * 3.4 * dt;
          const cf = Math.cos(pose.heading), sf = -Math.sin(pose.heading);
          const crx = -sf, crz = cf;
          const dlx = mvx * cf + mvz * sf;
          const dlz = mvx * crx + mvz * crz;
          const maxTrainX = pitch + spec.hl - 1.15;
          riding.trainX = THREE.MathUtils.clamp(riding.trainX + dlx, -maxTrainX, maxTrainX);
          const inCarX = riding.trainX - Math.round(riding.trainX / pitch) * pitch;
          const inGangway = Math.abs(inCarX) > spec.hl - 0.55;
          const maxZ = inGangway ? 0.45 : (spec.hw - 0.54);

          // Walk-out alighting through open LRT doors (+Z platform side)
          if (!isMetro && ev.canBoard && dlz > 0 && riding.localZ + dlz > maxZ + 0.08) {
            const nearDoor = spec.doorXs.some((dx) => Math.abs(inCarX - dx) < 1.25);
            if (nearDoor) {
              alight(false, { walkOut: true, trainX: riding.trainX });
              return;
            }
          }
          riding.localZ = THREE.MathUtils.clamp(riding.localZ + dlz, -maxZ, maxZ);
        }
      }

      let carIdx = 1;
      let localX = riding.trainX;
      let localZ = riding.localZ;
      let eyeOffY = 1.60;

      if (riding.camMode === 'front') {
        carIdx = 2;
        localX = spec.hl - 1.05;
        localZ = 0;
        eyeOffY = 1.54;
      } else if (riding.camMode === 'window') {
        carIdx = 1;
        localX = 0;
        localZ = -spec.hw + 0.56;
        eyeOffY = 1.24;
      } else {
        if (riding.trainX > pitch * 0.5) { carIdx = 2; localX = riding.trainX - pitch; }
        else if (riding.trainX < -pitch * 0.5) { carIdx = 0; localX = riding.trainX + pitch; }
      }

      const activeCar = (isMetro ? metroCabin : lrtCabin).cars[carIdx].car;
      const cPos = activeCar.position;
      const cYaw = activeCar.rotation.y;
      const cPitch = activeCar.rotation.z;
      const cf = Math.cos(cYaw), sf = -Math.sin(cYaw);
      const crx = -sf, crz = cf;

      const feetX = cPos.x + cf * localX + crx * localZ;
      const feetZ = cPos.z + sf * localX + crz * localZ;
      const feetY = cPos.y + spec.floorY + Math.sin(cPitch) * localX;

      p.position.set(feetX, feetY, feetZ);
      controls.target.set(feetX, feetY + 1.2, feetZ);
      p.group.visible = false;

      const yaw = p.getYaw();
      const fpPitch = p.getPitch ? p.getPitch() : 0;

      if (riding.camMode === 'chase') {
        const dist = isMetro ? 14 : 24;
        const elev = isMetro ? 2.4 : 8.5;
        const camX = pose.x + Math.sin(yaw) * dist;
        const camZ = pose.z + Math.cos(yaw) * dist;
        const camY = pose.y + elev + Math.sin(Math.max(-0.2, -fpPitch)) * 8;
        camera.position.set(camX, camY, camZ);
        camera.lookAt(pose.x, pose.y + 1.8, pose.z);
      } else {
        const eyeY = feetY + eyeOffY;
        const cp = Math.cos(fpPitch);
        camera.position.set(feetX, eyeY, feetZ);
        camera.lookAt(
          feetX - Math.sin(yaw) * cp * 10,
          eyeY + Math.sin(fpPitch) * 10,
          feetZ - Math.cos(yaw) * cp * 10,
        );
      }

      // Update Riding HUD
      const lineId = riding.line.id;
      const lineColor = riding.line.color || '#2aa86b';
      const curName = ev.curStation ? nameOf(ev.curStation) : '';
      const nextName = ev.nextStation ? nameOf(ev.nextStation) : '';
      const kmh = Math.round((ev.vel || 0) * 3.6);
      const routeTxt = ev.state === 'dwell' && curName
        ? (ev.canBoard
          ? S(`当前站：${curName}（车门已开 · 可下车）`, `Station: ${curName} (Doors Open)`, `停車中：${curName}（ドア開）`)
          : S(`当前站：${curName} · 即将发车`, `Station: ${curName} · Departing`, `停車中：${curName}・まもなく発車`))
        : S(`下一站：${nextName || '—'}`, `Next: ${nextName || '—'}`, `次は：${nextName || '—'}`);
      const subTxt = isMetro
        ? S(`地铁 ${nameOf(riding.line)} · ${ev.state === 'dwell' ? '站台停靠中' : '地下隧道行驶中'} · C 切换视角`, `Metro ${nameOf(riding.line)} · ${ev.state === 'dwell' ? 'Docked' : 'In Tunnel'} · C Camera`, `地下鉄 ${nameOf(riding.line)}・C 視点切替`)
        : S(`轻轨 ${nameOf(riding.line)} · 高架观景行驶 · WASD 漫步 / C 切换视角`, `LRT ${nameOf(riding.line)} · Elevated Scenic View · WASD walk / C Camera`, `LRT ${nameOf(riding.line)}・高架展望・WASD移動 / C視点`);

      const rKey = `${lineId}|${routeTxt}|${subTxt}|${kmh}|${ev.canBoard ? 1 : 0}`;
      if (rKey !== lastRideKey) {
        lastRideKey = rKey;
        rBadge.textContent = lineId;
        rBadge.style.background = lineColor;
        rRoute.textContent = routeTxt;
        rSub.textContent = subTxt;
        rSpeed.textContent = `${kmh} km/h`;
        rAlightBtn.style.display = ev.canBoard ? 'inline-block' : 'none';
      }
      return;
    }

    // ==================== PLATFORM WAITING MODE ====================
    rideEl.style.display = 'none';
    tunnelSleeve.root.visible = false;
    audio.updateRideHum(0, false, false, dt);

    const ap = detectPlatform(p.position, now);
    activePlatform = ap;

    // Keep LRT track-edge safety barrier / open-door floor bridge in sync with current platform state
    syncLrtEdgeColliders(ap);

    if (!ap) {
      lrtCabin.root.visible = false;
      metroCabin.root.visible = false;
      waitEl.style.display = 'none';
      lastPlatDoorState = false;
      return;
    }

    // Render approaching / docked detailed walk-in train when within 160 m of player's platform
    if (ap.mode === 'lrt' && ap.train && ap.dist < 160) {
      evalLrtTrain(ap.train, now, _ev2);
      detailedLrtTrain = ap.train;
      ap.train.detailed = true;
      placeLrtCabin(ap.train, _ev2);
      metroCabin.root.visible = false;
    } else if (ap.mode === 'metro' && ap.train && ap.dist < 140) {
      evalMetroTrain(ap.train, now, _mEv);
      detailedMetroTrain = ap.train;
      placeMetroCabin(ap.train, _mEv);
      lrtCabin.root.visible = false;
    } else {
      lrtCabin.root.visible = false;
      metroCabin.root.visible = false;
    }

    // Seamless walk-in boarding on LRT: stepping off the platform edge into the open carriage enters it directly!
    if (
      ap.mode === 'lrt' &&
      ap.canBoard &&
      !ap.plat.mirroredTerminal &&
      walkInCooldown <= 0 &&
      ap.lat < 3.50 &&
      Math.abs(ap.along) < 21.0
    ) {
      board({ walkIn: true, along: ap.along, lat: ap.lat });
      return;
    }

    if (ap.canBoard && !lastPlatDoorState) {
      audio.playArrivalChime(ap.mode === 'metro');
      audio.playDoorSlide();
    }
    lastPlatDoorState = ap.canBoard;

    // Update Platform Waiting HUD
    waitEl.style.display = 'block';
    const sec = Math.max(0, Math.ceil(ap.wait));
    const stName = nameOf(ap.station);
    const termName = ap.terminus ? nameOf(ap.terminus) : '';
    const dirLabel = ap.mode === 'metro'
      ? (ap.dir > 0
        ? S(`东行站台 · 开往 ${termName}`, `Eastbound · To ${termName}`, `東行ホーム・${termName}行`)
        : S(`西行站台 · 开往 ${termName}`, `Westbound · To ${termName}`, `西行ホーム・${termName}行`))
      : (termName
        ? S(`高架站台 · 开往 ${termName}`, `Elevated Platform · To ${termName}`, `高架ホーム・${termName}行`)
        : S('高架轻轨站台', 'Elevated LRT Platform', '高架LRTホーム'));

    let statusTxt = '';
    if (ap.canBoard) {
      statusTxt = S('车门已开 · 请上车', 'Doors Open · Board Now', 'ドア開・ご乗車ください');
    } else if (sec <= 5) {
      statusTxt = S('列车即将进站', 'Arriving now', 'まもなく到着');
    } else {
      statusTxt = S(`约 ${sec} 秒后进站`, `Arrives in ~${sec}s`, `あと約 ${sec} 秒`);
    }

    const tipTxt = ap.canBoard
      ? (ap.mode === 'lrt'
        ? S('直接走入车厢，或按 E 键上车', 'Walk in or press E to board', 'そのまま乗車、またはEキー')
        : S('按 E 键或点击按钮上车', 'Press E or click to board', 'Eキーまたはボタンで乗車'))
      : S('在站台候车，或按 R 快进', 'Wait on platform, or press R', 'ホームでお待ちください (Rでスキップ)');

    const wKey = `${ap.line.id}|${stName}|${dirLabel}|${statusTxt}|${ap.canBoard ? 1 : 0}|${sec > 6 ? 1 : 0}`;
    if (wKey !== lastWaitKey) {
      lastWaitKey = wKey;
      wBadge.textContent = ap.line.id;
      wBadge.style.background = ap.line.color || '#2aa86b';
      wStation.textContent = `${stName} · ${nameOf(ap.line)}`;
      wDir.textContent = dirLabel;
      wStatus.textContent = statusTxt;
      wStatus.className = 'mt-tr-status' + (ap.canBoard ? ' open' : '');
      wTip.textContent = tipTxt;
      wBoardBtn.style.display = ap.canBoard ? 'inline-block' : 'none';
      wFfBtn.style.display = (!ap.canBoard && sec > 6) ? 'inline-block' : 'none';
    }
  }

  ctx.onUpdate(update);

  ctx.transitRide = {
    get isRiding() { return !!riding || !!ctx.busRide?.isRiding; },      // trains and buses: the player module asks here
    get metroSchedule() { return metroSchedule; },
    state() {
      const now = getSimTime();
      if (riding) {
        const ev = riding.mode === 'metro'
          ? evalMetroTrain(riding.train, now, {})
          : evalLrtTrain(riding.train, now, {});
        return {
          status: 'riding',
          mode: riding.mode,
          lineId: riding.line.id,
          camMode: riding.camMode,
          vel: ev.vel,
          trainState: ev.state,
          doorOpen: ev.doorOpen,
          canBoard: ev.canBoard,
          curStation: ev.curStation ? ev.curStation.id : null,
          nextStation: ev.nextStation ? ev.nextStation.id : null,
          tunnelSleeveVisible: tunnelSleeve.root.visible,
        };
      }
      if (activePlatform) {
        return {
          status: 'waiting',
          mode: activePlatform.mode,
          lineId: activePlatform.line.id,
          stationId: activePlatform.station.id,
          dir: activePlatform.dir,
          wait: activePlatform.wait,
          doorOpen: activePlatform.doorOpen,
          canBoard: activePlatform.canBoard,
          dist: activePlatform.dist,
          along: activePlatform.along,
          lat: activePlatform.lat,
        };
      }
      return { status: 'idle' };
    },
    board,
    alight,
    fastForward,
    setCameraMode,
    cycleCameraMode,
    placeStationMetro,
    onPlayerLeave,
  };
}
