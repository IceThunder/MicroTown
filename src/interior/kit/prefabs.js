// =====================================================================
//  Furniture prefab library. Every prefab is built ONCE (cached geometry, material slots instead of materials) and
//  described by:  { w, d, h, col: [[x0,z0,x1,z1]...] collision boxes (local frame), build }.
//  Local frame: origin = footprint centre on the floor, back at -z, front at +z. Instances rotate/scale the shared geometry.
//  Tier looks come from the palette (material.js), so one geometry serves high / mid / low rooms.
//  Families (for the variation system): see FAMILIES - same-footprint pieces that can be swapped per door seed.
// =====================================================================
import { cached, geoBuilder } from './geo.js';

const defs = {};
const def = (name, o) => { defs[name] = o; };
const hw = (o) => [[-o.w / 2, -o.d / 2, o.w / 2, o.d / 2]];
const solid = (o) => ({ ...o, col: o.col ?? hw(o) });

// ---------------------------------------------------------------- seating
const sofa = (w) => solid({ w, d: 0.95, h: 0.85, build(P) {
  P.box('fabric', -w / 2, 0.08, -0.475, w / 2, 0.42, 0.475).box('fabric', -w / 2, 0.42, -0.475, w / 2, 0.85, -0.125);
  P.box('fabric', -w / 2, 0.42, -0.475, -w / 2 + 0.2, 0.62, 0.475).box('fabric', w / 2 - 0.2, 0.42, -0.475, w / 2, 0.62, 0.475);
  P.box('black', -w / 2, 0, -0.475, w / 2, 0.08, 0.475);
} });
def('sofa3', sofa(2.6)); def('sofa2', sofa(1.8));
def('armchair', solid({ w: 0.9, d: 0.9, h: 0.85, build(P) {
  P.box('black', -0.45, 0, -0.45, 0.45, 0.08, 0.45).box('fabric', -0.45, 0.08, -0.45, 0.45, 0.42, 0.45).box('fabric', -0.45, 0.42, -0.45, 0.45, 0.85, -0.2);
  P.box('fabric', -0.45, 0.42, -0.45, -0.28, 0.65, 0.45).box('fabric', 0.28, 0.42, -0.45, 0.45, 0.65, 0.45);
} }));
const chairBase = (P, seat, back, leg) => {
  for (const [x, z] of [[-0.17, -0.17], [0.17, -0.17], [-0.17, 0.17], [0.17, 0.17]]) P.box(leg, x - 0.015, 0, z - 0.015, x + 0.015, 0.45, z + 0.015);
  P.box(seat, -0.2, 0.43, -0.2, 0.2, 0.47, 0.2);
};
def('chairWood', { w: 0.4, d: 0.4, h: 0.95, col: [[-0.2, -0.2, 0.2, 0.2]], build(P) { chairBase(P, 'fabric', 'wood', 'wood'); P.box('wood', -0.2, 0.47, -0.2, 0.2, 0.95, -0.16); } });
def('chairPadded', { w: 0.4, d: 0.4, h: 0.95, col: [[-0.2, -0.2, 0.2, 0.2]], build(P) { chairBase(P, 'fabric2', 'fabric2', 'wood'); P.box('fabric2', -0.2, 0.43, -0.2, 0.2, 0.52, 0.2).box('fabric2', -0.19, 0.52, -0.2, 0.19, 0.95, -0.15); } });
def('chairModern', { w: 0.4, d: 0.4, h: 0.88, col: [[-0.2, -0.2, 0.2, 0.2]], build(P) {
  for (const x of [-0.18, 0.18]) P.box('steel', x - 0.012, 0, -0.18, x + 0.012, 0.45, -0.15).box('steel', x - 0.012, 0, 0.15, x + 0.012, 0.45, 0.18);
  P.box('white', -0.2, 0.43, -0.2, 0.2, 0.47, 0.2).box('white', -0.19, 0.47, -0.2, 0.19, 0.88, -0.17);
} });
def('stool', { w: 0.36, d: 0.36, h: 0.65, col: [[-0.18, -0.18, 0.18, 0.18]], build(P) {
  P.cyl('wood', 0, 0.62, 0, 0.17, 0.04, 12); for (const [x, z] of [[-0.1, -0.1], [0.1, -0.1], [-0.1, 0.1], [0.1, 0.1]]) P.cyl('steel', x, 0, z, 0.012, 0.62, 5);
} });
def('officeChair', { w: 0.6, d: 0.6, h: 1.05, col: [[-0.3, -0.3, 0.3, 0.3]], build(P) {
  P.cyl('black', 0, 0.05, 0, 0.03, 0.4, 6); for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2; P.box('black', Math.cos(a) * 0.16 - 0.02, 0.02, Math.sin(a) * 0.16 - 0.02, Math.cos(a) * 0.16 + 0.02, 0.06, Math.sin(a) * 0.16 + 0.02); }
  P.box('fabric2', -0.24, 0.45, -0.24, 0.24, 0.5, 0.24).box('fabric2', -0.22, 0.5, -0.27, 0.22, 1.05, -0.2);
} });

// ---------------------------------------------------------------- tables / storage
def('coffeeTable', solid({ w: 0.9, d: 0.6, h: 0.4, build(P) {
  P.box('wood', -0.45, 0.34, -0.3, 0.45, 0.4, 0.3); for (const [x, z] of [[-0.41, -0.26], [0.41, -0.26], [-0.41, 0.26], [0.41, 0.26]]) P.box('wood', x - 0.025, 0, z - 0.025, x + 0.025, 0.34, z + 0.025);
  P.box('wood', -0.4, 0.12, -0.25, 0.4, 0.14, 0.25);
} }));
def('diningTable', solid({ w: 1.0, d: 1.1, h: 0.77, build(P) {
  P.box('wood', -0.5, 0.72, -0.55, 0.5, 0.77, 0.55); for (const [x, z] of [[-0.45, -0.5], [0.45, -0.5], [-0.45, 0.5], [0.45, 0.5]]) P.box('wood', x - 0.03, 0, z - 0.03, x + 0.03, 0.72, z + 0.03);
} }));
def('desk', solid({ w: 1.5, d: 0.5, h: 0.76, build(P) {
  P.box('wood', -0.75, 0.72, -0.25, 0.75, 0.76, 0.25).box('wood', -0.75, 0, -0.25, -0.69, 0.72, 0.25).box('wood', 0.69, 0, -0.25, 0.75, 0.72, 0.25);
  P.box('wood', -0.69, 0.35, -0.25, 0.69, 0.72, -0.22);
} }));
def('wardrobe', solid({ w: 1.0, d: 0.6, h: 2.2, build(P) {
  P.box('wood', -0.5, 0, -0.3, 0.5, 2.2, 0.3).box('darkWood', -0.005, 0.1, 0.3, 0.005, 2.1, 0.305);
  P.box('steel', -0.04, 1.0, 0.3, -0.03, 1.2, 0.32).box('steel', 0.03, 1.0, 0.3, 0.04, 1.2, 0.32);
} }));
def('bedside', solid({ w: 0.4, d: 0.5, h: 0.75, build(P) {
  P.box('wood', -0.2, 0, -0.25, 0.2, 0.5, 0.25).box('darkWood', -0.17, 0.3, 0.25, 0.17, 0.32, 0.255);
  P.cyl('lamp', 0, 0.5, 0, 0.07, 0.25, 8);
} }));
def('tvUnit', solid({ w: 2.2, d: 0.38, h: 0.45, build(P) {
  P.box('darkWood', -1.1, 0, -0.19, 1.1, 0.45, 0.19).box('black', -1.0, 0.1, 0.19, 1.0, 0.11, 0.195);
} }));
def('tv', { w: 1.0, d: 0.085, h: 0.9, col: [], build(P) {
  P.box('black', -0.5, 0, -0.0425, 0.5, 0.9, 0.0125).box('screen', -0.45, 0.05, 0.0125, 0.45, 0.85, 0.0425);
} });
def('bookshelf', solid({ w: 0.9, d: 0.3, h: 1.8, build(P) {
  P.box('wood', -0.45, 0, -0.15, 0.45, 1.8, 0.15).box('black', -0.42, 0.05, -0.12, 0.42, 1.75, 0.16);
  const cols = ['art1', 'art2', 'art3', 'paper', 'plant', 'fabric2'];
  for (let r = 0; r < 5; r++) { P.box('wood', -0.45, 0.05 + r * 0.34, -0.15, 0.45, 0.07 + r * 0.34, 0.15);
    let u = -0.4, i = 0; while (u < 0.36) { const bw = 0.035 + ((i * 7 + r * 3) % 4) * 0.01; P.box(cols[(i + r) % cols.length], u, 0.07 + r * 0.34, -0.1, u + bw, 0.07 + r * 0.34 + 0.2 + ((i * 5) % 3) * 0.03, 0.12); u += bw + 0.004; i++; } }
} }));
def('shoeCabinet', solid({ w: 0.8, d: 0.45, h: 1.0, build(P) { P.box('wood', -0.4, 0, -0.225, 0.4, 1.0, 0.225).box('darkWood', -0.38, 0.1, 0.225, 0.38, 0.9, 0.23); } }));

// ---------------------------------------------------------------- beds
def('bedSingle', solid({ w: 1.0, d: 1.9, h: 0.62, build(P) {
  P.box('wood', -0.5, 0, -0.95, 0.5, 0.32, 0.95).box('bedding', -0.45, 0.32, -0.9, 0.45, 0.5, 0.9).box('white', -0.22, 0.5, -0.9, 0.22, 0.62, -0.4);
} }));
def('bedDouble', solid({ w: 1.7, d: 1.9, h: 1.0, col: [[-0.85, -0.95, 0.85, 0.95]], build(P) {
  P.box('darkWood', -0.85, 0, -0.95, 0.85, 0.35, 0.95).box('bedding', -0.8, 0.35, -0.9, 0.8, 0.55, 0.9).box('darkWood', -0.85, 0.35, -1.0, 0.85, 1.0, -0.9);
  P.box('white', -0.7, 0.55, -0.85, -0.1, 0.68, -0.4).box('white', 0.1, 0.55, -0.85, 0.7, 0.68, -0.4);
} }));
def('catBed', { w: 0.6, d: 0.55, h: 0.3, col: [], build(P) {
  P.cyl('fabric2', 0, 0, 0, 0.27, 0.12, 14).cyl('paper', 0, 0.02, 0, 0.2, 0.1, 14);
  P.box('skin', -0.13, 0.1, -0.1, 0.13, 0.22, 0.1).sphere('skin', 0.12, 0.2, -0.1, 0.08).box('skin', -0.15, 0.16, 0.08, -0.12, 0.3, 0.12);
} });

// ---------------------------------------------------------------- kitchen / bath / laundry
def('fridge', solid({ w: 0.7, d: 0.64, h: 1.85, build(P) {
  P.box('steel', -0.35, 0, -0.32, 0.35, 1.85, 0.32).box('black', -0.3, 0.9, 0.32, -0.2, 1.0, 0.34).box('black', -0.3, 1.1, 0.32, -0.2, 1.4, 0.34);
  P.box('black', -0.35, 1.2, 0.319, 0.35, 1.21, 0.322);
} }));
def('washer', solid({ w: 0.6, d: 0.6, h: 0.85, build(P) {
  P.box('white', -0.3, 0, -0.3, 0.3, 0.85, 0.3).cyl('black', 0, 0.28, 0.3, 0.2, 0.02, 16).box('steel', -0.25, 0.75, 0.3, 0.05, 0.8, 0.31);
} }));
def('counter1m', solid({ w: 1.0, d: 0.62, h: 0.92, build(P) {
  P.box('white', -0.5, 0, -0.31, 0.5, 0.88, 0.31).box('steel', -0.5, 0.88, -0.31, 0.5, 0.92, 0.33).box('darkWood', -0.46, 0.05, 0.31, 0.46, 0.84, 0.315);
} }));
def('sink', { w: 0.5, d: 0.4, h: 0.3, col: [], build(P) { // inset kitchen sink, place at y = counter top (0.92 - 0.01)
  P.box('steel', -0.25, 0, -0.2, 0.25, 0.01, 0.2).box('black', -0.2, 0.011, -0.15, 0.2, 0.013, 0.15).cyl('steel', 0, 0.01, -0.17, 0.012, 0.25, 6);
} });
def('stove', { w: 0.6, d: 0.42, h: 0.02, col: [], build(P) {
  P.box('black', -0.3, 0, -0.21, 0.3, 0.012, 0.21); for (const [x, z] of [[-0.12, -0.07], [0.12, -0.07], [-0.12, 0.09], [0.12, 0.09]]) P.cyl('steel', x, 0.012, z, 0.07, 0.006, 12);
} });
def('wallCabinet', { w: 1.0, d: 0.33, h: 0.6, col: [], build(P) { P.box('white', -0.5, 0, -0.165, 0.5, 0.6, 0.165).box('frame', -0.46, 0.05, 0.165, 0.46, 0.55, 0.17); } });
def('bathtub', solid({ w: 0.9, d: 1.2, h: 0.55, build(P) {
  P.box('white', -0.45, 0, -0.6, 0.45, 0.55, 0.6).box('steel', -0.4, 0.55, -0.55, 0.4, 0.57, 0.55);
} }));
def('toilet', solid({ w: 0.5, d: 0.48, h: 0.9, build(P) {
  P.box('ceramic', -0.25, 0, -0.24, 0.25, 0.4, 0.24).box('ceramic', -0.2, 0.4, -0.24, 0.2, 0.9, -0.06).box('white', -0.2, 0.4, -0.04, 0.2, 0.43, 0.24);
} }));
def('shower', { w: 0.9, d: 0.9, h: 2.0, col: [[-0.45, -0.45, 0.45, 0.45]], build(P) {
  P.box('ceramic', -0.45, 0, -0.45, 0.45, 0.06, 0.45).cyl('steel', 0.3, 0, -0.4, 0.015, 2.0, 6).box('steel', 0.1, 1.9, -0.45, 0.32, 1.93, -0.35).cyl('steel', 0.1, 1.85, -0.38, 0.07, 0.04, 10);
} });
def('vanity', solid({ w: 0.7, d: 0.5, h: 1.7, build(P) {
  P.box('wood', -0.35, 0, -0.25, 0.35, 0.8, 0.25).box('white', -0.35, 0.8, -0.25, 0.35, 0.85, 0.25).box('ceramic', -0.2, 0.85, -0.12, 0.2, 0.87, 0.14).cyl('steel', 0, 0.85, -0.2, 0.012, 0.2, 6);
  P.box('mirror', -0.3, 1.1, -0.25, 0.3, 1.7, -0.24);
} }));

// ---------------------------------------------------------------- decor / light / misc
def('plant', { w: 0.5, d: 0.5, h: 1.2, col: [[-0.2, -0.2, 0.2, 0.2]], build(P) { P.cyl('pot', 0, 0, 0, 0.17, 0.4, 10, 0.22).sphere('plant', 0, 0.75, 0, 0.32); P.sphere('plant', 0.05, 1.05, 0, 0.2); } });
def('floorLamp', { w: 0.4, d: 0.4, h: 1.55, col: [[-0.15, -0.15, 0.15, 0.15]], build(P) {
  P.cyl('black', 0, 0, 0, 0.14, 0.03).cyl('black', 0, 0, 0, 0.012, 1.4).cyl('lamp', 0, 1.3, 0, 0.2, 0.26, 12, 0.12);
} });
def('ceilLamp', { w: 0.44, d: 0.44, h: 0.05, col: [], build(P) { P.cyl('lamp', 0, 0, 0, 0.22, 0.05, 16); } });
def('pendant', { w: 0.5, d: 0.5, h: 1.0, col: [], build(P) { P.cyl('lamp', 0, 0, 0, 0.25, 0.1, 14); P.cyl('black', 0, 0.1, 0, 0.01, 0.75, 4); } });
def('rug', { w: 1, d: 1, h: 0.03, col: [], build(P) { P.box('rug', -0.5, 0, -0.5, 0.5, 0.03, 0.5); } });          // scale to size
def('curtain', { w: 1, d: 0.06, h: 2.4, col: [], build(P) {
  for (let i = 0; i < 5; i++) P.box('fabric2', -0.5 + i * 0.2, 0, -0.03 + (i % 2) * 0.02, -0.5 + (i + 1) * 0.2, 2.4, 0.01 + (i % 2) * 0.02);
  P.box('black', -0.5, 2.4, -0.03, 0.5, 2.43, 0.03);
} });
def('wallArt', { w: 0.8, d: 0.05, h: 0.6, col: [], build(P) {
  P.box('black', -0.4, 0, -0.025, 0.4, 0.6, 0.015).box('paper', -0.36, 0.04, 0.015, 0.36, 0.56, 0.02);
  P.box('art1', -0.28, 0.14, 0.02, -0.04, 0.34, 0.025).box('art2', 0.0, 0.2, 0.02, 0.26, 0.44, 0.025).box('art3', -0.2, 0.36, 0.02, 0.0, 0.48, 0.025);
} });
def('bicycle', { w: 0.5, d: 1.75, h: 1.0, col: [[-0.25, -0.88, 0.25, 0.88]], build(P) {
  for (const z of [-0.55, 0.55]) P.torus('black', 0, 0.33, z, 0.31, 0.025, Math.PI / 2);
  P.box('art1', -0.02, 0.32, -0.55, 0.02, 0.35, 0).box('art1', -0.02, 0.32, -0.02, 0.02, 0.72, 0.02).box('art1', -0.02, 0.7, -0.03, 0.02, 0.74, 0.5).box('art1', -0.02, 0.32, 0.46, 0.02, 0.95, 0.5);
  P.box('black', -0.05, 0.76, -0.14, 0.05, 0.8, 0.05).box('black', -0.13, 0.95, 0.4, 0.13, 0.99, 0.44);
} });
def('guitarStand', { w: 0.4, d: 0.3, h: 1.0, col: [[-0.2, -0.15, 0.2, 0.15]], build(P) {
  P.box('black', -0.2, 0, -0.1, 0.2, 0.02, 0.1).box('black', -0.01, 0.02, -0.12, 0.01, 0.5, -0.1);
  P.box('skin', -0.16, 0.05, -0.08, 0.16, 0.27, 0.0).box('skin', -0.12, 0.27, -0.08, 0.12, 0.47, 0.0).box('black', -0.025, 0.47, -0.07, 0.025, 1.0, -0.02);
} });

// ---------------------------------------------------------------- generic scalable parts (unit shapes; use sx/sy/sz)
def('panelAccent', { w: 1, d: 1, h: 1, col: [], build(P) { P.box('accent', -0.5, 0, -0.5, 0.5, 1, 0.5); } });
def('barSteel', { w: 1, d: 1, h: 1, col: [], build(P) { P.box('steel', -0.5, 0, -0.5, 0.5, 1, 0.5); } });
def('laundryRack', { w: 0.8, d: 0.06, h: 1.9, col: [], build(P) {
  P.cyl('steel', -0.35, 0, 0, 0.03, 1.9, 8).cyl('steel', 0.35, 0, 0, 0.03, 1.9, 8).box('steel', -0.35, 1.85, -0.01, 0.35, 1.88, 0.01);
} });
def('doorLeaf', { w: 0.9, d: 0.04, h: 2.0, col: [], build(P) { P.box('wood', -0.45, 0, -0.02, 0.45, 2.0, 0.02).box('steel', 0.34, 0.95, 0.02, 0.4, 1.0, 0.04); } });
def('doorLeafDark', { w: 1.0, d: 0.04, h: 2.05, col: [], build(P) { P.box('darkWood', -0.5, 0, -0.02, 0.5, 2.05, 0.02).box('steel', 0.4, 0.95, -0.05, 0.47, 1.05, 0.05); } });

export const PREFAB_NAMES = Object.keys(defs);
/** the 30-piece catalogue requested by the owner (the rest are scalable helper parts) */
export const CATALOGUE = ['sofa2', 'sofa3', 'armchair', 'coffeeTable', 'diningTable', 'chairWood', 'chairPadded', 'chairModern', 'stool', 'bedSingle', 'bedDouble',
  'wardrobe', 'bedside', 'tvUnit', 'tv', 'fridge', 'washer', 'counter1m', 'sink', 'stove', 'bathtub', 'toilet', 'shower', 'desk', 'officeChair', 'bookshelf', 'plant',
  'floorLamp', 'ceilLamp', 'rug', 'curtain', 'wallArt', 'catBed', 'bicycle', 'guitarStand'];
/** interchangeable same-footprint groups: variation picks one per door seed */
export const FAMILIES = {
  chair: ['chairWood', 'chairPadded', 'chairModern', 'stool'],
  sofa: ['sofa3'], armchairLike: ['armchair'],
  lamp: ['floorLamp'],
  art: ['wallArt'],
};
export const prefabDef = (name) => { const d = defs[name]; if (!d) throw new Error('kit: unknown prefab ' + name); return d; };
export const prefabGeometry = (name) => cached('prefab:' + name, () => { const P = geoBuilder(); prefabDef(name).build(P); return P.build(); });
/** size + collision list (local frame) - available without touching geometry */
export const prefabInfo = (name) => { const d = prefabDef(name); return { w: d.w, d: d.d, h: d.h, col: d.col ?? [] }; };
