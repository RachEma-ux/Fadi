import { ajouterRectangle, ajouterSegments, effacerEntites, modeleVide, type Modele } from "@parcours/sandbox-planche-model";
import { expect, it } from "vitest";
import { gesteTient } from "./geste-conserve";

const v = (x: number, y: number, z = 0) => ({ x, y, z });
const base = ajouterRectangle(modeleVide(), v(0, 0), v(2, 0), v(0, 2)).modele;
const [face] = Object.keys(base.racine.faces) as [string];
const ligne = (m: Modele, a: ReturnType<typeof v>, b: ReturnType<typeof v>) => ajouterSegments(m, [[a, b]]).modele;

it("l'extension dessine ailleurs : premier point posé ou face choisie, le geste continue", () => {
  const apres = ligne(base, v(5, 5), v(6, 5));
  expect(gesteTient({ phase: "suite", points: [v(0, 0)] }, base, apres)).toBe(true);
  expect(gesteTient({ entites: [face], depart: v(0, 0) }, base, apres)).toBe(true);
  expect(gesteTient(null, base, apres)).toBe(true);
});

it("l'extension efface, coupe ou déplace ce que le geste désigne : il ne continue pas", () => {
  expect(gesteTient({ entites: [face] }, base, effacerEntites(base, [face]).modele)).toBe(false);
  expect(gesteTient({ cible: { face } }, base, ligne(base, v(1, 0), v(1, 2)))).toBe(false);
  const s = base.racine.faces[face]!.exterieur[0]!;
  const deplacee: Modele = { ...base, racine: { ...base.racine, sommets: { ...base.racine.sommets, [s]: { ...base.racine.sommets[s]!, position: v(-1, 0) } } } };
  expect(gesteTient({ choix: new Set([face]) }, base, deplacee)).toBe(false);
  // Le dessin gardé pour corriger la dernière opération ne désigne rien.
  expect(gesteTient({ derniere: { avant: base, apres: base, params: { face } } }, base, effacerEntites(base, [face]).modele)).toBe(true);
});
