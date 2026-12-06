/** Couches et récits d'essai (SU-6b) : grilles fictives, versions citées créées par chaque test, jamais livrées. */
export const grille = (values: (number | null)[], width = 2, height = 2) => ({ width, height, x0: 0, y0: 0, dx: 1, dy: 1, values });

export function couche(id: string, revision: string, versionId: string, options: { nature?: string; sourceId?: string; inconnu?: boolean; value?: number | null } = {}) {
  return {
    id, revision, sorte: "scalaire", unite: "degC",
    repere: { crs: "EPSG:26191", axes: "x-est_y-nord" },
    resultat: {
      id: `res-${id}`, revision, unit: "degC", nature: options.nature ?? "modelled", value: options.value ?? null,
      inputs: [{ datasetId: options.sourceId ?? "gdsrc_champs", versionId, artifactId: "a1", rightsDecisionIds: ["d1"] }],
      methodologyRef: "m1", qualityReportId: "q1",
    },
    pas: [
      { instant: "2026-07-01T12:00:00Z", grille: grille([10, 20, 30, 40]) },
      { instant: "2026-07-01T13:00:00Z", grille: grille([20, 30, 40, null]) },
    ],
    ...(options.inconnu ? { cleFournisseur: "secret" } : {}),
  };
}

export const recit = (id: string, revision: string, refs: { id: string; revision: string }[]) => ({
  id, revision, titre: `Récit ${id}`,
  etapes: [{ id: "e1", titre: "Îlot de chaleur", texte: "Lecture du champ.", references: refs.map((r) => ({ sorte: "champ", ...r })), instant: "2026-07-01T12:30:00Z" }],
});

export const fichierChamps = (couches: unknown[], recits: unknown[] = []) => ({ schema: "fadi.geodata.champs/1", version: "1", couches, recits });
