/**
 * IP-1a, point 3 : source « planche ». Le format est accepté avec la Planche d'origine (obligatoire pour ce format,
 * interdite sinon), le dessin est repris tel quel en mètres ; une clé inconnue, dont tout champ de position, est refusée.
 */
import { describe, expect, it } from "vitest";
import { applyStudioCommands, newStudioDocument, validateStudioDocument, StudioValidationError } from "../document-2d.js";
import { STUDIO_FORMATS_SOURCE, STUDIO_LIBELLES_FORMAT_SOURCE, SCHEMA_SOURCE, studioExportProvenance, validerSource } from "./sources.js";

const refus = (f: () => unknown): string => { try { f(); } catch (e) { if (e instanceof StudioValidationError) return e.message; throw e; } throw new Error("refus attendu"); };
const planche = { id: "planche-1", version: 3, enregistreeLe: "2026-12-22T06:00:00.000Z", convertisseur: "planche-studio/1" };
const source = (over: Record<string, unknown> = {}) => ({
  id: "src-p", type: "source", format: "planche", versionFormat: null, nomFichier: "Plan RDC", empreinteSha256: "a".repeat(64),
  recuLe: "2026-12-22T06:01:00.000Z", auteur: null, uniteLue: "m", uniteRetenue: "m", facteur: 1, repereSource: null,
  transformation: "identite", restrictions: null, objets: 12, planche, ...over,
});

describe("IP-1a · source « planche »", () => {
  it("valide, portée par le document, exportée dans la provenance", () => {
    expect(STUDIO_FORMATS_SOURCE).toEqual(["dxf", "ifc", "planche"]);
    expect(STUDIO_LIBELLES_FORMAT_SOURCE.planche).toBe("Planche");
    const s = validerSource(source(), "s");
    expect(s).toEqual(source());
    const d = applyStudioCommands(newStudioDocument("d"), [{ toolId: "studio.source.declarer", params: s }]);
    expect(validateStudioDocument(JSON.parse(JSON.stringify(d))).sources).toEqual([s]);
    expect(studioExportProvenance(d).sources[0]!.planche).toEqual(planche);
  });

  it("une seconde source de la même Planche est refusée, même sous un autre identifiant ; une autre Planche passe", () => {
    const declarer = (over: Record<string, unknown>) => ({ toolId: "studio.source.declarer", params: validerSource(source(over), "s") }) as const;
    const d = applyStudioCommands(newStudioDocument("d"), [declarer({}), declarer({ id: "src-q", planche: { ...planche, id: "planche-2" } })]);
    expect(d.sources).toHaveLength(2);
    expect(refus(() => applyStudioCommands(d, [declarer({ id: "src-r", planche: { ...planche, version: 4 } })]))).toMatch(/planche\.id.*déjà dans la variante/);
  });

  it("Planche d'origine absente, en trop, ou avec une clé inconnue : refusée", () => {
    const { planche: _p, ...sans } = source();
    expect(refus(() => validerSource(sans, "s"))).toMatch(/s\.planche/);
    expect(refus(() => validerSource(source({ format: "dxf", uniteLue: "mm", uniteRetenue: "mm", facteur: 0.001 }), "s"))).toMatch(/s\.planche.*réservé au format planche/);
    expect(refus(() => validerSource(source({ format: "ifc" }), "s"))).toMatch(/s\.planche/);
    expect(refus(() => validerSource(source({ planche: { ...planche, position: { x: 1, y: 2 } } }), "s"))).toMatch(/s\.planche/);
    expect(refus(() => validerSource(source({ position: { x: 1, y: 2 } }), "s"))).toMatch(/champs absents ou inconnus/);
  });

  it("bornes de la Planche d'origine et lecture telle quelle, en mètres", () => {
    for (const [over, chemin] of [
      [{ planche: { ...planche, version: 0 } }, "s.planche.version"],
      [{ planche: { ...planche, version: 1.5 } }, "s.planche.version"],
      [{ planche: { ...planche, enregistreeLe: "hier" } }, "s.planche.enregistreeLe"],
      [{ planche: { ...planche, convertisseur: "" } }, "s.planche.convertisseur"],
      [{ planche: { ...planche, convertisseur: "x".repeat(65) } }, "s.planche.convertisseur"],
      [{ planche: { ...planche, id: "" } }, "s.planche.id"],
      [{ transformation: { dx: 1, dy: 0, dz: 0, rotation: 0 } }, "s.transformation"],
      [{ uniteLue: "mm" }, "s.uniteLue"],
      [{ uniteRetenue: "cm" }, "s.uniteRetenue"],
      [{ facteur: 0.001 }, "s.facteur"],
    ] as const) expect(refus(() => validerSource(source(over), "s")), chemin).toContain(chemin);
    expect(validerSource(source({ planche: { ...planche, convertisseur: "x".repeat(64) } }), "s").planche!.convertisseur).toHaveLength(64);
  });

  it("schéma : Planche d'origine décrite, obligatoire pour le format planche et interdite sinon", () => {
    expect(SCHEMA_SOURCE.properties.format.enum).toEqual(["dxf", "ifc", "planche"]);
    expect(SCHEMA_SOURCE.properties.planche.required).toEqual(["id", "version", "enregistreeLe", "convertisseur"]);
    expect(SCHEMA_SOURCE.required).not.toContain("planche");
    expect(SCHEMA_SOURCE.if).toEqual({ properties: { format: { const: "planche" } } });
    expect(SCHEMA_SOURCE.then.required).toEqual(["planche"]);
    expect(SCHEMA_SOURCE.then.properties).toEqual({ transformation: { const: "identite" }, uniteLue: { const: "m" }, uniteRetenue: { const: "m" }, facteur: { const: 1 } });
    expect(SCHEMA_SOURCE.else).toEqual({ not: { required: ["planche"] } });
    expect(SCHEMA_SOURCE).not.toHaveProperty("oneOf");
  });
});
