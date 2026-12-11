// Plays 200 computer-only games, two thirds with weapons at every level, on the server copy of the rules, across house and boss rules.
const {createEngine}=require('../engine.js');
const E=createEngine();let games=0,rounds=0,steps=0;const t0=Date.now();
for(let g=0;g<200;g++){
 const lv=['easy','normal','hard'];
 const W=Object.keys(E.ARMS);const S=E.use(E.makeGame([0,1,2,3].map(i=>({name:'B'+i,bot:lv[(i+g)%3],arms:g%3?W.slice().sort(()=>Math.random()-.5).slice(0,3).map(w=>({w,l:(g+i)%4})):[]})),{target:g%2?100:275,rules:g%4===3?{cap:40}:g%4===2?{even:1,runb:24}:null}));
 E.startRound();let guard=0;
 while(S.phase!=='over'&&guard++<20000){
  if(S.phase==='end'){E.nextRound();rounds++;continue}
  if(!E.botMove())throw new Error('stuck in '+S.phase);steps++}
 if(S.phase!=='over')throw new Error('never finished');games++}
console.log({games,rounds,steps,ms:Date.now()-t0});
