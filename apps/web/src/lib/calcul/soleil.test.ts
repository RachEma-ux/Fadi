import { describe, expect, it, vi } from "vitest";
import { courseSolaire, estMasque, positionSoleil, silhouetteMasques } from "@parcours/sandbox-planche-model";
import { creerCalculSoleil, type InstantsSolaires, type JourSoleil } from "./soleil";

const noyau = { positionSoleil, courseSolaire, silhouetteMasques, estMasque };
const point = { x: 0, y: 0, z: 0 };
const jour: JourSoleil = {
  annee: 2003, mois: 10, jour: 17, latitude: 39.742476, longitude: -105.1786, nord: 0,
  horloge: { mode: "legale", fuseau: "America/Denver" }, masques: { point, maillages: [] },
};
const decalageFixe = (minutes: number): InstantsSolaires => (_, a, m, j, h) =>
  [{ minutes, utc: Date.UTC(a, m - 1, j) + Math.round(h * 3_600_000) - minutes * 60_000 }];

describe("B9 · calcul solaire fourni par l’hôte", () => {
  it("retrouve le témoin NREL de Golden (Reda et Andreas, tableau A4.1) avec le décalage publié", () => {
    const h = 12 + 30 / 60 + 30 / 3600;
    const r = creerCalculSoleil(noyau, decalageFixe(-420)).position(jour, h);
    if (r.etat !== "evaluee") throw new Error(r.motif);
    expect(Math.abs(90 - r.valeur.soleil.hauteur - 50.11162 - 0.013)).toBeLessThan(0.05);
    expect(Math.abs(r.valeur.soleil.azimut - 194.34024)).toBeLessThan(0.05);
    expect(r.valeur.visibilite).toEqual({ etat: "evaluee", valeur: "visible" });
  });

  it("sépare UTC, heure solaire et décalage légal nul", () => {
    const lire = vi.fn(decalageFixe(0));
    const calcul = creerCalculSoleil(noyau, lire);
    for (const mode of ["utc", "solaire"] as const) {
      expect(calcul.position({ ...jour, horloge: { mode } }, 12)).toMatchObject({
        valeur: { mode, decalageMinutes: mode === "utc" ? 0 : null, soleil: { legale: mode === "utc" } },
      });
    }
    expect(lire).not.toHaveBeenCalled();
    expect(calcul.position(jour, 12)).toMatchObject({ valeur: { mode: "legale", decalageMinutes: 0 } });
  });

  it("refuse les heures non résolues avant le calcul NOAA", () => {
    const position = vi.fn(positionSoleil);
    const cas: [InstantsSolaires, string][] = [
      [() => undefined, "zone-inconnue"], [() => null, "decalage-indisponible"],
      [() => [], "heure-sautee"], [() => [{ utc: 0, minutes: 60 }, { utc: 1, minutes: 0 }], "heure-repetee"],
      [() => [{ utc: 0, minutes: 0 }], "decalage-indisponible"],
    ];
    for (const [lire, motif] of cas) {
      const calcul = creerCalculSoleil({ ...noyau, positionSoleil: position }, lire);
      expect(calcul.position(jour, 2)).toEqual({ etat: "non-evaluee", motif });
    }
    expect(position).not.toHaveBeenCalled();
  });

  it("interroge F17 à chaque pas et ne mélange jamais les deux horloges dans une course", () => {
    const lire: InstantsSolaires = (...args) => args[2] === 10 && args[4] === 2 ? [] : decalageFixe(60)(...args);
    expect(creerCalculSoleil(noyau, lire).course(jour)).toEqual({ etat: "non-evaluee", motif: "heure-sautee" });
  });

  it("conserve la course native, le nord vrai et les intervalles des masques", () => {
    const maillages = [{ positions: [-2, -1, 0, 2, -1, 0, 0, -1, 4], triangles: [0, 1, 2] }];
    const d = { ...jour, nord: 15, masques: { point, maillages }, horloge: { mode: "solaire" } } as const;
    const calcul = creerCalculSoleil(noyau, null);
    const attendu = courseSolaire({ ...d, ...d.masques, journee: { mois: d.mois, jour: d.jour } });
    expect(calcul.course(d)).toEqual({ etat: "evaluee", valeur: attendu });
    expect(calcul.position(d, 12)).toMatchObject({ valeur: { visibilite: { valeur: "masque" } } });
  });

  it("distingue nuit polaire, masque absent et horizon dégagé", () => {
    const calcul = creerCalculSoleil(noyau, null);
    const d = { ...jour, horloge: { mode: "solaire" }, masques: null } as const;
    expect(calcul.position({ ...d, latitude: 80, mois: 12, jour: 21 }, 12))
      .toMatchObject({ valeur: { visibilite: { valeur: "nuit" } } });
    expect(calcul.position(d, 12)).toMatchObject({ valeur: { visibilite: { motif: "masques-absents" } } });
    expect(calcul.course(d)).toEqual({ etat: "non-evaluee", motif: "masques-absents" });
  });

  it("rejette date, repère et indices invalides", () => {
    const calcul = creerCalculSoleil(noyau, decalageFixe(0));
    expect(calcul.position({ ...jour, mois: 2, jour: 29 }, 12)).toMatchObject({ motif: "date-invalide" });
    expect(calcul.position({ ...jour, longitude: NaN }, 12)).toMatchObject({ motif: "repere-invalide" });
    expect(calcul.position(jour, -1)).toMatchObject({ motif: "heure-invalide" });
    expect(calcul.course({ ...jour, masques: { point, maillages: [{ positions: [0, 0, 0], triangles: [0, 1, 2] }] } }))
      .toMatchObject({ motif: "masques-invalides" });
  });
});
