"""Share repeated exact field comparisons with simple constant right-hand sides.
Receiver is fully evaluated at the original field access position. Preserve
comparison operator/field/value and reconstruct independently.
"""
from pathlib import Path
import sys,re,importlib.util,collections
sp=importlib.util.spec_from_file_location('verify',Path(__file__).with_name('verify-publish-rules.py'));v=importlib.util.module_from_spec(sp);sp.loader.exec_module(v)
original=Path(sys.argv[1]).read_text();s=original;mask=v.masked(s)
E=r'[A-Za-z_]\w*(?:\s*\.\s*[A-Za-z_]\w*)*'
rhs=r"'(?:[^'\\]|\\.)*'|true|false|null|request\.auth\.uid|request\.time|\d+"
pattern=r"(?<![\w.!])("+E+r")\.([A-Za-z_]\w*)\s*(==|!=|>=|<=|>|<)\s*("+rhs+r")(?=\s*(?:&&|\|\||[),;}]|\?))"
matches=[];freq=collections.Counter()
# Leave hot legacy sale validation scalar conditions inline to avoid
# extra function-call evaluations inside the 1000-expression ceiling.
hot=[]
for f in re.finditer(r'function\s+(?:spark(?:SaleMember|ApprovedPrice|WholesaleCustomer|Prices|SalePair|SaleAllowed|SerialAfter|Paid|Money|RealBranch)|refId|me)\s*\([^)]*\)\s*\{',mask):
 depth=1
 for i in range(f.end(),len(mask)):
  depth+=(mask[i]=='{')-(mask[i]=='}')
  if not depth:
   hot.append((f.start(),i+1));break

for m in re.finditer(pattern,s):
 if v.canonical(mask[m.start(1):m.end(1)])!=v.canonical(m[1]):continue
 if mask[:m.start()].rstrip().endswith('!') or any(a<=m.start()<b for a,b in hot):continue
 key=(m[2],m[3],v.canonical(m[4]));matches.append((m.start(),m.end(),v.canonical(m[1]),key));freq[key]+=1
# Only patterns repeated at least 6 times; short boolean fields warrant
# sharing if very frequent, others mostly actor/time/status comparisons.
selected={k for k,n in freq.items() if n>=2}
names={key:'__scalarTest'+str(i) for i,key in enumerate(sorted(selected))}
helpers={name:'function '+name+'(x){return x.'+key[0]+key[1]+key[2]+';}' for key,name in names.items()}
inverse={name:key for key,name in names.items()}
for n in helpers:assert not re.search(r'\b'+n+r'\b',mask)
changes=[]
for a,b,x,key in matches:
 if key in names:changes.append((a,b,names[key]+'('+x+')'))
for a,b,t in reversed(changes):s=s[:a]+t+s[b:]
root=re.search(r'match\s*/databases/\{database\}/documents\s*\{',v.masked(s)).end()
s=s[:root]+'\n'+'\n'.join(helpers.values())+'\n'+s[root:]
def undo(t):
 pat=v.LITERALS+r'|(__scalarTest\d+)\(('+E+r')\)'
 return re.sub(pat,lambda m:m.group() if m[1] is None else m[2]+'.'+''.join(inverse[m[1]]),t)
a=v.index(original);b=v.index(s)
for n,h in helpers.items():assert b[0][n]==v.canonical(h) and b[2][n]=='/databases/{database}/documents'
assert a[0]=={k:undo(f) for k,f in b[0].items() if k not in helpers}
assert a[2]=={k:p for k,p in b[2].items() if k not in helpers}
assert a[1]==collections.Counter({(p,undo(e)):n for (p,e),n in b[1].items()})
Path(sys.argv[2]).write_text(s);print('Factored',len(changes),'exact scalar tests into',len(helpers),'helpers; inverse verified.')
