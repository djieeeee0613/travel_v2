import { store, isDemo, COLLS } from './store.js';
import { RESOLVER_URL } from './app-config.js';

/* ================================================================== */
/* 小工具                                                               */
/* ================================================================== */
const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = (n) => String(n).padStart(2, '0');
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const todayStr = () => ymd(new Date());
const parseD = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const fmtD = (s) => { const d = parseD(s); return `${d.getMonth() + 1}/${d.getDate()}`; };
const wk = (s) => '週' + '日一二三四五六'[parseD(s).getDay()];
const daysBetween = (a, b) => Math.round((parseD(b) - parseD(a)) / 86400000);
const safeUrl = (u) => (/^https?:\/\//i.test(String(u || '').trim()) ? String(u).trim() : '');
const mapsSearch = (q) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;
const hue = (s) => [...String(s)].reduce((a, c) => (a * 31 + c.codePointAt(0)) % 360, 7);

/* ---------- Google 地圖連結 / 距離 ---------- */
// 可以吃三種輸入：完整網址、短網址、Google 地圖 App「分享」出來的「名稱 + 網址」文字
function parseMapsText(text) {
  const s = String(text || '').trim();
  const url = ((s.match(/https?:\/\/[^\s<>"]+/) || [''])[0]).replace(/[)\]】」』,，。]+$/, '');
  let name = s.replace(url, '').split('\n').map((l) => l.trim()).filter(Boolean)[0] || '';
  name = name.split(/\s[·•|]\s|[，,]/)[0].replace(/[：:\-–|]+$/, '').trim();
  let lat = null;
  let lng = null;
  if (url) {
    let u = url;
    try { u = decodeURIComponent(url); } catch { /* 保留原字串 */ }
    const num = '(-?\\d{1,3}(?:\\.\\d+)?)';
    const m = u.match(new RegExp(`!3d${num}!4d${num}`))                       // 地點本身的座標（最準）
      || u.match(new RegExp(`[?&](?:q|query|ll|destination|center)=${num},\\s*${num}`))
      || u.match(new RegExp(`@${num},${num}`));                                 // 地圖畫面中心
    if (m && Math.abs(+m[1]) <= 90 && Math.abs(+m[2]) <= 180) { lat = +m[1]; lng = +m[2]; }
    if (!name) { const p = u.match(/\/maps\/place\/([^/@?]+)/); if (p) name = p[1].replace(/\+/g, ' ').trim(); }
    if (!name) { const q = u.match(/[?&](?:q|query)=([^&]+)/); if (q && !/^-?\d/.test(q[1])) name = q[1].replace(/\+/g, ' ').trim(); }
  }
  return { url, name, lat, lng };
}
const isShortMapsUrl = (u) => /\/\/(maps\.app\.goo\.gl|goo\.gl\/maps)\//i.test(u || '');
const hasGeo = (p) => Number.isFinite(p?.lat) && Number.isFinite(p?.lng);
const toRad = (d) => d * Math.PI / 180;
function distKm(a, b) {
  const h = Math.sin(toRad(b.lat - a.lat) / 2) ** 2
    + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(toRad(b.lng - a.lng) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}
const fmtKm = (d) => (d < 1 ? `${Math.max(10, Math.round(d * 100) * 10)} 公尺` : `${d < 10 ? d.toFixed(1) : Math.round(d)} 公里`);
// 連結給的座標最準就用座標；用名稱估的座標，交給 Google 自己搜名稱比較準
const ptQuery = (p) => {
  if (p.geo === 'link' && hasGeo(p)) return `${p.lat},${p.lng}`;
  const city = S.trip ? tripCity(S.trip) : '';
  const name = p.place || geoQuery(p) || p.title || '';
  // 只有標題時補上城市名，Google 才不會搜到別的地方
  return name ? (p.place || !city ? name : `${name} ${city}`) : (hasGeo(p) ? `${p.lat},${p.lng}` : '');
};
const dirUrl = (a, b, mode) => `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(ptQuery(a))}&destination=${encodeURIComponent(ptQuery(b))}&travelmode=${mode}`;

function tripDays(t) {
  if (!t?.startDate || !t?.endDate || t.endDate < t.startDate) return t?.startDate ? [t.startDate] : [];
  const n = Math.min(daysBetween(t.startDate, t.endDate), 60);
  return Array.from({ length: n + 1 }, (_, i) => { const d = parseD(t.startDate); d.setDate(d.getDate() + i); return ymd(d); });
}
function fmtRange(t) {
  if (!t.startDate) return '';
  const y = new Date().getFullYear();
  const yr = parseD(t.startDate).getFullYear() !== y ? `${parseD(t.startDate).getFullYear()} ` : '';
  const n = tripDays(t).length;
  if (t.startDate === t.endDate) return `${yr}${fmtD(t.startDate)} ${wk(t.startDate)} · 1 天`;
  return `${yr}${fmtD(t.startDate)} ${wk(t.startDate)} – ${fmtD(t.endDate)} ${wk(t.endDate)} · ${n} 天`;
}
function countdown(t) {
  const today = todayStr();
  if (today < t.startDate) return { state: 'soon', n: daysBetween(today, t.startDate) };
  if (today <= t.endDate) return { state: 'now', n: daysBetween(t.startDate, today) + 1 };
  return { state: 'past' };
}
const ZERO_DEC = ['TWD', 'JPY', 'KRW', 'VND'];
function fmtMoney(n, cur = 'TWD') {
  try {
    return new Intl.NumberFormat('zh-TW', {
      style: 'currency', currency: cur, currencyDisplay: 'narrowSymbol',
      maximumFractionDigits: ZERO_DEC.includes(cur) ? 0 : 2,
    }).format(n || 0);
  } catch { return `${cur} ${Math.round(n || 0)}`; }
}

/* ================================================================== */
/* 圖示：Lucide Icons（ISC 授權，檔案在 icons/，見 tools/build-icons.mjs）  */
/* ================================================================== */
const spriteText = await fetch('icons/sprite.svg').then((r) => (r.ok ? r.text() : '')).catch(() => '');
if (spriteText) {
  const holder = document.createElement('div');
  holder.setAttribute('aria-hidden', 'true');
  holder.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden';
  holder.innerHTML = spriteText;
  document.body.prepend(holder);
}
const icon = (n, cls = '') => `<svg class="ic ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><use href="#i-${n}"/></svg>`;
// 有顏色底的圓角小方塊圖示：def = [圖示名, 標籤, 顏色]
const tile = (def, cls = '') => `<span class="tile ${cls}" style="--cc:${def[2]}">${icon(def[0])}</span>`;
const GOOGLE_G = '<svg viewBox="0 0 48 48" width="20" height="20" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>';

/* ================================================================== */
/* 常數                                                                 */
/* ================================================================== */
const PLAN_CATS = {
  sight: ['landmark', '景點', '#e07a5f'], food: ['utensils', '美食', '#d4a24c'], move: ['train-front', '交通', '#3c6e91'],
  stay: ['bed-double', '住宿', '#7d6b9e'], shop: ['shopping-bag', '購物', '#b56576'], fun: ['ferris-wheel', '活動', '#3d8b85'],
  other: ['bookmark', '其他', '#8c847b'],
};
const EXP_CATS = {
  food: ['utensils', '餐飲', '#d4a24c'], move: ['train-front', '交通', '#3c6e91'], stay: ['bed-double', '住宿', '#7d6b9e'],
  ticket: ['ticket', '門票', '#3d8b85'], shop: ['shopping-bag', '購物', '#b56576'], gift: ['gift', '伴手禮', '#e07a5f'],
  other: ['receipt', '其他', '#8c847b'],
};
const BOOK_TYPES = {
  flight: ['plane', '機票', '#3c6e91'], hotel: ['hotel', '住宿', '#7d6b9e'], train: ['train-front', '車票', '#4a7c59'],
  ticket: ['ticket', '票券', '#3d8b85'], car: ['car', '租車', '#d4a24c'], other: ['file-text', '其他', '#8c847b'],
};
const WISH_TYPES = {
  food: ['utensils', '美食', '#d4a24c'], sight: ['camera', '景點', '#e07a5f'],
  shop: ['shopping-bag', '購物', '#b56576'], other: ['sparkles', '其他', '#3d8b85'],
};
const PACK_CATS = ['證件', '衣物', '盥洗', '電子', '藥品', '其他'];
const PACK_ICONS = { 證件: 'id-card', 衣物: 'shirt', 盥洗: 'bath', 電子: 'smartphone', 藥品: 'pill', 其他: 'package' };
const CURRENCIES = ['TWD', 'JPY', 'KRW', 'USD', 'EUR', 'HKD', 'CNY', 'THB', 'SGD', 'GBP', 'AUD', 'VND', 'MYR'];
const COVERS = ['#e07a5f', '#3d8b85', '#6c7fd8', '#d4a24c', '#b56576', '#4a7c59', '#7d6b9e', '#3c6e91'];
const TRIP_ICONS = ['plane', 'tree-palm', 'mountain-snow', 'castle', 'landmark', 'ship', 'tent', 'sailboat', 'flower-2', 'leaf', 'ferris-wheel', 'building-2'];
const PACK_TEMPLATE = [
  ['護照', '證件'], ['機票 / 登機證', '證件'], ['信用卡', '證件'], ['外幣現金', '證件'],
  ['換洗衣物', '衣物'], ['睡衣', '衣物'], ['外套', '衣物'], ['好走的鞋', '衣物'],
  ['牙刷牙膏', '盥洗'], ['保養品', '盥洗'], ['防曬乳', '盥洗'], ['卸妝用品', '盥洗'],
  ['手機充電器', '電子'], ['行動電源', '電子'], ['萬用轉接頭', '電子'], ['網卡 / eSIM', '電子'],
  ['常備藥', '藥品'], ['OK 繃', '藥品'], ['雨傘', '其他'], ['環保袋', '其他'],
];
const TABS = [
  { id: 'overview', label: '總覽', icon: 'house' },
  { id: 'plans', label: '行程', icon: 'calendar' },
  { id: 'money', label: '記帳', icon: 'wallet' },
  { id: 'lists', label: '清單', icon: 'list-checks' },
  { id: 'more', label: '更多', icon: 'ellipsis' },
];
// 旅程圖示：新資料存 icon（Lucide 名稱），舊資料若只有 emoji 也照樣顯示
const tripIcon = (t) => (TRIP_ICONS.includes(t.icon) ? icon(t.icon) : t.emoji ? `<span class="emoji">${esc(t.emoji)}</span>` : icon('plane'));

/* ================================================================== */
/* 主題（明 / 暗 / 跟隨系統）                                            */
/* ================================================================== */
const THEME_KEY = 'ct-theme';
const THEME_LABEL = { auto: '跟隨系統', light: '淺色', dark: '深色' };
const THEME_ICON = { auto: 'sun-moon', light: 'sun', dark: 'moon' };
const mq = matchMedia('(prefers-color-scheme: dark)');
const themeMode = () => localStorage.getItem(THEME_KEY) || 'auto';
function applyTheme() {
  const m = themeMode();
  const dark = m === 'dark' || (m === 'auto' && mq.matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  $('meta[name=theme-color]').setAttribute('content', dark ? '#141619' : '#f7f3ee');
}
mq.addEventListener('change', applyTheme);
function setTheme(m) { localStorage.setItem(THEME_KEY, m); applyTheme(); scheduleRender(); }
function cycleTheme() {
  const order = ['auto', 'light', 'dark'];
  const next = order[(order.indexOf(themeMode()) + 1) % 3];
  setTheme(next);
  toast(`外觀：${THEME_LABEL[next]}`);
}
const themeSegmented = () => `<div class="segmented sm">${['auto', 'light', 'dark'].map((m) =>
  `<button type="button" data-act="set-theme" data-m="${m}" class="${themeMode() === m ? 'active' : ''}">${icon(THEME_ICON[m])}${THEME_LABEL[m]}</button>`).join('')}</div>`;

/* ================================================================== */
/* 狀態                                                                 */
/* ================================================================== */
const S = {
  user: undefined, trips: [], tripsReady: false, tripsSub: null,
  route: { view: 'home' }, tripId: null, trip: undefined, tripSubs: [], collsOn: false, joining: false,
  data: {}, tab: 'overview', day: null, listSeg: 'packing', packFilter: 'all', packCat: '其他',
};
const me = () => S.user?.uid;
const isMember = () => !!S.trip?.members?.includes(me());
const memberLabel = (uid) => (uid === me() ? '我' : (S.trip?.memberInfo?.[uid]?.name || '旅伴'));
const memberInfo = (uid) => ({ ...(S.trip?.memberInfo?.[uid] || {}), uid });

function run(p) {
  Promise.resolve(p).catch((e) => {
    console.error(e);
    toast(e?.code === 'permission-denied' ? '沒有權限，請確認你是這趟旅程的成員' : `同步失敗：${e?.code || e?.message || e}`);
  });
}

/* ================================================================== */
/* 路由與訂閱                                                           */
/* ================================================================== */
function parseHash() {
  const p = location.hash.replace(/^#\/?/, '').split('/');
  if (p[0] === 'trip' && p[1]) return { view: 'trip', id: p[1], tab: p[2] || 'overview' };
  if (p[0] === 'join' && p[1]) return { view: 'join', id: p[1] };
  return { view: 'home' };
}

function closeTrip() {
  S.tripSubs.forEach((u) => u());
  S.tripSubs = []; S.tripId = null; S.trip = undefined; S.collsOn = false; S.day = null;
  S.data = Object.fromEntries(COLLS.map((c) => [c, []]));
}
function ensureColls() {
  if (S.collsOn || S.joining || !isMember()) return;
  S.collsOn = true;
  const id = S.tripId;
  COLLS.forEach((c) => S.tripSubs.push(store.watchColl(id, c, (arr) => {
    if (S.tripId !== id) return;
    S.data[c] = arr;
    scheduleRender();
  })));
}
function openTrip(id) {
  if (S.tripId === id) return;
  closeTrip();
  S.tripId = id;
  S.tripSubs.push(store.watchTrip(id, (t) => {
    if (S.tripId !== id) return;
    const had = S.trip;
    S.trip = t;
    if (t && isMember()) {
      ensureColls();
      if (S.route.view === 'join') { location.replace(`#/trip/${id}`); return; }
    }
    if (!t && had && S.route.view === 'trip') { toast('這趟旅程已被刪除'); location.hash = '#/'; return; }
    scheduleRender();
  }));
}

function route() {
  const prev = S.route;
  S.route = parseHash();
  if (S.user) {
    if (S.route.view === 'home') closeTrip();
    else openTrip(S.route.id);
    if (S.route.view === 'trip') S.tab = TABS.some((x) => x.id === S.route.tab) ? S.route.tab : 'overview';
  }
  render();
  if (prev.view !== S.route.view || prev.tab !== S.route.tab || prev.id !== S.route.id) window.scrollTo(0, 0);
}
window.addEventListener('hashchange', route);

store.onAuth((u) => {
  S.user = u;
  S.tripsSub?.();
  S.tripsSub = null;
  if (u) {
    S.tripsSub = store.watchTrips(u.uid, (ts) => { S.trips = ts; S.tripsReady = true; scheduleRender(); },
      (e) => { console.error(e); S.tripsReady = true; toast('讀取旅程失敗，請檢查 Firestore 設定'); scheduleRender(); });
  } else {
    S.trips = []; S.tripsReady = false; closeTrip();
  }
  route();
});

/* ================================================================== */
/* 渲染                                                                 */
/* ================================================================== */
// 合併多次更新成一次重畫；requestAnimationFrame 在某些 WebView / 背景分頁會暫停，所以加計時器當備援
let renderQueued = false;
function scheduleRender() {
  if (renderQueued) return;
  renderQueued = true;
  const go = () => { if (renderQueued) { renderQueued = false; render(); } };
  requestAnimationFrame(go);
  setTimeout(go, 60);
}

function render() {
  const app = $('#app');
  const a = document.activeElement;
  let keep = null;
  if (a && a.id && app.contains(a) && 'value' in a) keep = { id: a.id, v: a.value, s: a.selectionStart, e: a.selectionEnd };
  // 左右滑動的選項卡片：重畫後回到原本滑到的位置（第一次則捲到已選的那張）
  const hscroll = {};
  app.querySelectorAll('[data-hscroll]').forEach((el) => { hscroll[el.dataset.hscroll] = el.scrollLeft; });
  app.innerHTML = view();
  app.querySelectorAll('[data-hscroll]').forEach((el) => {
    if (el.dataset.hscroll in hscroll) el.scrollLeft = hscroll[el.dataset.hscroll];
    else { const c = el.querySelector('.chosen'); if (c) el.scrollLeft = c.offsetLeft - el.offsetLeft - 12; }
  });
  if (keep) {
    const n = document.getElementById(keep.id);
    if (n) { n.value = keep.v; n.focus({ preventScroll: true }); try { n.setSelectionRange(keep.s, keep.e); } catch { /* select 等元素不支援 */ } }
  }
  const strip = $('#day-strip');
  const act = strip?.querySelector('.active');
  if (act) strip.scrollLeft = act.offsetLeft - strip.clientWidth / 2 + act.clientWidth / 2;
}

const splash = (msg = '') => `<div class="splash"><div class="splash-logo">${icon('luggage')}</div>${msg ? `<p class="muted">${msg}</p>` : ''}</div>`;

function view() {
  if (S.user === undefined) return splash();
  if (!S.user) return loginView();
  const r = S.route;
  if (r.view === 'trip' || r.view === 'join') {
    if (S.trip === undefined) return splash('載入旅程中…');
    if (S.trip === null) return notFoundView();
    if (!isMember() || r.view === 'join') return joinView();
    return tripView();
  }
  return homeView();
}

const avatar = (info = {}, size = '') => {
  const name = info.name || '?';
  const src = safeUrl(info.photo);
  if (src) return `<img class="avatar ${size}" src="${esc(src)}" alt="${esc(name)}" referrerpolicy="no-referrer">`;
  return `<span class="avatar ${size}" style="--h:${hue(info.uid || name)}">${esc([...name][0] || '?')}</span>`;
};
const avatarStack = (t) => `<span class="avatar-stack">${(t.members || []).slice(0, 4).map((u) => avatar({ ...(t.memberInfo?.[u] || {}), uid: u }, 'sm')).join('')}</span>`;
const empty = (ic, title, sub = '') => `<div class="empty"><div class="empty-ic">${icon(ic)}</div><h3>${title}</h3>${sub ? `<p>${sub}</p>` : ''}</div>`;
const themeBtn = () => `<button class="icon-btn" data-act="theme" aria-label="切換明暗模式（目前：${THEME_LABEL[themeMode()]}）">${icon(THEME_ICON[themeMode()])}</button>`;
const h3 = (ic, text) => `<h3>${icon(ic, 'h-ic')}<span>${text}</span></h3>`;

/* ---------- 登入 ---------- */
function loginView() {
  const inApp = /Line\/|FBAN|FBAV|Instagram|MicroMessenger/i.test(navigator.userAgent);
  return `
  <div class="login">
    <div class="login-top">${themeBtn()}</div>
    <div class="login-art">${icon('luggage')}<span class="heart">${icon('heart')}</span></div>
    <h1>DJ_Travel</h1>
    <p class="login-sub">一起排行程、記帳分帳、打包清單<br>兩支手機即時同步</p>
    <ul class="login-feats">
      <li>${tile(['calendar-days', '', '#e07a5f'])}每日行程 + Google 地圖導航</li>
      <li>${tile(['coins', '', '#d4a24c'])}多幣別記帳，自動算誰該給誰</li>
      <li>${tile(['luggage', '', '#3d8b85'])}行李清單、想去清單、訂位資訊</li>
    </ul>
    ${inApp ? `<div class="warn-box">${icon('triangle-alert', 'sm')}<span>LINE / IG 內建瀏覽器無法使用 Google 登入，請點右上角選單「用預設瀏覽器開啟」（Safari / Chrome）。</span></div>` : ''}
    <button class="btn-google" data-act="signin">${GOOGLE_G}<span>${isDemo ? '進入示範模式' : '使用 Google 帳號登入'}</span></button>
    ${isDemo ? '<p class="hint">尚未設定 Firebase，目前是示範模式：資料只存在這台裝置。<br>照 README 設定後就會變成 Google 登入 + 雲端同步。</p>' : '<p class="hint">登入後資料會安全地存在雲端，換手機也不怕</p>'}
  </div>`;
}

/* ---------- 首頁 ---------- */
function homeView() {
  const u = S.user;
  const today = todayStr();
  const h = new Date().getHours();
  const greet = h < 5 ? '夜深了' : h < 11 ? '早安' : h < 14 ? '午安' : h < 18 ? '下午好' : '晚安';
  const upcoming = S.trips.filter((t) => (t.endDate || '') >= today).sort((a, b) => (a.startDate || '').localeCompare(b.startDate || ''));
  const past = S.trips.filter((t) => (t.endDate || '') < today).sort((a, b) => (b.startDate || '').localeCompare(a.startDate || ''));
  let body;
  if (!S.tripsReady) body = '<div class="skeleton"></div><div class="skeleton"></div>';
  else if (!S.trips.length) body = `${empty('map', '還沒有旅程', '點右下角的 ＋ 建立第一趟旅行吧！')}<button class="btn primary block" data-act="trip-new">${icon('plus')} 建立旅程</button>`;
  else {
    body = `${upcoming.length ? `<h2 class="sec-title">即將出發</h2><div class="trip-list">${upcoming.map(tripCard).join('')}</div>` : ''}
      ${past.length ? `<h2 class="sec-title">回憶</h2><div class="trip-list past">${past.map(tripCard).join('')}</div>` : ''}`;
  }
  return `
  <header class="topbar">
    <div class="topbar-title"><small>${greet}</small><strong>${esc(u.name)}</strong></div>
    ${themeBtn()}
    <button class="avatar-btn" data-act="account" aria-label="帳號">${avatar(u)}</button>
  </header>
  <main class="page">
    ${isDemo ? `<div class="demo-banner">${icon('flask-conical', 'sm')} 示範模式 · 資料只存在這台裝置</div>` : ''}
    ${body}
    <button class="link-btn" data-act="join-link">${icon('link')} 有邀請連結？點這裡加入旅程</button>
  </main>
  <button class="fab" data-act="trip-new" aria-label="新增旅程">${icon('plus')}</button>`;
}

function tripCard(t) {
  const c = countdown(t);
  const badge = c.state === 'soon' ? `<span class="badge">${c.n === 0 ? '今天' : c.n === 1 ? '明天出發' : `${c.n} 天後`}</span>`
    : c.state === 'now' ? '<span class="badge live">旅行中</span>' : '<span class="badge dim">已結束</span>';
  return `
  <a class="trip-card" href="#/trip/${esc(t.id)}" style="--cover:${esc(t.color || COVERS[0])}">
    <div class="trip-card-ic">${tripIcon(t)}</div>
    <div class="trip-card-body">
      <h3>${esc(t.name)}</h3>
      <p>${t.destination ? `${icon('map-pin', 'xs')} ${esc(t.destination)} · ` : ''}${fmtRange(t)}</p>
    </div>
    <div class="trip-card-side">${badge}${avatarStack(t)}</div>
  </a>`;
}

function notFoundView() {
  return `<main class="page center">${empty('search', '找不到這趟旅程', '可能已經被刪除，或邀請連結不完整')}<a class="btn primary block" href="#/">回首頁</a></main>`;
}

function joinView() {
  const t = S.trip;
  const owner = t.memberInfo?.[t.ownerId]?.name || '旅伴';
  return `
  <main class="page center">
    <div class="join-card" style="--cover:${esc(t.color || COVERS[0])}">
      <div class="join-ic">${tripIcon(t)}</div>
      <p class="muted">${esc(owner)} 邀請你一起去</p>
      <h2>${esc(t.name)}</h2>
      <p>${t.destination ? `${icon('map-pin', 'xs')} ${esc(t.destination)} · ` : ''}${fmtRange(t)}</p>
      <div class="join-members">${avatarStack(t)}</div>
      <button class="btn primary block" data-act="join" ${S.joining ? 'disabled' : ''}>${S.joining ? '加入中…' : `${icon('heart')} 加入這趟旅程`}</button>
      <a class="btn ghost block" href="#/">先不要</a>
    </div>
  </main>`;
}

/* ---------- 旅程頁 ---------- */
function tripView() {
  const t = S.trip;
  const views = { overview: overviewTab, plans: plansTab, money: moneyTab, lists: listsTab, more: moreTab };
  const fabMap = { plans: ['plan-new', '新增行程'], money: ['exp-new', '記一筆'], more: ['book-new', '新增預訂'] };
  if (S.listSeg === 'wishes') fabMap.lists = ['wish-new', '新增想去的地方'];
  const f = fabMap[S.tab];
  return `
  <header class="topbar">
    <a class="icon-btn" href="#/" aria-label="回到旅程列表">${icon('chevron-left')}</a>
    <div class="topbar-title"><strong>${esc(t.name)}</strong><small>${fmtRange(t)}</small></div>
    ${themeBtn()}
  </header>
  <main class="page has-nav">${views[S.tab]()}</main>
  ${f ? `<button class="fab with-nav ${S.tab === 'money' ? 'ext' : ''}" data-act="${f[0]}" aria-label="${f[1]}">${icon('plus')}${S.tab === 'money' ? '<span>記一筆</span>' : ''}</button>` : ''}
  <nav class="tabbar">${TABS.map((x) => `<a href="#/trip/${esc(t.id)}/${x.id}" class="${x.id === S.tab ? 'active' : ''}" ${x.id === S.tab ? 'aria-current="page"' : ''}>${icon(x.icon)}<span>${x.label}</span></a>`).join('')}</nav>`;
}

/* ---------- 總覽 ---------- */
function overviewTab() {
  const t = S.trip;
  const d = S.data;
  const c = countdown(t);
  const money = calcMoney();
  const budget = +t.budget || 0;
  const packDone = d.packing.filter((p) => p.done).length;
  const days = tripDays(t);
  const today = todayStr();
  const focusDay = days.includes(today) ? today : today < t.startDate ? days[0] : null;
  const dayPlans = focusDay ? sortPlans(d.plans.filter((p) => p.day === focusDay)) : [];
  const books = sortBookings(d.bookings).filter((b) => !b.date || b.date >= today).slice(0, 3);
  const count = c.state === 'soon'
    ? (c.n === 0 ? '<b>今天</b><span>出發！</span>' : `<b>${c.n}</b><span>天後出發</span>`)
    : c.state === 'now' ? `<span>旅程第</span><b>${c.n}</b><span>天</span>` : `<span class="hero-past">${icon('heart', 'sm')} 旅程結束了，留下好多回憶</span>`;
  return `
  <section class="hero" style="--cover:${esc(t.color || COVERS[0])}">
    <div class="hero-top">
      <span class="hero-ic">${tripIcon(t)}</span>
      <div><h2>${esc(t.destination || t.name)}</h2><p>${fmtRange(t)}</p></div>
    </div>
    <div class="hero-count">${count}</div>
    <div class="hero-foot">${avatarStack(t)}<button class="chip-btn on-cover" data-act="invite">${icon('users')} 邀請旅伴</button></div>
  </section>

  <section class="card weather" id="weather">${weatherBox()}</section>

  <div class="stats">
    <a class="stat" href="#/trip/${esc(t.id)}/plans">${tile(['calendar-days', '', '#e07a5f'])}<b>${d.plans.length}</b><small>個行程</small></a>
    <a class="stat" href="#/trip/${esc(t.id)}/money">${tile(['wallet', '', '#d4a24c'])}<b>${fmtMoney(money.sum, money.home)}</b><small>${budget ? `預算用了 ${Math.round(money.sum / budget * 100)}%` : '目前花費'}</small></a>
    <a class="stat" href="#/trip/${esc(t.id)}/lists" data-act="seg" data-seg="packing">${tile(['luggage', '', '#3d8b85'])}<b>${packDone}/${d.packing.length}</b><small>行李打包</small></a>
    <a class="stat" href="#/trip/${esc(t.id)}/lists" data-act="seg" data-seg="wishes">${tile(['map-pin', '', '#b56576'])}<b>${d.wishes.length}</b><small>個想去</small></a>
  </div>

  ${focusDay ? `
  <section class="card">
    <div class="card-head">${focusDay === today ? h3('sun', '今天的行程') : h3('plane-takeoff', '第一天的行程')}<a class="more-link" href="#/trip/${esc(t.id)}/plans" data-act="goto-day" data-day="${focusDay}">全部 ›</a></div>
    ${dayPlans.length ? `<ul class="mini-list">${buildUnits(dayPlans).slice(0, 5).map((u) => {
      const p = u.rep;
      const undecided = u.multi && !u.chosen;
      const cat = undecided ? ['split', '', '#7d6b9e'] : (PLAN_CATS[p.cat] || PLAN_CATS.other);
      const title = undecided ? u.opts.map((o) => o.title).join(' / ') : p.title;
      return `<li><span class="mini-time">${esc(p.time || '—')}</span><span class="mini-ic" style="--cc:${cat[2]}">${icon(cat[0], 'sm')}</span><span class="mini-title ${!undecided && p.done ? 'done' : ''}">${esc(title)}</span>${undecided ? `<span class="tag">${pickLabel(u.opts.length)}</span>` : ''}</li>`;
    }).join('')}</ul>` : '<p class="muted">這天還沒有安排，到「行程」新增吧</p>'}
  </section>` : ''}

  ${books.length ? `
  <section class="card">
    <div class="card-head">${h3('ticket', '接下來的預訂')}<a class="more-link" href="#/trip/${esc(t.id)}/more">全部 ›</a></div>
    <ul class="book-list">${books.map(bookRow).join('')}</ul>
  </section>` : ''}`;
}

/* ---------- 天氣（Open-Meteo，免金鑰） ---------- */
const weatherCache = {};
const WMO = (c) => (c === 0 ? ['sun', '晴', '#e0a82e'] : c <= 2 ? ['cloud-sun', '晴時多雲', '#e0a82e'] : c === 3 ? ['cloud', '陰', '#8c96a3']
  : c <= 48 ? ['cloud-fog', '霧', '#8c96a3'] : c <= 57 ? ['cloud-drizzle', '毛毛雨', '#4f8fc9'] : c <= 67 ? ['cloud-rain', '雨', '#4f8fc9']
    : c <= 77 ? ['snowflake', '雪', '#6fb3d9'] : c <= 82 ? ['cloud-sun-rain', '陣雨', '#4f8fc9'] : c <= 86 ? ['cloud-snow', '陣雪', '#6fb3d9']
      : ['cloud-lightning', '雷雨', '#7d6b9e']);
// 城市 → 座標。用 OpenStreetMap 查（中文城市名比 Open-Meteo 準很多，例如「台南」不會跑到中國），
// 結果存在 localStorage，同一個城市只查一次。
const cityCache = {};
const cityResolved = {};
function geocodeCity(city) {
  const key = `ct-city:${city}`;
  if (!cityCache[city]) {
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(key) || 'null'); } catch { /* ignore */ }
    cityCache[city] = saved ? Promise.resolve(saved)
      : fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&addressdetails=1&accept-language=zh-TW&q=${encodeURIComponent(city)}`)
        .then((r) => r.json())
        .then((j) => {
          const r = j[0];
          if (!r) return null;
          const a = r.address || {};
          const label = [a.city || a.town || a.county || a.state || r.name, a.country].filter(Boolean).join('，');
          const out = { lat: +r.lat, lng: +r.lon, label };
          localStorage.setItem(key, JSON.stringify(out));
          return out;
        })
        .catch(() => { delete cityCache[city]; return null; });
    cityCache[city].then((c) => { cityResolved[city] = c; });
  }
  return cityCache[city];
}
async function getWeather(city) {
  const p = await geocodeCity(city);
  if (!p) throw new Error('nocity');
  const f = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${p.lat}&longitude=${p.lng}&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto&forecast_days=16`).then((r) => r.json());
  const dd = f.daily;
  return {
    place: p.label, lat: p.lat, lng: p.lng,
    days: dd.time.map((date, i) => ({ date, code: dd.weather_code[i], max: dd.temperature_2m_max[i], min: dd.temperature_2m_min[i], rain: dd.precipitation_probability_max[i] })),
  };
}
// 中央氣象署的天氣文字 → 圖示
const CWA_ICON = (t) => (/雷/.test(t) ? ['cloud-lightning', t, '#7d6b9e'] : /雪/.test(t) ? ['snowflake', t, '#6fb3d9']
  : /雨/.test(t) ? (/晴/.test(t) ? ['cloud-sun-rain', t, '#4f8fc9'] : ['cloud-rain', t, '#4f8fc9'])
    : /霧/.test(t) ? ['cloud-fog', t, '#8c96a3'] : /陰/.test(t) ? ['cloud', t, '#8c96a3']
      : /多雲/.test(t) ? (/晴/.test(t) ? ['cloud-sun', t, '#e0a82e'] : ['cloud', t, '#8c96a3']) : ['sun', t, '#e0a82e']);
const inTaiwanBox = (d) => d.lat > 21.7 && d.lat < 26.5 && d.lng > 118 && d.lng < 122.2;
// 台灣的行程：用中央氣象署鄉鎮預報（未來 7 天，較準）覆蓋 Open-Meteo，7 天以外仍用 Open-Meteo。
// 金鑰放在 Render 服務的環境變數，網頁只呼叫自己的服務。
function upgradeWithCwa(data) {
  if (!RESOLVER_URL || !inTaiwanBox(data)) return;
  data.cwa = 'loading';
  fetch(`${RESOLVER_URL.replace(/\/+$/, '')}/weather?lat=${data.lat}&lng=${data.lng}`, { signal: AbortSignal.timeout(90000) })
    .then((r) => r.json())
    .then((j) => {
      if (!j.inTaiwan || !j.days?.length) { data.cwa = 'none'; return; }
      for (const c of j.days) {
        const d = data.days.find((x) => x.date === c.date);
        const v = { cwaText: c.text, desc: c.desc, max: c.max ?? d?.max, min: c.min ?? d?.min, rain: c.rain ?? d?.rain };
        if (d) Object.assign(d, v); else data.days.push({ date: c.date, ...v });
      }
      data.days.sort((a, b) => a.date.localeCompare(b.date));
      data.place = `${j.county}${j.town}`;
      data.cwa = 'ok';
    })
    .catch(() => { data.cwa = 'none'; })
    .finally(scheduleRender);
}
function weatherBox() {
  const t = S.trip;
  const city = (t.weatherCity || t.destination || '').trim();
  if (!city) return '<p class="muted">填寫目的地後就會顯示天氣預報</p>';
  const w = weatherCache[city];
  if (!w) {
    weatherCache[city] = { status: 'loading' };
    getWeather(city)
      .then((data) => { weatherCache[city] = { status: 'ok', data }; upgradeWithCwa(data); })
      .catch(() => { weatherCache[city] = { status: 'err' }; })
      .finally(scheduleRender);
  }
  if (!w || w.status === 'loading') return `<div class="weather-loading">${icon('cloud', 'sm')} 正在看天氣…</div>`;
  if (w.status === 'err') return `<p class="muted">找不到「${esc(city)}」的天氣。可到「更多 › 編輯旅程」填英文城市名，例如 Kyoto。</p>`;
  const inTrip = w.data.days.filter((x) => x.date >= t.startDate && x.date <= t.endDate);
  const list = inTrip.length ? inTrip : w.data.days.slice(0, 7);
  return `
    <div class="card-head">${h3('cloud-sun', inTrip.length ? '旅程期間天氣' : '當地近期天氣')}<small class="muted">${esc(w.data.place)}</small></div>
    <div class="weather-row">${list.map((x) => {
      const [ic, l, col] = x.cwaText ? CWA_ICON(x.cwaText) : WMO(x.code);
      return `<div class="wx ${x.date === todayStr() ? 'today' : ''}" title="${esc(x.desc || l)}"><small>${fmtD(x.date)} ${wk(x.date).slice(1)}</small><span class="wx-ic" style="color:${col}">${icon(ic)}</span><small class="wx-t">${esc(l)}</small><b>${Math.round(x.max)}°</b><small>${Math.round(x.min)}°</small>${x.rain != null ? `<small class="rain">${icon('droplet', 'xs')}${x.rain}%</small>` : ''}</div>`;
    }).join('')}</div>
    ${inTrip.length ? '' : '<p class="muted small">出發前 16 天內會自動顯示旅程期間的預報</p>'}
    <p class="wx-src">${w.data.cwa === 'ok' ? `${icon('check', 'xs')} 7 天內為中央氣象署鄉鎮預報，之後為 Open-Meteo`
      : w.data.cwa === 'loading' ? `${icon('loader-circle', 'xs spin')} 正在取得中央氣象署預報…` : '資料來源：Open-Meteo'}</p>`;
}

/* ---------- 用地點名稱查座標（OpenStreetMap Nominatim，免金鑰，限每秒 1 次） ---------- */
const GEO_VER = 'v2:';        // 查詢邏輯改過時換版本，之前查不到的會再試一次
const geoState = {};          // `${id}|${查詢字}` → 'pending' | 'miss'
const geoQueue = [];
let geoBusy = false;
const tripCity = (t) => (t.destination || t.weatherCity || '').trim();
const tripCenter = (t) => (tripCity(t) ? geocodeCity(tripCity(t)) : Promise.resolve(null));
// 用來查座標的字：有填「地點」就用地點，不然用標題去掉「逛、去、吃…」和標點
function geoQuery(p) {
  if (p.place) return p.place.trim();
  return String(p.title || '')
    .replace(/[！!？?～~。．.、,，:：()（）「」『』【】\s]+/g, ' ')
    .replace(/^(去|逛|吃|買|看|參觀|拜訪|前往|散步到?)\s*/, '')
    .replace(/\s*(逛街|散步|吃晚餐|吃午餐|吃早餐|晚餐|午餐|早餐|宵夜|看夜景|拍照|走走|集合|check-?in|check-?out)\s*$/i, '')
    .trim();
}
const geoKey = (p) => `${p.id}|${geoQuery(p)}`;
const geoMissed = (p) => p.geoMiss === GEO_VER + geoQuery(p);
// 名稱查到的位置合不合理：離目的地 60 公里內，或離其他確定位置的行程 30 公里內
const NEAR_CITY_KM = 60;
function plausible(pt, excludeId) {
  const c = S.trip && cityResolved[tripCity(S.trip)];
  if (!c) return true;
  if (distKm(c, pt) <= NEAR_CITY_KM) return true;
  return S.data.plans.some((o) => o.id !== excludeId && o.geo === 'link' && hasGeo(o) && distKm(o, pt) <= 30);
}
// 用名稱查到、但位置不合理的座標，多半是查錯了（例如小店名稱撞到別縣市的地方）
const suspectGeo = (p) => p.geo === 'search' && hasGeo(p) && !plausible(p, p.id);

/* ---------- Google 短網址 → 精準座標（透過 resolver/server.mjs） ---------- */
const resolveState = {};      // `${id}|${link}` → 'pending' | 'fail'
const resolveQueue = [];
let resolveBusy = false;
const resolveKey = (p) => `${p.id}|${p.link}`;
const needsResolve = (p) => !!RESOLVER_URL && isShortMapsUrl(p.link) && p.geo !== 'link' && p.linkTried !== p.link;
const resolvePending = (p) => needsResolve(p) && resolveState[resolveKey(p)] !== 'fail';
function queueResolve(plans) {
  for (const p of plans) {
    if (!needsResolve(p) || resolveState[resolveKey(p)]) continue;
    resolveState[resolveKey(p)] = 'pending';
    resolveQueue.push({ id: p.id, link: p.link, place: p.place, key: resolveKey(p), tripId: S.trip.id });
  }
  pumpResolve();
}
async function pumpResolve() {
  if (resolveBusy) return;
  resolveBusy = true;
  while (resolveQueue.length) {
    const job = resolveQueue.shift();
    try {
      // 免費的 Render 服務閒置會休眠，第一次叫醒要等 30～60 秒
      const r = await fetch(`${RESOLVER_URL.replace(/\/+$/, '')}/resolve?url=${encodeURIComponent(job.link)}`, { signal: AbortSignal.timeout(90000) });
      const j = await r.json().catch(() => ({}));
      const parsed = parseMapsText(j.url || '');
      if (parsed.lat != null) {
        run(store.updateItem(job.tripId, 'plans', job.id, {
          lat: parsed.lat, lng: parsed.lng, geo: 'link', geoMiss: '', linkTried: job.link,
          ...(!job.place && parsed.name ? { place: parsed.name } : {}),
        }));
        delete resolveState[job.key];
      } else if (r.status === 400 || r.status === 404 || j.url) {
        // 連結本身解析不出座標：記下來不要再試，改用名稱估算
        resolveState[job.key] = 'fail';
        run(store.updateItem(job.tripId, 'plans', job.id, { linkTried: job.link }));
      } else {
        resolveState[job.key] = 'fail';   // 服務暫時有問題：這次先用名稱估算，下次開網頁再試
      }
    } catch {
      resolveState[job.key] = 'fail';
    }
    scheduleRender();
    if (S.trip) queueGeocode(S.data.plans);
  }
  resolveBusy = false;
}

function queueGeocode(plans) {
  for (const p of plans) {
    const q = geoQuery(p);
    if (!q || geoMissed(p) || resolvePending(p) || (hasGeo(p) && !suspectGeo(p))) continue;
    const key = geoKey(p);
    if (geoState[key]) continue;
    geoState[key] = 'pending';
    geoQueue.push({ id: p.id, q, key, tripId: S.trip.id });
  }
  pumpGeo();
}
async function pumpGeo() {
  if (geoBusy) return;
  geoBusy = true;
  while (geoQueue.length) {
    const job = geoQueue.shift();
    if (S.tripId !== job.tripId || !S.trip) { delete geoState[job.key]; continue; }
    try {
      const c = await tripCenter(S.trip);
      // 先在目的地約 25 公里內找（避免同名的街跑到隔壁縣市），找不到再放寬到約 110 公里
      const search = async (deg) => {
        await new Promise((res) => setTimeout(res, 1100)); // Nominatim 限制每秒 1 次
        let url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&accept-language=zh-TW,ja,en&q=${encodeURIComponent(job.q)}`;
        if (c) url += `&viewbox=${c.lng - deg},${c.lat + deg},${c.lng + deg},${c.lat - deg}&bounded=1`;
        return fetch(url).then((res) => res.json());
      };
      let r = await search(0.25);
      if (!r[0] && c) r = await search(1);
      // 放寬搜尋找到的，也要離目的地或其他景點夠近才採用，否則寧可說找不到
      if (r[0] && !plausible({ lat: +r[0].lat, lng: +r[0].lon }, job.id)) r = [];
      if (r[0]) {
        run(store.updateItem(job.tripId, 'plans', job.id, { lat: +r[0].lat, lng: +r[0].lon, geo: 'search', geoMiss: '' }));
        delete geoState[job.key];
      } else {
        geoState[job.key] = 'miss';
        run(store.updateItem(job.tripId, 'plans', job.id, { lat: null, lng: null, geo: '', geoMiss: GEO_VER + job.q }));
      }
    } catch {
      geoState[job.key] = 'miss';
    }
    scheduleRender();
  }
  geoBusy = false;
}

/* ---------- 交通方式（估算景點間時間用） ---------- */
// kmh：市區平均速度；extra：停車 / 牽車的額外分鐘；walkMax：多近就直接走路（公里）
// gmode：Google 地圖路線的交通方式（Google 網址不支援「機車」，用開車規劃；手機 App 裡可切換成兩輪車）
const TRAVEL_MODES = {
  scooter: { label: '走路 + 騎機車', ride: '騎車', icon: 'motorbike', kmh: 25, extra: 3, walkMax: 1, gmode: 'driving', color: '#e07a5f' },
  bike: { label: '走路 + 騎腳踏車', ride: '騎腳踏車', icon: 'bike', kmh: 12, extra: 1, walkMax: 0.8, gmode: 'bicycling', color: '#4a7c59' },
  walk: { label: '只走路', ride: '走路', icon: 'footprints', kmh: 4.5, extra: 0, walkMax: 8, gmode: 'walking', color: '#3d8b85' },
  transit: { label: '大眾運輸', ride: '搭車', icon: 'bus', kmh: 0, extra: 0, walkMax: 2, gmode: 'transit', color: '#3c6e91' },
};
const tripMode = () => TRAVEL_MODES[S.trip?.mode] || TRAVEL_MODES.scooter;
const ROAD = 1.3;   // 直線距離換算成實際路程的係數
const walkMinutes = (d) => Math.max(1, Math.round(d * ROAD / 4.5 * 60));
const rideMinutes = (d, m) => Math.max(1, Math.round(d * ROAD / m.kmh * 60) + m.extra);
const fmtMins = (n) => (n < 60 ? `${n} 分` : `${Math.floor(n / 60)} 小時${n % 60 ? ` ${n % 60} 分` : ''}`);
const legMode = (d) => (d != null && d <= tripMode().walkMax ? 'walking' : tripMode().gmode);

/* ---------- 行程 ---------- */
// 兩個地點之間的距離 / 時間文字。plane: 太遠（搭飛機），不提供路線按鈕
function legInfo(a, b) {
  const ok = (p) => hasGeo(p) && !suspectGeo(p);
  const both = ok(a) && ok(b);
  const d = both ? distKm(a, b) : null;
  const m = tripMode();
  if (both) {
    if (d < 0.05) return { d, info: `${icon('footprints', 'xs')} 就在旁邊` };
    if (d <= m.walkMax) return { d, info: `${icon('footprints', 'xs')} ${fmtKm(d)} · 走路約 ${fmtMins(walkMinutes(d))}` };
    if (d <= 60 && m.kmh) {
      // 3 公里內順便列出走路要多久，方便決定要不要走過去
      return { d, info: `${icon(m.icon, 'xs')} ${fmtKm(d)} · ${m.ride}約 ${fmtMins(rideMinutes(d, m))}${d <= 3 ? `<span class="leg-alt">（走路 ${fmtMins(walkMinutes(d))}）</span>` : ''}` };
    }
    if (d <= 60) return { d, info: `${icon('bus', 'xs')} ${fmtKm(d)} · 建議搭車` };
    if (d <= 300) return { d, info: `${icon('car', 'xs')} ${fmtKm(d)} · 長途移動` };
    return { d, plane: true, info: `${icon('plane', 'xs')} ${fmtKm(d)} · 搭飛機` };
  }
  if ([a, b].some((p) => !ok(p) && (resolvePending(p) || (geoQuery(p) && !geoMissed(p) && geoState[geoKey(p)] !== 'miss')))) {
    return { d, info: `${icon('loader-circle', 'xs spin')} 計算距離中…` };
  }
  const miss = [a, b].find((p) => !ok(p));
  return { d, info: `<span class="leg-unknown" data-act="plan-edit" data-id="${esc(miss.id)}">${icon('triangle-alert', 'xs')} 找不到「${esc(geoQuery(miss) || miss.title)}」的位置，點這裡貼上 Google 地圖連結或填完整地址</span>` };
}
function legHtml(a, b, note = '') {
  const r = legInfo(a, b);
  if (r.plane) return `<li class="tl-leg"><span class="leg-info">${r.info}</span></li>`;
  return `<li class="tl-leg"><span class="leg-info">${r.info}${note}</span><a class="leg-link" href="${dirUrl(a, b, legMode(r.d))}" target="_blank" rel="noopener">${icon('route', 'xs')} 路線</a></li>`;
}

/* ---------- 同一時段的多個選項（備選行程） ---------- */
// 有相同 group 的行程合成一張「N 選 1」卡片；chosen = 最後決定的那個
const LETTERS = 'ABCDEFGH';
const pickLabel = (n) => `${['', '', '二', '三', '四', '五', '六'][n] || `${n} `}選一`;
function buildUnits(list) {
  const units = [];
  const byGroup = new Map();
  for (const p of list) {
    if (p.group) {
      let u = byGroup.get(p.group);
      if (!u) { u = { opts: [] }; byGroup.set(p.group, u); units.push(u); }
      u.opts.push(p);
    } else units.push({ opts: [p] });
  }
  for (const u of units) {
    u.opts.sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
    u.multi = u.opts.length > 1;
    u.chosen = u.multi ? u.opts.find((o) => o.chosen) || null : u.opts[0];
    u.rep = u.chosen || u.opts[0];   // 算距離用：選好的那個，還沒選就先用 A
  }
  return units;
}
const groupMembers = (p) => (p.group ? S.data.plans.filter((o) => o.group === p.group) : [p]);
function sortPlans(arr) {
  return [...arr].sort((a, b) => (a.time || '99').localeCompare(b.time || '99') || (a.createdAt || 0) - (b.createdAt || 0));
}
function plansTab() {
  const t = S.trip;
  const days = tripDays(t);
  const today = todayStr();
  const unsched = S.data.plans.filter((p) => !p.day || !days.includes(p.day));
  if (!S.day || (S.day !== 'none' && !days.includes(S.day)) || (S.day === 'none' && !unsched.length)) {
    S.day = days.includes(today) ? today : days[0] || 'none';
  }
  const list = sortPlans(S.day === 'none' ? unsched : S.data.plans.filter((p) => p.day === S.day));
  const idx = days.indexOf(S.day);
  // 先處理這天，再處理其他天：短網址先解析出精準座標，沒有的再用名稱估算
  const ordered = [...list, ...S.data.plans.filter((p) => !list.includes(p))];
  // 需要目的地中心點來判斷「查到的位置合不合理」
  if (tripCity(t) && !(tripCity(t) in cityResolved)) tripCenter(t).then((c) => { if (c) scheduleRender(); });
  queueResolve(ordered);
  queueGeocode(ordered);
  const units = buildUnits(list);
  const places = units.map((u) => ptQuery(u.rep)).filter(Boolean);
  let routeUrl = '';
  if (places.length >= 2) {
    const mid = places.slice(1, -1).slice(0, 8);
    routeUrl = `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(places[0])}&destination=${encodeURIComponent(places.at(-1))}${mid.length ? `&waypoints=${encodeURIComponent(mid.join('|'))}` : ''}&travelmode=${tripMode().gmode}`;
  }
  let total = 0;
  let legs = 0;
  const rows = [];
  units.forEach((u, i) => {
    const prev = i ? units[i - 1] : null;
    if (prev) {
      // 飛機那種長途移動不算進「景點間距離」
      const good = (x) => hasGeo(x) && !suspectGeo(x);
      if (good(prev.rep) && good(u.rep) && distKm(prev.rep, u.rep) <= 60) { total += distKm(prev.rep, u.rep); legs++; }
      // 還沒決定的選項卡片：每個選項各自顯示「從上一站」的距離，就不另外畫一行
      if (!(u.multi && !u.chosen)) {
        const note = prev.multi && !prev.chosen ? `<span class="leg-alt">（先以選項 A 估算）</span>` : '';
        rows.push(legHtml(prev.rep, u.rep, note));
      }
    }
    // 同一時間有好幾個獨立行程：在第一個上面放「做成二選一」按鈕
    const loose = (x) => x && !x.multi && x.rep.time && !x.rep.sameOk;
    if (loose(u) && !(loose(prev) && prev.rep.time === u.rep.time)) {
      const same = [];
      for (let j = i; j < units.length && loose(units[j]) && units[j].rep.time === u.rep.time; j++) same.push(units[j].rep);
      if (same.length > 1) rows.push(mergeBar(same));
    }
    rows.push(u.multi ? groupItem(u, prev?.rep) : planItem(u.rep));
  });
  return `
  <div class="day-strip" id="day-strip">
    ${days.map((d, i) => {
      const n = S.data.plans.filter((p) => p.day === d).length;
      return `<button class="day-chip ${d === S.day ? 'active' : ''} ${d === today ? 'today' : ''}" data-act="day" data-day="${d}"><small>D${i + 1}</small><b>${fmtD(d)}</b><small>${wk(d)}</small>${n ? `<i>${n}</i>` : ''}</button>`;
    }).join('')}
    ${unsched.length ? `<button class="day-chip ${S.day === 'none' ? 'active' : ''}" data-act="day" data-day="none"><small>未排定</small><b>${unsched.length}</b><small>項</small></button>` : ''}
  </div>
  <div class="day-head">
    <div><h2>${S.day === 'none' ? '未排定' : `Day ${idx + 1}`}</h2><p class="muted">${S.day === 'none' ? '還沒決定哪天去' : `${parseD(S.day).getMonth() + 1} 月 ${parseD(S.day).getDate()} 日 ${wk(S.day)}${S.day === today ? ' · 今天' : ''}`}${legs ? ` · 景點間共約 ${fmtKm(total)}` : ''}</p></div>
    <div class="day-actions">
      ${S.data.plans.some((p) => p.day && p.time) ? `<button class="chip-btn" data-act="delay">${icon('clock')} 調整時間</button>` : ''}
      ${routeUrl ? `<a class="chip-btn" href="${routeUrl}" target="_blank" rel="noopener">${icon('navigation')} 當天路線</a>` : ''}
    </div>
  </div>
  ${list.length ? `<ol class="timeline">${rows.join('')}</ol>
    ${list.length > 1 ? `<p class="leg-note">以「<button class="link-inline" data-act="trip-edit">${tripMode().label}</button>」估算，${tripMode().kmh ? `${tripMode().walkMax} 公里內算走路，` : ''}時間為粗估；實際路線請點「路線」用 Google 地圖查看 · 地點座標 © OpenStreetMap</p>` : ''}`
    : empty('map', '這天還沒有安排', '點右下角 ＋ 新增，或從「清單 › 想去」排進來')}`;
}
function planItem(p) {
  const cat = PLAN_CATS[p.cat] || PLAN_CATS.other;
  return `
  <li class="tl-item ${p.done ? 'done' : ''}">
    <div class="tl-time">${esc(p.time || '')}</div>
    <div class="tl-dot" style="--cc:${cat[2]}">${icon(cat[0])}</div>
    <div class="tl-card" data-act="plan-edit" data-id="${esc(p.id)}">
      <div class="tl-main">
        <h4>${esc(p.title)}</h4>
        ${safeUrl(p.link) || p.place ? `<a class="place" href="${esc(safeUrl(p.link) || mapsSearch(p.place))}" target="_blank" rel="noopener">${icon('map-pin', 'xs')} ${esc(p.place || '開啟 Google 地圖')}${safeUrl(p.link) ? icon('external-link', 'xs') : ''}</a>` : ''}
        ${p.note ? `<p class="note">${esc(p.note)}</p>` : ''}
        ${p.day ? `<button class="opt-add" data-act="opt-add" data-id="${esc(p.id)}">${icon('split', 'xs')} 加備選</button>` : ''}
      </div>
      <button class="check ${p.done ? 'on' : ''}" data-act="plan-done" data-id="${esc(p.id)}" aria-label="${p.done ? '標記為未完成' : '標記為完成'}">${icon('check')}</button>
    </div>
  </li>`;
}
// 同時間的獨立行程上方的提示列
function mergeBar(same) {
  const ids = same.map((p) => p.id).join(',');
  return `<li class="tl-merge">
    <span class="merge-text">${icon('split', 'xs')} ${esc(same[0].time)} 有 ${same.length} 個行程同時間</span>
    <span class="merge-btns">
      <button class="chip-btn" data-act="opt-merge" data-ids="${esc(ids)}">${icon('split')} 做成${pickLabel(same.length)}</button>
      <button class="merge-skip" data-act="opt-same-ok" data-ids="${esc(ids)}">不用</button>
    </span>
  </li>`;
}
// 「N 選 1」卡片：選項左右並排（可滑動），每張下面有「選這個」按鈕
function groupItem(u, prevRep) {
  const decided = !!u.chosen;
  const first = u.opts[0];
  const cat = PLAN_CATS[u.rep.cat] || PLAN_CATS.other;
  return `
  <li class="tl-item group ${decided && u.chosen.done ? 'done' : ''}">
    <div class="tl-time">${esc(first.time || '')}</div>
    <div class="tl-dot" style="--cc:${decided ? cat[2] : '#7d6b9e'}">${icon(decided ? cat[0] : 'split')}</div>
    <div class="tl-card opt-card">
      <div class="opt-head">
        <span class="opt-badge ${decided ? 'ok' : ''}">${icon(decided ? 'check' : 'split', 'xs')} ${decided ? `已決定：${esc(u.chosen.title)}` : `${pickLabel(u.opts.length)} · 還沒決定`}</span>
        ${decided ? `<button class="check ${u.chosen.done ? 'on' : ''}" data-act="plan-done" data-id="${esc(u.chosen.id)}" aria-label="${u.chosen.done ? '標記為未完成' : '標記為完成'}">${icon('check')}</button>`
          : '<span class="opt-swipe">左右滑動比較</span>'}
      </div>
      <ol class="opts" data-hscroll="${esc(first.group || first.id)}">${u.opts.map((p, i) => {
        const c = PLAN_CATS[p.cat] || PLAN_CATS.other;
        const leg = prevRep ? legInfo(prevRep, p) : null;
        const on = p === u.chosen;
        return `
        <li class="opt ${on ? 'chosen' : ''} ${decided && !on ? 'faded' : ''}">
          <div class="opt-main" data-act="plan-edit" data-id="${esc(p.id)}">
            <div class="opt-top"><span class="opt-letter">${on ? icon('check', 'xs') : LETTERS[i]}</span><span class="opt-cat" style="--cc:${c[2]}">${icon(c[0], 'xs')} ${c[1]}</span></div>
            <h4>${esc(p.title)}</h4>
            ${safeUrl(p.link) || p.place ? `<a class="place" href="${esc(safeUrl(p.link) || mapsSearch(p.place))}" target="_blank" rel="noopener">${icon('map-pin', 'xs')} ${esc(p.place || '開啟 Google 地圖')}${safeUrl(p.link) ? icon('external-link', 'xs') : ''}</a>` : ''}
            ${p.note ? `<p class="note">${esc(p.note)}</p>` : ''}
            ${leg ? `<p class="opt-leg">從上一站：${leg.info}</p>` : ''}
          </div>
          <button class="opt-choose ${on ? 'on' : ''}" data-act="opt-pick" data-id="${esc(p.id)}" aria-pressed="${on}">${on ? `${icon('check', 'sm')} 已決定` : '選這個'}</button>
        </li>`;
      }).join('')}
        <li class="opt opt-new"><button data-act="opt-add" data-id="${esc(first.id)}">${icon('plus')}<span>再加一個選項</span></button></li>
      </ol>
    </div>
  </li>`;
}
// 把同時間的幾個行程合成一組
function mergeOptions(ids) {
  const list = ids.map((id) => findItem('plans', id)).filter(Boolean);
  if (list.length < 2) return;
  const group = list[0].id;
  list.forEach((p) => saveItem('plans', p.id, { group, chosen: false, sameOk: false }));
  toast(`已做成${pickLabel(list.length)}，左右滑動比較後按「選這個」`);
}

/* ---------- 記帳 ---------- */
function toHome(amount, cur) {
  const home = S.trip.currency || 'TWD';
  if (!cur || cur === home) return +amount || 0;
  const r = S.trip.rates?.[cur];
  return r ? (+amount || 0) / r : null;
}
function calcMoney() {
  const t = S.trip;
  const home = t.currency || 'TWD';
  let sum = 0; let missing = 0;
  const byCat = {}; const paid = {}; const owe = {};
  for (const x of S.data.expenses) {
    const v = toHome(x.amount, x.currency);
    if (v == null) { missing++; continue; }
    sum += v;
    byCat[x.cat] = (byCat[x.cat] || 0) + v;
    paid[x.payer] = (paid[x.payer] || 0) + v;
    const split = x.split?.length ? x.split : t.members;
    split.forEach((u) => { owe[u] = (owe[u] || 0) + v / split.length; });
  }
  const net = {};
  new Set([...t.members, ...Object.keys(paid), ...Object.keys(owe)]).forEach((u) => { net[u] = (paid[u] || 0) - (owe[u] || 0); });
  return { sum, missing, byCat, paid, net, home };
}
function settlements(net) {
  const cred = []; const debt = [];
  Object.entries(net).forEach(([u, v]) => { if (v > 0.5) cred.push({ u, v }); else if (v < -0.5) debt.push({ u, v: -v }); });
  cred.sort((a, b) => b.v - a.v); debt.sort((a, b) => b.v - a.v);
  const out = []; let i = 0; let j = 0;
  while (i < debt.length && j < cred.length) {
    const a = Math.min(debt[i].v, cred[j].v);
    out.push({ from: debt[i].u, to: cred[j].u, amt: a });
    debt[i].v -= a; cred[j].v -= a;
    if (debt[i].v < 0.5) i++;
    if (cred[j].v < 0.5) j++;
  }
  return out;
}
const usedForeign = () => {
  const home = S.trip.currency || 'TWD';
  return [...new Set(S.data.expenses.map((x) => x.currency).filter((c) => c && c !== home))];
};
function moneyTab() {
  const t = S.trip;
  const m = calcMoney();
  const home = m.home;
  const budget = +t.budget || 0;
  const pct = budget ? Math.round(m.sum / budget * 100) : 0;
  const settle = settlements(m.net);
  const foreign = usedForeign();
  const groups = {};
  S.data.expenses.forEach((x) => { (groups[x.date || ''] ||= []).push(x); });
  const dates = Object.keys(groups).sort((a, b) => b.localeCompare(a));
  const cats = Object.entries(m.byCat).sort((a, b) => b[1] - a[1]);
  return `
  <section class="card money-summary">
    <p class="muted">總支出（${home}）</p>
    <div class="big-money">${fmtMoney(m.sum, home)}</div>
    ${budget ? `<div class="bar ${pct > 100 ? 'over' : ''}"><i style="width:${Math.min(100, pct)}%"></i></div>
      <p class="muted small">預算 ${fmtMoney(budget, home)} · ${pct > 100 ? `超出 ${fmtMoney(m.sum - budget, home)}` : `還剩 ${fmtMoney(budget - m.sum, home)}`}</p>` : ''}
    ${m.missing ? `<p class="warn">${icon('triangle-alert', 'xs')} 有 ${m.missing} 筆外幣缺少匯率，暫未計入。<button class="link-inline" data-act="rates-fetch">自動抓匯率</button></p>` : ''}
    <div class="paid-row">${t.members.map((u) => `<div class="paid">${avatar(memberInfo(u), 'sm')}<small>${esc(memberLabel(u))} 付了</small><b>${fmtMoney(m.paid[u] || 0, home)}</b></div>`).join('')}</div>
  </section>

  <section class="card">
    <div class="card-head">${h3('handshake', '結算')}</div>
    ${settle.length ? settle.map((s) => `<div class="settle"><span>${esc(memberLabel(s.from))}</span><span class="arrow">${icon('arrow-right', 'sm')}</span><span>${esc(memberLabel(s.to))}</span><b>${fmtMoney(s.amt, home)}</b></div>`).join('')
      : `<p class="muted">${S.data.expenses.length ? '帳目已平衡，不用互相轉帳' : '記帳後會自動算出誰該給誰多少'}</p>`}
  </section>

  ${cats.length ? `
  <section class="card">
    <div class="card-head">${h3('chart-pie', '花費分類')}</div>
    <ul class="cat-bars">${cats.map(([k, v]) => {
      const cat = EXP_CATS[k] || EXP_CATS.other;
      return `<li style="--cc:${cat[2]}"><span class="cat-name">${icon(cat[0], 'sm')}${cat[1]}</span><div class="bar thin"><i style="width:${m.sum ? v / m.sum * 100 : 0}%"></i></div><b>${fmtMoney(v, home)}</b></li>`;
    }).join('')}</ul>
  </section>` : ''}

  <section class="card rates-card">
    <div class="card-head">${h3('arrow-right-left', '匯率')}
      <div class="row-btns"><button class="chip-btn" data-act="rates-fetch">${icon('refresh-cw')} 更新</button><button class="chip-btn" data-act="rates-edit">${icon('pencil')} 手動</button></div></div>
    ${foreign.length ? `<p class="rates-line">${foreign.map((c) => `1 ${home} = <b>${t.rates?.[c] ?? '?'}</b> ${c}`).join('　')}</p>${t.ratesAt ? `<p class="muted small">更新於 ${esc(t.ratesAt)}</p>` : ''}`
      : '<p class="muted small">記外幣花費時會自動抓最新匯率，換算回主要貨幣</p>'}
  </section>

  ${dates.length ? dates.map((d) => {
    const items = groups[d].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    const dayTotal = items.reduce((s, x) => s + (toHome(x.amount, x.currency) || 0), 0);
    return `<h4 class="group-title"><span>${d ? `${fmtD(d)} ${wk(d)}` : '未填日期'}</span><span>${fmtMoney(dayTotal, home)}</span></h4>
      <ul class="card exp-list">${items.map(expRow).join('')}</ul>`;
  }).join('') : empty('receipt', '還沒有任何花費', '點右下角「記一筆」，連機票飯店也可以先記')}`;
}
function expRow(x) {
  const home = S.trip.currency || 'TWD';
  const cat = EXP_CATS[x.cat] || EXP_CATS.other;
  const v = toHome(x.amount, x.currency);
  const split = x.split?.length ? x.split : S.trip.members;
  const splitLabel = split.length === S.trip.members.length && S.trip.members.length > 1 ? '平分'
    : split.length === 1 ? (split[0] === x.payer ? '個人' : `幫${memberLabel(split[0])}付`) : split.map(memberLabel).join('、');
  return `
  <li class="exp" data-act="exp-edit" data-id="${esc(x.id)}">
    ${tile(cat)}
    <div class="exp-main"><b>${esc(x.title || cat[1])}</b><small>${esc(memberLabel(x.payer))} 付 · ${esc(splitLabel)}${x.note ? ` · ${esc(x.note)}` : ''}</small></div>
    <div class="exp-amt"><b>${fmtMoney(x.amount, x.currency || home)}</b>${x.currency && x.currency !== home ? `<small>${v == null ? '缺匯率' : `≈ ${fmtMoney(v, home)}`}</small>` : ''}</div>
  </li>`;
}
async function fetchRates(silent) {
  const t = S.trip;
  const home = t.currency || 'TWD';
  try {
    const j = await fetch(`https://open.er-api.com/v6/latest/${home}`).then((r) => r.json());
    if (j.result !== 'success') throw new Error('rates');
    const fresh = {};
    CURRENCIES.forEach((c) => { if (c !== home && j.rates[c]) fresh[c] = +(+j.rates[c]).toPrecision(5); });
    const rates = silent ? { ...fresh, ...(S.trip.rates || {}) } : { ...(S.trip.rates || {}), ...fresh };
    run(store.updateTrip(t.id, { rates, ratesAt: todayStr() }));
    if (!silent) toast('匯率已更新');
  } catch {
    if (!silent) toast('匯率更新失敗，請改用手動設定');
  }
}

/* ---------- 清單 ---------- */
function listsTab() {
  return `
  <div class="segmented">${[['packing', 'luggage', '行李清單'], ['wishes', 'map-pin', '想去清單']].map(([k, ic, l]) =>
    `<button data-act="seg" data-seg="${k}" class="${S.listSeg === k ? 'active' : ''}">${icon(ic, 'sm')}${l}</button>`).join('')}</div>
  ${S.listSeg === 'wishes' ? wishesView() : packingView()}`;
}
function packingView() {
  const t = S.trip;
  const f = S.packFilter;
  const items = S.data.packing.filter((p) => f === 'all' || (f === 'shared' ? !p.owner : p.owner === f));
  const done = items.filter((p) => p.done).length;
  const pct = items.length ? Math.round(done / items.length * 100) : 0;
  const filters = [['all', '全部'], ...t.members.map((u) => [u, memberLabel(u)]), ['shared', '共用']];
  return `
  <form class="quick-add" data-form="pack-add">
    <input id="pack-quick" name="name" placeholder="新增要帶的東西…" autocomplete="off" enterkeyhint="done" maxlength="60">
    <select name="cat" id="pack-cat" aria-label="分類">${PACK_CATS.map((c) => `<option ${c === S.packCat ? 'selected' : ''}>${c}</option>`).join('')}</select>
    <button class="icon-btn primary" aria-label="新增">${icon('plus')}</button>
  </form>
  <div class="filter-row">${filters.map(([k, l]) => `<button class="pill ${f === k ? 'active' : ''}" data-act="pack-filter" data-f="${esc(k)}">${esc(l)}</button>`).join('')}</div>
  ${items.length ? `
    <div class="progress-line"><div class="bar"><i style="width:${pct}%"></i></div><span>${done}/${items.length}</span>${pct === 100 ? `<span class="all-done">${icon('party-popper', 'sm')}</span>` : ''}</div>
    ${PACK_CATS.map((c) => {
      const g = items.filter((p) => (PACK_CATS.includes(p.cat) ? p.cat : '其他') === c)
        .sort((a, b) => (a.done - b.done) || (a.createdAt || 0) - (b.createdAt || 0));
      return g.length ? `<section class="card list-card"><h4>${icon(PACK_ICONS[c], 'xs')} ${c}</h4><ul>${g.map(packRow).join('')}</ul></section>` : '';
    }).join('')}
    <div class="list-actions"><button class="ghost-btn" data-act="pack-template">${icon('sparkles', 'sm')} 套用常用清單</button><button class="ghost-btn" data-act="pack-reset">${icon('refresh-cw', 'sm')} 全部取消勾選</button></div>`
    : `${empty('luggage', '清單是空的', '在上面輸入要帶的東西')}<button class="btn soft block" data-act="pack-template">${icon('sparkles')} 一鍵套用常用行李清單</button>`}`;
}
function packRow(p) {
  return `
  <li class="pack ${p.done ? 'done' : ''}">
    <button class="check ${p.done ? 'on' : ''}" data-act="pack-toggle" data-id="${esc(p.id)}" aria-label="${p.done ? '取消勾選' : '勾選'}">${icon('check')}</button>
    <span class="pack-name" data-act="pack-edit" data-id="${esc(p.id)}">${esc(p.name)}${(+p.qty || 1) > 1 ? ` <em>×${+p.qty}</em>` : ''}</span>
    <span class="tag ${p.owner ? '' : 'shared'}">${p.owner ? esc(memberLabel(p.owner)) : '共用'}</span>
  </li>`;
}
function wishesView() {
  const w = S.data.wishes;
  if (!w.length) return empty('map-pin', '還沒有想去的地方', '看到 IG、部落格推薦的店，先丟進來，之後再排進行程');
  return Object.entries(WISH_TYPES).map(([k, def]) => {
    const g = w.filter((x) => (WISH_TYPES[x.type] ? x.type : 'other') === k).sort((a, b) => (a.done - b.done) || (a.createdAt || 0) - (b.createdAt || 0));
    if (!g.length) return '';
    return `<section class="card list-card"><h4 style="--cc:${def[2]}">${icon(def[0], 'xs')} ${def[1]}</h4><ul>${g.map((x) => `
      <li class="wish ${x.done ? 'done' : ''}">
        <div class="wish-main" data-act="wish-edit" data-id="${esc(x.id)}">
          <b>${esc(x.name)}</b>
          ${x.note ? `<small>${esc(x.note)}</small>` : ''}
          ${x.planned ? '<span class="tag ok">已排入行程</span>' : ''}${x.done ? '<span class="tag">去過了</span>' : ''}
        </div>
        <a class="icon-btn sm" href="${esc(safeUrl(x.link) || mapsSearch(`${x.name} ${S.trip.destination || ''}`))}" target="_blank" rel="noopener" aria-label="開啟地圖或連結">${icon(safeUrl(x.link) ? 'link' : 'map-pin')}</a>
        <button class="icon-btn sm" data-act="wish-plan" data-id="${esc(x.id)}" aria-label="排進行程">${icon('calendar-plus')}</button>
      </li>`).join('')}</ul></section>`;
  }).join('');
}

/* ---------- 更多 ---------- */
function sortBookings(arr) {
  return [...arr].sort((a, b) => `${a.date || '9999'}${a.time || ''}`.localeCompare(`${b.date || '9999'}${b.time || ''}`));
}
function bookRow(b) {
  const type = BOOK_TYPES[b.type] || BOOK_TYPES.other;
  const link = safeUrl(b.link);
  return `
  <li class="book" data-act="book-edit" data-id="${esc(b.id)}">
    ${tile(type)}
    <div class="book-main">
      <b>${esc(b.title)}</b>
      <small>${b.date ? `${fmtD(b.date)} ${wk(b.date)} ${esc(b.time || '')}` : '未填日期'}${b.place ? ` · ${esc(b.place)}` : ''}</small>
      ${b.code ? `<button class="code" data-act="copy" data-text="${esc(b.code)}">${esc(b.code)} ${icon('copy', 'xs')}</button>` : ''}
    </div>
    ${link ? `<a class="icon-btn sm" href="${esc(link)}" target="_blank" rel="noopener" aria-label="開啟連結">${icon('link')}</a>` : ''}
  </li>`;
}
function moreTab() {
  const t = S.trip;
  const owner = t.ownerId === me();
  const books = sortBookings(S.data.bookings);
  return `
  <section class="card">
    <div class="card-head">${h3('ticket', '預訂資訊')}<button class="chip-btn" data-act="book-new">${icon('plus')} 新增</button></div>
    ${books.length ? `<ul class="book-list">${books.map(bookRow).join('')}</ul>` : '<p class="muted">機票、飯店、車票的訂位代號都放這裡，到櫃檯不用再翻信箱</p>'}
  </section>

  <section class="card">
    <div class="card-head">${h3('users', '旅伴')}<button class="chip-btn" data-act="invite">${icon('share-2')} 邀請</button></div>
    <ul class="member-list">${t.members.map((u) => `<li>${avatar(memberInfo(u))}<div><b>${esc(t.memberInfo?.[u]?.name || '旅伴')}${u === me() ? '（我）' : ''}</b><small>${u === t.ownerId ? '建立者' : '旅伴'}</small></div></li>`).join('')}</ul>
    ${t.members.length < 2 ? '<p class="muted small">把邀請連結傳給另一半，用 Google 登入後就能一起編輯、即時同步</p>' : ''}
  </section>

  <section class="card menu">
    ${h3('settings', '設定')}
    <button class="menu-row" data-act="trip-edit">${icon('pencil')}<span>編輯旅程資訊</span>${icon('chevron-right', 'sm chev')}</button>
    <button class="menu-row" data-act="rates-edit">${icon('arrow-right-left')}<span>匯率設定</span>${icon('chevron-right', 'sm chev')}</button>
    <div class="menu-row static"><span>外觀</span>${themeSegmented()}</div>
    <button class="menu-row" data-act="signout">${icon('log-out')}<span>登出</span>${icon('chevron-right', 'sm chev')}</button>
  </section>

  <button class="danger-btn" data-act="${owner ? 'trip-delete' : 'trip-leave'}">${owner ? '刪除這趟旅程' : '離開這趟旅程'}</button>
  <p class="foot-note">${isDemo ? `${icon('flask-conical', 'xs')} 示範模式 · 資料只存在這台裝置` : `${icon('cloud-check', 'xs')} 資料即時同步 · 沒網路也能查看`}</p>`;
}

/* ================================================================== */
/* 底部表單（Bottom sheet）                                              */
/* ================================================================== */
const sheetRoot = $('#sheet-root');
let sheetCfg = null;
const field = (label, html, cls = '') => `<label class="field ${cls}"><span class="field-label">${label}</span>${html}</label>`;
const fieldset = (label, html) => `<div class="field"><span class="field-label">${label}</span>${html}</div>`;
const chips = (name, map, cur) => `<div class="chips">${Object.entries(map).map(([k, [ic, l]]) =>
  `<label class="chip"><input type="radio" name="${name}" value="${k}" ${k === cur ? 'checked' : ''}><span>${icon(ic, 'sm')}${l}</span></label>`).join('')}</div>`;
const memberChips = (name, type, selected, extra = []) => `<div class="chips">${[...extra, ...S.trip.members.map((u) => [u, memberLabel(u)])].map(([k, l]) =>
  `<label class="chip"><input type="${type}" name="${name}" value="${esc(k)}" ${selected.includes(k) ? 'checked' : ''}><span>${esc(l)}</span></label>`).join('')}</div>`;

function openSheet(cfg) {
  sheetCfg = cfg;
  sheetRoot.innerHTML = `
    <div class="sheet-backdrop" data-act="sheet-close"></div>
    <form class="sheet" role="dialog" aria-modal="true" aria-label="${esc(cfg.title)}">
      <div class="sheet-handle"></div>
      <div class="sheet-head"><h3>${esc(cfg.title)}</h3><button type="button" class="icon-btn" data-act="sheet-close" aria-label="關閉">${icon('x')}</button></div>
      <div class="sheet-body">${cfg.body}</div>
      ${cfg.onSubmit || cfg.onDelete ? `<div class="sheet-foot">
        ${cfg.onDelete ? `<button type="button" class="btn danger-ghost" data-act="sheet-delete">${cfg.deleteLabel || '刪除'}</button>` : ''}
        ${cfg.onSubmit ? `<button type="submit" class="btn ${cfg.danger ? 'danger' : 'primary'}">${cfg.submitLabel || '儲存'}</button>` : ''}
      </div>` : ''}
    </form>`;
  document.body.classList.add('lock');
  const show = () => sheetRoot.classList.add('open');
  requestAnimationFrame(show);
  setTimeout(show, 30);
  const form = $('.sheet', sheetRoot);
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (cfg.onSubmit(new FormData(form), form) !== false) closeSheet();
  });
  cfg.onOpen?.(form);
}
function closeSheet() {
  sheetRoot.classList.remove('open');
  document.body.classList.remove('lock');
  sheetCfg = null;
  setTimeout(() => { if (!sheetCfg) sheetRoot.innerHTML = ''; }, 280);
}
function confirmSheet(title, text, okLabel, fn) {
  openSheet({ title, body: `<p class="confirm-text">${text}</p>`, submitLabel: okLabel, danger: true, onSubmit: () => { fn(); } });
}

const tripId = () => S.trip.id;
const saveItem = (coll, id, data) => run(id ? store.updateItem(tripId(), coll, id, data) : store.addItem(tripId(), coll, { ...data, by: me() }));
const findItem = (coll, id) => S.data[coll].find((x) => x.id === id);

/* ---------- 旅程表單 ---------- */
function tripSheet(t) {
  const isNew = !t;
  const v = t || { icon: 'plane', color: COVERS[S.trips.length % COVERS.length], currency: 'TWD' };
  const curIcon = TRIP_ICONS.includes(v.icon) ? v.icon : 'plane';
  openSheet({
    title: isNew ? '新增旅程' : '編輯旅程',
    submitLabel: isNew ? '建立旅程' : '儲存',
    body: `
      ${field('旅程名稱', `<input name="name" required maxlength="40" value="${esc(v.name)}" placeholder="例如：京都賞楓 4 日">`)}
      ${field('目的地', `<input name="destination" maxlength="40" value="${esc(v.destination)}" placeholder="例如：京都">`)}
      <div class="row">
        ${field('出發日', `<input type="date" name="startDate" required value="${esc(v.startDate)}">`)}
        ${field('回程日', `<input type="date" name="endDate" required value="${esc(v.endDate)}">`)}
      </div>
      ${fieldset('圖示', `<div class="chips icon-chips">${TRIP_ICONS.map((n) => `<label class="chip"><input type="radio" name="icon" value="${n}" ${n === curIcon ? 'checked' : ''}><span>${icon(n)}</span></label>`).join('')}</div>`)}
      ${fieldset('封面顏色', `<div class="swatches">${COVERS.map((c) => `<label class="swatch" style="--c:${c}"><input type="radio" name="color" value="${c}" ${c === v.color ? 'checked' : ''}><span></span></label>`).join('')}</div>`)}
      <div class="row">
        ${field('主要貨幣', `<select name="currency">${CURRENCIES.map((c) => `<option ${c === v.currency ? 'selected' : ''}>${c}</option>`).join('')}</select>`)}
        ${field('總預算（選填）', `<input type="number" name="budget" inputmode="numeric" min="0" step="any" value="${esc(v.budget || '')}" placeholder="0">`)}
      </div>
      ${fieldset('主要交通（用來估算景點之間要多久）', chips('mode', Object.fromEntries(Object.entries(TRAVEL_MODES).map(([k, m]) => [k, [m.icon, m.label]])), TRAVEL_MODES[v.mode] ? v.mode : 'scooter'))}
      ${field('天氣城市（選填）', `<input name="weatherCity" maxlength="40" value="${esc(v.weatherCity)}" placeholder="抓不到天氣時填英文，例如 Kyoto">`)}`,
    onOpen(form) {
      form.startDate.addEventListener('change', () => {
        if (!form.endDate.value || form.endDate.value < form.startDate.value) form.endDate.value = form.startDate.value;
      });
    },
    onSubmit(fd) {
      const data = {
        name: fd.get('name').trim(), destination: fd.get('destination').trim(),
        startDate: fd.get('startDate'), endDate: fd.get('endDate'),
        icon: fd.get('icon') || 'plane', color: fd.get('color') || COVERS[0],
        currency: fd.get('currency'), budget: +fd.get('budget') || 0, weatherCity: fd.get('weatherCity').trim(),
        mode: TRAVEL_MODES[fd.get('mode')] ? fd.get('mode') : 'scooter',
      };
      if (!data.name) { toast('請輸入旅程名稱'); return false; }
      if (data.endDate < data.startDate) { toast('回程日不能早於出發日'); return false; }
      if (isNew) {
        const u = S.user;
        const id = store.newTripId();
        run(store.setTrip(id, {
          ...data, ownerId: u.uid, members: [u.uid],
          memberInfo: { [u.uid]: { name: u.name, photo: u.photo, email: u.email } },
          rates: {}, createdAt: Date.now(),
        }));
        location.hash = `#/trip/${id}`;
        toast('旅程建立好了');
      } else {
        const currencyChanged = data.currency !== (t.currency || 'TWD');
        if (currencyChanged) data.rates = {};
        run(store.updateTrip(t.id, data));
        if (currencyChanged) { S.trip = { ...S.trip, ...data }; fetchRates(true); }
        toast('已儲存');
      }
    },
  });
}

/* ---------- Google 地圖連結欄位 ---------- */
const linkHint = (parsed) => {
  if (!parsed.url) return '在 Google 地圖按「分享」→「複製連結」，回來按「貼上」，名稱和地點會自動填好';
  if (parsed.lat != null) return `${icon('check', 'xs')} 已抓到座標，可以計算景點距離`;
  if (isShortMapsUrl(parsed.url)) return '短網址抓不到座標，會用「地點」名稱估算距離（填越完整越準）';
  return '這個連結沒有座標，會用「地點」名稱估算距離';
};
const linkField = (value) => fieldset('Google 地圖連結', `
  <div class="input-btn">
    <input name="link" inputmode="url" autocomplete="off" value="${esc(value)}" placeholder="貼上 Google 地圖連結">
    <button type="button" class="chip-btn" data-act="paste-link">${icon('clipboard-paste')} 貼上</button>
  </div>
  <small class="field-hint ${parseMapsText(value).lat != null ? 'ok' : ''}" data-link-hint>${linkHint(parseMapsText(value))}</small>`);
// 連結欄位有變動時：只留下網址，並把名稱自動填進空白的欄位
function bindLinkField(form, nameFields) {
  const input = form.elements.link;
  const hint = form.querySelector('[data-link-hint]');
  const update = () => {
    const parsed = parseMapsText(input.value);
    if (parsed.url && input.value.trim() !== parsed.url) input.value = parsed.url;
    if (parsed.name) nameFields.forEach((n) => { if (form.elements[n] && !form.elements[n].value.trim()) form.elements[n].value = parsed.name; });
    hint.innerHTML = linkHint(parsed);
    hint.classList.toggle('ok', parsed.lat != null);
  };
  input.addEventListener('input', update);
  input.addEventListener('change', update);
}
async function pasteLink(el) {
  const input = el.closest('form')?.elements.link;
  if (!input) return;
  try {
    const text = await navigator.clipboard.readText();
    if (!/https?:\/\//.test(text)) { toast('剪貼簿裡沒有連結，先到 Google 地圖按「分享 → 複製連結」'); return; }
    input.value = text;
    input.dispatchEvent(new Event('input'));
    toast('已貼上連結');
  } catch {
    input.focus();
    toast('瀏覽器不讓網頁讀剪貼簿，請長按輸入框選「貼上」');
  }
}

/* ---------- 行程表單 ---------- */
// altOf：新增成某個行程的備選（同一時段 N 選一）
function planSheet(p = {}, { altOf } = {}) {
  const days = tripDays(S.trip);
  const defDay = p.id ? (p.day || '') : altOf ? (altOf.day || '') : (S.day && S.day !== 'none' ? S.day : '');
  const defTime = p.id ? p.time : altOf ? altOf.time : '';
  const siblings = p.id && p.group ? groupMembers(p).filter((o) => o.id !== p.id) : [];
  const altCount = altOf ? groupMembers(altOf).length + 1 : 0;
  openSheet({
    title: p.id ? '編輯行程' : altOf ? '新增備選行程' : '新增行程',
    body: `
      ${altOf ? `<p class="opt-hint">${icon('split', 'xs')} 跟「${esc(altOf.title)}」放在同一個時段，變成${pickLabel(altCount)}，之後再決定要去哪個。</p>` : ''}
      ${siblings.length ? `<p class="opt-hint">${icon('split', 'xs')} 這是${pickLabel(siblings.length + 1)}的選項之一（其他：${siblings.map((o) => `「${esc(o.title)}」`).join('、')}）。改日期或時間，其他選項會一起移動。
        <button type="button" class="link-inline" data-act="opt-split" data-id="${esc(p.id)}">改成獨立行程</button></p>` : ''}
      ${linkField(p.link)}
      ${field('要做什麼', `<input name="title" required maxlength="60" value="${esc(p.title)}" placeholder="例如：清水寺看楓葉">`)}
      <div class="row">
        ${field('日期', `<select name="day"><option value="">未排定</option>${days.map((d, i) => `<option value="${d}" ${d === defDay ? 'selected' : ''}>D${i + 1} · ${fmtD(d)} ${wk(d)}</option>`).join('')}</select>`)}
        ${field('時間', `<input type="time" name="time" value="${esc(defTime)}">`)}
      </div>
      ${fieldset('類型', chips('cat', PLAN_CATS, p.cat || altOf?.cat || 'sight'))}
      ${field('地點', `<input name="place" maxlength="100" value="${esc(p.place)}" placeholder="地點名稱或地址（用來估算距離）">`)}
      ${field('備註', `<textarea name="note" rows="3" maxlength="500" placeholder="營業時間、要點的菜、注意事項…">${esc(p.note)}</textarea>`)}`,
    onOpen(form) { bindLinkField(form, ['title', 'place']); },
    onSubmit(fd) {
      const parsed = parseMapsText(fd.get('link'));
      if (parsed.url && !safeUrl(parsed.url)) { toast('連結要以 http:// 或 https:// 開頭'); return false; }
      const data = {
        title: fd.get('title').trim() || parsed.name, day: fd.get('day'), time: fd.get('time'), cat: fd.get('cat') || 'other',
        place: fd.get('place').trim() || parsed.name, note: fd.get('note').trim(), link: parsed.url,
      };
      if (!data.title) { toast('請輸入要做什麼，或貼上 Google 地圖連結'); return false; }
      // 座標：連結裡有就用連結的；地點或連結改了就清掉，讓它重新查
      if (parsed.lat != null) Object.assign(data, { lat: parsed.lat, lng: parsed.lng, geo: 'link', geoMiss: '' });
      else if (!p.id || data.place !== (p.place || '') || (!data.place && data.title !== (p.title || ''))
        || (p.geo === 'link' && data.link !== (p.link || ''))) {
        Object.assign(data, { lat: null, lng: null, geo: '', geoMiss: '' });
      }
      if (!p.id) data.done = false;
      // 換了時間，就重新提醒「同時間要不要做成二選一」
      if (p.id && (data.time !== (p.time || '') || data.day !== (p.day || ''))) data.sameOk = false;
      if (altOf) {
        const group = altOf.group || altOf.id;
        if (!altOf.group) saveItem('plans', altOf.id, { group });
        Object.assign(data, { group, chosen: false });
      }
      saveItem('plans', p.id, data);
      // 同一組的其他選項跟著換日期 / 時間
      if (siblings.length && (data.day !== (p.day || '') || data.time !== (p.time || ''))) {
        siblings.forEach((o) => saveItem('plans', o.id, { day: data.day, time: data.time }));
      }
      S.day = data.day || 'none';
      scheduleRender();
      if (altOf) toast(`已加入備選，現在是${pickLabel(altCount)}`);
    },
    onDelete: p.id && (() => run(store.deleteItem(tripId(), 'plans', p.id))),
  });
}
// 選 / 取消選某個選項；同一組只能選一個
function pickOption(id) {
  const p = findItem('plans', id);
  if (!p) return;
  if (p.chosen) { saveItem('plans', p.id, { chosen: false }); return; }
  groupMembers(p).forEach((o) => { if (o.id !== p.id && o.chosen) saveItem('plans', o.id, { chosen: false, done: false }); });
  saveItem('plans', p.id, { chosen: true });
  toast(`決定去「${p.title}」`);
}
// 把某個選項拆出來變成獨立行程（剩一個的話那個也恢復成一般行程）
function splitOption(id) {
  const p = findItem('plans', id);
  if (!p) return;
  const rest = groupMembers(p).filter((o) => o.id !== p.id);
  saveItem('plans', p.id, { group: '', chosen: false });
  if (rest.length === 1) saveItem('plans', rest[0].id, { group: '', chosen: false });
  closeSheet();
  toast('已改成獨立行程');
}

/* ---------- 整體延後 / 提前 ---------- */
const toMin = (t) => { const [h, m] = String(t).split(':').map(Number); return h * 60 + m; };
const fromMin = (n) => `${pad(Math.floor(n / 60))}:${pad(n % 60)}`;
const addDays = (s, n) => { const d = parseD(s); d.setDate(d.getDate() + n); return ymd(d); };
const fmtDelta = (m) => [Math.floor(m / 60) ? `${Math.floor(m / 60)} 小時` : '', m % 60 ? `${m % 60} 分` : ''].filter(Boolean).join(' ');
// 時間往後推 delta 分鐘；過了半夜 12 點就換到隔天（往前推則換到前一天）
function shiftPlan(p, delta) {
  const total = toMin(p.time) + delta;
  const off = Math.floor(total / 1440);
  return { day: off ? addDays(p.day, off) : p.day, time: fromMin(((total % 1440) + 1440) % 1440) };
}
function delayTargets(scope, fromId) {
  const dated = S.data.plans.filter((p) => p.day);
  if (scope === 'trip') return sortPlans(dated).sort((a, b) => a.day.localeCompare(b.day));
  const day = sortPlans(dated.filter((p) => p.day === S.day));
  if (scope === 'from') { const i = day.findIndex((p) => p.id === fromId); return i < 0 ? day : day.slice(i); }
  return day;
}
function delaySheet() {
  const t = S.trip;
  const days = tripDays(t);
  const hasDay = S.day && S.day !== 'none' && days.includes(S.day);
  const dayTimed = hasDay ? sortPlans(S.data.plans.filter((p) => p.day === S.day && p.time)) : [];
  const scopes = [
    ...(hasDay ? [['day', `這天全部（D${days.indexOf(S.day) + 1}）`]] : []),
    ...(dayTimed.length > 1 ? [['from', '從某個行程開始']] : []),
    ['trip', '整趟旅程'],
  ];
  const radio = (name, value, label, checked) => `<label class="chip"><input type="radio" name="${name}" value="${value}" ${checked ? 'checked' : ''}><span>${label}</span></label>`;
  openSheet({
    title: '整體調整時間',
    submitLabel: '套用',
    body: `
      <p class="muted small">班機延誤、睡過頭都適用：一次把行程往後（或往前）推，過了半夜會自動換到隔天。</p>
      ${fieldset('哪些行程', `<div class="chips">${scopes.map(([v, l], i) => radio('scope', v, l, i === 0)).join('')}</div>`)}
      <label class="field" data-from-wrap hidden><span class="field-label">從哪個行程開始（含）</span>
        <select name="fromId">${dayTimed.map((p) => `<option value="${esc(p.id)}">${esc(p.time)} ${esc(p.title)}</option>`).join('')}</select></label>
      ${fieldset('延後還是提前', `<div class="chips">${radio('dir', 'later', `${icon('clock', 'sm')}延後`, true)}${radio('dir', 'earlier', `${icon('undo-2', 'sm')}提前`, false)}</div>`)}
      ${fieldset('多久', `
        <div class="chips quick-delta">${[[30, '30 分'], [60, '1 小時'], [120, '2 小時'], [180, '3 小時']].map(([m, l]) => `<button type="button" class="pill" data-min="${m}">${l}</button>`).join('')}</div>
        <div class="row">
          <label class="field"><span class="field-label">小時</span><input type="number" name="hours" min="0" max="48" inputmode="numeric" value="1"></label>
          <label class="field"><span class="field-label">分鐘</span><input type="number" name="mins" min="0" max="59" step="5" inputmode="numeric" value="0"></label>
        </div>`)}
      <div class="delay-preview" data-preview></div>`,
    onOpen(form) {
      const read = () => {
        const mins = Math.max(0, (parseInt(form.hours.value, 10) || 0) * 60 + (parseInt(form.mins.value, 10) || 0));
        const scope = form.querySelector('[name=scope]:checked')?.value || 'trip';
        return { scope, delta: form.querySelector('[name=dir]:checked')?.value === 'earlier' ? -mins : mins, fromId: form.fromId?.value };
      };
      const update = () => {
        const { scope, delta, fromId } = read();
        form.querySelector('[data-from-wrap]').hidden = scope !== 'from';
        form.querySelectorAll('[data-min]').forEach((b) => b.classList.toggle('active', Math.abs(delta) === +b.dataset.min));
        const all = delayTargets(scope, fromId);
        const timed = all.filter((p) => p.time);
        const box = form.querySelector('[data-preview]');
        if (!delta) { box.innerHTML = '<p class="muted small">選一個時間長度就會顯示預覽</p>'; return; }
        if (!timed.length) { box.innerHTML = '<p class="muted small">這個範圍裡沒有填時間的行程</p>'; return; }
        const rows = timed.slice(0, 8).map((p) => {
          const n = shiftPlan(p, delta);
          const moved = n.day !== p.day;
          const outside = !days.includes(n.day);
          return `<li><span class="dp-title">${scope === 'trip' ? `<em>D${days.indexOf(p.day) + 1}</em> ` : ''}${esc(p.title)}</span>
            <span class="dp-time">${esc(p.time)} → <b>${n.time}</b>${moved ? ` <span class="tag ${outside ? 'warn-tag' : ''}">${outside ? '超出旅程' : '移到'} ${fmtD(n.day)}</span>` : ''}</span></li>`;
        }).join('');
        const untimed = all.length - timed.length;
        box.innerHTML = `<h4>預覽：${timed.length} 個行程${delta > 0 ? '延後' : '提前'} ${fmtDelta(Math.abs(delta))}</h4>
          <ul>${rows}</ul>
          ${timed.length > 8 ? `<p class="muted small">…還有 ${timed.length - 8} 個</p>` : ''}
          ${untimed ? `<p class="muted small">${untimed} 個沒填時間的行程不會動</p>` : ''}`;
      };
      form.querySelectorAll('[data-min]').forEach((b) => b.addEventListener('click', () => {
        const m = +b.dataset.min;
        form.hours.value = Math.floor(m / 60);
        form.mins.value = m % 60;
        update();
      }));
      form.addEventListener('input', update);
      form.addEventListener('change', update);
      update();
    },
    onSubmit(fd, form) {
      const mins = Math.max(0, (parseInt(fd.get('hours'), 10) || 0) * 60 + (parseInt(fd.get('mins'), 10) || 0));
      const delta = fd.get('dir') === 'earlier' ? -mins : mins;
      if (!delta) { toast('請選擇要調整多久'); return false; }
      const targets = delayTargets(fd.get('scope') || 'trip', fd.get('fromId')).filter((p) => p.time);
      if (!targets.length) { toast('這個範圍裡沒有填時間的行程'); return false; }
      const before = targets.map((p) => ({ id: p.id, day: p.day, time: p.time }));
      targets.forEach((p) => saveItem('plans', p.id, shiftPlan(p, delta)));
      toast(`已${delta > 0 ? '延後' : '提前'} ${fmtDelta(Math.abs(delta))}，共 ${targets.length} 個行程`, {
        label: '復原',
        fn: () => { before.forEach((b) => saveItem('plans', b.id, { day: b.day, time: b.time })); toast('已復原'); },
      });
    },
  });
}

/* ---------- 記帳表單 ---------- */
function expenseSheet(x = {}) {
  const t = S.trip;
  const home = t.currency || 'TWD';
  const cur = x.currency || localStorage.getItem(`ct-cur-${t.id}`) || home;
  const days = tripDays(t);
  const defDate = x.date || todayStr();
  openSheet({
    title: x.id ? '編輯花費' : '記一筆',
    body: `
      <div class="amount-row">
        <select name="currency" aria-label="幣別">${[home, ...CURRENCIES.filter((c) => c !== home)].map((c) => `<option ${c === cur ? 'selected' : ''}>${c}</option>`).join('')}</select>
        <input name="amount" class="amount-input" type="number" inputmode="decimal" step="any" min="0" required value="${esc(x.amount ?? '')}" placeholder="0" aria-label="金額">
      </div>
      ${field('項目', `<input name="title" maxlength="60" value="${esc(x.title)}" placeholder="例如：一蘭拉麵">`)}
      ${fieldset('分類', chips('cat', EXP_CATS, x.cat || 'food'))}
      ${fieldset('誰付的', memberChips('payer', 'radio', [x.payer || me()]))}
      ${fieldset('誰要分攤', memberChips('split', 'checkbox', x.split?.length ? x.split : t.members))}
      <div class="row">
        ${field('日期', `<input type="date" name="date" value="${esc(defDate)}" list="trip-days">`)}
        ${field('備註', `<input name="note" maxlength="100" value="${esc(x.note)}" placeholder="選填">`)}
      </div>
      <datalist id="trip-days">${days.map((d) => `<option value="${d}">`).join('')}</datalist>`,
    onOpen(form) { if (!x.id) setTimeout(() => form.amount.focus(), 320); },
    onSubmit(fd) {
      const amount = parseFloat(fd.get('amount'));
      if (!(amount > 0)) { toast('請輸入金額'); return false; }
      const split = fd.getAll('split');
      if (!split.length) { toast('至少要選一位分攤的人'); return false; }
      const currency = fd.get('currency');
      const data = { amount, currency, title: fd.get('title').trim(), cat: fd.get('cat') || 'other', payer: fd.get('payer') || me(), split, date: fd.get('date'), note: fd.get('note').trim() };
      localStorage.setItem(`ct-cur-${t.id}`, currency);
      saveItem('expenses', x.id, data);
      if (currency !== home && !t.rates?.[currency]) fetchRates(true);
      if (!x.id) toast(`已記下 ${fmtMoney(amount, currency)}`);
    },
    onDelete: x.id && (() => run(store.deleteItem(tripId(), 'expenses', x.id))),
  });
}
function ratesSheet() {
  const t = S.trip;
  const home = t.currency || 'TWD';
  const list = usedForeign();
  const show = list.length ? list : ['JPY', 'KRW', 'USD', 'EUR'].filter((c) => c !== home);
  openSheet({
    title: '匯率設定',
    body: `<p class="muted small">輸入「1 ${home} 可以換多少外幣」。例如 1 TWD ≈ 4.7 JPY。</p>
      ${show.map((c) => field(`1 ${home} = ? ${c}`, `<input type="number" step="any" min="0" inputmode="decimal" name="${c}" value="${esc(t.rates?.[c] ?? '')}" placeholder="例如 4.7">`)).join('')}`,
    onSubmit(fd) {
      const rates = { ...(t.rates || {}) };
      show.forEach((c) => { const v = parseFloat(fd.get(c)); if (v > 0) rates[c] = v; else delete rates[c]; });
      run(store.updateTrip(t.id, { rates, ratesAt: todayStr() }));
      toast('匯率已儲存');
    },
  });
}

/* ---------- 行李 / 想去 / 預訂表單 ---------- */
function packSheet(p) {
  openSheet({
    title: '編輯物品',
    body: `
      <div class="row">${field('物品', `<input name="name" required maxlength="60" value="${esc(p.name)}">`, 'grow')}${field('數量', `<input type="number" name="qty" min="1" inputmode="numeric" value="${esc(p.qty || 1)}">`, 'narrow')}</div>
      ${fieldset('分類', `<div class="chips">${PACK_CATS.map((c) => `<label class="chip"><input type="radio" name="cat" value="${c}" ${c === p.cat ? 'checked' : ''}><span>${icon(PACK_ICONS[c], 'sm')}${c}</span></label>`).join('')}</div>`)}
      ${fieldset('誰負責帶', memberChips('owner', 'radio', [p.owner || ''], [['', '共用']]))}`,
    onSubmit(fd) {
      const name = fd.get('name').trim();
      if (!name) return false;
      saveItem('packing', p.id, { name, qty: Math.max(1, parseInt(fd.get('qty'), 10) || 1), cat: fd.get('cat') || '其他', owner: fd.get('owner') || '' });
    },
    onDelete: () => run(store.deleteItem(tripId(), 'packing', p.id)),
  });
}
function wishSheet(w = {}) {
  openSheet({
    title: w.id ? '編輯想去的地方' : '新增想去的地方',
    body: `
      ${linkField(w.link)}
      ${field('名稱', `<input name="name" required maxlength="60" value="${esc(w.name)}" placeholder="例如：% Arabica 嵐山">`)}
      ${fieldset('類型', chips('type', WISH_TYPES, w.type || 'food'))}
      ${field('備註', `<textarea name="note" rows="2" maxlength="300" placeholder="為什麼想去、推薦什麼…">${esc(w.note)}</textarea>`)}
      ${w.id ? `<label class="switch-row"><input type="checkbox" name="done" ${w.done ? 'checked' : ''}><span>已經去過了</span></label>` : ''}`,
    onOpen(form) { bindLinkField(form, ['name']); },
    onSubmit(fd) {
      const parsed = parseMapsText(fd.get('link'));
      const name = fd.get('name').trim() || parsed.name;
      if (!name) return false;
      const link = parsed.url;
      if (link && !safeUrl(link)) { toast('連結要以 http:// 或 https:// 開頭'); return false; }
      saveItem('wishes', w.id, { name, type: fd.get('type') || 'other', link, note: fd.get('note').trim(), done: fd.get('done') === 'on' });
    },
    onDelete: w.id && (() => run(store.deleteItem(tripId(), 'wishes', w.id))),
  });
}
function wishPlanSheet(w) {
  const days = tripDays(S.trip);
  openSheet({
    title: `把「${w.name}」排進行程`,
    submitLabel: '排進去',
    body: `<div class="row">
      ${field('哪一天', `<select name="day">${days.map((d, i) => `<option value="${d}">D${i + 1} · ${fmtD(d)} ${wk(d)}</option>`).join('')}<option value="">還不確定</option></select>`)}
      ${field('時間', '<input type="time" name="time">')}</div>`,
    onSubmit(fd) {
      const day = fd.get('day');
      const cat = { food: 'food', sight: 'sight', shop: 'shop' }[w.type] || 'other';
      const parsed = parseMapsText(w.link);
      const geo = parsed.lat != null ? { lat: parsed.lat, lng: parsed.lng, geo: 'link' } : {};
      run(store.addItem(tripId(), 'plans', { title: w.name, place: w.name, link: safeUrl(w.link), ...geo, day, time: fd.get('time'), cat, note: w.note || '', done: false, by: me() }));
      run(store.updateItem(tripId(), 'wishes', w.id, { planned: true }));
      S.day = day || 'none';
      toast(day ? `已排進 D${days.indexOf(day) + 1}` : '已加入未排定行程');
    },
  });
}
function bookSheet(b = {}) {
  openSheet({
    title: b.id ? '編輯預訂' : '新增預訂',
    body: `
      ${fieldset('類型', chips('type', BOOK_TYPES, b.type || 'flight'))}
      ${field('名稱', `<input name="title" required maxlength="80" value="${esc(b.title)}" placeholder="例如：BR132 台北 → 大阪">`)}
      <div class="row">
        ${field('日期', `<input type="date" name="date" value="${esc(b.date || S.trip.startDate || '')}">`)}
        ${field('時間', `<input type="time" name="time" value="${esc(b.time)}">`)}
      </div>
      ${field('訂位代號', `<input name="code" maxlength="40" value="${esc(b.code)}" placeholder="點一下就能複製" autocapitalize="characters">`)}
      ${field('地點 / 航廈', `<input name="place" maxlength="100" value="${esc(b.place)}" placeholder="選填">`)}
      ${field('連結（選填）', `<input name="link" type="url" inputmode="url" value="${esc(b.link)}" placeholder="訂單頁面網址">`)}
      ${field('備註', `<textarea name="note" rows="2" maxlength="300" placeholder="行李額度、入住時間…">${esc(b.note)}</textarea>`)}`,
    onSubmit(fd) {
      const title = fd.get('title').trim();
      if (!title) return false;
      const link = fd.get('link').trim();
      if (link && !safeUrl(link)) { toast('連結要以 http:// 或 https:// 開頭'); return false; }
      saveItem('bookings', b.id, { type: fd.get('type') || 'other', title, date: fd.get('date'), time: fd.get('time'), code: fd.get('code').trim(), place: fd.get('place').trim(), link, note: fd.get('note').trim() });
    },
    onDelete: b.id && (() => run(store.deleteItem(tripId(), 'bookings', b.id))),
  });
}

/* ---------- 帳號 / 邀請 ---------- */
function accountSheet() {
  const u = S.user;
  openSheet({
    title: '帳號與設定',
    body: `
      <div class="account">${avatar(u, 'lg')}<div><b>${esc(u.name)}</b><small>${esc(u.email)}</small></div></div>
      ${fieldset('外觀', themeSegmented())}
      <button type="button" class="menu-row" data-act="join-link">${icon('link')}<span>用邀請連結加入旅程</span>${icon('chevron-right', 'sm chev')}</button>
      <button type="button" class="menu-row" data-act="signout">${icon('log-out')}<span>登出</span>${icon('chevron-right', 'sm chev')}</button>
      <p class="foot-note">${isDemo ? `${icon('flask-conical', 'xs')} 示範模式 · 資料只存在這台裝置` : `${icon('cloud-check', 'xs')} 已登入 Google · 資料即時同步`}</p>`,
  });
}
function joinLinkSheet() {
  openSheet({
    title: '用邀請連結加入',
    submitLabel: '前往',
    body: field('貼上旅伴傳給你的連結', '<input name="link" required placeholder="https://…#/join/…" autocomplete="off">'),
    onSubmit(fd) {
      const s = fd.get('link').trim();
      const m = s.match(/join\/([\w-]+)/) || s.match(/^([\w-]{8,})$/);
      if (!m) { toast('看不懂這個連結，請確認有完整貼上'); return false; }
      location.hash = `#/join/${m[1]}`;
    },
  });
}
const inviteUrl = (id) => `${location.origin}${location.pathname}?openExternalBrowser=1#/join/${id}`;
async function invite() {
  if (isDemo) { toast('示範模式不能真的邀請，設定 Firebase 後就可以囉'); return; }
  const url = inviteUrl(S.trip.id);
  const text = `一起來規劃「${S.trip.name}」吧！`;
  if (navigator.share) {
    try { await navigator.share({ title: S.trip.name, text, url }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  copyText(url, '邀請連結已複製，貼給旅伴吧');
}
async function copyText(text, msg = '已複製') {
  try { await navigator.clipboard.writeText(text); } catch {
    const ta = document.createElement('textarea');
    ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove();
  }
  toast(msg);
}

/* ================================================================== */
/* 事件                                                                 */
/* ================================================================== */
const ACT = {
  signin: () => run(store.signIn()),
  signout: () => { closeSheet(); run(store.signOut()); location.hash = '#/'; },
  theme: cycleTheme,
  'set-theme': (el) => {
    el.parentElement.querySelectorAll('button').forEach((b) => b.classList.toggle('active', b === el));
    setTheme(el.dataset.m);
  },
  account: accountSheet,
  'join-link': () => { closeSheet(); setTimeout(joinLinkSheet, 300); },
  'trip-new': () => tripSheet(),
  'trip-edit': () => tripSheet(S.trip),
  'trip-delete': () => confirmSheet('刪除旅程？', `「${esc(S.trip.name)}」的行程、記帳、清單都會<b>永久刪除</b>，旅伴也看不到了，無法復原。`, '永久刪除', () => {
    const id = S.trip.id;
    location.hash = '#/';
    run(store.deleteTrip(id));
    toast('旅程已刪除');
  }),
  'trip-leave': () => confirmSheet('離開旅程？', `離開後你就看不到「${esc(S.trip.name)}」了，需要旅伴重新邀請才能回來。`, '離開', () => {
    const id = S.trip.id;
    location.hash = '#/';
    run(store.leaveTrip(id, me()));
  }),
  async join() {
    S.joining = true; render();
    try {
      await store.joinTrip(S.trip.id, S.user);
      S.joining = false;
      ensureColls();
      toast('加入成功，一起規劃吧');
      location.replace(`#/trip/${S.trip.id}`);
    } catch (e) {
      S.joining = false; render();
      run(Promise.reject(e));
    }
  },
  invite,
  copy: (el) => copyText(el.dataset.text, `已複製 ${el.dataset.text}`),
  'sheet-close': closeSheet,
  'sheet-delete': (el) => {
    if (!el.classList.contains('armed')) { el.classList.add('armed'); el.textContent = '再按一次確認刪除'; return; }
    sheetCfg?.onDelete?.();
    closeSheet();
    toast('已刪除');
  },
  // 行程
  day: (el) => { S.day = el.dataset.day; render(); },
  'goto-day': (el) => { S.day = el.dataset.day; },
  'plan-new': () => planSheet(),
  'plan-edit': (el) => { const p = findItem('plans', el.dataset.id); if (p) planSheet(p); },
  'paste-link': pasteLink,
  delay: delaySheet,
  'opt-add': (el) => { const p = findItem('plans', el.dataset.id); if (p) planSheet({}, { altOf: p }); },
  'opt-pick': (el) => pickOption(el.dataset.id),
  'opt-merge': (el) => mergeOptions(el.dataset.ids.split(',')),
  'opt-same-ok': (el) => { el.dataset.ids.split(',').forEach((id) => saveItem('plans', id, { sameOk: true })); toast('好，同時間的行程都保留'); },
  'opt-split': (el) => splitOption(el.dataset.id),
  'toast-action': () => { const fn = toastAction; toastAction = null; $('#toast').classList.remove('show'); fn?.(); },
  'plan-done': (el) => { const p = findItem('plans', el.dataset.id); if (p) saveItem('plans', p.id, { done: !p.done }); },
  // 記帳
  'exp-new': () => expenseSheet(),
  'exp-edit': (el) => { const x = findItem('expenses', el.dataset.id); if (x) expenseSheet(x); },
  'rates-fetch': () => fetchRates(false),
  'rates-edit': ratesSheet,
  // 清單
  seg: (el) => { S.listSeg = el.dataset.seg; if (el.tagName !== 'A') render(); },
  'pack-filter': (el) => { S.packFilter = el.dataset.f; render(); },
  'pack-toggle': (el) => { const p = findItem('packing', el.dataset.id); if (p) saveItem('packing', p.id, { done: !p.done }); },
  'pack-edit': (el) => { const p = findItem('packing', el.dataset.id); if (p) packSheet(p); },
  'pack-template': () => {
    const have = new Set(S.data.packing.map((p) => p.name));
    const add = PACK_TEMPLATE.filter(([n]) => !have.has(n));
    add.forEach(([name, cat]) => saveItem('packing', null, { name, cat, owner: '', done: false, qty: 1 }));
    toast(add.length ? `加入了 ${add.length} 項常用物品` : '常用物品都已經在清單裡了');
  },
  'pack-reset': () => {
    const done = S.data.packing.filter((p) => p.done);
    if (!done.length) { toast('目前沒有勾選的項目'); return; }
    confirmSheet('全部取消勾選？', `會把 ${done.length} 個已打包的項目改回未打包，適合回程重新整理行李。`, '全部取消', () => {
      done.forEach((p) => saveItem('packing', p.id, { done: false }));
    });
  },
  'wish-new': () => wishSheet(),
  'wish-edit': (el) => { const w = findItem('wishes', el.dataset.id); if (w) wishSheet(w); },
  'wish-plan': (el) => { const w = findItem('wishes', el.dataset.id); if (w) wishPlanSheet(w); },
  // 預訂
  'book-new': () => bookSheet(),
  'book-edit': (el) => { const b = findItem('bookings', el.dataset.id); if (b) bookSheet(b); },
};

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]');
  if (!el || el.disabled) return;
  // 卡片裡的連結（地圖、網址）就照常開啟，不觸發卡片的編輯
  const link = e.target.closest('a[href]');
  if (link && link !== el && el.contains(link)) return;
  const fn = ACT[el.dataset.act];
  if (!fn) return;
  if (el.tagName !== 'A') e.preventDefault();
  fn(el, e);
});

document.addEventListener('submit', (e) => {
  const form = e.target.closest('[data-form]');
  if (!form) return;
  e.preventDefault();
  if (form.dataset.form === 'pack-add') {
    const input = form.elements.name;
    const name = input.value.trim();
    if (!name) return;
    const cat = form.elements.cat.value;
    S.packCat = cat;
    const owner = S.trip.members.includes(S.packFilter) ? S.packFilter : '';
    saveItem('packing', null, { name, cat, owner, done: false, qty: 1 });
    input.value = '';
  }
});
document.addEventListener('change', (e) => { if (e.target.id === 'pack-cat') S.packCat = e.target.value; });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && sheetCfg) closeSheet(); });

/* ---------- Toast ---------- */
let toastT;
let toastAction = null;
// action = { label, fn }：顯示一個按鈕（例如「復原」），停留久一點
function toast(msg, action) {
  const el = $('#toast');
  el.innerHTML = `<span>${esc(msg)}</span>${action ? `<button type="button" data-act="toast-action">${icon('undo-2', 'sm')}${esc(action.label)}</button>` : ''}`;
  el.classList.toggle('has-action', !!action);
  toastAction = action?.fn || null;
  el.classList.add('show');
  clearTimeout(toastT);
  toastT = setTimeout(() => { el.classList.remove('show'); toastAction = null; }, action ? 7000 : 2400);
}

/* ---------- PWA ---------- */
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
