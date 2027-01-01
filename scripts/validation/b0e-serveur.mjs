import { spawn, spawnSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { get } from "node:http";
import { createServer } from "node:net";
import { availableParallelism } from "node:os";
import { dirname, join, resolve } from "node:path";
import { appendFile, mkdir, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { closeSync, existsSync, openSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { setTimeout as attendre } from "node:timers/promises";
import pg from "pg";
import { commandeObservee, ErreurAttente, lignesCompletesDepuis, patienter as attendreObservation } from "./b0e-attente.mjs";
import { ErreurChargeTerrain, observerChargeTerrain } from "./b0e-charge-terrain.mjs";

const RACINE = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const API = "apps/api/dist/server.js";
const TRAVAILLEUR = "apps/api/dist/geodata-terrain.js";
const FIXTURE_TERRAIN = "scripts/validation/b0e-fixture-terrain.ts";
const HOTE = "127.0.0.1";
const IMAGE = "postgis/postgis:16-3.4";
const PORT_DB = 5432;
const DUREE_SONDE_MS = 3_000;
const ATTENTE_ARRET_CI_MS = 30_000;
const CONNEXION_MS = 10_000;
const ATTENTE_CI_MS = 60_000;
const REQUETES = 400;
const PARALLELES = 50;
const PLAFOND_API = 10;
const PLAFOND_TERRAIN = 4;
const UTILISATEUR_ADMIN = "postgres";
const VOLUME_IMAGE = "/var/lib/postgresql/data";
const PGDATA = "/tmp/fadi-b0e-pgdata";
const PORT_CONTENEUR = "5432/tcp";
const envCI = process.env;
const ARRET = new AbortController();

class ErreurBanc extends Error {}

function verifier(condition, message) {
  if (!condition) throw new ErreurBanc(message);
}

function configurer() {
  verifier(envCI.GITHUB_ACTIONS === "true" && envCI.GITHUB_EVENT_NAME === "workflow_dispatch"
    && envCI.GITHUB_REPOSITORY === "RachEma-ux/Fadi" && envCI.GITHUB_REF === "refs/heads/main"
    && envCI.RUNNER_ENVIRONMENT === "self-hosted" && process.platform === "linux", "Contexte GitHub Actions inattendu.");
  const { GITHUB_RUN_ID: run, GITHUB_RUN_ATTEMPT: tentative, B0E_POSTGRES_ID: service,
    B0E_POSTGRES_NETWORK: reseau, B0E_POSTGRES_PORT: port, GITHUB_SHA: sha,
    RUNNER_TEMP: temporaire, GITHUB_STEP_SUMMARY: resume } = envCI;
  verifier(/^\d+$/.test(run ?? "") && /^\d+$/.test(tentative ?? "") && /^[a-f0-9]{40}$/.test(sha ?? "")
    && /^[a-f0-9]{64}$/.test(service ?? "") && /^github_network_[a-f0-9]+$/.test(reseau ?? "")
    && port === String(PORT_DB) && temporaire && resume && envCI.PATH, "Identité ou port du service non attesté.");
  verifier(!existsSync(join(RACINE, ".env")), "Configuration locale .env présente dans le checkout.");
  const base = `fadi_b0e_${run}_${tentative}`;
  verifier(base.length <= 63, "Identifiant de base trop long.");
  // Aucun secret de dépôt : la base est jetable. Le banc tire au sort le mot de passe de son administrateur, le pose dans
  // le conteneur attesté (voir « executer ») et ne le garde qu'en mémoire.
  return { run, tentative, service, reseau, base, sha, temporaire, resume, motDePasseAdmin: randomBytes(32).toString("hex") };
}

function commande(fichier, args, options = {}) {
  const r = spawnSync(fichier, args, {
    cwd: RACINE, env: { PATH: envCI.PATH }, timeout: ATTENTE_CI_MS, encoding: "utf8", input: options.entree,
  });
  verifier(r.status === 0, options.message ?? `La commande ${fichier} a échoué.`);
  return r.stdout.trim();
}

async function commandeSonde(fichier, args, signal, message) {
  try {
    return await commandeObservee(fichier, args, { cwd: RACINE, env: { PATH: envCI.PATH }, signal });
  } catch (erreur) {
    signal.throwIfAborted();
    throw new ErreurBanc(message, { cause: erreur });
  }
}

function docker(args, options) {
  return commande("docker", ["--host=unix:///var/run/docker.sock", ...args], options);
}

/** L'ID Actions fait autorité. Aucune recherche de conteneur, même en cas d'échec. */
function inspecterService(c, enMarche) {
  const [service] = JSON.parse(docker(["container", "inspect", c.service]));
  verifier(service?.Id === c.service && service.Config.Image === IMAGE && /^sha256:[a-f0-9]{64}$/.test(service.Image)
    && service.Config.Labels?.["fadi.b0e.run"] === c.run && service.Config.Labels?.["fadi.b0e.attempt"] === c.tentative
    && service.HostConfig.NetworkMode === c.reseau && service.State.Running === enMarche, "Identité ou état du conteneur B0e inattendu.");
  const ports = service.HostConfig.PortBindings ?? {};
  const [port] = ports[PORT_CONTENEUR] ?? [];
  verifier(Object.keys(ports).length === 1 && ports[PORT_CONTENEUR]?.length === 1
    && port?.HostIp === HOTE && port.HostPort === String(PORT_DB), "La publication configurée doit être exclusivement en boucle locale.");
  const tmpfs = service.HostConfig.Tmpfs ?? {};
  verifier(Object.keys(tmpfs).length === 1 && Object.hasOwn(tmpfs, VOLUME_IMAGE)
    && (service.HostConfig.Binds ?? []).length === 0
    && (service.Mounts ?? []).every((m) => m.Type === "tmpfs" && m.Destination === VOLUME_IMAGE)
    && service.Config.Env.includes(`PGDATA=${PGDATA}`) && service.Config.Env.includes(`POSTGRES_DB=${c.base}`),
    "Le stockage PostgreSQL doit appartenir au conteneur jetable.");
  if (enMarche) {
    const reseaux = service.NetworkSettings.Networks ?? {};
    const [publie] = service.NetworkSettings.Ports?.[PORT_CONTENEUR] ?? [];
    verifier(Object.keys(reseaux).length === 1 && Object.hasOwn(reseaux, c.reseau)
      && service.NetworkSettings.Ports?.[PORT_CONTENEUR]?.length === 1
      && publie?.HostIp === HOTE && publie.HostPort === String(PORT_DB), "Le réseau ou le port effectif du service a changé.");
  }
  return service.Image;
}

function psqlService(c, sql, variables = []) {
  return docker(["exec", "-i", c.service, "psql", "-XqAt", "-v", "ON_ERROR_STOP=1",
    "-U", UTILISATEUR_ADMIN, "-d", c.base, ...variables], { entree: sql, message: "Initialisation interne du service PostgreSQL refusée." });
}

function optionsConnexion(c, utilisateur, password) {
  return { host: HOTE, port: PORT_DB, database: c.base, user: utilisateur, password,
    application_name: "fadi-b0e-observation", connectionTimeoutMillis: CONNEXION_MS, query_timeout: DUREE_SONDE_MS };
}

async function observer(c, requete) {
  const client = new pg.Client(optionsConnexion(c, UTILISATEUR_ADMIN, c.motDePasseAdmin));
  client.on("error", () => { /* La sonde en cours et le relevé de santé portent leur propre verdict. */ });
  try {
    await client.connect();
    return await requete(client);
  } finally {
    await client.end();
  }
}

function identifiants(c, utilisateur, password) {
  // Identifiant et mot de passe encodés : un secret contenant « / », « @ » ou « : » reste une URL valide.
  return new URL(`postgresql://${encodeURIComponent(utilisateur)}:${encodeURIComponent(password)}@${HOTE}:${PORT_DB}/${c.base}`).href;
}

async function attesterBase(c, marqueur) {
  const { rows: [r] } = await observer(c, (db) => db.query(`SELECT current_database() AS base,
    current_setting('server_version_num')::int AS version_num, current_setting('server_version') AS version,
    postgis_lib_version() AS postgis, current_setting('max_connections')::int AS max_connexions,
    (SELECT jeton FROM b0e_identite.service) AS jeton`));
  verifier(r?.base === c.base && r.jeton === marqueur && Number.isInteger(r.version_num)
    && typeof r.version === "string" && typeof r.postgis === "string" && r.postgis.length > 0,
  "La base joignable ne correspond pas au service identifié ou ses versions ne sont pas observables.");
  return { version: r.version, versionNum: r.version_num, postgis: r.postgis, maxConnexions: r.max_connexions };
}

async function attesterRole(c, password) {
  const client = new pg.Client(optionsConnexion(c, "fadi_app", password));
  try {
    await client.connect();
    const { rows: [r] } = await client.query(`SELECT rolname, rolsuper, rolcreatedb, rolcreaterole,
      has_schema_privilege(current_user, 'public', 'CREATE') AS ddl_public FROM pg_roles WHERE rolname = current_user`);
    verifier(r.rolname === "fadi_app" && !r.rolsuper && !r.rolcreatedb && !r.rolcreaterole && !r.ddl_public,
      "Le rôle applicatif dispose de droits d'administration inattendus.");
  } finally {
    await client.end();
  }
}

function environnement(dossier, databaseUrl) {
  return {
    PATH: envCI.PATH, RUNNER_TRACKING_ID: envCI.RUNNER_TRACKING_ID ?? "", TZ: "UTC", TMPDIR: dossier,
    HOST: HOTE, DATABASE_URL: databaseUrl, MIGRATE_ON_START: "0", NODE_ENV: "production",
    MAIL_TRANSPORT: "disabled", FADI_STOCKAGE: "base", ACCOUNT_WORKERS: "0", STUDIO_SURVEILLANCE: "0",
    GEODATA_IMPORT_AUTO: "non", EXTENSIONS_DEPOT_AUTO: "non", GEODATA_TERRAIN_DIR: join(dossier, "terrain"),
    DB_APPLICATION_NAME: "fadi-api", DB_POOL_MAX: String(PLAFOND_API), PROJ_NETWORK: "OFF",
  };
}

function lancer(enfants, script, args, env, journal, options = {}) {
  const fd = openSync(journal, "a", 0o600);
  let sortie;
  try {
    if (options.sortie) sortie = openSync(options.sortie, "wx", 0o600);
    const groupe = options.groupe && randomBytes(24).toString("hex");
    const processus = spawn(process.execPath, [...(options.node ?? []), script, ...args], {
      cwd: RACINE, env: groupe ? { ...env, B0E_GROUPE: groupe } : env,
      detached: Boolean(groupe), stdio: ["ignore", sortie ?? fd, fd],
    });
    const enfant = { processus, groupe, groupeVide: false, fini: false, code: null, signal: null };
    enfants.add(enfant);
    processus.once("error", () => { enfant.fini = true; });
    processus.once("exit", (code, signal) => { Object.assign(enfant, { fini: true, code, signal }); });
    return enfant;
  } finally {
    if (sortie !== undefined) closeSync(sortie);
    closeSync(fd);
  }
}

function patienter(critere, message, delai = ATTENTE_CI_MS, pause = 1_000, signal = ARRET.signal) {
  return attendreObservation(critere, message, delai, pause, signal);
}

async function lireMarqueurs(pid, signal) {
  try {
    return await readFile(`/proc/${pid}/environ`, { encoding: "utf8", signal });
  } catch (erreur) {
    // Un membre peut s'arrêter entre ps et la lecture. Le groupe sera de nouveau vérifié avant de conclure.
    if (["ENOENT", "ESRCH", "EACCES"].includes(erreur.code)) return "";
    throw erreur;
  }
}

// Un groupe distinct appartient au travailleur GDAL. On exige la preuve d'un membre avant tout signal collectif.
async function membresGroupe(enfant, signal) {
  const pid = enfant.processus.pid;
  if (!enfant.groupe || enfant.groupeVide || !pid) return [];
  let releve;
  try {
    releve = await commandeObservee("ps", ["-s", String(pid), "-o", "pid=,pgid=,stat="], {
      cwd: RACINE, env: { PATH: envCI.PATH }, signal,
    });
  } catch (erreur) {
    signal?.throwIfAborted();
    verifier(erreur.code === 1 && erreur.stdout === "" && erreur.stderr === "", "Le groupe GDAL ne peut pas être inspecté.");
    releve = ""; // Avec cette sélection, ps annonce une session vide par un statut 1 sans sortie.
  }
  const membres = [];
  for (const ligne of releve ? releve.split("\n") : []) {
    const champs = ligne.match(/^\s*(\d+)\s+(\d+)\s+(\S+)\s*$/);
    verifier(champs, "Le relevé du groupe GDAL est illisible.");
    const [, membre, groupe, etat] = champs;
    if (groupe === String(pid) && !/^[ZX]/.test(etat)) membres.push(membre);
  }
  if (enfant.fini && membres.length === 0) enfant.groupeVide = true;
  return membres;
}

async function signaler(enfant, signalUnix, signal) {
  signal.throwIfAborted();
  if (!enfant.groupe) {
    if (!enfant.fini) enfant.processus.kill(signalUnix);
    return;
  }
  const membres = await membresGroupe(enfant, signal);
  if (membres.length === 0) return;
  const marqueur = `B0E_GROUPE=${enfant.groupe}`;
  for (const pid of membres) {
    if (!(await lireMarqueurs(pid, signal)).split("\0").includes(marqueur)) continue;
    signal.throwIfAborted();
    try {
      process.kill(-enfant.processus.pid, signalUnix);
    } catch (erreur) {
      if (erreur.code !== "ESRCH") throw erreur;
    }
    return;
  }
  verifier((await membresGroupe(enfant, signal)).length === 0, "L'identité du groupe GDAL ne peut pas être confirmée.");
}

async function arreter(enfant, signalUnix, delai = ATTENTE_CI_MS) {
  let signalEnvoye = false;
  await patienter(async (signal) => {
    if (!signalEnvoye) {
      await signaler(enfant, signalUnix, signal);
      signalEnvoye = true;
    }
    return enfant.fini && (await membresGroupe(enfant, signal)).length === 0;
  }, "Le processus du banc ou un de ses descendants ne s'est pas arrêté.", delai, 50, null);
}

async function portLibre() {
  const serveur = createServer();
  return new Promise((resoudre, rejeter) => {
    serveur.once("error", rejeter);
    serveur.listen(0, HOTE, () => {
      const { port } = serveur.address();
      serveur.close((erreur) => erreur ? rejeter(erreur) : resoudre(port));
    });
  });
}

async function ecouteVerifiee(api, port, signal) {
  verifier(!api.fini && api.processus.pid, "L’API du banc s'est arrêtée avant le relevé.");
  const ligne = await commandeSonde("ss", ["-H", "-ltnp", `sport = :${port}`], signal,
    "L’identité du port API du banc n’est pas observable.");
  if (!ligne) return false;
  verifier(!ligne.includes("\n") && ligne.trim().split(/\s+/)[3] === `${HOTE}:${port}`
    && ligne.includes(`pid=${api.processus.pid},`), "Le port API est occupé par un autre processus ou n'est pas local.");
  return true;
}

function sante(port, arret = ARRET.signal) {
  const debut = performance.now();
  return new Promise((resoudre) => {
    const fin = (code, db = null) => resoudre({ code, db, ms: performance.now() - debut });
    // Connexion TCP directe en loopback. Le délai de lecture laisse répondre la sonde SQL bornée à 3 s.
    const signal = AbortSignal.any([arret, AbortSignal.timeout(CONNEXION_MS)]);
    const requete = get({ host: HOTE, port, path: "/health", agent: false, signal }, (r) => {
      let corps = "";
      r.setEncoding("utf8");
      r.on("data", (morceau) => { corps += morceau; });
      r.once("error", () => fin(null));
      r.once("end", () => {
        try {
          const { db } = JSON.parse(corps);
          fin(r.statusCode, db === "ok" || db === "unavailable" ? db : null);
        } catch {
          fin(r.statusCode);
        }
      });
    });
    requete.once("error", () => fin(null));
  });
}

async function apiDisponible(api, port) {
  return patienter(async (signal) => {
    if (!await ecouteVerifiee(api, port, signal)) return false;
    const r = await sante(port, signal);
    return r.code === 200 && r.db === "ok" && r;
  }, "L’API du banc n'a pas retrouvé sa santé.");
}

async function connexions(db) {
  const { rows: [r] } = await db.query(`SELECT
    count(*) FILTER (WHERE datname = current_database() AND application_name = 'fadi-api')::int AS api,
    count(*) FILTER (WHERE datname = current_database() AND application_name = 'fadi-terrain')::int AS terrain,
    count(*) FILTER (WHERE datname = current_database() AND application_name = 'geodata-reference')::int AS imports,
    count(*)::int AS clients
    FROM pg_stat_activity WHERE backend_type = 'client backend'`);
  return r;
}

async function charge(db, port) {
  let suivant = 0;
  let termine = false;
  const reponses = [];
  let picApi = 0;
  let picClients = 0;
  const echantillonner = async () => {
    do {
      const compte = await connexions(db);
      picApi = Math.max(picApi, compte.api);
      picClients = Math.max(picClients, compte.clients);
      if (!termine) await attendre(20, undefined, { signal: ARRET.signal });
    } while (!termine);
  };
  const lot = async () => {
    while (suivant < REQUETES) {
      ARRET.signal.throwIfAborted();
      suivant++;
      reponses.push(await sante(port));
    }
  };
  const demandes = Promise.allSettled(Array.from({ length: PARALLELES }, lot)).finally(() => { termine = true; });
  const resultats = await Promise.allSettled([demandes, echantillonner()]);
  ARRET.signal.throwIfAborted();
  verifier(resultats.every((r) => r.status === "fulfilled") && reponses.length === REQUETES, "La charge ou l'observation PostgreSQL est incomplète.");
  const codes = {};
  for (const { code } of reponses) codes[code ?? "sans réponse"] = (codes[code ?? "sans réponse"] ?? 0) + 1;
  const durees = reponses.map((r) => r.ms).sort((a, b) => a - b);
  const centile = (p) => Math.round(durees[Math.ceil(p * durees.length) - 1]);
  return { codes, saines: reponses.filter((r) => r.code === 200 && r.db === "ok").length,
    p50Ms: centile(0.50), p95Ms: centile(0.95), maxMs: centile(1), picApi, picClients };
}

async function tacheFixture(enfants, mode, dossier, fixture, env, sortie) {
  const enfant = lancer(enfants, FIXTURE_TERRAIN, [mode, fixture], env, join(dossier, "fixture.log"), {
    node: ["--import", "tsx"], groupe: true, sortie,
  });
  await patienter(async (signal) => enfant.fini && (await membresGroupe(enfant, signal)).length === 0,
    "La préparation du traitement synthétique ne s'est pas terminée.");
  verifier(enfant.code === 0, "La préparation du traitement synthétique a échoué.");
}

async function executer(c, dossier, enfants, rapport, etape) {
  etape.nom = "identité du service";
  verifier(commande("git", ["rev-parse", "HEAD"]) === c.sha, "Le checkout ne correspond pas au SHA du run.");
  const imageId = inspecterService(c, true);
  etape.identiteVerifiee = true;
  const marqueur = randomBytes(24).toString("hex");
  psqlService(c, `CREATE SCHEMA b0e_identite;
    CREATE TABLE b0e_identite.service (jeton text NOT NULL);
    INSERT INTO b0e_identite.service VALUES (:'marqueur');`, ["-v", `marqueur=${marqueur}`]);
  // Le journal du service est imprimé par le runner : une requête en erreur (ALTER ROLE … PASSWORD compris) n'y est
  // jamais recopiée. Réglage écrit dans le PGDATA jetable, donc conservé à travers la coupure E3.
  psqlService(c, "ALTER SYSTEM SET log_min_error_statement = 'panic'; SELECT pg_reload_conf();");
  await patienter(async (signal) => await commandeSonde("docker", ["--host=unix:///var/run/docker.sock",
    "exec", c.service, "psql", "-XqAt", "-v", "ON_ERROR_STOP=1", "-U", UTILISATEUR_ADMIN, "-d", c.base,
    "-c", "SHOW log_min_error_statement;"], signal, "La configuration du journal PostgreSQL n’est pas observable.") === "panic",
  "Le journal du service recopierait les requêtes en erreur.", CONNEXION_MS, 200);
  // Remplace le mot de passe d'amorçage du workflow, déductible du numéro de run. La requête passe par l'entrée standard
  // de psql : le nouveau mot de passe n'apparaît ni dans les arguments d'un processus ni dans l'environnement.
  psqlService(c, `ALTER ROLE ${UTILISATEUR_ADMIN} PASSWORD '${c.motDePasseAdmin}';`);
  rapport.postgres = { imageId, ...await attesterBase(c, marqueur) };
  rapport.postgres.motDePasseAdmin = "tiré au sort par le banc";
  rapport.postgres.requetesEnErreurJournalisees = false;

  etape.nom = "migrations";
  const password = randomBytes(24).toString("hex");
  const admin = identifiants(c, UTILISATEUR_ADMIN, c.motDePasseAdmin);
  const env = environnement(dossier, identifiants(c, "fadi_app", password));
  await mkdir(env.GEODATA_TERRAIN_DIR, { mode: 0o700 });
  await writeFile(join(env.GEODATA_TERRAIN_DIR, ".b0e-fixture"), `${marqueur}\n`, { flag: "wx", mode: 0o600 });
  const migration = lancer(enfants, API, [], {
    ...env, DATABASE_URL: admin, DATABASE_MIGRATION_URL: admin, MIGRATE_ONLY: "1", FADI_APP_DB_PASSWORD: password,
  }, join(dossier, "migration.log"));
  await patienter(() => migration.fini, "La migration n'est pas terminée dans la fenêtre CI.");
  verifier(migration.code === 0, "Les migrations PostgreSQL ont échoué.");
  await attesterRole(c, password);
  psqlService(c, "GRANT USAGE ON SCHEMA b0e_identite TO fadi_app; GRANT SELECT ON TABLE b0e_identite.service TO fadi_app;");

  etape.nom = "fixture synthétique";
  const fixture = join(dossier, "fixture-terrain");
  const envFixture = { PATH: env.PATH, TZ: env.TZ, TMPDIR: dossier };
  rapport.gdal = commande("gdalinfo", ["--version"], { message: "La version GDAL du banc n’est pas observable." });
  await tacheFixture(enfants, "generer", dossier, fixture, envFixture);
  const manifeste = await readFile(join(fixture, "manifest.json"));
  rapport.fixture = { manifeste: JSON.parse(manifeste.toString("utf8")), octetsManifeste: manifeste.length,
    sha256: createHash("sha256").update(manifeste).digest("hex") };
  const sortieArchive = join(dossier, "fixture-archive.json");
  await tacheFixture(enfants, "archiver", dossier, fixture, envFixture, sortieArchive);
  const archive = JSON.parse(await readFile(sortieArchive, "utf8"));
  const archiveRelue = await readFile(`${fixture}.tar.gz`);
  verifier(archiveRelue.length > 0 && archive?.octets === archiveRelue.length
    && archive.empreinte === createHash("sha256").update(archiveRelue).digest("hex"),
  "La preuve de l’archive de fixture du run est incomplète.");
  rapport.fixture.archive = { nom: "fixture-terrain.tar.gz", empreinte: archive.empreinte, octets: archive.octets };

  const port = await portLibre();
  const journalApi = join(dossier, "api.log");
  const lancerApi = () => lancer(enfants, API, [], { ...env, PORT: String(port) }, journalApi);
  etape.nom = "E1 démarrage";
  const demarrage = performance.now();
  let api = lancerApi();
  await apiDisponible(api, port);
  rapport.E1 = { ms: Math.round(performance.now() - demarrage), connexions: await observer(c, connexions) };

  etape.nom = "E2 concurrence";
  rapport.E2 = await observer(c, (db) => charge(db, port));
  verifier(rapport.E2.saines === REQUETES && rapport.E2.picApi <= PLAFOND_API
    && rapport.E2.picClients <= rapport.postgres.maxConnexions,
    "La charge de référence n'a pas respecté les réponses ou le plafond du pool existants.");

  etape.nom = "E3 coupure et travailleur terrain";
  const journalTerrain = join(dossier, "terrain.log");
  const terrain = lancer(enfants, TRAVAILLEUR, ["--continu", "5"], env, journalTerrain, { groupe: true });
  const actifAvant = await patienter(async () => !terrain.fini && await observer(c, async (db) => (await connexions(db)).terrain),
    "Aucune connexion du travailleur terrain avant la coupure.");
  verifier(actifAvant <= PLAFOND_TERRAIN, "Le pool du travailleur dépasse son plafond existant.");
  const inspectionAvant = inspecterService(c, true);
  verifier(inspectionAvant === imageId, "L’image du service a changé.");
  await attesterBase(c, marqueur);
  const debutCoupure = performance.now();
  docker(["container", "stop", c.service], { message: "Arrêt du seul service PostgreSQL B0e impossible." });
  inspecterService(c, false);
  // Les tours continuent tant que la base est arrêtée. Seules les nouvelles lignes attestent cette coupure.
  const journalTerrainDepuisCoupure = (await stat(journalTerrain)).size;
  const degrade = await patienter(async (signal) => {
    verifier(await ecouteVerifiee(api, port, signal), "L'API n'écoute plus pendant la coupure.");
    const r = await sante(port, signal);
    return r.code === 503 && r.db === "unavailable" && r;
  }, "Aucun état dégradé 503 observé pendant la coupure.");
  rapport.E3 = { codeEnCoupure: degrade.code, observation503ApresMs: Math.round(performance.now() - debutCoupure) };
  await patienter(async (signal) => {
    verifier(!terrain.fini, "Le travailleur terrain s’est arrêté pendant la coupure.");
    const journal = await readFile(journalTerrain, { signal });
    verifier(!terrain.fini, "Le travailleur terrain s’est arrêté pendant la lecture de la coupure.");
    const lignes = lignesCompletesDepuis(journal, journalTerrainDepuisCoupure);
    verifier(lignes !== null, "Le journal du travailleur terrain a rétréci pendant la coupure.");
    return lignes.some((ligne) => /^Base injoignable \(.+\) : nouveau tour dans \d+ s\.$/.test(ligne));
  }, "Aucun nouveau tour interrompu du travailleur terrain n'a été observé pendant la coupure.");
  rapport.E3.travailleurDegradeApresMs = Math.round(performance.now() - debutCoupure);
  inspecterService(c, false);
  const reprise = performance.now();
  docker(["container", "start", c.service], { message: "Redémarrage du seul service PostgreSQL B0e impossible." });
  verifier(inspecterService(c, true) === imageId, "Le service redémarré ne correspond pas au conteneur arrêté.");
  await apiDisponible(api, port);
  Object.assign(rapport.E3, { repriseDepuisRelanceMs: Math.round(performance.now() - reprise),
    indisponibiliteDepuisArretMs: Math.round(performance.now() - debutCoupure), apiIdentique: true });
  await attesterBase(c, marqueur);
  const actifApres = await patienter(async () => !terrain.fini && await observer(c, async (db) => (await connexions(db)).terrain),
    "Aucune connexion du même travailleur terrain après la coupure.");
  verifier(actifApres <= PLAFOND_TERRAIN, "Le pool du travailleur dépasse son plafond existant après la reprise.");
  rapport.travailleur = { reprise: true, connexionsAvant: actifAvant, connexionsApres: actifApres };

  etape.nom = "charge GDAL et API après reprise";
  const santeAvantCharge = await apiDisponible(api, port);
  const engager = async () => {
    const sortie = join(dossier, "fixture-engagee.json");
    await tacheFixture(enfants, "engager", dossier, fixture, { ...env, B0E_FIXTURE_JETON: marqueur }, sortie);
    const engagee = JSON.parse(await readFile(sortie, "utf8"));
    const originalArchive = rapport.fixture.manifeste.fichiers["plan.tif"];
    verifier(engagee.empreinte === originalArchive.empreinte && engagee.octets === originalArchive.octets,
      "L’original engagé diffère du TIFF de l’archive de ce run.");
    return engagee;
  };
  rapport.travailleur.chargeGDAL = await observer(c, (db) => observerChargeTerrain({
    db, terrain, api, dossierTerrain: env.GEODATA_TERRAIN_DIR, engager, sante: (signal) => sante(port, signal),
    connexions, patienter, signal: ARRET.signal,
  }));
  const pic = rapport.travailleur.chargeGDAL.picConnexions;
  verifier(pic.api <= PLAFOND_API && pic.terrain <= PLAFOND_TERRAIN && pic.clients <= rapport.postgres.maxConnexions,
    "Les connexions relevées pendant le traitement dépassent un plafond configuré du banc.");
  rapport.travailleur.chargeGDAL.santeAvant = santeAvantCharge;
  rapport.travailleur.chargeGDAL.santeApres = await apiDisponible(api, port);
  await arreter(terrain, "SIGTERM");

  etape.nom = "E4 arrêt propre";
  const limiteEcoute = AbortSignal.any([ARRET.signal, AbortSignal.timeout(ATTENTE_CI_MS)]);
  verifier(!api.fini && await ecouteVerifiee(api, port, limiteEcoute),
    "L'API était déjà arrêtée avant le SIGTERM du banc : E4 non provoqué.");
  const arret = performance.now();
  // Le signal doit être réellement remis au processus vivant : kill() rend faux si l'enfant a fini entre-temps.
  verifier(!api.fini && api.processus.kill("SIGTERM") === true, "SIGTERM non remis à l'API : E4 non provoqué.");
  await patienter(() => api.fini, "Le processus du banc ne s'est pas arrêté.", ATTENTE_ARRET_CI_MS, 50, null);
  verifier(api.code === 0, "L’API n'a pas rendu un arrêt propre.");
  rapport.E4 = { signalEnvoye: "SIGTERM", arretProcessusMs: Math.round(performance.now() - arret), connexions: await observer(c, connexions) };
  await patienter(async () => (await observer(c, connexions)).api === 0,
    "Une connexion API reste après l'arrêt propre.", ATTENTE_ARRET_CI_MS);
  rapport.E4.connexionsRenduesApresMs = Math.round(performance.now() - arret);

  etape.nom = "E5 arrêt brutal et retour";
  api = lancerApi();
  await apiDisponible(api, port);
  const arretBrutal = performance.now();
  await arreter(api, "SIGKILL");
  verifier(api.signal === "SIGKILL", "L'arrêt brutal de l’API n'a pas été observé.");
  rapport.E5 = { connexionsAuPremierReleveApresArret: await observer(c, connexions) };
  await patienter(async () => (await observer(c, connexions)).api === 0,
    "Les connexions de l’API arrêtée brutalement ne sont pas rendues.", ATTENTE_ARRET_CI_MS);
  rapport.E5.connexionsRenduesApresMs = Math.round(performance.now() - arretBrutal);
  const relance = performance.now();
  api = lancerApi();
  await apiDisponible(api, port);
  Object.assign(rapport.E5, { redemarrageMs: Math.round(performance.now() - relance),
    connexionsApresRedemarrage: await observer(c, connexions) });
  await arreter(api, "SIGTERM", ATTENTE_ARRET_CI_MS);
}

/**
 * Détruit le conteneur du service et ses volumes (le PGDATA vit dans sa couche inscriptible, qui survit à un arrêt),
 * puis vérifie qu'il n'existe plus. Seul l'ID Actions attesté est visé.
 */
function detruireService(c) {
  docker(["container", "rm", "--force", "--volumes", c.service], { message: "Destruction du service PostgreSQL B0e impossible." });
  verifier(absenceConfirmee(c), "L'absence du service PostgreSQL B0e après sa destruction n'est pas confirmée.");
}

/**
 * Vrai seulement si Docker a répondu et affirme que l'ID n'existe pas (statut 1 et « No such … »). Un délai dépassé,
 * un statut nul, un démon injoignable ou toute autre erreur signifient « inspection impossible », jamais « absent ».
 */
function absenceConfirmee(c) {
  const r = spawnSync("docker", ["--host=unix:///var/run/docker.sock", "container", "inspect", c.service],
    { cwd: RACINE, env: { PATH: envCI.PATH }, timeout: ATTENTE_CI_MS, encoding: "utf8" });
  return r.error === undefined && r.signal === null && r.status === 1 && /\bNo such (container|object)\b/i.test(r.stderr ?? "");
}

/** Identité du service avant destruction : ID Actions, image, étiquettes du run et réseau, quel que soit son état. */
function identiteAvantDestruction(c) {
  const [service] = JSON.parse(docker(["container", "inspect", c.service]));
  verifier(service?.Id === c.service && service.Config.Image === IMAGE
    && service.Config.Labels?.["fadi.b0e.run"] === c.run && service.Config.Labels?.["fadi.b0e.attempt"] === c.tentative
    && service.HostConfig.NetworkMode === c.reseau, "Identité du conteneur B0e non vérifiée : destruction refusée.");
}

/** Nom et code d'une erreur, jamais son message (il peut contenir une URL de connexion avec son mot de passe). */
function natureErreur(erreur) {
  const nom = erreur && typeof erreur.name === "string" ? erreur.name.slice(0, 64) : typeof erreur;
  const code = erreur && (typeof erreur.code === "string" || typeof erreur.code === "number") ? String(erreur.code).slice(0, 64) : null;
  return { nom, code };
}

function motifBanc(erreur) {
  return erreur instanceof ErreurBanc || erreur instanceof ErreurAttente || erreur instanceof ErreurChargeTerrain
    ? erreur.message : "Un contrôle technique n’a pas abouti.";
}

async function main() {
  const c = configurer();
  process.umask(0o077);
  const dossier = await mkdtemp(join(c.temporaire, "fadi-b0e-"));
  const enfants = new Set();
  const etape = { nom: "préparation", identiteVerifiee: false };
  const rapport = { sha: c.sha, run: c.run, tentative: c.tentative, debutUtc: new Date().toISOString(),
    node: process.version, architecture: process.arch, processeursDisponibles: availableParallelism(),
    plafondMemoireProcessusOctets: process.constrainedMemory() || null,
    quotasCgroupServiceEtEnfants: "non évalués · aucune lecture des cgroups de PostgreSQL ou des enfants dans ce protocole",
    portee: "Banc CI jetable fadi-lourd.", preproduction: "non évaluée · relevé séparé de la session désignée",
    verdict: "incomplet" };
  const interrompre = () => ARRET.abort(new ErreurBanc("Le banc a été interrompu."));
  process.once("SIGINT", interrompre);
  process.once("SIGTERM", interrompre);
  let observe = false;
  try {
    await executer(c, dossier, enfants, rapport, etape);
    observe = true;
  } catch (erreur) {
    rapport.incident = { etape: etape.nom, motif: motifBanc(erreur), erreur: natureErreur(erreur) };
    process.exitCode = 1;
  } finally {
    const nettoyages = await Promise.allSettled([...enfants].map((enfant) => arreter(enfant, "SIGKILL", CONNEXION_MS)));
    if (nettoyages.some((nettoyage) => nettoyage.status === "rejected")) {
      rapport.nettoyage = "Un processus du banc n’a pas confirmé sa fin.";
      process.exitCode = 1;
    }
    try {
      await rm(dossier, { recursive: true, force: true });
    } catch (erreur) {
      rapport.nettoyageDossier = { motif: "Le répertoire temporaire du banc n’a pas pu être retiré.", erreur: natureErreur(erreur) };
      process.exitCode = 1;
    }
    // Le verdict n'est rendu qu'après la destruction confirmée de la base : un arrêt du job ne laisse aucune donnée.
    // Seul un conteneur dont l'identité a été vérifiée (au départ, puis juste avant) est détruit.
    let detruit = false;
    try {
      if (!etape.identiteVerifiee) {
        rapport.destruction = absenceConfirmee(c) ? "Service PostgreSQL absent, absence vérifiée."
          : { motif: "Identité du service jamais vérifiée : destruction non tentée, conteneur laissé au nettoyage du runner." };
        detruit = typeof rapport.destruction === "string";
      } else if (absenceConfirmee(c)) {
        rapport.destruction = "Service PostgreSQL déjà absent, absence vérifiée.";
        detruit = true;
      } else {
        identiteAvantDestruction(c);
        detruireService(c);
        rapport.destruction = "Service PostgreSQL et PGDATA détruits, absence vérifiée.";
        detruit = true;
      }
    } catch (erreur) {
      rapport.destruction = { motif: "Destruction du service non confirmée.", erreur: natureErreur(erreur) };
    }
    if (!detruit) process.exitCode = 1;
    if (detruit && observe && rapport.nettoyageDossier === undefined && rapport.nettoyage === undefined) {
      rapport.verdict = "E1 à E5, reprise et traitement GDAL synthétique observés";
    }
    rapport.finUtc = new Date().toISOString();
    const json = JSON.stringify(rapport, null, 2);
    console.log(json);
    await appendFile(c.resume, `## B0e · banc serveur isolé\n\n\`\`\`json\n${json}\n\`\`\`\n`);
    process.removeListener("SIGINT", interrompre);
    process.removeListener("SIGTERM", interrompre);
  }
}

main().catch((erreur) => {
  const { nom, code } = natureErreur(erreur);
  console.error(`${motifBanc(erreur)} (${nom}${code ? `, ${code}` : ""})`);
  process.exitCode = 1;
});
