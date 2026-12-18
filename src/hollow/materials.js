// Shared material library for hollow buildings (one instance per material name, reused by every shell / interior).
// Names: wall, upper, glass, metal, sign, vc (interior vertex-colour), lamp (emissive panels). Aliases: floor->vc, emissive->lamp.
//
// Bloom note: UnrealBloom sees the RAW linear HDR frame (tone mapping + exposure happen afterwards in OutputPass), threshold ~0.82.
// So lamps / signs are kept at raw emissive ~1.0-1.3 (they glow gently), walls / ceilings stay < 0.8 (never bloom).
// Exposure falls 0.95 -> 0.55 at night, hence the "underground / indoor" boosts below for non-blooming surfaces.

/** shared interior uniforms (module singletons: every patched material, in any module, reads the same values) */
export const interiorUniforms = { ceil: { value: 0.5 }, ug: { value: 1 }, ugLamp: { value: 1 } };

/**
 * Patch a vertex-colour MeshStandardMaterial for hollow interiors:
 *  - opts.tint (default true): emissive follows the vertex colour (glow follows the albedo)
 *  - ceiling faces (world normal pointing down) become a clean light-grey ceiling: the sun/hemisphere term (brownish ground colour on
 *    downward faces) is replaced by a constant neutral level (day and night alike); opts.ceil=false skips it (lamps)
 *  - below ground (world y < -1) the emissive is scaled by interiorUniforms.ug (opts.lamp: .ugLamp) so cellars look the same day and night
 */
export function patchInterior(m, opts = {}) {
  const tint = opts.tint !== false, ceil = opts.ceil !== false, ugU = opts.lamp ? 'uIugLamp' : 'uIug';
  // The flags are baked into the function SOURCE on purpose: three's default program cache key is onBeforeCompile.toString(), and a
  // material.clone() (public.js) keeps only the function - so differently-configured patches must have different source text.
  const src = `return function (sh) {
    sh.uniforms.uICeil = U.ceil; sh.uniforms.uIug = U.ug; sh.uniforms.uIugLamp = U.ugLamp;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\\nvarying float vIWY;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\\n  vIWY = (modelMatrix * vec4(transformed, 1.0)).y;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\\nvarying float vIWY;\\nuniform float uICeil, uIug, uIugLamp;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\\n${tint ? '  totalEmissiveRadiance *= vColor.rgb;\\n' : ''}  float iUg = step(vIWY, -1.0);\\n  totalEmissiveRadiance *= mix(1.0, ${ugU}, iUg);\\n${ceil ? CEIL_A : ''}')
      .replace('#include <aomap_fragment>', '#include <aomap_fragment>\\n${ceil ? CEIL_GLSL : ''}');
  };`;
  m.onBeforeCompile = new Function('U', 'CEIL_A', 'CEIL_GLSL', src)(interiorUniforms, CEIL_A, CEIL_GLSL);
  return m;
}
const CEIL_A = '  vec3 iWn = inverseTransformDirection(normal, viewMatrix); float iCd = smoothstep(0.55, 0.9, -iWn.y); totalEmissiveRadiance *= 1.0 - iCd;';
const CEIL_GLSL = '  reflectedLight.directDiffuse *= 1.0 - iCd; reflectedLight.indirectDiffuse *= 1.0 - iCd; reflectedLight.indirectDiffuse += iCd * vec3(uICeil * mix(1.0, uIug, iUg));';

export function createMaterialLib(ctx) {
  const { THREE } = ctx;
  const mats = {};
  const night = { v: 0 };
  const vc = (o = {}) => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0, ...o });
  const tex = (cv, rep = true) => {
    const t = new THREE.CanvasTexture(cv);
    t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    if (rep) t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return t;
  };
  const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

  mats.wall = vc();
  mats.metal = vc({ roughness: 0.35, metalness: 0.6 });
  mats.vc = patchInterior(vc({ emissive: 0xfff6ea, emissiveIntensity: 0.12 }));   // near-neutral: the old 0xffe2b0 tinted every interior beige (#5)
  mats.lamp = patchInterior(vc({ emissive: 0xffffff, emissiveIntensity: 0.8, roughness: 0.4 }), { ceil: false, lamp: true });
  mats.glass = new THREE.MeshStandardMaterial({ color: 0x9cc3d4, roughness: 0.06, metalness: 0.25, transparent: true, opacity: 0.26, depthWrite: false, side: THREE.DoubleSide, emissive: 0xffd9a0, emissiveIntensity: 0 });

  { // upper floors: window grid. 4x2 windows per tile (12.8 m x 7.2 m), some randomly lit at night
    const W = 256, H = 128, a = canvas(W, H), e = canvas(W, H), g = a.getContext('2d'), q = e.getContext('2d');
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, W, H); q.fillStyle = '#000'; q.fillRect(0, 0, W, H);
    let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) {
      const x = i * 64 + 10, y = j * 64 + 14;
      g.fillStyle = '#566f80'; g.fillRect(x, y, 44, 34); g.fillStyle = '#9db6c4'; g.fillRect(x, y, 44, 12);
      g.fillStyle = '#d8d8d4'; g.fillRect(x - 2, y + 34, 48, 4);
      if (rnd() < 0.55) { q.fillStyle = rnd() < 0.5 ? '#ffd9a0' : '#fff0d0'; q.fillRect(x, y, 44, 34); }
    }
    mats.upper = vc({ map: tex(a), emissiveMap: tex(e), emissive: 0xffffff, emissiveIntensity: 0 });
  }
  { // shop fascia atlas: 2 cols x 8 rows, cell 0 = dark board
    const NAMES = ['COFFEE', 'BAKERY', 'BOOKS', 'RAMEN', 'PHARMACY', 'FLORIST', 'FASHION', 'MARKET', 'SUSHI', 'CAMERA', 'TEA HOUSE', 'DELI', 'GAMES', 'OPTICAL', 'CLEANERS'];
    const COLS = ['#c8372d', '#2d6cc8', '#2f9e5b', '#d98a1c', '#7a3fb0', '#1a9aa0', '#e0457b', '#3c4a57'];
    const W = 1024, H = 1024, a = canvas(W, H), g = a.getContext('2d');
    g.fillStyle = '#1c1f22'; g.fillRect(0, 0, W, H);
    g.textAlign = 'center'; g.textBaseline = 'middle';
    for (let i = 1; i < 16; i++) {
      const cx = (i % 2) * 512, cy = Math.floor(i / 2) * 128;
      g.fillStyle = COLS[i % COLS.length]; g.fillRect(cx + 4, cy + 4, 504, 120);
      g.strokeStyle = '#fff'; g.lineWidth = 4; g.strokeRect(cx + 12, cy + 12, 488, 104);
      g.fillStyle = '#fff'; g.font = 'bold 66px sans-serif'; g.fillText(NAMES[i - 1], cx + 256, cy + 68);
    }
    const t = tex(a, false);
    mats.sign = new THREE.MeshStandardMaterial({ map: t, emissiveMap: t, emissive: 0xffffff, emissiveIntensity: 0.25, roughness: 0.5 });
  }
  mats.floor = mats.vc; mats.emissive = mats.lamp;

  const lib = {
    mat: (name) => mats[name] || mats.wall,
    mats,
    /** uv rect of sign cell i (0 = dark board) in the fascia atlas */
    signRect(i) { const c = i % 2, r = Math.floor(i / 2); return [c * 0.5 + 0.004, 1 - (r + 1) / 8 + 0.004, c * 0.5 + 0.496, 1 - r / 8 - 0.004]; },
    setNight(n) {
      night.v = n;
      mats.upper.emissiveIntensity = n < 0.05 ? 0 : 0.9 * n;
      mats.lamp.emissiveIntensity = 0.8 + 0.35 * n;          // raw 0.8 -> 1.3 (bloom threshold ~0.82): glows, never a white slab
      interiorUniforms.ceil.value = 0.44 + 0.06 * n;         // neutral ceiling level (raw, < threshold); night a touch higher to offset exposure
      interiorUniforms.ug.value = 1 + 0.25 * n;             // underground walls/ceilings: offset the night exposure drop (0.95 -> 0.55), still < threshold
      interiorUniforms.ugLamp.value = 1;
      mats.vc.emissiveIntensity = 0.1 + 0.5 * n;
      mats.sign.emissiveIntensity = 0.22 + 0.5 * n;
      mats.glass.emissiveIntensity = 0.5 * n;
    },
  };
  ctx.onTimeChange((c) => lib.setNight(c.nightFactor));
  return lib;
}
