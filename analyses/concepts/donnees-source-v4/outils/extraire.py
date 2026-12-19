import re,base64,gzip,json,sys,collections
html,registre,sortie=sys.argv[1:4]
s=open(html,encoding='utf8').read()
t=None
for b in re.findall(r'"([A-Za-z0-9+/=]{2000,})"',s):
    try:
        d=base64.b64decode(b)
        try: d=gzip.decompress(d)
        except: pass
        x=d.decode('utf8','ignore')
    except: continue
    if '<title>Regroupement par famille de données' in x: t=x
t=t.replace('\\n','\n')
N={k:(int(n),l) for k,n,l in re.findall(r"'([A-Z][A-Za-z0-9-]+)':\[(\d),'([^']*)'\]",t)}
F=re.findall(r"\['([^']*)','([^']*)','([^']*)','([A-Z][A-Za-z0-9 -]+)'\]",t)
reg=json.load(open(registre))
ids={x['id']:x for x in reg['sources']}
codes=set()
def walk(o):
    if isinstance(o,dict):
        for k,v in o.items():
            if k in('code','id') and isinstance(v,str) and re.fullmatch(r'[A-G]\d\d\.\d\d',v): codes.add(v)
            walk(v)
    elif isinstance(o,list):
        for v in o: walk(v)
walk(reg['taxonomie'])
corr={1:'N02',2:'N03',3:'N04',4:'N05',5:'N06',6:'N07',0:'inconnue'}
print('ids maquette',len(N),'absents du registre',[k for k in N if k not in ids])
c=collections.Counter(corr[n] for n,_ in N.values());print('comptes sous-ensemble',dict(c))
refs=[]
for nom,ref,cs,lst in F:
    sf=re.findall(r'[A-G]\d\d\.\d\d',cs)
    if 'à' in cs:
        a,b=sf; sf=[f"{a[:4]}{i:02d}" for i in range(int(a[4:]),int(b[4:])+1)]
    manq=[x for x in sf if x not in codes]
    refs.append({"nom":nom,"referentiel":ref,"sous_familles":sf,"sous_familles_absentes_de_la_taxonomie":manq,"pistes":[{"rang":i+1,"source_id":k,"libelle":N[k][1],"present_au_registre":k in ids} for i,k in enumerate(lst.split())]})
natures=[{"source_id":k,"libelle_maquette":l,"nature":corr[n],"rang_maquette":n,"producteur_registre":ids.get(k,{}).get('producteur')} for k,(n,l) in sorted(N.items())]
reste=[{"source_id":k,"producteur_registre":v.get('producteur'),"nature":None} for k,v in ids.items() if k not in N]
json.dump({"origine":"Maquette « GeoData — Onglet Source (proposition) » fournie par Roch le 7.12.2026, écran 7 (données embarquées), correspondance des rangs 1-6 vers N02-N07 (concept V4.2 §4.3 : la nature « Officielle » devient N02 tant qu'aucune opposabilité N01 n'est attestée ; 0 = inconnue)","registre":"docs/geodata/sources/registre/registre-universel-v2.json @ main","natures_maquette":natures,"references_sans_nature_dans_la_maquette":reste},open(sortie+'/natures-maquette.json','w'),ensure_ascii=False,indent=1)
json.dump({"origine":"Maquette « GeoData — Onglet Source (proposition) », écran 7 ; concept V4.2 §4.2 (15 référentiels validés le 7.12.2026)","referentiels":refs},open(sortie+'/referentiels-logiques.json','w'),ensure_ascii=False,indent=1)
print('références sans nature',len(reste)); print('taxonomie codes',len(codes)); print('sous-familles absentes',[r['sous_familles_absentes_de_la_taxonomie'] for r in refs if r['sous_familles_absentes_de_la_taxonomie']])
