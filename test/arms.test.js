// Run: node test/arms.test.js
// Two players bring weapons to a game run by the dealer and use them. Checks the
// server applies weapons and their perk choices, refuses them out of turn, and keeps levels and perks in ranked,
// which seats exactly two people.
const {spawn}=require('child_process');const fs=require('fs'),os=require('os'),path=require('path');const WS=require('ws');
const PORT=3995,DATA=fs.mkdtempSync(path.join(os.tmpdir(),'arms-'));
const srv=spawn('node',['server.js'],{cwd:path.join(__dirname,'..'),env:{...process.env,PORT,DATA_DIR:DATA,DEALER_BOT_MS:'20',DEALER_FX_MS:'20',RANKED_WAIT_MS:'200',RANKED_TURN_MS:'200',RANKED_AWAY_MS:'20',RANKED_END_MS:'40'}});
let slog='';srv.stdout.on('data',d=>slog+=d);srv.stderr.on('data',d=>slog+=d);
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
function client(uid){return new Promise(ok=>{const w=new WS(`ws://localhost:${PORT}/ws`);let n=0;const pend=new Map(),got=[];
 w.on('open',()=>{w.send(JSON.stringify({t:'hello',uid,key:'k'.repeat(30)+uid.slice(2)}));ok({uid,w,got,req:m=>new Promise(r=>{const rid=++n;pend.set(rid,r);w.send(JSON.stringify({...m,rid}))})})});
 w.on('message',d=>{const m=JSON.parse(d);if(m.rid&&pend.has(m.rid)){pend.get(m.rid)(m);pend.delete(m.rid)}else got.push(m)})})}
(async()=>{await sleep(800);const out={};
 const A=await client('u_aaaaaaaaaa'),B=await client('u_bbbbbbbbbb');const gid='games/ARMS1';
 const armsA=[{w:'revolver',l:2,pk:[1,1]},{w:'knuckles',l:1},{w:'derringer',l:0}],armsB=[{w:'switch',l:3,pk:[1,0,1]},{w:'tommy',l:0},{w:'cane',l:1}];
 await A.req({t:'set',path:gid,data:{status:'lobby',host:A.uid,dealer:true,created:Date.now(),updated:Date.now(),seq:0,n:3,len:'quick',s0:{uid:A.uid,bot:false,icon:'moon',arms:armsA},s1:{uid:null,bot:false},s2:{uid:null,bot:'normal'}}});
 await B.req({t:'update',path:gid,data:{s1:{uid:B.uid,bot:false,icon:'gem',arms:armsB}}});
 out.start=(await A.req({t:'move',path:gid,move:{k:'start'}})).t;
 A.w.send(JSON.stringify({t:'sub',kind:'doc',path:gid,sid:1}));await sleep(300);
 const snap=()=>A.got.filter(m=>m.t==='snap').pop().data;
 out.levelsKept=snap().state.players.map(p=>p.arms.map(a=>a.w+':'+a.l+(a.pk.length?'/'+a.pk.join(''):'')).join(','));
 out.outOfTurn=(await (snap().turn===A.uid?B:A).req({t:'move',path:gid,move:{k:'arm',i:0}})).msg;
 const used={A:0,B:0};let guard=0;
 while(guard++<3000){await sleep(15);const d=snap();if(d.status==='done')break;const s=d.state;
  for(const [C,tag] of [[A,'A'],[B,'B']]){
   if(s.phase==='end'){await C.req({t:'move',path:gid,move:{k:'next'}});break}
   if(s.pend&&s.players[s.pend.from].uid===C.uid){await C.req({t:'move',path:gid,move:{k:'pick',i:s.pend.t[0]}});break}
   if(s.phase==='draft'&&s.players[s.draft.order[s.draft.k]].uid===C.uid){await C.req({t:'move',path:gid,move:{k:'dpick',i:0}});break}
   if(s.phase==='play'&&!s.pend&&s.players[s.cur].uid===C.uid){const me=s.players[s.cur];const k=me.arms.findIndex(a=>!a.u&&a.w!=='derringer');
    if(k>=0&&!me.armR&&Math.random()<.4){const r=await C.req({t:'move',path:gid,move:{k:'arm',i:k}});if(r.t==='ok')used[tag]++;break}
    const sc=me.cards.reduce((a,c)=>a+c.v,0);await C.req({t:'move',path:gid,move:{k:sc>=18?'stand':'draw'}});break}}}
 const d=snap();out.done=d.status;out.used=used;out.weaponLog=JSON.stringify(d.state.log).match(/calls the shot|shakes down|Derringer|cuts|sprays|Cane/g)||'(none in the last lines)';
 // ranked: one against one, weapons as upgraded, paired by trophies and by weapon levels
 // (C brings 6 levels in total, F 5, D 2, E 0: C meets F; D and E are too far apart to meet yet)
 const C=await client('u_cccccccccc'),D=await client('u_dddddddddd'),F=await client('u_ffffffffff'),E3=await client('u_eeeeeeeeee');
 await C.req({t:'queue',icon:'moon',arms:[{w:'revolver',l:3,pk:[1,1,1]},{w:'tommy',l:3}]});await D.req({t:'queue',icon:'gem',arms:[{w:'cane',l:2}]});
 await F.req({t:'queue',icon:'key',arms:[{w:'cane',l:3,pk:[0,1,0]},{w:'ring',l:2}]});await E3.req({t:'queue',icon:'star'});
 await sleep(2500);const m=C.got.find(x=>x.t==='matched');C.w.send(JSON.stringify({t:'sub',kind:'doc',path:'games/'+m.id,sid:2}));await sleep(300);
 out.rankedLevels=C.got.filter(x=>x.t==='snap').pop().data.state.players.map(p=>p.arms.map(a=>a.w+':'+a.l+(a.pk.length?'/'+a.pk.join(''):'')).join(','));
 out.fMatched=F.got.some(x=>x.t==='matched');out.dWaits=!D.got.some(x=>x.t==='matched');out.eWaits=!E3.got.some(x=>x.t==='matched');
 console.log(JSON.stringify(out,null,1));srv.kill();if(/Error/.test(slog))console.log(slog.slice(-1500));
 const ok=out.levelsKept[0].startsWith('revolver:2/11')&&out.levelsKept[1].startsWith('switch:3/101')&&out.done==='done'&&(used.A+used.B)>0&&out.rankedLevels.length===2&&out.rankedLevels.includes('revolver:3/111,tommy:3/000')&&out.rankedLevels.includes('cane:3/010,ring:2/00')&&out.fMatched&&out.dWaits&&out.eWaits;process.exit(ok?0:1)})().catch(e=>{console.log('FAIL',e.message,slog.slice(-800));srv.kill();process.exit(1)});
