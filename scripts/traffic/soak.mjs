// usage: node soak.mjs <startHour> <gameHours> <cam> <label> [speed=0.02] [dist=dir]
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';
const [start = '6', hours = '6', cam = '0,900,300,0,0', label = 'soak', speed = '0.02', distDir] = process.argv.slice(2);
const out = path.resolve('.scratch/t44/out'); fs.mkdirSync(out, { recursive: true });
let server, port, close;
if (distDir) {
  const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.json': 'application/json' };
  server = http.createServer((req, res) => { const u = decodeURIComponent(req.url.split('?')[0]); const f = path.join(distDir, u === '/' ? 'index.html' : u);
    fs.readFile(f, (e, d) => { if (e) { res.writeHead(404); return res.end(); } res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' }); res.end(d); }); });
  await new Promise(r => server.listen(0, '127.0.0.1', r)); port = server.address().port; close = () => new Promise(r => server.close(r));
} else {
  const { createServer } = await import('vite');
  const vs = await createServer({ server: { port: 0, host: '127.0.0.1', hmr: false, watch: null }, logLevel: 'error' });
  await vs.listen(); port = vs.httpServer.address().port; close = () => vs.close();
}
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || '/usr/bin/chromium', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'] });
const errors = [];
try {
  const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)); });
  page.on('pageerror', e => errors.push('[pageerror] ' + e.message));
  const t0 = Date.now();
  await page.goto(`http://127.0.0.1:${port}/?shot&cam=${cam}&t=${start}${process.env.EXTRA || ""}`, { timeout: 900000, waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__ready === true, null, { timeout: 900000 });
  console.log('loaded in', ((Date.now() - t0) / 1000).toFixed(0), 's');
  await page.evaluate((sp) => { const C = window.__city; C.timeSpeed = 0; document.getElementById('ui-root').style.display = 'none'; window.__sp = +sp; }, speed);
  const rows = [];
  const total = +hours, stepH = 0.5;
  let prev = null;
  const sample = async () => page.evaluate(() => { const C = window.__city, s = C.traffic.stats(); delete s.perHour; if (window.__rl === undefined) window.__rl = 0; s.dp = s.depPurp.join(','); s.lots = s.lots.filter(l => l.queue > 0 || l.occ > 0.8 * l.cap).length; s.t = +C.time.toFixed(2); s.ms = +C.traffic.updateMs().toFixed(2); return s; });
  const s0 = await sample(); console.log(JSON.stringify(s0));
  prev = s0;
  const hdr = 'hour  onRoad drive  parked queued stuck60 abs  out  scrpt | gIn gOut dep arr | gaveUp removed full | busyLots | updMs wall(s)';
  console.log(hdr);
  for (let k = 0; k < total / stepH; k++) {
    const w0 = Date.now();
    // advance stepH game hours in 1 s chunks (30 fixed steps), moving ctx.time ourselves
    await page.evaluate(async ([sp, hrs]) => {
      const C = window.__city; const chunks = Math.round(hrs / (sp * 1)); // chunk = 1 s
      for (let c = 0; c < chunks; c++) { C.setTime(C.time + sp * 1); C.debugStep(1 / 30, 30); if (c % 8 === 0) await new Promise(r => setTimeout(r, 0)); }
    }, [window_sp(speed), stepH]);
    const s = await sample();
    const d = (a) => s.cum[a] - prev.cum[a];
    rows.push({ ...s, wall: (Date.now() - w0) / 1000 });
    console.log(`D ${['dStartDep','dStartMat','dStartGate','dEndPark','dEndAbs','dEndGate'].map(k=>k+'='+(s.cum[k]-prev.cum[k])).join(' ')}`);
    console.log(`${String(s.t).padStart(5)} ${String(s.onRoad).padStart(6)} ${String(s.drivingCars).padStart(5)} ${String(s.parked).padStart(7)} ${String(s.queued).padStart(6)} ${String(s.stuckOver60s).padStart(7)} ${String(s.abstract).padStart(4)} ${String(s.outside).padStart(4)} ${String(s.scripted).padStart(5)} | ${String(d('gIn')).padStart(3)} ${String(d('gOut')).padStart(4)} ${String(d('dep')).padStart(3)} ${String(d('arr')).padStart(3)} | ${s.cum.gaveUp} ${s.cum.removedStuck} ${s.cum.fullArrivals} | ${s.lots} | ${s.ms} dp=${s.dp} ${((Date.now() - w0) / 1000).toFixed(0)}`);
    prev = s;
  }
  fs.writeFileSync(path.join(out, label + '.json'), JSON.stringify(rows, null, 1));
  console.log('remLog', JSON.stringify(await page.evaluate(() => window.__city.traffic.stats().remLog)));
  console.log('USAGE', JSON.stringify(await page.evaluate(() => {
    const C = window.__city, D = C.traffic._debug, plan = C.plan;
    const b4 = {}, blv = {}, ramp = { n: 0, unused: 0, unusedIds: [] };
    for (const r of plan.roads) {
      for (const di of [0, 1]) {
        const q = r.id * 2 + di, n = D.rNL[q];
        for (let k = 0; k < n; k++) {
          const c = D.laneEnter[D.rKey[q] + k];
          if (r.lanesF === 4 && r.kind !== 'ramp') b4['lane' + k] = (b4['lane' + k] || 0) + c;
          if (r.kind === 'boulevard') blv['lane' + k] = (blv['lane' + k] || 0) + c;
        }
      }
      if (r.kind === 'ramp') { ramp.n++; const c = D.laneEnter[D.rKey[r.id * 2]] + (D.rNL[r.id * 2 + 1] ? D.laneEnter[D.rKey[r.id * 2 + 1]] : 0); if (!c) { ramp.unused++; if (ramp.unusedIds.length < 30) ramp.unusedIds.push(r.id); } }
    }
    const st = C.traffic.stats();
    return { b4, boulevard: blv, ramp, wrongWay: st.cum.wrongWay, noExit: st.cum.noExit, laneChanges: st.laneChanges, removed: st.cum.removedStuck };
  })));
  console.log('CHAINS', JSON.stringify(await page.evaluate(`(async () => { const C = window.__city, D = C.traffic._debug, plan = C.plan; ${fs.readFileSync(new URL('./chain.js', import.meta.url), 'utf8')} })()`), null, 1));
  console.log('errors', errors.length, errors.slice(0, 5));
} finally { await browser.close(); await close(); }
function window_sp(s) { return +s; }
