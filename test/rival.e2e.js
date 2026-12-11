// Needs Playwright with a Chromium browser. Run: node test/rival.e2e.js
// Ranked against a computer rival. Alice taps "Play a computer now" and plays a
// whole game; Carol just waits and is given a rival when no one turns up.
// Checks the rival's weapons match the player's total level, the half-trophy
// result, and that the player's weapons earn experience.
const {chromium}=require('playwright');const {spawn}=require('child_process');const fs=require('fs'),os=require('os'),path=require('path');
const PORT=3997,URL='http://localhost:'+PORT,DATA=fs.mkdtempSync(path.join(os.tmpdir(),'rv-'));const SHOTS=process.env.SHOTS||os.tmpdir();
const srv=spawn('node',['server.js'],{cwd:path.join(__dirname,'..'),env:{...process.env,PORT,DATA_DIR:DATA,RANKED_BOT_MS:'3000',RANKED_TURN_MS:'6000',RANKED_AWAY_MS:'250',RANKED_END_MS:'1500',DEALER_FX_MS:'300',DEALER_BOT_MS:'200'}});
let slog='';srv.stdout.on('data',d=>slog+=d);srv.stderr.on('data',d=>slog+=d);
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
// the page keeps its state private, so the test reads the games from the server's data file
const rivalOf=g=>g.state.players.find(p=>p.bot);
const ALL=['letter','switch','revolver','knuckles','derringer','cane','ring','tommy'];
(async()=>{await sleep(900);const out={};const b=await chromium.launch();const errs=[];
 async function phone(tag,name,lv){const ctx=await b.newContext({viewport:{width:390,height:844},deviceScaleFactor:2});
  await ctx.addInitScript(([all,lv])=>{if(!localStorage.getItem('gilded-rewards'))localStorage.setItem('gilded-rewards',JSON.stringify({gilt:0,lvl:3,hand:Object.fromEntries(all.map(w=>[w,{xp:0,l:lv[w]||0,pk:Array(lv[w]||0).fill(0)}])),load:['revolver','knuckles','cane']}))},[ALL,lv]);
  const p=await ctx.newPage();p.on('pageerror',e=>errs.push(tag+': '+e.message));
  await p.goto(URL);await p.waitForTimeout(700);await p.click('[data-a=tab-online]');await p.waitForTimeout(400);await p.fill('#nick',name);await p.press('#nick','Tab');await p.waitForTimeout(300);return p}
 const A=await phone('A','Alice',{revolver:2,knuckles:1});
 await A.click('[data-a=rq]');await A.waitForTimeout(400);out.button=!!(await A.$('[data-a=rqh]'));await A.screenshot({path:SHOTS+'/rv-search.png'});
 await A.click('[data-a=rqh]');await A.waitForSelector('.play',{timeout:8000});
 const C=await phone('C','Carol',{});await C.click('[data-a=rq]');const tc=Date.now();await C.waitForSelector('.play',{timeout:10000});out.carolWaited=((Date.now()-tc)/1000).toFixed(1)+' s';
 let ga=null,gc=null;for(let k=0;k<40&&!(ga&&gc);k++){const db=(()=>{try{return JSON.parse(fs.readFileSync(path.join(DATA,'db.json'),'utf8'))}catch(e){return {}}})();
  for(const [key,v] of Object.entries(db))if(key.startsWith('games/')&&v.vsBot&&v.state){const me=v.state.players.find(p=>!p.bot);if(me.arms.some(a=>a.w==='revolver'&&a.l===2))ga=key;else gc=key}if(!(ga&&gc))await sleep(250)}
 const load=async key=>{await sleep(300);return JSON.parse(fs.readFileSync(path.join(DATA,'db.json'),'utf8'))[key]};
 {const q=rivalOf(await load(gc));out.carolRival=q.name+' '+q.arms.map(a=>a.w+':'+a.l).join(',')}
 const g0=await load(ga),q0=rivalOf(g0);const rv={name:q0.name,bot:q0.bot,arms:q0.arms.map(a=>a.w+':'+a.l+'/'+a.pk.join('')),total:q0.arms.reduce((t,a)=>t+a.l,0),seats:g0.state.players.length};out.rival=rv;
 let shot=false;const t0=Date.now();let done=false;
 while(!done&&Date.now()-t0<180000){
  if(await A.$('#toast'))await A.click('#toast [data-x]').catch(()=>{});
  const f=await A.$('.fx');if(f){await f.click().catch(()=>{});continue}
  const dp=await A.$$('[data-a=dpick]:not([disabled])');if(dp.length){await dp[0].click().catch(()=>{});await A.waitForTimeout(150);continue}
  if(await A.$('[data-a=pick]')){await A.click('[data-a=pick]').catch(()=>{});continue}
  if(await A.$('.rkres')){done=true;break}
  if(await A.$('.armb.rdy')&&Math.random()<.3){await A.click('[data-a=armopen]').catch(()=>{});await A.waitForTimeout(200);const u=await A.$('[data-a=arm]:not([disabled])');if(u)await u.click().catch(()=>{});else await A.click('[data-a=armopen]').catch(()=>{});continue}
  const d=await A.$('[data-a=draw]:not([disabled])');
  if(d){if(!shot){shot=true;await A.screenshot({path:SHOTS+'/rv-table.png'})}const s=await A.$('[data-a=stand]:not([disabled])');const sc=await A.evaluate(()=>+document.querySelector('.stats .big b')?.textContent||0);if(s&&sc>=18)await s.click().catch(()=>{});else await d.click().catch(()=>{});await A.waitForTimeout(250)}
  await A.waitForTimeout(80);
 }
 await A.waitForTimeout(2500);out.done=done;
 out.title=await A.evaluate(()=>document.querySelector('.dlg h2')?.textContent);
 out.result=await A.evaluate(()=>document.querySelector('.rkres')?.innerText.replace(/\s+/g,' '));await A.screenshot({path:SHOTS+'/rv-result.png'});
 await sleep(1500);out.rivalUsed=rivalOf(await load(ga)).arms.filter(a=>a.u).length;
 out.weaponXP=await A.evaluate(()=>Object.fromEntries(Object.entries(JSON.parse(localStorage.getItem('gilded-rewards')).hand).filter(([k,v])=>v.xp).map(([k,v])=>[k,v.xp])));
 out.errs=errs.slice(0,6);console.log(JSON.stringify(out,null,1));
 await b.close();srv.kill();if(/Error/.test(slog))console.log(slog.slice(-1500));
 const ok=out.button&&rv.bot==='hard'&&rv.total===3&&rv.seats===2&&done&&/half trophies/.test(out.result||'')&&Object.keys(out.weaponXP).length===3&&/ 0,|:0,.*:0,.*:0$|:0$/.test(out.carolRival)&&!errs.length;process.exit(ok?0:1)})().catch(e=>{console.log('FAIL',e.message,slog.slice(-800));srv.kill();process.exit(1)});
