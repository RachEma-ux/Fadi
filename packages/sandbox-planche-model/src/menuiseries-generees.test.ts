/**
 * Famille F07, lot 5 (point 99) : menuiserie générée depuis la baie. Calcul (dormant, ouvrants, petits-bois non étirés,
 * vitrages, seuil, pose en tableau ou en applique), refus motivés, pose dans un mur, suivi de la baie (dimensions, genre,
 * retrait, scission), menuiserie modifiée à la main, nus des couches, persistance et échange.
 */
import { describe, expect, it } from "vitest";
import { modifierBaie, poserBaie, retirerBaie, type SaisieBaie } from "./baies.js";
import { appliquerDeltaPlanche, differencePlanche, lireModelePlanche } from "./delta.js";
import { type Modele, deplacer, modeleVide } from "./geometrie-libre.js";
import {
  type ParametresMenuiserie,
  calculMenuiserie,
  erreurParametresMenuiserie,
  menuiserieDeBaie,
  menuiserieDeOccurrence,
  menuiseriesDuModele,
  modifierMenuiserie,
  nusDesCouches,
  poserMenuiserie,
  repereMenuiserie,
  retirerMenuiserie,
  suivreMenuiseries,
} from "./menuiseries-generees.js";
import { modifierCouchesMur, poserMurs } from "./murs.js";
import { scinderMur } from "./murs-scinder.js";
import type { ContexteOutil } from "./outils/machine.js";
import { ERREUR_MENUISERIE_SANS_BAIE, MOTIFS_ERREUR_MENUISERIE, cibleMenuiserie, machineMenuiserie } from "./outils/menuiserie.js";
import { ajouterNiveau } from "./niveaux.js";
import { v3 } from "./vecteur.js";

const ok = <T extends { ok: boolean }>(r: T): Extract<T, { ok: true }> => {
  if (!r.ok) throw new Error(JSON.stringify(r));
  return r as Extract<T, { ok: true }>;
};
// Valeurs de test seulement (aucune n'est fournie par Fadi).
const P: ParametresMenuiserie = { dormant: 0.07, profondeur: 0.07, ouvrant: 0.06, vitrage: 0.024, seuil: 0.02, pose: "tableau", decalage: 0.1, colonnes: 2, rangees: 3, petitBois: 0.03 };
const fenetre: SaisieBaie = { genre: "fenetre", distance: 1, largeur: 1.0, hauteur: 1.25, allege: 0.95, vantaux: 1, main: "gauche", cote: "gauche" };
const pf: SaisieBaie = { genre: "porte-fenetre", distance: 2.4, largeur: 1.4, hauteur: 2.15, allege: 0, vantaux: 2, main: "gauche", cote: "gauche" };

function murAvecBaie(saisie: SaisieBaie = fenetre, m: Modele = modeleVide()) {
  const w = ok(poserMurs(m, [[v3(0, 0, 0), v3(5, 0, 0)]], { epaisseur: 0.3, hauteur: 2.7, reference: "axe" }));
  const mur = w.ids[0]!;
  const b = ok(poserBaie(w.modele, mur, saisie));
  return { m: b.modele, mur, baie: b.id };
}

/** Boîte englobante (monde) du groupe d'une menuiserie. */
function boite(m: Modele, occurrence: string) {
  const o = m.racine.occurrences[occurrence]!;
  const pts = Object.values(m.definitions[o.definition]!.contenu.sommets).map((s) => s.position);
  const b = (k: "x" | "y" | "z") => [Math.min(...pts.map((p) => p[k])), Math.max(...pts.map((p) => p[k]))] as const;
  return { x: b("x"), y: b("y"), z: b("z") };
}

describe("menuiserie générée : calcul", () => {
  it("fenêtre 1 vantail en tableau : dormant à 4 côtés, ouvrant, 2 × 3 carreaux égaux, petits-bois sans croisement", () => {
    const k = ok(calculMenuiserie(fenetre, 0.3, P)).calcul;
    expect(k.dormant).toHaveLength(4);
    expect(k.seuil).toBeNull();
    expect(k.vantaux).toHaveLength(1);
    const v = k.vantaux[0]!;
    expect(v.ouvrant).toHaveLength(4);
    expect(v.petitsBois).toHaveLength(1 + 2 * 2);
    expect(v.vitrages).toHaveLength(6);
    const larg = v.vitrages.map((q) => q[1] - q[0]);
    for (const l of larg) expect(l).toBeCloseTo(larg[0]!, 12);
    // Jour du vitrage : 1,00 − 2 × (0,07 + 0,06) − 0,03 = 0,71 en largeur, deux carreaux de 0,355.
    expect(larg[0]).toBeCloseTo((1 - 2 * 0.13 - 0.03) / 2, 12);
    // Bande dans l'épaisseur : du retrait 0,10 à 0,17 ; vitrage centré.
    for (const q of k.dormant) expect([q[2], q[3]]).toEqual([0.1, expect.closeTo(0.17, 12)]);
    expect((v.vitrages[0]![2] + v.vitrages[0]![3]) / 2).toBeCloseTo(0.135, 12);
  });

  it("petits-bois recalculés, jamais étirés : baie élargie, même nombre de carreaux, même largeur de petit-bois", () => {
    const a = ok(calculMenuiserie(fenetre, 0.3, P)).calcul.vantaux[0]!;
    const b = ok(calculMenuiserie({ ...fenetre, largeur: 1.6 }, 0.3, P)).calcul.vantaux[0]!;
    expect(b.vitrages).toHaveLength(a.vitrages.length);
    for (const q of b.petitsBois.slice(0, 1)) expect(q[1] - q[0]).toBeCloseTo(0.03, 12);
    expect(b.vitrages[0]![1] - b.vitrages[0]![0]).toBeCloseTo((1.6 - 2 * 0.13 - 0.03) / 2, 12);
  });

  it("porte-fenêtre 2 vantaux : seuil sur toute l'épaisseur, pas de traverse basse de dormant", () => {
    const k = ok(calculMenuiserie(pf, 0.3, P)).calcul;
    expect(k.dormant).toHaveLength(3);
    expect(k.seuil).toEqual([0, 1.4, 0, 0.3, 0, 0.02]);
    expect(k.vantaux).toHaveLength(2);
    expect(Math.min(...k.dormant.map((q) => q[4]))).toBeCloseTo(0.02, 12);
  });

  it("porte : ouvrant plein, sans vitrage ni petits-bois ; valeurs sans objet ignorées", () => {
    const porte = { genre: "porte" as const, largeur: 0.9, hauteur: 2.1, vantaux: 1 as const };
    const k = ok(calculMenuiserie(porte, 0.3, { ...P, ouvrant: Number.NaN, vitrage: Number.NaN, colonnes: Number.NaN, petitBois: Number.NaN, seuil: 0 })).calcul;
    expect(k.vantaux[0]!.ouvrant).toHaveLength(1);
    expect(k.vantaux[0]!.vitrages).toHaveLength(0);
    expect(k.seuil).toBeNull();
  });

  it("applique : contre le nu intérieur, dormant débordant du recouvrement", () => {
    const k = ok(calculMenuiserie(fenetre, 0.3, { ...P, pose: "applique", decalage: 0.05 })).calcul;
    expect(k.dormant[0]![0]).toBeCloseTo(-0.05, 12);
    expect(k.dormant[1]![1]).toBeCloseTo(1.05, 12);
    expect([k.dormant[0]![2], k.dormant[0]![3]]).toEqual([-0.07, 0]);
  });

  it("refus motivés : ouverture, valeur absente, trop profonde, trop petite, carreaux", () => {
    expect(calculMenuiserie({ ...fenetre, genre: "ouverture" }, 0.3, P)).toEqual({ ok: false, erreur: "genre" });
    expect(calculMenuiserie(fenetre, 0.3, { ...P, dormant: Number.NaN })).toEqual({ ok: false, erreur: "dormant" });
    expect(calculMenuiserie(fenetre, 0.3, { ...P, vitrage: 0.08 })).toEqual({ ok: false, erreur: "vitrage" });
    expect(calculMenuiserie(fenetre, 0.3, { ...P, decalage: 0.25 })).toEqual({ ok: false, erreur: "trop-profonde" });
    expect(calculMenuiserie(fenetre, 0.3, { ...P, dormant: 0.5 })).toEqual({ ok: false, erreur: "trop-petite" });
    expect(calculMenuiserie(fenetre, 0.3, { ...P, colonnes: 30 })).toEqual({ ok: false, erreur: "carreaux" });
    expect(calculMenuiserie(fenetre, 0.3, { ...P, petitBois: 0 })).toEqual({ ok: false, erreur: "petit-bois" });
    expect(erreurParametresMenuiserie({ ...P, petitBois: 0, colonnes: 1, rangees: 1 }, "fenetre")).toBeNull();
  });
});

describe("menuiserie générée : pose et suivi", () => {
  it("posée dans sa baie : groupe rattaché au niveau du mur, lien porté par la baie, repère de la baie", () => {
    const n = ok(ajouterNiveau(modeleVide(), { nom: "Rez", altitude: 0, hauteur: 2.7 }));
    const { m, mur, baie } = murAvecBaie(fenetre, n.modele);
    const r = ok(poserMenuiserie(m, mur, baie, P));
    const g = r.modele.annotations!.menuiseriesGenerees![r.id]!;
    expect(r.modele.annotations!.murs![mur]!.baies![0]!.menuiserie).toBe(r.id);
    expect(menuiserieDeBaie(r.modele, mur, baie)?.id).toBe(r.id);
    expect(menuiserieDeOccurrence(r.modele, g.occurrence)?.id).toBe(r.id);
    expect(repereMenuiserie(r.modele, g)).toBe("F1");
    expect(r.modele.racine.occurrences[g.occurrence]!.niveau).toBe(r.modele.racine.occurrences[r.modele.annotations!.murs![mur]!.occurrence]!.niveau);
    const b = boite(r.modele, g.occurrence);
    expect(b.x[0]).toBeCloseTo(1, 9);
    expect(b.x[1]).toBeCloseTo(2, 9);
    // Côté de poussée à gauche de l'axe (y > 0) : nu intérieur à y = 0,15, bande de 0,15 − 0,10 à 0,15 − 0,17.
    expect(b.y[1]).toBeCloseTo(0.05, 9);
    expect(b.y[0]).toBeCloseTo(-0.02, 9);
    expect(b.z[0]).toBeCloseTo(0.95, 9);
    expect(b.z[1]).toBeCloseTo(2.2, 9);
  });

  it("reposer sur la même baie remplace la menuiserie (même identifiant)", () => {
    const { m, mur, baie } = murAvecBaie();
    const a = ok(poserMenuiserie(m, mur, baie, P));
    const b = ok(poserMenuiserie(a.modele, mur, baie, { ...P, colonnes: 1, rangees: 1 }));
    expect(b.id).toBe(a.id);
    expect(menuiseriesDuModele(b.modele)).toHaveLength(1);
  });

  it("la baie élargie : suivi régénère la menuiserie, même identifiant ; sans changement, modèle inchangé", () => {
    const { m, mur, baie } = murAvecBaie();
    const a = ok(poserMenuiserie(m, mur, baie, P));
    expect(suivreMenuiseries(a.modele)).toBe(a.modele);
    const b = ok(modifierBaie(a.modele, mur, baie, { largeur: 1.6, vantaux: 2 }));
    const s = suivreMenuiseries(b.modele);
    const g = s.annotations!.menuiseriesGenerees![a.id]!;
    expect(boite(s, g.occurrence).x[1]).toBeCloseTo(2.6, 9);
    expect(menuiseriesDuModele(s)).toHaveLength(1);
  });

  it("changement de genre : le lien suit la baie (F1 devient PF1) et le seuil apparaît", () => {
    const { m, mur, baie } = murAvecBaie();
    const a = ok(poserMenuiserie(m, mur, baie, P));
    const b = ok(modifierBaie(a.modele, mur, baie, { genre: "porte-fenetre", allege: 0, hauteur: 2.15 }));
    const s = suivreMenuiseries(b.modele);
    const g = s.annotations!.menuiseriesGenerees![a.id]!;
    expect(g.baie).toBe(b.id);
    expect(boite(s, g.occurrence).z[0]).toBeCloseTo(0, 9);
    expect(boite(s, g.occurrence).y).toEqual([expect.closeTo(-0.15, 9), expect.closeTo(0.15, 9)]);
  });

  it("baie retirée ou devenue ouverture : menuiserie retirée", () => {
    const { m, mur, baie } = murAvecBaie();
    const a = ok(poserMenuiserie(m, mur, baie, P));
    const s = suivreMenuiseries(ok(retirerBaie(a.modele, mur, baie)).modele);
    expect(menuiseriesDuModele(s)).toHaveLength(0);
    expect(s.annotations?.menuiseriesGenerees?.[a.id]).toBeUndefined();
    const o = suivreMenuiseries(ok(modifierBaie(a.modele, mur, baie, { genre: "ouverture" })).modele);
    expect(menuiseriesDuModele(o)).toHaveLength(0);
  });

  it("mur scindé : la menuiserie suit sa baie sur la seconde moitié", () => {
    const { m, mur, baie } = murAvecBaie();
    const a = ok(poserMenuiserie(m, mur, baie, P));
    const sc = scinderMur(a.modele, mur, 0.5);
    if (!sc.ok) throw new Error(JSON.stringify(sc));
    const s = suivreMenuiseries(sc.modele);
    const g = s.annotations!.menuiseriesGenerees![a.id]!;
    expect(g.mur).not.toBe(mur);
    expect(boite(s, g.occurrence).x[0]).toBeCloseTo(1, 6);
  });

  it("modifiée à la main : plus suivie ni régénérée", () => {
    const { m, mur, baie } = murAvecBaie();
    const a = ok(poserMenuiserie(m, mur, baie, P));
    const g = a.modele.annotations!.menuiseriesGenerees![a.id]!;
    const def = a.modele.racine.occurrences[g.occurrence]!.definition;
    const sommet = Object.keys(a.modele.definitions[def]!.contenu.sommets)[0]!;
    const main = deplacer(a.modele, [sommet], v3(0, 0, 0.01), { dans: g.occurrence }).modele;
    expect(modifierMenuiserie(main, a.id, { dormant: 0.08 })).toEqual({ ok: false, erreur: "construction" });
    const b = ok(modifierBaie(main, mur, baie, { largeur: 1.6 }));
    const s = suivreMenuiseries(b.modele);
    expect(s.annotations!.menuiseriesGenerees![a.id]!.occurrence).toBe(g.occurrence);
  });

  it("valeur changée et retrait explicite", () => {
    const { m, mur, baie } = murAvecBaie();
    const a = ok(poserMenuiserie(m, mur, baie, P));
    const b = ok(modifierMenuiserie(a.modele, a.id, { decalage: 0 }));
    expect(b.id).toBe(a.id);
    const g = b.modele.annotations!.menuiseriesGenerees![a.id]!;
    expect(boite(b.modele, g.occurrence).y[1]).toBeCloseTo(0.15, 9);
    const r = ok(retirerMenuiserie(b.modele, a.id));
    expect(r.modele.racine.occurrences[g.occurrence]).toBeUndefined();
    expect(r.modele.annotations!.murs![mur]!.baies![0]!.menuiserie).toBeUndefined();
  });

  it("nus des couches comptés depuis le nu intérieur (côté de poussée)", () => {
    const { m, mur } = murAvecBaie();
    const c = ok(modifierCouchesMur(m, mur, [{ nom: "Plâtre", epaisseur: 0.015 }, { nom: "Isolant", epaisseur: 0.12 }, { nom: "Brique", epaisseur: 0.165 }]));
    const w = c.modele.annotations!.murs![mur]!;
    expect(nusDesCouches(w, "gauche").map((x) => [x.avant, x.apres, Number(x.retrait.toFixed(3))])).toEqual([["Plâtre", "Isolant", 0.015], ["Isolant", "Brique", 0.135]]);
    expect(nusDesCouches(w, "droite").map((x) => Number(x.retrait.toFixed(3)))).toEqual([0.165, 0.285]);
  });

  it("persistance et échange : relu à l'identique, delta appliqué", () => {
    const { m, mur, baie } = murAvecBaie(pf);
    const a = ok(poserMenuiserie(m, mur, baie, P));
    const relu = lireModelePlanche(JSON.parse(JSON.stringify(a.modele)));
    expect(relu?.annotations?.menuiseriesGenerees?.[a.id]).toEqual(a.modele.annotations!.menuiseriesGenerees![a.id]);
    const d = differencePlanche(m, a.modele)!;
    const x = appliquerDeltaPlanche(m, JSON.parse(JSON.stringify(d)));
    expect(x.annotations?.menuiseriesGenerees?.[a.id]).toEqual(a.modele.annotations!.menuiseriesGenerees![a.id]);
    expect(x.annotations!.murs![mur]!.baies![0]!.menuiserie).toBe(a.id);
  });
});

describe("outil Menuiserie (lot 5)", () => {
  const ctx = (m: Modele, p: ParametresMenuiserie | undefined) =>
    ({ modele: m, selection: [], separateurDecimal: ",", ...(p ? { parametresMenuiserie: p } : {}) }) as unknown as ContexteOutil;
  const evenement = (genre: "clic" | "survol", origine: ReturnType<typeof v3>, direction: ReturnType<typeof v3>) => ({ genre, rayon: { origine, direction }, tolerance: 0.001, double: false, modificateurs: { maj: false, ctrl: false, alt: false } });

  it("vue 3D : le rayon qui traverse la baie la vise ; un clic génère la menuiserie en un pas", () => {
    const { m, mur, baie } = murAvecBaie();
    const c = ctx(m, P);
    // Œil devant le mur (y = 5), visant le milieu de la fenêtre (x = 1,5 ; z = 1,5).
    const survol = machineMenuiserie.traiter(machineMenuiserie.initial(), evenement("survol", v3(1.5, 5, 1.5), v3(0, -1, 0)) as never, c);
    expect(survol.etat.cible).toEqual({ mur, baie });
    expect(machineMenuiserie.vue(survol.etat, c).apercu.lignes).toHaveLength(2);
    const t = machineMenuiserie.traiter(survol.etat, evenement("clic", v3(1.5, 5, 1.5), v3(0, -1, 0)) as never, c);
    expect(t.operation).toBe("Menuiserie");
    expect(menuiseriesDuModele(t.modele!)).toHaveLength(1);
    expect(t.selection).toEqual([menuiseriesDuModele(t.modele!)[0]!.occurrence]);
  });

  it("vue de dessus : le point dans l'emprise de la baie la vise ; hors baie, motif ; valeur manquante, motif", () => {
    const { m, mur, baie } = murAvecBaie();
    expect(cibleMenuiserie(ctx(m, P), null, v3(1.4, 0.05, 2.7))).toEqual({ mur, baie });
    const hors = machineMenuiserie.traiter(machineMenuiserie.initial(), evenement("clic", v3(4, 3, 10), v3(0, 0, -1)) as never, ctx(m, P));
    expect(hors.etat.erreur).toBe(ERREUR_MENUISERIE_SANS_BAIE);
    const sans = machineMenuiserie.traiter(machineMenuiserie.initial(), evenement("clic", v3(1.5, 5, 1.5), v3(0, -1, 0)) as never, ctx(m, { ...P, dormant: Number.NaN }));
    expect(sans.etat.erreur).toBe(MOTIFS_ERREUR_MENUISERIE.dormant);
    expect(sans.modele).toBeUndefined();
  });
});
