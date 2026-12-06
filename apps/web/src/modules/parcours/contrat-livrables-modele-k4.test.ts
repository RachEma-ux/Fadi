import { describe, expect, it } from "vitest";
import { FORMAT_K4, lireContratK4, type ContratK4, type DecisionK4 } from "./contrat-livrables-modele-k4";

const ref = { origine: "atelier", id: "modele-temoin", revision: "revision-2" } as const;
const paquet: ContratK4 = {
  format: FORMAT_K4, dossier: "dossier-a", decision: "approbation-2",
  modeles: [{ ref, sha256: "a".repeat(64) }],
  livrables: [{ id: "feuille-coupes", revision: 3, modele: ref, format: "pdf", sha256: "b".repeat(64) }],
};
const autorite: DecisionK4 = {
  id: "approbation-2", dossier: "dossier-a", etat: "approuvee", modeles: paquet.modeles, livrables: paquet.livrables,
};

describe("K4 — modèles et livrables validés vers Parcours", () => {
  it("fait un aller-retour sans changer de révision, d'empreinte ou de portée", () => {
    const lu = lireContratK4(JSON.parse(JSON.stringify(paquet)), "dossier-a", autorite);
    expect(lu).toEqual({ ok: true, contrat: paquet });
    if (lu.ok) expect(lu.contrat.livrables[0]).not.toBe(paquet.livrables[0]);
  });

  it("refuse une décision absente, révoquée, hors dossier ou auto-déclarée", () => {
    expect(lireContratK4(paquet, "dossier-a", null)).toEqual({ ok: false, erreur: "decision-non-valide" });
    expect(lireContratK4(paquet, "dossier-a", { ...autorite, etat: "retiree" })).toEqual({ ok: false, erreur: "decision-non-valide" });
    expect(lireContratK4(paquet, "dossier-b", autorite)).toEqual({ ok: false, erreur: "dossier-interdit" });
    expect(lireContratK4({ ...paquet, approuve: true }, "dossier-a", null)).toEqual({ ok: false, erreur: "format-inconnu" });
  });

  it("refuse un remplacement, une nouvelle révision ou un jeu incomplet avec l’ancienne décision", () => {
    const original = paquet.livrables[0]!;
    expect(lireContratK4({ ...paquet, livrables: [{ ...original, sha256: "c".repeat(64) }] }, "dossier-a", autorite)).toEqual({ ok: false, erreur: "decision-divergente" });
    expect(lireContratK4({ ...paquet, livrables: [{ ...original, revision: "3" }] }, "dossier-a", autorite)).toEqual({ ok: false, erreur: "decision-divergente" });
    expect(lireContratK4({ ...paquet, livrables: [] }, "dossier-a", autorite)).toEqual({ ok: false, erreur: "decision-divergente" });
    expect(lireContratK4({ ...paquet, livrables: [{ ...original, modele: { ...ref, revision: "revision-3" } }] }, "dossier-a", autorite)).toEqual({ ok: false, erreur: "piece-invalide" });
    expect(lireContratK4({ ...paquet, livrables: Array(1) }, "dossier-a", autorite)).toEqual({ ok: false, erreur: "piece-invalide" });
  });
});
