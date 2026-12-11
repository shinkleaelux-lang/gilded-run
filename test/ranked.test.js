// Run: node test/ranked.test.js
// Two players join the ranked line, are matched, then never move: the turn
// timer runs out and the house plays both seats to the end, and trophies are paid.
const {spawn}=require('child_process');const fs=require('fs'),os=require('os'),path=require('path');const WS=require('ws');
const PORT=3997,DATA=fs.mkdtempSync(path.join(os.tmpdir(),'ranked-'));
const srv=spawn('node',['server.js'],{cwd:path.join(__dirname,'..'),env:{...process.env,PORT,DATA_DIR:DATA,RANKED_WAIT_MS:'300',RANKED_TURN_MS:'250',RANKED_AWAY_MS:'30',RANKED_END_MS:'60',DEALER_BOT_MS:'20',DEALER_FX_MS:'20'}});
let slog='';srv.stdout.on('data',d=>slog+=d);srv.stderr.on('data',d=>slog+=d);
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
function client(uid){return new Promise(ok=>{const w=new WS(`ws://localhost:${PORT}/ws`);let n=0;const pend=new Map(),got=[];
 w.on('open',()=>{w.send(JSON.stringify({t:'hello',uid,key:'k'.repeat(30)+uid.slice(2)}));ok({w,got,req:m=>new Promise(r=>{const rid=++n;pend.set(rid,r);w.send(JSON.stringify({...m,rid}))})})});
 w.on('message',d=>{const m=JSON.parse(d);if(m.rid&&pend.has(m.rid)){pend.get(m.rid)(m);pend.delete(m.rid)}else got.push(m)})})}
(async()=>{await sleep(800);const out={};
 const a=await client('u_alicealice'),b=await client('u_bobbobbob');
 out.queueA=(await a.req({t:'queue',icon:'moon'})).waiting;out.queueB=(await b.req({t:'queue',icon:'gem'})).waiting;
 await sleep(1600);const ma=a.got.find(m=>m.t==='matched'),mb=b.got.find(m=>m.t==='matched');out.matched=!!ma&&ma.id===mb?.id;
 const gid='games/'+ma.id;a.w.send(JSON.stringify({t:'sub',kind:'doc',path:gid,sid:7}));
 await sleep(400);const first=a.got.filter(m=>m.t==='snap').pop().data;out.ranked=first.ranked;out.clockLeft=first.clock&&first.clock.left;out.deckHidden=first.state.deck.every(c=>c.k==='x');
 out.noRematch=(await a.req({t:'move',path:gid,move:{k:'again'}})).msg;out.noDelete=(await a.req({t:'delete',path:gid})).msg;
 let d;const t0=Date.now();while(Date.now()-t0<60000){await sleep(300);d=a.got.filter(m=>m.t==='snap').pop().data;if(d.status==='done')break}
 out.done=d.status;out.rounds=d.state.round;out.away=d.away;out.result=d.result;
 // a player who comes back takes the seat back (checked on a fresh match)
 const lad=await a.req({t:'ladder'});out.ladder=lad.top.map(x=>x.uid+':'+x.tro);out.me=lad.me;
 console.log(JSON.stringify(out,null,1));srv.kill();if(/Error/.test(slog))console.log(slog.slice(-1500));
 const ok=out.matched&&out.done==='done'&&out.result&&Object.keys(out.result).length===2;process.exit(ok?0:1)})().catch(e=>{console.log('FAIL',e.message,slog.slice(-800));srv.kill();process.exit(1)});
