// Interactable registry keyed by room layoutId + door id.
//   Interactable: { id, kind:'tv'|'fridge'|'bed'|'desk'|'bath'|'window'|'note'|'door'|'custom',
//     label:'中文 / 日本語', position:{x,y,z}|[x,y,z] (room space), radius=1.2,
//     requires?: { flag: value|true, ... }, onUse?(ctx, state), ...kind data (text, items, screen) }
// Templates may ship `template.interactables`; extra records can be added with register().
const extra = new Map(); // `${layoutId}|${doorId|*}` -> []
const key = (layoutId, doorId = '*') => `${layoutId}|${doorId}`;

export function register(layoutId, doorId, list) {
  const k = key(layoutId, doorId);
  extra.set(k, (extra.get(k) || []).concat(list));
}
export function lookup(layoutId, doorId, template) {
  const all = [...(template?.interactables || []), ...(extra.get(key(layoutId)) || []), ...(extra.get(key(layoutId, doorId)) || [])];
  return all.map(r => {
    const p = Array.isArray(r.position) ? { x: r.position[0], y: r.position[1], z: r.position[2] } : r.position;
    return { radius: 1.2, ...r, position: p };
  });
}
