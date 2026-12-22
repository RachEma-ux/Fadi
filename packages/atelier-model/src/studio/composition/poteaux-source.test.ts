import { describe, expect, it } from "vitest";
import { studioQuantitesArchitecture } from "../architecture/quantites.js";
import { studioCopieIndependante } from "../copie-independante.js";
import { applyStudioCommands, newStudioDocument, validateStudioDocument, type StudioCommand, type StudioPoteauSource } from "../document-2d.js";
import { STUDIO_LIMITS } from "../noyau/limites.js";
import { STUDIO_DOCUMENT_SCHEMA } from "../registre/schemas.js";

const poteau: StudioPoteauSource = {
  id: "poteau-source", niveauId: "niveau-natif",
  position: { x: -2, y: 0 },
  provenance: { exampleId: "p118-exemple-complet", width: 0.35, depth: 0.35, height: 3.2 },
};
const creerPoteauW3B: StudioCommand = {
  toolId: "studio.structure.element",
  params: { id: "poteau-natif", type: "column", position: { x: 0, y: 0 }, rotation: 0, width: 0.5, depth: 0.25, height: 4, base: 0 },
};

describe("Studio · poteaux de source", () => {
  it("conserve la forme canonique des anciens documents et omet une collection vide", () => {
    const ancien = applyStudioCommands(newStudioDocument("document"), [creerPoteauW3B]);
    expect(validateStudioDocument(JSON.parse(JSON.stringify(ancien)))).toEqual(ancien);
    expect(validateStudioDocument({ ...ancien, poteauxSource: [] })).toEqual(ancien);
    expect(STUDIO_DOCUMENT_SCHEMA.required).toEqual(["id", "schemaVersion", "units", "frame", "objects"]);
    expect(STUDIO_DOCUMENT_SCHEMA.properties.poteauxSource.items.additionalProperties).toBe(false);
  });

  it("relit le niveau natif sans exiger un niveau Studio et garde la hauteur déclarée indépendamment", () => {
    const source = { ...poteau, provenance: { ...poteau.provenance, width: null, depth: null } };
    const document = validateStudioDocument({ ...newStudioDocument("document"), poteauxSource: [source] });
    expect(validateStudioDocument(JSON.parse(JSON.stringify(document)))).toEqual(document);
    expect(document.niveaux).toBeUndefined();
    expect(document.poteauxSource).toEqual([source]);
    expect(document.poteauxSource?.[0]).not.toBe(source);
    expect(document.poteauxSource?.[0]?.provenance).not.toBe(source.provenance);
    const sansHauteur = { ...poteau, provenance: { ...poteau.provenance, height: null } };
    expect(validateStudioDocument({ ...document, poteauxSource: [sansHauteur] }).poteauxSource).toEqual([sansHauteur]);
  });

  it("refuse les champs étrangers, la provenance incohérente et les valeurs mal formées", () => {
    const document = newStudioDocument("document");
    const invalide = [
      { ...poteau, id: "" },
      { ...poteau, niveauId: "" },
      { ...poteau, position: { x: Infinity, y: 0 } },
      { ...poteau, position: { x: 0, y: 0, z: 1 } },
      { ...poteau, provenance: { ...poteau.provenance, exampleId: "autre-exemple" } },
      { ...poteau, provenance: { ...poteau.provenance, width: "0.35" } },
      { ...poteau, provenance: { ...poteau.provenance, depth: -1 } },
      { ...poteau, provenance: { ...poteau.provenance, height: 0 } },
      { ...poteau, provenance: { ...poteau.provenance, volume: 0 } },
      { ...poteau, section: { largeur: 0.35, profondeur: 0.35 } },
    ];
    for (const p of invalide) {
      expect(() => validateStudioDocument({ ...document, poteauxSource: [p] })).toThrow(/poteauxSource/);
    }
    expect(() => validateStudioDocument({ ...document, poteauxSource: Array(STUDIO_LIMITS.objects + 1).fill(null) }))
      .toThrow(/poteauxSource.*poteaux de source au plus/);
  });

  it("réserve les identifiants dans le document et pendant l'application des commandes", () => {
    const document = newStudioDocument("document");
    expect(() => validateStudioDocument({ ...document, poteauxSource: [poteau, poteau] })).toThrow(/identifiant dupliqué/);
    const w3b = applyStudioCommands(document, [creerPoteauW3B]);
    const collision = { ...poteau, id: creerPoteauW3B.params.id };
    expect(() => validateStudioDocument({ ...w3b, poteauxSource: [collision] })).toThrow(/identifiant dupliqué/);
    const source = validateStudioDocument({ ...document, poteauxSource: [poteau] });
    expect(() => applyStudioCommands(source, [{ ...creerPoteauW3B, params: { ...creerPoteauW3B.params, id: poteau.id } }]))
      .toThrow(/identifiant/);
  });

  it("garde les preuves de source à travers un lot W3-B et ne les mêle pas aux métrés", () => {
    const initial = newStudioDocument("document");
    const avecSource = validateStudioDocument({ ...initial, poteauxSource: [poteau] });
    const attendu = applyStudioCommands(initial, [creerPoteauW3B]);
    const obtenu = applyStudioCommands(avecSource, [creerPoteauW3B]);
    expect(obtenu.poteauxSource).toEqual([poteau]);
    expect(obtenu.architecture).toEqual(attendu.architecture);
    expect(studioQuantitesArchitecture(obtenu.architecture ?? []))
      .toEqual([{ id: creerPoteauW3B.params.id, type: "column", hauteur: 4, section: 0.125, volume: 0.5 }]);
  });

  it("préserve les identités de source lors d'une copie indépendante et réserve leurs identifiants", () => {
    const source = { ...poteau, id: `${creerPoteauW3B.params.id}~copie` };
    const document = applyStudioCommands(
      validateStudioDocument({ ...newStudioDocument("document"), poteauxSource: [source] }),
      [creerPoteauW3B],
    );
    const copie = studioCopieIndependante(document, "nouveau", "copie");
    expect(copie.document.poteauxSource).toEqual([source]);
    expect(copie.document.architecture?.[0]?.id).toBe(`${source.id}-2`);
    expect(copie.identites).toEqual({ [`${source.id}-2`]: creerPoteauW3B.params.id });
  });
});
