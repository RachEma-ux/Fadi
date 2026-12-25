import { describe, expect, it } from "vitest";
import { applyStudioCommands, newStudioDocument, quantitesStudio, studioMesh3d, type StudioCommand } from "@parcours/atelier-model";
import { memeCalcul } from "./document-de-calcul";

const jouer = (d: ReturnType<typeof newStudioDocument>, ...c: unknown[]) => applyStudioCommands(d, c as StudioCommand[]);

const rectangle = (id: string, x: number) => ({ toolId: "studio.dessin.rectangle", params: { id, type: "rectangle", origin: { x, y: 0 }, width: 4, height: 3, extrusion: { base: 0, height: 1 } } });

describe("document lu par les calculs de fond (CPT-118)", () => {
  const depart = jouer(newStudioDocument("doc-calcul"),
    rectangle("r1", 0));
  const couleur = jouer(depart, { toolId: "studio.apparence.definir", params: { id: "a1", type: "appearance", target: { kind: "object", id: "r1" }, color: "#aa3311" } });

  it("une couleur ne relance rien ; la 3D et les quantités sont en effet identiques", () => {
    expect(couleur).not.toBe(depart);
    expect(memeCalcul(depart, couleur)).toBe(true);
    expect(studioMesh3d(couleur)).toEqual(studioMesh3d(depart));
    expect(quantitesStudio(couleur)).toEqual(quantitesStudio(depart));
    expect(memeCalcul(couleur, jouer(couleur, { toolId: "studio.apparence.retirer", params: { ids: ["a1"] } }))).toBe(true);
  });

  it("une forme, un calque ou un autre document relancent le calcul, même avec une couleur en plus", () => {
    const forme = jouer(couleur, rectangle("r2", 5));
    expect(memeCalcul(couleur, forme)).toBe(false);
    expect(memeCalcul(depart, forme)).toBe(false);
    expect(memeCalcul(depart, { ...couleur, layers: [...(couleur.layers ?? []), { id: "l2", name: "Autre", visible: true, locked: false }] } as never)).toBe(false);
    expect(memeCalcul(depart, { ...couleur, id: "autre" })).toBe(false);
  });
});
