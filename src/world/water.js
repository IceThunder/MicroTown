// Animated river + lake water surfaces.
import * as THREE from 'three';
import { extendedRiver, riverFrames } from './common.js';

export function buildWater(ctx) {
  const { plan } = ctx;
  const { LEVELS } = plan;
  const LAKE = plan.lake;
  const HW = plan.river.halfWidth + 2;

  const uniforms = {
    uTime: { value: 0 },
    uNight: { value: 0 },
    uSky: { value: new THREE.Color(0.55, 0.72, 0.9) },
  };
  const mat = new THREE.MeshStandardMaterial({ color: 0x2c6c78, roughness: 0.1, metalness: 0.05 });
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec3 vWPos; uniform float uTime; uniform float uNight; uniform vec3 uSky;
vec2 wv(vec2 p, vec2 d, float k, float w, float a){ return normalize(d) * cos(dot(normalize(d), p) * k + uTime * w) * a * k; }`)
      .replace('#include <normal_fragment_maps>', `
vec2 p = vWPos.xz; vec2 g = vec2(0.0);
g += wv(p, vec2(1.0, 0.35), 0.31, 0.9, 0.06);
g += wv(p, vec2(-0.4, 1.0), 0.57, 1.3, 0.04);
g += wv(p, vec2(0.7, -0.8), 1.3, 1.9, 0.02);
g += wv(p, vec2(-1.0, -0.2), 2.7, 2.6, 0.011);
g += wv(p, vec2(0.2, 1.0), 4.9, 3.4, 0.006);
vec3 wn = normalize(vec3(-g.x, 1.0, -g.y));
normal = normalize((viewMatrix * vec4(wn, 0.0)).xyz);`)
      .replace('#include <opaque_fragment>', `
float fres = 0.04 + 0.7 * pow(1.0 - max(dot(normal, normalize(vViewPosition)), 0.0), 3.5);
outgoingLight = mix(outgoingLight, uSky, clamp(fres, 0.0, 0.85));
#include <opaque_fragment>`);
  };

  // ---------- river ribbon ----------
  const pts = extendedRiver(plan);
  const fr = riverFrames(pts);
  const pos = [], idx = [];
  for (let i = 0; i < fr.length; i++) {
    const f = fr[i];
    for (const d of [-HW, 0, HW]) pos.push(f.x + f.nx * d, LEVELS.riverWater, f.z + f.nz * d);
    if (i > 0) {
      const b = (i - 1) * 3, c = i * 3;
      // +side (d>=0): (prev0, prev1, cur0) ; -side mirrored
      idx.push(b + 1, b + 2, c + 1, b + 2, c + 2, c + 1);
      idx.push(b + 1, c + 1, b, b, c + 1, c);
    }
  }
  const rg = new THREE.BufferGeometry();
  rg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  rg.setIndex(idx); rg.computeVertexNormals();
  const river = new THREE.Mesh(rg, mat); river.receiveShadow = true; river.matrixAutoUpdate = false;

  // ---------- lake ----------
  const SEG = 96, lp = [LAKE.cx, LEVELS.lakeWater, LAKE.cz], li = [];
  for (let a = 0; a <= SEG; a++) {
    const t = a / SEG * Math.PI * 2;
    lp.push(LAKE.cx + Math.cos(t) * LAKE.rx * 1.0, LEVELS.lakeWater, LAKE.cz + Math.sin(t) * LAKE.rz * 1.0);
    if (a > 0) li.push(0, a + 1, a);
  }
  const lg = new THREE.BufferGeometry();
  lg.setAttribute('position', new THREE.Float32BufferAttribute(lp, 3));
  lg.setIndex(li); lg.computeVertexNormals();
  const lake = new THREE.Mesh(lg, mat); lake.receiveShadow = true; lake.matrixAutoUpdate = false;

  const root = new THREE.Group(); root.add(river, lake);
  ctx.addLayer('water', root);

  const day = new THREE.Color(0x2c6c78), night = new THREE.Color(0x07161c);
  const skyDay = new THREE.Color(0.55, 0.72, 0.9), skyNight = new THREE.Color(0.02, 0.03, 0.07);
  ctx.onTimeChange((c) => {
    mat.color.copy(day).lerp(night, c.nightFactor);
    uniforms.uSky.value.copy(skyDay).lerp(skyNight, c.nightFactor);
    uniforms.uNight.value = c.nightFactor;
  });
  ctx.onUpdate((dt, el) => { uniforms.uTime.value = el; });
}
