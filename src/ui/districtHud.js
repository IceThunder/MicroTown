// =====================================================================
//  District HUD: persistent "current district" chip above the minimap + a short toast when the player
//  (or the orbit-camera target in overview mode) crosses into another district. Checked every 0.5 s, no per-frame work.
//    buildDistrictHud(ctx)   (called from buildCityMap; may also be wired separately - it is idempotent)
// =====================================================================
import { S, pick } from '../core/i18n.js';
import { districtAt } from '../plan/districts.js';

const ENTER = S('进入', 'Entering', '進入');

export function buildDistrictHud(ctx) {
  if (ctx.districtHud) return ctx.districtHud;
  const root = document.getElementById('ui-root') || document.body;
  const chip = document.createElement('div'); chip.className = 'mt-glass mt-district'; chip.hidden = true;
  const dot = document.createElement('i'); const label = document.createElement('span');
  chip.append(dot, label);
  const toast = document.createElement('div'); toast.className = 'mt-glass mt-dtoast'; toast.hidden = true;
  const tt = document.createElement('b'), td = document.createElement('span');
  toast.append(tt, td);
  root.append(chip, toast);

  let cur = -1, hideT = 0;
  function check() {
    const P = ctx.player;
    const pos = P && P.enabled ? P.position : ctx.controls && ctx.controls.target;
    if (!pos) return;
    const d = districtAt(ctx.plan, pos.x, pos.z);
    const id = d ? d.id : -2;
    if (id === cur) return;
    const first = cur === -1; cur = id;
    if (!d) { chip.hidden = true; return; }
    chip.hidden = false; dot.style.background = d.color; label.textContent = pick(d.names);
    if (first) return;
    tt.textContent = `${ENTER} ${pick(d.names)}`; td.textContent = pick(d.desc);
    toast.style.borderLeftColor = d.color;
    toast.hidden = false; toast.classList.remove('out'); void toast.offsetWidth; toast.classList.add('in');
    clearTimeout(hideT);
    hideT = setTimeout(() => { toast.classList.remove('in'); toast.classList.add('out'); hideT = setTimeout(() => { toast.hidden = true; }, 600); }, 3200);
  }
  check();
  setInterval(check, 500);
  ctx.districtHud = { check, current: () => cur };
  return ctx.districtHud;
}
