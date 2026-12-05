/**
 * Famille F07, lot 7 (point 110, options A) : profil d'architecture le long d'un chemin (sections balayées, élément
 * répété au pas), régénérable quand son chemin change.
 */
import { describe, expect, it } from "vitest";
import { appliquerDeltaPlanche, differencePlanche, lireModelePlanche } from "./delta.js";
import { poserDalle } from "./dalles.js";
import { modifierEscalier, poserEscalier } from "./escaliers.js";
import { ajouterRectangle, boiteOccurrence, deplacer, estSolide, grouper, modeleVide, volume, type Modele } from "./geometrie-libre.js";
import { ajouterNiveau, modifierSolFini } from "./niveaux.js";
import type { ContexteOutil } from "./outils/machine.js";
import { ERREUR_PROFIL_CHEMIN_PARAMETRES, MOTIFS_ERREUR_PROFIL_CHEMIN, machineProfilChemin } from "./outils/profil-chemin.js";
import {
  MAX_ELEMENTS_PROFIL,
  appuisElement,
  composantsRepetables,
  erreurParametresProfilChemin,
  estProfilChemin,
  modifierProfilChemin,
  nombreElementsProfil,
  poserProfilChemin,
  profilCheminDeOccurrence,
  profilCheminIntact,
  profilsCheminDuModele,
  repereProfilChemin,
  retirerProfilChemin,
  sectionPoseeChemin,
  suivreProfilsChemin,
  type ParametresProfilChemin,
  type SectionChemin,
} from "./profils-chemin.js";
import { v3 } from "./vecteur.js";

const ok = <T extends { ok: boolean }>(r: T): Extract<T, { ok: true }> => {
  if (!r.ok) throw new Error(JSON.stringify(r));
  return r as Extract<T, { ok: true }>;
};
const rect = (x: number, y: number, l: number, p: number, z = 0) => [v3(x, y, z), v3(x + l, y, z), v3(x + l, y + p, z), v3(x, y + p, z)];
/** Section saisie rectangulaire l × h (y = largeur, z = hauteur), coin bas gauche à l'origine. */
const carre = (l: number, h: number, designation = `${l * 1000}x${h * 1000}`, pose: SectionChemin["pose"] = "bas", hauteur = 0): SectionChemin => ({
  designation,
  section: { exterieur: [{ y: 0, z: 0 }, { y: l, z: 0 }, { y: l, z: h }, { y: 0, z: h }], trous: [] },
  source: { genre: "saisie" },
  pose,
  hauteur,
});
const P: ParametresProfilChemin = { sections: [carre(0.1, 0.05)], element: null };

/** Rez à 0 et étage à 2,80 ; dalle de l'étage percée d'une trémie ; escalier dans la trémie. */
function maison(): { m: Modele; rez: string; etage: string; escalier: string } {
  const a = ok(ajouterNiveau(modeleVide(), { nom: "Rez", altitude: 0, hauteur: 2.8 }));
  const b = ok(ajouterNiveau(a.modele, { nom: "Étage", altitude: 2.8, hauteur: 2.8 }));
  let m = ok(modifierSolFini(b.modele, a.id, 0)).modele;
  m = ok(modifierSolFini(m, b.id, 0)).modele;
  const d = ok(poserDalle(m, rect(-3, -3, 8, 10, 2.8), [rect(0, 0, 1.2, 3.6, 2.8)], { epaisseur: 0.2, usage: "plancher", decalage: 0 }, m.annotations!.niveaux![b.id]!));
  const e = ok(poserEscalier(d.modele, v3(0.6, 3.6, 0), v3(0.6, 0, 0), { depart: a.id, arrivee: b.id, largeur: 1.2, contremarches: 15, paillasse: 0.18 }));
  return { m: e.modele, rez: a.id, etage: b.id, escalier: e.id };
}

/** Modèle avec un composant « Console » (carré 0,1 × 0,1 au sol), sans occurrence à la racine. */
function avecComposant(m: Modele = modeleVide()): { m: Modele; def: string } {
  const r = ajouterRectangle(m, v3(-0.05, -0.05, 0), v3(0.05, -0.05, 0), v3(-0.05, 0.05, 0));
  const f = r.rapport.crees.filter((id) => id.startsWith("f"));
  const g = grouper(r.modele, f, { genre: "composant", nom: "Console" });
  const def = g.modele.racine.occurrences[g.occurrence]!.definition;
  return { m: g.modele, def };
}

describe("profil le long d'un chemin : valeurs (lot 7)", () => {
  it("sections saisies obligatoires, pose et hauteur contrôlées ; élément répété : composant, pas ou nombre", () => {
    expect(erreurParametresProfilChemin(P)).toBeNull();
    expect(erreurParametresProfilChemin({ sections: [], element: null })).toBe("sections");
    expect(erreurParametresProfilChemin({ sections: Array.from({ length: 13 }, () => carre(0.1, 0.1)), element: null })).toBe("sections");
    expect(erreurParametresProfilChemin({ sections: [{ ...carre(0.1, 0.1), section: { exterieur: [{ y: 0, z: 0 }, { y: 1, z: 0 }], trous: [] } }], element: null })).toBe("section");
    expect(erreurParametresProfilChemin({ sections: [carre(0.1, 0.1, "x", "bas", -1)], element: null })).toBe("hauteur");
    expect(erreurParametresProfilChemin({ sections: [{ ...carre(0.1, 0.1), pose: "milieu" as never }], element: null })).toBe("hauteur");
    expect(erreurParametresProfilChemin({ ...P, element: { definition: "", repartition: "pas", valeur: 1 } })).toBe("element");
    expect(erreurParametresProfilChemin({ ...P, element: { definition: "d1", repartition: "pas", valeur: 0 } })).toBe("valeur");
    expect(erreurParametresProfilChemin({ ...P, element: { definition: "d1", repartition: "nombre", valeur: 1 } })).toBe("valeur");
    expect(erreurParametresProfilChemin({ ...P, element: { definition: "d1", repartition: "nombre", valeur: 2.5 } })).toBe("valeur");
    expect(erreurParametresProfilChemin({ ...P, element: { definition: "d1", repartition: "autre" as never, valeur: 1 } })).toBe("valeur");
  });

  it("section posée : centrée en largeur, le bas, le centre ou le haut de sa boîte à la hauteur", () => {
    const bas = sectionPoseeChemin(carre(0.2, 0.1, "x", "bas", 1));
    expect(Math.min(...bas.exterieur.map((p) => p.y))).toBeCloseTo(-0.1, 12);
    expect(Math.min(...bas.exterieur.map((p) => p.z))).toBeCloseTo(1, 12);
    const centre = sectionPoseeChemin(carre(0.2, 0.1, "x", "centre", 1));
    expect(Math.min(...centre.exterieur.map((p) => p.z))).toBeCloseTo(0.95, 12);
    const haut = sectionPoseeChemin(carre(0.2, 0.1, "x", "haut", 1));
    expect(Math.max(...haut.exterieur.map((p) => p.z))).toBeCloseTo(1, 12);
  });

  it("élément répété : à chaque angle et au pas ; par nombre ; ajusté pour tomber juste aux bouts", () => {
    const pts = [v3(0, 0, 0), v3(3, 0, 0), v3(3, 2, 0)];
    const pas = appuisElement(pts, { definition: "d", repartition: "pas", valeur: 1.2 });
    // Segment 1 : 0 ; 1,2 ; 2,4 ; 3 (angle). Segment 2 : 1,2 ; 2 (bout).
    expect(pas.map((a) => [a.point.x, a.point.y].map((x) => Math.round(x * 100) / 100))).toEqual([[0, 0], [1.2, 0], [2.4, 0], [3, 0], [3, 1.2], [3, 2]]);
    expect(pas[4]!.angle).toBeCloseTo(Math.PI / 2, 12);
    const nombre = appuisElement(pts, { definition: "d", repartition: "nombre", valeur: 3 });
    expect(nombre.map((a) => [a.point.x, a.point.y])).toEqual([[0, 0], [1.5, 0], [3, 0], [3, 1], [3, 2]]);
    const ajuste = appuisElement(pts, { definition: "d", repartition: "ajuste", valeur: 1.2 });
    // 3 / 1,2 → 3 intervalles d'1 m ; 2 / 1,2 → 2 intervalles d'1 m.
    expect(ajuste.map((a) => a.point.x + a.point.y)).toEqual([0, 1, 2, 3, 4, 5]);
    // Chemin bouclé : le dernier point (le premier) n'est pas posé deux fois.
    const boucle = appuisElement([v3(0, 0, 0), v3(2, 0, 0), v3(2, 2, 0), v3(0, 2, 0), v3(0, 0, 0)], { definition: "d", repartition: "pas", valeur: 2 });
    expect(boucle).toHaveLength(4);
  });
});

describe("profil le long d'un chemin : pose et suivi (lot 7)", () => {
  it("tracé en L : section balayée en un solide fermé, onglet à l'angle, repère P1, rattaché au niveau donné", () => {
    const { m, etage } = maison();
    const r = ok(poserProfilChemin(m, { genre: "trace", points: [v3(-2, -2, 2.8), v3(2, -2, 2.8), v3(2, 2, 2.8)] }, P, etage));
    const g = r.modele.annotations!.profilsChemin![r.id]!;
    expect(r.id.startsWith("u")).toBe(true);
    expect(repereProfilChemin(r.modele, r.id)).toBe("P1");
    expect(r.modele.racine.occurrences[g.occurrence]!.niveau).toBe(etage);
    expect(estSolide(r.modele, g.occurrence)).toBe(true);
    // Volume : section 0,1 × 0,05 sur la longueur de l'axe (4 + 4) ; les onglets se compensent.
    expect(volume(r.modele, g.occurrence)!).toBeCloseTo(0.1 * 0.05 * 8, 9);
    const b = boiteOccurrence(r.modele, g.occurrence)!;
    expect(b.min.z).toBeCloseTo(2.8, 9);
    expect(b.max.z).toBeCloseTo(2.85, 9);
    expect(b.min.x).toBeCloseTo(-2, 9);
    expect(b.max.x).toBeCloseTo(2.05, 9);
    expect(profilCheminIntact(r.modele, g)).toBe(true);
    expect(profilCheminDeOccurrence(r.modele, g.occurrence)?.id).toBe(r.id);
    expect(profilsCheminDuModele(r.modele).map((x) => x.id)).toEqual([r.id]);
  });

  it("plusieurs sections superposées (main courante sur lisse) : un seul groupe, deux solides", () => {
    const p: ParametresProfilChemin = { sections: [carre(0.04, 0.04, "MC", "haut", 1), carre(0.06, 0.02, "Lisse", "bas", 0)], element: null };
    const r = ok(poserProfilChemin(modeleVide(), { genre: "trace", points: [v3(0, 0, 0), v3(3, 0, 0)] }, p));
    const g = r.modele.annotations!.profilsChemin![r.id]!;
    const b = boiteOccurrence(r.modele, g.occurrence)!;
    expect(b.min.z).toBeCloseTo(0, 9);
    expect(b.max.z).toBeCloseTo(1, 9);
    expect(b.max.y).toBeCloseTo(0.03, 9);
  });

  it("élément répété : un composant du projet posé à chaque appui, tourné selon le segment ; trop d'éléments refusé", () => {
    const { m, def } = avecComposant();
    expect(composantsRepetables(m)).toEqual([{ id: def, nom: "Console" }]);
    const p: ParametresProfilChemin = { ...P, element: { definition: def, repartition: "pas", valeur: 1 } };
    const r = ok(poserProfilChemin(m, { genre: "trace", points: [v3(0, 0, 0), v3(2, 0, 0), v3(2, 2, 0)] }, p));
    const g = r.modele.annotations!.profilsChemin![r.id]!;
    expect(nombreElementsProfil(r.modele, g)).toBe(5);
    const groupe = r.modele.definitions[r.modele.racine.occurrences[g.occurrence]!.definition]!;
    expect(Object.values(groupe.contenu.occurrences).filter((o) => o.definition === def)).toHaveLength(5);
    expect(poserProfilChemin(m, { genre: "trace", points: [v3(0, 0, 0), v3(2, 0, 0)] }, { ...P, element: { definition: "d999", repartition: "pas", valeur: 1 } })).toEqual({ ok: false, erreur: "element" });
    const trop = { ...P, element: { definition: def, repartition: "pas" as const, valeur: 0.002 } };
    expect(0.002 * MAX_ELEMENTS_PROFIL).toBeLessThan(20);
    expect(poserProfilChemin(m, { genre: "trace", points: [v3(0, 0, 0), v3(20, 0, 0)] }, trop)).toEqual({ ok: false, erreur: "trop-d-elements" });
  });

  it("le long de l'escalier : suit la pente, rattaché au départ ; suivi régénère quand l'escalier change", () => {
    const { m, rez, escalier } = maison();
    const r = ok(poserProfilChemin(m, { genre: "escalier", escalier, cote: "gauche" }, { sections: [carre(0.05, 0.05, "MC", "haut", 0.9)], element: null }));
    const g = r.modele.annotations!.profilsChemin![r.id]!;
    expect(r.modele.racine.occurrences[g.occurrence]!.niveau).toBe(rez);
    expect(boiteOccurrence(r.modele, g.occurrence)!.min.z).toBeCloseTo(2.8 / 15 + 0.85, 2);
    const m2 = suivreProfilsChemin(ok(modifierEscalier(r.modele, escalier, { contremarches: 16 })).modele);
    const g2 = m2.annotations!.profilsChemin![r.id]!;
    expect(g2.empreinte).not.toBe(g.empreinte);
    expect(boiteOccurrence(m2, g2.occurrence)!.min.z).toBeCloseTo(2.8 / 16 + 0.85, 2);
    // Rien n'a changé : le modèle est rendu tel quel.
    expect(suivreProfilsChemin(m2)).toBe(m2);
  });

  it("modifier : même identifiant ; refusé si modifié à la main ; retirer ; groupe effacé = oublié au suivi", () => {
    const r = ok(poserProfilChemin(modeleVide(), { genre: "trace", points: [v3(0, 0, 0), v3(3, 0, 0)] }, P));
    const x = ok(modifierProfilChemin(r.modele, r.id, { sections: [carre(0.2, 0.05)] }));
    const g = x.modele.annotations!.profilsChemin![r.id]!;
    expect(x.id).toBe(r.id);
    expect(boiteOccurrence(x.modele, g.occurrence)!.max.y).toBeCloseTo(0.1, 9);
    const y = ok(modifierProfilChemin(x.modele, r.id, { chemin: { genre: "trace", points: [v3(0, 0, 0), v3(5, 0, 0)] } }));
    expect(boiteOccurrence(y.modele, y.modele.annotations!.profilsChemin![r.id]!.occurrence)!.max.x).toBeCloseTo(5, 9);
    const bouge = deplacer(y.modele, [y.modele.annotations!.profilsChemin![r.id]!.occurrence], v3(0, 1, 0)).modele;
    expect(modifierProfilChemin(bouge, r.id, { sections: [carre(0.1, 0.1)] })).toEqual({ ok: false, erreur: "construction" });
    expect(modifierProfilChemin(y.modele, "u999")).toEqual({ ok: false, erreur: "absent" });
    const z = ok(retirerProfilChemin(y.modele, r.id));
    expect(z.modele.annotations?.profilsChemin?.[r.id]).toBeUndefined();
    expect(Object.keys(z.modele.racine.occurrences)).toHaveLength(0);
    expect(poserProfilChemin(modeleVide(), { genre: "escalier", escalier: "e999", cote: "gauche" }, P)).toEqual({ ok: false, erreur: "chemin" });
  });

  it("document : relu à l'identique, voyage dans un delta ; profil reçu jamais cru sur parole", () => {
    const r = ok(poserProfilChemin(modeleVide(), { genre: "trace", points: [v3(0, 0, 0), v3(3, 0, 0)] }, P));
    const g = r.modele.annotations!.profilsChemin![r.id]!;
    expect(lireModelePlanche(JSON.parse(JSON.stringify(r.modele)))?.annotations?.profilsChemin?.[r.id]).toEqual(g);
    const delta = differencePlanche(modeleVide(), r.modele)!;
    expect(appliquerDeltaPlanche(modeleVide(), JSON.parse(JSON.stringify(delta))).annotations?.profilsChemin?.[r.id]).toEqual(g);
    expect(estProfilChemin(r.id, g)).toBe(true);
    expect(estProfilChemin(r.id, { ...g, sections: [] })).toBe(false);
    expect(estProfilChemin(r.id, { ...g, chemin: { genre: "trace", points: [] } })).toBe(false);
    expect(estProfilChemin("u0", g)).toBe(false);
  });
});

describe("outil Profil le long d'un chemin (lot 7)", () => {
  const ctx = (m: Modele, p?: ParametresProfilChemin, remplace?: string) =>
    ({ modele: m, selection: [], separateurDecimal: ",", axes: null, ...(p ? { parametresProfilChemin: { valeurs: p, suivre: "trace", niveau: null, ...(remplace ? { remplace } : {}) } } : {}) }) as unknown as ContexteOutil;
  const clic = (x: number, y: number, double = false) => ({ genre: "clic", rayon: { origine: v3(x, y, 10), direction: v3(0, 0, -1) }, tolerance: 0.001, double, modificateurs: { maj: false, ctrl: false, alt: false } });

  it("tracé : clics puis double-clic posent le profil en un pas ; sans section, motif", () => {
    const c = ctx(modeleVide(), P);
    let e = machineProfilChemin.initial();
    e = machineProfilChemin.traiter(e, clic(0, 0) as never, c).etat;
    e = machineProfilChemin.traiter(e, clic(3, 0) as never, c).etat;
    expect(e.points).toHaveLength(2);
    const t = machineProfilChemin.traiter(e, clic(3, 0, true) as never, c);
    expect(t.operation).toBe("Profil le long d'un chemin");
    expect(profilsCheminDuModele(t.modele!)).toHaveLength(1);
    expect(t.selection).toEqual([t.modele!.annotations!.profilsChemin![Object.keys(t.modele!.annotations!.profilsChemin!)[0]!]!.occurrence]);
    const sans = machineProfilChemin.traiter(machineProfilChemin.initial(), clic(0, 0) as never, ctx(modeleVide()));
    expect(sans.etat.erreur).toBe(ERREUR_PROFIL_CHEMIN_PARAMETRES);
  });

  it("Modifier le chemin : le tracé remplace celui du profil, puis la main revient à Sélection", () => {
    const r = ok(poserProfilChemin(modeleVide(), { genre: "trace", points: [v3(0, 0, 0), v3(3, 0, 0)] }, P));
    const c = ctx(r.modele, P, r.id);
    let e = machineProfilChemin.initial();
    e = machineProfilChemin.traiter(e, clic(0, 0) as never, c).etat;
    e = machineProfilChemin.traiter(e, clic(0, 4) as never, c).etat;
    const t = machineProfilChemin.traiter(e, { genre: "touche", touche: "Entree", etat: "enfoncee" } as never, c);
    expect(t.operation).toBe("Modifier le chemin du profil");
    expect(t.outil).toBe("selection");
    expect(boiteOccurrence(t.modele!, t.modele!.annotations!.profilsChemin![r.id]!.occurrence)!.max.y).toBeCloseTo(4, 9);
    expect(MOTIFS_ERREUR_PROFIL_CHEMIN.construction).toMatch(/modifié à la main/);
  });
});
