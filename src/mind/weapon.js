import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Model space is compressed uniformly to keep the muzzle inside wall clearance.
export function createWeapon(T, camera) {
  const rig = new T.Group(), flash = new T.Group(), unit = .00031;
  camera.add(rig);
  rig.scale.setScalar(unit);
  rig.add(flash);
  const black = 0x17191c, iron = 0x32363b, edge = 0x54595c, steel = 0x878988;
  const sand = 0xb4996c, brown = 0x786245, glove = 0x45453e, fabric = 0x686858;
  const orange = 0xff5b18, white = 0xfff5cf;
  const batches = new Map();
  let parent;
  function part(g, color, x, y, z, lit = false) {
    if (g.index) g = g.toNonIndexed();
    g.translate(x, y, z);
    const c = new T.Color(color), colors = new Float32Array(g.attributes.position.count * 3);
    for (let i = 0; i < colors.length; i += 3) c.toArray(colors, i);
    g.setAttribute('color', new T.BufferAttribute(colors, 3));
    if (!batches.has(parent)) batches.set(parent, [[], []]);
    batches.get(parent)[+lit].push(g);
  }
  function box(c, x, y, z, w, h, d, bevel = 0, pitch = 0, roll = 0) {
    const g = bevel ? new RoundedBoxGeometry(w, h, d, 1, bevel) : new T.BoxGeometry(w, h, d);
    part(g.rotateX(pitch).rotateZ(roll), c, x, y, z);
  }
  function drum(c, x, y, z, r, d, side = false, sides = 16) {
    const g = new T.CylinderGeometry(r, r, d, sides);
    part(side ? g.rotateZ(Math.PI / 2) : g.rotateX(Math.PI / 2), c, x, y, z);
  }
  function lamp(c, x, y, z, r) {
    part(new T.CircleGeometry(r, 16), c, x, y, z, true);
  }
  function rail(start, end, y) {
    box(black, 0, y, (start + end) / 2, 31, 9, end - start);
    for (let z = start + 5; z < end; z += 13) box(iron, 0, y + 6, z, 39, 6, 8, 1);
  }
  function optic() {
    box(black, 0, 55, 14, 69, 20, 118, 5);
    box(edge, 0, 65, 14, 57, 5, 99, 2);
    for (const [z, r, tube, c] of [[-25,40,6,iron],[0,39,5,black],[25,40,6,iron],[30,40,2,edge],[32,37,2,black]]) {
      part(new T.TorusGeometry(r, tube, 8, 40), c, 0, 104, z);
    }
    part(new T.CylinderGeometry(42,42,50,40,1,true).rotateX(Math.PI / 2), iron, 0,104,0);
    part(new T.CylinderGeometry(34,34,52,40,1,true).rotateX(Math.PI / 2).scale(-1,1,1), black, 0,104,0);
    drum(black,-44,104,0,19,21,true);
    drum(edge,-54,104,0,17,5,true);
    drum(iron,-58,104,0,15,6,true);
    for (let i = 0; i < 16; i++) {
      const a = i * Math.PI / 8;
      box(black,-58,104+15*Math.cos(a),15*Math.sin(a),6,3,3,0,a);
    }
    box(black,0,147,0,26,10,26,4);
    box(brown,0,54,74,55,15,6,2);
    for (const x of [-19,19]) drum(black,x,54,78,4,3);
    lamp(0xff2608,0,104,31,1.65);
  }
  function irons(top, rear, front) {
    box(black,0,top+3,rear,53,9,24,2);
    for (const s of [-1,1]) {
      box(iron,s*17,top+12,rear,16,14,22,2);
      lamp(white,s*17,top+13,rear+12,2.7);
    }
    box(black,0,top+10,front,9,21,20,2);
    lamp(orange,0,top+15,front+11,3.8);
  }
  // Cuff, palm, articulated knuckles and reinforced thumb. The forearm runs
  // diagonally back toward the player's elbow outside the lower edge.
  function hand(side, y, z) {
    const x = side * 40;
    box(fabric, side*139,y-132,z+157,110,118,273,31,.69,side*.73);
    box(glove,side*98,y-85,z+87,113,121,30,12,.69,side*.73);
    box(fabric,side*109,y-98,z+106,115,123,22,9,.69,side*.73);
    box(black,side*62,y-51,z+54,97,85,89,22,.7,side*.51);
    box(glove,side*60,y-45,z+47,100,88,53,17,.7,side*.51);
    box(black,x,y-13,z,78,94,106,23,.16);
    box(glove,x*1.6,y-12,z,38,78,95,16,.15);
    for (let i = 0; i < 4; i++) {
      box(iron,x*1.93,y-15,z-34+i*21,19,38,18,8,.2);
      box(glove,0,y-37,z-35+i*22,90,32,21,9);
    }
    box(glove,x*1.27,y+20,z-4,35,34,91,14,.41);
    box(black,x*1.13,y+32,z-39,33,31,48,12,.15);
    box(fabric,x*1.48,y+31,z-9,15,10,40,4,.41);
  }
  function build(index) {
    const pistol = index === 1, pump = index === 2;
    const body = new T.Group(), bolt = new T.Group(), support = new T.Group(), mag = new T.Group();
    rig.add(body);
    body.add(bolt, support, mag);
    parent = body;
    box(black,0,-88,85,61,147,72,13,-.26);
    hand(1,-83,85);
    if (pistol) {
      box(iron,0,-31,0,59,40,268,9);
      drum(steel,0,4,-25,18,243);
      parent = bolt;
      box(iron,0,6,0,63,57,278,9);
      box(edge,0,34,4,43,3,256,1);
      box(black,0,6,139,43,43,4,5);
      for (let i=0; i<5; i++) box(iron,0,-6+i*6,142,35,3,3);
      for (const s of [-1,1]) {
        for (const start of [-119,63]) for (let i=0; i<8; i++)
          box(black,s*31,4,start+i*8,4,43,4,0,-.22);
      }
      box(black,0,34,-18,43,5,68,2);
      box(steel,0,36,-21,37,4,56,2);
      irons(36,115,-116);
    } else {
      const paint = pump ? iron : sand;
      box(paint,0,-7,26,82,91,272,15);
      box(black,0,-51,23,78,31,253,8);
      box(black,0,0,173,85,78,32,12);
      box(iron,0,0,226,77,69,90,12);
      box(pump ? black : brown,0,9,267,91,61,107,13);
      box(black,0,35,277,71,15,90,6);
      for (const s of [-1,1]) {
        box(black,s*41,7,21,5,31,137,2);
        for (const z of [-89,113]) {
          drum(iron,s*41,-9,z,9,6,true);
          drum(black,s*45,-9,z,5,3,true,6);
        }
        box(iron,s*41,-28,70,13,13,52,4,.26);
      }
      parent = bolt;
      box(steel,0,6,7,88,18,103,5);
      drum(black,-52,6,40,8,23,true);
      drum(iron,-64,6,40,11,10,true);
      parent = body;
      drum(iron,0,0,-303,pump?21:16,432);
      for (let i=0; i<4; i++) drum(black,0,0,-510+i*11,23,7);
      if (pump) {
        drum(black,0,-42,-278,19,362);
        box(iron,0,-21,-436,44,79,18,6);
        rail(-85,136,41);
        irons(50,119,-431);
        box(iron,0,34,-431,14,38,17,2);
        for (let i=0; i<5; i++) {
          const z = -52+i*36;
          part(new T.CylinderGeometry(15,15,83,16),0xa8301f,-51,-6,z);
          box(black,-52,-6,z,35,35,33,7);
          part(new T.CylinderGeometry(16,16,15,16),0xc19755,-51,31,z);
          part(new T.CylinderGeometry(6,6,2,12),brown,-51,39,z);
        }
        parent = support;
        box(brown,0,-39,-256,85,73,209,18);
        for (let i=0; i<13; i++) box(black,0,-39,-349+i*15,89,77,7,3);
      } else {
        box(black,0,0,-250,70,69,281,11);
        box(sand,0,0,-249,74,66,263,12);
        for (let i=0; i<7; i++) for (const s of [-1,1]) {
          box(black,s*37,9,-356+i*35,4,14,26,2);
          box(brown,s*37,-13,-356+i*35,4,9,26,2);
        }
        rail(-376,149,39);
        optic();
        box(black,0,24,156,112,20,22,6);
        parent = mag;
        box(iron,0,-131,-55,61,157,85,10,.15);
        for (let i=0; i<3; i++) box(black,0,-129,-78+i*23,64,125,9,3,.15);
      }
    }
    parent = support;
    hand(-1,pistol ? -85 : pump ? -54 : -32,pistol ? 54 : -240);
    return {body, bolt, support, mag, sight: pistol ? 60 : pump ? 74 : 104};
  }
  const guns = [0,1,2].map(build);
  parent = flash;
  part(new T.OctahedronGeometry(1).scale(55,55,141),white,0,0,-50,true);
  for (let i=0; i<7; i++) {
    const g = new T.OctahedronGeometry(1).scale(19,75,36)
      .translate(0,57,0).rotateX(-.55).rotateZ(i*Math.PI*2/7);
    part(g,orange,0,0,-30,true);
  }
  for (const [group, pieces] of batches) {
    pieces.forEach((parts, lit) => {
      if (!parts.length) return;
      const material = lit
        ? new T.MeshBasicMaterial({vertexColors:true, toneMapped:false, fog:false})
        : new T.MeshStandardMaterial({vertexColors:true, roughness:.55, metalness:.19, fog:false});
      const mesh = new T.Mesh(mergeGeometries(parts), material);
      mesh.matrixAutoUpdate = false;
      group.add(mesh);
      for (const g of parts) g.dispose();
    });
  }
  batches.clear();

  let age = 1, walk = 0, phase = 0, zoom = 0, run = 0, current = 0;
  function fire() {
    age = 0;
    flash.rotation.z += .73;
  }
  function update(dt, moving, aim, reload, index = 0, lower = 0, sprinting = false) {
    if (index !== current) {
      guns[current].body.visible = false;
      current = index;
      age = 1;
    }
    rig.visible = lower < 1;
    const gun = guns[index], pistol = index === 1, pump = index === 2;
    gun.body.visible = true;
    const lift = Math.sin(Math.PI * reload);
    walk += (+moving - walk) * (1 - Math.exp(-12 * dt));
    run += (+sprinting - run) * (1 - Math.exp(-13 * dt));
    zoom += (+(aim && !reload && !lower && !sprinting) - zoom) * (1 - Math.exp(-24 * dt));
    phase += dt * (1.8 + 8.3 * walk + 4 * run);
    const hip = 1 - zoom, sway = (1 + 9 * walk + 9 * run) * hip;
    const kick = Math.exp(-19*age), recoil = kick * (.23 + hip * .77) * (pump ? 1.7 : 1);
    rig.position.set(
      (hip * (pistol ? 117 : 167) + Math.sin(phase)*sway - 58*lift) * unit,
      (-gun.sight - hip * (177-gun.sight) + Math.sin(phase*2)*sway*.7 - 35*lift - 340*lower - 47*run) * unit,
      (-453 + 36*recoil - 27*zoom + 32*run) * unit
    );
    rig.rotation.set(.052*hip + (pistol ? .18 : .091)*recoil - .1*lift - .63*lower - .17*run,
      .105*hip + .26*lift + .43*run, -.052*hip + Math.sin(phase)*sway*.002 - .87*lift - .34*run);
    const cycle = pump ? Math.sin(Math.PI*Math.min(1,Math.max(0,(age-.13)/.38))) : kick;
    gun.bolt.position.z = 45*cycle;
    gun.support.position.z = (pump ? 89*cycle : 0) + (pistol ? 0 : 195*lift);
    gun.support.position.y = -(pistol ? 159 : 94)*lift;
    gun.mag.position.y = -174*lift**5;
    flash.position.z = pistol ? -145 : -520;
    flash.visible = age < .052;
    flash.scale.setScalar(Math.max(0,1-age/.052)*(1-.7*zoom)*(pistol ? .59 : 1));
    age += dt;
  }
  for (const gun of guns) gun.body.visible = false;
  update(0,false,false,0);
  return { fire, update };
}
