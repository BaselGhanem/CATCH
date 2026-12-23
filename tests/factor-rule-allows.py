"""Factor common exact leading conjunctions of grants on the same match/method.
No grant predicate is removed: A&&B, A&&C -> A&&(B||C).
Independent canonical expansion proves that every original grant is recovered.
"""
from pathlib import Path
import sys,re,importlib.util,collections
sp=importlib.util.spec_from_file_location('verify',Path(__file__).with_name('verify-publish-rules.py'));v=importlib.util.module_from_spec(sp);sp.loader.exec_module(v)
s=Path(sys.argv[1]).read_text();m=v.masked(s)
def close(pos):
 d=1
 for j in range(pos,len(m)):
  if m[j]=='{':d+=1
  elif m[j]=='}':
   d-=1
   if d==0:return j
 raise ValueError('unbalanced scope')
def split(expr,op,strict=False):
 mask=v.masked(expr);stack=[];cuts=[];i=0
 while i<len(mask):
  c=mask[i]
  if c in '([{':stack.append(c)
  elif c in ')]}':stack.pop()
  elif not stack:
   if mask.startswith(op,i):cuts.append(i);i+=len(op)-1
   elif strict and (mask.startswith('||',i) or c=='?'):return None
  i+=1
 start=0;parts=[]
 for x in cuts:parts.append(expr[start:x].strip());start=x+len(op)
 parts.append(expr[start:].strip());return parts
def scan(pos,end,path):
 # Keep each concrete lexical match instance separate, even when the full
 # resource path equals a differently nested match elsewhere.
 pos_scope=pos
 while pos<end:
  pos+=re.match(r'\s*',m[pos:]).end()
  if pos>=end:break
  f=re.match(r'function\s+\w+\s*\([^)]*\)\s*\{',m[pos:])
  match=re.match(r'match\s*((?:/(?:[\w.-]+|\{[\w]+(?:=\*\*)?\}))+?)\s*\{(?=\s*(?:function|allow|match|\}))',m[pos:])
  if f:e=close(pos+f.end())
  elif match:
   start=pos+match.end();e=close(start);scan(start,e,path+match[1])
  else:
   a=re.match(r'allow\s+([\w, ]+)\s*:\s*if\s*',m[pos:]);assert a,(pos,m[pos:pos+50])
   e=m.index(';',pos,end);method=v.canonical(a[1]);expr=s[pos+a.end():e];terms=split(expr,'&&',True)
   if terms and len(terms)>1:found[(pos_scope,path,method,v.canonical(terms[0]))].append((pos,e+1,terms))
  pos=e+1
found=collections.defaultdict(list);start=re.search(r'match\s*/databases/\{database\}/documents\s*\{',m).end();scan(start,close(start),'/databases/{database}/documents')
trans=[];groups={}
for (scope_id,path,method,first),rows in found.items():
 if len(rows)<2 or any(x in path for x in ["/approvedReturns/","/returnIntents/","/returnBalances/"]):continue
 # common prefix (leave at least one suffix term per grant)
 k=0
 while k<min(len(row[2]) for row in rows)-1 and len({v.canonical(row[2][k]) for row in rows})==1:k+=1
 if not k:continue
 prefix=rows[0][2][:k];tails=[row[2][k:] for row in rows]
 expr=' && '.join(prefix)+' && ('+' || '.join('('+' && '.join(t)+')' for t in tails)+')'
 grant='allow '+method+': if '+expr+';';key=(path,v.canonical(grant))
 assert key not in groups
 groups[key]=k
 trans.append((rows[0][0],rows[0][1],grant))
 trans.extend((r[0],r[1],'') for r in rows[1:])
for a,b,t in sorted(trans,reverse=True):s=s[:a]+t+s[b:]
a=v.index(Path(sys.argv[1]).read_text());b=v.index(s)
assert a[0]==b[0] and a[2]==b[2]
out=collections.Counter()
for (path,e),count in b[1].items():
 key=(path,e)
 if key not in groups:out[key]+=count;continue
 k=groups[key];assert count==1
 mat=re.fullmatch(r'allow([\w,]+):if(.*);',e);parts=split(mat[2],'&&')
 assert len(parts)==k+1 and parts[-1].startswith('(') and parts[-1].endswith(')')
 for tail in split(parts[-1][1:-1],'||'):
  assert tail.startswith('(') and tail.endswith(')')
  out[(path,'allow'+mat[1]+':if'+'&&'.join(parts[:-1])+'&&'+tail[1:-1]+';')]+=1
assert out==a[1]
Path(sys.argv[2]).write_text(s);print('Factored',len(groups),'exact same-scope grant groups; all original predicates reconstructed.')
