// =====================================================================
//  Districts (行政区) — 3 x 3 areas bounded by the arterial grid at x = ±480 and z = ±480
//  (arterials run every 480 m, so every district edge is a real road). Purely derived from
//  plan geometry: deterministic, no RNG, does not change any existing plan data.
//
//  plan.districts[]: { id, key, names, name, theme, color, desc (names-like {zh,en,ja}), rect, cx, cz,
//                      blocks: [blockId], stats: { blocks, lots, population, landmarks, stations, zones } }
//  blocks[i].districtId, lots[i].districtId, landmarks[i].districtId, transit.stations[i].districtId
//  districtAt(plan, x, z) -> district (or null outside the world)
// =====================================================================
import { N, pick as pickName } from '../core/i18n.js';

const EDGE = 480;                // arterial lines that bound the districts
// key: row (N / M / S) + column (W / C / E). theme drives the per-district refinement work (issue #2).
const DEFS = {
  NW: { names: ['绿川区', 'Midorikawa District', '緑川区'], theme: 'riverHead', color: '#5aa469',
    desc: ['绿川上游，河畔绿道与低层住宅，清虚观所在地', 'Upper Midori river: riverside greenways, low-rise homes, Qingxu Taoist Temple', '緑川上流。河畔緑道と低層住宅、清虚観'] },
  NC: { names: ['北辰区', 'Beichen District', '北辰区'], theme: 'northRes', color: '#4f86c6',
    desc: ['北部住宅与商业街区，光明禅寺、北辰站', 'Northern housing and shopping streets; Guangming Chan Temple, Beichen station', '北部の住宅と商店街。光明禅寺、北辰駅'] },
  NE: { names: ['镜湖区', 'Jinghu (Mirror Lake) District', '鏡湖区'], theme: 'lake', color: '#3fa7c9',
    desc: ['镜湖公园与湖畔住宅，城市的休闲后花园', 'Mirror Lake park and lakeside homes: the city\'s back garden', '鏡湖公園と湖畔の住宅地'] },
  MW: { names: ['河西区', 'Hexi District', '河西区'], theme: 'westBank', color: '#8a7cc2',
    desc: ['绿川西岸的老城住宅区，街巷密集，西镇客运站', 'Old residential quarter on the west bank of the Midori; West Town coach station', '緑川西岸の旧市街、西町バスターミナル'] },
  MC: { names: ['中央区', 'Central District', '中央区'], theme: 'cbd', color: '#d9534f',
    desc: ['中央商务区：超高层、中央站交通枢纽、东中央站换乘、地下商业街', 'CBD: supertall towers, Central Station hub, East Central interchange, underground malls', '中心業務地区：超高層、中央駅、東中央駅、地下街'] },
  ME: { names: ['东城区', 'Dongcheng District', '東城区'], theme: 'eastMixed', color: '#e0904a',
    desc: ['东部综合城区，商业与住宅混合，东镇客运站', 'Mixed eastern quarter of shops and homes; East Town coach station', '東部の複合市街地、東町バスターミナル'] },
  SW: { names: ['西林区', 'Xilin District', '西林区'], theme: 'southWest', color: '#9bb24a',
    desc: ['西南低密度住宅区，西林寺', 'Low-density south-west suburbs; Xilin Temple', '南西の郊外住宅地、西林寺'] },
  SC: { names: ['南川区', 'Nanchuan District', '南川区'], theme: 'southRiver', color: '#c77dba',
    desc: ['绿川南岸，河畔公园与南部住宅', 'South bank of the Midori: riverside parks and southern housing', '緑川南岸の公園と住宅'] },
  SE: { names: ['港东区', 'Gangdong District', '港東区'], theme: 'industrial', color: '#7f8c8d',
    desc: ['东南工业与物流区，河口公园，紫云观', 'South-east industry and logistics, river-mouth park, Ziyun Taoist Temple', '南東の工業・物流地区、紫雲観'] },
};
const ROWS = ['N', 'M', 'S'], COLS = ['W', 'C', 'E'];
const row = (z) => (z < -EDGE ? 0 : z > EDGE ? 2 : 1);
const col = (x) => (x < -EDGE ? 0 : x > EDGE ? 2 : 1);

export function buildDistricts(plan) {
  const H = plan.HALF;
  const lim = [-H, -EDGE, EDGE, H];
  const districts = [];
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
    const key = ROWS[r] + COLS[c], d = DEFS[key];
    const names = N(...d.names);
    districts.push({
      id: districts.length, key, names, name: pickName(names), theme: d.theme, color: d.color, desc: N(...d.desc),
      rect: { minX: lim[c], maxX: lim[c + 1], minZ: lim[r], maxZ: lim[r + 1] },
      cx: (lim[c] + lim[c + 1]) / 2, cz: (lim[r] + lim[r + 1]) / 2,
      blocks: [], stats: { blocks: 0, lots: 0, population: 0, landmarks: 0, stations: 0, zones: {} },
    });
  }
  const at = (x, z) => districts[row(z) * 3 + col(x)];
  for (const b of plan.blocks) {
    const d = at(b.cx, b.cz); b.districtId = d.id; d.blocks.push(b.id);
    d.stats.blocks++; d.stats.zones[b.zone] = (d.stats.zones[b.zone] || 0) + 1;
  }
  for (const l of plan.lots) {
    const d = districts[plan.blocks[l.blockId]?.districtId ?? at(l.x, l.z).id];
    l.districtId = d.id; d.stats.lots++; d.stats.population += l.residents || 0;
  }
  for (const lm of plan.landmarks) { const d = at(lm.x, lm.z); lm.districtId = d.id; d.stats.landmarks++; }
  for (const st of plan.transit?.stations || []) { const d = at(st.x, st.z); st.districtId = d.id; d.stats.stations++; }
  return districts;
}

/** district containing world point (x, z), or null outside the world */
export function districtAt(plan, x, z) {
  if (!plan.districts || Math.abs(x) > plan.HALF || Math.abs(z) > plan.HALF) return null;
  return plan.districts[row(z) * 3 + col(x)];
}
