// Studio 05 (P.118 bis, arbitrage du 21.12) : le contour indicatif d'un site (KMZ importé dans GeoData) devient une
// zone d'étude **estimée**, jamais une parcelle juridique. Exécuteur simulé : aucune base n'est lue ici.
import { describe, expect, it, vi } from "vitest";
import { selectionDuContexteStudio05 } from "@parcours/domain-model";
import type { Executeur } from "./geodata/acces.js";

// Le pool réel exige une base de test attestée (DB-3) : il n'est jamais ouvert ici.
vi.mock("../db/client.js", () => ({ pool: { query: () => { throw new Error("aucune base dans ce test"); } } }));
import { contexteSansOriginePrivee, contourZoneEtude, motifContexteStudio05, resoudreContexteStudio05, zoneEtudePubliee } from "./studio05-contexte.js";

const ANNEAU = [[6.6301, 46.5201], [6.6309, 46.5201], [6.6309, 46.5206], [6.6301, 46.5206], [6.6301, 46.5201]];

function executeur(o: { zone: boolean; aire: number | null; parcelle?: boolean; zonesGeoData?: { id: string; revision: number; aire_m2: number | null; revision_geometrie?: number | null; nom?: string }[]; anneaux?: number[][][]; trace?: unknown }) {
  const sql: string[] = [];
  const ex = {
    query: async (texte: string) => {
      sql.push(texte);
      const rows = (r: unknown[]) => ({ rows: r });
      if (texte.includes("FROM sites_projet") && texte.includes("FOR SHARE")) return rows([{ revision: 3, zone_aire_m2: o.aire }]);
      if (texte.includes("FROM sites_projet")) {
        return rows([{ id: "s1", nom: "P.118 bis", nature: null, lieu: "", revision: 3, cree_le: new Date(0), modifie_le: new Date(0),
          zone: o.zone ? JSON.stringify({ type: "Polygon", coordinates: o.anneaux ?? [ANNEAU] }) : null, zone_provenance: o.zone ? "import" : null, zone_trace: o.trace ?? null }]);
      }
      if (texte.includes("FROM sites_parcelles") && o.parcelle) {
        return rows(texte.includes("SELECT donnees")
          ? [{ donnees: { vertices: [[400000, 300000], [400020, 300000], [400020, 300010], [400000, 300010]], crs: "EPSG:26191", units: "m", officialArea: 180 } }]
          : [{ revision: 3 }]);
      }
      if (texte.includes("FROM geodata_zones")) return rows(o.zonesGeoData ?? []);
      return rows([]);
    },
  } as unknown as Executeur;
  return { ex, sql };
}

const selection = (zones: { role: "zone-etude" | "contexte" | "comparaison"; zone: { id: string; revision: string } }[] = []) => ({ site: { id: "s1", revision: "3" }, zones });

describe("Studio 05 — zone d'étude estimée tirée du contour du site", () => {
  it("un site avec un contour KMZ et sans parcelle : zone d'étude estimée (surface ellipsoïdale), pas de parcelle juridique", async () => {
    const { ex, sql } = executeur({ zone: true, aire: 3712.4 });
    const c = await resoudreContexteStudio05(ex, "u1", selection(), "consultation");
    expect(c?.perimetres).toEqual([{
      role: "zone-etude",
      geometrie: { id: "s1", revision: "3" },
      repere: { type: "geographic", crs: "OGC:CRS84" },
      surfaceDeclaree: null,
      surfaceMesuree: { m2: 3712.4, source: { id: "s1", revision: "3" } },
      estimee: true,
    }]);
    expect(sql.find((s) => s.includes("FOR SHARE") && s.includes("sites_projet"))).toMatch(/ST_Area\(zone::geography\)/);
    // Rejouée, la sélection ne désigne pas le site comme une zone GeoData : le contexte se recalcule à l'identique.
    expect(selectionDuContexteStudio05(c!)).toEqual(selection());
  });

  it("la parcelle juridique reste celle du cadastre ; une zone d'étude choisie dans GeoData passe avant le contour du site", async () => {
    const avecParcelle = await resoudreContexteStudio05(executeur({ zone: true, aire: 3712.4, parcelle: true }).ex, "u1", selection(), "consultation");
    expect(avecParcelle?.perimetres.map((p) => [p.role, p.estimee ?? false])).toEqual([["parcelle-juridique", false], ["zone-etude", true]]);
    const choisie = await resoudreContexteStudio05(executeur({ zone: true, aire: 3712.4, zonesGeoData: [{ id: "z1", revision: 2, aire_m2: 50 }] }).ex, "u1",
      selection([{ role: "zone-etude", zone: { id: "z1", revision: "2" } }]), "consultation");
    expect(choisie?.perimetres).toHaveLength(1);
    expect(choisie?.perimetres[0]).toMatchObject({ role: "zone-etude", geometrie: { id: "z1" } });
    expect(choisie?.perimetres[0]).not.toHaveProperty("estimee");
  });

  it("sans contour, rien n'est ajouté ; surface illisible : non évaluée, jamais inventée", async () => {
    expect((await resoudreContexteStudio05(executeur({ zone: false, aire: null }).ex, "u1", selection(), "consultation"))?.perimetres).toEqual([]);
    const sansAire = await resoudreContexteStudio05(executeur({ zone: true, aire: null }).ex, "u1", selection(), "consultation");
    expect(sansAire?.perimetres[0]).toMatchObject({ role: "zone-etude", surfaceMesuree: null, estimee: true });
  });

  // Revue G2 (#884 7929567488) : carré de 0,001° troué ; PostGIS mesure 4 431,27 m² avec le trou (12 309,07 m² sans).
  const CARRE = [[0, 0], [0.001, 0], [0.001, 0.001], [0, 0.001], [0, 0]];
  const TROU = [[0.0001, 0.0001], [0.0001, 0.0009], [0.0009, 0.0009], [0.0009, 0.0001], [0.0001, 0.0001]];

  it("revue G2 : le contour troué est relu avec son trou, et sa surface est celle que PostGIS mesure sur la géométrie trouée", async () => {
    const { ex } = executeur({ zone: true, aire: 4431.27, anneaux: [CARRE, TROU] });
    const c = await resoudreContexteStudio05(ex, "u1", selection(), "consultation");
    expect(c?.perimetres[0]?.surfaceMesuree).toEqual({ m2: 4431.27, source: { id: "s1", revision: "3" } });
    const { lireSite } = await import("./sites/depot.js");
    expect((await lireSite("u1", "s1", executeur({ zone: true, aire: null, anneaux: [CARRE, TROU] }).ex))?.zone?.trous).toEqual([TROU]);
  });

  it("revue G2 : des trous non portés par la zone laissent la surface non évaluée", async () => {
    const { ex } = executeur({ zone: true, aire: 12309.07, anneaux: [CARRE], trace: { trousNonPortes: true } });
    const c = await resoudreContexteStudio05(ex, "u1", selection(), "consultation");
    expect(c?.perimetres[0]).toMatchObject({ role: "zone-etude", surfaceMesuree: null, estimee: true });
  });

  it("revue G2 : KML A rév. 3 et sélection B rév. 9 se distinguent ; l'export garde la nature sans l'identifiant", async () => {
    const lire = async (source: unknown, usage: "consultation" | "stockage" | "export") =>
      (await resoudreContexteStudio05(executeur({ zone: true, aire: 3712.4, trace: { source } }).ex, "u1", selection(), usage))?.perimetres[0];
    const a = await lire({ genre: "kml", id: "gds_A", revision: 3 }, "consultation");
    const b = await lire({ genre: "selection", id: "gds_B", revision: 9 }, "consultation");
    expect(a?.origine).toEqual({ genre: "kml", geometrie: { id: "gds_A", revision: "3" } });
    expect(b?.origine).toEqual({ genre: "selection", geometrie: { id: "gds_B", revision: "9" } });
    expect(a).not.toEqual(b);
    expect((await lire({ genre: "kml", id: "gds_A", revision: 3 }, "stockage"))?.origine).toEqual(a?.origine);
    const exporte = await lire({ genre: "kml", id: "gds_A", revision: 3 }, "export");
    expect(exporte?.origine).toEqual({ genre: "kml" });
    expect(JSON.stringify(exporte)).not.toContain("gds_A");
    // une trace abîmée fait perdre la zone plutôt que d'inventer une source
    expect((await resoudreContexteStudio05(executeur({ zone: true, aire: 3712.4, trace: { source: { genre: "fichier" } } }).ex, "u1", selection(), "consultation"))?.perimetres).toEqual([]);
  });

  // Revue G2, 2e passe (#884 7931066505) : la version enregistrée garde l'origine complète (usage « stockage ») ;
  // GET …/versions/1/export la relit et ne doit rendre que sa nature.
  it("revue G2 : l'export d'une version enregistrée ne porte que la nature de l'origine, ni l'id ni la révision du KML", async () => {
    const stocke = await resoudreContexteStudio05(executeur({ zone: true, aire: 3712.4, trace: { source: { genre: "kml", id: "gds_A", revision: 3 } } }).ex, "u1", selection(), "stockage");
    expect(stocke?.perimetres[0]?.origine).toEqual({ genre: "kml", geometrie: { id: "gds_A", revision: "3" } });
    const exporte = contexteSansOriginePrivee(stocke!);
    expect(exporte.perimetres[0]?.origine).toEqual({ genre: "kml" });
    expect(JSON.stringify(exporte)).not.toContain("gds_A");
    expect(exporte.perimetres[0]).toMatchObject({ role: "zone-etude", estimee: true, surfaceMesuree: { m2: 3712.4 } });
    expect(stocke?.perimetres[0]?.origine).toEqual({ genre: "kml", geometrie: { id: "gds_A", revision: "3" } });
  });

  it("publication : la zone d'étude se publie au même contour, renommée comprise ; contexte et comparaison restent refusés", async () => {
    const zone = { id: "z1", revision: 4, revision_geometrie: 2, aire_m2: 1234.56, nom: "Zone nord" };
    const ex = () => executeur({ zone: false, aire: null, zonesGeoData: [zone] }).ex;
    const citee = (revision: string) => selection([{ role: "zone-etude", zone: { id: "z1", revision } }]);
    // Renommée en 3 et 4, contour de la révision 2 : la révision 2 enregistrée se publie.
    expect(await resoudreContexteStudio05(ex(), "u1", citee("2"), "export")).not.toBeNull();
    expect(await zoneEtudePubliee(ex(), "u1", citee("2"), true)).toEqual({ nom: "Zone nord", surfaceM2: 1235 });
    // Révision antérieure au contour, ou postérieure à la zone : refusée.
    expect(await resoudreContexteStudio05(ex(), "u1", citee("1"), "export")).toBeNull();
    expect(await zoneEtudePubliee(ex(), "u1", citee("5"), true)).toBeNull();
    // Relue et enregistrée au même contour, comme à l'export ; la version enregistrée porte la révision courante.
    expect(await resoudreContexteStudio05(ex(), "u1", citee("2"), "consultation")).not.toBeNull();
    expect(await resoudreContexteStudio05(ex(), "u1", citee("1"), "consultation")).toBeNull();
    const enregistre = await resoudreContexteStudio05(ex(), "u1", citee("2"), "stockage");
    expect(selectionDuContexteStudio05(enregistre!)).toEqual(citee("4"));
    for (const refusee of ["1", "5"]) expect(await resoudreContexteStudio05(ex(), "u1", citee(refusee), "stockage")).toBeNull();
    for (const role of ["contexte", "comparaison"] as const)
      expect(await resoudreContexteStudio05(ex(), "u1", selection([{ role, zone: { id: "z1", revision: "4" } }]), "export")).toBeNull();
    // Sans zone d'étude : rien ; surface illisible : non évaluée.
    expect(await zoneEtudePubliee(ex(), "u1", selection(), true)).toBeUndefined();
    const sansAire = executeur({ zone: false, aire: null, zonesGeoData: [{ ...zone, aire_m2: null }] }).ex;
    expect(await zoneEtudePubliee(sansAire, "u1", citee("4"), false)).toEqual({ nom: "Zone nord", surfaceM2: null });
  });

  it("E90 : le contour de la zone d'étude se lit à la même révision, et ne se complète jamais", async () => {
    const carre = [[[-5, -5], [5, -5], [5, 5], [-5, 5], [-5, -5]]];
    const lire = (forme: unknown, revision = "4") => contourZoneEtude(
      executeur({ zone: false, aire: null, zonesGeoData: [{ id: "z1", revision: 4, revision_geometrie: 4, aire_m2: 1, forme } as never] }).ex, "u1",
      { ...selection(), zones: [{ role: "zone-etude", zone: { id: "z1", revision } }] });
    expect(await lire({ type: "Polygon", coordinates: carre })).toEqual([carre]);
    expect(await lire({ type: "MultiPolygon", coordinates: [carre, carre] })).toEqual([carre, carre]);
    expect(await lire({ type: "Polygon", coordinates: carre }, "3")).toBeNull();
    for (const forme of [null, { type: "Point", coordinates: [0, 0] }, { type: "Polygon", coordinates: [] }]) expect(await lire(forme)).toBeNull();
  });

  it("dit pourquoi un contexte ne se relit plus : site modifié, contour modifié, zone retirée ; sinon rien", async () => {
    const zone = { id: "z1", revision: 4, revision_geometrie: 4, aire_m2: 1 };
    const motif = (zonesGeoData: typeof zone[], revision: string, site = "3") => {
      const { ex } = executeur({ zone: false, aire: null, zonesGeoData });
      return motifContexteStudio05(ex, "u1", { ...selection([{ role: "zone-etude", zone: { id: "z1", revision } }]), site: { id: "s1", revision: site } });
    };
    expect(await motif([zone], "3")).toBe("zone_modifiee");
    expect(await motif([], "3")).toBe("zone_indisponible");
    expect(await motif([zone], "3", "2")).toBe("site_modifie");
    expect(await motif([zone], "4")).toBeNull();
  });
});
