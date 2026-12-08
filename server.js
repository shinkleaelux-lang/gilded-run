// Gilded Run server: serves the game, keeps online games in sync over
// WebSockets, and sends push notifications when it's someone's turn.
// Storage: Postgres when DATABASE_URL is set, otherwise a JSON file in DATA_DIR.
const http = require('http');
const fs = require('fs');
const path = require('path');
const { WebSocketServer } = require('ws');
const webpush = require('web-push');

const PORT = process.env.PORT || 3000;
const PUB = path.join(__dirname, 'public');
const DATA = process.env.DATA_DIR || path.join(__dirname, 'data');
const KEEP_DAYS = 30;
const GAME_PATH = /^games\/[A-Z0-9]{5}$/;
const UID = /^u_[a-z0-9]{8,48}$/;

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

function maybePush(id, prev, next) {
  const to = next.turn;
  if (!to || next.status !== 'play' || to === next.by || (prev && prev.turn === to)) return;
  // Skip when that player is looking at the game right now: the page chimes for them already.
  for (const c of clients) if (c.uid === to && c.visible) return;
  const subs = kv.get('push/' + to) || [];
  const payload = JSON.stringify({
    title: 'Your turn in Gilded Run',
    body: `Game ${id.split('/')[1]} is waiting for your move.`,
    tag: 'gr-' + id,
    url: '/',
  });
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
  '.svg': 'image/svg+xml',
  '.json': 'application/json',
};
const HEAD_EXTRA =
  '<link rel="manifest" href="/manifest.webmanifest">' +
  '<link rel="apple-touch-icon" href="/apple-touch-icon.png">' +
  '<meta name="apple-mobile-web-app-title" content="Gilded Run">' +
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
    res.setHeader('Cache-Control', ext === '.png' ? 'public, max-age=86400' : 'no-cache');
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
    send(ws, { t: 'snap', sid, id: sub.path.split('/').pop(), exists: !!d, data: d || null });
  } else if (sub.kind === 'list' && sub.coll === 'games') {
    send(ws, { t: 'list', sid, docs: listGames(sub) });
  }
}

function broadcast(p) {
  for (const ws of clients)
    for (const [sid, sub] of ws.subs) if ((sub.kind === 'doc' && sub.path === p) || sub.kind === 'list') sendSub(ws, sid, sub);
}

function handle(ws, m) {
  const reply = (o) => send(ws, { rid: m.rid, ...o });
  switch (m.t) {
    case 'hello':
      if (typeof m.uid === 'string' && UID.test(m.uid)) {
        ws.uid = m.uid;
        if (m.name) setName(m.uid, m.name);
      }
      return;
    case 'vis':
      ws.visible = !!m.v;
      return;
    case 'name':
      if (ws.uid) setName(ws.uid, m.name);
      return;
    case 'sub':
      if (ws.subs.size > 20) return;
      ws.subs.set(m.sid, { kind: m.kind, path: m.path, coll: m.coll, order: m.order, dir: m.dir, limit: m.limit });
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
    case 'set':
    case 'update':
    case 'delete': {
      if (!ws.uid) return reply({ t: 'err', msg: 'say hello first' });
      if (typeof m.path !== 'string' || !GAME_PATH.test(m.path)) return reply({ t: 'err', msg: 'bad path' });
      const prev = kv.get(m.path);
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
  ws.on('close', () => clients.delete(ws));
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
    cleanup();
    setInterval(cleanup, 12 * 3600e3);
    server.listen(PORT, () => console.log(`Gilded Run is running on port ${PORT}`));
  })
  .catch((e) => {
    console.error('Could not start:', e);
    process.exit(1);
  });
process.on('SIGTERM', async () => {
  await flush();
  process.exit(0);
});
