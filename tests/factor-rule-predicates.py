"""Mechanical extraction of repeated first-evaluated scalar predicates.
All arguments are original first-access expressions or literal values. Helpers
retain the original comparison operators, condition order, and short-circuit.
Independent inverse reconstructs all original scoped helper and grant bodies.
"""
from pathlib import Path
import sys,re,importlib.util,collections
sp=importlib.util.spec_from_file_location('verify',Path(__file__).with_name('verify-publish-rules.py'));v=importlib.util.module_from_spec(sp);sp.loader.exec_module(v)
original=Path(sys.argv[1]).read_text();s=original
E=r'[A-Za-z_]\w*(?:\s*\.\s*[A-Za-z_]\w*)*'
# Return general expression with explicit variable substitution and exact operators.
helpers={};inverse={};counts=collections.Counter()
def register(n,args,body,render):
 f='function '+n+'('+','.join(args)+'){return '+body+';}'
 if n in helpers:assert helpers[n]==f
 else:helpers[n]=f;inverse[n]=(len(args),render)
def transform(pattern,make):
 global s
 mask=v.masked(s);changes=[]
 for m in re.finditer(pattern,mask):
  n,args=make(m)
  changes.append((m.start(),m.end(),n+'('+','.join(args)+')'));counts[n]+=1
 for a,b,t in reversed(changes):s=s[:a]+t+s[b:]
def bounds(m,kind):
 x=v.canonical(m[1]);lo,lower,hi,upper=m.groups()[1:]
 n='__pred'+kind+('G' if lo=='>=' else 'g')+('L' if hi=='<=' else 'l')
 istype='int' if kind=='Int' else 'string'
 def render(args):
  z,l,h=args;term=z if kind=='Int' else z+'.size()'
  return z+'is'+istype+'&&'+term+lo+l+'&&'+term+hi+h
 body=render(['x','low','high']).replace('xis','x is ').replace('&&',' && ')
 register(n,['x','low','high'],body,render)
 return n,[x,lower,upper]
transform(r'(?<![\w.])('+E+r')\s+is\s+int\s*&&\s*\1\s*(>=|>)\s*(\d+)\s*&&\s*\1\s*(<=|<)\s*(\d+)(?!\w)',lambda m:bounds(m,'Int'))
transform(r'(?<![\w.])('+E+r')\s+is\s+string\s*&&\s*\1\.size\(\)\s*(>=|>)\s*(\d+)\s*&&\s*\1\.size\(\)\s*(<=|<)\s*(\d+)(?!\w)',lambda m:bounds(m,'String'))
# A remaining type+lower/upper-bound pair; preserve literal comparison exactly.
def single_bound(m,kind):
 x=v.canonical(m[1]);op=m[2];bound=m[3]
 n='__pred'+kind+{'>':'Gt','>=':'Ge','<':'Lt','<=':'Le'}[op]
 istype='int' if kind=='Int' else 'string'
 def render(args):
  z,limit=args;term=z if kind=='Int' else z+'.size()'
  return z+'is'+istype+'&&'+term+op+limit
 body=render(['x','limit']).replace('xis','x is ').replace('&&',' && ')
 register(n,['x','limit'],body,render)
 return n,[x,bound]
transform(r'(?<![\w.])('+E+r')\s+is\s+int\s*&&\s*\1\s*(>=|>)\s*(\d+)(?!\w)',lambda m:single_bound(m,'Int'))
transform(r'(?<![\w.])('+E+r')\s+is\s+string\s*&&\s*\1\.size\(\)\s*(<=|<)\s*(\d+)(?!\w)',lambda m:single_bound(m,'String'))
# Exact default-active comparison is common on legacy catalog/price masters.
def active_default(m):
 def render(args):return args[0]+".get('active',true)==true"
 register('__predDefaultActive',['x'],render(['x']),render)
 return '__predDefaultActive',[v.canonical(m[1])]
changes=[];mask=v.masked(s)
for m in re.finditer(r"(?<![\w.])("+E+r")\.get\(\s*'active'\s*,\s*true\s*\)\s*==\s*true\b",s):
 if v.canonical(mask[m.start(1):m.end(1)])!=v.canonical(m[1]):continue
 n,args=active_default(m);changes.append((m.start(),m.end(),n+'('+','.join(args)+')'));counts[n]+=1
for a,b,t in reversed(changes):s=s[:a]+t+s[b:]
def actor_at(m):
 def render(args):return args[0]+'.actor==request.auth.uid&&'+args[0]+'.at==request.time'
 register('__predActorAt',['x'],render(['x']),render)
 return '__predActorAt',[v.canonical(m[1])]
transform(r'(?<![\w.])('+E+r')\.actor\s*==\s*request\.auth\.uid\s*&&\s*\1\.at\s*==\s*request\.time\b',actor_at)
# flow/cap combines only literal permission, evaluated after branch predicate.
mask=v.masked(s);changes=[]
for m in re.finditer(r"(?<![\w.])flowInBranch\s*\(\s*("+E+r")\s*\)\s*&&\s*cap\(\s*('[A-Za-z.]+')\s*\)",s):
 if not mask[m.start():m.start()+len('flowInBranch')].startswith('flowInBranch'):continue
 def render(args):return 'flowInBranch('+args[0]+')&&cap('+args[1]+')'
 register('__predFlowCap',['b','permission'],render(['b','permission']),render)
 changes.append((m.start(),m.end(),'__predFlowCap('+v.canonical(m[1])+','+m[2]+')'));counts['__predFlowCap']+=1
for a,b,t in reversed(changes):s=s[:a]+t+s[b:]
# Avoid collapsing standalone guard pairs when operands could be evaluated earlier
# than signed() or a short-circuit protected selector.
for n in helpers:assert not re.search(r'\b'+n+r'\b',v.masked(original))
root=re.search(r'match\s*/databases/\{database\}/documents\s*\{',v.masked(s)).end()
s=s[:root]+'\n'+'\n'.join(helpers.values())+'\n'+s[root:]
def undo(t):
 while True:
  mask=v.masked(t);calls=list(re.finditer(r'(__pred\w+)\(',mask))
  if not calls:return t
  m=calls[-1];n=m[1];count,render=inverse[n];start=m.end();args=[];depth=1
  for j in range(start,len(mask)):
   c=mask[j]
   if c in '([{':depth+=1
   elif c in ')]}':
    depth-=1
    if depth==0:args.append(t[start:j]);break
   elif c==',' and depth==1:args.append(t[start:j]);start=j+1
  assert len(args)==count
  t=t[:m.start()]+render(args)+t[j+1:]
a=v.index(original);b=v.index(s)
for n,h in helpers.items():assert b[0][n]==v.canonical(h) and b[2][n]=='/databases/{database}/documents'
assert a[0]=={k:undo(f) for k,f in b[0].items() if k not in helpers}
assert a[2]=={k:p for k,p in b[2].items() if k not in helpers}
assert a[1]==collections.Counter({(p,undo(e)):n for (p,e),n in b[1].items()})
Path(sys.argv[2]).write_text(s);print('Factored exact repeated predicates',dict(counts),'and reconstructed all original grants.')
