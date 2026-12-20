import { describe, expect, it } from "vitest";
import { newStudioDocument, validateStudioDocument, type StudioDocument } from "../document-2d.js";
import { STUDIO_MAX_OBJETS_EMPRISES, emprisesStudioPourAgent, type StudioEmpriseAgent } from "./emprises.js";
import { STUDIO_OUTILS_MCP, studioTraiterMessageMcp, type StudioGestionnairesMcp } from "./mcp.js";
import { STUDIO_EXTENSION_MCP } from "./extensions.js";

/** A15.2 : consultation spatiale côté Studio, emprises calculées sur le document d'une révision, en lecture seule. */
function document(): StudioDocument {
  const d = newStudioDocument("doc");
  return validateStudioDocument({
    ...d,
    objects: [{ id: "l1", type: "line", start: { x: 0, y: 5 }, end: { x: 1, y: 5 } }],
    architecture: [
      { id: "m1", type: "wall", axis: [{ x: 0, y: 0 }, { x: 6, y: 0 }], thickness: 0.2, height: 3, base: 0, justification: "center" },
      { id: "o1", type: "opening", hostId: "m1", position: 2.5, width: 1, height: 2.1, sill: 0 },
      { id: "p1", type: "column", position: { x: 10, y: 10 }, rotation: 0, width: 0.3, depth: 0.4, height: 3, base: 1 },
    ],
    solides: [{ id: "b", type: "box", placement: { origin: { x: 20, y: 0, z: 0 }, rotation: 0 }, width: 2, depth: 1, height: 4 }],
  });
}

const parId = (objets: StudioEmpriseAgent[], id: string) => objets.find((o) => o.id === id)!;

describe("A15.2 — emprises Studio pour un agent", () => {
  it("[+] chaque famille interprétée par sa fonction livrée : forme en plan, mur et poteau avec leurs cotes, solide en 3D", () => {
    const r = emprisesStudioPourAgent(document());
    expect(r).toMatchObject({ unite: "m", objetsOmis: 0 });
    expect(r.objets.map((o) => o.id)).toEqual(["l1", "m1", "o1", "p1", "b"]);
    expect(parId(r.objets, "l1")).toEqual({ id: "l1", famille: "forme", etat: "evalue", emprise: { min: { x: 0, y: 5 }, max: { x: 1, y: 5 }, dimensions: { x: 1, y: 0 } } });
    expect(parId(r.objets, "m1")).toMatchObject({ famille: "mur", etat: "evalue", emprise: { min: { x: 0, y: -0.1, z: 0 }, max: { x: 6, y: 0.1, z: 3 }, dimensions: { x: 6, y: 0.2, z: 3 } } });
    expect(parId(r.objets, "p1")).toMatchObject({ famille: "structure", etat: "evalue", emprise: { min: { x: 9.85, y: 9.8, z: 1 }, max: { x: 10.15, y: 10.2, z: 4 } } });
    expect(parId(r.objets, "b")).toMatchObject({ famille: "solide", etat: "evalue", emprise: { dimensions: { x: 2, y: 1, z: 4 } } });
    expect(r.ensemble).toMatchObject({ min: { y: -0.1, z: 0 }, max: { y: 10.2, z: 4 } });
  });

  it("[+] cotes Z du volume enregistré : échelle de base 2 m, rectangle extrudé vers le bas, et boîte d'ensemble", () => {
    const d = newStudioDocument("doc");
    const r = emprisesStudioPourAgent(validateStudioDocument({
      ...d,
      objects: [{ id: "r1", type: "rectangle", origin: { x: 0, y: 0 }, width: 2, height: 1, extrusion: { base: 5, height: 2, direction: "-z" } }],
      architecture: [{ id: "e1", type: "ladder", position: { x: 4, y: 0 }, rotation: 0, width: 0.5, height: 3, base: 2, rungs: 5, section: 0.04 }],
    }));
    expect(parId(r.objets, "r1")).toMatchObject({ famille: "forme", etat: "evalue", emprise: { min: { z: 3 }, max: { z: 5 }, dimensions: { z: 2 } } });
    expect(parId(r.objets, "e1")).toMatchObject({ famille: "echelle", etat: "evalue", emprise: { min: { z: 2 }, max: { z: 5 }, dimensions: { z: 3 } } });
    expect(r.ensemble).toMatchObject({ min: { z: 2 }, max: { z: 5 } });
  });

  it("[−] rien d'inventé : l'ouverture répond « non_evalue » avec son motif, un identifiant absent « introuvable »", () => {
    const r = emprisesStudioPourAgent(document(), ["o1", "inconnu", "o1"]);
    expect(r.objets).toEqual([
      { id: "o1", famille: "ouverture", etat: "non_evalue", motif: "emprise portée par le mur hôte, non calculée seule" },
      { id: "inconnu", etat: "introuvable" },
    ]);
    expect(r.ensemble).toBeNull();
  });

  it("[−] plafond : au-delà de 200 objets, la liste s'arrête et compte les omis", () => {
    const d = document();
    const objets = Array.from({ length: STUDIO_MAX_OBJETS_EMPRISES + 5 }, (_, i) => ({ id: `x${i}`, type: "line" as const, start: { x: i, y: 0 }, end: { x: i + 1, y: 0 } }));
    const r = emprisesStudioPourAgent({ ...d, objects: objets });
    expect(r.objets).toHaveLength(STUDIO_MAX_OBJETS_EMPRISES);
    expect(r.objetsOmis).toBe(9); // 205 lignes et 4 objets d'architecture ou solides, moins 200
  });

  it("[+] outil MCP studio_emprises : lecture seule, droit de lecture de variante, liste d'objets contrôlée avant le gestionnaire", async () => {
    const outil = STUDIO_OUTILS_MCP.find((o) => o.name === "studio_emprises")!;
    expect(outil).toMatchObject({ permission: "lire-variante", confirmation: false, annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true } });
    const appels: string[] = [];
    const g: StudioGestionnairesMcp = { permissions: new Set(STUDIO_EXTENSION_MCP.permissions), appelerOutil: async (nom) => { appels.push(nom); return { contenu: {}, erreur: false }; } };
    const appel = (args: unknown) => studioTraiterMessageMcp({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "studio_emprises", arguments: args } }, g);
    for (const objets of [[], "m1", [""], ["a/b"], Array.from({ length: 201 }, (_, i) => `x${i}`)]) {
      expect(await appel({ studyId: "s", variantId: "v", objets })).toMatchObject({ error: { code: -32602, message: "objets : liste de 1 à 200 identifiants attendue" } });
    }
    expect(appels).toEqual([]);
    expect(await appel({ studyId: "s", variantId: "v", objets: ["m1"] })).toMatchObject({ result: { isError: false } });
    expect(appels).toEqual(["studio_emprises"]);
  });
});
