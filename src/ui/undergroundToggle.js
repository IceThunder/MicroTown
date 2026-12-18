// Underground-view toggle: hides the surface layers, shows the 'underground' group, looks down.
import { t } from '../core/i18n.js';
export function buildUndergroundToggle(ctx) {
  const { THREE, scene, camera, controls } = ctx;
  const root = document.getElementById('ui-root') || document.body.appendChild(Object.assign(document.createElement('div'), { id: 'ui-root' }));
  const btn = document.createElement('button');
  btn.type = 'button'; btn.textContent = t('ug.toggle');
  btn.title = t('ug.title');
  btn.style.cssText = 'position:fixed;right:16px;bottom:16px;z-index:30;padding:9px 16px;border-radius:8px;border:1px solid rgba(255,255,255,.35);background:rgba(20,24,32,.82);color:#fff;font:600 14px system-ui,sans-serif;cursor:pointer;pointer-events:auto;backdrop-filter:blur(4px)';
  root.appendChild(btn);

  const KEEP = new Set(['underground']);
  let saved = null, on = false;
  const setOn = (v) => {
    if (v === on) return; on = v;
    const ug = ctx.layers.get('underground'); if (!ug) return;
    if (on) {
      saved = { vis: new Map(), cam: camera.position.clone(), tgt: controls.target.clone(), bg: scene.background, fog: scene.fog ? [scene.fog.near, scene.fog.far] : null, extra: [], polar: controls.maxPolarAngle };
      for (const [n, o] of ctx.layers) { if (KEEP.has(n)) continue; saved.vis.set(n, o.visible); o.visible = false; }
      for (const o of scene.children) if (!ctx.layers.has(o.name) && (o.isSky || o.geometry?.type === 'CircleGeometry') && o.visible) { saved.extra.push(o); o.visible = false; }
      ug.visible = true;
      scene.background = new THREE.Color(0x0c0f14);
      if (scene.fog) { scene.fog.near = 1e6; scene.fog.far = 2e6; }
      const off = camera.position.clone().sub(controls.target); const d = Math.min(Math.max(off.length(), 120), 500);
      controls.target.y = -10;
      camera.position.set(controls.target.x + d * 0.12, controls.target.y + d * 0.93, controls.target.z + d * 0.35);
      controls.maxPolarAngle = Math.PI * 0.5;
    } else {
      ug.visible = false;
      for (const [n, v2] of saved.vis) { const o = ctx.layers.get(n); if (o) o.visible = v2; }
      for (const o of saved.extra) o.visible = true;
      scene.background = saved.bg;
      if (saved.fog) { scene.fog.near = saved.fog[0]; scene.fog.far = saved.fog[1]; }
      controls.target.copy(saved.tgt); camera.position.copy(saved.cam); controls.maxPolarAngle = saved.polar;
    }
    controls.update();
    btn.style.background = on ? 'rgba(214,51,108,.9)' : 'rgba(20,24,32,.82)';
  };
  btn.addEventListener('click', () => setOn(!on));
  const api = { get active() { return on; }, set: setOn, toggle: () => setOn(!on), button: btn };
  ctx.undergroundView = api;
  return api;
}
