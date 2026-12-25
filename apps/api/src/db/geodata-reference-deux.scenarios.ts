/**
 * CPT-034 (B0f, C33) : import automatique GeoData avec deux serveurs réels sur la même base.
 *
 * Rien n'est doublé : le serveur de l'API et l'outil d'import sont construits comme pour la production, dans un dossier
 * jetable, à côté d'une seule fiche fabriquée pour l'essai (aucune donnée réelle, aucun téléchargement). Chaque instance
 * est un processus à part, avec son port ; l'état est lu par `GET /version/donnees`, comme le fait l'exploitant.
 *
 * Aucune attente au hasard : l'essai tient lui-même le verrou de la fiche (`geodata_import:<clé>`), ce qui retient
 * l'import au milieu de son travail aussi longtemps qu'il le faut, puis le rend.
 */
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type AddressInfo } from "node:net";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import type { Pool, PoolClient } from "pg";
import { IMPORT_DEJA_EN_COURS, type EtatImportAuto } from "../lib/geodata/import-auto.js";

const API = fileURLToPath(new URL("../../", import.meta.url));
const DELAI = 60_000;

interface Banc { dossier: string; cle: string; url: string; pool: Pool; instances: Instance[] }
interface Instance { processus: ChildProcess; base: string; journal: () => string }
export type ScenarioDeux = { nom: string; executer: (banc: Banc) => Promise<void> };

/** Serveur, outil d'import et fiche fabriquée, côte à côte sous `dist/` (dossier ignoré par git). */
export async function preparerBanc(pool: Pool, url: string): Promise<Banc> {
  const suffixe = randomUUID().slice(0, 8);
  const cle = `essai-deux-serveurs-${suffixe}`;
  const dossier = join(API, "dist", `essai-deux-serveurs-${suffixe}`);
  const donnees = join(dossier, "geodata-sources", "donnees");
  mkdirSync(donnees, { recursive: true });
  const paquet = JSON.parse(readFileSync(join(API, "package.json"), "utf8")) as { dependencies?: Record<string, string>; devDependencies?: Record<string, string> };
  const modele = (nom: string) => join(API, "../../packages", nom, "src/index.ts");
  await build({
    entryPoints: { server: join(API, "src/server.ts"), "geodata-reference": join(API, "src/db/geodata-reference.ts") },
    outdir: dossier, bundle: true, platform: "node", format: "esm", target: "node22", logLevel: "error",
    // Mêmes règles que `scripts/build.mjs` : paquets npm laissés dehors, paquets du dépôt compilés depuis leurs sources.
    external: [...Object.keys({ ...paquet.dependencies, ...paquet.devDependencies }).filter((n) => !n.startsWith("@parcours/") && n !== "earcut"), "occt-wasm"],
    alias: Object.fromEntries(["domain-model", "core-geometry", "geometry-exact", "geodata-model"].map((n) => [`@parcours/${n}`, modele(n)])),
  });
  // Données du Parcours lues au démarrage du serveur (`runtime-paths.ts`), copiées comme par la construction.
  cpSync(join(API, "src/data"), join(dossier, "data"), { recursive: true });
  const contenu = JSON.stringify({ type: "FeatureCollection", features: [1, 2].map((n) => (
    { type: "Feature", properties: { code: `E${n}`, nom: `Point d'essai ${n}` }, geometry: { type: "Point", coordinates: [n / 10, n / 10] } })) });
  writeFileSync(join(donnees, "essai.geojson"), contenu);
  writeFileSync(join(dossier, "geodata-sources", `${cle}.json`), JSON.stringify({
    cle, titre: "Essai à deux serveurs", description: "Fiche fabriquée pour l'essai.", producteur: "Essai", theme: "infrastructures", couverture: "Aucune",
    version: {
      libelle: "Essai", url: null, fichier: "donnees/essai.geojson", empreinte: createHash("sha256").update(contenu).digest("hex"),
      periode: "Sans objet", licence: "Sans objet", attribution: "Essai", precision: "Sans objet", synthetique: true, conditions: "Essai",
      droits: Object.fromEntries(["consultation", "stockage", "calcul", "tuiles", "commercial", "partage", "telechargement", "export"].map((d) => [d, "autorise"])),
    },
    couche: { titre: "Essai", description: "Essai", niveau: null, champCode: "code", champNom: "nom", proprietesExposees: ["code", "nom"], styleDefaut: { mode: "simple", couleur: "#6a3d9a" } },
    indicateurs: [], superficie: false,
  }));
  return { dossier, cle, url, pool, instances: [] };
}

export async function rangerBanc(banc: Banc): Promise<void> {
  for (const i of banc.instances) await tuer(i);
  // Une version publiée ne s'efface pas (règle de la base) : elle est retirée du catalogue de la base d'essai.
  await banc.pool.query(
    `UPDATE geodata_versions v SET etat = 'retiree', retiree_le = now(), motif_retrait = 'Fin de l''essai' FROM geodata_sources s
      WHERE s.id = v.source_id AND s.cle = $1 AND v.etat = 'publiee'`, [banc.cle]);
  rmSync(banc.dossier, { recursive: true, force: true });
}

const portLibre = () => new Promise<number>((resolve, reject) => {
  const s = createServer().once("error", reject).listen(0, "127.0.0.1", () => { const { port } = s.address() as AddressInfo; s.close(() => resolve(port)); });
});

async function attendre<T>(quoi: string, lire: () => Promise<T | null | undefined | false>, contexte: () => string = () => ""): Promise<T> {
  for (const fin = Date.now() + DELAI; Date.now() < fin;) {
    const v = await lire();
    if (v) return v;
    await new Promise((r) => setTimeout(r, 40));
  }
  throw new Error(`Délai dépassé : ${quoi}. ${contexte().slice(-1500)}`);
}

/** Démarre un serveur : processus chef de son groupe, pour pouvoir couper d'un coup le serveur et son import. */
async function demarrer(banc: Banc): Promise<Instance> {
  const port = await portLibre();
  const env: NodeJS.ProcessEnv = {
    ...process.env, DATABASE_URL: banc.url, PORT: String(port), HOST: "127.0.0.1", NODE_ENV: "development", MAIL_TRANSPORT: "console",
    ACCOUNT_WORKERS: "0", STUDIO_SURVEILLANCE: "0", EXTENSIONS_DEPOT_AUTO: "non", GEODATA_ENABLED: "true", GEODATA_PROVISOIRES: "",
  };
  // Le serveur démarre comme en service : rien de l'essai (Vitest, base d'essai) ni aucun réglage de l'import n'est hérité.
  for (const nom of Object.keys(env)) if (/^(VITEST|TEST_DATABASE|GEODATA_IMPORT_AUTO|MIGRATE_|DATABASE_MIGRATION_URL|WEB_DIST)/.test(nom)) delete env[nom];
  const processus = spawn(process.execPath, [join(banc.dossier, "server.js")], { cwd: banc.dossier, env, detached: true, stdio: ["ignore", "pipe", "pipe"] });
  let sortie = "";
  for (const flux of [processus.stdout!, processus.stderr!]) flux.on("data", (b: Buffer) => { sortie = (sortie + b.toString()).slice(-20_000); });
  const instance = { processus, base: `http://127.0.0.1:${port}`, journal: () => sortie };
  banc.instances.push(instance);
  return instance;
}

/** Un serveur tombé fait échouer l'essai tout de suite, avec son journal. */
const vivant = <T>(i: Instance, lire: () => Promise<T>): Promise<T> => {
  assert.equal(i.processus.exitCode, null, `serveur arrêté : ${i.journal()}`);
  return lire();
};
const etat = async (i: Instance): Promise<EtatImportAuto | null> => {
  try { return ((await (await fetch(`${i.base}/version/donnees`)).json()) as { geodata: EtatImportAuto }).geodata; } catch { return null; }
};
const attendreEtat = (i: Instance, voulu: EtatImportAuto["etat"]) => attendre(`import « ${voulu} »`, () => vivant(i, async () => {
  const e = await etat(i);
  return e?.etat === voulu ? e : null;
}), i.journal);

async function finDe(i: Instance): Promise<void> {
  if (i.processus.exitCode === null && i.processus.signalCode === null) await new Promise((r) => i.processus.once("exit", r));
}
/** Coupure franche : le serveur et son import tombent ensemble, sans avoir le temps de rien ranger. */
async function tuer(i: Instance): Promise<void> {
  try { process.kill(-i.processus.pid!, "SIGKILL"); } catch { /* groupe déjà fini */ }
  await finDe(i);
}

const versions = async (b: Banc) => (await b.pool.query<{ id: string; etat: string; objets: number }>(
  `SELECT v.id, v.etat, (SELECT count(*)::int FROM geodata_objets o JOIN geodata_couches c ON c.id = o.couche_id WHERE c.version_id = v.id) AS objets
     FROM geodata_versions v JOIN geodata_sources s ON s.id = v.source_id WHERE s.cle = $1`, [b.cle])).rows;
const publications = async (b: Banc, id: string) => (await b.pool.query<{ n: number }>(
  "SELECT count(*)::int AS n FROM geodata_journal WHERE action = 'version.publiee' AND ressource = $1", [id])).rows[0]!.n;

/** Verrou à clé entière (`pg_advisory_lock(bigint)`) reconnu par ses 64 bits : haut dans `classid`, bas dans `objid`, `objsubid` 1. */
const VERROU = `locktype = 'advisory' AND objsubid = 1 AND database = (SELECT oid FROM pg_database WHERE datname = current_database())
          AND classid = ((hashtext($1)::bigint >> 32) & 4294967295)::oid AND objid = (hashtext($1)::bigint & 4294967295)::oid`;

/** Tient le verrou de la fiche pendant `faire` : l'import s'y arrête, en plein travail, son verrou d'exclusivité pris. */
async function enRetenant(b: Banc, faire: (retenu: () => Promise<boolean>) => Promise<void>): Promise<void> {
  const client: PoolClient = await b.pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [`geodata_import:${b.cle}`]);
    await faire(async () => (await client.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM pg_locks WHERE NOT granted AND ${VERROU}`, [`geodata_import:${b.cle}`])).rows[0]!.n > 0);
  } finally {
    await client.query("ROLLBACK").catch(() => undefined);
    client.release();
  }
}

/** Rien de l'import coupé ne reste : ni version, ni verrou d'exclusivité tenu par une connexion morte. */
async function rienNeReste(b: Banc) {
  assert.deepEqual(await versions(b), []);
  await attendre("verrou d'exclusivité rendu", async () => (await b.pool.query<{ n: number }>(
    `SELECT count(*)::int AS n FROM pg_locks WHERE granted AND ${VERROU}`, ["geodata_import_auto"])).rows[0]!.n === 0);
}

/** Les scénarios se suivent sur la même base : l'import n'aboutit qu'au dernier. */
export const scenariosDeuxServeurs: ScenarioDeux[] = [
  {
    nom: "arrêt demandé en plein import : le serveur s'arrête, rien n'est écrit à moitié, le verrou est rendu",
    async executer(b) {
      await enRetenant(b, async (retenu) => {
        const a = await demarrer(b);
        await attendre("import retenu sur la fiche", () => vivant(a, retenu), a.journal);
        assert.equal((await etat(a))?.etat, "en-cours");
        assert.equal((await fetch(`${a.base}/health`)).status, 200, "l'API répond pendant l'import");
        a.processus.kill("SIGTERM");
        await finDe(a);
        assert.equal(a.processus.exitCode, 0, a.journal());
        await rienNeReste(b);
      });
    },
  },
  {
    nom: "coupure franche en plein import : rien n'est écrit à moitié, le verrou est rendu",
    async executer(b) {
      await enRetenant(b, async (retenu) => {
        const a = await demarrer(b);
        await attendre("import retenu sur la fiche", () => vivant(a, retenu), a.journal);
        await tuer(a);
        await rienNeReste(b);
      });
    },
  },
  {
    nom: "deux serveurs relancés ensemble : un seul importe, l'autre le dit, la base reçoit une seule version publiée",
    async executer(b) {
      const [x, y] = [await demarrer(b), await demarrer(b)];
      await enRetenant(b, async (retenu) => {
        await attendre("import retenu sur la fiche", retenu, () => x.journal() + y.journal());
        const ecarte = await attendre("serveur écarté", async () => {
          for (const i of [x, y]) if ((await etat(i))?.etat === "termine") return i;
          return null;
        }, () => x.journal() + y.journal());
        assert.equal((await etat(ecarte))?.message, IMPORT_DEJA_EN_COURS);
        assert.equal((await etat(ecarte === x ? y : x))?.etat, "en-cours");
        assert.deepEqual(await versions(b), []);
      });
      const bilans = (await Promise.all([x, y].map((i) => attendreEtat(i, "termine")))).map((e) => e.message ?? "");
      assert.equal(bilans.filter((m) => m === IMPORT_DEJA_EN_COURS).length, 1, bilans.join(" | "));
      assert.equal(bilans.filter((m) => m.includes("1 version préparée, 1 publiée")).length, 1, bilans.join(" | "));
      const [v, ...autres] = await versions(b);
      assert.deepEqual(autres, []);
      assert.deepEqual({ etat: v!.etat, objets: v!.objets }, { etat: "publiee", objets: 2 });
      assert.equal(await publications(b, v!.id), 1);
      await tuer(x); await tuer(y);

      // Redémarrage suivant : la fiche est reconnue, rien n'est recréé ni publié une seconde fois.
      const z = await demarrer(b);
      const bilan = (await attendreEtat(z, "termine")).message ?? "";
      assert.match(bilan, /0 version préparée, 0 publiée, 0 retirée, 1 fiche déjà en base/);
      assert.deepEqual((await versions(b)).map((l) => l.id), [v!.id]);
      assert.equal(await publications(b, v!.id), 1);
      await tuer(z);
    },
  },
];
