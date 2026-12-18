// Tiny i18n: t(key, params) for UI strings, N()/nameOf() for plan objects.
// zh-CN is the default; zh-en shows "中文 English". Japanese kana live ONLY in this file's ja entries
// and in the ja names of plan objects.
import { getRegion } from './region.js';

const IDX = { 'zh-CN': 0, en: 1, ja: 2 };

/** Names object {zh,en,ja}. */
export const N = (zh, en, ja) => ({ zh, en, ja: ja ?? zh });
/** Pick a string of a names object for a language (default: active). zh-en -> "中文 English". */
export function pick(names, lang = getRegion().lang) {
  if (!names) return '';
  if (typeof names === 'string') return names;
  if (lang === 'en') return names.en || names.zh;
  if (lang === 'ja') return names.ja || names.zh;
  if (lang === 'zh-en') return names.en && names.en !== names.zh ? `${names.zh} ${names.en}` : names.zh;
  return names.zh;
}
/** [primary, secondary] pair for signs: secondary is the English companion (empty when redundant). */
export function pair(names, lang = getRegion().lang) {
  if (!names) return ['', ''];
  if (typeof names === 'string') return [names, ''];
  if (lang === 'en') return [names.en || names.zh, ''];
  if (lang === 'ja') return [names.ja || names.zh, names.en || ''];
  return [names.zh, names.en || ''];
}
/** Current-language name of a plan object (landmark, station, line, compound...). */
export function nameOf(o) { return !o ? '' : o.names ? pick(o.names) : (o.name || ''); }
/** Set names + name on a plan object. */
export function setNames(o, names) { o.names = names; o.name = pick(names); return o; }

// key: [zh, en, ja]
const T = {
  // --- generic / HUD
  'layers': ['图层', 'Layers', 'レイヤー'],
  'landmarks': ['地标', 'Landmarks', 'ランドマーク'],
  'showAll': ['显示小型设施(便利店、停车场、警务亭…)', 'Show all (shops, parking, police boxes…)', '小規模施設も表示 (コンビニ・駐車場・交番…)'],
  'noMatch': ['无匹配结果', 'No match', '該当なし'],
  'minimap': ['微城地图', 'Minimap', '微町マップ'],
  'bloom': ['泛光 发光效果', 'Bloom', 'ブルーム 発光'],
  'language': ['语言', 'Language', '言語'],
  // --- doors / interiors
  'enter': ['进入', 'Enter', '入る'],
  'exitHint': ['E / Esc  退出', 'E / Esc  Exit', 'E / Esc  出る'],
  'walkHint': ['WASD 移动 · 拖动 视角 · Tab 全景 · Esc 退出', 'WASD move · drag look · Tab overview · Esc exit', 'WASD 移動 · ドラッグ 視点 · Tab 全景 · Esc 出る'],
  'closePanel': ['E / Esc  关闭', 'E / Esc  Close', 'E / Esc  閉じる'],
  // --- interactables
  'i.tv': ['看电视', 'Watch TV', 'テレビ'], 'i.fridge': ['冰箱', 'Fridge', '冷蔵庫'], 'i.note': ['阅读便条', 'Read note', 'メモを読む'],
  'i.bed': ['睡觉', 'Sleep', '寝る'], 'i.desk': ['书桌', 'Desk', '机'], 'i.bath': ['浴室', 'Bath', '風呂'],
  'i.window': ['窗', 'Window', '窓'], 'i.door': ['门', 'Door', 'ドア'], 'i.custom': ['互动', 'Interact', '調べる'],
  'tv.news': ['“……接下来是城市新闻。”', '"…and now, the city news."', '「……次は、街のニュースです。」'],
  'tv.off': ['(电视关闭)', '(TV off)', '(テレビを消した)'],
  'fridge.items': [['牛奶 x1', '鸡蛋 x4', '啤酒 x2'], ['Milk x1', 'Eggs x4', 'Beer x2'], ['牛乳 x1', '卵 x4', 'ビール x2']],
  'note.late': ['“今晚会晚归,饭在冰箱里。”', '"Home late tonight. Dinner is in the fridge."', '「今晩は遅くなる。ご飯は冷蔵庫に。」'],
  'note.homework': ['“作业明天之前要交。”', '"Homework due tomorrow."', '「宿題は明日までに。」'],
  'note.rent': ['“房租,这个月也请宽限。”', '"Please give me more time with the rent this month."', '「家賃、今月も待ってください。」'],
  'note.hint': ['(便条背面有一行小字:“天台的钥匙,找管理员”)', '(Small print on the back: "Ask the manager for the roof key")', '(メモの裏に小さな字:屋上の鍵は管理人さんに)'],
  'bed.notSleepy': ['(还不困。再按 E 小憩两小时)', '(Not sleepy yet. Press E again to nap for two hours)', '(まだ眠くない。もう一度Eで少し休む)'],
  'bed.night': [['睡得很沉……', '早晨了。'], ['Slept soundly…', 'Morning.'], ['ぐっすり眠った…', '朝だ。']],
  'bed.day': [['休息得很好'], ['Well rested'], ['よく休めた']],
  'bath.done': ['已经洗过了', 'Already bathed', 'もう入った'],
  'bath.ok': ['(热水真舒服)', '(Ahh, a nice hot bath)', '(ふぅ、いいお湯だった)'],
  'win.night': ['(窗外是城市的灯火)', '(City lights spread outside the window)', '(窓の外には街の灯りが広がっている)'],
  'win.day': ['(窗外是河流与树木)', '(Outside: the river and trees)', '(窓の外には川と木々が見える)'],
  // --- stations
  'st.buyTicket': ['购买车票', 'Buy ticket', '切符を買う'],
  'st.board': ['乘车', 'Board', '乗車'],
  'st.alight': ['下车', 'Get off', '降車'],
  'st.boardMode': ['乘坐{mode}', 'Take the {mode}', '{mode}に乗る'],
  'st.gate': ['站台', 'Platform', 'ホーム'],
  'st.platformsUp': ['站台 ↑', 'Platforms ↑', 'ホームへ ↑'],
  'st.platformSign': ['站台 ↑', 'Platform ↑', 'のりば ↑'],
  'st.platformDown': ['站台 ↓ 地下', 'Platform ↓ Underground', 'のりば ↓ 地下'],
  'st.metroDown': ['地铁 站台 ↓', 'Metro Platform ↓', '地下鉄 のりば ↓'],
  'st.exit': ['出口 · 检票 ↑', 'Exit / Gates ↑', '出口・改札 ↑'],
  'st.terminus': ['终点站', 'Terminus', '終点'],
  'st.station': ['车站', 'Station', '駅'],
  'st.metro': ['地铁', 'Metro', '地下鉄'],
  'st.lrt': ['轻轨', 'LRT', 'LRT'],
  'st.next': ['下一趟 ▶ {to}  即将进站', 'Next ▶ {to}  arriving', '次の電車 ▶ {to}  まもなく'],
  'st.platformLine': ['{mode} {name} 站台', '{mode} {name} Platform', '{mode} {name} のりば'],
  'st.stand': ['请站在黄线以内', 'Stand behind the yellow line', '黄色い線の内側へ'],
  'st.ticketBought': ['已购买车票 (¥1.8)\n(游戏内,无真实金钱)', 'Ticket bought (¥1.8)\n(in-game, no real money)', '切符を買った (¥180)\n(ゲーム内・実際の金銭なし)'],
  'st.noTicket': ['\n(忘了买票…)', '\n(Forgot to buy a ticket…)', '\n(切符を買い忘れた…)'],
  'st.departing': ['列车即将发车  {line}', 'Departing shortly  {line}', 'まもなく発車します  {line}'],
  'st.nextStop': ['下一站 {name}', 'Next stop: {name}', '次は {name} です'],
  'st.arrived': ['已到达 {name}', 'Arrived at {name}', '{name} に着きました'],
  'st.canBoard': ['可以乘车', 'Now boarding', 'ご乗車できます'],
  'st.soon': ['列车即将进站', 'Train arriving soon', 'まもなく電車が参ります'],
  'st.platformBoth': ['站台', 'PLATFORM', 'ホーム'],
  // --- signs
  'sg.busStop': ['公交站', 'BUS', 'のりば'],
  'sg.konbini': ['便利店', '24h', 'コンビニ'],
  'sg.parking': ['停车场', 'Parking', '駐車場'],
  'sg.exitsOnly': ['', '', ''],
  // --- underground toggle / quality
  'ug.on': ['地下 显示', 'Underground: on', '地下 表示'],
  'ug.off': ['地下 隐藏', 'Underground: off', '地下 非表示'],
};

/** UI string. Arrays are returned for list entries. zh-en joins "中文 English" (strings only). */
export function t(key, params) {
  const e = T[key];
  if (!e) return key;
  const lang = getRegion().lang;
  let s;
  if (lang === 'zh-en') {
    s = typeof e[0] === 'string' && e[1] && e[1] !== e[0] ? `${e[0]} ${e[1]}` : e[0];
  } else s = e[IDX[lang] ?? 0];
  if (params && typeof s === 'string') s = s.replace(/\{(\w+)\}/g, (m, k) => (params[k] != null ? params[k] : m));
  return s;
}
/** Register extra keys (module-local tables): add({key: [zh,en,ja]}) */
export function addStrings(tbl) { Object.assign(T, tbl); }
export const _table = T;

const FONT_SC = '"Noto Sans CJK SC","Noto Sans SC","Source Han Sans SC","Microsoft YaHei","PingFang SC","WenQuanYi Micro Hei",sans-serif';
const FONT_JP = '"Noto Sans CJK JP","Noto Sans JP","Hiragino Sans","Yu Gothic",Meiryo,sans-serif';
/** CSS font-family list for canvas text in the active language (SC glyph forms for Chinese). */
export function cjkFont() { return getRegion().lang === 'ja' ? FONT_JP : FONT_SC; }

/** [primary, secondary] for sign text from literals: zh -> [中文, English]; en -> [English, '']; ja -> [日本語, English]. */
export function bi(zh, en, ja) { return pair(N(zh, en, ja)); }

/** One-line sign text: "中文 English" (zh), "English" (en), "日本語 English" (ja). */
export function bt(zh, en, ja) { const [a, b] = bi(zh, en, ja); return b && b !== a ? `${a} ${b}` : a; }

addStrings({
  'fridge.items.low': [['麦茶 x1', '豆腐 x1'], ['Barley tea x1', 'Tofu x1'], ['麦茶 x1', '豆腐 x1']],
  'door.enter': ['E: 进入', 'E: Enter', 'E: 入る'],
  'door.enterRoom': ['E: 进入 · {tier} · {type}', 'E: Enter · {tier} · {type}', 'E: 入室 · {tier} · {type}'],
  'tier.high': ['高档', 'Upscale', '高級'], 'tier.mid': ['中档', 'Mid-range', '中級'], 'tier.low': ['经济', 'Economy', '低価格'],
  'type.apartment': ['公寓', 'Apartment', 'アパート'], 'type.villa': ['别墅', 'Villa', '別荘'], 'type.house': ['住宅', 'House', '住宅'],
  'type.shop': ['店铺', 'Shop', '店舗'], 'type.office': ['办公室', 'Office', 'オフィス'],
  'ug.toggle': ['地下层', 'Underground', '地下層'], 'ug.title': ['地下层 (显示/隐藏地下视图)', 'Underground view', '地下層 (地下ビュー)'],
  'sg.post': ['邮', 'POST', '〒'],
});

/** Inline translation of a literal triple: zh-CN -> zh, en -> en, ja -> ja, zh-en -> "zh en". */
export function S(zh, en, ja) { return pick(N(zh, en, ja)); }

addStrings({ 'teleportHint': ['点击 / 拖动 以传送', 'Click / drag to teleport', 'クリック / ドラッグでテレポート'] });
