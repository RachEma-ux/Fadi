/** Le dessin 2D s'ouvre vide : aucune dimension proposée, le bouton attend et dit ce qui manque, une case vide n'est jamais 0. */
import { describe, expect, it } from "vitest";
import en from "../../../../lib/i18n/en.json";
import { aideChamp, champsFormulaire, champsManquants, soumettre, SOMMETS_INITIAUX, VALEURS_INITIALES, type Valeurs } from "./formulaire";
import type { StudioToolId } from "../raccourcis";

const OUTILS: [StudioToolId, string[]][] = [
  ["studio.dessin.rectangle", ["X", "Y", "Largeur", "Hauteur"]],
  ["studio.dessin.ligne", ["X", "Y", "X final", "Y final"]],
  ["studio.dessin.cercle", ["Centre X", "Centre Y", "Rayon"]],
  ["studio.dessin.arc", ["Centre X", "Centre Y", "Rayon", "Angle de début (°)", "Angle de fin (°)"]],
  ["studio.dessin.polyligne", ["Sommets"]],
  ["studio.dessin.cote", ["X", "Y", "X final", "Y final"]],
  ["studio.dessin.cote-angulaire", ["Sommet X", "Sommet Y", "Premier rayon X", "Premier rayon Y", "Second rayon X", "Second rayon Y"]],
  ["studio.dessin.texte", ["Texte", "X", "Y"]],
  ["studio.dessin.deplacer", ["Déplacement X", "Déplacement Y"]],
  ["studio.dessin.decaler", ["Distance"]],
  ["studio.dessin.copier", ["Déplacement X", "Déplacement Y"]],
  ["studio.dessin.rotation", ["Centre X", "Centre Y", "Angle (°)"]],
  ["studio.dessin.echelle", ["Centre X", "Centre Y", "Facteur"]],
];
const envoi = (tool: StudioToolId, values: Valeurs) => soumettre({ tool, values, sommetsTexte: SOMMETS_INITIAUX, fermee: false, selected: null, selectionIds: ["a"], drawing: null, creation: { nouvelId: () => "n" } as never });

describe("Dessin 2D ouvert vide", () => {
  it.each(OUTILS)("%s : ce qui manque est nommé, rien n'est créé", (tool, attendus) => {
    expect(champsManquants(tool, null, VALEURS_INITIALES, SOMMETS_INITIAUX, "")).toEqual(attendus);
    expect(envoi(tool, VALEURS_INITIALES).type).toBe("erreur");
  });
  it("un 0 saisi est une valeur ; une case vidée manque de nouveau", () => {
    const saisi = { ...VALEURS_INITIALES, x: 0, y: 0, a: 2, b: 1 };
    expect(champsManquants("studio.dessin.rectangle", null, saisi, "", "")).toEqual([]);
    expect(envoi("studio.dessin.rectangle", saisi).type).toBe("commandes");
    expect(champsManquants("studio.dessin.rectangle", null, { ...saisi, a: Number.NaN }, "", "")).toEqual(["Largeur"]);
  });
  it("l'aide nomme la grandeur et l'unité, sans chiffre, en français et en anglais", () => {
    for (const [tool] of [...OUTILS, ["studio.dessin.symetrie"] as unknown as [StudioToolId]]) {
      const { fields, label } = champsFormulaire(tool, null);
      for (const k of fields.filter((c) => c !== "garder" && c !== "volumes")) {
        const aide = aideChamp(k, label(k));
        expect(aide).not.toMatch(/\d/);
        expect(en, aide).toHaveProperty([aide]);
      }
    }
  });
});
