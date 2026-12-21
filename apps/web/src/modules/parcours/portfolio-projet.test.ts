import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import type { ElementPortfolio, LectureVersionPortfolio } from "@parcours/domain-model";
import { ContenuVersionPortfolio, motifApresRelecture, motifRefusPortfolio } from "./PortfolioProjet";
import { MESSAGES_PORTFOLIO as M } from "./messages";

const modele: ElementPortfolio = {
  ref: { famille: "k4", decision: "modele-recette", sha256: "a".repeat(64) },
  titre: "Modèle synthétique",
  revision: 17,
  chemin: "/projets/recette?module=documents",
};
const version = { version: 1, parent: null, creeLe: "2026-12-01T00:00:00.000Z" };
const qualifiee = { qualifiee: true, sourceIndisponible: false };

function rendu(lecture: LectureVersionPortfolio) {
  return renderToStaticMarkup(createElement(MemoryRouter, null, createElement(ContenuVersionPortfolio, { lecture })));
}

describe("Portfolio du projet — familles historiques", () => {
  it("distingue une autorité absente d’une famille vide et ne présume pas d’un refus de droits", () => {
    const html = rendu({
      version,
      elements: [modele],
      familles: { k4: { qualifiee: false, sourceIndisponible: true }, k5: qualifiee },
    });
    expect(html).toContain('data-portfolio-version-lue="1"');
    expect(html).toContain(M.nonEvalue);
    expect(html).toContain(M.motifK4);
    expect(html).toContain(M.sourceIndisponible);
    expect(html).toContain(M.motifHistorique);
    expect(html).toContain(M.vide);
    expect(html).not.toContain(M.motifExpurge);
    expect(html).not.toContain(modele.titre);
    expect(html).not.toContain(modele.chemin!);
  });

  it("présente la référence autorisée d’une famille partiellement expurgée, sans l’annoncer vide", () => {
    const html = rendu({
      version,
      elements: [modele],
      familles: { k4: { qualifiee: true, sourceIndisponible: true }, k5: { qualifiee: false, sourceIndisponible: false } },
    });
    expect(html).toContain(M.sourceIndisponible);
    expect(html).toContain(M.motifExpurge);
    expect(html).not.toContain(M.vide);
    expect(html).toContain(modele.titre);
    expect(html).toContain(`href="${modele.chemin}"`);
    expect(html).toContain(M.voirSource);
  });
});

describe("Portfolio du projet — motif d’un refus source_indisponible (relecture L08c, P2-2)", () => {
  const nonQualifiee = { qualifiee: false, sourceIndisponible: false };
  it("dit « famille » quand une famille refusée n’a plus d’autorité, « source » sinon", () => {
    expect(motifRefusPortfolio(["k5"], { k4: nonQualifiee, k5: qualifiee })).toBe("source");
    expect(motifRefusPortfolio(["k5"], { k4: qualifiee, k5: nonQualifiee })).toBe("famille");
    expect(motifRefusPortfolio(["k4", "k5"], { k4: nonQualifiee, k5: qualifiee })).toBe("famille");
    expect(motifRefusPortfolio([], { k4: nonQualifiee, k5: qualifiee })).toBe("source");
    expect(M.refusFamille).not.toBe(M.refusSource);
  });

  it("attend la relecture, puis fige le motif ; relecture en échec : texte de repli (relecture P3)", () => {
    const familles = { k4: qualifiee, k5: nonQualifiee };
    expect(motifApresRelecture(["k5"], { etat: "attente" })).toBeNull();
    expect(motifApresRelecture(["k5"], { etat: "charge", donnees: { familles } })).toBe("famille");
    expect(motifApresRelecture(["k4"], { etat: "charge", donnees: { familles } })).toBe("source");
    expect(motifApresRelecture(["k5"], { etat: "erreur" })).toBe("relecture");
    expect(motifApresRelecture(["k5"], { etat: "refus" })).toBe("relecture");
    expect(new Set([M.refusFamille, M.refusSource, M.refusSourceNonRelu]).size).toBe(3);
  });
});
