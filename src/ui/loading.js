// The loading screen and the preparation behind it. The city is built on the main thread, so the bar moves with a CSS transition
// (the browser keeps running it while a step blocks) and the text changes between the steps.
import { S } from '../core/i18n.js';

const NAMES = [      // first pipeline step of each stage -> text
  ['terrain', () => S('铺设地形和水面', 'Laying out land and water', '地形と水面を作成中')], ['roads', () => S('修建道路、桥梁和轨道', 'Building roads, bridges and rail', '道路・橋・鉄道を建設中')],
  ['buildings', () => S('建造楼房', 'Putting up buildings', '建物を建設中')], ['streetProps', () => S('布置街道', 'Furnishing the streets', '街並みを整備中')],
  ['traffic', () => S('车辆上路', 'Sending out the traffic', '車両を配置中')], ['hollow', () => S('布置店铺和各区细节', 'Fitting out shops and districts', '店舗と各地区を整備中')],
  ['hud', () => S('准备界面', 'Preparing the controls', '画面を準備中')],
];
// share of the time each step takes (ms measured in a headless run); anything else counts as OTHER
const COST = { terrain: 3300, parks: 760, roads: 390, bridges: 1500, railway: 1600, buildings: 1150, landmarks: 500, streetProps: 1740, traffic: 2000, hollow: 400, districts: 3300, assets: 400, splitTiles: 600 };
const OTHER = 40, WARM = 11000;

/** let the browser paint; the timer covers background tabs, where animation frames stop */
export const paint = () => new Promise((done) => { const t = setTimeout(done, 60); requestAnimationFrame(() => { clearTimeout(t); setTimeout(done, 0); }); });

export function createLoading(steps) {
  const root = document.getElementById('loading'), bar = root?.querySelector('.bar i'), text = root?.querySelector('.step'), pct = root?.querySelector('.pct');
  const total = steps.reduce((n, s) => n + (COST[s] || OTHER), 0) + WARM;
  let done = 0, last = performance.now(), speed = 1;      // speed: real ms per ms of COST on this machine
  root?.classList.add('running');
  const show = async (cost, label) => {
    const now = performance.now(), from = done / total, to = Math.min(1, (done + cost) / total);
    if (bar) { bar.style.transition = 'none'; bar.style.transform = `scaleX(${from})`; void bar.offsetWidth; bar.style.transition = `transform ${Math.max(80, cost * speed)}ms linear`; bar.style.transform = `scaleX(${to})`; }
    if (pct) pct.textContent = Math.round(from * 100) + '%';
    if (label && text) text.textContent = label;
    last = now; await paint();
  };
  const finish = (cost) => { if (cost > 300) speed = Math.max(0.02, speed * 0.4 + 0.6 * (performance.now() - last) / cost); done += cost; };
  return {
    /** before a pipeline step */
    async begin(name) { await show(COST[name] || OTHER, NAMES.find((n) => n[0] === name)?.[1]()); },
    end(name) { finish(COST[name] || OTHER); },
    /** part (0..1) of the preparation after the build */
    async warm(part, label) { await show(WARM * part, label); },
    warmed(part) { finish(WARM * part); },
    close() { if (!root) return; if (bar) bar.style.transform = 'scaleX(1)'; if (pct) pct.textContent = '100%'; root.style.opacity = 0; root.style.pointerEvents = 'none'; setTimeout(() => root.remove(), 700); },
  };
}

/**
 * Hand the graphics card everything it would otherwise ask for in the middle of the game: shaders, textures, the geometry of
 * the vehicle / tree pools, the night lights and a few street views. render() draws one frame of the city with the current camera.
 */
export async function warmUp(ctx, loading, { render, target }) {
  const { renderer, scene, camera, controls } = ctx, stats = { textures: 0, programs: 0, pools: 0, ms: 0 }, t0 = performance.now();
  const part = async (share, label, fn) => { await loading.warm(share, label); try { await fn(); } catch (e) { console.warn('[loading]', e); } loading.warmed(share); };
  await part(0.2, S('准备材质', 'Preparing materials', 'マテリアルを準備中'), async () => {
    const prev = renderer.getRenderTarget(); renderer.setRenderTarget(target());      // the shaders depend on where the picture goes
    const ready = renderer.compileAsync(scene, camera); renderer.setRenderTarget(prev);
    await Promise.race([ready, new Promise((r) => setTimeout(r, 15000))]);
  });
  await part(0.15, S('准备贴图', 'Preparing textures', 'テクスチャを準備中'), async () => {
    const all = new Set(); scene.traverse((o) => { for (const m of [].concat(o.material || [])) for (const k in m) if (m[k]?.isTexture && !m[k].isRenderTargetTexture && !m[k].isVideoTexture && m[k].image) all.add(m[k]); });
    let t = performance.now(); for (const x of all) { renderer.initTexture(x); stats.textures++; if (performance.now() - t > 100) { await paint(); t = performance.now(); } }
  });
  const time = ctx.time, pos = camera.position.clone(), aim = controls.target.clone(), look = () => { camera.lookAt(controls.target); camera.updateMatrixWorld(); ctx.lod.aim(); ctx.lod.update(); render(); };
  await part(0.35, S('点亮城市', 'Lighting up the city', '街に明かりを灯しています'), async () => {
    // pools without an instance on screen have not reached the card yet: draw one of each
    const pools = []; scene.traverse((o) => { if (o.isInstancedMesh && (o.count === 0 || !o.visible) && !o.boundingSphere) { pools.push([o, o.count, o.visible]); o.count = Math.max(1, o.count); o.visible = true; } });
    stats.pools = pools.length; try { look(); } finally { for (const [o, n, v] of pools) { o.count = n; o.visible = v; } }
  });
  await part(0.3, S('走一遍街道', 'Walking the streets', '通りを確認しています'), async () => {
    const near = [...ctx.plan.intersections].filter((n) => !n.inWater).sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z)), at = near[0];
    if (!at) return;
    for (const [night, dx, dz] of [[false, 1, 0.4], [true, -0.4, 1]]) {
      if (night !== (ctx.nightFactor > 0.5)) ctx.setTime(night ? 21 : 12);
      camera.position.set(at.x, 3, at.z); controls.target.set(at.x + dx * 40, 2, at.z + dz * 40); look(); await paint();
    }
    camera.position.copy(pos); controls.target.copy(aim); look();      // overview at night
  });
  camera.position.copy(pos); controls.target.copy(aim); ctx.setTime(time); camera.lookAt(aim); camera.updateMatrixWorld(); ctx.lod.aim(); ctx.lod.update();
  await part(0, null, () => { const gl = renderer.getContext(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)); });      // wait until the card has really finished
  stats.programs = renderer.info.programs.length; stats.ms = Math.round(performance.now() - t0);
  console.info('[loading] prepared', JSON.stringify(stats));
}
