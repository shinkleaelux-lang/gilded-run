// Player accounts: each device proves who it is with a private key, a short
// code moves an account to another device, and progress is saved on the server.
//
// Stored records:
//   acct/<uid>  { keys: [sha256 of each device key], created }
//   prof/<uid>  { save: <the game's progress>, t: <when the game last saved it> }
const crypto = require('crypto');

const KEY = /^[a-z0-9]{24,64}$/;
const CODE_CHARS = 'ACDEFHJKLMNPQRTUVWXY34679'; // no look-alikes such as O/0 or I/1
const CODE_MS = 10 * 60e3;
const MAX_DEVICES = 8;
const MAX_SAVE = 40000; // bytes of JSON

const hash = (k) => crypto.createHash('sha256').update(k).digest('hex');
const randKey = () => Array.from(crypto.randomBytes(32), (b) => (b % 36).toString(36)).join('');

let kv, put;
const codes = new Map(); // code -> { uid, exp }
let misses = 0; // wrong codes across everyone, this minute
setInterval(() => {
  misses = 0;
  const now = Date.now();
  for (const [c, v] of codes) if (v.exp < now) codes.delete(c);
}, 60e3).unref();

function init(o) {
  kv = o.kv;
  put = o.put;
}

// Returns true when the device may act as uid. A uid nobody has claimed yet is
// claimed by the first device that brings a key for it.
function verify(uid, key) {
  if (typeof key !== 'string' || !KEY.test(key)) return false;
  const a = kv.get('acct/' + uid);
  const h = hash(key);
  if (!a) {
    put('acct/' + uid, { keys: [h], created: Date.now() });
    return true;
  }
  return a.keys.includes(h);
}

function newCode(uid) {
  for (const [c, v] of codes) if (v.uid === uid) codes.delete(c);
  let c;
  do c = Array.from(crypto.randomBytes(6), (b) => CODE_CHARS[b % CODE_CHARS.length]).join('');
  while (codes.has(c));
  codes.set(c, { uid, exp: Date.now() + CODE_MS });
  return { code: c, mins: CODE_MS / 60e3 };
}

// A device types a code from another device: it gets that account and its own key.
function redeem(ws, code) {
  if ((ws.tries = (ws.tries || 0) + 1) > 8 || misses > 100) return { err: 'Too many tries. Wait a minute and try again.' };
  const c = String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const v = codes.get(c);
  if (!v || v.exp < Date.now()) {
    misses++;
    return { err: 'That code didn’t work. Codes last 10 minutes and work once.' };
  }
  codes.delete(c);
  const a = kv.get('acct/' + v.uid) || { keys: [], created: Date.now() };
  const key = randKey();
  put('acct/' + v.uid, { ...a, keys: [...a.keys, hash(key)].slice(-MAX_DEVICES) });
  return { uid: v.uid, key, name: (kv.get('user/' + v.uid) || {}).name || '' };
}

function save(uid, data) {
  const t = Number(data && data.t);
  if (!data || typeof data.save !== 'object' || !Number.isFinite(t)) return 'bad save';
  if (JSON.stringify(data.save).length > MAX_SAVE) return 'save too large';
  const cur = kv.get('prof/' + uid);
  if (cur && cur.t > t) return null; // an older copy from a device that was offline: keep the newer one
  put('prof/' + uid, { save: data.save, t: Math.min(t, Date.now() + 60e3) });
  return null;
}

const load = (uid) => kv.get('prof/' + uid) || null;

module.exports = { init, verify, newCode, redeem, save, load, KEY };
