// The Empire Run rules, run on the server. The rules are not copied here: they
// are read from the game page itself (public/index.html), from the sections
// marked /*E{*/ ... /*}E*/, so the phones and the server always play by the
// exact same code. Sound, effects and screen hooks become no-ops.
const fs = require('fs');
const path = require('path');

const PAGE = path.join(__dirname, 'public', 'index.html');

function extract(html) {
  const out = [];
  const re = /\/\*E\{\*\/([\s\S]*?)\/\*\}E\*\//g;
  let m;
  while ((m = re.exec(html))) out.push(m[1]);
  if (!out.length) throw new Error('No rules sections found in index.html');
  return out.join('\n');
}

const API = [
  'makeGame', 'startRound', 'autoDraft', 'draftPick', 'take', 'doDraw', 'gain', 'takeWin', 'playAct', 'apply', 'run',
  'score', 'endRound', 'nextRound', 'stand', 'actives', 'distinct', 'over', 'actTargets', 'draftOrder', 'refillWin',
  'botMove', 'useArm', 'canArm', 'botArm', 'armTargets', 'cleanArms', 'botDraw', 'botPick', 'botWin', 'botDraft', 'botAct', 'bustOdds', 'actor', 'tg', 'wn', 'rb', 'BR', 'lvl',
];

let SRC = null;
function source() {
  if (!SRC) SRC = extract(fs.readFileSync(PAGE, 'utf8'));
  return SRC;
}

// A fresh engine with its own game slot. use(state) points it at a game; every
// rule then reads and writes that state object in place.
function createEngine() {
  const body = `
    let S = null, VIEW = 'net', ME = null, FXL = [], SNDL = [];
    const snd = (n, v) => { SNDL.push({ n, v }); }, fx = (o) => { FXL.push(o); }, sfx = () => {};
    const ICONS = [['tophat'], ['coupe'], ['martini'], ['moon'], ['gem'], ['lotus'], ['tower'], ['cocktail']];
    const defIcon = i => ICONS[i % ICONS.length][0];
    const DDR = 5;
    ${source()}
    return {
      use(s) { S = s; return s; },
      get state() { return S; },
      ARMS,
      // effects and sounds the last moves produced, for the phones to play
      drain() { const o = { fx: FXL.slice(0, 6), snd: SNDL.slice(-6) }; FXL = []; SNDL = []; return o; },
      ${API.map((n) => `${n}: (...a) => ${n}(...a)`).join(',\n      ')}
    };`;
  return new Function(body)();
}

module.exports = { createEngine, extract, source };
