#!/usr/bin/env node
/**
 * Estimation retirée, références relues à l'impression et explications d'Harmonie (STU-671, STU-674, STU-218), sur la vraie
 * API et sans réponse simulée. La zone d'étude estimée se retire quand la surface de la parcelle est enregistrée, reste
 * lisible et datée dans sa révision, et ne revient que sur demande. Le dossier imprimé dit quelle carte du récit ne se relit
 * plus. Harmonie reprend les seuls résultats affichés de Comparer, chacun avec son lien ; sans résultat, elle le dit.
 * Joué en français à 1280 px et en anglais à 390 px ; `ECRANS=tout` ajoute les deux autres combinaisons.
 * La base (`DATABASE_URL`, locale et jetable) reçoit deux couches fictives dans l'espace privé du compte de recette.
 *
 *   BASE_URL=http://localhost:3001 DATABASE_URL=postgresql://… OUT=atelier-captures/studio05-estimation-relecture \
 *     node apps/web/e2e/studio05-estimation-relecture.mjs
 */
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import pg from "pg";
import { inscrireAvecContexte } from "./lib-inscription.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/studio05-estimation-relecture";
const BASE_DE_DONNEES = process.env.DATABASE_URL ?? "";
if (!["localhost", "127.0.0.1"].includes(new URL(BASE_DE_DONNEES).hostname)) throw new Error("DATABASE_URL doit désigner une base locale jetable");
mkdirSync(OUT, { recursive: true });

const TEXTES = {
  fr: {
    ouvrir: "Ouvrir", revision: "Révision", imprimer: "Imprimer le dossier", enregistrer: "Enregistrer",
    estimee: "Zone d’étude estimée (contour indicatif du site, non cadastral)",
    conservee: (jour) => new RegExp(`^Zone d’étude estimée retenue dans cette révision, enregistrée le ${jour} : [\\d ]+ m²\\. Le site a changé depuis\\.$`),
    retiree: (r, jour) => `Estimation retirée : la zone d’étude estimée est remplacée par la donnée réelle. Elle reste lisible dans la révision ${r}, enregistrée le ${jour}.`,
    aReprendre: "La donnée réelle qui remplaçait l’estimation n’est plus là. Le site porte toujours son contour indicatif.",
    reprendre: "Reprendre l’estimation", reprise: "L’estimation sera reprise au prochain enregistrement.",
    perimee: "Référence périmée. La zone a changé depuis l’enregistrement de cette carte.",
    relu: /^Références relues à l’impression, le \d\d\.\d\d\.\d{4} à \d\d h \d\d\. 1 sur 2 ne se relit plus\.$/,
    nonRelu: "Les références du récit n’ont pas pu être relues. Rien n’est imprimé. Réessayez.",
    harmonie: "Explications Harmonie", aucun: "Aucun résultat à expliquer. Enregistrez au moins deux variantes mesurées sur une même base.",
    explications: [/^Variante est Rang 1 avec le premier jeu de poids, score .+\. Voir les scores$/,
      /^(?:Variante ouest · Variante est|Variante est · Variante ouest) Le critère qui les sépare le plus : Végétation fictive\. Écart au premier jeu : 60 % Voir la sensibilité$/,
      /^(?:Variante ouest · Variante est|Variante est · Variante ouest) Ordre inversé avec le second jeu de poids\. Voir la sensibilité$/],
  },
  en: {
    ouvrir: "Open", revision: "Revision", imprimer: "Print report", enregistrer: "Save",
    estimee: "Estimated study area (indicative site outline, not cadastral)",
    conservee: (jour) => new RegExp(`^Estimated study area used in this revision, saved on ${jour}: [\\d,]+ m²\\. The site has changed since\\.$`),
    retiree: (r, jour) => `Estimate withdrawn: the estimated study area is replaced by the actual data. It can still be read in revision ${r}, saved on ${jour}.`,
    aReprendre: "The actual data that replaced the estimate is no longer there. The site still has its indicative outline.",
    reprendre: "Use the estimate again", reprise: "The estimate will be used again at the next save.",
    perimee: "Outdated reference. The area has changed since this card was saved.",
    relu: /^References checked at printing, on \d\d\/\d\d\/\d{4} at \d\d:\d\d\. 1 of 2 can no longer be read\.$/,
    nonRelu: "The story references could not be checked. Nothing is printed. Try again.",
    harmonie: "Harmonie explanations", aucun: "No result to explain. Save at least two variants measured on a common basis.",
    explications: [/^Variante est Rank 1 with the first set of weights, score .+\. View scores$/,
      /^(?:Variante ouest · Variante est|Variante est · Variante ouest) The criterion that separates them most: Végétation fictive\. Difference with the first set: 60% View sensitivity$/,
      /^(?:Variante ouest · Variante est|Variante est · Variante ouest) Order reversed with the second set of weights\. View sensitivity$/],
  },
};
const carre = (x, y, l, h = l) => ({ type: "Polygon", coordinates: [[[x, y], [x + l, y], [x + l, y + h], [x, y + h], [x, y]]] });
const espaces = (t) => t.replace(/\s+/gu, " ").trim();
const ref = ({ id, revision }) => ({ id: String(id), revision: String(revision) });

const sql = new pg.Client({ connectionString: BASE_DE_DONNEES });
await sql.connect();
const navigateur = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });

/** Couche fictive publiée dans l'espace privé du compte, avec son emprise couverte. */
async function publierCouche(espace, id, titre, polygones) {
  const version = `${id}_v1`, couche = `${id}_c`;
  await sql.query("BEGIN");
  await sql.query("INSERT INTO geodata_sources (id, cle, espace_id, titre, producteur, theme, couverture) VALUES ($1, $1, $2, $3, 'Recette', 'recette', 'fictive')", [id, espace, titre]);
  await sql.query(`INSERT INTO geodata_versions (id, source_id, espace_id, libelle, empreinte, licence, attribution, droits, crs_source)
    VALUES ($1, $2, $3, 'v1', encode(sha256(convert_to($1::text, 'UTF8')), 'hex'), 'Recette', 'Recette', $4, 'EPSG:4326')`,
  [version, id, espace, JSON.stringify({ consultation: "autorise", stockage: "autorise", calcul: "autorise", affichage: "autorise" })]);
  await sql.query("INSERT INTO geodata_couches (id, version_id, titre, type_geometrie, proprietes_exposees, nombre_objets) VALUES ($1, $2, $3, 'polygone', '[]', $4)",
    [couche, version, titre, polygones.length]);
  for (const [i, p] of polygones.entries()) {
    await sql.query("INSERT INTO geodata_objets (couche_id, code, proprietes, geom) VALUES ($1, $2, '{}', ST_SetSRID(ST_GeomFromGeoJSON($3), 4326))", [couche, `o${i}`, JSON.stringify(p)]);
  }
  const { rows: [{ empreinte }] } = await sql.query(`UPDATE geodata_versions SET emprise_couverte = ST_Multi(ST_SetSRID(ST_GeomFromGeoJSON($2), 4326)),
    emprise_couverte_base = 'Emprise de recette', etat = 'publiee', publiee_le = clock_timestamp() WHERE id = $1 RETURNING empreinte`, [version, JSON.stringify(carre(0.99, 1.99, 0.04))]);
  await sql.query("COMMIT");
  return { id: couche, version, empreinte };
}

async function jouer(langue, largeur) {
  const T = TEXTES[langue], essai = randomUUID().slice(0, 8), anomalies = [];
  const contexte = await navigateur.newContext({ viewport: { width: largeur, height: 900 }, deviceScaleFactor: process.env.ECRANS === "tout" ? 2 : 1, serviceWorkers: "block",
    locale: langue === "fr" ? "fr-CH" : "en-GB" });
  assert.equal((await inscrireAvecContexte(contexte.request, BASE, { email: `estimation-${essai}@example.test`, password: randomBytes(18).toString("hex") })).status, 201);
  await contexte.addInitScript((l) => {
    localStorage.setItem("fadi.langue", l);
    // L'impression reste « ouverte » : la feuille se lit et se photographie, puis `afterprint` est envoyé par la recette.
    window.print = () => { window.impressions = (window.impressions ?? 0) + 1; };
  }, langue);
  const page = await contexte.newPage();
  page.setDefaultTimeout(15_000);
  page.on("pageerror", (e) => anomalies.push(e.message));
  page.on("response", (r) => { if (r.url().startsWith(BASE) && r.status() >= 400) anomalies.push(`${r.status()} ${r.request().method()} ${new URL(r.url()).pathname}`); });
  const api = async (methode, chemin, data, statut = 200) => {
    const r = await contexte.request.fetch(BASE + chemin, { method: methode, headers: { origin: BASE }, data });
    const texte = await r.text();
    assert.equal(r.status(), statut, `${methode} ${chemin} : ${texte.slice(0, 300)}`);
    return JSON.parse(texte);
  };
  const jour = new Intl.DateTimeFormat(langue === "fr" ? "fr-CH" : "en-GB", { timeZone: "Europe/Zurich", day: "2-digit", month: "2-digit", year: "numeric" });

  const module = page.locator(".analyse-sites");
  const brouillon = (nom, recit = []) => ({
    schema: "studio05-brouillon/1", cadre: { nom, territoire: "Territoire fictif", question: "Question fictive ?", scenario: "A", phase: "Opportunité" },
    revision: 0, references: [], poids: [0, 0, 0, 0], contraintes: true, mode: "Environnemental", vue: "Perspective",
    couleurs: { Bâti: "#c8c0b4", Végétation: "#a1b59a", Eau: "#b5d3d6", Voirie: "#e5e2db" }, recit,
  });
  const creer = (nom, selectionContexte, recit) => api("POST", "/studio05/api/studies", { creationId: randomUUID(), selectionContexte, configuration: brouillon(nom, recit) }, 201);
  const modifier = (id, expectedRevision, nom, selectionContexte, comparaison) => api("PUT", `/studio05/api/studies/${id}`,
    { requestId: randomUUID(), expectedRevision, selectionContexte, configuration: brouillon(nom), ...(comparaison ? { comparaison } : {}) });
  const ouvrir = async (nom, onglet, revision) => {
    await page.goto(BASE + "/studio/analyse-sites?onglet=cadrer");
    const etudes = page.locator("[data-etudes-section]");
    await etudes.locator(":scope > summary").click();
    await etudes.locator("select").locator("option").filter({ hasText: nom }).waitFor({ state: "attached" });
    await etudes.locator("select").selectOption({ label: nom });
    if (revision) {
      await etudes.getByLabel(T.revision, { exact: true }).fill(String(revision));
      await etudes.locator("fieldset").filter({ has: page.getByLabel(T.revision, { exact: true }) }).last().getByRole("button", { name: T.ouvrir, exact: true }).click();
    } else await etudes.getByRole("button", { name: T.ouvrir, exact: true }).first().click();
    await module.locator("header").getByText(nom, { exact: true }).waitFor();
    await module.locator(`nav a[href*="onglet=${onglet}"]`).click();
  };
  const capture = async (lieu, nomCapture) => {
    await page.setViewportSize({ width: largeur, height: 2600 });
    await page.evaluate(() => { document.activeElement?.blur?.(); window.scrollTo(0, 0); });
    await lieu.screenshot({ path: `${OUT}/${nomCapture}-${langue}-${largeur}.png` });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${nomCapture} : la page ne défile pas de côté`);
    await page.setViewportSize({ width: largeur, height: 900 });
  };
  const dossier = module.locator("article.as-paper").first();
  const estimation = dossier.locator("[data-estimation]");
  const lu = async (lieu) => espaces(await lieu.innerText());

  // --- STU-671 : le site n'a qu'un contour indicatif, puis la surface de sa parcelle, puis plus rien.
  const zoneSite = { anneau: carre(1, 2, 0.001).coordinates[0], provenance: "dessin" };
  const parcelle = { vertices: carre(1000, 1000, 20).coordinates[0].slice(0, 4), crs: "EPSG:26191", units: "m", officialArea: 400 };
  const fiche = { nom: "Site fictif" };
  let site = await api("POST", "/sites/api/sites", { fiche, zone: zoneSite }, 201);
  const sauverSite = async (parcelleLue) => {
    site = await api("PUT", `/sites/api/sites/${site.id}`, { revisionAttendue: site.revision, fiche, zone: zoneSite, parcelle: parcelleLue });
  };
  const nom = `Étude estimée ${essai}`;
  const selection = () => ({ site: ref(site), zones: [] });
  const { id } = await creer(nom, selection());
  const lire = (chemin = "") => api("GET", `/studio05/api/studies/${id}${chemin}`);
  const perimetres = async () => (await lire()).configuration.contexteSite.perimetres.map((p) => [p.role, p.estimee === true]);
  await ouvrir(nom, "livrer");
  await dossier.locator("strong").getByText(T.estimee, { exact: true }).waitFor();
  assert.equal(await estimation.count(), 0);

  await sauverSite(parcelle);
  await modifier(id, 1, nom, selection());
  assert.deepEqual(await perimetres(), [["parcelle-juridique", false]], "une seule surface : celle de la parcelle");
  const enregistreeLe = jour.format(new Date());
  await ouvrir(nom, "livrer");
  await estimation.waitFor();
  assert.equal(await lu(estimation), T.retiree(1, enregistreeLe));
  assert.equal(await dossier.getByText(T.estimee, { exact: true }).count(), 0);
  await capture(dossier, "1-estimation-retiree");

  await ouvrir(nom, "livrer", 1);
  await estimation.waitFor();
  assert.match((await lu(estimation)).replace(/(\d) (?=\d{3})/g, "$1"), T.conservee(enregistreeLe));
  await capture(dossier, "2-revision-de-l-estimation");

  // --- La surface est effacée : la personne reprend l'estimation, l'écran ne le fait jamais seul.
  await sauverSite(null);
  await modifier(id, 2, nom, selection());
  assert.deepEqual(await perimetres(), [], "l'estimation n'est pas revenue seule");
  await ouvrir(nom, "livrer");
  assert.equal(await lu(estimation), `${T.aReprendre} ${T.reprendre}`);
  await capture(dossier, "3-estimation-a-reprendre");
  await estimation.getByRole("button", { name: T.reprendre, exact: true }).click();
  await module.getByText(T.reprise, { exact: true }).waitFor();
  assert.deepEqual(await perimetres(), [], "rien n'est repris avant l'enregistrement");
  await module.locator('nav a[href*="onglet=cadrer"]').click();
  const etudes = page.locator("[data-etudes-section]");
  if (!await etudes.evaluate((d) => d.open)) await etudes.locator(":scope > summary").click();
  await Promise.all([
    page.waitForResponse((r) => r.request().method() === "PUT" && new URL(r.url()).pathname === `/studio05/api/studies/${id}` && r.ok()),
    etudes.getByRole("button", { name: T.enregistrer, exact: true }).click(),
  ]);
  assert.deepEqual(await perimetres(), [["zone-etude", true]]);
  // Une fois enregistrée, la reprise ne s'annonce plus et la zone estimée se lit dans le dossier.
  await module.locator('nav a[href*="onglet=livrer"]').click();
  await dossier.locator("strong").getByText(T.estimee, { exact: true }).waitFor();
  assert.equal(await module.getByText(T.reprise, { exact: true }).count(), 0, "la reprise faite ne s'annonce plus");
  assert.equal(await estimation.count(), 0);
  await modifier(id, 4, nom, selection());
  assert.deepEqual(await perimetres(), [["zone-etude", true]], "reprise une fois, elle reste");

  // Sans donnée réelle enregistrée avant, rien n'est « à reprendre » : le site a reçu son contour après l'étude.
  let nu = await api("POST", "/sites/api/sites", { fiche: { nom: "Site sans contour" } }, 201);
  const sansContour = await creer(`Étude sans contour ${essai}`, { site: ref(nu), zones: [] });
  nu = await api("PUT", `/sites/api/sites/${nu.id}`, { revisionAttendue: nu.revision, fiche: { nom: "Site sans contour" }, zone: zoneSite });
  assert.equal((await api("GET", `/studio05/api/studies/${sansContour.id}/versions/1`)).estimation ?? null, null);

  // --- STU-674 : deux cartes du récit, l'une dont la zone change après l'enregistrement.
  const zone = (nomZone, geometrie) => api("POST", "/geodata/api/zones", { nature: "zone", nom: nomZone, provenance: "dessin", geometrie }, 201);
  const [stable, changee] = [await zone("Zone stable", carre(1, 2, 0.01)), await zone("Zone changée", carre(1.02, 2, 0.01))];
  const carte = (idCarte, titre, z) => ({ format: "studio05-recit/2", id: idCarte, titre, legende: "Texte de la personne.", mode: "Territorial / SIG", vue: "Plan 2D",
    reference: { genre: "situation", zone: { id: z.id, revision: z.revision } } });
  const nomRecit = `Étude racontée ${essai}`;
  const racontee = await creer(nomRecit, { site: ref(site), zones: [] }, [carte("c-1", "Situation fictive 1", stable), carte("c-2", "Situation fictive 2", changee)]);
  await api("PUT", `/geodata/api/zones/${changee.id}`, { revisionAttendue: changee.revision, geometrie: carre(1.02, 2, 0.008) });
  await ouvrir(nomRecit, "livrer");
  const imprimer = module.getByRole("button", { name: T.imprimer, exact: true });
  const chemin = `/studio05/api/studies/${racontee.id}/relecture-impression/1`;
  await page.route((url) => url.pathname === chemin, (r) => r.abort(), { times: 1 });
  await imprimer.click();
  await module.getByRole("alert").getByText(T.nonRelu, { exact: true }).waitFor();
  assert.equal(await page.evaluate(() => window.impressions), undefined);
  await imprimer.click();
  await page.waitForFunction(() => window.impressions === 1);
  const feuille = module.locator("[data-impression-revision]");
  assert.deepEqual(await feuille.locator("[data-dossier-perimee]").evaluateAll((l) => l.map((e) => e.dataset.dossierPerimee)), ["c-2"]);
  assert.equal(await lu(feuille.locator("[data-dossier-perimee]")), T.perimee);
  assert.match(await lu(feuille.locator("[data-dossier-relu]")), T.relu);
  assert.equal(await feuille.locator("[data-dossier-carte]").count(), 2, "la carte périmée garde sa place");
  await capture(feuille, "4-dossier-relu");
  await page.evaluate(() => window.dispatchEvent(new Event("afterprint")));
  await feuille.waitFor({ state: "detached" });
  assert.equal(await module.locator("[data-dossier-relu]").count(), 0, "à l'écran, rien n'est affirmé d'une relecture");

  // --- STU-218 : sans résultat, Harmonie le dit ; avec, elle cite chaque résultat affiché.
  const [ouest, est] = [await zone("Variante ouest", carre(1, 2, 0.004)), await zone("Variante est", carre(1.005, 2, 0.004))];
  const { rows: [{ espace_id: espace }] } = await sql.query("SELECT espace_id FROM geodata_zones WHERE id = $1", [stable.id]);
  // Végétation : 20 % à l'ouest, 80 % à l'est. Bâti : 60 % à l'ouest, 10 % à l'est.
  const part = (x, p) => carre(x, 2, 0.004 * p, 0.004);
  const couches = [await publierCouche(espace, `vegetation_${essai}`, "Végétation fictive", [part(1, 0.2), part(1.005, 0.8)]),
    await publierCouche(espace, `bati_${essai}`, "Bâti fictif", [part(1, 0.6), part(1.005, 0.1)])];
  const nomCompare = `Étude comparée ${essai}`;
  const contexteCompare = { site: ref(site), zones: [{ role: "zone-etude", zone: ref(stable) }] };
  const comparee = await creer(nomCompare, contexteCompare);
  const harmonie = module.locator("details").filter({ has: page.locator(":scope > summary").getByText(T.harmonie, { exact: true }) }).last();
  const ouvrirHarmonie = async () => {
    await ouvrir(nomCompare, "comparer");
    await harmonie.locator(":scope > summary").click();
  };
  await ouvrirHarmonie();
  await harmonie.getByText(T.aucun, { exact: true }).waitFor();
  for (const variante of [ouest, est]) for (const couche of couches) {
    await api("POST", `/studio05/api/studies/${comparee.id}/versions/1/mesures-variantes`, { requeteId: randomUUID(), entrees: {
      perimetre: { id: stable.id, revision: stable.revision }, variante: { id: variante.id, revision: variante.revision }, couche } }, 201);
  }
  const criteres = couches.map(({ id: couche, empreinte }, i) => ({ id: `c${i + 1}`, intitule: ["Végétation fictive", "Bâti fictif"][i],
    definition: { id: `emprise-couche-sur-variante/1:${couche}`, revision: empreinte }, repere: { bas: 0, haut: 100, unite: "%", sens: "maximiser" } }));
  const profil = (idProfil, a, b) => ({ id: idProfil, poids: [{ critereId: "c1", points: a }, { critereId: "c2", points: b }] });
  await modifier(comparee.id, 1, nomCompare, contexteCompare, { format: "studio.comparison-intent/2", contraintes: [], criteres,
    variantes: [ouest, est].map((v) => ({ scenario: ref(v), definition: ref(v) })), profils: [profil("p1", 100, 0), profil("p2", 0, 100)] });
  await ouvrirHarmonie();
  const phrases = harmonie.locator("[data-explication]");
  await phrases.first().waitFor();
  const lues = await phrases.evaluateAll((l) => l.map((e) => e.innerText));
  assert.equal(lues.length, 3, lues.join("\n"));
  for (const [i, attendue] of T.explications.entries()) assert.match(espaces(lues[i]), attendue);
  await capture(harmonie, "5-harmonie");
  // Chaque lien mène à son résultat.
  for (const lien of await harmonie.locator("[data-explication] a").all()) {
    await lien.click();
    const cible = (await lien.getAttribute("href")).slice(1);
    assert.equal(await page.evaluate(() => document.activeElement?.id), cible);
  }

  // Seuls refus attendus : l'aperçu d'une publication impossible.
  assert.deepEqual(anomalies.filter((a) => !/^422 GET .*\/apercu-publication\//.test(a)), []);
  await contexte.close();
  console.log(`Estimation, relecture et Harmonie vérifiées (${langue}, ${largeur} px).`);
}

try {
  await jouer("fr", 1280);
  await jouer("en", 390);
  if (process.env.ECRANS === "tout") { await jouer("fr", 390); await jouer("en", 1280); }
} finally {
  await navigateur.close();
  await sql.end();
}
