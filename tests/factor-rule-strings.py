"""Share only repeated exact simple string literals when length warrants it.
New pure zero-argument functions return the identical original literal.
Structural inverse verifies every original helper and allow.
"""
from pathlib import Path
import sys,re,importlib.util,collections
sp=importlib.util.spec_from_file_location('verify',Path(__file__).with_name('verify-publish-rules.py'));v=importlib.util.module_from_spec(sp);sp.loader.exec_module(v)
original=Path(sys.argv[1]).read_text();s=original
# Tokenize full literal/comment grammar rather than matching inside comments/literals.
matches=[m for m in re.finditer(v.LITERALS,s) if re.fullmatch(r"'[A-Za-z0-9_.-]{9,}'",m.group())]
freq=collections.Counter(m.group() for m in matches)
# Conservative estimate of savings from one shared string: helper overhead and calls.
selected={lit for lit,n in freq.items() if (len(lit)-6)*(n-1)>45 and n>=4}
names={lit:'__ruleString'+str(i) for i,lit in enumerate(sorted(selected))}
for n in names.values():assert not re.search(r'\b'+n+r'\b',v.masked(original))
for m in reversed(matches):
 if m.group() in names:s=s[:m.start()]+names[m.group()]+'()'+s[m.end():]
helpers={n:'function '+n+'(){return '+lit+';}' for lit,n in names.items()}
root=re.search(r'match\s*/databases/\{database\}/documents\s*\{',v.masked(s)).end()
s=s[:root]+'\n'+'\n'.join(helpers.values())+'\n'+s[root:]
inv={n:lit for lit,n in names.items()}
def undo(t):return re.sub(v.LITERALS+r'|(__ruleString\d+)\(\)',lambda m:m.group() if m[1] is None else inv[m[1]],t)
a=v.index(original);b=v.index(s)
for n,h in helpers.items():assert b[0][n]==v.canonical(h) and b[2][n]=='/databases/{database}/documents'
assert a[0]=={k:undo(f) for k,f in b[0].items() if k not in helpers}
assert a[2]=={k:p for k,p in b[2].items() if k not in helpers}
assert a[1]==collections.Counter({(p,undo(e)):n for (p,e),n in b[1].items()})
Path(sys.argv[2]).write_text(s);print('Shared',len(names),'exact simple repeated strings; structural inverse verified.')
