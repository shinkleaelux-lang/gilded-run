// Needs Playwright with a Chromium browser. Run: node test/accounts.e2e.js
// End to end: a phone with progress saves it to its account, shows a sign-in code,
// and a second device types the code and gets the same player and progress.
const {chromium}=require('playwright');const {spawn}=require('child_process');const fs=require('fs');const WS=require('ws');
const PORT=3998,URL='http://localhost:'+PORT;const os=require('os'),path=require('path');const DATA=fs.mkdtempSync(path.join(os.tmpdir(),'acct-'));
const srv=spawn('node',['server.js'],{cwd:path.join(__dirname,'..'),env:{...process.env,PORT,DATA_DIR:DATA}});
let slog='';srv.stdout.on('data',d=>slog+=d);srv.stderr.on('data',d=>slog+=d);
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
function hello(uid,key){return new Promise(ok=>{const w=new WS(`ws://localhost:${PORT}/ws`);
 w.on('open',()=>w.send(JSON.stringify({t:'hello',uid,key})));w.on('message',d=>{const m=JSON.parse(d);if(m.t==='hello'){ok(m.ok);w.close()}})})}
(async()=>{await sleep(900);const out={};const b=await chromium.launch();const errs=[];
 async function device(tag,init){const ctx=await b.newContext({viewport:{width:390,height:844}});if(init)await ctx.addInitScript(init);
  const p=await ctx.newPage();p.on('pageerror',e=>errs.push(tag+': '+e.message));await p.goto(URL);await p.waitForTimeout(900);return p}
 // phone A already has progress from before accounts existed
 const A=await device('A',()=>{if(!localStorage.getItem('gilded-rewards'))localStorage.setItem('gilded-rewards',JSON.stringify({gilt:777,lvl:6,xp:20,t:Date.now()}))});
 const B=await device('B');
 const gilt=P=>P.evaluate(()=>document.querySelector('[data-a=rewards]')?.textContent.trim());
 out.aHome=await gilt(A);out.bBefore=await gilt(B);
 await sleep(2200);// A's progress is copied up to its account
 const id=await A.evaluate(()=>JSON.parse(localStorage.getItem('gilded-hosted')));
 const db=()=>JSON.parse(fs.readFileSync(DATA+'/db.json','utf8'));
 out.cloudGilt=db()['prof/'+id.uid]?.save?.rw?.gilt;out.keyStoredHashed=!JSON.stringify(db()).includes(id.key);
 // nobody else can be A without A's key
 out.rightKey=await hello(id.uid,id.key);out.wrongKey=await hello(id.uid,'x'.repeat(40));out.noKey=await hello(id.uid);
 // A asks for a code
 await A.click('[data-a=tab-online]');await A.waitForTimeout(500);await A.click('[data-a=acode]');await A.waitForTimeout(500);
 const code=(await A.textContent('.acode b')).replace(/\s/g,'');out.code=code;
 await A.screenshot({path:process.env.SHOT||path.join(os.tmpdir(),'acct-code.png')});
 // B tries a wrong code, then the right one
 await B.click('[data-a=tab-online]');await B.waitForTimeout(500);
 await B.fill('#lcode','ZZZ999');await B.click('[data-a=redeem]');await B.waitForTimeout(500);out.wrongCode=await B.evaluate(()=>document.querySelector('#toast')?.textContent);
 await B.fill('#lcode',code.slice(0,3)+' '+code.slice(3));await B.click('[data-a=redeem]');await B.waitForURL(URL+'/**',{timeout:5000}).catch(()=>{});await B.waitForTimeout(2000);
 const idB=await B.evaluate(()=>JSON.parse(localStorage.getItem('gilded-hosted')));
 out.sameUid=idB.uid===id.uid;out.ownKey=idB.key!==id.key;out.bName=idB.name;out.bHome=await gilt(B);
 out.bToast=await B.evaluate(()=>document.querySelector('#toast')?.textContent);
 out.codeReuse=await (async()=>{const C=await device('C');await C.click('[data-a=tab-online]');await C.waitForTimeout(400);await C.fill('#lcode',code);await C.click('[data-a=redeem]');await C.waitForTimeout(500);return C.evaluate(()=>document.querySelector('#toast')?.textContent)})();
 out.bothKeysWork=(await hello(id.uid,id.key))&&(await hello(idB.uid,idB.key));
 // progress made on B shows up on A after A reconnects
 await B.click('[data-a=home]').catch(()=>{});await B.waitForTimeout(300);await B.click('[data-a=rewards]');await B.waitForTimeout(400);await B.click('[data-a=claim]');await B.waitForTimeout(2500);
 out.bAfterClaim=await B.evaluate(()=>JSON.parse(localStorage.getItem('gilded-rewards')).gilt);
 await A.reload();await A.waitForTimeout(1500);out.aSeesIt=await gilt(A);
 out.errs=errs.slice(0,6);console.log(JSON.stringify(out,null,1));
 await b.close();srv.kill();if(/Error/.test(slog))console.log(slog.slice(-1500));})().catch(e=>{console.log('FAIL',e.message,slog.slice(-800));srv.kill();process.exit(1)});
