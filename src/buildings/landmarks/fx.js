// Shared night FX for landmarks: neon (vertex colour, scaled by nightFactor),
// animated LED screens (cheap shader, time uniform), additive ground light pools.
import * as THREE from 'three';

let glowTex = null;
/** soft radial falloff used by light pools */
export function glowTexture() {
  if (glowTex) return glowTex;
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.3, 'rgba(255,255,255,0.45)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  glowTex = new THREE.CanvasTexture(c);
  return glowTex;
}

/** additive light-pool material; opacity follows night */
export function makeGlowMaterial() {
  return new THREE.MeshBasicMaterial({
    map: glowTexture(), color: 0xffffff, transparent: true, opacity: 0, depthWrite: false,
    blending: THREE.AdditiveBlending, fog: true,
  });
}

/** neon / emissive vertex-coloured material; call setNeon(mat, nf) on time change */
export function makeNeonMaterial() { return new THREE.MeshBasicMaterial({ vertexColors: true }); }
export function setNeon(mat, nf) { mat.color.setScalar(0.22 + 3.2 * nf); }

/** LED screen: vertex colour r = phase, g = palette index; uTime/uNight uniforms */
export function makeLedMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uNight: { value: 0 } },
    vertexColors: true,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */`
      varying vec2 vUv;
      varying vec3 vC;
      #include <common>
      #include <logdepthbuf_pars_vertex>
      void main() {
        vUv = uv; vC = color;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        #include <logdepthbuf_vertex>
      }`,
    fragmentShader: /* glsl */`
      uniform float uTime;
      uniform float uNight;
      varying vec2 vUv;
      varying vec3 vC;
      #include <common>
      #include <logdepthbuf_pars_fragment>
      vec3 pal(float h) {
        if (h < 0.25) return vec3(1.0, 0.12, 0.22);
        if (h < 0.5) return vec3(1.0, 0.72, 0.18);
        if (h < 0.75) return vec3(0.12, 0.9, 1.0);
        return vec3(0.9, 0.3, 1.0);
      }
      void main() {
        #include <logdepthbuf_fragment>
        float ph = vC.r * 6.2831;
        vec3 c1 = pal(fract(vC.g)), c2 = pal(fract(vC.g + 0.5));
        float band = 0.5 + 0.5 * sin(vUv.x * 9.0 - uTime * 2.4 + ph);
        float band2 = 0.5 + 0.5 * sin(vUv.y * 5.0 + uTime * 1.1);
        vec3 col = mix(c1, c2, band) * (0.6 + 0.4 * band2);
        col *= 0.92 + 0.08 * sin(vUv.y * 160.0);
        gl_FragColor = vec4(col * (0.3 + 1.9 * uNight), 1.0);
      }`,
  });
}
