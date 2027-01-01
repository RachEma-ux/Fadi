import type { ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { BilanLocauxIfc } from "@parcours/sandbox-planche-model";
import { DemandeUniteIfc, compteIfc, motifRefusLocal, nomClasseIfc, PanneauImportIfc, type ResumeImportIfc } from "./panneau-ifc";

const rien = () => undefined;
const lu: ResumeImportIfc = {
  nom: "exemple.ifc", schema: "IFC4", objets: 1420, etages: [{ nom: "Sous-sol", altitude: "−3,00" }, { nom: "Étage 1", altitude: "3,50" }],
  etagesNonEvalues: [], etagesAmbigus: [], ecartes: [], axes: ["A"], couleurs: null, georef: null, georefNonEvalue: null, nonLus: {}, partiels: {}, vides: [], classes: { IfcWall: 1300, IfcColumn: 120 }, sansForme: { IfcRoof: 2 },
  reprise: { toitures: { nonRepris: [], enPartie: [] }, escaliers: { nonRepris: [], enPartie: [] } },
  locaux: { nombre: 0, bilan: null, importes: false },
};
const html = (r: Partial<ResumeImportIfc>) => renderToStaticMarkup(<PanneauImportIfc {...({
  lu: { ...lu, ...r }, choix: { niveaux: true, trame: true, couleurs: true, georef: false }, onChoix: rien, pointDeBaseExistant: false, executer: rien,
  disponibilite: () => ({ disponible: true, motif: null }), onChoisirFichier: rien, erreur: null, note: null,
} as ComponentProps<typeof PanneauImportIfc>)} />);
const texte = (h: string) => h.replace(/<\/?span[^>]*>/g, "").replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ");
const bilan = (b: Partial<BilanLocauxIfc>): ResumeImportIfc["locaux"] => ({ nombre: 119, importes: false, bilan: { crees: 118, dejaImportes: 0, nettoyes: [], refuses: [], definitionsRepetees: 0, nonPoses: [], recouvrements: [], ...b } });

describe("Import IFC : ce qui est lu se comprend", () => {
  it("accorde les nombres, nomme les classes et explique le total", () => {
    const h = html({ locaux: bilan({}) }), x = texte(h);
    expect(x).toContain("exemple.ifc · IFC4 · 1 420 objets");
    expect(x).toContain("2 étages en niveaux");
    expect(x).toContain("Sous-sol : −3,00 m ; Étage 1 : 3,50 m");
    expect(x).toContain("1 axe (A) en guide étiqueté");
    expect(x).toMatch(/Murs 1 300 Poteaux 120 Total 1 420/);
    expect(x).toContain("Comptés à part, hors du total : 119 locaux, 2 objets sans forme propre (toitures).");
    expect(h).toContain('title="IfcColumn"');
    expect(x).not.toMatch(/\(s\)|\(x\)|Ifc[A-Z]/);
    expect(x).not.toContain("Ctrl");
  });

  it("X-402 : nomme les matières tirées des couleurs, et dit ce qui n'est pas repris", () => {
    const aucune = html({});
    expect(texte(aucune)).toContain("Aucune couleur dans le fichier.");
    expect(aucune).toContain('disabled="" data-planche-import-ifc-choix="couleurs"');
    const couleurs = { matieres: [{ nom: "Enduit", couleur: "#ff3300" }, { nom: "Verre", couleur: "#99ccff", opacite: 0.25 }], objets: 1200, perdues: 0, enTrop: 0, textures: false };
    const h = html({ couleurs }), x = texte(h);
    expect(x).toContain("Couleurs en matières 2 matières, pour 1 200 sur 1 420 objets");
    expect(h).toContain('translate="no">Enduit</span>');
    expect(h).toContain('data-planche-import-ifc-choix="couleurs" checked=""');
    expect(x).not.toContain("textures");
    const pertes = texte(html({ couleurs: { ...couleurs, matieres: Array.from({ length: 11 }, (_, i) => ({ nom: `M${i + 1}`, couleur: "#ff3300" })), perdues: 1, enTrop: 44, textures: true } }));
    expect(pertes).toMatch(/M8\s*et 3 de plus/);
    expect(pertes).not.toContain("M9");
    expect(pertes).toContain("1 objet de plusieurs couleurs est percé par une ouverture : ses couleurs ne sont pas reprises.");
    expect(pertes).toContain("44 couleurs au-delà de la limite de 256 : non reprises.");
    expect(pertes).toContain("Les images de texture ne sont pas reprises.");
  });

  it("annonce les locaux sur une ligne ; le détail plié donne chaque refus avec sa raison", () => {
    const h = html({ locaux: bilan({ refuses: [{ nom: "S02 Technique", motif: "trou-degenere" }], nettoyes: ["101", "104"] }) }), x = texte(h);
    expect(x).toContain("Locaux : 118 à créer, 1 refusé");
    expect(x).toContain("S02 Technique un trou du contour a moins de trois sommets distincts : surface non évaluée");
    expect(x).toContain("Contours nettoyés (2)");
    expect(h).not.toMatch(/<details[^>]* open/);
    expect(texte(html({ locaux: { ...bilan({ crees: 1 }), importes: true } }))).toContain("Locaux : 1 créé");
  });

  it("un espace du programme est listé par étage avec son aire déclarée, jamais zéro ; les refus sont ceux des locaux dessinés", () => {
    const h = html({ locaux: bilan({ crees: 73, refuses: [{ nom: "S02 Technique", motif: "trou-degenere" }], nonPoses: [
      { etage: "Sous-sol", nom: "S02 Technique", aire: 180.493 }, { etage: "RDC", nom: "R01 Accueil", aire: null }, { etage: "Sous-sol", nom: "S01 Archives", aire: 12 },
    ] }) }), x = texte(h).replace(/[\u00a0\u202f]/g, " ");
    expect(x).toContain("Locaux : 73 à créer, 1 refusé, 3 non posés");
    expect(x).toContain("Locaux dessinés, refusés (1)");
    expect(x).toContain("Espaces du programme, non posés (3) Le fichier les donne dans un autre repère que le plan : leur place n’est pas évaluée.");
    expect(x).toContain("Sous-sol (2) S02 Technique : 180,49 m² S01 Archives : 12,00 m² RDC (1) R01 Accueil : aire non donnée");
    expect(texte(html({ locaux: bilan({}) }))).not.toMatch(/non posé|programme|Recouvrement/);
  });

  it("les recouvrements forts donnent la règle, les deux noms, l'étage et la surface commune", () => {
    const x = texte(html({ locaux: bilan({ recouvrements: [{ etage: "RDC", noms: ["R03 Ateliers", "R01 Accueil"], aire: 63.4271 }] }) })).replace(/[\u00a0\u202f]/g, " ");
    expect(x).toContain("Locaux : 118 à créer, 1 recouvrement");
    expect(x).toContain("Recouvrements à vérifier (1) Plus de la moitié du plus petit local est commune. Aucun n’est écarté.");
    expect(x).toContain("R03 Ateliers ; R01 Accueil RDC, 63,43 m² en commun");
  });

  it("une toiture ou un escalier non repris a sa ligne et sa raison ; rien à dire, rien d'affiché", () => {
    const h = html({ reprise: {
      toitures: { nonRepris: [{ nom: "Toiture sud", motifs: ["incomplet"] }, { nom: null, motifs: ["repetee"] }], enPartie: [{ nom: "Toiture nord", motifs: ["type"] }] },
      escaliers: { nonRepris: [{ nom: "Escalier A", motifs: ["lien"] }], enPartie: [] },
    } }), x = texte(h);
    expect(x).toContain("Toitures : 2 non reprises, 1 reprise en partie");
    expect(x).toContain("Toiture sud une de ses parties manque ou n’est pas lue");
    expect(x).toContain("Toiture sans nom sa définition est écrite plusieurs fois dans le fichier");
    expect(x).toContain("Toiture nord type non reconnu : il ne sera pas réécrit à l’export");
    expect(x).toContain("Escaliers : 1 non réuni");
    expect(html({})).not.toContain("data-planche-import-ifc-reprise");
  });

  it("un second import dit « déjà importés », jamais « refusés » ; sans lecture possible, rien n'est évalué", () => {
    const x = texte(html({ locaux: bilan({ crees: 0, dejaImportes: 118 }) }));
    expect(x).toContain("Locaux : 118 déjà importés");
    expect(x).not.toContain("refusé");
    expect(texte(html({ locaux: { nombre: 3, bilan: null, importes: false } }))).toContain("Locaux non évalués : la fin du fichier manque.");
    expect(html({})).not.toContain("data-planche-import-ifc-locaux");
  });

  it("une longue liste d'objets écartés s'arrête à cent lignes : le total reste au titre, le reste est compté", () => {
    const ecartes = Array.from({ length: 3000 }, (_, i) => ({ globalId: `g${i}`, classe: "IfcDoor", nom: `Porte ${i}`, motif: "sans-forme" as const }));
    const h = html({ ecartes }), x = texte(h);
    expect(x).toContain("Objets écartés, non importés (3000)");
    expect(h.match(/Porte \d+/g)).toHaveLength(100);
    expect(x.replace(/[\u00a0\u202f]/g, " ")).toContain("et 2 900 de plus, non affichés");
    expect(html({ ecartes: ecartes.slice(0, 100) })).not.toContain("en-plus");
  });

  it("un étage sans altitude est « non évalué », avec sa raison et ses objets", () => {
    const x = texte(html({ etagesNonEvalues: [{ globalId: "g", nom: "Toiture", altitude: null, motif: "placement-illisible", objets: 6 }] }));
    expect(x).toContain("Étages sans altitude : non évalués (1)");
    expect(x).toContain("altitude absente et placement illisible ; 6 objets importés sans niveau");
  });

  it("zéro est au singulier en français ; un motif ou une classe inconnus restent dits", () => {
    expect(compteIfc("objets", 0)).toBe("0 objet");
    expect(motifRefusLocal("inconnu")).toBe("son contour n'est pas lu dans le fichier : surface non évaluée");
    expect(nomClasseIfc("IfcAutre")).toBe("IfcAutre");
  });

  it("un fichier sans unité : elle est demandée, sans valeur proposée ; une fois choisie, l'écran le garde écrit", () => {
    const demande = renderToStaticMarkup(<DemandeUniteIfc nom="recu.ifc" motif="absente" taille={[12400, 8200, 6000]} choisie={null} choisir={rien} importer={rien} />);
    expect(texte(demande)).toContain("recu.ifc ne donne pas l’unité de ses longueurs. Choisissez-la : rien n’est importé avant.");
    expect(demande).toContain('role="alert"');
    expect(demande).toMatch(/<option value="" disabled="" selected="">Choisir l’unité…/);
    expect(texte(demande)).toMatch(/mètre centimètre millimètre pouce pied/);
    const choisie = renderToStaticMarkup(<DemandeUniteIfc nom="recu.ifc" motif="illisible" taille={[12400, 8200, 6000]} choisie={0.001} choisir={rien} importer={rien} />);
    expect(texte(choisie)).toContain("recu.ifc donne une unité de longueur illisible. Vous l’avez choisie : vérifiez la taille obtenue.");
    expect(choisie).toMatch(/value="0.001" selected="">millimètre/);
    expect(demande).not.toContain("Ensemble");
    expect(demande).toMatch(/<button[^>]*disabled=""[^>]*>Importer/);
    expect(texte(choisie)).toContain("Ensemble : 12,40 × 8,20 × 6,00 m");
    const trop = renderToStaticMarkup(<DemandeUniteIfc nom="recu.ifc" motif="absente" taille={[12.4, 8.2, 6]} choisie={0.001} choisir={rien} importer={null} />);
    expect(texte(trop)).toContain("Ensemble : 0,0124 × 0,0082 × 0,0060 m");
    expect(trop).not.toContain("<button");
  });
});
