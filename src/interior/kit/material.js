// =====================================================================
//  Kit materials.
//   * createKitMaterial(pal): ONE MeshStandardMaterial per room whose shader maps the per-vertex slot (aSlot) to a palette
//     colour / roughness / metalness / emissive (uniform arrays). Tier looks = a different palette, never new geometry.
//     Programs are shared by every room (customProgramCacheKey).
//   * role proxies: invisible meshes named like the old template material keys ('wall','accent','fabric','wood',...) so the
//     variation system (variation.js tintShell) keeps tinting them; the kit material copies their colours before drawing.
//   * floor materials (wood / tile / concrete / stone): textures cached globally; UV is derived from world XZ so 1 m
//     instanced tiles (and scaled partial tiles) line up on a 2 m texture grid.
// =====================================================================
import * as THREE from 'three';
import { SLOT, SLOT_COUNT } from './geo.js';
import { canvasTex, woodTexture, tileTexture } from '../rooms/common.js';
import { mulberry32 } from '../../core/rng.js';

const ROLES = ['wall', 'accent', 'fabric', 'fabric2', 'bedding', 'wood', 'rug', 'pot', 'plant']; // slots tinted by variation.js
// fixed (non-role) slots: [hex, roughness, metalness]
const FIXED = {
  frame: [0xe9e9e6, 0.5, 0], darkWood: [0x5a3d28, 0.6, 0], white: [0xf4f4f0, 0.35, 0], steel: [0xb9bec4, 0.3, 0.7], black: [0x1a1c20, 0.4, 0],
  ceil: [0xfaf6ee, 0.85, 0], paper: [0xece4cc, 1, 0], art1: [0xc9553a, 0.85, 0], art2: [0x3f6f8f, 0.85, 0], art3: [0xd9b44a, 0.85, 0],
  mirror: [0xcfe3ee, 0.08, 0.85], ceramic: [0xf1f1ee, 0.2, 0], skin: [0xd8883a, 0.9, 0],
};
const ROLE_ROUGH = { wall: 0.85, accent: 0.85, fabric: 0.9, fabric2: 0.9, bedding: 0.9, wood: 0.6, rug: 0.95, pot: 0.8, plant: 0.85 };

/** tier palette -> {role: hex}. Same values the old hand-built templates used. */
export const TIER_PALETTE = {
  mid: { wall: 0xf1e9da, accent: 0xd9b48f, fabric: 0x7d8f7a, fabric2: 0xb5835a, bedding: 0xe9e2d4, wood: 0xa97c50, rug: 0xcfc3ad, pot: 0xb5603c, plant: 0x4f7a45 },
  high: { wall: 0xf3eee4, accent: 0x34495a, fabric: 0xc9c1b2, fabric2: 0x2f4a5f, bedding: 0xe9e5dc, wood: 0x6a4a31, rug: 0xd8cfbd, pot: 0xe8e4dc, plant: 0x4f7a45 },
  low: { wall: 0xc9bfa6, accent: 0x9aa28a, fabric: 0x8a5a4a, fabric2: 0x6a6a5a, bedding: 0xb8b2a0, wood: 0x8a6a48, rug: 0x7a6a58, pot: 0x8a4a30, plant: 0x4f7a45 },
};
const TIER_FIXED = { high: { frame: [0x2a2c30, 0.5, 0], ceramic: [0xf6f6f2, 0.12, 0] }, low: { ceil: [0xd2cbb6, 0.9, 0], white: [0xdedbd0, 0.5, 0] } };

const EMPTY = new THREE.BufferGeometry();   // shared, never rendered (proxy meshes are invisible)

/** @returns {{material, proxies:Mesh[], uniforms, set(role,hex), setNight(f), sync(), dispose()}} */
export function createKitMaterial(tier = 'mid', overrides = {}) {
  const base = { ...TIER_PALETTE[tier] || TIER_PALETTE.mid, ...overrides };
  const fixed = { ...FIXED, ...(TIER_FIXED[tier] || {}) };
  const pal = Array.from({ length: SLOT_COUNT }, () => new THREE.Color(1, 1, 1));
  const em = Array.from({ length: SLOT_COUNT }, () => new THREE.Color(0, 0, 0));
  const rough = new Array(SLOT_COUNT).fill(0.85), metal = new Array(SLOT_COUNT).fill(0);
  const proxyMats = {};
  const proxies = ROLES.map(role => {
    const pm = new THREE.MeshBasicMaterial({ color: base[role] }); proxyMats[role] = pm;
    const m = new THREE.Mesh(EMPTY, pm); m.name = role; m.visible = false; m.userData.kitProxy = true;
    pal[SLOT[role]].copy(pm.color); rough[SLOT[role]] = ROLE_ROUGH[role]; return m;
  });
  for (const [k, [hex, r, mt]] of Object.entries(fixed)) { pal[SLOT[k]].set(hex); rough[SLOT[k]] = r; metal[SLOT[k]] = mt; }
  // emissive slots (unlit look: black diffuse + emissive)
  pal[SLOT.lamp].setRGB(0, 0, 0); pal[SLOT.screen].setRGB(0, 0, 0);
  em[SLOT.lamp].setRGB(1.8, 1.6, 1.2); em[SLOT.screen].setRGB(0.18, 0.3, 0.5);
  rough[SLOT.lamp] = rough[SLOT.screen] = 0.5;
  const uniforms = { uPal: { value: pal }, uEm: { value: em }, uRough: { value: rough }, uMetal: { value: metal } };

  const material = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0 });
  material.name = 'kit';
  material.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aSlot;\nvarying float vSlot;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSlot = aSlot;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying float vSlot;\nuniform vec3 uPal[${SLOT_COUNT}];\nuniform vec3 uEm[${SLOT_COUNT}];\nuniform float uRough[${SLOT_COUNT}];\nuniform float uMetal[${SLOT_COUNT}];`)
      .replace('#include <color_fragment>', '#include <color_fragment>\nint sl = int(vSlot + 0.5);\ndiffuseColor.rgb *= uPal[sl];')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = uRough[sl];')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = uMetal[sl];')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += uEm[sl];');
  };
  material.customProgramCacheKey = () => 'microtown-kit-v1';

  const api = {
    material, proxies, uniforms, proxyMats,
    /** copy the (variation-tinted) proxy colours into the shader palette; call before drawing */
    sync() { for (const r of ROLES) pal[SLOT[r]].copy(proxyMats[r].color); },
    set(role, hex) { proxyMats[role].color.set(hex); api.sync(); },
    setNight(f) {
      em[SLOT.lamp].setRGB(1.4 + 0.5 * f, 1.25 + 0.35 * f, 0.95 + 0.2 * f);
      em[SLOT.screen].setRGB(0.18 + 0.4 * f, 0.3 + 0.55 * f, 0.5 + 0.9 * f);
    },
    dispose() { material.dispose(); for (const m of Object.values(proxyMats)) m.dispose(); },
  };
  api.setNight(0);
  return api;
}

// ------------------------------------------------------------------ floors
const texCache = new Map();
function tex(key, make) { let t = texCache.get(key); if (!t) { t = make(); t.userData.shared = true; texCache.set(key, t); } return t; }
function concreteTex() {
  return canvasTex(256, (g, s) => {
    g.fillStyle = '#9a9a98'; g.fillRect(0, 0, s, s); const r = mulberry32(13);
    for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(${r() < 0.5 ? '0,0,0' : '255,255,255'},${(r() * 0.07).toFixed(3)})`; g.fillRect(r() * s, r() * s, 1 + r() * 3, 1 + r() * 3); }
    g.strokeStyle = 'rgba(40,40,40,0.35)'; g.lineWidth = 2; g.strokeRect(0, 0, s, s);
  });
}
function stoneTex() {
  return canvasTex(256, (g, s) => {
    g.fillStyle = '#7a7770'; g.fillRect(0, 0, s, s); const r = mulberry32(17); const n = 2, t = s / n;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const v = 0.85 + r() * 0.3; g.fillStyle = `rgb(${138 * v | 0},${135 * v | 0},${128 * v | 0})`; g.fillRect(x * t + 3, y * t + 3, t - 6, t - 6); }
  });
}
const FLOOR = {
  wood: { map: () => woodTexture('#b98b5a'), roughness: 0.55 },
  tile: { map: () => tileTexture('#dcd9cf'), roughness: 0.4 },
  concrete: { map: concreteTex, roughness: 0.8 },
  stone: { map: stoneTex, roughness: 0.9 },
};
export const FLOOR_VARIANTS = Object.keys(FLOOR);

/** per-room floor material sharing the cached texture; `tint`/`roughness` are the material parameters. */
export function createFloorMaterial(variant, { tint = 0xffffff, roughness } = {}) {
  const d = FLOOR[variant]; if (!d) throw new Error('kit: unknown floor ' + variant);
  const m = new THREE.MeshStandardMaterial({ color: tint, map: tex('floor:' + variant, d.map), roughness: roughness ?? d.roughness, metalness: 0 });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <uv_vertex>', `#include <uv_vertex>
      { vec4 kw = vec4(position, 1.0);
        #ifdef USE_INSTANCING
        kw = instanceMatrix * kw;
        #endif
        kw = modelMatrix * kw;
        vMapUv = (mapTransform * vec3(kw.xz * 0.5, 1.0)).xy; }`);
  };
  m.customProgramCacheKey = () => 'microtown-kit-floor-v1';
  return m;
}

export function createGlassMaterial() {
  return new THREE.MeshStandardMaterial({ color: 0xbfe0f0, transparent: true, opacity: 0.22, roughness: 0.05, depthWrite: false, side: THREE.DoubleSide });
}
