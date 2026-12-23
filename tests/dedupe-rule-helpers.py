"""Deduplicate helpers only with identical normalized scoped bodies.
Redirect exact function calls to an equivalent same-path helper. The audit
compares every original grant and retained body modulo proved equivalences.
"""
from pathlib import Path
import sys,re,importlib.util,collections
from rule_symbols import rewrite
sp=importlib.util.spec_from_file_location('verify',Path(__file__).with_name('verify-publish-rules.py'));v=importlib.util.module_from_spec(sp);sp.loader.exec_module(v)
original=Path(sys.argv[1]).read_text();s=original;mask=v.masked(s);a=v.index(s)
functions={};groups=collections.defaultdict(list)
for f in re.finditer(r'\bfunction\s+(\w+)\s*\(([^)]*)\)\s*\{',mask):
 n=f[1];depth=1
 for j in range(f.end(),len(mask)):
  if mask[j]=='{':depth+=1
  elif mask[j]=='}':
   depth-=1
   if depth==0:break
 raw=s[f.start():j+1];args=re.findall(r'\b[A-Za-z_]\w*\b',f[2]);lets=re.findall(r'\blet\s+(\w+)\s*=',v.masked(raw))
 binders=args+lets;norm={x:'__dupeVar'+str(i) for i,x in enumerate(binders)}
 # Static path segments / method names must not be aliased; compare exact even then.
 if any(re.search(r'/\s*'+re.escape(x)+r'\b',v.masked(raw)) for x in norm):continue
 assert all(x not in raw for x in norm.values())
 normalized=v.canonical(rewrite(re.sub(r'^function\s+'+n+r'\s*\(','function __dupeName(',raw),norm,verify_names=True))
 groups[(a[2][n],normalized)].append(n);functions[n]=(f.start(),j+1)
mapping={}
for (scope,norm),ns in groups.items():
 if len(ns)>1:
  for n in ns[1:]:mapping[n]=ns[0]
for start,end in sorted((functions[n] for n in mapping),reverse=True):s=s[:start]+s[end:]
if mapping:
 pattern=v.LITERALS+r'|(?<![\w.])('+'|'.join(map(re.escape,mapping))+r')(?=\s*\()'
 s=re.sub(pattern,lambda m:m.group() if m[1] is None else mapping[m[1]],s)
def normalized_calls(t):
 if not mapping:return t
 pattern=v.LITERALS+r'|('+'|'.join(sorted(map(re.escape,mapping),key=len,reverse=True))+r')(?=\()'
 return re.sub(pattern,lambda m:m.group() if m[1] is None else mapping[m[1]],t)
b=v.index(s)
assert {n:normalized_calls(f) for n,f in a[0].items() if n not in mapping}==b[0]
assert {n:p for n,p in a[2].items() if n not in mapping}==b[2]
assert collections.Counter({(p,normalized_calls(e)):n for (p,e),n in a[1].items()})==b[1]
for n,rep in mapping.items():assert any(n in ns and rep in ns for ns in groups.values())
Path(sys.argv[2]).write_text(s);print('Deduplicated',len(mapping),'exact equivalent scoped helpers.')
