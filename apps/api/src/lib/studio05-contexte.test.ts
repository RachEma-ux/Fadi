// Studio 05 (P.118 bis, arbitrage du 21.12) : le contour indicatif d'un site (KMZ importé dans GeoData) devient une
// zone d'étude **estimée**, jamais une parcelle juridique. Exécuteur simulé : aucune base n'est lue ici.
import { describe, expect, it, vi } from "vitest";
import { selectionDuContexteStudio05 } from "@parcours/domain-model";
import type { Executeur } from "./geodata/acces.js";

// Le pool réel exige une base de test attestée (DB-3) : il n'est jamais ouvert ici.
vi.mock("../db/client.js", () => ({ pool: { query: () => { throw new Error("aucune base dans ce test"); } } }));
import { resoudreContexteStudio05 } from "./studio05-contexte.js";

const ANNEAU = [[6.6301, 46.5201], [6.6309, 46.5201], [6.6309, 46.5206], [6.6301, 46.5206], [6.6301, 46.5201]];

function executeur(o: { zone: boolean; aire: number | null; parcelle?: boolean; zonesGeoData?: { id: string; revision: number; aire_m2: number }[] }) {
  const sql: string[] = [];
  const ex = {
    query: async (texte: string) => {
      sql.push(texte);
      const rows = (r: unknown[]) => ({ rows: r });
      if (texte.includes("FROM sites_projet") && texte.includes("FOR SHARE")) return rows([{ revision: 3, zone_aire_m2: o.aire }]);
      if (texte.includes("FROM sites_projet")) {
        return rows([{ id: "s1", nom: "P.118 bis", nature: null, lieu: "", revision: 3, cree_le: new Date(0), modifie_le: new Date(0),
          zone: o.zone ? JSON.stringify({ type: "Polygon", coordinates: [ANNEAU] }) : null, zone_provenance: o.zone ? "import" : null }]);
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

const selection = (zones: { role: "zone-etude" | "contexte"; zone: { id: string; revision: string } }[] = []) => ({ site: { id: "s1", revision: "3" }, zones });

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
});
