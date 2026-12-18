// Interior kit: shared structure modules + 35 furniture prefabs + per-room instance collector. See room.js.
import { mulberry32 } from '../../core/rng.js';
import { hashStr } from '../rooms/parts.js';
export { createKitRoom } from './room.js';
export { SLOT, stats, cacheKeys } from './geo.js';
export { MODULES, moduleGeometry } from './structure.js';
export { PREFAB_NAMES, CATALOGUE, FAMILIES, prefabGeometry, prefabInfo } from './prefabs.js';
export { TIER_PALETTE, FLOOR_VARIANTS } from './material.js';

/** deterministic per-door choice, same seeding scheme as variation.js (hashStr('door:'+id)). */
export function variantPicker(door, salt = '') {
  const r = mulberry32(hashStr('door:' + (door && door.id != null ? door.id : '0') + salt));
  return (list) => list[Math.floor(r() * list.length)];
}
