/** GDE-L12b-0 : empreinte de la référence d'étude, sans base. La relecture complète est jouée en DB-3. */
import { describe, expect, it } from "vitest";
import { ReferenceDiagrammeEtudeSchema } from "@parcours/domain-model";
import { COMPOSITION_INITIALE, FORMAT_DIAGRAMME, lireDefinitionDiagramme, type DefinitionDiagramme, type SourceDiagramme } from "@parcours/geodata-model";
import { empreinteDiagramme, referenceDe, referenceDiagramme } from "../lib/geodata/reference-diagramme.js";

// Définition complète et lisible (même forme que le test du contrat GeoData), pour une ligne `gdd_1` révision 2.
function definition(revision = 2, id = "gdd_1"): DefinitionDiagramme {
  const sources: SourceDiagramme[] = ["sol"].map(coucheId => ({
    coucheId, versionId: "v1", empreinte: "a".repeat(64), analytique: true,
    spatial: { crsSource: "OGC:CRS84", unite: "deg", vertical: { etat: "sans objet" }, repereLocal: { etat: "sans objet" } },
  }));
  return {
    format: FORMAT_DIAGRAMME, id, revision, gabarit: { id: "plan", version: "1" },
    demande: { format: "geospatial-diagram-reference/1", zone: { zoneId: "zone", revision: 4, crsSource: "OGC:CRS84" },
      composition: { carteId: "carte", revision: 2 }, methode: { id: "intersection", version: "1" } },
    sources, decoupage: { mode: "zone", tolerance: 0, unite: "deg" }, disponibilite: { etat: "disponible" },
    resultats: [{ id: "r", version: "1", empreinte: "b".repeat(64), empreinteEntrees: "a".repeat(64),
      artefacts: [{ id: "f", version: "v2", empreinte: "a".repeat(64) }] }],
    presentation: {
      carte: { ...COMPOSITION_INITIALE, couches: [{ coucheId: "sol", versionId: "v1", visible: true, opacite: 1, filtre: null, style: { mode: "categories" } }] },
      legende: [{ coucheId: "sol", libelle: "Sol" }], masque: null, projection: "mercator", espacementM: 0, annotations: [],
    },
  };
}

describe("GDE-L12b-0 — référence d'un diagramme publié", () => {
  it("l'empreinte ignore l'ordre des clés (jsonb) mais pas les valeurs", () => {
    const a = { id: "d", revision: 2, presentation: { masque: "cercle", espacementM: 0 }, sources: [{ x: 1, y: [1, 2] }] };
    const b = { sources: [{ y: [1, 2], x: 1 }], presentation: { espacementM: 0, masque: "cercle" }, revision: 2, id: "d" };
    expect(empreinteDiagramme(a)).toMatch(/^[a-f0-9]{64}$/);
    expect(empreinteDiagramme(b)).toBe(empreinteDiagramme(a));
    expect(empreinteDiagramme({ ...a, revision: 3 })).not.toBe(empreinteDiagramme(a));
    expect(empreinteDiagramme({ ...a, sources: [{ x: 1, y: [2, 1] }] })).not.toBe(empreinteDiagramme(a));
  });
  it("le format désigné est celui de la définition GeoData", () => {
    const ref = { format: FORMAT_DIAGRAMME, id: "gdd_1", revision: 1, zone: { id: "z", revision: 1 }, empreinte: empreinteDiagramme({}) };
    expect(ReferenceDiagrammeEtudeSchema.parse(ref)).toEqual(ref);
  });
  it("une définition illisible ou d'une autre ligne ne produit aucune référence", () => {
    expect(referenceDe({}, "d", 1)).toBeNull();
    expect(referenceDe(null, "d", 1)).toBeNull();
  });
  it("une définition lisible ne produit une référence que pour sa propre ligne (identifiant et révision)", () => {
    const d = definition();
    expect(lireDefinitionDiagramme(d)).not.toBeNull();
    expect(referenceDe(d, "gdd_1", 2)).toEqual({ format: FORMAT_DIAGRAMME, id: "gdd_1", revision: 2,
      zone: { id: "zone", revision: 4 }, empreinte: empreinteDiagramme(d) });
    // Définition réelle d'une autre révision (ou d'un autre diagramme) rangée sur la ligne : aucune référence.
    expect(referenceDe(definition(1), "gdd_1", 2)).toBeNull();
    expect(referenceDe(definition(3), "gdd_1", 2)).toBeNull();
    expect(referenceDe(definition(2, "gdd_2"), "gdd_1", 2)).toBeNull();
  });
  it("refuse à la saisie une révision au-delà de la colonne integer (2147483647), au lieu d'une erreur 500", () => {
    const ref = { format: FORMAT_DIAGRAMME, id: "gdd_1", revision: 1, zone: { id: "z", revision: 1 }, empreinte: "a".repeat(64) };
    for (const n of [1, 2147483647]) {
      expect(referenceDiagramme.safeParse({ ...ref, revision: n }).success, String(n)).toBe(true);
      expect(referenceDiagramme.safeParse({ ...ref, zone: { id: "z", revision: n } }).success, String(n)).toBe(true);
    }
    for (const n of [2147483648, Number.MAX_SAFE_INTEGER]) {
      expect(referenceDiagramme.safeParse({ ...ref, revision: n }).success, String(n)).toBe(false);
      expect(referenceDiagramme.safeParse({ ...ref, zone: { id: "z", revision: n } }).success, String(n)).toBe(false);
    }
  });
});
