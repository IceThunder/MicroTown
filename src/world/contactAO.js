import * as THREE from 'three';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';

// Screen-space obscurance before bloom. Opposite depth slopes cancel on flat
// surfaces. Reject large discontinuities to avoid silhouettes bleeding onto sky.
export function createContactAO(composer, camera) {
  for (const target of [composer.renderTarget1, composer.renderTarget2]) {
    target.depthTexture = new THREE.DepthTexture(target.width, target.height);
  }
  const pass = new ShaderPass({
    uniforms: {
      tDiffuse: { value: null }, depthMap: { value: null },
      logFar: { value: Math.log2(1 + camera.far) },
      projection: { value: camera.projectionMatrix },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = vec4(position.xy, 0., 1.);
      }`,
    fragmentShader: `
      uniform sampler2D tDiffuse, depthMap;
      uniform float logFar;
      uniform mat4 projection;
      varying vec2 vUv;
      float depthAt(vec2 p) {
        return exp2(texture2D(depthMap, p).r * logFar) - 1.;
      }
      float pairAO(vec2 stepUV, float z, float range) {
        range = max(range, 1e-3);      // a surface right at the camera gives range 0, and 0 * inversesqrt(0) is NaN: bloom then spreads it over the whole screen
        vec2 delta = z - vec2(depthAt(vUv + stepUV), depthAt(vUv - stepUV));
        vec2 slope = delta * inversesqrt(delta * delta + range * range);
        float cutoff = max(abs(delta.x), abs(delta.y));
        return max(0., slope.x + slope.y - 0.12) * (1. - smoothstep(3., 8., cutoff / range));
      }
      void main() {
        vec4 col = texture2D(tDiffuse, vUv);
        float z = depthAt(vUv);
        if (z < 900.) {
          vec2 px = 1. / vec2(textureSize(depthMap, 0));
          float m = 2. * z * px.y / projection[1][1];
          float r = clamp(1.8 / max(m, 0.001), 2., 13.);
          vec2 d = px * r;
          float ao = pairAO(vec2(d.x,0.), z, m*r) + pairAO(vec2(0.,d.y), z, m*r);
          ao += pairAO(d * 0.36, z, m*r*0.51) + pairAO(d * vec2(-0.36,0.36), z, m*r*0.51);
          col.rgb *= 1. - min(0.42, ao * 0.17) * (1. - smoothstep(350.,900.,z));
        }
        gl_FragColor = col;
      }`,
  });
  pass.material.depthWrite = pass.material.depthTest = false;
  // The read and write targets swap as passes are toggled.
  pass.material.onBeforeRender = () => { pass.uniforms.depthMap.value = composer.readBuffer.depthTexture; };
  return pass;
}
