import * as THREE from 'three';

function canvasTex(draw, srgb = true) {
  const cv = document.createElement('canvas'); cv.width = 96; cv.height = 96;
  const g = cv.getContext('2d'); draw(g, 96);
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
// one cell = one bay (3.6 m) x one floor (3 m): tile wall, window, balcony slab + rail at the bottom, AC notch
function makeCell(S) {
  const day = canvasTex((g, s) => {
    g.fillStyle = '#f2f1ec'; g.fillRect(0, 0, s, s);
    g.fillStyle = 'rgba(0,0,0,0.05)';
    for (let y = 0; y < s; y += 6) g.fillRect(0, y, s, 1);
    g.fillStyle = '#c9c9c6'; g.fillRect(0, 76, s, 20);            // balcony slab band
    g.fillStyle = '#8f9498'; g.fillRect(0, 76, s, 3);
    g.fillStyle = 'rgba(255,255,255,0.55)'; for (let x = 4; x < s; x += 8) g.fillRect(x, 79, 2, 14); // rail balusters
    g.fillStyle = '#3d4b57'; g.fillRect(14, 14, 52, 56);           // window glass
    g.fillStyle = '#6e8294'; g.fillRect(14, 14, 52, 14);
    g.fillStyle = '#e8e8e4'; g.fillRect(38, 14, 3, 56); g.fillRect(14, 40, 52, 3); // frame
    g.fillStyle = '#d9d9d5'; g.fillRect(70, 52, 20, 20); g.fillStyle = '#9a9ea2'; g.fillRect(72, 56, 16, 12); // AC notch
    for (let i = 0; i < 4; i++) { g.fillStyle = '#6b7075'; g.fillRect(74, 58 + i * 3, 12, 1); }
  });
  const em = canvasTex((g, s) => {
    g.fillStyle = '#000'; g.fillRect(0, 0, s, s);
    g.fillStyle = '#ffffff'; g.fillRect(14, 14, 24, 56); g.fillRect(41, 14, 25, 56);
  });
  return [day, em];
}

function patchGlow(m) {
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aGlow; varying float vGlow;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow = aGlow;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vGlow;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= vColor.rgb * vGlow;');
  };
}
function patchFacade(m) {
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aV; varying vec2 vFUv; varying vec2 vSV;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFUv = uv; vSV = aV;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vFUv; varying vec2 vSV;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      { vec2 cc = floor(vFUv); float h = fract(sin(dot(cc, vec2(12.9898, 78.233)) + vSV.x * 17.31) * 43758.5453);
        float lit = step(vSV.y, h); float tone = fract(h * 13.7);
        totalEmissiveRadiance *= lit * mix(vec3(1.0, 0.78, 0.48), vec3(0.82, 0.9, 1.0), step(0.8, tone)); }`);
  };
}

export function makeMaterials() {
  const [map, em] = makeCell();
  const solid = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0, emissive: 0xffffff, emissiveIntensity: 0 });
  patchGlow(solid);
  const facade = new THREE.MeshStandardMaterial({ map, emissiveMap: em, vertexColors: true, roughness: 0.8, metalness: 0, emissive: 0xffffff, emissiveIntensity: 0 });
  patchFacade(facade);
  const tree = new THREE.MeshStandardMaterial({ roughness: 0.9, flatShading: true });
  return { solid, facade, tree };
}
