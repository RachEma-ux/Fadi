/** GDE-L12b-0 : empreinte de la référence d'étude, sans base. La relecture complète est jouée en DB-3. */
import { describe, expect, it } from "vitest";
import { ReferenceDiagrammeEtudeSchema } from "@parcours/domain-model";
import { FORMAT_DIAGRAMME } from "@parcours/geodata-model";
import { empreinteDiagramme, referenceDe } from "../lib/geodata/reference-diagramme.js";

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
});
