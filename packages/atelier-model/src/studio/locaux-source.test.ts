import { describe, expect, it } from "vitest";
import { studioCopieIndependante } from "./copie-independante.js";
import { applyStudioCommands, newStudioDocument, validateStudioDocument, type StudioCommand, type StudioLocalSource } from "./document-2d.js";
import { STUDIO_LIMITS } from "./noyau/limites.js";
import { STUDIO_DOCUMENT_SCHEMA } from "./registre/schemas.js";

const local: StudioLocalSource = {
  id: "rdc-espace-R01", niveauId: "rdc", code: "R01", nom: "Accueil",
  provenance: { exampleId: "p118-exemple-complet", aireDeclaree: 12.5, categorie: "Accueil", notes: null },
};
const ligne = (id: string): StudioCommand => ({ toolId: "studio.dessin.ligne", params: { id, type: "line", start: { x: 0, y: 0 }, end: { x: 1, y: 0 } } });

describe("Studio · espaces déclarés", () => {
  it("un document sans espace garde sa forme ; la liste est relue à l'identique et recopiée", () => {
    const ancien = applyStudioCommands(newStudioDocument("document"), [ligne("l1")]);
    expect(validateStudioDocument({ ...ancien, locauxSource: [] })).toEqual(ancien);
    const document = validateStudioDocument({ ...ancien, locauxSource: [local] });
    expect(validateStudioDocument(JSON.parse(JSON.stringify(document)))).toEqual(document);
    expect(document.locauxSource?.[0]).not.toBe(local);
    expect(STUDIO_DOCUMENT_SCHEMA.properties.locauxSource.items.additionalProperties).toBe(false);
  });

  it("refuse les champs étrangers, un contour, et les valeurs mal formées", () => {
    const p = local.provenance;
    for (const l of [
      { ...local, id: "" }, { ...local, code: " " }, { ...local, nom: "" }, { ...local, contour: [] },
      { ...local, provenance: { ...p, exampleId: "autre" } }, { ...local, provenance: { ...p, aireDeclaree: 0 } },
      { ...local, provenance: { ...p, aireDeclaree: "12" } }, { ...local, provenance: { ...p, notes: "" } },
      { ...local, provenance: { ...p, aireMesuree: 12 } }, { ...local, nom: "x".repeat(513) },
    ]) expect(() => validateStudioDocument({ ...newStudioDocument("document"), locauxSource: [l] })).toThrow(/locauxSource/);
    expect(() => validateStudioDocument({ ...newStudioDocument("document"), locauxSource: Array(STUDIO_LIMITS.objects + 1).fill(null) })).toThrow(/locaux de source au plus/);
  });

  it("garde l'espace à travers les commandes et la copie ; son identité est réservée", () => {
    const document = validateStudioDocument({ ...newStudioDocument("document"), locauxSource: [local] });
    expect(() => validateStudioDocument({ ...document, locauxSource: [local, local] })).toThrow(/identifiant dupliqué/);
    expect(() => applyStudioCommands(document, [ligne(local.id)])).toThrow(/identifiant/);
    const apres = applyStudioCommands(document, [ligne("l1")]);
    expect(apres.locauxSource).toEqual([local]);
    expect(studioCopieIndependante(apres, "copie", "c1").document.locauxSource).toEqual([local]);
  });
});
