import { ajouterRectangle, facesAnalyse, maillagesPlanche, modeleVide, v3 } from "@parcours/sandbox-planche-model";
import { describe, expect, it } from "vitest";
import { calculerEnsoleillementHorsFil, tableDecalages } from "./ensoleillement-hors-fil";

describe("ensoleillement hors du fil principal (F17, lot 3)", () => {
  const sol = ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(4, 0, 0), v3(0, 4, 0)).modele;
  const demande = { faces: facesAnalyse(sol), maillages: maillagesPlanche(sol), pas: 2, periode: { du: { mois: 6, jour: 21 }, au: { mois: 6, jour: 21 }, pasJours: 1, de: 0, a: 24, pasMinutes: 30 }, lieu: { annee: 2026, latitude: 46.2 } } as const;

  it("sans travailleur, calcule directement et rend le résultat entier", async () => {
    const r = await calculerEnsoleillementHorsFil(demande).issue;
    expect(r?.genre).toBe("fini");
    if (r?.genre === "fini") expect(r.resultat.conformite).toBe("non-evaluee");
  });

  it("sans emplacement : refus motivé, aucun résultat", async () => {
    const r = await calculerEnsoleillementHorsFil({ ...demande, lieu: null }).issue;
    expect(r).toEqual({ genre: "refus", refus: "emplacement" });
  });

  it("table des décalages : 366 jours, fonction absente → null", () => {
    expect(tableDecalages(demande)).toBeNull();
    const t = tableDecalages({ ...demande, lieu: { ...demande.lieu, decalage: (m: number) => (m >= 4 && m <= 10 ? 120 : 60) } });
    expect(Object.keys(t!)).toHaveLength(366);
    expect(t!["7-1"]).toBe(120);
    expect(t!["2-29"]).toBe(60);
  });
});
