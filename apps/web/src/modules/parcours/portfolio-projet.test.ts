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

describe("GDE-L12c · diagrammes GeoData cités par une publication Studio 05", () => {
  const publication: ElementPortfolio = {
    ref: { famille: "k5", decision: "s05-7", sha256: "b".repeat(64) },
    titre: "Étude de recette", revision: "3", chemin: null, conclusions: [],
    diagrammes: [{ id: "d-1", zoneId: "z-1", revision: 3, zoneRevision: 2 }, { id: "d-2", zoneId: "z-1", revision: 1, zoneRevision: 2 }],
  };
  const lecture = (elements: ElementPortfolio[]) => rendu({ version, elements, familles: { k4: qualifiee, k5: qualifiee } });

  it("les range dans une section pliée par défaut, avec leur nombre en résumé, sans image", () => {
    const html = lecture([publication]);
    expect(html).toMatch(/<details class="portfolio-diagrammes" data-portfolio-diagrammes="2"><summary>/);
    expect(html).not.toMatch(/<details class="portfolio-diagrammes"[^>]* open/);
    expect(html).toContain("Diagrammes GeoData cités</strong><span>2 diagrammes</span>");
    expect(html).toContain("<li><strong>Diagramme 1 :</strong> <span>Diagramme GeoData publié, révision 3, zone révision 2</span>");
    expect(html).toContain("<li><strong>Diagramme 2 :</strong> <span>Diagramme GeoData publié, révision 1, zone révision 2</span>");
    expect(html).toContain(M.diagrammesLecture);
    expect(html).not.toMatch(/<img|<canvas|portfolio-lien-source/);
  });

  it("dit « réservé à l'auteur » à tout autre lecteur, sans titre, identifiant ni lien ; montre la zone d'étude par nom et surface", () => {
    const html = lecture([{ ...publication, diagrammes: [{ reserve: "auteur" }], zoneEtude: { nom: "Zone nord", surfaceM2: 1235 } }]);
    expect(html).toContain(`<li data-portfolio-diagramme-reserve="true"><span>${M.diagrammeReserve}</span></li>`);
    expect(html).not.toMatch(/portfolio-lien-diagramme|d-1|z-1/);
    // Nom saisi jamais traduit ; libellé et surface (écrite à la française) passent par le traducteur.
    expect(html).toMatch(/data-portfolio-zone-etude="true">.*<span>Zone d’étude :<\/span> <span translate="no">Zone nord<\/span>, <span>1\u202f235\u00a0m²<\/span>/);
    expect(lecture([{ ...publication, zoneEtude: { nom: "Zone nord", surfaceM2: null } }]))
      .toMatch(/<span translate="no">Zone nord<\/span>, <span>surface non évaluée<\/span>/);
    expect(lecture([publication])).not.toContain("portfolio-zone-etude");
    const masquee = lecture([{ ...publication, zoneNonMontree: true }]);
    expect(masquee).toMatch(/data-portfolio-zone-non-montree="true">.*<span>Zone d’étude non montrée<\/span>/);
    expect(masquee).not.toContain("data-portfolio-zone-etude");
  });

  it("n'ajoute rien à une publication sans diagramme cité", () => {
    const { diagrammes: _d, ...sans } = publication;
    expect(lecture([sans])).not.toContain("portfolio-diagrammes");
  });

  it("X-277 : deux diagrammes de même révision se distinguent par leur rang dans le récit ; un seul n'en porte pas", () => {
    const memes = [{ id: "d-1", zoneId: "z-1", revision: 1, zoneRevision: 1 }, { id: "d-2", zoneId: "z-1", revision: 1, zoneRevision: 1 }];
    const html = lecture([{ ...publication, diagrammes: memes }]);
    expect([...html.matchAll(/<li><strong>([^<]+)<\/strong>/g)].map((m) => m[1])).toEqual(["Diagramme 1 :", "Diagramme 2 :"]);
    expect(html).toContain(M.diagrammesOrdre);
    const seul = lecture([{ ...publication, diagrammes: memes.slice(0, 1) }]);
    expect(seul).not.toContain("<strong>Diagramme 1 :</strong>");
    expect(seul).not.toContain(M.diagrammesOrdre);
  });

  it("accorde le singulier", () => {
    expect(lecture([{ ...publication, diagrammes: [{ id: "d-1", zoneId: "z-1", revision: 3, zoneRevision: 2 }] }])).toContain("<span>1 diagramme</span>");
  });

  it("GDE-L12d · chaque ligne ouvre le diagramme dans GeoData par son adresse directe, retour au Portfolio", () => {
    const html = lecture([publication]);
    const liens = [...html.matchAll(/<a [^>]*>/g)].map((m) => m[0]).filter((a) => a.includes('class="portfolio-lien-diagramme"'))
      .map((a) => /href="([^"]+)"/.exec(a)![1]!.replace(/&amp;/g, "&"));
    expect(liens).toEqual(["/geodata#z=z-1&d=d-1%7E3%7E2&retour=portfolio", "/geodata#z=z-1&d=d-2%7E1%7E2&retour=portfolio"]);
    expect(html).toContain(`<span>${M.ouvrirDiagramme}</span>`);
    // Aucune position dans l'adresse : ni caméra, ni centre, ni zoom.
    for (const l of liens) expect(l).not.toMatch(/[#&](c|i|carte|v)=/);
  });

  it("E66 · un lecteur autre que l'auteur lit « réservé à l'auteur », sans lien vers GeoData", () => {
    const html = lecture([{ ...publication, diagrammes: [{ reserve: "auteur" }] }]);
    expect(html).toContain("data-portfolio-diagramme-reserve");
    expect(html).not.toContain("portfolio-lien-diagramme");
  });

  it("GDE-L12d · une citation sans identifiant (relue d'avant L12d) reste une ligne sans lien", () => {
    const ancienne = { revision: 3, zoneRevision: 2 } as unknown as NonNullable<ElementPortfolio["diagrammes"]>[number];
    expect(lecture([{ ...publication, diagrammes: [ancienne] }])).not.toContain("portfolio-lien-diagramme");
  });
});
