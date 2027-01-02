import { placerContours, type ContoursPlaces, type PolygonesWgs84 } from "@parcours/sandbox-planche-model";
import { lireConfigurationStockee } from "../routes/analyse-sites-etudes.js";
import { requete, type Executeur } from "./geodata/acces.js";
import { polygoneGeographique } from "./geodata/ratio-variante.js";
import { zoneEtudeStudio05 } from "./studio05-autorite-variantes.js";
import { revisionDeZone, type ZoneCitee } from "./studio05-contours.js";

/**
 * Contours des variantes d'une étude de site reçue, placés dans le repère d'une Planche (STU-213). L'appelant a déjà
 * vérifié que le compte possède la Planche et l'étude, et que le lien est vivant. Les contours sont ceux de la révision
 * remise : la zone encore à cette révision, sinon la copie gardée avec la comparaison. Rien n'est reconstitué. Seuls des
 * mètres du dessin sortent d'ici ; une erreur SQL, qui peut citer un point, est remplacée par un message neutre.
 */
const json = (g: string) => `ST_AsGeoJSON(ST_Multi(${g}), 15)::json -> 'coordinates'`;

// $1 compte, $2-$3 zone d'étude et révision, $4-$5 variantes et révisions, $6 étude. Rien n'est réparé.
const SQL_CONTOURS = `
WITH espace AS (
  SELECT id FROM geodata_espaces WHERE proprietaire_id = $1 AND type = 'personnel' AND etat = 'actif'
), actives AS (
  SELECT z.id, z.revision, z.geom FROM geodata_zones z JOIN espace e ON e.id = z.espace_id WHERE z.nature = 'zone' AND z.etat = 'active'
), variantes AS (
  SELECT d.rang, z.revision <> d.revision AS revisee, CASE WHEN z.revision = d.revision THEN z.geom ELSE (SELECT k.geom FROM studio05_contours k
    WHERE k.etude_id = $6::bigint AND k.zone_id = z.id AND k.revision = d.revision) END AS geom
  FROM unnest($4::text[], $5::integer[]) WITH ORDINALITY AS d(id, revision, rang) JOIN actives z ON z.id = d.id
)
SELECT (SELECT revision <> $3::integer FROM actives WHERE id = $2) AS etude_revisee,
  (SELECT ${json(polygoneGeographique("geom"))} FROM actives WHERE id = $2 AND revision = $3::integer) AS etude,
  (SELECT json_object_agg(rang, json_build_object('revisee', revisee, 'absente', geom IS NULL, 'contours', ${json(polygoneGeographique("geom"))})) FROM variantes) AS variantes`;

interface LigneContours {
  [cle: string]: unknown;
  etude_revisee: boolean | null; etude: PolygonesWgs84 | null;
  variantes: Record<string, { revisee: boolean; absente: boolean; contours: PolygonesWgs84 | null }> | null;
}

async function lire(ex: Executeur, valeurs: unknown[]): Promise<LigneContours | undefined> {
  try {
    const [ligne] = await requete<LigneContours>(SQL_CONTOURS, valeurs, ex);
    return ligne;
  } catch {
    throw new Error("Contours des variantes : lecture géométrique impossible.");
  }
}

export async function lireContoursVariantes(ex: Executeur, compte: string, etudeId: string, revision: number, modele: unknown): Promise<ContoursPlaces> {
  const [v] = await requete<{ configuration: unknown }>("SELECT configuration FROM studio05_etudes_versions WHERE etude_id = $1 AND revision = $2", [etudeId, revision], ex);
  let stockee: ReturnType<typeof lireConfigurationStockee>;
  try {
    stockee = lireConfigurationStockee(v?.configuration);
  } catch {
    return { etat: "indisponible", motif: "indisponible" };
  }
  const choix = (stockee.comparaison?.intention.variantes ?? []).map(({ scenario }): ZoneCitee => ({ id: scenario.id, revision: Number(scenario.revision) }));
  if (choix.length === 0) return { etat: "indisponible", motif: "sans_variante" };
  const zone = zoneEtudeStudio05(stockee.configuration);
  if (!zone || ![zone, ...choix].every((z) => revisionDeZone(z.revision))) return { etat: "indisponible", motif: "indisponible" };
  const lue = await lire(ex, [compte, zone.id, zone.revision, choix.map((z) => z.id), choix.map((z) => z.revision), etudeId]);
  if (!lue?.etude) return { etat: "indisponible", motif: lue?.etude_revisee ? "zone_etude_non_conservee" : "indisponible" };
  // Le nom d'une variante est celui que la comparaison a scellé ; sans preuve scellée, elle n'en a pas.
  const titres = new Map((stockee.comparaison?.preuves ?? []).flatMap((p) => (p.etat === "qualifiee" ? [[JSON.stringify([p.scenario.id, Number(p.scenario.revision)]), p.titre]] as const : [])));
  return placerContours(modele, lue.etude, choix.map((z, i) => {
    const nom = titres.get(JSON.stringify([z.id, z.revision])) ?? null;
    const c = lue.variantes?.[String(i + 1)];
    if (c?.contours) return { nom, contours: c.contours };
    return { nom, motif: c?.absente && c.revisee ? "non_conservee" : "indisponible" };
  }));
}
