import { S } from '../core/i18n.js';
import { addQuickButton, isTyping, modalOpen } from '../ui/modal.js';
import { createSkirmish } from './skirmish.js';
import './mind.css';

const toggleKey = 'P';

// Each thought adds its own temporary objects to the existing city.
const dimensions = [{
  title: S('尸潮围城', 'City of the Dead', '屍の包囲網'),
  brief: S('守住脚下半径 40 米的区域，在无尽的尸潮中活下去。', 'Survive endless waves of zombies within 40 m of your starting point.', '今いる場所から半径40mの範囲で、押し寄せるゾンビの群れを生き延びよう。'),
  create: createSkirmish,
}];

export function createMind(ctx) {
  const root = document.createElement('div');
  root.id = 'mind';
  const killLabel = S('击杀','Kills','撃破');
  const controls = [
    ['W A S D', S('移动','Move','移動')], ['Shift', S('疾跑','Sprint','ダッシュ')],
    [S('左键','LMB','左クリック'), S('射击','Fire','射撃')], [S('右键','RMB','右クリック'), S('瞄准','Aim','照準')],
    ['R', S('换弹','Reload','リロード')], ['123 / ' + S('滚轮','Wheel','ホイール'), S('切枪','Switch weapon','武器切替')],
    ['G', S('破片手雷','Frag grenade','破片手榴弾')], ['F', S('闪光弹','Flashbang','閃光弾')],
    ['H', S('急救','Heal','応急処置')], ['Esc', S('暂停','Pause','一時停止')],
  ];
  root.innerHTML = `
    <div class="veil"><section>
      <small>01　/　${S('脑内次元', 'Mindscape', '脳内次元')}　　${S('无限生存','Endless survival','無限サバイバル')}</small>
      <h1></h1><p></p>
      <div class="guide">${controls.map(([key, action]) => `<div><kbd>${key}</kbd>${action}</div>`).join('')}</div>
      <button class="start"></button>
      <button class="leave">${S('回到微町', 'Return to town', '街へ戻る')}　 ${toggleKey}</button>
    </section></div>
    <div class="visor">
      <div class="mission">${S('波次','Wave','ウェーブ')} <strong class="wave"></strong><b class="phase"></b></div>
      <div class="timer"></div>
      <div class="score">${killLabel} <strong class="kills"></strong></div>
      <div class="reticle"></div><div class="marker">×</div><div class="bearing"></div>
      <div class="notice"></div>
      <div class="health"><strong></strong><i></i></div>
      <div class="gear">
        <div><kbd>G</kbd>${S('破片','Frag','破片')} <b class="frag"></b></div>
        <div><kbd>F</kbd>${S('闪光','Flash','閃光')} <b class="flash"></b></div>
        <div><kbd>H</kbd>${S('急救','Heal','救急')} <b class="med"></b></div>
      </div>
      <div class="ammo"><strong></strong> / <b class="reserve"></b><br><span></span></div>
      <div class="blind"></div>
    </div>`;
  const get = sel => root.querySelector(sel);
  const start = get('.start');
  let session, mode, dimension, locked = false;
  function panel(next) {
    mode = root.dataset.mode = next;
    const playing = next === 'play';
    get('.veil').hidden = playing;
    get('.visor').hidden = !playing;
    if (playing) return;
    session.release();
    if (document.pointerLockElement === root) document.exitPointerLock();
    const over = next === 'lose';
    get('h1').textContent = over ? S('生存结束','Survival ended','生存終了') :
      next === 'pause' ? S('战斗暂停','Paused','一時停止') : dimension.title;
    const { kills, headshots, elapsed } = session.state;
    const seconds = Math.floor(elapsed || 0);
    const clock = String(Math.floor(seconds / 60)).padStart(2,'0') + ':' + String(seconds % 60).padStart(2,'0');
    get('p').textContent = over ? S('存活','Survived','生存時間') + ' ' + clock + '　 /　' +
      killLabel + ' ' + kills + '　 /　' + S('爆头','Headshots','ヘッドショット') + ' ' + headshots : dimension.brief;
    start.textContent = (over ? S('再来一局','Try again','再挑戦') : next === 'pause' ?
      S('继续战斗','Resume','再開') : S('开始生存','Start survival','開始')) + '　 ↵';
  }
  function enter(d) {
    if (!window.__ready || session || modalOpen()) return;
    dimension = d;
    if (!ctx.interior?.isInside && !ctx.driving?.isDriving && !ctx.busRide?.isRiding &&
        !ctx.transitRide?.isRiding && !(ctx.player.enabled && ctx.player.mode === 'fly')) {
      session = d.create(ctx, root);
    }
    if (!session) {
      const tip = document.createElement('div');
      tip.className = 'mind-tip';
      tip.textContent = S('请在街道或广场上步行时进入', 'Stand on a street or plaza to enter', '通りや広場で歩行中に展開してください');
      document.body.append(tip);
      setTimeout(() => tip.remove(), 2600);
      return;
    }
    if (document.pointerLockElement) document.exitPointerLock();
    window.dispatchEvent(new Event('blur'));
    document.activeElement?.blur();
    document.body.classList.add('in-mind');
    document.body.append(root);
    panel('intro');
  }
  function leave() {
    if (!session) return;
    if (document.pointerLockElement === root) document.exitPointerLock();
    locked = false;
    session.dispose();
    session = mode = null;
    root.remove();
    document.body.classList.remove('in-mind');
  }
  function play() {
    if (!session || mode === 'play') return;
    if (mode !== 'pause') session.reset();
    panel('play');
    start.blur();
    // Drag / arrow look remains available where pointer lock is denied.
    try { root.requestPointerLock?.()?.catch?.(() => {}); } catch {}
  }
  start.onclick = play;
  get('.leave').onclick = leave;
  document.addEventListener('pointerlockchange', () => {
    const wasLocked = locked;
    locked = document.pointerLockElement === root;
    if ((locked && mode !== 'play') || (session && !locked && document.pointerLockElement)) document.exitPointerLock();
    if (wasLocked && !locked && mode === 'play') panel('pause');
  });
  window.addEventListener('blur', () => { if (mode === 'play') panel('pause'); });
  function input(e) {
    if (!session) {
      if (e.type === 'keydown' && e.code === 'Key' + toggleKey && !e.repeat && !isTyping(e) &&
          !e.ctrlKey && !e.metaKey && !e.altKey && !modalOpen()) {
        e.stopImmediatePropagation();
        enter(dimensions[0]);
      }
      return;
    }
    if (mode !== 'play' && !e.type.startsWith('key') && e.type !== 'mousemove') return;
    e.stopImmediatePropagation();
    if (e.type !== 'mousemove') e.preventDefault();
    if (e.type === 'keydown' && !e.repeat) {
      if (e.code === 'Key' + toggleKey) return leave();
      if (e.code === 'Escape') {
        if (mode === 'play') panel('pause');
        else if (mode !== 'pause') leave();
        return;
      }
      if (e.code === 'Enter') return play();
    }
    if (mode === 'play') session.input(e, locked);
  }
  for (const type of ['keydown','keyup','mousemove','mousedown','mouseup','contextmenu','wheel']) {
    window.addEventListener(type, input, { capture: true, passive: false });
  }
  return {
    install() {
      addQuickButton(S('脑内次元','Mindscape','脳内次元'), toggleKey, dimensions[0].title, () => enter(dimensions[0]));
    },
    get active() { return !!session; },
    get state() { return session?.state; },
    step(dt) {
      session.step(dt, mode === 'play');
      if (mode === 'play' && session.state.result) panel(session.state.result);
    },
    render() { session.render(ctx.renderer); },
  };
}
