// Campaign simulator: plays each of the 12 Palace matches with the weapons the player would hold by then.
// node camp.js [page.html]   env: N, YOU (bot level for the player's card play), LOOK=1 adds a look-ahead weapon user,
// STYLE=json  per-rival play-style overrides {rex:{greed:..}}, ONLY=3,4 (match indexes)
const fs=require('fs');
const page=process.argv[2]||'/tmp/claude-0/s/466825900244/scratchpad/wpn/test.html';
const html=fs.readFileSync(page,'utf8');
const N=+(process.env.N||1500),YOU=process.env.YOU||'normal',K=+(process.env.K||12);
function extract(h){const out=[];const re=/\/\*E\{\*\/([\s\S]*?)\/\*\}E\*\//g;let m;while((m=re.exec(h)))out.push(m[1]);return out.join('\n')}
const blk=(start,end)=>{const a=html.indexOf(start),b=html.indexOf(end,a);return html.slice(a,b)};
const {CH,FLOORS}=new Function(blk('const CH={','const TOUR=')+';return{CH,FLOORS}')();
const STYLE=JSON.parse(process.env.STYLE||'{}');
const eng=new Function('STYLE',`let S=null,VIEW='net',ME=null;const snd=()=>{},fx=()=>{},sfx=()=>{};
 const defIcon=i=>'tophat';const DDR=5;${extract(html)}
 // play-style overrides for a rival (by cid): greed = extra risk they accept, cautious = stop early
 const _bd=botDraw;botDraw=function(i){const p=S.players[i],st=p.cid&&STYLE[p.cid];if(!st||!p.cards.length)return _bd(i);
  const sc=score(p);if(p.total+sc>=tg())return false;
  if(st.stopAt!=null){return sc<st.stopAt}
  return _bd(i)};
 // the player seat 'NOFIRE' never uses weapons; 'X' looks ahead
 const _ba=botArm;let ROLL=false;const K=${K};
 function rollout(i,opt){const base=S;let tot=0;for(let r=0;r<K;r++){S=JSON.parse(JSON.stringify(base));const d=S.deck;for(let x=d.length-1;x>0;x--){const y=Math.floor(Math.random()*(x+1));[d[x],d[y]]=[d[y],d[x]]}
   if(opt){useArm(i,opt[0],opt[1]);if(S.pend&&S.pend.from===i){const pd=S.pend;S.pend=null;apply(pd.c,pd.from,opt[1]!=null&&pd.t.includes(opt[1])?opt[1]:pd.t[0]);run(!pd.play)}}
   let g=0;while(S.phase==='play'&&g++<500){if(!botMove())break}
   if(S.phase==='play'){continue}
   const me=S.res[i],op=Math.max(...S.res.filter((_,j)=>j!==i));tot+=me-op}
  S=base;return tot/K}
 botArm=function(i,go){const p=S.players[i];if(p.name==='NOFIRE')return null;if(p.name!=='X'||ROLL)return _ba(i,go);ROLL=true;
  const opts=[];p.arms.forEach((a,k)=>{if(!canArm(i,k))return;const e=armEff(a.w,a.l,a.pk);if(ARMS[a.w].tg===1)armTargets(i,a.w,e).forEach(t=>opts.push([k,t]));else opts.push([k,null])});
  let best=null;if(opts.length){const v0=rollout(i,null);let bv=v0+2;for(const o of opts){const v=rollout(i,o);if(v>bv){bv=v;best=o}}}
  ROLL=false;return best};
 // log weapon uses by the player seat
 const _ua=useArm;useArm=function(i,k,t){const p=S.players[i];if(!p.cid){S.log2=S.log2||{};const w=p.arms[k].w;S.log2[w]=(S.log2[w]||0)+1}return _ua(i,k,t)};
 return {use(s){S=s},get S(){return S},ARMS,makeGame,startRound:()=>startRound(),nextRound:()=>nextRound(),botMove:()=>botMove()}`)(STYLE);
const ARMS=eng.ARMS,sigOf=id=>Object.keys(ARMS).find(w=>ARMS[w].who===id);
// the twelve matches in order, and what the player holds at each
const M=[];const held=[];
FLOORS.forEach((F,v)=>F.enc.forEach((e,m)=>{M.push({v,m,label:`${F.name.replace('The ','')} ${m+1}: ${e.who.map(id=>CH[id].name).join(' + ')}`,who:e.who,rules:m===2?{...F.rules,...e.boss.rules,boss:1}:F.rules,held:held.slice(-3)});
 e.who.forEach(id=>{const w=sigOf(id);if(w&&!held.includes(w))held.push(w)})}));
const ONLYW=JSON.parse(process.env.ONLYW||'{}');
function play(mi,mode){const T=M[mi],v=T.v;
 const me={name:mode==='none'?'NOFIRE':mode==='look'?'X':'YOU',bot:YOU,arms:mode==='bare'?[]:(ONLYW[mi]?[ONLYW[mi]]:T.held).map(w=>({w,l:0,pk:[]}))};
 const riv=T.who.map(id=>({name:CH[id].name,bot:(STYLE[id]&&STYLE[id].bot)||CH[id].lvl,cid:id,arms:(STYLE[id]&&STYLE[id].arms?STYLE[id].arms:sigOf(id)?[sigOf(id)]:[]).map(w=>{const l=STYLE[id]&&STYLE[id].l!=null?STYLE[id].l:[1,2,2,3][v];return{w,l,pk:[0,1,0].slice(0,l)}})}));
 const S=eng.makeGame([me,...riv],{target:150,rules:T.rules,tour:{v,m:T.m}});eng.use(S);eng.startRound();let g=0;
 while(S.phase!=='over'&&g++<20000){if(S.phase==='end'){eng.nextRound();continue}if(!eng.botMove())throw new Error('stuck '+S.phase+' '+T.label)}
 const P=S.players,mx=Math.max(...P.map(p=>p.total));return{win:P[0].total===mx&&P.filter(p=>p.total===mx).length===1,uses:S.log2||{}}}
const ONLY=(process.env.ONLY||'').split(',').filter(Boolean).map(Number);
const MODES=(process.env.MODES||'none,smart'+(process.env.LOOK?',look':'')).split(',');
console.log(`N=${N} player plays cards like a '${YOU}' bot; STYLE=${process.env.STYLE||'{}'}`);
console.log('match'.padEnd(44)+'holds'.padEnd(34)+MODES.map(m=>m.padStart(8)).join('')+'   uses/match');
M.forEach((T,mi)=>{if(ONLY.length&&!ONLY.includes(mi))return;const row=[];let uses={};
 for(const md of MODES){const n=md==='look'?Math.max(100,N/10|0):N;let w=0;const u={};for(let g=0;g<n;g++){const o=play(mi,md);if(o.win)w++;if(md==='smart')for(const k in o.uses)u[k]=(u[k]||0)+o.uses[k]/n}row.push((100*w/n).toFixed(0).padStart(7)+'%');if(md==='smart')uses=u}
 console.log(`${String(mi).padStart(2)} ${T.label.padEnd(41)}${(T.held.join(',')||'-').padEnd(34)}${row.join('')}   ${Object.entries(uses).map(([k,v])=>k+' '+v.toFixed(1)).join(' ')}`)});
