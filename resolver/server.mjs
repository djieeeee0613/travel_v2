// DJ_Travel 的小後端（Render 免費 Web Service），兩個功能：
//
// 1. /resolve?url=…  Google 地圖短網址 → 含座標的完整網址
//    瀏覽器因為 CORS 讀不到 maps.app.goo.gl 的轉址目標，所以由這裡代讀 Location。
//    只接受 Google 地圖短網址、只讀轉址標頭不抓網頁內容，避免被拿去當代理（SSRF）。
//
// 2. /weather?lat=…&lng=…  台灣的鄉鎮天氣預報（中央氣象署開放資料，未來 1 週）
//    金鑰放在環境變數 CWA_API_KEY，不會出現在網頁或 GitHub 上。
//    座標不在台灣（離最近的鄉鎮超過 30 公里）就回傳 inTaiwan: false，網頁會改用 Open-Meteo。
//
// 不需要任何套件：Node 18+ 內建 fetch。
//   本機：CWA_API_KEY=你的金鑰 node resolver/server.mjs
import http from 'node:http';

const PORT = Number(process.env.PORT) || 10000;
const CWA_API_KEY = (process.env.CWA_API_KEY || '').trim();
// 允許呼叫的網站（逗號分隔）。沒設定就全部允許（這個服務只會回傳 Google 地圖網址，風險很低）。
const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);
const SHORT_HOSTS = new Set(['maps.app.goo.gl', 'goo.gl']);
const isShort = (u) => SHORT_HOSTS.has(u.hostname) && (u.hostname !== 'goo.gl' || u.pathname.startsWith('/maps/'));
const isGoogleMaps = (u) => /(^|\.)google\.[a-z.]+$/.test(u.hostname) && u.pathname.startsWith('/maps');

const cache = new Map();          // 短網址 → 完整網址
const hits = new Map();           // IP → { n, t }，簡單限流：每分鐘 60 次

function send(res, status, body, origin) {
  const headers = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' };
  if (!ALLOWED_ORIGINS.length) headers['Access-Control-Allow-Origin'] = '*';
  else if (origin && ALLOWED_ORIGINS.includes(origin)) { headers['Access-Control-Allow-Origin'] = origin; headers.Vary = 'Origin'; }
  res.writeHead(status, headers);
  res.end(JSON.stringify(body));
}

async function resolve(short) {
  if (cache.has(short)) return cache.get(short);
  let current = new URL(short);
  for (let hop = 0; hop < 3; hop++) {
    const r = await fetch(current, {
      redirect: 'manual',
      headers: { 'User-Agent': 'Mozilla/5.0 (couple-trip link resolver)', 'Accept-Language': 'zh-TW,zh;q=0.9,en;q=0.8' },
      signal: AbortSignal.timeout(8000),
    });
    const loc = r.headers.get('location');
    if (!(r.status >= 300 && r.status < 400) || !loc) break;
    const next = new URL(loc, current);
    if (isGoogleMaps(next)) {
      cache.set(short, next.href);
      if (cache.size > 2000) cache.delete(cache.keys().next().value);
      return next.href;
    }
    if (!isShort(next)) break;  // 只跟著 Google 自己的短網址走，其他網域一律不碰
    current = next;
  }
  return null;
}

/* ------------------------------------------------------------------ */
/* 中央氣象署：鄉鎮天氣預報－未來 1 週逐 12 小時（F-D0047-003 … 087）     */
/* ------------------------------------------------------------------ */
const CWA_BASE = 'https://opendata.cwa.gov.tw/api/v1/rest/datastore';
// 22 縣市「未來 1 週」資料集：F-D0047-003, 007, … , 087（每個縣市間隔 4）
const CWA_WEEK_IDS = Array.from({ length: 22 }, (_, i) => `F-D0047-${String(3 + i * 4).padStart(3, '0')}`);
const ELEMENTS = ['天氣現象', '最高溫度', '最低溫度', '12小時降雨機率', '天氣預報綜合描述'];
let townIndex = null;             // { at, towns: [{ county, town, dataId, lat, lng }] }
const forecastCache = new Map();  // `${dataId}|${town}` → { at, data }

async function cwaGet(datasetId, params) {
  const qs = new URLSearchParams({ format: 'JSON', ...params });
  const r = await fetch(`${CWA_BASE}/${datasetId}?${qs}`, {
    headers: { Authorization: CWA_API_KEY },
    signal: AbortSignal.timeout(20000),
  });
  const j = await r.json();
  if (!j.success || j.success === 'false') throw new Error(`cwa ${datasetId} ${r.status}`);
  return j.records.Locations;
}
const toRad = (d) => d * Math.PI / 180;
function distKm(a, b) {
  const h = Math.sin(toRad(b.lat - a.lat) / 2) ** 2
    + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(toRad(b.lng - a.lng) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}
// 全台所有鄉鎮的座標（只抓一個欄位，資料量小），一天更新一次
async function getTownIndex() {
  if (townIndex && Date.now() - townIndex.at < 86_400_000) return townIndex.towns;
  // F-D0047-093 一次最多只回 5 個縣市，所以分批抓
  const batches = [];
  for (let i = 0; i < CWA_WEEK_IDS.length; i += 5) batches.push(CWA_WEEK_IDS.slice(i, i + 5));
  const groups = (await Promise.all(batches.map((ids) => cwaGet('F-D0047-093', { locationId: ids.join(','), ElementName: '最高溫度' })))).flat();
  const towns = [];
  for (const g of groups) {
    const dataId = `F-${g.Dataid}`;   // Dataid 長這樣：D0047-079
    for (const l of g.Location) towns.push({ county: g.LocationsName, town: l.LocationName, dataId, lat: +l.Latitude, lng: +l.Longitude });
  }
  if (!towns.length) throw new Error('empty town index');
  townIndex = { at: Date.now(), towns };
  return towns;
}
// 把逐 12 小時的預報整理成「每天一筆」：白天的天氣、整天最高 / 最低溫、最高降雨機率
function toDaily(location) {
  const days = new Map();
  for (const el of location.WeatherElement) {
    for (const t of el.Time) {
      const date = t.StartTime.slice(0, 10);
      const daytime = Number(t.StartTime.slice(11, 13)) < 18;
      const v = t.ElementValue[0] || {};
      const d = days.get(date) || { date, max: null, min: null, rain: null };
      if (el.ElementName === '最高溫度') d.max = Math.max(d.max ?? -99, Number(v.MaxTemperature));
      if (el.ElementName === '最低溫度') d.min = Math.min(d.min ?? 99, Number(v.MinTemperature));
      if (el.ElementName === '12小時降雨機率' && v.ProbabilityOfPrecipitation !== '-') {
        d.rain = Math.max(d.rain ?? 0, Number(v.ProbabilityOfPrecipitation) || 0);
      }
      if (el.ElementName === '天氣現象' && (daytime || !d.text)) { d.text = v.Weather; d.code = v.WeatherCode; }
      if (el.ElementName === '天氣預報綜合描述' && (daytime || !d.desc)) d.desc = v.WeatherDescription;
      days.set(date, d);
    }
  }
  return [...days.values()].sort((a, b) => a.date.localeCompare(b.date));
}
async function cwaWeather(lat, lng) {
  const towns = await getTownIndex();
  let best = null;
  let bestD = Infinity;
  for (const t of towns) { const d = distKm({ lat, lng }, t); if (d < bestD) { bestD = d; best = t; } }
  if (!best || bestD > 30) return { inTaiwan: false };
  const key = `${best.dataId}|${best.town}`;
  const hit = forecastCache.get(key);
  if (hit && Date.now() - hit.at < 30 * 60_000) return hit.data;   // 半小時內用快取
  const groups = await cwaGet(best.dataId, { LocationName: best.town, ElementName: ELEMENTS.join(',') });
  const loc = groups[0]?.Location?.[0];
  if (!loc) throw new Error('no location');
  const data = { inTaiwan: true, county: best.county, town: best.town, source: '中央氣象署', days: toDaily(loc) };
  forecastCache.set(key, { at: Date.now(), data });
  if (forecastCache.size > 500) forecastCache.delete(forecastCache.keys().next().value);
  return data;
}

http.createServer(async (req, res) => {
  const origin = req.headers.origin;
  if (req.method === 'OPTIONS') {
    res.writeHead(204, { 'Access-Control-Allow-Origin': ALLOWED_ORIGINS.includes(origin) ? origin : (ALLOWED_ORIGINS.length ? '' : '*'), 'Access-Control-Allow-Methods': 'GET' });
    return res.end();
  }
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname === '/' || url.pathname === '/health') return send(res, 200, { ok: true, weather: !!CWA_API_KEY }, origin);
  if (!['/resolve', '/weather'].includes(url.pathname) || req.method !== 'GET') return send(res, 404, { error: 'not found' }, origin);

  const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
  const now = Date.now();
  const h = hits.get(ip);
  if (!h || now - h.t > 60_000) hits.set(ip, { n: 1, t: now });
  else if (++h.n > 60) return send(res, 429, { error: 'too many requests' }, origin);
  if (hits.size > 5000) hits.clear();

  if (url.pathname === '/weather') {
    if (!CWA_API_KEY) return send(res, 503, { error: 'CWA_API_KEY not set' }, origin);
    const lat = Number(url.searchParams.get('lat'));
    const lng = Number(url.searchParams.get('lng'));
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
      return send(res, 400, { error: 'bad lat/lng' }, origin);
    }
    try {
      return send(res, 200, await cwaWeather(lat, lng), origin);
    } catch (e) {
      console.error('cwa', e.message);
      return send(res, 502, { error: 'cwa failed' }, origin);
    }
  }

  let target;
  try { target = new URL(url.searchParams.get('url') || ''); } catch { return send(res, 400, { error: 'bad url' }, origin); }
  if (target.protocol !== 'https:' || !isShort(target)) return send(res, 400, { error: 'only Google Maps short links' }, origin);

  try {
    const full = await resolve(target.href);
    if (!full) return send(res, 404, { error: 'not resolved' }, origin);
    return send(res, 200, { url: full }, origin);
  } catch (e) {
    return send(res, 502, { error: 'upstream failed' }, origin);
  }
}).listen(PORT, () => console.log(`resolver listening on :${PORT}`));
