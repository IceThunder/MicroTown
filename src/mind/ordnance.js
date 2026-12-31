import { mulberry32 } from '../core/rng.js';

// Short physics steps keep fast throws from tunnelling through thin walls.
export function createOrdnance(T, group, world, camera, combat, onBlast) {
  const rng = mulberry32(5231);
  const steel = new T.MeshStandardMaterial({color:0x353536,roughness:.56,metalness:.5});
  const casing = new T.MeshStandardMaterial({color:0x64613c});
  const stripe = new T.MeshBasicMaterial({color:0xf4bb48});
  const bodies = [new T.SphereGeometry(.068,14,10),new T.CylinderGeometry(.055,.055,.16,12)];
  const neck = new T.CylinderGeometry(.032,.035,.055,10);
  const lever = new T.BoxGeometry(.025,.155,.02);
  const band = new T.CylinderGeometry(.057,.057,.018,12);
  const pool = Array.from({length:4}, () => {
    const mesh = new T.Mesh(bodies[0],casing);
    const cap = new T.Mesh(neck,steel), handle = new T.Mesh(lever,steel), marking = new T.Mesh(band,stripe);
    cap.position.y = .09;
    handle.rotation.z = -.35;
    handle.position.set(.06,.04,0);
    marking.position.y = .045;
    mesh.add(cap,handle,marking);
    group.add(mesh);
    const cloud = new T.Mesh(new T.SphereGeometry(1,12,8),new T.MeshBasicMaterial({
      transparent:true,depthWrite:false,blending:T.AdditiveBlending,side:T.DoubleSide
    }));
    group.add(cloud);
    return {mesh,cloud,v:new T.Vector3(),age:0,kind:null};
  });
  const n = 128, vel = new Float32Array(n*3), xyz = new Float32Array(n*3);
  const geometry = new T.BufferGeometry();
  const attribute = new T.BufferAttribute(xyz,3);
  geometry.setAttribute('position',attribute);
  const debris = new T.Points(geometry,new T.PointsMaterial({color:0xffbc68,size:.069,transparent:true,depthWrite:false}));
  debris.frustumCulled = false;
  group.add(debris);
  const dir = new T.Vector3();
  let age;
  function reset() {
    for (const p of pool) { p.mesh.visible = p.cloud.visible = false; p.kind = null; }
    debris.visible = false;
    age = 1;
  }
  function launch(kind) {
    const p = pool.find(o => !o.kind);
    if (!p) return false;
    p.kind = kind;
    p.mesh.geometry = bodies[+(kind === 'flash')];
    p.mesh.material = kind === 'flash' ? steel : casing;
    p.mesh.visible = true;
    p.mesh.position.copy(camera.position);
    p.mesh.position.y -= .13;
    camera.getWorldDirection(p.v).multiplyScalar(15);
    p.v.y += 2.6;
    p.age = 0;
    return true;
  }
  function detonate(p) {
    const pos = p.mesh.position, frag = p.kind === 'frag';
    p.mesh.visible = false;
    p.cloud.position.copy(pos);
    p.cloud.visible = true;
    p.cloud.material.color.setHex(frag ? 0xff9c44 : 0xffffff);
    p.cloud.scale.setScalar(.35);
    p.cloud.material.opacity = .88;
    p.age = 0;
    const distance = dir.subVectors(pos,camera.position).length();
    dir.normalize();
    const eye = camera.position;
    const clear = distance < .01 || world.rayBoxes(eye.x,eye.y,eye.z,dir.x,dir.y,dir.z,distance) >= distance;
    const seen = clear && dir.dot(camera.getWorldDirection(p.v)) > .35;
    const kills = combat.blast(pos,p.kind);
    if (frag) {
      age = 0;
      debris.visible = true;
      debris.position.copy(pos);
      xyz.fill(0);
      for (let i=0; i<n*3; i+=3) {
        vel[i]=(rng()-.5)*17; vel[i+1]=rng()*9; vel[i+2]=(rng()-.5)*17;
      }
    }
    onBlast(p.kind,distance,seen,kills);
  }
  function step(dt) {
    for (const p of pool) {
      if (!p.kind) continue;
      p.age += dt;
      if (p.cloud.visible) {
        p.cloud.scale.setScalar(.35+9*p.age);
        p.cloud.material.opacity = Math.max(0,.88-3.6*p.age);
        if (p.age > .26) { p.cloud.visible = false; p.kind = null; }
        continue;
      }
      const x = p.mesh.position, v = p.v;
      const steps = Math.ceil(dt/.012), t = dt/steps;
      for (let i=0;i<steps;i++) {
        v.y -= 14*t;
        const len = v.length()*t;
        dir.copy(v).normalize();
        const hit = world.rayBoxes(x.x,x.y,x.z,dir.x,dir.y,dir.z,len+.07);
        if (hit < len+.07) {
          v.multiplyScalar(-.24);
        } else x.addScaledVector(v,t);
        const floor = world.groundY(x.x,x.z,x.y)+.08;
        if (x.y < floor) {
          x.y = floor;
          v.y = Math.abs(v.y)*.33;
          v.x *= .7; v.z *= .7;
        }
      }
      p.mesh.rotation.x += v.length()*dt;
      if (p.age >= (p.kind === 'frag' ? 1.7 : 1.05)) detonate(p);
    }
    if (debris.visible) {
      age += dt;
      for (let i=0;i<xyz.length;i++) xyz[i]=vel[i]*age-(i%3===1 ? 8*age*age : 0);
      attribute.needsUpdate = true;
      debris.material.opacity = Math.max(0,1-age*1.8);
      debris.visible = age < .56;
    }
  }
  reset();
  return {launch,step,reset,dispose() { for (const b of bodies) b.dispose(); casing.dispose(); }};
}
