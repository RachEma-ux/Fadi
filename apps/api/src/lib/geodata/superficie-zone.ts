/**
 * Superficie d'une zone et couverture par une couche de polygones, en une seule passe : chaque unité est découpée une
 * fois par la zone, puis réunie une fois aux autres. Toutes les unités y entrent, même au-delà de la liste rendue.
 *
 * - hors couverture : aire de la zone privée de l'union des unités, mesurée sur sa propre géométrie ;
 * - superposée : somme des unités moins leur union. Une surface couverte trois fois compte donc deux fois.
 *
 * Toutes les surfaces sont prises sur des bords densifiés au même pas : le bord reste la droite tracée sur la carte, en
 * longitude et latitude, qu'il porte ou non le sommet d'une unité voisine. Qu'il y ait superposition ou non se juge sur
 * les aires planes, exactement additives : un pavage à jonctions en T donne zéro.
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

/**
 * Un excès plan plus mince que ceci (en degrés, rapporté au périmètre des unités) vient de l'arrondi des coordonnées.
 * Mesuré sur des pavages exacts de 1 à 800 km, droits ou inclinés, jusqu'à 10 000 unités : moins de 1e-15.
 */
const EPAISSEUR_ARRONDI = "1e-14";

/** $1 couche, $2 zone, $3 somme des aires d'intersection de toutes les unités (déjà calculée avec leur liste). */
export const SQL_COUVERTURE_ZONE = `
  WITH parts AS MATERIALIZED (
    SELECT ST_CollectionExtract(ST_Intersection(o.geom, z.geom), 3) AS g
      FROM geodata_objets o, geodata_zones z WHERE z.id = $2 AND o.couche_id = $1 AND ST_Intersects(o.geom, z.geom)
  ), reunion AS MATERIALIZED (
    SELECT count(*)::int AS unites, ST_Union(g) AS g, sum(ST_Area(g)) AS plane, sum(ST_Perimeter(g)) AS tour FROM parts
  )
  SELECT r.unites,
    CASE WHEN r.g IS NULL OR ST_IsEmpty(r.g) THEN ${aire("z.geom", pasDe("z.geom"))}
         ELSE ${aireSansEclat("ST_Difference(z.geom, r.g)", pasDe("z.geom"))} END AS hors,
    CASE WHEN r.g IS NULL OR r.plane - ST_Area(r.g) <= ${EPAISSEUR_ARRONDI} * r.tour THEN 0
         ELSE greatest(0, $3::float8 - ${aire("r.g", pasDe("z.geom"))}) END AS superposee
    FROM geodata_zones z, reunion r WHERE z.id = $2`;

export interface CouvertureZone {
  readonly unitesIntersectees: number;
  /** `null` : non évaluée, le calcul a dépassé son délai. */
  readonly aireHorsCouvertureM2: number | null;
  /** Aire comptée plus d'une fois dans la somme des unités ; 0 si aucune unité n'en recouvre une autre ; `null` : non évaluée. */
  readonly aireSuperposeeM2: number | null;
}

export function couvertureZone(l: { readonly unites: unknown; readonly hors: unknown; readonly superposee: unknown }): CouvertureZone {
  return { unitesIntersectees: Number(l.unites), aireHorsCouvertureM2: Number(l.hors), aireSuperposeeM2: Number(l.superposee) };
}
