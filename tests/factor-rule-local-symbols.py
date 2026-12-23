"""Exact lexical alpha-renaming within one function's params/let scope.
Avoid free identifiers, literal path segments, shadowing and ambiguous division.
No runtime helper or call added. Independent inverse compares all original
canonical helper definitions, match scopes and allow conditions.
"""
from pathlib import Path
import sys,re,string,importlib.util,collections
from rule_symbols import rewrite,TOKENS
sp=importlib.util.spec_from_file_location('verify',Path(__file__).with_name('verify-publish-rules.py'));v=importlib.util.module_from_spec(sp);sp.loader.exec_module(v)
original=Path(sys.argv[1]).read_text();s=original
def functions(text):
 m=v.masked(text)
 for f in re.finditer(r'\bfunction\s+(\w+)\s*\(([^)]*)\)\s*\{',m):
  depth=1
  for j in range(f.end(),len(m)):
   if m[j]=='{':depth+=1
   elif m[j]=='}':
    depth-=1
    if depth==0:yield f[1],f.start(),j+1,f[2],f.end();break
  else:raise ValueError('unbalanced function')
changes=[];maps={};total=0
for n,a,b,args,body in functions(s):
 raw=s[a:b];mask=v.masked(raw)
 params=set(re.findall(r'\b[A-Za-z_]\w*\b',args));lets={x[1]:x.start() for x in re.finditer(r'\blet\s+([A-Za-z_]\w*)\s*=',mask)}
 candidates=params|set(lets);candidates={x for x in candidates if len(x)>1}
 # Do not rename a let that may refer to an earlier free binding of same name.
 candidates={x for x in candidates if x not in lets or not re.search(r'(?<![\w.])'+re.escape(x)+r'\b',mask[:lets[x]])}
 # A static path segment or bare divisor could otherwise be minified ambiguously.
 candidates={x for x in candidates if not re.search(r'/\s*'+re.escape(x)+r'\b',mask)}
 # Avoid names used by any token in this body, including free/wildcard vars,
 # property names, builtin/function names and other local lexical bindings.
 tokens={m.group() for m in re.finditer(TOKENS,raw)}
 free=[x for x in string.ascii_letters if x not in tokens]
 freq=collections.Counter();prev=None
 for m in re.finditer(TOKENS,raw):
  x=m.group()
  if x.isspace() or x.startswith(('//','/*')):continue
  if x in candidates and prev!='.':freq[x]+=1
  prev=x
 aliases=dict(zip(sorted(candidates,key=lambda x:(-freq[x]*(len(x)-1),-freq[x],x)),free))
 if not aliases:continue
 modified=rewrite(raw,aliases,verify_names=True)
 assert rewrite(modified,{v:k for k,v in aliases.items()})==raw
 changes.append((a,b,modified));maps[n]=aliases;total+=len(aliases)
for a,b,t in reversed(changes):s=s[:a]+t+s[b:]
a=v.index(original);b=v.index(s);restored={}
for n,x,y,_,_ in functions(s):
 raw=s[x:y];mapping=maps.get(n,{})
 restored[n]=v.canonical(rewrite(raw,{v:k for k,v in mapping.items()}))
assert a[0]==restored and a[2]==b[2] and a[1]==b[1]
Path(sys.argv[2]).write_text(s);print('Alpha-renamed',total,'local binders in',len(maps),'functions; all original scoped predicates exactly restored.')
