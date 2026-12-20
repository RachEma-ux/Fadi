import { describe, expect, it, vi } from "vitest";
import type { ContenuK5, ReferenceK5 } from "./contrat-etudes-studio-k5.js";
import {
  lireHandoffK5, type ContexteHandoffK5, type DecisionHandoffK5, type PublicationHandoffK5, type ReferenceHandoffK5,
} from "./handoff-parcours-k5.js";
import type { HandoffEtude, RevisionEtude } from "./studio-etude.js";

const empreinte = (caractere: string) => caractere.repeat(64);
const publication = { id: "publication", revision: "r1" };
const artefact = { fichier: { id: "fichier", revision: "r1" }, sha256: empreinte("b") };
const contexte: ContexteHandoffK5 = {
  dossier: "dossier-A", projetStudio: "dossier-A", espaceSource: "espace-source", auteurId: "auteur",
  destinataireId: "destinataire", requeteId: "demande", usage: "consultation", etape: 8,
};
const remise: HandoffEtude = {
  format: "studio.parcours-handoff/1",
  publication,
  transfert: {
    format: "fadi.private-transfer/1", requeteId: contexte.requeteId, ressource: publication,
    espaceSource: contexte.espaceSource, destinataireId: contexte.destinataireId, usage: contexte.usage,
  },
  preuves: [{ id: "preuve-1", revision: "r1" }, { id: "preuve-2", revision: "r1" }],
  artefacts: [artefact],
  permissions: [{ id: "permission", revision: "r1" }],
  recu: null,
};
const etude = { projet: contexte.projetStudio, etude: "etude", variante: "variante", revision: "r1" };
const contenu: ContenuK5 = {
  dossier: contexte.dossier, projetStudio: contexte.projetStudio, decision: "decision-1",
  etudes: [{ ref: etude, empreinte: empreinte("c") }],
  conclusions: [{ id: "c1", source: etude, texte: "Conclusion du témoin.", empreinte: empreinte("d") }],
};
const source: PublicationHandoffK5 = {
  publication, projetStudio: contexte.projetStudio, espaceSource: contexte.espaceSource, auteurId: contexte.auteurId,
  workStatus: "approuve", diffusionStatus: "diffuse",
  empreinteManifeste: empreinte("a"), empreinteManifesteApprouvee: empreinte("a"), contenu,
  preuves: [...remise.preuves].reverse(), artefacts: remise.artefacts, permissions: remise.permissions,
};
const approbation: DecisionHandoffK5 = {
  publication, empreinteManifeste: source.empreinteManifeste, auteurId: contexte.auteurId,
  destinataireId: contexte.destinataireId, usage: contexte.usage, etape: contexte.etape,
  decision: {
    id: contenu.decision, etat: "approuvee", dossier: contenu.dossier, projetStudio: contenu.projetStudio,
    etudes: contenu.etudes, conclusions: contenu.conclusions,
  },
};

function autoriteDeRecette() {
  return {
    etape: vi.fn((numero: number) => numero === contexte.etape ? { number: numero } : null),
    publication: vi.fn((_ref: RevisionEtude): PublicationHandoffK5 | null => structuredClone(source)),
    decision: vi.fn((_ref: RevisionEtude): DecisionHandoffK5 | null => structuredClone(approbation)),
    droitsHandoff: {
      auteur: vi.fn((ref: ReferenceHandoffK5): ReferenceHandoffK5 | null => structuredClone(ref)),
      destinataire: vi.fn((ref: ReferenceHandoffK5): ReferenceHandoffK5 | null => structuredClone(ref)),
    },
    droitsK5: {
      auteur: vi.fn((ref: ReferenceK5): ReferenceK5 | null => structuredClone(ref)),
      destinataire: vi.fn((ref: ReferenceK5): ReferenceK5 | null => structuredClone(ref)),
    },
  };
}

describe("réception K5 dans l’enveloppe studio.parcours-handoff/1", () => {
  it("valide un aller-retour JSON sans transformer les références et conserve un reçu absent", () => {
    const autorite = autoriteDeRecette();
    const lu = lireHandoffK5(JSON.parse(JSON.stringify(remise)), contexte, autorite);
    expect(lu).toEqual({ ok: true, handoff: remise, contenu, etape: 8, empreinteManifeste: source.empreinteManifeste });
    expect(autorite.publication).toHaveBeenCalledExactlyOnceWith(publication);
    expect(autorite.decision).toHaveBeenCalledExactlyOnceWith(publication);
    for (const droits of Object.values(autorite.droitsHandoff)) expect(droits).toHaveBeenCalledTimes(5);
    for (const droits of Object.values(autorite.droitsK5)) expect(droits).toHaveBeenCalledTimes(2);
  });

  it.each([
    { ...remise, format: "studio-vers-parcours/1" },
    { ...remise, autorise: true },
    { ...remise, publication: { ...publication, id: " publication" } },
    { ...remise, transfert: { ...remise.transfert, requeteId: "demande " } },
    { ...remise, permissions: [{ ...remise.permissions[0], revision: " r1" }] },
    { ...remise, permissions: [{ id: "permission\ninterne", revision: "r1" }] },
    { ...remise, artefacts: [artefact, { ...artefact, sha256: empreinte("e") }] },
  ])("refuse une enveloppe invalide, ambiguë ou déclarative (%#)", (entree) => {
    const autorite = autoriteDeRecette();
    expect(lireHandoffK5(entree, contexte, autorite)).toEqual({ ok: false, erreur: "remise-invalide" });
    expect(autorite.publication).not.toHaveBeenCalled();
    expect(autorite.decision).not.toHaveBeenCalled();
  });

  it("refuse un reçu prétendument déjà émis et l’absence d’autorité réelle", () => {
    expect(lireHandoffK5({ ...remise, recu: { id: "recu", revision: "r1" } }, contexte, autoriteDeRecette()))
      .toEqual({ ok: false, erreur: "recu-inattendu" });
    expect(lireHandoffK5(remise, contexte, null)).toEqual({ ok: false, erreur: "autorite-non-qualifiee" });
  });

  it.each([
    { ...remise.transfert, ressource: { ...publication, revision: "r2" } },
    { ...remise.transfert, ressource: { ...publication, id: "publication-voisine" } },
    { ...remise.transfert, destinataireId: "autre-destinataire" },
    { ...remise.transfert, espaceSource: "autre-espace" },
    { ...remise.transfert, usage: "export" },
  ])("refuse un transfert dont la portée ne correspond pas à la demande (%#)", (transfert) => {
    const autorite = autoriteDeRecette();
    expect(lireHandoffK5({ ...remise, transfert }, contexte, autorite)).toEqual({ ok: false, erreur: "portee-interdite" });
    expect(autorite.etape).not.toHaveBeenCalled();
    expect(autorite.publication).not.toHaveBeenCalled();
  });

  it("exige le même projet et une étape explicitement résolue par le serveur", () => {
    const autorite = autoriteDeRecette();
    expect(lireHandoffK5(remise, { ...contexte, projetStudio: "dossier-B" }, autorite)).toEqual({ ok: false, erreur: "portee-interdite" });
    expect(lireHandoffK5(remise, { ...contexte, etape: 22 }, autorite)).toEqual({ ok: false, erreur: "portee-interdite" });
    autorite.etape.mockReturnValueOnce({ number: 9 });
    expect(lireHandoffK5(remise, contexte, autorite)).toEqual({ ok: false, erreur: "portee-interdite" });
    expect(autorite.publication).not.toHaveBeenCalled();
  });

  it.each(["auteur", "destinataire"] as const)("bloque la lecture si les droits de %s sont retirés ou reviennent sur une autre pièce", (acteur) => {
    const autorite = autoriteDeRecette();
    autorite.droitsHandoff[acteur].mockImplementationOnce(() => null);
    expect(lireHandoffK5(remise, contexte, autorite)).toEqual({ ok: false, erreur: "portee-interdite" });
    autorite.droitsHandoff[acteur].mockImplementationOnce((ref) => ({ ...ref, ref: { ...ref.ref, revision: "r2" } }));
    expect(lireHandoffK5(remise, contexte, autorite)).toEqual({ ok: false, erreur: "portee-interdite" });
    expect(autorite.publication).not.toHaveBeenCalled();
    expect(autorite.decision).not.toHaveBeenCalled();
  });

  it.each(["auteur", "destinataire"] as const)("exige la même empreinte de pièce sous les droits de %s", (acteur) => {
    const autorite = autoriteDeRecette();
    autorite.droitsHandoff[acteur].mockImplementation((ref) =>
      ref.nature === "artefact" ? { ...ref, sha256: empreinte("e") } : ref);
    expect(lireHandoffK5(remise, contexte, autorite)).toEqual({ ok: false, erreur: "portee-interdite" });
    expect(autorite.publication).not.toHaveBeenCalled();
  });

  it.each([
    { ...source, publication: { ...publication, revision: "r2" } },
    { ...source, projetStudio: "dossier-B" },
    { ...source, auteurId: "autre-auteur" },
    { ...source, workStatus: "en-revue" },
    { ...source, diffusionStatus: "non-diffuse" },
    { ...source, diffusionStatus: "retire" },
    { ...source, diffusionStatus: "remplace" },
    { ...source, empreinteManifesteApprouvee: null },
    { ...source, empreinteManifesteApprouvee: empreinte("e") },
    { ...source, preuves: [] },
    { ...source, artefacts: [{ ...artefact, sha256: empreinte("e") }] },
    { ...source, permissions: [] },
  ])("refuse une révision, approbation ou preuve différente de la publication exacte (%#)", (publicationRelue) => {
    const autorite = autoriteDeRecette();
    autorite.publication.mockReturnValueOnce(publicationRelue);
    expect(lireHandoffK5(remise, contexte, autorite)).toEqual({ ok: false, erreur: "publication-divergente" });
    expect(autorite.decision).not.toHaveBeenCalled();
  });

  it.each([
    null,
    { ...approbation, publication: { ...publication, revision: "r2" } },
    { ...approbation, empreinteManifeste: empreinte("e") },
    { ...approbation, usage: "partage" as const },
    { ...approbation, destinataireId: "autre-destinataire" },
    { ...approbation, etape: 9 },
  ])("refuse une décision de réception absente ou liée à une autre portée (%#)", (decisionRelue) => {
    const autorite = autoriteDeRecette();
    autorite.decision.mockReturnValueOnce(decisionRelue);
    expect(lireHandoffK5(remise, contexte, autorite)).toEqual({ ok: false, erreur: "decision-divergente" });
  });

  it("valide de nouveau le jeu K5 et ses droits après relecture d’une publication et d’une décision", () => {
    const autorite = autoriteDeRecette();
    autorite.decision.mockReturnValueOnce({ ...approbation, decision: { ...approbation.decision, etat: "retiree" } });
    expect(lireHandoffK5(remise, contexte, autorite)).toEqual({ ok: false, erreur: "contenu-non-valide" });
    autorite.droitsK5.destinataire.mockReturnValueOnce(null);
    expect(lireHandoffK5(remise, contexte, autorite)).toEqual({ ok: false, erreur: "contenu-non-valide" });
  });
});
