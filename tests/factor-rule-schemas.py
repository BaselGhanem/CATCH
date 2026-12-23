"""Exact schema-operation wrappers and frequent constant masks.
Arguments are the original receiver(s) followed by a pure literal mask.
The generated conditions are expanded independently into the original syntax.
"""
from pathlib import Path
import sys,re,importlib.util,collections
sp=importlib.util.spec_from_file_location('verify',Path(__file__).with_name('verify-publish-rules.py'));v=importlib.util.module_from_spec(sp);sp.loader.exec_module(v)
original=Path(sys.argv[1]).read_text();s=original
expr=r'[A-Za-z_]\w*(?:\s*\.\s*[A-Za-z_]\w*)*'
array=r"\[(?:\s*'(?:\\.|[^'\\])*'\s*,?\s*)+\]"
# Strings are preserved only in literal mask; validate all other matches against masked source.
operations=[
 ('Only',r'(?<![\w.])('+expr+r')\s*\.\s*keys\s*\(\s*\)\s*\.\s*hasOnly\s*\(\s*('+array+r')\s*\)'),
 ('All',r'(?<![\w.])('+expr+r')\s*\.\s*keys\s*\(\s*\)\s*\.\s*hasAll\s*\(\s*('+array+r')\s*\)'),
 ('ChangedOnly',r'(?<![\w.])('+expr+r')\s*\.\s*diff\s*\(\s*('+expr+r')\s*\)\s*\.\s*affectedKeys\s*\(\s*\)\s*\.\s*hasOnly\s*\(\s*('+array+r')\s*\)'),
 ('ChangedAny',r'(?<![\w.])('+expr+r')\s*\.\s*diff\s*\(\s*('+expr+r')\s*\)\s*\.\s*affectedKeys\s*\(\s*\)\s*\.\s*hasAny\s*\(\s*('+array+r')\s*\)'),
]
def valid_match(m,op,mask):
 return bool(re.match(expr,mask[m.start():m.end()])) and all(v.canonical(mask[m.start(i):m.end(i)])==v.canonical(m[i]) for i in range(1,len(m.groups())))
def pred(op,args,mask):
 if op in ['Only','All']:return args[0]+'.keys().has'+op+'('+mask+')'
 return args[0]+'.diff('+args[1]+').affectedKeys().has'+op[7:]+'('+mask+')'
allmatches=[];freq=collections.Counter();mask=v.masked(s)
for op,pattern in operations:
 for m in re.finditer(pattern,s):
  if valid_match(m,op,mask):
   a=tuple(v.canonical(x) for x in m.groups()[:-1]);literal=v.canonical(m.groups()[-1])
   allmatches.append((m.start(),m.end(),op,a,literal));freq[(op,literal)]+=1
names={};helpers={};inverse={};changes=[]
for a,b,op,args,literal in allmatches:
 key=(op,literal)
 if freq[key]>=2 and literal.count(',')>=3:
  if key not in names:
   n='__ruleSchema'+str(len(names));names[key]=n;params=['x','y'][:len(args)]
   helpers[n]='function '+n+'('+','.join(params)+'){return '+pred(op,params,literal)+';}';inverse[n]=(op,len(args),literal)
  n=names[key];call=n+'('+','.join(args)+')'
 else:
  n='__ruleSchema'+op;params=['x','y'][:len(args)]
  helpers[n]='function '+n+'('+','.join(params+['keys'])+'){return '+pred(op,params,'keys')+';}';inverse[n]=(op,len(args),None)
  call=n+'('+','.join((*args,literal))+')'
 changes.append((a,b,call))
for n in helpers:assert not re.search(r'\b'+n+r'\b',mask)
for a,b,t in sorted(changes,reverse=True):s=s[:a]+t+s[b:]
root=re.search(r'match\s*/databases/\{database\}/documents\s*\{',v.masked(s)).end()
s=s[:root]+'\n'+'\n'.join(helpers.values())+'\n'+s[root:]
# Inverse split by balanced delimiters, including the original literal argument.
def undo(t):
 while True:
  mask=v.masked(t);m=list(re.finditer(r'(__ruleSchema\w+)\(',mask))
  if not m:return t
  m=m[-1];n=m[1];op,count,literal=inverse[n];depth=1;args=[];start=m.end()
  for j in range(start,len(mask)):
   c=mask[j]
   if c in '([{':depth+=1
   elif c in ')]}':
    depth-=1
    if depth==0:args.append(t[start:j]);break
   elif c==',' and depth==1:args.append(t[start:j]);start=j+1
  assert len(args)==count+(literal is None)
  raw=literal if literal is not None else args[-1];t=t[:m.start()]+pred(op,args[:count],raw)+t[j+1:]
a=v.index(original);b=v.index(s)
for n,h in helpers.items():assert b[0][n]==v.canonical(h) and b[2][n]=='/databases/{database}/documents'
assert a[0]=={k:undo(f) for k,f in b[0].items() if k not in helpers}
assert a[2]=={k:p for k,p in b[2].items() if k not in helpers}
assert a[1]==collections.Counter({(p,undo(e)):n for (p,e),n in b[1].items()})
Path(sys.argv[2]).write_text(s);print('Factored',len(changes),'schema checks,',len(helpers),'helpers; reconstructed exact original grants and bodies.')
