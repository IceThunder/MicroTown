// =====================================================================
//  上海型 planning profile (target numbers for generatePlan / doors)
//  Source: 北上深_10-20万人城市建筑业态分类与比例数据集 (2026-12-15)
//    - 3.1 counts + floor areas (万㎡), 3.3 area shares, 4.1 / 4.3 tier shares: all "上海" column
//  Dataset base = 150,000 residents; MicroTown plans ~156,000 -> every absolute
//  number is scaled x1.04 (SCALE). Shares / tier percentages are not scaled.
//  Pure data + pure helpers (no imports) so Node scripts, cityPlan and doors can share it.
//
//  COUNTING RULES (one "unit" per ...)
//   residential   : one lot with use house | apartment | apartmentLow | residentialTower | mixed = one 楼栋.
//                   "mixed" (下店上住) is classed by its dominant function = residential; its ground floor
//                   is counted as shop area/units of the shop categories (the 混合标签 of the dataset).
//   retail/food/service/entertainment : one SHOP DOOR (type 'shop', see doors.js) = one store unit.
//                   Each shop door carries door.biz = retail|food|service|entertainment|lodging-free.
//                   Landmark doors of supermarket / convenienceStore (type 'shop') and shoppingMall /
//                   departmentStore (type 'mall') count as ONE retail unit each (their inner tenants are
//                   interior detail, not separate doors).
//   lodging       : one hotel lot = one property + each lot flagged lot.inn (economy inn / minsu on the
//                   ground-upper floor of a 'mixed' lot) = one property. Hotels have no door.
//   office        : one lot with use office or bank (banks are B2 商务). Supertall towers are office.
//   public        : one lot whose use is a civic/education/medical/culture/sport/religion landmark
//                   (cityHall government policeHQ policeBox fireStation hospital school* university library
//                   museum shrine temple stadium parkHouse communityHall). Clinics, kindergartens, day-care
//                   and 居委会 have no dedicated renderer and are built as communityHall / schoolElementary /
//                   policeBox lots (see plan.stats.profile.notes).
//   transport     : trainStation, parkingGarage, parkingLot (also stands for bus depot / charging / WC /
//                   substation pockets), postOffice.
//   industrial    : one lot with use factory | warehouse.
//   park          : one block of zone 'park' or 'lakePark' (the lake superblock counts as ONE park);
//                   the river greenways ('riverside' blocks) are reported separately (skeleton-fixed).
//
//  AREA RULES (建筑面积 GFA, m2)
//   generic lot : w * d * COVERAGE * floors   (COVERAGE 0.45; supertall towers 0.2: slender tower + plaza)
//   block-scale landmarks (lot.floors = 0): NOMINAL_GFA[use]
//   shop lots (commercial) : GFA split over the lot's shop doors by door.biz
//   mixed lot : 70% of the ground floor (MIXED_SHOP_SHARE) -> shops by biz; the rest -> residential
//   shopping mall: 30% of GFA -> entertainment (cinema / KTV), rest retail
//   inn flag  : INN_GFA_SHARE of one footprint -> lodging
//
//  TIER RULES : shares are of building count (residential, office, lodging, public, industrial,
//   transport) or of shop doors (retail, food, service, entertainment). high/mid/low.
// =====================================================================
export const SCALE = 1.04;
export const COVERAGE = 0.45;
export const SUPERTALL_COVERAGE = 0.2;
export const INN_GFA_SHARE = 0.5;
export const MIXED_SHOP_SHARE = 0.7;  // share of a mixed building's ground floor that is shops
export const MALL_ENT_SHARE = 0.3;    // share of a shopping mall's GFA that is cinema / KTV / arcade (entertainment)
export const M2_PER_PERSON = 34; // dataset 495 万㎡ / 15 万人 = 33 m2 of residential GFA per resident; +3% vacancy/common area
export const HOUSE_RESIDENTS = 4;

export const CATEGORIES = [
  'residential', 'retail', 'food', 'lodging', 'entertainment', 'office',
  'service', 'public', 'transport', 'industrial', 'park',
];
export const CATEGORY_ZH = {
  residential: '居住', retail: '商业零售', food: '餐饮', lodging: '住宿', entertainment: '休闲娱乐',
  office: '商务办公', service: '生活服务', public: '公共服务', transport: '交通市政', industrial: '产业仓储', park: '公园广场',
};

// 3.1 上海 (150k base): count, GFA 万㎡ (park: green area 万㎡)
const BASE = {
  residential: [1100, 495], retail: [2950, 27], food: [1200, 12], lodging: [70, 7.5],
  entertainment: [115, 10.5], office: [21, 27], service: [900, 6.5], public: [200, 42],
  transport: [90, 9], industrial: [45, 22], park: [18, 48],
};
export const COUNT = {}, AREA_WAN = {};
for (const k of CATEGORIES) {
  COUNT[k] = Math.round(BASE[k][0] * SCALE);
  AREA_WAN[k] = +(BASE[k][1] * SCALE).toFixed(2);
}
// 3.3 上海 area shares (%), 10 built categories
export const AREA_SHARE = {
  residential: 75.2, retail: 4.1, food: 1.8, lodging: 1.1, entertainment: 1.6,
  office: 4.1, service: 1.0, public: 6.4, transport: 1.4, industrial: 3.3,
};
// 4.1 / 4.3 上海 tiers [high, mid, low] in %. industrial / transport: dataset gives no number
// (4.3 only says "中档为主"), assumed 15/55/30 and 10/60/30.
export const TIER = {
  residential: [15, 55, 30], retail: [10, 60, 30], food: [8, 58, 34], entertainment: [15, 55, 30],
  office: [18, 45, 37], lodging: [18, 57, 25], service: [15, 60, 25], public: [15, 45, 40],
  industrial: [15, 55, 30], transport: [10, 60, 30],
};
export const TIER_NAMES = ['high', 'mid', 'low'];
// share of shop doors per biz (counts 3.1 retail/food/service/entertainment)
const SHOP_TOTAL = COUNT.retail + COUNT.food + COUNT.service + COUNT.entertainment;
export const SHOP_BIZ_SHARE = {
  food: COUNT.food / SHOP_TOTAL, service: COUNT.service / SHOP_TOTAL, entertainment: COUNT.entertainment / SHOP_TOTAL,
};
SHOP_BIZ_SHARE.retail = 1 - SHOP_BIZ_SHARE.food - SHOP_BIZ_SHARE.service - SHOP_BIZ_SHARE.entertainment;
export const SHOP_UNITS_TARGET = SHOP_TOTAL;

// relative floor area of one store unit per biz (dataset 3.1: GFA / count -> 91.5 / 100 / 72 / 913 m2);
// a shop lot's / mixed ground floor's GFA is split between its doors in these proportions
export const SHOP_AREA_WEIGHT = { retail: 91.5, food: 100, service: 72, entertainment: 913 };

const USE_CAT = {
  house: 'residential', apartment: 'residential', apartmentLow: 'residential', residentialTower: 'residential', mixed: 'residential',
  commercial: 'shop', supermarket: 'retail', convenienceStore: 'retail', lifestyleCenter: 'retail', shoppingMall: 'retail', departmentStore: 'retail',
  hotel: 'lodging', office: 'office', bank: 'office',
  cityHall: 'public', government: 'public', policeHQ: 'public', policeBox: 'public', fireStation: 'public', hospital: 'public',
  schoolElementary: 'public', schoolJunior: 'public', schoolHigh: 'public', university: 'public', library: 'public',
  museum: 'public', shrine: 'public', temple: 'public', stadium: 'public', parkHouse: 'public', communityHall: 'public',
  trainStation: 'transport', transitStation: 'transport', parkingGarage: 'transport', parkingLot: 'transport', postOffice: 'transport',
  factory: 'industrial', warehouse: 'industrial',
};
/** category of a lot use ('shop' = commercial lot whose area/units split by door.biz) */
export const categoryOfUse = (use) => USE_CAT[use] || null;

// nominal GFA (m2) for block-scale landmarks whose lot.floors is 0 (renderer draws campus / grounds)
export const NOMINAL_GFA = {
  cityHall: 24000, government: 18000, policeHQ: 9000, fireStation: 3500, hospital: 20000,
  schoolElementary: 2500, schoolJunior: 3500, schoolHigh: 5000, university: 40000, library: 12000,
  museum: 15000, shrine: 1500, temple: 1500, stadium: 3000, parkHouse: 1000, communityHall: 700,
  shoppingMall: 35000, lifestyleCenter: 9000, trainStation: 8000, parkingLot: 400, policeBox: 150,
};

/** building GFA (m2) of a lot, before splitting between categories */
export const FIXED_GFA = { convenienceStore: 120, supermarket: 1500, policeBox: 150 }; // small shops sit on a bigger lot
export function lotGfa(lot) {
  if (lot.use === 'house') return HOUSE_GFA;
  if (FIXED_GFA[lot.use]) return FIXED_GFA[lot.use];
  if (lot.floors > 0) return lot.w * lot.d * (lot.supertall ? SUPERTALL_COVERAGE : COVERAGE) * lot.floors;
  return NOMINAL_GFA[lot.use] || 0;
}

/** Full stats of a plan against the profile (used by plan.stats.profile and scripts). */
export function summarize(plan) {
  const cats = {};
  for (const k of CATEGORIES) cats[k] = { count: 0, gfa: 0, residents: 0, tier: { high: 0, mid: 0, low: 0 } };
  const shopDoors = {};
  for (const d of plan.doors) if (d.biz) (shopDoors[d.lotId] = shopDoors[d.lotId] || []).push(d);
  for (const lot of plan.lots) {
    const c = categoryOfUse(lot.use);
    if (!c) continue;
    const g = lotGfa(lot);
    const ds = shopDoors[lot.id] || [];
    if (c === 'residential') {
      const gs = lot.use === 'mixed' && lot.floors > 0 ? MIXED_SHOP_SHARE * g / lot.floors : 0; // ground floor: 70% shops, rest lobby
      cats.residential.count++; cats.residential.gfa += g - gs; cats.residential.residents += lot.residents || 0;
      cats.residential.tier[lot.tier || 'mid']++;
      const sw = ds.reduce((s, d) => s + SHOP_AREA_WEIGHT[d.biz], 0);
      for (const d of ds) { cats[d.biz].count++; cats[d.biz].gfa += gs * SHOP_AREA_WEIGHT[d.biz] / sw; cats[d.biz].tier[d.tier]++; }
      if (lot.inn) { cats.lodging.count++; cats.lodging.gfa += lot.w * lot.d * COVERAGE * INN_GFA_SHARE; cats.lodging.tier[lot.innTier || 'mid']++; }
    } else if (c === 'shop') {
      const sw = ds.reduce((s, d) => s + SHOP_AREA_WEIGHT[d.biz], 0);
      for (const d of ds) { cats[d.biz].count++; cats[d.biz].gfa += g * SHOP_AREA_WEIGHT[d.biz] / sw; cats[d.biz].tier[d.tier]++; }
    } else if (c === 'retail') {
      const e = lot.use === 'shoppingMall' ? MALL_ENT_SHARE * g : 0;
      cats.retail.count++; cats.retail.gfa += g - e; cats.entertainment.gfa += e; cats.retail.tier[ds[0] ? ds[0].tier : 'mid']++;
    } else {
      cats[c].count++; cats[c].gfa += g; cats[c].tier[lot.tier || 'mid']++;
    }
  }
  let riverside = 0, lakeParks = 0;
  for (const b of plan.blocks) {
    if (b.zone === 'lakePark') lakeParks++;
    if (b.zone === 'park') cats.park.count++;
    if (b.zone === 'park' || b.zone === 'lakePark') cats.park.gfa += b.w * b.d;
    if (b.zone === 'riverside') riverside += b.w * b.d;
  }
  if (lakeParks) cats.park.count++; // the lake superblock is ONE park
  const tot = CATEGORIES.filter(k => k !== 'park').reduce((s, k) => s + cats[k].gfa, 0);
  for (const k of CATEGORIES) {
    const c = cats[k];
    c.wan = +(c.gfa / 1e4).toFixed(2);
    c.share = k === 'park' ? null : +(100 * c.gfa / tot).toFixed(1);
    c.target = { count: COUNT[k], wan: AREA_WAN[k], share: AREA_SHARE[k] ?? null, tier: TIER[k] || null };
    const n = c.tier.high + c.tier.mid + c.tier.low;
    c.tierPct = n ? [c.tier.high, c.tier.mid, c.tier.low].map(v => +(100 * v / n).toFixed(1)) : null;
  }
  return { totalWan: +(tot / 1e4).toFixed(1), riversideGreenWan: +(riverside / 1e4).toFixed(1), cats };
}

// ---- layout knobs used by generatePlan (tuned so the plan lands on the numbers above) ----
export const HOUSE_GFA = 240; // detached house: floor area per house (m2)
export const LAYOUT = {
  HOUSE_BLOCKS: 7,                 // resLow blocks kept as low-rise house districts (5 x 4 houses each)
  SHOP_W_COMMERCIAL: 3.3,          // m of frontage per shop unit, shop-front strips
  SHOP_W_MIXED: 4.2,               // idem, ground floor of mixed (下店上住) buildings
  CBD_USES: [['residentialTower', 3], ['mixed', 3], ['commercial', 2.2], ['hotel', 1.5]],
  COMMERCIAL_USES: [['commercial', 3.4], ['mixed', 2.2], ['none', 1.0]],
  FLOORS: {
    residentialTower: [10, 20], mixed: [4, 9], commercial: [2, 3], hotel: [6, 9],
    apartment_high: [4, 6], apartment_low: [2, 4], apartmentLow: [3, 4], factory: [1, 1], warehouse: [1, 1],
  },
  DIM_HIGH: [86, 42], DIM_LOWRISE: [76, 38], DIM_TOWER: [46, 46], DIM_LOW: [64, 34], DIM_INDUSTRIAL: [88, 44],
  RESHIGH_TWO: 1.0, RESLOW_TWO: 0.9, TOWER_HIGH: 0.12, TOWER_LOW: 0.02, OLD_LOW: 0.08,
  MIXED_ARTERIAL: 0.4, MIXED_AVENUE: 0.2,
  OFFICES_CBD: 12, OFFICES_BIZ: 5,   // + 5 banks (landmarks) = 22 office buildings
  POLICE_BOXES: 9,
  CONV_STEP: 440,
  COMMUNITY_STEP: 230,
  KINDERGARTEN_EVERY: 7,
  PARK_CONVERT: 12,                 // resLow blocks turned into pocket parks (18 park blocks + lake park)
};
