/** PLA-514 : la remise d'une feuille retrouve sa langue par l'empreinte, même quand la légende française ne tient pas. */
import { createHash } from "node:crypto";
import { composerPlanDiagramme, encoderExportDiagramme, type DemandePlanDiagramme } from "@parcours/geodata-model";
import { describe, expect, it, vi } from "vitest";

vi.mock("../../db/client.js", () => ({ pool: { query: vi.fn(), connect: vi.fn() }, db: {} }));
const { composerRemise } = await import("./exports-diagramme.js");

const demande = (entrees: number, langue: "fr" | "en"): DemandePlanDiagramme => ({
  diagramme: { id: "d", revision: 1, nom: "Témoin" }, decisionExportId: "x", calqueSeul: null, cadre: "rectangle",
  zone: { id: "z", revision: 1, geometrie: { type: "Polygon", coordinates: [[[0, 0], [0.01, 0], [0.01, 0.01], [0, 0.01], [0, 0]]] } },
  traces: [{ type: "contour", visible: true, opacite: 1 }, { type: "sommets", visible: true, opacite: 1 }],
  calques: [{ coucheId: "c", versionId: "v", titre: "Parcelles", opacite: 1, attribution: "Témoin", licence: "Essai", objets: [],
    legende: Array.from({ length: entrees }, (_, i) => ({ libelle: `Classe ${i}`, couleur: "#1b9e77" })) }],
  feuille: { gabarit: "situation", orientation: "portrait", legende: "droite", relief: null, langue, annotations: 2 },
});
const entrees = (d: DemandePlanDiagramme) => ({ etat: "entrees" as const, format: "svg" as const, demande: d, calques: [...d.calques], attributions: [], nom: "Témoin" });
const empreinteDe = (d: DemandePlanDiagramme) => {
  const plan = composerPlanDiagramme(d);
  return plan.ok ? createHash("sha256").update(encoderExportDiagramme(plan.plan, "svg").octets).digest("hex") : null;
};

describe("Remise d'une feuille composée", () => {
  it("le reçu anglais est remis même si la légende française ne tient pas", () => {
    // Nombre d'entrées qui tient en anglais et pas en français (les deux légendes n'ont pas la même longueur).
    const n = Array.from({ length: 90 }, (_, i) => i + 2).find((i) => empreinteDe(demande(i, "en")) && !empreinteDe(demande(i, "fr")));
    expect(n).toBeDefined();
    const v = composerRemise(entrees(demande(n!, "fr")), empreinteDe(demande(n!, "en"))!);
    expect(v.etat).toBe("autorise");
  });

  it("chaque langue retrouve son empreinte ; une autre empreinte n'est jamais remise comme identique", () => {
    for (const langue of ["fr", "en"] as const) {
      const empreinte = empreinteDe(demande(3, langue))!;
      expect(composerRemise(entrees(demande(3, "fr")), empreinte)).toMatchObject({ etat: "autorise", empreinte });
    }
    expect(composerRemise(entrees(demande(3, "fr")), "0".repeat(64))).toMatchObject({ etat: "autorise", empreinte: empreinteDe(demande(3, "fr")) });
  });
});
