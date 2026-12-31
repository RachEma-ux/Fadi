import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { lireConfigurationStudio05 } from "./studio05-configuration.js";
import {
  avecLimiteEmprise, etatLimiteEtude, LimiteEmpriseSchema, limiteDuProjet, memeLimiteEmprise, SaisieLimiteEmpriseSchema,
  type DecisionLimite, type LimiteEmprise,
} from "./studio05-limite-emprise.js";
import { composerRapportSite, contenuCanoniqueSite, publierRapportSite } from "./studio05-publication.js";

const A = "a".repeat(64), B = "b".repeat(64);
const limite: LimiteEmprise = {
  format: "studio05.limite-emprise/1", valeurM2: 450, document: { nom: "Règlement fictif.pdf", empreinte: A }, reference: "Article 7", dateDocument: "2026-03-01",
};
const autre: LimiteEmprise = { ...limite, valeurM2: 500 };
const decision = (etat: DecisionLimite["etat"], documentLu: string | null = etat === "non-validee" ? null : A, l = limite): DecisionLimite => ({ etat, limite: l, documentLu });
const configuration: { cadre: object; limiteEmprise?: LimiteEmprise } & Record<string, unknown> = {
  schema: "studio05-brouillon/1" as const,
  cadre: { nom: "Étude de recette", territoire: "", question: "", scenario: "B", phase: "Faisabilité" },
  revision: 3, references: [], poids: [10, 20, 30, 40], contraintes: true, mode: "Environnemental", vue: "Perspective",
  couleurs: { Bâti: "#000000", Végétation: "#111111", Eau: "#222222", Voirie: "#333333" }, recit: [],
};

describe("limite d'emprise au sol", () => {
  it("exige une surface, un document et sa page ; la date reste facultative", () => {
    const saisie = { valeurM2: 450, fichier: "f-1", reference: " Article 7 ", dateDocument: null };
    expect(SaisieLimiteEmpriseSchema.parse(saisie).reference).toBe("Article 7");
    for (const faux of [{ valeurM2: 0 }, { valeurM2: -1 }, { valeurM2: Number.NaN }, { fichier: "" }, { reference: "  " }, { reference: "\u200b" }, { reference: "a\u202eb" },
      { dateDocument: "2026-02-30" }, { source: "ajout" }]) {
      expect(SaisieLimiteEmpriseSchema.safeParse({ ...saisie, ...faux }).success, JSON.stringify(faux)).toBe(false);
    }
    expect(LimiteEmpriseSchema.safeParse({ ...limite, document: { nom: "x", empreinte: "court" } }).success).toBe(false);
  });

  it("entre dans l'étude et sa publication sans changer celles qui n'en portent pas", () => {
    expect(avecLimiteEmprise(configuration, null)).toEqual(configuration);
    expect(avecLimiteEmprise({ ...configuration, limiteEmprise: limite }, null)).toEqual(configuration);
    expect(() => lireConfigurationStudio05({ ...configuration, limiteEmprise: { ...limite, valeurM2: "450" } })).toThrow();
    const rapport = (c: object) => {
      const r = composerRapportSite({ etude: "7", etudeRevision: 2, projet: "p-1", configuration: c, sources: [] }, { conclusion: null, limites: [] });
      if (!r.ok) throw new Error(r.refus);
      return r.rapport;
    };
    expect(contenuCanoniqueSite(rapport(configuration))).not.toContain("limiteEmprise");
    const portee = rapport(avecLimiteEmprise(configuration, limite));
    expect(portee.limiteEmprise).toEqual(limite);
    const sha = (s: string) => createHash("sha256").update(s).digest("hex");
    expect(publierRapportSite(portee, sha(contenuCanoniqueSite(portee)), sha).ok).toBe(true);
    const altere = { ...portee, limiteEmprise: { ...limite, valeurM2: -1 } };
    expect(publierRapportSite(altere, sha(contenuCanoniqueSite(altere)), sha)).toEqual({ ok: false, refus: "rapport-invalide" });
  });

  it("reconnaît le document par son contenu, pas par son nom", () => {
    expect(memeLimiteEmprise(limite, { ...limite, document: { nom: "Copie.pdf", empreinte: A } })).toBe(true);
    expect(memeLimiteEmprise(limite, { ...limite, document: { nom: limite.document.nom, empreinte: B } })).toBe(false);
  });

  it.each<[string, LimiteEmprise | null, DecisionLimite[], boolean, object]>([
    ["sans limite", null, [decision("approuvee")], true, { etat: "vide" }],
    ["jamais proposée", limite, [], true, { etat: "declaree", motif: null }],
    ["jamais proposée, document retiré", limite, [], false, { etat: "declaree", motif: "document" }],
    ["proposée", limite, [decision("non-validee")], true, { etat: "declaree", motif: null }],
    ["approuvée sans lecture du document", limite, [decision("approuvee", null)], true, { etat: "declaree", motif: null }],
    ["approuvée avec lecture", limite, [decision("approuvee")], true, { etat: "attestee" }],
    ["document retiré ensuite", limite, [decision("approuvee")], false, { etat: "tombee", motif: "document" }],
    ["limite changée ensuite", autre, [decision("approuvee")], true, { etat: "tombee", motif: "limite" }],
    ["approbation retirée", limite, [decision("retiree")], true, { etat: "tombee", motif: "approbation" }],
    ["retirée puis approuvée de nouveau", limite, [decision("retiree"), decision("approuvee")], true, { etat: "attestee" }],
    ["demande refusée", limite, [decision("retiree", null)], true, { etat: "declaree", motif: null }],
  ])("état dans l'étude : %s", (_nom, l, decisions, present, attendu) => {
    expect(etatLimiteEtude(l, decisions, present)).toEqual(attendu);
  });

  const projet = (etat: DecisionLimite["etat"], plus: Partial<DecisionLimite & { actuelle: LimiteEmprise | null }> = {}) =>
    ({ ...decision(etat), actuelle: limite, ...plus });
  it.each<[string, ReturnType<typeof projet>[], boolean, string]>([
    ["aucune demande", [], false, "aucune"],
    ["demande en attente", [projet("non-validee")], false, "declaree"],
    ["approuvée sans lecture du document", [projet("approuvee", { documentLu: null })], false, "declaree"],
    ["demande refusée", [projet("retiree", { documentLu: null })], false, "aucune"],
    ["attestée", [projet("approuvee")], true, "attestee"],
    ["limite de l'étude changée", [projet("approuvee", { actuelle: autre })], true, "modifiee"],
    ["limite de l'étude retirée", [projet("approuvee", { actuelle: null })], true, "modifiee"],
    ["document retiré", [projet("approuvee")], false, "modifiee"],
    ["document cité autre que le document lu", [projet("approuvee", { documentLu: B })], true, "declaree"],
    ["approbation retirée", [projet("retiree")], true, "retiree"],
    ["approbation retirée, puis nouvelle demande", [projet("retiree"), projet("non-validee")], true, "declaree"],
    ["étude archivée", [projet("approuvee", { archivee: true })], true, "archivee"],
    ["une nouvelle demande en attente n'efface pas l'attestée", [projet("approuvee"), projet("non-validee", { limite: autre })], true, "attestee"],
  ])("état dans le projet : %s", (_nom, decisions, present, attendu) => {
    expect(limiteDuProjet(decisions, () => present).etat).toBe(attendu);
  });

  it("retient la dernière limite attestée, et ne reprend jamais d'elle-même celle qu'elle a remplacée", () => {
    const premiere = projet("approuvee"), seconde = projet("approuvee", { limite: autre, actuelle: autre });
    const present = () => true;
    expect(limiteDuProjet([premiere, seconde, projet("approuvee", { documentLu: null })], present)).toEqual({ etat: "attestee", retenue: seconde, precedente: null });
    // Dernière approbation retirée ou étude archivée : rien n'est retenu, la précédente est seulement nommée.
    const retiree = { ...seconde, etat: "retiree" as const }, archivee = { ...seconde, archivee: true };
    expect(limiteDuProjet([premiere, retiree], present)).toEqual({ etat: "retiree", retenue: null, precedente: premiere });
    expect(limiteDuProjet([premiere, archivee], present)).toEqual({ etat: "archivee", retenue: null, precedente: premiere });
    expect(limiteDuProjet([premiere, retiree, projet("non-validee")], present).precedente).toBe(premiere);
    expect(limiteDuProjet([{ ...premiere, etat: "retiree" as const }, retiree], present).precedente).toBeNull();
    // Approuvée de nouveau, elle redevient la dernière.
    expect(limiteDuProjet([retiree, premiere], present)).toEqual({ etat: "attestee", retenue: premiere, precedente: null });
  });
});
