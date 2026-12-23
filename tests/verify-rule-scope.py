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
            match = re.match(r'match\s+(\S+)\s*\{', m[pos:])
            if f:
                e = close(pos + f.end())
                name = f.group(1)
                if name in functions:
                    raise ValueError('Duplicate helper: ' + name)
                functions[name] = canonical(s[pos:e + 1])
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
    start = re.search(r'match\s+/databases/\{database\}/documents\s*\{', m).end()
    walk(start, close(start), '/databases/{database}/documents')
    return functions, allows

if len(sys.argv) != 3:
    raise SystemExit(__doc__)
a, b = (index(Path(p).read_text()) for p in sys.argv[1:])
assert a[0] == b[0], 'Function definitions differ'
assert a[1] == b[1], 'Absolute match paths or allow expressions differ'
print('Identical helper definitions:', len(a[0]), '| Identical absolute-path allow expressions:', sum(a[1].values()))
