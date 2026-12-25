import { describe, expect, it } from "vitest";
import { appliquerLot, CONTRAT_COMMANDES, m, modeleVide, pt, type Commande, type ModeleAtelier } from "@parcours/atelier-model";
import { departs, piecesDisponibles } from "./AjouterPieces";

const lot = (etat: ModeleAtelier, commands: Commande[]) => appliquerLot(etat, { requestId: "t", baseRevision: 0, contract: CONTRAT_COMMANDES, label: "t", commands }).etat;
const etat = lot(modeleVide(), [
  { type: "niveau.creer", params: { id: "rdc", nom: "Bas", elevation: 0, ordre: 0 } },
  { type: "ontologie.activer", params: { nom: "mechanical" } },
  ...["po", "po2", "po3"].map((id, i) => ({ type: "poteau.creer", params: { id, niveauId: "rdc", nom: id, point: pt(i * 2, 0), largeur: m(0.2), profondeur: m(0.2), hauteur: m(1), formeId: "rectangle" } })),
  { type: "assemblage.creer", params: { id: "ve", niveauId: "rdc", nom: "Vérin", position: pt(5, 5) } },
  { type: "assemblage.creer", params: { id: "pa", niveauId: "rdc", nom: "Palier", position: pt(0, 0) } },
  { type: "pieceMecanique.creer", params: { id: "ba", sourceId: "po", nom: "Bague", assemblageId: "pa" } },
  { type: "pieceMecanique.creer", params: { id: "co", sourceId: "po2", nom: "Corps", assemblageId: "pa", fixe: true } },
  { type: "pieceMecanique.creer", params: { id: "ti", sourceId: "po3", nom: "Tige" } },
  { type: "liaison.creer", params: { id: "li", type: "glissiere", a: "ba", b: "co" } },
]);

describe("ajouter des pièces existantes à un assemblage (O63)", () => {
  it("propose les pièces des autres assemblages et celles qui n'en ont pas, avec leurs liaisons", () => {
    expect(piecesDisponibles(etat, "ve").map((d) => [d.piece.params.nom, d.assemblage?.params.nom ?? null, d.liaisons])).toEqual([["Bague", "Palier", 1], ["Corps", "Palier", 1], ["Tige", null, 0]]);
    expect(piecesDisponibles(etat, "pa").map((d) => d.piece.id)).toEqual(["ti"]);
  });
  it("annonce une liaison à réparer seulement si l'autre pièce ne suit pas", () => {
    const d = piecesDisponibles(etat, "ve");
    expect(departs(etat, d, new Set(["ba", "ti"])).map((x) => [x.d.piece.id, x.rompues])).toEqual([["ba", 1]]);
    expect(departs(etat, d, new Set(["ba", "co"])).map((x) => x.rompues)).toEqual([0, 0]);
  });
  it("la pièce rattachée garde sa place dans le niveau", () => {
    const e2 = lot(etat, [{ type: "assemblage.rattacher", params: { id: "ve", pieces: ["ti"] } }]);
    expect(piecesDisponibles(e2, "ve").map((d) => d.piece.id)).toEqual(["ba", "co"]);
    expect((e2.objets["ti"] as { params: { emprise: unknown } }).params.emprise).toEqual((etat.objets["ti"] as { params: { emprise: unknown } }).params.emprise);
  });
});
