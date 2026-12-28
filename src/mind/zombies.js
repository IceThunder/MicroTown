import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mulberry32 } from '../core/rng.js';

// A strip of distressed fabric. Reserve the upper left texel for unmarked details.
function distress(T, rng) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 512;
  const c = canvas.getContext('2d');
  c.fillStyle = 'white';
  c.fillRect(0, 0, 512, 512);
  function mark(x, y, w, h, a) {
    c.beginPath();
    c.ellipse(x, y, w, h, a, 0, 2 * Math.PI);
    c.fill();
  }
  for (let i = 0; i < 18000; i++) {
    c.fillStyle = i % 3 ? '#322a2520' : '#22181633';
    mark(rng()*512, rng()*512, rng()*2, rng()*5, rng()-.5);
  }
  for (let i = 0; i < 36; i++) {
    const x = rng()*512, y = rng()*512, size = rng()*27;
    c.fillStyle = i % 3 ? '#81170966' : '#31241a44';
    for (let j = 0; j < 90; j++) {
      const r = size * rng() ** 2, a = rng()*6.28;
      mark(x + Math.sin(a)*r, y + Math.cos(a)*r, rng()*5, rng()*10, rng()-.5);
    }
    mark(x, y + size, 1.6, 2*size, .04);
  }
  c.fillStyle = 'white';
  c.fillRect(0, 0, 24, 24);
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  return texture;
}

export function createHorde(T, group, capacity) {
  const rng = mulberry32(9128);
  const material = new T.MeshStandardMaterial({ vertexColors:true, map:distress(T,rng), roughness:.93 });
  const parts = [], batches = [], color = new T.Color();
  function add(g, tint, clean = false) {
    const { position, uv, normal } = g.attributes;
    const rgb = new T.BufferAttribute(new Float32Array(position.count*3), 3);
    color.set(tint);
    for (let j = 0; j < position.count; j++) {
      const f = clean ? 1 : .91 + .13 * normal.getY(j) + rng() * .12;
      rgb.setXYZ(j, f*color.r, f*color.g, f*color.b);
      if (clean) uv.setXY(j, .02, .98);
    }
    g.setAttribute('color', rgb);
    parts.push(g);
  }
  function oval(tint,x,y,z,w,h,d,roll=0,clean=false,n=8) {
    add(new T.SphereGeometry(1,n,n/2).scale(w,h,d).rotateZ(roll).translate(x,y,z),tint,clean);
  }
  // Elliptical cross sections from bottom to top. Last component shifts the centre forward.
  function cut(tint, rows, rag=0, n=12) {
    const p=[], uv=[], indices=[];
    for (let j=0; j<rows.length; j++) {
      const [y,w,d,z=0]=rows[j];
      for (let i=0; i<=n; i++) {
        const a = i*2*Math.PI/n;
        p.push(-w*Math.sin(a),y - (!j && i%2 ? rag*rng() : 0),z-d*Math.cos(a));
        uv.push(i/n,j/(rows.length-1));
        const k=j*(n+1)+i;
        if(i && j) indices.push(k-n-2,k-n-1,k, k-n-2,k,k-1);
      }
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(p,3));
    g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
    g.setIndex(indices);
    g.computeVertexNormals();
    add(g,tint);
  }
  function batch(double=false) {
    const mesh = new T.InstancedMesh(mergeGeometries(parts),material,capacity*(double?2:1));
    parts.length=0;
    mesh.count=0;
    mesh.frustumCulled=false;
    mesh.castShadow=true;
    mesh.matrixAutoUpdate=false;
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    group.add(mesh);
    batches.push(mesh);
    return mesh;
  }
  const skin=0xaaa998, bruise=0x777069, socket=0x372627, wound=0x692822, dark=0x211c1c;
  const heads=[];
  for(let style=0;style<2;style++) {
    cut(skin,[[-.136,.026,.035,.047],[-.12,.05,.055,.031],[-.068,.07,.077,.016],
      [-.026,.083,.093,.003],[.01,.081,.093],[.054,.085,.099],[.1,.071,.082,-.008],[.13,.039,.046,-.01],[.14,0,0]],0,20);
    for(const s of [-1,1]) {
      oval(bruise,s*.081,-.009,-.01,.016,.032,.02,-s*.15);
      oval(skin,s*.049,-.029,.072,.032,.018,.015,s*.34);
      oval(socket,s*.035,.002,.084,.033,.022,.012,s*.16,true,12);
      oval(0xffe6ac,s*.034,.004,.095,.013,.007,.005,s*.16,true);
      oval(bruise,s*.036,.026,.087,.041,.011,.013,s*.23);
      oval(socket,s*.009,-.035,.106,.006,.004,.004);
    }
    oval(skin,0,-.012,.096,.014,.031,.018);
    oval(wound,0,-.082,.084,.044,.038,.015,.13);
    oval(0x160e11,0,-.081,.095,.036,.029,.009,.13,true,14);
    for(let j=-3;j<=3;j++) {
      oval(0xcabb96,j*.009,-.061+j*.001,.101,.0046,.006,.004,0,true,6);
      if(j!==2) oval(0xb9ac87,j*.008,-.101+j*.001,.099,.004,.005,.004,0,true,6);
    }
    oval(wound,-.038,-.109,.075,.008,.034,.009,-.19);
    oval(dark,0,.045,-.043,.09,.105,.078,0,false,14);
    if(style) {
      oval(dark,0,.103,-.011,.094,.061,.111,.18,false,14);
      for(let j=-6;j<=6;j++) {
        const x=j*.013;
        oval(dark,x,.092+rng()*.021,.086-x*x*5,.017,.027+rng()*.03,.023,-.48);
      }
    }
    heads.push(batch());
  }
  const shirts=[0xd2caba,0x906344,0x63848a], torsos=[], sleeves=[];
  for(let i=0;i<3;i++) {
    const cloth=shirts[i];
    oval(bruise,0,.571,.054,.07,.116,.079);
    cut(cloth,[[-.047,.181,.118],[.036,.173,.114],[.067,.184,.116],[.107,.156,.105],
      [.23,.153,.113],[.32,.182,.136],[.406,.195,.133],[.464,.205,.107],[.509,.101,.082],[.525,.06,.06]],.08,20);
    for(const s of [-1,1]) {
      oval(cloth,s*.063,.481,.081,.033,.068,.017,-s*.66);
      if(i===1 && s===1) add(new T.BoxGeometry(.083,.077,.014).rotateY(.39).translate(.087,.365,.122),0x775036);
    }
    if(i===0) {
      oval(0x403336,.018,.33,.137,.023,.149,.012,-.14);
      oval(0x403336,0,.465,.113,.026,.025,.026);
    } else {
      for(let j=0;j<5;j++) oval(0x373331,0,.405-j*.066,j<3 ? .135:.111,.007,.007,.006);
    }
    torsos.push(batch());
    oval(skin,0,-.216,0,.052,.124,.055);
    cut(cloth,[[i===2?-.159:-.26,.072,.07],[-.138,.067,.077],[-.044,.08,.085],
      [.019,.077,.073],[.058,.054,.053],[.07,0,0]],.045);
    sleeves.push(batch(true));
  }
  cut(skin,[[-.269,.033,.031],[-.221,.031,.037],[-.1,.05,.052],[-.047,.054,.056],[.018,.043,.04],[.042,0,0]]);
  oval(skin,0,-.288,0,.047,.068,.026);
  for(let i=-2;i<2;i++){
    const x=(i+.5)*.021;
    oval(bruise,x,-.362+Math.abs(x)*.27,.004,.011,.045,.011,x*6);
    oval(wound,x*1.23,-.394+Math.abs(x)*.27,.011,.009,.021,.009,x*6);
  }
  oval(skin,-.042,-.304,.015,.015,.042,.014,-.45);
  const arms=batch(true);
  const denim=0x454853;
  cut(denim,[[-.454,.048,.054],[-.398,.068,.081],[-.36,.079,.08],[-.326,.072,.075],
    [-.121,.093,.107],[0,.094,.105],[.067,.07,.076],[.09,0,0]]);
  const thighs=batch(true);
  cut(denim,[[-.426,.064,.06],[-.389,.075,.074],[-.35,.062,.061],[-.175,.074,.085,-.012],
    [-.082,.071,.073],[0,.072,.075],[.049,.057,.057],[.062,0,0]],.021);
  const calves=batch(true);
  cut(0x352f2c,[[-.087,0,0,.053],[-.084,.067,.139,.054],[-.057,.069,.141,.054],
    [-.019,.065,.127,.045],[.015,.063,.083],[.054,.054,.064],[.059,0,0]],0,16);
  oval(0x18181b,0,-.084,.054,.07,.013,.144,0,true,14);
  const shoes=batch(true);
  const root=new T.Matrix4(), chest=new T.Matrix4(), joint=new T.Matrix4(), child=new T.Matrix4();
  const rot=new T.Euler();
  function pose(out,parent,x,y,z,pitch,yaw=0,roll=0) {
    out.makeRotationFromEuler(rot.set(pitch,yaw,roll,'YXZ')).setPosition(x,y,z);
    if(parent) out.premultiply(parent);
  }
  function draw(mesh,matrix) {
    mesh.setMatrixAt(mesh.count++,matrix);
  }
  function update(enemies) {
    for(let j=0;j<batches.length;j++) batches[j].count=0;
    for(let i=0;i<enemies.length;i++) {
      const e=enemies[i];
      if(!e.active) continue;
      const style=i%3, p=e.phase, d=e.dead, live=1-d, swing=Math.sin(p)*live;
      const run=e.runner, bite=e.attack*live, hit=e.hit*live;
      const stride=run ? .342 : .26;
      const y=.94-(run ? .072 : .042)*swing*swing-.052*bite;
      pose(root,null,e.pos.x,e.pos.y+.112+(y-.112)*Math.cos(d*1.571),e.pos.z,-d*1.571,e.yaw);
      const bend=(run ? .28:.19)*live+.25*bite-.35*hit;
      pose(chest,root,0,0,0,bend,-.155*swing,.068*swing+.14*hit);
      draw(torsos[style],chest);
      pose(child,chest,0,.665,.07,-bend+.11*live-.32*hit,.13*swing,.14*Math.sin(p*.51+i));
      draw(heads[i%2],child);
      for(let s=-1;s<=1;s+=2) {
        const step=s*swing, lift=Math.max(0,s*Math.cos(p))*live;
        // Two 43 cm links. Solve the support foot against ground while the other clears it.
        const vertical=y-.096-(run ? .22 : .113)*lift;
        const forward=stride*step;
        const knee=2*Math.acos(Math.min(1,Math.hypot(vertical,forward)/.86))*live;
        const hip=-Math.atan2(forward,vertical)-knee*.5;
        pose(joint,root,s*.091,0,0,hip,0,s*(.035+.19*d));
        draw(thighs,joint);
        pose(child,joint,0,-.43,0,knee);
        draw(calves,child);
        pose(joint,child,0,-.43,0,-hip-knee+.47*lift,s*.08);
        draw(shoes,joint);
        const reach=(run ? .21:.72)+s*.23;
        const shoulder=live*(-reach+(run ? .66:.32)*step)-bite*(1.54-reach)+hit*.5;
        pose(joint,chest,s*.197,.429,0,shoulder,-s*.07,s*(.16+.48*d+.08*step));
        draw(sleeves[style],joint);
        pose(child,joint,0,-.308,0,-(run?1.01:.54)*live*(1-bite)-.27*bite,-s*.16,s*.1);
        draw(arms,child);
      }
    }
    for(let i=0;i<batches.length;i++) batches[i].instanceMatrix.needsUpdate=true;
  }
  return {update};
}
