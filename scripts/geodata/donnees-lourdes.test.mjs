// X-343 · données lourdes hors du suivi Git : liste tenue, empreintes contrôlées, emplacements essayés dans l'ordre.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { etatFichier, gitignoreDe, licencesDe, lireListe, preparer, recuperer, retirer, SEUIL_OCTETS } from "./donnees-lourdes.mjs";

const DEPOT = fileURLToPath(new URL("../../", import.meta.url));
const SOURCES = "docs/geodata/sources";
const sha = (o) => createHash("sha256").update(o).digest("hex");
const muet = () => undefined;

test("dépôt : aucun fichier de données lourd n'est suivi, la liste et le .gitignore concordent", () => {
  const liste = lireListe();
  const suivis = execFileSync("git", ["ls-files", "-s", `${SOURCES}/donnees`], { cwd: DEPOT, encoding: "utf8" }).trim().split("\n");
  const tailles = execFileSync("git", ["cat-file", "--batch-check=%(objectsize)"], { cwd: DEPOT, input: suivis.map((l) => l.split(/\s/)[1]).join("\n"), encoding: "utf8" }).trim().split("\n");
  const lourds = suivis.filter((_, i) => Number(tailles[i]) >= SEUIL_OCTETS).map((l) => l.split("\t")[1]);
  assert.deepEqual(lourds, (liste.suivis ?? []).map((c) => `${SOURCES}/${c}`), "données de 500 000 octets et plus : node scripts/geodata/donnees-lourdes.mjs --preparer donnees-geodata-<édition>");
  const noms = new Set(suivis.map((l) => l.split("\t")[1]));
  assert.deepEqual(liste.fichiers.filter((f) => noms.has(`${SOURCES}/${f.chemin}`)), [], "un fichier de la liste n'est pas aussi suivi");
  assert.equal(readFileSync(join(DEPOT, SOURCES, ".gitignore"), "utf8"), gitignoreDe(liste));
});

test("dépôt : les empreintes déclarées par les fiches sont celles de la liste", () => {
  const attendues = new Map(lireListe().fichiers.map((f) => [f.chemin, f.empreinte]));
  const vues = new Set();
  const lire = (x) => {
    if (Array.isArray(x)) return x.forEach((v) => lire(v));
    if (!x || typeof x !== "object") return;
    const chemin = typeof x.fichier === "string" ? x.fichier : null;
    if (chemin && attendues.has(chemin) && typeof x.empreinte === "string") {
      assert.equal(x.empreinte.toLowerCase(), attendues.get(chemin), chemin);
      vues.add(chemin);
    }
    Object.values(x).forEach((v) => lire(v));
  };
  for (const n of readdirSync(join(DEPOT, SOURCES))) if (n.endsWith(".json")) lire(JSON.parse(readFileSync(join(DEPOT, SOURCES, n), "utf8")));
  assert.ok(vues.size >= 12, `${vues.size} fichiers recoupés avec leur fiche`);
});

test("dépôt : chaque fichier publié dans une archive a sa licence, et sa fiche autorise le partage", () => {
  const archives = lireListe().fichiers.map((f) => f.chemin);
  for (const adresse of ["https://creativecommons.org/licenses/by/4.0/", "https://opendatacommons.org/licenses/odbl/1-0/"]) assert.ok(licencesDe(archives).includes(adresse), adresse);
  // Un fichier suivi par le dépôt peut entrer plus tard dans une archive : sa mention est prête.
  const chemins = [...archives, "donnees/copernicus-dem-mar-altitude.tif"];
  const avis = licencesDe(chemins);
  assert.equal(avis.match(/  - Licence : /g).length, chemins.length);
  for (const adresse of ["https://creativecommons.org/licenses/by/4.0/", "https://opendatacommons.org/licenses/odbl/1-0/", "https://dataspace.copernicus.eu/"]) assert.ok(avis.includes(adresse), adresse);
  // Mentions de la licence Copernicus, mot pour mot, marque comprise (article 6).
  assert.ok(avis.includes("produced using Copernicus WorldDEM™-90 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved"));
  assert.ok(avis.includes("The organisations in charge of the Copernicus programme by law or by delegation do not incur any liability for any use of the Copernicus WorldDEM™-90"));
  assert.match(avis, /transmet les mêmes obligations/);
  const fiches = [...avis.matchAll(/\/blob\/main\/(\S+\.json)/g)].map((m) => m[1]);
  assert.equal(fiches.length, chemins.length);
  for (const f of fiches) assert.ok(existsSync(join(DEPOT, f)), f);
});

test("image : les données sont remises dans une couche à part, avant la copie des sources", () => {
  const d = readFileSync(join(DEPOT, "Dockerfile"), "utf8");
  const rangs = ["COPY scripts/geodata/donnees-lourdes.mjs", "COPY docs/geodata/donnees-lourdes.json", "RUN node scripts/geodata/donnees-lourdes.mjs", "COPY . ."].map((l) => d.indexOf(`\n${l}`));
  assert.ok(rangs.every((r, i) => r > (rangs[i - 1] ?? 0)), String(rangs));
});

/** Petit dépôt d'essai : deux fichiers listés, absents du disque. */
function bac(modifier = (l) => l) {
  const racine = mkdtempSync(join(tmpdir(), "essai-lourdes-"));
  const contenus = { "donnees/a.csv": Buffer.from("code,valeur\n1,2\n"), "donnees/b.geojson": Buffer.from('{"type":"FeatureCollection","features":[]}') };
  const source = join(racine, "copie");
  for (const [c, o] of Object.entries(contenus)) { mkdirSync(join(source, c, ".."), { recursive: true }); writeFileSync(join(source, c), o); }
  execFileSync("tar", ["-czf", join(racine, "a.tar.gz"), "-C", source, ...Object.keys(contenus)]);
  const archive = readFileSync(join(racine, "a.tar.gz"));
  mkdirSync(join(racine, SOURCES), { recursive: true });
  const liste = modifier({
    depot: "http://127.0.0.1:1/depot",
    publications: "http://127.0.0.1:1", versionFigee: "http://127.0.0.1:1",
    archives: [{ nom: "donnees-geodata-essai", adresse: "http://127.0.0.1:1/a.tar.gz", taille: archive.length, empreinte: sha(archive) }],
    fichiers: Object.entries(contenus).map(([chemin, o]) => ({ chemin, taille: o.length, empreinte: sha(o), archive: "donnees-geodata-essai" })),
  });
  writeFileSync(join(racine, "docs/geodata/donnees-lourdes.json"), JSON.stringify(liste));
  return { racine, contenus, source, archive, conforme: () => lireListe(racine).fichiers.every((f) => etatFichier(racine, f) === "conforme"), fin: () => rmSync(racine, { recursive: true, force: true }) };
}

async function servir(reponses, corps) {
  const demandes = [];
  const s = createServer((q, r) => { demandes.push(q.url); const o = reponses[q.url]; r.writeHead(o ? 200 : 404); r.end(o ?? ""); });
  await new Promise((ok) => s.listen(0, "127.0.0.1", ok));
  try { await corps(`http://127.0.0.1:${s.address().port}`, demandes); } finally { s.closeAllConnections(); await new Promise((ok) => s.close(ok)); }
}

test("archive locale, fichier ou dossier : octets remis à leur chemin, second passage sans effet", async () => {
  for (const choix of ["a.tar.gz", "copie"]) {
    const b = bac();
    try {
      assert.deepEqual(await recuperer({ racine: b.racine, archive: join(b.racine, choix), reseau: false, journal: muet }), { remis: 2, total: 2 });
      assert.ok(b.conforme());
      assert.deepEqual(await recuperer({ racine: b.racine, archive: "", reseau: false, journal: muet }), { remis: 0, total: 2 });
    } finally { b.fin(); }
  }
});

test("archive locale incomplète : ce qu'elle porte est remis, le reste vient de l'emplacement suivant", async () => {
  const b = bac();
  try {
    execFileSync("tar", ["-czf", join(b.racine, "partielle.tar.gz"), "-C", b.source, "donnees/a.csv"]);
    await assert.rejects(recuperer({ racine: b.racine, archive: join(b.racine, "partielle.tar.gz"), reseau: false, journal: muet }), /1 fichier\(s\) introuvable\(s\).*donnees\/b\.geojson/);
    assert.deepEqual(readdirSync(join(b.racine, SOURCES, "donnees")), ["a.csv"]);
    await recuperer({ racine: b.racine, archive: join(b.racine, "a.tar.gz"), reseau: false, journal: muet });
    assert.ok(b.conforme());
  } finally { b.fin(); }
});

test("fichier suivi par le dépôt : jamais rangé dans une archive, jamais aussi dans la liste", () => {
  const b = bac((l) => ({ ...l, suivis: ["donnees/gros.csv"] }));
  try {
    mkdirSync(join(b.racine, SOURCES, "donnees"), { recursive: true });
    writeFileSync(join(b.racine, SOURCES, "donnees/gros.csv"), Buffer.alloc(SEUIL_OCTETS));
    assert.throws(() => preparer("donnees-geodata-2", b.racine), /Aucun fichier lourd nouveau/);
  } finally { b.fin(); }
  const c = bac((l) => ({ ...l, suivis: ["donnees/a.csv"] }));
  try { assert.throws(() => lireListe(c.racine), /à la fois suivi et archivé/); } finally { c.fin(); }
});

test("retrait : fichier abandonné ou passé sous le seuil, sorti de la liste et du .gitignore", async () => {
  const b = bac();
  try {
    assert.throws(() => retirer("donnees/inconnu.csv", b.racine), /absent de la liste/);
    mkdirSync(join(b.racine, SOURCES, "donnees"), { recursive: true });
    writeFileSync(join(b.racine, SOURCES, "donnees/a.csv"), Buffer.alloc(SEUIL_OCTETS));
    assert.throws(() => retirer("donnees/a.csv", b.racine), /--preparer/);
    writeFileSync(join(b.racine, SOURCES, "donnees/a.csv"), "édition courte");
    retirer("donnees/a.csv", b.racine);
    assert.deepEqual(lireListe(b.racine).fichiers.map((f) => f.chemin), ["donnees/b.geojson"]);
    assert.doesNotMatch(readFileSync(join(b.racine, SOURCES, ".gitignore"), "utf8"), /a\.csv/);
    await recuperer({ racine: b.racine, archive: b.source, reseau: false, journal: muet });
    assert.equal(readFileSync(join(b.racine, SOURCES, "donnees/a.csv"), "utf8"), "édition courte");
  } finally { b.fin(); }
});

test("octets altérés : refusés, rien n'est posé ; fichier différent sur le disque : jamais écrasé", async () => {
  const b = bac();
  try {
    writeFileSync(join(b.source, "donnees/a.csv"), "code,valeur\n1,3\n");
    await assert.rejects(recuperer({ racine: b.racine, archive: b.source, reseau: false, journal: muet }), /1 fichier\(s\) introuvable\(s\).*donnees\/a\.csv/);
    assert.equal(existsSync(join(b.racine, SOURCES, "donnees/a.csv")), false);
    assert.deepEqual(readdirSync(join(b.racine, SOURCES, "donnees")), ["b.geojson"], "aucun fichier partiel");
    mkdirSync(join(b.racine, SOURCES, "donnees"), { recursive: true });
    writeFileSync(join(b.racine, SOURCES, "donnees/a.csv"), "nouvelle édition");
    await assert.rejects(recuperer({ racine: b.racine, archive: join(b.racine, "a.tar.gz"), reseau: false, journal: muet }), /rien n'est écrasé/);
    assert.equal(readFileSync(join(b.racine, SOURCES, "donnees/a.csv"), "utf8"), "nouvelle édition");
  } finally { b.fin(); }
});

test("réseau : archive publiée d'abord ; absente ou altérée, la version figée du dépôt", async () => {
  const commit = "c".repeat(40);
  for (const cas of ["publiee", "absente", "alteree"]) {
    const b = bac();
    const figee = Object.fromEntries(Object.entries(b.contenus).map(([c, o]) => [`/figee/${commit}/${SOURCES}/${c}`, o]));
    const archives = { publiee: { "/a.tar.gz": b.archive }, absente: {}, alteree: { "/a.tar.gz": Buffer.from("autre chose") } }[cas];
    try {
      await servir({ ...figee, ...archives }, async (base, demandes) => {
        const p = join(b.racine, "docs/geodata/donnees-lourdes.json"), l = JSON.parse(readFileSync(p, "utf8"));
        l.archives[0].adresse = `${base}/a.tar.gz`; l.versionFigee = `${base}/figee`;
        l.fichiers.forEach((f) => { f.commit = commit; });
        writeFileSync(p, JSON.stringify(l));
        await recuperer({ racine: b.racine, archive: "", journal: muet });
        assert.ok(b.conforme(), cas);
        assert.equal(demandes.length, cas === "publiee" ? 1 : 3, cas);
      });
    } finally { b.fin(); }
  }
});

test("réseau fragile : serveur occupé, puis transfert coupé, puis archive entière ; les fichiers sont remis", async () => {
  const b = bac();
  let passages = 0;
  const s = createServer((_, r) => {
    passages++;
    if (passages === 1) { r.writeHead(503); r.end(); return; }
    r.writeHead(200, { "content-length": b.archive.length });
    if (passages === 2) { r.write(b.archive.subarray(0, 20)); setTimeout(() => r.destroy(), 50); return; }
    r.end(b.archive);
  });
  await new Promise((ok) => s.listen(0, "127.0.0.1", ok));
  try {
    const p = join(b.racine, "docs/geodata/donnees-lourdes.json"), l = JSON.parse(readFileSync(p, "utf8"));
    l.archives[0].adresse = `http://127.0.0.1:${s.address().port}/a.tar.gz`;
    writeFileSync(p, JSON.stringify(l));
    await recuperer({ racine: b.racine, archive: "", journal: muet });
    assert.ok(b.conforme());
    assert.equal(passages, 3);
  } finally { s.closeAllConnections(); await new Promise((ok) => s.close(ok)); b.fin(); }
});

test("panne entière : la commande s'arrête, les fichiers déjà en place ne bougent pas", async () => {
  const b = bac(), dossier = join(b.racine, SOURCES, "donnees"), enPlace = join(dossier, "a.csv");
  try {
    mkdirSync(dossier, { recursive: true });
    writeFileSync(enPlace, b.contenus["donnees/a.csv"]);
    const avant = statSync(enPlace);
    await servir({}, async (base) => {
      const p = join(b.racine, "docs/geodata/donnees-lourdes.json"), l = JSON.parse(readFileSync(p, "utf8"));
      l.archives[0].adresse = `${base}/a.tar.gz`; l.versionFigee = `${base}/figee`;
      l.fichiers.forEach((f) => { f.commit = "c".repeat(40); });
      writeFileSync(p, JSON.stringify(l));
      await assert.rejects(recuperer({ racine: b.racine, archive: "", journal: muet }), /1 fichier\(s\) introuvable\(s\).*b\.geojson/);
    });
    assert.deepEqual(readdirSync(dossier), ["a.csv"]);
    assert.deepEqual(readFileSync(enPlace), b.contenus["donnees/a.csv"]);
    assert.deepEqual([statSync(enPlace).ino, statSync(enPlace).mtimeMs], [avant.ino, avant.mtimeMs]);
  } finally { b.fin(); }
});

test("historique Git du clone : lu sans réseau", async () => {
  const b = bac();
  try {
    const git = (...a) => execFileSync("git", ["-c", "user.name=essai", "-c", "user.email=essai@example.com", "-c", "commit.gpgsign=false", ...a], { cwd: b.racine, encoding: "utf8" }).trim();
    git("init", "-q");
    for (const [c, o] of Object.entries(b.contenus)) { mkdirSync(join(b.racine, SOURCES, c, ".."), { recursive: true }); writeFileSync(join(b.racine, SOURCES, c), o); }
    git("add", SOURCES); git("commit", "-qm", "essai");
    const commit = git("rev-parse", "HEAD");
    const p = join(b.racine, "docs/geodata/donnees-lourdes.json"), l = JSON.parse(readFileSync(p, "utf8"));
    l.fichiers.forEach((f) => { f.commit = commit; rmSync(join(b.racine, SOURCES, f.chemin)); });
    writeFileSync(p, JSON.stringify(l));
    await recuperer({ racine: b.racine, archive: "", reseau: false, journal: muet });
    assert.ok(b.conforme());
  } finally { b.fin(); }
});

test("liste : chemin sortant, doublon ou empreinte illisible refusés", () => {
  for (const abimer of [(f) => ({ ...f, chemin: "donnees/../../x.csv" }), (f) => ({ ...f, chemin: "/etc/x" }), (f) => ({ ...f, empreinte: "abc" }), (f) => ({ ...f, archive: "inconnue" })]) {
    const b = bac((l) => ({ ...l, fichiers: l.fichiers.map((f, i) => (i ? f : abimer(f))) }));
    try { assert.throws(() => lireListe(b.racine), /Données lourdes/); } finally { b.fin(); }
  }
  const b = bac((l) => ({ ...l, fichiers: [...l.fichiers, l.fichiers[0]] }));
  try { assert.throws(() => lireListe(b.racine), /répété/); } finally { b.fin(); }
});

test("nouvelle édition : seuls les fichiers nouveaux entrent dans une nouvelle archive, relue à l'identique", async () => {
  const b = bac();
  try {
    await recuperer({ racine: b.racine, archive: b.source, reseau: false, journal: muet });
    const neuf = Buffer.alloc(SEUIL_OCTETS, "x");
    writeFileSync(join(b.racine, SOURCES, "donnees/neuf.csv"), neuf);
    assert.throws(() => preparer("donnees-geodata-essai", b.racine), /existe déjà/);
    assert.throws(() => preparer("donnees-geodata-2", b.racine), /Licence introuvable/);
    const fiche = (partage, licence = "CC BY 4.0") => writeFileSync(join(b.racine, SOURCES, "neuf.json"), JSON.stringify({ version: { fichier: "donnees/neuf.csv", licence, attribution: "Producteur", droits: { partage, telechargement: "autorise" } } }));
    fiche("refuse");
    assert.throws(() => preparer("donnees-geodata-2", b.racine), /non autorisé/);
    fiche("autorise", "Valeurs : CC BY 4.0 ; contours : licence maison");
    assert.throws(() => preparer("donnees-geodata-2", b.racine), /sans adresse connue .*licence maison/);
    assert.equal(lireListe(b.racine).archives.length, 1, "un refus ne change pas la liste");
    fiche("autorise");
    const r = preparer("donnees-geodata-2", b.racine);
    assert.match(execFileSync("tar", ["-xzOf", r.sortie, "LICENCES.md"], { encoding: "utf8" }), /neuf\.csv`\n  - Licence : CC BY 4\.0\n  - Attribution : Producteur/);
    assert.equal(r.fichiers, 1);
    const l = lireListe(b.racine);
    assert.deepEqual(l.fichiers.map((f) => [f.chemin, f.archive]), [["donnees/a.csv", "donnees-geodata-essai"], ["donnees/b.geojson", "donnees-geodata-essai"], ["donnees/neuf.csv", "donnees-geodata-2"]]);
    assert.equal(sha(readFileSync(r.sortie)), l.archives[1].empreinte);
    rmSync(join(b.racine, SOURCES, "donnees/neuf.csv"));
    await recuperer({ racine: b.racine, archive: r.sortie, reseau: false, journal: muet });
    assert.ok(b.conforme());
  } finally { b.fin(); }
});
