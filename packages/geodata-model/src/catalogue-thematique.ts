import { rubriquesProuvees, type ResultatAnalyse } from "./analyses-territoire.js";
import type { DefinitionDiagramme, ResultatAnalytiqueDiagramme } from "./contrats-diagramme.js";

export const etatsCatalogue = ["producteur-raccorde", "producteur-non-raccorde", "blocage-qualifie", "import-generique", "indisponible"] as const;
export interface FamilleCatalogue {
  domaine: string;
  famille: string;
  etat: typeof etatsCatalogue[number];
  condition: string;
}

export interface PreuveCatalogue {
  gabarit: DefinitionDiagramme["gabarit"];
  methode: DefinitionDiagramme["demande"]["methode"];
  resultat: ResultatAnalytiqueDiagramme;
  unite: string;
  sources: { coucheId: string; versionId: string; empreinte: string; attribution: string; licence: string }[];
}

export type EntreeCatalogue = FamilleCatalogue & (
  /** `manques` : pièces attendues pour ouvrir la fiche. */
  | { disponible: false; motif: string; manques?: readonly string[] }
  | { disponible: true; preuve: PreuveCatalogue; analyse?: undefined }
  | { disponible: true; analyse: ResultatAnalyse; preuve?: undefined }
);
export interface SelectionCatalogue {
  zoneId: string;
  revision: number;
  carte: DefinitionDiagramme["presentation"]["carte"];
}
export interface CatalogueThematiqueLu {
  definition?: DefinitionDiagramme;
  empreinte: string;
  familles: EntreeCatalogue[];
}

/** Règle commune des fiches : au moins une rubrique prouvée, et aucune valeur affichée sans méthode, portée ou source complète. */
function motifAnalyse(a: ResultatAnalyse): string | null {
  const evaluees = a.rubriques.filter(r => r.etat === "évalué");
  if (!evaluees.length) return a.rubriques.find(r => r.etat === "non évalué")?.motif || "Preuve incomplète.";
  return rubriquesProuvees(a).length === evaluees.length ? null : "Preuve incomplète.";
}

/** Une preuve ne vaut que pour la sélection exacte de l'hôte, y compris après réouverture. */
export function composerCatalogue(archive: { empreinte: string; familles: FamilleCatalogue[] },
  preuve: PreuveCatalogue | null, motif: string, analyses: readonly ResultatAnalyse[] = []): CatalogueThematiqueLu {
  return { empreinte: archive.empreinte, familles: archive.familles.map(f => {
    const analyse = analyses.find(a => a.analyse === f.famille);
    const refus = analyse ? motifAnalyse(analyse) : null;
    // Un producteur branché à la porte commune décide de sa famille : résultat prouvé ou motif lu sur la zone. L'état écrit dans
    // la table ne vaut que pour les familles sans producteur.
    if (analyse && refus !== null) {
      const manques = [...new Set(analyse.rubriques.flatMap(r => r.manques))];
      return { ...f, condition: refus, disponible: false, motif: refus, ...(manques.length && { manques }) };
    }
    if (analyse) return { ...f, disponible: true, analyse };
    if (f.etat !== "producteur-raccorde") return { ...f, disponible: false, motif: f.condition };
    if (preuve && f.famille === preuve.gabarit.id && preuve.sources.length > 0 &&
        [preuve.methode.id, preuve.methode.version, preuve.gabarit.version, preuve.unite,
          preuve.resultat.id, preuve.resultat.version, preuve.resultat.empreinte, preuve.resultat.empreinteEntrees,
          ...preuve.sources.flatMap(s => [s.coucheId,s.versionId,s.empreinte,s.licence,s.attribution])]
          .every(v => typeof v === "string" && v.trim().length > 0)) {
      return { ...f, disponible: true, preuve };
    }
    return { ...f, disponible: false, motif: f.famille === preuve?.gabarit.id ? "Preuve incomplète." : motif };
  }) };
}
