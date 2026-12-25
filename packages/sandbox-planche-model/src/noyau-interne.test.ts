import { describe, expect, it } from "vitest";
import { ajouterSegments, grouperVide, modeleVide, pousserTirer, type Resultat } from "./geometrie-libre.js";
import { MESSAGE_RAPPORT_OMIS, rapportOmis, sansRapport } from "./noyau-interne.js";
import * as index from "./index.js";

const carre = [[{ x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }], [{ x: 1, y: 0, z: 0 }, { x: 1, y: 1, z: 0 }], [{ x: 1, y: 1, z: 0 }, { x: 0, y: 1, z: 0 }], [{ x: 0, y: 1, z: 0 }, { x: 0, y: 0, z: 0 }]] as const;

describe("opérations intermédiaires sans rapport (interne au noyau)", () => {
  it("rendent le même modèle et les mêmes données qu'avec le rapport", () => {
    const complet = ajouterSegments(modeleVide(), carre);
    const omis = sansRapport(() => ajouterSegments(modeleVide(), carre));
    expect(omis.modele).toEqual(complet.modele);
    const face = Object.keys(complet.modele.racine.faces)[0]!;
    expect(sansRapport(() => pousserTirer(complet.modele, face, 2)).modele).toEqual(pousserTirer(complet.modele, face, 2).modele);
    const g = grouperVide(complet.modele, { nom: "Mur" });
    const gOmis = sansRapport(() => grouperVide(complet.modele, { nom: "Mur" }));
    expect([gOmis.modele, gOmis.occurrence, gOmis.definition]).toEqual([g.modele, g.occurrence, g.definition]);
  });

  it("n'ont pas de rapport au type, et une lecture forcée est refusée par une erreur explicite", () => {
    const r = sansRapport(() => ajouterSegments(modeleVide(), carre));
    // @ts-expect-error — un résultat sans rapport n'a pas de champ « rapport » : l'oubli se voit à la compilation.
    const lu = () => r.rapport.crees;
    expect(lu).toThrow(MESSAGE_RAPPORT_OMIS);
    const force = r as unknown as Resultat;
    expect(() => force.rapport.modifies).toThrow(MESSAGE_RAPPORT_OMIS);
    expect(() => force.rapport.supprimes).toThrow(MESSAGE_RAPPORT_OMIS);
  });

  it("ne valent que pendant l'opération demandée, même si elle échoue", () => {
    expect(rapportOmis()).toBe(false);
    expect(() => sansRapport(() => { throw new Error("échec"); })).toThrow("échec");
    expect(rapportOmis()).toBe(false);
    expect(ajouterSegments(modeleVide(), carre).rapport.crees.length).toBeGreaterThan(0);
  });

  it("restent internes : l'index du paquet ne les offre pas", () => {
    for (const nom of ["sansRapport", "rapportOmis", "RAPPORT_OMIS", "MESSAGE_RAPPORT_OMIS"]) expect(nom in index, nom).toBe(false);
  });
});
