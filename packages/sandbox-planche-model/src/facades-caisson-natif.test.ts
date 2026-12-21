import { expect, it } from "vitest";
import { contexte, modeleVide, modifierAnnotations } from "./geometrie-libre.js";
import { modifierCaissonNatif, poserCaissonNatif } from "./caissons-bois-natif.js";
import { poserFacadesNatives } from "./facades-caisson-natif.js";
import { listeDebitPanneaux } from "./debit-panneaux.js";
import { v3 } from "./vecteur.js";
it("remplace la façade par un cadre en préservant le caisson et l'identifiant de la façade",()=>{
  const m=modifierAnnotations(modeleVide(),a=>{a.materiaux.p={id:"p",nom:"Panneau",couleur:"#aaa"};}).modele;
  const caisse=poserCaissonNatif(m,{origine:v3(0,0,0),x:v3(1,0,0),y:v3(0,1,0),z:v3(0,0,1)},
   {largeur:1,hauteur:1,profondeur:0.4,epaisseur:0.019,fond:{mode:"rapporte",epaisseur:0.006},colonnes:{mode:"egale",nombre:1},rangees:{mode:"egale",nombre:1}},
   {id:"p",reference:"P",version:2,source:"Catalogue"});
  if(!caisse.ok)throw Error(caisse.motif);
  const jeux={gauche:0.004,droite:0.004,bas:0.004,haut:0.004,horizontal:0.003,vertical:0.003};
  const x={profil:{id:"essai",version:1,source:"Catalogue"},matiere:"p",jeux,recouvrement:{gauche:0,droite:0,bas:0,haut:0},epaisseur:0.02,rangs:[1],colonnes:[1]};
  const f=poserFacadesNatives(caisse.modele,caisse.occurrence,x);
  if(!f.ok)throw Error(f.motif);
  const c=poserFacadesNatives(f.modele,caisse.occurrence,{...x,cadre:{montant:0.05,traverse:0.06}});
  if(!c.ok)throw Error(c.motif);
  expect(c.occurrence).toBe(f.occurrence);
  expect(c.modele.racine.occurrences[caisse.occurrence]).toEqual(caisse.modele.racine.occurrences[caisse.occurrence]);
  expect(Object.keys(contexte(c.modele,caisse.occurrence).occurrences)).toHaveLength(6);
  expect(listeDebitPanneaux(c.modele).reduce((a,b)=>a+b.nombre,0)).toBe(9);
  const redim=modifierCaissonNatif(c.modele,caisse.occurrence,
    {largeur:1.2,hauteur:1,profondeur:0.4,epaisseur:0.019,fond:{mode:"rapporte",epaisseur:0.006},
      colonnes:{mode:"egale",nombre:1},rangees:{mode:"egale",nombre:1}},
    {id:"p",reference:"P",version:2,source:"Catalogue"});
  if(!redim.ok)throw Error(redim.motif);
  expect(redim.occurrence).toBe(caisse.occurrence);
  const facades=Object.values(contexte(redim.modele,redim.occurrence).occurrences).filter(o=>redim.modele.definitions[o.definition]?.donnees?.bois?.format==="facades/1");
  expect(facades).toHaveLength(1);
  expect(listeDebitPanneaux(redim.modele).reduce((a,b)=>a+b.nombre,0)).toBe(9);
});
