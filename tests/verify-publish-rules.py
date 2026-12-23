"""Compare scope-only Firestore refactors: python tests/verify-rule-scope.py before.rules after.rules.
Compares all function definitions and each absolute match path + allow expression.
This is a structural equivalence audit, not a replacement for emulator tests.
"""
import collections
import re
import sys
from pathlib import Path

LITERALS = r"//[^\n]*|/\*[\s\S]*?\*/|'(?:\\.|[^'\\])*'|\"(?:\\.|[^\"\\])*\""

def masked(s):
    return re.sub(LITERALS, lambda m: re.sub(r'[^\n]', ' ', m.group()), s)

def canonical(s):
    return re.sub(LITERALS + r'|\s+', lambda m: m.group() if m.group().startswith(("'", '"')) else '', s)

def index(s):
    m = masked(s)
    functions = {}
    scopes = {}
    allows = collections.Counter()
    def close(i):
        depth = 1
        for j in range(i, len(m)):
            if m[j] == '{':
                depth += 1
            elif m[j] == '}':
                depth -= 1
                if depth == 0:
                    return j
        raise ValueError('Unbalanced block')
    def walk(pos, end, path):
        while pos < end:
            pos += re.match(r'\s*', m[pos:]).end()
            if pos >= end:
                break
            f = re.match(r'function\s+(\w+)\s*\([^)]*\)\s*\{', m[pos:])
            match = re.match(r'match\s*((?:/(?:[\w.-]+|\{[\w]+(?:=\*\*)?\}))+?)\s*\{(?=\s*(?:function|allow|match|\}))', m[pos:])
            if f:
                e = close(pos + f.end())
                name = f.group(1)
                if name in functions:
                    raise ValueError('Duplicate helper: ' + name)
                functions[name] = canonical(s[pos:e + 1])
                scopes[name] = path
            elif match:
                child_start = pos + match.end()
                e = close(child_start)
                walk(child_start, e, path + match.group(1))
            elif re.match(r'allow\s+', m[pos:]):
                e = m.index(';', pos, end)
                allows[(path, canonical(s[pos:e + 1]))] += 1
            else:
                raise ValueError('Unexpected rule token ' + m[pos:pos + 70])
            pos = e + 1
    start = re.search(r'match\s*/databases/\{database\}/documents\s*\{', m).end()
    walk(start, close(start), '/databases/{database}/documents')
    return functions, allows, scopes


def base36(n):
    chars='0123456789abcdefghijklmnopqrstuvwxyz';out=''
    while True:
        n,r=divmod(n,36);out=chars[r]+out
        if n==0:return out

if __name__ == "__main__":
    from rule_symbols import build_aliases,function_aliases,rewrite
    source=Path(sys.argv[1]).read_text();a=index(source); b=index(rewrite(Path(sys.argv[2]).read_text(),{v:k for k,v in build_aliases(source).items()}))
    aliases={v:k for k,v in function_aliases(rewrite(source,build_aliases(source))).items()}
    # Replace identifiers in calls/declarations only (not literals or object member methods).
    def undo(s):
        pattern=LITERALS+r"|("+"|".join(sorted(map(re.escape,aliases),key=len,reverse=True))+r")(?=\()"
        return re.sub(pattern,lambda m:aliases[m[1]] if m[1] in aliases else m.group(),s)
    assert a[0]=={aliases[k]:undo(v) for k,v in b[0].items()}
    assert a[2]=={aliases[k]:path for k,path in b[2].items()}
    grants=collections.Counter({(p,e):n for (p,e),n in a[1].items() if not re.fullmatch(r'allow[\w,]+:iffalse;',e)})
    assert grants==collections.Counter({(p,undo(e)):n for (p,e),n in b[1].items()})
    print('All',len(a[0]),'helper bodies and',sum(grants.values()),'potentially granting conditions preserved, removed only',sum(a[1].values())-sum(grants.values()),'explicit false unconditional denies.')
