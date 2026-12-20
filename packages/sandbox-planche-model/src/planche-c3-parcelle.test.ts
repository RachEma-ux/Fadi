import { expect, it } from "vitest";
import { examinerLimite, insererPointSitue, limiteLocale, type ParcelleRecue } from "./planche-c3-parcelle.js";

const parcelle: ParcelleRecue = { vertices:[[10,20],[16,20],[16,24],[10,24],[10,20]], officialArea:25, parcelNumber:"Essai", crs:"EPSG:2154",units:"m" };
const dessin = { origine:{latitude:46,longitude:6,nord:0},zero:100,systemeVertical:"Essai" };
it("mesure sans dépendre du sens du contour ni inventer la contenance",()=>{
  expect(examinerLimite(parcelle)).toMatchObject({aire:24,ecart:-1});
  expect(examinerLimite({...parcelle,vertices:[...parcelle.vertices].reverse(),officialArea:null})).toMatchObject({aire:24,ecart:null});
  expect(examinerLimite({...parcelle,officialArea:24})?.ecart).toBe(0);
  expect(examinerLimite({...parcelle,vertices:[[0,0],[3,3],[0,4],[4,0]]})).toBeNull();
  expect(examinerLimite({...parcelle,units:"°"})).toBeNull();
});
it("exige une conversion fournie et étiquetée pour chaque sommet",()=>{
  const c = examinerLimite(parcelle)!.contour;
  expect(limiteLocale(c,()=>null,dessin.origine)).toBeNull();
  const points = limiteLocale(c,p=>({repere:"geographic",latitude:46+(p.y-20)/100000,longitude:6+(p.x-10)/100000}),dessin.origine);
  expect(points?.[0]).toEqual({repere:"local",x:0,y:0});
  expect(points?.[1]?.x).toBeGreaterThan(0);
});
it("insère selon le nord et les deux zéros déclarés et refuse une référence différente",()=>{
  const p = {repere:"local",x:2,y:0,z:3} as const;
  const cible = {...dessin,origine:{...dessin.origine,nord:90},zero:102};
  const q = insererPointSitue(p,dessin,cible)!;
  expect(q.x).toBeCloseTo(0);
  expect(q.y).toBeCloseTo(-2);
  expect(q.z).toBe(1);
  expect(insererPointSitue(q,cible,dessin)?.x).toBeCloseTo(2);
  expect(insererPointSitue(p,dessin,{...cible,zero:null})).toBeNull();
  expect(insererPointSitue(p,dessin,{...cible,systemeVertical:"Autre"})).toBeNull();
});

import { placementSite, tracerLimite } from "./planche-c3-parcelle.js";
import { contexte, modeleVide } from "./geometrie-libre.js";
import { versProjet } from "./references.js";

it("trace la limite dans un groupe distinct avec origine et rotation déclarées", () => {
  const m = modeleVide();
  const base = {e:10, n:20, rotation:90, systeme:parcelle.crs};
  expect(tracerLimite(m,parcelle,{...base,systeme:"autre"},"Limite")).toBeNull();
  const r = tracerLimite(m,parcelle,base,"Limite")!;
  expect(r.points[1]?.x).toBeCloseTo(0);
  expect(r.points[1]?.y).toBeCloseTo(-6);
  expect(Object.keys(contexte(r.modele,r.occurrence).aretes)).toHaveLength(4);
  expect(Object.keys(m.racine.occurrences)).toHaveLength(0);
  expect(r.modele.racine.occurrences[r.occurrence]?.donnees?.["limite-cadastrale"]).toMatchObject({ecart:-1,aire:24});
});

it("place une référence à son origine avec sa rotation et ses niveaux", () => {
  const source = {...dessin, origine:{...dessin.origine,nord:90}, zero:103};
  const placement = placementSite(source,dessin)!;
  const q = versProjet({placement,echelle:1},2,0,1);
  expect(q[0]).toBeCloseTo(0);
  expect(q[1]).toBeCloseTo(2);
  expect(q[2]).toBeCloseTo(4);
  expect(placementSite({...source,zero:null},dessin)).toBeNull();
});

it("refuse un système angulaire déclaré métrique et le saut de l’antiméridien",()=>{
  for(const crs of ["EPSG:4326","urn:ogc:def:crs:EPSG::4326","OGC:CRS84"]){
    const geo={...parcelle,crs};
    expect(examinerLimite(geo)).toBeNull();
    expect(tracerLimite(modeleVide(),geo,{e:10,n:20,rotation:0,systeme:crs},"Limite")).toBeNull();
  }
  const a={...dessin,origine:{latitude:0,longitude:179.999,nord:0}};
  const b={...dessin,origine:{latitude:0,longitude:-179.999,nord:0}};
  expect(placementSite(a,b)).toBeNull();
  expect(placementSite(b,a)).toBeNull();
  expect(placementSite(a,{...b,origine:{...b.origine,longitude:0}})).toBeNull();
  expect(placementSite(a,{...b,origine:{...b.origine,latitude:90}})).toBeNull();
  expect(placementSite(a,{...b,origine:{...b.origine,longitude:179.998}})).not.toBeNull();
  expect(limiteLocale(examinerLimite(parcelle)!.contour,()=>({repere:"geographic",latitude:0,longitude:-179.999}),a.origine)).toBeNull();
});

it.each(["EPSG:4261","urn:ogc:def:crs:EPSG::4261","+proj=lonlat +datum=WGS84","projection d’essai","EPSG:999999","constructor"])("refuse le repère non vérifiable %s malgré les mètres déclarés",crs=>{
  const geo={...parcelle,crs,vertices:[[-7.6,33.5],[-7.599,33.5],[-7.599,33.501],[-7.6,33.501]] as const};
  expect(examinerLimite(geo)).toBeNull();
  expect(tracerLimite(modeleVide(),geo,{e:-7.6,n:33.5,rotation:0,systeme:crs},"Limite")).toBeNull();
});
it("mesure et trace 24 m² dans la projection métrique Merchich Nord Maroc",()=>{
  const p={...parcelle,crs:"EPSG:26191",vertices:[[500000,300000],[500008,300000],[500008,300003],[500000,300003]] as const};
  expect(examinerLimite(p)?.aire).toBe(24);
  expect(tracerLimite(modeleVide(),p,{e:500000,n:300000,rotation:0,systeme:p.crs},"Limite")?.limite.aire).toBe(24);
});
