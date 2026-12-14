import sys
s=open(sys.argv[1]).read()
def rep(a,b):
    global s
    assert s.count(a)==1,(s.count(a),a[:50]);s=s.replace(a,b)
rep('grid-template-areas:"r r" "c c" "h o" "f f" "u u" "d d"','grid-template-areas:"r r" "c c" "h o" "f f" "u b" "d d"')
rep(".sign.s-daily{grid-area:d;width:82%}.sign.s-duel{grid-area:u;width:64%}",
".sign.s-daily{grid-area:d;width:82%}.sign.s-duel{grid-area:u;width:100%}.sign.s-shop{grid-area:b;width:92%}.sign.s-shop .nl{animation:nflick 10s 4s infinite}")
# the Boutique: a shop front under a striped awning
sc=''.join(f'a10.75 9 0 0 0 21.5 0' for _ in range(8))
st=''.join(f'M{14+21.5*i:.1f} 12V30' for _ in [0] for i in range(9))
rep("duel:()=>`",
"shop:sub=>`<svg viewBox=\"0 0 200 120\" aria-hidden=\"true\"><path d=\"M14 30V112H186V30\" fill=\"url(#npnl2)\" stroke=\"url(#nbrass)\" stroke-width=\"3\"/><path d=\"M8 12H192V30H8Z\" fill=\"#1c0f1e\" stroke=\"url(#nbrass)\" stroke-width=\"2.4\"/>"
"<g filter=\"url(#ng)\">${NTUBE('M14 12H186"+st+"','#c77dff',2)}${NTUBE('M14 30"+sc+"','#c77dff',2.2)}${NTXT(100,82,25,'#ff6fd8','BOUTIQUE',1.5)}${NTXT(100,101,8.5,'#ffd6f3',sub,1.6,1,150)}</g></svg>`,\nduel:()=>`")
rep("+s('duel','tab-duel','Duel. One rival, two Bankrolls',NSIGN.duel())",
"+s('duel','tab-duel','Duel. One rival, two Bankrolls',NSIGN.duel())+s('shop','shop','The Boutique. '+RW.gilt+' Gilt to spend',NSIGN.shop(up(RW.gilt+' Gilt to spend')))")
open(sys.argv[2],'w').write(s);print('boutique applied')
