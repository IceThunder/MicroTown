import * as THREE from 'three';
import { mulberry32 } from '../core/rng.js';

// Shared by the sky fragments and star vertices, so stars fade under moving clouds.
export const cloudGLSL = `
  uniform sampler2D clouds;
  uniform float wind, nightSky;
  vec2 cloudUV(vec3 dir) {
    return dir.xz * 0.21 / sqrt(dir.y * dir.y + 0.045) - vec2(wind, wind * 0.37);
  }
  float cloudDensity(vec2 uv) {
    float detail = texture2D(clouds, vec2(-uv.y, uv.x) * 3.7 + wind * 0.31).r;
    return texture2D(clouds, uv).r + (detail - 0.5) * 0.29;
  }
  float cloudCover(float density) {
    return smoothstep(0.48, 0.64, density - 0.064 * nightSky);
  }
`;

export function createStarParticles(sky) {
  const rng = mulberry32(1529);
  const count = 6200;
  const positions = new Float32Array(count * 3), traits = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    const angle = rng() * Math.PI * 2, y = rng(), r = Math.sqrt(1 - y * y);
    positions.set([Math.cos(angle) * r, y, Math.sin(angle) * r], i * 3);
    traits.set([rng() ** 5, rng(), rng() * 6.283, 1.3 + rng() * 3.2], i * 4);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('traits', new THREE.BufferAttribute(traits, 4));
  const { clouds, wind, nightSky, moonDir } = sky.material.uniforms;
  const seconds = { value: 0 }, size = { value: new THREE.Vector2() };
  const points = new THREE.Points(geo, new THREE.ShaderMaterial({
    uniforms: { clouds, wind, nightSky, moonDir, seconds, size },
    // Opaque queue with additive blending, after the sky and before city geometry.
    depthTest: false, depthWrite: false, blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
    vertexShader: `
      ${cloudGLSL}
      attribute vec4 traits;
      uniform vec3 moonDir;
      uniform float seconds;
      uniform vec2 size;
      varying vec3 radiance;
      varying float power;
      void main() {
        vec4 clip = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.);
        gl_Position = clip.xyww;
        power = traits.x;
        float pulse = seconds * traits.w + traits.z;
        float twinkle = 1. + 0.33 * sin(pulse) + 0.16 * sin(pulse * 2.37 + traits.z);
        float visible = nightSky * smoothstep(0.03,0.22,position.y)
          * smoothstep(0.037,0.078,length(position - moonDir))
          * (1. - cloudCover(cloudDensity(cloudUV(position))));
        vec3 tint = mix(vec3(0.56,0.76,1.), vec3(1.,0.85,0.63), pow(traits.y, 3.));
        radiance = tint * (0.16 + 1.9 * power) * twinkle * visible;
        gl_PointSize = (3. + 2. * power + 6. * smoothstep(0.84,1.,power)) * clamp(size.y / 600., 1., 2.5);
      }`,
    fragmentShader: `
      varying vec3 radiance;
      varying float power;
      void main() {
        vec2 p = abs(gl_PointCoord - 0.5);
        float bright = smoothstep(0.84,1.,power);
        float core = exp(-dot(p,p) * (23. + 89. * bright));
        float rays = bright * 0.32 * exp(-min(p.x,p.y) * 46. - max(p.x,p.y) * 5.);
        gl_FragColor = vec4(radiance * (core + rays), 0.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  points.onBeforeRender = renderer => { renderer.getDrawingBufferSize(size.value); };
  points.name = 'skyStars';
  points.renderOrder = sky.renderOrder + 1;
  points.frustumCulled = points.matrixAutoUpdate = points.visible = false;
  sky.add(points);
  return elapsed => {
    seconds.value = elapsed;
    points.visible = nightSky.value > 0;
  };
}
