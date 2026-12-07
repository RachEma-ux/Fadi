import { describe, expect, it } from "vitest";
import { modeleVide, modifierAnnotations } from "./geometrie-libre.js";
import { poserCaissonNatif } from "./caissons-bois-natif.js";
import { poserFacadesNatives } from "./facades-caisson-natif.js";
import { creerPlanAtelierBois, estFeuille, projectionFenetre, relirePdf } from "./feuilles.js";
import { dresserCommandeBois, pdfCommandeBois } from "./commande-bois.js";
import { v3 } from "./vecteur.js";

function modeleDeTest(){
  const m=modifierAnnotations(modeleVide(),a=>{a.materiaux.p={id:"p",nom:"Bois",couleur:"#cccccc"};}).modele;
  const a=poserCaissonNatif(m,{origine:v3(20,14,0),x:v3(0,1,0),y:v3(-1,0,0),z:v3(0,0,1)},
   {largeur:1,hauteur:0.8,profondeur:0.55,epaisseur:0.019,fond:{mode:"rapporte",epaisseur:0.006},colonnes:{mode:"egale",nombre:1},rangees:{mode:"egale",nombre:1}},
   {id:"p",reference:"P",version:2,source:"Fiche"});
  if(!a.ok)throw Error(a.motif);
  const b=poserFacadesNatives(a.modele,a.occurrence,{profil:{id:"test",version:3,source:"Fiche A"},matiere:"p",epaisseur:0.019,
    jeux:{gauche:0.003,droite:0.003,bas:0.004,haut:0.004,horizontal:0.003,vertical:0.003},recouvrement:{gauche:0,droite:0,bas:0,haut:0},rangs:[1],colonnes:[1,1]});
  if(!b.ok)throw Error(b.motif);
  return {modele:b.modele,occurrence:a.occurrence};
}
describe("sorties natives bois",()=>{
  it("crée uniquement une feuille à quatre vues et même échelle ; les cotes de face reprennent les deux façades",()=>{
    const {modele,occurrence}=modeleDeTest();
    expect(creerPlanAtelierBois(modele,occurrence,1)).toMatchObject({ok:false,erreur:"echelle"});
    const r=creerPlanAtelierBois(modele,occurrence,20);
    if(!r.ok)throw Error(r.erreur);
    const f=r.modele.annotations?.feuilles?.[r.id];
    expect(estFeuille(r.id,f)).toBe(true);
    expect(f?.fenetres.map(w=>w.atelierBois?.vue)).toEqual(["face","cote","dessus","coupe"]);
    expect(f?.fenetres.map(w=>w.echelle)).toEqual([20,20,20,20]);
    expect(projectionFenetre(r.modele,f!.fenetres[0]!).cotes).toHaveLength(4);
    expect(f!.fenetres.every(w=>projectionFenetre(r.modele,w).plan.traits.length>0)).toBe(true);
    expect(r.modele.racine).toStrictEqual(modele.racine);
  });
  it("regroupe la commande source et écrit un A4 natif relisible sans prix",()=>{
    const {modele,occurrence}=modeleDeTest();
    const lignes=dresserCommandeBois(modele,[occurrence]);
    expect(lignes).toEqual([{genre:"facade",ref:{id:"test",version:3,source:"Fiche A"},quantite:2,unite:"piece"}]);
    expect(relirePdf(pdfCommandeBois(lignes))?.pages).toEqual([{largeur:210,hauteur:297}]);
  });
});
