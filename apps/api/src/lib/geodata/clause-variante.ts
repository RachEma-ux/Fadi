import type { DroitsVersion } from "@parcours/geodata-model";
import { requete, type Executeur } from "./acces.js";
import { definitionContrainteVariante } from "./contrainte-variante.js";
import { LIRE_CONSTAT_OBJET, lireConstat } from "./contraintes-documentaires.js";
import { verifierIntegrite, type MotifDocumentaire } from "./integrite-documentaire.js";
import { polygoneGeographique } from "./ratio-variante.js";
import { resoudreRetenues } from "./source-retenues.js";

/**
 * Clause d'un règlement devant une variante (STU-297). GeoData établit seulement si la clause touche la variante, et si elle
 * est en vigueur à la date d'examen. Il ne dit jamais si elle est respectée.
 */
const ECART = definitionContrainteVariante.ecartBordDegres;

// $1 espace, $2-$3 variante et révision, $4 couche, $5 version, $6 code. La variante rentrée de deux écarts sert à prouver un
// recouvrement que l'arrondi des sommets n'explique pas ; la distance prouve l'absence de contact.
export const sqlClauseVariante = `
WITH variante AS MATERIALIZED (
  SELECT ${polygoneGeographique("geom")} AS g
  FROM geodata_zones WHERE id=$2 AND espace_id=$1 AND nature='zone' AND etat='active' AND revision=$3
), clause AS MATERIALIZED (
  SELECT constat.motif, constat.p, constat.empreinte, constat.preuve, constat.nombre::float8 AS nombre, constat.incomplet,
    v.espace_id IS NOT NULL AS privee, COALESCE(v.fichier_nom ILIKE '%.gpkg', false) AS geopackage,
    CASE WHEN v.espace_id IS NOT NULL THEN v.controles #> '{rapport,diagnostics}'
         ELSE v.controles #> '{validation,diagnostics}' END AS diagnostics,
    ${polygoneGeographique("o.geom")} AS g, v.empreinte AS "empreinteVersion", v.qualification
  FROM geodata_couches c JOIN geodata_versions v ON v.id=c.version_id AND v.id=$5
  JOIN geodata_objets o ON o.couche_id=c.id AND o.code=$6 ${LIRE_CONSTAT_OBJET}
  WHERE c.id=$4 AND c.proprietes_exposees ? 'studio05_nature' AND v.qualification='qualifiee' AND NOT v.synthetique
)
SELECT c.motif, c.p, c.empreinte, c.preuve, c.nombre, c.incomplet, c.privee, c.geopackage, c.diagnostics, c."empreinteVersion", c.qualification,
  ST_Distance(c.g, v.g) AS distance, ST_Intersects(c.g, ST_Buffer(v.g, ${-2 * ECART})) AS recouvre
FROM clause c LEFT JOIN variante v ON true`;

interface LigneClause {
  motif: MotifDocumentaire | null; p: Record<string, unknown> | null; empreinte: string | null;
  preuve: string | null; nombre: number; incomplet: boolean; privee: boolean; geopackage: boolean; diagnostics: unknown;
  empreinteVersion: string; qualification: string;
  distance: number | null; recouvre: boolean | null;
}
export type ContactClause = "touche" | "sans-contact" | "indistinct" | "non-mesurable";
export interface ClauseLue {
  /** Une version plus récente de la source est publiée. */
  remplacee: boolean;
  /** Constat complet et en vigueur à la date d'examen ; une fin masquée ou un attribut manquant ne se devine pas. */
  enVigueur: boolean;
  /** Le texte de la clause est entier : un texte coupé ou un champ perdu à l'import ne se juge pas. */
  entiere: boolean;
  empreinte: string | null;
  contact: ContactClause;
  version: { empreinte: string; qualification: string };
  droits: DroitsVersion;
}

export function contactDe({ distance, recouvre }: Pick<LigneClause, "distance" | "recouvre">): ContactClause {
  if (distance === null) return "non-mesurable";
  if (distance > ECART) return "sans-contact";
  return recouvre ? "touche" : "indistinct";
}

export async function lireClauseVariante(ex: Executeur, espaceId: string, demande: {
  variante: { id: string; revision: number }; couche: string; version: string; code: string; date: string;
}): Promise<ClauseLue | "droit_indisponible" | "definition_introuvable"> {
  const { variante, couche, version, code, date } = demande;
  const [source] = await resoudreRetenues(espaceId, [{ type: "couche", coucheId: couche, versionId: version }], ex);
  if (!source?.droits || (source.etat !== "consultable" && source.etat !== "obsolete")) return "droit_indisponible";
  const [ligne] = await requete<LigneClause>(sqlClauseVariante, [espaceId, variante.id, variante.revision, couche, version, code], ex);
  if (!ligne) return "definition_introuvable";
  const [lue] = verifierIntegrite(ligne.privee, ligne.diagnostics, [{ code, ...ligne }], ligne.geopackage);
  const motif = lue?.motif ?? null;
  return {
    entiere: motif === null || motif === "fin_validite_masquee",
    remplacee: source.etat === "obsolete",
    enVigueur: ligne.p !== null && lireConstat(ligne.p, "regles", date) !== null,
    empreinte: ligne.empreinte, contact: contactDe(ligne), droits: source.droits,
    version: { empreinte: ligne.empreinteVersion, qualification: ligne.qualification },
  };
}

/** Couches dont une version plus récente de la source est publiée. Une couche hors de portée n'est pas nommée ici. */
export async function couchesRemplacees(
  ex: Executeur, espaceId: string, couches: readonly { couche: string; version: string }[],
): Promise<ReadonlySet<string>> {
  const lues = await resoudreRetenues(espaceId, couches.map(({ couche, version }) => ({ type: "couche", coucheId: couche, versionId: version })), ex);
  return new Set(couches.filter((_, index) => lues[index]?.etat === "obsolete").map(({ couche }) => couche));
}
