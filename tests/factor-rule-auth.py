"""Use one known-active membership for cap/scope. The original forms expand
owner() to active() && me().role=='owner', then distribute their common
active() prefix, and bind the same immutable document map once.
Fail closed on any future change to the original helper bodies.
"""
from pathlib import Path
import sys,re,importlib.util,collections
sp=importlib.util.spec_from_file_location('verify',Path(__file__).with_name('verify-publish-rules.py'));v=importlib.util.module_from_spec(sp);sp.loader.exec_module(v)
original=Path(sys.argv[1]).read_text();s=original;f,a,sc=v.index(s)
expected={
'active':"function active(){return signed()&&exists(/databases/$(database)/documents/members/$(request.auth.uid))&&me().active==true;}",
'owner':"function owner(){return active()&&me().role=='owner';}",
'cap':"function cap(c){return owner()||(active()&&me().permissions is list&&c in me().permissions);}",
'scope':"function scope(b){return owner()||(active()&&me().branchIds is list&&b in me().branchIds);}",
}
for n,x in expected.items():assert f[n]==v.canonical(x),n
replacements={
'cap':"function cap(c){return active()&&__capActiveMember(me(),c);}",
'scope':"function scope(b){return active()&&__scopeActiveMember(me(),b);}",
}
add={
'__capActiveMember':"function __capActiveMember(m,c){return m.role=='owner'||(m.permissions is list&&c in m.permissions);}",
'__scopeActiveMember':"function __scopeActiveMember(m,b){return m.role=='owner'||(m.branchIds is list&&b in m.branchIds);}",
}
for n in add:assert n not in f
for n,x in replacements.items():
 s,k=re.subn(r'\bfunction\s+'+n+r'\s*\([^)]*\)\s*\{[^{}]*\}',x,s);assert k==1
root=re.search(r'match\s*/databases/\{database\}/documents\s*\{',v.masked(s)).end()
s=s[:root]+'\n'+'\n'.join(add.values())+'\n'+s[root:]
g,z,scope=v.index(s);assert a==z
assert sc=={n:p for n,p in scope.items() if n not in add}
for n,x in add.items():assert g[n]==v.canonical(x) and scope[n]==sc['cap']
for n,x in replacements.items():assert g[n]==v.canonical(x)
assert f=={n:v.canonical(expected[n]) if n in replacements else x for n,x in g.items() if n not in add}
Path(sys.argv[2]).write_text(s);print('Factored owner/cap/scope common active prefix and bound membership once; all other helpers and grants unchanged.')
