/**
 * Recette « Emprise couverte » (LIV-004) : déclarer, une seule fois, où renseigne une version de couche déjà publiée.
 * Données synthétiques, sur base jetable.
 *
 *   BASE_URL=http://localhost:3001 DATABASE_URL=… node apps/web/e2e/emprise-couverte.mjs
 */
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import pg from "pg";
import { inscrireAvecContexte } from "./lib-inscription.mjs";

const BASE = process.env.BASE_URL ?? "http://localhost:3001";
const OUT = process.env.OUT ?? "atelier-captures/emprise-couverte";
const URL_BASE = process.env.E2E_DATABASE_URL ?? process.env.DATABASE_URL ?? "postgresql://parcours:parcours@localhost:5432/parcours";
if (!["localhost", "127.0.0.1", "[::1]", "postgres"].includes(new URL(URL_BASE).hostname)) throw new Error("emprise-couverte : base jetable locale exigée");
mkdirSync(OUT, { recursive: true });
let echecs = 0;
const check = (nom, ok, detail = "") => { console.log(`${ok ? "✓" : "✗"} ${nom}${!ok && detail !== "" ? ` — ${typeof detail === "string" ? detail : JSON.stringify(detail)}` : ""}`); if (!ok) echecs++; };
const sql = new pg.Client({ connectionString: URL_BASE });
await sql.connect();
const navigateur = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
const T = Date.now(), API = "/geodata/api", erreurs = [];

async function compte(role) {
  const ctx = await navigateur.newContext();
  const r = await inscrireAvecContexte(ctx.request, BASE, { email: `emprise-${role}-${T}@example.test`, password: `${crypto.randomUUID()}-Aa1`, displayName: "Responsable" });
  if (r.status !== 201) throw new Error(`compte ${role} : ${JSON.stringify(r)}`);
  const appel = async (methode, chemin, corps) => {
    const x = await ctx.request.fetch(BASE + API + chemin, { method: methode, headers: { origin: BASE }, ...(corps === undefined ? {} : { data: corps }) });
    return { status: x.status(), body: await x.json().catch(() => null) };
  };
  return { id: r.body.id, etat: await ctx.storageState(), appel };
}
async function ouvrir(c, largeur, langue = "fr") {
  const ctx = await navigateur.newContext({ storageState: c.etat, viewport: { width: largeur, height: largeur < 500 ? 844 : 900 }, deviceScaleFactor: 2, serviceWorkers: "block" });
  await ctx.addInitScript((l) => localStorage.setItem("fadi.langue", l), langue);
  const page = await ctx.newPage();
  page.on("pageerror", (e) => erreurs.push(e.message));
  await page.goto(`${BASE}/geodata`);
  await page.locator("[data-gd-menu]").click();
  await page.locator("[data-gd-menu-cartes]").click();
  return page;
}
async function version(nom, titre = nom.startsWith("Z") ? "Réseau homonyme" : `Voirie témoin ${nom}`) {
  const id = `${nom}_${T}`;
  await sql.query("INSERT INTO geodata_sources (id, cle, titre, producteur, theme, couverture) VALUES ($1, $1, $2, 'Recette', 'recette', 'synthétique')", [`src_${id}`, titre]);
  await sql.query("INSERT INTO geodata_versions (id, source_id, libelle, empreinte, licence, attribution, droits, crs_source, synthetique) VALUES ($1, $2, 'v1', encode(sha256(convert_to($1::text, 'UTF8')), 'hex'), 'Recette', 'Recette', $3, 'EPSG:4326', true)", [`ver_${id}`, `src_${id}`, { consultation: "autorise", tuiles: "autorise" }]);
  await sql.query("INSERT INTO geodata_couches (id, version_id, titre, type_geometrie, niveau, emprise, nombre_objets) VALUES ($1, $2, 'Voirie', 'ligne', 'autre', ST_MakeEnvelope(-9, 30, -8, 31, 4326), 0)", [`cou_${id}`, `ver_${id}`]);
  await sql.query("UPDATE geodata_versions SET etat = 'publiee', publiee_le = now() WHERE id = $1", [`ver_${id}`]);
  return `ver_${id}`;
}
// Onze versions et deux sources de même nom : le champ de recherche paraît, l'identifiant les distingue.
for (let i = 0; i < 9; i++) await version(`Z${i}`);
const versions = [await version("A"), await version("B"), await version("C")];
// 210 préparations plus récentes que les versions publiées : aucune ne doit chasser une version publiée de l'écran.
await sql.query("INSERT INTO geodata_versions (id, source_id, libelle, empreinte, licence, attribution, droits, crs_source, synthetique, preparee_le) SELECT 'prep_' || i || '_' || $1::text, $2, 'p' || i, encode(sha256(convert_to('prep_' || i || $1::text, 'UTF8')), 'hex'), 'Recette', 'Recette', $3, 'EPSG:4326', true, clock_timestamp() FROM generate_series(1, 210) i",
  [String(T), `src_A_${T}`, { consultation: "autorise", tuiles: "autorise" }]);
const responsable = await compte("responsable"), autre = await compte("autre");
await sql.query("INSERT INTO geodata_roles (user_id, role) VALUES ($1, 'responsable-publication')", [responsable.id]);
const geometrie = { type: "Polygon", coordinates: [[[-9, 30], [-8, 30], [-8, 31], [-9, 31], [-9, 30]]] };
const zone = await responsable.appel("POST", "/zones", { nature: "zone", nom: "Zone couverte témoin", geometrie, provenance: "dessin" });
if (zone.status !== 201) throw new Error(`zone : ${JSON.stringify(zone)}`);
const enBase = async (id) => (await sql.query("SELECT etat, ST_AsText(emprise_couverte) AS emprise, emprise_couverte_base AS base FROM geodata_versions WHERE id = $1", [id])).rows[0];
const declarer = (c, id, corps) => c.appel("POST", `/admin/versions/${id}/emprise-couverte`, corps);

// --- Refus -----------------------------------------------------------------------------------------------------------
const bon = { empriseCouverte: { geometrie, base: "Notice du producteur" } };
check("un compte sans rôle est refusé, et ne voit pas l'entrée", (await declarer(autre, versions[0], bon)).status === 403);
for (const [nom, corps] of [["vide", {}], ["sans base", { empriseCouverte: { geometrie } }], ["un point", { empriseCouverte: { geometrie: { type: "Point", coordinates: [-8, 30] }, base: "Notice" } }], ["contour croisé", { empriseCouverte: { geometrie: { type: "Polygon", coordinates: [[[-9, 30], [-8, 31], [-8, 30], [-9, 31], [-9, 30]]] }, base: "Notice" } }]]) check(`demande refusée : ${nom}`, (await declarer(responsable, versions[0], corps)).status === 400);
check("version inconnue : introuvable", (await declarer(responsable, "inconnue", bon)).status === 404);
check("après les refus, rien n'est déclaré", (await enBase(versions[0])).base === null);
{
  const page = await ouvrir(autre, 1280);
  await page.locator('[data-gd-menu-entree="mes-cartes:ouvrir"]').waitFor();
  check("aucune entrée d'administration pour lui", (await page.locator('[data-gd-menu-entree="administration:emprise"]').count()) === 0);
  await page.context().close();
}

// --- Déclarer --------------------------------------------------------------------------------------------------------
for (const [i, largeur] of [390, 1280].entries()) {
  const id = versions[i], page = await ouvrir(responsable, largeur), ligne = page.locator(`[data-emprise-version="${id}"]`);
  await page.locator('[data-gd-menu-entree="administration:emprise"]').click();
  await ligne.waitFor();
  check(`${largeur} : sources de même nom distinguées`, /Recette · /.test(await page.locator(`[data-emprise-version="ver_Z0_${T}"] [data-emprise-distinction]`).innerText()));
  await page.locator("[data-emprise-recherche]").fill("reseau");
  await ligne.waitFor({ state: "detached" });
  check(`${largeur} : la recherche ignore les accents et réduit la liste`, (await page.locator("[data-emprise-version]").count()) >= 9);
  await page.locator("[data-emprise-recherche]").fill(id.slice(4));
  await ligne.waitFor();
  check(`${largeur} : une version cherchée reste seule`, (await page.locator("[data-emprise-version]").count()) === 1);
  await page.screenshot({ path: `${OUT}/1-liste-${largeur}.png` });
  await ligne.locator("summary").click();
  const bouton = ligne.locator("[data-emprise-declarer]");
  check(`${largeur} : rien à envoyer sans contour ni base`, await bouton.isDisabled());
  await ligne.locator("[data-emprise-zone]").selectOption(zone.body.id);
  check(`${largeur} : le contour choisi est tracé, avec ses bornes`, /Ouest -9°, est -8°, sud 30°, nord 31°/.test(await ligne.locator("[data-emprise-apercu]").innerText()) && (await ligne.locator("[data-emprise-apercu] path").first().boundingBox()).height > 100);
  await ligne.locator("[data-emprise-base]").fill("Notice du producteur, page 4");
  await bouton.click();
  await ligne.locator("[data-emprise-confirmation]").waitFor();
  check(`${largeur} : le caractère définitif est dit avant d'écrire`, (await enBase(id)).base === null && (await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)));
  await ligne.scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${OUT}/2-declarer-${largeur}.png` });
  await bouton.click();
  await page.locator(`[data-emprise-declaree="${id}"]`).waitFor();
  await page.waitForFunction(() => { const r = document.querySelector("[data-emprise-avis]")?.getBoundingClientRect(); return !!r && r.top >= 0 && r.bottom <= innerHeight; });
  const lue = await enBase(id);
  check(`${largeur} : déclarée, avec sa base, la version reste publiée`, lue.etat === "publiee" && lue.emprise === "MULTIPOLYGON(((-9 30,-8 30,-8 31,-9 31,-9 30)))" && lue.base === "Notice du producteur, page 4" && (await ligne.count()) === 0, lue);
  check(`${largeur} : la déclaration montre sa date et sa surface`, /Déclarée le .+ · 10.600 km²/.test(await page.locator(`[data-emprise-declaree="${id}"]`).innerText()), await page.locator(`[data-emprise-declaree="${id}"]`).innerText());
  await page.locator(`[data-emprise-declaree="${id}"]`).scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${OUT}/3-declaree-${largeur}.png` });
  await page.context().close();
}

{
  const lues = await responsable.appel("GET", "/admin/versions?etat=publiee");
  check("210 préparations plus récentes : la liste garde chaque version publiée, celles à déclarer d'abord", lues.status === 200 && versions.every((v) => lues.body.versions.some((x) => x.id === v)) && lues.body.versions.every((x) => x.etat === "publiee") && lues.body.total === lues.body.versions.length && lues.body.versions.findIndex((x) => x.empriseCouverte) >= lues.body.versions.filter((x) => !x.empriseCouverte).length, lues.body?.total);
  check("la liste générale dit combien de versions elle ne montre pas", await responsable.appel("GET", "/admin/versions").then((r) => r.body.versions.length === 200 && r.body.total > 200));
  check("état inconnu : refusé", (await responsable.appel("GET", "/admin/versions?etat=autre")).status === 400);
  // Réponse tronquée : l'écran le dit au lieu de laisser croire à une liste complète.
  const page = await ouvrir(responsable, 390);
  await page.route("**/geodata/api/admin/versions?etat=publiee", async (r) => { const x = await r.fetch(); await r.fulfill({ response: x, json: { ...(await x.json()), total: 1234 } }); });
  await page.locator('[data-gd-menu-entree="administration:emprise"]').click();
  await page.locator("[data-emprise-incomplete]").waitFor();
  check("liste limitée : l'écran l'annonce", /sur 1\s234/.test(await page.locator("[data-emprise-incomplete]").innerText()));
  await page.screenshot({ path: `${OUT}/4-incomplete-390.png` });
  await page.context().close();
}

// --- Une seule fois --------------------------------------------------------------------------------------------------
const encore = await declarer(responsable, versions[0], { empriseCouverte: { geometrie, base: "Autre base" } });
check("seconde déclaration refusée, la première intacte", encore.status === 409 && encore.body.error === "emprise_deja_declaree" && (await enBase(versions[0])).base === "Notice du producteur, page 4", encore);
const deux = await Promise.all([declarer(responsable, versions[2], bon), declarer(responsable, versions[2], { empriseCouverte: { geometrie, base: "Autre base" } })]);
check("deux déclarations en même temps : une seule passe", JSON.stringify(deux.map((r) => r.status).sort()) === "[200,409]", deux);
const refusBase = async (texte) => sql.query(texte, [versions[0]]).then(() => false, () => true);
check("en base : ni effacée, ni changée, ni autre colonne", (await refusBase("UPDATE geodata_versions SET emprise_couverte = NULL, emprise_couverte_base = NULL WHERE id = $1")) && (await refusBase("UPDATE geodata_versions SET emprise_couverte_base = 'autre' WHERE id = $1")) && (await refusBase("UPDATE geodata_versions SET libelle = 'autre' WHERE id = $1")));
const trace = (await sql.query("SELECT acteur_id, details FROM geodata_journal WHERE action = 'version.emprise_declaree' AND ressource = $1", [versions[0]])).rows;
check("tracée au journal, sans coordonnée", trace.length === 1 && trace[0].acteur_id === responsable.id && JSON.stringify(trace[0].details) === '{"empriseCouverte":"Notice du producteur, page 4"}', trace);
await responsable.appel("POST", `/admin/versions/${versions[1]}/retirer`, { motif: "Fin de recette" });
check("version retirée : refusée", (await declarer(responsable, versions[1], bon)).status === 409);
{
  await version("D");
  const page = await ouvrir(responsable, 1280, "en");
  await page.locator('[data-gd-menu-entree="administration:emprise"]').click();
  await page.locator(`[data-emprise-version="ver_D_${T}"] summary`).click();
  await page.locator(`[data-emprise-version="ver_D_${T}"] [data-emprise-zone]`).selectOption(zone.body.id);
  await page.locator(`[data-emprise-version="ver_D_${T}"] [data-emprise-apercu]`).waitFor();
  const texte = await page.locator("[data-gd-emprise-couverte]").evaluate((e) => { const c = e.cloneNode(true); c.querySelectorAll('[translate="no"]').forEach((x) => x.remove()); return c.textContent; });
  check("anglais : aucun texte resté en français", !/[éèàê]|Choisir|couche/i.test(texte), texte.slice(0, 600));
  await page.context().close();
}
for (const nom of ["A", "B", "C", "D", ...Array.from({ length: 9 }, (_, i) => `Z${i}`)]) await responsable.appel("POST", `/admin/versions/ver_${nom}_${T}/retirer`, { motif: "Fin de recette" });
await sql.query("DELETE FROM geodata_versions WHERE id LIKE 'prep\\_%' AND id LIKE '%' || $1::text", [String(T)]);
check("aucune erreur de page", erreurs.length === 0, erreurs);
await navigateur.close();
await sql.end();
console.log(echecs ? `${echecs} échec(s)` : "Recette verte");
process.exit(echecs ? 1 : 0);
