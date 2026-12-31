// =====================================================================
//  Minimap (bottom-right, 220x220 CSS px). The plan is pre-rendered once
//  to an offscreen canvas; every 100 ms we blit it and draw the camera
//  marker (controls.target + view direction). Click / drag to teleport.
//  North (-Z) is up.
// =====================================================================
import './ui.css';
import { t } from '../core/i18n.js';
import { roadLayers, isOblique, styleKey } from './roadLayers.js';
import { sanlitunOn, drawSanlitunPlan } from './sanlitunPlan.js';

/** Shared zone palette (also used by the HUD legend). */
export const ZONE_COLORS = {
  cbd: '#d9c49b',
  commercial: '#eaa893',
  resHigh: '#b7cde2',
  resLow: '#ece6d5',
  industrial: '#a2a9b2',
  civic: '#b8a5da',
  park: '#9bd28d',
  riverside: '#9bd28d',
  lakePark: '#9bd28d',
  water: '#6aa6d9',
};

const GROUND = '#dcd6c4';
const ROAD_COLORS = { arterial: '#474e5a', avenue: '#636b79', street: '#8b93a0', boulevard: '#4b5a60', ramp: '#7d8796' };   // boulevard / ramp: roadsV2 kinds
const RAIL = '#2c3038';
const SIZE = 220;
// Landmark types drawn as dots on the minimap
const MAJOR = new Set(['cityHall', 'government', 'policeHQ', 'fireStation', 'hospital', 'shoppingMall',
  'departmentStore', 'stadium', 'university', 'trainStation', 'museum', 'library', 'shrine', 'temple', 'lifestyleCenter']);

function renderBase(plan, px) {
  const c = document.createElement('canvas');
  c.width = c.height = px;
  const g = c.getContext('2d');
  const s = px / plan.WORLD_SIZE;
  const X = (x) => (x + plan.HALF) * s;
  const Y = (z) => (z + plan.HALF) * s;
  const line = (a, b) => { g.beginPath(); g.moveTo(X(a.x), Y(a.z)); g.lineTo(X(b.x), Y(b.z)); g.stroke(); };

  g.fillStyle = GROUND;
  g.fillRect(0, 0, px, px);

  // blocks, coloured by zone
  for (const b of plan.blocks) {
    g.fillStyle = ZONE_COLORS[b.zone] || GROUND;
    g.fillRect(X(b.minX), Y(b.minZ), b.w * s, b.d * s);
  }

  // roads by class / width (bridges drawn later, on top of the water)
  const layers = roadLayers(plan);   // grade roads here, raised surfaces (bridge / viaduct / ramp) after the water
  for (const r of layers.grade) {
    g.lineCap = isOblique(r) ? 'round' : 'butt';
    g.strokeStyle = ROAD_COLORS[styleKey(r, ROAD_COLORS)];
    g.lineWidth = Math.max(1.2, r.width * s);
    line(r.a, r.b);
  }

  // river (polyline, width = channel) and lake (ellipse)
  g.lineCap = 'round'; g.lineJoin = 'round';
  g.strokeStyle = ZONE_COLORS.water;
  g.lineWidth = Math.max(2, plan.river.halfWidth * 2 * s);
  g.beginPath();
  plan.river.points.forEach((p, i) => (i ? g.lineTo(X(p.x), Y(p.z)) : g.moveTo(X(p.x), Y(p.z))));
  g.stroke();
  g.fillStyle = ZONE_COLORS.water;
  g.beginPath();
  g.ellipse(X(plan.lake.cx), Y(plan.lake.cz), plan.lake.rx * s, plan.lake.rz * s, 0, 0, Math.PI * 2);
  g.fill();

  // bridges
  for (const r of layers.raised) {
    g.lineCap = isOblique(r) ? 'round' : 'butt';
    g.strokeStyle = r.isBridge || r.structure === 'bridge' ? '#c7ccd5' : ROAD_COLORS[styleKey(r, ROAD_COLORS)];
    g.lineWidth = Math.max(1.5, r.width * s);
    line(r.a, r.b);
  }

  if (sanlitunOn(plan)) drawSanlitunPlan(g, X, Y, s, px / SIZE * 0.5);

  // district boundaries (arterial grid), thin dashed
  if (plan.districts) {
    g.save(); g.strokeStyle = 'rgba(40,50,70,.75)'; g.lineWidth = Math.max(1, px / SIZE); g.setLineDash([4 * px / SIZE, 3 * px / SIZE]);
    for (const d of plan.districts) g.strokeRect(X(d.rect.minX), Y(d.rect.minZ), (d.rect.maxX - d.rect.minX) * s, (d.rect.maxZ - d.rect.minZ) * s);
    g.restore();
  }

  // elevated railway along z = railway.z
  const rw = plan.railway;
  g.strokeStyle = RAIL;
  g.lineWidth = Math.max(2, rw.width * s);
  g.beginPath(); g.moveTo(X(rw.minX), Y(rw.z)); g.lineTo(X(rw.maxX), Y(rw.z)); g.stroke();

  // major landmark dots (stations included)
  const r = Math.max(2.2, 3 * px / SIZE);
  for (const lm of plan.landmarks) {
    if (!MAJOR.has(lm.type) || lm.id === plan.relocation?.district) continue;   // the district is drawn above
    g.beginPath();
    g.arc(X(lm.x), Y(lm.z), r, 0, Math.PI * 2);
    g.fillStyle = lm.type === 'trainStation' ? '#ffffff' : '#ffd166';
    g.fill();
    g.lineWidth = Math.max(1, r * 0.4);
    g.strokeStyle = '#2b2f36';
    g.stroke();
  }

  // supertall CBD towers (lot.supertall 1..3) as star markers
  const sr = Math.max(3.4, 4.6 * px / SIZE);
  for (const lot of plan.lots) {
    if (!lot.supertall) continue;
    const cx = X(lot.x), cy = Y(lot.z);
    g.beginPath();
    for (let i = 0; i < 10; i++) {
      const rad = i % 2 ? sr * 0.45 : sr, ang = -Math.PI / 2 + i * Math.PI / 5;
      g[i ? 'lineTo' : 'moveTo'](cx + Math.cos(ang) * rad, cy + Math.sin(ang) * rad);
    }
    g.closePath();
    g.fillStyle = '#7ee0ff';
    g.fill();
    g.lineWidth = Math.max(1, sr * 0.3);
    g.strokeStyle = '#ffffff';
    g.stroke();
  }
  return c;
}

export function buildMinimap(ctx) {
  const { plan, THREE, camera, controls } = ctx;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const W = Math.round(SIZE * dpr);
  const base = renderBase(plan, W);

  const root = document.createElement('div');
  root.className = 'mt-minimap mt-glass';
  root.innerHTML = '<div class="mt-mm-head"><span>' + t('minimap') + '</span><span class="mt-compass">N ↑</span></div>';
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = W;
  canvas.title = t('teleportHint');
  root.append(canvas);
  (document.getElementById('ui-root') || document.body).append(root);
  const g = canvas.getContext('2d');

  // world (x,z) -> minimap CSS-pixel (0..SIZE); north (-Z) at the top
  const toMini = (x, z) => [((x + plan.HALF) / plan.WORLD_SIZE) * SIZE, ((z + plan.HALF) / plan.WORLD_SIZE) * SIZE];
  const dir = new THREE.Vector3();

  function draw() {
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.drawImage(base, 0, 0);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);

    const [tx, ty] = toMini(controls.target.x, controls.target.z);
    camera.getWorldDirection(dir);
    const len = Math.hypot(dir.x, dir.z) || 1;
    const dx = dir.x / len, dz = dir.z / len;   // ground-plane view direction (dz maps to screen y)
    const px = -dz, py = dx;                     // perpendicular

    // view-direction arrow centred on the orbit target
    const tipX = tx + dx * 15, tipY = ty + dz * 15;
    g.beginPath();
    g.moveTo(tipX, tipY);
    g.lineTo(tx - dx * 6 + px * 6, ty - dz * 6 + py * 6);
    g.lineTo(tx - dx * 6 - px * 6, ty - dz * 6 - py * 6);
    g.closePath();
    g.fillStyle = 'rgba(255, 90, 78, 0.55)';
    g.strokeStyle = '#ff5a4e';
    g.lineWidth = 1.5;
    g.fill(); g.stroke();

    // target dot
    g.beginPath();
    g.arc(tx, ty, 4.2, 0, Math.PI * 2);
    g.fillStyle = '#ff5a4e';
    g.fill();
    g.lineWidth = 1.6;
    g.strokeStyle = '#ffffff';
    g.stroke();
  }

  // teleport: map click / drag -> world position, keeping the current zoom distance
  const toWorld = (e) => {
    const r = canvas.getBoundingClientRect();
    const u = (e.clientX - r.left) / r.width, v = (e.clientY - r.top) / r.height;
    const x = THREE.MathUtils.clamp(u * plan.WORLD_SIZE - plan.HALF, -plan.HALF, plan.HALF);
    const z = THREE.MathUtils.clamp(v * plan.WORLD_SIZE - plan.HALF, -plan.HALF, plan.HALF);
    return [x, z];
  };
  const teleport = (e) => {
    const [x, z] = toWorld(e);
    const dist = THREE.MathUtils.clamp(camera.position.distanceTo(controls.target), 150, 1200);
    ctx.focusOn(x, z, dist);
    draw();
  };
  let dragging = false;
  canvas.addEventListener('pointerdown', (e) => {
    dragging = true;
    canvas.setPointerCapture(e.pointerId);
    teleport(e);
  });
  canvas.addEventListener('pointermove', (e) => { if (dragging) teleport(e); });
  const stop = () => { dragging = false; };
  canvas.addEventListener('pointerup', stop);
  canvas.addEventListener('pointercancel', stop);

  draw();
  setInterval(draw, 100);
}
