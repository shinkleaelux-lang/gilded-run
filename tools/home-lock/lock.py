import sys
src,dst=sys.argv[1],sys.argv[2];s=open(src).read()
def rep(a,b):
    global s
    assert s.count(a)==1,('count',s.count(a),a[:60]);s=s.replace(a,b)
# CSS: closed signs are dark, unlit and carry a CLOSED card
rep(".sign.s-casino{grid-area:c;width:94%}",
".sign.off{cursor:default;position:relative;filter:drop-shadow(0 8px 14px #000c) grayscale(.9) brightness(.38) contrast(1.1)}\n"
".sign.off:active{filter:drop-shadow(0 8px 14px #000c) grayscale(.9) brightness(.38) contrast(1.1)}\n"
".sign.off .nl{animation:none!important}\n"
".sign.off::after{content:'CLOSED';position:absolute;left:50%;top:50%;transform:translate(-50%,-50%) rotate(-6deg);font:700 13px/1 'Josefin Sans',sans-serif;letter-spacing:3px;color:#2a1a0c;background:#d8c49a;border:2px solid #6a5130;border-radius:3px;padding:6px 10px 4px;box-shadow:0 3px 8px #000a;filter:brightness(2.4) grayscale(0)}\n"
".sign.s-casino{grid-area:c;width:94%}")
# who has opened the Palace: Legend of the Palace and every weapon won
rep("function neonWall(d,ddLive,stars){",
"const OPEN=()=>!!(RW.legend&&ARMK.every(w=>RW.hand&&RW.hand[w]));const SHUT=new Set(['tab-local','tab-online','tab-duel','daily','ddboard']);\n"
"function neonWall(d,ddLive,stars){")
rep(" const s=(k,a,label,svg)=>`<button class=\"sign s-${k}\" data-a=\"${a}\" aria-label=\"${esc(label)}\">${nglow(svg)}</button>`;",
" const op=OPEN(),s=(k,a,label,svg)=>!op&&SHUT.has(a)?`<button class=\"sign s-${k} off\" data-a=\"shut\" aria-disabled=\"true\" aria-label=\"${esc(label)} Closed until you finish the Casino.\">${svg.replace(/ filter=\"url\\(#ng\\)\"/g,'')}</button>`:`<button class=\"sign s-${k}\" data-a=\"${a}\" aria-label=\"${esc(label)}\">${nglow(svg)}</button>`;")
# taps on a closed sign only explain; the guard also covers any other way in
rep("const a=b.dataset.a,i=+b.dataset.i;",
"const a=b.dataset.a,i=+b.dataset.i;if(a==='shut'||(SHUT.has(a)&&!OPEN()&&VIEW==='home')){toast(`Closed for now. Become Legend of the Palace and win all ${ARMK.length} weapons in the Casino to open it.`);return}")
open(dst,'w').write(s);print('lock applied')
