import { expect, it } from "vitest";
import { contexte, definirPanneau, modeleVide, modifierAnnotations } from "./geometrie-libre.js";
import { poserPanneau } from "./panneaux-bois.js";
import { convertirBoiteEnTiroir, poserPoigneeNative } from "./quincaillerie-facades-natif.js";
import { listeDebitPanneaux } from "./debit-panneaux.js";
import { v3 } from "./vecteur.js";
const repere={origine:v3(0,0,0),x:v3(1,0,0),y:v3(0,1,0),z:v3(0,0,1)};
const reference={id:"hardware",version:1,source:"Fiche de recette"};
const fabriquer=()=>modifierAnnotations(modeleVide(),a=>{a.materiaux.p={id:"p",nom:"Panneau",couleur:"#cccccc"};}).modele;
it("convertit la boîte en cinq panneaux et deux coulisses distinctes, hors liste de débit",()=>{
  const p=poserPanneau(fabriquer(),repere,{longueur:0.6,largeur:0.5,epaisseur:0.2});
  if(!p.ok)throw Error(p.erreur);
  const m=definirPanneau(p.modele,p.definition,undefined).modele;
  const r=convertirBoiteEnTiroir(m,p.occurrence,repere,{matiere:"p",matiereCoulisses:"p",epaisseurParois:0.018,epaisseurFond:0.008,
    coulisse:{reference,jeuLateral:0.02,jeuHaut:0.01,recul:0.02,longueur:0.45,epaisseur:0.01,hauteur:0.03,altitude:0.04}});
  if(!r.ok)throw Error(r.motif);
  expect(r.occurrence).toBe(p.occurrence);
  expect(Object.values(contexte(r.modele,r.occurrence).occurrences)).toHaveLength(7);
  const debit=listeDebitPanneaux(r.modele);
  expect(debit.reduce((a,b)=>a+b.nombre,0)).toBe(5);
  expect(debit.map(x=>x.epaisseur).sort()).toEqual([0.008,0.018,0.018]);
});
it("place une poignée sourcée en trois pièces natives, sans modifier le débit de la façade",()=>{
  const p=poserPanneau(fabriquer(),repere,{longueur:0.6,largeur:0.4,epaisseur:0.02});
  if(!p.ok)throw Error(p.erreur);
  const r=poserPoigneeNative(p.modele,p.occurrence,{x:{debut:0,fin:0.6},z:{debut:0,fin:0.4}},
    {reference,matiere:"p",entraxe:0.101,position:"centree",retrait:0.02,largeurPied:0.008,hauteurPied:0.008,projection:0.025,hauteurBarre:0.01,epaisseurBarre:0.007});
  if(!r.ok)throw Error(r.motif);
  expect(Object.keys(contexte(r.modele,r.occurrence).occurrences)).toHaveLength(3);
  expect(listeDebitPanneaux(r.modele).reduce((a,b)=>a+b.nombre,0)).toBe(1);
});
