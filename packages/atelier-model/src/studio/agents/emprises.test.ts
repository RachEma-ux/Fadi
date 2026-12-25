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

  it("[+] ouverture : le vide à travers l'épaisseur du mur hôte, cotes comptées depuis la base du mur", () => {
    const d = document();
    const mur = d.architecture!.find((e) => e.id === "m1")!, porte = d.architecture!.find((e) => e.id === "o1")!;
    const r = emprisesStudioPourAgent({ ...d, architecture: [{ ...mur, base: 10 } as typeof mur, { ...porte, sill: 0.5 } as typeof porte] }, ["o1"]);
    expect(r.objets).toEqual([{ id: "o1", famille: "ouverture", etat: "evalue", emprise: { min: { x: 2.5, y: -0.1, z: 10.5 }, max: { x: 3.5, y: 0.1, z: 12.6 }, dimensions: { x: 1, y: 0.2, z: 2.1 } } }]);
  });

  it("[+] PLA-040 : surface, subdivision, graphismes et occurrence ont leur emprise ; celle d'une surface est dite approchée", () => {
    const boite = (id: string) => ({ id, type: "box" as const, placement: { origin: { x: 0, y: 0, z: 0 }, rotation: 0 }, width: 2, depth: 1, height: 4 });
    const d = validateStudioDocument({
      ...newStudioDocument("doc"),
      surfaces: [{ id: "s", type: "surface-libre", degreU: 1, degreV: 1, lignes: 2, colonnes: 2, controle: [{ x: 0, y: 0, z: 0 }, { x: 0, y: 3, z: 1 }, { x: 5, y: 0, z: 0 }, { x: 5, y: 3, z: 1 }] }],
      subdivisions: [{ id: "sd", type: "surface-subdivision", niveau: 0, sommets: [{ x: 0, y: 0, z: 1 }, { x: 4, y: 0, z: 1 }, { x: 0, y: 2, z: 3 }], faces: [[0, 1, 2]] }],
      graphismes: [
        // Arche : la courbe culmine à y = 0,75, ses points de contrôle à y = 1.
        { id: "sp", type: "spline", points: [{ x: 0, y: 0 }, { x: 0, y: 1 }, { x: 1, y: 1 }, { x: 1, y: 0 }] },
        { id: "ha", type: "hachure", contour: [{ x: 0, y: 0 }, { x: 3, y: 0 }, { x: 0, y: 2 }], angle: 0, espacement: 0.5 },
        { id: "no", type: "symbole", symbole: "nord", position: { x: 10, y: 10 }, rotation: 0, echelle: 2 },
      ],
      composants: [{ id: "c", nom: "Bloc", solides: [boite("b")] }],
      occurrences: [{ id: "oc", type: "occurrence", composantId: "c", placement: { origin: { x: 10, y: 0, z: 2 }, rotation: Math.PI / 2 } }],
      cotesFaces: [{ id: "cf", type: "face-dimension", solidId: "b2", faces: ["base", "sommet"], toResolve: false }],
      solides: [boite("b2")],
      nonNatifs: [
        { id: "n1", type: "non-native", origine: { format: "ifc", entite: "IfcColumn" }, raison: "representation-non-interpretable", empreinte: [{ x: 1, y: 1 }, { x: 2, y: 1 }, { x: 2, y: 3 }] },
        { id: "n2", type: "non-native", origine: { format: "ifc", entite: "IfcColumn" }, raison: "representation-non-interpretable" },
      ],
    });
    const { objets } = emprisesStudioPourAgent(d);
    expect(parId(objets, "s")).toMatchObject({ famille: "surface", etat: "evalue", approchee: true, emprise: { min: { x: 0, y: 0, z: 0 }, max: { x: 5, y: 3, z: 1 } } });
    expect(parId(objets, "sd")).toMatchObject({ famille: "subdivision", etat: "evalue", emprise: { min: { x: 0, y: 0, z: 1 }, max: { x: 4, y: 2, z: 3 } } });
    expect(parId(objets, "sd")).not.toHaveProperty("approchee");
    expect(parId(objets, "sp")).toMatchObject({ famille: "graphisme", emprise: { min: { x: 0, y: 0 }, max: { x: 1, y: 0.75 } } });
    expect(parId(objets, "ha")).toMatchObject({ emprise: { min: { x: 0, y: 0 }, max: { x: 3, y: 2 } } });
    expect(parId(objets, "no")).toMatchObject({ emprise: { min: { x: 9, y: 9 }, max: { x: 11, y: 11 } } });
    expect(parId(objets, "oc")).toMatchObject({ famille: "occurrence", etat: "evalue", emprise: { min: { x: 9, y: 0, z: 2 }, max: { x: 10, y: 2, z: 6 } } });
    expect(parId(objets, "cf")).toEqual({ id: "cf", famille: "cote-face", etat: "non_evalue", motif: "une cote de face n’a pas d’emplacement propre : voir l’emprise du solide b2" });
    expect(parId(objets, "n1")).toMatchObject({ famille: "non-natif", etat: "evalue", emprise: { min: { x: 1, y: 1 }, max: { x: 2, y: 3 } } });
    expect(parId(objets, "n2")).toMatchObject({ etat: "non_evalue", motif: "objet importé sans empreinte en plan dans le fichier lu" });
  });

  it("[−] rien d'inventé : une ouverture sans mur répond « non_evalue » avec son motif, un identifiant absent « introuvable »", () => {
    const d = document();
    const r = emprisesStudioPourAgent({ ...d, architecture: d.architecture!.filter((e) => e.id !== "m1") }, ["o1", "inconnu", "o1"]);
    expect(r.objets).toEqual([
      { id: "o1", famille: "ouverture", etat: "non_evalue", motif: "mur hôte introuvable : m1" },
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
