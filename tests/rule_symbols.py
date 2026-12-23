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

def build_aliases(text):
    """Rename statically declared binders, avoiding literal path segments, property
    selectors, function identifiers, and any live token used as an alias."""
    masked=re.sub(r"//[^\n]*|/\*[\s\S]*?\*/|'(?:\\.|[^'\\])*'|\"(?:\\.|[^\"\\])*\"",lambda m:re.sub(r'[^\n]',' ',m.group()),text)
    names=set(NAMES)
    for m in re.finditer(r'\bfunction\s+\w+\s*\(([^)]*)\)',masked):
        names.update(re.findall(r'\b[A-Za-z_]\w*\b',m[1]))
    names.update(re.findall(r'\blet\s+([A-Za-z_]\w*)\s*=',masked))
    names.update(re.findall(r'\{([A-Za-z_]\w*)(?:=\*\*)?\}',masked))
    fn=set(re.findall(r'\bfunction\s+([A-Za-z_]\w*)\s*\(',masked))
    literals={n for n in names if re.search(r'(?<!\.)/'+re.escape(n)+r'(?=/|[\s\{\)\]])',masked)}
    names-=fn|literals
    names={n for n in names if len(n)>1}
    import collections,string,itertools
    freq=collections.Counter();prev=None
    for m in re.finditer(TOKENS,text):
        x=m.group()
        if x.isspace() or x.startswith(('//','/*')):continue
        if x in names and prev!='.':freq[x]+=1
        prev=x
    taken={m.group() for m in re.finditer(TOKENS,text)}
    # single-letter tokens not present in the source; then short prefixed names.
    available=[x for x in string.ascii_letters if x not in taken]
    available.extend('Y'+a+b for a,b in itertools.product(string.ascii_letters+string.digits,repeat=2) if 'Y'+a+b not in taken)
    available[len([x for x in string.ascii_letters if x not in taken]):]=['Y'+c for c in CHARS if 'Y'+c not in taken]+available[len([x for x in string.ascii_letters if x not in taken]):]
    # prioritize total potential identifier byte savings, and never lengthen a binder.
    out={};i=0
    for n in sorted(names,key=lambda n:(-freq[n]*max(0,len(n)-2),-freq[n],n)):
        if i>=len(available):break
        a=available[i]
        if len(a)>=len(n):continue
        out[n]=a;i+=1
    assert len(set(out.values()))==len(out)
    return out

def function_aliases(text):
    """Assign shortest unused identifier tokens, frequent functions first."""
    import collections,string,itertools
    all_tokens={m.group() for m in re.finditer(TOKENS,text)}
    names=set(re.findall(r'\bfunction\s+([A-Za-z_]\w*)\s*\(',text))
    freq=collections.Counter()
    ts=[m.group() for m in re.finditer(TOKENS,text) if not (m.group().isspace() or m.group().startswith(('//','/*')))]
    for i,x in enumerate(ts[:-1]):
        if x in names and ts[i+1]=='(' and (i==0 or ts[i-1]!='.'):freq[x]+=1
    chars=string.ascii_letters+string.digits
    pool=[a+b for a,b in itertools.product(string.ascii_uppercase,chars) if a+b not in all_tokens]
    return dict(zip(sorted(names,key=lambda n:(-freq[n],n)),pool))
