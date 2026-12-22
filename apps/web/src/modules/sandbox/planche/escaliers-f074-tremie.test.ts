import { expect, it } from "vitest";
import {
  ajouterNiveau, appliquerTremiesEscalier, modifierDalle, modifierSolFini, modeleVide, percerTremieLiee, poserDalle, poserObjetEscalierV2, previsualiserTremiesEscalier, proposerTremieFormeEscalier, v3,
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
  // Revue de A sur #890 : une ouverture indépendante au même contour est signalée, pas « déjà percée ».
  const independante=ok(modifierDalle(m.modele,dalle.id,{tremies:[p.contour]})).modele;
  expect(proposerTremieFormeEscalier(independante,m.occurrence,plans)).toEqual({etat:"indisponible",raison:"ouverture-independante"});
  const perce=ok(percerTremieLiee(m.modele,dalle.id,p.contour,m.occurrence)).modele;
  expect(proposerTremieFormeEscalier(perce,m.occurrence,plans)).toEqual({etat:"deja-percee",dalle:dalle.id});
  const seconde=ok(poserDalle(m.modele,pas,[],{epaisseur:.2,usage:"plancher",decalage:0},m0.annotations!.niveaux![r1.id]!));
  expect(proposerTremieFormeEscalier(seconde.modele,m.occurrence,plans)).toMatchObject({etat:"indisponible"});
});

it("F07.4 P3 : union Manifold des formes radiales ; l'hélicoïdal de plus d'un tour reste sans percement",async()=>{
  const plans=(await chargerBooleens()).plans!;
  const commun={largeurM:1,epaisseurM:.1,materiau:"bois",contexte:"interieur"} as const;
  const cas=[
    {h:3,attendu:"a-confirmer",p:{...commun,type:"courbe",trajetM:[[0,0],[3,0],[3,2]],fouleeM:.5,sens:"gauche",hauteurM:3,contremarches:16,gironM:.3}},
    {h:3,attendu:"a-confirmer",p:{...commun,type:"helicoidal",hauteurM:3,contremarches:16,gironM:.3,rayonInterieurM:.35,sens:"droite",degagementEntreToursM:2}},
    // Plus d'un tour : l'union des marches entoure le vide central ; un contour à trou n'est pas une trémie qualifiée.
    {h:4.8,attendu:"indisponible",p:{...commun,type:"helicoidal",hauteurM:4.8,contremarches:24,gironM:.32,rayonInterieurM:.35,sens:"droite",degagementEntreToursM:2}},
  ] as const;
  for(const {h,attendu,p} of cas){
    const r0=ok(ajouterNiveau(modeleVide(),{nom:"RDC",altitude:0,hauteur:h}));
    const r1=ok(ajouterNiveau(r0.modele,{nom:"R+1",altitude:h,hauteur:3}));
    const m0=ok(modifierSolFini(ok(modifierSolFini(r1.modele,r0.id,0)).modele,r1.id,0)).modele;
    const pas=[v3(-8,-8,0),v3(8,-8,0),v3(8,8,0),v3(-8,8,0)];
    const dalle=ok(poserDalle(m0,pas,[],{epaisseur:.22,usage:"plancher",decalage:0},m0.annotations!.niveaux![r1.id]!));
    const m=ok(poserObjetEscalierV2(dalle.modele,p,{depart:r0.id,arrivee:r1.id,xM:0,yM:0,angleRad:0},2));
    const q=proposerTremieFormeEscalier(m.modele,m.occurrence,plans);
    expect(q.etat).toBe(attendu);
    expect(m.modele.annotations?.dalles?.[dalle.id]?.tremies).toHaveLength(0);
    if(q.etat!=="a-confirmer"){expect(q).toMatchObject({raison:"tremie-invalide"});continue;}
    expect(q.contour.length).toBeGreaterThan(8);
    // Revue de A sur #890 : une ouverture indépendante au même contour est signalée, pas « déjà percée ».
    const independante=ok(modifierDalle(m.modele,dalle.id,{tremies:[q.contour]})).modele;
    expect(proposerTremieFormeEscalier(independante,m.occurrence,plans)).toEqual({etat:"indisponible",raison:"ouverture-independante"});
    const perce=ok(percerTremieLiee(m.modele,dalle.id,q.contour,m.occurrence)).modele;
    expect(proposerTremieFormeEscalier(perce,m.occurrence,plans)).toEqual({etat:"deja-percee",dalle:dalle.id});
  }
// Trois unions Manifold : 2,3 s seul, plus de 5 s (délai par défaut) quand plusieurs suites tournent ensemble.
},30_000);

it("F07.4 P3 : courbe sur tracé, dalle intermédiaire et dalle d’arrivée percées en un seul geste confirmé",async()=>{
  const plans=(await chargerBooleens()).plans!;
  const bas=ok(ajouterNiveau(modeleVide(),{nom:"RDC",altitude:0,hauteur:3}));
  const haut=ok(ajouterNiveau(bas.modele,{nom:"R+1",altitude:3,hauteur:3}));
  const milieu=ok(ajouterNiveau(haut.modele,{nom:"Entresol",altitude:1.5,hauteur:1.5}));
  const m0=ok(modifierSolFini(ok(modifierSolFini(milieu.modele,bas.id,0)).modele,haut.id,0)).modele;
  const pas=(z:number)=>[v3(-8,-8,z),v3(8,-8,z),v3(8,8,z),v3(-8,8,z)];
  const a=ok(poserDalle(m0,pas(0),[],{epaisseur:.2,usage:"plancher",decalage:0},m0.annotations!.niveaux![milieu.id]!));
  const b=ok(poserDalle(a.modele,pas(0),[],{epaisseur:.2,usage:"plancher",decalage:0},m0.annotations!.niveaux![haut.id]!));
  const m=ok(poserObjetEscalierV2(b.modele,{type:"courbe",trajetM:[[0,0],[3,0],[3,2]],fouleeM:.5,sens:"gauche",hauteurM:3,contremarches:16,gironM:.3,
    largeurM:1,epaisseurM:.1,materiau:"bois",contexte:"interieur"},{depart:bas.id,arrivee:haut.id,xM:0,yM:0,angleRad:0},2));
  const demande={occurrence:m.occurrence,cibles:[{dalle:a.id,action:"percer",trace:"empreinte"},{dalle:b.id,action:"percer",trace:"empreinte"}] as const};
  const {apercu}=ok(previsualiserTremiesEscalier(m.modele,demande,plans));
  expect(apercu.ouvertures).toHaveLength(2);
  expect(m.modele.annotations?.dalles?.[a.id]?.tremies).toHaveLength(0);
  const pose=ok(appliquerTremiesEscalier(m.modele,apercu,true,plans));
  expect(pose.modele.annotations?.dalles?.[a.id]?.tremies).toHaveLength(1);
  expect(pose.modele.annotations?.dalles?.[b.id]?.tremies).toHaveLength(1);
});
