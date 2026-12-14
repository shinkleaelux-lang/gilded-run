// realistic taps on the deck: finger down ~180ms, as a phone does; counts how many taps dealt cards
const {chromium}=require('playwright');(async()=>{const b=await chromium.launch();const errs=[];
const ctx=await b.newContext({viewport:{width:390,height:844},deviceScaleFactor:2,hasTouch:true,isMobile:true});const p=await ctx.newPage();p.on('pageerror',e=>errs.push(e.message));
await p.goto('file://'+__dirname+'/out/index.html');await p.waitForTimeout(500);
await p.tap('[data-a=riv][data-id=dizzy]');await p.tap('[data-a=start]');await p.waitForTimeout(2600);
let ok=0,miss=0,dbl=[];
for(let k=0;k<20;k++){const before=await p.evaluate(()=>SKYDBG.S.P[0].stock.length);
 const bb=await (await p.$('.stock')).boundingBox();const x=bb.x+bb.width/2,y=bb.y+bb.height/2;
 // a touch with a short hold, through CDP so it is a real touch sequence
 const c=await ctx.newCDPSession(p);await c.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});await p.waitForTimeout(150+Math.random()*120);await c.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
 await p.waitForTimeout(400);const after=await p.evaluate(()=>SKYDBG.S.P[0].stock.length);const d=before-after;if(d===3||(d<0)||(before<3&&d===before))ok++;else if(d===0)miss++;else{dbl.push(d)}}
console.log(JSON.stringify({ok,miss,odd:dbl,errs}));await b.close()})();
