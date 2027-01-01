import {
  ApercuVariantesSchema, CADRE_APERCU, coucheDuCritere, COUCHES_APERCU_MAX, SOMMETS_APERCU_MAX,
  type ApercuVariantes, type IntentionComparaison,
} from "@parcours/domain-model";
import { lireDroits, verifierUsage } from "@parcours/geodata-model";
import { coucheConsultable } from "../routes/geodata/consultation.js";
import { requete, type Executeur } from "./geodata/acces.js";
import { memeContour } from "./geodata/zone-contour.js";
import { definitionRatioVariante, polygoneGeographique } from "./geodata/ratio-variante.js";
import { revisionDeZone, type ZoneCitee as Zone } from "./studio05-contours.js";

/**
 * Aperçu géométrique des variantes d'une comparaison enregistrée. L'appelant a déjà relu la comparaison avec les droits du
 * compte ; les droits de chaque couche sont revérifiés ici. Les coordonnées ne quittent pas PostGIS : les traces sortent
 * en mètres par rapport au centre du cadre, et une erreur SQL est remplacée par un message neutre avant tout journal.
 */
type Trace = [number, number][];

const { largeur: LARGEUR, hauteur: HAUTEUR, marge: MARGE, varianteMinimale: MINIMUM } = CADRE_APERCU;
/** Côté du cadre au-delà duquel une seule échelle ne vaut plus pour tout le dessin. */
const ETENDUE_MAX_DEGRES = 2;
/** Lecture d'une couche avant tout calcul : au-delà, elle est trop détaillée. Vaut aussi pour son emprise couverte. */
const OBJETS_MAX = 5000;
const SOMMETS_SOURCE_MAX = 200_000;

// Mètres par degré sur l'ellipsoïde WGS 84, à la latitude `y`. L'échelle est exacte au centre du cadre.
const E2 = 0.00669437999014;
const metresLongitude = (y: string) => `(111319.490793274 * cos(radians(${y})) / sqrt(1 - ${E2} * sin(radians(${y})) ^ 2))`;
const metresLatitude = (y: string) => `(111319.490793274 * (1 - ${E2}) / (1 - ${E2} * sin(radians(${y})) ^ 2) ^ 1.5)`;
/** Boîte, son centre, ses échelles en mètres par degré et la largeur, en mètres, du cadre qui la contient avec sa marge. */
const cadrer = (nom: string, boite: string) => `${nom}_boite AS (SELECT ${boite} AS b), ${nom}_centre AS (
  SELECT b, (ST_XMin(b) + ST_XMax(b)) / 2 AS x, (ST_YMin(b) + ST_YMax(b)) / 2 AS y FROM ${nom}_boite
), ${nom} AS (
  SELECT b, x, y, ${metresLongitude("y")} AS kx, ${metresLatitude("y")} AS ky, ${LARGEUR} * greatest(
    (ST_XMax(b) - ST_XMin(b)) * ${metresLongitude("y")} / ${LARGEUR - 2 * MARGE},
    (ST_YMax(b) - ST_YMin(b)) * ${metresLatitude("y")} / ${HAUTEUR - 2 * MARGE}) AS largeur
  FROM ${nom}_centre
)`;

// $1 espace, $2-$3 zone d'étude et révision, $4-$5 variantes et révisions, $6 étude. Rien n'est réparé.
const sqlCadre = `
WITH etude AS MATERIALIZED (
  SELECT ${polygoneGeographique("geom")} AS g FROM geodata_zones
  WHERE id = $2 AND espace_id = $1 AND nature = 'zone' AND etat = 'active' AND revision = $3
), variantes AS MATERIALIZED (
  -- Une ligne par variante citée, à son rang : la même zone peut l'être à deux révisions.
  SELECT d.rang, ${polygoneGeographique("c.geom")} AS g
  FROM unnest($4::text[], $5::integer[]) WITH ORDINALITY AS d(id, revision, rang) JOIN geodata_zones z ON z.id = d.id
    -- Contour courant s'il est à la révision citée, sinon la copie faite avec la comparaison.
    CROSS JOIN LATERAL (SELECT CASE WHEN z.revision = d.revision THEN z.geom ELSE (SELECT k.geom FROM studio05_contours k
      WHERE k.etude_id = $6::bigint AND k.zone_id = z.id AND k.revision = d.revision) END AS geom) c
  WHERE z.espace_id = $1 AND z.nature = 'zone' AND z.etat = 'active'
), ${cadrer("large", "(SELECT ST_Extent(g) FROM (SELECT g FROM etude UNION ALL SELECT g FROM variantes) toutes)")},
${cadrer("serre", "(SELECT ST_Extent(g) FROM variantes)")}, choix AS (
  SELECT coalesce((SELECT min(greatest((ST_XMax(v.g) - ST_XMin(v.g)) * l.kx, (ST_YMax(v.g) - ST_YMin(v.g)) * l.ky))
    FROM variantes v) * ${LARGEUR} / l.largeur < ${MINIMUM}, false) AS resserre FROM large l
), cadre AS MATERIALIZED (
  SELECT x, y, kx, ky, largeur, resserre, ST_MakeEnvelope(
    x - largeur / 2 / kx, y - largeur * ${HAUTEUR / LARGEUR / 2} / ky,
    x + largeur / 2 / kx, y + largeur * ${HAUTEUR / LARGEUR / 2} / ky, 4326) AS fenetre
  FROM (SELECT l.x, l.y, l.kx, l.ky, l.largeur, c.resserre FROM large l CROSS JOIN choix c WHERE NOT c.resserre
    UNION ALL SELECT s.x, s.y, s.kx, s.ky, s.largeur, c.resserre FROM serre s CROSS JOIN choix c WHERE c.resserre) retenu
  WHERE largeur > 0
)`;
/** Mètres par rapport au centre du cadre, au pas de 1/2000 de sa largeur. Aucun système de coordonnées n'est rendu. */
const enMetres = (g: string) => `ST_AsGeoJSON(ST_SnapToGrid(ST_SetSRID(ST_Scale(ST_Translate(${g}, -c.x, -c.y), c.kx, c.ky), 0),
  c.largeur / 2000), 3, 0)::json -> 'coordinates'`;

export const sqlApercuZones = `${sqlCadre}
SELECT (SELECT g IS NOT NULL FROM etude) AS etude_lue,
  (SELECT greatest(ST_XMax(b) - ST_XMin(b), ST_YMax(b) - ST_YMin(b)) > ${ETENDUE_MAX_DEGRES} FROM large) AS trop_etendue,
  (SELECT largeur FROM cadre) AS largeur, (SELECT resserre FROM cadre) AS resserre,
  (SELECT ${enMetres("ST_Multi(ST_CollectionExtract(ST_Intersection(ST_Boundary(e.g), c.fenetre), 2))")} FROM etude e CROSS JOIN cadre c) AS etude,
  (SELECT json_object_agg(v.rang, ${enMetres("ST_Multi(v.g)")}) FROM variantes v CROSS JOIN cadre c WHERE v.g IS NOT NULL) AS variantes`;

// $7 couche. Le plafond se juge sur le seul compte des objets et des sommets ; `CASE` garantit qu'une couche trop détaillée
// n'est ni validée, ni projetée, ni découpée. Un objet non mesurable suspend le dessin de la couche.
export const sqlApercuCouche = `${sqlCadre}, voulu AS MATERIALIZED (
  SELECT ST_Intersection(e.g, c.fenetre) AS g FROM etude e CROSS JOIN cadre c
), candidats AS MATERIALIZED (
  SELECT o.geom FROM geodata_objets o JOIN voulu w ON o.geom && w.g WHERE o.couche_id = $7 LIMIT ${OBJETS_MAX + 1}
), source AS MATERIALIZED (
  SELECT v.emprise_couverte AS emprise FROM geodata_couches l JOIN geodata_versions v ON v.id = l.version_id WHERE l.id = $7
), compte AS MATERIALIZED (
  SELECT count(*) > ${OBJETS_MAX} OR coalesce(sum(ST_NPoints(geom)), 0) > ${SOMMETS_SOURCE_MAX}
    OR coalesce((SELECT ST_NPoints(emprise) FROM source), 0) > ${SOMMETS_SOURCE_MAX} AS trop FROM candidats
), volume AS MATERIALIZED (
  SELECT trop, CASE WHEN NOT trop THEN EXISTS (SELECT 1 FROM candidats WHERE ${polygoneGeographique("geom")} IS NULL) END AS refuses FROM compte
), dessin AS MATERIALIZED (
  SELECT ST_Multi(ST_CollectionExtract(ST_Union(ST_Intersection(k.geom, w.g)), 3)) AS g
  FROM candidats k CROSS JOIN voulu w CROSS JOIN volume q WHERE NOT q.trop AND NOT q.refuses
)
SELECT q.trop, q.refuses, (SELECT ${enMetres("d.g")} FROM dessin d CROSS JOIN cadre c) AS traces,
  CASE WHEN NOT q.trop THEN (SELECT ST_CoveredBy(e.g, ST_Buffer(s.emprise, ${definitionRatioVariante.ecartBordDegres}))
    FROM source s CROSS JOIN etude e) END AS entiere
FROM volume q`;

type Contours = Trace[][] | Trace[] | null;
/** Contours d'un MultiPolygon ou lignes d'un MultiLineString, mis bout à bout. */
const aplatir = (coordonnees: Contours): Trace[] =>
  ((coordonnees ?? []) as unknown[]).flatMap(partie => {
    const lignes = partie as Trace | Trace[];
    return (typeof lignes[0]?.[0] === "number" ? [lignes as Trace] : lignes as Trace[]).filter(trace => trace.length > 1);
  });

interface LigneZones {
  etude_lue: boolean | null; trop_etendue: boolean | null; largeur: number | null; resserre: boolean | null;
  etude: Contours;
  /** Par rang dans l'intention, à partir de 1. */
  variantes: Record<number, Contours> | null;
}
interface LigneCouche { trop: boolean; refuses: boolean | null; traces: Contours; entiere: boolean | null }

/** Une erreur PostGIS peut citer un point : elle ne sort pas d'ici. */
async function lireGeometrie<T extends object>(ex: Executeur, sql: string, valeurs: unknown[]): Promise<T | undefined> {
  try {
    const [ligne] = await requete<T & Record<string, unknown>>(sql, valeurs, ex);
    return ligne;
  } catch {
    throw new Error("Aperçu des variantes : lecture géométrique impossible.");
  }
}

/** Couches des critères et des contraintes de seuil, chacune une fois, dans l'ordre de la saisie. */
function couchesDe({ criteres, contraintes }: IntentionComparaison): { id: string; empreinte: string }[] {
  const definitions = [
    ...criteres.map(({ definition }) => definition),
    ...contraintes.filter(({ controle }) => controle.type === "seuil").map(({ definition }) => definition),
  ];
  const couches = new Map(definitions.flatMap(definition => {
    const couche = definition && coucheDuCritere(definition);
    return couche ? [[JSON.stringify([couche.id, couche.empreinte]), couche] as const] : [];
  }));
  return [...couches.values()];
}

/** Distingue une couche refusée, toujours publiée avec ce contenu, d'une couche retirée ou remplacée. */
async function encorePubliee(ex: Executeur, coucheId: string, empreinte: string): Promise<boolean> {
  const lignes = await requete(
    "SELECT 1 FROM geodata_couches c JOIN geodata_versions v ON v.id = c.version_id WHERE c.id = $1 AND v.empreinte = $2 AND v.etat = 'publiee'",
    [coucheId, empreinte], ex);
  return lignes.length > 0;
}

export async function lireApercuVariantes(
  ex: Executeur, utilisateur: string, etudeId: string, zoneEtude: Zone | null, intention: IntentionComparaison,
): Promise<ApercuVariantes> {
  const [espace] = await requete<{ id: string }>(
    "SELECT id FROM geodata_espaces WHERE proprietaire_id = $1 AND type = 'personnel' AND etat = 'actif'", [utilisateur], ex);
  if (!espace || !zoneEtude || !intention.variantes.length) return { etat: "indisponible" };
  await ex.query("SET LOCAL statement_timeout = '10s'");

  const choix = intention.variantes.map(({ scenario }) => ({ scenario, id: scenario.id, revision: Number(scenario.revision) }));
  if (!choix.every(({ revision }) => revisionDeZone(revision))) return { etat: "indisponible" };
  const actives = await requete<{ id: string; revision: number; revision_geometrie: number | null }>(
    "SELECT id, revision, revision_geometrie FROM geodata_zones WHERE id = ANY($1) AND espace_id = $2 AND nature = 'zone' AND etat = 'active'",
    [[zoneEtude.id, ...choix.map(({ id }) => id)], espace.id], ex);
  const revisee = ({ id, revision }: Zone) => actives.some(zone => zone.id === id && zone.revision !== revision);
  // Zone d'étude : un renommage ne change pas son contour (migration 0183), elle se dessine à sa révision courante.
  const etude = actives.find(({ id }) => id === zoneEtude.id);
  if (etude && !memeContour(etude, zoneEtude.revision)) return { etat: "indisponible", motif: "zone_etude_non_conservee" };

  const entrees = [espace.id, zoneEtude.id, etude?.revision ?? zoneEtude.revision, choix.map(({ id }) => id), choix.map(({ revision }) => revision), etudeId];
  const zones = await lireGeometrie<LigneZones>(ex, sqlApercuZones, entrees);
  if (!zones?.etude_lue || !zones.largeur) return { etat: "indisponible" };
  if (zones.trop_etendue) return { etat: "indisponible", motif: "trop_etendue" };

  const variantes = choix.map(({ scenario, ...zone }, i) => {
    const traces = aplatir(zones.variantes?.[i + 1] ?? null);
    if (traces.length) return { scenario, etat: "dessinee" as const, traces };
    return { scenario, etat: revisee(zone) ? "non_conservee" as const : "indisponible" as const };
  });

  type Couche = Extract<ApercuVariantes, { etat: "dessine" }>["couches"][number];
  const couches: Couche[] = [];
  let couchesDisparues = 0;
  let couchesIllisibles = 0;
  for (const { id, empreinte } of couchesDe(intention)) {
    const couche = await coucheConsultable(espace.id, id, ex);
    const droits = couche && couche["empreinte"] === empreinte && lireDroits(couche["droits"]);
    if (!droits && !await encorePubliee(ex, id, empreinte)) {
      couchesDisparues++;
      continue;
    }
    if (!droits || !verifierUsage(droits, "consultation").ok || !verifierUsage(droits, "calcul").ok) {
      couchesIllisibles++;
      continue;
    }
    const nom = { titre: String(couche["couche_titre"]).slice(0, 500), libelle: String(couche["libelle"]).slice(0, 500) };
    if (couches.filter(({ etat }) => etat === "dessinee").length === COUCHES_APERCU_MAX) {
      couches.push({ etat: "au_dela", ...nom });
      continue;
    }
    const lue = await lireGeometrie<LigneCouche>(ex, sqlApercuCouche, [...entrees, id]);
    const traces = aplatir(lue?.traces ?? null);
    const sommets = traces.reduce((somme, trace) => somme + trace.length, 0);
    if (!lue || lue.trop || sommets > SOMMETS_APERCU_MAX) couches.push({ etat: "trop_detaillee", ...nom });
    else if (lue.refuses) couches.push({ etat: "non_mesurable", ...nom });
    else {
      const emprise = lue.entiere === null ? "non_declaree" as const : lue.entiere ? "entiere" as const : "partielle" as const;
      couches.push({ etat: "dessinee", ...nom, traces, emprise });
    }
  }
  // Le schéma strict garantit qu'aucun autre champ ne sort. Que les nombres soient des mètres relatifs tient au seul SQL.
  return ApercuVariantesSchema.parse({
    etat: "dessine", largeurM: Math.round(zones.largeur * 1000) / 1000, resserre: zones.resserre === true,
    etude: aplatir(zones.etude), variantes, couches, couchesDisparues, couchesIllisibles,
  });
}
