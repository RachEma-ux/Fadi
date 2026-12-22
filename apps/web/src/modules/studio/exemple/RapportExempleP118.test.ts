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
    // Bilan incomplet : « Poteaux de source » plié, résumé « Non évalué » une seule fois, aucune somme partielle.
    expect(html).toContain('<details data-studio-poteaux-source="true"><summary><span>Poteaux de source</span> <span data-studio-poteaux-resume="true">Non évalué</span></summary>');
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

  it("« Poteaux de source » plié par défaut, avec un résumé d’une ligne sous le titre", () => {
    const poteaux = (convertis: number, refuses: number) => ({ source: convertis + refuses, convertis, refuses, sectionsNonEvaluees: convertis, hauteursDeclarees: convertis, hauteursNonEvaluees: 0, materiauxNonEvalues: convertis });
    const html = render(3, niveau({ poteaux: poteaux(100, 0) }), { ...niveau({ poteaux: poteaux(20, 1) }), niveauId: "r1", nom: "R+1" });
    expect(html).toContain('<details data-studio-poteaux-source="true"><summary><span>Poteaux de source</span> <span data-studio-poteaux-resume="true">120 poteaux · 1 refusé</span></summary>');
    expect(html).not.toMatch(/data-studio-poteaux-source="true" open/);
    expect(html).toContain('data-studio-poteaux-convertis="true">120</dd>');
    expect(render(3, niveau({ poteaux: poteaux(1, 2) }))).toContain('data-studio-poteaux-resume="true">1 poteau · 2 refusés</span>');
  });

  const dalle = (id: string, vides: string[], nette: number) => ({ id, sommets: 4, vides, aireContour: 673, aireNette: nette, base: -0.25, epaisseurRepresentation: 0.25, epaisseurDeclaree: 0.1 });
  const bilan = (dalles: ReturnType<typeof dalle>[], refusees = 0) => ({
    source: dalles.length + refusees, converties: dalles.length, refusees, planSeul: 0,
    vides: dalles.reduce((n, d) => n + d.vides.length, 0), videsConvertis: dalles.reduce((n, d) => n + d.vides.length, 0),
    epaisseursStructurellesNonEvaluees: dalles.length, materiauxNonEvalues: dalles.length, dalles,
  });

  it("LOD-S2 : dalles de source pliées par défaut, résumé d’une ligne, détail par niveau plié", () => {
    const html = render(4,
      niveau({ dalles: bilan([dalle("EX118-ss-SLAB-0", [], 673)]) }),
      { ...niveau({ dalles: bilan([dalle("EX118-rdc-SLAB-0", ["V1", "V2", "V3", "V4"], 635.084)]) }), niveauId: "rdc2", nom: "RDC" },
    );
    expect(html).toContain('<details data-studio-dalles-source="true"><summary><span>Dalles de source</span> <span data-studio-dalles-resume="true">2 dalles · 4 vides · 0 refusée</span></summary>');
    // Résumé « N niveaux » : niveaux qui portent au moins une dalle, comptés par identifiant (deux niveaux de même nom ici).
    expect(html).toContain('<details data-studio-dalles-par-niveau="true"><summary><span>Dalles par niveau</span> <span data-studio-dalles-par-niveau-resume="true">2 niveaux</span></summary>');
    expect(html).not.toMatch(/data-studio-dalles-(source|par-niveau)="true" open/);
    expect(html).toContain('data-studio-dalles-converties="true">2</dd>');
    expect(html).toContain('data-studio-dalles-vides="true">4</dd>');
    expect(html).toContain("<dt>Épaisseur structurelle</dt><dd>Non évalué</dd>");
    expect(html).toContain("<dt>Matériau</dt><dd>Non évalué</dd>");
    expect(html).toContain("<dt>Quantités structurelles</dt><dd>Non évalué</dd>");
    expect(html).toContain('data-studio-dalles-representation="true">0,25 m</dd>');
    // L’écart avec la valeur thickness de l’exemple est montré, avec son motif.
    expect(html).toMatch(/data-studio-dalles-epaisseur-declaree="true"><dt>Épaisseur déclarée par l’exemple, non reprise<\/dt><dd>0,1 m<br\/><small>Elle diffère/);
    expect(html).toContain('<tr data-studio-dalle="EX118-rdc-SLAB-0">');
    expect(html).toMatch(/data-studio-dalle-aire-nette="true">635,084</);
  });

  it("LOD-S2 : refus de dalle et de vide identifiés ; rapport antérieur sans section des dalles", () => {
    const html = render(4, niveau({
      dalles: bilan([], 1),
      refus: [
        { famille: "paths · floor-slab · holes", id: "V9", raison: "vide hors du contour", code: "vides-incompatibles" },
        { famille: "paths · floor-slab", id: "S1", raison: "vide V9 : vide hors du contour", code: "vides-incompatibles" },
      ],
    }));
    expect(html).toContain("0 dalle · 0 vide · 1 refusée");
    expect(html).toContain('<ul aria-label="Dalles refusées"><li><span>Vide hors du contour ou qui en recouvre un autre</span> <code translate="no">V9</code></li><li><span>Vide hors du contour ou qui en recouvre un autre</span> <code translate="no">S1</code></li></ul>');
    expect(html).not.toContain("Éléments refusés");
    expect(render(3, niveau())).not.toContain("data-studio-dalles-source");
  });

  it("« Façades du projet retenu » : source, statut, croisements signalés et éléments non représentés, plié par défaut", () => {
    const facade = {
      source: "P118-retenu-peau-flottante.json (proposition 2 « Peau flottante », retenue par le maître d’ouvrage le 21.12.2026)",
      statut: "estimé, non vérifié",
      roles: [{ baieId: "rdc-doors-9", repere: null, motif: "porte de service" }],
      croisements: [{ baieId: "rdc-windows-3", repere: "F-03", murHoteId: "W1", par: { famille: "walls" as const, id: "W7" }, distanceCentre: -0.4 }],
      conflitsRampe: [{ baieId: "rdc-doors-11", repere: "P02", murHoteId: "W1", rampeId: "RAMPE", distanceBord: 0.354 }],
      prochesFosse: [{ baieId: "rdc-doors-12", repere: "P02", murHoteId: "W1", rampeId: "RAMPE", distanceBord: 0.539 }],
      nonRepresentes: ["seconde peau métallique des trois plateaux (R+1 à R+3)", "socle"],
    };
    const html = render(6, niveau({ facade }), { ...niveau({ facade: { ...facade, roles: [], conflitsRampe: [], prochesFosse: [], croisements: [{ ...facade.croisements[0]!, baieId: "r1-windows-1", repere: null, par: { famille: "columns" as const, id: "C-2" }, distanceCentre: 0.25 }] } }), niveauId: "r1", nom: "R+1" });
    expect(html).toContain('<details data-studio-facade-source="true"><summary><span>Façades du projet retenu</span> <span data-studio-facade-resume="true">2 croisements signalés · 1 porte sur la rampe · 2 éléments non représentés</span></summary>');
    expect(html).not.toMatch(/data-studio-facade-source="true" open/);
    expect(html).toContain('data-studio-facade-statut="true">estimé, non vérifié</dd>');
    expect(html).toContain('data-studio-facade-origine="true">P118-retenu-peau-flottante.json');
    expect(html).toContain('data-studio-facade-motifs="true">1</dd>');
    expect(html).toContain('<code translate="no">F-03</code> croisée par le mur <code translate="no">W7</code> · -0,4 m du centre de la baie');
    expect(html).toContain('<code translate="no">r1-windows-1</code> croisée par le poteau <code translate="no">C-2</code>');
    expect(html).toContain("<li>seconde peau métallique des trois plateaux (R+1 à R+3)</li>");
    expect(html).toContain('<code translate="no">P02</code> <code translate="no">rdc-doors-11</code> · à 0,354 m du bord de la trémie de la rampe <code translate="no">RAMPE</code>');
    // Sans porte en conflit : le résumé ne le mentionne pas, la liste le dit.
    const sans = render(6, niveau({ facade: { ...facade, conflitsRampe: [] } }));
    expect(sans).toContain('data-studio-facade-resume="true">1 croisement signalé · 2 éléments non représentés</span>');
    expect(sans).toContain("Aucune porte sur la trémie de la rampe.");
    // Information distincte du conflit : la porte près de la fosse, sans ouvrir dessus.
    expect(sans).toContain('<code translate="no">rdc-doors-12</code> · à 0,539 m du bord de la fosse, protection à prévoir (estimé)');
    expect(render(6, niveau({ facade: { ...facade, conflitsRampe: [], prochesFosse: [] } }))).not.toContain("data-studio-facade-proches-fosse");
    // Sans rapport de façade (conversion antérieure), aucun volet.
    expect(render(5, niveau())).not.toContain("data-studio-facade-source");
  });
});
