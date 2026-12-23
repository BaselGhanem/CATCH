"""Factor repeated exact accessor expressions without changing their evaluation position.
A new pure helper returns the same expression; compiler output is independently
inverted and compared with all original scoped function and allow bodies.
"""
from pathlib import Path
import sys,re,importlib.util,collections
sp=importlib.util.spec_from_file_location('verify',Path(__file__).with_name('verify-publish-rules.py'));v=importlib.util.module_from_spec(sp);sp.loader.exec_module(v)
original=Path(sys.argv[1]).read_text();s=original
accessors={
 '__ruleUid':('','request.auth.uid'),
 '__ruleTime':('','request.time'),
 '__ruleRequestData':('','request.resource.data'),
 '__ruleResourceData':('','resource.data'),
 '__ruleRead':('p','get(p).data'),
 '__ruleAfter':('p','getAfter(p).data'),
 '__ruleBranchRead':('b,c,i','get(__branchDocPath(b,c,i)).data'),
 '__ruleBranchAfter':('b,c,i','getAfter(__branchDocPath(b,c,i)).data'),
}
for n in accessors:assert not re.search(r'\b'+n+r'\b',v.masked(original)),n
# Preserve the exact hot return evaluation paths on large rule sets. Additional
# call frames can exhaust Firestore's 1000 expression budget even when equivalent.
# This selection is conservative and never changes an allowed expression.
indexed=v.index(original);source_mask=v.masked(s);keep=[]
for f in re.finditer(r'function\s+(\w+)\s*\([^)]*\)\s*\{',source_mask):
 n=f[1];canonical=indexed[0][n];scope=indexed[2][n]
 if not (n.startswith('opReturn') or 'opReturn' in canonical or any(x in scope for x in ['/approvedReturns/','/returnBalances/','/returnIntents/'])):continue
 depth=1
 for j in range(f.end(),len(source_mask)):
  if source_mask[j]=='{':depth+=1
  elif source_mask[j]=='}':
   depth-=1
   if depth==0:keep.append((f.start(),j+1));break
for a in re.finditer(r'allow\s+[\w, ]+\s*:\s*if\s*[^;]+;',source_mask,re.S):
 if 'opReturn' in a.group():keep.append((a.start(),a.end()))
protected={}
for i,(a,b) in enumerate(sorted(keep,reverse=True)):
 marker='/*__ruleCompressionKeep'+str(i)+'__*/';assert marker not in original
 protected[marker]=s[a:b];s=s[:a]+marker+s[b:]
counts=collections.Counter()
def paren_end(m,start):
 depth=1
 for j in range(start+1,len(m)):
  if m[j]=='(':depth+=1
  elif m[j]==')':
   depth-=1
   if depth==0:return j
 raise ValueError('unbalanced parentheses')
# A path arg is evaluated exactly at the original get()/getAfter() call.
# Fold only a direct .data selector, never an exists/read operation or arbitrary property.
while True:
 mask=v.masked(s);changes=[]
 for m in re.finditer(r'(?<![\w.])get(After)?\s*\(',mask):
  start=m.end()-1;end=paren_end(mask,start)
  suffix=re.match(r'\s*\.\s*data\b',mask[end+1:])
  if not suffix:continue
  arg=s[start+1:end];canonical=v.canonical(arg)
  n='__ruleAfter' if m[1] else '__ruleRead'
  if canonical.startswith('__branchDocPath(') and paren_end(v.masked(canonical),len('__branchDocPath'))==len(canonical)-1:
   n='__ruleBranchAfter' if m[1] else '__ruleBranchRead';arg=canonical[len('__branchDocPath('):-1]
  changes.append((m.start(),end+1+suffix.end(),n+'('+arg+')',n))
 if not changes:break
 # Only inner non-overlapping operations; loop to transformation fixed-point.
 accepted=[];right=len(s)+1
 for a,b,t,n in reversed(changes):
  if b<=right:accepted.append((a,b,t,n));right=a
 for a,b,t,n in accepted:s=s[:a]+t+s[b:];counts[n]+=1
# Replace exact selector chains, excluding strings/comments and larger identifiers.
for n in ['__ruleUid','__ruleTime','__ruleRequestData','__ruleResourceData']:
 expr=accessors[n][1];pattern=r'(?<![\w.])'+r'\s*\.\s*'.join(map(re.escape,expr.split('.')))+r'\b'
 parts=list(re.finditer(pattern,v.masked(s)))
 for m in reversed(parts):s=s[:m.start()]+n+'()'+s[m.end():]
 counts[n]+=len(parts)
helpers={n:'function '+n+'('+p+'){return '+expr+';}' for n,(p,expr) in accessors.items() if counts[n]}
root=re.search(r'match\s*/databases/\{database\}/documents\s*\{',v.masked(s)).end()
s=s[:root]+'\n'+'\n'.join(helpers.values())+'\n'+s[root:]
for marker,body in protected.items():
 assert s.count(marker)==1;s=s.replace(marker,body)
def undo(t):
 while True:
  mask=v.masked(t);hits=list(re.finditer(r'(__rule(?:Uid|Time|RequestData|ResourceData|Read|After|BranchRead|BranchAfter))\(',mask))
  if not hits:return t
  # Innermost call (last start) first.
  m=hits[-1];n=m[1];end=paren_end(mask,m.end()-1);arg=t[m.end():end]
  if n in ('__ruleUid','__ruleTime','__ruleRequestData','__ruleResourceData'):
   assert not arg;expr=accessors[n][1]
  elif n in ('__ruleRead','__ruleAfter'):
   expr=('getAfter' if n=='__ruleAfter' else 'get')+'('+arg+').data'
  else:
   expr=('getAfter' if n=='__ruleBranchAfter' else 'get')+'(__branchDocPath('+arg+')).data'
  t=t[:m.start()]+expr+t[end+1:]
a=v.index(original);b=v.index(s)
assert set(b[0])-set(a[0])==set(helpers)
for n,f in helpers.items():assert b[0][n]==v.canonical(f) and b[2][n]=='/databases/{database}/documents'
assert a[0]=={k:undo(f) for k,f in b[0].items() if k not in helpers}
assert a[2]=={k:p for k,p in b[2].items() if k not in helpers}
assert a[1]==collections.Counter({(p,undo(e)):n for (p,e),n in b[1].items()})
Path(sys.argv[2]).write_text(s)
print('Factored exact accessors',dict(counts),'and structurally reconstructed every original helper and grant.')
