// =====================================================================
//  Hotel Guest Room template (Issue #31 — private detailed room sample).
//  Built from the shared interior kit (src/interior/kit): instanced walls,
//  floors, ceiling & glass panes + one BatchedMesh for all furniture.
//  Supports tiers ('high' | 'mid' | 'low', default 'high') and deterministic
//  seeding via spec.seed / spec.door?.id.
//  Local room coords: +X east, +Z south (entry door on +Z wall), +Y up.
// =====================================================================
import * as THREE from 'three';
import { S, t } from '../../core/i18n.js';
import { mulberry32 } from '../../core/rng.js';
import { createBackdrop, SKY_DAY, SKY_NIGHT } from './common.js';
import { hashStr } from './parts.js';
import { createKitRoom, variantPicker, FAMILIES } from '../kit/index.js';

const PI = Math.PI;
const H2 = Math.PI / 2;

const TIER_SPEC = {
  high: {
    W: 7.6, D: 6.2, H: 2.6,
    foyerW: 2.2, bathX0: 4.4, bathZ: 3.8,
    bedScale: [1.12, 1.0, 1.05],
    hasTub: true, hasShower: true, hasCoffeeTable: true, hasFloorLamp: true,
    palettes: [
      { wall: 0xf4efe6, accent: 0x2f4356, fabric: 0xc8bfb0, fabric2: 0x3b5266, bedding: 0xf2eee6, wood: 0x5c3f28, rug: 0xd6ccb8 },
      { wall: 0xf2eee8, accent: 0x5d4a3a, fabric: 0x9aa49e, fabric2: 0x4b5c54, bedding: 0xf0ece4, wood: 0x4a3525, rug: 0xcfc7b8 },
      { wall: 0xf3f0ec, accent: 0x463d4f, fabric: 0xbda995, fabric2: 0x584c60, bedding: 0xeeeaf0, wood: 0x6b4b32, rug: 0xd2cabf },
    ],
  },
  mid: {
    W: 6.8, D: 5.6, H: 2.6,
    foyerW: 2.0, bathX0: 4.0, bathZ: 3.5,
    bedScale: [1.0, 1.0, 1.0],
    hasTub: true, hasShower: false, hasCoffeeTable: false, hasFloorLamp: true,
    palettes: [
      { wall: 0xf2ebdf, accent: 0x7c8e7e, fabric: 0x8d9b8c, fabric2: 0xb0845c, bedding: 0xefe9dd, wood: 0x9c7248, rug: 0xd0c4ae },
      { wall: 0xeee9e0, accent: 0x6c8094, fabric: 0x7c8fa0, fabric2: 0x9a7a5c, bedding: 0xeaeef2, wood: 0x8a6440, rug: 0xc8c2b4 },
      { wall: 0xf1eae2, accent: 0xb68f72, fabric: 0x9d8672, fabric2: 0x6d7d74, bedding: 0xf2ece2, wood: 0xa67a50, rug: 0xd4c6b2 },
    ],
  },
  low: {
    W: 6.0, D: 5.2, H: 2.6,
    foyerW: 1.9, bathX0: 3.5, bathZ: 3.2,
    bedScale: [0.92, 1.0, 0.96],
    hasTub: false, hasShower: true, hasCoffeeTable: false, hasFloorLamp: false,
    palettes: [
      { wall: 0xe6dfd0, accent: 0x8e9884, fabric: 0x7d6b5d, fabric2: 0x66726a, bedding: 0xe2ddd0, wood: 0x886848, rug: 0xb8ab98 },
      { wall: 0xe2ddd2, accent: 0x7a8894, fabric: 0x6d7782, fabric2: 0x7e6d5e, bedding: 0xdfe2e4, wood: 0x7b5f44, rug: 0xafa89c },
      { wall: 0xe5ded2, accent: 0x9c8972, fabric: 0x846858, fabric2: 0x6a6e64, bedding: 0xe4ddd2, wood: 0x8c6d4c, rug: 0xb6a896 },
    ],
  },
};

function normalizeSpec(spec, doorArg) {
  if (typeof spec === 'string') {
    const m = /^([a-zA-Z]+)_(high|mid|low)_([abc])(?:_|$)/.exec(spec);
    return {
      layoutId: spec,
      tier: (m && m[2]) || doorArg?.tier || 'high',
      variant: (m && m[3]) || 'a',
      seed: undefined,
      door: doorArg || null,
    };
  }
  const s = spec || {};
  const m = typeof s.layoutId === 'string' ? /^([a-zA-Z]+)_(high|mid|low)_([abc])(?:_|$)/.exec(s.layoutId) : null;
  const tier = TIER_SPEC[s.tier] ? s.tier : (m && TIER_SPEC[m[2]] ? m[2] : (TIER_SPEC[s.door?.tier] ? s.door.tier : 'high'));
  const variant = s.variant || (m && m[3]) || 'a';
  const layoutId = s.layoutId || `hotelRoom_${tier}_${variant}`;
  return { layoutId, tier, variant, seed: s.seed, door: s.door || null };
}

function minibarItems(tier) {
  if (tier === 'high') {
    return [
      S('澄泉气泡水 x2', 'Chengquan Sparkling Water x2', '澄泉スパークリング水 x2'),
      S('微町冷萃乌龙 x2', 'MicroTown Cold-Brew Oolong x2', '微町水出し烏龍茶 x2'),
      S('琥珀精酿啤酒 x2', 'Amber Craft Ale x2', '琥珀クラフトビール x2'),
      S('海盐坚果盒 x1', 'Sea-Salt Nut Tin x1', '海塩ナッツ缶 x1'),
    ];
  }
  if (tier === 'mid') {
    return [
      S('澄泉矿泉水 x2', 'Chengquan Mineral Water x2', '澄泉ミネラル水 x2'),
      S('微町乌龙茶 x2', 'MicroTown Oolong Tea x2', '微町烏龍茶 x2'),
      S('柑橘汽水 x1', 'Citrus Soda x1', 'シトラスソーダ x1'),
    ];
  }
  return [
    S('澄泉矿泉水 x2', 'Chengquan Mineral Water x2', '澄泉ミネラル水 x2'),
    S('玄米绿茶 x1', 'Genmai Green Tea x1', '玄米茶 x1'),
  ];
}

function welcomeNoteText(tier) {
  if (tier === 'high') {
    return S(
      '欢迎下榻微町澄海酒店。\n无线网络：Chenghai-Guest\n早餐时间：07:00 – 10:00（二层观景餐厅）\n如需客房服务，请致电前台 8000。',
      'Welcome to MicroTown Chenghai Hotel.\nWi-Fi: Chenghai-Guest\nBreakfast: 07:00 – 10:00 (2F Skyline Dining)\nDial 8000 for concierge service.',
      '微町澄海ホテルへようこそ。\nWi-Fi：Chenghai-Guest\n朝食：07:00 – 10:00（2階スカイダイニング）\nフロント内線は 8000 です。'
    );
  }
  if (tier === 'mid') {
    return S(
      '欢迎入住微町青岚酒店。\n无线网络：Qinglan-Guest\n早餐时间：07:00 – 09:30（一层餐厅）\n退房时间为次日 12:00 前。',
      'Welcome to MicroTown Qinglan Hotel.\nWi-Fi: Qinglan-Guest\nBreakfast: 07:00 – 09:30 (1F Dining Room)\nCheck-out is before 12:00 tomorrow.',
      '微町青嵐ホテルへようこそ。\nWi-Fi：Qinglan-Guest\n朝食：07:00 – 09:30（1階レストラン）\nチェックアウトは翌日12:00までです。'
    );
  }
  return S(
    '欢迎入住微町行旅驿站。\n无线网络：TransitInn-Guest\n一楼大厅提供24小时自助热饮。\n祝您旅途愉快。',
    'Welcome to MicroTown Transit Inn.\nWi-Fi: TransitInn-Guest\n24h complimentary hot drinks in the 1F lobby.\nEnjoy your stay.',
    '微町トラベルインへようこそ。\nWi-Fi：TransitInn-Guest\n1階ロビーにて24時間ドリンクバーをご利用いただけます。\nごゆっくりお過ごしください。'
  );
}

/**
 * Build a Hotel Guest Room template.
 * Accepts either a spec object `{ layoutId?, tier?, variant?, seed?, door? }`
 * or `(layoutId, door)` to match the `src/interior/rooms/index.js` contract.
 */
export function buildHotelRoom(spec = {}, doorArg = null) {
  const cfg = normalizeSpec(spec, doorArg);
  const { layoutId, tier, door } = cfg;
  const T = TIER_SPEC[tier];
  const { W, D, H, foyerW, bathX0, bathZ } = T;

  const seed = Number.isFinite(cfg.seed)
    ? (cfg.seed >>> 0)
    : hashStr(`hotelRoom:${layoutId}:${door?.id ?? '0'}`);
  const rng = mulberry32(seed);
  const pal = T.palettes[Math.floor(rng() * T.palettes.length)];

  const K = createKitRoom({ tier, palette: pal, wallH: H });
  const ext = { t: 0.22 };
  const int = { t: 0.12 };
  const nc = { collide: false };

  // ---- floors (warm wood in bedroom/niche, tile in foyer & en-suite bath) ----
  K.floor('wood', 0, 0, W, D, 0);
  K.floor('tile', 0, bathZ, foyerW, D, 0.02);
  K.floor('tile', bathX0, bathZ, W, D, 0.02);

  // ---- perimeter & partition walls ----
  for (const [x, z] of [[0, 0], [W, 0], [0, D], [W, D]]) K.corner(x, z, 0.22);

  // North wall (z = 0): panoramic city view windows
  const northOpenings = tier === 'low'
    ? [{ a: 0.6, b: 2.8, type: 'window' }, { a: 3.3, b: W - 0.6, type: 'window' }]
    : [{ a: 0.6, b: W * 0.48, type: 'glassDoor' }, { a: W * 0.55, b: W - 0.6, type: 'glassDoor' }];
  K.wallRun('x', 0, 0.11, W - 0.11, { ...ext, openings: northOpenings });

  // South wall (z = D): entry door on the west side
  const doorA = foyerW * 0.42, doorB = doorA + 1.0;
  const doorCX = (doorA + doorB) / 2;
  K.wallRun('x', D, 0.11, W - 0.11, { ...ext, openings: [{ a: doorA, b: doorB, type: 'door' }] });

  // West & East perimeter walls
  K.wallRun('z', 0, 0.11, D - 0.11, ext);
  K.wallRun('z', W, 0.11, D - 0.11, ext);

  // En-suite bathroom walls: west solid wall + north doorway & glass partition
  K.wallRun('z', bathX0, bathZ + 0.06, D - 0.11, int);
  const bathDoorA = bathX0 + 0.15, bathDoorB = bathDoorA + 0.9;
  const glassA = bathDoorB + 0.2, glassB = W - 0.28;
  K.wallRun('x', bathZ, bathX0 + 0.06, W - 0.11, {
    ...int,
    openings: [
      { a: bathDoorA, b: bathDoorB, type: 'door' },
      { a: glassA, b: glassB, type: 'window' },
    ],
  });

  // Entry door leaf & bathroom door leaf
  K.place('doorLeafDark', doorCX, D - 0.03, 0, { sx: 1.0, ...nc });
  K.place('doorLeaf', bathDoorA + 0.06, bathZ + 0.48, H2, { sx: 0.85, ...nc });

  // ---- entry foyer: keycard wall slot + wardrobe ----
  const keycardZ = D - 0.52;
  K.place('barSteel', 0.13, keycardZ, 0, { y: 1.22, sx: 0.02, sy: 0.15, sz: 0.10, ...nc });
  K.place('panelAccent', 0.145, keycardZ, 0, { y: 1.27, sx: 0.01, sy: 0.06, sz: 0.04, ...nc });
  K.place('wardrobe', 0.43, bathZ + 0.62, H2, { sx: tier === 'low' ? 0.85 : 0.95 });

  // ---- mini-bar cabinet / fridge + luggage bench (south niche) ----
  const nicheMidX = (foyerW + bathX0) / 2;
  let fridgeX, fridgeZ;
  if (tier === 'low') {
    fridgeX = bathX0 - 0.52;
    fridgeZ = D - 0.40;
    K.place('fridge', fridgeX, fridgeZ, PI, { sx: 0.78, sy: 0.48, sz: 0.78 });
    K.place('shoeCabinet', foyerW + 0.35, D - 0.36, PI, { sx: 0.75, sy: 0.45, sz: 0.75 });
  } else {
    const counterX = foyerW + 0.58;
    fridgeX = bathX0 - 0.52;
    fridgeZ = D - 0.40;
    K.place('counter1m', counterX, D - 0.43, PI, { sx: tier === 'high' ? 1.05 : 0.90 });
    K.place('fridge', fridgeX, fridgeZ, PI, { sx: 0.82, sy: 0.50, sz: 0.82 });
    // Luggage bench against bathroom west wall
    K.place('shoeCabinet', bathX0 - 0.32, bathZ + 0.72, -H2, { sx: 0.85, sy: 0.45, sz: 0.82 });
  }

  // ---- main bedroom suite ----
  const bedZ = bathZ * 0.51;
  const [bsx, bsy, bsz] = T.bedScale;
  const bedX = 0.18 + 0.95 * bsz;
  const bedHalfW = 0.85 * bsx;

  // Accent headboard wall & framed artwork
  K.place('panelAccent', 0.13, bedZ, 0, { sx: 0.025, sy: 2.25, sz: Math.min(bathZ - 0.45, bedHalfW * 2 + 1.15), ...nc });
  K.place('wallArt', 0.16, bedZ, H2, { y: 1.38, sx: tier === 'high' ? 1.35 : 1.05, sy: 1.0, ...nc });

  // Plush rug, king/queen bed, dual nightstands with warm bedside lamps
  K.place('rug', bedX + 0.30, bedZ, 0, { y: 0.01, sx: 2.35, sz: Math.min(bathZ - 0.55, bedHalfW * 2 + 0.95), ...nc });
  K.place('bedDouble', bedX, bedZ, H2, { sx: bsx, sy: bsy, sz: bsz });

  const nightOff = bedHalfW + 0.26;
  const nightScale = tier === 'low' ? 0.88 : 1.0;
  K.place('bedside', 0.40, Math.max(0.42, bedZ - nightOff), H2, { sx: nightScale, sz: nightScale });
  K.place('bedside', 0.40, Math.min(bathZ - 0.42, bedZ + nightOff), H2, { sx: nightScale, sz: nightScale });

  // Curtains flanking the panoramic north window
  K.place('curtain', 0.52, 0.22, 0, { sx: 0.55, sy: 1.0, ...nc });
  K.place('curtain', W * 0.515, 0.22, 0, { sx: 0.42, sy: 1.0, ...nc });
  K.place('curtain', W - 0.52, 0.22, 0, { sx: 0.55, sy: 1.0, ...nc });

  // Lounge armchair (+ coffee table & floor lamp on higher tiers) by the window
  const loungeX = Math.max(bedX + 1.95, bathX0 - 0.15);
  K.place('armchair', loungeX, 0.86, 0.30, { sx: tier === 'low' ? 0.88 : 0.96, sz: tier === 'low' ? 0.88 : 0.96 });
  if (T.hasCoffeeTable) {
    K.place('coffeeTable', loungeX + 0.98, 0.96, 0, { sx: 0.68, sz: 0.68 });
  }
  if (T.hasFloorLamp) {
    K.place('floorLamp', loungeX - 0.72, 0.62, 0);
  }

  // Wall-mounted TV + credenza on the East wall
  const tvZ = bathZ * 0.35;
  const tvUnitScale = tier === 'high' ? 0.68 : tier === 'mid' ? 0.58 : 0.50;
  const tvScaleX = tier === 'high' ? 1.25 : tier === 'mid' ? 1.08 : 0.95;
  K.place('tvUnit', W - 0.32, tvZ, -H2, { sx: tvUnitScale });
  K.place('tv', W - 0.18, tvZ, -H2, { y: 0.95, sx: tvScaleX, sy: 0.95, ...nc });

  // Desk / vanity with chair & welcome note folder on the East wall
  const deskZ = bathZ - 0.80;
  const deskScale = tier === 'high' ? 0.88 : tier === 'mid' ? 0.80 : 0.72;
  K.place('desk', W - 0.38, deskZ, -H2, { sx: deskScale });
  const chairAlts = FAMILIES.chair.filter(c => c !== 'chairPadded');
  K.place('chairPadded', W - 0.90, deskZ, H2, { alts: chairAlts });
  // Welcome note portfolio on desk surface
  K.place('panelAccent', W - 0.38, deskZ + 0.08, 0, { y: 0.76, sx: 0.24, sy: 0.015, sz: 0.32, ...nc });

  // ---- en-suite bathroom ----
  const vanityX = bathX0 + 0.62;
  const toiletX = bathX0 + (W - bathX0) * 0.52;
  K.place('vanity', vanityX, D - 0.38, PI, { sx: tier === 'high' ? 1.15 : 0.92 });
  K.place('toilet', toiletX, D - 0.38, PI);

  let bathSpotX = W - 0.62, bathSpotZ = D - 0.80;
  if (T.hasTub && T.hasShower) {
    K.place('shower', W - 0.58, bathZ + 0.55, -H2);
    K.place('bathtub', W - 0.58, D - 0.74, 0);
    bathSpotX = W - 0.65; bathSpotZ = D - 0.75;
  } else if (T.hasTub) {
    K.place('bathtub', W - 0.58, D - 0.74, 0);
    bathSpotX = W - 0.65; bathSpotZ = D - 0.75;
  } else {
    K.place('shower', W - 0.58, D - 0.60, -H2);
    bathSpotX = W - 0.62; bathSpotZ = D - 0.65;
  }

  // ---- ceiling + recessed ceiling lamps ----
  K.ceiling(-0.11, -0.11, W + 0.11, D + 0.11, H);
  const lampPts = [
    [doorCX, bathZ + (D - bathZ) * 0.5],
    [W * 0.32, bathZ * 0.5],
    [W * 0.74, bathZ * 0.5],
    [(bathX0 + W) * 0.5, (bathZ + D) * 0.5],
  ];
  for (const [lx, lz] of lampPts) {
    K.place('ceilLamp', lx, lz, 0, { y: H - 0.05, group: 'ceiling', ...nc });
  }

  const built = K.finish();
  const root = new THREE.Group();
  root.name = `hotelRoom_${tier}`;
  root.add(built.root);
  const ceiling = built.ceiling;
  ceiling.name = 'ceiling';
  built.root.remove(ceiling);
  root.add(ceiling);

  // ---- lighting & city skyline backdrop ----
  const hemi = new THREE.HemisphereLight(0xfff5e4, 0x6f5b46, 0.55);
  const lights = [
    [doorCX, 2.25, bathZ + (D - bathZ) * 0.5, 0xffdfb4, 7],
    [W * 0.35, 2.25, bathZ * 0.52, 0xffd7a0, 9],
    [W * 0.75, 2.25, bathZ * 0.52, 0xffdfb4, 9],
    [(bathX0 + W) * 0.5, 2.25, (bathZ + D) * 0.5, 0xf2f6ff, 6],
  ].map(([x, y, z, col, dist]) => {
    const l = new THREE.PointLight(col, 0, dist, 1.6);
    l.position.set(x, y, z);
    return l;
  });
  const backdrop = createBackdrop(42, 48, 29 + (seed % 97));
  root.add(hemi, ...lights, backdrop.group);

  // ---- TV screen glow mesh (toggled by src/interior/interact/interactables.js) ----
  const tvGlow = new THREE.Mesh(
    new THREE.PlaneGeometry(0.90 * tvScaleX, 0.76),
    new THREE.MeshStandardMaterial({ color: 0x05080c, emissive: 0x000000, emissiveIntensity: 2, roughness: 0.3 })
  );
  tvGlow.name = 'hotel_tv_screen';
  tvGlow.rotation.y = -H2;
  tvGlow.position.set(W - 0.23, 1.38, tvZ);
  tvGlow.visible = false;
  tvGlow.matrixAutoUpdate = false;
  tvGlow.updateMatrix();
  root.add(tvGlow);

  // ---- interactables ----
  const interactables = [
    {
      id: 'hotel_tv',
      kind: 'tv',
      label: S('酒店电视', 'Hotel TV', 'ホテルテレビ'),
      position: [W - 0.45, 1.35, tvZ],
      radius: 3.4,
      screen: tvGlow,
      approach: [W - 1.5, tvZ],
      subtitle: S(
        '“欢迎收看微町酒店频道——今日晴间多云，轻轨全线正点运行。”',
        '"Welcome to MicroTown Hotel Channel — partly sunny today, all LRT lines on schedule."',
        '「微町ホテルチャンネルへようこそ。本日は晴れ時々曇り、LRT全線平常運転です。」'
      ),
    },
    {
      id: 'hotel_minibar',
      kind: 'fridge',
      label: S('迷你吧', 'Mini-bar', 'ミニバー'),
      position: [fridgeX, 0.65, fridgeZ - 0.15],
      radius: 1.9,
      approach: [nicheMidX, bathZ + 0.6],
      items: minibarItems(tier),
    },
    {
      id: 'hotel_bed',
      kind: 'bed',
      label: t('i.bed'),
      position: [bedX + 0.4, 0.55, bedZ],
      radius: 2.0,
      approach: [bedX + 1.35, bedZ],
    },
    {
      id: 'hotel_desk',
      kind: 'desk',
      label: S('欢迎信与书桌', 'Desk & Welcome Note', 'デスク・案内状'),
      position: [W - 0.5, 0.85, deskZ],
      radius: 1.9,
      approach: [W - 1.55, deskZ],
      text: welcomeNoteText(tier),
      hint: S(
        '（信封里夹着一张印有城市天际线的房卡套）',
        '(Inside the folder is a keycard sleeve showing the city skyline)',
        '（フォルダには街のスカイラインが描かれたカードキー入れが挟まっている）'
      ),
    },
    {
      id: 'hotel_bath',
      kind: 'bath',
      label: S('独立卫浴', 'En-suite Bath', 'バスルーム'),
      position: [bathSpotX, 0.8, bathSpotZ],
      radius: 2.1,
      approach: [bathX0 + 1.0, bathZ + 0.85],
      subtitle: S(
        '（温热的水雾散去，旅途的疲惫一扫而空）',
        '(Warm steam clears away the fatigue of the journey)',
        '（温かい湯気に包まれ、旅の疲れがすっと抜けた）'
      ),
    },
    {
      id: 'hotel_window',
      kind: 'window',
      label: S('观景落地窗', 'City View Window', 'パノラマ窓'),
      position: [W * 0.42, 1.45, 0.25],
      radius: 2.2,
      approach: [W * 0.42, 1.05],
      subtitle: S(
        '（落地窗外是微町层叠的楼宇与远处的河岸线）',
        '(Floor-to-ceiling glass frames MicroTown’s skyline and distant riverfront)',
        '（大きな窓の向こうに微町の街並みと川辺が広がっている）'
      ),
    },
  ];

  const spawn = { x: doorCX, z: D - 0.92, yaw: 0 };
  const exit = { x: doorCX, z: D - 0.45, r: 1.1 };
  const bounds = { minX: 0.15, maxX: W - 0.15, minZ: 0.15, maxZ: D - 0.15 };

  const decor = {
    spawn, W, D, H, tier, bounds, interactables,
    storeys: [{
      colliders: K.colliders,
      windows: [], // hotelRoom places its own pleated curtains around the panoramic windows
      parent: root,
      dy: 0,
      rooms: [
        [0, 0, W, bathZ, 'bed'],
        [0, bathZ, foyerW, D, 'genkan'],
        [bathX0, bathZ, W, D, 'bath'],
      ],
    }],
  };

  const api = {
    id: 'hotelRoom',
    layoutId,
    tier,
    seed,
    root,
    group: root,
    ceiling,
    colliders: K.colliders,
    bounds,
    spawn,
    exit,
    interactables,
    decor,
    bgDay: SKY_DAY,
    bgNight: SKY_NIGHT,
    dollhouse: { x: W / 2, z: D / 2, size: Math.max(W, D) * 1.45 },
    kit: K,
    applyDoor(d) { K.applyVariants(variantPicker(d, ':hotel')); },
    setNight(f) {
      hemi.intensity = 1.0 - 0.80 * f;
      for (const l of lights) l.intensity = 2.2 * (0.28 + 0.72 * f);
      K.kitMaterial.setNight(f);
      backdrop.setNight(f);
    },
    update() {},
    dispose() {
      tvGlow.geometry.dispose();
      tvGlow.material.dispose();
      K.dispose();
      backdrop.geos.forEach(g => g.dispose());
      backdrop.mats.forEach(m => m.dispose());
    },
  };
  api.setNight(0);
  return api;
}

export function build(layoutId = 'hotelRoom_high_a', door = null) {
  return buildHotelRoom({ layoutId, door });
}

export default { id: 'hotelRoom', build, buildHotelRoom };
