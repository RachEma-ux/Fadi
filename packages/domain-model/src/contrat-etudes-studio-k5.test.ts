import { describe, expect, it, vi } from "vitest";
import { lireContenuK5, type ContenuK5, type DecisionK5, type ReferenceK5 } from "./contrat-etudes-studio-k5.js";
import type { DroitsReferencesContrat } from "./droits-contrat.js";

const dossier = "dossier";
const portee = { dossier, projetStudio: dossier };
const site = { projet: dossier, etude: "site", variante: "v1", revision: "r1" };
const economie = { projet: dossier, etude: "economie", variante: "v2", revision: "r4" };
const etudeSite = { ref: site, empreinte: "b".repeat(64) };
const etudeEconomie = { ref: economie, empreinte: "c".repeat(64) };
const conclusionSite = { id: "cx", source: site, texte: "Limite de l’étude consignée", empreinte: "d".repeat(64) };
const conclusionEconomie = { id: "cy", source: economie, texte: "Périmètre du résultat consigné", empreinte: "e".repeat(64) };
const etudes = [etudeSite, etudeEconomie];
const conclusions = [conclusionSite, conclusionEconomie];
const decision: DecisionK5 = { id: "approbation", ...portee, etat: "approuvee", etudes, conclusions };
const contenu: ContenuK5 = { decision: decision.id, ...portee, etudes, conclusions };
const relire = (reference: Readonly<ReferenceK5>) => structuredClone(reference);
const droits: DroitsReferencesContrat<ReferenceK5> = { auteur: relire, destinataire: relire };

describe("K5 : études et conclusions de la publication relue", () => {
  it("conserve les jeux exacts dans l'ordre reçu et relit chacun sous les deux droits", () => {
    const recu = { ...contenu, etudes: [etudeEconomie, etudeSite], conclusions: [conclusionEconomie, conclusionSite] };
    const relectures = { auteur: vi.fn(relire), destinataire: vi.fn(relire) };
    const lu = lireContenuK5(JSON.parse(JSON.stringify(recu)), portee, decision, relectures);
    expect(lu).toEqual({ ok: true, contenu: recu });
    const attendues = [...recu.etudes, ...recu.conclusions].map((reference) => [reference]);
    expect(relectures.auteur.mock.calls).toEqual(attendues);
    expect(relectures.destinataire.mock.calls).toEqual(attendues);
  });

  it("refuse une enveloppe historique ou un champ inattendu", () => {
    for (const candidat of [
      { ...contenu, format: "studio-vers-parcours/1" },
      { ...contenu, format: "studio.parcours-handoff/1" },
      { ...contenu, etat: "approuvee" },
      { ...contenu, etudes: [{ ...etudeSite, empreinte: "absente" }] },
      { ...contenu, etudes: [{ ...etudeSite, ref: { ...site, revision: 1 } }] },
    ]) {
      expect(lireContenuK5(candidat, portee, decision, droits)).toEqual({ ok: false, erreur: "contenu-invalide" });
    }
  });

  it("refuse les échanges entre projets et les portées inattendues avant toute relecture", () => {
    const relectures = { auteur: vi.fn(relire), destinataire: vi.fn(relire) };
    const autrePortee = { dossier, projetStudio: "autre" };
    expect(lireContenuK5(contenu, { dossier: "ailleurs", projetStudio: "ailleurs" }, decision, relectures)).toEqual({ ok: false, erreur: "portee-interdite" });
    expect(lireContenuK5({ ...contenu, ...autrePortee }, autrePortee, { ...decision, ...autrePortee }, relectures))
      .toEqual({ ok: false, erreur: "portee-interdite" });
    expect(relectures.auteur).not.toHaveBeenCalled();
    expect(relectures.destinataire).not.toHaveBeenCalled();
  });

  it("refuse une étude dupliquée et une conclusion dupliquée ou rattachée à une autre révision", () => {
    for (const candidat of [
      { ...contenu, etudes: [etudeSite, { ...etudeSite, empreinte: "f".repeat(64) }] },
      { ...contenu, conclusions: [...conclusions, conclusionSite] },
      { ...contenu, conclusions: [{ ...conclusionSite, source: { ...site, revision: "autre" } }] },
    ]) {
      expect(lireContenuK5(candidat, portee, decision, droits)).toEqual({ ok: false, erreur: "contenu-invalide" });
    }
  });

  it("refuse une décision absente, retirée, périmée, non validée ou d'une autre identité", () => {
    const candidats: (DecisionK5 | null)[] = [null, { ...decision, id: "autre" },
      { ...decision, etat: "retiree" }, { ...decision, etat: "perimee" }, { ...decision, etat: "non-validee" }];
    for (const approbation of candidats) {
      expect(lireContenuK5(contenu, portee, approbation, droits)).toEqual({ ok: false, erreur: "decision-non-valide" });
    }
  });

  it("compare la portée d'approbation et le texte intégral des conclusions à empreinte identique", () => {
    expect(lireContenuK5(contenu, portee, { ...decision, dossier: "autre" }, droits))
      .toEqual({ ok: false, erreur: "decision-divergente" });
    for (const candidat of [
      { ...contenu, conclusions: [{ ...conclusionSite, texte: "Synthèse modifiée" }, conclusionEconomie] },
      { ...contenu, conclusions: [] },
    ]) {
      expect(lireContenuK5(candidat, portee, decision, droits)).toEqual({ ok: false, erreur: "decision-divergente" });
    }
  });

  it("ne lit aucune décision recevable sans relecture autorisée et exige chaque référence", () => {
    expect(lireContenuK5(contenu, portee, decision, null)).toEqual({ ok: false, erreur: "portee-interdite" });
    for (const role of ["auteur", "destinataire"] as const) {
      const relectures = { ...droits, [role]: (r: ReferenceK5) => "ref" in r ? r : null };
      expect(lireContenuK5(contenu, portee, decision, relectures)).toEqual({ ok: false, erreur: "portee-interdite" });
    }
  });

  it("refuse la révision, le texte et l'empreinte voisins, même autorisés séparément", () => {
    const cas = [
      (r: ReferenceK5): ReferenceK5 => "ref" in r ? { ...r, ref: { ...r.ref, revision: "voisine" } } : r,
      (r: ReferenceK5): ReferenceK5 => "texte" in r ? { ...r, texte: "Relecture différente" } : r,
      (r: ReferenceK5): ReferenceK5 => ({ ...r, empreinte: "0".repeat(64) }),
    ];
    for (const relecture of cas) {
      for (const role of ["auteur", "destinataire"] as const) {
        expect(lireContenuK5(contenu, portee, decision, { ...droits, [role]: relecture }))
          .toEqual({ ok: false, erreur: "portee-interdite" });
      }
    }
  });
});
