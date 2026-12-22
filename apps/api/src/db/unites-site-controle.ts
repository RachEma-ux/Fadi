import "dotenv/config";
import { Pool } from "pg";

/**
 * Comptage avant la correction des unités du site de projet : parcelles dont l'unité contredit leur système en mètres
 * (EPSG:26191, EPSG:2154), dans les sites de projet et à l'étape 01, et études Studio 05 dont la configuration porte un
 * champ étranger à son format. Des nombres seulement : ni nom, ni identifiant, ni coordonnée. Rien n'est modifié, la
 * connexion est en lecture seule.
 *
 *   npm run unites:controle -w apps/api        (serveur : node apps/api/dist/unites-site-controle.js)
 *
 * Code de sortie : 0 si tout a été compté, 2 sinon. Un nombre non nul n'est pas une panne.
 */
export const CATEGORIES = ["absent", "vide", "blanc", "ft", "deg", "autres", "corrige", "retrait"] as const;
type Categorie = (typeof CATEGORIES)[number];

/** Espaces retirés par `String.trim()`, quelle que soit la locale de PostgreSQL. */
const ESPACES = "\t\n\v\f\r \u00a0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200a\u2028\u2029\u202f\u205f\u3000\ufeff";
const categorieDe = (donnees: string) => `CASE
    WHEN ${donnees}->'units' IS NULL OR ${donnees}->'units' = 'null'::jsonb THEN 'absent'
    WHEN ${donnees}->'units' = '""'::jsonb THEN 'vide'
    WHEN jsonb_typeof(${donnees}->'units') = 'string' AND btrim(${donnees}->>'units', $1) = '' THEN 'blanc'
    WHEN ${donnees}->'units' = '"ft"'::jsonb THEN 'ft'
    WHEN ${donnees}->'units' = '"deg"'::jsonb THEN 'deg'
    WHEN ${donnees}->'units' = '"m"'::jsonb THEN 'm'
    ELSE 'autres' END`;
const enMetres = (donnees: string) => `btrim(${donnees}->>'crs', $1) IN ('EPSG:26191', 'EPSG:2154')`;

/** Sites : dernière révision concernée ; « corrigé » : revenu au mètre ; « retrait » : parcelle retirée ensuite. */
const SITES = `WITH revisions AS (
    SELECT site_id, revision, CASE
        WHEN donnees IS NULL AND lag(${enMetres("donnees")}) OVER (PARTITION BY site_id ORDER BY revision) THEN 'retrait'
        WHEN ${enMetres("donnees")} IS NOT TRUE THEN NULL
        ELSE ${categorieDe("donnees")} END AS categorie
      FROM sites_parcelles
  ), dernieres AS (
    SELECT DISTINCT ON (site_id) site_id, categorie, bool_or(categorie NOT IN ('m', 'retrait')) OVER (PARTITION BY site_id) AS incoherente
      FROM revisions WHERE categorie IS NOT NULL ORDER BY site_id, revision DESC
  )
  SELECT CASE WHEN categorie = 'm' THEN 'corrige' ELSE categorie END AS categorie, count(*)::int AS nombre
    FROM dernieres WHERE categorie <> 'm' OR incoherente GROUP BY 1`;
const ETUDES = `SELECT count(*)::int AS revisions, count(DISTINCT etude_id)::int AS etudes FROM studio05_etudes_versions
   WHERE configuration->>'schema' = 'studio05-brouillon/1' AND configuration ? 'contexteSite'`;
/** Étape 01 : parcelle courante du modèle, unité gardée telle quelle ; ses versions passées ne sont pas gardées, donc ni « corrigé » ni « retrait ». */
const ETAPE_01 = `SELECT categorie, count(*)::int AS nombre FROM (
    SELECT ${categorieDe("(parcelle->'champs')")} AS categorie FROM atelier_site
     WHERE jsonb_typeof(parcelle) = 'object' AND ${enMetres("parcelle")}) c WHERE categorie <> 'm' GROUP BY 1`;

export type Comptes = Readonly<Partial<Record<Categorie, number>>>;
export interface Releve { readonly sites: Comptes; readonly etape01: Comptes; readonly etudes: { readonly revisions: number; readonly etudes: number } }
type Lecteur = { query(sql: string, valeurs?: unknown[]): Promise<{ rows: unknown[] }> };

export async function relever(q: Lecteur): Promise<Releve> {
  const comptes = async (sql: string): Promise<Comptes> => Object.fromEntries(((await q.query(sql, [ESPACES])).rows as { categorie: Categorie; nombre: number }[]).map((l) => [l.categorie, l.nombre]));
  const sites = await comptes(SITES), etape01 = await comptes(ETAPE_01);
  return { sites, etape01, etudes: (await q.query(ETUDES)).rows[0] as Releve["etudes"] };
}

const LIBELLES: Record<Categorie, string> = {
  absent: "unité absente", vide: "unité vide", blanc: "unité faite d’espaces", ft: "pieds", deg: "degrés", autres: "autre unité",
  corrige: "revenue au mètre après une incohérence", retrait: "parcelle retirée depuis",
};
/** Une ligne par comptage, sans aucune donnée des projets. */
export function direReleve(r: Releve): string[] {
  const dire = (titre: string, c: Comptes) => {
    const presentes = CATEGORIES.filter((k) => c[k]);
    return `${titre} : ${presentes.length ? presentes.map((k) => `${c[k]} ${LIBELLES[k]}`).join(", ") : "aucune incohérence"}.`;
  };
  return [
    dire("Parcelles des sites de projet en EPSG:26191 ou EPSG:2154", r.sites),
    dire("Parcelles de l’étape 01 en EPSG:26191 ou EPSG:2154", r.etape01),
    `Études Studio 05 hors contrat : ${r.etudes.etudes}, en ${r.etudes.revisions} révision${r.etudes.revisions > 1 ? "s" : ""}.`,
    "Dans un site de projet, une unité absente à l’envoi a été enregistrée « m » : ce comptage ne la distingue pas. Rien n’a été modifié.",
  ];
}

async function main(): Promise<void> {
  const connectionString = process.env["DATABASE_MIGRATION_URL"] || process.env["DATABASE_URL"];
  if (!connectionString) throw new Error("DATABASE_MIGRATION_URL (ou DATABASE_URL) is not set.");
  const pool = new Pool({ connectionString, max: 1, application_name: "fadi-unites-site", options: "-c default_transaction_read_only=on" });
  try {
    for (const ligne of direReleve(await relever(pool))) console.log(ligne); // eslint-disable-line no-console
  } finally {
    await pool.end();
  }
}

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) {
  main().catch((err: unknown) => {
    // Le code seul : le texte d'une erreur SQL peut citer une valeur.
    // eslint-disable-next-line no-console
    console.error(`Comptage interrompu (${(err as { code?: string }).code ?? "configuration"}).`);
    process.exit(2);
  });
}
