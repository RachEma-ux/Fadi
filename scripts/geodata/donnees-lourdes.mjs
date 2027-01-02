/**
 * Données lourdes de GeoData (X-343) : les fichiers de données de 500 000 octets et plus de `docs/geodata/sources/donnees/` ne
 * sont plus suivis par Git. `docs/geodata/donnees-lourdes.json` en garde la liste, la taille et l'empreinte SHA-256 ; les
 * octets sont remis au même chemin avant une construction, un essai ou un import. Aucun octet n'est accepté sans son
 * empreinte : un fichier absent ou différent arrête la commande, rien n'est remplacé en silence.
 *
 *   node scripts/geodata/donnees-lourdes.mjs                      remet les fichiers manquants (construction, essais)
 *   node scripts/geodata/donnees-lourdes.mjs --verifier           contrôle seul, sans réseau
 *   node scripts/geodata/donnees-lourdes.mjs --preparer <nom>     range dans une nouvelle archive `<nom>.tar.gz` (à la
 *        racine du dépôt) les fichiers lourds qui ne sont pas dans la liste, et complète la liste et le `.gitignore`
 *   node scripts/geodata/donnees-lourdes.mjs --retirer <chemin>   sort un fichier de la liste et du `.gitignore` : il est
 *        abandonné, ou sa nouvelle édition, sous 500 000 octets, redevient suivie par Git
 *
 * Les chemins de `suivis`, dans la liste, restent des fichiers ordinaires du dépôt : jamais rangés dans une archive.
 *
 * Seul `donnees/` est concerné : une source provisoire (`provisoires/`) n'a pas de droits établis, elle n'entre jamais dans
 * une archive publiée. Chaque archive porte `LICENCES.md`, tiré des fiches, avec l'adresse de chaque licence ; un fichier sans
 * fiche, dont la fiche refuse le partage ou le téléchargement, ou dont la licence n'a pas d'adresse connue, arrête la préparation.
 *
 * Emplacements essayés dans l'ordre : l'archive donnée par `GEODATA_DONNEES_ARCHIVE` (chemin d'un `.tar.gz` ou d'un
 * dossier, pour une machine sans réseau), l'historique Git de ce clone, l'archive publiée, puis la version figée du dépôt.
 * Une construction d'image n'a que les deux derniers : le Dockerfile joue cette commande dans une couche à part, gardée en
 * cache tant que la liste ne change pas.
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const SEUIL_OCTETS = 500_000;
const RACINE = fileURLToPath(new URL("../../", import.meta.url));
const LISTE = "docs/geodata/donnees-lourdes.json";
const SOURCES = "docs/geodata/sources";
const CHEMIN = /^donnees\/[a-z0-9][A-Za-z0-9._-]*$/;
const SHA = /^[0-9a-f]{64}$/;

const empreinteDe = (octets) => createHash("sha256").update(octets).digest("hex");

/** Liste contrôlée : chemins sous `donnees/`, sans doublon, empreintes et tailles lisibles, archive connue. */
export function lireListe(racine = RACINE) {
  const l = JSON.parse(readFileSync(join(racine, LISTE), "utf8"));
  const archives = new Map(l.archives.map((a) => [a.nom, a]));
  const vus = new Set();
  for (const f of l.fichiers) {
    if (!CHEMIN.test(f.chemin) || f.chemin.includes("..") || vus.has(f.chemin)) throw new Error(`Données lourdes : chemin refusé ou répété (${f.chemin}).`);
    if (!SHA.test(f.empreinte) || !Number.isSafeInteger(f.taille) || f.taille <= 0) throw new Error(`Données lourdes : empreinte ou taille illisible (${f.chemin}).`);
    if (!archives.has(f.archive)) throw new Error(`Données lourdes : archive inconnue (${f.archive}).`);
    vus.add(f.chemin);
  }
  const double = (l.suivis ?? []).find((c) => !CHEMIN.test(c) || vus.has(c));
  if (double) throw new Error(`Données lourdes : fichier à la fois suivi et archivé, ou chemin refusé (${double}).`);
  return l;
}

/** État d'un fichier sur le disque : `conforme`, `absent` ou `different`. */
export function etatFichier(racine, f) {
  const p = join(racine, SOURCES, f.chemin);
  if (!existsSync(p)) return "absent";
  return statSync(p).size === f.taille && empreinteDe(readFileSync(p)) === f.empreinte ? "conforme" : "different";
}

/** Écrit un fichier après contrôle de son empreinte ; écriture complète, puis renommage. Rend `false` si elle diffère. */
function poser(racine, f, octets) {
  if (octets.length !== f.taille || empreinteDe(octets) !== f.empreinte) return false;
  const p = join(racine, SOURCES, f.chemin);
  mkdirSync(dirname(p), { recursive: true });
  const attente = `${p}.${process.pid}.partiel`;
  writeFileSync(attente, octets);
  renameSync(attente, p);
  return true;
}

/** Pose depuis un dossier qui reprend les chemins de la liste ; rend les fichiers encore manquants. */
function depuisDossier(racine, dossier, manquants) {
  return manquants.filter((f) => !(existsSync(join(dossier, f.chemin)) && poser(racine, f, readFileSync(join(dossier, f.chemin)))));
}

function depuisArchive(racine, chemin, manquants) {
  if (statSync(chemin).isDirectory()) return depuisDossier(racine, chemin, manquants);
  const travail = mkdtempSync(join(tmpdir(), "fadi-geodata-"));
  try {
    // Tout est extrait, sans nommer les fichiers : `tar` s'arrête sur un nom absent, or une archive peut n'en porter qu'une partie.
    execFileSync("tar", ["-xzf", resolve(chemin), "-C", travail], { stdio: ["ignore", "ignore", "pipe"] });
    return depuisDossier(racine, travail, manquants);
  } finally {
    rmSync(travail, { recursive: true, force: true });
  }
}

function depuisGit(racine, commit, manquants) {
  return manquants.filter((f) => {
    try {
      return !poser(racine, f, execFileSync("git", ["cat-file", "blob", `${commit}:${SOURCES}/${f.chemin}`], { cwd: racine, maxBuffer: 64 * 1024 * 1024, stdio: ["ignore", "pipe", "ignore"], env: { ...process.env, GIT_NO_LAZY_FETCH: "1" } }));
    } catch {
      return true; // Pas de dépôt ici, ou historique tronqué : emplacement suivant.
    }
  });
}

async function telecharger(url, essais = 3) {
  for (let i = 1; ; i++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(180_000) });
      if (r.ok) return Buffer.from(await r.arrayBuffer());
      if (r.status < 500 && r.status !== 429) throw Object.assign(new Error(`réponse ${r.status}`), { definitif: true });
      throw new Error(`réponse ${r.status}`);
    } catch (e) {
      if (e.definitif || i >= essais) throw new Error(`${url} : ${e.message}`);
      await new Promise((ok) => setTimeout(ok, 1000 * 3 ** (i - 1)));
    }
  }
}

async function depuisArchivesPubliees(racine, liste, manquants) {
  let reste = manquants;
  for (const a of liste.archives) {
    const voulus = reste.filter((f) => f.archive === a.nom);
    if (voulus.length === 0) continue;
    const octets = await telecharger(a.adresse);
    if (empreinteDe(octets) !== a.empreinte) throw new Error(`${a.adresse} : empreinte différente de celle de la liste.`);
    const travail = mkdtempSync(join(tmpdir(), "fadi-geodata-"));
    try {
      writeFileSync(join(travail, "archive.tar.gz"), octets);
      const encore = new Set(depuisArchive(racine, join(travail, "archive.tar.gz"), voulus));
      reste = reste.filter((f) => f.archive !== a.nom || encore.has(f));
    } finally {
      rmSync(travail, { recursive: true, force: true });
    }
  }
  return reste;
}

async function depuisVersionFigee(racine, liste, manquants) {
  const reste = [];
  for (const f of manquants) {
    if (!f.commit) { reste.push(f); continue; }
    if (!poser(racine, f, await telecharger(`${liste.versionFigee}/${f.commit}/${SOURCES}/${f.chemin}`))) reste.push(f);
  }
  return reste;
}

/**
 * Remet chaque fichier manquant. Un fichier présent mais différent n'est jamais écrasé : il est peut-être une nouvelle
 * édition en préparation ; la commande s'arrête et le nomme.
 */
export async function recuperer({ racine = RACINE, archive = process.env["GEODATA_DONNEES_ARCHIVE"], reseau = true, journal = console.log } = {}) {
  const liste = lireListe(racine);
  const etats = liste.fichiers.map((f) => [f, etatFichier(racine, f)]);
  const differents = etats.filter(([, e]) => e === "different").map(([f]) => f.chemin);
  if (differents.length) throw new Error(`Données lourdes : contenu différent de la liste, rien n'est écrasé : ${differents.join(", ")}. Nouvelle édition : --preparer, ou --retirer si elle fait moins de ${SEUIL_OCTETS} octets ; ancienne copie : la supprimer.`);
  let manquants = etats.filter(([, e]) => e === "absent").map(([f]) => f);
  if (manquants.length === 0) return { remis: 0, total: liste.fichiers.length };
  const aRemettre = manquants.length, echecs = [];
  const commits = [...new Set(manquants.map((f) => f.commit).filter(Boolean))];
  const emplacements = [
    ...(archive ? [["archive locale", () => depuisArchive(racine, archive, manquants)]] : []),
    ["historique Git", () => commits.reduce((m, c) => [...m.filter((f) => f.commit !== c), ...depuisGit(racine, c, m.filter((f) => f.commit === c))], manquants)],
    ...(reseau ? [["archive publiée", () => depuisArchivesPubliees(racine, liste, manquants)], ["version figée du dépôt", () => depuisVersionFigee(racine, liste, manquants)]] : []),
  ];
  for (const [nom, lire] of emplacements) {
    const avant = manquants.length;
    try { manquants = await lire(); } catch (e) { echecs.push(`${nom} : ${e.message}`); manquants = manquants.filter((f) => etatFichier(racine, f) !== "conforme"); }
    if (manquants.length < avant) journal(`Données lourdes GeoData : ${avant - manquants.length} fichier(s) remis, empreintes vérifiées (${nom}).`);
    if (manquants.length === 0) return { remis: aRemettre, total: liste.fichiers.length };
  }
  throw new Error(`Données lourdes : ${manquants.length} fichier(s) introuvable(s) avec leur empreinte : ${manquants.map((f) => f.chemin).join(", ")}.${echecs.length ? `\n${echecs.join("\n")}` : ""}`);
}

/** Fichiers de données (`donnees/`) d'au moins `SEUIL_OCTETS` ; fiches et registres restent suivis. */
export function fichiersLourds(racine = RACINE) {
  const acc = [];
  const parcourir = (d) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const p = join(d, e.name);
      if (e.isDirectory()) parcourir(p);
      else if (!e.name.endsWith(".partiel") && statSync(p).size >= SEUIL_OCTETS) acc.push(relative(join(racine, SOURCES), p).split(sep).join("/"));
    }
  };
  if (existsSync(join(racine, SOURCES, "donnees"))) parcourir(join(racine, SOURCES, "donnees"));
  return acc.sort();
}

export const gitignoreDe = (liste) => `# Écrit par scripts/geodata/donnees-lourdes.mjs (X-343) : données lourdes, remises à ces chemins avec leur empreinte.\n${liste.fichiers.map((f) => `/${f.chemin}`).join("\n")}\n`;

/** Versions déclarées par les fiches : tout objet qui porte une licence et des droits. */
function versionsDesFiches(racine) {
  const acc = [];
  const lire = (x, fiche) => {
    if (!x || typeof x !== "object") return;
    if (typeof x.licence === "string" && x.droits) acc.push({ ...x, fiche });
    else Object.values(x).forEach((v) => lire(v, fiche));
  };
  for (const d of ["", "donnees"]) for (const n of readdirSync(join(racine, SOURCES, d)).sort())
    if (n.endsWith(".json")) lire(JSON.parse(readFileSync(join(racine, SOURCES, d, n), "utf8")), [SOURCES, d, n].filter(Boolean).join("/"));
  return acc;
}

/** Licences admises dans une archive : comment une fiche les nomme, leur adresse, et la mention imposée s'il y en a une. */
const LICENCES = [
  { motif: /CC BY 4\.0/, nom: "Creative Commons Attribution 4.0 International (CC BY 4.0)", adresse: "https://creativecommons.org/licenses/by/4.0/legalcode" },
  { motif: /ODbL/, nom: "Open Data Commons Open Database License 1.0 (ODbL)", adresse: "https://opendatacommons.org/licenses/odbl/1-0/" },
  {
    motif: /Copernicus DEM GLO-90/, nom: "Licence Copernicus DEM GLO-90",
    adresse: "https://dataspace.copernicus.eu/sites/default/files/media/files/2025-06/copernicus_contributing_mission_data_access_v2_cop_dem_licenses.pdf",
    // Textes exacts de la licence (articles 6(b) à 6(e), page 20), lus à cette adresse le 26.12.2026 ; mentions tenues dans le registre.
    mention: () => {
      const m = JSON.parse(readFileSync(join(RACINE, SOURCES, "licences/copernicus-dem.json"), "utf8")).mentions.find((x) => x.licence === "Copernicus DEM GLO-90-F");
      return `${m.mentionAdaptee}.\n  - ${m.avis}.\n  - Qui redistribue ces fichiers, modifiés ou non, reprend ces deux mentions, transmet les mêmes obligations et ne laisse pas croire à un aval du programme Copernicus.`;
    },
  },
];

/** Licences d'un texte de fiche ; « valeurs : … ; contours : … » en nomme plusieurs, et chacune doit être connue. */
function licencesConnues(texte, chemin) {
  return texte.split(" ; ").map((partie) => {
    const l = LICENCES.find((x) => x.motif.test(partie));
    if (!l) throw new Error(`Licence sans adresse connue (${chemin}) : ${partie}. L'ajouter à LICENCES avec son adresse vérifiée.`);
    return l;
  });
}

/** Avis de licence d'une archive : une ligne par fichier, lue dans sa fiche ; refus si le partage n'y est pas autorisé. */
export function licencesDe(chemins, racine = RACINE) {
  const versions = versionsDesFiches(racine);
  const { depot } = lireListe(racine);
  const citees = new Set();
  const lignes = chemins.map((c) => {
    const v = versions.find((x) => x.fichier === c) ?? versions.find((x) => JSON.stringify(x).includes(JSON.stringify(c)));
    if (!v?.attribution) throw new Error(`Licence introuvable dans les fiches : ${c}.`);
    if (["partage", "telechargement"].some((d) => v.droits[d] !== "autorise")) throw new Error(`Partage ou téléchargement non autorisé par la fiche : ${c}.`);
    licencesConnues(v.licence, c).forEach((l) => citees.add(l));
    return `- \`${c}\`\n  - Licence : ${v.licence}\n  - Attribution : ${v.attribution}\n  - Source, édition et traitements appliqués : ${depot}/blob/main/${v.fiche}`;
  });
  const textes = LICENCES.filter((l) => citees.has(l)).map((l) => `- ${l.nom} : ${l.adresse}${l.mention ? `\n  - ${l.mention()}` : ""}`);
  return `# Licences et attributions\n\nChaque fichier garde la licence de sa source. Ils ont été préparés pour Fadi (découpés, convertis ou regroupés) : la fiche liée dit\nles traitements appliqués.\n\n## Textes des licences\n\n${textes.join("\n")}\n\n## Fichiers\n\n${lignes.join("\n")}\n`;
}

/** Sort un fichier de la liste ; l'archive publiée qui le porte ne change pas. */
export function retirer(chemin, racine = RACINE) {
  const liste = lireListe(racine);
  if (!liste.fichiers.some((f) => f.chemin === chemin)) throw new Error(`Fichier absent de la liste : ${chemin}.`);
  if (fichiersLourds(racine).includes(chemin)) throw new Error(`${chemin} fait encore ${SEUIL_OCTETS} octets ou plus : --preparer, ou supprimer la copie.`);
  ecrireListe(racine, { ...liste, fichiers: liste.fichiers.filter((f) => f.chemin !== chemin) });
}

function ecrireListe(racine, liste) {
  writeFileSync(join(racine, LISTE), `${JSON.stringify(liste, null, 1)}\n`);
  writeFileSync(join(racine, SOURCES, ".gitignore"), gitignoreDe(liste));
}

/** Range les fichiers lourds nouveaux dans une archive à publier ; une archive déjà publiée n'est jamais récrite. */
export function preparer(nom, racine = RACINE) {
  if (!/^donnees-geodata-[a-z0-9-]{1,40}$/.test(nom)) throw new Error("Nom d'archive attendu : donnees-geodata-<édition>.");
  const liste = lireListe(racine);
  if (liste.archives.some((a) => a.nom === nom)) throw new Error(`L'archive ${nom} existe déjà : choisir une nouvelle édition.`);
  const suivis = new Set(liste.suivis);
  const nouveaux = fichiersLourds(racine).filter((c) => !suivis.has(c) && !liste.fichiers.some((f) => f.chemin === c && etatFichier(racine, f) === "conforme"));
  if (nouveaux.length === 0) throw new Error("Aucun fichier lourd nouveau.");
  const refuse = nouveaux.find((c) => !CHEMIN.test(c));
  if (refuse) throw new Error(`Nom de fichier refusé : ${refuse}.`);
  const sortie = join(racine, `${nom}.tar.gz`), avis = mkdtempSync(join(tmpdir(), "fadi-geodata-"));
  writeFileSync(join(avis, "LICENCES.md"), licencesDe(nouveaux, racine));
  // Archive reproductible : ordre, dates, droits et comptes fixés.
  const tar = execFileSync("tar", ["--sort=name", "--mtime=@0", "--owner=0", "--group=0", "--numeric-owner", "--mode=0644", "-cf", "-", "-C", avis, "LICENCES.md", "-C", join(racine, SOURCES), ...nouveaux], { maxBuffer: 2 ** 30 });
  rmSync(avis, { recursive: true, force: true });
  writeFileSync(sortie, execFileSync("gzip", ["-9n"], { input: tar, maxBuffer: 2 ** 30 }));
  const octets = readFileSync(sortie);
  liste.archives.push({ nom, adresse: `${liste.publications}/${nom}/${nom}.tar.gz`, taille: octets.length, empreinte: empreinteDe(octets) });
  liste.fichiers = [
    ...liste.fichiers.filter((f) => !nouveaux.includes(f.chemin)),
    ...nouveaux.map((chemin) => { const o = readFileSync(join(racine, SOURCES, chemin)); return { chemin, taille: o.length, empreinte: empreinteDe(o), archive: nom }; }),
  ].sort((a, b) => (a.chemin < b.chemin ? -1 : 1));
  ecrireListe(racine, liste);
  return { sortie, fichiers: nouveaux.length, taille: octets.length };
}

/** Préparation commune des essais Vitest (`globalSetup`). */
export async function setup() { await recuperer(); }

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [option, valeur] = process.argv.slice(2);
  try {
    if (option === "--preparer") {
      const r = preparer(valeur ?? "");
      console.log(`${r.sortie} : ${r.fichiers} fichier(s), ${r.taille} octets. À publier sous l'adresse écrite dans ${LISTE}.`);
    } else if (option === "--retirer") {
      retirer(valeur ?? "");
      console.log(`${valeur} : sorti de ${LISTE} et du .gitignore.`);
    } else if (option === "--verifier") {
      const liste = lireListe();
      const non = liste.fichiers.filter((f) => etatFichier(RACINE, f) !== "conforme");
      if (non.length) throw new Error(`Données lourdes : ${non.length} fichier(s) absent(s) ou différent(s) : ${non.map((f) => f.chemin).join(", ")}.`);
      console.log(`Données lourdes GeoData : ${liste.fichiers.length} fichiers conformes à leur empreinte.`);
    } else if (option === undefined) {
      const r = await recuperer();
      if (r.remis === 0) console.log(`Données lourdes GeoData : ${r.total} fichiers déjà conformes.`);
    } else throw new Error(`Option inconnue : ${option}`);
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
}
