import * as THREE from 'three';

function patchVertexEmissive(mat) {
  mat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\n  totalEmissiveRadiance *= vColor.rgb;\n'
    );
  };
  return mat;
}

/**
 * Shared named material pool for procedural SDK modules.
 * Safe to invoke in Node without a DOM or WebGL renderer.
 * Hooks ctx?.onTimeChange?.(...) once so night-emissive materials stay 0 during daytime.
 */
export function createMaterialPool(ctx = {}, extra = {}) {
  const T = ctx?.THREE || THREE;
  const mats = {
    wall: new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.86, metalness: 0.0 }),
    floor: new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0.02 }),
    ceil: new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0.0 }),
    glass: new T.MeshStandardMaterial({
      color: 0x9cc3d4,
      roughness: 0.08,
      metalness: 0.25,
      transparent: true,
      opacity: 0.3,
      depthWrite: false,
      side: T.DoubleSide,
      emissive: 0xffd9a0,
      emissiveIntensity: 0,
    }),
    metal: new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.35, metalness: 0.65 }),
    darkMetal: new T.MeshStandardMaterial({ color: 0x454c54, vertexColors: true, roughness: 0.42, metalness: 0.68 }),
    wood: new T.MeshStandardMaterial({ color: 0xa67449, vertexColors: true, roughness: 0.78, metalness: 0.0 }),
    grass: new T.MeshStandardMaterial({ color: 0x5d8c46, vertexColors: true, roughness: 0.92, metalness: 0.0 }),
    paving: new T.MeshStandardMaterial({ color: 0xa0a4a8, vertexColors: true, roughness: 0.88, metalness: 0.0 }),
    vertexSolid: new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0.05 }),
    vertexEmissive: patchVertexEmissive(
      new T.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.45,
        metalness: 0.0,
        emissive: 0xffffff,
        emissiveIntensity: 0,
      })
    ),
  };

  for (const [k, v] of Object.entries(extra || {})) {
    if (!v) continue;
    mats[k] = v.isMaterial ? v : new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, ...v });
  }

  const setNight = (nightFactor = 0) => {
    const n = Math.max(0, Math.min(1, Number(nightFactor) || 0));
    mats.vertexEmissive.emissiveIntensity = n < 0.02 ? 0 : 1.15 * n;
    mats.glass.emissiveIntensity = n < 0.02 ? 0 : 0.45 * n;
    for (const m of Object.values(mats)) {
      const scale = m?.userData?.nightEmissive;
      if (typeof scale === 'number') {
        m.emissiveIntensity = n < 0.02 ? 0 : scale * n;
      }
    }
  };

  setNight(ctx?.nightFactor ?? 0);
  if (typeof ctx?.onTimeChange === 'function') {
    ctx.onTimeChange((c) => setNight(c?.nightFactor ?? 0));
  }

  return {
    mats,
    mat: (key) => mats[key] || mats.wall,
    setNight,
    dispose() {
      for (const m of Object.values(mats)) m?.dispose?.();
    },
  };
}
