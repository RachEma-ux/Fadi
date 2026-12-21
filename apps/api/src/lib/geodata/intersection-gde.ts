import type { Executeur } from "./acces.js";
import { exiger } from "./perimetre-gde.js";

export const BUDGET_GDE = { dureeMs: 30000, objets: 20000, sommets: 500000, octets: 8000000 } as const;

/** Marge (degrés) de la fenêtre de présélection autour de l'emprise de la zone : domaine borné de la projection. */
export const MARGE_FENETRE_DEG = 5;

/** PostGIS, repère local LAEA en mètres. Aucun clipping dans le renderer, aucune simplification.
 * Une enveloppe en degrés peut exclure un segment rectiligne en LAEA : la fenêtre est l'emprise inverse segmentée de la
 * zone élargie de `MARGE_FENETRE_DEG`. Seuls les objets dont l'enveloppe coupe cette fenêtre sont candidats (une couche
 * nationale n'est pas refusée pour ses objets lointains) ; chaque candidat doit être valide, non réparé et entièrement
 * couvert par la fenêtre, et le stock des candidats est borné. Un dépassement rejette le lot entier ; on intersecte
 * uniquement en LAEA. Résidu déclaré : un objet dont l'enveloppe ne coupe pas la fenêtre n'est pas lu ; il ne pourrait
 * atteindre la zone que par une arête rectiligne de plusieurs centaines de kilomètres.
 * Les intersections mixtes et contacts sont conservés, sans les compter comme surfaces. */
export async function intersecter(db: Executeur, geom: string, projection: string, couches: string[]) {
  const { rows: [zone] } = await db.query(`WITH z AS (SELECT $1::geometry g)
    SELECT ST_Area(g) AS aire, ST_IsValid(g) AND NOT ST_IsEmpty(g) AND ST_SRID(g)=0
      AND ST_Dimension(g)=2 AND ST_MaxDistance(g, ST_Point(0,0)) <= 160000 AS valide,
      ST_Envelope(ST_Transform(ST_Segmentize(ST_Envelope(g),1000), $2::text,4326)) AS emprise,
      PostGIS_Full_Version() AS moteur FROM z`, [geom, projection]);
  exiger(zone?.valide && Number.isFinite(zone.aire) && zone.aire > 0, "geometrie");
  const params = [couches, zone.emprise];
  // Nature surfacique lue sur la couche entière : une couche surfacique sans candidat a une aire couverte nulle, évaluée.
  const { rows: [nature] } = await db.query(`SELECT count(DISTINCT couche_id)::int AS couches,
    bool_or(ST_Dimension(geom)=2) AS surface FROM geodata_objets WHERE couche_id = ANY($1::text[])`, [couches]);
  // Domaine borné de la projection : candidats dans la fenêtre (enveloppe inverse segmentée et sa marge).
  const { rows: [stock] } = await db.query(`SELECT count(*)::int AS nombre,
    coalesce(sum(ST_NPoints(geom)),0) AS sommets,
    bool_and(NOT geometrie_reparee AND ST_IsValid(geom) AND NOT ST_IsEmpty(geom)
      AND ST_NDims(geom)=2 AND ST_SRID(geom)=4326
      AND GeometryType(geom) IN ('POINT','MULTIPOINT','LINESTRING','MULTILINESTRING','POLYGON','MULTIPOLYGON')
      AND ST_CoveredBy(ST_Envelope(geom),ST_Expand($2::geometry,$4::float8))
      AND ST_XMin(geom)>=-180 AND ST_XMax(geom)<=180 AND ST_YMin(geom)>=-85 AND ST_YMax(geom)<=85) AS valides
    FROM (SELECT o.couche_id, o.geom, o.geometrie_reparee FROM geodata_objets o
      WHERE o.couche_id = ANY($1::text[]) AND o.geom && ST_Expand($2::geometry,$4::float8) LIMIT $3) objets`,
    [...params, BUDGET_GDE.objets + 1, MARGE_FENETRE_DEG]);
  exiger(stock.nombre <= BUDGET_GDE.objets && Number(stock.sommets) <= BUDGET_GDE.sommets, "budget");
  exiger(nature.couches === couches.length && stock.valides !== false, "geometrie");

  const { rows: [r] } = await db.query(`WITH entrees AS MATERIALIZED (
      SELECT o.couche_id, o.code, ST_Transform(o.geom,$2::text) AS g FROM geodata_objets o
      WHERE o.couche_id = ANY($1::text[]) AND o.geom && ST_Expand($6::geometry,$7::float8)
    ), controle AS (
      SELECT count(*)::int AS nombre, bool_and(ST_IsValid(g)) AS ok FROM entrees
    ), coupes AS MATERIALIZED (
      SELECT couche_id, code, ST_Dimension(g) AS dimension,
        ST_Normalize(ST_Intersection(g,$3::geometry)) AS partie
      FROM entrees WHERE (SELECT ok FROM controle) AND ST_Intersects(g,$3::geometry)
    ), bilan AS (
      SELECT bool_and(ST_IsValid(partie)) AS valide, sum(ST_NPoints(partie)) AS sommets,
        sum(ST_MemSize(partie) + octet_length(code) + octet_length(couche_id) + 160) AS taille FROM coupes
    )
    SELECT controle.nombre, controle.ok, bilan.valide, bilan.sommets, bilan.taille,
      CASE WHEN count(*) FILTER (WHERE ST_Dimension(partie)=2) = 0 THEN 0
        ELSE ST_Area(ST_UnaryUnion(ST_Collect(ST_CollectionExtract(partie,3)
          ORDER BY couche_id COLLATE "C", code COLLATE "C") FILTER (WHERE ST_Dimension(partie)=2))) END AS couverture,
      jsonb_agg(jsonb_build_object('coucheId',couche_id,'code',code,'dimension',ST_Dimension(partie),
        'contact',ST_Dimension(partie)<dimension,
        'aireM2', CASE WHEN dimension=2 THEN ST_Area(ST_CollectionExtract(partie,3)) END,
        'longueurM', CASE WHEN dimension=1 THEN ST_Length(ST_CollectionExtract(partie,2)) END,
        'wkbLocal',encode(ST_AsBinary(partie,'NDR'),'hex'))
        ORDER BY couche_id COLLATE "C",code COLLATE "C") AS objets
    FROM controle CROSS JOIN bilan LEFT JOIN coupes ON bilan.valide AND bilan.sommets <= $4 AND bilan.taille <= $5
    GROUP BY controle.nombre, controle.ok, bilan.valide, bilan.sommets, bilan.taille`,
    [couches, projection, geom, BUDGET_GDE.sommets, BUDGET_GDE.octets / 2, zone.emprise, MARGE_FENETRE_DEG]);
  exiger(r.nombre === stock.nombre && (!r.nombre || r.ok), "geometrie");
  exiger(r.valide !== false, "geometrie");
  const vide = r.sommets === null;
  exiger(vide || (Number(r.sommets) <= BUDGET_GDE.sommets && Number(r.taille) <= BUDGET_GDE.octets / 2), "budget");
  exiger(vide || Number.isFinite(r.couverture), "geometrie");
  return { moteur: zone.moteur as string, aireZoneM2: zone.aire as number,
    aireCouverteM2: nature.surface ? (vide ? 0 : r.couverture as number) : null,
    ...(nature.surface ? {} : { motifAire: "non évaluée", raison: "Aucune géométrie surfacique." }),
    objets: vide ? [] : r.objets as unknown[] };
}
