// Skyline: real-time head-to-head Klondike. Rules engine shared by the simulator and the browser prototype.
// Each player has a normal 52-card deck and a 5-column Klondike layout; both build the shared middle row.
// No DOM here. Time is in milliseconds and is passed in by the caller (simulated clock or the real one).
(function(root){
'use strict';
const R={ // tunable rules
 COLS:5, TOP:13, KINGEMPTY:true, DEAL:3, FAN:3, ROUND:120000, MAXHEAT:5, HEATSTEP:.2, DIGBONUS:10, TOPBONUS:5,
 CHARGE_MAX:10, COST:3, COSTS:{letter:7,cane:4,switch:1,revolver:2}, STEAL:2, REFLECT:4000, COOLDOWN:8000, VENDETTA:true,
 FREEZE:3000, JAM:6000, ONCE:true, EARN:3, LOCK:6000, POISON:2, CANE:15000,
};
const SUITS=['spades','hearts','clubs','diamonds'];
const red=s=>s%2===1;                 // hearts and diamonds are red; spades and clubs black
const ARMS={
 letter:{n:'Letter Opener',tg:0,txt:'Slit open your most-buried column: its top hidden card joins your three dealt cards.'},
 cane:{n:'Cane Sword',tg:0,txt:'For 15 seconds, any card (not just a King) can go into an empty column.'},
 derringer:{n:'Derringer',tg:0,txt:'Cocked and hidden: blocks the next weapon aimed at you and jams the attacker’s deck for 4 seconds.'},
 revolver:{n:'Revolver',tg:1,txt:'Shoot your rival’s deck: they can’t draw for 4 seconds (their columns still work).'},
 knuckles:{n:'Brass Knuckles',tg:1,txt:'Steal the best two of your rival’s three dealt cards.'},
 switch:{n:'Switchblade',tg:1,txt:'Cut your rival’s deal: every card they’ve turned over goes back under their deck.'},
 ring:{n:'Poison Ring',tg:1,txt:'Your rival’s next two middle-row cards score nothing, and they lose their Heat.'},
 tommy:{n:'Tommy Gun',tg:1,txt:'Pin your rival down: they can’t play to the middle row for 6 seconds.'},
};
function rng(seed){let s=seed>>>0||1;return()=>{s^=s<<13;s>>>=0;s^=s>>17;s^=s<<5;s>>>=0;return s/4294967296}}
function shuffle(a,r){for(let i=a.length-1;i>0;i--){const j=Math.floor(r()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a}
function deck(o,r){const d=[];for(let s=0;s<4;s++)for(let v=1;v<=R.TOP;v++)d.push({s,v,o,id:o*100+s*13+v});return shuffle(d,r)}

function newRound(opts={}){
 const r=rng(opts.seed||Math.floor(Math.random()*1e9));
 const P=[0,1].map(o=>{const d=deck(o,r),cols=[];for(let k=0;k<R.COLS;k++){const col=[];for(let n=0;n<=k;n++)col.push({c:d.pop(),up:n===k});cols.push(col)}
  return{cols,stock:d,waste:[],heat:0,pts:0,cards:0,charge:0,arms:(opts.arms&&opts.arms[o]||[]).map(w=>({w,cd:0})),
   derr:false,frozen:0,jam:0,lock:0,poison:0,anyEmpty:0,passes:0,prog:false,stuck:false,hits:0,moves:0,bonus:0,name:(opts.names||['You','Rival'])[o]}});
 return{t:0,P,towers:[],over:false,why:'',fx:[],r};
}
const opp=i=>1-i;
const top=col=>col.length?col[col.length-1]:null;
const buried=p=>p.cols.reduce((n,c)=>n+c.filter(x=>!x.up).length,0);
const mult=p=>1+R.HEATSTEP*p.heat;
const gain=(p,n)=>{p.charge=Math.min(R.CHARGE_MAX,p.charge+n)};
function fx(S,o){S.fxn=(S.fxn||0)+1;S.fx.push({...o,t:S.t,n:S.fxn});if(S.fx.length>40)S.fx.shift()}
function progress(p){p.prog=true;p.stuck=false}

// the card a source points at: {w:1,d} = d below the top of the three dealt cards, {c:k} = top of column k
function srcCard(p,src){if(src.w){const c=p.waste[p.waste.length-1-(src.d|0)];return c||null}const col=p.cols[src.c],t=top(col);return t&&t.up?t.c:null}
function takeSrc(S,i,src){const p=S.P[i];let c;if(src.w)c=p.waste.splice(p.waste.length-1-(src.d|0),1)[0];else{c=p.cols[src.c].pop().c;reveal(S,i,src.c)}return c}
function reveal(S,i,k){const p=S.P[i],t=top(p.cols[k]);if(t&&!t.up){t.up=true;gain(p,1);progress(p);fx(S,{k:'reveal',p:i,c:k});if((R.EARN&2)&&p.cols[k].every(x=>x.up)&&buried(p))rearm(S,i,'clear');if(!buried(p))digOut(S,i)}}
function digOut(S,i){const p=S.P[i];if(S.over)return;p.pts+=R.DIGBONUS;p.bonus+=R.DIGBONUS;fx(S,{k:'dig',p:i});end(S,`${p.name==='You'?'You':p.name} uncovered every hidden card`)}
function end(S,why){if(S.over)return;S.over=true;S.why=why;
 S.final=S.P.map(p=>({cards:p.cards,bonus:p.bonus,total:Math.round(p.pts),buried:buried(p)}));
 S.winner=S.final[0].total===S.final[1].total?(S.final[0].cards===S.final[1].cards?-1:S.final[0].cards>S.final[1].cards?0:1):S.final[0].total>S.final[1].total?0:1}
function tick(S,t){S.t=t;if(S.over)return;if(t>=R.ROUND)return end(S,'time');if(S.P[0].stuck&&S.P[1].stuck)end(S,'stuck')}

// ---- moves: each returns true if it happened ----
function flip(S,i){const p=S.P[i];if(S.over||S.t<p.jam)return false;
 if(!p.stock.length){if(!p.waste.length)return false;p.stock=p.waste.reverse();p.waste=[];p.passes++;p.heat=Math.min(R.MAXHEAT,p.heat+1);
  // a whole pass through the deck with nothing to show for it means you are stuck
  p.stuck=!p.prog;p.prog=false;fx(S,{k:'pass',p:i});p.moves++;return true}
 for(let n=0;n<R.DEAL&&p.stock.length;n++)p.waste.push(p.stock.pop());p.moves++;return true}
function towerFor(S,c){if(c.v===1)return -1;return S.towers.findIndex(t=>!t.done&&t.s===c.s&&t.v===c.v-1)}
function canTower(S,c){return !!c&&(c.v===1||towerFor(S,c)>=0)}
const canTowerP=(S,i,c)=>S.t>=S.P[i].lock&&canTower(S,c);
function toTower(S,i,src){const p=S.P[i];if(S.over)return false;const c=srcCard(p,src);if(!canTowerP(S,i,c))return false;
 const ti=towerFor(S,c);takeSrc(S,i,src);let pts=mult(p);
 if(p.poison>0){p.poison--;pts=0;fx(S,{k:'poisoned',p:i})}
 if(c.v===1)S.towers.push({s:c.s,v:1,by:[i],done:false});else{const T=S.towers[ti];T.v=c.v;T.by.push(i);if(c.v===R.TOP){T.done=true;pts+=R.TOPBONUS;p.bonus+=R.TOPBONUS;gain(p,3);if(R.EARN&1)rearm(S,i,'king');fx(S,{k:'topped',p:i,s:c.s})}}
 p.pts+=pts;p.cards++;gain(p,1);progress(p);p.moves++;fx(S,{k:'tower',p:i,c});return true}
const fits=(c,on)=>!on?(!R.KINGEMPTY||c.v===R.TOP):(on.up&&red(c.s)!==red(on.c.s)&&c.v===on.c.v-1);
// the Cane Sword lets any card into an empty column for a while
const fitsP=(S,i,c,on)=>fits(c,on)||(!on&&S.t<S.P[i].anyEmpty);
// move a face-up run starting at row r of column j (or a dealt card) onto own column k
function build(S,i,src,k){const p=S.P[i];if(S.over)return false;const dest=p.cols[k],on=top(dest);
 const useCane=c=>{if(!on&&!fits(c,on))p.anyEmpty=0};
 if(src.w){const c=srcCard(p,src);if(!c||!fitsP(S,i,c,on))return false;useCane(c);dest.push({c:takeSrc(S,i,src),up:true});progress(p);p.moves++;return true}
 if(src.c===k)return false;const col=p.cols[src.c],r=src.r!=null?src.r:col.length-1,run=col.slice(r);if(!run.length||!run[0].up)return false;
 if(!fitsP(S,i,run[0].c,on))return false;useCane(run[0].c);col.splice(r);dest.push(...run);progress(p);reveal(S,i,src.c);p.moves++;return true}
function guarded(S,i,j,w){const q=S.P[j];if(q.derr){q.derr=false;S.P[i].jam=Math.max(S.P[i].jam,S.t+R.REFLECT);fx(S,{k:'derringer',p:j,by:i,w});return true}return false}
function rearm(S,i,why){const p=S.P[i];const a=p.arms.filter(a=>a.cd>S.t).sort((a,b)=>a.cd-b.cd)[0];if(a){a.cd=S.t;fx(S,{k:'vendetta',p:i,w:a.w,why})}}
function hit(S,i,j){const q=S.P[j];q.hits++;q.stuck=false;if(R.VENDETTA){const a=q.arms.filter(a=>a.cd>S.t).sort((a,b)=>a.cd-b.cd)[0];if(a){a.cd=S.t;fx(S,{k:'vendetta',p:j,w:a.w})}}}
const costOf=w=>R.COSTS[w]!=null?R.COSTS[w]:R.COST;
function armUseful(S,i,w){const p=S.P[i],q=S.P[opp(i)];
 if(w==='letter')return buried(p)>0;if(w==='cane')return S.t>=p.anyEmpty;if(w==='derringer')return !p.derr;
 if(w==='knuckles'||w==='switch')return q.waste.length>0;return true}
function canArm(S,i,a){const p=S.P[i];return !S.over&&S.t>=p.frozen&&p.charge>=costOf(a.w)&&a.cd<=S.t&&armUseful(S,i,a.w)}
function arm(S,i,w){const p=S.P[i],j=opp(i),q=S.P[j],a=p.arms.find(x=>x.w===w);if(!a||!canArm(S,i,a))return false;
 p.charge-=costOf(w);a.cd=R.ONCE?Infinity:S.t+R.COOLDOWN;p.moves++;fx(S,{k:'arm',p:i,w});
 if(ARMS[w].tg&&guarded(S,i,j,w))return true;
 if(w==='letter'){const ks=p.cols.map((c,n)=>n).filter(n=>p.cols[n].some(x=>!x.up)).sort((a,b)=>p.cols[b].filter(x=>!x.up).length-p.cols[a].filter(x=>!x.up).length);
  if(ks.length){const col=p.cols[ks[0]],h=col.map(x=>x.up).lastIndexOf(false),x=col.splice(h,1)[0];p.waste.push(x.c);progress(p);if(top(col)&&!top(col).up)reveal(S,i,ks[0]);else if(!buried(p))digOut(S,i)}}
 else if(w==='cane'){p.anyEmpty=S.t+R.CANE;progress(p)}
 else if(w==='derringer')p.derr=true;
 else if(w==='revolver')q.jam=Math.max(q.jam,S.t+R.JAM);
 else if(w==='knuckles'){for(let n=0;n<R.STEAL&&q.waste.length;n++){const fan=q.waste.slice(-R.FAN);let b=fan.findIndex(c=>canTower(S,c));if(b<0)b=fan.length-1;const c=fan[b];q.waste.splice(q.waste.length-fan.length+b,1);p.waste.push(c)}progress(p)}
 else if(w==='switch'){const n=q.waste.length;const cut=q.waste.splice(q.waste.length-n,n);q.stock.unshift(...cut.reverse())}
 else if(w==='ring'){q.poison=R.POISON;q.heat=0}
 else if(w==='tommy')q.lock=S.t+R.LOCK;
 if(ARMS[w].tg)hit(S,i,j);return true}

// every move a player could make right now
function legal(S,i){const p=S.P[i],L=[];if(S.over||S.t<p.frozen)return L;
 const srcs=[];for(let d=0;d<Math.min(R.FAN,p.waste.length);d++)srcs.push({w:1,d});p.cols.forEach((col,k)=>{if(col.length&&top(col).up)srcs.push({c:k})});
 for(const s of srcs){const c=srcCard(p,s);if(!c)continue;
  if(canTowerP(S,i,c))L.push({m:'tower',src:s});
  if(s.w)p.cols.forEach((col,k)=>{if(fitsP(S,i,c,top(col)))L.push({m:'build',src:s,k})})}
 // runs: the lowest face-up card of each column (moving partial runs is allowed too, but bots only consider the whole run)
 p.cols.forEach((col,j)=>{const r=col.findIndex(x=>x.up);if(r<0)return;const c=col[r].c;
  p.cols.forEach((d,k)=>{if(k!==j&&fitsP(S,i,c,top(d))&&!(r===0&&!d.length))L.push({m:'build',src:{c:j,r},k,reveals:r>0})})});
 if((p.stock.length||p.waste.length)&&S.t>=p.jam)L.push({m:'flip'});
 p.arms.forEach(a=>{if(canArm(S,i,a))L.push({m:'arm',w:a.w})});
 return L}
function play(S,i,mv){if(S.t<S.P[i].frozen)return false;switch(mv.m){case'tower':return toTower(S,i,mv.src);case'build':return build(S,i,mv.src,mv.k);case'flip':return flip(S,i);case'arm':return arm(S,i,mv.w)}return false}

// ---- computer players ----
// scores every legal move; skill 0..1 blends in random choices
function botPick(S,i,skill,no){let L=legal(S,i);if(no)L=L.filter(m=>!no.includes(m.m));if(!L.length)return null;
 if(S.r()>skill)return L[Math.floor(S.r()*L.length)];
 const p=S.P[i],q=S.P[opp(i)];let best=null,bv=-1e9;const qFan=q.waste.slice(-R.FAN),qHot=qFan.some(c=>canTower(S,c));
 const hidUnder=k=>{const col=p.cols[k];return col.length>1&&!col[col.length-2].up};
 for(const mv of L){let v=0;
  if(mv.m==='tower'){const c=srcCard(p,mv.src);v=10+(mv.src.c!=null&&hidUnder(mv.src.c)?6:0)+(c.v===R.TOP?4:0)-(p.poison?6:0)}
  else if(mv.m==='build'){if(mv.src.w)v=3+(!top(p.cols[mv.k])?2:0);else v=mv.reveals?8:-5}
  else if(mv.m==='flip')v=1;
  else if(mv.m==='arm'){const w=mv.w;
   v=w==='letter'?(p.stuck||p.passes>1?9:5):w==='cane'?(p.cols.some(c=>!c.length)&&buried(p)?7:-2):w==='derringer'?(q.charge>=R.COST?6:3)
    :w==='revolver'?(q.stock.length>3&&S.t>=q.jam?6:1):w==='knuckles'?(qHot?9:3):w==='switch'?(qHot?8:2):w==='ring'?4+q.heat:w==='tommy'?(qHot||q.cols.some(c=>c.length&&top(c).up&&canTower(S,top(c).c))?8:3):0;
   if(ARMS[w].tg&&q.derr)v-=4;if(p.charge<R.CHARGE_MAX&&v<6)v-=2}
  v+=S.r()*.5;if(v>bv){bv=v;best=mv}}
 return best}

const API={costOf,R,SUITS,ARMS,red,warm:red,newRound,tick,legal,play,flip,toTower,build,arm,canArm,canTower,canTowerP,srcCard,botPick,buried,top,fits,fitsP,opp,mult};
if(typeof module!=='undefined')module.exports=API;else root.SKY=API;
})(this);
