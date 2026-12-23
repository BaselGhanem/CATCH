"""Merge repeated ordered root-helper conjuncts with bare-variable/literal arguments.
No field access is hoisted; all parameter inputs were already bound, and the
original calls and their short-circuit order stay intact. Reconstruct every
original expression and match path independently.
"""
from pathlib import Path
import collections,importlib.util,re,sys
sp=importlib.util.spec_from_file_location('verify',Path(__file__).with_name('verify-publish-rules.py'))
v=importlib.util.module_from_spec(sp);sp.loader.exec_module(v)
original=Path(sys.argv[1]).read_text(); m=v.masked(original)
a=v.index(original)
root='/databases/{database}/documents'
roots={n for n,p in a[2].items() if p==root}
arg=r"(?:[A-Za-z_]\w*(?:\s*\.\s*[A-Za-z_]\w*)*|'(?:[^'\\]|\\.)*'|\d+)"
call=r"([A-Za-z_]\w*)\(\s*("+arg+r"(?:\s*,\s*"+arg+r")*)?\s*\)"
callrx=re.compile(call)
chains=re.compile(r'(?<![\w.!])'+call+r'(?:\s*&&\s*'+call+r'){1,}')
# Preserve headroom-sensitive legacy sales; helpers referenced there are excluded
# without altering their callers or semantics.
hot=[]
for f in re.finditer(r'function\s+(?:spark\w+|refId|me|opReturn\w*)\s*\([^)]*\)\s*\{',m):
 depth=1
 for j in range(f.end(),len(m)):
  depth+=(m[j]=='{')-(m[j]=='}')
  if depth==0:hot.append((f.start(),j+1));break
for f in re.finditer(r'match\s+(?:/\{\w+\})?/salesReceipts/\{\w+\}\s*\{',m):
 depth=1
 for j in range(f.end(),len(m)):
  depth+=(m[j]=='{')-(m[j]=='}')
  if depth==0:hot.append((f.start(),j+1));break
groups=collections.defaultdict(list)
for chain in chains.finditer(original):
 start,end=chain.span()
 if not m[start:start+len(chain[1])].startswith(chain[1]):continue
 if any(lo<=start<hi for lo,hi in hot):continue
 # Match immediately after a logical conjunction, if/return or group;
 # otherwise preserve constructs such as unary ! and comparison operands.
 prev=m[:start].rstrip()
 nxt=m[end:].lstrip()
 if not (prev.endswith(('&&','||','(', 'return','if',':','?')) and nxt.startswith(('&&','||',')',';',':','?'))):continue
 calls=list(callrx.finditer(chain.group()))
 for k in range(len(calls)-1):
  for length in range(2,min(4,len(calls)-k)+1):
   cs=calls[k:k+length]
   if any(c[1] not in roots or not m[start+c.start():start+c.start()+len(c[1])].startswith(c[1]) for c in cs):continue
   varnames=[];template=[];unsafe=False
   for index,c in enumerate(cs):
    args=[] if not c[2] else [v.canonical(x.group()) for x in re.finditer(arg,c[2])]
    out=[]
    for x in args:
     if re.fullmatch(r'[A-Za-z_]\w*(?:\.[A-Za-z_]\w*)*',x) and x not in ('true','false','null'):
      if x not in varnames:
       if index>0 and '.' in x:unsafe=True
       varnames.append(x)
      out.append('@'+str(varnames.index(x)))
     else:out.append(x)
    template.append(c[1]+'('+','.join(out)+')')
   if unsafe or len(varnames)>5:continue
   key='&&'.join(template)
   lo=start+cs[0].start();hi=start+cs[-1].end()
   groups[key].append((lo,hi,varnames))
# Proxy benefit uses expression sizes and overhead; compiled AST is measured
# independently and all original predicates are validated.
def benefit(rows):return sum((b-a)-10-4*len(xs) for a,b,xs in rows)-len(rows[0][2])*4-(rows[0][1]-rows[0][0])-35
used=[];changes=[];defs={};templates={}
for key,rows in sorted(groups.items(),key=lambda p:benefit(p[1]),reverse=True):
 rows2=[]
 for lo,hi,xs in rows:
  if any(lo<end and hi>start for start,end in used+[(a,b) for a,b,_ in rows2]):continue
  rows2.append((lo,hi,xs))
 if len(rows2)<2 or benefit(rows2)<-15:continue
 n='__compound'+str(len(defs)); params=['x'+str(i) for i in range(len(rows2[0][2]))]
 def render(xs):return re.sub(r'@(\d+)',lambda m:xs[int(m[1])],key)
 defs[n]='function '+n+'('+','.join(params)+'){return '+render(params)+';}'
 templates[n]=key
 for lo,hi,xs in rows2:changes.append((lo,hi,n+'('+','.join(xs)+')'));used.append((lo,hi))
s=original
for lo,hi,t in sorted(changes,reverse=True):s=s[:lo]+t+s[hi:]
at=re.search(r'match\s*/databases/\{database\}/documents\s*\{',v.masked(s)).end()
s=s[:at]+'\n'+'\n'.join(defs.values())+'\n'+s[at:]
def undo(f):
 return re.sub(v.LITERALS+r'|(__compound\d+)\(([^()]*)\)',lambda m:m.group() if not m[1] else re.sub(r'@(\d+)',lambda j:m[2].split(',')[int(j[1])],templates[m[1]]),f)
b=v.index(s)
assert all(b[0][n]==v.canonical(f) and b[2][n]==root for n,f in defs.items())
assert a[0]=={n:undo(f) for n,f in b[0].items() if n not in defs}
assert a[2]=={n:p for n,p in b[2].items() if n not in defs}
assert a[1]==collections.Counter({(p,undo(e)):n for (p,e),n in b[1].items()})
Path(sys.argv[2]).write_text(s)
print('Factored',len(changes),'ordered root call groups into',len(defs),'helpers; exact inverse verified.')
