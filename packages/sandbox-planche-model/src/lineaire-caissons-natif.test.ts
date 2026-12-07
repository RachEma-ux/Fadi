import { expect, it } from "vitest";
import { contexte, modeleVide, modifierAnnotations, volume } from "./geometrie-libre.js";
import { listeDebitPanneaux } from "./debit-panneaux.js";
import { poserLineaireNatif } from "./lineaire-caissons-natif.js";
import { v3 } from "./vecteur.js";
it("produit deux caissons et un plateau continu, avec source propre pour chaque largeur",()=>{
  const m=modifierAnnotations(modeleVide(),a=>{a.materiaux.p={id:"p",nom:"Panneau",couleur:"#aaa"};}).modele;
  const reference={id:"emprise",version:3,source:"Fiche de recette"};
  const r=poserLineaireNatif(m,{a:v3(0,0,0),b:v3(0,1,0)},{cotes:{jeu:0.02,seuilFileur:0.03},refs:[{largeur:0.48,ref:reference}],
    module:{hauteur:0.8,profondeur:0.6,epaisseur:0.019,fond:{mode:"rapporte",epaisseur:0.006},colonnes:{mode:"egale",nombre:1},rangees:{mode:"egale",nombre:1}},
    matiere:{id:"p",version:1,reference:"P",source:"Catalogue"},pieces:{plateau:{epaisseur:0.025,profondeur:0.62},plinthe:{epaisseur:0.015,hauteur:0.1},corniche:{epaisseur:0.018,hauteur:0.035}},epaisseurFileur:0.019});
  if(!r.ok)throw Error(r.motif);
  expect(r.alerteSeuil).toBe(true);
  expect(Object.keys(contexte(r.modele,r.occurrence).occurrences)).toHaveLength(7);
  const profils=Object.values(r.modele.definitions).flatMap(d=>d.piece?[d.piece]:[]);
  expect(profils.map(p=>p.designation).sort()).toEqual(["Corniche continue","Plinthe continue"]);
  expect(listeDebitPanneaux(r.modele).reduce((a,b)=>a+b.nombre,0)).toBe(13);
  expect(Object.values(r.modele.definitions).filter(d=>d.donnees?.["bois-lineaire"]?.reference===reference)).toHaveLength(2);
});

it("coupe réellement un fileur de niche et l’ouverture de l’équipement dans le plan de travail",()=>{
  const m=modifierAnnotations(modeleVide(),a=>{a.materiaux.p={id:"p",nom:"Panneau",couleur:"#aaa"};}).modele;
  const reference={id:"emprise",version:3,source:"Fiche de recette"};
  const r=poserLineaireNatif(m,{a:v3(0,0,0),b:v3(1.2,0,0)},
    {cotes:{jeu:0.02,seuilFileur:0.01},refs:[{largeur:0.48,ref:reference}],
      module:{hauteur:0.8,profondeur:0.6,epaisseur:0.019,fond:{mode:"rapporte",epaisseur:0.006},colonnes:{mode:"egale",nombre:1},rangees:{mode:"egale",nombre:1}},
      matiere:{id:"p",version:1,reference:"P",source:"Catalogue"},epaisseurFileur:0.02,
      niche:{largeurArriere:1.05,deportGaucheArriere:0.07,profondeur:0.6},
      pieces:{plateau:{epaisseur:0.03,profondeur:0.65,reserves:[{x:0.2,y:0.13,largeur:0.4,profondeur:0.35}]}}});
  if(!r.ok)throw Error(r.motif);
  const enfants=Object.values(contexte(r.modele,r.occurrence).occurrences);
  const plateau=enfants.find(o=>r.modele.definitions[o.definition]?.nom==="Plan de travail")!;
  expect(volume(r.modele,plateau.id)).toBeCloseTo((1.2*0.65-0.4*0.35)*0.03,8);
  const gauche=enfants.find(o=>r.modele.definitions[o.definition]?.nom==="Fileur gauche de niche")!;
  const g=r.modele.definitions[gauche.definition]!;
  // 0,07 m déport de rive + 0,035 m de jeu continu réparti de chaque côté.
  const devant=0.07+0.035, derriere=devant-0.07*0.02/0.6;
  expect(volume(r.modele,gauche.id)).toBeCloseTo((devant+derriere)/2*0.02*0.8,8);
  expect(g.panneau?.epaisseur).toBe(0.02);
});

it("refuse des réservations superposées au lieu de produire un plateau non-manifold", async()=>{
  const { contourReservations }=await import("./panneaux-decoupes-bois.js");
  expect(contourReservations(1,1,[{x:0.2,y:0.2,largeur:0.3,profondeur:0.3},{x:0.4,y:0.3,largeur:0.5,profondeur:0.3}])).toBeNull();
});
