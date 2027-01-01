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
import { attendu } from "./lib-attente.mjs";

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
  const r = await inscrireAvecContexte(ctx.request, BASE, { email: `contenus-${role}-${T}@example.test`, password: `${crypto.randomUUID()}-Aa1`, displayName: nom });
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
/** Scène publiée : un triangle de bâtiment et un triangle de terrain dont un sommet porte `MARQUE`. */
const MARQUE = 77.125;
const octetsMarque = Buffer.from(new Float32Array([MARQUE]).buffer).toString("hex");
const glb = (marquee = true) => {
  const tri = (x) => [x, 0, 0, x + 4, 0, 0, x, 3, 0];
  const bin = Buffer.concat([Buffer.from(new Float32Array([...tri(1), ...tri(MARQUE)]).buffer), Buffer.from(new Uint32Array([0, 1, 2]).buffer)]);
  const pos = (i, x) => ({ bufferView: i, componentType: 5126, count: 3, type: "VEC3", min: [x, 0, 0], max: [x + 4, 3, 0] });
  const prim = (i) => ({ primitives: [{ attributes: { POSITION: i }, indices: 2, mode: 4 }] });
  const json = {
    asset: { version: "2.0" }, scene: 0,
    scenes: [{ nodes: [0, 1], extras: { fadi: { format: "fadi-scene-presentation/1", version: "complete", nom: NOM, ...(marquee ? { objetsSitues: "origines" } : {}), plans: [] } } }],
    nodes: [{ name: "Mur", mesh: 0 }, { name: "Terrain-Temoin-Secret", mesh: 1, extras: { situe: true } }], meshes: [prim(0), prim(1)],
    accessors: [pos(0, 1), pos(1, MARQUE), { bufferView: 2, componentType: 5125, count: 3, type: "SCALAR" }],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: 36, target: 34962 }, { buffer: 0, byteOffset: 36, byteLength: 36, target: 34962 }, { buffer: 0, byteOffset: 72, byteLength: 12, target: 34963 }],
    buffers: [{ byteLength: bin.length }],
  };
  const texte = Buffer.from(JSON.stringify(json)), j = Buffer.concat([texte, Buffer.alloc((4 - (texte.length % 4)) % 4, " ")]);
  const tete = (n, type) => { const t = Buffer.alloc(8); t.writeUInt32LE(n, 0); t.writeUInt32LE(type, 4); return t; };
  const t = Buffer.alloc(12); t.write("glTF"); t.writeUInt32LE(2, 4); t.writeUInt32LE(28 + j.length + bin.length, 8);
  return Buffer.concat([t, tete(j.length, 0x4e4f534a), j, tete(bin.length, 0x004e4942), bin]).toString("base64");
};
/** Un WAV dont l'étiquette, en UTF-16, porte la position ; et un son que Fadi ne sait pas relire. */
const ETIQUETTE = `Port-Secret ${LAT}`;
const bloc = (n, c) => { const t = Buffer.alloc(8); t.write(n, "latin1"); t.writeUInt32LE(c.length, 4); return Buffer.concat([t, c]); };
const wav = bloc("RIFF", Buffer.concat([Buffer.from("WAVE"), bloc("fmt ", Buffer.from([1, 0, 1, 0, 0x40, 0x1f, 0, 0, 0x80, 0x3e, 0, 0, 2, 0, 16, 0])), bloc("LIST", Buffer.from(ETIQUETTE, "utf16le")), bloc("data", Buffer.alloc(800))]));
const son = (nom, o) => ({ nom, type: "audio/wav", donnees: `data:audio/wav;base64,${o.toString("base64")}`, taille: o.length, origine: "fichiers" });
const publier = async (nom, scene, sons = {}) => ok(await proprio.appel("POST", "/sandbox/presentations", { publication: { format: "fadi-presentation-publiee/1", nom, scenes: { complete: scene, allegee: scene }, ambiance: { environnement: false, halo: false, etalonnage: false, etiquettes: true, son: true }, sons, soleil: { x: 0.123456, y: -0.654321, z: 0.745 } } }), 201, "présentation").presentation.jeton;
const jeton = await publier(NOM, glb(), { "0": son("mer.wav", wav), "1": son("vent-inconnu.wav", Buffer.from("son illisible")) }), jetonAncien = await publier("Publication ancienne", glb(false));
ok(await proprio.appel("POST", "/studio06/api/etudes", { creationId: crypto.randomUUID(), etude: { format: "studio06.etude-economique/1", question: "Etude-Economique-Secrete", responsable: "compte-connecte", perimetre: "Recette", usage: null, rattachement: { type: "projet", projectId: projet }, conventions: { devise: null, dateReference: null, taxes: null, montants: null, definitionSurface: null, pas: null, horizon: null }, sources: [], scenarios: [] } }), 201, "étude");

/** Tout ce que le membre reçoit par l'API est relu ici : aucun marqueur de position ni nom privé n'y figure. */
const SECRETS = [String(LAT), String(LON), LIEU, String(E0), String(N0), "42.84", "1.054", "EPSG:26191", "Couche-Privee-Secrete", couches.privee.coucheId, "Site-Temoin-Secret", site.id, "Etude-Economique-Secrete", "Terrain-Temoin-Secret", "0.654321", String(MARQUE), carte.id, PL];
const recus = [];
const lire = async (chemin) => { const r = await membre.appel("GET", chemin); recus.push([chemin, r.texte]); return r; };
const fuites = () => recus.flatMap(([ch, x]) => SECRETS.filter((s) => x.includes(s)).map((s) => `${ch} : ${s}`));

// --- Rattacher : privé tant que rien n'est montré -------------------------------------------------------------------
for (const [genre, cible] of [["planche", PL], ["planche", PLX], ["carte", carte.id], ["carte", cartePrivee.id], ["site", site.id], ["presentation", jeton], ["presentation", jetonAncien]]) check(`rattacher : ${genre}`, (await proprio.appel("POST", C, { genre, cible })).status === 204);
check("rattacher deux fois ne double pas", (await proprio.appel("POST", C, { genre: "planche", cible: PL })).status === 204 && ok(await proprio.appel("GET", C), 200, "contenus").contenus.length === 8);
const miens = ok(await proprio.appel("GET", C), 200, "contenus").contenus;
const id = (genre, cible) => miens.find((x) => x.genre === genre && x.cible === cible).id;
const [iPl, iPlx, iCarte, iCarteP, iPres, iAnc] = [id("planche", PL), id("planche", PLX), id("carte", carte.id), id("carte", cartePrivee.id), id("presentation", jeton), id("presentation", jetonAncien)];
let vu = (await lire(C)).body;
check("membre : rien de montré, des nombres seulement", vu.contenus.length === 0 && JSON.stringify(vu.prives) === JSON.stringify({ planche: 2, carte: 2, site: 1, presentation: 2, etude: 1, jeu: 0, collection: 0 }), vu);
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
const r3 = await proprio.appel("PUT", `${C}/${iAnc}/montre`, { montre: true });
check("présentation publiée avant la marque du terrain : à publier de nouveau", r3.status === 409 && r3.body.code === "position" && /Publiez-la de nouveau/.test(r3.body.message), r3.texte);
check("carte sans couche publique : refus motivé", r2.status === 409 && r2.body.code === "sans-couche", r2.texte);

// --- Lecture du membre : aucune position -----------------------------------------------------------------------------
vu = (await lire(C)).body;
check("membre : trois contenus à ouvrir, sans identifiant d'origine", vu.contenus.length === 3 && vu.contenus.every((x) => x.cible === null && x.montre) && vu.prives.planche === 1 && vu.prives.carte === 1, vu);
const pl = await lire(`${C}/${iPl}/planche`);
check("membre : le dessin de la Planche est là, sans réglage de position", pl.status === 200 && Object.keys(pl.body.modele.racine.faces).length === 6 && !/emplacement|pointDeBase/.test(pl.texte), pl.texte.slice(0, 200));
check("réponses jamais mises en cache", /no-store/.test(pl.entetes["cache-control"]));
const ca = await lire(`${C}/${iCarte}/carte`);
check("membre : adresse de carte sans cadrage ni couche privée", ca.status === 200 && ca.body.fragment.includes(couches.nationale.coucheId) && !new URLSearchParams(ca.body.fragment.replace(/^#/, "")).has("v"), ca.texte);
const pres = (await lire(`${C}/${iPres}/presentation`)).body?.publication;
const scenes = ["complete", "allegee"].map((v) => Buffer.from(pres?.scenes[v] ?? "", "base64"));
check("témoin : la présentation rangée porte le terrain", Buffer.from(glb(), "base64").toString("hex").includes(octetsMarque));
check("membre : présentation lue sans terrain, ni nom technique, ni direction du soleil", pres?.nom === NOM && pres.soleil === null && scenes.every((o) => o.length > 100 && !o.toString("hex").includes(octetsMarque) && !/Secret|Mur|situe"/.test(o.toString("latin1"))), pres?.soleil);
for (const chemin of [`/sandbox/planches/${PL}`, `/geodata/api/cartes/${carte.id}`, `/sites/api/sites/${site.id}`, `/sites/api/sites?genre=projet&cible=${projet}`, `/geodata/api/couches/${couches.privee.coucheId}`]) { const r = await membre.appel("GET", chemin); check(`membre : ${chemin.split("/").slice(0, 4).join("/")} d'origine reste fermé`, r.status === 404 || r.body?.sites?.length === 0, r.status); }
check("aucune position ni nom privé dans ce que le membre reçoit", fuites().length === 0, fuites());

const sonLu = Buffer.from(pres?.sons["0"]?.donnees.split(",")[1] ?? "", "base64");
check("membre : le son arrive sans son étiquette, le son illisible n'arrive pas", sonLu.length === 844 && !sonLu.includes(Buffer.from("Secret", "utf16le")) && Object.keys(pres.sons).length === 1, [sonLu.length, Object.keys(pres?.sons ?? {})]);
check("une présentation à publier de nouveau s'ouvre toujours par son lien", (await proprio.appel("GET", `/presentation/api/${jetonAncien}`)).status === 200);
check("auteur : le son laissé de côté lui est nommé", JSON.stringify((await proprio.appel("GET", `${C}/${iPres}/apercu`)).body.sonsRetires) === '["vent-inconnu.wav"]');

// Un nom changé après avoir montré est contrôlé à la lecture : le membre ne reçoit ni le nom, ni la donnée.
const situe = `Villa-Renommee ${LAT}, ${LON}`;
const nommer = async (genre, nom) => {
  if (genre === "planche") return ok(await proprio.appel("PUT", `/sandbox/planches/${PL}`, { nom, versionBase: (await proprio.appel("GET", `/sandbox/planches/${PL}`)).body.version, modele: modele() }), 200, "renommer la Planche");
  const c = ok(await proprio.appel("GET", `/geodata/api/cartes/${carte.id}`), 200, "carte");
  return ok(await proprio.appel("PUT", `/geodata/api/cartes/${carte.id}`, { nom, revisionAttendue: c.revision }), 200, "renommer la carte");
};
for (const [genre, i, nom] of [["planche", iPl, NOM], ["carte", iCarte, `${NOM} · couches du site`]]) {
  await nommer(genre, situe);
  const l = await lire(C), c = l.body.contenus.find((x) => x.id === i), x = await lire(`${C}/${i}/${genre}`);
  check(`${genre} renommée avec des coordonnées : nom non servi, lecture refusée avec son motif`, c.nom === "" && c.refus?.motif === "texte-coordonnees" && x.status === 409 && !(l.texte + x.texte).includes("Renommee"), [c, x.texte]);
  await nommer(genre, nom);
}
check("aucune position après renommage", fuites().length === 0, fuites());

// Une position ajoutée après coup : la Planche déjà montrée se ferme d'elle-même, avec son motif.
ok(await proprio.appel("PUT", `/sandbox/planches/${PL}`, { nom: NOM, modele: situee, versionBase: (await proprio.appel("GET", `/sandbox/planches/${PL}`)).body.version }), 200, "Planche modifiée");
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
ok(await proprio.appel("PUT", `/sandbox/planches/${PL}`, { nom: NOM, versionBase: (await proprio.appel("GET", `/sandbox/planches/${PL}`)).body.version, modele: modele() }), 200, "Planche rétablie");
// Terrain chargé puis éclaté : ses cotes sont celles du relief, elles partent avec lui ; une cote posée à la main reste.
{
  const m = modele(), niveau = (id, x, plus) => ({ id, genre: "niveau", point: { x, y: 1.5, z: 3.375 }, position: { x, y: 2.5, z: 3.375 }, reference: "projet", ...plus });
  m.annotations.cotes = Object.fromEntries([...[0, 1, 2, 3].map((i) => niveau(`c${i}`, 77.125 + i, { altitudeZero: 40 })), niveau("main", 2.25, {})].map((c) => [c.id, c]));
  const ranger = async (x, quoi) => ok(await proprio.appel("PUT", `/sandbox/planches/${PL}`, { nom: NOM, versionBase: (await proprio.appel("GET", `/sandbox/planches/${PL}`)).body.version, modele: x }), 200, quoi);
  await ranger(m, "Planche au terrain éclaté");
  const l = await lire(`${C}/${iPl}/planche`);
  check("terrain éclaté : ses cotes n'arrivent pas chez le membre, celle posée à la main reste", l.status === 200 && JSON.stringify(Object.keys(l.body.modele.annotations.cotes)) === '["main"]' && !l.texte.includes("77.125"), l.texte.slice(0, 600));
  await ranger(modele(), "Planche rétablie");
}
for (const x of [iPlx, iCarteP, iAnc]) ok(await proprio.appel("DELETE", `${C}/${x}`), 204, "détacher");

// --- Interface du membre ----------------------------------------------------------------------------------------------
for (const largeur of [390, 1280]) {
  const page = await ouvrirPage(membre, `/projets/${projet}`, { largeur });
  const section = page.locator("[data-projet-contenus='pret']");
  await section.waitFor();
  check(`membre ${largeur} : section repliée, résumé d'une ligne`, (await section.getAttribute("open")) === null && (await page.locator("[data-projet-contenus-resume]").innerText()) === "3 contenus à ouvrir : 1 Planche, 1 carte, 1 présentation · 2 contenus privés", await page.locator("[data-projet-contenus-resume]").innerText());
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: `${OUT}/membre-plie-${largeur}.png` });
  await section.locator("summary").first().click();
  check(`membre ${largeur} : trois « Ouvrir », aucune commande d'auteur, aucun débordement`, (await section.locator("[data-contenu-ouvrir]").count()) === 3 && (await section.locator("[data-contenu-montrer], [data-contenu-detacher], [data-contenu-rattacher]").count()) === 0 && (await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)));
  await section.screenshot({ path: `${OUT}/membre-ouvert-${largeur}.png` });
  await page.context().close();
}
{
  const page = await ouvrirPage(membre, `/projets/${projet}`, { langue: "en" });
  await page.locator("[data-projet-contenus='pret'] > summary").click();
  check("membre, anglais : section traduite", (await page.locator("[data-projet-contenus-resume]").innerText()) === "3 items to open: 1 drawing, 1 map, 1 presentation · 2 private items", await page.locator("[data-projet-contenus-resume]").innerText());
  await page.locator("[data-contenu='carte'] [data-contenu-ouvrir]").click();
  await page.waitForURL(/\/geodata/);
  check("membre : la carte s'ouvre dans GeoData, sans cadrage dans l'adresse d'arrivée", !/33[.,]7|-7[.,]1/.test(decodeURIComponent(page.url())) && !page.url().includes(carte.id), page.url());
  await page.context().close();
}

// --- Onglet déjà ouvert : fermé à la lecture suivante ---------------------------------------------------------------
async function coupure(nom, i, couper, retablir) {
  const page = await ouvrirPage(membre, `/projets/${projet}/contenus/${i}/planche`, { largeur: 390 });
  await page.clock.install().catch(() => undefined);
  await page.locator("[data-consultation='pret']").waitFor({ timeout: 60_000 });
  await page.locator("[data-consultation='pret'] canvas").first().waitFor();
  await page.screenshot({ path: `${OUT}/membre-planche-390.png` });
  await couper();
  await page.clock.fastForward(25_000);
  await attendu(page.locator("[data-contenu-page='indisponible']").waitFor({ timeout: 15_000 }), "avant « … coupe l'onglet déjà ouvert à la lecture suivante »");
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
  await section.locator("[data-contenu='presentation'] [data-contenu-cacher]").click();
  await section.locator("[data-contenu='presentation'] [data-contenu-montrer]").click();
  check("propriétaire : le panneau nomme le son qui ne sera pas montré", (await section.locator("[data-contenu-sons-retires]").innerText()).includes("vent-inconnu.wav"));
  await section.locator("[data-contenu='presentation']").screenshot({ path: `${OUT}/montrer-presentation-390.png` });
  await section.locator("[data-contenu-accorder]").click();
  await section.locator("[data-contenu='presentation'] [data-contenu-cacher]").waitFor();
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
// --- Un contenu montré par un membre : le propriétaire le détache, l'auteur le lit et garde son contenu -----------------
{
  await retirerPartagesEnBase(sql, projet);
  await partagerEnBase(sql, projet, membre.id, "editeur", "Propriétaire");
  const PM = `pm${T}`;
  ok(await membre.appel("PUT", `/sandbox/planches/${PM}`, { nom: "Planche du membre", versionBase: 0, modele: modele() }), [200, 201], "Planche du membre");
  ok(await membre.appel("POST", C, { genre: "planche", cible: PM }), 204, "rattacher");
  const deM = async () => (await membre.appel("GET", C)).body.contenus.find((x) => x.cible === PM);
  const i = (await deM()).id;
  check("propriétaire : le contenu privé d'un membre reste introuvable", (await proprio.appel("DELETE", `${C}/${i}`)).status === 404 && !(await proprio.appel("GET", C)).texte.includes("Planche du membre"));
  ok(await membre.appel("PUT", `${C}/${i}/montre`, { montre: true }), 204, "montrer");
  for (const largeur of [390, 1280]) {
    const page = await ouvrirPage(proprio, `/projets/${projet}`, { largeur });
    await page.locator("[data-projet-contenus='pret'] > summary").click();
    await page.locator(`[data-contenu-id="${i}"] [data-contenu-detacher]`).waitFor();
    check(`propriétaire ${largeur} : « Détacher » sur le contenu du membre, sans « Montrer »`, (await page.locator(`[data-contenu-id="${i}"] [data-contenu-montrer], [data-contenu-id="${i}"] [data-contenu-cacher]`).count()) === 0);
    check(`propriétaire ${largeur} : le contenu porte le nom de son auteur`, (await page.locator(`[data-contenu-id="${i}"] [data-contenu-genre-de]`).innerText()) === "Planche de Membre invité");
    await page.locator("[data-projet-contenus='pret']").screenshot({ path: `${OUT}/proprietaire-contenu-membre-${largeur}.png` });
    if (largeur === 1280) {
      await page.locator(`[data-contenu-id="${i}"] [data-contenu-detacher]`).click();
      await page.locator(`[data-contenu-id="${i}"]`).waitFor({ state: "detached" });
      await page.locator("[data-projet-contenus='pret']").screenshot({ path: `${OUT}/proprietaire-contenu-detache-1280.png` });
    }
    await page.context().close();
  }
  check("détaché par le propriétaire : daté chez l'auteur, contenu intact", (await deM()).detacheLe !== null && (await deM()).montre === false && (await membre.appel("GET", `/sandbox/planches/${PM}`)).status === 200);
  for (const largeur of [390, 1280]) {
    const page = await ouvrirPage(membre, `/projets/${projet}`, { largeur });
    await page.locator("[data-projet-contenus='pret'] > summary").click();
    const ligne = page.locator(`[data-contenu-id="${i}"]`);
    check(`auteur ${largeur} : « Détaché par le propriétaire le … »`, /Détaché par le propriétaire le \d/.test(await ligne.innerText()) && (await ligne.locator("[data-contenu-montrer]").count()) === 0, await ligne.innerText());
    await page.locator("[data-projet-contenus='pret']").screenshot({ path: `${OUT}/auteur-detache-${largeur}.png` });
    if (largeur === 1280) { await ligne.locator("[data-contenu-detacher]").click(); await ligne.waitFor({ state: "detached" }); check("auteur : « Retirer de la liste »", (await deM()) === undefined); }
    await page.context().close();
  }
}
await coupure("« Détacher »", iPl, () => proprio.appel("DELETE", `${C}/${iPl}`));

// --- Accès support : des nombres, ni nom, ni objet à corriger, ni contenu ----------------------------------------------
{
  const support = await compte("support", "Support");
  await sql.query("UPDATE users SET platform_role = 'admin', totp_enabled_at = now() WHERE id = $1", [support.id]);
  await sql.query("UPDATE sessions SET mfa_verified_at = now() WHERE user_id = $1", [support.id]);
  await sql.query("INSERT INTO project_support_grants (id, project_id, admin_id, granted_by, purpose, granted_at, expires_at) VALUES ($1, $2, $3, $4, 'Recette', now(), now() + interval '1 hour')", [`sg_${T}`, projet, support.id, proprio.id]);
  const r = await support.appel("GET", C);
  check("support : des nombres seulement", r.body?.role === "support" && r.body.contenus.length === 0 && r.body.prives.presentation === 1 && !r.texte.includes(NOM) && !r.texte.includes("objets"), r.texte);
  check("support : aucun contenu lu", (await support.appel("GET", `${C}/${iPres}/presentation`)).status === 404);
}

// --- Auteur dont l'accès a pris fin, puis invité de nouveau : il ne montre rien sans un nouveau geste -----------------
{
  const PM = `pm${T}`, lie = async () => (await membre.appel("GET", C)).body.contenus.find((x) => x.cible === PM);
  ok(await membre.appel("POST", C, { genre: "planche", cible: PM }), 204, "rattacher");
  const i = (await lie()).id;
  ok(await membre.appel("PUT", `${C}/${i}/montre`, { montre: true }), 204, "montrer");
  const lue = async () => (await proprio.appel("GET", `${C}/${i}/planche`)).status;
  const avant = await lue();
  await retirerPartagesEnBase(sql, projet);
  const pendant = await lue();
  await partagerEnBase(sql, projet, membre.id, "editeur", "Propriétaire");
  check("accès de l'auteur retiré puis rendu : son contenu reste caché jusqu'à un nouveau « Montrer »", avant === 200 && pendant === 404 && (await lue()) === 404 && (await lie())?.montre === false, [avant, pendant, await lie()]);
}

// --- Contenu devenu illisible : refusé, vite, sans empêcher de lire les autres ----------------------------------------
{
  const PI = `pi${T}`;
  ok(await proprio.appel("PUT", `/sandbox/planches/${PI}`, { nom: "Planche à casser", versionBase: 0, modele: modele() }), [200, 201], "Planche");
  ok(await proprio.appel("POST", C, { genre: "planche", cible: PI }), 204, "rattacher");
  const i = (await proprio.appel("GET", C)).body.contenus.find((x) => x.cible === PI).id;
  ok(await proprio.appel("PUT", `${C}/${i}/montre`, { montre: true }), 204, "montrer");
  await sql.query(`UPDATE sandbox_planches SET modele = '{"racine":1}'::jsonb, modifie_le = now() + interval '1 second' WHERE id = $1`, [PI]);
  const debut = Date.now(), liste = await membre.appel("GET", C), duree = Date.now() - debut;
  const lu = (id) => liste.body?.contenus.find((x) => x.id === id);
  check("un contenu illisible est refusé et les autres restent lisibles", liste.status === 200 && lu(i)?.refus?.motif === "illisible" && lu(iPres)?.refus === null && duree < 5_000, [liste.status, lu(i)?.refus, lu(iPres)?.refus, duree]);
  check("il ne s'ouvre pas, l'autre s'ouvre", (await membre.appel("GET", `${C}/${i}/planche`)).status === 409 && (await membre.appel("GET", `${C}/${iPres}/presentation`)).status === 200);
}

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
