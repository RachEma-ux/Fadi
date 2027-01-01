/**
 * Dépôt des sites de projet (base dédiée `sites_*`, 27 novembre 2026). Un site appartient au compte qui l'a créé : toute
 * lecture et toute écriture filtrent sur `proprietaire_id`, jamais sur un identifiant reçu du client seul. La révision
 * attendue protège la sauvegarde (409 si périmée) ; la parcelle garde une ligne par révision qui l'a changée.
 */
import type { PoolClient, QueryResultRow } from "pg";
import {
  motifUniteParcelle,
  positionSite,
  OBSERVATIONS_SITE_VIDES,
  validerAltimetrie,
  validerObservations,
  validerParcelle,
  validerZone,
  type ContenuSite,
  type GenreLien,
  type LienSite,
  type MotifUniteParcelle,
  type PositionSite,
  type ZoneIndicative,
} from "@parcours/domain-model";
import { pool } from "../../db/client.js";
import { newId } from "../ids.js";
import { toWgs84 } from "../site-context.js";

export type Executeur = Pick<PoolClient, "query">;

async function requete<T extends QueryResultRow = Record<string, unknown>>(sql: string, valeurs: unknown[], ex: Executeur): Promise<T[]> {
  return (await ex.query<T>(sql, valeurs)).rows;
}

export async function transaction<T>(
  f: (client: PoolClient) => Promise<T>,
  { lectureSeule = false }: { lectureSeule?: boolean } = {},
): Promise<T> {
  const client = await pool.connect();
  try {
    if (lectureSeule) await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ, READ ONLY");
    else await client.query("BEGIN");
    const r = await f(client);
    await client.query("COMMIT");
    return r;
  } catch (e) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw e;
  } finally {
    client.release();
  }
}

export interface ResumeSite {
  readonly id: string;
  readonly nom: string;
  readonly nature: string | null;
  readonly lieu: string;
  readonly revision: number;
  readonly modifieLe: string;
}

export interface SiteLu extends ContenuSite {
  readonly id: string;
  readonly revision: number;
  readonly creeLe: string;
  readonly modifieLe: string;
  readonly liens: readonly LienSite[];
  /** Position calculée (jamais stockée) : contour converti, repère saisi ou centre de la zone indicative. */
  readonly position: PositionSite | null;
  readonly qualificationParcelle?: {
    readonly etat: "non évaluée";
    readonly motif: MotifUniteParcelle;
    readonly uniteRecue: string | null;
  };
}

const iso = (d: unknown) => (d instanceof Date ? d.toISOString() : String(d));
const resume = (l: Record<string, unknown>): ResumeSite => ({ id: String(l["id"]), nom: String(l["nom"]), nature: (l["nature"] as string | null) ?? null, lieu: String(l["lieu"] ?? ""), revision: Number(l["revision"]), modifieLe: iso(l["modifie_le"]) });

export async function listerSites(proprietaire: string, filtre: { genre: GenreLien; cible: string } | null, ex: Executeur = pool): Promise<ResumeSite[]> {
  const lignes = filtre
    ? await requete(`SELECT s.id, s.nom, s.nature, s.lieu, s.revision, s.modifie_le FROM sites_projet s JOIN sites_liens l ON l.site_id = s.id
        WHERE s.proprietaire_id = $1 AND l.genre = $2 AND l.cible = $3 ORDER BY s.modifie_le DESC, s.id LIMIT 500`, [proprietaire, filtre.genre, filtre.cible], ex)
    : await requete(`SELECT id, nom, nature, lieu, revision, modifie_le FROM sites_projet WHERE proprietaire_id = $1 ORDER BY modifie_le DESC, id LIMIT 500`, [proprietaire], ex);
  return lignes.map(resume);
}

/**
 * Zone relue : anneau extérieur, trous (anneaux intérieurs du Polygon) et trace (source, trous non portés), repassés par
 * `validerZone` ; une ligne abîmée perd sa zone plutôt que d'en inventer une (revue G2).
 */
function zoneDe(geojson: unknown, provenance: unknown, trace: unknown): ZoneIndicative | null {
  if (typeof geojson !== "string" || typeof provenance !== "string") return null;
  const g = JSON.parse(geojson) as { coordinates?: number[][][] };
  const [anneau, ...trous] = g.coordinates ?? [];
  if (!anneau) return null;
  const t = (trace && typeof trace === "object" ? trace : {}) as { source?: unknown; trousNonPortes?: unknown };
  const v = validerZone({
    anneau, provenance,
    ...(trous.length ? { trous } : {}),
    ...(t.trousNonPortes !== undefined ? { trousNonPortes: t.trousNonPortes } : {}),
    ...(t.source !== undefined ? { source: t.source } : {}),
  });
  return v.ok ? v.valeur : null;
}

export async function lireSite(proprietaire: string, id: string, ex: Executeur = pool): Promise<SiteLu | null> {
  const [s] = await requete(`SELECT id, nom, nature, lieu, revision, cree_le, modifie_le, ST_AsGeoJSON(zone) AS zone, zone_provenance, zone_trace FROM sites_projet WHERE id = $1 AND proprietaire_id = $2`, [id, proprietaire], ex);
  if (!s) return null;
  const [p] = await requete(`SELECT donnees FROM sites_parcelles WHERE site_id = $1 ORDER BY revision DESC LIMIT 1`, [id], ex);
  const [o] = await requete(`SELECT donnees FROM sites_observations WHERE site_id = $1`, [id], ex);
  const [a] = await requete(`SELECT donnees FROM sites_altimetrie WHERE site_id = $1`, [id], ex);
  const liens = await requete<{ genre: GenreLien; cible: string }>(`SELECT genre, cible FROM sites_liens WHERE site_id = $1 ORDER BY genre, cible`, [id], ex);
  // La cohérence des unités se décide à partir de la révision brute, indépendamment de sa lecture structurelle.
  const donneesParcelle = p?.["donnees"] ?? null;
  const parcelle = validerParcelle(donneesParcelle);
  const motif = motifUniteParcelle(donneesParcelle);
  const unite = (donneesParcelle as { units?: unknown } | null)?.units;
  const observations = validerObservations(o?.["donnees"] ?? null);
  const altimetrie = validerAltimetrie(a?.["donnees"] ?? null);
  const contenu: ContenuSite = {
    fiche: { nom: String(s["nom"]), nature: (s["nature"] as ContenuSite["fiche"]["nature"]) ?? null, lieu: String(s["lieu"] ?? "") },
    parcelle: parcelle.ok ? parcelle.valeur : null,
    observations: observations.ok ? observations.valeur : OBSERVATIONS_SITE_VIDES,
    altimetrie: altimetrie.ok ? altimetrie.valeur : null,
    zone: zoneDe(s["zone"], s["zone_provenance"], s["zone_trace"]),
  };
  return {
    id,
    revision: Number(s["revision"]),
    creeLe: iso(s["cree_le"]),
    modifieLe: iso(s["modifie_le"]),
    liens: liens.map((l) => ({ genre: l.genre, cible: l.cible })),
    ...contenu,
    position: positionSite(contenu, toWgs84),
    ...(motif ? { qualificationParcelle: { etat: "non évaluée", motif, uniteRecue: typeof unite === "string" ? unite : null } } : {}),
  };
}

// Revue G2 : les trous sont des anneaux intérieurs du Polygon (la surface PostGIS en tient compte).
const zoneSql = (z: ZoneIndicative | null) => (z ? JSON.stringify({ type: "Polygon", coordinates: [z.anneau, ...(z.trous ?? [])].map(fermer) }) : null);
/** Trace de la zone (source, trous non portés) ; `null` si elle n'en a pas. */
const traceSql = (z: ZoneIndicative | null) => {
  if (!z || (!z.source && !z.trousNonPortes)) return null;
  return JSON.stringify({ ...(z.source ? { source: z.source } : {}), ...(z.trousNonPortes ? { trousNonPortes: true } : {}) });
};
function fermer(a: readonly (readonly [number, number])[]): number[][] {
  const pts = a.map((p) => [p[0], p[1]]);
  const [p0, pn] = [pts[0]!, pts[pts.length - 1]!];
  return p0[0] === pn[0] && p0[1] === pn[1] ? pts : [...pts, [p0[0]!, p0[1]!]];
}

async function ecrireDetails(id: string, revision: number, c: ContenuSite, parcelleChangee: boolean, ex: Executeur) {
  if (parcelleChangee) await ex.query(`INSERT INTO sites_parcelles (site_id, revision, donnees) VALUES ($1, $2, $3)`, [id, revision, c.parcelle ? JSON.stringify(c.parcelle) : null]);
  await ex.query(`INSERT INTO sites_observations (site_id, donnees) VALUES ($1, $2) ON CONFLICT (site_id) DO UPDATE SET donnees = EXCLUDED.donnees, modifie_le = now()`, [id, JSON.stringify(c.observations)]);
  if (c.altimetrie) await ex.query(`INSERT INTO sites_altimetrie (site_id, donnees) VALUES ($1, $2) ON CONFLICT (site_id) DO UPDATE SET donnees = EXCLUDED.donnees, modifie_le = now()`, [id, JSON.stringify(c.altimetrie)]);
  else await ex.query(`DELETE FROM sites_altimetrie WHERE site_id = $1`, [id]);
}

export async function creerSite(proprietaire: string, c: ContenuSite, liens: readonly LienSite[], ex: Executeur): Promise<string> {
  const id = newId("site");
  await ex.query(
    `INSERT INTO sites_projet (id, proprietaire_id, nom, nature, lieu, zone, zone_provenance, zone_trace) VALUES ($1, $2, $3, $4, $5, ST_SetSRID(ST_GeomFromGeoJSON($6), 4326), $7, $8)`,
    [id, proprietaire, c.fiche.nom, c.fiche.nature, c.fiche.lieu, zoneSql(c.zone), c.zone?.provenance ?? null, traceSql(c.zone)],
  );
  await ecrireDetails(id, 1, c, c.parcelle !== null, ex);
  for (const l of liens) await lier(id, l, ex);
  return id;
}

/** Sauvegarde : la révision attendue et la parcelle précédente sont contrôlées sous le même verrou. */
export async function sauvegarderSite(
  proprietaire: string,
  id: string,
  revisionAttendue: number,
  c: ContenuSite,
  ex: Executeur,
  parcelleFournie = true,
): Promise<number | null | "conflit" | { motif: MotifUniteParcelle }> {
  const [actuel] = await requete(`SELECT revision FROM sites_projet WHERE id = $1 AND proprietaire_id = $2 FOR UPDATE`, [id, proprietaire], ex);
  if (!actuel) return null;
  if (Number(actuel["revision"]) !== revisionAttendue) return "conflit";
  const [p] = await requete(`SELECT donnees FROM sites_parcelles WHERE site_id = $1 ORDER BY revision DESC LIMIT 1`, [id], ex);
  const precedente = p?.["donnees"] ?? null;
  // L'omission d'un champ ne vaut pas retrait explicite d'une parcelle historique incohérente.
  const motif = parcelleFournie ? null : motifUniteParcelle(precedente);
  if (motif) return { motif };
  const revision = revisionAttendue + 1;
  await ex.query(
    `UPDATE sites_projet SET nom = $3, nature = $4, lieu = $5, zone = ST_SetSRID(ST_GeomFromGeoJSON($6), 4326), zone_provenance = $7, zone_trace = $9, revision = $8, modifie_le = now() WHERE id = $1 AND proprietaire_id = $2`,
    [id, proprietaire, c.fiche.nom, c.fiche.nature, c.fiche.lieu, zoneSql(c.zone), c.zone?.provenance ?? null, revision, traceSql(c.zone)],
  );
  // jsonb réordonne les clés : la parcelle relue repasse le contrôle avant d'être comparée (même forme, même ordre).
  const avant = validerParcelle(precedente);
  const changee = JSON.stringify(avant.ok ? avant.valeur : null) !== JSON.stringify(c.parcelle);
  await ecrireDetails(id, revision, c, changee, ex);
  return revision;
}

export async function lier(id: string, l: LienSite, ex: Executeur): Promise<void> {
  await ex.query(`INSERT INTO sites_liens (site_id, genre, cible) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`, [id, l.genre, l.cible]);
}

/**
 * Les rattachements d'une même cible (projet, Planche, zone) passent l'un après l'autre pour un compte : lus puis écrits
 * au même instant, ils donneraient deux sites pour un seul endroit. À prendre avant de lire le site déjà rattaché.
 */
export async function verrouillerCible(proprietaire: string, l: LienSite, ex: Executeur): Promise<void> {
  await ex.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [JSON.stringify(["sites_liens", proprietaire, l.genre, l.cible])]);
}

/** Une Planche, une zone ou un projet ne suit qu'un site à la fois pour un compte : son lien précédent est retiré. */
export async function lierSeul(proprietaire: string, id: string, l: LienSite, ex: Executeur): Promise<void> {
  await verrouillerCible(proprietaire, l, ex);
  await ex.query(`DELETE FROM sites_liens l USING sites_projet s WHERE l.site_id = s.id AND s.proprietaire_id = $1 AND l.genre = $2 AND l.cible = $3 AND l.site_id <> $4`, [proprietaire, l.genre, l.cible, id]);
  await lier(id, l, ex);
}

/** La cible ne suit plus aucun site de ce compte ; les sites restent dans la base. */
export async function delier(proprietaire: string, l: LienSite, ex: Executeur): Promise<void> {
  await ex.query(`DELETE FROM sites_liens l USING sites_projet s WHERE l.site_id = s.id AND s.proprietaire_id = $1 AND l.genre = $2 AND l.cible = $3`, [proprietaire, l.genre, l.cible]);
}

type ResultatRattachement =
  | { statut: "rattache"; site: SiteLu }
  | { statut: "revision-perimee"; revisionCourante: number; motif?: MotifUniteParcelle }
  | { statut: "parcelle-non-evaluee"; motif: MotifUniteParcelle }
  | null;

/** La révision et l’unité sont contrôlées avant de modifier le rattachement, sous le verrou des sauvegardes. */
export async function rattacherSite(
  proprietaire: string,
  id: string,
  lien: LienSite,
  revisionAttendue: number,
  ex: Executeur,
): Promise<ResultatRattachement> {
  const [actuel] = await requete<{ revision: number }>(
    "SELECT revision FROM sites_projet WHERE id = $1 AND proprietaire_id = $2 FOR UPDATE",
    [id, proprietaire], ex,
  );
  if (!actuel) return null;
  const [parcelle] = await requete(
    "SELECT donnees FROM sites_parcelles WHERE site_id = $1 ORDER BY revision DESC LIMIT 1",
    [id], ex,
  );
  const motif = motifUniteParcelle(parcelle?.["donnees"]);
  if (actuel.revision !== revisionAttendue) {
    return { statut: "revision-perimee", revisionCourante: actuel.revision, ...(motif ? { motif } : {}) };
  }
  if (motif) return { statut: "parcelle-non-evaluee", motif };
  await lierSeul(proprietaire, id, lien, ex);
  const site = await lireSite(proprietaire, id, ex);
  return site && { statut: "rattache", site };
}

export async function archiverFichier(id: string, nom: string, type: string, contenu: Buffer, ex: Executeur): Promise<void> {
  await ex.query(`INSERT INTO sites_fichiers (id, site_id, nom, type, taille, contenu) VALUES ($1, $2, $3, $4, $5, $6)`, [newId("sitefic"), id, nom.slice(0, 200) || "site.json", type.slice(0, 120), contenu.length, contenu]);
}
