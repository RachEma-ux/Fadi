import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import en from "../../lib/i18n/en.json";
import { blocageApprobation, corpsDecision, etatAffiche, lireDecision, lireDecisions } from "./transmissions-studio05";

const dico = en as Record<string, string>;
const EMPREINTE = "a".repeat(64);
const ligne = { id: "4", etat: "non-validee", projet: "projet-recette-1", etude: "2", publication: "3", revision: 1, creeLe: "2026-12-21T09:30:00Z", projetNom: "Projet de recette", projetEtat: "present", dejaApprouvee: null };
const rapport = {
  etudeRevision: 1, projet: "projet-recette-1", empreinte: EMPREINTE,
  rapport: {
    cadre: { nom: "Étude de recette", question: "", territoire: "", phase: "", scenario: "" }, sources: [], recit: [],
    limites: { obligatoires: [], declarees: [] }, conclusion: null,
  },
};
const detail = {
  ...ligne, empreinte: EMPREINTE, decideLe: null, motif: null, etudeArchivee: false, propre: false,
  conclusions: [{ id: "c1", source: {}, empreinte: EMPREINTE }], publicationFigee: null, referencesCourantes: "lisibles",
};

describe("Administration des transmissions Studio 05", () => {
  it("lit la liste et son curseur, écarte une ligne mal formée", () => {
    expect(lireDecisions({ decisions: [ligne, { ...ligne, etat: "autre" }, { ...ligne, id: "0" }], suite: "4" }))
      .toEqual({ decisions: [ligne], suite: "4" });
    expect(lireDecisions({ decisions: [], suite: null })).toEqual({ decisions: [], suite: null });
    expect(lireDecisions({})).toBeNull();
  });
  it("distingue un refus d'un retrait seulement si l'historique le dit", () => {
    const de = (x: object) => etatAffiche(lireDecision({ ...detail, ...x })!);
    expect(de({})).toBe("non-validee");
    expect(de({ etat: "retiree", dejaApprouvee: true })).toBe("retiree");
    expect(de({ etat: "retiree", dejaApprouvee: false })).toBe("refusee");
    expect(de({ etat: "retiree" })).toBe("refusee-ou-retiree");
    expect(de({ etat: "retiree", dejaApprouvee: undefined })).toBe("refusee-ou-retiree");
  });
  it("lit la limite d'emprise et son document, ou dit qu'ils ne se lisent pas", () => {
    const de = (limite: unknown) => lireDecision({ ...detail, limite })!.limite;
    const lue = { valeurM2: 450, documentNom: "Règlement fictif.pdf", reference: "Article 7", dateDocument: null, fichier: { id: "f-1", etape: 1 } };
    expect(de(undefined)).toBeNull();
    expect(de({ etat: "document-present", attestee: false, detail: lue })).toEqual({ etat: "document-present", attestee: false, reprenable: false, ...lue });
    expect(de({ etat: "document-present", attestee: true, reprenable: true, detail: lue })).toMatchObject({ reprenable: true });
    expect(de({ etat: "document-present", attestee: false, detail: { ...lue, fichier: null } })).toMatchObject({ etat: "document-change", fichier: null });
    expect(de({ etat: "masquee", attestee: true, detail: null })).toEqual({ etat: "masquee", attestee: true });
    expect(de({ etat: "document-present", attestee: false, detail: { ...lue, valeurM2: null } })).toEqual({ etat: "masquee", attestee: false });
    expect(de("illisible")).toEqual({ etat: "masquee", attestee: false });
  });
  it("dit pourquoi le nom du projet manque, sans montrer l'identifiant", () => {
    const de = (x: object) => { const d = lireDecision({ ...detail, ...x })!; return [d.projetNom, d.projetEtat]; };
    expect(de({})).toEqual(["Projet de recette", "present"]);
    expect(de({ projetNom: null, projetEtat: "supprime" })).toEqual([null, "supprime"]);
    expect(de({ projetNom: "Essai 12.34567, 23.45678", projetEtat: "nom-masque" })).toEqual([null, "nom-masque"]);
    expect(de({ projetNom: undefined, projetEtat: undefined })).toEqual([null, "inconnu"]);
  });
  it("garde un rapport et un texte de conclusion absents comme absents", () => {
    const d = lireDecision(detail)!;
    expect(d.rapport).toBeNull();
    expect(d.conclusions).toEqual([{ id: "c1", texte: null, empreinte: EMPREINTE }]);
    expect(lireDecision({ ...detail, publicationFigee: rapport })!.rapport?.cadre.nom).toBe("Étude de recette");
    // Sans le rapport, le serveur ne donne que la référence de la conclusion : la demande reste lisible.
    expect(lireDecision({ ...detail, conclusions: [{ id: "c1", source: {} }] })!.conclusions).toEqual([{ id: "c1", texte: null, empreinte: null }]);
    expect(lireDecision({ ...detail, conclusions: [{}] })).toBeNull();
    expect(lireDecision({ ...detail, referencesCourantes: undefined })!.references).toBe("inconnu");
  });
  it("ferme l'approbation pour les raisons que le serveur annonce, dans l'ordre où il les juge", () => {
    const de = (x: object) => blocageApprobation(lireDecision({ ...detail, ...x })!);
    expect(de({})).toBeNull();
    expect(de({ propre: true, etudeArchivee: true })).toBe("four_eyes");
    expect(de({ etudeArchivee: true, referencesCourantes: "source_reference_unavailable" })).toBe("study_archived");
    expect(de({ referencesCourantes: "source_reference_unavailable" })).toBe("source_reference_unavailable");
    expect(de({ referencesCourantes: "recit_reference_unavailable" })).toBe("recit_reference_unavailable");
  });
  it("exige un motif pour refuser ou retirer, jamais pour approuver", () => {
    expect(corpsDecision("retiree", "  \n ")).toBeNull();
    expect(corpsDecision("retiree", " Source à revoir ")).toEqual({ etat: "retiree", motif: "Source à revoir" });
    expect(corpsDecision("approuvee", "")).toEqual({ etat: "approuvee", motif: null });
    expect(corpsDecision("approuvee", " Conforme ")).toEqual({ etat: "approuvee", motif: "Conforme" });
  });
  it("traduit chaque texte de la page et connaît chaque refus de la route", () => {
    const page = readFileSync(new URL("./AdminTransmissionsStudio05Page.tsx", import.meta.url), "utf8");
    const textes = page.slice(page.indexOf("const M = {"), page.indexOf("/** Textes qui portent un numéro"));
    const chaines = [...textes.matchAll(/"([^"\n]*)"/g)].map((m) => m[1]!).filter((x) => !/^[a-z_-]+$/.test(x));
    expect(chaines.length).toBeGreaterThan(50);
    expect(chaines.filter((x) => !dico[x])).toEqual([]);
    const route = readFileSync(new URL("../../../../api/src/routes/analyse-sites-publications.ts", import.meta.url), "utf8");
    const messages = route.slice(route.indexOf("const MESSAGES_DECISION = {"), route.indexOf("} as const;", route.indexOf("const MESSAGES_DECISION = {")));
    const codes = [...messages.matchAll(/^ {2}(\w+):/gm)].map((m) => m[1]!);
    expect(codes.length).toBe(5);
    for (const code of codes) expect(textes).toContain(`${code}: "`);
  });
});
