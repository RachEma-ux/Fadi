/**
 * Recette transversale SU-7 (programme Source universelle, #687, P7) : la chaîne GeoData de bout en bout sur un site
 * de projet privé — import KML / KMZ lu dans le navigateur, périmètres déclarés, garde de confidentialité, onglet Source
 * (registre et disponibilité), volet « Champs et récits », Colorgram — puis rapport.
 *
 * Données privées jamais versionnées : le fichier du site P.118 est donné par `P118_KMZ` (chemin absolu HORS du dépôt,
 * refusé sinon) ; il n'est jamais copié, ni envoyé au serveur (le navigateur n'envoie que la géométrie retenue, contrôlé
 * ici), et le rapport ne contient ni coordonnée ni nom de fichier. Sans `P118_KMZ`, la recette tourne sur un KML
 * synthétique créé à la volée dans un dossier temporaire (CI) et le rapport le dit : ce n'est pas la recette P.118.
 *
 *   BASE_URL=http://localhost:3001 P118_KMZ=/chemin/hors-depot/P118.kmz P118_RAYONS="local=300,urbain=1500" \
 *     OUT=/tmp/recette-p118 node apps/web/e2e/recette-p118.mjs
 *
 * Variables : `P118_CONTOUR` (numéro, à partir de 1, du contour qui forme le site quand le fichier en compte plusieurs :
 * obligatoire dans ce cas, aucun choix implicite), `P118_NOM` (nom du site, « Site de recette » par défaut), `P118_RAYONS` (rayons déclarés en mètres ; vides
 * = « non défini », aucune distance par défaut), `P118_GARDER=1` (garder le site après la recette ; retiré sinon).
 */
import { ouvrirVueSource } from "./lib-geodata-source-vues.mjs";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, isAbsolute, join, relative, resolve } from "node:path";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { attendu } from "./lib-attente.mjs";
import { interceptionStable } from "./lib-interception-stable.mjs";

const BASE = process.env.BASE_URL ?? "http://localhost:3001";
const DEPOT = resolve(new URL("../../..", import.meta.url).pathname);
const OUT = resolve(process.env.OUT ?? join(tmpdir(), "recette-p118"));
mkdirSync(OUT, { recursive: true });
const dansDepot = (p) => { const r = relative(DEPOT, resolve(p)); return !r.startsWith("..") && !isAbsolute(r); };

const lignes = [];
let echecs = 0;
const check = (nom, ok, detail = "") => { const l = `${ok ? "✓" : "✗"} ${nom}${detail ? ` — ${detail}` : ""}`; console.log(l); lignes.push(l); if (!ok) echecs++; };

// Fichier du site : privé (hors dépôt) ou synthétique (temporaire), jamais dans le dépôt.
let fichierSite = process.env.P118_KMZ ?? "";
const prive = fichierSite !== "";
if (prive && (!isAbsolute(fichierSite) || dansDepot(fichierSite))) {
  console.error("P118_KMZ doit être un chemin absolu hors du dépôt : les données privées ne sont jamais versionnées.");
  process.exit(2);
}
if (!prive) {
  const dossier = mkdtempSync(join(tmpdir(), "recette-su7-"));
  fichierSite = join(dossier, "site-synthetique.kml");
  // Trois carrés synthétiques au large du golfe de Guinée (0,01° de côté) : aucune parcelle réelle, aucune donnée
  // inventée sur un lieu. Seul le 2e forme le site (témoin de la revue de Dot sur #746) : les deux autres ne doivent
  // jamais être envoyés.
  const carre = (nom, x, y) => `<Placemark><name>${nom}</name><Polygon><outerBoundaryIs><LinearRing><coordinates>${x},${y},0 ${x + 0.01},${y},0 ${x + 0.01},${y + 0.01},0 ${x},${y + 0.01},0 ${x},${y},0</coordinates></LinearRing></outerBoundaryIs></Polygon></Placemark>`;
  writeFileSync(fichierSite, `<?xml version="1.0" encoding="UTF-8"?><kml xmlns="http://www.opengis.net/kml/2.2"><Document>${carre("Annexe nord", 0.10, 0.13)}${carre("Site synthétique de recette", 0.10, 0.10)}${carre("Annexe est", 0.13, 0.10)}</Document></kml>`);
}
// Contour retenu : choisi explicitement (numéro à partir de 1) ; le KML synthétique retient le 2e de ses 3 contours.
const contourChoisi = prive ? Number(process.env.P118_CONTOUR ?? "0") - 1 : 1;
const ATTENDU_SYNTHETIQUE = [[0.10, 0.10], [0.11, 0.10], [0.11, 0.11], [0.10, 0.11], [0.10, 0.10]];
if (prive && dansDepot(OUT)) { console.error("OUT doit être hors du dépôt : le rapport et les captures d'un site privé ne sont jamais versionnés."); process.exit(2); }
const rayons = Object.fromEntries((process.env.P118_RAYONS ?? "").split(",").map((x) => x.split("=").map((y) => y.trim())).filter(([k, v]) => k && v));

const navigateur = interceptionStable(await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined }));
const page = await (await navigateur.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
const erreurs = [];
page.on("pageerror", (e) => erreurs.push(e.message));
page.on("dialog", (d) => void d.accept());
const origine = new URL(BASE).origin;
const envois = [];
// Relevé des requêtes externes dès la création de la page, avant tout choix de site, d'activation ou de fond : chaque
// requête vers un autre hôte est gardée avec sa phase, sa destination et son corps (bornés plus bas).
const externes = [];
let phase = "avant";
page.on("request", (r) => {
  const u = new URL(r.url());
  if (u.origin !== origine && /^https?:$/.test(u.protocol)) { externes.push({ phase, hote: u.host, url: r.url(), corps: r.postData() ?? "" }); return; }
  if (u.pathname.startsWith("/geodata/api/sites") && r.method() !== "GET") envois.push({ chemin: u.pathname, methode: r.method(), corps: r.postData() ?? "" });
});

await inscrireDansLaPage(page, `su7-${Date.now()}@example.test`, "recette-su7-pass-123", BASE);
await page.waitForURL(/\/(projets|accueil)/);
await page.goto(`${BASE}/geodata`);
await page.locator("[data-geodata-page]").waitFor();
await attendu(page.waitForFunction(() => document.querySelector("[data-gd-moteur]")?.getAttribute("data-gd-etat-moteur") !== "chargement", null, { timeout: 30_000 }), "moteur de carte sorti de « chargement »");
// « pret » : carte WebGL disponible ; sinon les contrôles qui en dépendent sont dits sans objet.
const carte = (await page.locator("[data-gd-moteur]").getAttribute("data-gd-etat-moteur").catch(() => null)) === "pret" ? "pret" : "erreur";

// 1. Site de projet : fichier lu dans ce navigateur, polygones choisis, périmètres déclarés.
await page.evaluate(() => document.activeElement?.blur());
await page.keyboard.press("Alt+b");
await page.locator("[data-gd-site-prive]").waitFor();
await page.locator("[data-gd-site-fichier]").setInputFiles(fichierSite);
const lecture = page.locator("[data-gd-site-lecture]");
await attendu(lecture.waitFor({ timeout: 15_000 }), "fichier du site lu");
const polygones = Number((await lecture.getAttribute("data-gd-site-lecture").catch(() => "0")) ?? "0");
check("site : fichier lu dans le navigateur, polygones listés", polygones > 0, `${polygones} polygone(s)`);
// Choix explicite : seul le contour retenu est coché, jamais « tous les contours » (un KMZ à plusieurs parties
// enregistrerait sinon un MultiPolygon au lieu du périmètre choisi).
if (polygones > 1 && !(contourChoisi >= 0 && contourChoisi < polygones)) {
  console.error(`Le fichier compte ${polygones} contours : P118_CONTOUR (1 à ${polygones}) doit désigner celui qui forme le site.`);
  await navigateur.close();
  process.exit(2);
}
const retenu = polygones === 1 ? 0 : contourChoisi;
check("site : le KML synthétique compte plusieurs contours (choix éprouvé)", prive || polygones === 3, `${polygones}`);
for (let i = 0; i < polygones; i++) {
  const c = page.locator(`[data-gd-site-polygone='${i}']`);
  if (i === retenu) { if (!(await c.isChecked())) await c.check(); } else if (await c.isChecked()) await c.uncheck();
}
const coches = [];
for (let i = 0; i < polygones; i++) if (await page.locator(`[data-gd-site-polygone='${i}']`).isChecked()) coches.push(i);
check("site : seul le contour choisi est coché", coches.length === 1 && coches[0] === retenu, `coché(s) : ${coches.map((i) => i + 1).join(", ")}`);
await page.locator("[data-gd-site-nom]").fill(process.env.P118_NOM ?? "Site de recette");
for (const [e, v] of Object.entries(rayons)) await page.locator(`[data-gd-site-rayon='${e}']`).fill(v);
check("site : géométrie retenue, un seul polygone (WGS 84)", (await page.locator("[data-gd-site-geometrie]").getAttribute("data-gd-site-geometrie")) === "Polygon");
await page.locator("[data-gd-site-enregistrer]").click();
const ligneSite = page.locator("[data-gd-site]").first();
await attendu(ligneSite.waitFor({ timeout: 10_000 }), "site enregistré dans la liste");
const idSite = await ligneSite.getAttribute("data-gd-site").catch(() => null);
check("site : enregistré dans l'espace privé", !!idSite && (await page.locator("[data-gd-site-erreur]").count()) === 0, (await page.locator("[data-gd-site-erreur]").textContent().catch(() => "")) ?? "");

// Le fichier ne quitte jamais le navigateur : un seul envoi, vers l'API des sites, qui porte exactement le contour retenu.
const geometrieEnvoyee = (() => { try { return JSON.parse(envois[0]?.corps ?? "").geometrie ?? null; } catch { return null; } })();
const memeAnneau = (a, b) => Array.isArray(a) && a.length === b.length && a.every((p, i) => Math.abs(p[0] - b[i][0]) < 1e-9 && Math.abs(p[1] - b[i][1]) < 1e-9);
check("confidentialité : un seul envoi, vers l'API des sites de ce serveur",
  envois.length === 1 && envois[0].chemin === "/geodata/api/sites" && envois[0].methode === "POST", envois.map((e) => `${e.methode} ${e.chemin}`).join(", "));
check("confidentialité : le corps ne porte jamais le fichier (ni KML, ni KMZ, ni son nom)",
  envois.length > 0 && envois.every((b) => !/<kml|<Placemark/i.test(b.corps) && !b.corps.startsWith("PK") && !b.corps.includes(basename(fichierSite))));
check("confidentialité : la géométrie envoyée est le seul contour retenu (Polygon, pas MultiPolygon)",
  // Un contour privé peut porter des trous (anneaux intérieurs conservés dans le même Polygon) : le nombre d'anneaux
  // n'est contrôlé que sur le KML synthétique, sans trou.
  geometrieEnvoyee?.type === "Polygon" && (geometrieEnvoyee.coordinates?.length ?? 0) >= 1 &&
    (prive || (geometrieEnvoyee.coordinates.length === 1 && memeAnneau(geometrieEnvoyee.coordinates[0], ATTENDU_SYNTHETIQUE))),
  geometrieEnvoyee ? `${geometrieEnvoyee.type}, ${geometrieEnvoyee.coordinates?.length ?? 0} anneau(x)` : "aucune");

// 2. Garde de confidentialité : fond neutre choisi AVANT l'activation, puis activation, puce visible ; aucune requête
// externe ensuite (le relevé court depuis la création de la page).
if (await page.locator("[data-gd-site-fond-neutre]").count()) await page.locator("[data-gd-site-fond-neutre]").click();
await attendu(page.waitForFunction(() => document.querySelector("[data-gd-mini-fond]")?.getAttribute("data-gd-fond-actif") === "neutre", null, { timeout: 10_000 }), "fond neutre actif");
check("garde : fond neutre choisi avant l'activation", (await page.locator("[data-gd-mini-fond]").getAttribute("data-gd-fond-actif").catch(() => null)) === "neutre" && (await page.locator("[data-gd-site-fond-neutre]").count()) === 0);
if (idSite) {
  phase = "actif";
  await page.locator(`[data-gd-site-activer='${idSite}']`).click();
  await attendu(page.locator("[data-gd-site-garde='actif']").waitFor({ timeout: 10_000 }), "garde du site privé active");
}
check("garde : site actif, avertissement et puce « site privé » affichés", (await page.locator("[data-gd-site-garde='actif']").count()) === 1 && (await page.locator("[data-gd-puce-site-prive]").count()) === 1);
const perimetresCarte = await page.locator("[data-gd-moteur]").getAttribute("data-gd-site-prive-carte").catch(() => null);
check("carte : contour et périmètres définis posés (ou carte indisponible, dit)", carte === "erreur" || Number(perimetresCarte ?? "0") === 1 + Object.keys(rayons).length, `moteur ${carte}, calque ${perimetresCarte}`);

// 3. Onglet Source : registre et matrice de disponibilité lus par l'API (aucune copie dans l'interface).
await page.locator("[data-gd-onglet-page='source']").click();
await attendu(page.locator("[data-gd-source-panel]").waitFor({ timeout: 15_000 }), "panneau Source");
check("Source : le site privé conserve sa carte sans commande de rotation", (await page.locator(".gd-rotation-source").count()) === 0);
await ouvrirVueSource(page, "registre");
// Le panneau s'affiche avant la réponse du registre : attendre le compte ou l'état vide avant de compter.
await attendu(page.locator("[data-gd-source-compte], [data-gd-source-vide]").first().waitFor({ timeout: 15_000 }), "compte du registre, ou registre vide");
const sources = await page.locator("[data-gd-source-id]").count();
const registreVide = await page.locator("[data-gd-source-vide]").count();
check("Source : registre servi par la base (ou absence dite)", sources > 0 || registreVide > 0, `${sources} source(s)`);
await ouvrirVueSource(page, "disponibilite").catch(() => undefined);
await attendu(page.locator("[data-gd-dispo], [data-gd-dispo-sans-territoire], [data-gd-dispo-vide]").first().waitFor({ timeout: 15_000 }), "matrice de disponibilité, ou son motif");
const dispo = await page.locator("[data-gd-dispo], [data-gd-dispo-sans-territoire], [data-gd-dispo-vide]").count();
check("Source : matrice de disponibilité calculée, ou motif dit (territoire, registre)", dispo > 0);
await page.screenshot({ path: join(OUT, "su7-source.png") });
await page.locator("[data-gd-onglet-page='cartes']").click();
await page.locator("[data-gd-moteur]").waitFor();

// 4. Champs et récits : niveaux affichés ; sans champ chargé, l'absence est dite.
await page.evaluate(() => document.activeElement?.blur());
await page.keyboard.press("Alt+f");
await attendu(page.locator("[data-gd-champs]").waitFor({ timeout: 10_000 }), "panneau des champs");
const champs = await page.locator("[data-gd-champ]").count();
const niveauxAffiches = await page.locator("[data-gd-champ] [data-gd-niveau]").count();
check("champs : chaque couche porte son niveau E0–E3, ou « Aucun champ chargé en base »", champs > 0 ? niveauxAffiches === champs : (await page.locator("[data-gd-champs-vide]").count()) === 1, `${champs} champ(s)`);
await page.keyboard.press("Alt+f");

// 5. Colorgram : le panneau s'ouvre sur la carte (WebGL présent).
if (carte !== "erreur") {
  await page.keyboard.press("Alt+w");
  await attendu(page.locator("#gd-colorgram").waitFor({ timeout: 10_000 }), "panneau Colorgram");
  check("Colorgram : panneau ouvert sur la carte du site", (await page.locator("#gd-colorgram").count()) === 1);
  await page.keyboard.press("Escape");
}
await page.screenshot({ path: join(OUT, "su7-carte.png") });

// Garde : bilan des requêtes externes relevées depuis la création de la page.
const actifs = externes.filter((e) => e.phase === "actif");
check("garde : aucun hôte externe appelé pendant que le site est actif (fond neutre)", actifs.length === 0, [...new Set(actifs.map((e) => e.hote))].join(", "));
const lat = String(ATTENDU_SYNTHETIQUE[0][1]);
const fuite = externes.filter((e) => /<kml|<Placemark/i.test(e.corps) || e.corps.includes("geometrie") || e.url.includes(basename(fichierSite)) || (!prive && e.corps.includes(`${lat},`)));
check("garde : aucune requête externe, avant comme après l'activation, ne porte le site ou le fichier", fuite.length === 0, `${externes.length} requête(s) externe(s) relevée(s), ${fuite.length} suspecte(s)`);

// 6. Fin : site désactivé puis retiré, sauf P118_GARDER=1.
if (idSite && process.env.P118_GARDER !== "1") {
  await page.keyboard.press("Alt+b");
  await page.locator("[data-gd-site-prive]").waitFor();
  // Liste d'ouverture affichée avant de retenir quoi que ce soit : c'est la relecture suivante qui compte.
  await page.locator(`[data-gd-site-activer='${idSite}']`).waitFor();
  // La liste relue après la désactivation est retenue jusqu'à celle qui suit le retrait : la réponse ancienne arrive en
  // dernier, et ne doit pas faire réapparaître le site.
  const estListe = (r) => r.request().method() === "GET" && new URL(r.url()).pathname === "/geodata/api/sites";
  let liberer, ancienneLue;
  const relue = new Promise((ok) => { liberer = ok; });
  const lue = new Promise((ok) => { ancienneLue = ok; });
  let listes = 0;
  const retenir = async (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    const premiere = ++listes === 1;
    const reponse = await route.fetch();
    if (premiere) { ancienneLue(await reponse.json()); await relue; }
    await route.fulfill({ response: reponse });
  };
  const surListes = (url) => url.pathname === "/geodata/api/sites";
  await page.route(surListes, retenir);
  await page.locator(`[data-gd-site-activer='${idSite}']`).click();
  // Lue au serveur avant le retrait, l'ancienne liste porte encore le site.
  check("fin : la liste retenue porte encore le site", (await lue).sites.some((s) => s.id === idSite));
  const suppression = page.waitForResponse((r) => r.request().method() === "DELETE" && r.url().endsWith(`/geodata/api/sites/${idSite}`));
  const nouvelle = page.waitForResponse(estListe);
  await page.locator(`[data-gd-site-retirer='${idSite}']`).click();
  const statut = (await suppression).status();
  await nouvelle;
  const disparu = await page.locator(`[data-gd-site='${idSite}']`).waitFor({ state: "detached", timeout: 10_000 }).then(() => true, () => false);
  const ancienne = page.waitForResponse(estListe);
  liberer();
  await (await ancienne).finished();
  await page.unroute(surListes, retenir);
  // Deux images : le temps que l'écran redessine ce que la réponse ancienne aurait changé.
  await page.evaluate(() => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok))));
  const retiree = disparu && (await page.locator(`[data-gd-site='${idSite}']`).count()) === 0;
  check("fin : site retiré de l'espace privé", retiree && statut === 204, `réponse ${statut}`);
  const reste = await page.evaluate(async () => (await (await fetch("/geodata/api/sites", { credentials: "include" })).json()).sites.map((s) => s.id));
  check("fin : le serveur ne garde plus le site", !reste.includes(idSite));
}
check("aucune erreur JavaScript", erreurs.length === 0, erreurs.slice(0, 3).join(" | "));
await navigateur.close();

// Rapport : aucune coordonnée, aucun nom de fichier ; la nature du jeu (privé / synthétique) est dite.
const rapport = [
  "# Recette SU-7 — chaîne GeoData sur un site de projet",
  "",
  `Jeu : ${prive ? "site privé P.118 (fichier hors dépôt, non transmis)" : "KML synthétique (ce n'est pas la recette P.118)"}`,
  `Date : ${new Date().toLocaleString("fr-CH", { timeZone: "Europe/Zurich" })} (heure suisse)`,
  `Périmètres déclarés : ${Object.keys(rayons).length ? Object.keys(rayons).join(", ") : "aucun (non définis)"}`,
  "",
  ...lignes,
  "",
  echecs ? `${echecs} échec(s)` : "Tout est conforme.",
].join("\n");
writeFileSync(join(OUT, "rapport-recette-su7.md"), `${rapport}\n`);
console.log(echecs ? `\n${echecs} échec(s)` : "\nRecette SU-7 : tout est conforme.");
process.exit(echecs ? 1 : 0);
