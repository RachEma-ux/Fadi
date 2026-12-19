"""Confronte natures-109.json au prototype V4.1 (Fadi-GeoData-Source-V4.1.html, bloc <script id="data">).

Usage : python3 -I confirmer-v41.py <prototype-V4.1.html> <natures-109.json>
Échelle du prototype : N1..N6 -> N02..N07 (oldToNew du prototype). La première nature est la nature principale ;
les suivantes (N07 « dérivée », cumulable) sont gardées comme natures supplémentaires proposées, à valider.
Les lignes « reconstitué » concordantes prennent l'origine « prototype V4.1 » ; deux références sont fixées
nommément par le concept V4.2 §4.3 (exemples et comptes validés), qui prévaut sur le prototype.
"""
import json, re, sys, collections
proto, chemin = sys.argv[1], sys.argv[2]
t = open(proto, encoding='utf-8').read()
D = json.loads(re.search(r'<script[^>]*id="data"[^>]*>(.*?)</script>', t, re.S).group(1))
ech = {'N1': 'N02', 'N2': 'N03', 'N3': 'N04', 'N4': 'N05', 'N5': 'N06', 'N6': 'N07'}
v41 = {s['id']: [ech[n] for n in (s.get('natures') or [])] for s in D['sources']}
CONCEPT = {
    'GL-CLIMATECENTRAL': ('N06', 'concept V4.2 §4.3 (Climate Central cité en N06) ; prototype V4.1 : N04 + N07'),
    'GL-GBIF': ('N04', 'concept V4.2 §4.3 (absent des six exemples N05, comptes N04 47 / N05 6) ; prototype V4.1 : N05'),
}
N = json.load(open(chemin, encoding='utf-8'))
ecarts, bilan = [], collections.Counter()
for r in N['references']:
    sid = r['source_id']; p = v41[sid]
    if p[1:]:
        r['natures_supplementaires_proposees'] = p[1:]
        r['natures_supplementaires_origine'] = 'prototype V4.1, à valider avec justification (concept V4.2 §4.3)'
    if r['origine'].startswith('reconstitué'):
        if sid in CONCEPT:
            assert r['nature'] == CONCEPT[sid][0]; r['origine'] = CONCEPT[sid][1]; bilan['concept'] += 1
        else:
            assert p[0] == r['nature'], (sid, p, r['nature']); r['origine'] = 'prototype V4.1 (nature principale)'; bilan['v41'] += 1
    elif p[0] != r['nature']:
        ecarts.append((sid, r['nature'], p)); r['ecart_prototype_v41'] = p; bilan['maquette_diff'] += 1
    else:
        bilan['maquette_ok'] += 1
N['statut'] = ('109 natures sans reconstitution : 59 relevées dans la maquette V4.2, 48 confirmées par le prototype V4.1, '
               '2 fixées par le concept V4.2 §4.3 ; tri validé par Roch le 7 décembre 2026 (concept V4.2), définitions juridiques à confirmer')
c = collections.Counter(r['nature'] for r in N['references']); N['comptes_controles'] = dict(c)
attendu = {'N02': 47, 'N03': 3, 'N04': 47, 'N05': 6, 'N06': 4, 'N07': 1, 'inconnue': 1}
assert dict(c) == attendu, c
json.dump(N, open(chemin, 'w', encoding='utf-8'), ensure_ascii=False, indent=1); open(chemin, 'a').write('\n')
print(dict(bilan), 'écarts maquette V4.2 / prototype V4.1 :', ecarts)
print('natures supplémentaires proposées :', sum(1 for r in N['references'] if 'natures_supplementaires_proposees' in r))
