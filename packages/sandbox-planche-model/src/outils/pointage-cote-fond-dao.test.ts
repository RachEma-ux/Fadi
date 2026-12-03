/** F06, lot 1 : la cote du fond DAO se relève d'un clic ; l'outil rend la main à l'outil précédent, rien n'est modifié. */
import { describe, expect, it } from "vitest";
import { modeleVide } from "../geometrie-libre.js";
import { v3 } from "../vecteur.js";
import { CONSIGNES_COTE_FOND_DAO, ID_COTE_FOND_DAO, machineParId } from "./index.js";
import type { ContexteOutil } from "./machine.js";

describe("Pointage de la cote du fond DAO (F06, lot 1)", () => {
  it("un clic donne le point désigné et rend l'outil précédent, sans toucher au modèle", () => {
    const m = machineParId(ID_COTE_FOND_DAO)!;
    expect(m).toBeDefined();
    const modele = modeleVide();
    const ctx = { modele, selection: [] } as unknown as ContexteOutil;
    expect(m.vue(m.initial(), ctx).consigne).toBe(CONSIGNES_COTE_FOND_DAO[0]);
    const tr = m.traiter(m.initial(), { genre: "clic", rayon: { origine: v3(1, 2, 10), direction: v3(0, 0, -1) }, tolerance: 0.01 }, ctx);
    expect(tr.pointDesigne).toBeDefined();
    expect(tr.outilPrecedent).toBe(true);
    expect(tr.modele).toBeUndefined();
  });
});
