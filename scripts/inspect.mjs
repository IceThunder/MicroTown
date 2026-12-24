// =====================================================================
//  Field inspection tool (现场巡查): drives the first-person player along a route,
//  takes screenshots and records telemetry so an inspector agent can report problems.
//
//  Usage:
//    node scripts/inspect.mjs <route.json> <outDir> [--dist <builtDir>] [--small]
//  --dist serves a prebuilt snapshot (npx vite build --outDir <dir>) so ongoing edits
//  by other agents do not affect the inspection. Without it, the dev server is used.
//
//  route.json:
//  { "name": "transit-east", "time": 10, "query": "drive=left" (optional extra URL params, or env QUERY), "steps": [
//      { "tp": [480, 20], "yaw": 180 },         // teleport (x,z), face yaw in degrees (0 = north/-z, 90 = east)
//      { "fp": true },                          // first-person on/off (player mode is always on)
//      { "time": 21 },                          // set game hour
//      { "walk": "KeyW", "ms": 3000, "sprint": false },  // hold a key (KeyW/A/S/D, Space...)
//      { "turn": 90 },                          // add yaw (degrees)
//      { "drag": [200, -60] },                  // left-drag the mouse by (dx, dy) px: look around / pitch
//      { "wait": 1000 },                       // simulated time passes (fixed steps): traffic moves, signals cycle
//      { "shot": "station-entrance" },          // screenshot -> <outDir>/<nn>-<name>.png
//      { "press": "KeyE" }                      // tap a key (e.g. enter a door)
//  ]}
//  Output: <outDir>/report.json with per-step telemetry: position, moved distance for walks
//  (stuck flag when < 0.3 m), inside flags, draw calls, fps estimate, console errors.
// =====================================================================
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';

const args = process.argv.slice(2);
const routeFile = args[0], outDir = args[1];
if (!routeFile || !outDir) { console.error('usage: node scripts/inspect.mjs <route.json> <outDir> [--dist dir] [--small]'); process.exit(2); }
const distDir = args.includes('--dist') ? args[args.indexOf('--dist') + 1] : null;
const small = args.includes('--small');
const route = JSON.parse(fs.readFileSync(routeFile, 'utf8'));
fs.mkdirSync(outDir, { recursive: true });

// ---------- server: static snapshot or vite dev ----------
let server, port, closeServer;
if (distDir) {
  const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.json': 'application/json', '.svg': 'image/svg+xml' };
  server = http.createServer((req, res) => {
    const u = decodeURIComponent(req.url.split('?')[0]);
    let f = path.join(distDir, u === '/' ? 'index.html' : u);
    if (!f.startsWith(path.resolve(distDir))) { res.writeHead(403); return res.end(); }
    fs.readFile(f, (err, data) => {
      if (err) { res.writeHead(404); return res.end(); }
      res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' });
      res.end(data);
    });
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  port = server.address().port;
  closeServer = () => new Promise(r => server.close(r));
} else {
  const { createServer } = await import('vite');
  const vs = await createServer({ server: { port: 0, host: '127.0.0.1', hmr: false, watch: null }, logLevel: 'error' });
  await vs.listen();
  port = vs.httpServer.address().port;
  closeServer = () => vs.close();
}

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || '/usr/bin/chromium',
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'],
});
const report = { route: route.name, steps: [], errors: [] };
try {
  const page = await browser.newPage({ viewport: small ? { width: 800, height: 450 } : { width: 1280, height: 720 } });
  page.on('console', m => { if (m.type() === 'error') report.errors.push(m.text().slice(0, 300)); });
  page.on('pageerror', e => report.errors.push('[pageerror] ' + e.message));
  const extra = (route.query || process.env.QUERY) ? '&' + String(route.query || process.env.QUERY).replace(/^[?&]/, '') : '';   // e.g. "drive=left"
  await page.goto(`http://127.0.0.1:${port}/?shot&t=${route.time ?? 10}${extra}`, { timeout: 600000, waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__ready === true, null, { timeout: 600000 });
  await page.evaluate(() => {
    const C = window.__city; C.timeSpeed = 0;
    document.getElementById('ui-root').style.display = 'none';
    if (!C.player.enabled) C.player.setEnabled(true);
  });

  const state = () => page.evaluate(() => {
    const C = window.__city, P = C.player, r = C.renderer.info.render;
    return {
      pos: [+P.position.x.toFixed(2), +P.position.y.toFixed(2), +P.position.z.toFixed(2)],
      yaw: +((((-P.getYaw() * 180 / Math.PI) % 360) + 360) % 360).toFixed(1), // 0 north, 90 east fp: !!P.firstPerson, fly: P.mode === 'fly',
      insideRoom: !!C.interior?.isInside, insideOpen: !!C.openInterior?.isInside,
      calls: r.calls, tris: r.triangles, time: +C.time.toFixed(2),
      carsNear150: C.traffic?.countNear ? C.traffic.countNear(P.position.x, P.position.z, 150) : null,
    };
  });
  const fps = (ms) => page.evaluate((ms) => new Promise(res => {
    let n = 0; const t0 = performance.now();
    const f = () => { n++; if (performance.now() - t0 < ms) requestAnimationFrame(f); else res(+(n * 1000 / (performance.now() - t0)).toFixed(1)); };
    requestAnimationFrame(f);
  }), ms);

  let shotN = 0;
  for (const [i, s] of route.steps.entries()) {
    const rec = { i, step: s };
    try {
      if (s.tp) {
        await page.evaluate(([x, z, yawDeg]) => {
          const P = window.__city.player;
          P.teleport(x, z);
          // route yaw: 0 = north (-z), 90 = east (+x). The player's yaw turns the other way, so negate.
          if (yawDeg !== undefined) P.setYaw(-yawDeg * Math.PI / 180);
        }, [s.tp[0], s.tp[1], s.yaw]);
        await page.waitForTimeout(800);
      }
      if (s.fp !== undefined) {
        await page.evaluate((on) => { const P = window.__city.player; if (!!P.firstPerson !== on) P.toggleFirstPerson(); }, s.fp);
        await page.waitForTimeout(300);
      }
      if (s.time !== undefined) { await page.evaluate((h) => window.__city.setTime(h), s.time); await page.waitForTimeout(500); }
      if (s.turn !== undefined) await page.evaluate((d) => { const P = window.__city.player; P.setYaw(P.getYaw() - d * Math.PI / 180); }, s.turn); // +d = clockwise (towards east)
      if (s.drag) {
        await page.mouse.move(400, 225); await page.mouse.down();
        await page.mouse.move(400 + s.drag[0], 225 + s.drag[1], { steps: 8 }); await page.mouse.up();
      }
      if (s.walk) {
        const before = await state();
        if (s.sprint) await page.keyboard.down('Shift');
        await page.keyboard.down(s.walk);
        // fixed-step simulation: true walking distance regardless of the headless frame rate
        await page.evaluate((ms) => { const C = window.__city; if (C.debugStep) C.debugStep(1 / 30, Math.round(ms / 33.3)); }, s.ms ?? 2000);
        await page.waitForTimeout(200);
        await page.keyboard.up(s.walk);
        if (s.sprint) await page.keyboard.up('Shift');
        const after = await state();
        rec.moved = +Math.hypot(after.pos[0] - before.pos[0], after.pos[2] - before.pos[2]).toFixed(2);
        rec.stuck = rec.moved < 0.3;
      }
      if (s.press) { await page.keyboard.press(s.press); await page.waitForTimeout(1200); }
      if (s.wait) { await page.evaluate((ms) => window.__city.debugStep?.(1 / 30, Math.round(ms / 33.3)), s.wait); await page.waitForTimeout(200); }
      if (s.shot) {
        await page.waitForTimeout(600);
        const f = path.join(outDir, `${String(++shotN).padStart(2, '0')}-${s.shot.replace(/[^a-z0-9_-]+/gi, '_')}.png`);
        await page.screenshot({ path: f });
        rec.shot = f;
        rec.fps = await fps(1500);
      }
      rec.state = await state();
    } catch (e) { rec.error = e.message; }
    report.steps.push(rec);
    console.log(JSON.stringify({ i, ...(rec.shot ? { shot: rec.shot } : {}), ...(rec.moved !== undefined ? { moved: rec.moved, stuck: rec.stuck } : {}), state: rec.state, ...(rec.error ? { error: rec.error } : {}) }));
  }
} finally {
  fs.writeFileSync(path.join(outDir, 'report.json'), JSON.stringify(report, null, 1));
  await browser.close();
  await closeServer();
}
console.log(`errors: ${report.errors.length}`, report.errors.slice(0, 5));
