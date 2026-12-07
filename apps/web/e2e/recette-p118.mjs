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
 * Variables : `P118_NOM` (nom du site, « Site de recette » par défaut), `P118_RAYONS` (rayons déclarés en mètres ; vides
 * = « non défini », aucune distance par défaut), `P118_GARDER=1` (garder le site après la recette ; retiré sinon).
 */
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, isAbsolute, join, relative, resolve } from "node:path";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";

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
  // Carré synthétique au large du golfe de Guinée (0,01° de côté) : aucune parcelle réelle, aucune donnée inventée sur un lieu.
  writeFileSync(fichierSite, `<?xml version="1.0" encoding="UTF-8"?><kml xmlns="http://www.opengis.net/kml/2.2"><Document><Placemark><name>Site synthétique de recette</name><Polygon><outerBoundaryIs><LinearRing><coordinates>0.10,0.10,0 0.11,0.10,0 0.11,0.11,0 0.10,0.11,0 0.10,0.10,0</coordinates></LinearRing></outerBoundaryIs></Polygon></Placemark></Document></kml>`);
}
if (prive && dansDepot(OUT)) { console.error("OUT doit être hors du dépôt : le rapport et les captures d'un site privé ne sont jamais versionnés."); process.exit(2); }
const rayons = Object.fromEntries((process.env.P118_RAYONS ?? "").split(",").map((x) => x.split("=").map((y) => y.trim())).filter(([k, v]) => k && v));

const navigateur = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
const page = await (await navigateur.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
const erreurs = [];
page.on("pageerror", (e) => erreurs.push(e.message));
page.on("dialog", (d) => void d.accept());
const origine = new URL(BASE).origin;
const envois = [];
const externes = new Set();
let garde = false;
page.on("request", (r) => {
  const u = new URL(r.url());
  if (u.origin !== origine && /^https?:$/.test(u.protocol)) { if (garde) externes.add(u.host); return; }
  if (u.pathname.startsWith("/geodata/api/sites") && r.method() !== "GET") envois.push(r.postData() ?? "");
});

await inscrireDansLaPage(page, `su7-${Date.now()}@example.test`, "recette-su7-pass-123", BASE);
await page.waitForURL(/\/(projets|accueil)/);
await page.goto(`${BASE}/geodata`);
await page.locator("[data-geodata-page]").waitFor();
await page.waitForFunction(() => document.querySelector("[data-gd-moteur]")?.getAttribute("data-gd-etat-moteur") !== "chargement", null, { timeout: 30_000 }).catch(() => undefined);
// « pret » : carte WebGL disponible ; sinon les contrôles qui en dépendent sont dits sans objet.
const carte = (await page.locator("[data-gd-moteur]").getAttribute("data-gd-etat-moteur").catch(() => null)) === "pret" ? "pret" : "erreur";

// 1. Site de projet : fichier lu dans ce navigateur, polygones choisis, périmètres déclarés.
await page.evaluate(() => document.activeElement?.blur());
await page.keyboard.press("Alt+b");
await page.locator("[data-gd-site-prive]").waitFor();
await page.locator("[data-gd-site-fichier]").setInputFiles(fichierSite);
const lecture = page.locator("[data-gd-site-lecture]");
await lecture.waitFor({ timeout: 15_000 }).catch(() => undefined);
const polygones = Number((await lecture.getAttribute("data-gd-site-lecture").catch(() => "0")) ?? "0");
check("site : fichier lu dans le navigateur, polygones listés", polygones > 0, `${polygones} polygone(s)`);
for (let i = 0; i < polygones; i++) { const c = page.locator(`[data-gd-site-polygone='${i}']`); if (!(await c.isChecked())) await c.check(); }
await page.locator("[data-gd-site-nom]").fill(process.env.P118_NOM ?? "Site de recette");
for (const [e, v] of Object.entries(rayons)) await page.locator(`[data-gd-site-rayon='${e}']`).fill(v);
check("site : géométrie retenue (WGS 84)", ((await page.locator("[data-gd-site-geometrie]").getAttribute("data-gd-site-geometrie")) ?? "") !== "");
await page.locator("[data-gd-site-enregistrer]").click();
const ligneSite = page.locator("[data-gd-site]").first();
await ligneSite.waitFor({ timeout: 10_000 }).catch(() => undefined);
const idSite = await ligneSite.getAttribute("data-gd-site").catch(() => null);
check("site : enregistré dans l'espace privé", !!idSite && (await page.locator("[data-gd-site-erreur]").count()) === 0, (await page.locator("[data-gd-site-erreur]").textContent().catch(() => "")) ?? "");

// Le fichier ne quitte jamais le navigateur : aucun envoi ne porte du KML ni une archive KMZ.
check("confidentialité : seul le contour retenu est envoyé, jamais le fichier (ni KML, ni KMZ)",
  envois.length > 0 && envois.every((b) => !/<kml|<Placemark/i.test(b) && !b.startsWith("PK") && !b.includes(basename(fichierSite))), `${envois.length} envoi(s)`);

// 2. Garde de confidentialité : activation, puce visible, aucune requête vers un hôte externe hors fond de carte.
if (idSite) {
  await page.locator(`[data-gd-site-activer='${idSite}']`).click();
  await page.locator("[data-gd-site-garde='actif']").waitFor({ timeout: 10_000 }).catch(() => undefined);
  if (await page.locator("[data-gd-site-fond-neutre]").count()) await page.locator("[data-gd-site-fond-neutre]").click();
  garde = true;
}
check("garde : site actif, avertissement et puce « site privé » affichés", (await page.locator("[data-gd-site-garde='actif']").count()) === 1 && (await page.locator("[data-gd-puce-site-prive]").count()) === 1);
const perimetresCarte = await page.locator("[data-gd-moteur]").getAttribute("data-gd-site-prive-carte").catch(() => null);
check("carte : contour et périmètres définis posés (ou carte indisponible, dit)", carte === "erreur" || Number(perimetresCarte ?? "0") === 1 + Object.keys(rayons).length, `moteur ${carte}, calque ${perimetresCarte}`);

// 3. Onglet Source : registre et matrice de disponibilité lus par l'API (aucune copie dans l'interface).
await page.locator("[data-gd-onglet-page='source']").click();
await page.locator("[data-gd-source-panel]").waitFor({ timeout: 15_000 }).catch(() => undefined);
// Le panneau s'affiche avant la réponse du registre : attendre le compte ou l'état vide avant de compter.
await page.locator("[data-gd-source-compte], [data-gd-source-vide]").first().waitFor({ timeout: 15_000 }).catch(() => undefined);
const sources = await page.locator("[data-gd-source-id]").count();
const registreVide = await page.locator("[data-gd-source-vide]").count();
check("Source : registre servi par la base (ou absence dite)", sources > 0 || registreVide > 0, `${sources} source(s)`);
await page.locator("[data-gd-source-mode='disponibilite']").click().catch(() => undefined);
await page.locator("[data-gd-dispo], [data-gd-dispo-sans-territoire], [data-gd-dispo-vide]").first().waitFor({ timeout: 15_000 }).catch(() => undefined);
const dispo = await page.locator("[data-gd-dispo], [data-gd-dispo-sans-territoire], [data-gd-dispo-vide]").count();
check("Source : matrice de disponibilité calculée, ou motif dit (territoire, registre)", dispo > 0);
await page.screenshot({ path: join(OUT, "su7-source.png") });
await page.locator("[data-gd-onglet-page='cartes']").click();
await page.locator("[data-gd-moteur]").waitFor();

// 4. Champs et récits : niveaux affichés ; sans champ chargé, l'absence est dite.
await page.evaluate(() => document.activeElement?.blur());
await page.keyboard.press("Alt+f");
await page.locator("[data-gd-champs]").waitFor({ timeout: 10_000 }).catch(() => undefined);
const champs = await page.locator("[data-gd-champ]").count();
const niveauxAffiches = await page.locator("[data-gd-champ] [data-gd-niveau]").count();
check("champs : chaque couche porte son niveau E0–E3, ou « Aucun champ chargé en base »", champs > 0 ? niveauxAffiches === champs : (await page.locator("[data-gd-champs-vide]").count()) === 1, `${champs} champ(s)`);
await page.keyboard.press("Alt+f");

// 5. Colorgram : le panneau s'ouvre sur la carte (WebGL présent).
if (carte !== "erreur") {
  await page.keyboard.press("Alt+w");
  await page.locator("#gd-colorgram").waitFor({ timeout: 10_000 }).catch(() => undefined);
  check("Colorgram : panneau ouvert sur la carte du site", (await page.locator("#gd-colorgram").count()) === 1);
  await page.keyboard.press("Escape");
}
await page.screenshot({ path: join(OUT, "su7-carte.png") });

// Garde : bilan des hôtes externes appelés par le navigateur pendant que le site était actif (fond neutre choisi).
check("garde : aucun hôte externe appelé par le navigateur pendant la recette (fond neutre)", externes.size === 0, [...externes].join(", "));

// 6. Fin : site désactivé puis retiré, sauf P118_GARDER=1.
if (idSite && process.env.P118_GARDER !== "1") {
  await page.keyboard.press("Alt+b");
  await page.locator("[data-gd-site-prive]").waitFor();
  await page.locator(`[data-gd-site-activer='${idSite}']`).click();
  await page.locator(`[data-gd-site-retirer='${idSite}']`).click();
  await page.waitForTimeout(800);
  check("fin : site retiré de l'espace privé", (await page.locator(`[data-gd-site='${idSite}']`).count()) === 0);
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
