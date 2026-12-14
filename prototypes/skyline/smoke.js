// Skyline smoke test: menu, start, a scripted "human" that taps cards, drags a dump, fires a weapon; screenshots.
const {chromium}=require('playwright');(async()=>{const b=await chromium.launch();const errs=[];
const W=+(process.env.VW||390),H=+(process.env.VH||844);
const p=await b.newPage({viewport:{width:W,height:H},deviceScaleFactor:2});p.on('pageerror',e=>errs.push(e.message));p.on('console',m=>{if(m.type()==='error'&&!/Failed to load resource|fonts/.test(m.text()))errs.push(m.text())});
const w=ms=>p.waitForTimeout(ms);
await p.goto('file://'+__dirname+'/out/index.html');await w(600);await p.screenshot({path:__dirname+`/shot-menu-${W}.png`});
await p.click('[data-a=riv][data-id=lou]');await p.click('[data-a=start]');await w(2600);
await p.screenshot({path:__dirname+`/shot-start-${W}.png`});
const clk=async sel=>{const r=await p.evaluate(sel=>{const e=document.querySelector(sel);if(!e)return null;const b=e.getBoundingClientRect();return{x:b.x+b.width/2,y:b.y+Math.min(10,b.height/2)}},sel);if(r)await p.mouse.click(r.x,r.y);return !!r};
const info={taps:0,flips:0,towers:0,dumps:0,arms:0};
// play like a person: tap any card that can go to a tower, else flip; every so often drag a dump or fire a weapon
for(let k=0;k<70;k++){const st=await p.evaluate(()=>{const S=SKYDBG.S;return S?{over:S.over}:null});if(!st||st.over)break;
 const hasCan=await p.$('.card.can');
 if(hasCan&&await clk('.card.can')){await w(120);if(await clk('.tw.lit,.colm.lit'))info.taps++}
 else if(k%9===4){if(await clk('.wb.rdy'))info.arms++}
 else if(k%7===3){if(await clk('.mine .card:not(.dn)')){await w(120);if(await clk('.colm.lit'))info.dumps++}} // tap a column card (build)
 else{if(await clk('.stock'))info.flips++}
 await w(260);if(k===30)await p.screenshot({path:__dirname+`/shot-mid-${W}.png`})}
const res=await p.evaluate(()=>{const S=SKYDBG.S;return{t:Math.round(S.t/1000),over:S.over,me:Math.round(S.P[0].pts),them:Math.round(S.P[1].pts),buried:[0,1].map(i=>SKY.buried(S.P[i])),towers:S.towers.length,charge:S.P[0].charge,heat:S.P[0].heat,moves:S.P[0].moves}});
// fast-forward to the end of the round
await p.evaluate(()=>{const S=SKYDBG.S;SKY.tick(S,SKY.R.ROUND+1)});await w(800);await p.screenshot({path:__dirname+`/shot-end-${W}.png`});
const endTxt=await p.evaluate(()=>document.querySelector('.endc')?.innerText.slice(0,200));
console.log(JSON.stringify({info,res,endTxt},null,1));console.log('errors',JSON.stringify(errs));await b.close()})();
