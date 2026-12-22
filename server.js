/* Spike Season - public room server. Serves the game and relays messages inside rooms.
   Nothing is stored: rooms live in memory and disappear when the host leaves.
   Settings (environment variables):
     PORT            set by the hosting service
     TRUST_PROXY=1   only behind a hosting service's proxy, so limits apply per visitor
     ALLOWED_HOSTS   optional, comma separated, e.g. "volley.example.com"
     MAX_ROOMS, MAX_CLIENTS, MAX_PER_IP */
'use strict';
const http = require('http'), fs = require('fs'), path = require('path'), zlib = require('zlib'), crypto = require('crypto');
const { WebSocketServer } = require('ws');
const env = (k, d) => Number(process.env[k]) || d;
const PORT = env('PORT', 8080), MAX_ROOMS = env('MAX_ROOMS', 40), MAX_CLIENTS = env('MAX_CLIENTS', 250), MAX_PER_IP = env('MAX_PER_IP', 14);
const MAX_ROOM = 13, LOBBY_IDLE = env('LOBBY_IDLE_MIN', 20) * 60e3, MAX_LIFE = 4 * 3600e3;
const ALLOWED = (process.env.ALLOWED_HOSTS || '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
const TRUST = process.env.TRUST_PROXY === '1';

/* ---------- static files, read once ---------- */
const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', txt: 'text/plain; charset=utf-8' };
const files = new Map();
for (const f of ['index.html', 'config.js', 'main.js', 'net.js', 'sim.js', 'three.min.js', 'three-LICENSE.txt']) {
  const raw = fs.readFileSync(path.join(__dirname, 'public', f));
  files.set('/' + f, { raw, gz: zlib.gzipSync(raw, { level: 9 }), type: TYPES[f.split('.').pop()], tag: '"' + crypto.createHash('sha1').update(raw).digest('hex').slice(0, 16) + '"', long: f === 'three.min.js' });
}
files.set('/', files.get('/index.html'));
const SECURITY = {
  'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data: blob:; connect-src 'self' wss:; worker-src blob:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Cross-Origin-Opener-Policy': 'same-origin', 'Strict-Transport-Security': 'max-age=31536000', 'Permissions-Policy': 'camera=(), microphone=(), geolocation=()'
};
const server = http.createServer((req, res) => {
  const url = (req.url || '/').split('?')[0];
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405, SECURITY); return res.end(); }
  if (url === '/healthz') { res.writeHead(200, { 'Content-Type': 'text/plain' }); return res.end('ok'); }
  const f = files.get(url);
  if (!f) { res.writeHead(404, { ...SECURITY, 'Content-Type': 'text/plain' }); return res.end('Not found'); }
  const head = { ...SECURITY, 'Content-Type': f.type, ETag: f.tag, Vary: 'Accept-Encoding', 'Cache-Control': f.long ? 'public, max-age=604800' : 'no-cache' };
  if (req.headers['if-none-match'] && req.headers['if-none-match'].includes(f.tag.slice(1, -1))) { res.writeHead(304, head); return res.end(); }
  const gz = /\bgzip\b/.test(req.headers['accept-encoding'] || ''), body = gz ? f.gz : f.raw;
  if (gz) head['Content-Encoding'] = 'gzip'; head['Content-Length'] = body.length;
  res.writeHead(200, head); res.end(req.method === 'HEAD' ? undefined : body);
});
server.headersTimeout = 15000; server.requestTimeout = 20000; server.maxConnections = MAX_CLIENTS * 3;

/* ---------- limits ---------- */
function ipOf(req) {
  if (TRUST) { const h = req.headers['cf-connecting-ip'] || String(req.headers['x-forwarded-for'] || '').split(',')[0]; if (h) return String(h).trim().slice(0, 45); }
  return req.socket.remoteAddress || '?';
}
const perIp = new Map(), tries = new Map();
// A visitor may guess a wrong code or open a room 12 times a minute, then has to wait.
function tooMany(ip, cost) { const now = Date.now(), t = tries.get(ip); if (!t || now > t.until) { if (cost) tries.set(ip, { n: cost, until: now + 60e3 }); return false; } if (t.n >= 12) return true; t.n += cost; return false; }
setInterval(() => { const n = Date.now(); for (const [k, t] of tries) if (n > t.until) tries.delete(k); }, 60e3).unref();
function bucket(rate, burst) { let left = burst, at = Date.now(); return () => { const n = Date.now(); left = Math.min(burst, left + (n - at) / 1000 * rate); at = n; return --left >= 0; }; }

/* ---------- what each side may send ---------- */
const num = (v, a, b) => { v = Number(v); return Number.isFinite(v) ? Math.min(b, Math.max(a, v)) : 0; };
const name = s => String(s == null ? '' : s).replace(/[\p{C}\p{Zl}\p{Zp}]/gu, '').trim().slice(0, 12) || 'Guest';
function cleanGuest(d) {
  const i = d.i && typeof d.i === 'object' ? d.i : null, c = k => Math.floor(num(i[k], 0, 1000));
  return { r: 'c', n: name(d.n), w: Number.isInteger(d.w) && d.w >= 0 && d.w < 12 ? d.w : null, i: i ? { mt: i.mt == null ? undefined : num(i.mt, 0, 1.5), mx: num(i.mx, -1, 1), mz: num(i.mz, -1, 1), yaw: num(i.yaw, -7, 7), j: c('j'), b: c('b'), s: c('s'), d: c('d'), c: c('c') } : 0 };
}

/* ---------- rooms ---------- */
const rooms = new Map();
const wss = new WebSocketServer({ noServer: true, maxPayload: 8192, clientTracking: true, perMessageDeflate: { threshold: 256, zlibDeflateOptions: { level: 3, memLevel: 7 }, serverMaxWindowBits: 13, concurrencyLimit: 4 } });
const say = (ws, m) => { if (ws.readyState === 1 && ws.bufferedAmount < 262144) ws.send(typeof m === 'string' ? m : JSON.stringify(m)); };
function refuse(ws, why) { say(ws, { t: 'no', why }); ws.close(1008, why); setTimeout(() => ws.terminate(), 2000).unref(); }
function originOk(req) {
  let o; try { o = new URL(req.headers.origin).host.toLowerCase(); } catch { return false; }       // browsers always send it
  return ALLOWED.length ? ALLOWED.includes(o) : o === String(req.headers.host || '').toLowerCase();
}
server.on('upgrade', (req, sock, head) => {
  const drop = code => { sock.end(`HTTP/1.1 ${code}\r\nConnection: close\r\n\r\n`); };
  sock.on('error', () => {});
  let u; try { u = new URL(req.url, 'http://x'); } catch { return drop('400 Bad Request'); }
  if (u.pathname !== '/ws' || !originOk(req)) return drop('403 Forbidden');
  const ip = ipOf(req);
  if (wss.clients.size >= MAX_CLIENTS + 20 || (perIp.get(ip) || 0) >= MAX_PER_IP) return drop('429 Too Many Requests');
  wss.handleUpgrade(req, sock, head, ws => {
    perIp.set(ip, (perIp.get(ip) || 0) + 1);
    ws.on('close', () => { const n = perIp.get(ip) - 1; n > 0 ? perIp.set(ip, n) : perIp.delete(ip); });
    ws.on('error', () => ws.terminate()); ws.alive = true; ws.on('pong', () => { ws.alive = true; });
    enter(ws, ip, (u.searchParams.get('room') || '').toUpperCase(), u.searchParams.get('as') === 'host');
  });
});
function enter(ws, ip, code, host) {
  if (!/^[A-Z0-9]{5}$/.test(code)) return refuse(ws, 'none');
  if (tooMany(ip, 0)) return refuse(ws, 'slow');
  if (wss.clients.size > MAX_CLIENTS) return refuse(ws, 'busy');
  let room = rooms.get(code);
  if (host) {
    if (room) return refuse(ws, 'taken');
    if (rooms.size >= MAX_ROOMS) return refuse(ws, 'busy');
    tooMany(ip, 1); rooms.set(code, room = { code, host: ws, people: new Map(), locked: false, born: Date.now(), busy: Date.now(), banned: new Set() });
  } else {
    if (!room) { tooMany(ip, 1); return refuse(ws, 'none'); }
    if (room.banned.has(ip)) return refuse(ws, 'removed');
    if (room.locked) return refuse(ws, 'locked');
    if (room.people.size >= MAX_ROOM) return refuse(ws, 'full');
  }
  const id = crypto.randomBytes(8).toString('hex'); ws.ip = ip; ws.d = null; ws.pid = id;
  // Guests only ever see the host. Only the host sees the guests.
  const visible = host ? [] : [[room.host.pid, room.host.d]];
  room.people.set(id, ws); say(ws, { t: 'hi', id, peers: visible });
  if (!host) say(room.host, { t: 'p', id, d: null });
  const ok = host ? bucket(45, 90) : bucket(50, 120);
  ws.on('message', (data, bin) => {
    if (bin || !ok() || (!host && data.length > 600)) return refuse(ws, 'rate');
    let d; try { d = JSON.parse(data.toString('utf8')); } catch { return refuse(ws, 'rate'); }
    if (!d || typeof d !== 'object' || Array.isArray(d)) return;
    if (!host) { ws.d = cleanGuest(d); return say(room.host, { t: 'p', id, d: ws.d }); }
    if (d.ctl === 'lock') { room.locked = !!d.on; return; }
    if (d.ctl === 'kick') { const g = room.people.get(String(d.id)); if (g && g !== ws) { if (g.ip !== ip) room.banned.add(g.ip); refuse(g, 'removed'); } return; }
    if (d.r !== 'h') return;
    d.n = name(d.n); if (d.s) room.busy = Date.now(); ws.d = d;
    const m = JSON.stringify({ t: 'p', id, d }); for (const g of room.people.values()) if (g !== ws) say(g, m);
  });
  ws.on('close', () => {
    room.people.delete(id);
    if (host) close(room, 'closed'); else say(room.host, { t: 'bye', id });
  });
}
function close(room, why) { if (rooms.get(room.code) !== room) return; rooms.delete(room.code); for (const g of room.people.values()) refuse(g, why); }
const beat = setInterval(() => {
  const n = Date.now();
  for (const ws of wss.clients) { if (!ws.alive) { ws.terminate(); continue; } ws.alive = false; ws.ping(); }
  for (const r of rooms.values()) if (n - r.busy > LOBBY_IDLE || n - r.born > MAX_LIFE) close(r, 'idle');
}, 25e3);
function stop() { clearInterval(beat); for (const r of [...rooms.values()]) close(r, 'restart'); server.close(() => process.exit(0)); setTimeout(() => process.exit(0), 3000).unref(); }
process.on('SIGTERM', stop); process.on('SIGINT', stop);
server.listen(PORT, '0.0.0.0', () => console.log('Spike Season listening on port ' + PORT));
