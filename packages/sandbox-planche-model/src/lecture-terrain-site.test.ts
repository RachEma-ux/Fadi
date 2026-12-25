/** Mission #682, lot 10 : une lecture de terrain partie d'un dessin est caduque dès que ce dont elle dépend change. Jeu synthétique. */
import assert from "node:assert/strict";
import { test } from "vitest";
import { REGLAGES_DEFAUT } from "./annotations.js";
import { departLectureTerrain, memeDepartLecture } from "./lecture-terrain-site.js";
import { classerObjetIfc, classeurIfc, exporterIfcStructure } from "./ifc-structure.js";
import { lireStep, texteDe } from "./ifc-step.js";
import { modeleVide, modifierAnnotations, creerGroupeDepuisFaces, type Modele } from "./geometrie-libre.js";
import { viser } from "./outils/selection.js";
import { placerPositionDiagrammeSite } from "./repere-diagramme-site.js";
import { depuisDessin, construireTerrainSite, poserGrilleCotesTerrain, poserTerrainSite, terrainSiteDe, altitudeTerrainSite, type SourceTerrainLue } from "./terrain-site.js";
const geo = { latitude: 33.6, longitude: -7.6, nord: 30 };
const zero=410, vertical="EPSG:5720";
const source=(versionId:string):SourceTerrainLue=>({versionId,titre:"Témoin synthétique",produit:"MNT",pas:{metres:5},
  referenceVerticale:{statut:"declaree",code:vertical,libelle:"Datum du témoin"}});
const coord=[-10,-5,0,5,10];
const alt=(x:number,y:number)=>412+.05*x-.02*y;
const profils=(versionId:string,hausse=0)=>coord.map(y=>coord.map(x=>{
  const [lon,lat]=depuisDessin(geo,x,y);
  return {lon,lat,altitude:alt(x,y)+hausse,source:versionId};
}));
const info=(t:Extract<ReturnType<typeof construireTerrainSite>,{ok:true}>,versionId:string)=>({produit:"MNT" as const,
  largeur:20,profondeur:20,pas:5,zero,referenceVerticale:vertical,sources:[source(versionId)],
  points:t.points,lacunes:t.lacunes,triangles:t.faces.length,charge:"2026-12-06T00:00:00Z"});
const p=(x:number,y:number,z:number)=>({x,y,z});

test("Planche : mise à jour du terrain sans remapper le bâtiment ni le rayon natif",()=>{
  const t1=construireTerrainSite(geo,profils("MNT-1"),zero,5);
  const t2=construireTerrainSite(geo,profils("MNT-2",.2),zero,5);
  if(!t1.ok||!t2.ok) throw new Error("Terrain invalide");
  const groupe=creerGroupeDepuisFaces(modeleVide(),[[[p(-2,-2,8),p(2,-2,8),p(2,2,8),p(-2,2,8)]]],{nom:"Bâtiment témoin",tolerance:1e-6});
  const bim=classerObjetIfc(groupe.modele,groupe.occurrence,"IfcPlate","Plaque témoin");
  if(!bim.ok) throw new Error("Classe BIM témoin refusée");
  const a=poserTerrainSite(bim.modele,t1.faces,info(t1,"MNT-1"),"Terrain");
  const b=poserTerrainSite(a.modele,t2.faces,info(t2,"MNT-2"),"Terrain");
  const [lon,lat]=depuisDessin(geo,.75,.25);
  const g=placerPositionDiagrammeSite({emplacement:geo,versionPlanche:"P2",zero,vertical},source("MNT-2"),
    {crs:"OGC:CRS84",lon,lat,altitude:alt(.75,.25)+.2});
  assert.equal(g.genre,"pret");
  if(g.genre!=="pret"||g.z===null) throw new Error("Altitude absente");
  assert.ok(Math.abs(altitudeTerrainSite(b.modele,g.x,g.y)!.z-g.z)<1e-7);
  const rayon={origine:p(g.x,g.y,50),direction:p(0,0,-1)};
  for (const m of [a.modele,b.modele]) {
    assert.equal(viser(m,rayon,.01)?.chemin[0],groupe.occurrence);
    assert.deepEqual(m.racine.occurrences[groupe.occurrence],bim.modele.racine.occurrences[groupe.occurrence]);
    assert.deepEqual(classeurIfc(m)(groupe.occurrence),classeurIfc(bim.modele)(groupe.occurrence));
  }
  const ifc=(m:typeof a.modele)=>{
    const document=exporterIfcStructure(m,{schema:"IFC4",georef:false,nom:"Témoin",maintenant:new Date("2026-12-06T00:00:00Z"),reference:null});
    const plaque=[...lireStep(document.contenu).entites.values()].find(e=>e.type==="IFCPLATE");
    assert.ok(plaque);
    const guid=texteDe(plaque.args[0]);
    assert.match(guid??"",/^[0-9A-Za-z_$]{22}$/);
    return guid;
  };
  assert.equal(ifc(a.modele),ifc(b.modele));
  assert.ok(b.remplace);
  assert.notEqual(a.occurrence,b.occurrence);
  assert.equal(terrainSiteDe(b.modele)?.info.sources[0]?.versionId,"MNT-2");
  assert.equal(placerPositionDiagrammeSite({emplacement:geo,versionPlanche:"P2",zero,vertical:"autre-datum"},source("MNT-2"),
    {crs:"OGC:CRS84",lon,lat,altitude:alt(.75,.25)+.2}).genre,"refus");
});

test("lecture d'altitude : la réponse est écartée si le terrain, l'emplacement, le ±0,00 ou la Planche a changé",()=>{
  const t=construireTerrainSite(geo,profils("MNT-1"),zero,5);
  if(!t.ok) throw new Error("Terrain invalide");
  const situe=(nord:number)=>modifierAnnotations(modeleVide(),(a)=>{a.reglages={...REGLAGES_DEFAUT,...a.reglages,emplacement:{...geo,nord}};}).modele;
  const vide=situe(30),depart=departLectureTerrain(vide,"P1",zero,vertical);
  const meme=(m:Modele,p="P1",z:number|null=zero,v:string|null=vertical)=>memeDepartLecture(depart,departLectureTerrain(m,p,z,v));
  assert.ok(meme(vide));
  assert.ok(meme(vide,"P1",zero,` ${vertical} `));
  assert.ok(!meme(vide,"P2"));
  assert.ok(!meme(vide,"P1",zero+1));
  assert.ok(!meme(vide,"P1",null));
  assert.ok(!meme(vide,"P1",zero,"EGM2008"));
  assert.ok(!meme(situe(31)));
  // Un trait dessiné entre-temps ne change rien à une altitude lue.
  assert.ok(meme(creerGroupeDepuisFaces(vide,[[[p(-2,-2,8),p(2,-2,8),p(2,2,8)]]],{nom:"Trait",tolerance:1e-6}).modele));
  const charge=poserTerrainSite(vide,t.faces,info(t,"MNT-1"),"Terrain").modele;
  assert.ok(!meme(charge));
  // Une cote posée sur le terrain ne le change pas ; un autre chargement, si, même de la même source.
  const surTerrain=departLectureTerrain(charge,"P1",zero,vertical);
  const cote=poserGrilleCotesTerrain(charge,10);
  if(!cote.ok) throw new Error("Grille refusée");
  assert.ok(memeDepartLecture(surTerrain,departLectureTerrain(cote.modele,"P1",zero,vertical)));
  assert.ok(!memeDepartLecture(surTerrain,departLectureTerrain(poserTerrainSite(charge,t.faces,info(t,"MNT-1"),"Terrain").modele,"P1",zero,vertical)));
});
