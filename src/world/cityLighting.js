import * as THREE from 'three';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { FXAAShader } from 'three/examples/jsm/shaders/FXAAShader.js';

// Apply in display space after OutputPass. EffectComposer also calls setSize on DPR changes.
export class CityAA extends ShaderPass {
  constructor() { super(FXAAShader); }
  setSize(width, height) {
    this.uniforms.resolution.value.set(1 / Math.max(1, width), 1 / Math.max(1, height));
  }
}

// Match the horizon to the actual fog, including during the twilight transition.
export function createCitySky(fog) {
  const sky = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthTest: false, depthWrite: false,
    uniforms: {
      horizon: { value: fog.color }, zenith: { value: new THREE.Color() },
      sunDir: { value: new THREE.Vector3() }, sunlight: { value: new THREE.Color() },
    },
    vertexShader: `
      varying vec3 ray;
      void main() {
        ray = position;
        vec4 clip = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
        gl_Position = clip.xyww;
      }`,
    fragmentShader: `
      varying vec3 ray;
      uniform vec3 horizon, zenith, sunDir, sunlight;
      void main() {
        vec3 dir = normalize(ray);
        float height = max(dir.y, 0.0);
        vec3 sky = mix(horizon, zenith, 1.0 - exp(-4.2 * height));
        float alignment = max(dot(dir, sunDir), 0.0);
        float halo = 0.35 * pow(alignment, 8.0) + 1.4 * pow(alignment, 180.0);
        float disc = smoothstep(0.99991, 0.99997, alignment);
        sky += sunlight * (halo + 6.0 * disc) * smoothstep(-0.02, 0.045, dir.y);
        gl_FragColor = vec4(sky, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  sky.isSky = true;
  sky.frustumCulled = false;
  sky.renderOrder = -1000;
  return sky;
}

const daylight = new THREE.Color(0xffebca);
const skyFill = new THREE.Color(0xc1dbff);
const haze = new THREE.Color(0x97bbde);
const sunset = new THREE.Color(0xffaf79);
const blue = new THREE.Color(0x4384cf);
const bounce = new THREE.Color(0x877a71);

export function lightCity(ctx, sky, sunDir, elev) {
  const { sun, hemi, scene, renderer, postfx } = ctx;
  const day = THREE.MathUtils.smoothstep(elev, -0.12, 0.25);
  const high = THREE.MathUtils.smoothstep(elev, 0.02, 0.78);
  const gold = day * (1 - high);
  ctx.nightFactor = 1 - day;

  sun.intensity = day * (2.6 + 0.85 * high);
  sun.color.setHex(0xff9554).lerp(daylight, high);
  hemi.intensity = 0.72 + 0.38 * day;
  hemi.color.setHex(0x789cdb).lerp(skyFill, day);
  hemi.groundColor.setHex(0x485678).lerp(bounce, day);
  renderer.toneMappingExposure = 0.83 + 0.14 * day;
  scene.fog.color.setHex(0x273956).lerp(haze, day).lerp(sunset, gold * 0.68);

  const u = sky.material.uniforms;
  u.zenith.value.setHex(0x0b1434).lerp(blue, day);
  u.sunDir.value.copy(sunDir);
  u.sunlight.value.copy(sun.color).multiplyScalar(day);
  postfx.bloom.strength = 0.09 + 0.34 * ctx.nightFactor;
}
