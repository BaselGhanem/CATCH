"""Exact factoring of Firestore branch document path literals into a pure path helper."""
from pathlib import Path
import sys,re,importlib.util,collections
sp=importlib.util.spec_from_file_location('verify',Path(__file__).with_name('verify-publish-rules.py'));v=importlib.util.module_from_spec(sp);sp.loader.exec_module(v)
s=Path(sys.argv[1]).read_text();mask=v.masked(s)
helper='__branchDocPath';assert not re.search(r'\b'+helper+r'\b',mask)
base=r'/databases/\$\(database\)/documents/erp/catchmobile/branches/'
expr=r'[A-Za-z_]\w*(?:\.[A-Za-z_]\w*)*'
pattern=base+r'\$\(('+expr+r')\)/([A-Za-z_]\w*)/(?:\$\(('+expr+r')\)|([A-Za-z_]\w*))(?![\w/])'
changes=[]
for m in re.finditer(pattern,mask):
 b,c,i,static=m.groups();changes.append((m.start(),m.end(),f"{helper}({b},'{c}',{i if i else repr(static)})"))
for a,b,t in reversed(changes):s=s[:a]+t+s[b:]
root=re.search(r'match\s*/databases/\{database\}/documents\s*\{',v.masked(s)).end()
f='function '+helper+"(bp,cp,ip){return /databases/$(database)/documents/erp/catchmobile/branches/$(bp)/$(cp)/$(ip); }"
s=s[:root]+'\n'+f+'\n'+s[root:]
a=v.index(Path(sys.argv[1]).read_text());b=v.index(s)
assert b[0][helper]==v.canonical(f) and b[2][helper]=='/databases/{database}/documents'
# Exact inverse of calls in canonical expressions, only when their quoted collection is a literal.
call=re.compile(helper+r"\(("+expr+r"),'([A-Za-z_]\w*)',(?:("+expr+r")|'([A-Za-z_]\w*)')\)")
def undo(t):
 return call.sub(lambda x:'/databases/$(database)/documents/erp/catchmobile/branches/$('+x[1]+')/'+x[2]+'/'+('$('+x[3]+')' if x[3] else x[4]),t)
assert a[0]=={k:undo(f) for k,f in b[0].items() if k!=helper}
assert a[2]=={k:f for k,f in b[2].items() if k!=helper}
assert a[1]==collections.Counter({(p,undo(e)):n for (p,e),n in b[1].items()})
Path(sys.argv[2]).write_text(s)
print('Factored',len(changes),'exact branch paths; verified every original grant and helper after inverse expansion.')
