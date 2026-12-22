// Studio 05, ASP-L08. Profil lu dans les propriétés publiées par le producteur : chaque objet du réseau est un arc
// orienté pour un mode. Plus court chemin (Dijkstra) en longueur géodésique des arcs ou en durée `duree_s` ; une
// extraction de plus de `limiteArcs` arcs est refusée en entier, jamais tronquée.
export type ModeAcces = "marche" | "velo" | "voiture" | "pmr";
export type MethodeAcces = "distance-reseau" | "temps-reseau";
export const limiteArcs = 2000;
/**
 * Requêtes PostGIS de la route (partagées avec le témoin DB-3 `geodata-trajets-acces-postgis`).
 * $1 couche, $2 code, $3/$4 longitude/latitude du départ direct (ou NULL).
 */
export const SQL_EQUIPEMENT = `SELECT nom, proprietes, CASE WHEN $3::float8 IS NOT NULL THEN
    ST_Distance(geom::geography, ST_SetSRID(ST_MakePoint($3,$4),4326)::geography) END AS distance
  FROM geodata_objets WHERE couche_id=$1 AND code=$2 AND GeometryType(geom)='POINT' AND NOT ST_IsEmpty(geom)`;
/**
 * Relecture (P2) : nœud du réseau le plus proche de la position du site (extrémités des arcs du mode), et présence du
 * nœud demandé. $1 couche, $2 mode, $3/$4 longitude/latitude du site, $5 nœud demandé.
 */
export const SQL_NOEUD_DEPART = `WITH extremites AS (
       SELECT proprietes->>'noeud_depart' AS noeud, ST_StartPoint(geom) AS pt FROM geodata_objets
       WHERE couche_id=$1 AND proprietes->>'mode'=$2 AND GeometryType(geom)='LINESTRING' AND NOT ST_IsEmpty(geom)
       UNION ALL
       SELECT proprietes->>'noeud_arrivee', ST_EndPoint(geom) FROM geodata_objets
       WHERE couche_id=$1 AND proprietes->>'mode'=$2 AND GeometryType(geom)='LINESTRING' AND NOT ST_IsEmpty(geom))
     SELECT noeud, bool_or(noeud = $5) OVER () AS depart_present,
       ST_Distance(pt::geography, ST_SetSRID(ST_MakePoint($3,$4),4326)::geography) AS distance
     FROM extremites WHERE noeud IS NOT NULL AND noeud <> '' ORDER BY distance, noeud LIMIT 1`;
/** Arcs du mode ($1 couche, $2 mode, $3 limite + 1). */
export const SQL_ARCS = `SELECT proprietes->>'noeud_depart' AS noeud_depart, proprietes->>'noeud_arrivee' AS noeud_arrivee,
     proprietes->>'mode' AS mode, CASE WHEN GeometryType(geom)='LINESTRING' AND NOT ST_IsEmpty(geom) THEN proprietes->'duree_s' END AS duree_s,
     CASE WHEN GeometryType(geom)='LINESTRING' THEN ST_Length(geom::geography) END AS metres
     FROM geodata_objets WHERE couche_id=$1 AND proprietes->>'mode'=$2 LIMIT $3`;
export const champsEquipement = ["categorie", "portee_service"] as const;
export const champsReseau = ["noeud_depart", "noeud_arrivee", "mode"] as const;

export function calculerTrajet(arcs: Record<string, unknown>[], depart: string, arrivee: string, mode: ModeAcces, methode: MethodeAcces) {
  if (arcs.length > limiteArcs) return { motif: "reseau-trop-grand" } as const;
  const voisins = new Map<string, { destination: string; cout: number }[]>();
  const noeuds = new Set<string>();
  for (const arc of arcs) {
    if (arc.mode !== mode) continue;
    const a = arc.noeud_depart, b = arc.noeud_arrivee;
    const cout = methode === "temps-reseau" ? arc.duree_s : arc.metres;
    if (typeof a !== "string" || !a || typeof b !== "string" || !b || typeof cout !== "number" || !Number.isFinite(cout) || cout <= 0) {
      return { motif: "impedance-incomplete" } as const;
    }
    noeuds.add(a);
    noeuds.add(b);
    const liste = voisins.get(a) ?? [];
    liste.push({ destination: b, cout });
    voisins.set(a, liste);
  }
  if (!noeuds.has(depart) || !noeuds.has(arrivee)) return { motif: "acces-non-reference" } as const;
  const ouverts = new Map([[depart, 0]]);
  const traites = new Set<string>();
  while (ouverts.size) {
    let actuel = "", minimum = Infinity;
    for (const [id, cout] of ouverts) {
      if (cout < minimum) { actuel = id; minimum = cout; }
    }
    if (actuel === arrivee) return { valeur: minimum, unite: methode === "temps-reseau" ? "s" : "m" } as const;
    ouverts.delete(actuel);
    traites.add(actuel);
    for (const { destination, cout } of voisins.get(actuel) ?? []) {
      const candidat = minimum + cout;
      if (!traites.has(destination) && candidat < (ouverts.get(destination) ?? Infinity)) ouverts.set(destination, candidat);
    }
  }
  return { motif: "sans-chemin" } as const;
}
