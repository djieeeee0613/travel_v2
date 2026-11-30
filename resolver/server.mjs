// Google 地圖短網址解析服務（給「DJ_Travel」用）
// 瀏覽器因為 CORS 讀不到 maps.app.goo.gl 的轉址目標，所以由這裡代讀 Location，
// 回傳含座標的完整網址（…/maps/place/名稱/@…/data=…!3d緯度!4d經度…）。
//
// 只接受 Google 地圖短網址、只讀轉址標頭不抓網頁內容，避免被拿去當代理（SSRF）。
// 不需要任何套件：Node 18+ 內建 fetch。
//   本機：node resolver/server.mjs  → http://localhost:10000/resolve?url=https://maps.app.goo.gl/xxxx
import http from 'node:http';

const PORT = Number(process.env.PORT) || 10000;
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

http.createServer(async (req, res) => {
  const origin = req.headers.origin;
  if (req.method === 'OPTIONS') {
    res.writeHead(204, { 'Access-Control-Allow-Origin': ALLOWED_ORIGINS.includes(origin) ? origin : (ALLOWED_ORIGINS.length ? '' : '*'), 'Access-Control-Allow-Methods': 'GET' });
    return res.end();
  }
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname === '/' || url.pathname === '/health') return send(res, 200, { ok: true }, origin);
  if (url.pathname !== '/resolve' || req.method !== 'GET') return send(res, 404, { error: 'not found' }, origin);

  const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
  const now = Date.now();
  const h = hits.get(ip);
  if (!h || now - h.t > 60_000) hits.set(ip, { n: 1, t: now });
  else if (++h.n > 60) return send(res, 429, { error: 'too many requests' }, origin);
  if (hits.size > 5000) hits.clear();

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
