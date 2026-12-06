import { describe, expect, it } from "vitest";
import { instantsPeriode } from "./analyse-solaire.js";
import { diagrammeSolaire3D } from "./etude-solaire.js";
import { calculerOmbre } from "./ombres-capturees.js";
import { courseSolaire } from "./soleil-l5.js";
import { instantsSolairesCivils, resumerChangementsHeure, type TableFuseauSolaire } from "./fuseau-solaire-utc.js";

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
  it("chaque heure sautée ou répétée de la période est signalée avec son motif, jamais en silence", () => {
    const r = instantsPeriode(periode({ mois: 3, jour: 29 }, { mois: 3, jour: 29 }), lieu);
    const o = instantsPeriode(periode({ mois: 10, jour: 25 }, { mois: 10, jour: 25 }), lieu);
    const n = instantsPeriode(periode({ mois: 6, jour: 21 }, { mois: 6, jour: 21 }), lieu);
    if (!r.ok || !o.ok || !n.ok) throw new Error("période refusée");
    expect(resumerChangementsHeure(r.changementsHeure)).toEqual([{ mois: 3, jour: 29, motif: "sautee", de: 2.125, a: 2.875, n: 4 }]);
    expect(resumerChangementsHeure(o.changementsHeure)).toEqual([{ mois: 10, jour: 25, motif: "repetee", de: 2.125, a: 2.875, n: 4 }]);
    expect(n.changementsHeure).toEqual([]);
  });
  const decalages = (mois: number, jour: number, heure: number) => instantsSolairesCivils(table, 2026, mois, jour, heure)?.map((c) => c.minutes) ?? null;
  it("diagramme : heure sautée exclue, heure répétée tracée deux fois, moment ambigu sans soleil ; tout est signalé", () => {
    const rang = (m: number, j: number) => Math.round((Date.UTC(2026, m - 1, j) - Date.UTC(2026, 0, 0)) / 86_400_000);
    const ete = diagrammeSolaire3D({ rayon: 10, annee: 2026, latitude: 47, longitude: 8, decalages, moment: { jour: rang(3, 29), heure: 2.5 }, journeeChoisie: true });
    expect(ete.soleil).toBeNull();
    expect(ete.provenance).toBeUndefined();
    expect(ete.changementsHeure!.some((c) => c.mois === 3 && c.jour === 29 && c.motif === "sautee" && c.heure === 2.5)).toBe(true);
    const hiver = diagrammeSolaire3D({ rayon: 10, annee: 2026, latitude: 47, longitude: 8, decalages, moment: { jour: rang(10, 25), heure: 12 }, journeeChoisie: true });
    expect(hiver.changementsHeure!.every((c) => c.mois === 10 && c.jour === 25 && c.motif === "repetee")).toBe(true);
    expect(hiver.changementsHeure!.length).toBeGreaterThan(0);
    const ordinaire = diagrammeSolaire3D({ rayon: 10, annee: 2026, latitude: 47, longitude: 8, decalages, moment: { jour: rang(6, 21), heure: 12 } });
    expect(ordinaire.changementsHeure).toEqual([]);
    expect(ordinaire.provenance?.decalageMinutes).toBe(120);
  });
  it("course depuis un point et ombre capturée : heure sautée ou répétée signalée avec son motif", () => {
    const c = courseSolaire({ point: { x: 0, y: 0, z: 0 }, maillages: [], annee: 2026, latitude: 47, longitude: 8, decalages, journee: { mois: 10, jour: 25 } });
    expect(resumerChangementsHeure(c.changementsHeure!).map((x) => x.motif)).toEqual(["repetee"]);
    const face = { exterieur: [{ x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }, { x: 1, y: 1, z: 0 }, { x: 0, y: 1, z: 0 }], trous: [], normale: { x: 0, y: 0, z: 1 } };
    const base = { lieu, face, maillages: [] } as unknown as Parameters<typeof calculerOmbre>[0];
    expect(calculerOmbre({ ...base, date: { mois: 3, jour: 29 }, heure: 2.5 })).toMatchObject({ ok: false, refus: "heure-sautee" });
    expect(calculerOmbre({ ...base, date: { mois: 10, jour: 25 }, heure: 2.5 })).toMatchObject({ ok: false, refus: "heure-repetee" });
  });
});
