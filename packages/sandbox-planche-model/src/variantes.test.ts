/**
 * Cas 4, lot C1, étape 5 (D3-F3-027) : variantes nommées de toute la Planche. Base commune, entités propres, objets masqués,
 * dessin dans la variante active, effacement = masque, recopie, retenir, supprimer, comparatif, document.
 */
import { describe, expect, it } from "vitest";
import { modifierDalle, poserDalle } from "./dalles.js";
import { appliquerDeltaPlanche, differencePlanche, lireModelePlanche } from "./delta.js";
import { effacerEntites, modeleVide, remplacerFaces, type Modele } from "./geometrie-libre.js";
import { geometrieVisible } from "./inference.js";
import { creerLocal, numeroSuivant } from "./locaux.js";
import { poserMurs } from "./murs.js";
import { activerVariante, apercuRetenir, comparerVariantes, creerVariante, estVariante, modeleDeVariante, nomSuivant, recopierDansVariante, renommerVariante, retenirVariante, suivreVariante, supprimerVariante, varianteActive, varianteDe, variantesDuModele } from "./variantes.js";
import { etendreSelection, scene } from "./outils/selection.js";
import { v3 } from "./vecteur.js";

const ok = <T extends { ok: boolean }>(r: T): Extract<T, { ok: true }> => {
  if (!r.ok) throw new Error(JSON.stringify(r));
  return r as Extract<T, { ok: true }>;
};
const rect = (x: number, y: number, l: number, p: number) => [v3(x, y, 0), v3(x + l, y, 0), v3(x + l, y + p, 0), v3(x, y + p, 0)];
const P = { epaisseur: 0.22, usage: "plancher" as const, decalage: 0 };
const PM = { epaisseur: 0.2, hauteur: 2.5, reference: "axe" as const };
/** Une opération faite dans la Planche : suivie par les variantes dans le même pas. */
const operer = (m: Modele, f: (m: Modele) => Modele): Modele => suivreVariante(m, f(m));
function objetsRendus(m: Modele): string[] {
  // Une occurrence est rendue si l'effacer retire des faces rendues.
  const n = geometrieVisible(m).faces.length;
  return Object.keys(m.racine.occurrences).filter((o) => {
    const sans = effacerEntites(m, [o]).modele;
    return geometrieVisible(sans).faces.length < n;
  });
}

function base(): { m: Modele; dalle: string } {
  const r = ok(poserDalle(modeleVide(), rect(0, 0, 6, 4), [], P, null));
  return { m: r.modele, dalle: r.modele.annotations!.dalles![r.id]!.occurrence };
}

describe("variantes", () => {
  it("nouvelle variante active ; le dessin va dans la variante active, caché depuis la base", () => {
    const { m, dalle } = base();
    expect(nomSuivant(m)).toBe("A");
    const a = ok(creerVariante(m, "A · cuisine ouverte"));
    expect(varianteActive(a.modele)?.id).toBe(a.id);
    const m2 = operer(a.modele, (x) => ok(poserDalle(x, rect(10, 0, 3, 3), [], P, null)).modele);
    const nouvelle = Object.keys(m2.racine.occurrences).find((o) => o !== dalle)!;
    expect(varianteDe(m2, nouvelle)?.id).toBe(a.id);
    expect(varianteDe(m2, dalle)).toBeNull();
    expect(objetsRendus(m2).sort()).toEqual([dalle, nouvelle].sort());
    const enBase = ok(activerVariante(m2, null)).modele;
    expect(objetsRendus(enBase)).toEqual([dalle]);
  });

  it("effacer un objet de la base dans une variante le masque, jamais ne l'efface de la base", () => {
    const { m, dalle } = base();
    const a = ok(creerVariante(m, "A"));
    const m2 = operer(a.modele, (x) => effacerEntites(x, [dalle]).modele);
    expect(m2.racine.occurrences[dalle]).toBeDefined();
    expect(variantesDuModele(m2)[0]!.masques).toEqual([dalle]);
    expect(objetsRendus(m2)).toEqual([]);
    expect(objetsRendus(ok(activerVariante(m2, null)).modele)).toEqual([dalle]);
  });

  it("recopier dans la variante : copie propre avec sa dalle, original masqué ; refus sans variante active", () => {
    const { m, dalle } = base();
    expect(recopierDansVariante(m, [dalle])).toEqual({ ok: false, erreur: "base" });
    const a = ok(creerVariante(m, "A"));
    const r = ok(recopierDansVariante(a.modele, [dalle]));
    const copie = r.copies![0]!;
    expect(copie).not.toBe(dalle);
    const dalles = Object.values(r.modele.annotations!.dalles!);
    expect(dalles.map((d) => d.occurrence).sort()).toEqual([dalle, copie].sort());
    expect(variantesDuModele(r.modele)[0]).toMatchObject({ propres: [copie], masques: [dalle] });
    expect(objetsRendus(r.modele)).toEqual([copie]);
    expect(recopierDansVariante(r.modele, [copie])).toEqual({ ok: false, erreur: "objet" });
  });

  it("retenir dans la base : aperçu, entités propres communes, objets masqués effacés, autres variantes gardées", () => {
    const { m, dalle } = base();
    const a = ok(creerVariante(m, "A"));
    const r = ok(recopierDansVariante(a.modele, [dalle]));
    const b = ok(creerVariante(ok(activerVariante(r.modele, null)).modele, "B"));
    const bMasque = operer(b.modele, (x) => effacerEntites(x, [dalle]).modele);
    expect(apercuRetenir(bMasque, a.id)).toEqual({ ajoutees: 1, effaces: 1, batiments: 0 });
    const ret = ok(retenirVariante(bMasque, a.id));
    expect(ret.modele.racine.occurrences[dalle]).toBeUndefined();
    expect(variantesDuModele(ret.modele).map((v) => v.nom)).toEqual(["B"]);
    expect(variantesDuModele(ret.modele)[0]!.masques).toEqual([]);
    expect(varianteDe(ret.modele, r.copies![0]!)).toBeNull();
  });

  it("nouvelle variante depuis l'active : copie de ses objets et de ses masques ; renommer ; supprimer", () => {
    const { m, dalle } = base();
    const a = ok(creerVariante(m, "A"));
    const r = ok(recopierDansVariante(a.modele, [dalle]));
    expect(creerVariante(r.modele, "a")).toEqual({ ok: false, erreur: "nom-pris" });
    expect(creerVariante(r.modele, "  ")).toEqual({ ok: false, erreur: "nom" });
    const b = ok(creerVariante(r.modele, "B"));
    const vb = b.modele.annotations!.variantes![b.id]!;
    expect(vb.masques).toEqual([dalle]);
    expect(vb.propres).toHaveLength(1);
    expect(vb.propres[0]).not.toBe(r.copies![0]);
    expect(varianteActive(b.modele)?.id).toBe(b.id);
    const ren = ok(renommerVariante(b.modele, b.id, "B · cuisine fermée"));
    expect(ren.modele.annotations!.variantes![b.id]!.nom).toBe("B · cuisine fermée");
    const sup = ok(supprimerVariante(ren.modele, b.id));
    expect(sup.modele.racine.occurrences[vb.propres[0]!]).toBeUndefined();
    expect(varianteActive(sup.modele)).toBeNull();
    expect(variantesDuModele(sup.modele)).toHaveLength(1);
  });

  it("comparatif : mêmes fonctions que les tableaux (murs, baies, locaux), base puis variantes", () => {
    const w = ok(poserMurs(modeleVide(), [[v3(0, 0, 0), v3(4, 0, 0)]], PM));
    const a = ok(creerVariante(w.modele, "A"));
    const m2 = operer(a.modele, (x) => ok(poserMurs(x, [[v3(0, 5, 0), v3(3, 5, 0)]], PM)).modele);
    const c = comparerVariantes(m2);
    expect(c.map((k) => k.variante)).toEqual([null, a.id]);
    expect(c[0]!.murs).toBeCloseTo(4, 9);
    expect(c[1]!.murs).toBeCloseTo(7, 9);
    expect(c[0]!.locaux).toBe(0);
    expect(modeleDeVariante(m2, null).racine.occurrences).not.toBe(undefined);
  });

  it("recopier : chaque copie garde l'annotation de son original, quel que soit l'ordre de la sélection", () => {
    const d1 = ok(poserDalle(modeleVide(), rect(0, 0, 6, 4), [], P, null));
    const d2 = ok(poserDalle(d1.modele, rect(10, 0, 3, 3), [], { ...P, epaisseur: 0.3 }, null));
    const o1 = d2.modele.annotations!.dalles![d1.id]!.occurrence;
    const o2 = d2.modele.annotations!.dalles![d2.id]!.occurrence;
    const a = ok(creerVariante(d2.modele, "A"));
    const r = ok(recopierDansVariante(a.modele, [o2, o1]));
    const epaisseurDe = (occ: string) => Object.values(r.modele.annotations!.dalles!).find((d) => d.occurrence === occ)!.epaisseur;
    expect(epaisseurDe(r.copies![0]!)).toBe(0.3);
    expect(epaisseurDe(r.copies![1]!)).toBe(0.22);
  });

  it("sélection : ni la scène visée ni « Tout sélectionner » n'atteignent ce que la variante active cache", () => {
    const { m, dalle } = base();
    const a = ok(creerVariante(m, "A"));
    const m2 = operer(a.modele, (x) => ok(poserDalle(x, rect(10, 0, 3, 3), [], P, null)).modele);
    const enBase = ok(activerVariante(m2, null)).modele;
    const propre = variantesDuModele(enBase)[0]!.propres[0]!;
    expect(etendreSelection(enBase, [], "tout")).toEqual([dalle]);
    expect(scene(enBase).some((e) => e.chemin[0] === propre)).toBe(false);
    expect(etendreSelection(m2, [], "tout").sort()).toEqual([dalle, propre].sort());
  });

  it("modifier une dalle de la base dans une variante : la base garde sa dalle, la variante reçoit la sienne", () => {
    const r0 = ok(poserDalle(modeleVide(), rect(0, 0, 6, 4), [], P, null));
    const dalle = r0.modele.annotations!.dalles![r0.id]!.occurrence;
    const a = ok(creerVariante(r0.modele, "A"));
    const m2 = operer(a.modele, (x) => ok(modifierDalle(x, r0.id, { epaisseur: 0.3 })).modele);
    const dalles = Object.values(m2.annotations!.dalles!);
    expect(m2.annotations!.dalles![r0.id]).toMatchObject({ occurrence: dalle, epaisseur: 0.22 });
    const v = variantesDuModele(m2)[0]!;
    expect(v.masques).toEqual([dalle]);
    expect(dalles.find((d) => d.occurrence === v.propres[0])).toMatchObject({ epaisseur: 0.3 });
    const enBase = ok(activerVariante(m2, null)).modele;
    expect(ok(modifierDalle(enBase, r0.id, { epaisseur: 0.25 })).modele).toBeDefined();
  });

  it("document : les variantes passent par un delta ; une variante forgée ou deux actives sont refusées", () => {
    const { m } = base();
    const a = ok(creerVariante(m, "A"));
    const d = differencePlanche(m, a.modele)!;
    expect(appliquerDeltaPlanche(m, d)?.annotations?.variantes?.[a.id]).toEqual(a.modele.annotations!.variantes![a.id]);
    expect(estVariante("v1", { id: "v1", nom: "", propres: [], masques: [] })).toBe(false);
    expect(estVariante("v1", { id: "v1", nom: "A", propres: [1], masques: [] })).toBe(false);
    expect(estVariante("v1", { id: "v1", nom: "A", propres: [], masques: [], active: true })).toBe(true);
    const doc = (variantes: Record<string, unknown>) => JSON.parse(JSON.stringify({ ...a.modele, annotations: { ...a.modele.annotations, variantes } }));
    expect(lireModelePlanche(doc({ ...a.modele.annotations!.variantes! }))).not.toBeNull();
    expect(lireModelePlanche(doc({ ...a.modele.annotations!.variantes!, v99: { id: "v99", nom: "Z", propres: [], masques: [], active: true } }))).toBeNull();
  });
});

describe("locaux des variantes", () => {
  /** Un local rectangulaire posé dans la vue courante. */
  const local = (m: Modele, x: number, y: number, l: number, p: number): Modele => operer(m, (n) => {
    const c = rect(x, y, l, p);
    const r = remplacerFaces(n, [], [{ boucles: [c], normale: v3(0, 0, 1) }], []).modele;
    return ok(creerLocal(r, Object.keys(r.racine.faces).find((f) => !n.racine.faces[f])!, { numero: numeroSuivant(r), nom: "Pièce", hauteur: 2.6 })).modele;
  });
  const vers = (m: Modele, id: string | null) => ok(activerVariante(m, id)).modele;
  const totaux = (m: Modele) => Object.fromEntries(comparerVariantes(m).map((c) => [c.nom, [c.locaux, Math.round(c.surfaceLocaux * 100) / 100]]));
  /** A et B créées depuis une base vide, avec leurs locaux. */
  const deux = (dansA: readonly number[], dansB: readonly number[]) => {
    const a = ok(creerVariante(modeleVide(), "A"));
    const b = ok(creerVariante(vers(local(a.modele, dansA[0]!, dansA[1]!, dansA[2]!, dansA[3]!), null), "B"));
    return { m: local(b.modele, dansB[0]!, dansB[1]!, dansB[2]!, dansB[3]!), a: a.id, b: b.id };
  };

  it("retenir A : un local de B à la même place, ou qui le recouvre en partie, n'est pas compté en double", () => {
    for (const [dansB, attendu] of [[[0, 0, 4, 3], [1, 12]], [[2, 1, 4, 3], [1, 12]], [[1, 1, 1, 1], [1, 1]], [[-1, -1, 6, 6], [1, 36]]] as const) {
      const { m, a } = deux([0, 0, 4, 3], dansB);
      expect(totaux(ok(retenirVariante(m, a)).modele)).toEqual({ "": [1, 12], B: attendu });
    }
  });

  it("retenir A : un local de B voisin, mur mitoyen ou coin commun, garde les deux", () => {
    for (const dansB of [[4, 0, 2, 3], [4, 1, 2, 5], [4, 3, 2, 2]]) {
      const { m, a } = deux([0, 0, 4, 3], dansB);
      expect(totaux(ok(retenirVariante(m, a)).modele)["B"]).toEqual([2, 12 + dansB[2]! * dansB[3]!]);
    }
  });

  it("le sol copié garde sa matière, sa balise et son masquage", () => {
    const { m, a } = deux([0, 0, 4, 3], [10, 0, 2, 2]);
    const enA = vers(m, a), sol = variantesDuModele(enA).find((v) => v.id === a)!.propres[0]!;
    const habille = { ...enA, racine: { ...enA.racine, faces: { ...enA.racine.faces, [sol]: { ...enA.racine.faces[sol]!, materiauRecto: "mat1", materiauVerso: "mat2", balise: "b1", masquee: true } } } };
    const c = ok(creerVariante(habille, "C")), copie = varianteActive(c.modele)!.propres[0]!;
    expect(copie).not.toBe(sol);
    expect(c.modele.racine.faces[copie]).toMatchObject({ materiauRecto: "mat1", materiauVerso: "mat2", balise: "b1", masquee: true });
  });

  it("une variante créée depuis A reprend ses locaux, sur leurs propres sols ; chacune se supprime sans toucher l'autre", () => {
    const { m, a } = deux([0, 0, 4, 3], [10, 0, 2, 2]);
    const c = ok(creerVariante(vers(m, a), "C"));
    expect(totaux(c.modele)).toEqual({ "": [0, 0], A: [1, 12], B: [1, 4], C: [1, 12] });
    const locaux = Object.values(c.modele.annotations!.locaux!);
    expect(new Set(locaux.map((l) => l.numero)).size).toBe(3);
    expect(locaux.every((l) => l.hauteur === 2.6 && l.nom === "Pièce")).toBe(true);
    expect(totaux(ok(supprimerVariante(c.modele, a)).modele)).toEqual({ "": [0, 0], B: [1, 4], C: [1, 12] });
    expect(totaux(ok(supprimerVariante(c.modele, c.id)).modele)).toEqual({ "": [0, 0], A: [1, 12], B: [1, 4] });
    expect(totaux(ok(retenirVariante(c.modele, c.id)).modele)).toEqual({ "": [1, 12], A: [1, 12], B: [2, 16] });
    expect(lireModelePlanche(JSON.parse(JSON.stringify(c.modele)))).not.toBeNull();
  });
});
