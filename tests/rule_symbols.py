"""Deterministic reversible alpha-renaming of common bound variable identifiers.
Property names, comments, literal strings, and literal path segments are not renamed.
"""
import re
TOKENS=r"""//[^\n]*|/\*[\s\S]*?\*/|'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|[a-zA-Z_][a-zA-Z0-9_]*|\d+|==|!=|>=|<=|&&|\|\||\s+|."""
NAMES="branchId database sale branch receiptId intakeId saleId after previous imei before device eventId price next customer approval serial intent kind grants cost beforeStock source replacement product afterRegister access plan centralCollection prior stockId paid prevCable prevPhone prev payment recordId mode stock afterStock beforeRegister state policy role tally returnId openKind review intake lock balance".split()
CHARS="0123456789abcdefghijklmnopqrstuvwxyz"
ALIASES={name:"Y"+(CHARS[i] if i<36 else CHARS[i//36]+CHARS[i%36]) for i,name in enumerate(NAMES)}
def rewrite(text,mapping,verify_names=False):
    parts=[]; previous=None; tokens=list(re.finditer(TOKENS,text))
    if verify_names:
        assert not (set(mapping.values())&{m.group() for m in tokens}),"Variable alias collision"
        # These names must never be literal path components or function declarations.
        assert not any(re.search(r'(?<!\.)/'+re.escape(x)+r'(?=/|[\s\{\)\]])',text) for x in mapping),"Literal path collision"
        assert not any(re.search(r'\bfunction\s+'+re.escape(x)+r'\s*\(',text) for x in mapping),"Function name collision"
    for m in tokens:
        v=m.group()
        if v.isspace() or v.startswith(("//","/*")):parts.append(v);continue
        parts.append(mapping.get(v,v) if previous!="." else v)
        previous=v
    return ''.join(parts)
