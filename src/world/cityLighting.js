import * as THREE from 'three';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { FXAAShader } from 'three/examples/jsm/shaders/FXAAShader.js';
import { mulberry32 } from '../core/rng.js';
import { createStarfield } from './starfield.js';
import { createMoonMap, moonGLSL } from './moon.js';
import { createStarParticles, cloudGLSL } from './starParticles.js';
import { createSkyBirds } from './skyBirds.js';

// Bake periodic value noise once. Mipmaps keep distant wisps stable near the horizon.
function cloudMap() {
  const size = 512, random = mulberry32(4271);
  const field = new Float32Array(size * size);
  const ease = t => t * t * (3 - 2 * t);
  const mix = THREE.MathUtils.lerp;
  for (let n = 8, weight = 0.41; n <= 256; n *= 2, weight *= 0.62) {
    const grid = Float32Array.from({ length: n * n }, () => random() - 0.5);
    for (let y = 0; y < size; y++) {
      const v = y * n / size, row = Math.floor(v), fy = ease(v - row);
      const a = row * n, b = ((row + 1) % n) * n;
      for (let x = 0; x < size; x++) {
        const u = x * n / size, i = Math.floor(u), j = (i + 1) % n, fx = ease(u - i);
        field[y * size + x] += weight * mix(mix(grid[a+i], grid[a+j], fx), mix(grid[b+i], grid[b+j], fx), fy);
      }
    }
  }
  const map = new THREE.DataTexture(Uint8Array.from(field, f => (0.5 + f) * 255), size, size, THREE.RedFormat);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.generateMipmaps = true;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.magFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  return map;
}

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
      clouds: { value: cloudMap() }, wind: { value: 0 },
      cloudLight: { value: new THREE.Vector2() },
      moonMap: { value: createMoonMap() }, galaxy: { value: createStarfield() }, moonDir: { value: new THREE.Vector3() },
      nightSky: { value: 0 },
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
      ${cloudGLSL}
      uniform vec2 cloudLight;
      uniform sampler2D galaxy;
      uniform vec3 moonDir;
      ${moonGLSL}
      void main() {
        vec3 dir = normalize(ray);
        float height = max(dir.y, 0.0);
        vec3 sky = mix(horizon, zenith, 1.0 - exp(-4.2 * height));
        float alignment = max(dot(dir, sunDir), 0.0);
        float halo = 0.27 * pow(alignment, 8.0) + 0.78 * pow(alignment, 155.0)
          + 0.87 * pow(alignment, 1200.0);
        float disc = 1. - smoothstep(0.023, 0.026, length(dir - sunDir));
        sky += (sunlight * halo + vec3(1.,0.89,0.63) * 5.0 * disc)
          * smoothstep(-0.02, 0.045, dir.y);
        if (dir.y > 0.0) {
          if (nightSky > 0.) {
            vec2 sphere = vec2(atan(dir.z,dir.x), asin(clamp(dir.y,0.,1.))) * vec2(0.15915494,0.31830989) + 0.5;
            vec3 night = sky + texture2D(galaxy, sphere).rgb;
            sky = mix(sky, moon(dir, night), nightSky * smoothstep(0.025,0.21,dir.y));
          }
          // A curved cloud deck softens the perspective compression at low angles.
          vec2 uv = cloudUV(dir);
          float density = cloudDensity(uv);
          float cover = cloudCover(density);
          float towardSun = texture2D(clouds, uv + sunDir.xz * 0.023).r;
          float lit = clamp(0.48 + (density - towardSun) * 3.2 - cover * 0.24, 0.0, 1.0);
          float day = cloudLight.x, gold = cloudLight.y;
          vec3 shade = mix(vec3(0.009,0.017,0.045), vec3(0.37,0.49,0.67), day);
          vec3 bright = mix(vec3(0.048,0.077,0.14), vec3(1.38,1.43,1.5), day);
          vec3 cloud = mix(shade, bright, lit);
          cloud = mix(cloud, vec3(1.5,0.48,0.18) * (0.32 + lit), gold * (0.45 + 0.53 * alignment));
          cloud += sunlight * pow(alignment, 12.0) * (1.0 - cover) * 1.5;
          sky = mix(sky, cloud, cover * smoothstep(0.02, 0.19, dir.y) * 0.94);
        }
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
  if (!sky.userData.weatherRegistered) {
    sky.userData.weatherRegistered = true;
    const birds = createSkyBirds(sky);
    const stars = createStarParticles(sky);
    ctx.onUpdate((dt, elapsed) => {
      u.wind.value += dt * 0.0016;
      birds(dt, elapsed, u.cloudLight.value.x);
      stars(elapsed);
    });
  }
  const orbit = (ctx.time - 18) * Math.PI / 12;
  u.moonDir.value.set(Math.cos(orbit) * 0.85, -elev * 0.56, -0.8).normalize();
  u.nightSky.value = 1 - THREE.MathUtils.smoothstep(elev, -0.24, -0.015);
  u.cloudLight.value.set(day, gold);
  u.zenith.value.setHex(0x0b1434).lerp(blue, day);
  u.sunDir.value.copy(sunDir);
  u.sunlight.value.copy(sun.color).multiplyScalar(day);
  postfx.bloom.strength = 0.09 + 0.34 * ctx.nightFactor;
}
