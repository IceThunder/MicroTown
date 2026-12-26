import * as THREE from 'three';
import { mulberry32 } from '../core/rng.js';

export function createSkyBirds(sky) {
  // Local +Z is the beak. Each wing has a wrist and a swept, flexible tip.
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([
    0, .03, .43,  -.10, 0, .02,  0, .11, 0,  .10, 0, .02,  0, -.09, 0,
    -.15, .03, -.45,  .15, .03, -.45,
    -.48, .04, .16,  -.48, 0, -.16,  -1, 0, -.23,
     .48, .04, .16,   .48, 0, -.16,   1, 0, -.23,
  ], 3));
  geometry.setIndex([
    0,1,2, 0,2,3, 0,3,4, 0,4,1, 1,2,5, 2,3,6, 2,5,6, 4,5,6,
    0,1,7, 1,7,8, 1,8,5, 7,8,9,
    0,3,10, 3,10,11, 3,11,6, 10,11,12,
  ]);

  const random = mulberry32(80261);
  const routes = [], offsets = [];
  // Bearing, height, speed and horizontal distance. Stagger both sides of the leader.
  function flock(count, bearing, height, speed, radius) {
    for (let i = 0; i < count; i++) {
      const rank = Math.ceil(i / 2);
      routes.push(bearing, height, speed, radius);
      offsets.push(-rank * 6.5 + random() * 1.7, (i % 2 ? 1 : -1) * rank * 4.2,
        random() * 2.4 - 1.2, random() * 6.28);
    }
  }
  flock(6, -.14, 23, .07, 56);
  flock(8, 1.05, 27, -.041, 108);
  flock(4, 3.91, 46, .056, 73);
  geometry.instanceCount = routes.length / 4;
  geometry.setAttribute('route', new THREE.InstancedBufferAttribute(new Float32Array(routes), 4));
  geometry.setAttribute('offsets', new THREE.InstancedBufferAttribute(new Float32Array(offsets), 4));

  const uniforms = { seconds: { value: 0 }, fade: { value: 0 } };
  const birds = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
    uniforms, side: THREE.DoubleSide, depthTest: false, depthWrite: false,
    // Blend into the sky while staying in the opaque queue, before city geometry.
    blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor,
    vertexShader: `
      attribute vec4 route, offsets;
      uniform float seconds;
      varying float visibility;
      void main() {
        float t = seconds, seed = offsets.w;
        float a = route.x + t * route.z;
        vec3 radial = vec3(sin(a), 0., -cos(a));
        vec3 tangent = vec3(cos(a), 0., sin(a));
        // Elongated circuits, with a shared drift towards the east-southeast.
        float turn = 2. * (a - route.x);
        float r = 1. - .32 * sin(turn);
        vec3 forward = sign(route.z) * normalize(tangent * r - radial * (.64 * cos(turn)));
        vec3 side = vec3(forward.z, 0., -forward.x);
        vec3 center = radial * (route.w * r) + vec3(1.,0.,.37) * (6. * sin(.15 * t));
        center += forward * offsets.x + side * (offsets.y + sin(.53 * t + seed));
        center.y = route.y + offsets.z + 2. * sin(.19 * t) + .65 * sin(.8 * t + seed);

        float effort = smoothstep(-.3, .55, sin(1.7 * t + seed));
        float beat = (14. + .57 * seed) * t + seed;
        float bank = .15 * sin(.85 * t + seed) - .12 * cos(turn);
        float span = abs(position.x);
        float wing = .26 + effort * .72 * sin(beat);
        float tip = -.22 + effort * .85 * sin(beat - .83);
        float inner = min(span, .48), outer = span - inner;
        float x = sign(position.x) * (inner * cos(wing) + outer * cos(tip));
        float y = position.y + inner * sin(wing) + outer * sin(tip) + x * bank;
        vec3 p = center + 1.2 * (side * x + vec3(0., y, 0.) + forward * position.z);
        visibility = 1. - .48 * smoothstep(52., 145., length(center));
        vec4 clip = projectionMatrix * vec4(mat3(viewMatrix) * p, 1.);
        gl_Position = clip.xyww;
      }`,
    fragmentShader: `
      uniform float fade;
      varying float visibility;
      void main() {
        gl_FragColor = vec4(.029, .045, .075, visibility * fade);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  birds.frustumCulled = false;
  birds.matrixAutoUpdate = false;
  birds.renderOrder = sky.renderOrder + 1;
  birds.visible = false;
  sky.add(birds);
  return (dt, elapsed, day) => {
    uniforms.seconds.value = elapsed;
    uniforms.fade.value = THREE.MathUtils.smoothstep(day, .1, .75);
    birds.visible = uniforms.fade.value > 0;
  };
}
