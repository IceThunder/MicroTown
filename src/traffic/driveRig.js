// The detailed body of the player's vehicle: the same model as in traffic, with its wheels cut loose so they roll and steer.

/** index lists of the body and of each wheel; the vertices stay shared with the traffic model */
function splitWheels(geo, spec) {
  const P = geo.attributes.position, I = geo.index.array, body = [], two = spec.view === 'ride';
  const wheels = spec.wheels.flatMap(([z, r, y = r], k) => (two && !(k > 0 && spec.id === 'trike') ? [0] : [1, -1]).map((side) => ({ z, y, r, side, steers: k === 0, idx: [], x0: Infinity, x1: -Infinity })));
  const xIn = spec.W * 0.27;
  for (let t = 0; t < I.length; t += 3) {
    let hit = null;
    for (const w of wheels) {
      let ok = true;
      for (let a = 0; a < 3 && ok; a++) {
        const v = I[t + a], x = P.getX(v), dy = P.getY(v) - w.y, dz = P.getZ(v) - w.z;
        ok = dy * dy + dz * dz < w.r * w.r * 1.08 && (w.side === 0 ? Math.abs(x) < 0.065 : x * w.side > xIn);
      }
      if (ok) { hit = w; break; }
    }
    if (hit) for (let a = 0; a < 3; a++) { const v = I[t + a], x = P.getX(v); hit.idx.push(v); hit.x0 = Math.min(hit.x0, x); hit.x1 = Math.max(hit.x1, x); }
    else body.push(I[t], I[t + 1], I[t + 2]);
  }
  return { body, wheels: wheels.filter((w) => w.idx.length) };
}

export function createDetailRig(THREE, mats) {
  const root = new THREE.Group(), chassis = new THREE.Group(), rolling = new THREE.Group(), identity = new THREE.Matrix4(), tint = new THREE.Color(), cache = new Map();
  root.add(rolling); rolling.add(chassis);
  let cur = null, spin = 0;
  const lampGeo = new THREE.PlaneGeometry(1, 1), lamps = {};
  const lamp = (key, mat, back) => { lamps[key] = [1, -1].map((s) => { const m = new THREE.Mesh(lampGeo, mat); m.userData.noCollide = true; m.userData.side = s; if (back) m.rotation.y = Math.PI; chassis.add(m); return m; }); };
  lamp('head', mats.headMat, false); lamp('tail', mats.tailMat, true); lamp('rev', mats.revMat, true); lamp('hazF', mats.hazardMat, false); lamp('hazR', mats.hazardMat, true);
  const place = (key, x, y, z, w, h) => { for (const m of lamps[key]) { m.position.set(x * m.userData.side, y, z); m.scale.set(w, h, 1); } };

  // instanced (count 1) because the paint mask of the shared material reads the instance colour
  function part(src, idx, color) {
    const g = new THREE.BufferGeometry();
    for (const n of Object.keys(src.geo.attributes)) g.setAttribute(n, src.geo.attributes[n]);
    g.setIndex(idx);
    const m = new THREE.InstancedMesh(g, src.mat, 1);
    m.setMatrixAt(0, identity); m.setColorAt(0, color); m.frustumCulled = false; m.castShadow = m.receiveShadow = true; m.userData.noCollide = true;
    return m;
  }
  function build(spec, src) {
    const s = splitWheels(src.geo, spec), body = part(src, s.body, tint), parts = [body];
    const wheels = s.wheels.map((w) => {
      const x = w.side === 0 ? 0 : (w.x0 + w.x1) / 2, turn = new THREE.Group(), roll = new THREE.Group(), m = part(src, w.idx, tint);
      turn.position.set(x, w.y, w.z); m.position.set(-x, -w.y, -w.z); roll.add(m); turn.add(roll); parts.push(m);
      return { turn, roll, r: w.r, steers: w.steers };
    });
    return { spec, body, wheels, parts, lamp: src.lamp };
  }
  function attach(on) {
    if (!cur) return;
    // a two-wheeler leans as a whole; other bodies move on their springs above the wheels
    const under = cur.spec.lean ? chassis : root;
    if (on) { chassis.add(cur.body); for (const w of cur.wheels) under.add(w.turn); } else { cur.body.removeFromParent(); for (const w of cur.wheels) w.turn.removeFromParent(); }
  }
  return {
    root,
    get ready() { return !!cur; },
    get wheelCount() { return cur ? cur.wheels.length : 0; },
    /** models: ctx.traffic.vehicleModels; model: name of the body to show (default: the vehicle's own) */
    set(spec, src, color) {
      attach(false); cur = null;
      tint.setRGB(color[0], color[1], color[2]);
      if (!src) return;
      if (!cache.has(spec.id)) cache.set(spec.id, build(spec, { ...src.hi, lamp: src.lamp }));
      cur = cache.get(spec.id); attach(true);
      for (const p of cur.parts) { p.setColorAt(0, tint); p.instanceColor.needsUpdate = true; }
      const l = cur.lamp, W = spec.W, single = spec.view === 'ride' && spec.id !== 'trike', w = single ? 0.07 : 0.2, xh = W * l.w * 0.34, xt = W * l.tw * 0.34;
      place('head', xh, l.y, l.z + 0.02, w * Math.min(1.2, W / 1.84 + (single ? 1 : 0)), 0.12);
      place('tail', xt, l.ty, -l.tz - 0.02, w, single ? 0.06 : 0.12);
      place('rev', xt * 0.62, l.ty - 0.02, -l.tz - 0.02, w * 0.5, 0.07);
      place('hazF', xh + w * 0.75, l.y, l.z, 0.08, 0.08); place('hazR', xt, l.ty + 0.1, -l.tz - 0.02, w * 0.6, 0.05);
    },
    update(dist, steer, pitch, roll, lightsOn, braking, reversing, hazard) {
      if (!cur) return;
      spin = (spin + dist) % 1000;
      const st = Math.max(-0.45, Math.min(0.45, steer)) * (cur.spec.lean ? 0.35 : 1);
      for (const w of cur.wheels) { w.roll.rotation.x = spin / w.r; if (w.steers) w.turn.rotation.y = st; }
      chassis.rotation.set(cur.spec.lean ? 0 : pitch, 0, roll);
      const show = (k, v) => { lamps[k][0].visible = lamps[k][1].visible = v; };
      show('head', lightsOn); show('tail', lightsOn || braking); show('rev', reversing); show('hazF', hazard); show('hazR', hazard);
    },
  };
}
