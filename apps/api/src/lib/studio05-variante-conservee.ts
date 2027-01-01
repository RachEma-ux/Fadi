import { nomMethodeRatio, nomMethodeSeuil, type RevisionMesureVariante } from "@parcours/domain-model";
import { composerBordVariante, definitionContrainteVariante } from "./geodata/contrainte-variante.js";
import { composerRatioVariante, definitionRatioVariante } from "./geodata/ratio-variante.js";
import type { LectureVariante } from "../routes/geodata/ratio-variante.js";

/**
 * Révision 2 de la mesure d'une variante et de son contrôle par un seuil. Le calcul est celui de la révision 1, terme
 * pour terme ; seule change la provenance du contour de la variante, qui peut être la copie gardée avec l'étude (0133).
 * Les définitions de la révision 1 ne sont pas touchées : ce qui a été scellé avec elles garde son sens.
 */
const GEOMETRIE_VARIANTE = "contour de la zone GeoData si elle est encore à la révision demandée ; sinon copie de ce contour, gardée sans modification avec une comparaison enregistrée de la même étude ; sans copie, rien n'est mesuré ni reconstitué";

export const definitionRatioVariante2 = {
  ...definitionRatioVariante, version: 2,
  geometrieVariante: GEOMETRIE_VARIANTE,
  provenanceContour: "chaque résultat écrit la révision du contour mesuré et dit s'il vient de la zone ou de la copie gardée",
  nonEvalue: definitionRatioVariante.nonEvalue.replace("zone absente ou révisée",
    "zone absente ou archivée, périmètre révisé, contour de la révision demandée ni courant ni conservé"),
  limites: [...definitionRatioVariante.limites,
    "une révision passée est mesurée avec les couches et les droits du jour : son résultat est nouveau et ne remplace aucun résultat antérieur"],
} as const;

export const definitionContrainteVariante2 = {
  ...definitionContrainteVariante, version: 2,
  mesure: `${definitionRatioVariante2.id}, révision ${definitionRatioVariante2.version}`,
  geometrieVariante: GEOMETRIE_VARIANTE,
} as const;

/** Provenance du contour, écrite dans chaque résultat de la révision 2. */
export const provenanceContour = (revision: number, conserve: boolean) => conserve
  ? `contour de la variante : révision ${revision}, copie gardée avec l'étude`
  : `contour de la variante : révision ${revision}, celle de la zone au moment de la mesure`;

/** Contour à la révision demandée : celui de la zone, sinon sa copie dans l'étude. La zone reste active et au compte. */
const contour = (zone: string, revision: string, etude: string) => `FROM (
    SELECT CASE WHEN z.revision=${revision} THEN z.geom ELSE (SELECT k.geom FROM studio05_contours k
      WHERE k.etude_id=${etude}::bigint AND k.zone_id=z.id AND k.revision=${revision}) END AS geom
    FROM geodata_zones z WHERE z.id=${zone} AND z.espace_id=$1 AND z.nature='zone' AND z.etat='active'
  ) conservee WHERE geom IS NOT NULL`;

export const sqlRatioVarianteConservee = composerRatioVariante(contour("$4", "$5", "$7"));
export const sqlBordVarianteConservee = composerBordVariante(contour("$2", "$3", "$5"));

/** Ce qui distingue une révision de la méthode : ses noms, sa définition et sa lecture du contour. */
export function lecturesVariante(revision: RevisionMesureVariante, etudeId: string): {
  readonly methode: string; readonly seuil: string;
  readonly definition: typeof definitionRatioVariante | typeof definitionRatioVariante2;
  readonly mesure?: LectureVariante; readonly bord?: LectureVariante;
} {
  const noms = { methode: nomMethodeRatio(revision), seuil: nomMethodeSeuil(revision) };
  return revision === "1" ? { ...noms, definition: definitionRatioVariante } : {
    ...noms, definition: definitionRatioVariante2,
    mesure: { sql: sqlRatioVarianteConservee, valeurs: [etudeId] },
    bord: { sql: sqlBordVarianteConservee, valeurs: [etudeId] },
  };
}

/** Vrai si l'étude garde la copie de ce contour, à cette révision. */
export const SQL_CONTOUR_CONSERVE = "SELECT 1 FROM studio05_contours WHERE etude_id = $1::bigint AND zone_id = $2 AND revision = $3";
