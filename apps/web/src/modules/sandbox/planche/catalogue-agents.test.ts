import { describe, expect, it } from "vitest";
import { CATALOGUE_AGENT } from "@parcours/sandbox-planche-model";
import { CATALOGUE, type CleMessage } from "../messages";

// Revue Codex de #767 (D-163) : le catalogue des propositions passe par les clés FR/EN du Sandbox, sans libellé en dur.
describe("catalogue des propositions d'agent", () => {
  const cle = (k: string) => `planche.catalogue-agents.${k}` as CleMessage;
  it("chaque action a son titre et son effet dans les deux langues ; le français reste celui du modèle", () => {
    for (const a of CATALOGUE_AGENT) {
      expect(CATALOGUE.fr[cle(`action.${a.id}.titre`)]).toBe(a.titre);
      expect(CATALOGUE.fr[cle(`action.${a.id}.effet`)]).toBe(a.description);
      expect(CATALOGUE.en[cle(`action.${a.id}.titre`)]).toMatch(/\S/);
      expect(CATALOGUE.en[cle(`action.${a.id}.effet`)]).not.toBe(a.description);
    }
  });
  it("chaque paramètre a son libellé dans les deux langues", () => {
    for (const p of new Set(CATALOGUE_AGENT.flatMap((a) => a.parametres.map((q) => q.nom)))) {
      expect(CATALOGUE.fr[cle(`entree.${p}`)], p).toMatch(/\S/);
      expect(CATALOGUE.en[cle(`entree.${p}`)], p).toMatch(/\S/);
    }
  });
});
