/** Le dessin 2D s'ouvre vide : aucune dimension proposée, le bouton attend et dit ce qui manque, une case vide n'est jamais 0. */
import { describe, expect, it } from "vitest";
import en from "../../../../lib/i18n/en.json";
import { aideChamp, champsFormulaire, champsManquants, sensPartage, soumettre, SOMMETS_INITIAUX, VALEURS_INITIALES, valeursObjet, valeursPourOutil, type Valeurs } from "./formulaire";
import type { StudioToolId } from "../raccourcis";
import { commandeCote } from "./trace";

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
  it("une valeur ne passe pas d'un outil à l'autre sous un autre libellé ; la position et le rayon restent", () => {
    const saisi = { ...VALEURS_INITIALES, x: 0, y: 0, a: 2, b: 1, r: 3 }, sens = sensPartage("studio.dessin.rectangle", null);
    const manque = (tool: StudioToolId, s = sens) => champsManquants(tool, null, valeursPourOutil(saisi, s, tool, null), "", "");
    expect(manque("studio.dessin.rectangle")).toEqual([]);
    expect(manque("studio.dessin.ligne")).toEqual(["X final", "Y final"]);
    expect(manque("studio.dessin.cote")).toEqual(["X final", "Y final"]);
    expect(manque("studio.dessin.cote-angulaire").slice(0, 2)).toEqual(["Premier rayon X", "Premier rayon Y"]);
    expect(manque("studio.dessin.symetrie")).toEqual(["Axe : X du second point", "Axe : Y du second point"]);
    expect(manque("studio.dessin.cercle")).toEqual([]);
    expect(manque("studio.dessin.cote", sensPartage("studio.dessin.ligne", null))).toEqual([]);
  });
  it("un décalage de cote vidé manque, au formulaire comme au pointeur : il ne redevient pas 0,5", () => {
    const vide = { ...VALEURS_INITIALES, x: 0, y: 0, a: 4, b: 0, offset: Number.NaN };
    expect(champsManquants("studio.dessin.cote", null, vide, "", "")).toEqual(["Décalage"]);
    const c = { nouvelId: () => "n", layerId: null, decalageCote: Number.NaN } as never;
    expect(commandeCote(c, { point: { x: 0, y: 0 }, accroche: null }, { point: { x: 4, y: 0 }, accroche: null })).toEqual({ type: "erreur", message: "Saisissez le décalage de la cote." });
  });
  it("les dimensions reprises d'un rectangle sélectionné servent à le modifier, pas à tracer une ligne", () => {
    const o = { id: "r", type: "rectangle", layerId: "c", origin: { x: 1, y: 1 }, width: 2, height: 1 } as never;
    const { maj, sens } = valeursObjet(o), v = maj!(VALEURS_INITIALES);
    expect(champsManquants("studio.dessin.modifier", o, valeursPourOutil(v, sens!, "studio.dessin.modifier", o), "", "")).toEqual([]);
    expect(champsManquants("studio.dessin.ligne", o, valeursPourOutil(v, sens!, "studio.dessin.ligne", o), "", "")).toEqual(["X final", "Y final"]);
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
