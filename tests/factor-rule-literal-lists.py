"""Encode exact delimiter-free constant string lists with literal comma split.
Rules string.split uses regex; comma is literal, all values nonempty and contain
no comma or escaping. The result is the same list (order/duplicates preserved).
Independent inverse reconstructs all function and allow expressions.
"""
from pathlib import Path
import sys,re,importlib.util,collections
sp=importlib.util.spec_from_file_location('verify',Path(__file__).with_name('verify-publish-rules.py'));v=importlib.util.module_from_spec(sp);sp.loader.exec_module(v)
original=Path(sys.argv[1]).read_text();s=original;mask=v.masked(s)
# Only ordinary string enum / schema field names; no escapes or regex punctuation.
token=r'[A-Za-z0-9_. -]+'
pattern=r"\[\s*'"+token+r"'(?:\s*,\s*'"+token+r"'){3,}\s*\]"
inv=r"'("+token+r"(?:,"+token+r"){3,})'\s*\.\s*split\s*\(\s*','\s*\)"
assert not re.search(inv,s),'Existing compressed literal split requires explicit review'
changes=[]
for m in re.finditer(pattern,s):
 if mask[m.start()]!='[' or mask[m.end()-1]!=']':continue
 vals=re.findall(r"'("+token+r")'",m.group());assert len(vals)>=4 and all(x and ',' not in x for x in vals)
 changes.append((m.start(),m.end(),"'"+','.join(vals)+"'.split(',')"))
for a,b,t in reversed(changes):s=s[:a]+t+s[b:]
def undo(t):return re.sub(inv,lambda m:'['+','.join("'"+x+"'" for x in m[1].split(','))+']',t)
a=v.index(original);b=v.index(s)
assert a[0]=={k:undo(f) for k,f in b[0].items()}
assert a[2]==b[2]
assert a[1]==collections.Counter({(p,undo(e)):n for (p,e),n in b[1].items()})
Path(sys.argv[2]).write_text(s);print('Compressed',len(changes),'delimiter-free literal lists, exact inverse verified.')
