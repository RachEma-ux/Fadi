import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { StudioExempleRapport } from "../../../lib/api";
import { RapportExempleP118 } from "./RapportExempleP118";

type Niveau = StudioExempleRapport["niveaux"][number];
const niveau = (rapport: Partial<Niveau["rapport"]> = {}): Niveau => ({
  niveauId: "rdc", nom: "RDC", variantId: null, rapport: { absents: [], refus: [], ...rapport },
});
const render = (version: number, ...niveaux: Niveau[]) => renderToStaticMarkup(
  createElement(RapportExempleP118, { rapport: { version, empreinte: "temoin", niveaux } }),
);

describe("Rapport de conversion de l’exemple Studio P.118", () => {
  it("conserve le volet et les valeurs du rapport historique", () => {
    const html = render(2, niveau({ absents: [{ famille: "columns", nombre: 20, raison: "Absents" }] }));
    expect(html).toContain("<details data-studio-exemple-rapport=\"true\">");
    expect(html).toContain("Rapport de conversion : éléments déclarés absents (20)");
    expect(html).toContain('<li translate="no"><code translate="no">columns</code>');
    expect(html).not.toContain("data-studio-poteaux-source");
  });

  it("n’affiche aucun total non attesté et identifie seulement les refus de source documentés", () => {
    const html = render(3, niveau({ refus: [
      { famille: "columns", id: "columns[0]", raison: "Entrée non objet", code: "entree-invalide" },
      { famille: "columns", id: "natif-1", sourceId: "natif-1", raison: "Coordonnées invalides", code: "implantation-invalide" },
    ] }));
    expect(html).toContain("<summary>Rapport de conversion</summary>");
    for (const champ of ["convertis", "sections", "hauteurs", "refuses"]) {
      expect(html).toContain(`data-studio-poteaux-${champ}="true">Non évalué</dd>`);
    }
    expect(html).toContain("Entrée invalide");
    expect(html).toContain("Implantation invalide");
    expect(html).toContain('<code translate="no">natif-1</code>');
    expect(html).not.toContain("columns[0]");
  });

  it("montre le repère d'un identifiant renseigné mais invalide, distinct d'une entrée sans identifiant", () => {
    const html = render(3, niveau({ refus: [
      { famille: "columns", id: "columns[0]", raison: "absent", code: "identifiant-invalide" },
      { famille: "columns", id: "C\\u0000-01", repere: "C\\u0000-01", raison: "invalide", code: "identifiant-invalide" },
    ] }));
    expect(html).toContain('<li><span>Identifiant invalide</span></li>');
    expect(html).toContain('<li><span>Identifiant invalide</span> <code translate="no">C\\u0000-01</code></li>');
  });
});
