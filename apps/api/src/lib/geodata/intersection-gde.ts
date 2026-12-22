import type { Executeur } from "./acces.js";
import { exiger } from "./perimetre-gde.js";

export const BUDGET_GDE = { dureeMs: 30000, objets: 20000, sommets: 500000, octets: 8000000 } as const;

/** PostGIS, repère local LAEA en mètres. Aucun clipping dans le renderer, aucune simplification.
 * Une enveloppe en degrés peut exclure un segment rectiligne en LAEA.
 * Le budget porte sur les candidats en LAEA. Un dépassement rejette le lot entier.
 * Les intersections mixtes et contacts sont conservés, sans les compter comme surfaces. */
export async function intersecter(db: Executeur, geom: string, projection: string, couches: string[]) {
  const { rows: [zone] } = await db.query(`WITH z AS (SELECT $1::geometry g)
    SELECT ST_Area(g) AS aire, ST_IsValid(g) AND NOT ST_IsEmpty(g) AND ST_SRID(g)=0
      AND ST_Dimension(g)=2 AND ST_MaxDistance(g, ST_Point(0,0)) <= 160000 AS valide,
      ST_Envelope(ST_Transform(ST_Segmentize(ST_Envelope(g),1000), $2::text,4326)) AS emprise,
      ST_Envelope(ST_Transform(ST_Segmentize(ST_Expand(g,100),50), $2::text,4326)) AS recherche,
      PostGIS_Full_Version() AS moteur FROM z`, [geom, projection]);
  exiger(zone?.valide && Number.isFinite(zone.aire) && zone.aire > 0, "geometrie");
  // Enveloppe élargie de 100 m dans le plan de calcul et échantillonnée tous les 50 m.
  // Le préfiltre inverse ne peut écarter que des points, hors franchissement de l’antiméridien.
  // Pour les segments et les surfaces, tester directement la boîte projetée : un segment
  // rectiligne dans le plan LAEA peut traverser la zone malgré une boîte 4326 disjointe.
  // La dimension et la présence de chaque source se vérifient sur la version entière.
  // Préfiltre 4326 indexable commun aux deux branches : la recherche élargie de 10° écarte avant toute
  // reprojection les objets lointains (balayage complet, erreur PROJ près de l'antipode). Il ne retire aucun
  // candidat recevable : un objet retenu doit de toute façon tenir dans l'emprise élargie de 5° (contrôle ci-dessous).
  // Conséquence voulue : un objet présélectionné dont l'emprise dépasse la zone élargie de 5° (par exemple le contour
  // d'un pays entier dans une couche « pays ») fait refuser tout le lot en « geometrie » ; il n'est ni découpé ni ignoré.
  const { rows: [stock] } = await db.query(`SELECT count(*)::int AS nombre,
    array_agg(id) AS ids,
    (SELECT count(DISTINCT couche_id)::int FROM geodata_objets WHERE couche_id=ANY($1::text[])) AS couches,
    EXISTS (SELECT 1 FROM geodata_objets WHERE couche_id=ANY($1::text[]) AND ST_Dimension(geom)=2) AS surface,
    coalesce(sum(ST_NPoints(geom)),0) AS sommets,
    bool_and(NOT geometrie_reparee AND ST_IsValid(geom) AND NOT ST_IsEmpty(geom)
      AND ST_NDims(geom)=2 AND ST_SRID(geom)=4326
      AND GeometryType(geom) IN ('POINT','MULTIPOINT','LINESTRING','MULTILINESTRING','POLYGON','MULTIPOLYGON')
      AND ST_CoveredBy(ST_Envelope(geom),ST_Expand($2::geometry,5))
      AND ST_XMin(geom)>=-180 AND ST_XMax(geom)<=180 AND ST_YMin(geom)>=-85 AND ST_YMax(geom)<=85) AS valides
    FROM (SELECT o.id, o.geom, o.geometrie_reparee FROM geodata_objets o
      WHERE o.couche_id = ANY($1::text[])
        AND o.geom && ST_Expand($4::geometry,10)
        AND CASE WHEN ST_Dimension(o.geom)=0 AND ST_XMax($4::geometry)-ST_XMin($4::geometry) <= 180
          THEN o.geom && $4::geometry
          ELSE ST_Transform(o.geom,$5::text) && $6::geometry END
      LIMIT $3) objets`,
    [couches, zone.emprise, BUDGET_GDE.objets + 1, zone.recherche, projection, geom]);
  exiger(stock.nombre <= BUDGET_GDE.objets && Number(stock.sommets) <= BUDGET_GDE.sommets, "budget");
  exiger(stock.couches === couches.length, "couche_vide");
  exiger(!stock.nombre || stock.valides, "geometrie");

  const { rows: [r] } = await db.query(`WITH entrees AS MATERIALIZED (
      SELECT o.couche_id, o.code, ST_Transform(o.geom,$2::text) AS g FROM geodata_objets o
      WHERE o.id = ANY($1::bigint[]) AND o.couche_id = ANY($6::text[])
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
    [stock.ids ?? [], projection, geom, BUDGET_GDE.sommets, BUDGET_GDE.octets / 2, couches]);
  exiger(r.nombre === stock.nombre && (!r.nombre || r.ok), "geometrie");
  exiger(r.valide !== false, "geometrie");
  const vide = r.sommets === null;
  exiger(vide || (Number(r.sommets) <= BUDGET_GDE.sommets && Number(r.taille) <= BUDGET_GDE.octets / 2), "budget");
  exiger(vide || Number.isFinite(r.couverture), "geometrie");
  return { moteur: zone.moteur as string, aireZoneM2: zone.aire as number,
    aireCouverteM2: stock.surface ? (vide ? 0 : r.couverture as number) : null,
    ...(stock.surface ? {} : { motifAire: "non évaluée", raison: "Aucune géométrie surfacique." }),
    objets: vide ? [] : r.objets as unknown[] };
}

/** B8. Par couche, nombre d'objets gardés en partie seulement : l'original dépasse de la zone. Simple lecture, à part du
 * résultat immuable (sa méthode et son empreinte ne changent pas). Les contacts ne sont pas des parties gardées. La marge
 * absorbe l'arrondi de l'intersection : 0,01 m ou m², ou un milliardième de la mesure si c'est plus. */
export async function compterCoupes(db: Executeur, projection: string, objets: unknown): Promise<Record<string, number>> {
  const { rows } = await db.query(`WITH parties AS (
      SELECT p."coucheId" AS couche_id, p.code, p."aireM2" AS aire, p."longueurM" AS longueur, p."wkbLocal" AS wkb
      FROM jsonb_to_recordset($1::jsonb) AS p("coucheId" text, code text, contact boolean, "aireM2" float8, "longueurM" float8, "wkbLocal" text)
      WHERE NOT p.contact
    ), mesures AS (
      SELECT p.*, o.geom, CASE WHEN p.aire IS NOT NULL THEN ST_Area(ST_Transform(o.geom,$2::text))
        WHEN p.longueur IS NOT NULL THEN ST_Length(ST_Transform(o.geom,$2::text)) END AS entiere
      FROM parties p JOIN geodata_objets o ON o.couche_id=p.couche_id AND o.code=p.code
    )
    SELECT couche_id, count(*)::int AS nombre FROM mesures
    WHERE CASE WHEN entiere IS NULL THEN ST_NPoints(ST_UnaryUnion(geom)) > ST_NPoints(ST_GeomFromWKB(decode(wkb,'hex')))
      ELSE entiere - coalesce(aire,longueur) > greatest(0.01, entiere * 1e-9) END
    GROUP BY couche_id ORDER BY couche_id COLLATE "C"`, [JSON.stringify(objets), projection]);
  return Object.fromEntries(rows.map(r => [r.couche_id as string, r.nombre as number]));
}
