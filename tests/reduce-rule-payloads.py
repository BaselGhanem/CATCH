from pathlib import Path
import re,sys
s=Path(sys.argv[1]).read_text()
mask=re.sub(r"//[^\n]*|/\*[\s\S]*?\*/|'(?:\\.|[^'\\])*'|\"(?:\\.|[^\"\\])*\"",lambda m:re.sub(r'[^\n]',' ',m.group()),s)
changes=[]
for i,m in enumerate(re.finditer(r'allow\s+([\w, ]+)\s*:\s*if\s*(.*?);',mask,re.S)):
    methods=set(m.group(1).replace(' ','').split(','))
    if not methods <= {'create','update'}:continue
    expr=s[m.start(2):m.end(2)]
    exprmask=m.group(2)
    refs=list(re.finditer(r'\brequest\s*\.\s*resource\s*\.\s*data\b',exprmask))
    if len(refs)<3:continue
    arg='zzp';name=f'__allow{i}'
    assert not re.search(r'\b'+arg+r'\b|\b'+name+r'\b',mask)
    for x in reversed(refs):expr=expr[:x.start()]+arg+expr[x.end():]
    replace=f'function {name}({arg}) {{ return {expr}; }}\n        allow {m.group(1)}: if {name}(request.resource.data);'
    changes.append((m.start(),m.end(),replace))
print('transforms:',len(changes))
for a,b,t in reversed(changes): s=s[:a]+t+s[b:]
Path(sys.argv[2]).write_text(s)
# Audit structural semantic equivalence independently: expand the generated single-use
# helper at its actual allow path back to the exact original expression.
import importlib.util, collections
spec=importlib.util.spec_from_file_location("rule_verify",Path(__file__).with_name("verify-publish-rules.py"))
v=importlib.util.module_from_spec(spec);spec.loader.exec_module(v)
a=v.index(Path(sys.argv[1]).read_text());b=v.index(s)
assert a[0]=={k:f for k,f in b[0].items() if k in a[0]},'Original helper changed'
assert a[2]=={k:p for k,p in b[2].items() if k in a[2]},'Original helper scope changed'
wrappers={k:f for k,f in b[0].items() if k not in a[0]}
assert len(wrappers)==len(changes)
seen=collections.Counter();reconstructed=collections.Counter()
for (path,allow),n in b[1].items():
    m=re.fullmatch(r'allow([\w,]+):if(__allow\d+)\(request\.resource\.data\);',allow)
    if m:
        methods,helper=m.groups()
        assert set(methods.split(',')) <= {'create','update'}
        assert b[2][helper]==path and n==1
        raw=wrappers[helper]
        prefix='function'+helper+'(zzp){return'
        assert raw.startswith(prefix) and raw.endswith(';}')
        # The variable is new and cannot be present in literal contents as a generated reference.
        inner=raw[len(prefix):-2]
        inner=re.sub(v.LITERALS+r"|zzp",lambda x:x.group() if x.group().startswith(("'",'"')) else 'request.resource.data',inner)
        allow='allow'+methods+':if'+inner+';'
        seen[helper]+=1
    reconstructed[(path,allow)]+=n
assert set(seen)==set(wrappers) and all(x==1 for x in seen.values())
assert reconstructed==a[1], 'Allow expressions changed after expansion'
print('Verified',len(a[0]),'original helper bodies and',sum(a[1].values()),'original allow expressions and paths; expanded',len(wrappers),'single-use payload helpers.')
