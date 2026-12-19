import json,sys,collections
src,out=sys.argv[1:3]
d=json.load(open(src))
N02="MA-OPEN MA-URBA MA-PERMIT MA-LAW MA-DOM MA-BAM MA-MEF MA-OC MA-GEO MA-ENV MA-AGRI MA-SOIL MA-FISH MA-CULT MA-TOUR MA-SOC MA-PORT MA-AIR MA-NARSA MA-ONEE MA-ANRT MA-ENER MA-COST GL-CH-OFS".split()
N03=["PRIVATE-GEOTECH"]; N05="GL-PROJ GL-NE GL-NOM GL-AIRPORTS".split(); N06=["GL-CLIMATECENTRAL"]
N04="GL-EPSG GL-IGS GL-SOIL GL-GEBCO GL-MARINE GL-CAMS GL-CMIP GL-FAO GL-AQUA GL-UNESCO GL-GBIF GL-WDPA GL-RAMSAR GL-FIRMS GL-FLOOD GL-EMDAT GL-VIIRS GL-MIN GL-GEOLOGY GL-GLOBALFISH".split()
m={**{k:'N02' for k in N02},**{k:'N03' for k in N03},**{k:'N04' for k in N04},**{k:'N05' for k in N05},**{k:'N06' for k in N06}}
rows=[]
for r in d['natures_maquette']: rows.append({"source_id":r['source_id'],"producteur":r['producteur_registre'],"nature":r['nature'],"origine":"maquette (écran 7)"})
for r in d['references_sans_nature_dans_la_maquette']:
    assert r['source_id'] in m, r['source_id']
    rows.append({"source_id":r['source_id'],"producteur":r['producteur_registre'],"nature":m[r['source_id']],"origine":"reconstitué (par producteur, contrôlé contre les comptes du concept §4.3)"})
assert len(rows)==109 and len({r['source_id'] for r in rows})==109
c=collections.Counter(r['nature'] for r in rows)
attendu={'N02':47,'N03':3,'N04':47,'N05':6,'N06':4,'N07':1,'inconnue':1}
assert dict(c)==attendu,(dict(c))
json.dump({"statut":"proposition — 59 natures relevées dans la maquette fournie par Roch, 50 reconstituées ; à viser par le coordinateur avant tout chargement en base","concept":"V4.2 §4.3 : N01 vide (aucune opposabilité attestée) ; N02 47, N03 3, N04 47, N05 6, N06 4, N07 1, inconnue 1","comptes_controles":dict(c),"references":sorted(rows,key=lambda r:r['source_id'])},open(out,'w'),ensure_ascii=False,indent=1)
print("OK",dict(c))
