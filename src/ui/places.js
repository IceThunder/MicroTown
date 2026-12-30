// =====================================================================
//  Place catalogue shared by the teleport list and the city map, plus the teleport helper.
//  getPlaces(ctx) -> { cats: [{ id, label, items: [place] }], all: [place] }
//  place = { id, cat, sub, names|name, x, z (map marker), spot: {x, z, lx, lz} (stand + look-at), icon, color?, lines? }
//  All names come from the plan (names objects) or S()/N(); nothing is hard-coded text.
// =====================================================================
import { N, S, pick, nameOf } from '../core/i18n.js';
import { districtAt } from '../plan/districts.js';
import { DESTINATIONS, ENTRANCE } from '../districts/me/sanlitun/layout.js';

export const FACE = { north: [0, -1], south: [0, 1], east: [1, 0], west: [-1, 0] };

/** world-icon class of a plan door (null = not shown) */
export function doorKind(d) {
  if (d.kind === 'room') return d.floor === 0 ? 'residence' : null;
  if (d.kind !== 'open') return null;
  if (d.lobbyGhost) return null;   // podium shop doors swallowed by an underground-link lobby (undergroundLayout.js)
  switch (d.type) {
    case 'shop': return 'shop';
    case 'station': return d.lobby ? 'link' : 'station';
    case 'office': return 'link';
    default: return 'public';
  }
}

/** door facing (pass-through for external callers like doorIcons.js; plan.doors facing already points outward) */
export function doorFacing(_plan, d) {
  return d.facing;
}

/** entrance of a block-scale landmark without a door record (hub, coach stations, city hall...) */
export function landmarkFront(lm) {
  const f = FACE[lm.faces] ? lm.faces : 'south';
  const [fx, fz] = FACE[f];
  const x = f === 'east' ? lm.maxX : f === 'west' ? lm.minX : lm.x;
  const z = f === 'south' ? lm.maxZ : f === 'north' ? lm.minZ : lm.z;
  return { x, z, facing: f, fx, fz };
}

/** spot in front of an entrance: stand `dist` m outside, look at the door */
export function spotAt(x, z, facing, dist = 3.5) {
  const [fx, fz] = FACE[facing] || FACE.south;
  return { x: x + fx * dist, z: z + fz * dist, lx: -fx, lz: -fz };
}

/** move the player in front of an entrance (enables player mode when off) */
export function teleportToSpot(ctx, spot) {
  const P = ctx.player; if (!P) return false;
  if (!P.enabled) P.setEnabled(true);
  P.teleport(spot.x, spot.z, undefined, [spot.lx, spot.lz]);
  P.setYaw(Math.atan2(-spot.lx, -spot.lz));
  return true;
}

// ---- recent positions (localStorage, optional) ----
const RKEY = 'microtown.recent';
export function getRecents() { try { return JSON.parse(localStorage.getItem(RKEY) || '[]'); } catch (_) { return []; } }
export function pushRecent(label, spot) {
  try {
    const l = getRecents().filter((r) => Math.hypot(r.x - spot.x, r.z - spot.z) > 3);
    l.unshift({ label, x: +spot.x.toFixed(1), z: +spot.z.toFixed(1), lx: spot.lx, lz: spot.lz, t: Date.now() });
    localStorage.setItem(RKEY, JSON.stringify(l.slice(0, 8)));
  } catch (_) { /* storage unavailable */ }
}
/** teleport to a place and remember it */
export function goToPlace(ctx, place) {
  if (!teleportToSpot(ctx, place.spot)) return false;
  pushRecent(placeName(place), place.spot);
  return true;
}
export const placeName = (p) => (p.names ? pick(p.names) : p.name || '');

const TYPE_LABELS = {
  cityHall: S('市政府', 'City Hall', '市役所'), government: S('政府机关', 'Government', '官公庁'), policeHQ: S('公安局', 'Police HQ', '警察署'),
  fireStation: S('消防站', 'Fire Station', '消防署'), hospital: S('医院', 'Hospital', '病院'), bank: S('银行', 'Bank', '銀行'),
  postOffice: S('邮政局', 'Post Office', '郵便局'), schoolHigh: S('高中', 'High School', '高校'), schoolJunior: S('初中', 'Junior High', '中学校'),
  schoolElementary: S('小学/幼儿园', 'Elementary', '小学校'), university: S('大学', 'University', '大学'), shoppingMall: S('购物中心', 'Mall', 'ショッピングモール'),
  departmentStore: S('百货商场', 'Dept. Store', 'デパート'), library: S('图书馆', 'Library', '図書館'), museum: S('美术馆', 'Museum', '美術館'),
  shrine: S('道观', 'Taoist temple', '道観'), temple: S('寺庙', 'Temple', '寺院'), stadium: S('体育公园', 'Stadium', '運動公園'),
  communityHall: S('社区活动中心', 'Community Hall', '公民館'), parkHouse: S('公园管理处', 'Park House', '公園館'),
  lifestyleCenter: S('潮流街区', 'Lifestyle district', 'ライフスタイル街区'),
};
const LM_ORDER = Object.keys(TYPE_LABELS);
const LM_ICON = { shoppingMall: 'shop', departmentStore: 'shop', lifestyleCenter: 'shop', bank: 'link', postOffice: 'public' };

export const CATS = [
  { id: 'recent', label: S('最近位置', 'Recent positions', '最近の位置') },
  { id: 'transit', label: S('轨道交通站 / 枢纽', 'Transit stations & hubs', '駅・ターミナル') },
  { id: 'landmark', label: S('地标 / 公共建筑', 'Landmarks & public buildings', 'ランドマーク・公共施設') },
  { id: 'nature', label: S('公园 / 湖 / 河', 'Parks, lake & river', '公園・湖・川') },
  { id: 'shopping', label: S('商业街 / 地下商业街', 'Shopping & underground streets', '商店街・地下街') },
  { id: 'residence', label: S('住宅小区（可进入房间）', 'Residential compounds (enter rooms)', '住宅地（室内に入れる）') },
];

let cache = null;
export function getPlaces(ctx) {
  if (cache) return cache;
  const plan = ctx.plan;
  const all = [];
  const add = (p) => { p.id = all.length; p.district = districtAt(plan, p.x, p.z)?.id ?? null; all.push(p); return p; };

  // doors of open (hollow / public) buildings per lot; first ground-floor room door per lot
  const openByLot = new Map(), roomByLot = new Map();
  for (const d of plan.doors) {
    if (d.kind === 'open' && d.type !== 'station' && d.type !== 'shop') { if (!openByLot.has(d.lotId)) openByLot.set(d.lotId, d); }
    else if (d.kind === 'room' && d.floor === 0 && !roomByLot.has(d.lotId)) roomByLot.set(d.lotId, d);
  }

  // ---- transit ----
  const lineById = new Map(plan.transit.lines.map((l) => [l.id, l]));
  for (const st of plan.transit.stations) {
    const e = st.entrances.find((q) => q.kind !== 'kiosk') || st.entrances[0];
    const spot = e ? spotAt(e.x, e.z, e.facing) : spotAt(st.x, st.z, 'south', 10);
    add({ cat: 'transit', sub: st.mode === 'metro' ? S('地铁站', 'Metro stations', '地下鉄駅') : st.mode === 'interchange' ? S('换乘站', 'Interchanges', '乗換駅') : S('轻轨站', 'LRT stations', 'LRT駅'),
      names: st.names || N(st.name, st.name), x: st.x, z: st.z, spot, icon: 'station', mode: st.mode,
      lines: st.lineIds.map((id) => lineById.get(id)).filter(Boolean) });
  }
  for (const lm of plan.landmarks) {
    if (lm.type !== 'trainStation') continue;
    const f = landmarkFront(lm);
    add({ cat: 'transit', sub: S('枢纽 / 客运站', 'Hub & coach stations', 'ターミナル'), names: lm.names, x: lm.x, z: lm.z, spot: spotAt(f.x, f.z, f.facing, lm.role === 'coach' ? 3.5 : 5.5), icon: 'hub' });   // coach: stays on a 4 m avenue sidewalk
  }

  // ---- landmarks / public buildings ----
  for (const lm of plan.landmarks) {
    if (!TYPE_LABELS[lm.type]) continue;
    const entry = { cat: 'landmark', sub: TYPE_LABELS[lm.type], subOrder: LM_ORDER.indexOf(lm.type), icon: LM_ICON[lm.type] || 'public', type: lm.type };
    if (lm.id === plan.relocation?.district) {
      entry.sub = S('三里屯潮流街区', 'Sanlitun lifestyle district', '三里屯ライフスタイル街区');   // searching 三里屯 finds every entry, whatever its name
      // 三里屯: the open corner entrance (looking at the tower and S11), then the citywalk destinations
      const [ex, ez] = ENTRANCE.stand, m = Math.hypot(1391 - ex, -34 - ez);
      add({ ...entry, names: lm.names, x: ENTRANCE.x, z: ENTRANCE.z, spot: { x: ex, z: ez, lx: (1391 - ex) / m, lz: (-34 - ez) / m }, sanlitunGate: true });
      for (const q of DESTINATIONS) {
        const n = Math.hypot(q.look[0], q.look[1]);
        add({ ...entry, names: q.names, x: q.x, z: q.z, spot: { x: q.stand[0], z: q.stand[1], lx: q.look[0] / n, lz: q.look[1] / n }, sanlitunSpot: true });
      }
      continue;
    }
    const d = lm.lotId != null && openByLot.get(lm.lotId);
    let spot;
    if (d) spot = spotAt(d.x, d.z, d.facing);
    else { const f = landmarkFront(lm); spot = spotAt(f.x, f.z, f.facing, 5); }
    add({ ...entry, names: lm.names, x: lm.x, z: lm.z, spot });
  }

  // ---- parks / lake / river ----
  const lake = plan.lake;
  add({ cat: 'nature', sub: S('湖 / 河', 'Lake & river', '湖・川'), names: lake.names, x: lake.cx, z: lake.cz,
    spot: { x: lake.cx - lake.rx - 14, z: lake.cz, lx: 1, lz: 0 }, icon: 'public', noIcon: true });
  const rb = plan.blocks.filter((b) => b.zone === 'riverside').sort((a, b) => a.cx - b.cx);
  [0.2, 0.45, 0.7, 0.9].forEach((q, i) => {
    const b = rb[Math.floor(rb.length * q)]; if (!b) return;
    add({ cat: 'nature', sub: S('湖 / 河', 'Lake & river', '湖・川'), names: N(`${plan.river.names.zh}河畔 ${i + 1}`, `${plan.river.names.en} riverside ${i + 1}`, `${plan.river.names.ja}河畔 ${i + 1}`),
      x: b.cx, z: b.cz, spot: { x: b.cx, z: b.cz, lx: 0, lz: -1 }, noIcon: true });
  });
  plan.blocks.filter((b) => b.zone === 'park').sort((a, b) => b.w * b.d - a.w * a.d || a.id - b.id).slice(0, 12).forEach((b, i) => {
    add({ cat: 'nature', sub: S('公园', 'Parks', '公園'), names: N(`${i + 1}号公园`, `Park ${i + 1}`, `公園${i + 1}`), x: b.cx, z: b.cz,
      spot: { x: b.cx, z: b.cz, lx: 0, lz: -1 }, noIcon: true });
  });

  // ---- shopping streets (densest shop-door clusters) + underground streets ----
  const G = 160, cells = new Map();
  for (const d of plan.doors) {
    if (d.kind !== 'open' || d.type !== 'shop') continue;
    const k = Math.floor(d.x / G) * 10007 + Math.floor(d.z / G);
    let c = cells.get(k); if (!c) cells.set(k, c = { n: 0, sx: 0, sz: 0, doors: [] });
    c.n++; c.sx += d.x; c.sz += d.z; c.doors.push(d);
  }
  const picked = [];
  for (const c of [...cells.values()].sort((a, b) => b.n - a.n)) {
    const cx = c.sx / c.n, cz = c.sz / c.n;
    if (picked.some((q) => Math.hypot(q.cx - cx, q.cz - cz) < 420)) continue;
    picked.push({ cx, cz, c });
    if (picked.length >= 12) break;
  }
  const near = (x, z) => { let b = null, bd = 1e12; for (const s of plan.transit.stations) { const q = (s.x - x) ** 2 + (s.z - z) ** 2; if (q < bd) { bd = q; b = s; } } return b; };
  picked.forEach(({ cx, cz, c }) => {
    let best = c.doors[0], bd = 1e12;
    for (const d of c.doors) { const q = (d.x - cx) ** 2 + (d.z - cz) ** 2; if (q < bd) { bd = q; best = d; } }
    const st = near(cx, cz), nm = st && st.names;
    add({ cat: 'shopping', sub: S('商业街', 'Shopping streets', '商店街'), names: nm ? N(nm.zh.replace(/站$/, '') + '商业街', nm.en.replace(/ (Interchange )?Station$/, '') + ' shopping street', (nm.ja || nm.zh).replace(/駅$/, '') + '商店街') : N('商业街', 'Shopping street', '商店街'),
      x: best.x, z: best.z, spot: spotAt(best.x, best.z, best.facing, 3.5), icon: 'shop' });
  });
  for (const u of plan.transit.underground.stations) {
    const st = plan.transit.stations.find((s) => s.id === u.stationId); if (!st) continue;
    const e = st.entrances.find((q) => q.kind !== 'kiosk') || st.entrances[0];
    const sp = u.sunkenPlaza;
    add({ cat: 'shopping', sub: S('地下商业街', 'Underground streets', '地下街'),
      names: N(st.names.zh.replace(/站$/, '') + '地下商业街', st.names.en.replace(/ (Interchange )?Station$/, '') + ' underground street', (st.names.ja || st.names.zh).replace(/駅$/, '') + '地下街'),
      x: st.x, z: st.z, spot: sp ? { x: sp.x, z: sp.z, lx: 0, lz: 1 } : e ? spotAt(e.x, e.z, e.facing) : spotAt(st.x, st.z, 'south', 10), icon: 'link' });
  }

  // ---- residential compounds with enterable rooms ----
  for (const c of plan.compounds) {
    let d = null;
    for (const id of c.lotIds) if (roomByLot.has(id)) { d = roomByLot.get(id); break; }
    if (!d) for (const door of plan.doors) if (door.kind === 'room' && door.floor === 0 && c.lotIds.includes(door.lotId)) { d = door; break; }
    const tw = c.towers && c.towers[0];
    add({ cat: 'residence', sub: S('高层住宅小区', 'High-rise compounds', '高層住宅団地'), names: c.names, x: tw ? tw.x : (d ? d.x : 0), z: tw ? tw.z : (d ? d.z : 0),
      spot: c.gate ? spotAt(c.gate.x, c.gate.z, c.gate.facing, 3.5) : d ? spotAt(d.x, d.z, d.facing, 3.5) : { x: tw.x, z: tw.z + 30, lx: 0, lz: -1 }, icon: 'residence' });
  }
  const pickFar = (type, n, label) => {
    const list = plan.doors.filter((d) => d.kind === 'room' && d.floor === 0 && d.type === type);
    const out = [];
    for (const d of list) {
      if (out.every((q) => Math.hypot(q.x - d.x, q.z - d.z) > 500)) out.push(d);
      if (out.length >= n) break;
    }
    out.forEach((d, i) => add({ cat: 'residence', sub: label, names: N(`${type === 'villa' ? '别墅' : '独栋住宅'} ${i + 1}`, `${type === 'villa' ? 'Villa' : 'House'} ${i + 1}`, `${type === 'villa' ? '別荘' : '一戸建て'} ${i + 1}`),
      x: d.x, z: d.z, spot: spotAt(d.x, d.z, d.facing, 3.5), icon: 'residence' }));
  };
  pickFar('villa', 3, S('别墅 / 独栋住宅', 'Villas & houses', '別荘・一戸建て'));
  pickFar('house', 3, S('别墅 / 独栋住宅', 'Villas & houses', '別荘・一戸建て'));

  const cats = CATS.map((c) => ({ ...c, items: all.filter((p) => p.cat === c.id) }));
  cache = { cats, all };
  return cache;
}
