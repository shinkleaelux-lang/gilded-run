// The dealer: for online games created on this server, the server is the only
// one that shuffles, deals and changes the game. Phones send moves; the dealer
// checks the sender may make that move, applies it with the shared rules,
// plays the computer seats, and sends phones a copy without the deck order.
const { createEngine } = require('./engine');

const E = createEngine();
const TARGET = 275, QUICK = 100;
const ICONS = ['tophat', 'coupe', 'martini', 'moon', 'gem', 'lotus', 'tower', 'cocktail'];
const BOT_MS = +process.env.DEALER_BOT_MS || 1100, FX_MS = +process.env.DEALER_FX_MS || 2300;
// ranked games only: the turn timer, how fast the house plays for someone who is away, and the pause between rounds
const TURN_MS = +process.env.RANKED_TURN_MS || 20000, AWAY_MS = +process.env.RANKED_AWAY_MS || 3000, END_MS = +process.env.RANKED_END_MS || 9000;
const MISSES = 2; // timeouts in a row before a seat counts as away

let kv, put, broadcast, maybePush, onDone = () => null;
const timers = new Map();

function init(o) {
  ({ kv, put, broadcast, maybePush } = o);
  if (o.onDone) onDone = o.onDone;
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

// whose choice the game is waiting on: a target choice comes before the turn
const mover = (s) => (s.pend ? s.pend.from : E.actor());

// What phones may see: the deck keeps its size but not its cards. The clock is
// sent as time left, so a phone's own clock being off doesn't matter.
function redact(d) {
  if (!d || !d.dealer || !d.state || !Array.isArray(d.state.deck)) return d;
  const out = { ...d, state: { ...d.state, deck: d.state.deck.map(() => ({ k: 'x' })) } };
  if (d.clock) out.clock = { ...d.clock, left: Math.max(0, d.clock.at - Date.now()) };
  return out;
}

// Ranked games: who the clock is running for, and until when.
function clockFor(d, s) {
  if (!d.ranked) return null;
  const now = Date.now();
  if (s.phase === 'end') return { uid: null, end: true, ms: END_MS, at: now + END_MS };
  if (s.phase !== 'play' && s.phase !== 'draft') return null;
  const p = s.players[mover(s)];
  if (!p || p.bot) return null;
  const ms = d.away && d.away[p.uid] ? AWAY_MS : TURN_MS;
  return { uid: p.uid, ms, at: now + ms };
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
  next.clock = clockFor(next, s);
  if (next.ranked && next.status === 'done' && !next.rated) {
    next.rated = true;
    next.result = onDone(next);
  }
  clearTimeout(timers.get(path));
  timers.delete(path);
  put(path, next);
  maybePush(path, d, next);
  broadcast(path);
  settle(path);
  return next;
}

// Moves the server makes by itself: computer seats after a short pause (longer
// when the last move had an effect to watch); in ranked games, a move for a
// person whose time ran out, and the next round once the tally has been seen.
function settle(path) {
  if (timers.has(path)) return;
  const d = kv.get(path);
  if (!d || !d.dealer || !d.state || d.status !== 'play') return;
  E.use(d.state);
  const s = d.state;
  if (s.phase === 'end') {
    if (d.ranked && d.clock) later(path, d.clock.at - Date.now(), () => (E.nextRound(), true));
    return;
  }
  if (s.phase !== 'play' && s.phase !== 'draft') return;
  const who = mover(s), p = s.players[who];
  if (!p) return;
  if (p.bot) return later(path, BOT_MS + ((d.fx || []).length ? FX_MS : 0), () => E.botMove());
  if (d.ranked && d.clock && d.clock.uid === p.uid) later(path, d.clock.at - Date.now(), (cur) => housePlays(cur, p.uid), 'clock');
}

function later(path, ms, fn, by) {
  const seq = kv.get(path).seq;
  timers.set(path, setTimeout(() => {
    timers.delete(path);
    const cur = kv.get(path);
    if (!cur || !cur.state || cur.status !== 'play' || cur.seq !== seq) return settle(path);
    E.use(cur.state);
    E.drain();
    const extra = fn(cur);
    if (extra) commit(path, typeof extra === 'object' ? extra : cur, by || 'house');
  }, Math.max(0, ms)));
}

// Time ran out: the house makes the move this person's seat would, as a normal
// computer would. After a few in a row the seat counts as away and is played quickly.
function housePlays(d, uid) {
  const s = E.state, who = mover(s), p = s.players[who];
  if (!p || p.uid !== uid || p.bot) return false;
  const was = p.bot;
  p.bot = 'normal';
  let moved = false;
  try { moved = E.botMove(); } finally { s.players[who].bot = was; }
  if (!moved) return false;
  const miss = { ...(d.miss || {}), [uid]: ((d.miss || {})[uid] || 0) + 1 };
  return { ...d, miss, away: { ...(d.away || {}), [uid]: miss[uid] >= MISSES } };
}

// streetOnly: ranked tables play every weapon at its first level
function newGame(seats, len, streetOnly) {
  const g = E.makeGame(
    seats.map((s, k) => ({ uid: s.bot ? null : s.uid, bot: s.bot || false, name: s.bot ? 'Computer ' + (k + 1) : '', icon: s.icon || ICONS[k % ICONS.length], pt: s.pt && typeof s.pt === 'object' ? s.pt : null, arms: s.bot ? [] : E.cleanArms(s.arms, streetOnly ? 0 : undefined) })),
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
  if (d.ranked && k === 'again') return no('ranked games can’t be replayed: find a new ranked game');
  const s = E.use(d.state);
  const seat = (j) => s.players[j] && !s.players[j].bot && s.players[j].uid === uid;
  const inGame = s.players.some((p) => p.uid === uid);
  E.drain();

  switch (k) {
    case 'again': {
      if (d.host !== uid) return no('only the host can restart');
      E.use(newGame(s.players.map((p) => ({ uid: p.uid, bot: p.bot, icon: p.icon, pt: p.pt, arms: p.arms })), s.target === QUICK ? 'quick' : 'std'));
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
    case 'arm': {
      if (s.phase !== 'play' || s.pend || !seat(s.cur) || i == null || !E.canArm(s.cur, i)) return no('you can’t use that weapon now');
      E.useArm(s.cur, i, Number.isInteger(mv.t) ? mv.t : undefined);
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
  // a person who makes their own move takes their seat back from the house
  const back = d.ranked && ((d.miss || {})[uid] || (d.away || {})[uid]) ? { ...d, miss: { ...d.miss, [uid]: 0 }, away: { ...d.away, [uid]: false } } : d;
  commit(path, back, uid);
  reply({ t: 'ok' });
}

// Start a game the server set up itself (ranked matches).
function startGame(path, base, seats, len) {
  E.use(newGame(seats, len, !!base.ranked));
  return commit(path, base, 'house');
}

module.exports = { init, move, redact, guard, settle, startGame };
