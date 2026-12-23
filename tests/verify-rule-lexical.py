"""Audit lexical helper visibility, not just equivalent absolute match paths.

Firestore scopes helpers to the concrete match block (and its descendants).
Distinct overlapping matches can have the same full resource path but do not
share sibling-local helper names. This check requires each invocation of a
declared helper to resolve through the caller's actual lexical ancestry.
"""
from pathlib import Path
import importlib.util,re,sys
sp=importlib.util.spec_from_file_location('verify',Path(__file__).with_name('verify-publish-rules.py'));v=importlib.util.module_from_spec(sp);sp.loader.exec_module(v)
s=Path(sys.argv[1]).read_text();m=v.masked(s)
helpers={};callers=[]
def close(i):
 depth=1
 for j in range(i,len(m)):
  depth+=(m[j]=='{')-(m[j]=='}')
  if depth==0:return j
 raise ValueError('unbalanced scope')
def walk(pos,end,ancestry,path):
 # The concrete offset, rather than path string, is the identity of a scope.
 while pos<end:
  pos+=re.match(r'\s*',m[pos:]).end()
  if pos>=end:break
  f=re.match(r'function\s+(\w+)\s*\([^)]*\)\s*\{',m[pos:])
  match=re.match(r'match\s*((?:/(?:[\w.-]+|\{[\w]+(?:=\*\*)?\}))+?)\s*\{(?=\s*(?:function|allow|match|\}))',m[pos:])
  if f:
   name=f[1];start=pos+f.end();e=close(start)
   assert name not in helpers,('duplicate helper',name)
   helpers[name]=(ancestry[-1],path)
   callers.append((ancestry,path,name,start,e))
  elif match:
   start=pos+match.end();e=close(start);walk(start,e,ancestry+(start,),path+match[1])
  elif re.match(r'allow\s+',m[pos:]):
   e=m.index(';',pos,end);callers.append((ancestry,path,'allow',pos,e))
  else:raise ValueError('unexpected rule token '+m[pos:pos+70])
  pos=e+1
start=re.search(r'match\s*/databases/\{[A-Za-z_]\w*\}/documents\s*\{',m).end()
walk(start,close(start),(start,),'/databases/{database}/documents')
errors=[]
for ancestry,path,caller,start,end in callers:
 for c in re.finditer(r'(?<![\w.])([A-Za-z_]\w*)\s*\(',m[start:end]):
  name=c[1]
  if name not in helpers:continue
  block,defined=helpers[name]
  if block not in ancestry:
   errors.append((s.count('\n',0,start+c.start())+1,caller,path,name,defined))
if errors:
 for row in errors:print('Invalid lexical helper visibility:',*row,file=sys.stderr)
 raise SystemExit(1)
print('Lexical visibility verified for',len(helpers),'helpers and',len(callers),'function/grant bodies.')
