/**
 * Recette « Partager une carte » (GEO-604) : une carte GeoData partagée en lecture avec un membre choisi d'un projet, la
 * liste des accès, et le retrait, dont toute nouvelle lecture est refusée. Quatre comptes, données synthétiques.
 *
 *   BASE_URL=http://localhost:3001 DATABASE_URL=… node apps/web/e2e/partager-carte.mjs
 */
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import pg from "pg";
import { inscrireAvecContexte } from "./lib-inscription.mjs";
import { partagerEnBase, retirerPartagesEnBase } from "./lib-partage-sql.mjs";

const BASE = process.env.BASE_URL ?? "http://localhost:3001";
const OUT = process.env.OUT ?? "atelier-captures/partager-carte";
const URL_BASE = process.env.E2E_DATABASE_URL ?? process.env.DATABASE_URL ?? "postgresql://parcours:parcours@localhost:5432/parcours";
if (!["localhost", "127.0.0.1", "[::1]", "postgres"].includes(new URL(URL_BASE).hostname)) throw new Error("partager-carte : base jetable locale exigée");
mkdirSync(OUT, { recursive: true });
let echecs = 0;
const check = (nom, ok, detail = "") => { console.log(`${ok ? "✓" : "✗"} ${nom}${!ok && detail !== "" ? ` — ${typeof detail === "string" ? detail : JSON.stringify(detail)}` : ""}`); if (!ok) echecs++; };
const sql = new pg.Client({ connectionString: URL_BASE });
await sql.connect();
const navigateur = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
const T = Date.now();
const erreurs = [];

async function compte(role, nom) {
  const ctx = await navigateur.newContext();
  const r = await inscrireAvecContexte(ctx.request, BASE, { email: `partage-${role}-${T}@example.test`, password: `${crypto.randomUUID()}-Aa1`, displayName: nom });
  if (r.status !== 201) throw new Error(`compte ${role} : ${JSON.stringify(r)}`);
  const appel = async (methode, chemin, corps) => {
    const x = await ctx.request.fetch(BASE + chemin, { method: methode, headers: { origin: BASE }, ...(corps === undefined ? {} : { data: corps }) });
    const texte = await x.text();
    let body = null;
    try { body = JSON.parse(texte); } catch { /* 204 */ }
    return { status: x.status(), texte, body };
  };
  return { id: r.body.id, etat: await ctx.storageState(), appel };
}
async function ouvrirPage(c, chemin, { largeur = 1280, langue = "fr" } = {}) {
  const ctx = await navigateur.newContext({ storageState: c.etat, viewport: { width: largeur, height: largeur < 500 ? 844 : 900 }, deviceScaleFactor: 2, serviceWorkers: "block" });
  await ctx.addInitScript((l) => localStorage.setItem("fadi.langue", l), langue);
  const page = await ctx.newPage();
  page.on("pageerror", (e) => erreurs.push(e.message));
  await page.goto(BASE + chemin);
  return page;
}
const ok = (r, attendu, quoi) => { if (![attendu].flat().includes(r.status)) throw new Error(`${quoi} : ${r.status} ${r.texte.slice(0, 300)}`); return r.body; };

const [auteur, lecteur, editeur, tiers] = [await compte("auteur", "Auteur"), await compte("lecteur", "Anne Témoin"), await compte("editeur", "Bruno Témoin"), await compte("tiers", "Autre compte")];
const projetDe = async (c, nom) => { const r = ok(await c.appel("POST", "/projects", { code: `GC${nom.length}-${T}`, name: nom }), [200, 201], "projet"); return r.id ?? r.project.id; };
const projet = await projetDe(auteur, "Résidence témoin"), autre = await projetDe(auteur, "Second projet");
await partagerEnBase(sql, projet, lecteur.id, "lecteur", "Auteur");
await partagerEnBase(sql, projet, editeur.id, "editeur", "Auteur");
await partagerEnBase(sql, autre, editeur.id, "lecteur", "Auteur");
const C = `/projects/${projet}/contenus`;

// --- Une carte, deux couches : publique et privée --------------------------------------------------------------------
const LON = -7.1234567, LAT = 33.7654321;
async function carteDe(c, nom, prefixe) {
  const vide = ok(await c.appel("POST", "/geodata/api/cartes", { nom: "Amorce" }), 201, "carte vide");
  const espace = (await sql.query("SELECT espace_id FROM geodata_cartes WHERE id = $1", [vide.id])).rows[0].espace_id;
  const couches = [];
  for (const [cle, prive] of [["publique", false], ["privee", true]]) {
    const id = `${prefixe}${cle}_${T}`;
    await sql.query("INSERT INTO geodata_sources (id, cle, espace_id, titre, producteur, theme, couverture) VALUES ($1, $1, $2, $3, 'Recette', 'recette', 'synthétique')", [`src_${id}`, prive ? espace : null, prive ? "Couche-Privee-Secrete" : "Provinces témoin"]);
    await sql.query("INSERT INTO geodata_versions (id, source_id, espace_id, libelle, empreinte, licence, attribution, droits, crs_source, synthetique) VALUES ($1, $2, $3, 'v1', encode(sha256(convert_to($1::text, 'UTF8')), 'hex'), 'Recette', 'Recette', $4, 'EPSG:4326', true)",
      [`ver_${id}`, `src_${id}`, prive ? espace : null, { consultation: "autorise", tuiles: "autorise", export: "autorise" }]);
    await sql.query("INSERT INTO geodata_couches (id, version_id, titre, type_geometrie, niveau, emprise, nombre_objets) VALUES ($1, $2, $3, 'polygone', 'autre', ST_MakeEnvelope(-13, 27, -1, 36, 4326), 0)", [`cou_${id}`, `ver_${id}`, prive ? "Couche-Privee-Secrete" : "Provinces témoin"]);
    await sql.query("UPDATE geodata_versions SET etat = 'publiee', publiee_le = now() WHERE id = $1", [`ver_${id}`]);
    couches.push({ coucheId: `cou_${id}`, versionId: `ver_${id}`, visible: true, opacite: 1, style: { mode: "simple", couleur: "#2f7a52" } });
  }
  const base = ok(await c.appel("GET", `/geodata/api/cartes/${vide.id}`), 200, "carte").composition;
  return ok(await c.appel("POST", "/geodata/api/cartes", { nom, composition: { ...base, camera: { ...base.camera, lon: LON, lat: LAT, zoom: 16 }, couches } }), 201, "carte");
}
const carte = await carteDe(auteur, "Accès et voirie", "a"), carteEditeur = await carteDe(editeur, "Repérage", "e");
const lirePartage = async (c = auteur, p = projet, k = carte.id) => c.appel("GET", `/projects/${p}/contenus/partage?carte=${k}`);
const donner = (c, qui, p = projet, k = carte.id) => c.appel("PUT", `/projects/${p}/contenus/partage/${qui.id}`, { carte: k });
const retirer = (c, qui, p = projet, k = carte.id) => c.appel("DELETE", `/projects/${p}/contenus/partage/${qui.id}?carte=${k}`);
const vuPar = async (c, p = projet) => (await c.appel("GET", `/projects/${p}/contenus`)).body;
const SECRETS = [String(LON), String(LAT), "Couche-Privee-Secrete", `cou_aprivee_${T}`, carte.id];
const sansSecret = (r) => SECRETS.every((s) => !r.texte.includes(s));

// --- Refus -----------------------------------------------------------------------------------------------------------
check("avant : deux membres proposés, aucun accès", JSON.stringify((await lirePartage()).body.membres.map((m) => [m.nom, m.role, m.accordeLe])) === JSON.stringify([["Anne Témoin", "lecteur", null], ["Bruno Témoin", "editeur", null]]));
check("une personne hors du projet : refus motivé, et la carte n'est pas rattachée", (await donner(auteur, tiers)).body?.error === "hors_projet" && (await vuPar(auteur)).contenus.length === 0);
check("soi-même : refus", (await donner(auteur, auteur)).status === 409);
check("la carte d'un autre : introuvable pour lire, partager et retirer", (await lirePartage(editeur)).status === 404 && (await donner(editeur, lecteur)).status === 404 && (await retirer(editeur, lecteur)).status === 404);
check("un lecteur ne partage pas ; un compte sans accès ne trouve pas le projet", (await donner(lecteur, editeur)).status === 403 && (await lirePartage(tiers)).status === 404 && (await donner(tiers, lecteur)).status === 404);
check("demande mal formée : refus", (await auteur.appel("PUT", `${C}/partage/${lecteur.id}`, { carte: carte.id, droit: "ecrire" })).status === 400);

// --- Écran de l'auteur -----------------------------------------------------------------------------------------------
async function ouvrirVolet(largeur, langue = "fr") {
  const page = await ouvrirPage(auteur, `/geodata#carte=${carte.id}`, { largeur, langue });
  await page.locator("[data-gd-menu]").click();
  await page.locator("[data-gd-menu-cartes]").click();
  const entree = page.locator('[data-gd-menu-entree="mes-cartes:partager"]:enabled');
  await entree.waitFor();
  if (langue === "fr") await page.screenshot({ path: `${OUT}/1-menu-${largeur}.png` });
  await entree.click();
  await page.locator("[data-partage-projet]").waitFor();
  await page.locator("[data-partage-projet]").selectOption(projet);
  await page.locator("[data-partage-pret]").waitFor();
  return page;
}
const cadre = (page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
for (const largeur of [390, 1280]) {
  const page = await ouvrirVolet(largeur);
  check(`${largeur} : privée, deux membres à qui partager, aucun champ d'adresse`, (await page.locator("[data-partage-vide]").count()) === 1 && (await page.locator("[data-partage-membre]").count()) === 2 && (await page.locator("[data-partage-carte] input").count()) === 0 && (await cadre(page)));
  await page.screenshot({ path: `${OUT}/2-partager-${largeur}.png` });
  await page.locator(`[data-partage-membre="${lecteur.id}"] [data-partage-donner]`).click();
  await page.locator(`[data-partage-acces="${lecteur.id}"]`).waitFor();
  check(`${largeur} : l'accès donné entre dans la liste`, /Lecture seule/.test(await page.locator("[data-partage-acces]").innerText()) && /partagée/.test(await page.locator("[data-partage-annonce]").innerText()));
  await page.screenshot({ path: `${OUT}/3-acces-${largeur}.png` });
  await page.locator('[data-gd-volet-ouvert="partage"]').evaluate((e) => { e.scrollTop = e.scrollHeight; });
  await page.screenshot({ path: `${OUT}/4-regles-${largeur}.png` });
  const h = await page.locator("[data-partage-carte] button").evaluateAll((bs) => Math.min(...bs.map((b) => b.getBoundingClientRect().height)));
  check(`${largeur} : boutons d'au moins 44 px`, h >= 44, h);
  if (largeur === 390) {
    await page.locator("[data-partage-retirer]").click();
    await page.locator("[data-partage-vide]").waitFor();
    await page.screenshot({ path: `${OUT}/8-retire-390.png` });
    check("390 : retirer vide la liste, et l'avis nomme la personne", /Accès fermé : Anne Témoin ne peut plus/.test(await page.locator("[data-partage-annonce]").innerText()));
  }
  await page.context().close();
}

// --- Qui voit quoi ---------------------------------------------------------------------------------------------------
const chezLecteur = await vuPar(lecteur), chezEditeur = await vuPar(editeur);
const lien = chezLecteur.contenus[0]?.id;
check("la personne choisie voit la carte, sans son identifiant", chezLecteur.contenus.length === 1 && chezLecteur.contenus[0].nom === "Accès et voirie" && chezLecteur.contenus[0].cible === null && chezLecteur.contenus[0].partages === 0, chezLecteur);
check("l'autre membre n'en lit que le nombre", chezEditeur.contenus.length === 0 && chezEditeur.prives.carte === 1, chezEditeur);
const lu = await lecteur.appel("GET", `${C}/${lien}/carte`);
check("elle ouvre les couches publiques, sans cadrage ni couche privée", lu.status === 200 && lu.body.fragment.includes(`cou_apublique_${T}`) && sansSecret(lu), lu.texte);
check("l'autre membre, un compte sans accès : lecture refusée", (await editeur.appel("GET", `${C}/${lien}/carte`)).status === 404 && (await editeur.appel("GET", `${C}/${lien}/etat`)).status === 404 && (await tiers.appel("GET", `${C}/${lien}/carte`)).status === 404);
check("elle ne lit ni la carte d'origine, ni la liste des accès", (await lecteur.appel("GET", `/geodata/api/cartes/${carte.id}`)).status === 404 && (await lirePartage(lecteur)).status === 404);
for (const largeur of [390, 1280]) {
  const a = await ouvrirPage(auteur, `/projets/${projet}`, { largeur });
  await a.locator("[data-projet-contenus='pret'] > summary").click();
  await a.locator("[data-contenu='carte'] [data-contenu-partager]").click();
  await a.locator("[data-partage-acces]").waitFor();
  check(`${largeur} : la page du projet dit avec combien de personnes et montre la même liste`, /Partagée avec 1 personne,/.test(await a.locator("[data-contenu='carte'] [data-contenu-etat]").innerText()) && (await cadre(a)));
  await a.locator("[data-contenu='carte']").scrollIntoViewIfNeeded();
  await a.screenshot({ path: `${OUT}/5-projet-auteur-${largeur}.png`, fullPage: true });
  await a.context().close();
  const m = await ouvrirPage(lecteur, `/projets/${projet}`, { largeur });
  await m.locator("[data-projet-contenus='pret'] > summary").click();
  await m.locator("[data-contenu='carte'] [data-contenu-ouvrir]").waitFor();
  check(`${largeur} : la personne ouvre, sans commande d'auteur`, (await m.locator("[data-contenu-partager], [data-contenu-montrer]").count()) === 0);
  await m.locator("[data-projet-contenus]").screenshot({ path: `${OUT}/6-projet-membre-${largeur}.png` });
  await m.context().close();
}

// --- Fin du partage --------------------------------------------------------------------------------------------------
const refusee = async () => (await lecteur.appel("GET", `${C}/${lien}/carte`)).status === 404 && (await lecteur.appel("GET", `${C}/${lien}/etat`)).status === 404 && (await vuPar(lecteur)).contenus.length === 0;
check("retiré : toute nouvelle lecture est refusée", (await retirer(auteur, lecteur)).status === 204 && (await refusee()));
{
  const page = await ouvrirPage(lecteur, `/projets/${projet}/contenus/${lien}/carte`);
  await page.locator("[data-contenu-page='indisponible']").waitFor();
  check("retiré : l'adresse gardée par la personne n'ouvre plus rien", !page.url().includes("/geodata"));
  await page.context().close();
}
check("retirer deux fois ne fait rien de plus", (await retirer(auteur, lecteur)).status === 204);
ok(await donner(auteur, lecteur), 204, "partager de nouveau");
await sql.query("UPDATE geodata_cartes SET etat = 'archivee' WHERE id = $1", [carte.id]);
check("carte archivée : lecture refusée", await refusee());
await sql.query("UPDATE geodata_cartes SET etat = 'active' WHERE id = $1", [carte.id]);
await retirerPartagesEnBase(sql, projet);
check("départ du projet : introuvable", (await lecteur.appel("GET", `${C}/${lien}/carte`)).status === 404);
await partagerEnBase(sql, projet, lecteur.id, "lecteur", "Auteur");
await partagerEnBase(sql, projet, editeur.id, "editeur", "Auteur");
check("invitée de nouveau : l'ancien accès ne revient pas, et l'auteur ne le voit plus dans sa liste", (await refusee()) && (await lirePartage()).body.membres.every((m) => m.accordeLe === null));
const passer = async (de, a) => ok(await de.appel("POST", `/projects/${projet}/members/${a.id}/propriete`), [200, 204], "changer de propriétaire");
await passer(auteur, lecteur);
check("devenue propriétaire du projet, elle ne retrouve pas non plus l'ancien accès", await refusee());
ok(await donner(auteur, lecteur), 204, "partager avec la propriétaire");
check("un nouvel accord lui ouvre la carte", (await lecteur.appel("GET", `${C}/${lien}/carte`)).status === 200);
await sql.query("UPDATE projets_contenus SET rattache_le = clock_timestamp() WHERE id = $1", [lien]);
check("un accord plus ancien que le rattachement ne vaut rien", await refusee());
await passer(lecteur, auteur);
ok(await donner(auteur, lecteur), 204, "partager de nouveau");
ok(await auteur.appel("DELETE", `${C}/${lien}`), 204, "détacher");
ok(await auteur.appel("POST", C, { genre: "carte", cible: carte.id }), 204, "rattacher");
check("détachée puis rattachée : de nouveau privée", (await vuPar(lecteur)).contenus.length === 0 && (await vuPar(auteur)).contenus[0].partages === 0);

// --- L'auteur part, revient, puis devient propriétaire ----------------------------------------------------------------
ok(await donner(editeur, lecteur, projet, carteEditeur.id), 204, "partage d'un éditeur");
check("carte d'un éditeur partagée : la personne la lit", (await vuPar(lecteur)).contenus.length === 1);
await sql.query("UPDATE project_participations SET status = 'terminee', ends_on = greatest(current_date, coalesce(starts_on, current_date)), updated_at = now() WHERE project_id = $1 AND status <> 'terminee' AND person_id = (SELECT id FROM people WHERE user_id = $2)", [projet, editeur.id]);
await partagerEnBase(sql, projet, editeur.id, "editeur", "Auteur");
await passer(auteur, editeur);
check("auteur revenu puis propriétaire : son ancien partage reste fermé", (await vuPar(lecteur)).contenus.length === 0);
await passer(editeur, auteur);
{
  // Six accords et rattachements en même temps, carte jamais rattachée : aucun accord confirmé n'est perdu.
  const neuve = await carteDe(auteur, "Repères", "n");
  const r = await Promise.all([1, 2, 3].flatMap(() => [donner(auteur, lecteur, projet, neuve.id), donner(auteur, editeur, projet, neuve.id)]));
  check("accords simultanés sur une carte neuve : tous valables", r.every((x) => x.status === 204) && (await lirePartage(auteur, projet, neuve.id)).body.membres.every((m) => m.accordeLe !== null), r.map((x) => x.status));
  ok(await auteur.appel("DELETE", `${C}/${(await vuPar(auteur)).contenus.find((x) => x.nom === "Repères").id}`), 204, "détacher");
}

// --- Propriétaire du projet destinataire, et partage dans deux projets -----------------------------------------------
ok(await donner(editeur, lecteur, projet, carteEditeur.id), 204, "partage d'un éditeur");
check("propriétaire du projet non choisi : un nombre, pas de nom", (await vuPar(auteur)).contenus.length === 1 && (await vuPar(auteur)).prives.carte === 1);
ok(await donner(editeur, auteur, projet, carteEditeur.id), 204, "partage avec le propriétaire");
const recue = (await vuPar(auteur)).contenus.find((x) => !x.mien);
check("propriétaire du projet choisi : il l'ouvre, et peut la détacher", (await auteur.appel("GET", `${C}/${recue.id}/carte`)).status === 200 && (await auteur.appel("DELETE", `${C}/${recue.id}`)).status === 204);
check("détachée par le propriétaire du projet : plus aucun accès", (await vuPar(lecteur)).contenus.length === 0 && (await lirePartage(editeur, projet, carteEditeur.id)).body.membres.every((m) => m.accordeLe === null));
ok(await donner(auteur, editeur, autre), 204, "second projet");
check("partagée dans un autre projet : l'auteur le lit ici aussi", JSON.stringify((await lirePartage()).body.ailleurs) === JSON.stringify([{ projet: autre, personnes: 1 }]));
{
  const page = await ouvrirVolet(1280, "en");
  await page.locator("[data-partage-ailleurs]").waitFor();
  const texte = await page.locator("[data-partage-carte]").innerText();
  check("anglais : aucun texte resté en français", !/[éèà]/i.test(texte.replace(/Accès et voirie|Résidence témoin|Second projet|(Anne|Bruno) Témoin/g, "")), texte);
  await page.screenshot({ path: `${OUT}/7-anglais-1280.png` });
  await page.context().close();
}
check("aucune erreur de page", erreurs.length === 0, erreurs);
await navigateur.close();
await sql.end();
console.log(echecs ? `${echecs} échec(s)` : "Recette verte");
process.exit(echecs ? 1 : 0);
