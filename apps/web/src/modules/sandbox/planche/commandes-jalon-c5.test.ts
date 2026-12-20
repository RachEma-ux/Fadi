import { describe, expect, it } from "vitest";
import { COMMANDES_LOT, disponibiliteLot } from "./commandes-objets";

// Règle d'or (revue Codex de #838) : préparer, partager et publier un jalon sont des commandes du registre, avec
// pictogramme propre, raccourci sous la porte Échanges et disponibilité motivée.
describe("commandes du jalon C5 groupe 4", () => {
  const ids = ["preparer-jalon", "partager-jalon", "publier-jalon"] as const;
  it("portent des pictogrammes et des raccourcis distincts", () => {
    const c = ids.map((id) => COMMANDES_LOT.find((x) => x.id === id));
    expect(c.map((x) => x?.raccourci)).toEqual(["Ctrl+Maj+Espace, Maj+I, Y", "Ctrl+Maj+Espace, Maj+I, Maj+Y", "Ctrl+Maj+Espace, Maj+I, Z"]);
    const pictos = [...c, ...COMMANDES_LOT.filter((x) => !ids.includes(x.id as (typeof ids)[number]))].map((x) => JSON.stringify(x?.picto));
    expect(new Set(pictos).size).toBe(pictos.length);
  });
  it("sont refusées en lecture seule, le panneau gardant ses propres conditions", () => {
    const s = { jeu: false, sorties: 0, enCours: false };
    for (const id of ids) {
      expect(disponibiliteLot(id, s)).toEqual({ disponible: true, motif: null });
      expect(disponibiliteLot(id, { ...s, lecture: true }).motif).toBe("planche.lot.motif.lecture");
    }
  });
});
