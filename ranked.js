// Ranked play: a matchmaking queue, trophies worked out by the server when a
// ranked game ends, and a ladder. Ranked games are one-on-one quick games, run by the dealer with a turn timer (see dealer.js).
// If no one is found in BOT_MS, or the player asks, they play a computer rival
// (hard, with weapons at the same total level). Those games give half the
// trophies and no winner's bonus.
//
// Stored records:
//   rank/<uid>  { tro: trophies, g: games, w: wins, best: highest trophies, t: last played }
const MAX = 2; // ranked is one against one
const STALE_MS = 5 * 60e3;
const GEAR_STEP_MS = +process.env.RANKED_GEAR_MS || 20000;
const K = 60;
const BOT_MS = +process.env.RANKED_BOT_MS || 20000;
const WEAPONS = ['letter', 'switch', 'revolver', 'knuckles', 'derringer', 'cane', 'ring', 'tommy'];
const RIVALS = ['Lucky Dawes', 'Velma Crane', 'Moe Kessler', 'Slick Morgan', 'Ruby Lark', 'Duke Harlan', 'Nell Sorrow', 'Ace Delaney'];

const TIERS = [[0, 'Cellar'], [300, 'Lobby'], [700, 'Ballroom'], [1200, 'Penthouse']];
const tier = (t) => TIERS.filter((x) => t >= x[0]).pop()[1];

let kv, put, dealer, tell;
const queue = new Map(); // uid -> { uid, tro, icon, at }

function init(o) {
  ({ kv, put, dealer, tell } = o);
  setInterval(match, 1000).unref();
}

const rec = (uid) => kv.get('rank/' + uid) || { tro: 0, g: 0, w: 0, best: 0 };

function join(uid, icon, arms, house) {
  queue.set(uid, { uid, house: !!house, tro: rec(uid).tro, icon: String(icon || '').slice(0, 12), arms: Array.isArray(arms) ? arms.slice(0, 3) : [], gear: gearOf(arms), at: (queue.get(uid) || {}).at || Date.now() });
  return { waiting: queue.size };
}
const leave = (uid) => queue.delete(uid);
// How upgraded a loadout is: the levels of the (up to 3, different) weapons brought, 0 to 9.
function gearOf(arms) {
  const seen = new Set();
  return (Array.isArray(arms) ? arms : []).filter((x) => x && typeof x.w === 'string' && !seen.has(x.w) && seen.add(x.w)).slice(0, 3)
    .reduce((t, x) => t + Math.max(0, Math.min(3, x.l | 0)), 0);
}

// Pair players with close trophies and similarly upgraded weapons. The longer
// someone waits, the wider both ranges: weapons start within 1 level in total
// and widen by 1 every GEAR_STEP_MS.
function match() {
  const now = Date.now();
  const line = [...queue.values()].sort((a, b) => a.at - b.at);
  const used = new Set();
  for (const a of line) {
    if (now - a.at > STALE_MS) { queue.delete(a.uid); continue; }
    if (used.has(a.uid)) continue;
    const range = 150 + 30 * ((now - a.at) / 1000), gr = 1 + Math.floor((now - a.at) / GEAR_STEP_MS);
    const gap = (b) => Math.abs(b.tro - a.tro) / 150 + Math.abs(b.gear - a.gear);
    const group = [a, ...line.filter((b) => b !== a && !used.has(b.uid) && Math.abs(b.tro - a.tro) <= range && Math.abs(b.gear - a.gear) <= gr).sort((x, y) => gap(x) - gap(y))].slice(0, MAX);
    if (group.length >= MAX) {
      group.forEach((g) => { used.add(g.uid); queue.delete(g.uid); });
      start(group);
    } else if (a.house || now - a.at >= BOT_MS) {
      used.add(a.uid); queue.delete(a.uid);
      start([a], rival(a.gear));
    }
  }
}

// A computer rival: three weapons sharing the same total level as the player's, random perks.
function rival(gear) {
  const ws = WEAPONS.slice().sort(() => Math.random() - 0.5).slice(0, 3), l = [0, 0, 0];
  for (let g = Math.min(9, gear | 0); g > 0; g--) { const open = [0, 1, 2].filter((k) => l[k] < 3); l[open[Math.floor(Math.random() * open.length)]]++; }
  return { uid: null, bot: 'hard', name: RIVALS[Math.floor(Math.random() * RIVALS.length)], pt: null,
    arms: ws.map((w, k) => ({ w, l: l[k], pk: Array.from({ length: l[k] }, () => (Math.random() < 0.5 ? 1 : 0)) })) };
}

function start(group, bot) {
  const CH = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let id;
  do id = Array.from({ length: 5 }, () => CH[Math.floor(Math.random() * CH.length)]).join('');
  while (kv.has('games/' + id));
  const now = Date.now();
  const seats = group.map((g) => ({ uid: g.uid, bot: false, icon: g.icon || undefined, pt: null, arms: g.arms }));
  if (bot) seats.push(bot);
  const base = { status: 'lobby', dealer: true, ranked: true, vsBot: !!bot, host: null, created: now, updated: now, seq: 0, n: seats.length, len: 'quick' };
  seats.forEach((s, k) => (base['s' + k] = { ...s, icon: s.icon || null }));
  dealer.startGame('games/' + id, base, seats, 'quick');
  for (const g of group) tell(g.uid, { t: 'matched', id });
}

// A ranked game ended: everyone is compared with everyone else by final score.
function onDone(d) {
  const ps = d.state.players.filter((p) => p.uid && !p.bot);
  const bot = d.vsBot && d.state.players.find((p) => p.bot);
  if (bot && ps.length === 1) return vsBot(ps[0], bot);
  if (ps.length < 2) return null;
  const top = Math.max(...ps.map((p) => p.total));
  const before = Object.fromEntries(ps.map((p) => [p.uid, rec(p.uid)]));
  const result = {};
  for (const p of ps) {
    let sum = 0;
    for (const q of ps) {
      if (q === p) continue;
      const exp = 1 / (1 + Math.pow(10, (before[q.uid].tro - before[p.uid].tro) / 400));
      const got = p.total > q.total ? 1 : p.total === q.total ? 0.5 : 0;
      sum += got - exp;
    }
    const r = before[p.uid], won = p.total === top;
    const delta = Math.max(-r.tro, Math.round((K / (ps.length - 1)) * sum) + (won ? 5 : 0));
    const tro = r.tro + delta;
    put('rank/' + p.uid, { tro, g: r.g + 1, w: r.w + (won ? 1 : 0), best: Math.max(r.best || 0, tro), t: Date.now() });
    result[p.uid] = { d: delta, tro, tier: tier(tro), up: tier(tro) !== tier(r.tro) && tro > r.tro };
  }
  return result;
}

// One player against a computer rival rated at the player's own trophies:
// half the usual swing (+/-15, nothing for a tie) and no winner's bonus.
function vsBot(p, bot) {
  const r = rec(p.uid), got = p.total > bot.total ? 1 : p.total === bot.total ? 0.5 : 0;
  const delta = Math.max(-r.tro, Math.round((K / 2) * (got - 0.5)));
  const tro = r.tro + delta;
  put('rank/' + p.uid, { tro, g: r.g + 1, w: r.w + (got === 1 ? 1 : 0), best: Math.max(r.best || 0, tro), t: Date.now() });
  return { [p.uid]: { d: delta, tro, tier: tier(tro), up: tier(tro) !== tier(r.tro) && tro > r.tro, bot: true } };
}

function ladder(uid) {
  const all = [];
  for (const [k, v] of kv) if (k.startsWith('rank/')) all.push({ uid: k.slice(5), tro: v.tro, g: v.g });
  all.sort((a, b) => b.tro - a.tro || b.g - a.g);
  const name = (u) => (kv.get('user/' + u) || {}).name || 'Player';
  const mine = rec(uid);
  const place = all.findIndex((x) => x.uid === uid);
  return {
    top: all.slice(0, 20).map((x) => ({ uid: x.uid, name: name(x.uid), tro: x.tro, tier: tier(x.tro) })),
    me: { ...mine, tier: tier(mine.tro), place: place >= 0 ? place + 1 : null, of: all.length },
    waiting: queue.size,
    queued: queue.has(uid),
  };
}

module.exports = { init, join, leave, onDone, ladder, tier, TIERS };
