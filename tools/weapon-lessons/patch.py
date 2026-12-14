#!/usr/bin/env python3
# Weapon rules v2: weapons reload, two a round, damage that scales, Vendetta, balance pass.
# usage: patch.py src.html out.html
import sys
src, out = sys.argv[1], sys.argv[2]
s = open(src).read()

def rep(a, b, n=1):
    global s
    c = s.count(a)
    if c != n:
        raise SystemExit(f'expected {n} of {a[:80]!r}, found {c}')
    s = s.replace(a, b)

# --- rules (engine sections) ---
# card text
rep("letter:{n:'Letter Opener',who:'dizzy',tg:0,base:'Draw a card safely: a duplicate is set aside.'",
    "letter:{n:'Letter Opener',who:'dizzy',tg:0,base:'+2 points. Draw two cards safely: a duplicate is set aside and pays +2.'")
rep("base:'Cut an opponent’s highest number. They lose 1 Heat.'",
    "base:'+3 points. Cut an opponent’s highest number. They lose 1 Heat.'")
rep("base:'An opponent draws a card now and loses their Window this round.'",
    "base:'+3 points. An opponent draws a card now and loses their Window this round.'")
rep("base:'Shake down an opponent: take 5 of their points this round.'",
    "base:'Shake down an opponent: take a quarter of their points this round (at least 5).'")
rep("base:'Hidden: blocks the first card or weapon aimed at you.'",
    "base:'Hidden: blocks the first card or weapon aimed at you. Reloads 4 rounds after it fires.'")
rep("base:'An opponent loses all their Heat, and 3 points this round.'",
    "base:'An opponent loses all their Heat, and 3 points this round plus 2 for each Heat lost.'")
rep("base:'Every opponent still in draws a card and loses their Window.'",
    "base:'+4 points. Every opponent still in draws a card and loses their Window.'")
rep("/* Your Hand: weapons. Bring up to 3; each works once a game, one a round.",
    "/* Your Hand: weapons. Bring up to 3; each works once a round, two a round, and reloads next round (the Derringer after DRL rounds).")

# effects
rep("if(w==='letter'){const n=1+(e.extra||0);", "if(w==='letter'){me.adj+=2;const n=2+(e.extra||0);")
rep("S.disc.push(d);set++;me.adj+=e.consol||0}", "S.disc.push(d);set++;me.adj+=(e.consol||0)+2}")
rep("else if(w==='switch'){const n=1+(e.extra||0);", "else if(w==='switch'){me.adj+=3;const n=1+(e.extra||0);")
rep("else if(w==='revolver'){const n=1+(e.extra||0);", "else if(w==='revolver'){me.adj+=3;const n=1+(e.extra||0);")
rep("else if(w==='tommy'){for(const j of actTargets(from))", "else if(w==='tommy'){me.adj+=4;for(const j of actTargets(from))")
rep("const v=Math.min(5+(e.take||0),score(q));q.adj-=v;me.adj+=v;",
    "const v=Math.min(Math.max(5+(e.take||0),Math.round(score(q)/4)),score(q));q.adj-=v;me.adj+=v;")
rep("q.heat=0;const v=Math.min(3+(e.take||0),score(q));",
    "const hl=q.heat||0;q.heat=0;const v=Math.min(3+(e.take||0)+2*hl,score(q));")
# bots value the Knuckles by what they now take
rep("const want=5+(e.take||0),m=Math.min(want,score(q));",
    "const want=Math.max(5+(e.take||0),Math.round(score(q)/4)),m=Math.min(want,score(q));")

# two a round; remember the round a weapon was used
rep("a.u=true;p.armR=true;p.plays++;", "a.u=true;a.ur=S.round;p.armN=(p.armN||0)+1;p.armR=p.armN>=ARMN;p.plays++;")
rep("d.n=(d.n||0)+1;if(d.n>=1+(e.extra||0))d.u=true;", "d.n=(d.n||0)+1;if(d.n>=1+(e.extra||0)){d.u=true;d.ur=S.round}")

# reload at the start of each round: everything but the Derringer comes back next round
rep("/*E{*/function startRound(){S.players.forEach(p=>{",
    "/*E{*/const ARMN=2,DRL=4;\n"
    "// rounds until a used weapon is back (0 = ready)\n"
    "const armBack=a=>!a.u?0:a.w==='derringer'?Math.max(1,(a.ur!=null?a.ur:S.round)+DRL-S.round):1;\n"
    "function reload(p){(p.arms||[]).forEach(a=>{if(!a.u)return;if(a.ur==null)a.ur=S.round-1;if(S.round-a.ur>=(a.w==='derringer'?DRL:1)){a.u=false;a.ur=null;a.n=0}})}\n"
    "function startRound(){S.players.forEach(p=>{reload(p);p.armN=0;p.vend=null;")

# Vendetta: when an opponent's weapon lands on you, your longest-used weapon reloads at once
rep("function applyArm(c,from,t){const P=S.players,me=P[from],q=P[t],l=c.l|0,w=c.v,e=armEff(w,l,c.pk);if(e.ub)c={...c,ub:1};\n if(t!==from&&!c.rf&&guardArm(c,from,t))return;",
    "function applyArm(c,from,t){const P=S.players,me=P[from],q=P[t],l=c.l|0,w=c.v,e=armEff(w,l,c.pk);if(e.ub)c={...c,ub:1};\n if(t!==from&&!c.rf&&guardArm(c,from,t))return;\n if(t!==from)vendetta(t,from);")
rep("const charmOf=()=>({k:'act',v:'charm',id:1999});",
    "const charmOf=()=>({k:'act',v:'charm',id:1999});\n"
    "function vendetta(t,from){const q=S.players[t];if(!q||!q.arms)return;const u=q.arms.filter(a=>a.u&&!ARMS[a.w].react).sort((a,b)=>(a.ur!=null?a.ur:-1)-(b.ur!=null?b.ur:-1))[0];if(!u)return;\n"
    " u.u=false;u.ur=null;u.n=0;q.vend=from;log(`Vendetta: ${N(t)}’s ${ARMS[u.w].n} reloads.`);fx({t:'arm',w:u.w,l:u.l|0,by:N(t),txt:`Vendetta! ${N(t)}’s ${ARMS[u.w].n} reloads.`})}")

# --- screen text ---
rep("<small>One a round. Each works once a game.</small>", "<small>Two a round. Each reloads next round.</small>")
rep("each works once a game, one a round.", "two a round, and each reloads next round.")
rep("Each works once a game.", "Two a round, and each reloads next round.")

# fan: show when a used weapon is back, and how many are left this round
rep("<div class=\"card\">${armFace(a.w,a.l)}</div></div>`}).join('')}</div>`}",
    "<div class=\"card\">${armFace(a.w,a.l)}</div>${a.u?`<i class=\"back\">${armBack(a)>1?`Back in ${armBack(a)}`:'Back next round'}</i>`:''}</div>`}).join('')}"
    "</div>`}")

rep("<span${play&&cp.bot?' class=\"think\"':''}>${tag}</span></div>", "<span${play&&cp.bot?' class=\"think\"':''}>${tag}</span>${wLeft()}</div>")
rep("function fanHTML(){", "// how many weapons you can still use this round, shown beside 'your turn'\nfunction wLeft(){const fi=focusIdx(),p=S.players[fi];if(!SHELL()||!p||!p.arms||!p.arms.length||S.phase!=='play'||S.cur!==fi||!mine(fi)||p.bot||p.st!=='in')return '';const n=Math.max(0,ARMN-(p.armN||0));\n return `<span class=\"wleft${n?'':' none'}\" title=\"Weapons you can still use this round\"><b>${'◆'.repeat(n)}${'◇'.repeat(ARMN-n)}</b> ${n===1?'1 weapon':n+' weapons'} left</span>`}\nfunction fanHTML(){")
css = """
/* weapon reloads */
.fc.used,.fc.used.peek,.fan .fc.used,.sh2 .fan .fc.used.peek,.sh2 .fan .fc.used:hover{filter:none}
.fan .fc.used .card{filter:grayscale(1) brightness(.4)}
.sh2 .fan .fc.used.peek .card,.sh2 .fan .fc.used:hover .card{filter:grayscale(1) brightness(.75)}
.fc .back{position:absolute;left:50%;top:46%;transform:translate(-50%,-50%) rotate(-14deg);width:118%;text-align:center;white-space:normal;font:700 clamp(8px,2.4cqw,12px)/1.15 'Josefin Sans',sans-serif;letter-spacing:.08em;text-transform:uppercase;color:#1a0f05;background:linear-gradient(#f6e3a8,#d6ac52);border:1px solid #7a5520;box-shadow:0 2px 6px rgba(0,0,0,.6);padding:2px 3px;font-style:normal;pointer-events:none;z-index:2}
.play .turn .wleft{margin-left:auto;flex:none;white-space:nowrap;font:600 12px/1 'Josefin Sans',sans-serif;letter-spacing:.04em;color:#f3dca0;padding:4px 8px;border:1px solid var(--line);border-radius:999px}.play .turn .wleft b{color:var(--gold);letter-spacing:.1em;font-weight:400}.play .turn .wleft.none{opacity:.5}
"""
i = s.rindex('</style>'); s = s[:i] + css + s[i:]
open(out, 'w').write(s)
print('ok', len(s))
