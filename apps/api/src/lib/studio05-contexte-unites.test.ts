import { expect, it, vi } from "vitest";
import type { SelectionContexteStudio05 } from "@parcours/domain-model";
import type { Executeur } from "./geodata/acces.js";
import { resoudreContexteStudio05 } from "./studio05-contexte.js";

vi.mock("../db/client.js", () => ({ pool: {} }));

const utilisateur = "compte";
const site = { id: "site", revision: "4" };
const zone = { id: "zone", revision: "2" };
const selection: SelectionContexteStudio05 = { site, zones: [{ role: "zone-etude", zone }] };
const parcelle = { crs: "EPSG:2154", vertices: [[700000, 6600000], [700010, 6600000], [700010, 6600010]] };
const zoneLue = {
  role: "zone-etude",
  geometrie: zone,
  repere: { type: "geographic", crs: "OGC:CRS84" },
  surfaceDeclaree: null,
  surfaceMesuree: { m2: 25, source: zone },
};

function contexte(donneesParcelle: object | null) {
  const query = async (sql: string, valeurs: unknown[]) => {
    if (sql.includes("FROM sites_projet")) {
      expect(valeurs).toContain(utilisateur);
      return { rows: [{ ...site, revision: 4, nom: "Site", zone: null }] };
    }
    if (sql.includes("SELECT donnees FROM sites_parcelles")) {
      return { rows: donneesParcelle ? [{ donnees: donneesParcelle }] : [] };
    }
    if (sql.includes("SELECT revision FROM sites_parcelles")) return { rows: [{ revision: 3 }] };
    if (sql.includes("FROM geodata_zones")) {
      expect(valeurs).toEqual([utilisateur, [zone.id]]);
      return { rows: [{ id: zone.id, revision: 2, aire_m2: 25 }] };
    }
    if (/FROM sites_(observations|altimetrie|liens)/.test(sql)) return { rows: [] };
    throw new Error(`Requête inattendue : ${sql}`);
  };
  return resoudreContexteStudio05({ query: query as Executeur["query"] }, utilisateur, selection, "consultation");
}

it("lit une zone seule sans qualification cadastrale", async () => {
  expect(await contexte(null)).toEqual({
    format: "fadi.site-context/1", site, perimetres: [zoneLue], transformations: [],
  });
});

it.each([
  { unite: undefined, motif: "unite_absente" },
  { unite: "", motif: "unite_vide" },
  { unite: "   ", motif: "unite_blanche" },
])("garde la zone et qualifie la parcelle : $motif", async ({ unite, motif }) => {
  const donnees = unite === undefined ? parcelle : { ...parcelle, units: unite };
  expect(await contexte(donnees)).toEqual({
    format: "fadi.site-context/1", site, perimetres: [zoneLue], transformations: [],
    qualificationParcelle: { etat: "non évaluée", motif, uniteRecue: unite ?? null },
  });
});

it("préserve le périmètre documentaire hors des deux CRS et la zone valide", async () => {
  expect(await contexte({ ...parcelle, crs: "EPSG:2056" })).toEqual({
    format: "fadi.site-context/1", site, transformations: [],
    perimetres: [
      {
        role: "parcelle-juridique",
        geometrie: { id: site.id, revision: "3" },
        repere: { type: "cadastral", crs: "EPSG:2056", unite: "m" },
        surfaceDeclaree: null, surfaceMesuree: null,
      },
      zoneLue,
    ],
  });
});
