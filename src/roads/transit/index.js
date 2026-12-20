// Transit layer driven by plan.transit: LRT guideway (elevated viaduct / at-grade, river truss), LRT platforms,
// metro surface entrances (the metro itself is underground) and animated 3-car LRT trains.
import { getShared } from '../util.js';
import { buildPath, roadInfo } from './path.js';
import { TileSet } from './tiles.js';
import { buildGuideway } from './viaduct.js';
import { buildPlatform, buildEntrance } from './stations.js';
import { createTrains, trainSystem } from './trains.js';

export function buildRailway(ctx) {
  const { THREE, plan } = ctx;
  const root = new THREE.Group(); root.name = 'railway';
  const tr = plan.transit;
  if (!tr || !tr.lines) { ctx.addLayer('railway', root); return; }
  const S = getShared(ctx);
  const colls = (ctx.colliders ??= []);
  const tiles = new TileSet({ conc: 0.2, steel: 0.2, glass: 0.2, lamp: 0.2 });
  const wirePts = [];
  const stById = new Map(tr.stations.map(s => [s.id, s]));
  const center = plan.center || { x: 0, z: -60 };
  const trainList = [];
  const lrtLines = [];
  const doneEntr = new Set();
  const road = roadInfo(plan);

  tr.lines.forEach((line, li) => {
    line.idx = li;
    const c = new THREE.Color(line.color); line.colorRGB = [c.r, c.g, c.b];
    if (line.mode === 'metro') {
      for (const sid of line.stationIds || []) {
        const st = stById.get(sid); if (!st || doneEntr.has(st.id)) continue; doneEntr.add(st.id);
        for (const en of st.entrances || []) if (en.kind !== 'lobby') buildEntrance(en, line.colorRGB, tiles, colls, road);
      }
      return;
    }
    const sts = (line.stationIds || []).map(id => stById.get(id)).filter(Boolean);
    const P = buildPath(line.path, !!line.loop, sts, center, road);
    P.road = road;
    const lineEntry = { line, P, stations: sts, trains: [] };
    lrtLines.push(lineEntry);
    const stRange = new Uint8Array(P.N);
    P.stIdx.forEach(i => { for (let d = -8; d <= 8; d++) stRange[(i + d + P.N) % P.N] = 1; });
    buildGuideway(P, tiles, colls, wirePts, stRange);
    sts.forEach((st, k) => {
      buildPlatform(P, P.stIdx[k], line, tiles, colls);
      if (st.mode === 'interchange' && !doneEntr.has(st.id)) {
        doneEntr.add(st.id);
        const metro = tr.lines.find(l => l.mode === 'metro' && (l.stationIds || []).includes(st.id));
        const mc = new THREE.Color(metro ? metro.color : 0x2255aa);
        for (const en of st.entrances || []) if (en.kind !== 'lobby') buildEntrance(en, [mc.r, mc.g, mc.b], tiles, colls, road);
      }
    });
    for (const t of createTrains(ctx, P, line, undefined, sts)) { t.P = P; lineEntry.trains.push(t); trainList.push(t); }
  });

  // ---- merge into per-tile meshes ----
  const glassMat = new THREE.MeshStandardMaterial({ vertexColors: true, color: 0xbfd8e2, transparent: true, opacity: 0.38, roughness: 0.2, metalness: 0.1, depthWrite: false, side: THREE.DoubleSide });
  const lampMat = new THREE.MeshStandardMaterial({ vertexColors: true, color: 0xdddddd, emissive: 0xfff0c8, emissiveIntensity: 0 });
  const matFor = { conc: S.concrete, steel: S.steel, glass: glassMat, lamp: lampMat };
  for (const t of tiles.all()) {
    const g = new THREE.Group();
    for (const k of ['conc', 'steel', 'glass', 'lamp']) {
      if (t[k].empty) continue;
      const m = new THREE.Mesh(t[k].geometry(), matFor[k]);
      m.castShadow = k !== 'glass' && k !== 'lamp'; m.receiveShadow = true; m.matrixAutoUpdate = false;
      if (k === 'glass') m.renderOrder = 3;
      g.add(m);
    }
    root.add(g);
    ctx.lod?.register(g, { far: t.kind === 's' ? 1400 : 2600 });
  }
  if (wirePts.length) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(wirePts, 3));
    const wires = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: 0x2a2a2a }));
    wires.frustumCulled = false; root.add(wires);
  }

  // ---- trains ----
  let sys = null;
  if (trainList.length) {
    sys = trainSystem(ctx, trainList);
    for (const m of sys.meshes) root.add(m);
    sys.update(0);
    ctx.onUpdate((dt, el) => sys.update(el));
  }
  ctx.transitRuntime = { lrtLines, lrtTrains: trainList, stationsById: stById };
  ctx.onTimeChange((c) => { if (sys) sys.glassMat.emissiveIntensity = c.nightFactor * 1.4; lampMat.emissiveIntensity = c.nightFactor * 2.2; });
  ctx.addLayer('railway', root);
}
