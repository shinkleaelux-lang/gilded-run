#!/usr/bin/env python3
# Weapon lessons in the Palace campaign: hand-off tips, lesson tables, one coaching moment, lesson stars,
# and a smoother difficulty curve. Apply after patch.py (weapon rules v2).  usage: lessons.py in.html out.html
import sys
src, out = sys.argv[1], sys.argv[2]
s = open(src).read()

def rep(a, b, n=1):
    global s
    c = s.count(a)
    if c != n:
        raise SystemExit(f'expected {n} of {a[:90]!r}, found {c}')
    s = s.replace(a, b)

# ---------- styles ----------
rep('.bossnote{', '''.lesson{display:grid;gap:3px;margin:10px 0;padding:10px 12px;border:1px solid #3fae86;border-radius:4px;background:linear-gradient(180deg,rgba(63,174,134,.16),rgba(63,174,134,.04));font-size:14px;text-align:left}
.lesson>span{justify-self:start;font-size:11px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:#0c1a14;background:#7fdcb5;border-radius:2px;padding:2px 6px}
.lesson b{color:var(--gold2,#f3dca0);font-size:15px}
.lesson i{font-style:normal;color:#9ff5cf;font-size:13.5px}
.ltip{display:flex;gap:10px;align-items:flex-start;margin:10px 0 4px;text-align:left}
.ltip blockquote{margin:0;font-style:italic}
.ltip small{display:block;margin-top:4px;opacity:.8;font-style:normal}
.lstar{color:#9ff5cf}
.coach{position:fixed;left:50%;transform:translateX(-50%);width:min(92vw,420px);z-index:400;display:flex;gap:10px;align-items:center;padding:10px 12px;border:1px solid #7fdcb5;border-radius:6px;background:rgba(10,18,14,.96);box-shadow:0 0 0 1px rgba(127,220,181,.3),0 8px 24px rgba(0,0,0,.6);font-size:14.5px;line-height:1.35;cursor:pointer;animation:cin .3s ease-out}
.coach b{color:#9ff5cf}.coach small{display:block;margin-top:3px;font-size:11.5px;opacity:.6}
.coach::after{content:'';position:absolute;left:var(--ax,50%);bottom:-8px;width:14px;height:14px;background:rgba(10,18,14,.96);border-right:1px solid #7fdcb5;border-bottom:1px solid #7fdcb5;transform:rotate(45deg)}
.coach .who{font-size:11px;letter-spacing:.1em;text-transform:uppercase;color:#7fdcb5;display:block;margin-bottom:2px}
@keyframes cin{from{opacity:0;transform:translate(-50%,8px)}}
.teach{box-shadow:0 0 0 2px #7fdcb5,0 0 18px rgba(127,220,181,.8)!important;border-radius:6px;animation:tpulse 1.4s ease-in-out infinite}
  .fan .fc.teachf{filter:drop-shadow(0 0 4px #9ff5cf) drop-shadow(0 0 12px #7fdcb5)!important;animation:none}
@keyframes tpulse{50%{box-shadow:0 0 0 3px #9ff5cf,0 0 28px rgba(127,220,181,1)}}
.bossnote{''')

# ---------- data and helpers (client side, next to the Palace data) ----------
rep('const TOUR=FLOORS.map(', '''/* weapon lessons: the table after you win a weapon teaches it */
const LESSON={
 '0-1':{w:'letter',only:1,k:'setaside',goal:'set aside a duplicate with the Letter Opener',txt:'Lou and Dizzy both push their luck. When the odds of a duplicate turn ugly, slit the deck open instead of drawing blind.'},
 '0-2':{w:'switch',k:'cut9',goal:'cut a 9 or higher',txt:'Rex sits on big numbers. Cut his best card before he banks it.'},
 '1-0':{w:'revolver',only:1,k:'rbust',goal:'shoot a rival who then busts',txt:'Opaline rides her luck. When she’s holding a fistful of cards, make her draw one more.'},
 '1-2':{w:'knuckles',k:'rob',goal:'rob the player with the biggest round',txt:'The Concierge banks big, steady rounds. Shake down whoever is having the best round.'},
 '2-2':{w:'derringer',k:'block',goal:'block an attack with the Derringer',txt:'Vera comes at you with a Revolver, a Switchblade and Brass Knuckles tonight. Your hidden Derringer stops the first one.'},
 '3-1':{w:'cane',k:'parry',goal:'survive a duplicate with the Cane Sword’s Charm',txt:'No Charms in the Penthouse draft. Draw the Cane Sword before a big push, not after.'},
 '3-2':{w:'ring',k:'ring2',goal:'poison a rival who has 2 or more Heat',txt:'The Proprietor builds Heat round after round. Burn it off with the Poison Ring.'}};
const TIPS={
 letter:'When the odds turn ugly, sugar, slit one open instead of drawing blind. A duplicate just gets set aside.',
 switch:'Don’t cut early, friend. Wait till somebody’s sitting on a big number, then take it off ’em.',
 revolver:'The Revolver makes ’em draw when they’re already sweating. Wait till they’re holding a fistful of cards.',
 knuckles:'Shake down whoever’s having the best round, sir or madam. Bigger round, bigger take.',
 derringer:'Keep it hidden, darling. The first person who comes for you gets a nasty surprise.',
 cane:'A Charm saves you from one duplicate. Draw the blade before you push your luck, not after.',
 ring:'…Heat is pride. Take it from them.',
 tommy:'When everyone is holding too many cards, pull the trigger. Then watch.'};
// rival adjustments that smooth the climb (from the campaign simulator)
const TOV={'2-0':{sterling:{arms:['switch']}},'2-1':{sterling:{arms:['switch']}},'2-2':{vera:{arms:['revolver','switch','knuckles'],l:2,bot:'normal'}},
 '3-1':{ivy:{l:1},count:{l:1,bot:'normal'}},'3-2':{proprietor:{l:2},count:{l:1,bot:'normal'}}};
const SHORTN={lou:'Lou',dizzy:'Dizzy',rex:'Rex',benny:'Benny',vera:'Vera',ivy:'Ivy',count:'The Count',proprietor:'The Proprietor',opaline:'Opaline',concierge:'The Concierge',sterling:'Sterling'};
const tov=(v,m,id)=>(TOV[v+'-'+m]||{})[id]||{};
function rivArms(v,m,id){const o=tov(v,m,id),l=o.l!=null?o.l:[1,2,2,3][v],ws=o.arms||(sigOf(id)?[sigOf(id)]:[]);return ws.map(w=>({w,l,pk:[0,1,0].slice(0,l)}))}
const armOf=w=>({w,l:RW.hand[w].l|0,pk:(RW.hand[w].pk||[]).slice(0,RW.hand[w].l|0)});
// what you bring: only the new weapon at a lesson table; at an exam the lesson weapon is always in your three
function lessonArms(v,m){const L=LESSON[v+'-'+m],A=myArms();if(!L||!RW.hand||!RW.hand[L.w])return A;if(L.only)return[armOf(L.w)];
 if(A.some(a=>a.w===L.w))return A;return[...A.slice(0,2),armOf(L.w)]}
function lessonPanel(v,m){const L=LESSON[v+'-'+m];if(!L||!RW.hand||!RW.hand[L.w])return '';const W=ARMS[L.w];
 return `<p class="lesson"><span>${L.only?'Lesson table':'Lesson'} · ${W.n}</span>${L.only?`<b>Bring only the ${W.n} you won from ${esc(CH[W.who].name)}.</b>`:''}<b${L.only?' style="font-size:14px;color:inherit"':''}>${esc(L.txt)}</b>${!L.only&&!myArms().some(a=>a.w===L.w)?`Your ${W.n} comes to this table in place of your third weapon.`:''}<i>★ Lesson star: ${esc(L.goal)}</i></p>`}
function tipHtml(w){const id=ARMS[w].who,c=CH[id];if(!c||!TIPS[w])return '';const nx=Object.entries(LESSON).find(([k,L])=>L.w===w);
 return `<div class="ltip">${porEl(c.pt,'smile',56)}<div><blockquote>“${esc(TIPS[w])}”</blockquote><small>${esc(SHORTN[id]||c.name)}’s tip.${nx?(LESSON[nx[0]].only?` Next: a lesson table where you bring only the ${ARMS[w].n}.`:` You’ll get a reminder at your next table when the moment comes.`):''}</small></div></div>`}
const TOUR=FLOORS.map(''')

# ---------- rivals and loadout at the table ----------
rep('LS=S=makeGame([{name:myName(),icon:MYICON,pt:null,arms:myArms()},...V.m[m].map(([n,ic,b,id])=>({name:n,icon:ic,bot:b,pt:CH[id].pt,cid:id,arms:sigOf(id)?[{w:sigOf(id),l:[1,2,2,3][v],pk:[0,1,0].slice(0,[1,2,2,3][v])}]:[]}))]',
    'LS=S=makeGame([{name:myName(),icon:MYICON,pt:null,arms:lessonArms(v,m)},...V.m[m].map(([n,ic,b,id])=>({name:n,icon:ic,bot:tov(v,m,id).bot||b,pt:CH[id].pt,cid:id,arms:rivArms(v,m,id)}))]')

# ---------- lesson star ----------
rep("const st=win?1+((p.runs||0)>0?1:0)+(p.total-second>=50?1:0):0,prev=tStars(t.v,t.m);let g=0;",
    "const LS_=LESSON[t.v+'-'+t.m],lok=!!(LS_&&S.lk&&S.lk[LS_.k]);const st=win?1+((p.runs||0)>0?1:0)+(LS_?(lok?1:0):(p.total-second>=50?1:0)):0,prev=tStars(t.v,t.m);let g=0;")
rep("S.tourRes={st,prev,g,run:(p.runs||0)>0,margin:p.total-second,win,lead,host,won}",
    "S.tourRes={st,prev,g,run:(p.runs||0)>0,margin:p.total-second,win,lead,host,won,lk:LS_?{goal:LS_.goal,ok:lok}:null}")
rep("Won by 50 or more ${r.margin>=50?'✓':`✗ (by ${r.margin})`}",
    "${r.lk?`<span class=\"lstar\">Lesson: ${esc(r.lk.goal)} ${r.lk.ok?'✓':'✗'}</span>`:`Won by 50 or more ${r.margin>=50?'✓':`✗ (by ${r.margin})`}`}")
rep("one for winning by 50 or more.", "one for winning by 50 or more. At a lesson table, the third star is the lesson instead.")
# the hand-off tip under "You won …"
rep("armLine(w,0))} It’s in Your Hand${(RW.load||[]).includes(w)?' and comes to your next table':''}.</small></div></div>`).join('')}",
    "armLine(w,0))} It’s in Your Hand${(RW.load||[]).includes(w)?' and comes to your next table':''}.</small></div></div>`).join('')}${(r.won||[]).map(tipHtml).join('')}")
# the lesson panel when you sit down
rep('<div class="opts">${btns}</div></div></div>`}', '${enc&&TALK.reply!=null?lessonPanel(TALK.v,TALK.m):\'\'}<div class="opts">${btns}</div></div></div>`}')

# ---------- tracking the lesson goals, the coaching moment ----------
hook = r'''
/* weapon lessons: watch for the lesson goal, and coach once when the moment comes */
{const human=i=>S&&S.players[i]&&!S.players[i].cid;const lk=k=>{S.lk=S.lk||{};S.lk[k]=1};
 const _aa=applyArm;applyArm=function(c,from,t){const P=S.players,w=c.v;let pre=null;
  if(S.tour&&human(from)&&t!=null&&P[t]){const q=P[t];pre={hi:Math.max(0,...q.cards.filter(x=>x.k==='num').map(x=>x.v)),heat:q.heat||0,sc:score(q),top:Math.max(...P.filter((x,j)=>j!==from&&x.st==='in').map(score),0)}}
  const d0=S.disc.length;_aa(c,from,t);
  if(!pre)return;const q=P[t];
  if(w==='letter'&&S.disc.length>d0)lk('setaside');
  if(w==='switch'&&pre.hi>=9&&from!==t)lk('cut9');
  if(w==='revolver'&&q.st==='bust')lk('rbust');
  if(w==='knuckles'&&pre.sc>0&&pre.sc>=pre.top)lk('rob');
  if(w==='ring'&&pre.heat>=2)lk('ring2');
  if(w==='cane')S.lkCane=S.round};
 const _ga=guardArm;guardArm=function(c,from,t){const r=_ga(c,from,t);if(r&&S.tour&&human(t)&&S.players[t].arms&&S.players[t].arms.some(a=>a.w==='derringer'))lk('block');return r};
 const _gn=gain;gain=function(i,c,src){const p=S&&S.players[i],had=!!(p&&p.charm);const r=_gn.apply(this,arguments);if(S&&S.tour&&had&&human(i)&&S.lkCane===S.round&&c&&c.k==='num'&&p.st==='in'&&(!p.charm||p.charm2===false))lk('parry');return r};
}
function coachMsg(i,L){const P=S.players,me=P[i],k=me.arms.findIndex(a=>a.w===L.w);if(k<0)return null;
 if(L.w==='derringer')return me.arms[k].u?null:`Your <b>Derringer</b> is hidden and ready. When Vera comes for you, it blocks her first shot.`;
 if(!canArm(i,k))return null;const keep=me.arms;me.arms=[keep[k]];let pick=null;try{pick=botArm(i,true)}finally{me.arms=keep}if(!pick)return null;
 const q=pick[1]!=null?P[pick[1]]:null,n=q?esc(q.name):'';
 if(L.w==='letter')return `About a <b>${Math.round(bustOdds(me)*100)}% chance</b> your next card is a duplicate. Use the <b>Letter Opener</b> instead of drawing blind.`;
 if(L.w==='switch'){const hi=Math.max(...q.cards.filter(x=>x.k==='num').map(x=>x.v));return `${n} is on <b>${score(q)} with a ${hi} showing</b>. Now’s the time: <b>cut it with the Switchblade</b>.`}
 if(L.w==='revolver')return `${n} is holding <b>${q.cards.length} cards</b>. Make them draw another with the <b>Revolver</b>.`;
 if(L.w==='knuckles')return `${n} has <b>${score(q)} this round</b>. Shake them down with the <b>Brass Knuckles</b>.`;
 if(L.w==='cane')return `You’re on <b>${score(me)}</b> with about a <b>${Math.round(bustOdds(me)*100)}% chance</b> of a duplicate. Draw the <b>Cane Sword</b> before you push.`;
 if(L.w==='ring')return `${n} has <b>${q.heat} Heat</b>. Burn it off with the <b>Poison Ring</b>.`;
 return null}
function coach(){document.querySelectorAll('.coach').forEach(x=>x.remove());document.querySelectorAll('.teach,.teachf').forEach(x=>x.classList.remove('teach','teachf'));
 if(!S||!S.tour||VIEW!=='local'||S.phase!=='play'||S.pend||TALK)return;const L=LESSON[S.tour.v+'-'+S.tour.m];if(!L)return;
 const i=S.players.findIndex(p=>!p.cid);if(i<0)return;const me=S.players[i],a=(me.arms||[]).find(x=>x.w===L.w);if(!a)return;
 if(!S.coach&&!S.coached&&S.cur===i&&me.st==='in'&&(L.w==='derringer'||me.cards.length)){const t=coachMsg(i,L);if(t){S.coach={txt:t,r:S.round,n:me.cards.length+me.plays};S.coached=1}}
 const C=S.coach;if(!C)return;
 if(S.cur!==i||S.round!==C.r||me.st!=='in'||(L.w!=='derringer'&&a.u)||(L.w==='derringer'&&me.cards.length+me.plays>C.n+1)){S.coach=null;return}
 const k=me.arms.indexOf(a),card=ARMOPEN?document.querySelectorAll('.armpop .ac')[k]:null,btn=document.querySelector(`.fan .fc[data-k="${k}"] .card`)||document.querySelector('.armb');
 if(L.w!=='derringer'){if(card)card.classList.add('teach');else if(btn&&btn.closest('.fc'))btn.closest('.fc').classList.add('teachf');else if(btn)btn.classList.add('teach')}
 const anchor=card||btn;if(!anchor)return;const r=anchor.getBoundingClientRect(),c=CH[ARMS[L.w].who];
 const d=document.createElement('div');d.className='coach';d.innerHTML=`${porEl(c.pt,'smile',44)}<div><span class="who">${esc(SHORTN[ARMS[L.w].who]||c.name)}’s tip</span>${C.txt}<small>Tap to dismiss</small></div>`;
 d.addEventListener('click',e=>{e.stopPropagation();S.coach=null;d.remove();document.querySelectorAll('.teach').forEach(x=>x.classList.remove('teach'))});
 document.body.appendChild(d);const h=d.getBoundingClientRect().height;d.style.top=Math.max(8,(card?r.top:r.top)-h-14)+'px';
 const dr=d.getBoundingClientRect();d.style.setProperty('--ax',Math.max(16,Math.min(dr.width-24,r.left+r.width/2-dr.left-7))+'px')}
{const _rc=render;render=function(){const x=_rc.apply(this,arguments);try{coach()}catch(e){}return x}}
'''
rep("window.claude?.hot?.ready?window.claude.hot.ready(start):start(window.claude?.hot?.data??null);\n}",
    hook + "window.claude?.hot?.ready?window.claude.hot.ready(start):start(window.claude?.hot?.data??null);\n}")
open(out, 'w').write(s)
print('lessons applied')
