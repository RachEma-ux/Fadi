/** Fixture B0e. Les seuls accès PostgreSQL sont dans `engager`, après vérification du banc jetable. */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { link, lstat, mkdir, mkdtemp, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { ETIQUETTE_TEST, ficheSynthetique, octetsFixture } from "../../apps/api/src/lib/geodata/terrain/fixtures-synthetiques.js";

const NOM_TIFF = "plan.tif";
const NOM_FICHE = "fiche.json";
const NOM_MANIFESTE = "manifest.json";
const ENTREES_ARCHIVE = [NOM_FICHE, NOM_MANIFESTE, NOM_TIFF] as const;
const CLE_FIXTURE = "test-b0e-plan-incline";
const NODATA = -9999;
const EQUIDISTANCE = 10;
// Le témoin TER-03 fait 80 × 60 cellules. Cette grille agrandie garde son relief borné et le même trou relatif.
const ECHELLE = 16;
const LARGEUR = 80 * ECHELLE;
const HAUTEUR = 60 * ECHELLE;
const PAS = 0.25;
const CELLULES_VALIDES = LARGEUR * HAUTEUR - (9 * ECHELLE) ** 2;

class ErreurFixture extends Error {}

function verifier(condition: unknown, message: string): asserts condition {
  if (!condition) throw new ErreurFixture(message);
}

function creerTiff(): Buffer {
  return octetsFixture({
    largeur: LARGEUR, hauteur: HAUTEUR, pas: PAS, nodata: NODATA,
    valeur: (colonne, ligne) => {
      const colTer03 = colonne / ECHELLE;
      const ligTer03 = ligne / ECHELLE;
      return colTer03 >= 31 && colTer03 < 40 && ligTer03 >= 26 && ligTer03 < 35 ? NODATA : 500 + 0.5 * colTer03;
    },
  });
}

const creerFiche = () => ficheSynthetique({ cle: CLE_FIXTURE, nodata: NODATA });
const json = (valeur: unknown) => `${JSON.stringify(valeur, null, 2)}\n`;

function relever(octets: Buffer) {
  return { empreinte: createHash("sha256").update(octets).digest("hex"), octets: octets.byteLength };
}

function manifeste(tiff: Buffer, fiche: Buffer) {
  return {
    schema: 1, provenance: ETIQUETTE_TEST,
    raster: { largeur: LARGEUR, hauteur: HAUTEUR, pasM: PAS, crs: "EPSG:2056", nodata: NODATA, cellulesValides: CELLULES_VALIDES },
    fichiers: { [NOM_TIFF]: relever(tiff), [NOM_FICHE]: relever(fiche) },
  };
}

async function generer(dossier: string) {
  await mkdir(dossier, { mode: 0o700 });
  const tiff = creerTiff();
  const fiche = Buffer.from(json(creerFiche()));
  const ecrire = (nom: string, octets: string | Buffer) => writeFile(join(dossier, nom), octets, { flag: "wx", mode: 0o600 });
  await ecrire(NOM_TIFF, tiff);
  await ecrire(NOM_FICHE, fiche);
  await ecrire(NOM_MANIFESTE, json(manifeste(tiff, fiche)));
}

async function verifierDossier(dossier: string) {
  const info = await lstat(dossier);
  verifier(info.isDirectory() && info.uid === process.getuid?.() && (info.mode & 0o077) === 0
    && await realpath(dossier) === dossier, "Dossier de fixture ou volume privé attendu.");
}

async function lireFichierPrive(dossier: string, nom: string, maximum: number) {
  const chemin = join(dossier, nom);
  const info = await lstat(chemin);
  verifier(info.isFile() && info.uid === process.getuid?.() && (info.mode & 0o077) === 0 && info.size <= maximum,
    "Fichier de fixture privé, borné et ordinaire attendu.");
  return readFile(chemin);
}

async function lireFixture(dossier: string) {
  await verifierDossier(dossier);
  const originalAttendu = creerTiff();
  const [tiff, fiche, integrite] = await Promise.all([
    lireFichierPrive(dossier, NOM_TIFF, originalAttendu.byteLength),
    lireFichierPrive(dossier, NOM_FICHE, 16_384),
    lireFichierPrive(dossier, NOM_MANIFESTE, 16_384),
  ]);
  verifier(originalAttendu.equals(tiff) && Buffer.from(json(creerFiche())).equals(fiche),
    "Les fichiers ne correspondent pas au profil synthétique TER-03 du banc.");
  verifier(Buffer.from(json(manifeste(tiff, fiche))).equals(integrite),
    "Empreintes ou déclaration du manifeste de fixture différentes.");
  return { tiff, fiche: creerFiche(), fichiers: { [NOM_FICHE]: fiche, [NOM_MANIFESTE]: integrite, [NOM_TIFF]: tiff }, ...relever(tiff) };
}

async function archiver(dossier: string) {
  const { fichiers, octets } = await lireFixture(dossier);
  const temporaire = await mkdtemp(join(dirname(dossier), ".b0e-archive-"));
  try {
    // L'archive ne relit pas les chemins contrôlés. Elle reçoit les octets déjà validés dans une copie privée.
    await Promise.all(ENTREES_ARCHIVE.map((nom) => writeFile(join(temporaire, nom), fichiers[nom], { flag: "wx", mode: 0o600 })));
    const options = { env: { PATH: "/usr/bin:/bin", LC_ALL: "C", TZ: "UTC" }, maxBuffer: octets + 65_536 };
    const tar = spawnSync("tar", ["--sort=name", "--format=ustar", "--mtime=@0", "--owner=0", "--group=0", "--numeric-owner",
      "--create", "--file=-", "--directory", temporaire, "--", ...ENTREES_ARCHIVE], options);
    verifier(tar.status === 0 && tar.stdout?.length, "La création du tar de la fixture a échoué.");
    const gzip = spawnSync("gzip", ["-n", "-c"], { ...options, input: tar.stdout });
    verifier(gzip.status === 0 && gzip.stdout?.length, "La compression de la fixture a échoué.");

    const archive = join(temporaire, "archive.tar.gz");
    await writeFile(archive, gzip.stdout, { flag: "wx", mode: 0o600 });
    // Le lien publie le résultat complet sans remplacer un fichier, même en cas d'appels concurrents.
    await link(archive, `${dossier}.tar.gz`).catch((erreur: NodeJS.ErrnoException) => {
      if (erreur.code === "EEXIST") throw new ErreurFixture("L'archive de la fixture existe déjà.");
      throw erreur;
    });
    return relever(gzip.stdout);
  } finally {
    await rm(temporaire, { recursive: true, force: true });
  }
}

async function engager(dossier: string) {
  const fixture = await lireFixture(dossier);
  const { DATABASE_URL: url, GEODATA_TERRAIN_DIR: volume, B0E_FIXTURE_JETON: jeton } = process.env;
  verifier(url && volume && isAbsolute(volume) && jeton && /^[a-f0-9]{48}$/.test(jeton), "Contexte du banc B0e incomplet.");
  const adresse = new URL(url);
  const base = adresse.pathname.slice(1);
  const port = Number(adresse.port);
  verifier(adresse.protocol === "postgresql:" && adresse.hostname === "127.0.0.1" && adresse.username === "fadi_app"
    && /^[a-f0-9]{48}$/.test(adresse.password) && /^fadi_b0e_[1-9]\d*_[1-9]\d*$/.test(base) && base.length <= 63
    && Number.isInteger(port) && port > 0 && port <= 65_535 && !adresse.hash && !adresse.search,
  "Une connexion applicative à la base locale et jetable B0e est requise.");
  const racine = resolve(volume);
  await verifierDossier(racine);
  const marqueurVolume = await lireFichierPrive(racine, ".b0e-fixture", 49);
  verifier(marqueurVolume.toString("utf8") === `${jeton}\n`, "Le volume ne correspond pas à la cible attestée.");

  const [pg, { importerTerrain }, { StockageTerrain, DOSSIERS_TERRAIN }, { LIMITES_TERRAIN, validerDeclarationTerrain }] = await Promise.all([
    import("pg"), import("../../apps/api/src/lib/geodata/terrain/import.js"),
    import("../../apps/api/src/lib/geodata/terrain/stockage.js"), import("@parcours/geodata-model"),
  ]);
  const d = validerDeclarationTerrain(fixture.fiche);
  verifier(d.ok && d.declaration.synthetique && d.declaration.acquisition.methode === "depot",
    "Déclaration de terrain synthétique déposé invalide.");
  const pool = new pg.default.Pool({
    host: "127.0.0.1", port, user: "fadi_app", password: adresse.password, database: base, ssl: false,
    application_name: "fadi-b0e-fixture", max: 1, connectionTimeoutMillis: 10_000, query_timeout: 120_000,
  });
  pool.on("error", () => { /* L'échec est rapporté sans journal de connexion. */ });
  const client = await pool.connect().catch(async (erreur: unknown) => {
    await pool.end();
    throw erreur;
  });
  client.on("error", () => { /* La requête en cours porte son verdict. */ });
  try {
    const identite = await client.query<{ base: string; role: string; jeton: string }>(
      "SELECT current_database() AS base, current_user AS role, jeton FROM b0e_identite.service",
    );
    verifier(identite.rows.length === 1 && identite.rows[0]?.base === base && identite.rows[0]?.role === "fadi_app"
      && identite.rows[0]?.jeton === jeton, "La base joignable ne correspond pas au marqueur du banc B0e.");

    const stockage = new StockageTerrain(racine);
    await stockage.preparer();
    for (const nom of DOSSIERS_TERRAIN) {
      const chemin = join(racine, nom);
      verifier((await lstat(chemin)).isDirectory() && await realpath(chemin) === chemin,
        "Un répertoire terrain sort du volume attesté.");
    }
    const depot = stockage.cheminDepot(d.declaration.fichier.nom);
    await writeFile(depot, fixture.tiff, { flag: "wx", mode: 0o600 });
    const copie = await lstat(depot);
    try {
      const r = await importerTerrain(client, stockage, d.declaration, { deposePar: null, quotaOctets: LIMITES_TERRAIN.quotaOctets });
      verifier(r.etat === "traitement" && r.motifs.length === 0 && r.empreinte === fixture.empreinte,
        "La version synthétique n'est pas prête à être traitée.");
      const archive = stockage.chemin(`originaux/${r.empreinte}`);
      verifier((await realpath(archive)) === archive && (await readFile(archive)).equals(fixture.tiff),
        "L'original archivé ne correspond pas au TIFF attesté.");
      return { versionId: r.versionId, empreinte: r.empreinte, octets: fixture.octets };
    } finally {
      const reste = await lstat(depot).catch(() => null);
      if (reste?.dev === copie.dev && reste.ino === copie.ino) await rm(depot, { force: true });
    }
  } finally {
    client.release();
    await pool.end();
  }
}

async function essaiGdal(dossier: string) {
  const fixture = await lireFixture(dossier);
  const temporaire = await mkdtemp(join(tmpdir(), "fadi-b0e-gdal-"));
  try {
    process.env.PROJ_NETWORK = "OFF";
    const { calculerDerives } = await import("../../apps/api/src/lib/geodata/terrain/derives.js");
    const original = join(temporaire, NOM_TIFF);
    await writeFile(original, fixture.tiff, { flag: "wx", mode: 0o600 });
    const derives = await calculerDerives(original, join(temporaire, "derives"), { geographique: false, nodata: NODATA, equidistance: EQUIDISTANCE });
    // calculerDerives exige déjà que gdalinfo confirme le layout COG et vérifie le COG d'altitude cellule par cellule.
    verifier(isDeepStrictEqual(derives.fichiers.map(({ nature }) => nature), ["altitude", "pente", "ombrage"])
      && derives.cellulesTotal === LARGEUR * HAUTEUR && derives.cellulesValides === CELLULES_VALIDES && derives.courbes.length > 0,
    "Dérivés ou couverture de la fixture synthétique inattendus.");
    const fichiers = await Promise.all(derives.fichiers.map(async (fichier) => {
      const verifie = relever(await readFile(fichier.chemin));
      verifier(verifie.empreinte === fichier.empreinte && verifie.octets === fichier.taille, "Intégrité d'un COG dérivé non confirmée.");
      return { nature: fichier.nature, ...verifie };
    }));
    return { portee: "calcul GDAL isolé sans base", gdal: derives.logiciels.gdal, cellulesValides: derives.cellulesValides, fichiers };
  } finally {
    await rm(temporaire, { recursive: true, force: true });
  }
}

async function principal() {
  const [mode, chemin, ...reste] = process.argv.slice(2);
  verifier(chemin && reste.length === 0 && (mode === "generer" || mode === "archiver" || mode === "engager" || mode === "essai-gdal"),
    "Usage : b0e-fixture-terrain.ts generer|archiver|engager|essai-gdal <dossier>.");
  const dossier = resolve(chemin);
  if (mode === "generer") return generer(dossier);
  const commandes = { archiver, engager, "essai-gdal": essaiGdal };
  const resultat = await commandes[mode](dossier);
  process.stdout.write(`${JSON.stringify(resultat)}\n`);
}

principal().catch((erreur: unknown) => {
  process.stderr.write(`${erreur instanceof ErreurFixture ? erreur.message : "Échec de préparation ou de validation de la fixture B0e."}\n`);
  process.exitCode = 1;
});
