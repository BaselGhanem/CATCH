"""Exact repeated branch/member/central price document paths; inverse audit."""
from pathlib import Path
import sys,re,importlib.util,collections
sp=importlib.util.spec_from_file_location('verify',Path(__file__).with_name('verify-publish-rules.py'));v=importlib.util.module_from_spec(sp);sp.loader.exec_module(v)
original=Path(sys.argv[1]).read_text();s=original
prefix='/databases/$(database)/documents/'
paths={'__ruleBranchPath':prefix+'erp/catchmobile/branches/','__ruleMemberPath':prefix+'members/','__ruleCentralPricePath':prefix+'erp/catchmobile/centralPrices/'}
expr=r'[A-Za-z_]\w*(?:\.[A-Za-z_]\w*)*';helpers={}
for n,p in paths.items():
 assert not re.search(r'\b'+n+r'\b',v.masked(s))
 patt=re.escape(p)+r'\$\(('+expr+r')\)(?![\w/])'
 matches=list(re.finditer(patt,v.masked(s)))
 if not matches:continue
 helpers[n]='function '+n+'(id){return '+p+'$(id);}'
 for m in reversed(matches):s=s[:m.start()]+n+'('+m[1]+')'+s[m.end():]
root=re.search(r'match\s*/databases/\{database\}/documents\s*\{',v.masked(s)).end()
s=s[:root]+'\n'+'\n'.join(helpers.values())+'\n'+s[root:]
def undo(t):
 for n,p in paths.items():t=re.sub(v.LITERALS+r'|'+n+r'\(('+expr+r')\)',lambda m:m.group() if m[1] is None else p+'$('+m[1]+')',t)
 return t
a=v.index(original);b=v.index(s)
assert a[0]=={k:undo(f) for k,f in b[0].items() if k not in helpers}
assert a[2]=={k:p for k,p in b[2].items() if k not in helpers}
assert a[1]==collections.Counter({(p,undo(e)):n for (p,e),n in b[1].items()})
for n,h in helpers.items():assert b[0][n]==v.canonical(h) and b[2][n]=='/databases/{database}/documents'
Path(sys.argv[2]).write_text(s);print('Factored exact repeated document paths, reconstructed every original grant and helper.')
