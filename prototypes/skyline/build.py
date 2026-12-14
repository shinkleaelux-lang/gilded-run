# Inlines engine.js into page.html -> out/index.html (the single-file test page).
import os
d=os.path.dirname(os.path.abspath(__file__))+'/'
s=open(d+'page.html').read();e=open(d+'engine.js').read()
assert '/*ENGINE*/' in s
os.makedirs(d+'out',exist_ok=True)
open(d+'out/index.html','w').write(s.replace('/*ENGINE*/',e))
print('built')
