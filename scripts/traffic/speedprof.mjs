// usage: node speedprof.mjs <dist> <hour> [measureSec=120] [extraQuery] [cam]
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
import { chromium } from 'playwright-core';
const [distDir, hour='8.5', msec='120', extra='', cam='0,900,300,0,0'] = process.argv.slice(2);
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const server = http.createServer((req, res) => { const u = decodeURIComponent(req.url.split('?')[0]); const f = path.join(distDir, u === '/' ? 'index.html' : u);
  fs.readFile(f, (e, d) => { if (e) { res.writeHead(404); return res.end(); } res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' }); res.end(d); }); });
await new Promise(r => server.listen(0, '127.0.0.1', r));
const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'] });
try {
  const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
  const errs = []; page.on('pageerror', e => errs.push(e.message)); page.on('console', m => { if (m.type() === 'error') errs.push(m.text().slice(0, 200)); });
  await page.goto(`http://127.0.0.1:${server.address().port}/?shot&cam=${cam}&t=${hour}${extra}`, { timeout: 900000, waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__ready === true, null, { timeout: 900000 });
  const r = await page.evaluate(async ([msec]) => {
    const C = window.__city; C.timeSpeed = 0; const D = C.traffic._debug, plan = C.plan;
    // sample junctions near the camera target
    const cx = 0, cz = 300; const cand = plan.intersections.filter(n => n.roads.length === 4 && Math.hypot(n.x - cx, n.z - cz) < 800).sort((a, b) => Math.hypot(a.x - cx, a.z - cz) - Math.hypot(b.x - cx, b.z - cz));
    const pick = (f) => cand.find(f);
    const aa = pick(n => n.typeX === 'arterial' && n.typeZ === 'arterial');
    const as1 = pick(n => (n.typeX === 'arterial') !== (n.typeZ === 'arterial') && (n.typeX === 'street' || n.typeZ === 'street'));
    const as2 = cand.find(n => n !== as1 && (n.typeX === 'arterial') !== (n.typeZ === 'arterial') && (n.typeX === 'street' || n.typeZ === 'street') && Math.hypot(n.x - as1.x, n.z - as1.z) > 300);
    const ss = cand.filter(n => n.typeX === 'street' && n.typeZ === 'street');
    const J = [['aa', aa], ['as', as1], ['as', as2], ['ss', ss[0]], ['ss', ss[1]]].filter(j => j[1]);
    const step = (sec) => { for (let k = 0; k < sec; k++) { C.debugStep(1 / 30, 30); } };
    step(60);
    const tc0 = Array.from(D.turnCnt);
    const before = J.map(j => D.nodeCross[j[1].id]); const t0 = performance.now();
    const P = D.profile; P.n = P.sv = P.stopped = P.samples = 0; P.cause = {}; P.green = {}; P.pairs = {};
    const det = []; const ov = new Set(); let worst = 0, checks = 0; const o = {}; const A = [];
    const obb = (a, b) => { const dx = b.x - a.x, dz = b.z - a.z; let best = -1e9; for (let k = 0; k < 4; k++) { let ux, uz; if (k === 0) { ux = a.hx; uz = a.hz; } else if (k === 1) { ux = a.hz; uz = -a.hx; } else if (k === 2) { ux = b.hx; uz = b.hz; } else { ux = b.hz; uz = -b.hx; }
      const d = Math.abs(dx * ux + dz * uz); const ra = a.L / 2 * Math.abs(a.hx * ux + a.hz * uz) + a.W / 2 * Math.abs(a.hz * ux - a.hx * uz); const rb = b.L / 2 * Math.abs(b.hx * ux + b.hz * uz) + b.W / 2 * Math.abs(b.hz * ux - b.hx * uz); best = Math.max(best, d - ra - rb); } return best; };
    for (let k = 0; k < msec; k++) { C.debugStep(1 / 30, 30); D.profileSample(1000);
      if (k % 3 === 0) { A.length = 0; for (let i = 0; i < D.N; i++) { D.q(i, o); if (o.act) A.push({ i, turn: o.mode, road: 0, s: 0, v: 0, x: o.x, y: o.y, z: o.z, hx: o.hx, hz: o.hz, L: o.L, W: o.W, kind: i }); }
        const g = new Map(); for (const a of A) { const key = Math.floor(a.x / 12) * 100000 + Math.floor(a.z / 12); (g.get(key) || g.set(key, []).get(key)).push(a); }
        for (const a of A) { const cx = Math.floor(a.x / 12), cz = Math.floor(a.z / 12); for (let ax = -1; ax <= 1; ax++) for (let az = -1; az <= 1; az++) { const l = g.get((cx + ax) * 100000 + cz + az); if (!l) continue; for (const b of l) { if (b.i <= a.i || Math.abs(b.y - a.y) > 3.6) continue; checks++; const gap = obb(a, b); if (gap < -0.02) { if (!ov.has(a.i + '-' + b.i) && ov.size < 12) det.push(`veh${a.i}/${b.i} modes${a.turn}/${b.turn} pen${(-gap).toFixed(2)} at(${a.x.toFixed(0)},${a.z.toFixed(0)}) t${k}`); ov.add(a.i + '-' + b.i); if (-gap > worst) worst = -gap; } } } } } }
    const wall = performance.now() - t0;
    const st = C.traffic.stats();
    return { hour: C.time, avgSpeed: +(P.sv / P.n).toFixed(2), vehInBubble: +(P.n / P.samples).toFixed(0), stoppedPct: +(100 * P.stopped / P.n).toFixed(0),
      cause: Object.fromEntries(Object.entries(P.cause).map(([k, v]) => [k, +(100 * v / P.stopped).toFixed(0) + '%'])),
      overlapDetail: det, overlaps: ov.size, worstPen: +worst.toFixed(2), pairChecks: checks,
      turns: Array.from(D.turnCnt).map((v, k) => v - tc0[k]).join(','), green: P.green, pairs: Object.fromEntries(Object.entries(P.pairs || {}).sort((a, b) => b[1] - a[1]).slice(0, 12)),
      junctions: J.map((j, k) => `${j[0]}#${j[1].id}:${((D.nodeCross[j[1].id] - before[k]) * 60 / msec).toFixed(1)}/min`),
      onRoad: st.onRoad, stuck60: st.stuckOver60s, updMs: C.traffic.updateMs().toFixed(2), msPerStep: (wall / (msec * 30)).toFixed(1) };
  }, [+msec]);
  console.log(JSON.stringify(r)); if (errs.length) console.log('errors', errs.slice(0, 3));
} finally { await browser.close(); server.close(); }
