import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { applyStudioCommands } from "../composition/commandes.js";
import { newStudioDocument } from "../composition/document.js";
import { exportStudioIfc } from "../ifc.js";
import { lireIfcStudio } from "./import-ifc.js";
import { lireStep } from "./step.js";

export const META_IFC_Q11 = { studyName: "Témoin Q11", variantName: "Variante", timestamp: "2026-12-20T00:00:00Z", key: "Q11-cle-stable" };

export function temoinArchitectureQ11() {
  return applyStudioCommands(newStudioDocument("q11-temoin"), [
    { toolId: "studio.architecture.mur", params: { id: "mur-p118", type: "wall", axis: [{ x: 0, y: 0 }, { x: 8, y: 0 }], thickness: 0.2, height: 3.2, base: 0, justification: "center" } },
    { toolId: "studio.architecture.ouverture", params: { id: "porte-p118", type: "opening", hostId: "mur-p118", position: 1, width: 1.4, height: 2.1, sill: 0, kind: "porte" } },
    { toolId: "studio.architecture.ouverture", params: { id: "baie-p118", type: "opening", hostId: "mur-p118", position: 4, width: 1.2, height: 1.1, sill: 0.9, kind: "baie" } },
  ]);
}
const idsIfc = (s: string) => [...lireStep(s).entites.values()].filter(e => ["IFCWALL", "IFCOPENINGELEMENT", "IFCDOOR"].includes(e.type))
  .map(e => [e.type, e.attrs[0]]);

it("reprend les StudioId et les trois classes de GlobalId à clé d’export inchangée, jamais par Name ou Tag", () => {
  const doc = temoinArchitectureQ11();
  const premier = exportStudioIfc(doc, META_IFC_Q11);
  const tangage = premier.split("\n").map(l => /^#\d+=IFC(?:WALL|OPENINGELEMENT|DOOR)\(/.test(l)
    ? l.replaceAll("'mur-p118'", "'titre externe'").replaceAll("'porte-p118'", "'tag arbitraire'").replaceAll("'baie-p118'", "'Autre'")
    : l).join("\n");
  const copie = applyStudioCommands(newStudioDocument("copie"), lireIfcStudio(tangage).commandes);
  expect(copie.architecture?.map(o => [o.id, o.type, o.type === "opening" ? [o.hostId, o.kind] : null])).toEqual([
    ["mur-p118", "wall", null],
    ["porte-p118", "opening", ["mur-p118", "porte"]],
    ["baie-p118", "opening", ["mur-p118", "baie"]],
  ]);
  expect(idsIfc(exportStudioIfc(copie, META_IFC_Q11))).toEqual(idsIfc(premier));
  expect(idsIfc(exportStudioIfc(copie, { ...META_IFC_Q11, key: "autre-variante" }))).not.toEqual(idsIfc(premier));
});

it("ne promeut pas un IFC tiers : les identifiants ifc-<GlobalId> restent inchangés", () => {
  const contenu = readFileSync(new URL("./fixtures/recette-ifc2x3.ifc", import.meta.url), "utf8");
  const r = lireIfcStudio(contenu);
  const natives = r.commandes.filter(c => c.toolId === "studio.architecture.mur" || c.toolId === "studio.architecture.ouverture");
  expect(natives.length).toBeGreaterThan(0);
  expect(natives.every(c => /^ifc-/.test((c.params as { id: string }).id))).toBe(true);
});
