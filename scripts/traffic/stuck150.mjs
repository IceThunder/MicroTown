// usage: node stuck.mjs <dist> <startHour> <gameHours>
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
import { chromium } from 'playwright-core';
const [distDir, start = '8', hours = '2'] = process.argv.slice(2);
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const server = http.createServer((req, res) => { const u = decodeURIComponent(req.url.split('?')[0]); const f = path.join(distDir, u === '/' ? 'index.html' : u);
  fs.readFile(f, (e, d) => { if (e) { res.writeHead(404); return res.end(); } res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' }); res.end(d); }); });
await new Promise(r => server.listen(0, '127.0.0.1', r));
const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'] });
try {
  const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
  await page.goto(`http://127.0.0.1:${server.address().port}/?shot&cam=0,900,300,0,0&t=${start}${process.env.EXTRA || ""}`, { timeout: 900000, waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__ready === true, null, { timeout: 900000 });
  const r = await page.evaluate(async ([hours]) => {
    const C = window.__city; C.timeSpeed = 0; const sp = 0.02;
    for (let c = 0; c < Math.round(hours / sp); c++) { C.setTime(C.time + sp); C.debugStep(1 / 30, 30); if (c % 8 === 0) await new Promise(r => setTimeout(r, 0)); }
    const D = C.traffic._debug, l = D.stuckList(150);
    const plan = C.plan, by = {};
    for (const s of l) { const rr = plan.roads[s.road]; const k = `why${s.why} turn${s.turn} ${rr.kind}/${rr.type}`; by[k] = (by[k] || 0) + 1; }
    const bk = {}; for (const s of l) { const o = D.get(s.i, {}); const rr = plan.roads[s.road]; const node = s.turn ? o.sn : (o.cd > 0 ? rr.to : rr.from); const ik = plan.intersections[node].kind || "grid"; const head = (s.why & 8) ? "follower" : "head"; const k = head + ":" + (s.turn ? "turn" : "appr") + ":" + ik; bk[k] = (bk[k] || 0) + 1; }
    const info = (id) => { const r = plan.roads[id]; const nd = (n) => { const ix = plan.intersections[n]; return `${n}:${ix.kind}(${ix.x|0},${ix.z|0}) ` + ix.roads.map(q => { const o = plan.roads[q]; return q + "[" + o.kind[0] + (o.oneway ? (o.from === n ? ">" : "<") : "=") + o.type[0] + "]"; }).join(" "); }; return `road ${id} ${r.kind}/${r.type} len${r.length|0} F${r.lanesF}B${r.lanesB} y${r.ya?.toFixed(1)}-${r.yb?.toFixed(1)} A=${nd(r.from)} B=${nd(r.to)}`; }; return { n: l.length, by, sample: l.slice(0, 12).map(s => ({ ...s, info: info(s.road) })), roadLoad: D.roadLoad(), flow: C.traffic.stats().cum, bk, statics: l.filter(s => s.why === 0 && s.turn).slice(0, 10).map(s => { const o = D.get(s.i, {}); const sl = C._colliders.vehAt(o.x, o.z); const near = []; for (let dx = -3; dx <= 3; dx += 1.5) for (let dz = -3; dz <= 3; dz += 1.5) { const a = C._colliders.vehAt(o.x + dx, o.z + dz); if (a) for (const b of a) if (!near.includes(b)) near.push(b); } return `${s.i} r${s.road} (${o.x.toFixed(1)},${o.z.toFixed(1)}) h(${o.hx.toFixed(2)},${o.hz.toFixed(2)}) L${o.L} W${o.W} statics:` + near.slice(0, 4).map(b => `[${b.minX.toFixed(1)},${b.maxX.toFixed(1)},${b.minZ.toFixed(1)},${b.maxZ.toFixed(1)} ${b.role || ""} ${b.id || ""}]`).join(" "); }), chains: l.slice(0, 40).map(s => { const out = []; let i = s.i; const seen = new Set(); for (let k = 0; k < 14 && i >= 0 && !seen.has(i); k++) { seen.add(i); const o = D.get(i, {}); out.push(`${i}[r${o.road}${o.turn ? "T" : ""}${o.cd < 0 ? "-" : "+"}L${o.cl} s${o.s.toFixed(0)}/${o.len.toFixed(0)} v${o.v.toFixed(1)} w${o.why} lv${(D.q(i, {}), "")}]`); const nx = o.bj >= 0 ? o.bj : o.gb >= 0 ? o.gb : o.hit; i = nx; } return out.join(" > "); }).filter((c, ix, a) => c.split(">").length > 3).slice(0, 8), pairs: l.filter(s => { const o = D.get(s.i, {}); const rr = plan.roads[s.road]; const node = s.turn ? o.sn : (o.cd > 0 ? rr.to : rr.from); return plan.intersections[node].kind === "shape" && (s.boxJ >= 0 || o.gb >= 0 || o.hit >= 0); }).map(s => ({ ...s, boxJ: s.boxJ >= 0 ? s.boxJ : (D.get(s.i, {}).gb >= 0 ? D.get(s.i, {}).gb : D.get(s.i, {}).hit) })).slice(0, 8).map(s => { const a = D.get(s.i, {}), b = D.get(s.boxJ, {}); const f = (o) => `${o.road}->${o.nr} L${o.cl}->${o.nl} dir${o.cd} turn${o.turn} s${o.s.toFixed(1)}/${o.len.toFixed(0)} v${o.v.toFixed(1)} why${o.why} wait${o.wait.toFixed(0)} bj${o.bj} gb${o.gb} hit${o.hit} h(${o.hx.toFixed(2)},${o.hz.toFixed(2)}) k${o.kind}`; return `${s.i}: ${f(a)}  ||  ${s.boxJ}: ${f(b)}`; }) };
  }, [+hours]);
  console.log(JSON.stringify(r, null, 1));
} finally { await browser.close(); server.close(); }
