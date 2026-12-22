/** Étages éclatés : chaque étage suit avec ses sols, ses locaux et ses cotes ; le modèle enregistré ne bouge pas. */
import { describe, expect, it } from "vitest";
import { GROUPE_TRAVERSANTS, type EtatEtagesEclates, analyserEtages, decalagesEtages, groupeDeLObjet, groupeDeLaCote, modeleEtagesEclates, placeDuGroupe, traceBaieEclatee } from "./etages-eclates.js";
import { type Modele, ajouterRectangle, grouper, modeleVide, modifierAnnotations, pousserTirer } from "./geometrie-libre.js";
import { poserBaie, traceBaie } from "./baies.js";
import { pointsCote } from "./cotes.js";
import { geometrieVisible } from "./inference.js";
import { creerLocal, tableauLocaux } from "./locaux.js";
import { ErreurL8, boiteMonde } from "./modelisation-l8.js";
import { mursDuModele, poserMurs } from "./murs.js";
import { rattacherAuNiveau } from "./niveaux.js";

const v3 = (x: number, y: number, z: number) => ({ x, y, z });
const ETAT: EtatEtagesEclates = { ecart: 3, deplacements: {}, traversants: "avec" };

/** Boîte groupée à la racine, rattachée à un niveau (ou à aucun). */
function boite(m0: Modele, x: number, z: number, h: number, niveau?: string): { m: Modele; id: string } {
  const avant = new Set(Object.keys(m0.racine.faces));
  const r = ajouterRectangle(m0, v3(x, 0, z), v3(1, 0, 0), v3(0, 1, 0)).modele;
  const f = Object.keys(r.racine.faces).find((k) => !avant.has(k))!;
  const p = pousserTirer(r, f, h).modele;
  const deja = new Set(Object.keys(m0.racine.occurrences));
  const g = grouper(p, Object.keys(p.racine.faces).filter((k) => !avant.has(k))).modele;
  const id = Object.keys(g.racine.occurrences).find((k) => !deja.has(k))!;
  const o = g.racine.occurrences[id]!;
  return { m: niveau ? { ...g, racine: { ...g.racine, occurrences: { ...g.racine.occurrences, [id]: { ...o, niveau } } } } : g, id };
}

/** Trois étages de 3 m : un objet et un local par étage, un ouvrage sur R+1 et R+2, un objet sans niveau. */
function immeuble() {
  let m = modifierAnnotations(modeleVide(), (a) => {
    a.niveaux["n0"] = { id: "n0", nom: "RDC", altitude: 0, hauteur: 3 };
    a.niveaux["n1"] = { id: "n1", nom: "R+1", altitude: 3, hauteur: 3 };
    a.niveaux["n2"] = { id: "n2", nom: "R+2", altitude: 6, hauteur: 3.4 };
  }).modele;
  const o: string[] = [];
  for (const [i, n] of ["n0", "n1", "n2"].entries()) {
    const b = boite(m, 0, 3 * i, 2, n);
    m = b.m;
    o.push(b.id);
  }
  const peau = boite(m, 5, 3, 6.4, "n1");
  const libre = boite(peau.m, 8, 0, 1);
  m = libre.m;
  const locaux: string[] = [];
  for (let i = 0; i < 3; i++) {
    const avant = new Set(Object.keys(m.racine.faces));
    m = ajouterRectangle(m, v3(0, 5, 3 * i), v3(4, 0, 0), v3(0, 3, 0)).modele;
    const r = creerLocal(m, Object.keys(m.racine.faces).find((k) => !avant.has(k))!, { numero: `L${i}`, nom: "Pièce" });
    if (!r.ok) throw new Error(r.erreur);
    m = r.modele;
    locaux.push(r.id);
  }
  return { m, o, peau: peau.id, libre: libre.id, locaux };
}

describe("étages éclatés", () => {
  it("lit les étages, les ouvrages sur plusieurs étages et ce qui n'a pas d'étage", () => {
    const { m, o, peau, libre, locaux } = immeuble();
    const a = analyserEtages(m);
    expect(a.etages.map((e) => [e.nom, e.objets])).toEqual([["RDC", 1], ["R+1", 2], ["R+2", 1]]);
    expect([...a.traversants]).toEqual([peau]);
    expect(a.objets.get(o[2]!)).toBe("n2");
    expect(a.objets.has(libre)).toBe(false);
    expect(a.sansEtage).toBe(1);
    expect(locaux.map((l) => a.locaux.get(l))).toEqual(["n0", "n1", "n2"]);
    expect(a.ecartInitial).toBe(3.4);
  });

  it("objets, sols et libellés d'un étage suivent ensemble ; le modèle reste identique octet pour octet", () => {
    const { m, o, peau, libre } = immeuble();
    const avant = JSON.stringify(m);
    const a = analyserEtages(m);
    const { modele } = modeleEtagesEclates(m, a, { ...ETAT, deplacements: { n1: v3(10, 2, 1) } });
    expect(JSON.stringify(m)).toBe(avant);
    expect(boiteMonde(modele, o[0]!)!.min).toEqual(boiteMonde(m, o[0]!)!.min);
    expect(boiteMonde(modele, o[1]!)!.min).toMatchObject({ x: 10, y: 2, z: 7 });
    expect(boiteMonde(modele, o[2]!)!.min.z).toBeCloseTo(12, 9);
    // L'ouvrage sur deux étages suit son étage, entier.
    expect(boiteMonde(modele, peau)!.min.z).toBeCloseTo(7, 9);
    expect(boiteMonde(modele, libre)!.min).toEqual(boiteMonde(m, libre)!.min);
    const [l0, l1, l2] = tableauLocaux(modele).lignes;
    const [r0, r1, r2] = tableauLocaux(m).lignes;
    expect(l0!.centre).toEqual(r0!.centre);
    expect(l1!.centre!.x - r1!.centre!.x).toBeCloseTo(10, 9);
    expect(l1!.centre!.z - r1!.centre!.z).toBeCloseTo(4, 9);
    expect(l2!.centre!.z - r2!.centre!.z).toBeCloseTo(6, 9);
    expect(l1!.surface).toBeCloseTo(r1!.surface!, 9);
    // Le local retrouve son niveau : la règle des libellés par étage continue de s'appliquer.
    expect([l0, l1, l2].map((l) => l!.niveau?.id)).toEqual(["n0", "n1", "n2"]);
  });

  it("rassemblé (écart nul, aucun déplacement) : la géométrie affichée est celle du modèle", () => {
    const { m } = immeuble();
    const g = geometrieVisible(modeleEtagesEclates(m, analyserEtages(m), { ...ETAT, ecart: 0 }).modele);
    expect(g).toEqual(geometrieVisible(m));
  });

  it("ouvrages sur plusieurs étages mis à part : un groupe de plus, à côté du dessin", () => {
    const { m, peau, o } = immeuble();
    const a = analyserEtages(m);
    const etat: EtatEtagesEclates = { ...ETAT, traversants: "a-part" };
    expect(groupeDeLObjet(a, etat, peau)).toBe(GROUPE_TRAVERSANTS);
    expect(groupeDeLObjet(a, etat, o[1]!)).toBe("n1");
    expect(decalagesEtages(a, etat).get(GROUPE_TRAVERSANTS)).toEqual(v3(a.largeur + 3, 0, 0));
    expect(placeDuGroupe(a, 3, "n2")).toEqual(v3(0, 0, 6));
  });

  it("la baie d'un mur suit ce mur, avec son étage comme mis à part", () => {
    const pose = poserMurs(immeuble().m, [[v3(0, 20, 3), v3(10, 20, 3)]], { epaisseur: 0.2, hauteur: 5.8, reference: "axe" });
    if (!pose.ok) throw new Error(pose.erreur);
    const baie = poserBaie(pose.modele, pose.ids[0]!, { genre: "porte", distance: 2, largeur: 0.9, hauteur: 2.1, allege: 0, main: "gauche", cote: "gauche", vantaux: 1 });
    if (!baie.ok) throw new Error(baie.erreur);
    const rattache = rattacherAuNiveau(baie.modele, mursDuModele(baie.modele).map((x) => x.occurrence), "n1");
    if (!("modele" in rattache)) throw new Error(rattache.erreur);
    const solFini = 0.1;
    // Sol fini déclaré : le seuil de la porte s'y pose, ce qui ne doit pas changer quand le mur est mis à part.
    const lie = modifierAnnotations(rattache.modele, (x) => { x.niveaux["n1"] = { ...x.niveaux["n1"]!, solFini }; }).modele;
    const mur = mursDuModele(lie)[0]!;
    const reel = traceBaie(lie, mur, mur.baies![0]!)!;
    const a = analyserEtages(lie);
    for (const traversants of ["avec", "a-part"] as const) {
      const etat: EtatEtagesEclates = { ...ETAT, traversants };
      const g = groupeDeLObjet(a, etat, mur.occurrence)!;
      expect(g).toBe(traversants === "avec" ? "n1" : GROUPE_TRAVERSANTS);
      const { decalages, modele } = modeleEtagesEclates(lie, a, etat);
      const vu = traceBaieEclatee(lie, mur, mur.baies![0]!, decalages.get(g))!;
      const d = decalages.get(g)!;
      expect(vu.battants[0]![0]).toEqual(v3(reel.battants[0]![0].x + d.x, reel.battants[0]![0].y, reel.battants[0]![0].z + d.z));
      // Le seuil dessiné reste au pied du mur dessiné.
      expect(vu.trou[0]!.z).toBeCloseTo(boiteMonde(modele, mur.occurrence)!.min.z + solFini, 9);
      // Contre-épreuve : relu dans la vue éclatée, le seuil se poserait sur le sol fini de l'étage, loin du mur mis à part.
      const relu = traceBaie(modele, mursDuModele(modele)[0]!, mur.baies![0]!)!;
      if (traversants === "a-part") expect(Math.abs(relu.trou[0]!.z - vu.trou[0]!.z)).toBeGreaterThan(1);
    }
  });

  it("une rampe ou une volée d'un seul étage suit le sien ; plus haute qu'un étage entier de plus, elle est sur plusieurs étages", () => {
    const { m: m0 } = immeuble();
    // La volée arrive sur la dalle du haut ; le mur double hauteur s'arrête sous la sienne.
    const volee = boite(m0, 12, 0, 3.2, "n0");
    const deux = boite(volee.m, 16, 0, 5.8, "n0");
    const a = analyserEtages(deux.m);
    expect(a.traversants.has(volee.id)).toBe(false);
    expect(groupeDeLObjet(a, ETAT, volee.id)).toBe("n0");
    expect(a.traversants.has(deux.id)).toBe(true);
    expect(groupeDeLObjet(a, { ...ETAT, traversants: "a-part" }, deux.id)).toBe(GROUPE_TRAVERSANTS);
  });

  it("une cote d'un étage le suit, une cote entre deux étages n'est pas montrée", () => {
    const { m: m0 } = immeuble();
    const m = modifierAnnotations(m0, (a) => {
      a.cotes["c1"] = { id: "c1", genre: "lineaire", a: v3(0, 0, 3), b: v3(1, 0, 3), position: v3(0, -1, 3) };
      a.cotes["c2"] = { id: "c2", genre: "lineaire", a: v3(0, 0, 0), b: v3(0, 0, 9), position: v3(-1, 0, 0) };
      a.cotes["c3"] = { id: "c3", genre: "lineaire", a: v3(0, 0, 0), b: v3(0, 0, 3), position: v3(-1, 0, 0) };
      a.cotes["c4"] = { id: "c4", genre: "niveau", point: v3(0, 0, 6), reference: "projet", position: v3(-1, 0, 6) };
      a.cotes["c5"] = { id: "c5", genre: "lineaire", a: v3(0, 0, -5), b: v3(1, 0, -5), position: v3(0, -1, -5) };
    }).modele;
    const a = analyserEtages(m);
    expect(Object.fromEntries([...a.cotes.keys()].map((c) => [c, groupeDeLaCote(a, ETAT, c)]))).toEqual({ c1: "n1", c2: "entre", c3: "n0", c4: "n2", c5: null });
    const c = modeleEtagesEclates(m, a, ETAT).modele.annotations!.cotes;
    expect(c["c1"]).toMatchObject({ a: v3(0, 0, 6), b: v3(1, 0, 6), position: v3(0, -1, 6) });
    expect(c["c2"]).toBeUndefined();
    expect(c["c3"]).toEqual(m.annotations!.cotes["c3"]);
    expect(c["c4"]).toMatchObject({ point: v3(0, 0, 12) });
    expect(c["c5"]).toEqual(m.annotations!.cotes["c5"]);
  });

  it("une cote associée suit l'objet qu'elle mesure, quelle que soit son altitude, et garde sa vraie valeur", () => {
    const { m: m0, o, peau, libre } = immeuble();
    // Arête verticale de l'objet, cotée par ses deux sommets.
    const cote = (m: Modele, objet: string) => {
      const d = m.definitions[m.racine.occurrences[objet]!.definition]!.contenu;
      const arete = Object.values(d.aretes).find((x) => d.sommets[x.a]!.position.z !== d.sommets[x.b]!.position.z)!;
      return { id: objet, genre: "lineaire" as const, chemin: [objet], sommets: [arete.a, arete.b] as const, a: v3(0, 0, 0), b: v3(0, 0, 1), position: v3(0, 0, 0) };
    };
    const m = modifierAnnotations(m0, (x) => { for (const id of [o[1]!, peau, libre]) x.cotes[id] = cote(m0, id); }).modele;
    const a = analyserEtages(m);
    for (const etat of [ETAT, { ...ETAT, traversants: "a-part" as const, deplacements: { n1: v3(10, 0, 0) } }]) {
      const vue = modeleEtagesEclates(m, a, etat).modele;
      for (const id of [o[1]!, peau, libre]) {
        const [vraie, montree] = [pointsCote(m, m.annotations!.cotes[id]!), pointsCote(vue, vue.annotations!.cotes[id]!)];
        expect(vraie.association, id).toBe("associee");
        const [b0, b1] = [boiteMonde(m, id)!.min, boiteMonde(vue, id)!.min];
        for (const k of ["a", "b"] as const) for (const axe of ["x", "y", "z"] as const) expect(montree[k][axe] - vraie[k][axe], `${id} ${k}.${axe}`).toBeCloseTo(b1[axe] - b0[axe], 9);
      }
    }
    // Sans étage, elle reste en place avec son objet ; mise à part, elle part avec l'ouvrage.
    expect(groupeDeLaCote(a, ETAT, libre)).toBeNull();
    expect(groupeDeLaCote(a, { ...ETAT, traversants: "a-part" }, peau)).toBe(GROUPE_TRAVERSANTS);
  });

  it("un texte à repère suit l'objet qu'il commente, même posé à l'altitude de l'étage du dessus", () => {
    const { m: m0, o } = immeuble();
    const m = modifierAnnotations(m0, (a) => {
      a.textes["t1"] = { id: "t1", genre: "repere", texte: "Mur", ancre: v3(0, 0, 6), position: v3(-1, 0, 6), entite: o[1]! };
      a.textes["t2"] = { id: "t2", genre: "repere", texte: "Libre", ancre: v3(0, 0, 6), position: v3(-1, 0, 6) };
    }).modele;
    const t = modeleEtagesEclates(m, analyserEtages(m), ETAT).modele.annotations!.textes;
    expect(t["t1"]).toMatchObject({ ancre: v3(0, 0, 9), position: v3(-1, 0, 9) });
    expect(t["t2"]).toMatchObject({ ancre: v3(0, 0, 12) });
  });

  it("sans niveau : aucun étage, écart non proposé ; un écart négatif est refusé", () => {
    const m = boite(modeleVide(), 0, 0, 2).m;
    const a = analyserEtages(m);
    expect(a.etages).toEqual([]);
    expect(a.ecartInitial).toBeNull();
    expect(a.sansEtage).toBe(1);
    expect(() => decalagesEtages(a, { ...ETAT, ecart: -1 })).toThrow(ErreurL8);
  });
});
