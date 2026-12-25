import { ajouterRectangle, glbDeScene, modeleVide, preparerScenePresentation, v3, type Modele } from "@parcours/sandbox-planche-model";

const I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] as const;
const carre = (d: number) => ajouterRectangle(modeleVide(), v3(d, 0, 0), v3(4, 0, 0), v3(0, 4, 0)).modele.racine;

/** Une scène publiée : un mur, et un terrain fictif dont des sommets portent la marque 77,125. */
export function scenesAvecTerrain(): { complete: string; allegee: string } {
  const m = {
    ...modeleVide(),
    racine: { ...modeleVide().racine, occurrences: {
      m: { id: "m", definition: "dm", transformation: I, nom: "Mur" },
      t: { id: "t", definition: "dt", transformation: I, nom: "Relief", donnees: { "terrain-site": {} } },
    } },
    definitions: { dm: { id: "dm", nom: "Mur", genre: "groupe", contenu: carre(1) }, dt: { id: "dt", nom: "Terrain", genre: "groupe", contenu: carre(77.125) } },
  } as unknown as Modele;
  const s = preparerScenePresentation(m, { nom: "Maison exemple" });
  return { complete: Buffer.from(glbDeScene(s.complete)).toString("base64"), allegee: Buffer.from(glbDeScene(s.allegee)).toString("base64") };
}

/** La publication lue porte-t-elle le terrain ou l'orientation du soleil ? */
export function montreLeLieu(p: { scenes: { complete: string; allegee: string }; soleil: unknown }): boolean {
  const marque = Buffer.alloc(4);
  marque.writeFloatLE(77.125);
  return p.soleil !== null || [p.scenes.complete, p.scenes.allegee].some((s) => Buffer.from(s, "base64").includes(marque));
}
