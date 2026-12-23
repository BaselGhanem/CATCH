import re, sys
from pathlib import Path
from rule_symbols import build_aliases,function_aliases,rewrite
source=Path(sys.argv[1]).read_text();symbol_aliases=build_aliases(source);s=rewrite(source,symbol_aliases,verify_names=True)
# lex only; preserve literal contents
pattern=r"""//[^\n]*|/\*[\s\S]*?\*/|'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|[a-zA-Z_][a-zA-Z0-9_]*|\d+|==|!=|>=|<=|&&|\|\||\s+|."""
t=[m.group() for m in re.finditer(pattern,s) if not (m.group().isspace() or m.group().startswith(('//','/*')))]
# only exact unconditional denies, no positive/conditional allow changed.
out=[]; i=0; removed=0
while i<len(t):
 if t[i]=='allow':
  j=i
  while j<len(t) and t[j]!=';': j+=1
  if t[j-3:j+1]==[':', 'if', 'false',';']:
   removed+=1;i=j+1;continue
 out.append(t[i]);i+=1
t=out
# function names only, recognized declaration and invocation; no replacement within strings or fields.
names={t[i+1] for i,x in enumerate(t[:-2]) if x=='function' and t[i+2]=='('}
def base36(n):
    chars='0123456789abcdefghijklmnopqrstuvwxyz';out=''
    while True:
        n,r=divmod(n,36);out=chars[r]+out
        if n==0:return out
aliases=function_aliases(s);assert set(aliases)==names
assert not set(aliases.values()) & set(t)
for i in range(len(t)-1):
 if t[i] in aliases and t[i+1]=='(' and (i==0 or t[i-1]!='.'):
  t[i]=aliases[t[i]]
# Drop empty match trees, including the catch-all deny, which is implicit.
while True:
 orig=len(t); i=0; out=[]
 while i<len(t):
  if t[i]=='match':
   # match wildcard braces are path tokens, find opening block followed by a closing brace
   j=i+1
   while j<len(t):
    if t[j]=='{' and t[j+1]=='}':
     i=j+2;break
    if t[j]=='{' and t[j+1] in ('function','allow','match','}'):break
    j+=1
   else: raise AssertionError('unterminated match')
   if i==j+2:continue
  out.append(t[i]);i+=1
 t=out
 if len(t)==orig:break
# Keep separation where token adjacency would change lexing.
s=''
for i,x in enumerate(t):
 if i and ((re.match(r'[A-Za-z0-9_]',x) and re.search(r'[A-Za-z0-9_]$',t[i-1])) or (t[i-1]=='/' and x=='/')):s+=' '
 if x=='/' and i+1<len(t) and (t[i+1].isdigit() or (t[i+1]==symbol_aliases.get('line','line'))):s+=' / '
 else:s+=x
 if x==';':s+='\n'
Path(sys.argv[2]).write_text(s+'\n')
print('Removed',removed,'unconditional denies; shortened',len(aliases),'function names; size',len(s))
