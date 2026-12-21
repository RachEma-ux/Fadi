import { expect, it } from "vitest";
import { contexte, modeleVide, volume } from "./geometrie-libre.js";
import { poserPanneau } from "./panneaux-bois.js";
import { percerPanneauBois } from "./quincaillerie-percages-natif.js";
import { v3 } from "./vecteur.js";
it("perce un panneau natif, mesure la matière retirée et garde le rayon analytique",()=>{
  const r=poserPanneau(modeleVide(),{origine:v3(0,0,0),x:v3(1,0,0),y:v3(0,1,0),z:v3(0,0,1)},
    {longueur:0.8,largeur:0.6,epaisseur:0.02});
  if(!r.ok)throw Error(r.erreur);
  const x=0.12,y=0.14,diametre=0.018,profondeur=0.011;
  const a=percerPanneauBois(r.modele,r.occurrence,
    {ref:{id:"test",source:"Fiche",version:2},genre:"charniere",percages:[{x,y,diametre,profondeur}]},
    {source:"saisie",axe:"xy",pas:0.054,origine:{x,y}});
  if(!a.ok)throw Error(a.motif);
  expect(a.montage.percages[0]?.diametre).toBe(diametre);
  expect(Object.values(contexte(a.modele,r.occurrence).courbes).some(c=>c.genre==="cercle"&&Math.abs(c.rayon-diametre/2)<1e-7)).toBe(true);
  expect(volume(a.modele,r.occurrence)).toBeCloseTo(0.8*0.6*0.02-Math.PI*(diametre/2)**2*profondeur,7);
});
