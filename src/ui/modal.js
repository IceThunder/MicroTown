// =====================================================================
//  Modal input capture for full-screen UI (teleport list, city map).
//  While a modal is open: pointer lock is released, held movement keys are cleared (a synthetic window
//  'blur' makes the player forget them) and every key except typing in inputs is swallowed in the capture
//  phase, so WASD / Space / E / Q ... cannot move the player behind the panel. Esc closes the modal.
// =====================================================================
let current = null;   // { name, close }
const hotkeys = new Map(); // code -> fn (toggle)

export function modalOpen() { return !!current; }

export function openModal(name, close) {
  if (current && current.name !== name) current.close();
  current = { name, close };
  try { if (document.pointerLockElement) document.exitPointerLock(); } catch (_) { /* ignore */ }
  window.dispatchEvent(new Event('blur'));
}
export function closeModal(name) { if (current && current.name === name) current = null; }

export const isTyping = (e) => { const t = e.target; return !!(t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)); };

/** register a toggle hotkey (KeyboardEvent.code); only one global capture listener is installed */
export function registerHotkey(code, fn) {
  hotkeys.set(code, fn);
  if (registerHotkey.installed) return;
  registerHotkey.installed = true;
  window.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const typing = isTyping(e);
    if (current) {
      if (e.code === 'Escape') { e.stopImmediatePropagation(); e.preventDefault(); current.close(); return; }
      if (typing) return;
      const f = hotkeys.get(e.code);
      if (f && !e.repeat) { e.stopImmediatePropagation(); e.preventDefault(); f(); return; }
      e.stopImmediatePropagation();       // swallow everything else (player keys)
      return;
    }
    if (typing || e.repeat) return;
    const f = hotkeys.get(e.code);
    if (f) { e.stopImmediatePropagation(); e.preventDefault(); f(); }
  }, true);
}

/** small button bar (top centre) shared by the teleport list and the city map */
export function addQuickButton(label, keyName, title, onClick) {
  const root = document.getElementById('ui-root') || document.body;
  let bar = root.querySelector('.mt-quick');
  if (!bar) { bar = document.createElement('div'); bar.className = 'mt-quick mt-glass'; root.append(bar); }
  const b = document.createElement('button');
  b.type = 'button'; b.className = 'mt-qbtn'; b.title = title;
  const k = document.createElement('kbd'); k.textContent = keyName;
  const s = document.createElement('span'); s.textContent = label;
  b.append(s, k);
  b.addEventListener('click', (e) => { e.stopPropagation(); onClick(); b.blur(); });
  bar.append(b);
  return b;
}
