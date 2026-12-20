import { expect, it } from "vitest";
import {
  ajouterNiveau, modifierDalle, modifierSolFini, modeleVide, poserDalle, poserObjetEscalierV2, proposerTremieFormeEscalier, v3,
} from "@parcours/sandbox-planche-model";
import { chargerBooleens } from "./booleens-manifold";

const ok=<T extends {ok:boolean}>(r:T):Extract<T,{ok:true}>=>{if(!r.ok)throw Error(JSON.stringify(r));return r as Extract<T,{ok:true}>;};

it("F07.4 : union Manifold en L, aucune écriture au stade de l'aperçu, refus d'une dalle ambiguë",async()=>{
  const r0=ok(ajouterNiveau(modeleVide(),{nom:"RDC",altitude:0,hauteur:3}));
  const r1=ok(ajouterNiveau(r0.modele,{nom:"R+1",altitude:3,hauteur:3}));
  const m0=ok(modifierSolFini(ok(modifierSolFini(r1.modele,r0.id,.08)).modele,r1.id,.08)).modele;
  const pas=[v3(0,0,0),v3(6,0,0),v3(6,4,0),v3(0,4,0)];
  const dalle=ok(poserDalle(m0,pas,[],{epaisseur:.22,usage:"plancher",decalage:0},m0.annotations!.niveaux![r1.id]!));
  const m=ok(poserObjetEscalierV2(dalle.modele,{type:"l",sens:"gauche",contremarchesAvantPalier:6,hauteurM:3,
    largeurM:.92,contremarches:14,gironM:.22,epaisseurM:.10,contexte:"interieur",materiau:"autre"},
    {depart:r0.id,arrivee:r1.id,xM:.6,yM:.6,angleRad:0},2));
  const plans=(await chargerBooleens()).plans!;
  const p=proposerTremieFormeEscalier(m.modele,m.occurrence,plans);
  expect(p.etat).toBe("a-confirmer");
  if(p.etat!=="a-confirmer")return;
  expect(p.dalle).toBe(dalle.id);
  expect(p.contour.length).toBeGreaterThan(4);
  expect(m.modele.annotations?.dalles?.[dalle.id]?.tremies).toHaveLength(0);
  const perce=ok(modifierDalle(m.modele,dalle.id,{tremies:[p.contour]})).modele;
  expect(proposerTremieFormeEscalier(perce,m.occurrence,plans)).toEqual({etat:"deja-percee",dalle:dalle.id});
  const seconde=ok(poserDalle(m.modele,pas,[],{epaisseur:.2,usage:"plancher",decalage:0},m0.annotations!.niveaux![r1.id]!));
  expect(proposerTremieFormeEscalier(seconde.modele,m.occurrence,plans)).toMatchObject({etat:"indisponible"});
});
