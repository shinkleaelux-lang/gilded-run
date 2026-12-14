// tap-to-light-up controls: select, see lit spots, move; cancel; nowhere-to-go shake; touch taps too
const {chromium}=require('playwright');
(async()=>{const b=await chromium.launch();const ctx=await b.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true,deviceScaleFactor:1});const p=await ctx.newPage();
const errs=[];p.on('pageerror',e=>errs.push(e.message));
await p.goto('file://'+__dirname+'/out/index.html');await p.tap('[data-a=start]');await p.waitForTimeout(2600);
await p.evaluate(()=>{window.__f=SKYDBG.S;}); // freeze rival so the board stays put
await p.evaluate(()=>{const S=SKYDBG.S;S.P[1].frozen=1e9});
const center=async sel=>p.evaluate(sel=>{const e=document.querySelector(sel);if(!e)return null;const r=e.getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+Math.min(12,r.height/2)}},sel);
const res={moves:0,noDest:0,cancel:0,litSeen:[],bad:[]};
for(let k=0;k<40;k++){
 // pick a face-up card (waste top or column) and see what lights up
 const ids=await p.evaluate(()=>[...document.querySelectorAll('.waste .card,.mine .card:not(.dn)')].map(e=>+e.dataset.id));
 const id=ids[k%ids.length];
 const pt=await center(`.card[data-id="${id}"]`);if(!pt)continue;
 await p.touchscreen.tap(pt.x,pt.y);await p.waitForTimeout(80);
 const st=await p.evaluate(()=>({sel:SKYDBG.SEL,lit:document.querySelectorAll('.lit').length,sc:document.querySelectorAll('.card.sel').length}));
 if(st.sel==null){res.noDest++;}
 else{res.litSeen.push(st.lit);if(!st.lit)res.bad.push('selected but nothing lit');
  if(res.moves%3===2&&res.cancel<3){await p.touchscreen.tap(pt.x,pt.y);await p.waitForTimeout(60);if(await p.evaluate(()=>SKYDBG.SEL)!=null)res.bad.push('cancel failed');else res.cancel++}
  else{const before=await p.evaluate(()=>SKYDBG.S.P[0].moves);const lp=await center('.tw.lit,.colm.lit');await p.touchscreen.tap(lp.x,lp.y+20);await p.waitForTimeout(80);
   const after=await p.evaluate(()=>({m:SKYDBG.S.P[0].moves,sel:SKYDBG.SEL}));if(after.m>before)res.moves++;else res.bad.push('lit tap did not move');if(after.sel!=null)res.bad.push('sel stuck')}}
 if(k%4===3){const d=await center('.stock');await p.touchscreen.tap(d.x,d.y);await p.waitForTimeout(80)}
 if(k===12)await p.screenshot({path:__dirname+'/shot-sel.png'});
}
// select something and screenshot the lit state
for(let k=0;k<10;k++){const ids=await p.evaluate(()=>[...document.querySelectorAll('.waste .card,.mine .card:not(.dn)')].map(e=>+e.dataset.id));let done=false;
 for(const id of ids){const pt=await center(`.card[data-id="${id}"]`);await p.touchscreen.tap(pt.x,pt.y);await p.waitForTimeout(60);if(await p.evaluate(()=>SKYDBG.SEL)!=null){done=true;break}}
 if(done){await p.screenshot({path:__dirname+'/shot-lit.png'});break}const d=await center('.stock');await p.touchscreen.tap(d.x,d.y);await p.waitForTimeout(80)}
console.log(JSON.stringify({...res,litSeen:res.litSeen.join(','),errs}));await b.close()})();
