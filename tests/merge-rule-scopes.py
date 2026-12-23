"""Consolidate identical sibling match paths without modifying grants or helpers."""
import collections,importlib.util,re,sys
from pathlib import Path
sp=importlib.util.spec_from_file_location('verify',Path(__file__).with_name('verify-publish-rules.py'));v=importlib.util.module_from_spec(sp);sp.loader.exec_module(v)
s=Path(sys.argv[1]).read_text(); m=v.masked(s); merges=0

def close(i):
 depth=1
 for j in range(i,len(m)):
  if m[j]=='{':depth+=1
  elif m[j]=='}':depth-=1
  if not depth:return j
 raise ValueError('unbalanced block')

def parse(start,end):
 nodes=[];pos=start
 while pos<end:
  pos+=re.match(r'\s*',m[pos:]).end()
  if pos>=end:break
  f=re.match(r'function\s+\w+\s*\([^)]*\)\s*\{',m[pos:]); t=re.match(r'match\s*((?:/(?:[\w.-]+|\{[\w]+(?:=\*\*)?\}))+?)\s*\{(?=\s*(?:function|allow|match|\}))',m[pos:])
  if f:
   e=close(pos+f.end());nodes.append(('raw',s[pos:e+1]))
  elif t:
   p=pos+t.end();e=close(p);nodes.append(('match',t.group(1),parse(p,e)))
  elif re.match(r'allow\s+',m[pos:]):
   e=m.index(';',pos,end);nodes.append(('raw',s[pos:e+1]))
  else:raise ValueError(m[pos:pos+100])
  pos=e+1
 return nodes

def merge(nodes):
 global merges
 slots={};out=[]
 for n in nodes:
  if n[0]!='match':out.append(n);continue
  _,path,children=n
  if path in slots:slots[path].extend(children);merges+=1
  else:
   slots[path]=list(children);out.append(('match',path,slots[path]))
 return [('match',n[1],merge(n[2])) if n[0]=='match' else n for n in out]

def render(nodes):
 return '\n'.join(n[1] if n[0]=='raw' else 'match '+n[1]+' {\n'+render(n[2])+'\n}' for n in nodes)

start=re.search(r'match\s*/databases/\{database\}/documents\s*\{',m).end(); end=close(start)
merged=s[:start]+'\n'+render(merge(parse(start,end)))+'\n'+s[end:]
assert v.index(s)==v.index(merged),'Scope merge changed rule semantics'
Path(sys.argv[2]).write_text(merged)
print('Consolidated',merges,'identical sibling match blocks; exact grants and scopes verified.')
