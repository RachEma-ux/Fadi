/**
 * Fiches « isochrones » et « accessibilité ». Elles ne se calculent que sur demande : la personne choisit un réseau publié, un mode,
 * une durée et, si le réseau ne porte pas ses temps de parcours, une vitesse. Aucune valeur n'est proposée. Le départ est le nœud du
 * réseau le plus proche d'un point intérieur à la zone. Un équipement ne compte que si sa source nomme son nœud d'accès sur ce réseau.
 */
import { MOTIF_DEMANDE_RESEAU, nonEvalue, rubrique, type ResultatAnalyse, type RubriqueAnalyse, type SourceAnalyse } from "@parcours/geodata-model";
import { isochroneNoeuds } from "../mobilite.js";
import type { Executeur } from "../terrain/services.js";
import { champsReseau, type ModeAcces } from "../trajets-acces.js";
import { ferme, surLaZone, type Lecture, type Producteur } from "./contrat.js";
import { piecesAttendues } from "./sans-resultat.js";
import { COLONNES_COUCHE, enCouche, SQL_COUCHES_MESURABLES, type LigneCouche } from "./couches-publiees.js";

/** Tronçons lus au plus : au-delà, le calcul est refusé en entier. */
export const TRONCONS_MAX = 20_000;
export const MOTIFS_RESEAU = {
  demande: MOTIF_DEMANDE_RESEAU,
  aucun: "Aucun réseau publié et autorisé ne touche la zone.",
  choix: "Ce réseau n’est plus disponible pour cette zone.",
  mode: "Le réseau n’a aucun tronçon pour ce mode.",
  vitesse: "Ce réseau ne porte pas ses temps de parcours : donnez une vitesse.",
  incomplet: "Le réseau a des tronçons sans nœud ou sans temps de parcours.",
  morceaux: "Le réseau a des tronçons en plusieurs morceaux séparés.",
  taille: "Le réseau est trop grand pour être parcouru à la demande.",
  equipements: "Aucune source d’équipements ne nomme ses accès sur ce réseau.",
} as const;
const NOTES = {
  depart: "Départ au nœud du réseau le plus proche d’un point à l’intérieur de la zone.",
  reseau: "Seuls les tronçons et les sens décrits par le réseau sont suivis.",
  acces: "Seuls les équipements dont la source nomme le nœud d’accès sont comptés.",
} as const;

export interface DemandeReseau { readonly reseau: string; readonly mode: ModeAcces; readonly minutes: number; readonly vitesseKmh: number | null }
export interface ReseauChoisissable { readonly id: string; readonly nom: string; readonly modes: readonly ModeAcces[]; readonly durees: boolean }

/** Réseaux publiés dont l'étendue touche la zone, avec les modes qu'ils décrivent. */
export async function reseauxDeLaZone(ex: Executeur, geo: string): Promise<ReseauChoisissable[]> {
  const { rows } = await ex.query<ReseauChoisissable>(`SELECT c.id, concat_ws(', ', s.titre, v.libelle) AS nom, c.proprietes_exposees ? 'duree_s' AS durees, m.modes
    ${SQL_COUCHES_MESURABLES}
    CROSS JOIN LATERAL (SELECT array_agg(DISTINCT o.proprietes->>'mode' ORDER BY o.proprietes->>'mode') AS modes FROM geodata_objets o
      WHERE o.couche_id = c.id AND o.proprietes->>'mode' IN ('marche', 'velo', 'voiture', 'pmr')) m
    WHERE c.type_geometrie = 'ligne' AND c.proprietes_exposees ?& $2::text[] AND ST_Intersects(c.emprise, z.geom) AND m.modes IS NOT NULL
    ORDER BY nom, c.id`, [geo, champsReseau]);
  return rows;
}

export interface Troncon { readonly a: string | null; readonly b: string | null; readonly metres: number; readonly duree: number | null; readonly loinA: number; readonly loinB: number }
export interface Parcours { readonly noeuds: ReadonlySet<string>; readonly metres: number; readonly loin: number }

/**
 * Réseau atteint depuis `depart` en `secondes`. Un tronçon entamé compte pour sa part parcourue ; décrit dans les deux sens, il n'est
 * compté qu'une fois. Un tronçon incomplet refuse le calcul entier.
 */
export function parcourir(troncons: readonly Troncon[], depart: string, secondes: number, vitesseKmh: number | null): Parcours | null {
  const lus = troncons.map((t) => ({ ...t, ms: Math.round(1000 * (vitesseKmh === null ? t.duree ?? NaN : t.metres / (vitesseKmh / 3.6))) }));
  if (lus.some((t) => !t.a || !t.b || !(t.metres > 0) || !(t.ms > 0))) return null;
  const temps = isochroneNoeuds(lus.map((t) => ({ de: t.a!, vers: t.b!, duree: t.ms })), depart, 0, secondes * 1000);
  if (!temps) return null;
  const parts = new Map<string, { metres: number; sens: Map<string, number> }>();
  let loin = 0;
  for (const t of lus) {
    const de = temps.get(t.a!);
    if (de === undefined) continue;
    loin = Math.max(loin, t.loinA, temps.has(t.b!) ? t.loinB : 0);
    // Deux tronçons de même longueur entre les mêmes nœuds sont les deux sens d'une même voie.
    const cle = JSON.stringify([...[t.a, t.b].sort(), Math.round(t.metres * 10)]);
    const p = parts.get(cle) ?? { metres: t.metres, sens: new Map<string, number>() };
    p.sens.set(t.a!, Math.max(p.sens.get(t.a!) ?? 0, Math.min(1, (secondes * 1000 - de) / t.ms)));
    parts.set(cle, p);
  }
  const metres = [...parts.values()].reduce((s, p) => s + p.metres * Math.min(1, [...p.sens.values()].reduce((x, y) => x + y, 0)), 0);
  return { noeuds: new Set(temps.keys()), metres, loin };
}

/**
 * Tronçons d'un mode ($1 couche, $2 mode), chacun en une seule ligne orientée. Un tronçon en plusieurs parties (MultiLineString) est
 * suivi dans l'ordre de ses parties quand chacune commence où finit la précédente. Sinon `ligne` est nulle : aucun raccord n'est supposé.
 */
const SQL_LIGNES = `SELECT proprietes, geom, CASE GeometryType(geom) WHEN 'LINESTRING' THEN CASE WHEN NOT ST_IsEmpty(geom) THEN geom END
    WHEN 'MULTILINESTRING' THEN (SELECT CASE WHEN bool_and(suite) THEN ST_MakeLine(partie ORDER BY rang) END FROM (
      SELECT d.geom AS partie, d.path[1] AS rang, coalesce(ST_Equals(lag(ST_EndPoint(d.geom)) OVER (ORDER BY d.path[1]), ST_StartPoint(d.geom)), true) AS suite
      FROM ST_Dump(geodata_objets.geom) d) parties) END AS ligne
  FROM geodata_objets WHERE couche_id = $1 AND proprietes->>'mode' = $2`;

interface Depart { morceles: number; noeud: string | null; lon: number; lat: number; distance: number }
/** Nœud du mode le plus proche de ($3, $4), et nombre de tronçons dont le tracé n'est pas continu. */
async function lireDepart(ex: Executeur, d: DemandeReseau, lon: number, lat: number): Promise<Depart> {
  const { rows: [r] } = await ex.query<Depart>(`WITH l AS MATERIALIZED (${SQL_LIGNES}),
    e AS (SELECT proprietes->>'noeud_depart' AS noeud, ST_StartPoint(ligne) AS p FROM l UNION ALL SELECT proprietes->>'noeud_arrivee', ST_EndPoint(ligne) FROM l),
    n AS (SELECT noeud, ST_X(p) AS lon, ST_Y(p) AS lat, ST_Distance(p::geography, ST_SetSRID(ST_MakePoint($3, $4), 4326)::geography) AS distance
      FROM e WHERE noeud <> '' AND p IS NOT NULL ORDER BY distance, noeud LIMIT 1)
    SELECT m.morceles, n.* FROM (SELECT count(*) FILTER (WHERE ligne IS NULL)::int AS morceles FROM l) m LEFT JOIN n ON true`, [d.reseau, d.mode, lon, lat]);
  return r!;
}

async function lireTroncons(ex: Executeur, d: DemandeReseau, lon: number, lat: number, durees: boolean): Promise<Troncon[]> {
  // Avec une vitesse, aucun tronçon hors du rayon parcouru en ligne droite ne peut être atteint.
  const rayon = durees ? null : d.minutes * 60 * (d.vitesseKmh! / 3.6);
  const { rows } = await ex.query<Troncon>(`WITH d AS (SELECT ST_SetSRID(ST_MakePoint($3, $4), 4326)::geography AS p), l AS (${SQL_LIGNES})
    SELECT nullif(proprietes->>'noeud_depart', '') AS a, nullif(proprietes->>'noeud_arrivee', '') AS b, ST_Length(ligne::geography) AS metres,
      CASE WHEN jsonb_typeof(proprietes->'duree_s') = 'number' THEN (proprietes->>'duree_s')::float8 END AS duree,
      ST_Distance(ST_StartPoint(ligne)::geography, d.p) AS "loinA", ST_Distance(ST_EndPoint(ligne)::geography, d.p) AS "loinB"
    FROM l CROSS JOIN d WHERE ($5::float8 IS NULL OR ST_DWithin(geom::geography, d.p, $5)) LIMIT $6`, [d.reseau, d.mode, lon, lat, rayon, TRONCONS_MAX + 1]);
  return rows;
}

interface Acces { categorie: string; noeud: string; couche: string }
/** Équipements dont la source publiée nomme le nœud d'accès sur ce réseau. */
async function lireAcces(ex: Executeur, geo: string, reseau: string) {
  const { rows: couches } = await ex.query<LigneCouche>(`SELECT ${COLONNES_COUCHE} ${SQL_COUCHES_MESURABLES} WHERE c.type_geometrie = 'point' AND c.proprietes_exposees ?& ARRAY['categorie', 'noeud_acces', 'couche_reseau']`, [geo]);
  const { rows } = await ex.query<Acces>(`SELECT btrim(proprietes->>'categorie') AS categorie, proprietes->>'noeud_acces' AS noeud, couche_id AS couche FROM geodata_objets
    WHERE couche_id = ANY($1::text[]) AND proprietes->>'couche_reseau' = $2 AND btrim(proprietes->>'categorie') <> '' AND proprietes->>'noeud_acces' <> ''
    ORDER BY 1`, [couches.map((c) => c.id), reseau]);
  return { rows, sources: new Map(couches.map((c) => [c.id, enCouche(c).source])) };
}

const ANALYSES = { isochrones: "reseau-atteint-duree", "accessibilité": "equipements-atteints-duree" } as const;
export type AnalyseReseau = keyof typeof ANALYSES;
const declaration = (analyse: AnalyseReseau) => ({ analyse, methode: { id: ANALYSES[analyse], version: "1" }, droits: ["calcul"] }) as const;

/** Calcul demandé par la personne ; toute donnée qui manque ferme la fiche avec son motif. */
export async function calculerReseau(l: Lecture, analyse: AnalyseReseau, d: DemandeReseau): Promise<ResultatAnalyse> {
  const p = declaration(analyse), non = (motif: string) => ferme(analyse, motif);
  const reseau = (await reseauxDeLaZone(l.ex, l.zone.geo)).find((r) => r.id === d.reseau);
  if (!reseau) return non(MOTIFS_RESEAU.choix);
  if (!reseau.modes.includes(d.mode)) return non(MOTIFS_RESEAU.mode);
  if (!reseau.durees && d.vitesseKmh === null) return non(MOTIFS_RESEAU.vitesse);
  const { rows: [c] } = await l.ex.query<LigneCouche & { lon: number; lat: number }>(`SELECT ${COLONNES_COUCHE},
      ST_X(ST_PointOnSurface(z.geom)) AS lon, ST_Y(ST_PointOnSurface(z.geom)) AS lat
    ${SQL_COUCHES_MESURABLES} WHERE c.id = $2`, [l.zone.geo, d.reseau]);
  if (!c) return non(MOTIFS_RESEAU.choix);
  const depart = await lireDepart(l.ex, d, c.lon, c.lat);
  if (depart.morceles) return non(MOTIFS_RESEAU.morceaux);
  if (!depart.noeud) return non(MOTIFS_RESEAU.incomplet);
  const troncons = await lireTroncons(l.ex, d, depart.lon, depart.lat, reseau.durees);
  if (troncons.length > TRONCONS_MAX) return non(MOTIFS_RESEAU.taille);
  const atteint = parcourir(troncons, depart.noeud, d.minutes * 60, reseau.durees ? null : d.vitesseKmh);
  if (!atteint) return non(MOTIFS_RESEAU.incomplet);
  const { rows: acces, sources } = await lireAcces(l.ex, l.zone.geo, d.reseau);
  const duReseau = enCouche(c).source, notes = [NOTES.depart, NOTES.reseau];
  const r = (id: string, v: number, unite: string | null, s: readonly SourceAnalyse[] = [duReseau], n: readonly string[] = notes) => rubrique(id, v, unite, s, MOTIFS_RESEAU.incomplet, n);
  /** Équipements atteints, puis tous ceux que les sources rattachent au réseau. */
  const compte = (liste: readonly Acces[]): RubriqueAnalyse[] => {
    const s = [duReseau, ...new Set(liste.map((a) => sources.get(a.couche)!))], n = [...notes, NOTES.acces];
    return [r("equipements-atteints", liste.filter((a) => atteint.noeuds.has(a.noeud)).length, null, s, n), r("equipements-rattaches", liste.length, null, s, n)];
  };
  const equipements = acces.length ? compte(acces) : [nonEvalue("equipements-atteints", MOTIFS_RESEAU.equipements)];
  // Le résultat part d'un point : il ne mesure pas le contour de la zone.
  const duPoint = (rubriques: RubriqueAnalyse[]): ResultatAnalyse => ({ ...surLaZone(p, l.zone, rubriques), portee: { genre: "point", lon: c.lon, lat: c.lat } });
  if (analyse === "isochrones") {
    return duPoint([r("reseau-atteint", atteint.metres, "m"), r("noeud-loin", atteint.loin, "m"), ...equipements, r("depart-distance", depart.distance, "m")]);
  }
  if (!acces.length) return non(MOTIFS_RESEAU.equipements);
  const categories = [...new Set(acces.map((a) => a.categorie))];
  return duPoint([...categories.flatMap((objet) => compte(acces.filter((a) => a.categorie === objet)).map((x) => ({ ...x, objet }))),
    ...equipements, r("depart-distance", depart.distance, "m")]);
}

const enAttente = (analyse: AnalyseReseau): Producteur => ({
  ...declaration(analyse),
  lire: async (l) => (await reseauxDeLaZone(l.ex, l.zone.geo)).length ? ferme(analyse, MOTIFS_RESEAU.demande)
    : ferme(analyse, MOTIFS_RESEAU.aucun, await piecesAttendues(l.ex, ["MA-ROAD", "GL-OSM"])),
});
export const isochrones = enAttente("isochrones"), accessibilite = enAttente("accessibilité");
