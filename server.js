// Empire Run server: serves the game, keeps online games in sync over
// WebSockets, and sends push notifications when it's someone's turn.
// Storage: Postgres when DATABASE_URL is set, otherwise a JSON file in DATA_DIR.
const http = require('http');
const fs = require('fs');
const path = require('path');
const { WebSocketServer } = require('ws');
const webpush = require('web-push');
const dealer = require('./dealer');
const accounts = require('./accounts');
const ranked = require('./ranked');

const PORT = process.env.PORT || 3000;
const PUB = path.join(__dirname, 'public');
const DATA = process.env.DATA_DIR || path.join(__dirname, 'data');
const KEEP_DAYS = 30;
const GAME_PATH = /^games\/[A-Z0-9]{5}$/;
const UID = /^u_[a-z0-9]{8,48}$/;
const DAILY_PATH = /^daily\/u_[a-z0-9]{8,48}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/* ---------- storage: everything lives in memory, written through to disk or Postgres ---------- */
const kv = new Map();
let pg = null;
const dirty = new Set();
let flushTimer = null;

async function initStore() {
  if (process.env.DATABASE_URL) {
    const { Pool } = require('pg');
    pg = new Pool({
      connectionString: process.env.DATABASE_URL,
      ssl: process.env.PGSSL === 'off' ? false : { rejectUnauthorized: false },
    });
    await pg.query('create table if not exists kv (k text primary key, v jsonb not null)');
    const r = await pg.query('select k, v from kv');
    r.rows.forEach((row) => kv.set(row.k, row.v));
    console.log(`Loaded ${r.rows.length} records from Postgres`);
  } else {
    fs.mkdirSync(DATA, { recursive: true });
    try {
      const o = JSON.parse(fs.readFileSync(path.join(DATA, 'db.json'), 'utf8'));
      for (const k in o) kv.set(k, o[k]);
      console.log(`Loaded ${kv.size} records from ${DATA}/db.json`);
    } catch (e) {
      console.log(`Starting with empty storage in ${DATA}`);
    }
  }
}

function put(k, v) {
  if (v === undefined) kv.delete(k);
  else kv.set(k, v);
  dirty.add(k);
  clearTimeout(flushTimer);
  flushTimer = setTimeout(flush, 250);
}

async function flush() {
  const keys = [...dirty];
  dirty.clear();
  if (pg) {
    for (const k of keys) {
      try {
        if (kv.has(k)) {
          await pg.query(
            'insert into kv (k, v) values ($1, $2) on conflict (k) do update set v = excluded.v',
            [k, JSON.stringify(kv.get(k))]
          );
        } else {
          await pg.query('delete from kv where k = $1', [k]);
        }
      } catch (e) {
        console.error('Postgres write failed:', e.message);
        dirty.add(k);
      }
    }
  } else {
    const file = path.join(DATA, 'db.json');
    fs.writeFileSync(file + '.tmp', JSON.stringify(Object.fromEntries(kv)));
    fs.renameSync(file + '.tmp', file);
  }
}

function cleanup() {
  const cutoff = Date.now() - KEEP_DAYS * 864e5;
  for (const [k, v] of kv) if (k.startsWith('games/') && (v.updated || 0) < cutoff) put(k, undefined);
  const dayCut = Date.now() - 3 * 864e5;
  for (const [k, v] of kv) if (k.startsWith('daily/') && (v.updated || 0) < dayCut) put(k, undefined);
}

/* ---------- push notifications ---------- */
function initPush() {
  let keys = { publicKey: process.env.VAPID_PUBLIC_KEY, privateKey: process.env.VAPID_PRIVATE_KEY };
  if (!keys.publicKey || !keys.privateKey) {
    keys = kv.get('meta/vapid');
    if (!keys) {
      keys = webpush.generateVAPIDKeys();
      put('meta/vapid', keys);
    }
  }
  const subject = process.env.VAPID_SUBJECT || process.env.RENDER_EXTERNAL_URL || 'mailto:gilded-run@localhost';
  try {
    webpush.setVapidDetails(subject, keys.publicKey, keys.privateKey);
  } catch (e) {
    webpush.setVapidDetails('mailto:gilded-run@localhost', keys.publicKey, keys.privateKey);
  }
  return keys.publicKey;
}

function leader(s) {
  if (!s || !Array.isArray(s.players)) return null;
  const mx = Math.max(...s.players.map((p) => p.total || 0));
  if (mx <= 0) return null;
  const top = s.players.filter((p) => (p.total || 0) === mx);
  return top.length === 1 ? top[0] : null;
}

function maybePush(id, prev, next) {
  const code = id.split('/')[1];
  const to = next.turn;
  if (to && next.status === 'play' && to !== next.by && !(prev && prev.turn === to))
    notify(to, { title: 'Your turn in Empire Run', body: `Game ${code} is waiting for your move.`, tag: 'gr-' + id, url: '/#join=' + code });
  // Tell the player who just lost the lead, so they come back to win it back.
  const was = leader(prev && prev.state), now = leader(next.state);
  if (was && was.uid && now && now !== was && now.uid !== was.uid && was.uid !== next.by && (next.status === 'play' || next.status === 'done')) {
    const who = now.uid ? (kv.get('user/' + now.uid) || {}).name || 'Another player' : now.name || 'A computer';
    notify(was.uid, { title: 'You lost the lead', body: `${who} just took the lead in game ${code}.`, tag: 'gr-lead-' + id, url: '/#join=' + code });
  }
}

function notify(to, msg) {
  // Skip when that player is looking at the game right now: the page tells them already.
  for (const c of clients) if (c.uid === to && c.visible) return;
  const subs = kv.get('push/' + to) || [];
  const payload = JSON.stringify(msg);
  for (const s of subs) {
    webpush.sendNotification(s, payload, { TTL: 6 * 3600 }).catch((e) => {
      if (e.statusCode === 404 || e.statusCode === 410) {
        put('push/' + to, (kv.get('push/' + to) || []).filter((x) => x.endpoint !== s.endpoint));
      }
    });
  }
}

/* ---------- static files ---------- */
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.json': 'application/json',
  '.mp3': 'audio/mpeg',
};
const HEAD_EXTRA =
  '<link rel="manifest" href="/manifest.webmanifest">' +
  '<link rel="apple-touch-icon" href="/apple-touch-icon.png">' +
  '<meta name="apple-mobile-web-app-title" content="Empire Run">' +
  '<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">' +
  '<script src="/hosted.js"></script></head>';

let vapidPublic = '';
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/healthz') return res.end('ok');
  if (url.pathname === '/vapid') {
    res.setHeader('Content-Type', 'application/json');
    return res.end(JSON.stringify({ key: vapidPublic }));
  }
  let p = url.pathname === '/' ? '/index.html' : url.pathname;
  const file = path.normalize(path.join(PUB, p));
  if (!file.startsWith(PUB)) {
    res.statusCode = 403;
    return res.end();
  }
  fs.readFile(file, (err, buf) => {
    if (err) {
      res.statusCode = 404;
      return res.end('Not found');
    }
    const ext = path.extname(file);
    res.setHeader('Content-Type', TYPES[ext] || 'application/octet-stream');
    res.setHeader('Cache-Control', ext === '.png' || ext === '.webp' || ext === '.mp3' ? 'public, max-age=86400' : 'no-cache');
    if (ext === '.mp3') {
      res.setHeader('Accept-Ranges', 'bytes');
      const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
      if (m && (m[1] || m[2])) {
        const n = buf.length;
        let a = m[1] ? +m[1] : n - +m[2];
        let b = m[1] && m[2] ? Math.min(+m[2], n - 1) : n - 1;
        if (a < 0) a = 0;
        if (a > b || a >= n) {
          res.statusCode = 416;
          res.setHeader('Content-Range', `bytes */${n}`);
          return res.end();
        }
        res.statusCode = 206;
        res.setHeader('Content-Range', `bytes ${a}-${b}/${n}`);
        return res.end(buf.subarray(a, b + 1));
      }
    }
    if (p === '/index.html') buf = Buffer.from(buf.toString('utf8').replace('</head>', HEAD_EXTRA));
    res.end(buf);
  });
});

/* ---------- live sync over WebSockets ---------- */
const clients = new Set();
const send = (ws, m) => ws.readyState === 1 && ws.send(JSON.stringify(m));

function listGames(sub) {
  const cutoff = Date.now() - KEEP_DAYS * 864e5;
  const field = typeof sub.order === 'string' ? sub.order : 'updated';
  const out = [];
  for (const [k, v] of kv) {
    if (!k.startsWith('games/') || (v.updated || 0) < cutoff) continue;
    // The list only needs a summary: send the round number, not the whole deck.
    const { state, fx, ...rest } = v;
    out.push({ id: k.slice(6), data: { ...rest, state: state ? { round: state.round } : null } });
  }
  out.sort((a, b) => ((b.data[field] || 0) - (a.data[field] || 0)) * (sub.dir === 'asc' ? -1 : 1));
  return out.slice(0, Math.min(Number(sub.limit) || 40, 50));
}

function sendSub(ws, sid, sub) {
  if (sub.kind === 'doc') {
    const d = kv.get(sub.path);
    send(ws, { t: 'snap', sid, id: sub.path.split('/').pop(), exists: !!d, data: d ? dealer.redact(d) : null });
  } else if (sub.kind === 'list' && sub.coll === 'games') {
    send(ws, { t: 'list', sid, docs: listGames(sub) });
  } else if (sub.kind === 'list' && sub.coll === 'daily') {
    const day = Array.isArray(sub.where) && sub.where[0] === 'day' ? String(sub.where[2]) : '';
    const out = [];
    for (const [k, v] of kv) if (k.startsWith('daily/') && v.day === day) out.push({ id: k.slice(6), data: v });
    out.sort((a, b) => (b.data.score || 0) - (a.data.score || 0));
    send(ws, { t: 'list', sid, docs: out.slice(0, 200) });
  }
}

function broadcast(p) {
  for (const ws of clients)
    for (const [sid, sub] of ws.subs)
      if ((sub.kind === 'doc' && sub.path === p) || (sub.kind === 'list' && p.startsWith(sub.coll + '/'))) sendSub(ws, sid, sub);
}

function handle(ws, m) {
  const reply = (o) => send(ws, { rid: m.rid, ...o });
  switch (m.t) {
    case 'hello':
      // a device proves it is this player with its private key
      ws.uid = null;
      if (typeof m.uid === 'string' && UID.test(m.uid) && accounts.verify(m.uid, m.key)) {
        ws.uid = m.uid;
        if (m.name) setName(m.uid, m.name);
        return send(ws, { t: 'hello', ok: true });
      }
      return send(ws, { t: 'hello', ok: false });
    case 'link':
      if (!ws.uid) return reply({ t: 'err', msg: 'say hello first' });
      return reply({ t: 'ok', ...accounts.newCode(ws.uid) });
    case 'redeem': {
      const r = accounts.redeem(ws, m.code);
      return reply(r.err ? { t: 'err', msg: r.err } : { t: 'ok', ...r });
    }
    case 'save': {
      if (!ws.uid) return reply({ t: 'err', msg: 'say hello first' });
      const e = accounts.save(ws.uid, m.data);
      return reply(e ? { t: 'err', msg: e } : { t: 'ok' });
    }
    case 'queue':
      if (!ws.uid) return reply({ t: 'err', msg: 'say hello first' });
      return reply({ t: 'ok', ...ranked.join(ws.uid, m.icon, m.arms) });
    case 'unqueue':
      if (ws.uid) ranked.leave(ws.uid);
      return reply({ t: 'ok' });
    case 'ladder':
      return reply({ t: 'ok', ...ranked.ladder(ws.uid) });
    case 'load':
      if (!ws.uid) return reply({ t: 'err', msg: 'say hello first' });
      return reply({ t: 'ok', data: accounts.load(ws.uid) });
    case 'vis':
      ws.visible = !!m.v;
      return;
    case 'name':
      if (ws.uid) setName(ws.uid, m.name);
      return;
    case 'sub':
      if (ws.subs.size > 20) return;
      ws.subs.set(m.sid, { kind: m.kind, path: m.path, coll: m.coll, order: m.order, dir: m.dir, limit: m.limit, where: m.where });
      return sendSub(ws, m.sid, ws.subs.get(m.sid));
    case 'unsub':
      ws.subs.delete(m.sid);
      return;
    case 'profiles': {
      const ids = Array.isArray(m.ids) ? m.ids.slice(0, 60) : [];
      return reply({ t: 'ok', map: Object.fromEntries(ids.map((id) => [id, { name: (kv.get('user/' + id) || {}).name || '' }])) });
    }
    case 'push-sub': {
      const s = m.sub;
      if (!ws.uid || !s || typeof s.endpoint !== 'string' || !s.keys) return reply({ t: 'err', msg: 'bad subscription' });
      const list = (kv.get('push/' + ws.uid) || []).filter((x) => x.endpoint !== s.endpoint);
      list.push({ endpoint: s.endpoint, keys: s.keys });
      put('push/' + ws.uid, list.slice(-5));
      return reply({ t: 'ok' });
    }
    case 'move': {
      if (!ws.uid) return reply({ t: 'err', msg: 'say hello first' });
      if (typeof m.path !== 'string' || !GAME_PATH.test(m.path)) return reply({ t: 'err', msg: 'bad path' });
      return dealer.move(ws.uid, m, reply);
    }
    case 'set':
    case 'update':
    case 'delete': {
      if (!ws.uid) return reply({ t: 'err', msg: 'say hello first' });
      if (typeof m.path === 'string' && DAILY_PATH.test(m.path)) return daily(ws, m, reply);
      if (typeof m.path !== 'string' || !GAME_PATH.test(m.path)) return reply({ t: 'err', msg: 'bad path' });
      const prev = kv.get(m.path);
      const refused = dealer.guard(prev, m);
      if (refused) return reply({ t: 'err', msg: refused });
      if (m.t === 'set' && !prev && m.data && m.data.dealer && m.data.state) return reply({ t: 'err', msg: 'a new game starts in the lobby' });
      if (m.t === 'delete') {
        if (prev && prev.host !== ws.uid) return reply({ t: 'err', msg: 'only the host can delete a game' });
        put(m.path, undefined);
      } else {
        if (!m.data || typeof m.data !== 'object' || Array.isArray(m.data)) return reply({ t: 'err', msg: 'bad data' });
        if (m.t === 'update' && !prev) return reply({ t: 'err', msg: 'no such game' });
        const next = m.t === 'set' ? m.data : { ...prev, ...m.data };
        if (JSON.stringify(next).length > 250000) return reply({ t: 'err', msg: 'too large' });
        put(m.path, next);
        maybePush(m.path, prev, next);
      }
      reply({ t: 'ok' });
      return broadcast(m.path);
    }
  }
}

// Daily Deal scores: one document per player, which only that player can write.
function daily(ws, m, reply) {
  if (m.path !== 'daily/' + ws.uid) return reply({ t: 'err', msg: 'you can only post your own score' });
  if (m.t === 'delete') put(m.path, undefined);
  else {
    const d = m.data || {};
    if (!DAY.test(String(d.day))) return reply({ t: 'err', msg: 'bad day' });
    const marks = Array.isArray(d.marks) ? d.marks.slice(0, 5).map((x) => String(x).slice(0, 2)) : [];
    const rec = { day: d.day, score: Math.max(0, Math.min(2000, Math.round(Number(d.score) || 0))), marks, icon: String(d.icon || '').slice(0, 12), uid: ws.uid, done: !!d.done, updated: Date.now() };
    put(m.path, m.t === 'update' ? { ...(kv.get(m.path) || {}), ...rec } : rec);
  }
  reply({ t: 'ok' });
  broadcast(m.path);
}

function setName(uid, name) {
  const n = String(name || '').replace(/\s+/g, ' ').trim().slice(0, 18);
  if (!n) return;
  put('user/' + uid, { name: n });
}

const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 300000 });
wss.on('connection', (ws) => {
  ws.subs = new Map();
  ws.alive = true;
  ws.budget = 60;
  clients.add(ws);
  ws.on('pong', () => (ws.alive = true));
  ws.on('message', (raw) => {
    if (--ws.budget < 0) return; // simple flood guard
    let m;
    try {
      m = JSON.parse(raw);
    } catch (e) {
      return;
    }
    try {
      handle(ws, m);
    } catch (e) {
      console.error(e);
    }
  });
  ws.on('close', () => {
    clients.delete(ws);
    // nobody waits in the ranked line without a device connected
    if (ws.uid && ![...clients].some((c) => c.uid === ws.uid)) ranked.leave(ws.uid);
  });
});
setInterval(() => {
  for (const ws of clients) {
    ws.budget = 60;
    if (!ws.alive) {
      ws.terminate();
      continue;
    }
    ws.alive = false;
    ws.ping();
  }
}, 15000);

initStore()
  .then(() => {
    vapidPublic = initPush();
    dealer.init({ kv, put, broadcast, maybePush, onDone: ranked.onDone });
    ranked.init({ kv, put, dealer, tell: (uid, msg) => { for (const c of clients) if (c.uid === uid) send(c, msg); } });
    accounts.init({ kv, put });
    cleanup();
    setInterval(cleanup, 12 * 3600e3);
    server.listen(PORT, () => console.log(`Empire Run is running on port ${PORT}`));
  })
  .catch((e) => {
    console.error('Could not start:', e);
    process.exit(1);
  });
process.on('SIGTERM', async () => {
  await flush();
  process.exit(0);
});
