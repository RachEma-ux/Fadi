/**
 * Recette « Contenus du projet » à deux comptes : le propriétaire rattache une Planche, une carte, un site, une
 * présentation et une étude, en montre une partie ; le membre invité les ouvre sans recevoir la position.
 *
 * Données synthétiques, sur base jetable. Des marqueurs sont posés à chaque endroit qui dit une position (Emplacement,
 * point de base, cadrage de la carte, couche privée, site) ; aucune réponse servie au membre ne doit en porter un.
 *
 *   BASE_URL=http://localhost:3001 API_LOG=api.log DATABASE_URL=… node apps/web/e2e/projet-contenus.mjs
 */
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import pg from "pg";
import { inscrireAvecContexte } from "./lib-inscription.mjs";
import { partagerEnBase, retirerPartagesEnBase } from "./lib-partage-sql.mjs";

const BASE = process.env.BASE_URL ?? "http://localhost:3001";
const OUT = process.env.OUT ?? "atelier-captures/projet-contenus";
const URL_BASE = process.env.E2E_DATABASE_URL ?? process.env.DATABASE_URL ?? "postgresql://parcours:parcours@localhost:5432/parcours";
if (!["localhost", "127.0.0.1", "[::1]", "postgres"].includes(new URL(URL_BASE).hostname)) throw new Error("projet-contenus : base jetable locale exigée");
mkdirSync(OUT, { recursive: true });
let echecs = 0;
const check = (nom, ok, detail = "") => { console.log(`${ok ? "✓" : "✗"} ${nom}${!ok && detail !== "" ? ` — ${typeof detail === "string" ? detail : JSON.stringify(detail)}` : ""}`); if (!ok) echecs++; };

const sql = new pg.Client({ connectionString: URL_BASE });
await sql.connect();
const navigateur = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
const T = Date.now();
const NOM = "P.118 bis témoin";

/** Un compte : ses appels (`appel`) et son état de session, repris par chaque page. */
async function compte(role, nom) {
  const ctx = await navigateur.newContext();
  const r = await inscrireAvecContexte(ctx.request, BASE, { email: `contenus-${role}-${T}@example.test`, password: "projet-contenus-123", displayName: nom });
  if (r.status !== 201) throw new Error(`compte ${role} : ${JSON.stringify(r)}`);
  const appel = async (methode, chemin, corps) => {
    const x = await ctx.request.fetch(BASE + chemin, { method: methode, headers: { origin: BASE }, ...(corps === undefined ? {} : { data: corps }) });
    const texte = await x.text();
    let body = null;
    try { body = JSON.parse(texte); } catch { /* 204 ou page */ }
    return { status: x.status(), texte, body, entetes: x.headers() };
  };
  return { id: r.body.id, etat: await ctx.storageState(), appel };
}
const erreurs = [];
async function ouvrirPage(c, chemin, { largeur = 1280, langue = "fr" } = {}) {
  const ctx = await navigateur.newContext({ storageState: c.etat, viewport: { width: largeur, height: largeur < 500 ? 844 : 900 }, deviceScaleFactor: 2, serviceWorkers: "block" });
  await ctx.addInitScript((l) => localStorage.setItem("fadi.langue", l), langue);
  const page = await ctx.newPage();
  page.on("pageerror", (e) => erreurs.push(e.message));
  await page.goto(BASE + chemin);
  return page;
}

const proprio = await compte("proprio", "Propriétaire");
const membre = await compte("membre", "Membre invité");
const tiers = await compte("tiers", "Autre compte");
const ok = (r, attendu, quoi) => { if (![attendu].flat().includes(r.status)) throw new Error(`${quoi} : ${r.status} ${r.texte.slice(0, 300)}`); return r.body; };

// --- Contenus du propriétaire, avec leurs marqueurs de position ------------------------------------------------------
const cree = ok(await proprio.appel("POST", "/projects", { code: `P118-${T}`, name: NOM }), [200, 201], "projet");
const projet = cree.id ?? cree.project.id;
await partagerEnBase(sql, projet, membre.id, "lecteur", "Propriétaire");
const C = `/projects/${projet}/contenus`;

const LAT = 33.7654321, LON = -7.1234567, LIEU = "Lieu-Temoin-Secret", E0 = 318765.43, N0 = 345678.91;
const sommets = [[0, 0, 0], [12, 0, 0], [12, 8, 0], [0, 8, 0], [0, 0, 3], [12, 0, 3], [12, 8, 3], [0, 8, 3]];
const faces = [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]];
const normales = [[0, 0, -1], [0, 0, 1], [0, -1, 0], [1, 0, 0], [0, 1, 0], [-1, 0, 0]];
const xyz = ([x, y, z]) => ({ x, y, z });
const aretes = {};
for (const f of faces) f.forEach((a, i) => { const b = f[(i + 1) % 4], id = `a${Math.min(a, b)}-${Math.max(a, b)}`; aretes[id] = { id, a: `s${Math.min(a, b)}`, b: `s${Math.max(a, b)}` }; });
const modele = (extra = {}, textes = {}) => ({
  racine: {
    sommets: Object.fromEntries(sommets.map((p, i) => [`s${i}`, { id: `s${i}`, position: xyz(p) }])), aretes,
    faces: Object.fromEntries(faces.map((f, i) => [`f${i}`, { id: `f${i}`, exterieur: f.map((k) => `s${k}`), trous: [], normale: xyz(normales[i]) }])),
    courbes: {}, occurrences: {},
  },
  definitions: {}, prochainId: 1000,
  annotations: { guides: {}, cotes: {}, textes, plansDeCoupe: {}, materiaux: {}, balises: {}, scenes: {}, textures: {}, reglages: { emplacement: { latitude: LAT, longitude: LON, altitude: 42.84, nord: 1.054, lieu: LIEU }, ...extra } },
});
const PL = `pl${T}`, PLX = `px${T}`;
ok(await proprio.appel("PUT", `/sandbox/planches/${PL}`, { nom: NOM, versionBase: 0, modele: modele({ pointDeBase: { e: E0, n: N0, systeme: "EPSG:26191", rotation: 1.054 } }) }), [200, 201], "Planche");
const situee = modele({}, { t1: { id: "t1", genre: "ecran", texte: `Borne B1 : ${LAT}, ${LON}`, ecran: { x: 0.5, y: 0.5 } } });
ok(await proprio.appel("PUT", `/sandbox/planches/${PLX}`, { nom: "Planche avec coordonnées", versionBase: 0, modele: situee }), [200, 201], "Planche située");
const rangee = (await proprio.appel("GET", `/sandbox/planches/${PL}`)).texte;
check("témoin : la Planche rangée porte bien la position", rangee.includes(String(LAT)) && rangee.includes(LIEU));

// Trois couches du catalogue commun ou privé, posées en base : nationale, limitée aux abords du site, privée.
await proprio.appel("GET", "/geodata/api/espace");
const carteVide = ok(await proprio.appel("POST", "/geodata/api/cartes", { nom: "Amorce" }), 201, "carte vide");
const espace = (await sql.query("SELECT espace_id FROM geodata_cartes WHERE id = $1", [carteVide.id])).rows[0].espace_id;
const couches = {};
for (const [cle, titre, prive, cadre] of [["nationale", "Provinces témoin", false, [-13, 27, -1, 36]], ["abords", "Voirie des abords témoin", false, [LON - 0.01, LAT - 0.01, LON + 0.01, LAT + 0.01]], ["privee", "Couche-Privee-Secrete", true, [LON - 0.01, LAT - 0.01, LON + 0.01, LAT + 0.01]]]) {
  const id = `${cle}_${T}`;
  await sql.query("INSERT INTO geodata_sources (id, cle, espace_id, titre, producteur, theme, couverture) VALUES ($1, $1, $2, $3, 'Recette', 'recette', 'synthétique')", [`src_${id}`, prive ? espace : null, titre]);
  await sql.query("INSERT INTO geodata_versions (id, source_id, espace_id, libelle, empreinte, licence, attribution, droits, crs_source, synthetique) VALUES ($1, $2, $3, 'v1', encode(sha256(convert_to($1::text, 'UTF8')), 'hex'), 'Recette', 'Recette', $4, 'EPSG:4326', true)",
    [`ver_${id}`, `src_${id}`, prive ? espace : null, { consultation: "autorise", tuiles: "autorise", export: "autorise" }]);
  await sql.query("INSERT INTO geodata_couches (id, version_id, titre, type_geometrie, niveau, emprise, nombre_objets) VALUES ($1, $2, $3, 'polygone', 'autre', ST_MakeEnvelope($4, $5, $6, $7, 4326), 0)", [`cou_${id}`, `ver_${id}`, titre, ...cadre]);
  await sql.query("UPDATE geodata_versions SET etat = 'publiee', publiee_le = now() WHERE id = $1", [`ver_${id}`]);
  couches[cle] = { coucheId: `cou_${id}`, versionId: `ver_${id}` };
}
const initiale = ok(await proprio.appel("GET", `/geodata/api/cartes/${carteVide.id}`), 200, "carte").composition;
const composee = (cles) => ({ ...initiale, camera: { ...initiale.camera, lon: LON, lat: LAT, zoom: 16 }, couches: cles.map((k) => ({ ...couches[k], visible: true, opacite: 1, style: { mode: "simple", couleur: "#2f7a52" } })) });
const carte = ok(await proprio.appel("POST", "/geodata/api/cartes", { nom: `${NOM} · couches du site`, composition: composee(["nationale", "abords", "privee"]) }), 201, "carte");
const cartePrivee = ok(await proprio.appel("POST", "/geodata/api/cartes", { nom: "Carte tout privée", composition: composee(["privee"]) }), 201, "carte privée");
const site = ok(await proprio.appel("POST", "/sites/api/sites", { fiche: { nom: "Site-Temoin-Secret", lieu: LIEU }, observations: { geographic: { longitude: LON, latitude: LAT, source: "recette" } } }), 201, "site");
const glb = (() => { const j = Buffer.from(JSON.stringify({ asset: { version: "2.0" }, scene: 0, scenes: [{ nodes: [] }] }).padEnd(80)); const t = Buffer.alloc(20); t.write("glTF"); t.writeUInt32LE(2, 4); t.writeUInt32LE(20 + j.length, 8); t.writeUInt32LE(j.length, 12); t.write("JSON", 16); return Buffer.concat([t, j]).toString("base64"); })();
const presentation = ok(await proprio.appel("POST", "/sandbox/presentations", { publication: { format: "fadi-presentation-publiee/1", nom: NOM, scenes: { complete: glb, allegee: glb }, ambiance: { environnement: false, halo: false, etalonnage: false, etiquettes: true, son: false }, sons: {}, soleil: null } }), 201, "présentation");
const jeton = presentation.presentation.jeton;
ok(await proprio.appel("POST", "/studio06/api/etudes", { creationId: crypto.randomUUID(), etude: { format: "studio06.etude-economique/1", question: "Etude-Economique-Secrete", responsable: "compte-connecte", perimetre: "Recette", usage: null, rattachement: { type: "projet", projectId: projet }, conventions: { devise: null, dateReference: null, taxes: null, montants: null, definitionSurface: null, pas: null, horizon: null }, sources: [], scenarios: [] } }), 201, "étude");

/** Tout ce que le membre reçoit par l'API est relu ici : aucun marqueur de position ni nom privé n'y figure. */
const SECRETS = [String(LAT), String(LON), LIEU, String(E0), String(N0), "42.84", "1.054", "EPSG:26191", "Couche-Privee-Secrete", couches.privee.coucheId, "Site-Temoin-Secret", site.id, "Etude-Economique-Secrete", carte.id, PL];
const recus = [];
const lire = async (chemin) => { const r = await membre.appel("GET", chemin); recus.push([chemin, r.texte]); return r; };
const fuites = () => recus.flatMap(([ch, x]) => SECRETS.filter((s) => x.includes(s)).map((s) => `${ch} : ${s}`));

// --- Rattacher : privé tant que rien n'est montré -------------------------------------------------------------------
for (const [genre, cible] of [["planche", PL], ["planche", PLX], ["carte", carte.id], ["carte", cartePrivee.id], ["site", site.id], ["presentation", jeton]]) check(`rattacher : ${genre}`, (await proprio.appel("POST", C, { genre, cible })).status === 204);
check("rattacher deux fois ne double pas", (await proprio.appel("POST", C, { genre: "planche", cible: PL })).status === 204 && ok(await proprio.appel("GET", C), 200, "contenus").contenus.length === 7);
const miens = ok(await proprio.appel("GET", C), 200, "contenus").contenus;
const id = (genre, cible) => miens.find((x) => x.genre === genre && x.cible === cible).id;
const [iPl, iPlx, iCarte, iCarteP, iPres] = [id("planche", PL), id("planche", PLX), id("carte", carte.id), id("carte", cartePrivee.id), id("presentation", jeton)];
let vu = (await lire(C)).body;
check("membre : rien de montré, des nombres seulement", vu.contenus.length === 0 && JSON.stringify(vu.prives) === JSON.stringify({ planche: 2, carte: 2, site: 1, presentation: 1, etude: 1 }), vu);
for (const [i, g] of [[iPl, "planche"], [iCarte, "carte"], [iPres, "presentation"], [iPl, "etat"], [iPl, "apercu"]]) check(`membre : ${g} non montrée, 404 (403 pour l'aperçu)`, [404, 403].includes((await lire(`${C}/${i}/${g}`)).status));

// --- Droits ----------------------------------------------------------------------------------------------------------
check("membre lecteur : ni rattacher, ni lister ses contenus, ni montrer, ni détacher celui d'un autre", (await membre.appel("POST", C, { genre: "planche", cible: PL })).status === 403 && (await membre.appel("GET", `${C}/candidats?genre=planche`)).status === 403
  && [403, 404].includes((await membre.appel("PUT", `${C}/${iPl}/montre`, { montre: true })).status) && (await membre.appel("PUT", `${C}/${iPl}/montre`, { montre: false })).status === 404 && (await membre.appel("DELETE", `${C}/${iPl}`)).status === 404);
check("compte sans accès au projet : 404 partout", (await tiers.appel("GET", C)).status === 404 && (await tiers.appel("GET", `${C}/${iPl}/planche`)).status === 404);
check("rattacher le contenu d'un autre compte est refusé", (await proprio.appel("POST", C, { genre: "planche", cible: "inconnue" })).status === 400);

// --- Montrer ---------------------------------------------------------------------------------------------------------
const apercu = ok(await proprio.appel("GET", `${C}/${iCarte}/apercu`), 200, "aperçu");
check("auteur averti : la couche publique limitée aux abords du site est signalée, la nationale non", apercu.empechement === null && apercu.privees === 1 && apercu.situees.length === 1 && apercu.situees[0].titre === "Voirie des abords témoin" && apercu.situees[0].km < 3, apercu);
for (const i of [iPl, iCarte, iPres]) check("montrer aux membres", (await proprio.appel("PUT", `${C}/${i}/montre`, { montre: true })).status === 204);
const r1 = await proprio.appel("PUT", `${C}/${iPlx}/montre`, { montre: true });
check("Planche dont un texte porte des coordonnées : refus motivé, sans la donnée", r1.status === 409 && r1.body.code === "position" && /coordonnées/.test(r1.body.message) && !r1.texte.includes(String(LAT)), r1.texte);
const r2 = await proprio.appel("PUT", `${C}/${iCarteP}/montre`, { montre: true });
check("carte sans couche publique : refus motivé", r2.status === 409 && r2.body.code === "sans-couche", r2.texte);

// --- Lecture du membre : aucune position -----------------------------------------------------------------------------
vu = (await lire(C)).body;
check("membre : trois contenus à ouvrir, sans identifiant d'origine", vu.contenus.length === 3 && vu.contenus.every((x) => x.cible === null && x.montre) && vu.prives.planche === 1 && vu.prives.carte === 1, vu);
const pl = await lire(`${C}/${iPl}/planche`);
check("membre : le dessin de la Planche est là, sans réglage de position", pl.status === 200 && Object.keys(pl.body.modele.racine.faces).length === 6 && !/emplacement|pointDeBase/.test(pl.texte), pl.texte.slice(0, 200));
check("réponses jamais mises en cache", /no-store/.test(pl.entetes["cache-control"]));
const ca = await lire(`${C}/${iCarte}/carte`);
check("membre : adresse de carte sans cadrage ni couche privée", ca.status === 200 && ca.body.fragment.includes(couches.nationale.coucheId) && !new URLSearchParams(ca.body.fragment.replace(/^#/, "")).has("v"), ca.texte);
check("membre : présentation lue", (await lire(`${C}/${iPres}/presentation`)).body?.publication?.nom === NOM);
for (const chemin of [`/sandbox/planches/${PL}`, `/geodata/api/cartes/${carte.id}`, `/sites/api/sites/${site.id}`, `/sites/api/sites?genre=projet&cible=${projet}`, `/geodata/api/couches/${couches.privee.coucheId}`]) { const r = await membre.appel("GET", chemin); check(`membre : ${chemin.split("/").slice(0, 4).join("/")} d'origine reste fermé`, r.status === 404 || r.body?.sites?.length === 0, r.status); }
check("aucune position ni nom privé dans ce que le membre reçoit", fuites().length === 0, fuites());

// Une position ajoutée après coup : la Planche déjà montrée se ferme d'elle-même, avec son motif.
ok(await proprio.appel("PUT", `/sandbox/planches/${PL}`, { nom: NOM, versionBase: 1, modele: situee }), 200, "Planche modifiée");
const apres = await lire(`${C}/${iPl}/planche`);
check("position ajoutée après avoir montré : lecture refusée avec un motif clair, sans la donnée", apres.status === 409 && /coordonnées/.test(apres.body.message) && !apres.texte.includes(String(LAT)), apres.texte);
{
  const page = await ouvrirPage(membre, `/projets/${projet}`);
  await page.locator("[data-projet-contenus='pret'] > summary").click();
  check("membre : le motif du refus est affiché, sans « Ouvrir »", /coordonnées/.test(await page.locator(`[data-contenu-id="${iPl}"] [data-contenu-refus]`).innerText()) && (await page.locator(`[data-contenu-id="${iPl}"] [data-contenu-ouvrir]`).count()) === 0);
  await page.screenshot({ path: `${OUT}/membre-refus-1280.png`, fullPage: true });
  check("membre : l'objet en cause n'est ni servi ni affiché", !JSON.stringify((await lire(C)).body.contenus).includes("Borne") && (await page.locator("[data-contenu-objets]").count()) === 0);
  await page.context().close();
}
{
  const page = await ouvrirPage(proprio, `/projets/${projet}`, { largeur: 390 });
  await page.locator("[data-projet-contenus='pret'] > summary").click();
  const refus = page.locator(`[data-contenu-id="${iPl}"] [data-contenu-refus]`);
  const texte = await refus.innerText();
  check("auteur : l'objet à corriger est nommé, sans ses coordonnées", texte.includes("Texte") && texte.includes("Borne B1 : …, -…") && !texte.includes(String(LAT)), texte);
  await page.locator(`[data-contenu-id="${iPl}"]`).screenshot({ path: `${OUT}/auteur-refus-390.png` });
  await page.context().close();
}
ok(await proprio.appel("PUT", `/sandbox/planches/${PL}`, { nom: NOM, versionBase: 2, modele: modele() }), 200, "Planche rétablie");
for (const x of [iPlx, iCarteP]) ok(await proprio.appel("DELETE", `${C}/${x}`), 204, "détacher");

// --- Interface du membre ----------------------------------------------------------------------------------------------
for (const largeur of [390, 1280]) {
  const page = await ouvrirPage(membre, `/projets/${projet}`, { largeur });
  const section = page.locator("[data-projet-contenus='pret']");
  await section.waitFor();
  check(`membre ${largeur} : section repliée, résumé d'une ligne`, (await section.getAttribute("open")) === null && (await page.locator("[data-projet-contenus-resume]").innerText()) === "3 contenus à ouvrir : 1 Planche, 1 carte, 1 présentation · 2 contenus privés", await page.locator("[data-projet-contenus-resume]").innerText());
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${OUT}/membre-plie-${largeur}.png` });
  await section.locator("summary").first().click();
  check(`membre ${largeur} : trois « Ouvrir », aucune commande d'auteur, aucun débordement`, (await section.locator("[data-contenu-ouvrir]").count()) === 3 && (await section.locator("[data-contenu-montrer], [data-contenu-detacher], [data-contenu-rattacher]").count()) === 0 && (await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)));
  await section.screenshot({ path: `${OUT}/membre-ouvert-${largeur}.png` });
  await page.context().close();
}
{
  const page = await ouvrirPage(membre, `/projets/${projet}`, { langue: "en" });
  await page.locator("[data-projet-contenus='pret'] > summary").click();
  check("membre, anglais : section traduite", (await page.locator("[data-projet-contenus-resume]").innerText()) === "3 items to open : 1 drawing, 1 map, 1 presentation · 2 private items", await page.locator("[data-projet-contenus-resume]").innerText());
  await page.locator("[data-contenu='carte'] [data-contenu-ouvrir]").click();
  await page.waitForURL(/\/geodata/);
  check("membre : la carte s'ouvre dans GeoData, sans cadrage dans l'adresse d'arrivée", !page.url().includes(String(LAT)) && !page.url().includes(carte.id));
  await page.context().close();
}

// --- Onglet déjà ouvert : fermé à la lecture suivante ---------------------------------------------------------------
async function coupure(nom, i, couper, retablir) {
  const page = await ouvrirPage(membre, `/projets/${projet}/contenus/${i}/planche`, { largeur: 390 });
  await page.clock.install().catch(() => undefined);
  await page.locator("[data-consultation='pret']").waitFor({ timeout: 60_000 });
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${OUT}/membre-planche-390.png` });
  await couper();
  await page.clock.fastForward(25_000);
  await page.locator("[data-contenu-page='indisponible']").waitFor({ timeout: 15_000 }).catch(() => undefined);
  check(`${nom} coupe l'onglet déjà ouvert à la lecture suivante`, (await page.locator("[data-contenu-page='indisponible']").count()) === 1 && (await page.locator("[data-consultation='pret']").count()) === 0);
  const garde = await page.evaluate(async () => { const bases = await indexedDB.databases(); let x = JSON.stringify({ ...localStorage, ...sessionStorage }); for (const { name } of bases) { const db = await new Promise((r) => { const q = indexedDB.open(name); q.onsuccess = () => r(q.result); q.onerror = () => r(null); }); if (!db) continue; for (const s of db.objectStoreNames) x += JSON.stringify(await new Promise((r) => { const q = db.transaction(s).objectStore(s).getAll(); q.onsuccess = () => r(q.result); q.onerror = () => r([]); })); db.close(); } return x; });
  check(`${nom} : rien du contenu ne reste dans le navigateur du membre`, !garde.includes("contenu-montre") && !garde.includes("projet-contenus"));
  await page.screenshot({ path: `${OUT}/membre-coupe-390.png` });
  await page.context().close();
  return retablir?.();
}
await coupure("« Ne plus montrer »", iPl, () => proprio.appel("PUT", `${C}/${iPl}/montre`, { montre: false }), () => proprio.appel("PUT", `${C}/${iPl}/montre`, { montre: true }));

// --- Interface du propriétaire ---------------------------------------------------------------------------------------
{
  const page = await ouvrirPage(proprio, `/projets/${projet}`, { largeur: 390 });
  const section = page.locator("[data-projet-contenus='pret']");
  await section.locator("summary").first().click();
  check("propriétaire : résumé", (await page.locator("[data-projet-contenus-resume]").innerText()) === "1 Planche, 1 carte, 1 site, 1 présentation, 1 étude · 3 montrés aux membres", await page.locator("[data-projet-contenus-resume]").innerText());
  await section.screenshot({ path: `${OUT}/proprietaire-390.png` });
  check("propriétaire : aucune commande sous 44 px, aucun débordement", await section.evaluate((e) => [...e.querySelectorAll(".pc-bouton")].every((b) => b.getBoundingClientRect().height >= 44) && document.documentElement.scrollWidth <= innerWidth));
  await section.locator("[data-contenu='carte'] [data-contenu-cacher]").click();
  await section.locator("[data-contenu='carte'] [data-contenu-montrer]").click();
  await section.locator("[data-contenu-situees]").waitFor();
  check("propriétaire : le panneau dit qu'une carte déjà ouverte n'est pas fermée", (await section.locator("[data-contenu-carte-ouverte]").count()) === 1);
  check("propriétaire : le panneau « Montrer cette carte » nomme la couche qui révèle le lieu", (await section.locator("[data-contenu-situees]").innerText()).includes("Voirie des abords témoin"));
  await section.screenshot({ path: `${OUT}/montrer-carte-390.png` });
  await section.locator("[data-contenu-accorder]").click();
  await section.locator("[data-contenu='carte'] [data-contenu-cacher]").waitFor();
  await section.locator("[data-contenu='carte'] [data-contenu-detacher]").click();
  await section.locator("[data-contenu-rattacher-de-nouveau]").waitFor();
  await section.locator("[data-contenu-rattacher]").click();
  await section.locator("[data-contenu-genre='carte']").click();
  await section.locator(`[data-contenu-candidat='${carte.id}']`).waitFor();
  await section.screenshot({ path: `${OUT}/detacher-rattacher-390.png` });
  check("détacher ne supprime rien : la carte reste chez son auteur", (await proprio.appel("GET", `/geodata/api/cartes/${carte.id}`)).status === 200);
  await section.locator("[data-contenu-rattacher-de-nouveau]").click();
  await section.locator("[data-contenu='carte'][data-contenu-id]").waitFor();
  check("rattachée de nouveau, la carte est privée", /Privée/.test(await section.locator("[data-contenu='carte'] [data-contenu-etat]").innerText()));
  await page.context().close();
}
for (const [genre, attendre] of [
  ["planche", async (p) => { await p.waitForURL((u) => u.pathname === "/sandbox" && !u.search.includes("planche="), { timeout: 60_000 }); await p.getByText(NOM).first().waitFor({ timeout: 30_000 }); }],
  ["site", async (p) => { await p.waitForURL((u) => u.pathname === "/geodata" && !u.search.includes("site="), { timeout: 60_000 }); await p.locator("[data-gd-sites][title*='Site-Temoin-Secret']").waitFor({ timeout: 30_000 }); }],
  ["etude", async (p) => { await p.locator("[data-studio-economie-mode='enregistree']").waitFor({ timeout: 60_000 }); }],
  ["carte", async (p) => { await p.waitForURL(/\/geodata/); await p.getByText("couches du site").first().waitFor({ timeout: 60_000 }); }],
]) {
  const page = await ouvrirPage(proprio, `/projets/${projet}`);
  await page.locator("[data-projet-contenus='pret'] > summary").click();
  if (genre === "planche") await page.locator("[data-projet-contenus='pret']").screenshot({ path: `${OUT}/proprietaire-1280.png` });
  await page.locator(`[data-contenu='${genre}'] [data-contenu-ouvrir]`).click();
  const e = await attendre(page).then(() => "", (x) => String(x).slice(0, 160));
  check(`propriétaire : « Ouvrir » mène au contenu (${genre})`, e === "", `${e} ${page.url()}`);
  if (e) await page.screenshot({ path: `${OUT}/echec-${genre}.png` });
  await page.context().close();
}
await coupure("« Détacher »", iPl, () => proprio.appel("DELETE", `${C}/${iPl}`));

// --- Accès retiré, contenu supprimé ----------------------------------------------------------------------------------
ok(await proprio.appel("DELETE", `/sandbox/planches/${PL}?version=${(await proprio.appel("GET", `/sandbox/planches/${PL}`)).body.version}`), [200, 204], "suppression");
check("Planche supprimée : elle n'est plus proposée au rattachement", !ok(await proprio.appel("GET", `${C}/candidats?genre=planche`), 200, "candidats").candidats.some((x) => x.cible === PL));
await retirerPartagesEnBase(sql, projet);
check("accès retiré : plus rien n'est lu", (await membre.appel("GET", C)).status === 404 && (await membre.appel("GET", `${C}/${iPres}/presentation`)).status === 404);

check("aucune erreur dans les pages", erreurs.length === 0, erreurs);
await navigateur.close();
await sql.end();
console.log(echecs ? `${echecs} échec(s)` : "Contenus du projet : recette verte");
process.exit(echecs ? 1 : 0);
