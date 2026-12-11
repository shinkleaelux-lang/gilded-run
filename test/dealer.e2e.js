// Needs Playwright with a Chromium browser. Run: node test/dealer.e2e.js
// End to end: real server, two separate phones (own storage, own uid), one computer seat, quick game.
const {chromium}=require('playwright');const {spawn}=require('child_process');const fs=require('fs');const WS=require('ws');
const PORT=3999,URL='http://localhost:'+PORT;const os=require('os'),path=require('path');const DATA=fs.mkdtempSync(path.join(os.tmpdir(),'dealer-'));
fs.rmSync(DATA,{recursive:true,force:true});
const srv=spawn('node',['server.js'],{cwd:path.join(__dirname,'..'),env:{...process.env,PORT,DATA_DIR:DATA,DEALER_BOT_MS:'150',DEALER_FX_MS:'200'}});
let slog='';srv.stdout.on('data',d=>slog+=d);srv.stderr.on('data',d=>slog+=d);
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
// a raw socket that pretends to be a phone
function raw(uid,key){return new Promise(ok=>{const w=new WS(`ws://localhost:${PORT}/ws`);let n=0;const pend=new Map(),snaps=[];
 w.on('open',()=>{w.send(JSON.stringify({t:'hello',uid,key:key||('k'+Math.random().toString(36).slice(2)).padEnd(30,'0')}));ok({w,snaps,req:m=>new Promise(r=>{const rid=++n;pend.set(rid,r);w.send(JSON.stringify({...m,rid}))}),sub:p=>w.send(JSON.stringify({t:'sub',kind:'doc',path:p,sid:99}))})});
 w.on('message',d=>{const m=JSON.parse(d);if(m.rid&&pend.has(m.rid)){pend.get(m.rid)(m);pend.delete(m.rid)}if(m.t==='snap')snaps.push(m)})})}
(async()=>{await sleep(900);const out={};
 const b=await chromium.launch();const errs=[];
 async function phone(tag){const ctx=await b.newContext({viewport:{width:390,height:844}});const p=await ctx.newPage();p.on('pageerror',e=>errs.push(tag+': '+e.message));await p.goto(URL);await p.waitForTimeout(800);return p}
 const A=await phone('A'),B=await phone('B');
 await A.click('[data-a=tab-online]');await A.waitForTimeout(400);await A.fill('#nick','Alice');await A.press('#nick','Tab');await A.waitForTimeout(200);await A.click('[data-a=create]');await A.waitForTimeout(800);
 const code=await A.evaluate(()=>location.hash.match(/join=([A-Z0-9]+)/)?.[1]||document.body.innerText.match(/\b[A-Z0-9]{5}\b/)?.[0]);out.code=code;
 await A.click('[data-a=glen][data-v=quick]').catch(e=>out.lenErr=e.message.slice(0,60));await A.waitForTimeout(300);
 await B.click('[data-a=tab-online]');await B.waitForTimeout(400);await B.fill('#nick','Bob');await B.press('#nick','Tab');await B.waitForTimeout(500);await B.click('[data-a=open]');await B.waitForTimeout(600);await B.click('[data-a=sit]');await B.waitForTimeout(600);
 const uidA=await A.evaluate(()=>JSON.parse(localStorage.getItem('gilded-hosted')).uid),uidB=await B.evaluate(()=>JSON.parse(localStorage.getItem('gilded-hosted')).uid),keyB=await B.evaluate(()=>JSON.parse(localStorage.getItem('gilded-hosted')).key);
 const path='games/'+(await A.evaluate(()=>{const m=document.body.innerHTML.match(/games\/([A-Z0-9]{5})/);return m&&m[1]})||code);
 // find the game id from the server's list
 const spy=await raw('u_spyspyspy1');const list=await new Promise(r=>{spy.w.on('message',d=>{const m=JSON.parse(d);if(m.t==='list')r(m.docs)});spy.w.send(JSON.stringify({t:'sub',kind:'list',coll:'games',sid:5}))});
 const gid='games/'+list[0].id;out.gid=gid;out.dealerFlag=list[0].data.dealer;
 // cheating before start: a stranger tries to start, and to write a game state
 out.strangerStart=(await spy.req({t:'move',path:gid,move:{k:'start'}})).msg;
 await A.click('[data-a=go]');await A.waitForTimeout(900);
 spy.sub(gid);await sleep(400);const sn=spy.snaps.at(-1);
 out.deckHidden=sn&&sn.data.state&&sn.data.state.deck.every(c=>c.k==='x');out.deckSize=sn&&sn.data.state.deck.length;
 const fake=await raw(uidB);out.impostorMove=(await fake.req({t:'move',path:gid,move:{k:'draw'}})).msg;
 const bobSock=await raw(uidB,keyB);
 out.writeState=(await bobSock.req({t:'update',path:gid,data:{state:{hacked:true}}})).msg;
 out.overwrite=(await bobSock.req({t:'set',path:gid,data:{status:'lobby'}})).msg;
 out.outOfTurn=(await spy.req({t:'move',path:gid,move:{k:'draw'}})).msg;
 out.emoOk=(await bobSock.req({t:'update',path:gid,data:{emo:{u:uidB,e:'wow',t:Date.now()}}})).t;
 // play it out through the real screens
 let moves=0,done=false;const t0=Date.now();
 while(!done&&Date.now()-t0<240000){
  for(const [P,who] of [[A,'A'],[B,'B']]){
   if(await P.$('#toast'))await P.click('#toast [data-x]').catch(()=>{});
   const f=await P.$('.fx');if(f){await f.click().catch(()=>{});continue}
   {const dp=await P.$$('[data-a=dpick]:not([disabled])');if(dp.length){await dp[0].click().catch(()=>{});moves++;await P.waitForTimeout(120);continue}}
   if(await P.$('[data-a=pick]')){await P.click('[data-a=pick]').catch(()=>{});moves++;continue}
   if(await P.$('[data-a=next]')&&who==='A'){await P.click('[data-a=next]').catch(()=>{});await P.waitForTimeout(150);continue}
   if(/wins|share/i.test(await P.evaluate(()=>document.querySelector('.dlg h2')?.textContent||''))){done=true;break}
   const d=await P.$('[data-a=draw]:not([disabled])');
      if(d){moves++;const pl=await P.$('[data-a=play]:not([disabled])'),w=await P.$('[data-a=wtake]:not([disabled])'),r=Math.random();
    if(pl&&r<.25)await pl.click().catch(()=>{});else if(w&&r<.4)await w.click().catch(()=>{});else{const s=await P.$('[data-a=stand]:not([disabled])');if(s&&Math.random()<.35)await s.click().catch(()=>{});else await d.click().catch(()=>{})}
    await P.waitForTimeout(150)}
  }
  await A.waitForTimeout(60);
 }
 out.done=done;out.moves=moves;
 out.endA=await A.evaluate(()=>document.querySelector('.dlg h2')?.textContent);out.endB=await B.evaluate(()=>document.querySelector('.dlg h2')?.textContent);
 
 await sleep(800);const db=JSON.parse(fs.existsSync(DATA+'/db.json')?fs.readFileSync(DATA+'/db.json','utf8'):'{}');const g=db[gid];
 out.stored={status:g&&g.status,seq:g&&g.seq,realDeck:g&&g.state&&g.state.deck.some(c=>c.k==='num'),phase:g&&g.state&&g.state.phase};
 out.errs=errs.slice(0,6);console.log(JSON.stringify(out,null,1));
 await b.close();srv.kill();if(/Error/.test(slog))console.log(slog.slice(-1500));})().catch(e=>{console.log('FAIL',e.message,slog.slice(-800));srv.kill();process.exit(1)});
