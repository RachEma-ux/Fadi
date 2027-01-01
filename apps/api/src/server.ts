import "dotenv/config";
import { readFileSync } from "node:fs";
import { Pool } from "pg";
import { fileURLToPath } from "node:url";
import { createApp } from "./app.js";
import { pool } from "./db/client.js";
import { migrer } from "./db/schema-migrations.js";
import { basculerAncienMoteur } from "./db/bascule.js";
import { applyRolePasswords } from "./db/role-passwords.js";
import { bilanCatalogueLivre } from "./lib/geodata/catalogue-reference.js";
import { chargerCatalogues, ligneBilanCatalogues } from "./db/catalogues-chargement.js";
import { mailRuntime } from "./lib/mailer/index.js";
import { lireConfigDerives } from "./lib/geodata/terrain/stockage-derives.js";
import { ENVOI_MAX_MS } from "./lib/reception-fichier.js";
import { initialiserStockageFichiers } from "./lib/stockage-objet/index.js";
import { startAccountWorkers } from "./lib/account-jobs.js";
import { startSurveillance } from "./lib/studio-surveillance-db.js";
import { attacherTempsReel } from "./lib/temps-reel-canal.js";
import { arreterImportAuto, lancerImportAuto } from "./lib/geodata/import-auto.js";
import { lancerDepotExtensions } from "./lib/extensions-depot-db.js";
import { accord } from "@parcours/atelier-model";

const port = Number(process.env["PORT"] ?? 3001);
const host = process.env["HOST"];

/**
 * `MIGRATE_ON_START=1` (conteneur, hébergement durable) : le schéma idempotent (`db/init.sql`, CREATE … IF NOT EXISTS /
 * ADD COLUMN IF NOT EXISTS) est appliqué avant d'écouter — la même chose que `npm run db:migrate`, sans outil de
 * développement dans l'image.
 */
/**
 * `MIGRATE_ONLY=1` : service de migration à usage unique (docker-compose `migrate`) — applique le schéma et les mots de
 * passe des rôles avec `DATABASE_MIGRATION_URL`, puis s'arrête sans écouter. Le processus de l'API, lui, ne reçoit jamais
 * cet identifiant en production (revue Codex de la PR #255) : voir `refuseMigrationCredential`.
 */
const MIGRATE_ONLY = process.env["MIGRATE_ONLY"] === "1";

async function migrateOnStart(): Promise<void> {
  if (process.env["MIGRATE_ON_START"] !== "1" && !MIGRATE_ONLY) return;
  const sql = readFileSync(fileURLToPath(new URL("./db/init.sql", import.meta.url)), "utf8");
  // D-7 : DDL avec le rôle migrateur quand il est fourni ; l'API elle-même n'a aucun droit DDL.
  const migrationUrl = process.env["DATABASE_MIGRATION_URL"];
  const migrationPool = migrationUrl ? new Pool({ connectionString: migrationUrl, max: 1, application_name: "fadi-migrate" }) : pool;
  try {
    // BD-2 : base de départ (init.sql) si nouvelle ou modifiée, puis migrations numérotées manquantes (dist/db/migrations).
    const rapport = await migrer(migrationPool, { baseSql: sql, dossier: new URL("./db/migrations/", import.meta.url) });
    // eslint-disable-next-line no-console
    console.log(`Schema applied (init.sql). Base de départ ${rapport.baseAppliquee ? "appliquée" : "inchangée"} ; ${accord(rapport.appliquees.length, "migration appliquée", "migrations appliquées")}.`);
    // eslint-disable-next-line no-console
    if (rapport.base) console.log(`Migration : ${rapport.base.dureeMs} ms, ${accord(rapport.base.tentatives, "essai")}, rôle ${rapport.base.role}, statistiques des requêtes ${rapport.base.pgStatStatements}.`);
    // BD-9.6 (D-GD-29) : catalogues de données du Parcours chargés en base depuis les fichiers livrés (dist/data, idempotent).
    // eslint-disable-next-line no-console
    console.log(ligneBilanCatalogues(await chargerCatalogues(migrationPool)));
    // eslint-disable-next-line no-console
    console.log(await bilanCatalogueLivre(migrationPool));
    const roles = await applyRolePasswords(migrationPool);
    // eslint-disable-next-line no-console
    if (roles.length) console.log(`D-7 : mot de passe appliqué pour ${roles.join(", ")}.`);
    const b = await basculerAncienMoteur(migrationPool);
    // eslint-disable-next-line no-console
    if (b.supprimees) console.log(`Bascule de l'Atelier : ${accord(b.convertis, "projet repris", "projets repris")} dans le modèle typé.`);
  } finally {
    if (migrationPool !== pool) await migrationPool.end();
  }
}

/**
 * D-7 : l'API ne doit pas pouvoir créer d'objets en base. En production, un rôle avec le droit CREATE sur `public`
 * (super-utilisateur, propriétaire) est refusé au démarrage ; en développement, simple avertissement.
 * `ALLOW_PRIVILEGED_DB_ROLE=1` n'existe que pour le retour arrière documenté (ancienne DATABASE_URL, RUNBOOK.md).
 */
/**
 * D-7 : en production, le processus qui sert l'API ne détient pas l'identifiant de migration (administrateur de la base) —
 * sinon une compromission du processus le relirait dans son environnement et contournerait `fadi_app`. La migration se
 * fait dans le service à usage unique (`MIGRATE_ONLY=1`). `ALLOW_PRIVILEGED_DB_ROLE=1` reste réservé au retour arrière.
 */
function refuseMigrationCredential(): void {
  if (MIGRATE_ONLY || !process.env["DATABASE_MIGRATION_URL"]) return;
  const message = "DATABASE_MIGRATION_URL est fourni au processus de l'API : la migration doit tourner dans le service à usage unique (MIGRATE_ONLY=1, docker-compose `migrate`), jamais dans l'API (D-7, RUNBOOK.md).";
  if (process.env["NODE_ENV"] === "production" && process.env["ALLOW_PRIVILEGED_DB_ROLE"] !== "1") throw new Error(message);
  // eslint-disable-next-line no-console
  console.warn(JSON.stringify({ level: "warn", message }));
}

async function checkLeastPrivilege(): Promise<void> {
  const { rows } = await pool.query("SELECT has_schema_privilege(current_user, 'public', 'CREATE') AS can_create, current_user AS role");
  const row = rows[0] as { can_create: boolean; role: string } | undefined;
  if (!row?.can_create) return;
  const message = `Le rôle de connexion de l'API (${row.role}) peut créer des objets dans le schéma public : utilisez fadi_app (D-7, RUNBOOK.md).`;
  if (process.env["NODE_ENV"] === "production" && process.env["ALLOW_PRIVILEGED_DB_ROLE"] !== "1") throw new Error(message);
  // eslint-disable-next-line no-console
  console.warn(JSON.stringify({ level: "warn", message }));
}
Promise.resolve()
  .then(refuseMigrationCredential)
  .then(migrateOnStart)
  .then(async () => {
    if (!MIGRATE_ONLY) return;
    // eslint-disable-next-line no-console
    console.log("Migration terminée (MIGRATE_ONLY) : arrêt sans écouter.");
    await pool.end();
    process.exit(0);
  })
  .then(checkLeastPrivilege)
  .then(() => {
    // Courriel (D-1) : configuration invalide = refus de démarrer (MAIL_FROM ≠ SMTP_USER, console en production…).
    const { config } = mailRuntime();
    // eslint-disable-next-line no-console
    console.log(`Courriel : transport ${config.transport}${config.transport === "disabled" ? " (aucun envoi : liens à copier affichés)" : ""}${config.transport === "smtp" ? (config.allowReservedDomains ? " ; domaines réservés envoyés (MAIL_ALLOW_RESERVED_DOMAINS, serveur de capture)" : " ; domaines réservés jamais envoyés") : ""}${config.captureRecette ? ` ; courriels des domaines réservés copiés pour la recette (${config.captureRecette})` : ""}.`);
    // Stockage des fichiers (BD-9.1, D-BD-8) : configuration FADI_STOCKAGE / FADI_S3_* invalide = refus de démarrer.
    // eslint-disable-next-line no-console
    console.log(initialiserStockageFichiers());
    // Copie des dérivés de terrain (E28) : même refus si FADI_TERRAIN_DERIVES est réglé sans FADI_S3_* complet.
    lireConfigDerives();
    // File de courriels et anonymisation différée (D-5) ; `ACCOUNT_WORKERS=0` les coupe (deuxième processus, outils).
    if (process.env["ACCOUNT_WORKERS"] !== "0") startAccountWorkers();
    // Surveillance d'exploitation (R.5-03, OPS-08) : règles d'alerte évaluées chaque minute, transitions journalisées.
    if (process.env["STUDIO_SURVEILLANCE"] !== "0") startSurveillance();
    const app = createApp();
    const server = app.listen(host ? { port, host } : { port }, () => {
      // eslint-disable-next-line no-console
      console.log(`Fadi API listening on :${port}${process.env["WEB_DIST"] ? " (sert aussi l'application)" : ""}`);
      // Données GeoData livrées avec le code (D-GD-23, D-GD-29) : au démarrage, fichiers archivés en base, fiches importées et
      // publiées par la livraison (ou au nom de GEODATA_IMPORT_AUTO_PAR), découpage territorial écrit ; GEODATA_IMPORT_AUTO=non coupe.
      lancerImportAuto();
      // Extensions du dépôt de Fadi (28 novembre 2026) : déposées en base, rien à importer ; EXTENSIONS_DEPOT_AUTO=non coupe.
      void lancerDepotExtensions();
    });
    // Connexions persistantes gardées plus longtemps que celles des relais et des clients (60 s) : un client qui
    // réutilise une connexion au moment où le serveur la ferme recevrait sinon un ECONNRESET.
    server.keepAliveTimeout = 65_000;
    server.headersTimeout = 66_000;
    // Un gros fichier envoyé par un réseau faible dépasse les 5 minutes par défaut de Node. Son envoi s'arrête avant, avec
    // une phrase, dans `recevoirFichier` ; ce délai-ci coupe sans explication.
    server.requestTimeout = ENVOI_MAX_MS + 60_000;
    // Temps réel (Issue #283) : canal WebSocket sur le même serveur, drapeau FADI_TEMPS_REEL ; mêmes origines que la garde CSRF.
    const arreterTempsReel = attacherTempsReel(server, { origines: (process.env["WEB_ORIGIN"] ?? "http://localhost:5173").split(",") });
    // Arrêt (déploiement) : les clients du temps réel sont prévenus (1001), le serveur cesse d'accepter des requêtes et
    // termine celles en cours, puis les connexions à la base sont rendues (BD-1) ; au plus ARRET_DELAI_MS (8 s, sous les
    // 10 s laissés par Docker avant l'arrêt forcé). SIGINT (développement) suit le même chemin.
    let arretEnCours = false;
    const arreter = (signal: string) => {
      if (arretEnCours) return;
      arretEnCours = true;
      // eslint-disable-next-line no-console
      console.log(JSON.stringify({ level: "info", message: "arrêt demandé", signal }));
      arreterTempsReel();
      arreterImportAuto();
      const delai = Number(process.env["ARRET_DELAI_MS"] ?? 8000);
      const fin = setTimeout(() => process.exit(0), Number.isFinite(delai) && delai >= 0 ? delai : 8000);
      fin.unref();
      server.close(() => {
        pool.end().catch(() => undefined).finally(() => process.exit(0));
      });
      server.closeIdleConnections();
    };
    process.once("SIGTERM", () => arreter("SIGTERM"));
    process.once("SIGINT", () => arreter("SIGINT"));
  })
  .catch((err: unknown) => {
    // eslint-disable-next-line no-console
    console.error(JSON.stringify({ level: "error", message: (err as Error).message }));
    process.exit(1);
  });
