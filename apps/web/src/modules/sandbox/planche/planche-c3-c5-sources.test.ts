import {it,expect} from "vitest";
import {ajouterRectangle,grouper,creerLocal,modeleVide,v3,figerDossierConsultation,metre,saisirSurface,empreintePlanche} from "@parcours/sandbox-planche-model";
import {FORMAT_K2,UNITES_F11_K2,type ReferenceModele} from "./planche-c3-c5-k2";
import {questionsC5,sourcesC5,surfacesK2C5,boiteSourcesC5} from "./planche-c3-c5-sources";
import {preparerCopieC5,relireCopieC5,valideC5} from "./planche-c3-c5-copie";

const sol=ajouterRectangle(modeleVide(),v3(0,0,0),v3(5,0,0),v3(0,4,0)).modele;
const creeLe="2026-12-20T10:00:00Z";
const date=Date.parse(creeLe);
const c={modele:sol,nom:"Essai",mesure:false,creeLe,maintenant:creeLe,copieJusqua:"2026-12-20T11:00:00Z"};
it("020 n’autorise aucune copie sans borne ou horloge serveur et ne prolonge pas l’échéance",()=>{
  for(const x of [{...c,copieJusqua:null},{...c,maintenant:""},{...c,copieJusqua:creeLe}])
    expect(preparerCopieC5(x,"cle",date)?.limite).toBeNull();
  const copie=preparerCopieC5(c,"cle",date-1000)!;
  expect(copie.limite).toBe(date+3599000);
  expect(valideC5(copie,date-1001)).toBe(false);
  expect(relireCopieC5(copie,"cle",date)?.mesure).toBe(false);
  expect(relireCopieC5(copie,"cle",date+3599000)).toBeNull();
  expect(relireCopieC5(copie,"autre",date)).toBeNull();
  expect(relireCopieC5({...copie,modele:modeleVide()},"cle",date)).toBeNull();
});
it("R-013 repère la face du local et respecte le choix des rubriques et un zéro",()=>{
  const face=Object.keys(sol.racine.faces)[0]!;
  const l=creerLocal(sol,face,{numero:"1",nom:"Essai"});
  if(!l.ok)throw Error();
  const part={genre:"part",local:l.id,categorie:"SU",source:"Source",pourcentage:0} as const;
  const m=saisirSurface(l.modele,"ligne",part)!;
  const copie=figerDossierConsultation(m,{revision:"rev",rubriques:["surfaces"]})!;
  const avant=empreintePlanche(copie);
  expect(sourcesC5(copie)[0]).toMatchObject({ids:[face],valeur:"0 m²"});
  expect(boiteSourcesC5(copie,[face])?.max).toEqual(v3(5,4,0));
  expect(empreintePlanche(copie)).toBe(avant);
  expect(sourcesC5(figerDossierConsultation(m,{revision:"rev",rubriques:["ombres"]})!)).toEqual([]);
  const absente={...copie,annotations:{...copie.annotations!,locaux:{}}};
  expect(sourcesC5(absente)[0]).toMatchObject({ids:[],valeur:"Non évaluée"});
});
it("R-013 ne déduit aucune identité de la présence de maillages dans le dessin",()=>{
  const copie=figerDossierConsultation(sol,{revision:"rev",rubriques:["capacite"]})!;
  const lignes=sourcesC5(copie);
  expect(lignes.length).toBeGreaterThan(0);
  for(const ligne of lignes)expect(ligne).toMatchObject({ids:[],valeur:"Non évaluée"});
});
it("K2 ne lit que le métré F11 de la révision autorisée par les deux parties",()=>{
  const ref:ReferenceModele={origine:"planche",id:"p",revision:empreintePlanche(sol)};
  const brut={format:FORMAT_K2,modele:ref,variantes:[],metres:[{origine:"planche.f11",modele:ref,unites:UNITES_F11_K2,mesure:metre(sol,{portee:"tout"})}]};
  const droits={auteur:()=>ref,destinataire:()=>ref};
  expect(surfacesK2C5(brut,ref,droits)?.total.faces).toBe(20);
  expect(surfacesK2C5(brut,ref,{...droits,auteur:()=>null})).toBeNull();
  expect(surfacesK2C5(brut,ref,null)).toBeNull();
  expect(surfacesK2C5(brut,ref,{...droits,destinataire:()=>null})).toBeNull();
  expect(surfacesK2C5(brut,{...ref,revision:"autre"},droits)).toBeNull();
  expect(surfacesK2C5({...brut,metres:[]},ref,droits)).toBeNull();
});

it("K2 distingue une capture autorisée vide d’une capture absente",()=>{
  const vide=modeleVide();
  const ref:ReferenceModele={origine:"planche",id:"p",revision:empreintePlanche(vide)};
  const brut={format:FORMAT_K2,modele:ref,variantes:[],metres:[{origine:"planche.f11",modele:ref,unites:UNITES_F11_K2,mesure:metre(vide,{portee:"tout"})}]};
  const droits={auteur:()=>ref,destinataire:()=>ref};
  expect(surfacesK2C5(brut,ref,droits)).toMatchObject({lignes:[],total:{faces:0}});
  expect(surfacesK2C5(undefined,ref,droits)).toBeNull();
});

it("R-013 documente les locaux et les affectations sans confondre matière, face et pièce",()=>{
  const face=Object.keys(sol.racine.faces)[0]!;
  const l=creerLocal(sol,face,{numero:"1",nom:"Essai"});
  if(!l.ok)throw Error();
  const m=figerDossierConsultation(l.modele,{revision:"autre",rubriques:["surfaces"]})!;
  const copie={...m,annotations:{...m.annotations!,materiaux:{m1:{id:"m1",nom:"Bois",couleur:"#123456"}}},
    racine:{...m.racine,faces:{[face]:{...m.racine.faces[face]!,materiauRecto:"m1",materiauVerso:"m1"}}}};
  const avant=empreintePlanche(copie);
  const q=questionsC5(copie)!;
  expect(q.revision).toBe("autre");
  expect(q.locaux.map(x=>x.id)).toEqual([face]);
  expect(q.nombre).toBe(1);
  expect(q.matieres.map(x=>x.libelle)).toEqual(["Face recto","Face verso"]);
  expect(empreintePlanche(copie)).toBe(avant);
  expect(questionsC5({...copie,annotations:{...copie.annotations,materiaux:{}}})).toMatchObject({nombre:null,inconnu:true,matieres:[]});
  const locaux=copie.annotations.locaux!;
  expect(questionsC5({...copie,annotations:{...copie.annotations,locaux:{...locaux,l2:{...locaux[l.id]!,id:"l2"}}}}))
    .toMatchObject({incoherent:true,locaux:[]});
  expect(questionsC5(figerDossierConsultation(l.modele,{revision:"autre",rubriques:["ombres"]})!)).toBeNull();
  expect(questionsC5(sol)).toBeNull();
});

it("R-013 rattache la matière de l’occurrence à sa propre identité",()=>{
  const r=grouper(sol,Object.keys(sol.racine.faces));
  const id=r.occurrence;
  const m=figerDossierConsultation(r.modele,{revision:"copie",rubriques:["surfaces"]})!;
  const copie={...m,annotations:{...m.annotations!,materiaux:{m1:{id:"m1",nom:"Pierre",couleur:"#999999"}}},
    racine:{...m.racine,occurrences:{[id]:{...m.racine.occurrences[id]!,materiau:"m1"}}}};
  expect(questionsC5(copie)?.matieres).toEqual([{id,libelle:"Occurrence",detail:"Pierre · m1"}]);
  expect(boiteSourcesC5(copie,[id])).not.toBeNull();
  expect(questionsC5({...copie,definitions:{}})?.nombre).toBeNull();
});
