/**
 * BD-2.5 (chantier base-donnees, constat Q13) : garde contre l'injection SQL par interpolation.
 *
 * Les requêtes passent par des paramètres (`$1`, gabarits `sql\`…\`` de Drizzle). L'audit du 2026-11-02 a relu chaque
 * interpolation directe restante (`sql.raw(…)`, `.query(\`…${…}…\`)`, `requete(\`…${…}…\`)`) : toutes portent sur des
 * constantes, des listes blanches ou des noms lus dans le catalogue. Elles sont figées ici, fichier par fichier.
 * Une nouvelle interpolation fait échouer ce test : passer la valeur en paramètre ; si c'est un identifiant, le
 * vérifier contre une liste blanche, puis mettre à jour ce relevé dans la même PR avec la justification en revue.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const SRC = fileURLToPath(new URL("..", import.meta.url));

/** Relevé accepté (revue de l'audit, 2026-11-02 ; ajouts BD-2 : noms de contraintes et d'index lus dans le catalogue). */
const ACCEPTE: Record<string, number> = {
  // #379 (BD-5) : délai de verrou validé par `delaiVerrou` (motif numérique + unité) avant interpolation.
  "db/appliquer-schema.ts": 1,
  // Revue D #881 : fragment constant VERSION_CONSULTABLE (alias et colonne fixes) ; compte et version en paramètres liés ;
  // SELECT sans verrou propre, quel que soit l'appelant : GET Portfolio (transaction READ ONLY) et POST /versions
  // (transaction d'écriture déjà sous verrous projet, accès et FOR SHARE de la décision, pris hors de ce fragment).
  "lib/autorite-portfolio-studio06.ts": 1,
  // Pile Studio 05 (#896) : `executeurDeTransaction` découpe un texte SQL écrit dans le code aux marques `$n` ; les
  // valeurs passent par `sql.param`, seuls les morceaux de texte constants passent par `sql.raw`.
  "lib/executeur-transaction.ts": 1,
  "db/valider-contraintes.ts": 1,
  "lib/fin-participation.ts": 1,
  "lib/geodata/prix/sauvegarde.ts": 1,
  // TER-02 (#383) : fragments fixes (colonnes et numéros de paramètres), aucune valeur interpolée.
  "lib/geodata/terrain/import.ts": 1,
  "lib/organizations.ts": 1,
  "lib/project-access-db.ts": 1,
  // BD-9.1 : noms de tables de la liste blanche `TABLES_FICHIERS` (quatre tables de fichiers fixes), jamais une saisie.
  "lib/stockage-objet/reprise.ts": 3,
  "lib/studio-archive.ts": 2,
  // ASP-L14b3 : clause fixe « FOR SHARE » ajoutée selon un booléen, aucune valeur interpolée.
  // GDE-L12c : clause fixe « FOR SHARE » ajoutée selon un booléen, aucune valeur interpolée.
  "lib/studio05-recit-relecture.ts": 2,
  // Site d'une étude Studio (V02) : clause fixe « FOR SHARE » selon un booléen (venue de routes/analyse-sites-etudes.ts) et
  // texte constant ETUDES_REPRENABLES suivi d'un tri ou d'une condition écrits dans le code ; valeurs en $1…$3.
  "lib/studio05-reference.ts": 3,
  "lib/volumes-gc.ts": 1,
  // Bâti d'une zone (E19) : fragments constants du module (contour lié en $1, projection, tracé) et seuils fixes de
  // PARAMETRES_BATI ; toutes les valeurs de la demande sont liées.
  // Pile Studio 05 (#896) : fragments fixes du module — SELECTION_ADMIN et taille de page constante PAGE_DECISIONS
  // (publications), SELECT_RESULTAT et verrou fixe
  // « FOR SHARE OF r » (resultats) ; identifiants et valeurs en paramètres liés.
  "routes/analyse-sites-publications.ts": 2,
  // Migration 0159 (remises pour consultation) : fragment constant `REMISES`, et conditions de lecture écrites dans le code
  // (`recues`) ; identifiants et compte en paramètres liés.
  "routes/analyse-sites-remises.ts": 3,
  // STU-213 : même fragment `recues` pour les contours d'une remise.
  "routes/etudes-recues.ts": 3,
  "routes/analyse-sites-resultats.ts": 4,
  "routes/geodata/admin.ts": 1,
  "routes/geodata/cartes.ts": 2,
  "routes/geodata/consultation.ts": 7,
  // Saisie gardée (7279f3d2) : relecture de la zone après ON CONFLICT DO NOTHING, liste fixe COLONNES_ZONE, aucune valeur interpolée.
  // Aire d'une zone et de ses recouvrements : fragments constants de superficie-zone.ts (SQL_AIRE_ZONE, SQL_AIRE_INTERSECTION,
  // SQL_AIRE_UNITE) et plafond constant UNITES_RENDUES_MAX, aucune valeur saisie.
  "routes/geodata/etudes.ts": 6,
  "routes/geodata/exports.ts": 1,
  // T12 : listes fixes COLONNES_GABARIT / COLONNES_JEU et fragments fixes de selectionEmprise (valeurs en $1…$8).
  "routes/geodata/jeux-contexte.ts": 5,
  // Emplacements : liste fixe COLONNES (constante du module) ; toutes les valeurs sont liées.
  "routes/geodata/emplacements.ts": 5,
  "routes/geodata/objets-emprise.ts": 1,
  // Condition de service d'une source de prix : fragment constant SOURCE_PRIX_SERVIE, seul l'alias de table (littéral du code) change.
  "routes/geodata/prix.ts": 8,
  // Styles enregistrés : listes et conditions fixes du module (COLONNES, PARTAGE, LISIBLE), deux filtres et deux tris écrits
  // dans le code, plafond constant STYLES_MAX ; compte, nom cherché et identifiant en paramètres liés.
  "routes/geodata/styles.ts": 5,
  // Versions de synthèse : liste fixe COLONNES et taille de liste constante LISTE du module ; toutes les valeurs sont liées.
  "routes/geodata/syntheses.ts": 3,
  // Source (#687) : contour et sélection utilisent le même fragment fixe T des versions consultables.
  // Le point WGS 84 reste un paramètre lié.
  // Recherche par le nom : normalisation COMPARE, noms de colonnes et plafond TROUVES écrits dans le code ; la saisie est `$1`.
  "routes/geodata/territoires.ts": 14,
  // F11.6 (#821) : liste fixe de colonnes COLONNES (constante du module) dans RETURNING, aucune valeur interpolée.
  "routes/sandbox-chiffrage.ts": 1,
  // A17 : fragment fixe ACTIVE (constante du module) dans la relecture d'une publication ; jeton et compte en paramètres liés.
  "routes/sandbox-presentations.ts": 1,
  // Catalogue du globe (ASP-L16-1) : fragment constant VERSION_CONSULTABLE (alias et paramètre fixes), aucune valeur interpolée.
  "routes/analyse-sites-catalogues.ts": 1,
  // Migration 0183 (contour des zones) : fragment constant `contourDeRevisionSql`, alias et numéros de paramètres écrits dans le code.
  "lib/geodata/decoupage-gde.ts": 1,
  "lib/geodata/perimetre-gde.ts": 1,
  // Découpage d'un calque : fragment constant `sqlIntersection`, alias et numéro de paramètre écrits dans le code.
  "lib/geodata/intersection-gde.ts": 1,
  // Zone d'étude publiée : verrou « FOR SHARE » constant, présent ou non ; compte et zone en paramètres liés.
  // Estimation retirée (STU-671) : deux conditions JSON constantes, REELLE et ESTIMEE ; étude, révision et site en paramètres liés.
  "lib/studio05-contexte.ts": 3,
  // Contenus d'un projet partagés avec un membre (0185) : conditions constantes PRESENT_DEPUIS et ACCES_VALABLE, appelées avec des noms
  // de colonnes écrits dans le code ; comptes, projet et contenu en paramètres liés.
  "lib/projet-contenus/depot.ts": 3,
  "testing/guarded-test-pool.ts": 1,
};

const fichiers = (d: string): string[] =>
  readdirSync(d).flatMap((n) => {
    const p = join(d, n);
    return statSync(p).isDirectory() ? fichiers(p) : [p];
  });

export function interpolations(source: string): number {
  let n = (source.match(/sql\.raw\(/g) ?? []).length;
  for (const m of source.matchAll(/(?:\.query|\brequete(?:<[^>]*>)?)\(\s*`([^`]*)`/g)) if (m[1]!.includes("${")) n++;
  return n;
}

describe("BD-2.5 — interpolations SQL directes", () => {
  it("le relevé du code correspond exactement au relevé accepté", () => {
    const releve: Record<string, number> = {};
    for (const f of fichiers(SRC).filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts") && !f.includes("scenarios"))) {
      const n = interpolations(readFileSync(f, "utf8"));
      if (n) releve[relative(SRC, f).split("\\").join("/")] = n;
    }
    expect(releve).toEqual(ACCEPTE);
  });

  it("le détecteur repère sql.raw et les gabarits interpolés, pas les paramètres", () => {
    expect(interpolations("db.execute(sql.raw(x))")).toBe(1);
    expect(interpolations("await pool.query(`SELECT * FROM t WHERE id = ${id}`)")).toBe(1);
    expect(interpolations("await requete<{ a: 1 }>(`SELECT ${col} FROM t`, [])")).toBe(1);
    expect(interpolations("await pool.query(`SELECT * FROM t WHERE id = $1`, [id])")).toBe(0);
    expect(interpolations("await db.execute(sql`SELECT ${id}`)")).toBe(0);
  });
});
