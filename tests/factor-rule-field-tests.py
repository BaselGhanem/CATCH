"""Share repeated exact field comparisons between already-bound variables.
Both receivers are bare variables; helper performs the original two field
accesses in the original left-to-right order. Restore all originals mechanically.
"""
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
# Field to field, or field to bare already-defined variable. No property
# access is moved across a short circuit or into argument evaluation.
pat=r'(?<![\w.!])([A-Za-z_]\w*)\.([A-Za-z_]\w*)\s*(==|!=|>=|<=|>|<)\s*([A-Za-z_]\w*)(?:\.([A-Za-z_]\w*))?(?=\s*(?:&&|\|\||[),;}]|\?))'
groups=collections.defaultdict(list)
for mat in re.finditer(pat,m):
 x,f,op,y,g=mat.groups()
 if y in ('true','false','null','request','resource') or m[:mat.start()].rstrip().endswith('!'):continue
 if any(lo<=mat.start()<hi for lo,hi in hot):continue
 groups[(f,op,g or '')].append((mat.start(),mat.end(),x,y))
defs={};inverse={};changes=[]
for key,rows in sorted(groups.items()):
 if len(rows)<4:continue
 f,op,g=key;n='__fieldTest'+str(len(defs));right='y'+('.'+g if g else '')
 defs[n]='function '+n+'(x,y){return x.'+f+op+right+';}';inverse[n]=key
 for a,b,x,y in rows:changes.append((a,b,n+'('+x+','+y+')'))
for a,b,t in sorted(changes,reverse=True):s=s[:a]+t+s[b:]
at=re.search(r'match\s*/databases/\{database\}/documents\s*\{',v.masked(s)).end()
s=s[:at]+'\n'+'\n'.join(defs.values())+'\n'+s[at:]
def undo(f):
 def replace(m):
  if not m[1]:return m.group()
  left,op,right=inverse[m[1]]
  return m[2]+'.'+left+op+m[3]+('.'+right if right else '')
 return re.sub(v.LITERALS+r'|(__fieldTest\d+)\(([A-Za-z_]\w*),([A-Za-z_]\w*)\)',replace,f)
a=v.index(original);b=v.index(s)
assert all(b[0][n]==v.canonical(f) and b[2][n]=='/databases/{database}/documents' for n,f in defs.items())
assert a[0]=={n:undo(f) for n,f in b[0].items() if n not in defs}
assert a[2]=={n:p for n,p in b[2].items() if n not in defs}
assert a[1]==collections.Counter({(p,undo(e)):n for (p,e),n in b[1].items()})
Path(sys.argv[2]).write_text(s);print('Factored',len(changes),'exact field comparisons into',len(defs),'helpers; inverse verified.')
