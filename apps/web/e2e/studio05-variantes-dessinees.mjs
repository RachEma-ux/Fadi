/**
 * Recette Studio 05 « Variantes dessinées, révisions remesurées », sur le vrai serveur : une variante dessinée dans le
 * repère de la zone d'étude et une autre reprise d'une Planche située sont mesurées à l'enregistrement ; une source sans
 * position reste « non évaluée » ; un contour groupé se lit, un groupe masqué est refusé ; après la révision d'une zone, l'ancienne révision se remesure sur le contour gardé, et
 * le résultat d'avant n'est pas réécrit. Aucune coordonnée géographique n'est affichée.
 *
 * Le jeu GeoData est synthétique et posé en base (base jetable) ; tout le reste passe par l'application.
 * Usage : BASE_URL=http://localhost:3001 DATABASE_URL=… API_LOG=… [CHROMIUM_PATH=…] [OUT=dossier] node apps/web/e2e/studio05-variantes-dessinees.mjs
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdirSync, readFileSync } from "node:fs";
import { chromium } from "playwright";
import pg from "pg";
import { inscrireAvecContexte } from "./lib-inscription.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT;
if (OUT) mkdirSync(OUT, { recursive: true });
const EN = JSON.parse(readFileSync(new URL("../src/lib/i18n/en.json", import.meta.url), "utf8"));
if (!/localhost|127\.0\.0\.1/.test(process.env.DATABASE_URL ?? "")) throw new Error("DATABASE_URL doit désigner une base locale jetable");
const sql = new pg.Client({ connectionString: process.env.DATABASE_URL });
await sql.connect();

// Un lieu quelconque : la zone d'étude fait environ 60 m sur 40 m autour de lui.
const [LON, LAT] = [-8.8, 30.2];
const [M_LON, M_LAT] = [96270, 110850];
const enDegres = (x, y) => [Number((LON + x / M_LON).toFixed(7)), Number((LAT + y / M_LAT).toFixed(7))];
const rectangle = (x1, y1, x2, y2) => ({
  type: "Polygon", coordinates: [[[x1, y1], [x2, y1], [x2, y2], [x1, y2], [x1, y1]].map(([x, y]) => enDegres(x, y))],
});

const T = randomUUID().slice(0, 8);
const COUCHE = `Végétation témoin ${T}`;
{
  // La couche couvre la moitié ouest de la zone d'étude ; son emprise déclarée la couvre en entier.
  const [src, ver, cou] = [`src_v${T}`, `ver_v${T}`, `cou_v${T}`];
  const ouest = JSON.stringify(rectangle(-40, -30, 0, 30));
  await sql.query("INSERT INTO geodata_sources (id, cle, titre, producteur, theme, couverture) VALUES ($1, $1, $2, 'Recette', 'recette', 'synthétique')", [src, COUCHE]);
  await sql.query(`INSERT INTO geodata_versions (id, source_id, libelle, empreinte, licence, attribution, droits, crs_source, synthetique, emprise_couverte, emprise_couverte_base)
    VALUES ($1, $2, 'v1', encode(sha256(convert_to($1::text, 'UTF8')), 'hex'), 'Recette', 'Recette', $3, 'CRS84', true, ST_Multi(ST_SetSRID(ST_GeomFromGeoJSON($4), 4326)), 'Emprise de recette')`,
  [ver, src, Object.fromEntries(["consultation", "stockage", "calcul", "tuiles", "commercial", "partage", "telechargement", "export"].map((d) => [d, "autorise"])), JSON.stringify(rectangle(-60, -50, 60, 50))]);
  await sql.query("INSERT INTO geodata_couches (id, version_id, titre, type_geometrie, niveau, emprise, nombre_objets) VALUES ($1, $2, $3, 'polygone', 'autre', ST_SetSRID(ST_GeomFromGeoJSON($4), 4326), 1)", [cou, ver, COUCHE, ouest]);
  await sql.query("INSERT INTO geodata_objets (couche_id, code, geom) VALUES ($1, 'ouest', ST_SetSRID(ST_GeomFromGeoJSON($2), 4326))", [cou, ouest]);
  await sql.query("UPDATE geodata_versions SET etat = 'publiee', publiee_le = now() WHERE id = $1", [ver]);
}

/** Planche d'un seul contour rectangulaire, en mètres, située ou non. */
function planche(x1, y1, x2, y2, emplacement) {
  const coins = [[x1, y1], [x2, y1], [x2, y2], [x1, y2]];
  return {
    racine: {
      sommets: Object.fromEntries(coins.map(([x, y], i) => [`s${i + 1}`, { id: `s${i + 1}`, position: { x, y, z: 0 } }])),
      aretes: Object.fromEntries([0, 1, 2, 3].map((i) => [`e${i + 5}`, { id: `e${i + 5}`, a: `s${i + 1}`, b: `s${(i + 1) % 4 + 1}` }])),
      faces: { f9: { id: "f9", exterieur: ["s1", "s2", "s3", "s4"], trous: [], normale: { x: 0, y: 0, z: 1 } } }, courbes: {}, occurrences: {},
    },
    definitions: {}, prochainId: 10,
    ...(emplacement ? { annotations: { reglages: { emplacement } } } : {}),
  };
}

/** Planche située de deux contours, chacun dans son groupe : l'un verrouillé, l'autre masqué. Rien n'est à la racine. */
function groupee(emplacement) {
  const groupes = [["Pavillon groupé", planche(-10, -8, 10, 8), { verrouille: true }], ["Essai masqué", planche(0, 0, 5, 5), { masquee: true }]];
  return {
    ...planche(0, 0, 1, 1, emplacement),
    racine: {
      sommets: {}, aretes: {}, faces: {}, courbes: {},
      occurrences: Object.fromEntries(groupes.map(([, , etat], i) => [`o${i + 20}`, { id: `o${i + 20}`, definition: `d${i + 30}`, transformation: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], ...etat }])),
    },
    definitions: Object.fromEntries(groupes.map(([nom, { racine }], i) => [`d${i + 30}`, { id: `d${i + 30}`, nom, genre: "groupe", contenu: racine }])),
    prochainId: 40,
  };
}

async function passage(navigateur, langue, largeur) {
  const t = (fr, ...valeurs) => {
    const texte = langue === "en" ? EN[fr] : fr;
    assert.ok(texte, `Traduction absente : ${fr}`);
    return valeurs.reduce((s, v, i) => s.replace(`{${i}}`, v), texte);
  };
  const contexte = await navigateur.newContext({
    viewport: { width: largeur, height: largeur === 390 ? 844 : 900 }, hasTouch: largeur === 390, deviceScaleFactor: OUT ? 2 : 1,
    locale: langue === "en" ? "en-GB" : "fr-FR", serviceWorkers: "block",
  });
  const api = async (method, chemin, data, attendu = 200) => {
    const r = await contexte.request.fetch(BASE + chemin, { method, headers: { origin: BASE }, data });
    assert.equal(r.status(), attendu, `${method} ${chemin} : ${await r.text()}`);
    return r.json();
  };
  const compte = await inscrireAvecContexte(contexte.request, BASE, {
    email: `variantes-${langue}-${largeur}-${T}@example.com`, password: `${randomUUID()}Z1!`, displayName: "Recette",
  });
  assert.equal(compte.status, 201);

  // Préparation par l'API : zone d'étude, site, deux Planches et une étude qui retient la zone.
  const zone = await api("POST", "/geodata/api/zones", { nature: "zone", nom: "Zone d’étude témoin", provenance: "dessin", geometrie: rectangle(-30, -20, 30, 20) }, 201);
  const site = await api("POST", "/sites/api/sites", {
    fiche: { nom: "Site témoin" }, observations: { geographic: { longitude: LON, latitude: LAT, source: "recette" } },
  }, 201);
  const situee = { latitude: LAT, longitude: LON, nord: 0, nordStatut: "declaree" };
  for (const [id, nom, modele] of [["situee", "Pavillon situé", planche(-10, -8, 10, 8, situee)], ["sans-lieu", "Pavillon sans lieu", planche(0, 0, 10, 8)], ["groupee", "Étude groupée", groupee(situee)]]) {
    await api("PUT", `/sandbox/planches/${id}`, { nom, modele, versionBase: 0, operations: [] });
  }
  const nomEtude = "Étude des variantes";
  const etude = await api("POST", "/studio05/api/studies", {
    creationId: randomUUID(),
    configuration: {
      schema: "studio05-brouillon/1", cadre: { nom: nomEtude, territoire: "", question: "", scenario: "A", phase: "Opportunité" },
      revision: 0, references: [], poids: [0, 0, 0, 0], contraintes: true, mode: "Environnemental", vue: "Perspective",
      couleurs: { Bâti: "#000000", Végétation: "#111111", Eau: "#222222", Voirie: "#333333" }, recit: [],
    },
    selectionContexte: {
      site: { id: site.id, revision: String(site.revision) },
      zones: [{ role: "zone-etude", zone: { id: zone.id, revision: String(zone.revision) } }],
    },
  }, 201);
  const chemin = `/studio05/api/studies/${etude.id}`;

  const page = await contexte.newPage();
  const erreurs = [];
  page.on("pageerror", (e) => erreurs.push(e.message));
  await page.addInitScript((code) => localStorage.setItem("fadi.langue", code), langue);
  const module = page.locator(".analyse-sites");
  const variantes = module.getByTestId("studio05-variantes");
  const section = (titre) => module.locator("details.as-section-pliee").filter({ has: page.locator("summary").getByText(t(titre), { exact: true }) });
  const deplier = async (titre) => { if (await section(titre).getAttribute("open") === null) await section(titre).locator("summary").first().click(); };
  const photo = async (nom, cible) => {
    if (!OUT) return;
    // Le lien d'évitement et la barre du téléphone, fixes, passeraient devant une image plus haute que l'écran.
    await cible.screenshot({ path: `${OUT}/${nom}-${langue}-${largeur}.png`, style: ".fadi-skip, #fd-navigation-bas { visibility: hidden !important; }" });
  };
  const ouvrir = async () => {
    await page.goto(`${BASE}/studio/analyse-sites?onglet=cadrer`);
    const panneau = module.locator("summary").filter({ hasText: new RegExp(`^${t("Études")}`) }).locator("xpath=..");
    await panneau.locator("summary").first().click();
    const choisir = panneau.getByLabel(t("Choisir une étude"), { exact: true });
    await choisir.locator(`option[value="${etude.id}"]`).waitFor({ state: "attached" });
    await choisir.selectOption(etude.id);
    await Promise.all([
      page.waitForResponse((r) => new URL(r.url()).pathname === chemin && r.ok()),
      panneau.getByRole("button", { name: t("Ouvrir"), exact: true }).first().click(),
    ]);
    await module.locator('nav a[href*="onglet=comparer"]').click();
    await deplier("Variantes");
    await variantes.waitFor();
  };
  /** Résultats de mesure gardés en base, du plus ancien au plus récent. */
  const mesures = async () => (await sql.query(
    "SELECT id, methode, variante_id, variante_revision, resultat FROM studio05_resultats WHERE etude_id = $1 ORDER BY enregistre_le, id", [etude.id])).rows;
  /** Enregistre depuis la section des variantes et rend la comparaison scellée de la nouvelle révision. */
  const enregistrer = async (revision) => {
    const [reponse] = await Promise.all([
      page.waitForResponse((r) => new URL(r.url()).pathname === chemin && r.request().method() === "PUT"),
      variantes.getByRole("button", { name: t("Enregistrer"), exact: true }).click(),
    ]);
    assert.equal(reponse.status(), 200, await reponse.text());
    const lue = await api("GET", `${chemin}/versions/${revision}`);
    assert.equal(lue.revision, revision);
    assert.equal(lue.comparaison?.format, "studio.comparison-seal/1", JSON.stringify(lue.comparaison));
    return lue.comparaison;
  };
  const dessin = module.getByTestId("studio05-dessin-variante");
  const ouvrirDessin = async () => { await variantes.getByRole("button", { name: t("Dessiner une variante"), exact: true }).click(); await dessin.waitFor(); };
  const creer = async () => {
    const [reponse] = await Promise.all([
      page.waitForResponse((r) => new URL(r.url()).pathname === "/geodata/api/zones" && r.request().method() === "POST"),
      dessin.getByRole("button", { name: t("Créer la variante"), exact: true }).click(),
    ]);
    assert.equal(reponse.status(), 201);
    await dessin.waitFor({ state: "detached" });
    return reponse.json();
  };

  // 1. Dessin libre : quatre points posés dans le plan, le premier corrigé au clavier.
  await ouvrir();
  await ouvrirDessin();
  const valider = dessin.getByRole("button", { name: t("Créer la variante"), exact: true });
  await dessin.getByText(t("Posez au moins trois points."), { exact: true }).waitFor();
  assert.ok(await valider.isDisabled());
  const plan = dessin.locator("svg[role=img]");
  await plan.scrollIntoViewIfNeeded();
  const boite = await plan.boundingBox();
  const points = dessin.locator(".as-dessin-points li");
  // Du quart ouest au quart est de la zone, autour de son centre : la couche en couvre la moitié.
  let poses = 0;
  for (const [x, y] of [[0.3, 0.7], [0.7, 0.7], [0.7, 0.3], [0.3, 0.3]]) {
    await plan.click({ position: { x: x * boite.width, y: y * boite.height } });
    await points.nth(poses++).waitFor();
  }
  const champ = (i, nom) => points.nth(i).getByLabel(t(nom), { exact: true });
  await champ(0, "Est (m)").fill("-400");
  await dessin.getByText(t("Le contour sort de la zone d’étude."), { exact: true }).waitFor();
  const coins = [[-12, -10], [12, -10], [12, 10], [-12, 10]];
  for (const [i, [x, y]] of coins.entries()) { await champ(i, "Est (m)").fill(String(x)); await champ(i, "Nord (m)").fill(String(y)); }
  await dessin.getByText(t("Donnez un nom à la variante."), { exact: true }).waitFor();
  await dessin.getByLabel(t("Nom de la variante"), { exact: true }).fill("Variante dessinée");
  await dessin.getByText(t("Surface du contour : {0} m²", "480"), { exact: true }).waitFor();
  const affiche = await dessin.innerText() + (await dessin.locator("input").evaluateAll((l) => l.map((e) => e.value).join(" ")));
  assert.ok(!/30[.,]2|8[.,]8\d/.test(affiche), "Aucune coordonnée géographique n'est affichée.");
  await photo("1-dessin-libre", dessin);
  const dessinee = await creer();

  // 2. Contour repris d'une Planche : non évalué sans position, placé quand la Planche se situe.
  await ouvrirDessin();
  await dessin.getByRole("combobox", { name: t("Partir de"), exact: true }).selectOption("00");
  const source = dessin.getByRole("combobox", { name: t("Source"), exact: true });
  await source.locator('option[value="sans-lieu"]').waitFor({ state: "attached" });
  await source.selectOption("sans-lieu");
  await dessin.getByText(t("Repère du site non évalué : cette source ne déclare pas sa position. Renseignez l’Emplacement de la Planche."), { exact: true }).waitFor();
  assert.ok(await valider.isDisabled(), "Une source sans position ne crée rien.");
  await photo("2-source-non-evaluee", dessin);
  // Un contour placé dans un groupe verrouillé se lit ; celui d'un groupe masqué est refusé, avec son motif et son nom.
  const contour = dessin.getByRole("combobox", { name: t("Contour de la source"), exact: true });
  await source.selectOption("groupee");
  await contour.waitFor();
  assert.deepEqual(await contour.locator("option").allInnerTexts(), [t("Choisir un contour"), `${t("Contour {0} · {1} m²", "1", "320")} · Pavillon groupé`]);
  await contour.selectOption({ index: 1 });
  await dessin.getByText(t("Surface du contour : {0} m²", "320"), { exact: true }).waitFor();
  assert.equal(await dessin.locator('[data-refus-contours="masque"]').innerText(), `${t("Contours masqués dans la Planche, non proposés : {0}", "1").replace(" :", "\u00a0:")} (Essai masqué)`);
  assert.equal(await dessin.getByLabel(t("Nom de la variante"), { exact: true }).inputValue(), "Pavillon groupé");
  await photo("2b-contour-dans-un-groupe", dessin);
  await dessin.getByLabel(t("Nom de la variante"), { exact: true }).fill("");
  await source.selectOption("situee");
  await contour.waitFor();
  await contour.selectOption({ index: 1 });
  await dessin.getByText(`${t("Placé d’après l’Emplacement de la Planche, nord déclaré.")} ${t("Seuls les contours fermés et horizontaux sont lus.")}`, { exact: true }).waitFor();
  await dessin.getByText(t("Surface du contour : {0} m²", "320"), { exact: true }).waitFor();
  assert.equal(await dessin.getByLabel(t("Nom de la variante"), { exact: true }).inputValue(), "Pavillon situé");
  await photo("3-contour-de-planche", dessin);
  // Revenir à « Dessin libre » en gardant les points, ou corriger un point puis le remettre, garde la source du contour.
  const est = await champ(0, "Est (m)").inputValue();
  await champ(0, "Est (m)").fill("-9");
  await champ(0, "Est (m)").fill(est);
  await dessin.getByRole("combobox", { name: t("Partir de"), exact: true }).selectOption("");
  const reprise = await creer();
  assert.match(reprise.provenanceDetail, /^Studio 05, contour repris de « Pavillon situé », (?!.*modifié).+$/);
  assert.equal(dessinee.provenanceDetail, "Studio 05, dessin dans le repère de la zone d’étude");
  await page.waitForFunction((ids) => {
    const choisies = [...document.querySelectorAll(".as-variante-ligne select")].map((e) => e.value);
    return choisies.length === ids.length && choisies.every((v, i) => v === ids[i]);
  }, [dessinee.id, reprise.id]);

  // 3. Un critère mesuré : l'enregistrement mesure les deux variantes.
  await deplier("Critères et poids");
  const criteres = section("Critères et poids");
  await criteres.getByRole("button", { name: t("Ajouter un critère"), exact: true }).click();
  await criteres.getByLabel(t("Intitulé"), { exact: true }).fill("Végétation");
  await criteres.getByLabel(t("Poids, premier jeu (0 à 100)"), { exact: true }).fill("10");
  await criteres.getByRole("combobox", { name: t("Méthode"), exact: true }).selectOption({ index: 1 });
  const couche = criteres.getByRole("combobox", { name: t("Couche et version"), exact: true });
  await couche.locator(`option[value="cou_v${T}"]`).waitFor({ state: "attached" });
  await couche.selectOption(`cou_v${T}`);
  await criteres.getByRole("combobox", { name: t("Sens"), exact: true }).selectOption("maximiser");
  await criteres.getByLabel(t("Repère bas"), { exact: true }).fill("0");
  await criteres.getByLabel(t("Repère haut"), { exact: true }).fill("100");
  const avant = await enregistrer(2);
  const premieres = await mesures();
  assert.equal(premieres.length, 2);
  const valeurDe = (sceau, id) => sceau.preuves.find((p) => p.scenario.id === id).criteres[0];
  for (const { id } of [dessinee, reprise]) {
    assert.ok(Math.abs(valeurDe(avant, id).valeur - 50) < 0.1, JSON.stringify(valeurDe(avant, id)));
    assert.equal(valeurDe(avant, id).base.methode.revision, "1");
  }

  // 4. La variante dessinée est révisée dans GeoData : la mesure du jour la refuse, la révision gardée se remesure.
  const revisee = await api("PUT", `/geodata/api/zones/${dessinee.id}`, { revisionAttendue: dessinee.revision, geometrie: rectangle(-24, -10, 0, 10) });
  await ouvrir();
  const ligne = variantes.locator(".as-variante-ligne").first();
  await ligne.getByRole("button", { name: t("Prendre la révision {0}", String(revisee.revision)), exact: true }).waitFor();
  await photo("4-zone-revisee", variantes);
  await ligne.getByRole("button", { name: t("Mesurer la révision {0} gardée", String(dessinee.revision)), exact: true }).click();
  await ligne.getByText(t("Mesurée sur le contour de la révision {0}, gardé avec l’étude. La zone est maintenant à la révision {1}.", String(dessinee.revision), String(revisee.revision)), { exact: true }).waitFor();
  await photo("5-revision-gardee", variantes);
  const apres = await enregistrer(3);
  const refaite = valeurDe(apres, dessinee.id);
  assert.equal(refaite.base.methode.revision, "2");
  assert.equal(refaite.valeur, valeurDe(avant, dessinee.id).valeur, "Même contour, même couche : même valeur.");
  const secondes = (await mesures()).filter((r) => r.methode.endsWith("/2"));
  assert.equal(secondes.length, 2);
  const limitesDe = (id) => secondes.find((r) => r.variante_id === id).resultat.limites.join(" | ");
  assert.match(limitesDe(dessinee.id), new RegExp(`contour de la variante : révision ${dessinee.revision}, copie gardée avec l'étude`));
  assert.match(limitesDe(reprise.id), new RegExp(`contour de la variante : révision ${reprise.revision}, celle de la zone au moment de la mesure`));
  // L'aperçu arrive après les scores : les deux variantes sont dessinées, jamais dites indisponibles.
  await module.locator(".as-comparaison-figure.as-apercu svg[role='img']").nth(1).waitFor();
  await photo("6-comparaison", module.getByTestId("studio05-comparer-scores"));

  // 5. L'ancien résultat est intact, dans l'étude comme en base.
  assert.deepEqual((await api("GET", `${chemin}/versions/2`)).comparaison, avant);
  assert.deepEqual((await mesures()).filter((r) => r.methode.endsWith("/1")), premieres);

  const debord = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  assert.ok(debord <= 0, `Débordement horizontal de ${debord} px`);
  assert.deepEqual(erreurs, []);
  await contexte.close();
  console.log(`✓ ${langue} ${largeur} px : dessin, reprise d'une Planche, mesure, révision gardée remesurée, ancien résultat intact`);
}

const navigateur = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
try {
  for (const [langue, largeur] of OUT ? [["fr", 1280], ["fr", 390], ["en", 1280], ["en", 390]] : [["fr", 1280], ["en", 390]]) await passage(navigateur, langue, largeur);
} finally {
  await navigateur.close();
  await sql.end();
}
