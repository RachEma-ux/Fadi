/**
 * Suite d'O61 (25.12.2026) : logique de l'outil « Poser une pièce de cette famille » — aperçu ligne par ligne, refus
 * d'une valeur nulle ou négative avec motif, ce qui manque, prévision des pièces qui suivront (même calcul que la
 * commande). Famille SYNTHÉTIQUE de recette, valeurs fictives.
 */
import { describe, expect, it } from "vitest";
import { appliquerLot, CONTRAT_COMMANDES, modeleVide, type Commande, type ModeleAtelier, type Occurrence, type ParamsFamille } from "@parcours/atelier-model";
import { apercuPose, effetsTailleActive, motifPieceEnClair, piecesDeLaFamille, sourcePose } from "./donnees-projet-ops";

const pt = (x: number, y: number) => ({ x, y, frame: "local" as const, unit: "m" as const });
const m = (value: number) => ({ value, unit: "m" as const });
let n = 0;
const lot = (etat: ModeleAtelier, commands: Commande[]) => appliquerLot(etat, { requestId: `dp-${++n}`, baseRevision: 0, contract: CONTRAT_COMMANDES, label: "lot", commands }).etat;
const FAMILLE = { id: "f1", nom: "Équerre de recette", parametres: { a: { expression: "10", unite: "mm" }, b: { expression: "a * 2", unite: "mm" }, n: { expression: "3", unite: null } }, configurations: { M6: { a: 6 }, M8: { a: 8 }, Z: { a: 0 } }, active: "M6" };
const base = () => lot(modeleVide(), [
  { type: "niveau.creer", params: { id: "n1", nom: "RDC", elevation: 0, hauteur: 3 } },
  { type: "ontologie.activer", params: { nom: "mechanical" } },
  { type: "poteau.creer", params: { id: "po", niveauId: "n1", point: pt(2, 1), formeId: "rectangle", largeur: m(0.2), profondeur: m(0.3), hauteur: m(1), angle: { value: 0, unit: "deg" } } },
  { type: "poteau.creer", params: { id: "po2", niveauId: "n1", point: pt(5, 1), formeId: "rectangle", largeur: m(0.2), profondeur: m(0.3), hauteur: m(1), angle: { value: 0, unit: "deg" } } },
  { type: "famille.definir", params: FAMILLE },
]);
const poteau = (e: ModeleAtelier, id = "po") => e.objets[id] as Occurrence<"poteau">;
const params = (e: ModeleAtelier) => e.definitions["f1"]!.params as unknown as ParamsFamille;

describe("poser une pièce de cette famille (outil)", () => {
  it("sélection : ce qui manque est dit (aucun, plusieurs, autre objet)", () => {
    const e = base();
    expect(sourcePose(e, []).etat).toBe("aucune");
    expect(sourcePose(e, ["po", "po2"])).toEqual({ etat: "plusieurs", n: 2 });
    expect(sourcePose(e, ["po"]).etat).toBe("ok");
  });

  it("aperçu ligne par ligne : liée = famille convertie en mètres, sans lien = poteau ; aucune dimension liée refusée", () => {
    const e = base();
    const a = apercuPose(e, poteau(e), "f1", { largeur: "a" });
    expect(a.motif).toBeNull();
    expect(a.lignes.find((l) => l.dimension === "largeur")).toMatchObject({ parametre: "a", valeur: 6, unite: "mm", metres: 0.006, motif: null });
    expect(a.lignes.find((l) => l.dimension === "profondeur")).toMatchObject({ parametre: null, metres: 0.3 });
    expect(apercuPose(e, poteau(e), "f1", {}).motif).toBe("aucune dimension liée");
  });

  it("valeur nulle ou négative refusée avec son motif, sur la ligne et pour la pose", () => {
    const e = lot(base(), [{ type: "famille.definir", params: { ...FAMILLE, active: "Z" } }]);
    const a = apercuPose(e, poteau(e), "f1", { largeur: "a" });
    expect(a.lignes.find((l) => l.dimension === "largeur")?.motif).toMatch(/positive/);
    expect(motifPieceEnClair(a.motif ?? "").texte).toMatch(/positive/);
  });

  it("prévision : le nombre annoncé est celui des pièces qui suivront ; une pièce bloquée est listée avec son motif", () => {
    let e = base();
    e = lot(e, [
      { type: "pieceMecanique.creer", params: { id: "p1", sourceId: "po", famille: { id: "f1", liens: { largeur: "a" } } } },
      { type: "pieceMecanique.creer", params: { id: "p2", sourceId: "po2", famille: { id: "f1", liens: { largeur: "a" } } } },
    ]);
    const vers = (active: string) => ({ ...params(e), active });
    expect(effetsTailleActive(e, "f1", vers("M6")).pieces).toBe(0);
    const m8 = effetsTailleActive(e, "f1", vers("M8"));
    expect(m8.suivront.sort()).toEqual(["p1", "p2"]);
    const z = effetsTailleActive(e, "f1", vers("Z"));
    expect(z.suivront).toEqual([]);
    expect(z.bloquees.map((b) => b.id).sort()).toEqual(["p1", "p2"]);
    expect(motifPieceEnClair(z.bloquees[0]!.motif).texte).toMatch(/positive/);
    // La commande met réellement à jour le nombre annoncé.
    const apres = lot(lot(e, [{ type: "famille.definir", params: { ...FAMILLE, active: "M8" } }]), [{ type: "pieceMecanique.suivreFamille", params: { ids: m8.suivront } }]);
    expect(piecesDeLaFamille(apres, "f1").lignes.every((l) => l.etat === "a-jour" && l.taille === "M8")).toBe(true);
  });

  it("relecture du 25.12 : un poteau déplacé depuis la pose est annoncé (nombre de pièces, distance) ; sans déplacement, rien n'est annoncé", () => {
    let e = lot(base(), [
      { type: "pieceMecanique.creer", params: { id: "p1", sourceId: "po", famille: { id: "f1", liens: { largeur: "a" } } } },
      { type: "pieceMecanique.creer", params: { id: "p2", sourceId: "po2", famille: { id: "f1", liens: { largeur: "a" } } } },
    ]);
    const vers = (active: string) => ({ ...params(e), active });
    expect(effetsTailleActive(e, "f1", vers("M8")).deplacees).toEqual([]);
    e = lot(e, [{ type: "objet.modifier", params: { id: "po", params: { point: pt(12, 1) } } }]);
    const m8 = effetsTailleActive(e, "f1", vers("M8"));
    expect(m8.suivront.sort()).toEqual(["p1", "p2"]);
    expect(m8.deplacees.map((d) => d.id)).toEqual(["p1"]);
    expect(m8.deplacees[0]!.distance).toBeCloseTo(10, 6);
    // Après l'enregistrement de la taille (« Plus tard »), la liste des pièces annonce le même déplacement.
    const plusTard = lot(e, [{ type: "famille.definir", params: { ...FAMILLE, active: "M8" } }]);
    expect(piecesDeLaFamille(plusTard, "f1").deplacees.map((d) => d.id)).toEqual(["p1"]);
  });
});
