/** Exercice d'exploitation sur un profil neuf de studio-v1-profile.py, hors des suites DB-3. */
import { spawnSync, type StdioOptions } from "node:child_process";
import { closeSync, openSync } from "node:fs";
import { cp, lstat, mkdtemp, readFile, rename, rm, writeFile } from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";
import { isDeepStrictEqual } from "node:util";
import pg, { type PoolClient } from "pg";
import { validerDeclarationTerrain } from "@parcours/geodata-model";
import { newId } from "../../apps/api/src/lib/ids.js";
import { demanderExport, expirerExports, traiterUnExport } from "../../apps/api/src/lib/geodata/terrain/exports.js";
import { ecrireFixture, ficheSynthetique } from "../../apps/api/src/lib/geodata/terrain/fixtures-synthetiques.js";
import { importerTerrain } from "../../apps/api/src/lib/geodata/terrain/import.js";
import { publierVersion, transformer } from "../../apps/api/src/lib/geodata/terrain/services.js";
import { empreinteFichier, StockageTerrain } from "../../apps/api/src/lib/geodata/terrain/stockage.js";
import { deciderRevue, traiterVersion } from "../../apps/api/src/lib/geodata/terrain/traitement.js";

const IMAGE = "postgis/postgis:16-3.4";
const HOTE = "127.0.0.1";
const ROLE = "studio_app";
const DELAI_MS = 120_000; // Même borne d'exécution que le profil de validation.
const FIXTURE = "test-b6d-restauration";

class ErreurBanc extends Error {}

function verifier(condition: unknown, motif: string): asserts condition {
  if (!condition) throw new ErreurBanc(motif);
}

interface Profil {
  runId: string;
  container: string;
  volume: string;
  database: string;
  role: string;
  host: string;
  port: number;
  image: string;
  imageId: string;
  commitSha: string;
  runtimeEnvFile: string;
  studioSchemaApplied: boolean;
}

interface Banc {
  conteneur: string;
  runId: string;
  sha: string;
  dossier: string;
  source: string;
  cible: string;
  port: number;
  password: string;
}

interface ExportVolume {
  id: string;
  demandeur: string;
  versionSource: string;
  etatSource: string;
  etat: string;
  format: string;
  cle: string | null;
  nom: string | null;
  generation: number;
  taille: number | null;
  empreinte: string | null;
  expireLe: string;
  finalisation: string | null;
  dureeHeures: number | null;
  bail: string | null;
  emprise: number[];
}

function commande(fichier: string, args: string[], motif: string, stdio: StdioOptions = ["ignore", "pipe", "pipe"]): string {
  const r = spawnSync(fichier, args, { timeout: DELAI_MS, encoding: "utf8", stdio, env: { PATH: process.env.PATH, PROJ_NETWORK: "OFF" } });
  verifier(r.status === 0, motif);
  return r.stdout?.trim() ?? "";
}

function docker(args: string[], motif: string, stdio?: StdioOptions): string {
  return commande("docker", ["--host=unix:///var/run/docker.sock", ...args], motif, stdio);
}

function sqlInterne(banc: Banc, base: string, sql: string): string {
  verifier(base === banc.source || base === banc.cible, "Cible SQL hors du banc.");
  return docker(["exec", banc.conteneur, "psql", "-XqAt", "-v", "ON_ERROR_STOP=1", "-U", "postgres", "-d", base, "-c", sql],
    "Contrôle d’identité du service PostGIS impossible.");
}

async function lirePrive(chemin: string): Promise<string> {
  const s = await lstat(chemin);
  verifier(s.isFile() && s.uid === process.getuid?.() && (s.mode & 0o077) === 0, "Le profil doit être un fichier privé du compte courant.");
  return readFile(chemin, "utf8");
}

async function attesterProfil(argument: string): Promise<Banc> {
  const chemin = resolve(argument);
  const dossier = dirname(chemin);
  const permissions = await lstat(dossier);
  verifier(permissions.isDirectory() && permissions.uid === process.getuid?.() && (permissions.mode & 0o077) === 0,
    "Le dossier du profil doit être privé et appartenir au compte courant.");
  const p = JSON.parse(await lirePrive(chemin)) as Profil;
  verifier(basename(chemin) === "manifest.json" && /^[a-f0-9]{12}$/.test(p.runId) && basename(dossier) === p.runId
    && p.container === `fadi-studio-v1-${p.runId}` && p.volume === `${p.container}-data` && p.database === `fadi_studio_v1_${p.runId}`
    && p.host === HOTE && p.role === ROLE && p.image === IMAGE && /^sha256:[a-f0-9]{64}$/.test(p.imageId)
    && Number.isInteger(p.port) && p.port > 0 && p.port <= 65_535 && p.studioSchemaApplied === true
    && p.runtimeEnvFile === join(dossier, "runtime.env"), "Manifeste du profil jetable inattendu.");
  verifier(commande("git", ["rev-parse", "HEAD"], "Checkout courant illisible.") === p.commitSha,
    "Le profil doit avoir été créé depuis ce checkout au même SHA.");

  const [service] = JSON.parse(docker(["container", "inspect", p.container], "Le conteneur du profil est introuvable."));
  const [liaison] = service?.NetworkSettings.Ports["5432/tcp"] ?? [];
  const labels = service?.Config.Labels ?? {};
  verifier(/^[a-f0-9]{64}$/.test(service?.Id ?? "") && service.Name === `/${p.container}` && service.State.Running
    && service.Config.Image === IMAGE && service.Image === p.imageId
    && labels["fadi.programme"] === "156" && labels["fadi.validation"] === "studio-v1" && labels["fadi.run"] === p.runId
    && Object.keys(service.NetworkSettings.Ports).length === 1 && service.NetworkSettings.Ports["5432/tcp"].length === 1
    && liaison?.HostIp === HOTE && liaison.HostPort === String(p.port)
    && service.Mounts.length === 1 && service.Mounts[0].Type === "volume" && service.Mounts[0].Name === p.volume
    && service.Mounts[0].Destination === "/var/lib/postgresql/data", "Le conteneur ne correspond pas au profil PostGIS jetable.");

  const dsn = (await lirePrive(p.runtimeEnvFile)).split("\n").filter((l) => l.startsWith("DATABASE_URL="));
  verifier(dsn.length === 1, "Le profil doit définir une seule connexion applicative.");
  const url = new URL(dsn[0]!.slice("DATABASE_URL=".length));
  verifier(url.protocol === "postgresql:" && url.hostname === HOTE && url.port === String(p.port)
    && url.pathname === `/${p.database}` && url.username === ROLE && /^[a-f0-9]{48}$/.test(url.password)
    && !url.search && !url.hash, "La connexion applicative ne correspond pas au profil validé.");
  const banc = { conteneur: service.Id as string, runId: p.runId, sha: p.commitSha, dossier,
    source: p.database, cible: `${p.database}_restaure`, port: p.port, password: url.password };
  verifier(sqlInterne(banc, banc.source, "SELECT run_id FROM studio_validation.identity") === p.runId,
    "Le marqueur SQL ne correspond pas au conteneur jetable.");
  return banc;
}

async function avecRole<T>(banc: Banc, base: string, f: (c: PoolClient) => Promise<T>): Promise<T> {
  verifier(base === banc.source || base === banc.cible, "Connexion applicative hors du banc.");
  const pool = new pg.Pool({ host: HOTE, port: banc.port, user: ROLE, password: banc.password, database: base,
    ssl: false, max: 1, connectionTimeoutMillis: 10_000, statement_timeout: DELAI_MS });
  try {
    const c = await pool.connect();
    try {
      const { rows: [r] } = await c.query(`SELECT current_database() AS base, rolname, rolsuper, rolcreatedb, rolcreaterole,
        has_schema_privilege(current_user, 'public', 'CREATE') AS ddl_public,
        extract(epoch from pg_postmaster_start_time())::text AS demarrage FROM pg_roles WHERE rolname = current_user`);
      verifier(r.base === base && r.rolname === ROLE && !r.rolsuper && !r.rolcreatedb && !r.rolcreaterole && !r.ddl_public
        && r.demarrage === sqlInterne(banc, base, "SELECT extract(epoch from pg_postmaster_start_time())::text"),
      "Le rôle applicatif et le service doivent correspondre au profil.");
      return await f(c);
    } finally {
      c.release();
    }
  } finally {
    await pool.end();
  }
}

async function lireExport(c: PoolClient, id: string): Promise<ExportVolume> {
  const { rows: [ligne] } = await c.query<ExportVolume>(`SELECT e.id, e.demandeur_id AS demandeur, e.terrain_version_id AS "versionSource",
    v.etat AS "etatSource", e.etat, e.format, e.cle_stockage AS cle, e.nom_fichier AS nom, e.tentatives AS generation,
    e.taille::float8 AS taille, e.empreinte, e.expire_le::text AS "expireLe", e.pret_le::text AS finalisation,
    extract(epoch FROM (e.expire_le - e.pret_le))::float8 / 3600 AS "dureeHeures", e.bail_jeton AS bail,
    e.emprise FROM geodata_terrain_exports e JOIN geodata_terrain_versions v ON v.id = e.terrain_version_id WHERE e.id = $1`, [id]);
  verifier(ligne, "La ligne de l’export ou sa version source est absente.");
  return ligne;
}

async function creerFixture(c: PoolClient, stockage: StockageTerrain): Promise<ExportVolume> {
  const { rows: [existants] } = await c.query(`SELECT (SELECT count(*)::int FROM users) AS comptes,
    (SELECT count(*)::int FROM projects) AS projets, (SELECT count(*)::int FROM geodata_terrain_versions) AS terrain,
    (SELECT count(*)::int FROM geodata_terrain_exports) AS exports`);
  verifier(Object.values(existants).every((n) => n === 0), "La base source doit être un profil vierge de comptes, projets, sources et exports.");
  const demandeur = newId("usr");
  const publication = newId("usr");
  await c.query("INSERT INTO users (id, email, password_hash) VALUES ($1, $2, 'x'), ($3, $4, 'x')",
    [demandeur, "b6d-demandeur@example.test", publication, "b6d-publication@example.test"]);
  await c.query("INSERT INTO geodata_roles (user_id, role) VALUES ($1, 'responsable-publication')", [publication]);
  await stockage.preparer();
  const nom = `${FIXTURE}.tif`;
  ecrireFixture(stockage.cheminDepot(nom), { largeur: 80, hauteur: 60, pas: 0.25, valeur: (colonne) => 500 + 5 * colonne });
  const fiche = validerDeclarationTerrain(ficheSynthetique({ cle: FIXTURE, fichier: { nom, format: "GeoTIFF" }, pasNatif: { valeur: 0.25, unite: "m" } }));
  verifier(fiche.ok, "La déclaration du jeu synthétique est invalide.");
  const importee = await importerTerrain(c, stockage, fiche.declaration, { deposePar: null, quotaOctets: 1e10 });
  verifier(importee.etat === "traitement", "La fixture n’est pas admise au traitement.");
  await traiterVersion(c, stockage, importee.versionId);
  await deciderRevue(c, importee.versionId, "accepte", "Jeu synthétique de test accepté", publication);
  await publierVersion(c, importee.versionId, publication, "Publication du jeu synthétique de test");
  const [sudOuest, nordEst] = await transformer(c, [[2662503, 1210488], [2662517, 1210497]], 2056, 4326);
  verifier(sudOuest && nordEst, "L’emprise de la fixture ne peut pas être transformée.");
  const { id } = await demanderExport(c, importee.versionId, demandeur, "geotiff", [...sudOuest, ...nordEst], null);
  verifier(await traiterUnExport(c, stockage), "Aucun traitement d’export n’a été exécuté.");
  const ligne = await lireExport(c, id);
  verifier(ligne.etat === "pret" && ligne.etatSource === "publie" && ligne.format === "geotiff" && ligne.demandeur === demandeur
    && ligne.versionSource === importee.versionId && ligne.generation === 1 && ligne.cle?.startsWith(`exports/${id}/${ligne.generation}/`)
    && ligne.nom && ligne.taille !== null && ligne.taille > 0 && /^[a-f0-9]{64}$/.test(ligne.empreinte ?? "") && ligne.finalisation
    && ligne.bail === null && new Date(ligne.expireLe).getTime() > Date.now(), "L’export source ne fournit pas une référence finale exploitable.");
  return ligne;
}

async function comparerFichier(fichier: string, ligne: ExportVolume): Promise<"conforme" | "absent" | "altere"> {
  try {
    const contenu = await empreinteFichier(fichier);
    return contenu.taille === ligne.taille && contenu.empreinte === ligne.empreinte ? "conforme" : "altere";
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return "absent";
    throw e;
  }
}

function sauvegarderBase(banc: Banc, archive: string): void {
  const fd = openSync(archive, "wx", 0o600);
  try {
    docker(["exec", banc.conteneur, "pg_dump", "-U", "postgres", "-Fc", "-d", banc.source], "La sauvegarde PostgreSQL a échoué.",
      ["ignore", fd, "pipe"]);
  } finally {
    closeSync(fd);
  }
}

function restaurerBase(banc: Banc, archive: string): void {
  const fd = openSync(archive, "r");
  try {
    // Les deux bases jetables partagent ici le catalogue des rôles. Ne pas utiliser -C, qui recréerait le nom source.
    docker(["exec", "-i", banc.conteneur, "pg_restore", "-U", "postgres", "--exit-on-error", "-d", banc.cible],
      "La restauration PostgreSQL dans la base cible a échoué.", [fd, "pipe", "pipe"]);
  } finally {
    closeSync(fd);
  }
}

async function verifierRestauration(c: PoolClient, stockage: StockageTerrain, attendu: ExportVolume, dossier: string) {
  const ligne = await lireExport(c, attendu.id);
  verifier(ligne.cle && isDeepStrictEqual(ligne, attendu), "La ligne, la source, le demandeur ou l’échéance diffère de la sauvegarde.");
  const fichier = stockage.chemin(ligne.cle);
  verifier(await comparerFichier(fichier, ligne) === "conforme", "Les octets restaurés ne correspondent pas à la référence.");

  const intact = join(dossier, "octets-temoin");
  await rename(fichier, intact);
  const absent = await comparerFichier(fichier, ligne);
  verifier(absent === "absent", "Le témoin n’a pas détecté le fichier absent.");
  const octets = await readFile(intact);
  octets[0] = octets[0]! ^ 1; // Même taille, seule l'empreinte doit faire échouer ce contrôle.
  await writeFile(fichier, octets, { flag: "wx", mode: 0o600 });
  const altere = await comparerFichier(fichier, ligne);
  verifier(altere === "altere", "Le témoin n’a pas détecté le changement d’empreinte.");
  await rename(intact, fichier);

  await c.query("UPDATE geodata_terrain_exports SET expire_le = now() - interval '1 second' WHERE id = $1", [ligne.id]);
  verifier(await expirerExports(c, stockage) === 1, "La fixture cible n’a pas été expirée.");
  const expire = await lireExport(c, ligne.id);
  verifier(expire.etat === "expire" && expire.demandeur === ligne.demandeur && expire.versionSource === ligne.versionSource
    && await comparerFichier(fichier, ligne) === "absent", "L’expiration n’a pas conservé la référence et retiré les octets.");
  return { ligneEtOctets: "conformes", taille: ligne.taille, sha256: ligne.empreinte, dureeHeures: ligne.dureeHeures,
    ecartAbsent: absent, ecartAltere: altere,
    expiration: "état expiré, octets retirés", droitsHttp: "non exercés ici ; vérifications en CI DB-3" };
}

async function main() {
  const argument = process.argv[2];
  verifier(argument && process.argv.length === 3, "Usage : node --import tsx scripts/validation/b6d-restauration-export.ts /chemin/prive/manifest.json");
  process.umask(0o077);
  process.env.PROJ_NETWORK = "OFF";
  const banc = await attesterProfil(argument);
  const dossier = await mkdtemp(join(banc.dossier, "b6d-export-"));
  let cibleCreee = false;
  let resultat: Awaited<ReturnType<typeof verifierRestauration>>;
  try {
    const source = new StockageTerrain(join(dossier, "volume-source"));
    const cible = new StockageTerrain(join(dossier, "volume-restaure"));
    const attendu = await avecRole(banc, banc.source, (c) => creerFixture(c, source));
    verifier(attendu.cle && await comparerFichier(source.chemin(attendu.cle), attendu) === "conforme", "L’export source ne correspond pas à ses octets.");
    // La source n'a plus de connexion d'écriture : les deux copies représentent le même état de la fixture.
    const archive = join(dossier, "fixture.dump");
    sauvegarderBase(banc, archive);
    await cp(source.racine, cible.racine, { recursive: true, force: false, errorOnExist: true });
    const manifeste = join(dossier, "point-de-reprise.json");
    await writeFile(manifeste, JSON.stringify(attendu), { flag: "wx", mode: 0o600 });
    docker(["exec", banc.conteneur, "createdb", "-U", "postgres", "-T", "template0", "--", banc.cible], "La base cible doit être neuve.");
    cibleCreee = true;
    restaurerBase(banc, archive);
    verifier(sqlInterne(banc, banc.cible, "SELECT run_id FROM studio_validation.identity") === banc.runId,
      "Le marqueur PostgreSQL du point de reprise n’a pas été restauré.");
    const sauvegarde = JSON.parse(await lirePrive(manifeste)) as ExportVolume;
    resultat = await avecRole(banc, banc.cible, (c) => verifierRestauration(c, cible, sauvegarde, dossier));
  } finally {
    try {
      if (cibleCreee) docker(["exec", banc.conteneur, "dropdb", "-U", "postgres", "--", banc.cible], "La base cible n’a pas pu être nettoyée.");
    } finally {
      await rm(dossier, { recursive: true, force: true });
    }
  }
  console.log(JSON.stringify({ sha: banc.sha, ...resultat }, null, 2));
}

main().catch((e: unknown) => {
  console.error(e instanceof ErreurBanc ? e.message : "L’exercice B6d a échoué. Les détails du banc restent privés.");
  process.exitCode = 1;
});
