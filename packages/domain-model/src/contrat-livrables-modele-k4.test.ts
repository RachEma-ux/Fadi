import { describe, expect, it, vi } from "vitest";
import { FORMAT_K4, lireContratK4, type ContratK4, type DecisionK4, type ReferenceK4 } from "./contrat-livrables-modele-k4.js";
import type { DroitsReferencesContrat } from "./droits-contrat.js";

const ref = { origine: "atelier", id: "modele-temoin", revision: "revision-2" } as const;
const paquet: ContratK4 = {
  format: FORMAT_K4, dossier: "dossier-a", decision: "approbation-2",
  modeles: [{ ref, sha256: "a".repeat(64) }],
  livrables: [{ id: "feuille-coupes", revision: 3, modele: ref, format: "pdf", sha256: "b".repeat(64) }],
};
const autorite: DecisionK4 = {
  id: "approbation-2", dossier: "dossier-a", etat: "approuvee", modeles: paquet.modeles, livrables: paquet.livrables,
};

const droits: DroitsReferencesContrat<ReferenceK4> = {
  auteur: (reference) => reference,
  destinataire: (reference) => reference,
};

describe("K4 — modèles et livrables validés vers Parcours", () => {
  it("fait un aller-retour sans changer de révision, d'empreinte ou de portée", () => {
    const lu = lireContratK4(JSON.parse(JSON.stringify(paquet)), "dossier-a", autorite, droits);
    expect(lu).toEqual({ ok: true, contrat: paquet });
    if (lu.ok) expect(lu.contrat.livrables[0]).not.toBe(paquet.livrables[0]);
  });

  it("refuse une décision absente, révoquée, hors dossier ou auto-déclarée", () => {
    expect(lireContratK4(paquet, "dossier-a", null, droits)).toEqual({ ok: false, erreur: "decision-non-valide" });
    expect(lireContratK4(paquet, "dossier-a", { ...autorite, etat: "retiree" }, droits)).toEqual({ ok: false, erreur: "decision-non-valide" });
    expect(lireContratK4(paquet, "dossier-b", autorite, droits)).toEqual({ ok: false, erreur: "dossier-interdit" });
    expect(lireContratK4({ ...paquet, approuve: true }, "dossier-a", null, droits)).toEqual({ ok: false, erreur: "format-inconnu" });
  });

  it("refuse un remplacement, une nouvelle révision ou un jeu incomplet avec l’ancienne décision", () => {
    const original = paquet.livrables[0]!;
    expect(lireContratK4({ ...paquet, livrables: [{ ...original, sha256: "c".repeat(64) }] }, "dossier-a", autorite, droits)).toEqual({ ok: false, erreur: "decision-divergente" });
    expect(lireContratK4({ ...paquet, livrables: [{ ...original, revision: "3" }] }, "dossier-a", autorite, droits)).toEqual({ ok: false, erreur: "decision-divergente" });
    expect(lireContratK4({ ...paquet, livrables: [] }, "dossier-a", autorite, droits)).toEqual({ ok: false, erreur: "decision-divergente" });
    expect(lireContratK4({ ...paquet, livrables: [{ ...original, modele: { ...ref, revision: "revision-3" } }] }, "dossier-a", autorite, droits)).toEqual({ ok: false, erreur: "piece-invalide" });
    expect(lireContratK4({ ...paquet, livrables: Array(1) }, "dossier-a", autorite, droits)).toEqual({ ok: false, erreur: "piece-invalide" });
  });

  it("relit le modèle et le livrable exacts pour les deux identités", () => {
    const auteur = vi.fn(droits.auteur);
    const destinataire = vi.fn(droits.destinataire);
    const lu = lireContratK4(paquet, "dossier-a", autorite, { auteur, destinataire });

    expect(lu).toEqual({ ok: true, contrat: paquet });
    expect(auteur.mock.calls).toEqual([[paquet.modeles[0]], [paquet.livrables[0]]]);
    expect(destinataire.mock.calls).toEqual([[paquet.modeles[0]], [paquet.livrables[0]]]);
  });

  it("refuse le paquet entier quand un des accès est retiré", () => {
    const sansLivrable = (reference: Readonly<ReferenceK4>) => "format" in reference ? null : reference;
    const refus = { ok: false, erreur: "dossier-interdit" };

    expect(lireContratK4(paquet, "dossier-a", autorite, null)).toEqual(refus);
    expect(lireContratK4(paquet, "dossier-a", autorite, { ...droits, auteur: sansLivrable })).toEqual(refus);
    expect(lireContratK4(paquet, "dossier-a", autorite, { ...droits, destinataire: sansLivrable })).toEqual(refus);
    expect(lireContratK4(paquet, "dossier-a", { ...autorite, livrables: [] }, { ...droits, destinataire: sansLivrable })).toEqual(refus);
  });

  it("refuse une pièce différente relue malgré une décision conforme", () => {
    const refus = { ok: false, erreur: "dossier-interdit" };
    const proche = (reference: Readonly<ReferenceK4>) =>
      "format" in reference ? { ...reference, revision: "3" } : reference;
    const autreEmpreinte = (reference: Readonly<ReferenceK4>) =>
      "format" in reference ? { ...reference, sha256: "c".repeat(64) } : reference;
    const autreEmpreinteModele = (reference: Readonly<ReferenceK4>) =>
      "ref" in reference ? { ...reference, sha256: "c".repeat(64) } : reference;
    const autreFormat = (reference: Readonly<ReferenceK4>) =>
      "format" in reference ? { ...reference, format: "svg" as const } : reference;

    expect(lireContratK4(paquet, "dossier-a", autorite, { ...droits, auteur: proche })).toEqual(refus);
    expect(lireContratK4(paquet, "dossier-a", autorite, { ...droits, destinataire: autreEmpreinte })).toEqual(refus);
    expect(lireContratK4(paquet, "dossier-a", autorite, { ...droits, destinataire: autreEmpreinteModele })).toEqual(refus);
    expect(lireContratK4(paquet, "dossier-a", autorite, { ...droits, destinataire: autreFormat })).toEqual(refus);
  });
});
