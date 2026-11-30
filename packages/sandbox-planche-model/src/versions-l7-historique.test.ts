import { describe, expect, it } from "vitest";
import { ajouterRectangle, deplacer, grouper, modeleVide, peindreOccurrences, pousserTirer, type Modele } from "./geometrie-libre.js";
import { v3 } from "./vecteur.js";
import { changementObjet, extraireObjets, memeEtatObjet, nomObjet, retablirObjet } from "./versions-l7.js";
import { lireModelePlanche } from "./delta.js";

const boite = (m: Modele, x: number, nom: string): Modele => {
  const r = ajouterRectangle(m, v3(x, 0, 0), v3(x + 2, 0, 0), v3(x, 2, 0)).modele;
  const neuves = Object.keys(r.racine.faces).filter((f) => !Object.keys(m.racine.faces).includes(f));
  const b = pousserTirer(r, neuves[0]!, 1).modele;
  return grouper(b, [...Object.keys(b.racine.faces), ...Object.keys(b.racine.aretes)], { nom, genre: "groupe" }).modele;
};
const deux = (): Modele => boite(boite(modeleVide(), 0, "Abri"), 5, "Remise");
const idDe = (m: Modele, nom: string) => Object.keys(m.racine.occurrences).find((id) => m.definitions[m.racine.occurrences[id]!.definition]?.nom === nom)!;

describe("F19, lot 2 — historique d'un objet", () => {
  it("changement d'un objet : ajouté, aspects changés, absent", () => {
    const a = deux();
    const abri = idDe(a, "Abri");
    const b = peindreOccurrences(a, [abri], "m1").modele;
    expect(changementObjet(null, a, abri)).toBe("ajoute");
    expect(changementObjet(modeleVide(), a, abri)).toBe("ajoute");
    expect(changementObjet(a, b, abri)).toEqual(["matiere"]);
    expect(changementObjet(a, a, abri)).toEqual([]);
    expect(changementObjet(a, modeleVide(), abri)).toBeNull();
    expect(memeEtatObjet(a, b, abri)).toBe(false);
    expect(memeEtatObjet(a, b, idDe(a, "Remise"))).toBe(true);
    expect(nomObjet(a, abri)).toBe("Abri");
  });

  it("rétablir cet objet seul : l'autre objet garde ses changements", () => {
    const a = deux();
    const abri = idDe(a, "Abri");
    const remise = idDe(a, "Remise");
    // Après : Abri déplacé et peint, Remise déplacée.
    let b = deplacer(a, [abri, remise], v3(0, 3, 0)).modele;
    b = peindreOccurrences(b, [abri], "m1").modele;
    const r = retablirObjet(a, b, abri)!;
    expect(memeEtatObjet(r, a, abri)).toBe(true);
    expect(memeEtatObjet(r, b, remise)).toBe(true);
    expect(memeEtatObjet(r, a, remise)).toBe(false);
  });

  it("objet absent de la source ou de la cible : rien", () => {
    const a = deux();
    const abri = idDe(a, "Abri");
    expect(retablirObjet(modeleVide(), a, abri)).toBeNull();
    expect(retablirObjet(a, modeleVide(), abri)).toBeNull();
  });

  it("aucune annotation reprise inutilement", () => {
    const a = deux();
    const abri = idDe(a, "Abri");
    const b = deplacer(a, [abri], v3(1, 0, 0)).modele;
    expect(retablirObjet(a, b, abri)!.annotations).toBe(b.annotations);
  });
});

describe("F19, lot 3 — extraire en Planche liée", () => {
  it("les objets partent dans un dessin à part, à la même place ; ils quittent celui-ci", () => {
    const a = deux();
    const abri = idDe(a, "Abri");
    const remise = idDe(a, "Remise");
    const r = extraireObjets(a, [abri])!;
    expect(Object.keys(r.extrait.racine.occurrences)).toEqual([abri]);
    expect(memeEtatObjet(r.extrait, a, abri)).toBe(true);
    expect(r.extrait.prochainId).toBe(a.prochainId);
    expect(r.reste.racine.occurrences[abri]).toBeUndefined();
    expect(memeEtatObjet(r.reste, a, remise)).toBe(true);
    expect(lireModelePlanche(JSON.parse(JSON.stringify(r.extrait)))).not.toBeNull();
  });
  it("un identifiant qui n'est pas un objet de la racine : rien", () => {
    expect(extraireObjets(deux(), ["zz"])).toBeNull();
    expect(extraireObjets(deux(), [])).toBeNull();
  });
});
