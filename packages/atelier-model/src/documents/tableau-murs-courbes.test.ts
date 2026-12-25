import { describe, expect, it } from "vitest";
import { texteEtiquette } from "../annotations-fabrication.js";
import { CONTRAT_COMMANDES, appliquerLot } from "../commandes/index.js";
import { modeleVide, type Occurrence } from "../modele.js";
import { quantites } from "../quantites.js";
import { m, pt } from "../unites.js";
import { genererTableau } from "./tableaux.js";

/** Demi-cercle de rayon 2 m : corde 4 m, arc 2π m ; une porte de 1 × 2 m au milieu. */
const etat = appliquerLot(modeleVide(), { requestId: "r", baseRevision: 0, contract: CONTRAT_COMMANDES, label: "r", commands: [
  { type: "niveau.creer", params: { id: "n", nom: "RdC", elevation: 0, hauteur: 3 } },
  { type: "mur.tracer", params: { id: "w", niveauId: "n", a: pt(0, 0), b: pt(4, 0), epaisseur: m(0.2), hauteur: m(3), renflement: 1 } },
  { type: "ouverture.poser", params: { id: "p", classe: "porte", murHoteId: "w", position: 0.5, largeur: m(1), hauteur: m(2) } },
] }).etat;

describe("mur courbe : une seule longueur, celle de l'arc", () => {
  it("le tableau des murs donne la longueur et la surface de l'arc, comme la synthèse", () => {
    const t = genererTableau(etat, "murs");
    expect(t.lignes.map((l) => [l[4], l[7]])).toEqual([[6.283, 16.85]]); // 2π × 3 − 2
    expect(t.total![4]).toBe(6.28);
    expect(genererTableau(etat, "synthese").total![5]).toBe(6.28);
    expect(quantites(etat).totaux.longueurMurs).toBeCloseTo(2 * Math.PI, 6);
  });

  it("l'étiquette « longueur » d'un mur lit l'arc", () => {
    const etiquette = { classe: "etiquette", params: { objetId: "w", champ: "{longueur}" } } as unknown as Occurrence<"etiquette">;
    expect(texteEtiquette(etat, etiquette)).toBe("6,283 m");
  });
});
