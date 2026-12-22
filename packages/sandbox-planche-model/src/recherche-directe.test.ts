/** Retrouver un objet ne parcourt pas le dessin : le test compte les objets lus, jamais un temps. */
import { describe, expect, it } from "vitest";
import { type Id, type Modele, ajouterRectangle, boiteOccurrence, composer, deplacer, grouper, matriceMonde, modeleVide, pousserTirer } from "./geometrie-libre.js";

const v3 = (x: number, y: number, z: number) => ({ x, y, z });

/** `n` boîtes groupées à la racine, à un mètre et demi l'une de l'autre. */
function rangee(n: number): { m: Modele; ids: Id[] } {
  let m = modeleVide();
  for (let i = 0; i < n; i++) {
    m = ajouterRectangle(m, v3(1.5 * i, 0, 0), v3(1, 0, 0), v3(0, 1, 0)).modele;
    m = pousserTirer(m, Object.keys(m.racine.faces)[0]!, 2).modele;
    m = grouper(m, Object.keys(m.racine.faces)).modele;
  }
  return { m, ids: Object.keys(m.racine.occurrences) };
}

/** Le même dessin, qui note chaque objet de la racine lu. */
function compte(m: Modele): { m: Modele; lus: Id[] } {
  const lus: Id[] = [];
  const occurrences = new Proxy(m.racine.occurrences, { get: (t, k) => { lus.push(String(k)); return t[k as Id]; } });
  return { m: { ...m, racine: { ...m.racine, occurrences } }, lus };
}

describe("retrouver un objet", () => {
  it("à la racine : seul l'objet demandé est lu, quelle que soit la taille du dessin", () => {
    for (const n of [4, 40]) {
      const { m, ids } = rangee(n);
      const dernier = ids.at(-1)!;
      for (const lire of [boiteOccurrence, matriceMonde]) {
        const c = compte(m);
        expect(lire(c.m, dernier)).toEqual(lire(m, dernier));
        expect(new Set(c.lus)).toEqual(new Set([dernier]));
      }
      expect(boiteOccurrence(m, dernier)).toEqual({ min: v3(1.5 * (n - 1), 0, 0), max: v3(1.5 * (n - 1) + 1, 1, 2) });
    }
  });

  it("dans un groupe : l'objet se trouve à sa place dans le monde, groupe déplacé compris", () => {
    const { m, ids } = rangee(4);
    const g = grouper(m, ids.slice(1, 3)).modele;
    const groupe = Object.keys(g.racine.occurrences).find((id) => !ids.includes(id))!;
    const x = deplacer(g, [groupe], v3(0, 10, 5)).modele;
    const range = ids[2]!;
    expect(x.racine.occurrences[range]).toBeUndefined();
    expect(boiteOccurrence(x, range)).toEqual({ min: v3(3, 10, 5), max: v3(4, 11, 7) });
    expect(boiteOccurrence(x, range)).toEqual(boiteOccurrence(x, range, [groupe, range]));
    const o = x.racine.occurrences[groupe]!;
    expect(matriceMonde(x, range)).toEqual(composer(o.transformation, x.definitions[o.definition]!.contenu.occurrences[range]!.transformation));
    expect(boiteOccurrence(x, "absent")).toBeNull();
    expect(matriceMonde(x, "absent")).toBeNull();
  });
});
