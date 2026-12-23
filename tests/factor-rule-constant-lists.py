"""Share repeated exact lists, including already-proven comma splits.
All values and order remain identical. Restore the exact original list at
each use, independent of the registry of function definitions."""
from pathlib import Path
import re,sys,collections,importlib.util
sp=importlib.util.spec_from_file_location('verify',Path(__file__).with_name('verify-publish-rules.py'));v=importlib.util.module_from_spec(sp);sp.loader.exec_module(v)
original=Path(sys.argv[1]).read_text();s=original;m=v.masked(s)
a=v.index(original);hot=[]
for f in re.finditer(r'function\s+(\w+)\s*\([^)]*\)\s*\{',m):
 n=f[1];fs=a[0][n];scope=a[2][n]
 if not(n.startswith(('spark','opReturn')) or n in ('refId','me') or any(x in fs for x in ['sparkSaleAllowed','opReturn','sparkThreeReceipt','sparkInventoryLink']) or any(x in scope for x in ['/salesReceipts/','/approvedReturns/','/returnIntents/'])):continue
 d=1
 for j in range(f.end(),len(m)):
  d+=(m[j]=='{')-(m[j]=='}')
  if not d:hot.append((f.start(),j+1));break
simple=r"'[A-Za-z0-9_ .-]+'"
pat=r"\[\s*"+simple+r"(?:\s*,\s*"+simple+r"){1,}\s*\]|'[A-Za-z0-9_ .-]+(?:,[A-Za-z0-9_ .-]+){3,}'\s*\.\s*split\s*\(\s*','\s*\)"
groups=collections.defaultdict(list)
for mat in re.finditer(pat,s):
 lo,hi=mat.span()
 if any(x<=lo<y for x,y in hot):continue
 if mat.group()[0]=='[':
  if m[lo]!='[' or m[hi-1]!=']':continue
 elif '.split' not in m[lo:hi].replace(' ',''):continue
 groups[v.canonical(mat.group())].append((lo,hi))
defs={};inv={};changes=[]
for key,rows in sorted(groups.items()):
 # Share repeated moderately sized enum/schema list exact constants.
 if len(rows)<2 or (len(key)+15)*(len(rows)-1)<70:continue
 n='__constantList'+str(len(defs));defs[n]='function '+n+'(){return '+key+';}';inv[n]=key
 for lo,hi in rows:changes.append((lo,hi,n+'()'))
for lo,hi,t in sorted(changes,reverse=True):s=s[:lo]+t+s[hi:]
at=re.search(r'match\s*/databases/\{database\}/documents\s*\{',v.masked(s)).end()
s=s[:at]+'\n'+'\n'.join(defs.values())+'\n'+s[at:]
def undo(f):return re.sub(v.LITERALS+r'|(__constantList\d+)\(\)',lambda m:m.group() if not m[1] else inv[m[1]],f)
b=v.index(s)
assert all(b[0][n]==v.canonical(f) and b[2][n]=='/databases/{database}/documents' for n,f in defs.items())
assert a[0]=={n:undo(f) for n,f in b[0].items() if n not in defs}
assert a[2]=={n:p for n,p in b[2].items() if n not in defs}
assert a[1]==collections.Counter({(p,undo(e)):n for (p,e),n in b[1].items()})
Path(sys.argv[2]).write_text(s);print('Shared',len(changes),'exact repeated lists into',len(defs),'helpers; inverse verified.')
