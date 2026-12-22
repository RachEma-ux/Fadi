import { expect, it } from "vitest";
import { appliquerCommandeFluide, fluidesDuModele } from "./commandes-fluides.js";
import { bilanFluides, type Fluides } from "./fluides.js";
import { grouperVide, modeleVide, modifierAnnotations, transformer, translation } from "./geometrie-libre.js";
import { appliquerDeltaPlanche, differencePlanche, lireModelePlanche } from "./delta.js";
import { machineConduit } from "./outils/conduit-fluide.js";
import { clic, partie, rayonV, saisie, TOLERANCE, touche } from "./outils/essais-formes.js";
import { suivreConduits, traceConduit } from "./trace-conduits.js";

const g=grouperVide(modeleVide(),{genre:"composant"});
const f:Fluides={
  reseaux:[{id:"r",nom:"R",nature:"Essai",couleur:"#123456",ecoulement:true}],
  equipements:[{id:"A",origine:{genre:"composant",instance:g.occurrence},ports:[
    {id:"a",x:0,y:0,z:2,section:null},{id:"b",x:4,y:0,z:2,section:null},{id:"c",x:2,y:3,z:3,section:null}
  ]}],conduits:[],piquages:[]
};
const m=modifierAnnotations(g.modele,a=>{a.fluides=f;}).modele;
function partieFluide(){
  const p=partie(machineConduit,m,",");
  p.etat.reseau="r";
  return p;
}
it("accepte une pente vide sans convertir une absence en zéro et reprend la cote sourcée",()=>{
  const p=partieFluide().jouer(clic(0,0),clic(4,0),touche("Entree"));
  expect(p.operations).toHaveLength(1);
  const a=fluidesDuModele(p.modele), c=a.conduits[0]!;
  expect(c.section).toEqual({forme:"tuyau",diametre:null});
  expect(traceConduit(a,c)).toMatchObject({longueur:null,chemin:[{z:2},{z:null}]});
  expect(appliquerCommandeFluide(p.modele,{action:"supprimer-reseau",id:"r"}).ok).toBe(false);
  expect(appliquerCommandeFluide(m,{action:"supprimer-reseau",id:"r"}).ok).toBe(true);
});
it("conserve le sens port vers té et le signe de pente, suit le composant et annule le piquage en un pas",()=>{
  const p=partieFluide().jouer(clic(0,0),clic(4,0),saisie("42"),saisie(";0"),touche("Entree"));
  const avant=p.modele;
  p.jouer(clic(2,3),clic(2,0),saisie("56"),saisie(";1,5"),touche("Entree"));
  expect(p.operations).toHaveLength(2);
  const a=fluidesDuModele(p.modele), branche=a.conduits[2]!;
  expect(branche).toMatchObject({depart:{equipement:"A",port:"c"},arrivee:{piquage:a.piquages[0]!.id},pente:1.5});
  expect(traceConduit(a,branche).chemin.at(-1)?.z).toBeCloseTo(3.045);
  expect(bilanFluides(a,null).tes.get("r")).toBe(1);
  expect(lireModelePlanche(JSON.parse(JSON.stringify(p.modele)))?.annotations?.fluides).toEqual(a);
  expect(appliquerDeltaPlanche(p.modele,differencePlanche(p.modele,avant)!).annotations?.fluides).toEqual(avant.annotations?.fluides);
  const apres=transformer(p.modele,[g.occurrence],translation({x:1,y:1,z:0})).modele;
  const b=fluidesDuModele(suivreConduits(p.modele,apres));
  expect(b.piquages[0]).toMatchObject({x:3,y:1});
  expect(traceConduit(b,branche).chemin[0]).toMatchObject({x:3,y:4});
});
it("glisse le coin et valide la gaine en une seule opération",()=>{
  const p=partieFluide();
  p.etat.forme="gaine";
  const geste=(genre:"appui"|"glisser"|"relache",x:number)=>({genre,rayon:rayonV(x,1),tolerance:TOLERANCE,ecran:{x:0,y:0}});
  p.jouer(clic(0,0),clic(1,1),clic(4,0),geste("appui",1),geste("glisser",2),geste("relache",2),saisie("100x50"),saisie(";0"),touche("Entree"));
  expect(p.operations).toHaveLength(1);
  const a=fluidesDuModele(p.modele);
  expect(a.conduits[0]).toMatchObject({section:{forme:"gaine",largeur:100,hauteur:50},coins:[{x:2,y:1}]});
  expect(traceConduit(a,a.conduits[0]!).coudes).toBe(1);
});
it("refuse une section invalide ou une altitude relative sans niveau, Échap abandonne sans effet",()=>{
  for(const [section,profil] of [["-5",";0"],["42","3;1"]] as const){
    const p=partieFluide().jouer(clic(0,0),clic(4,0),saisie(section),saisie(profil),touche("Entree"));
    expect(p.etat.erreur).toBeTruthy();
    p.jouer({genre:"echap"});
    expect(p.etat.depart).toBeNull();
    expect(p.modele).toBe(m);
  }
});
it("sans segment projetable sous la vue, donne une consigne au lieu d'ajouter un coin en silence",()=>{
  const p=partieFluide().jouer(clic(0,0),clic(4,0),saisie("42"),saisie(";0"),touche("Entree"));
  p.jouer(clic(2,3));
  // Rayon sous la cote des conduits (z = 2) : le plan du sol reste visé, aucun segment n'est projetable.
  const bas={genre:"clic" as const,rayon:{origine:{x:2,y:0,z:1},direction:{x:0,y:0,z:-1}},tolerance:TOLERANCE};
  p.jouer(bas);
  expect(p.etat.coins).toEqual([]);
  expect(p.etat.arrivee).toBeNull();
  expect(p.etat.erreur).toMatch(/hors de vue/);
});
