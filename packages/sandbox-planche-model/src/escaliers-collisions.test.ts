import { describe, expect, it, vi } from "vitest";
import { oublierDalle, poserDalle } from "./dalles.js";
import { empreintePlanche, lireModelePlanche } from "./delta.js";
import { poserEscalier } from "./escaliers.js";
import { controlerCollisionEscalier, preparerControleVolee } from "./escaliers-collisions.js";
import { ajouterRectangle, contexte, copier, deplacer, deplacerVersContexte, estSolide, grouperVide, inverserFace, inverserFaces, masquerEntites, modeleVide, pousserTirer, tourner, volume } from "./geometrie-libre.js";
import { ajouterNiveau, modifierSolFini } from "./niveaux.js";
import { v3 } from "./vecteur.js";

function ok<T extends { ok: boolean }>(r: T): Extract<T,{ ok: true }> {
  if (!r.ok) throw Error(JSON.stringify(r));
  return r as Extract<T,{ ok: true }>;
}
function jeu() {
  const a = ok(ajouterNiveau(modeleVide(),{ nom: "Bas", altitude: 1, hauteur: 3.2 }));
  const b = ok(ajouterNiveau(a.modele,{ nom: "Haut", altitude: 4.2, hauteur: 3 }));
  const sol = ok(modifierSolFini(ok(modifierSolFini(b.modele,a.id,0)).modele,b.id,0)).modele;
  const r = ok(poserEscalier(sol,v3(0,0,0),v3(4.2,0,0),
    { depart: a.id, arrivee: b.id, contremarches: 16, largeur: 1, paillasse: .18 }));
  return { m: r.modele, id: r.modele.annotations!.escaliers![r.id]!.occurrence };
}
const rect = (x: number,y: number,X: number,Y: number,z: number) =>
  [v3(x,y,z),v3(X,y,z),v3(X,Y,z),v3(x,Y,z)];
const pied = v3(.15,0,1.2);
function essai(contour: ReturnType<typeof rect>, epaisseur: number, trous: ReturnType<typeof rect>[] = []) {
  const { m,id } = jeu();
  const r = ok(poserDalle(m,contour,trous,{ epaisseur, decalage: 0, usage: null },null));
  const obstacle = r.modele.annotations!.dalles![r.id]!.occurrence;
  const avant = empreintePlanche(r.modele);
  const analyse = ok(controlerCollisionEscalier(r.modele,id,obstacle,pied));
  expect(empreintePlanche(r.modele)).toBe(avant);
  return analyse;
}

describe("Escalier et obstacle physique", () => {
  it("distingue la traversée et la hauteur locale contre cette dalle", () => {
    const r = essai(rect(-1,-1,5,1,3),.2);
    expect(r.etat).toBe("collision");
    expect(r.traversees.length).toBeGreaterThan(0);
    expect(ok(r.echappee).hauteurM).toBeCloseTo(1.6);
  });
  it("reconnaît une inclusion sans traversée dans les deux sens", () => {
    for (const r of [essai(rect(.1,-.1,.2,.1,1.17),.03),essai(rect(-2,-2,6,2,6),6)]) {
      expect(r.traversees).toEqual([]);
      expect(r.etat).toBe("collision");
    }
  });
  it("distingue contact, espace et échappée sans valeur réglementaire", () => {
    expect(essai(rect(.05,-.1,.22,.1,1.4),.2).etat).toBe("contact");
    const r = essai(rect(.05,-.1,.22,.1,1.401),.2);
    expect(r.etat).toBe("separes");
    expect(ok(r.echappee).hauteurM).toBeCloseTo(.001);
  });
  it("garde le vide d’une trémie", () => {
    const r = essai(rect(-2,-2,6,2,3),.2,[rect(-1,-1,5,1,3)]);
    expect(r.etat).toBe("separes");
    expect(r.echappee).toMatchObject({ erreur: "non-evaluee" });
  });
  it("ne conclut pas à la séparation sans obstacle", () => {
    const { m,id } = jeu();
    expect(controlerCollisionEscalier(m,id,"absent")).toMatchObject({ erreur: "non-evaluee" });
  });
});

import { poserMurs } from "./murs.js";
import * as moteur from "./intersections-extensions.js";

it("contrôle un mur relu et refuse une traversée tronquée", () => {
  const { m,id } = jeu();
  const r = ok(poserMurs(m,[[v3(1,-2,0),v3(1,2,0)]],{ reference: "axe", epaisseur: .2, hauteur: 4 }));
  const mur = r.modele.annotations!.murs![r.ids[0]!]!.occurrence;
  const relu = lireModelePlanche(JSON.parse(JSON.stringify(r.modele)))!;
  const analyse = ok(controlerCollisionEscalier(relu,id,mur));
  expect(analyse.etat).toBe("collision");
  expect(analyse.echappee).toMatchObject({ erreur: "non-evaluee" });
  const calcul = vi.spyOn(moteur,"collisionsEntreObjets").mockReturnValueOnce({ collisions: [], tronque: true });
  try {
    expect(controlerCollisionEscalier(relu,id,mur)).toMatchObject({ erreur: "non-evaluee", motif: "contrôle tronqué" });
  } finally { calcul.mockRestore(); }
});

it("refuse une face seule puis détecte le poteau extrudé, sans modifier le modèle initial", () => {
  const { m,id } = jeu();
  const g = grouperVide(m,{ nom: "Poteau" });
  const o = { dans: g.occurrence };
  const plan = ajouterRectangle(g.modele,v3(.9,-.1,0),v3(.2,0,0),v3(0,.2,0),o).modele;
  const f = Object.values(contexte(plan,o.dans).faces)[0]!;
  expect(controlerCollisionEscalier(plan,id,o.dans)).toMatchObject({ erreur: "non-evaluee" });
  const poteau = pousserTirer(plan,f.id,4*Math.sign(f.normale.z),o).modele;
  expect(ok(controlerCollisionEscalier(poteau,id,o.dans)).etat).toBe("collision");
  expect(m.racine.occurrences[o.dans]).toBeUndefined();
});

import { poserObjetEscalierV2 } from "./objet-escalier-v2.js";
import { appliquerTremiesEscalier, previsualiserTremiesEscalier } from "./escaliers-tremies.js";
import { appliquerDeltaPlanche } from "./delta.js";

it("recalcule le contact après percement confirmé et la collision après annulation", () => {
  const { m,id } = jeu();
  const niveau = ok(ajouterNiveau(m,{ nom: "Intermédiaire", altitude: 2.5, hauteur: 1.5 }));
  const r = ok(poserDalle(niveau.modele,rect(-1,-1,5,1,2.5),[],{ epaisseur: .2, decalage: 0, usage: null },
    niveau.modele.annotations!.niveaux![niveau.id]!));
  const etat = (modele: typeof m) => ok(controlerCollisionEscalier(modele,id,modele.annotations!.dalles![r.id]!.occurrence)).etat;
  expect(etat(r.modele)).toBe("collision");
  const { apercu } = ok(previsualiserTremiesEscalier(r.modele,{ occurrence: id,
    cibles: [{ dalle: r.id, action: "percer", trace: "empreinte" }] }));
  const perce = ok(appliquerTremiesEscalier(r.modele,apercu,true));
  expect(etat(perce.modele)).toBe("contact");
  const retour = appliquerDeltaPlanche(perce.modele,perce.annulation)!;
  expect(etat(retour)).toBe("collision");
  expect(empreintePlanche(retour)).toBe(empreintePlanche(r.modele));
});

it.each([.2,-.2])("mesure l'échappée sous une sous-face inclinée de %s rad, à la verticale de la marche", angle => {
  const { m,id } = jeu();
  const g = grouperVide(m,{ nom: "Rampant" }), o = { dans: g.occurrence };
  const plan = ajouterRectangle(g.modele,v3(-1,-1,4),v3(5,0,0),v3(0,2,0),o).modele;
  const f = Object.values(contexte(plan,o.dans).faces)[0]!;
  const rampant = pousserTirer(plan,f.id,.2*Math.sign(f.normale.z),o).modele;
  // Pivot sur la sous-face, à 1 m du pied : elle y passe à 4 m ∓ tan(angle) × 1 m.
  const incline = tourner(rampant,[o.dans],v3(1.15,0,4),v3(0,1,0),angle).modele;
  const r = ok(controlerCollisionEscalier(incline,id,o.dans,pied));
  expect(ok(r.echappee).hauteurM).toBeCloseTo(4+Math.tan(angle)-1.2);
});

it.each(["l","u","balance","palier"] as const)("contrôle en coordonnées monde les solides V2 de %s", type => {
  const { m } = jeu();
  const { depart, arrivee } = Object.values(m.annotations!.escaliers!)[0]!;
  const r = ok(poserObjetEscalierV2(m,{ type, sens: "gauche", hauteurM: 3.2, contremarches: 16,
    gironM: .30, largeurM: 1, epaisseurM: .10, materiau: "bois", contexte: "interieur" },
    { depart, arrivee, xM: 10, yM: -4, angleRad: Math.PI/2 },2));
  for (const z of [2.45,5]) {
    const d = ok(poserDalle(r.modele,rect(4,-10,17,3,z),[],{ epaisseur: .23, decalage: 0, usage: null },null));
    const analyse = ok(controlerCollisionEscalier(d.modele,r.occurrence,d.modele.annotations!.dalles![d.id]!.occurrence));
    expect(analyse.etat).toBe(z === 5 ? "separes" : "collision");
  }
});

it("refuse une enveloppe fermée à face inversée au lieu de transformer le contact en collision", () => {
  const { m,id } = jeu();
  const d = ok(poserDalle(m,rect(.05,-.1,.22,.1,1.4),[],{ epaisseur: .2, decalage: 0, usage: null },null));
  const obstacle = d.modele.annotations!.dalles![d.id]!.occurrence;
  const libre = oublierDalle(d.modele,d.id);
  expect(ok(controlerCollisionEscalier(libre,id,obstacle)).etat).toBe("contact");
  const c = contexte(libre,obstacle);
  const bas = Object.values(c.faces).find(f => f.exterieur.every(s => Math.abs(c.sommets[s]!.position.z-1.2)<1e-9))!;
  const inverse = inverserFace(libre,bas.id,{ dans: obstacle }).modele;
  const relu = lireModelePlanche(JSON.parse(JSON.stringify(inverse)))!;
  expect(estSolide(relu,obstacle)).toBe(true);
  expect(contexte(relu,obstacle).sommets).toEqual(c.sommets);
  const avant = empreintePlanche(relu);
  expect(controlerCollisionEscalier(relu,id,obstacle)).toMatchObject({
    erreur: "non-evaluee", motif: expect.stringContaining("orientation"),
  });
  expect(empreintePlanche(relu)).toBe(avant);
});

it("lit les deux couches natives et refuse de conclure avec une couche masquée", () => {
  const { m,id } = jeu();
  const couches = [{ nom: null, epaisseur: .1 },{ nom: null, epaisseur: .1 }];
  const r = ok(poserMurs(m,[[v3(1,-2,0),v3(1,2,0)]],{ reference: "axe", epaisseur: .2, hauteur: 4, couches }));
  const mur = r.modele.annotations!.murs![r.ids[0]!]!.occurrence;
  const relu = lireModelePlanche(JSON.parse(JSON.stringify(r.modele)))!;
  const avant = empreintePlanche(relu);
  const analyse = ok(controlerCollisionEscalier(relu,id,mur));
  expect(analyse.etat).toBe("collision");
  expect(analyse.traversees[0]!.segments).toHaveLength(16);
  expect(empreintePlanche(relu)).toBe(avant);
  const ids = Object.keys(contexte(relu,mur).occurrences);
  expect(ids).toHaveLength(2);
  const masque = masquerEntites(relu,[ids[0]!],{ dans: mur }).modele;
  expect(controlerCollisionEscalier(masque,id,mur)).toMatchObject({ erreur: "non-evaluee" });
});

it.each([[.6,"contact"],[.7,"separes"]] as const)("mur en couches parallèle à y = %s", (y,etat) => {
  const { m,id } = jeu();
  const couches = [{ nom: null, epaisseur: .1 },{ nom: null, epaisseur: .1 }];
  const r = ok(poserMurs(m,[[v3(-1,y,0),v3(5,y,0)]],{ reference: "axe", epaisseur: .2, hauteur: 5, couches }));
  const mur = r.modele.annotations!.murs![r.ids[0]!]!.occurrence;
  expect(ok(controlerCollisionEscalier(r.modele,id,mur)).etat).toBe(etat);
});

it("refuse une coque inversée même si une autre coque éloignée domine le volume signé", () => {
  const { m,id } = jeu();
  const d = ok(poserDalle(m,rect(.05,-.1,.22,.1,1.4),[],{ epaisseur: .2, decalage: 0, usage: null },null));
  const obstacle = d.modele.annotations!.dalles![d.id]!.occurrence;
  const libre = oublierDalle(d.modele,d.id);
  const petite = Object.keys(contexte(libre,obstacle).faces);
  const o = { dans: obstacle };
  const plan = ajouterRectangle(libre,v3(10,10,0),v3(2,0,0),v3(0,2,0),o).modele;
  const f = Object.values(contexte(plan,obstacle).faces).find(f => !petite.includes(f.id))!;
  const double = pousserTirer(plan,f.id,2*Math.sign(f.normale.z),o).modele;
  expect(ok(controlerCollisionEscalier(double,id,obstacle))).toMatchObject({ etat: "contact", traversees: [] });
  const inverse = inverserFaces(double,petite,o).modele;
  const relu = lireModelePlanche(JSON.parse(JSON.stringify(inverse)))!;
  expect(estSolide(relu,obstacle)).toBe(true);
  const avant = empreintePlanche(relu);
  expect(controlerCollisionEscalier(relu,id,obstacle)).toMatchObject({
    erreur: "non-evaluee", motif: expect.stringContaining("orientation"),
  });
  expect(empreintePlanche(relu)).toBe(avant);
});

it.each([
  { y: .6, z: 0, etat: "contact" },
  { y: .05, z: 5, etat: "separes" },
])("garde le chemin du mur ciblé après rangement de sa copie à +10 m (y = $y)", ({ y,z,etat }) => {
  const { m,id } = jeu();
  const groupe = grouperVide(m);
  const couches = [{ nom: null, epaisseur: .1 },{ nom: null, epaisseur: .1 }];
  const r = ok(poserMurs(groupe.modele,[[v3(-1,y,z),v3(5,y,z)]],{ reference: "axe", epaisseur: .2, hauteur: 5, couches }));
  const mur = r.modele.annotations!.murs![r.ids[0]!]!.occurrence;
  const copie = copier(r.modele,[mur],v3(0,10,0)).modele;
  const autre = Object.keys(copie.racine.occurrences).find(k => !r.modele.racine.occurrences[k])!;
  expect(copie.racine.occurrences[autre]!.definition).toBe(copie.racine.occurrences[mur]!.definition);
  const reference = ok(controlerCollisionEscalier(copie,id,mur,pied));
  expect(reference.etat).toBe(etat);
  if (z) expect(ok(reference.echappee).hauteurM).toBeCloseTo(z-pied.z);
  const range = deplacerVersContexte(copie,[autre],groupe.occurrence).modele;
  const relu = lireModelePlanche(JSON.parse(JSON.stringify(range)))!;
  const avant = empreintePlanche(relu);
  expect(controlerCollisionEscalier(relu,id,mur,pied)).toEqual(reference);
  expect(empreintePlanche(relu)).toBe(avant);
});

describe("Coques imbriquées de l’obstacle", () => {
  function temoin() {
    const { m,id } = jeu();
    const g = grouperVide(m);
    const obstacle = g.occurrence, o = { dans: obstacle };
    function boite(source: typeof m, coin: ReturnType<typeof v3>, x: number, y: number, z: number) {
      const avant = contexte(source,obstacle).faces;
      const plan = ajouterRectangle(source,coin,v3(x,0,0),v3(0,y,0),o).modele;
      const f = Object.values(contexte(plan,obstacle).faces).find(f => !avant[f.id])!;
      const modele = pousserTirer(plan,f.id,z*Math.sign(f.normale.z),o).modele;
      const faces = Object.keys(contexte(modele,obstacle).faces).filter(k => !avant[k]);
      expect(faces).toHaveLength(6);
      return { modele, faces };
    }
    const enveloppe = boite(g.modele,v3(-3,-3,-1),10,6,8);
    const interieur = boite(enveloppe.modele,v3(-1,-1.5,0),6.5,3,5);
    const creux = inverserFaces(interieur.modele,interieur.faces,o).modele;
    return { id, obstacle, boite, vide: g.modele, creux, incoherent: interieur.modele };
  }

  it("distingue après import deux coques à distance puis en contact sur une arête verticale", () => {
    const { id,obstacle,boite,vide } = temoin();
    const premiere = boite(vide,v3(12,12,0),2,2,5);
    const seconde = boite(premiere.modele,v3(16,16,0),2,2,5);
    const json = JSON.parse(JSON.stringify(seconde.modele));
    const distant = lireModelePlanche(json)!;
    expect(estSolide(distant,obstacle)).toBe(true);
    expect(ok(controlerCollisionEscalier(distant,id,obstacle)).etat).toBe("separes");

    // Conserver les identifiants distincts de l’import, sans soudure des sommets.
    const avant = contexte(premiere.modele,obstacle).sommets;
    const sommets = Object.values(contexte(json,obstacle).sommets);
    expect(sommets).toHaveLength(16);
    for (const s of sommets) {
      if (!avant[s.id]) Object.assign(s.position,{ x: s.position.x-2, y: s.position.y-2 });
    }
    const contact = lireModelePlanche(json)!;
    expect(estSolide(contact,obstacle)).toBe(true);
    expect(Object.keys(contexte(contact,obstacle).sommets)).toHaveLength(16);
    expect(controlerCollisionEscalier(contact,id,obstacle)).toMatchObject({
      ok: false, erreur: "non-evaluee", motif: "contact ou intersection entre coques",
    });
  });

  it("sépare l’escalier de la matière dans une cavité fermée après relecture", () => {
    const { id,obstacle,creux } = temoin();
    const relu = lireModelePlanche(JSON.parse(JSON.stringify(creux)))!;
    expect(estSolide(relu,obstacle)).toBe(true);
    expect(Object.keys(contexte(relu,obstacle).faces)).toHaveLength(12);
    expect(volume(relu,obstacle)).toBeCloseTo(382.5);
    const avant = empreintePlanche(relu);
    const r = ok(controlerCollisionEscalier(relu,id,obstacle,pied));
    expect(r.etat).toBe("separes");
    expect(r.traversees).toEqual([]);
    expect(ok(r.echappee).hauteurM).toBeCloseTo(3.8);
    expect(empreintePlanche(relu)).toBe(avant);
  });

  it("refuse deux coques imbriquées orientées dans le même sens", () => {
    const { id,obstacle,incoherent } = temoin();
    expect(controlerCollisionEscalier(incoherent,id,obstacle)).toMatchObject({
      erreur: "non-evaluee", motif: expect.stringContaining("orientation"),
    });
  });

  it.each([
    { cas: "traverse", decalage: 0 },
    { cas: "touche", decalage: -.3 },
  ])("distingue une coque qui $cas la paroi de la cavité d’une orientation incohérente", ({ decalage }) => {
    const { id,obstacle,creux,boite } = temoin();
    const coupe = boite(creux,v3(5.2,-.1,2),.6,.2,.4);
    const modele = decalage ? deplacer(coupe.modele,coupe.faces,v3(decalage,0,0),{ dans: obstacle }).modele : coupe.modele;
    expect(estSolide(modele,obstacle)).toBe(true);
    expect(controlerCollisionEscalier(modele,id,obstacle)).toMatchObject({
      ok: false, erreur: "non-evaluee", motif: "contact ou intersection entre coques",
    });
  });

  it("détecte la matière réintroduite dans la cavité au deuxième niveau", () => {
    const { id,obstacle,creux,boite } = temoin();
    const ilot = boite(creux,v3(.1,-.1,1.14),.1,.2,.03);
    const r = ok(controlerCollisionEscalier(ilot.modele,id,obstacle));
    expect(r.etat).toBe("collision");
    expect(r.traversees).toEqual([]);
  });
});

describe("contrôle de toute la volée", () => {
  const poser = (modele: ReturnType<typeof jeu>["m"], contour: ReturnType<typeof rect>, epaisseur = .2) => {
    const r = ok(poserDalle(modele,contour,[],{ epaisseur, decalage: 0, usage: null },null));
    return { modele: r.modele, id: r.modele.annotations!.dalles![r.id]!.occurrence };
  };
  // Escalier droit : 15 marches de 0,28 m, contremarches de 0,20 m, départ à 1 m.
  it("trouve le minimum hors de la ligne de foulée, à la marche la plus haute sous l'objet", () => {
    const { m,id } = jeu();
    // Objet sur le seul bord de la volée (y de 0,40 à 0,60) : la foulée (y = 0) ne passe pas dessous.
    const d = poser(m,rect(0,.4,1,.6,5));
    const avant = empreintePlanche(d.modele);
    const r = ok(preparerControleVolee(d.modele,id)).controler(d.id);
    // Sous-face à 4,80 m ; marche 4 (x de 0,84 à 1,12) à 1,80 m.
    expect(r).toMatchObject({ rapport: "separes", marches: { de: { rang: 4, role: "marche" }, a: { rang: 4 } } });
    expect(r.hauteurM).toBeCloseTo(3);
    expect(empreintePlanche(d.modele)).toBe(avant);
  });
  it("ne compte pas la marche dont l'objet ne touche que le bord en plan", () => {
    const { m,id } = jeu();
    const d = poser(m,rect(0,-1,.84,1,5));
    const r = ok(preparerControleVolee(d.modele,id)).controler(d.id);
    expect(r.marches?.a.rang).toBe(3);
    expect(r.hauteurM).toBeCloseTo(3.2);
  });
  it("mesure le point bas d'une sous-face inclinée, pas le milieu de la marche", () => {
    const { m,id } = jeu();
    const g = grouperVide(m,{ nom: "Rampant" }), o = { dans: g.occurrence };
    const plan = ajouterRectangle(g.modele,v3(0,-1,4),v3(.2,0,0),v3(0,2,0),o).modele;
    const f = Object.values(contexte(plan,o.dans).faces)[0]!;
    const incline = tourner(pousserTirer(plan,f.id,.2*Math.sign(f.normale.z),o).modele,[o.dans],v3(0,0,4),v3(0,1,0),.2).modele;
    const r = ok(preparerControleVolee(incline,id)).controler(o.dans);
    // La sous-face descend de 0,20 × sin(0,2) à son extrémité ; l'objet entier reste au-dessus de la marche 1.
    expect(r.hauteurM).toBeCloseTo(4-.2*Math.sin(.2)-1.2);
  });
  it("liste traversée et contact avec leurs marches, sans hauteur ; un objet au-dessous n'a pas de hauteur", () => {
    const { m,id } = jeu();
    const traverse = poser(m,rect(-1,-1,5,1,3)), contact = poser(m,rect(.05,-.1,.22,.1,1.4)), sous = poser(m,rect(-1,-1,5,1,.5));
    const lire = (d: typeof sous) => ok(preparerControleVolee(d.modele,id)).controler(d.id);
    expect(lire(traverse)).toMatchObject({ rapport: "collision", hauteurM: null });
    expect(lire(contact)).toMatchObject({ rapport: "contact", hauteurM: null, marches: { de: { rang: 1 }, a: { rang: 1 } } });
    expect(lire(sous)).toMatchObject({ rapport: "separes", hauteurM: null, marches: null });
  });
  it("lit un objet dont le calque est verrouillé", () => {
    const { m,id } = jeu();
    const d = poser(m,rect(0,-1,1,1,5));
    const o = d.modele.racine.occurrences[d.id]!;
    const verrou = { ...d.modele, racine: { ...d.modele.racine, occurrences: { ...d.modele.racine.occurrences, [d.id]: { ...o, balise: "b" } } },
      annotations: { ...d.modele.annotations!, balises: { b: { id: "b", nom: "Calque", visible: true, verrouillee: true } } } } as unknown as typeof m;
    expect(ok(preparerControleVolee(verrou,id)).controler(d.id).hauteurM).toBeCloseTo(3);
  });
  const v2 = (p: object) => {
    const { m } = jeu();
    const { depart, arrivee } = Object.values(m.annotations!.escaliers!)[0]!;
    const r = ok(poserObjetEscalierV2(m,{ hauteurM: 3.2, contremarches: 16, gironM: .25, largeurM: 1, epaisseurM: .1, materiau: "bois", contexte: "interieur", ...p } as Parameters<typeof poserObjetEscalierV2>[1],
      { depart, arrivee, xM: 10, yM: -4, angleRad: .3 },2));
    return ok(preparerControleVolee(r.modele,r.occurrence)).entreVolees();
  };
  it.each(["l","u","balance","palier"])("ne prend jamais une marche voisine pour une volée du dessus : %s", type => {
    expect(v2({ type, sens: "gauche" })).toMatchObject({ rapport: "separes", hauteurM: null });
  });
  it("mesure un hélicoïdal de plus d'un tour contre lui-même, sans faux contact", () => {
    const court = v2({ type: "helicoidal", rayonInterieurM: .35, sens: "droite", gironM: .30, degagementEntreToursM: 2 });
    const tour = v2({ type: "helicoidal", rayonInterieurM: .10, sens: "droite", gironM: .20, degagementEntreToursM: 1.5, largeurM: .6 });
    expect(court).toMatchObject({ rapport: "separes", hauteurM: null });
    // Foulée à 0,40 m : 12,57 marches par tour. La marche 13 (sous-face à 2,50 m) passe au-dessus de la marche 1 (0,20 m).
    expect(tour).toMatchObject({ rapport: "separes", marches: { de: { rang: 1 } } });
    expect(tour.hauteurM).toBeCloseTo(2.3);
  });
});
