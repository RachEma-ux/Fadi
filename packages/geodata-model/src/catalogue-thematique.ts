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
  | { disponible: false; motif: string }
  | { disponible: true; preuve: PreuveCatalogue }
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

/** Une preuve ne vaut que pour la sélection exacte de l'hôte, y compris après réouverture. */
export function composerCatalogue(archive: { empreinte: string; familles: FamilleCatalogue[] },
  preuve: PreuveCatalogue | null, motif: string): CatalogueThematiqueLu {
  return { empreinte: archive.empreinte, familles: archive.familles.map(f => {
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
