// node sim.js — Skyline bot-vs-bot experiments. Env: N (rounds per experiment), SET=k=v,k=v to override rules.
const E=require('./engine.js');const N=+(process.env.N||1000);
for(const kv of (process.env.SET||'').split(',').filter(Boolean)){const[k,v]=kv.split('=');E.R[k]=v==='true'?true:v==='false'?false:+v}
const ALL=Object.keys(E.ARMS);
const pick3=()=>{const a=ALL.slice().sort(()=>Math.random()-.5);return a.slice(0,3)};
// a: [{speed, skill, arms}] for seats 0 and 1
function round(a){const S=E.newRound({arms:[a[0].arms,a[1].arms],names:['A','B']});const next=[0,1].map(i=>a[i].speed*(.5+Math.random()));
 const st={opts:[0,0],acts:[0,0],weap:[0,0],dumps:[0,0],idle:[0,0]};
 while(!S.over){const i=next[0]<=next[1]?0:1;E.tick(S,next[i]);if(S.over)break;
  const L=E.legal(S,i);st.opts[i]+=L.filter(m=>m.m!=='flip').length;st.acts[i]++;
  const mv=E.botPick(S,i,a[i].skill,a[i].no);if(!mv){st.idle[i]++;next[i]+=300;continue}
  if(mv.m==='arm')st.weap[i]++;if(mv.m==='dump')st.dumps[i]++;E.play(S,i,mv);next[i]+=a[i].speed*(.7+.6*Math.random())}
 return{S,st}}
function exp(label,a,b){let stk=0,tw=0,bu=0,wa=0,ties=0,dig=0,len=0,ptsA=0,ptsB=0,opt=0,act=0,weap=0,dumps=0,margin=0;
 for(let g=0;g<N;g++){const sw=g%2;const seats=sw?[b(),a()]:[a(),b()];const{S,st}=round(seats);const A=sw?1:0;
  if(S.winner===A)wa++;else if(S.winner<0)ties++;if(S.why!=='time'&&S.why!=='stuck')dig++;if(S.why==='stuck')stk++;len+=S.t;ptsA+=S.final[A].total;ptsB+=S.final[1-A].total;tw+=S.final[0].cards+S.final[1].cards;bu+=S.final[0].buried+S.final[1].buried;margin+=Math.abs(S.final[0].total-S.final[1].total);
  opt+=st.opts[A]+st.opts[1-A];act+=st.acts[A]+st.acts[1-A];weap+=st.weap[A]+st.weap[1-A];dumps+=st.dumps[A]+st.dumps[1-A]}
 console.log(`${label.padEnd(40)} A wins ${(100*(wa+ties/2)/N).toFixed(1).padStart(5)}%  uncovered ${(100*dig/N).toFixed(0).padStart(3)}%  both-stuck ${(100*stk/N).toFixed(0).padStart(3)}%  length ${(len/N/1000).toFixed(0).padStart(3)}s  score ${(ptsA/N).toFixed(1)} v ${(ptsB/N).toFixed(1)}  margin ${(margin/N).toFixed(1)}  options/action ${(opt/act).toFixed(1)}  weapons/round ${(weap/N).toFixed(1)}  middle-row cards ${(tw/N/2).toFixed(1)}  buried left ${(bu/N/2).toFixed(1)}`)}
const bot=(speed,skill,arms=true,no)=>()=>({speed,skill,arms:arms?pick3():[],no});
console.log(`N=${N} ${process.env.SET||''}`);
const E2=(process.env.EXPS||'').split(',').filter(Boolean),on=l=>!E2.length||E2.some(x=>l.includes(x));
const X=[
 ['armed, never fires vs fires',bot(900,.9,true,['arm']),bot(900,.9)],
 ['mirror (equal bots)',bot(900,.9),bot(900,.9)],
 ['smart vs random, same speed',bot(900,.9),bot(900,0)],
 ['smart vs half-smart, same speed',bot(900,.9),bot(900,.5)],
 ['weapons vs none (equal bots)',bot(900,.9),bot(900,.9,false)],
 ['slow smart (1.2s) vs fast sloppy (0.7s)',bot(1200,.9),bot(700,.4)],
 ['fast (0.6s) vs slow (1.2s), equal skill',bot(600,.9),bot(1200,.9)],
];
for(const [l,a,b] of X)if(on(l))exp(l,a,b);

if(process.env.BAL){for(const w of ALL){process.stdout.write('');exp('holding '+w+' (+2 others) vs 3 others',()=>({speed:900,skill:.9,arms:[w,...pick3().filter(x=>x!==w).slice(0,2)]}),()=>({speed:900,skill:.9,arms:pick3().filter(x=>x!==w).slice(0,3)}))}}
if(process.env.PURE){const pure=()=>({speed:900,skill:.95,arms:[],no:['dump']});exp('pure Klondike race (no weapons, no dumps)',pure,pure);
 const pw=()=>({speed:900,skill:.95,arms:pick3(),no:['dump']});exp('weapons but no dumps',pw,pw);
 const pd=()=>({speed:900,skill:.95,arms:[]});exp('dumps but no weapons',pd,pd)}
