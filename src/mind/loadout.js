import { S } from '../core/i18n.js';
import { createWeapon } from './weapon.js';
import { createOrdnance } from './ordnance.js';
import { createEffects } from './audio.js';

const specs = [
  { name:S('突击步枪','Assault rifle','突撃銃'), size:30, stock:150, delay:.096, reload:1.65, damage:37, spread:.009, kick:.016 },
  { name:S('半自动手枪','Pistol','拳銃'), size:15, stock:Infinity, delay:.17, reload:1.15, damage:49, spread:.013, kick:.032 },
  { name:S('泵动霰弹枪','Pump shotgun','ポンプ式散弾銃'), size:8, stock:40, delay:.79, reload:.55, damage:27, spread:.075, kick:.066 },
];
const phases = {
  build:S('集结','Build-up','集結'), rush:S('尸潮','Horde','大群'), rest:S('喘息','Rest','休息'),
};
const pad = n => String(n).padStart(2,'0');

export function equip(T,group,camera,world,combat,root) {
  const {state:s} = combat;
  const gun = createWeapon(T,camera), sound = createEffects();
  const grenades = createOrdnance(T,group,world,camera,combat,blast);
  const ui = {};
  for (const key of ['reserve','phase','wave','kills','timer','frag','flash','med','notice','marker','blind','reticle'])
    ui[key] = root.querySelector('.'+key);
  const hp = root.querySelector('.health strong'), bar = root.querySelector('.health i');
  const rounds = root.querySelector('.ammo strong'), label = root.querySelector('.ammo span');
  const mags = [], reserve = [];
  let index, target, cool, swap, reload, use, throwKind, heal, trigger, aim, recoil, hint, second, growl;
  function notify(message, duration=1.15) {
    ui.notice.textContent = message;
    hint = duration;
  }
  function hud() {
    hp.textContent = s.hp;
    bar.style.setProperty('--life',s.hp+'%');
    ui.phase.textContent = phases[s.phase];
    ui.wave.textContent = s.wave;
    ui.kills.textContent = s.kills;
    ui.frag.textContent = s.frag;
    ui.flash.textContent = s.flash;
    ui.med.textContent = s.med;
    rounds.textContent = mags[index];
    ui.reserve.textContent = reserve[index] === Infinity ? '∞' : reserve[index];
    label.textContent = reload ? S('换弹中','Reloading','装填中') : specs[index].name;
    s.weapon = index; s.ammo = mags[index];
  }
  function release() { trigger = aim = false; }
  function reset() {
    release();
    index = target = cool = swap = reload = use = heal = recoil = hint = growl = 0;
    throwKind = null;
    for (let i=0;i<specs.length;i++) { mags[i]=specs[i].size; reserve[i]=specs[i].stock; }
    s.frag = s.flash = 2; s.med = 1;
    second = -1;
    ui.notice.textContent = '';
    ui.timer.textContent = '00:00';
    ui.reticle.hidden = false;
    grenades.reset();
    gun.update(1,false,false,0,0);
    hud();
  }
  function select(id) {
    if (id===index || swap || use || heal) return;
    target = id;
    swap = .42;
    reload = 0;
    sound.click();
    hud();
  }
  function load() {
    if (reload || swap || use || heal || mags[index]===specs[index].size) return;
    if (!reserve[index]) {
      notify(S('备弹耗尽　按 2 切换手枪','Empty · 2 for pistol','弾切れ　2 で拳銃'));
      return;
    }
    reload = specs[index].reload;
    sound.click();
    hud();
  }
  function hitMark(kill) {
    ui.marker.style.color = kill ? '#ff784c' : '#fff';
    ui.marker.animate([{opacity:1},{opacity:0}],190);
    sound.thump(kill ? 1150 : 720,.055,.09,430);
  }
  function shoot() {
    if (swap || cool>0 || use || heal || s.result) return;
    if (reload && index===2 && mags[index]) reload = 0;
    if (reload) return;
    if (!mags[index]) { load(); cool=.3; return; }
    const spec=specs[index], before=s.kills, heads=s.headshots;
    let hit=false;
    const spread = aim ? spec.spread*(index===2 ? .75 : .14) : spec.spread;
    for (let i=0;i<(index===2 ? 9 : 1);i++) {
      if (combat.fire(camera,spec.damage,spread)!=='miss') hit=true;
    }
    if (hit) hitMark(s.kills>before);
    if (s.headshots>heads) notify(S('爆头','Headshot','ヘッドショット'),.62);
    gun.fire();
    sound.fire(index);
    recoil += spec.kick*(aim ? .68 : 1);
    cool = spec.delay;
    if (!--mags[index]) load();
    hud();
  }
  function blast(kind,distance,seen,kills) {
    sound.blast(kind==='frag',distance);
    if (kills) hitMark(true);
    if (seen && distance<18) {
      const strength = kind==='flash' ? .7 : .18;
      ui.blind.animate([{opacity:strength},{opacity:0}],kind==='flash' ? 730 : 180);
    }
    hud();
  }
  function item(kind) {
    if (swap || use || heal || !s[kind]) return;
    if (kind==='med') {
      if (s.hp===100) return;
      heal = 1.4;
      notify(S('急救中','Healing','治療中'),heal);
    } else {
      use = .62;
      throwKind = kind;
    }
    reload = 0;
    sound.click();
    hud();
  }
  function input(e) {
    if (e.type==='keydown' || e.type==='mousedown') sound.enable();
    if (e.type==='keydown' && !e.repeat) {
      switch (e.code) {
        case 'KeyR': load(); break;
        case 'Digit1': case 'Digit2': case 'Digit3': select(+e.code.at(-1)-1); break;
        case 'KeyG': item('frag'); break;
        case 'KeyF': item('flash'); break;
        case 'KeyH': item('med'); break;
      }
    }
    if (e.type==='wheel' && e.deltaY) select((index+3+Math.sign(e.deltaY))%3);
    if (e.type==='mousedown') {
      if (e.button===0) { trigger=true; shoot(); }
      if (e.button===2) aim=true;
    }
    if (e.type==='mouseup') {
      if (e.button===0) trigger=false;
      if (e.button===2) aim=false;
    }
  }
  function step(dt,moving,sprinting) {
    const life=s.hp, phase=s.phase;
    if (hint>0 && (hint-=dt)<=0) ui.notice.textContent='';
    cool-=dt;
    recoil*=Math.exp(-11*dt);
    if (swap) {
      swap=Math.max(0,swap-dt);
      if (swap<=.21 && index!==target) { index=target; hud(); }
    }
    if (use) {
      use=Math.max(0,use-dt);
      if (use<.34 && throwKind) {
        if (grenades.launch(throwKind)) s[throwKind]--;
        throwKind=null;
        hud();
      }
    }
    if (heal && (heal=Math.max(0,heal-dt))===0) {
      s.hp=Math.min(100,s.hp+55); s.med--; hud();
    }
    if (reload && (reload=Math.max(0,reload-dt))===0) {
      const n=Math.min(reserve[index],index===2 ? 1 : specs[index].size-mags[index]);
      mags[index]+=n; reserve[index]-=n;
      if (index===2 && reserve[index] && mags[index]<8 && !trigger) load();
      else sound.click();
      hud();
    }
    if (trigger && index===0) shoot();
    if (!mags[index] && reserve[index] && !swap && !reload && !use && !heal) load();
    const lower = swap ? Math.sin(Math.PI*swap/.42) : use ? Math.sin(Math.PI*use/.62) : heal ? Math.min(1,heal*6) : 0;
    gun.update(dt,moving,aim,reload ? 1-reload/specs[index].reload : 0,index,lower,sprinting && cool<=0);
    grenades.step(dt);
    combat.update(dt,camera);
    if (s.phase!==phase && s.phase==='rest') {
      for (let i=0;i<specs.length;i++) reserve[i]=specs[i].stock;
      s.frag=Math.min(2,s.frag+1); s.flash=Math.min(2,s.flash+1); s.med=1;
      notify(S('备弹与装备已补给','Ammunition and gear resupplied','弾薬・装備を補給'),2.4);
    }
    if (s.phase!==phase && s.phase==='rush') {
      notify(S('尸潮来袭','Incoming horde','大群接近'),2);
      sound.thump(165,.2,.8,60);
    }
    if ((growl-=dt)<=0 && s.nearest<9) {
      sound.burst(390,.16,.62);
      sound.thump(87,.06,.53,135);
      growl=1+s.nearest*.14;
    }
    if (s.hp<life) sound.thump(155,.23,.28);
    if (s.hp!==life || s.phase!==phase) hud();
    if (second!==Math.floor(s.elapsed)) {
      second=Math.floor(s.elapsed);
      ui.timer.textContent=pad(Math.floor(second/60))+':'+pad(second%60);
    }
  }
  return {reset,release,input,step,get aiming(){return aim && !reload && !swap && !use && !heal;},
    get firing(){return trigger;},get recoil(){return recoil;},
    dispose(){sound.dispose(); grenades.dispose();}};
}
