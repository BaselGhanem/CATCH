"""Share repeated exact field type tests, maintaining the original receiver
access inside the helper and preserving every original grant by inverse check."""
from pathlib import Path
import sys,re,importlib.util,collections
sp=importlib.util.spec_from_file_location('verify',Path(__file__).with_name('verify-publish-rules.py'));v=importlib.util.module_from_spec(sp);sp.loader.exec_module(v)
original=Path(sys.argv[1]).read_text();s=original;m=v.masked(s)
hot=[]
for f in re.finditer(r'function\s+(?:spark\w+|refId|me|opReturn\w*)\s*\([^)]*\)\s*\{',m):
 depth=1
 for i in range(f.end(),len(m)):
  depth+=(m[i]=='{')-(m[i]=='}')
  if not depth:hot.append((f.start(),i+1));break
groups=collections.defaultdict(list)
pat=r'(?<![\w.!])([A-Za-z_]\w*)\.([A-Za-z_]\w*(?:\.[A-Za-z_]\w*)*)\s+is\s+(int|float|string|bool|map|list|timestamp|number)(?=\s*(?:&&|\|\||[),;}]|\?))'
for mat in re.finditer(pat,m):
 if any(lo<=mat.start()<hi for lo,hi in hot) or m[:mat.start()].rstrip().endswith('!'):continue
 x,f,t=mat.groups();groups[(f,t)].append((mat.start(),mat.end(),x))
defs={};inv={};changes=[]
for key,rows in sorted(groups.items()):
 if len(rows)<3:continue
 f,t=key;n='__fieldType'+str(len(defs));defs[n]='function '+n+'(x){return x.'+f+' is '+t+';}';inv[n]=key
 for a,b,x in rows:changes.append((a,b,n+'('+x+')'))
for a,b,t in sorted(changes,reverse=True):s=s[:a]+t+s[b:]
at=re.search(r'match\s*/databases/\{database\}/documents\s*\{',v.masked(s)).end()
s=s[:at]+'\n'+'\n'.join(defs.values())+'\n'+s[at:]
def undo(f):
 return re.sub(v.LITERALS+r'|(__fieldType\d+)\(([A-Za-z_]\w*)\)',lambda m:m.group() if not m[1] else m[2]+'.'+inv[m[1]][0]+'is'+inv[m[1]][1],f)
a=v.index(original);b=v.index(s)
assert all(b[0][n]==v.canonical(f) and b[2][n]=='/databases/{database}/documents' for n,f in defs.items())
assert a[0]=={n:undo(f) for n,f in b[0].items() if n not in defs}
assert a[2]=={n:p for n,p in b[2].items() if n not in defs}
assert a[1]==collections.Counter({(p,undo(e)):n for (p,e),n in b[1].items()})
Path(sys.argv[2]).write_text(s);print('Factored',len(changes),'exact field type tests into',len(defs),'helpers; inverse verified.')
