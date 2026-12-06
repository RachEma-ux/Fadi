import { describe, expect, it } from "vitest";
import { instantsPeriode } from "./analyse-solaire.js";
import { instantsSolairesCivils, type TableFuseauSolaire } from "./fuseau-solaire-utc.js";

// Table synthétique de forme F17 (un fuseau à +60, +120 l'été) : aucun appel Intl, aucune donnée de projet.
const table: TableFuseauSolaire = {
  format: "fuseau-solaire/1", etat: "qualifie", zone: "Zone/Temoin", tzdata: "2026e",
  deUtc: Date.UTC(2025, 11, 31), aUtc: Date.UTC(2028, 0, 2), initial: 60,
  transitions: [{ utc: Date.UTC(2026, 2, 29, 1), minutes: 120 }, { utc: Date.UTC(2026, 9, 25, 1), minutes: 60 }],
};
const lieu = { annee: 2026, latitude: 47, longitude: 8, fuseauSolaire: table };
const periode = (du: { mois: number; jour: number }, au: { mois: number; jour: number }) => ({ du, au, pasJours: 1, de: 0, a: 24, pasMinutes: 15 });

describe("F17 — période sur un changement d'heure (intégration de l'item 111)", () => {
  it("heure sautée : aucun instant ; heure répétée : deux instants ; heure ordinaire : un seul ; hors table : non résolu", () => {
    expect(instantsSolairesCivils(table, 2026, 3, 29, 2.5)).toEqual([]);
    expect(instantsSolairesCivils(table, 2026, 10, 25, 2.5)!.map((c) => c.minutes)).toEqual([120, 60]);
    expect(instantsSolairesCivils(table, 2026, 6, 21, 12)).toEqual([{ utc: Date.UTC(2026, 5, 21, 10), minutes: 120 }]);
    expect(instantsSolairesCivils({ ...table, aUtc: Date.UTC(2026, 5, 1) }, 2026, 6, 21, 12)).toBeNull();
  });
  it("une période sur chaque changement est calculée, une table absente la refuse", () => {
    for (const [du, au] of [[{ mois: 3, jour: 28 }, { mois: 3, jour: 30 }], [{ mois: 10, jour: 24 }, { mois: 10, jour: 26 }]] as const)
      expect(instantsPeriode(periode(du, au), lieu).ok).toBe(true);
    expect(instantsPeriode(periode({ mois: 3, jour: 28 }, { mois: 3, jour: 30 }), { ...lieu, fuseauSolaire: null })).toEqual({ ok: false, refus: "fuseau" });
  });
});
