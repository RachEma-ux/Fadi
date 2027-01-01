/**
 * Référence du dessin 3D de P.118 (critère 4 du moteur 3D) : les triangles de chaque classe d'objets de l'exemple public.
 * Un écart ici veut dire que l'exemple ou une géométrie a changé. Ne corriger une valeur qu'avec son explication dans
 * `docs/workstreams/moteur-3d/CRITERES-ACCEPTATION.md`. Le total à l'écran est contrôlé par `moteur-3d-sans-gpu.mjs`.
 */
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { importerModeleNatif, type JeuNatif } from "../import/natif.js";
import { maillagesModele } from "./maillage.js";

it("P.118 : objets et triangles de chaque classe, comme dans la référence", () => {
  const jeu = JSON.parse(readFileSync(new URL("../../../../apps/api/src/data/examples/p118-native-model.json", import.meta.url), "utf8")) as JeuNatif;
  const { modele } = importerModeleNatif(jeu);
  const releve: Record<string, [objets: number, triangles: number]> = {};
  const maillages = maillagesModele(modele);
  for (const m of maillages) {
    const r = (releve[m.classe] ??= [0, 0]);
    r[0] += 1;
    r[1] += m.indices.length / 3;
  }
  expect(releve).toEqual({
    mur: [220, 7692], porte: [84, 1008], fenetre: [127, 1524], dalle: [6, 850], toiture: [2, 44], poteau: [120, 1440],
    escalier: [27, 2868], piece: [74, 581], espace: [45, 140], solide: [835, 48872],
  });
  const total = (liste: typeof maillages) => liste.reduce((t, m) => t + m.indices.length / 3, 0);
  expect(total(maillages)).toBe(65019);
  // À l'écran, un objet translucide est dessiné deux fois (dos, puis face) : 67 624 triangles, comme le lit la recette.
  expect(total(maillages) + total(maillages.filter((m) => m.opacite < 1))).toBe(67624);
});
