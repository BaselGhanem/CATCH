"""Mechanical same-scope binding of repeated data access. Reconstruct and verify every original grant."""
from pathlib import Path
import re,sys
s=Path(sys.argv[1]).read_text()
mask=re.sub(r"//[^\n]*|/\*[\s\S]*?\*/|'(?:\\.|[^'\\])*'|\"(?:\\.|[^\"\\])*\"",lambda m:re.sub(r'[^\n]',' ',m.group()),s)
changes=[]
for i,m in enumerate(re.finditer(r'allow\s+([\w, ]+)\s*:\s*if\s*(.*?);',mask,re.S)):
    methods=set(m.group(1).replace(' ','').split(','))
    if not methods <= {'create','update'}:continue
    expr=s[m.start(2):m.end(2)];exprmask=m.group(2)
    new=list(re.finditer(r'\brequest\s*\.\s*resource\s*\.\s*data\b',exprmask))
    # Existing resource is defined on UPDATE only; never bind it eagerly for CREATE.
    old=[x for x in re.finditer(r'\bresource\s*\.\s*data\b',exprmask) if not any(y.start()<=x.start()<y.end() for y in new)] if methods=={'update'} else []
    use_new=len(new)>=3;use_old=len(old)>=(2 if use_new else 3)
    if not(use_new or use_old):continue
    name=f'__allow{i}'
    assert not re.search(r'\b(?:zp|zo|'+name+r')\b',mask)
    replacements=[(x.start(),x.end(),'zp') for x in new if use_new]+[(x.start(),x.end(),'zo') for x in old if use_old]
    for start,end,arg in sorted(replacements,reverse=True):expr=expr[:start]+arg+expr[end:]
    args=','.join((['zp'] if use_new else [])+(['zo'] if use_old else []))
    call=','.join((['request.resource.data'] if use_new else [])+(['resource.data'] if use_old else []))
    replace=f'function {name}({args}) {{ return {expr}; }}\n        allow {m.group(1)}: if {name}({call});'
    changes.append((m.start(),m.end(),replace))
print('transforms:',len(changes))
for a,b,t in reversed(changes): s=s[:a]+t+s[b:]
Path(sys.argv[2]).write_text(s)
# Audit structural semantic equivalence by independent expansion of the generated
# single-use helper at the actual allow path, verifying every full expression.
import importlib.util,collections
spec=importlib.util.spec_from_file_location("rule_verify",Path(__file__).with_name("verify-publish-rules.py"))
v=importlib.util.module_from_spec(spec);spec.loader.exec_module(v)
a=v.index(Path(sys.argv[1]).read_text());b=v.index(s)
assert a[0]=={k:f for k,f in b[0].items() if k in a[0]},'Original helper changed'
assert a[2]=={k:p for k,p in b[2].items() if k in a[2]},'Original helper scope changed'
wrappers={k:f for k,f in b[0].items() if k not in a[0]}
assert len(wrappers)==len(changes)
seen=collections.Counter();reconstructed=collections.Counter()
for (path,allow),n in b[1].items():
    m=re.fullmatch(r'allow([\w,]+):if(__allow\d+)\((request\.resource\.data,resource\.data|request\.resource\.data|resource\.data)\);',allow)
    if m:
        methods,helper,args=m.groups()
        assert set(methods.split(',')) <= {'create','update'}
        if args=='resource.data' or args.endswith(',resource.data'):assert set(methods.split(','))=={'update'}
        assert b[2][helper]==path and n==1
        aliases={x:('zp' if x=='request.resource.data' else 'zo') for x in args.split(',')}
        reverse={y:x for x,y in aliases.items()}
        raw=wrappers[helper];prefix='function'+helper+'('+','.join(aliases.values())+'){return'
        assert raw.startswith(prefix) and raw.endswith(';}')
        inner=raw[len(prefix):-2]
        inner=re.sub(v.LITERALS+r"|zp|zo",lambda x:reverse.get(x.group(),x.group()),inner)
        allow='allow'+methods+':if'+inner+';'
        seen[helper]+=1
    reconstructed[(path,allow)]+=n
assert set(seen)==set(wrappers) and all(x==1 for x in seen.values())
assert reconstructed==a[1], 'Allow expressions changed after expansion'
print('Verified',len(a[0]),'original helper bodies and',sum(a[1].values()),'original allow expressions and paths; expanded',len(wrappers),'single-use payload helpers.')
