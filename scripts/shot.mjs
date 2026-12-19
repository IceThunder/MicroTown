// Headless screenshot + error check.
// Usage: node scripts/shot.mjs [outDir] [preset...]
//   presets: overview, cbd, river, lake, street, night, station, industrial, or "x,y,z,tx,tz[@hour]"
// Env SMALL=1 renders 800x450 (faster). Env NOUI=1 hides the HTML UI overlay. Env QUERY='roads=v2' adds URL parameters.
// Prints console errors and the module build report. Exit code 1 on page errors.
import { createServer } from 'vite';
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';

const PRESETS = {
  overview:   '1500,1600,2300,0,0',
  cbd:        '320,260,420,0,-60',
  river:      '-300,180,-80,-640,160',
  lake:       '980,260,-420,720,-720',
  street:     '-940,18,-1040,-1000,-1000',
  station:    '60,160,-330,60,-40',
  industrial: '1500,300,1500,1200,1000',
  night:      '900,700,1300,0,0@21',
  nightCbd:   '320,260,420,0,-60@21',
  nightStreet:'-940,18,-1040,-1000,-1000@21',
  shopStreet: '-6,22,226,110,300',
  nightShop:  '-6,22,226,110,300@20.5',
  far:        '3200,2600,3600,0,0',
};
// Env QUERY adds URL parameters, e.g. QUERY='roads=v2&drive=left'
const EXTRA = process.env.QUERY ? '&' + process.env.QUERY.replace(/^[?&]/, '') : '';
const outDir = process.argv[2] || 'shots';
const wanted = process.argv.slice(3).length ? process.argv.slice(3) : ['overview', 'cbd', 'river'];
fs.mkdirSync(outDir, { recursive: true });

const server = await createServer({ server: { port: 0, host: '127.0.0.1', hmr: false, watch: null }, logLevel: 'error' });
await server.listen();
const port = server.httpServer.address().port;
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || '/usr/bin/chromium',
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'],
});
let failed = false;
try {
  for (const w of wanted) {
    const spec = PRESETS[w] || w;
    const [cam, hour] = spec.split('@');
    const page = await browser.newPage({ viewport: process.env.SMALL ? { width: 800, height: 450 } : { width: 1280, height: 720 } });
    const errors = [];
    page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errors.push(`[${m.type()}] ${m.text()}`); });
    page.on('pageerror', e => { errors.push('[pageerror] ' + e.message); failed = true; });
    const url = `http://127.0.0.1:${port}/?shot&cam=${cam}&t=${hour ?? 10}${EXTRA}`;
    const t0 = Date.now();
    await page.goto(url, { timeout: 600000, waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.__ready === true, null, { timeout: 600000 });
    await page.evaluate((noui) => {
      window.__city.timeSpeed = 0;
      if (noui) document.getElementById('ui-root').style.display = 'none';
    }, !!process.env.NOUI);
    await page.waitForTimeout(2500);
    const report = await page.evaluate(() => window.__buildReport);
    const info = await page.evaluate(() => {
      const r = window.__city.renderer.info;
      return { calls: r.render.calls, triangles: r.render.triangles, geometries: r.memory.geometries, textures: r.memory.textures };
    });
    const file = path.join(outDir, `${w.replace(/[^a-z0-9]+/gi, '_')}.png`);
    await page.screenshot({ path: file });
    console.log(`\n== ${w} -> ${file}  (${((Date.now() - t0) / 1000).toFixed(1)}s)`);
    console.log('render:', JSON.stringify(info));
    console.log('build:', report.map(([n, s, ms]) => `${n}:${s}(${ms}ms)`).join(' '));
    if (report.some(r => r[1] !== 'ok')) failed = true;
    if (errors.length) console.log('console:\n  ' + errors.slice(0, 30).join('\n  '));
    await page.close();
  }
} finally {
  await browser.close();
  await server.close();
}
process.exit(failed ? 1 : 0);
