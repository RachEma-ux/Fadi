import { expect, it } from "vitest";
import { ajouterRectangle, deplacer, modeleVide } from "./geometrie-libre.js";
import { creerLocal, supprimerLocal } from "./locaux.js";
import { v3 } from "./vecteur.js";
import { releverSurfaces, saisirSurface, type PartMetre } from "./planche-c3-surfaces.js";
import { comparerRelevesSurfaces, figerDossierConsultation, lireAvisSurfaces, exporterAvisSurfaces, rattacherAvisSurfaces, verifierAvisSurfaces } from "./planche-c3-consultation.js";

const sol = ajouterRectangle(modeleVide(),v3(0,0,0),v3(3,0,0),v3(0,4,0)).modele;
const local = creerLocal(sol,Object.keys(sol.racine.faces)[0]!,{numero:"A",nom:"Essai"});
if (!local.ok) throw Error(local.erreur);
const {modele,id} = local;
const part:PartMetre = {genre:"part",local:id,categorie:"Essai",source:"Fiche 1",pourcentage:50};
const copie = saisirSurface(modele,"part",part)!;

it("distingue une source modifiée à total égal et la modification d'une citation",()=>{
  const avant = JSON.stringify(copie);
  expect(comparerRelevesSurfaces(copie,JSON.parse(avant))).toBe("identique");
  const nouvelle = saisirSurface(copie,"part",{...part,source:"Fiche 2"})!;
  expect(comparerRelevesSurfaces(copie,nouvelle)).toBe("modifie");
  const cite = saisirSurface(copie,"notice",{genre:"citation",categorie:"Essai",source:"Notice",document:"notice",surface:6})!;
  expect(comparerRelevesSurfaces(copie,cite)).toBe("modifie");
  expect(JSON.stringify(copie)).toBe(avant);
});

it("ne déclare pas deux relevés vides ou incomplets identiques",()=>{
  expect(comparerRelevesSurfaces(modele,modele)).toBe("non-evalue");
  const retrait = supprimerLocal(copie,id);
  if (!retrait.ok) throw Error(retrait.erreur);
  expect(comparerRelevesSurfaces(copie,retrait.modele)).toBe("non-evalue");
});

it("repère un déplacement à surface constante sans modifier la copie",()=>{
  const face = copie.annotations!.locaux![id]!.face;
  const avant = JSON.stringify(copie);
  const translation = deplacer(copie,[face],v3(5,2,0)).modele;
  expect(releverSurfaces(translation)?.categories).toEqual(releverSurfaces(copie)?.categories);
  expect(comparerRelevesSurfaces(copie,translation)).toBe("modifie");
  expect(JSON.stringify(copie)).toBe(avant);
});

it("compare les mêmes parts et citations indépendamment de leur ordre de saisie",()=>{
  const autre = {...part,categorie:"Autre",pourcentage:0};
  const premiere = saisirSurface(copie,"autre",autre)!;
  const seconde = saisirSurface(saisirSurface(modele,"autre",autre)!,"part",part)!;
  const notice = {genre:"citation" as const,document:"notice" as const,categorie:"Essai",source:"Page A",surface:6};
  const cerfa = {...notice,document:"cerfa" as const,source:"Page B",categorie:"Autre",surface:0};
  const a = saisirSurface(saisirSurface(premiere,"n",notice)!,"c",cerfa)!;
  const b = saisirSurface(saisirSurface(seconde,"c",cerfa)!,"n",notice)!;
  expect(comparerRelevesSurfaces(a,b)).toBe("identique");
  expect(comparerRelevesSurfaces(a,saisirSurface(b,"c",{...cerfa,surface:1})!)).toBe("modifie");
});

it("laisse la comparaison non évaluée si une catégorie citée ne possède pas de règle",()=>{
  const incomplet = saisirSurface(copie,"notice",{genre:"citation",categorie:"Sans règle",source:"Pièce A",document:"notice",surface:0})!;
  expect(comparerRelevesSurfaces(incomplet,incomplet)).toBe("non-evalue");
});

const figee = figerDossierConsultation(copie,{revision:"A",rubriques:["surfaces"]})!;
const date = "2026-01-01T10:00:00Z";
const avis = {signataire:"Essai",date:"2026-01-02",decision:"valider" as const,observation:""};
const fichier = exporterAvisSurfaces(figee,date,avis)!;

it("refuse une autre copie, un avis mal formé, une date fictive ou un relevé divergent",()=>{
  expect(verifierAvisSurfaces(figee,date,copie,{...fichier,revision:"B"})).toBe("copie");
  expect(verifierAvisSurfaces(figee,date,copie,{...fichier,date:"2026-02-30"})).toBe("fichier");
  expect(verifierAvisSurfaces(figee,date,copie,{...fichier,releve:""})).toBe("releve");
  expect(rattacherAvisSurfaces(figee,date,saisirSurface(copie,"part",{...part,pourcentage:0})!,fichier)).toBeNull();
  expect(exporterAvisSurfaces(copie,date,avis)).toBeNull();
  expect(exporterAvisSurfaces(figee,date,{...avis,signataire:" "})).toBeNull();
});
it("rattache au dessin du destinataire et exclut les décisions nominatives des partages suivants",()=>{
  const m = rattacherAvisSurfaces(figee,date,copie,{...fichier,jeton:"interdit"})!;
  expect(lireAvisSurfaces(m)).toEqual([{...avis,revision:"A",creeLe:date}]);
  expect(lireAvisSurfaces(copie)).toEqual([]);
  expect(lireAvisSurfaces(figee)).toEqual([]);
  expect(lireAvisSurfaces(figerDossierConsultation(m,{revision:"B",rubriques:[]})!)).toEqual([]);
  expect(lireAvisSurfaces(figerDossierConsultation(m,{revision:"C",rubriques:["ombres"]})!)).toEqual([]);
});
