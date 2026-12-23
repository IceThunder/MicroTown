// Watch the AI traffic for movements across the centre line on roadsV2 (issue #114).
//   npx vite build --outDir .scratch/<task>/snap
//   node scripts/traffic/lineAudit.mjs <snapDir> [startHour=8] [simMinutes=6]
// Samples every active vehicle 5x per second and reports, for the whole city:
//   over     vehicles seen left of the centre line of their direction (right-hand traffic), away from ordinary junctions
//   turn     movements the turn rules forbid (far-side ramp, left turn at a right-in right-out tee), counted from the vehicle's roads
//   uturn    turned round at a bend, ramp node or boulevard tee (at ordinary junctions they are only counted)
//   wrong    driving a one-way road backwards
// exit 1 when anything but `over` is found.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';
const [dir, hour = '8', minutes = '6'] = process.argv.slice(2);
const dist = path.resolve(dir), MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const server = http.createServer((q, w) => {
  const u = q.url.split('?')[0], f = path.join(dist, u === '/' ? 'index.html' : u);
  fs.readFile(f, (e, d) => { if (e) { w.writeHead(404); return w.end(); } w.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' }); w.end(d); });
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || '/usr/bin/chromium', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 320, height: 180 } }), errors = [];
page.on('pageerror', e => errors.push(e.message));
await page.goto(`http://127.0.0.1:${server.address().port}/?shot&roads=v2&cam=0,900,300,0,0&t=${hour}`, { timeout: 240000, waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => window.__ready === true, null, { timeout: 240000 });
await page.evaluate(() => {
  const C = window.__city, D = C.traffic._debug, R = C.plan.roads, N = C.plan.intersections;
  C.timeSpeed = 0; window.requestAnimationFrame = () => 0;
  const side = C.region?.drivingSide === 'left' ? -1 : 1, MAIN = { boulevard: 1, bridge: 1, approach: 1 };
  const V2 = r => MAIN[r.kind] || r.kind === 'ramp';
  const S = window.__audit = { samples: 0, n: { over: 0, turn: 0, uturn: 0, wrong: 0, gridU: 0 }, sites: {}, worst: 0 };
  const last = new Int32Array(D.N).fill(-1), seen = new Map();
  const note = (k, i, x, z, info) => {
    const id = k + i + ':' + D.vRoad[i]; if (seen.has(id)) return; seen.set(id, 1); S.n[k]++;
    const key = k + ' ' + info; const e = S.sites[key] ??= { n: 0, at: [Math.round(x), Math.round(z)], kind: D.KD[D.vKind[i]][0] }; e.n++;
  };
  /** may a vehicle go in -> out at node n? recomputed from the geometry, independent of src/traffic/turns.js */
  const legal = (n, a, b) => {
    const nd = N[n], ra = R[a], rb = R[b];
    if (a === b) return nd.roads.length < 2 || !(nd.kind === 'shape' || nd.kind === 'merge' || nd.kind === 'diverge' || nd.kind === 'tee');
    const sa = ra.to === n ? 1 : -1, sb = rb.from === n ? 1 : -1, c = (ra.dir.x * rb.dir.x + ra.dir.z * rb.dir.z) * sa * sb, t = (ra.dir.x * rb.dir.z - ra.dir.z * rb.dir.x) * sa * sb;
    if (nd.kind === 'merge' || nd.kind === 'diverge') return c > -0.2;
    if (nd.kind === 'tee' && nd.riro) return c > 0.8 || t * side > 0;
    return true;
  };
  window.__step = (steps) => {
    for (let q = 0; q < steps; q++) {
      C.debugStep(1 / 30, 6);
      for (let i = 0; i < D.N; i++) {
        if (!D.vAct[i] || D.vMode[i] !== 0) { last[i] = -1; continue; }
        const r = D.vRoad[i], road = R[r], x = D.qX[i], z = D.qZ[i], leg = r * 2 + (D.vDir[i] > 0 ? 0 : 1);
        const p = last[i]; last[i] = leg;
        S.samples++;
        if (road.oneway && D.vDir[i] < 0) note('wrong', i, x, z, road.kind);
        if (p >= 0 && p !== leg) {
          const a = p >> 1, ra = R[a], n = (p & 1) ? ra.from : ra.to;
          if (a === r && N[n].roads.length > 1 && legal(n, a, r)) note('gridU', i, x, z, `${N[n].kind} ${road.kind}/${road.type}`);
          if ((road.from === n || road.to === n) && !legal(n, a, r)) note(a === r ? 'uturn' : 'turn', i, x, z, `${N[n].kind}#${n} ${ra.kind}>${road.kind}`);
        }
        // side of the centre line: own road, or the main road beside a ramp end
        let m = MAIN[road.kind] || (!road.oneway && road.kind !== 'ramp' && !D.vInTurn[i]) ? road : null;
        if (!m && road.kind === 'ramp') for (const n of [road.from, road.to]) for (const id of N[n].roads) if (MAIN[R[id].kind]) {
          const q2 = R[id], A = N[q2.from], s = (x - A.x) * q2.dir.x + (z - A.z) * q2.dir.z; if (s >= 0 && s <= q2.length) m = q2;
        }
        if (!m) continue;
        const A = N[m.from], dx = x - A.x, dz = z - A.z, s = dx * m.dir.x + dz * m.dir.z;
        if (s < 0 || s > m.length) continue;
        const near = s < m.length / 2 ? N[m.from] : N[m.to];
        if ((near.kind === 'grid' || near.kind === 'grade' || near.kind === 'tee' || near.kind === 'gate') && Math.min(s, m.length - s) < 26) continue;
        const lat = dx * -m.dir.z + dz * m.dir.x, h = D.qHx[i] * m.dir.x + D.qHz[i] * m.dir.z;
        if (Math.abs(lat) > m.carriageway / 2) continue;
        // a ramp belongs to the direction its end link points to (a slip road may turn by more than 90 deg right beside the bridge)
        const own = road.kind === 'ramp' ? Math.sign(road.dir.x * m.dir.x + road.dir.z * m.dir.z) : Math.abs(h) > 0.35 ? Math.sign(h) : D.vDir[i];
        const over = -lat * own * side;
        if (over > 0.3) { S.worst = Math.max(S.worst, over); note('over', i, x, z, `${m.kind} ch${m.chainId} ${D.vInTurn[i] ? 'turning' : 'driving'} ${R[D.vSrcRoad[i]]?.kind}>${road.kind}`); }
      }
    }
  };
});
const t0 = Date.now(), total = +minutes * 60 * 5;
for (let k = 0; k < total; k += 25) { await page.evaluate(n => window.__step(n), Math.min(25, total - k)); if (Date.now() - t0 > 150000) { console.log('time limit: stopped after', ((k + 25) / 300).toFixed(1), 'sim minutes'); break; } }
const S = await page.evaluate(() => ({ ...window.__audit, cum: window.__city.traffic.stats().cum, onRoad: window.__city.traffic.stats().onRoad }));
console.log(`samples ${S.samples}  on road ${S.onRoad}  over ${S.n.over} (worst ${S.worst.toFixed(1)} m)  turn ${S.n.turn}  uturn ${S.n.uturn}  (at ordinary junctions ${S.n.gridU})  wrong ${S.n.wrong}  noExit ${S.cum.noExit}  errors ${errors.length}`);
for (const [k, e] of Object.entries(S.sites).sort((a, b) => b[1].n - a[1].n).slice(0, 24)) console.log(String(e.n).padStart(4), k, JSON.stringify(e.at), e.kind);
await browser.close(); server.close();
process.exit(S.n.turn + S.n.uturn + S.n.wrong + errors.length ? 1 : 0);
