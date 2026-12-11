// The dealer: for online games created on this server, the server is the only
// one that shuffles, deals and changes the game. Phones send moves; the dealer
// checks the sender may make that move, applies it with the shared rules,
// plays the computer seats, and sends phones a copy without the deck order.
const { createEngine } = require('./engine');

const E = createEngine();
const TARGET = 275, QUICK = 100;
const ICONS = ['tophat', 'coupe', 'martini', 'moon', 'gem', 'lotus', 'tower', 'cocktail'];
const BOT_MS = +process.env.DEALER_BOT_MS || 1100, FX_MS = +process.env.DEALER_FX_MS || 2300;

let kv, put, broadcast, maybePush;
const timers = new Map();

function init(o) {
  ({ kv, put, broadcast, maybePush } = o);
  // pick up computer turns that were waiting when the server last stopped
  for (const [k, v] of kv) if (k.startsWith('games/') && v.dealer && v.status === 'play') settle(k);
}

const seatsOf = (d) => Array.from({ length: Math.min(8, d.n || 0) }, (_, k) => d['s' + k]).filter(Boolean);

// the uid of the person whose move it is, or null while a computer or nobody is to move
function turnUid(s) {
  if (s.phase !== 'play' && s.phase !== 'draft') return null;
  const p = s.players[E.actor()];
  return p && !p.bot ? p.uid : null;
}

// What phones may see: the deck keeps its size but not its cards.
function redact(d) {
  if (!d || !d.dealer || !d.state || !Array.isArray(d.state.deck)) return d;
  return { ...d, state: { ...d.state, deck: d.state.deck.map(() => ({ k: 'x' })) } };
}

// Phones may still edit the lobby (seats, game length) and send reactions, never the game itself.
const LOBBY_KEYS = new Set(['n', 'len', 'updated', 'emo', 's0', 's1', 's2', 's3', 's4', 's5', 's6', 's7']);
function guard(prev, m) {
  if (!prev || !prev.dealer) return null;
  if (m.t === 'set') return 'this game is run by the dealer';
  if (m.t === 'delete') return null;
  for (const k of Object.keys(m.data || {})) {
    if (k === 'emo' || k === 'updated') continue;
    if (prev.status !== 'lobby' || !LOBBY_KEYS.has(k)) return 'the dealer runs this game: send a move instead';
  }
  return null;
}

function commit(path, d, by) {
  const s = E.state;
  const { fx, snd } = E.drain();
  const next = { ...d, state: s, seq: (d.seq || 0) + 1, updated: Date.now(), by, fx, snd, turn: turnUid(s), status: s.phase === 'over' ? 'done' : 'play' };
  put(path, next);
  maybePush(path, d, next);
  broadcast(path);
  settle(path);
  return next;
}

// If a computer is to move, play it after a short pause, longer when the last move had an effect to watch.
function settle(path) {
  if (timers.has(path)) return;
  const d = kv.get(path);
  if (!d || !d.dealer || !d.state || d.status !== 'play') return;
  E.use(d.state);
  const s = d.state;
  if (s.phase !== 'play' && s.phase !== 'draft') return;
  const who = E.actor();
  const p = s.pend ? s.players[s.pend.from] : s.players[who];
  if (!p || !p.bot) return;
  const wait = BOT_MS + ((d.fx || []).length ? FX_MS : 0);
  timers.set(path, setTimeout(() => {
    timers.delete(path);
    const cur = kv.get(path);
    if (!cur || !cur.state || cur.status !== 'play') return;
    E.use(cur.state);
    E.drain();
    if (E.botMove()) commit(path, cur, 'house');
  }, wait));
}

function newGame(seats, len) {
  const g = E.makeGame(
    seats.map((s, k) => ({ uid: s.bot ? null : s.uid, bot: s.bot || false, name: s.bot ? 'Computer ' + (k + 1) : '', icon: s.icon || ICONS[k % ICONS.length], pt: s.pt && typeof s.pt === 'object' ? s.pt : null })),
    { target: len === 'quick' ? QUICK : TARGET }
  );
  E.use(g);
  E.drain();
  E.startRound();
  return g;
}

// m: { path, move: { k, i } } from player uid
function move(uid, m, reply) {
  const path = m.path, mv = m.move || {};
  const d = kv.get(path);
  if (!d) return reply({ t: 'err', msg: 'no such game' });
  if (!d.dealer) return reply({ t: 'err', msg: 'this game is not run by the dealer' });
  const k = String(mv.k || ''), i = Number.isInteger(mv.i) ? mv.i : null;
  const no = (msg) => reply({ t: 'err', msg });

  if (k === 'start') {
    if (d.status !== 'lobby') return no('already started');
    if (d.host !== uid) return no('only the host can start');
    const seats = seatsOf(d);
    if (seats.length < 2 || seats.some((s) => !s.uid && !s.bot)) return no('fill every seat first');
    E.use(newGame(seats, d.len));
    commit(path, d, uid);
    return reply({ t: 'ok' });
  }
  if (!d.state) return no('not started');
  const s = E.use(d.state);
  const seat = (j) => s.players[j] && !s.players[j].bot && s.players[j].uid === uid;
  const inGame = s.players.some((p) => p.uid === uid);
  E.drain();

  switch (k) {
    case 'again': {
      if (d.host !== uid) return no('only the host can restart');
      E.use(newGame(s.players.map((p) => ({ uid: p.uid, bot: p.bot, icon: p.icon, pt: p.pt })), s.target === QUICK ? 'quick' : 'std'));
      break;
    }
    case 'dpick': {
      if (s.phase !== 'draft' || !seat(s.draft.order[s.draft.k])) return no('not your pick');
      if (i == null || i < 0 || i >= s.draft.offer.length) return no('no such card');
      E.draftPick(i);
      break;
    }
    case 'draw':
    case 'stand':
    case 'wtake':
    case 'play': {
      if (s.phase !== 'play' || s.pend || !seat(s.cur) || s.players[s.cur].st !== 'in') return no('not your turn');
      if (k === 'draw') { s.tasks = [{ p: s.cur }]; E.run(); }
      else if (k === 'stand') E.stand(s.cur);
      else if (k === 'wtake') {
        if (i == null || i < 0 || i >= s.win.length || s.players[s.cur].win) return no('you cannot take that card');
        E.takeWin(s.cur, i);
      } else {
        if (!s.players[s.cur].act || !E.actTargets(s.cur).length) return no('no card to play');
        E.playAct(s.cur);
      }
      break;
    }
    case 'pick': {
      const pd = s.pend;
      if (!pd || !seat(pd.from)) return no('not your choice');
      if (!pd.t.includes(i)) return no('not a valid target');
      s.pend = null;
      E.apply(pd.c, pd.from, i);
      E.run(!pd.play);
      break;
    }
    case 'next': {
      if (s.phase !== 'end' || !inGame) return no('not now');
      E.nextRound();
      break;
    }
    default:
      return no('unknown move');
  }
  commit(path, d, uid);
  reply({ t: 'ok' });
}

module.exports = { init, move, redact, guard, settle };
