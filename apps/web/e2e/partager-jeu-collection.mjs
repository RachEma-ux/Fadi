/**
 * Recette « Partager un jeu de contexte et une collection » (GEO-480, GEO-619) : un jeu et une collection de cartes partagés en
 * lecture avec un membre choisi d'un projet. La collection n'ouvre aucune carte ; un retrait vaut dès la lecture suivante.
 * Quatre comptes, données synthétiques.
 *
 *   BASE_URL=http://localhost:3001 DATABASE_URL=… node apps/web/e2e/partager-jeu-collection.mjs
 */
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import pg from "pg";
import { inscrireAvecContexte } from "./lib-inscription.mjs";
import { partagerEnBase, retirerPartagesEnBase } from "./lib-partage-sql.mjs";

const BASE = process.env.BASE_URL ?? "http://localhost:3001";
const OUT = process.env.OUT ?? "atelier-captures/partager-jeu-collection";
const URL_BASE = process.env.E2E_DATABASE_URL ?? process.env.DATABASE_URL ?? "postgresql://parcours:parcours@localhost:5432/parcours";
if (!["localhost", "127.0.0.1", "[::1]", "postgres"].includes(new URL(URL_BASE).hostname)) throw new Error("partager-jeu-collection : base jetable locale exigée");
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
  const r = await inscrireAvecContexte(ctx.request, BASE, { email: `jeu-${role}-${T}@example.test`, password: `${crypto.randomUUID()}-Aa1`, displayName: nom });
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
const projetRecu = ok(await auteur.appel("POST", "/projects", { code: `GJ-${T}`, name: "Résidence témoin" }), [200, 201], "projet");
const projet = projetRecu.id ?? projetRecu.project.id;
await partagerEnBase(sql, projet, lecteur.id, "lecteur", "Auteur");
await partagerEnBase(sql, projet, editeur.id, "editeur", "Auteur");
const C = `/projects/${projet}/contenus`;

// --- Couches publique et privée, jeu de contexte, collection de trois cartes --------------------------------------------
const LON = -7.1234567, LAT = 33.7654321;
const amorce = ok(await auteur.appel("POST", "/geodata/api/cartes", { nom: "Amorce" }), 201, "carte vide");
const espace = (await sql.query("SELECT espace_id FROM geodata_cartes WHERE id = $1", [amorce.id])).rows[0].espace_id;
const couches = [];
for (const [cle, prive] of [["publique", false], ["privee", true]]) {
  const id = `jc${cle}_${T}`, titre = prive ? "Couche-Privee-Secrete" : "Provinces témoin";
  await sql.query("INSERT INTO geodata_sources (id, cle, espace_id, titre, producteur, theme, couverture) VALUES ($1, $1, $2, $3, 'Recette', 'recette', 'synthétique')", [`src_${id}`, prive ? espace : null, titre]);
  await sql.query("INSERT INTO geodata_versions (id, source_id, espace_id, libelle, empreinte, licence, attribution, droits, crs_source, synthetique) VALUES ($1, $2, $3, 'v1', encode(sha256(convert_to($1::text, 'UTF8')), 'hex'), 'Recette', 'Recette', $4, 'EPSG:4326', true)",
    [`ver_${id}`, `src_${id}`, prive ? espace : null, { consultation: "autorise", tuiles: "autorise", export: "autorise", import: "autorise" }]);
  await sql.query("INSERT INTO geodata_couches (id, version_id, titre, type_geometrie, niveau, emprise, nombre_objets) VALUES ($1, $2, $3, 'polygone', 'autre', ST_MakeEnvelope(-13, 27, -1, 36, 4326), 0)", [`cou_${id}`, `ver_${id}`, titre]);
  await sql.query("UPDATE geodata_versions SET etat = 'publiee', publiee_le = now() WHERE id = $1", [`ver_${id}`]);
  couches.push({ coucheId: `cou_${id}`, versionId: `ver_${id}` });
}
const jeu = ok(await auteur.appel("POST", "/geodata/api/contexte/jeux", {
  nom: "Voirie autour du terrain", gabaritId: null, centre: { repere: "geographic", longitude: LON, latitude: LAT }, origineCentre: "vue", coteM: 1200,
  couches: [{ coucheId: "osm-emprise-voirie", versionId: "osm-emprise-voirie-lecture", plafond: 5000, filtre: { propriete: "highway", valeurs: ["primary", "residential"] } }],
}), 201, "jeu");
// Le catalogue de cet essai n'a pas d'objets : les deux couches et un filtre qui nomme un lieu sont posés en base.
for (const [i, c] of couches.entries()) {
  await sql.query("INSERT INTO geodata_jeux_contexte_couches (jeu_id, espace_id, rang, couche_id, version_id, plafond, filtre) VALUES ($1, $2, $3, $4, $5, 800, $6)", [jeu.id, espace, i + 1, c.coucheId, c.versionId, { propriete: "nom", valeurs: ["Rue-Tres-Secrete"] }]);
}
const composition = ok(await auteur.appel("GET", `/geodata/api/cartes/${amorce.id}`), 200, "carte").composition;
const cartes = {};
for (const nom of ["Accès et voirie", "Carte-Non-Partagee", "Équipements"]) {
  cartes[nom] = ok(await auteur.appel("POST", "/geodata/api/cartes", { nom, composition: { ...composition, camera: { ...composition.camera, lon: LON, lat: LAT, zoom: 16 }, couches: couches.map((c) => ({ ...c, visible: true, opacite: 1, style: { mode: "simple", couleur: "#2f7a52" } })) } }), 201, "carte").id;
}
const collection = ok(await auteur.appel("POST", "/geodata/api/collections", { nom: "Atlas du quartier", description: "Description-Interne", cartes: Object.values(cartes) }), 201, "collection");

const lirePartage = (cle, cible, c = auteur) => c.appel("GET", `${C}/partage?${cle}=${cible}`);
const donner = (cle, cible, qui, c = auteur) => c.appel("PUT", `${C}/partage/${qui.id}`, { [cle]: cible });
const retirer = (cle, cible, qui, c = auteur) => c.appel("DELETE", `${C}/partage/${qui.id}?${cle}=${cible}`);
const vuPar = async (c) => ok(await c.appel("GET", C), 200, "liste");
const SECRETS = [String(LON), String(LAT), "7.12345", "33.7654", "Couche-Privee-Secrete", "Rue-Tres-Secrete", couches[1].coucheId, "Carte-Non-Partagee", "Description-Interne", jeu.id, collection.id, ...Object.values(cartes)];
const fuites = (r) => SECRETS.filter((s) => r.texte.includes(s));

// --- Refus -----------------------------------------------------------------------------------------------------------
for (const [cle, cible] of [["jeu", jeu.id], ["collection", collection.id]]) {
  const avant = await lirePartage(cle, cible);
  check(`${cle} : deux membres proposés, aucun accès`, avant.status === 200 && avant.body.membres.length === 2 && avant.body.membres.every((m) => m.accordeLe === null) && avant.body.empechement === null, avant.texte);
  check(`${cle} : une personne hors du projet est refusée, rien n'est rattaché`, (await donner(cle, cible, tiers)).body?.error === "hors_projet" && (await vuPar(auteur)).contenus.length === 0);
  check(`${cle} : celui d'un autre est introuvable pour lire, partager et retirer`, (await lirePartage(cle, cible, editeur)).status === 404 && (await donner(cle, cible, lecteur, editeur)).status === 404 && (await retirer(cle, cible, lecteur, editeur)).status === 404);
  check(`${cle} : un lecteur ne partage pas, un compte sans accès ne trouve pas le projet`, (await donner(cle, cible, editeur, lecteur)).status === 403 && (await lirePartage(cle, cible, tiers)).status === 404);
  check(`${cle} : aucun droit d'écriture ne se demande`, (await auteur.appel("PUT", `${C}/partage/${lecteur.id}`, { [cle]: cible, droit: "ecrire" })).status === 400);
  check(`${cle} : ne se rattache pas pour tous`, (await auteur.appel("POST", C, { genre: cle, cible })).status === 400);
}

// --- Écrans de l'auteur ----------------------------------------------------------------------------------------------
const cadre = (page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
async function voletCollection(largeur, langue = "fr") {
  const page = await ouvrirPage(auteur, "/geodata", { largeur, langue });
  const menu = async (entree) => {
    await page.locator("[data-gd-menu]").click();
    // La rubrique « Cartes » garde son état d'une ouverture du menu à l'autre.
    const rubrique = page.locator("[data-gd-menu-cartes]");
    await rubrique.waitFor();
    if ((await rubrique.getAttribute("aria-expanded")) !== "true") await rubrique.click();
    await page.locator(`[data-gd-menu-entree="${entree}"]:enabled`).click();
  };
  await menu("collection:ouvrir");
  await page.locator(`[data-gd-collection-ouvrir="${collection.id}"]`).click();
  await page.locator(`[data-gd-collection-ouverte="${collection.id}"]`).waitFor();
  await menu("collection:partager");
  await page.locator("[data-partage-projet]").selectOption(projet);
  await page.locator("[data-partage-pret]").waitFor();
  return page;
}
async function rubriqueJeu(largeur, langue = "fr") {
  const page = await ouvrirPage(auteur, "/geodata", { largeur, langue });
  await page.locator("[data-gd-donnees]").click();
  await page.locator("[data-gd-onglet='disposition']").click();
  await page.locator("[data-gd-jeu-choix]").selectOption(jeu.id);
  await page.locator("[data-gd-jeu-partager] > summary").click();
  await page.locator("[data-partage-projet]").selectOption(projet);
  await page.locator("[data-partage-pret]").waitFor();
  return page;
}
for (const [cle, ouvrir, avis] of [["jeu", rubriqueJeu, "le jeu de contexte"], ["collection", voletCollection, "la collection"]]) {
  for (const largeur of [390, 1280]) {
    const page = await ouvrir(largeur);
    check(`${cle}, ${largeur} : deux membres à qui partager, aucun champ d'adresse`, (await page.locator("[data-partage-vide]").count()) === 1 && (await page.locator("[data-partage-membre]").count()) === 2 && (await page.locator("[data-partage-carte] input").count()) === 0 && (await cadre(page)));
    const regles = await page.locator("[data-partage-carte] .pc-partage-regles").innerText();
    check(`${cle}, ${largeur} : l'auteur lit avant de partager que le titre sera vu tel quel`, /tel que vous l’avez écrit, même s’il cite un lieu/.test(regles) && (cle === "jeu" || /La description n’est pas transmise/.test(regles)), regles);
    if (cle === "jeu") {
      await page.locator("[data-gd-jeu-nom]").fill("Voirie, nom en cours de saisie");
      await page.locator("[data-gd-jeu-partager]").scrollIntoViewIfNeeded();
    }
    await page.screenshot({ path: `${OUT}/1-${cle}-partager-${largeur}.png` });
    await page.locator(`[data-partage-membre="${lecteur.id}"] [data-partage-donner]`).click();
    await page.locator(`[data-partage-acces="${lecteur.id}"]`).waitFor();
    check(`${cle}, ${largeur} : l'accès donné entre dans la liste`, /Lecture seule/.test(await page.locator("[data-partage-acces]").innerText()));
    if (cle === "jeu") check(`jeu, ${largeur} : partager ne perd pas une saisie en cours`, (await page.locator("[data-gd-jeu-nom]").inputValue()) === "Voirie, nom en cours de saisie");
    await page.locator("[data-partage-annonce]").scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${OUT}/2-${cle}-acces-${largeur}.png` });
    await page.locator("[data-partage-carte] .pc-partage-regles").evaluate((e) => e.scrollIntoView({ block: "end" }));
    await page.screenshot({ path: `${OUT}/3-${cle}-regles-${largeur}.png` });
    const h = await page.locator("[data-partage-carte] button").evaluateAll((bs) => Math.min(...bs.map((b) => b.getBoundingClientRect().height)));
    check(`${cle}, ${largeur} : boutons d'au moins 44 px`, h >= 44, h);
    if (largeur === 390) {
      await page.locator("[data-partage-retirer]").click();
      await page.locator("[data-partage-vide]").waitFor();
      check(`${cle} : retirer vide la liste, et l'avis nomme la personne`, (await page.locator("[data-partage-annonce]").innerText()).includes(`Accès fermé : Anne Témoin ne peut plus ouvrir ${avis}`));
    }
    await page.context().close();
  }
}

// --- Ce que lit la personne choisie ----------------------------------------------------------------------------------
const lien = async (genre, c = lecteur) => (await vuPar(c)).contenus.find((x) => x.genre === genre)?.id;
const lienJeu = await lien("jeu"), lienCol = await lien("collection");
const liste = await lecteur.appel("GET", C);
check("elle voit le jeu et la collection, sans leur identifiant ni commande d'auteur", !!lienJeu && !!lienCol && liste.body.contenus.every((x) => x.cible === null && !x.mien && x.partages === 0) && fuites(liste).length === 0, liste.texte);
const jeuLu = await lecteur.appel("GET", `${C}/${lienJeu}/jeu`);
check("jeu : côté, couches publiques et plafonds ; ni centre, ni couche privée, ni valeur qui nomme un lieu", jeuLu.status === 200 && jeuLu.body.coteM === 1200 && jeuLu.body.couches.length === 2 && jeuLu.body.privees === 1 && fuites(jeuLu).length === 0, jeuLu.texte);
check("jeu : la balise commune d'OpenStreetMap se lit, l'autre filtre est seulement compté", JSON.stringify(jeuLu.body.couches.map((c) => [c.filtre.valeurs, c.filtre.nombre])) === JSON.stringify([[["primary", "residential"], 2], [[], 1]]), jeuLu.texte);
// Le même jeu borné par une zone, avec un filtre écrit à la main : posés en base, puis remis.
await sql.query("UPDATE geodata_jeux_contexte SET origine_centre = 'zone', contour = ST_Buffer(centre::geography, 300)::geometry WHERE id = $1", [jeu.id]);
await sql.query(`UPDATE geodata_jeux_contexte_couches SET filtre = '{"propriete":"highway","valeurs":["primary","rue_du_puits"]}' WHERE jeu_id = $1 AND couche_id = 'osm-emprise-voirie'`, [jeu.id]);
const zoneLue = await lecteur.appel("GET", `${C}/${lienJeu}/jeu`);
check("jeu borné par une zone : ni côté, ni contour ; une valeur écrite à la main est comptée, jamais montrée", zoneLue.status === 200 && zoneLue.body.coteM === null && !/rue_du_puits|contour|1200/.test(zoneLue.texte) && fuites(zoneLue).length === 0 && zoneLue.body.couches.every((c) => c.filtre.valeurs.length === 0), zoneLue.texte);
for (const [largeur, langue, texte] of [[390, "fr", "Zone dessinée, non montrée."], [1280, "en", "Drawn zone, not shown."]]) {
  const page = await ouvrirPage(lecteur, `/projets/${projet}/contenus/${lienJeu}/jeu`, { largeur, langue });
  await page.locator("[data-contenu-jeu-bornage]").filter({ hasText: texte }).waitFor();
  check(`jeu borné par une zone, ${langue} ${largeur} : « ${texte} »`, await cadre(page));
  await page.screenshot({ path: `${OUT}/6-jeu-zone-${langue}-${largeur}.png` });
  await page.context().close();
}
await sql.query("UPDATE geodata_jeux_contexte SET origine_centre = 'vue', contour = NULL WHERE id = $1", [jeu.id]);
await sql.query(`UPDATE geodata_jeux_contexte_couches SET filtre = '{"propriete":"highway","valeurs":["primary","residential"]}' WHERE jeu_id = $1 AND couche_id = 'osm-emprise-voirie'`, [jeu.id]);
check("jeu : l'original reste introuvable, et rien ne s'écrit", (await lecteur.appel("GET", `/geodata/api/contexte/jeux/${jeu.id}`)).status === 404 && (await lecteur.appel("DELETE", `/geodata/api/contexte/jeux/${jeu.id}?revision=1`)).status !== 204);
const colVide = await lecteur.appel("GET", `${C}/${lienCol}/collection`);
check("collection : aucune carte partagée, aucune nommée", colVide.status === 200 && colVide.body.cartes.length === 0 && colVide.body.autres === 3 && fuites(colVide).length === 0 && !colVide.texte.includes("Accès et voirie"), colVide.texte);
ok(await donner("carte", cartes["Accès et voirie"], lecteur), 204, "carte 1");
ok(await donner("carte", cartes["Équipements"], editeur), 204, "carte 3, pour un autre membre");
const col = await lecteur.appel("GET", `${C}/${lienCol}/collection`);
check("collection : seule la carte partagée avec elle est nommée, les autres comptées", JSON.stringify(col.body.cartes.map((k) => k.nom)) === JSON.stringify(["Accès et voirie"]) && col.body.autres === 2 && fuites(col).length === 0 && !col.texte.includes("Équipements"), col.texte);
check("collection : cette carte s'ouvre par son propre accès", (await lecteur.appel("GET", `${C}/${col.body.cartes[0].id}/carte`)).status === 200);
const colAuteur = await auteur.appel("GET", `${C}/${lienCol}/collection`);
const duMembre = await Promise.all(colAuteur.body.cartes.map((k) => auteur.appel("GET", `${C}/${k.id}/carte`)));
check("collection : son auteur ouvre chaque carte qu'elle lui propose", duMembre.length === 2 && duMembre.every((r) => r.status === 200), JSON.stringify(duMembre.map((r) => r.status)));
for (const [nom, c] of [["l'autre membre", editeur], ["un compte sans accès", tiers]]) {
  check(`${nom} : lecture refusée`, (await c.appel("GET", `${C}/${lienJeu}/jeu`)).status === 404 && (await c.appel("GET", `${C}/${lienCol}/collection`)).status === 404 && (await c.appel("GET", `${C}/${lienCol}/etat`)).status === 404);
}
const chezEditeur = await editeur.appel("GET", C);
check("l'autre membre n'en lit que le nombre", chezEditeur.body.prives.jeu === 1 && chezEditeur.body.prives.collection === 1 && !/Voirie autour|Atlas/.test(chezEditeur.texte), chezEditeur.texte);
check("un genre ne se lit pas par l'adresse d'un autre", (await lecteur.appel("GET", `${C}/${lienJeu}/collection`)).status === 404 && (await lecteur.appel("GET", `${C}/${lienCol}/jeu`)).status === 404 && (await lecteur.appel("GET", `${C}/${lienJeu}/carte`)).status === 404);
const montrerATous = await auteur.appel("PUT", `${C}/${lienJeu}/montre`, { montre: true });
check("un jeu ne se montre pas à tous les membres", montrerATous.status === 409, montrerATous.texte);

for (const largeur of [390, 1280]) {
  const a = await ouvrirPage(auteur, `/projets/${projet}`, { largeur });
  await a.locator("[data-projet-contenus='pret'] > summary").click();
  await a.locator("[data-contenu='collection'] [data-contenu-partager]").click();
  await a.locator("[data-partage-acces]").waitFor();
  check(`${largeur} : la page du projet dit avec combien de personnes, sans « Montrer aux membres »`, /Partagée avec 1 personne,/.test(await a.locator("[data-contenu='collection'] [data-contenu-etat]").innerText()) && /Partagé avec 1 personne,/.test(await a.locator("[data-contenu='jeu'] [data-contenu-etat]").innerText()) && (await a.locator("[data-contenu='jeu'] [data-contenu-montrer], [data-contenu='collection'] [data-contenu-montrer]").count()) === 0 && (await cadre(a)));
  await a.locator("[data-projet-contenus]").screenshot({ path: `${OUT}/4-projet-auteur-${largeur}.png` });
  await a.context().close();
  const m = await ouvrirPage(lecteur, `/projets/${projet}`, { largeur });
  await m.locator("[data-projet-contenus='pret'] > summary").click();
  await m.locator("[data-contenu='jeu'] [data-contenu-ouvrir]").waitFor();
  await m.locator("[data-projet-contenus]").screenshot({ path: `${OUT}/5-projet-membre-${largeur}.png` });
  await m.locator("[data-contenu='jeu'] [data-contenu-ouvrir]").click();
  await m.locator("[data-contenu-page='jeu']").waitFor();
  check(`${largeur} : page du jeu, sans débordement`, (await m.locator("[data-contenu-jeu-couche]").count()) === 2 && (await cadre(m)));
  await m.screenshot({ path: `${OUT}/6-jeu-membre-${largeur}.png` });
  await m.goto(`${BASE}/projets/${projet}/contenus/${lienCol}/collection`);
  await m.locator("[data-contenu-collection-carte]").waitFor();
  check(`${largeur} : page de la collection, sans débordement`, (await m.locator("[data-contenu-collection-carte]").count()) === 1 && (await m.locator("[data-contenu-collection-autres]").count()) === 1 && (await cadre(m)));
  await m.screenshot({ path: `${OUT}/7-collection-membre-${largeur}.png` });
  await m.context().close();
}

// --- Fin du partage --------------------------------------------------------------------------------------------------
ok(await retirer("carte", cartes["Accès et voirie"], lecteur), 204, "retirer la carte");
const sansCarte = await lecteur.appel("GET", `${C}/${lienCol}/collection`);
check("carte retirée : la collection ne la nomme plus", sansCarte.body.cartes.length === 0 && sansCarte.body.autres === 3 && !sansCarte.texte.includes("Accès et voirie"), sansCarte.texte);
const lectures = [["jeu", jeu.id, lienJeu], ["collection", collection.id, lienCol]];
const refuse = async (genre, id) => (await lecteur.appel("GET", `${C}/${id}/${genre}`)).status === 404 && (await lecteur.appel("GET", `${C}/${id}/etat`)).status === 404 && !(await vuPar(lecteur)).contenus.some((x) => x.genre === genre);
for (const [genre, cible, id] of lectures) {
  const page = await ouvrirPage(lecteur, `/projets/${projet}/contenus/${id}/${genre}`);
  await page.locator(`[data-contenu-page='${genre}']`).waitFor();
  check(`${genre} retiré : toute nouvelle lecture est refusée`, (await retirer(genre, cible, lecteur)).status === 204 && (await refuse(genre, id)));
  await page.evaluate(() => window.dispatchEvent(new Event("visibilitychange")));
  await page.locator("[data-contenu-page='indisponible']").waitFor();
  check(`${genre} retiré : la page déjà ouverte se ferme au retour dans l'onglet`, true);
  await page.context().close();
  ok(await donner(genre, cible, lecteur), 204, "partager de nouveau");
}
await retirerPartagesEnBase(sql, projet);
check("départ du projet : introuvable", (await lecteur.appel("GET", `${C}/${lienJeu}/jeu`)).status === 404 && (await lecteur.appel("GET", `${C}/${lienCol}/collection`)).status === 404);
await partagerEnBase(sql, projet, lecteur.id, "lecteur", "Auteur");
await partagerEnBase(sql, projet, editeur.id, "editeur", "Auteur");
check("invitée de nouveau : l'ancien accès ne revient pas", (await refuse("jeu", lienJeu)) && (await refuse("collection", lienCol)));
for (const [genre, cible] of lectures) ok(await donner(genre, cible, lecteur), 204, "partager de nouveau");
await sql.query("UPDATE geodata_collections SET etat = 'archivee' WHERE id = $1", [collection.id]);
check("collection archivée : lecture refusée", await refuse("collection", lienCol));
await sql.query("UPDATE geodata_collections SET etat = 'active' WHERE id = $1", [collection.id]);
ok(await auteur.appel("DELETE", `${C}/${lienCol}`), 204, "détacher");
check("collection détachée : lecture refusée", await refuse("collection", lienCol));
await sql.query("UPDATE geodata_collections SET nom = 'Autour de 33.76543, -7.12345' WHERE id = $1", [collection.id]);
check("un titre qui porte des coordonnées empêche de partager", (await donner("collection", collection.id, lecteur)).status === 409);
await sql.query("UPDATE geodata_collections SET nom = 'Atlas du quartier' WHERE id = $1", [collection.id]);
await sql.query("DELETE FROM geodata_jeux_contexte WHERE id = $1", [jeu.id]);
check("jeu supprimé : lecture refusée", (await lecteur.appel("GET", `${C}/${lienJeu}/jeu`)).status === 404);

{
  const page = await voletCollection(1280, "en");
  const texte = await page.locator("[data-partage-carte]").innerText();
  check("anglais : aucun texte resté en français", !/[éèà]| carte| projet/i.test(texte.replace(/Accès et voirie|Équipements|Carte-Non-Partagee|Résidence témoin|(Anne|Bruno) Témoin/g, "")), texte);
  await page.screenshot({ path: `${OUT}/8-anglais-1280.png` });
  await page.context().close();
}
check("aucune erreur de page", erreurs.length === 0, erreurs);
await navigateur.close();
await sql.end();
console.log(echecs ? `${echecs} échec(s)` : "Recette verte");
process.exit(echecs ? 1 : 0);
