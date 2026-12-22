/**
 * Superficie d'une zone et couverture par une couche de polygones. Le vide et la superposition sont mesurés **sur leur
 * propre géométrie**, jamais par différence de deux grandes aires : un bord droit n'a pas la même aire ellipsoïdale
 * selon le nombre de sommets posés dessus, et une jonction en T suffisait à annoncer un trou et un recouvrement qui
 * n'existent pas. Toutes les unités y entrent, même au-delà de la liste rendue.
 *
 * - hors couverture : aire de la zone privée de l'union des unités ;
 * - superposée : pour chaque unité, aire déjà occupée par une unité d'identifiant plus petit. Une surface couverte
 *   trois fois compte donc deux fois, comme dans la somme des unités.
 *
 * Les trois surfaces sont prises sur des bords densifiés au même pas : le bord reste la droite tracée sur la carte, en
 * longitude et latitude, qu'il porte ou non le sommet d'une unité voisine.
 */
export const VERSION_METHODE_ANALYSE = "2";
export const UNITES_RENDUES_MAX = 5000;

/** Pas de densification : un millième de la plus grande dimension, en degrés ; jamais nul, même pour un point. */
const pasDe = (g: string) => `greatest((ST_XMax(${g}) - ST_XMin(${g})) / 1000, (ST_YMax(${g}) - ST_YMin(${g})) / 1000, 1e-9)`;
/** Aire ellipsoïdale des bords droits en longitude et latitude, densifiés au pas donné (celui de la zone par défaut). */
const aire = (g: string, pas: string) => `ST_Area(ST_Segmentize(${g}, ${pas})::geography)`;
export const SQL_AIRE_ZONE = aire("geom", pasDe("geom"));
export const SQL_AIRE_INTERSECTION = aire("ST_Intersection(o.geom, z.geom)", pasDe("z.geom"));
/** Une unité peut dépasser largement la zone : jamais plus de mille pas sur sa plus grande dimension. */
export const SQL_AIRE_UNITE = aire("o.geom", `greatest(${pasDe("z.geom")}, ${pasDe("o.geom")})`);

/**
 * Morceaux de surface de `g`, sans les éclats plus minces qu'un dixième de micromètre (1e-12 degré) : ils ne viennent
 * que de l'arrondi des coordonnées. Le critère est l'épaisseur, jamais la surface : un vrai trou est toujours compté.
 */
const aireSansEclat = (g: string, pas: string) =>
  `(SELECT coalesce(sum(${aire("d.geom", pas)}), 0) FROM ST_Dump(ST_CollectionExtract(${g}, 3)) d WHERE ST_Area(d.geom) > 1e-12 * ST_Perimeter(d.geom))`;

/** $1 couche, $2 zone. Géométries de référence, aires ellipsoïdales. */
export const SQL_COUVERTURE_ZONE = `
  WITH parts AS MATERIALIZED (
    SELECT o.id, o.geom AS entiere, z.geom AS zone, ST_CollectionExtract(ST_Intersection(o.geom, z.geom), 3) AS g
      FROM geodata_objets o, geodata_zones z WHERE z.id = $2 AND o.couche_id = $1 AND ST_Intersects(o.geom, z.geom)
  ), reunion AS (SELECT count(*)::int AS unites, ST_Union(g) AS g FROM parts)
  SELECT r.unites,
    CASE WHEN r.g IS NULL OR ST_IsEmpty(r.g) THEN ${aire("z.geom", pasDe("z.geom"))}
         ELSE ${aireSansEclat("ST_Difference(z.geom, r.g)", pasDe("z.geom"))} END AS hors,
    (SELECT coalesce(sum(${aireSansEclat("ST_Intersection(p.g, avant.g)", pasDe("p.zone"))}), 0)
       FROM parts p CROSS JOIN LATERAL (
         SELECT ST_Union(ST_CollectionExtract(ST_Intersection(a.geom, p.zone), 3)) AS g FROM geodata_objets a
          WHERE a.couche_id = $1 AND a.id < p.id AND ST_Intersects(a.geom, p.entiere) AND NOT ST_Touches(a.geom, p.entiere)
       ) avant WHERE avant.g IS NOT NULL) AS superposee
    FROM geodata_zones z, reunion r WHERE z.id = $2`;

export interface CouvertureZone {
  readonly unitesIntersectees: number;
  readonly aireHorsCouvertureM2: number;
  /** Aire comptée plus d'une fois dans la somme des unités ; 0 si aucune unité n'en recouvre une autre. */
  readonly aireSuperposeeM2: number;
}

export function couvertureZone(l: { readonly unites: unknown; readonly hors: unknown; readonly superposee: unknown }): CouvertureZone {
  return { unitesIntersectees: Number(l.unites), aireHorsCouvertureM2: Number(l.hors), aireSuperposeeM2: Number(l.superposee) };
}
