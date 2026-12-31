import { mulberry32 } from '../core/rng.js';

// World-space overlay on the current street. The parent group has identity
// transform and the city's depth buffer occludes the shell and the motes.
export function buildDomain(THREE, group, origin) {
  const clock = { value: 0 };
  const shell = new THREE.Mesh(new THREE.SphereGeometry(40, 96, 64), new THREE.ShaderMaterial({
    uniforms: { clock },
    transparent: true, depthWrite: false, side: THREE.BackSide,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      varying vec3 local;
      void main() {
        local = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
        #include <logdepthbuf_vertex>
      }`,
    fragmentShader: `
      #include <common>
      #include <logdepthbuf_pars_fragment>
      uniform float clock;
      varying vec3 local;

      // Two staggered triangular lattices give the nearest hex centre.
      float edge(vec2 p) {
        vec2 cell = vec2(1.,1.7320508);
        vec2 a = mod(p+cell*.5,cell)-cell*.5;
        vec2 b = mod(p,cell)-cell*.5;
        vec2 q = abs(dot(a,a)<dot(b,b) ? a : b);
        return .5 - max(q.x,dot(q,vec2(.5,.8660254)));
      }
      void main() {
        #include <logdepthbuf_fragment>
        vec3 v = normalize(local);
        // An integer number of columns keeps the longitude seam closed.
        vec2 p = vec2(atan(v.z,v.x),asin(clamp(v.y,-1.,1.))) * (112./PI2);
        float d = edge(p);
        float aa = clamp(fwidth(d),.001,.035);
        float hex = 1. - smoothstep(.003,.009+aa,d);
        float phase = fract(local.y*.057 - clock*.19 + .09*sin(p.x*.2244));
        float wave = abs(phase-.5);
        float glow = exp(-wave*20.);
        float band = exp(-wave*220.);
        float pulse = .5+.5*sin(clock*2.2);
        float opening = 1.-smoothstep(.55,1.15,clock);
        vec3 tint = mix(vec3(.36,.93,1.),vec3(.78,.50,1.),.5+.5*sin(local.y*.22+clock));
        float alpha = .024+.012*pulse+.04*opening + .057*glow + .19*band;
        alpha += hex*(.095+.17*glow+.07*opening)*(1.-smoothstep(.75,.98,abs(v.y)));
        gl_FragColor = vec4(tint,alpha);
        #include <colorspace_fragment>
      }`,
  }));
  shell.position.copy(origin);
  group.add(shell);

  const rng = mulberry32(0x7839);
  const dust = new THREE.BufferGeometry();
  const points = new Float32Array(3*360);
  for (let i = 0; i < points.length; i += 3) {
    const a = rng()*Math.PI*2, r = Math.sqrt(rng())*39;
    points[i] = Math.cos(a)*r;
    points[i+1] = rng()*4-1.55;
    points[i+2] = Math.sin(a)*r;
  }
  dust.setAttribute('position', new THREE.BufferAttribute(points,3));
  const sparks = new THREE.Points(dust,new THREE.PointsMaterial({
    size:.061, color:0xbbefff, transparent:true, depthWrite:false,
    blending:THREE.AdditiveBlending,
  }));
  sparks.position.copy(origin);
  group.add(sparks);

  function update(time) {
    clock.value = time;
    const spread = 1 - (1-Math.min(1,time/.95))**3;
    shell.scale.setScalar(Math.max(.003,spread));
    sparks.scale.setScalar(spread);
    sparks.rotation.y = time*.016;
    sparks.position.y = shell.position.y + .24*Math.sin(time*1.4);
    sparks.material.opacity = spread*(.58+.15*Math.sin(time*2.2));
  }
  update(0);
  return { update };
}
