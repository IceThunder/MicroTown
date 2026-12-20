// Room registry: layoutId -> template module { build(layoutId, door?) }.
// layoutId = `${type}_${tier}_${variant}[_duplex]`, type in apartment | house | villa.
//   apartment_mid_*  (single storey) -> apartmentMid.js   apartment_low_* -> apartmentLow.js
//   everything else (apartment_high, all duplexes, house_*, villa_*) -> dwelling.js (parametric)
// Variant 'b' of the two hand-built prototypes is mirrored in x so neighbours differ.
import * as THREE from 'three';
import * as mid from './apartmentMid.js';
import * as low from './apartmentLow.js';
import * as dwelling from './dwelling.js';
import * as hotelRoom from './hotelRoom.js';

const ID = /^([a-zA-Z]+)_(high|mid|low)_([abc])(_duplex)?$/;

function mirrored(api, W) {
  const outer = new THREE.Group(); outer.add(api.root); outer.scale.x = -1; outer.position.x = W; api.root = outer;
  const fx = (x) => W - x;
  api.colliders = api.colliders.map(c => ({ minX: fx(c.maxX), maxX: fx(c.minX), minZ: c.minZ, maxZ: c.maxZ }));
  const b = api.bounds; api.bounds = { minX: fx(b.maxX), maxX: fx(b.minX), minZ: b.minZ, maxZ: b.maxZ };
  api.interactables = (api.interactables || []).map(r => { const q = { ...r }; const pp = r.position; q.position = Array.isArray(pp) ? [fx(pp[0]), pp[1], pp[2]] : { ...pp, x: fx(pp.x) }; if (r.approach) q.approach = [fx(r.approach[0]), r.approach[1]]; return q; });
  api.spawn = { ...api.spawn, x: fx(api.spawn.x) }; api.exit = { ...api.exit, x: fx(api.exit.x) };
  api.dollhouse = { ...api.dollhouse, x: fx(api.dollhouse.x) };
  return api;
}
const wrap = (mod, W) => ({ build(layoutId, door) { const api = mod.build(layoutId, door); return /_b(_|$)/.test(layoutId) ? mirrored(api, W) : api; } });  // api.decor stays in the un-mirrored local frame (its parent group is mirrored with the room)
const MID = wrap(mid, 9.0), LOW = wrap(low, 7.5);

export function resolveRoom(layoutId, tier = 'mid') {
  if (typeof layoutId === 'string' && /^(?:hotelRoom|hotel)(?:_|$)/i.test(layoutId)) {
    return hotelRoom;
  }
  const m = ID.exec(layoutId);
  if (!m) return (tier === 'low' ? LOW : MID);       // unknown id: old behaviour
  const [, type, t, , dup] = m;
  if (type === 'apartment' && !dup && t === 'mid') return MID;
  if (type === 'apartment' && !dup && t === 'low') return LOW;
  return dwelling;
}
