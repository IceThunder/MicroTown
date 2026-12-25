// Panel for choosing the vehicle to drive. Mouse, or arrow keys + Enter; N or Esc closes it.
import { S } from '../core/i18n.js';
import { DRIVE_GROUPS, DRIVE_VEHICLES, DRIVE_COLORS } from './driveCatalog.js';

export function createVehiclePicker(root, { onPick, onClose }) {
  let open = false, sel = 0, color = null, el = null;
  const cards = [], swatches = [];
  const css = (c) => `rgb(${c.map((v) => Math.round(255 * v ** (1 / 2.2))).join(',')})`;

  function build() {
    el = document.createElement('div');
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-label', S('选择车辆', 'Choose a vehicle', '車両を選ぶ'));
    el.style.cssText = 'position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);display:none;flex-direction:column;gap:10px;width:min(680px,calc(100vw - 24px));max-height:calc(100vh - 48px);overflow:auto;box-sizing:border-box;padding:14px 16px;border-radius:8px;background:rgba(12,18,28,0.96);border:1px solid rgba(148,163,184,0.3);color:#e2e8f0;font:14px/1.4 system-ui,"PingFang SC","Microsoft YaHei",sans-serif;z-index:10000;pointer-events:auto';
    const head = document.createElement('div');
    head.style.cssText = 'display:flex;justify-content:space-between;align-items:center;gap:12px';
    const title = document.createElement('strong'); title.style.fontSize = '16px'; title.textContent = S('选择车辆', 'Choose a vehicle', '車両を選ぶ');
    const x = document.createElement('button'); x.type = 'button'; x.textContent = S('关闭 [N]', 'Close [N]', '閉じる [N]');
    x.style.cssText = 'padding:5px 9px;border-radius:5px;border:1px solid rgba(148,163,184,0.32);background:#1e293b;color:#e2e8f0;font:inherit;font-size:12px;cursor:pointer';
    x.addEventListener('click', () => hide());
    head.append(title, x); el.append(head);
    for (const g of DRIVE_GROUPS) {
      const h = document.createElement('div'); h.textContent = g.name(); h.style.cssText = 'color:#94a3b8;font-size:12px;margin-bottom:-4px';
      const row = document.createElement('div'); row.style.cssText = 'display:grid;grid-template-columns:repeat(auto-fill,minmax(132px,1fr));gap:6px';
      DRIVE_VEHICLES.forEach((v, i) => {
        if (v.group !== g.id) return;
        const b = document.createElement('button'); b.type = 'button'; b.dataset.id = v.id;
        b.style.cssText = 'text-align:left;padding:7px 10px;border-radius:6px;border:1px solid rgba(148,163,184,0.25);background:#172033;color:#e2e8f0;font:inherit;cursor:pointer';
        const sub = document.createElement('div'); sub.style.cssText = 'font-size:11px;color:#94a3b8;white-space:nowrap';
        sub.textContent = S(`最高 ${Math.round(v.vmax * 3.6)} km/h · ${v.L.toFixed(1)} 米`, `${Math.round(v.vmax * 3.6)} km/h · ${v.L.toFixed(1)} m`, `最高 ${Math.round(v.vmax * 3.6)} km/h・${v.L.toFixed(1)} m`);
        b.append(document.createTextNode(v.name()), sub);
        b.addEventListener('click', () => { sel = i; pick(); });
        b.addEventListener('mouseenter', () => { sel = i; paint(); });
        cards[i] = b; row.append(b);
      });
      el.append(h, row);
    }
    const cr = document.createElement('div'); cr.style.cssText = 'display:flex;align-items:center;gap:7px;flex-wrap:wrap;font-size:12px;color:#94a3b8';
    cr.append(document.createTextNode(S('颜色', 'Colour', '色')));
    [null, ...DRIVE_COLORS].forEach((c) => {
      const b = document.createElement('button'); b.type = 'button';
      b.setAttribute('aria-label', c ? css(c) : S('默认颜色', 'Default colour', '標準色'));
      b.style.cssText = `width:${c ? 26 : 48}px;height:26px;border-radius:5px;cursor:pointer;font:11px system-ui;color:#e2e8f0;background:${c ? css(c) : '#172033'}`;
      if (!c) b.textContent = S('默认', 'Default', '標準');
      b.addEventListener('click', () => { color = c; paint(); });
      swatches.push([b, c]); cr.append(b);
    });
    const tip = document.createElement('div'); tip.style.cssText = 'font-size:12px;color:#94a3b8'; tip.textContent = S('方向键选择，回车确认', 'Arrow keys to choose, Enter to confirm', '矢印キーで選択、Enterで決定');
    el.append(cr, tip); root.appendChild(el);
    window.addEventListener('keydown', onKey, true);
  }
  function paint() {
    cards.forEach((b, i) => { b.style.borderColor = i === sel ? '#38bdf8' : 'rgba(148,163,184,0.25)'; b.style.background = i === sel ? '#1e3a52' : '#172033'; });
    for (const [b, c] of swatches) b.style.border = c === color ? '2px solid #38bdf8' : '1px solid rgba(148,163,184,0.4)';
  }
  function pick() { const v = DRIVE_VEHICLES[sel], c = color; hide(); onPick(v, c || v.color); }
  function onKey(e) {
    if (!open) return;
    const c = e.code, step = c === 'ArrowRight' ? 1 : c === 'ArrowLeft' ? -1 : 0;
    if (step) sel = (sel + step + cards.length) % cards.length;
    else if (c === 'ArrowDown' || c === 'ArrowUp') {             // nearest card in the next row
      const a = cards[sel].getBoundingClientRect(), down = c === 'ArrowDown'; let best = -1, bd = Infinity;
      cards.forEach((b, i) => { const r = b.getBoundingClientRect(), dy = down ? r.top - a.top : a.top - r.top; if (dy < 4) return; const d = dy * 10 + Math.abs(r.left - a.left); if (d < bd) { bd = d; best = i; } });
      if (best >= 0) sel = best;
    } else if (c === 'Enter' || c === 'NumpadEnter') pick();
    else if (c === 'KeyN' || c === 'Escape') hide();
    e.preventDefault(); e.stopImmediatePropagation();
    if (open) { paint(); cards[sel].scrollIntoView({ block: 'nearest' }); }
  }
  function show(currentId) {
    if (!el) build();
    const i = DRIVE_VEHICLES.findIndex((v) => v.id === currentId); if (i >= 0) sel = i;
    open = true; el.style.display = 'flex'; paint();
    if (document.pointerLockElement) document.exitPointerLock();
  }
  function hide() { if (!open) return; open = false; el.style.display = 'none'; onClose?.(); }
  return { get isOpen() { return open; }, show, hide };
}
