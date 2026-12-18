// Region settings: UI/sign language + driving side. Module-level singleton so plan code (which runs
// without ctx) can read it. URL params (?lang=, ?drive=) win and are remembered in localStorage.
// ctx.region = { lang: 'zh-CN' | 'en' | 'ja' | 'zh-en', drivingSide: 'right' | 'left' }
export const LANGS = ['zh-CN', 'en', 'ja', 'zh-en'];
const LANG_ALIAS = { zh: 'zh-CN', cn: 'zh-CN', 'zh-cn': 'zh-CN', hans: 'zh-CN', en: 'en', 'en-us': 'en', ja: 'ja', jp: 'ja', 'ja-jp': 'ja',
  'zh-en': 'zh-en', 'zh_en': 'zh-en', bi: 'zh-en' };
const DRIVE_ALIAS = { right: 'right', r: 'right', left: 'left', l: 'left' };

function store(k, v) {
  try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) { /* private mode */ }
  return null;
}

export function createRegion() {
  let q = null;
  try { q = new URLSearchParams(location.search); } catch (e) { /* node */ }
  const rawLang = (q && q.get('lang')) || null;
  const rawDrive = (q && q.get('drive')) || null;
  let lang = LANG_ALIAS[String(rawLang || '').toLowerCase()];
  let drivingSide = DRIVE_ALIAS[String(rawDrive || '').toLowerCase()];
  if (lang) store('mt.lang', lang); else lang = LANG_ALIAS[String(store('mt.lang') || '').toLowerCase()];
  if (drivingSide) store('mt.drive', drivingSide); else drivingSide = DRIVE_ALIAS[String(store('mt.drive') || '').toLowerCase()];
  return { lang: lang || 'zh-CN', drivingSide: drivingSide || 'right' };
}

let singleton = null;
/** Module-level region (created on first use; same object main.js should put on ctx.region). */
export function getRegion() { return singleton || (singleton = createRegion()); }

/** Switch language: remember it and reload with ?lang= */
export function setLangAndReload(lang) {
  store('mt.lang', lang);
  const u = new URL(location.href);
  u.searchParams.set('lang', lang);
  location.href = u.toString();
}
