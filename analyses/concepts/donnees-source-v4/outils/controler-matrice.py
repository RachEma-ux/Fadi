"""Contrôle de matrice-metier.json contre le registre et natures-109.json (lecture seule)."""
import json,sys,re,collections
m=json.load(open(sys.argv[1])); reg=json.load(open(sys.argv[2])); nat=json.load(open(sys.argv[3]))
codes=set()
def walk(o):
    if isinstance(o,dict):
        for v in o.values():
            if isinstance(v,str) and re.fullmatch(r'[A-G]\d\d\.\d\d',v): codes.add(v)
            walk(v)
    elif isinstance(o,list):
        for v in o: walk(v)
walk(reg['taxonomie'])
mc=[r['code'] for r in m['rattachements']]; ids={d['id'] for d in m['domaines']}
assert len(mc)==len(set(mc))==267 and set(mc)==codes
assert all(r['domaines_metier'] and set(r['domaines_metier'])<=ids for r in m['rattachements'])
assert sum(len(r['domaines_metier']) for r in m['rattachements'])==333
assert sum(1 for r in m['rattachements'] if len(r['domaines_metier'])>1)==63
assert {r['source_id'] for r in nat['references']}=={s['id'] for s in reg['sources']}
src=set(c for s in reg['sources'] for c in s['taxonomie']); assert src<=set(mc)
print("OK : 267 sous-familles, 333 rattachements, 63 transversales, 109 références couvertes",dict(collections.Counter(r['regle'] for r in m['rattachements'])))
