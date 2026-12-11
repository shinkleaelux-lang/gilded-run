// Needs Playwright with a Chromium browser. Run: node test/ranked.e2e.js
// Two browsers tap Play ranked and are matched. Alice plays her turns; Bob walks
// away, so the house plays his seat. Both see the trophy result at the end.
const {chromium}=require('playwright');const {spawn}=require('child_process');const fs=require('fs'),os=require('os'),path=require('path');
const PORT=3996,URL='http://localhost:'+PORT,DATA=fs.mkdtempSync(path.join(os.tmpdir(),'rk-'));const SHOTS=process.env.SHOTS||os.tmpdir();
const srv=spawn('node',['server.js'],{cwd:path.join(__dirname,'..'),env:{...process.env,PORT,DATA_DIR:DATA,RANKED_WAIT_MS:'500',RANKED_TURN_MS:'6000',RANKED_AWAY_MS:'250',RANKED_END_MS:'1500',DEALER_FX_MS:'300'}});
let slog='';srv.stdout.on('data',d=>slog+=d);srv.stderr.on('data',d=>slog+=d);
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{await sleep(900);const out={};const b=await chromium.launch();const errs=[];
 async function phone(tag,name,all=true){const ctx=await b.newContext({viewport:{width:390,height:844},deviceScaleFactor:2});
  // ranked needs every weapon from the Casino
  if(all)await ctx.addInitScript(()=>{if(!localStorage.getItem('gilded-rewards'))localStorage.setItem('gilded-rewards',JSON.stringify({gilt:0,lvl:3,hand:Object.fromEntries(['letter','switch','revolver','knuckles','derringer','cane','ring','tommy'].map(w=>[w,{xp:0,l:0}])),load:['revolver','knuckles','cane']}))});const p=await ctx.newPage();p.on('pageerror',e=>errs.push(tag+': '+e.message));
  await p.goto(URL);await p.waitForTimeout(700);await p.click('[data-a=tab-online]');await p.waitForTimeout(400);await p.fill('#nick',name);await p.press('#nick','Tab');await p.waitForTimeout(300);return p}
 const N=await phone('N','Newcomer',false);out.lockedPanel=await N.evaluate(()=>document.querySelector('.rk')?.innerText.replace(/\s+/g,' ').slice(0,90));out.lockedNoButton=!(await N.$('[data-a=rq]'));await N.context().close();
 const A=await phone('A','Alice'),B=await phone('B','Bob');
 out.panel=await A.evaluate(()=>document.querySelector('.rk')?.innerText.slice(0,80));
 await A.click('[data-a=rq]');await A.waitForTimeout(700);out.searching=await A.evaluate(()=>!!document.querySelector('.rkq'));
 await A.screenshot({path:SHOTS+'/rk-search.png'});
 await B.click('[data-a=rq]');
 await A.waitForSelector('.play',{timeout:8000});await B.waitForSelector('.play',{timeout:8000});out.bothAtTable=true;
 let shotFuse=false,sawAway=false;const t0=Date.now();let done=false;
 while(!done&&Date.now()-t0<180000){
  if(await A.$('#toast'))await A.click('#toast [data-x]').catch(()=>{});
  const f=await A.$('.fx');if(f){await f.click().catch(()=>{});continue}
  if(!shotFuse&&await A.$('.fuse.mine')){await A.waitForTimeout(1500);await A.screenshot({path:SHOTS+'/rk-fuse.png'});shotFuse=true}
  if(!sawAway&&await B.$('.awayb')){sawAway=true;await B.screenshot({path:SHOTS+'/rk-away.png'})}
  const dp=await A.$$('[data-a=dpick]:not([disabled])');if(dp.length){await dp[0].click().catch(()=>{});await A.waitForTimeout(150);continue}
  if(await A.$('[data-a=pick]')){await A.click('[data-a=pick]').catch(()=>{});continue}
  if(await A.$('.rkres')){done=true;break}
  const d=await A.$('[data-a=draw]:not([disabled])');
  if(d){const s=await A.$('[data-a=stand]:not([disabled])');const sc=await A.evaluate(()=>+document.querySelector('.stats .big b')?.textContent||0);if(s&&sc>=18)await s.click().catch(()=>{});else await d.click().catch(()=>{});await A.waitForTimeout(250)}
  await A.waitForTimeout(80);
 }
 await A.waitForTimeout(2500);await B.waitForTimeout(800);
 out.done=done;out.sawAway=sawAway;out.fuseShot=shotFuse;
 out.resA=await A.evaluate(()=>document.querySelector('.rkres')?.innerText.replace(/\s+/g,' '));out.resB=await B.evaluate(()=>document.querySelector('.rkres')?.innerText.replace(/\s+/g,' '));
 out.titleA=await A.evaluate(()=>document.querySelector('.dlg h2')?.textContent);
 await A.screenshot({path:SHOTS+'/rk-result.png'});
 out.noRematch=!(await A.$('[data-a=again]'));
 out.weaponXP=await A.evaluate(()=>Object.fromEntries(Object.entries(JSON.parse(localStorage.getItem('gilded-rewards')).hand).filter(([k,v])=>v.xp).map(([k,v])=>[k,v.xp])));
 await A.click('[data-a=games]');await A.waitForTimeout(900);out.ladder=await A.evaluate(()=>document.querySelector('.rkt')?.innerText.replace(/\s+/g,' '));
 out.errs=errs.slice(0,6);console.log(JSON.stringify(out,null,1));
 await b.close();srv.kill();if(/Error/.test(slog))console.log(slog.slice(-1500));})().catch(e=>{console.log('FAIL',e.message,slog.slice(-800));srv.kill();process.exit(1)});
