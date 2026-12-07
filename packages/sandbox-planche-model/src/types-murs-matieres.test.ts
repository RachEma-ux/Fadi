/**
 * F12, lot 1d (maquette f12-lot1d validée le 6.12.2026) : matière d'une couche de mur. La couche d'un type porte une
 * matière de la Planche ; les murs du type la montrent sur le groupe de la couche (peint de l'extérieur, baies
 * comprises) ; une matière changée reconstruit les murs du type en un pas ; emploi, remplacement et suppression avec
 * report couvrent les couches, et les murs restent conformes à leur type.
 */
import { describe, expect, it } from "vitest";
import type { CoucheMur } from "./annotations.js";
import { appliquerDeltaPlanche, differencePlanche, lireModelePlanche } from "./delta.js";
import { type Modele, contexte, modeleVide, modifierAnnotations } from "./geometrie-libre.js";
import { nettoyerModele } from "./controle.js";
import { bilanRemplacement, emploiMatieres, remplacerMatiere, supprimerMatiere } from "./matieres.js";
import { murIntact, mursDuModele, poserMurs } from "./murs.js";
import { creerTypeMur, estTypeMur, modifierTypeMur, murConformeAuType } from "./types-murs.js";
import { v3 } from "./vecteur.js";

const ok = <T extends { ok: boolean }>(r: T): Extract<T, { ok: true }> => {
  if (!r.ok) throw new Error(JSON.stringify(r));
  return r as Extract<T, { ok: true }>;
};
const COUCHES: CoucheMur[] = [{ nom: "Parement", epaisseur: 0.105, materiau: "mb" }, { nom: "Isolant", epaisseur: 0.12, materiau: "ml" }, { nom: "Doublage", epaisseur: 0.013 }];
const avecMatieres = (m: Modele): Modele =>
  modifierAnnotations(m, (a) => {
    a.materiaux["mb"] = { id: "mb", nom: "Brique rouge", couleur: "#a5532f" };
    a.materiaux["ml"] = { id: "ml", nom: "Laine minérale", couleur: "#f1d77a" };
    a.materiaux["mp"] = { id: "mp", nom: "Plâtre", couleur: "#f4f2ec" };
  }).modele;

/** Matière posée sur le groupe de chaque couche d'un mur (dans l'ordre des couches). */
const matieresDesCouches = (m: Modele, occ: string): (string | null)[] => Object.values(contexte(m, occ).occurrences).map((o) => o.materiau ?? null);

function planche() {
  const t = ok(creerTypeMur(avecMatieres(modeleVide()), "Mur ext. 238", COUCHES));
  let m = t.modele;
  for (const y of [0, 3]) m = ok(poserMurs(m, [[v3(0, y, 0), v3(4, y, 0)]], { epaisseur: 0.238, hauteur: 2.5, reference: "interieur", couches: COUCHES, type: t.id })).modele;
  return { m, type: t.id };
}

describe("F12 lot 1d : matière d'une couche de mur", () => {
  it("le type garde la matière de ses couches ; les murs la montrent sur le groupe de chaque couche ; relecture", () => {
    const { m, type } = planche();
    expect(m.annotations!.typesMurs![type]!.couches).toEqual(COUCHES);
    const murs = mursDuModele(m);
    expect(murs).toHaveLength(2);
    for (const w of murs) {
      expect(w.couches).toEqual(COUCHES);
      expect(matieresDesCouches(m, w.occurrence)).toEqual(["mb", "ml", null]);
      expect(murIntact(m, w)).toBe(true);
      expect(murConformeAuType(m, w)).toBe(true);
    }
    expect(estTypeMur(type, m.annotations!.typesMurs![type])).toBe(true);
    expect(estTypeMur(type, { ...m.annotations!.typesMurs![type]!, couches: [{ nom: null, epaisseur: 0.2, materiau: "" }] })).toBe(false);
    expect(estTypeMur(type, { ...m.annotations!.typesMurs![type]!, couches: [{ nom: null, epaisseur: 0.2, autre: 1 }] })).toBe(false);
    const relu = lireModelePlanche(JSON.parse(JSON.stringify(m)));
    expect(relu?.annotations?.typesMurs?.[type]?.couches).toEqual(COUCHES);
    expect(relu && mursDuModele(relu).map((w) => w.couches)).toEqual([COUCHES, COUCHES]);
    const d = differencePlanche(modeleVide(), m);
    expect(d).not.toBeNull();
    expect(appliquerDeltaPlanche(modeleVide(), d!)).not.toBeNull();
  });

  it("une matière de couche changée reconstruit les murs du type en un pas", () => {
    const { m, type } = planche();
    const suite = COUCHES.map((c, k) => (k === 2 ? { ...c, materiau: "mp" } : c));
    const r = modifierTypeMur(m, type, { couches: suite });
    if (!r.ok) throw new Error(r.erreur);
    expect(r.reconstruits).toHaveLength(2);
    for (const w of mursDuModele(r.modele)) {
      expect(matieresDesCouches(r.modele, w.occurrence)).toEqual(["mb", "ml", "mp"]);
      expect(murConformeAuType(r.modele, w)).toBe(true);
    }
    // Retirer la matière d'une couche la retire des murs.
    const sans = modifierTypeMur(r.modele, type, { couches: suite.map((c, k) => (k === 0 ? { nom: c.nom, epaisseur: c.epaisseur } : c)) });
    if (!sans.ok) throw new Error(sans.erreur);
    for (const w of mursDuModele(sans.modele)) expect(matieresDesCouches(sans.modele, w.occurrence)).toEqual([null, "ml", "mp"]);
  });

  it("emploi, remplacement et suppression avec report couvrent les couches ; les murs restent conformes et intacts", () => {
    const { m, type } = planche();
    const e = emploiMatieres(m);
    expect(e["ml"]).toEqual({ faces: 0, objets: 2, couches: 1 });
    expect(e["mp"]).toEqual({ faces: 0, objets: 0, couches: 0 });
    expect(bilanRemplacement(m, "ml")).toMatchObject({ objets: 2, couches: 1 });
    const r = remplacerMatiere(m, "ml", "mp");
    if (!r.ok) throw new Error(r.erreur);
    expect(r.bilan).toMatchObject({ objets: 2, couches: 1 });
    expect(r.modele.annotations!.typesMurs![type]!.couches.map((c) => c.materiau ?? null)).toEqual(["mb", "mp", null]);
    for (const w of mursDuModele(r.modele)) {
      expect(w.couches!.map((c) => c.materiau ?? null)).toEqual(["mb", "mp", null]);
      expect(matieresDesCouches(r.modele, w.occurrence)).toEqual(["mb", "mp", null]);
      expect(murIntact(r.modele, w)).toBe(true);
      expect(murConformeAuType(r.modele, w)).toBe(true);
    }
    // Supprimer sans report : la couche n'a plus de matière ; le mur reste conforme.
    const s = supprimerMatiere(m, "mb", null);
    if (!s.ok) throw new Error(s.erreur);
    expect(s.modele.annotations!.materiaux["mb"]).toBeUndefined();
    expect(s.modele.annotations!.typesMurs![type]!.couches[0]).toEqual({ nom: "Parement", epaisseur: 0.105 });
    for (const w of mursDuModele(s.modele)) {
      expect(matieresDesCouches(s.modele, w.occurrence)).toEqual([null, "ml", null]);
      expect(murConformeAuType(s.modele, w)).toBe(true);
    }
    // Un remplacement limité à une sélection ne touche pas aux couches.
    const sel = remplacerMatiere(m, "ml", "mp", { genre: "selection", dans: undefined, ids: [] });
    expect(sel.ok && sel.bilan.couches).toBe(0);
  });

  it("un type sans mur : sa couche compte et suit un remplacement", () => {
    const t = ok(creerTypeMur(avecMatieres(modeleVide()), "Cloison", [{ nom: null, epaisseur: 0.1, materiau: "mp" }]));
    expect(emploiMatieres(t.modele)["mp"]).toEqual({ faces: 0, objets: 0, couches: 1 });
    const r = remplacerMatiere(t.modele, "mp", "mb");
    expect(r.ok && r.modele.annotations!.typesMurs![t.id]!.couches).toEqual([{ nom: null, epaisseur: 0.1, materiau: "mb" }]);
  });
  it("le nettoyage garde la matière d'une couche, même sans mur posé (relecture Codex #745)", () => {
    const t = ok(creerTypeMur(avecMatieres(modeleVide()), "Mur ext. 238", COUCHES));
    const r = nettoyerModele(t.modele);
    expect(Object.keys(r.modele.annotations!.materiaux!).sort()).toEqual(["mb", "ml"]);
    expect(r.retires.materiauxInutilises).toBe(1);
  });
});
