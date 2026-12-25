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

  it("espaces déclarés : pliés par défaut, résumé d’une ligne, aire déclarée et tracés nommés, absent dit « Aucun »", () => {
    const local = (code: string, aireDeclaree: number | null, traces: string[]) => ({ id: `rdc-espace-${code}`, code, nom: `Local ${code} · 1,94 m`, aireDeclaree, traces, aireTraces: traces.length ? 140 : null });
    const html = render(7, niveau({ locaux: { source: 3, repris: 2, refuses: 1, airesDeclarees: 1, sansTrace: 1, airesEnEcart: 1, locaux: [local("R01", 160.649, ["t1", "t2"]), local("R05", null, [])] } }));
    expect(html).toContain('<details data-studio-locaux-source="true"><summary><span>Espaces déclarés</span> <span data-studio-locaux-resume="true">2 espaces · 1 sans tracé · 1 refusé</span> <span data-studio-locaux-ecarts="true">1 aire en écart avec le plan</span></summary>');
    expect(html).toContain("Local R01 · 1,94\u00a0m</td>");
    expect(html).toContain('data-studio-local-aire="true">160,649</td><td data-studio-local-traces="true">2</td>');
    expect(html).toContain('data-studio-local-aire="true">Non évalué</td><td data-studio-local-traces="true">Aucun</td>');
    expect(render(6, niveau())).not.toContain("data-studio-locaux-source");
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

  it("« Façades du projet retenu » en sections pliées : source, statut, croisements par étage, rampe, fosse et non représentés", () => {
    const facade = {
      source: { proposition: "P.118 — Veil / Peau flottante", revision: 1 },
      statut: "estimé, non vérifié ; choix laissé au maître d’ouvrage",
      roles: [{ baieId: "EX-rdc-doors-9", repere: null, motif: "porte de service" }],
      croisements: [{ baieId: "EX-rdc-windows-3", repere: "F02", murHoteId: "W1", par: { famille: "walls" as const, id: "EX-rdc-W-7", nom: "Formation", type: "cloison" }, distanceCentre: -1.209 }],
      rampe: { etat: "controle" as const, rampeId: "RAMPE", niveauDepart: 0 },
      conflitsRampe: [{ baieId: "EX-rdc-doors-11", repere: "P02", murHoteId: "W1", rampeId: "RAMPE", distanceBord: 0.354 }],
      prochesFosse: [{ baieId: "EX-rdc-doors-12", repere: "P02", murHoteId: "W1", rampeId: "RAMPE", distanceBord: 0.539 }],
      nonRepresentes: [
        { rubrique: "element" as const, type: "parement", champs: [
          { cle: "facades", valeur: ["N", "E", "S", "O"] }, { cle: "de_z", valeur: 6.4 }, { cle: "a_z", valeur: 16.6 }, { cle: "couleur", valeur: "#C3C7CA" },
          { cle: "finition", valeur: "metal" }, { cle: "texture", valeur: "joints_horizontaux" },
        ], nonLus: 0 },
        { rubrique: "socle" as const, type: "socle", champs: [{ cle: "texte", valeur: "Boîte de verre de 6,40 m." }], nonLus: 0 },
      ],
    };
    const r1 = { ...facade, roles: [], rampe: { etat: "autre-niveau" as const, rampeId: "RAMPE", niveauDepart: 0 }, conflitsRampe: null, prochesFosse: null, croisements: [
      { ...facade.croisements[0]!, baieId: "EX-r1-windows-1", repere: null, par: { famille: "columns" as const, id: "C-2", nom: null, type: null }, distanceCentre: 0.25 },
      { ...facade.croisements[0]!, baieId: "EX-r1-windows-2", par: { famille: "walls" as const, id: "EX-r1-G", nom: "Garde-corps · rive", type: "mur" }, distanceCentre: 0.5 },
    ] };
    const html = render(6, niveau({ facade }), { ...niveau({ facade: r1 }), niveauId: "r1", nom: "R+1" });
    // Section pliée du Studio (sans le triangle du navigateur), pliée par défaut, résumé sur sa propre ligne.
    expect(html).toContain('<div data-studio-facade-source="true"><details class="as-section-pliee"><summary>');
    expect(html).toContain('<span class="as-section-titre">Façades du projet retenu</span><span class="as-section-ligne">3 croisements · 1 porte sur la rampe · 2 non représentés</span>');
    // Aucune ligne ne répète le résumé sous le titre : le volet ouvre sur la source, les baies croisées sur le premier étage.
    expect(html).toContain('<div class="as-section-corps"><dl><div><dt>Source</dt>');
    expect(html).toContain('<span class="as-section-ligne">Non corrigées, sur 2 étages</span></summary><div class="as-section-corps"><section><h5 translate="no">RDC</h5>');
    expect(html).not.toContain("croisements signalés");
    // Résumés pliés courts (tiennent à 390 px) ; l'explication complète est la première ligne de la section ouverte.
    for (const [court, complet] of [
      ["Bande de 1 m devant la porte", "Trémie dans la bande de 1 m devant la porte, au niveau de départ de la rampe"],
      ["Protection à prévoir (estimé)", "Information, distincte des conflits : protection à prévoir (estimé)"],
      ["Déclarés, jamais dessinés", "Éléments de façade du projet retenu déclarés dans les données, jamais dessinés ni approchés."],
    ]) expect(html).toContain(`<span class="as-section-ligne">${court}</span></summary><div class="as-section-corps"><p class="rapport-facade-complet">${complet}</p>`);
    expect(html).not.toMatch(/<details[^>]* open/);
    // Textes de la source dans leur langue (non traduits) ; seuls les libellés de l'écran le sont.
    expect(html).toContain('<dt>Statut écrit dans la source</dt><dd data-studio-facade-statut="true"><span translate="no">estimé, non vérifié ; choix laissé au maître d’ouvrage</span></dd>');
    expect(html).toContain('data-studio-facade-origine="true"><span translate="no">P.118 — Veil / Peau flottante</span> · révision 1</dd>');
    expect(html).toContain('data-studio-facade-motifs="true">1</dd>');
    // Quatre sous-sections pliées, leur compte dans le titre.
    for (const titre of ["Baies croisées : 3", "Portes sur la rampe : 1", "Portes près de la fosse : 1", "Non représentés : 2"]) {
      expect(html).toContain(`<span class="as-section-titre">${titre}</span>`);
    }
    // Croisements par étage ; texte courant sans identifiant technique, distance sans signe, identifiant en petit à la suite.
    expect(html).toContain('<h5 translate="no">RDC</h5><ul><li data-studio-facade-croisement="EX-rdc-windows-3">Fenêtre 3 (F02) croisée par cloison Formation · à 1,209 m du centre</li></ul>');
    // Codes du modèle hors du texte courant, dans « Références du modèle », replié, un par baie.
    expect(html).not.toMatch(/<li data-studio-facade-[a-z-]+="[^"]*">[^<]*(<span[^>]*>[^<]*<\/span>[^<]*)*<code/);
    expect(html).toContain('<div data-studio-facade-references="true"><details class="as-section-pliee"><summary>');
    expect(html).toContain('<span class="as-section-titre">Références du modèle</span><span class="as-section-ligne">3 références</span>');
    expect(html).toContain('<li><span translate="no">RDC</span> · Fenêtre 3 (F02) : <span><code translate="no">EX-rdc-windows-3</code></span><span> · <code translate="no">EX-rdc-W-7</code></span></li>');
    expect(html).toContain('<li><span translate="no">RDC</span> · Porte 11 (P02) : <span><code translate="no">EX-rdc-doors-11</code></span></li>');
    expect(html).not.toContain(" × ");
    expect(html).toContain('<h5 translate="no">R+1</h5>');
    expect(html).toContain(">Fenêtre 1 croisée par poteau de source · à 0,25 m du centre</li>");
    expect(html).toContain(">Fenêtre 2 (F02) croisée par Garde-corps · rive · à 0,5 m du centre</li>");
    expect(html).not.toMatch(/-\d,\d+ m/);
    expect(html).toContain('data-studio-facade-conflit-rampe="EX-rdc-doors-11"><span translate="no">RDC</span> · Porte 11 (P02) · à 0,354 m du bord de la trémie de la rampe</li>');
    expect(html).toContain('data-studio-facade-proche-fosse="EX-rdc-doors-12"><span translate="no">RDC</span> · Porte 12 (P02) · à 0,539 m du bord de la fosse, protection à prévoir (estimé)</li>');
    // Non représentés : une section pliée par élément, libellés d'écran, nombres dans la langue, couleur en pastille.
    expect(html).toContain('<div data-studio-facade-element="element"><details class="as-section-pliee"><summary>');
    expect(html).toContain('<span class="as-section-titre"><span translate="no">Parement</span></span><span class="as-section-ligne">de 6,40 m à 16,60 m · métal</span>');
    expect(html).toContain('<dl translate="no"><div><dt>Façades</dt><dd>nord, est, sud et ouest</dd></div><div><dt>Cotes</dt><dd>de 6,40 m à 16,60 m</dd></div><div><dt>Finition</dt><dd>métal</dd></div><div><dt>Texture</dt><dd>joints horizontaux</dd></div><div><dt>Couleur</dt><dd><span class="rapport-facade-couleur"><span class="rapport-facade-pastille" style="background:#C3C7CA" aria-hidden="true"></span><small>#C3C7CA</small></span></dd></div></dl>');
    expect(html).toContain('<span class="as-section-titre"><span translate="no">Socle</span></span><span class="as-section-ligne">Texte de la source</span>');
    expect(html).toContain('<div class="rapport-facade-texte"><h6 translate="no">Description de la source</h6><p translate="no">Boîte de verre de 6,40 m.</p></div>');
    for (const brut of ["de_z", "a_z", "joints_horizontaux", "metal<", "facades"]) expect(html).not.toContain(brut);
    expect(html).not.toContain("data-studio-facade-non-affichees");
    // Sans conflit ni porte près de la fosse : « aucune » dans les titres, le résumé général ne parle pas de la rampe.
    const sans = render(6, niveau({ facade: { ...facade, conflitsRampe: [], prochesFosse: [] } }));
    expect(sans).toContain('<span class="as-section-ligne">1 croisement · 2 non représentés</span>');
    expect(sans).toContain('<span class="as-section-titre">Portes sur la rampe : aucune</span>');
    expect(sans).toContain('<span class="as-section-titre">Portes près de la fosse : aucune</span>');
    expect(sans).toContain("Aucune porte sur la trémie de la rampe.");
    // Contrôle non fait sur aucun niveau : « Non évalué » avec le motif, jamais « aucune ».
    const motifs: [unknown, string][] = [
      [{ etat: "non-evalue", motif: "acces-sous-sol-absent" }, "accès au sous-sol non déclaré"],
      [{ etat: "non-evalue", motif: "tremie-absente" }, "trémie de la rampe absente"],
      [{ etat: "autre-niveau", rampeId: "RAMPE", niveauDepart: 1 }, "aucun niveau à baies de façade à l’altitude de départ de la rampe (tolérance 1 cm)"],
      [undefined, "contrôle de la rampe absent de ce rapport"],
    ];
    for (const [etat, motif] of motifs) {
      const html = render(6, niveau({ facade: { ...facade, rampe: etat as typeof facade.rampe, conflitsRampe: null, prochesFosse: null } }));
      expect(html, motif).toContain(`<span class="as-section-titre">Portes sur la rampe : Non évalué</span><span class="as-section-ligne">${motif}</span>`);
      expect(html).toContain(`<span class="as-section-titre">Portes près de la fosse : Non évalué</span><span class="as-section-ligne">${motif}</span>`);
      expect(html).toContain(`<p data-studio-facade-rampe-non-evaluee="true">Non évalué : ${motif}</p>`);
      expect(html).not.toContain(": aucune");
      expect(html).not.toContain("Aucune porte");
      expect(html).toContain('<span class="as-section-ligne">1 croisement · 2 non représentés</span>');
    }
    // Projet retenu non lu : source, statut et non représentés « Non évalué », aucun compte inventé.
    const nonLu = render(6, niveau({ facade: { ...facade, source: null, statut: null, nonRepresentes: null } }));
    expect(nonLu).toContain('data-studio-facade-origine="true">Non évalué</dd>');
    expect(nonLu).toContain('data-studio-facade-statut="true">Non évalué</dd>');
    expect(nonLu).toContain('<span class="as-section-titre">Non représentés : Non évalué</span><span class="as-section-ligne">projet retenu non lu</span>');
    expect(nonLu).toContain("<p>Non évalué : projet retenu non lu</p>");
    expect(nonLu).toContain('<span class="as-section-ligne">1 croisement · 1 porte sur la rampe</span>');
    // Sans rapport de façade (conversion antérieure), aucun volet.
    expect(render(5, niveau())).not.toContain("data-studio-facade-source");
  });
});
