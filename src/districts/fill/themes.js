// Per-district-theme palettes and mix weights for the block-interior fill (issue #36). plan.districts[].theme picks the row.
// Cover type ids (flat ground colours) are shared with index.js.
export const T = { LAWN_A: 1, LAWN_B: 2, SHRUB: 3, FLOWER_A: 4, FLOWER_B: 5, PAVE_A: 6, PAVE_B: 7, PAVE_C: 8, ASPHALT: 9, RUBBER_G: 10, RUBBER_R: 11, CONCRETE: 12, WATER: 13, EARTH: 14, CONCRETE_B: 15, COURT: 16 };

// species: 0 round green, 1 camphor (dark), 2 blossom, 3 ginkgo, 4 conifer, 5 willow (pale), 6 maple (red), 7 bright
export const TREE_COL = [0x5aa845, 0x3f8a3c, 0xf1a9c0, 0xe0c040, 0x2f6f45, 0x8cc05a, 0xc0452d, 0x7ccb52];

const base = {
  lawn: [0x78b24e, 0x6fa947], shrub: 0x4f8f3e, flower: [0xcf7f9a, 0xd9c05e], pave: [0xd8c9a8, 0xaab4bc, 0xb77a5e],
  asphalt: 0x4a4d52, rubber: [0x4f9a5e, 0xc0654a], concrete: [0x9a9da1, 0xb0b3b6], water: 0x4fa3c7, earth: 0x8a7658, court: 0x3f7fae,
  trees: [3, 2, 0.3, 0.6, 0.6, 0.2, 0.1, 1], treeK: 1,
  res: { lawn: 0.5, grove: 0.2, beds: 0.3 }, com: { plaza: 0.55, green: 0.25, seat: 0.2 },
  k: { play: 0.35, bike: 0.55, dry: 0.15, park: 0.3, court: 0.12, seat: 0.3, bench: 0.6 },
};
const mix = (o) => ({ ...base, ...o, k: { ...base.k, ...(o.k || {}) }, res: { ...base.res, ...(o.res || {}) }, com: { ...base.com, ...(o.com || {}) } });

export const THEMES = {
  riverHead: mix({ lawn: [0x6fb04f, 0x65a548], pave: [0xd6cdb4, 0xb3bcb0, 0xa98a6a], trees: [2, 1.2, 0.3, 0.3, 0.4, 2.2, 0, 1], treeK: 1.25, res: { grove: 0.4, lawn: 0.4, beds: 0.2 }, k: { bench: 0.9 } }),
  northRes: mix({ lawn: [0x78b350, 0x6eaa49], k: { play: 0.7, bike: 0.8, dry: 0.3, court: 0.25 }, res: { beds: 0.4, lawn: 0.4, grove: 0.2 } }),
  lake: mix({ lawn: [0x86c45a, 0x7bb853], flower: [0xf07aa6, 0xffd24a], pave: [0xe4d3b1, 0x9fb8c8, 0xd18f7b], trees: [2, 1, 3, 0.4, 0.3, 0.8, 0, 1.5], treeK: 1.15, k: { play: 0.45, seat: 0.5, bench: 0.9 } }),
  westBank: mix({ lawn: [0x6f9f4e, 0x669848], pave: [0xb9a58a, 0x9a9a98, 0x9c6048], flower: [0xc95b6f, 0xe0a83a], trees: [2, 2, 0.1, 1.1, 0.3, 0.3, 0.15, 0.5], treeK: 0.8, k: { dry: 0.85, bike: 0.7, play: 0.15 }, res: { lawn: 0.3, beds: 0.35, grove: 0.15 }, com: { plaza: 0.7, green: 0.1, seat: 0.2 } }),
  cbd: mix({ lawn: [0x6aa84e, 0x62a048], pave: [0xc8c2b6, 0x8f949a, 0xb08f6a], trees: [3, 1.5, 0.5, 0.8, 0.3, 0, 0, 1.5], treeK: 1.0, com: { plaza: 0.7, green: 0.3, seat: 0 }, k: { seat: 0.2, bench: 0.9 } }),
  eastMixed: mix({ lawn: [0x75b04c, 0x6caa45], pave: [0xe0b07a, 0x8fb2c6, 0xc4665a], flower: [0xe8587a, 0xffb32e], com: { plaza: 0.45, green: 0.15, seat: 0.4 }, k: { seat: 0.85, bike: 0.7, park: 0.5 } }),
  southWest: mix({ lawn: [0x82bc55, 0x78b44e], pave: [0xd9cfb5, 0xaeb7b9, 0xb98467], trees: [2.5, 1.6, 0.8, 1.2, 0.6, 0.3, 0.2, 1], treeK: 1.15, k: { play: 0.5, court: 0.35, bench: 0.6 }, res: { lawn: 0.6, grove: 0.25, beds: 0.15 } }),
  southRiver: mix({ lawn: [0x8bb55a, 0x7fae52], earth: 0x8d7a58, trees: [2, 0.6, 0, 1, 0.4, 2.4, 0.1, 0.8], treeK: 1.1, res: { lawn: 0.45, grove: 0.4, beds: 0.15 }, k: { bench: 0.8, play: 0.3 } }),
  industrial: mix({ lawn: [0x7f9b5c, 0x76935a], concrete: [0x8d9096, 0xa2a5a8], pave: [0xb2b5b8, 0x9a9ea2, 0xb8a878], trees: [1.4, 1, 0, 0, 1.2, 0.3, 0, 0.3], treeK: 0.45, k: { park: 0.8 } }),
};
export const themeOf = (d) => THEMES[d?.theme] || THEMES.northRes;

export function coverColors(th) {
  const c = [];
  c[T.LAWN_A] = th.lawn[0]; c[T.LAWN_B] = th.lawn[1]; c[T.SHRUB] = th.shrub; c[T.FLOWER_A] = th.flower[0]; c[T.FLOWER_B] = th.flower[1];
  c[T.PAVE_A] = th.pave[0]; c[T.PAVE_B] = th.pave[1]; c[T.PAVE_C] = th.pave[2]; c[T.ASPHALT] = th.asphalt;
  c[T.RUBBER_G] = th.rubber[0]; c[T.RUBBER_R] = th.rubber[1]; c[T.CONCRETE] = th.concrete[0]; c[T.CONCRETE_B] = th.concrete[1];
  c[T.WATER] = th.water; c[T.EARTH] = th.earth; c[T.COURT] = th.court;
  return c;
}
