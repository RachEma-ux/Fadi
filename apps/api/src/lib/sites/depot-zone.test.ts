// Revue G2 (#884 7929567488) : la zone indicative s'écrit avec ses trous (anneaux intérieurs du Polygon) et sa trace
// (source du site privé, trous non portés). Exécuteur simulé : aucune base n'est lue ici.
import { describe, expect, it, vi } from "vitest";
import type { ContenuSite } from "@parcours/domain-model";

vi.mock("../../db/client.js", () => ({ pool: { query: () => { throw new Error("aucune base dans ce test"); } } }));
const { creerSite, sauvegarderSite } = await import("./depot.js");

const CARRE: [number, number][] = [[0, 0], [0.001, 0], [0.001, 0.001], [0, 0.001]];
const TROU: [number, number][] = [[0.0001, 0.0001], [0.0001, 0.0009], [0.0009, 0.0009], [0.0009, 0.0001]];
const contenu = (zone: ContenuSite["zone"]): ContenuSite => ({
  fiche: { nom: "Site", nature: null, lieu: "" }, parcelle: null,
  observations: { frontageEdge: null, approachStatus: "hypothesis", priority: "balanced", frontContext: "unknown", backContext: "unknown", source: "", note: "", geographic: null, observedAt: null, nord: null, altitudeReference: null },
  altimetrie: null, zone,
});

function executeur() {
  const appels: { sql: string; valeurs: unknown[] }[] = [];
  const ex = {
    query: async (sql: string, valeurs: unknown[] = []) => {
      appels.push({ sql, valeurs });
      if (sql.includes("SELECT revision FROM sites_projet")) return { rows: [{ revision: 1 }] };
      return { rows: [] };
    },
  };
  return { ex: ex as never, appels };
}

describe("dépôt des sites : zone trouée et tracée (revue G2)", () => {
  it("création : le Polygon porte ses trous, fermés ; la trace garde la source", async () => {
    const { ex, appels } = executeur();
    await creerSite("u1", contenu({ anneau: CARRE, trous: [TROU], provenance: "import", source: { genre: "kml", id: "gds_A", revision: 3 } }), [], ex);
    const insert = appels.find((a) => a.sql.startsWith("INSERT INTO sites_projet"))!;
    expect(insert.sql).toContain("zone_trace");
    const geo = JSON.parse(String(insert.valeurs[5]));
    expect(geo.coordinates).toHaveLength(2);
    expect(geo.coordinates[1]).toEqual([...TROU, TROU[0]]);
    expect(JSON.parse(String(insert.valeurs[7]))).toEqual({ source: { genre: "kml", id: "gds_A", revision: 3 } });
  });

  it("sauvegarde : trous non portés inscrits dans la trace ; une zone sans source ni trou n'a pas de trace", async () => {
    let { ex, appels } = executeur();
    await sauvegarderSite("u1", "s1", 1, contenu({ anneau: CARRE, trousNonPortes: true, provenance: "import", source: { genre: "selection", id: "gds_B", revision: 9 } }), ex);
    let maj = appels.find((a) => a.sql.startsWith("UPDATE sites_projet"))!;
    expect(maj.sql).toContain("zone_trace = $9");
    expect(JSON.parse(String(maj.valeurs[8]))).toEqual({ source: { genre: "selection", id: "gds_B", revision: 9 }, trousNonPortes: true });
    ({ ex, appels } = executeur());
    await sauvegarderSite("u1", "s1", 1, contenu({ anneau: CARRE, provenance: "dessin" }), ex);
    maj = appels.find((a) => a.sql.startsWith("UPDATE sites_projet"))!;
    expect(maj.valeurs[8]).toBeNull();
    expect(JSON.parse(String(maj.valeurs[5])).coordinates).toHaveLength(1);
  });
});
