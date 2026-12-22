// Revue G2 (#884 7929567488) : la zone indicative s'écrit avec ses trous (anneaux intérieurs du Polygon) et sa trace
// (source du site privé, trous non portés). Exécuteur simulé : aucune base n'est lue ici.
import { describe, expect, it, vi } from "vitest";
import { SOMMETS_ZONE_MAX, validerContenuSite, type ContenuSite } from "@parcours/domain-model";

vi.mock("../../db/client.js", () => ({ pool: { query: () => { throw new Error("aucune base dans ce test"); } } }));
const { creerSite, lireSite, sauvegarderSite } = await import("./depot.js");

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

  // Revue G2, 2e passe (#884 7931066505) : la borne se compte sur les anneaux fermés, comme la base les écrit et les relit.
  // Un trou ouvert de 1 995 positions passait (4 + 1 995 = 1 999), gagnait deux positions à la fermeture (5 + 1 996 = 2 001)
  // et la zone disparaissait à la relecture. Elle est désormais refusée (400, champ « zone ») ; à la borne exacte, elle relit.
  const trouOuvert = (n: number): [number, number][] =>
    Array.from({ length: n }, (_, i) => { const a = (2 * Math.PI * i) / n; return [0.0005 + 0.0003 * Math.cos(a), 0.0005 + 0.0003 * Math.sin(a)]; });
  const corps = (n: number) => ({ ...contenu(null), zone: { anneau: CARRE, trous: [trouOuvert(n)], provenance: "import" } });

  it("revue G2 : un trou ouvert de 1 995 positions (2 001 une fois fermé) est refusé, champ « zone »", () => {
    expect(validerContenuSite(corps(1995))).toEqual({ ok: false, champ: "zone" });
  });

  it("revue G2 : à la borne exacte (2 000 positions fermées), la zone écrite est relue telle quelle, trou compris", async () => {
    const lu = validerContenuSite(corps(1994));
    expect(lu.ok).toBe(true);
    if (!lu.ok) return;
    const { ex, appels } = executeur();
    await creerSite("u1", lu.valeur, [], ex);
    const geo = JSON.parse(String(appels.find((a) => a.sql.startsWith("INSERT INTO sites_projet"))!.valeurs[5])) as { coordinates: number[][][] };
    expect(geo.coordinates.reduce((n, a) => n + a.length, 0)).toBe(SOMMETS_ZONE_MAX);
    const relecture = {
      query: async (sql: string) => (sql.includes("FROM sites_projet")
        ? { rows: [{ id: "s1", nom: "Site", nature: null, lieu: "", revision: 1, cree_le: new Date(0), modifie_le: new Date(0), zone: JSON.stringify(geo), zone_provenance: "import", zone_trace: null }] }
        : { rows: [] }),
    };
    const site = await lireSite("u1", "s1", relecture as never);
    expect(site?.zone?.trous?.[0]).toHaveLength(1995);
    expect(site?.zone?.anneau).toHaveLength(5);
  });
});
