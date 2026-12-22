import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import en from "../../lib/i18n/en.json";
import { blocageApprobation, corpsDecision, lireDecision, lireDecisions } from "./transmissions-studio05";

const dico = en as Record<string, string>;
const EMPREINTE = "a".repeat(64);
const ligne = { id: "4", etat: "non-validee", projet: "projet-recette-1", etude: "2", publication: "3", revision: 1, creeLe: "2026-12-21T09:30:00Z" };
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
  it("garde un rapport et un texte de conclusion absents comme absents", () => {
    const d = lireDecision(detail)!;
    expect(d.rapport).toBeNull();
    expect(d.conclusions).toEqual([{ id: "c1", texte: null, empreinte: EMPREINTE }]);
    expect(lireDecision({ ...detail, publicationFigee: rapport })!.rapport?.cadre.nom).toBe("Étude de recette");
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
