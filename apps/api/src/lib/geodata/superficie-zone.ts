/**
 * Superficie d'une zone et couverture par une couche de polygones. La couverture est l'aire de l'**union** des
 * intersections : deux unités superposées ne la comptent qu'une fois, et toutes les unités y entrent, même au-delà de
 * la liste rendue. La somme des intersections ne sert qu'à dire l'aire comptée plusieurs fois.
 */
export const VERSION_METHODE_ANALYSE = "2";
export const UNITES_RENDUES_MAX = 5000;

/** $1 couche, $2 zone. Géométries de référence, aires ellipsoïdales. */
export const SQL_COUVERTURE_ZONE = `
  WITH parts AS (
    SELECT ST_CollectionExtract(ST_Intersection(o.geom, z.geom), 3) AS g
      FROM geodata_objets o, geodata_zones z WHERE z.id = $2 AND o.couche_id = $1 AND ST_Intersects(o.geom, z.geom)
  )
  SELECT count(*)::int AS unites, coalesce(ST_Area(ST_Union(g)::geography), 0) AS couverte, coalesce(sum(ST_Area(g::geography)), 0) AS somme FROM parts`;

export interface CouvertureZone {
  readonly unitesIntersectees: number;
  readonly aireHorsCouvertureM2: number;
  /** Aire comptée plus d'une fois dans la somme des unités ; 0 si aucune unité n'en recouvre une autre. */
  readonly aireSuperposeeM2: number;
}

/** Écart d'arrondi entre une union et une somme d'aires ellipsoïdales, relatif à la zone. */
const TOLERANCE = 1e-9;

export function couvertureZone(aireZone: number, l: { readonly unites: unknown; readonly couverte: unknown; readonly somme: unknown }): CouvertureZone {
  const couverte = Number(l.couverte), somme = Number(l.somme);
  const net = (v: number) => (v > aireZone * TOLERANCE ? v : 0);
  return { unitesIntersectees: Number(l.unites), aireHorsCouvertureM2: net(aireZone - couverte), aireSuperposeeM2: net(somme - couverte) };
}
