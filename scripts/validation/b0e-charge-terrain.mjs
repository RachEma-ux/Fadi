// Observation du traitement terrain natif sur la seule base jetable du lanceur B0e.
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { readFile, realpath, stat } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";

const executer = promisify(execFile);
const CADENCE_SONDE_MS = 100;
const SHA256 = /^[0-9a-f]{64}$/;
const NATIVES = ["altitude", "pente", "ombrage"];
const ENVOL = "en_cours";

export class ErreurChargeTerrain extends Error {}

function verifier(condition, motif) {
  if (!condition) throw new ErreurChargeTerrain(motif);
}

function nonEvalue(motif) {
  return { etat: "non évalué", motif };
}

const lireProc = (chemin) => readFile(chemin, "utf8").catch(() => null);

async function statProc(pid) {
  const ligne = await lireProc(`/proc/${pid}/stat`);
  const finNom = ligne?.lastIndexOf(")") ?? -1;
  if (finNom < 0) return null;
  const champs = ligne.slice(finNom + 2).trim().split(/\s+/);
  const cpu = champs.slice(11, 15).map(Number);
  if (cpu.length !== 4 || !cpu.every(Number.isSafeInteger) || !/^\d+$/.test(champs[19] ?? "")) return null;
  return {
    depart: champs[19], nom: ligne.slice(ligne.indexOf("(") + 1, finNom),
    ticks: cpu.reduce((somme, valeur) => somme + valeur, 0),
  };
}

function nombreLu(texte, motif) {
  const capture = texte?.match(motif)?.[1];
  const n = Number(capture);
  return Number.isSafeInteger(n) && n >= 0 ? n : null;
}

async function compteursProc(pid, identite) {
  const avant = await statProc(pid);
  if (!avant || (identite && avant.depart !== identite)) return null;
  const [statut, io, apres] = await Promise.all([
    lireProc(`/proc/${pid}/status`), lireProc(`/proc/${pid}/io`), statProc(pid),
  ]);
  if (apres?.depart !== avant.depart) return null;
  return {
    ...apres,
    rssKio: nombreLu(statut, /^VmRSS:\s*(\d+) kB$/m),
    lecturesOctets: nombreLu(io, /^read_bytes:\s*(\d+)$/m),
    ecrituresOctets: nombreLu(io, /^write_bytes:\s*(\d+)$/m),
  };
}

async function enfantsTerrain(pid) {
  // Les outils GDAL sont démarrés par execFile dans le processus Node du travailleur.
  const liste = await lireProc(`/proc/${pid}/task/${pid}/children`);
  if (liste === null) return null;
  const enfants = liste.trim().split(/\s+/).filter((p) => /^[1-9]\d*$/.test(p));
  return Promise.all(enfants.map((enfant) => compteursProc(enfant)));
}

async function echantillonner(api, terrain, identites = {}) {
  const [a, t, enfants] = await Promise.all([
    compteursProc(api.processus.pid, identites.api), compteursProc(terrain.processus.pid, identites.terrain),
    enfantsTerrain(terrain.processus.pid),
  ]);
  verifier(a && t && !api.fini && !terrain.fini, "L'identité des processus API et terrain n'a pas été conservée.");
  return { api: a, terrain: t, enfants };
}

const borneMs = (duree) => Math.round(duree * 1000) / 1000;
const echantillonsValides = (valeurs) => valeurs.filter(Number.isFinite);

async function frequenceCpu() {
  try {
    const { stdout } = await executer("getconf", ["CLK_TCK"], { timeout: 1_000 });
    const hz = Number(stdout.trim());
    return Number.isSafeInteger(hz) && hz > 0 ? hz : null;
  } catch {
    return null;
  }
}

function calculerDelta(debut, fin, champ) {
  return Number.isFinite(debut[champ]) && Number.isFinite(fin[champ]) && fin[champ] >= debut[champ]
    ? fin[champ] - debut[champ] : null;
}

function resumerProcessus(observations, nom, hz) {
  const debut = observations[0][nom];
  const fin = observations.at(-1)[nom];
  const ticks = calculerDelta(debut, fin, "ticks");
  const rss = echantillonsValides(observations.map((o) => o[nom].rssKio));
  const lecturesOctets = calculerDelta(debut, fin, "lecturesOctets");
  const ecrituresOctets = calculerDelta(debut, fin, "ecrituresOctets");
  return {
    cpu: ticks === null ? nonEvalue("Compteur CPU indisponible.") : { ticks, ms: hz ? borneMs(ticks * 1000 / hz) : null },
    memoire: rss.length
      ? { picRssEchantillonneKio: Math.max(...rss), echantillons: rss.length }
      : nonEvalue("RSS du processus indisponible."),
    es: lecturesOctets === null || ecrituresOctets === null
      ? nonEvalue("Compteurs read_bytes ou write_bytes indisponibles.")
      : { lecturesOctets, ecrituresOctets },
  };
}

async function verifierFichier(racine, cle, empreinte, taille, signal) {
  signal?.throwIfAborted();
  const chemin = join(racine, cle);
  let lu = null;
  try {
    if (await realpath(chemin) === chemin && (await stat(chemin)).isFile()) {
      const hash = createHash("sha256");
      let octets = 0;
      for await (const bloc of createReadStream(chemin, { signal })) {
        hash.update(bloc);
        octets += bloc.length;
      }
      lu = { empreinte: hash.digest("hex"), octets };
    }
  } catch {
    signal?.throwIfAborted();
  }
  verifier(lu && lu.empreinte === empreinte && lu.octets === taille,
    "Un fichier de la fixture terrain est absent, déplacé ou différent de sa preuve SQL.");
  return lu;
}

async function verifierResultats(db, racine, fixture, signal) {
  signal?.throwIfAborted();
  const { rows } = await db.query(
    `SELECT role, nature, format, cle_stockage, empreinte, taille
       FROM geodata_terrain_fichiers WHERE terrain_version_id = $1`, [fixture.versionId]);
  const original = rows.find((r) => r.role === "original");
  const derives = rows.filter((r) => r.role === "derive");
  const parNature = new Map(derives.map((r) => [r.nature, r]));
  verifier(rows.length === 4 && derives.length === 3
    && original?.format === "GeoTIFF" && original.cle_stockage === `originaux/${fixture.empreinte}`
    && original.empreinte === fixture.empreinte && Number(original.taille) === fixture.octets,
  "Les références SQL de l'original et des trois dérivés diffèrent du contrat de la fixture.");
  await verifierFichier(racine, original.cle_stockage, fixture.empreinte, fixture.octets, signal);
  const preuve = [];
  for (const nature of NATIVES) {
    const fichier = parNature.get(nature);
    const cle = `derives/${fixture.versionId}/${nature}.tif`;
    const taille = Number(fichier?.taille);
    verifier(fichier?.format === "COG" && fichier.cle_stockage === cle
      && SHA256.test(fichier.empreinte) && Number.isSafeInteger(taille) && taille > 0,
    "Un des dérivés COG attendus est absent ou incomplet en base.");
    preuve.push({ nature, ...await verifierFichier(racine, cle, fichier.empreinte, taille, signal) });
  }
  return preuve;
}

async function lireTraitement(db, fixture) {
  const { rows } = await db.query(`SELECT v.etat AS version, v.empreinte, v.taille, v.synthetique, v.demonstration,
     t.id, t.etat, t.progression, t.tentatives, t.logiciels->>'gdal' AS gdal, t.entrees->0->>'empreinte' AS entree,
     t.sorties->>'versionId' AS sortie, extract(epoch from t.cree_le)::float8 AS debut,
     extract(epoch from t.maj_le)::float8 AS maj, extract(epoch from clock_timestamp())::float8 AS observe
     FROM geodata_terrain_versions v
     LEFT JOIN geodata_terrain_traitements t ON t.type = 'derives' AND t.entrees->0->>'versionId' = v.id
     WHERE v.id = $1`, [fixture.versionId]);
  const [ligne] = rows;
  verifier(rows.length === 1 && ligne.synthetique && !ligne.demonstration
    && ligne.empreinte === fixture.empreinte && Number(ligne.taille) === fixture.octets,
  "La version terrain lue ne correspond pas à l'original synthétique engagé.");
  verifier((ligne.version === "traitement" || ligne.version === "revue") && ligne.etat !== "echec",
    "Le traitement GDAL a échoué ou la version a quitté le circuit de la fixture.");
  verifier(!ligne.id || (ligne.entree === fixture.empreinte && ligne.tentatives === 1),
    "Le traitement des dérivés n'est pas la première tentative de l'original attendu.");
  return ligne;
}

export async function observerChargeTerrain({ db, terrain, api, dossierTerrain, engager, sante, connexions, patienter, signal }) {
  verifier([api.processus.pid, terrain.processus.pid].every((p) => Number.isSafeInteger(p) && p > 0)
    && api.processus.pid !== terrain.processus.pid, "Le banc exige deux processus API et terrain distincts.");
  const racine = await realpath(dossierTerrain);
  const hz = await frequenceCpu();
  const observations = [await echantillonner(api, terrain)];
  const identites = { api: observations[0].api.depart, terrain: observations[0].terrain.depart };
  signal?.throwIfAborted();
  const { api: connexionsApi, terrain: connexionsTerrain, clients } = await connexions(db);
  const picConnexions = { api: connexionsApi, terrain: connexionsTerrain, clients };
  signal?.throwIfAborted();
  const { rows: [{ instant }] } = await db.query("SELECT extract(epoch from clock_timestamp())::float8 AS instant");
  signal?.throwIfAborted();
  const debut = performance.now();
  const fixture = await engager();
  verifier(/^gdtv_[a-f0-9-]+$/.test(fixture?.versionId ?? "") && SHA256.test(fixture.empreinte)
    && Number.isSafeInteger(fixture.octets) && fixture.octets > 0,
  "L'engagement de la fixture n'a fourni ni identité ni empreinte vérifiables.");
  const engagementMs = borneMs(performance.now() - debut);
  const sondes = [];
  let sondesTentees = 0;
  let traitementEnCoursObserve = false;
  const fin = await patienter(async (signalEffectif = signal) => {
    signalEffectif?.throwIfAborted();
    observations.push(await echantillonner(api, terrain, identites));
    signalEffectif?.throwIfAborted();
    const active = await connexions(db);
    for (const champ of ["api", "terrain", "clients"]) picConnexions[champ] = Math.max(picConnexions[champ], active[champ]);

    signalEffectif?.throwIfAborted();
    let ligne = await lireTraitement(db, fixture);
    if (ligne.etat === ENVOL) {
      traitementEnCoursObserve = true;
      const idActif = ligne.id;
      sondesTentees++;
      const sonde = await sante(signalEffectif);
      signalEffectif?.throwIfAborted();
      ligne = await lireTraitement(db, fixture);
      if (ligne.etat === ENVOL && ligne.id === idActif) sondes.push(sonde);
    }
    return ligne.etat === "termine" ? ligne : false;
  }, "Aucun résultat GDAL final n'a été observé pour la fixture de cette exécution.", undefined, CADENCE_SONDE_MS, signal);
  const finMs = borneMs(performance.now() - debut);
  observations.push(await echantillonner(api, terrain, identites));
  verifier(fin.version === "revue" && fin.progression === 100 && fin.sortie === fixture.versionId
    && /^GDAL\s+[0-9]/.test(fin.gdal ?? "") && [instant, fin.debut, fin.maj, fin.observe].every(Number.isFinite)
    && instant <= fin.debut && fin.debut <= fin.maj && fin.maj <= fin.observe,
  "La clôture du traitement, la version de GDAL ou les bornes du traitement natif ne sont pas démontrées.");
  const derives = await verifierResultats(db, racine, fixture, signal);
  const parGdal = observations.filter((o) => o.enfants?.some((e) => /^gdal(?:_|info)/.test(e?.nom ?? "")));
  const rssGdal = parGdal.map((o) => [o.terrain.rssKio, ...o.enfants.map((e) => e?.rssKio)])
    .filter((valeurs) => valeurs.every(Number.isFinite))
    .map((valeurs) => valeurs.reduce((somme, rss) => somme + rss, 0));
  const codes = {};
  for (const { code } of sondes) codes[code ?? "sans réponse"] = (codes[code ?? "sans réponse"] ?? 0) + 1;

  return {
    etat: "observé",
    original: { empreinte: fixture.empreinte, octets: fixture.octets },
    derives, gdal: fin.gdal,
    dureesMs: { engagement: engagementMs, jusquAuResultatObserve: finMs, ligneDerives: borneMs((fin.maj - fin.debut) * 1000) },
    traitementEnCoursObserve, picConnexions, sondesTentees,
    apiPendantCalcul: sondes.length
      ? { echantillons: sondes.length, codes, saines: sondes.filter((s) => s.code === 200 && s.db === "ok").length,
        dureesMs: sondes.map((s) => borneMs(s.ms)) }
      : nonEvalue("Aucune sonde API encadrée par deux lectures du même traitement en cours."),
    ressources: {
      echantillons: observations.length, cadenceSondeMs: CADENCE_SONDE_MS, ticksParSeconde: hz,
      api: resumerProcessus(observations, "api", hz), terrain: resumerProcessus(observations, "terrain", hz),
      processusGdal: parGdal.length ? { etat: "observé", echantillons: parGdal.length }
        : nonEvalue("Aucun enfant GDAL visible au moment d'une lecture proc."),
      memoireTerrainAvecGdal: rssGdal.length
        ? { picSommeRssEchantillonneKio: Math.max(...rssGdal), echantillons: rssGdal.length }
        : nonEvalue("RSS du travailleur et de ses enfants non observées simultanément pendant GDAL."),
      perimetre: "Mesures des processus de l'engagement au résultat. CPU et E/S incluent les descendants attendus dont les compteurs sont remontés. RSS individuelle et, si disponible, somme échantillonnée sans dédupliquer les pages partagées. Les E/S ne mesurent pas l'activité servie intégralement par le cache.",
    },
  };
}
