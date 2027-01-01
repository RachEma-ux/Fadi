#!/usr/bin/env node
/**
 * STU-297, clause d'un règlement parmi les contraintes dures de Comparer, sur la vraie API et sans réponse simulée. Fadi dit
 * seulement si la clause touche la variante ; l'avis de la personne exige un motif, garde son auteur et sa date, et peut
 * écarter la variante. Il est montré à revoir quand la variante, puis le règlement, changent. Joué en français à 1280 px et
 * en anglais à 390 px ; `ECRANS=tout` ajoute les deux autres combinaisons.
 * La base (`DATABASE_URL`, locale et jetable) reçoit un règlement fictif dans l'espace privé du compte de recette.
 *
 *   BASE_URL=http://localhost:3001 DATABASE_URL=postgresql://… OUT=atelier-captures/studio05-clauses \
 *     node apps/web/e2e/studio05-clauses.mjs
 */
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import pg from "pg";
import { inscrireAvecContexte } from "./lib-inscription.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/studio05-clauses";
const BASE_DE_DONNEES = process.env.DATABASE_URL ?? "";
if (!["localhost", "127.0.0.1"].includes(new URL(BASE_DE_DONNEES).hostname)) throw new Error("DATABASE_URL doit désigner une base locale jetable");
mkdirSync(OUT, { recursive: true });

const TEXTES = {
  fr: {
    ouvrir: "Ouvrir", contraintes: "Contraintes dures", ajouter: "Ajouter une contrainte", type: "Type de contrainte", seuil: "Seuil mesuré", clause: "Clause d’un règlement",
    couche: "Couche documentaire", date: "Date d’examen", choix: "Clause", avis: "Votre avis", aExaminer: "À examiner", respectee: "Respectée", nonRespectee: "Non respectée",
    motif: "Motif de l’avis", manque: "Écrivez le motif de cet avis.", enregistrer: "Enregistrer", revoir: "Revoir cet avis",
    attendu: "La clause s’applique. Sans avis, la variante n’est pas classée.", demande: "Votre avis est demandé si la clause s’applique à cette variante.",
    sansObjet: "Sans objet", nonTouchee: "La clause ne touche pas cette variante.", aRevoir: "À revoir : la clause ou la variante a changé depuis cet avis.",
    remplacee: "La version de ce règlement a été remplacée ou retirée. Choisissez la version publiée : les avis déjà donnés seront à revoir.",
    reglement: "À revoir : le règlement a changé", ecartee: "Écartée par une contrainte", actuelle: "Comparer avec la zone actuelle", validite: (d) => `du ${d}, sans fin déclarée`, de: "Avis de", cite: (t) => `« ${t} »`,
    limite: "Fadi vérifie seulement si la clause touche la variante. Il ne juge jamais si elle est respectée.",
  },
  en: {
    ouvrir: "Open", contraintes: "Hard constraints", ajouter: "Add a constraint", type: "Constraint type", seuil: "Measured threshold", clause: "Regulation clause",
    couche: "Document layer", date: "Review date", choix: "Clause", avis: "Your opinion", aExaminer: "To review", respectee: "Met", nonRespectee: "Not met",
    motif: "Reason for the opinion", manque: "Write the reason for this opinion.", enregistrer: "Save", revoir: "Change this opinion",
    attendu: "The clause applies. Without an opinion, the variant is not ranked.", demande: "Your opinion is needed if the clause applies to this variant.",
    sansObjet: "Not applicable", nonTouchee: "The clause does not reach this variant.", aRevoir: "Needs review: the clause or the variant has changed since this opinion.",
    remplacee: "This version of the regulation has been replaced or withdrawn. Choose the published version: opinions already given will need review.",
    reglement: "Needs review: the regulation has changed", ecartee: "Ruled out by a constraint", actuelle: "Compare with the current area", validite: (d) => `from ${d}, no declared end`, de: "Opinion of", cite: (t) => `“${t}”`,
    limite: "Fadi only checks whether the clause reaches the variant. It never judges whether it is met.",
  },
};
const PERSONNE = "Personne témoin", CLAUSE = "Règlement fictif, article 12", MOTIF = "Motif de recette, sans valeur réglementaire.";
const CONSTAT = "Texte fictif de la clause 12.";
const carre = (x, y, d) => ({ type: "Polygon", coordinates: [[[x, y], [x + d, y], [x + d, y + d], [x, y + d], [x, y]]] });
const espaces = (t) => t.replace(/\s+/gu, " ").trim();

const sql = new pg.Client({ connectionString: BASE_DE_DONNEES });
await sql.connect();
const navigateur = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });

/** Publie une version du règlement fictif ; la source est créée avec la première. */
async function publierReglement(espace, source, libelle, constat) {
  const version = `${source}_${libelle}`, couche = `${version}_c`;
  await sql.query("BEGIN");
  await sql.query(`INSERT INTO geodata_sources (id, cle, espace_id, titre, producteur, theme, couverture)
    VALUES ($1, $1, $2, 'Règlement fictif', 'Recette', 'recette', 'fictive') ON CONFLICT (id) DO NOTHING`, [source, espace]);
  await sql.query(`INSERT INTO geodata_versions (id, source_id, espace_id, libelle, empreinte, licence, attribution, droits, crs_source)
    VALUES ($1, $2, $3, $4, encode(sha256(convert_to($1::text, 'UTF8')), 'hex'), 'Recette', 'Recette', $5, 'EPSG:4326')`,
  [version, source, espace, libelle, JSON.stringify({ consultation: "autorise", stockage: "autorise", calcul: "autorise" })]);
  await sql.query("INSERT INTO geodata_couches (id, version_id, titre, type_geometrie, proprietes_exposees, nombre_objets) VALUES ($1, $2, 'Zonage fictif', 'polygone', $3, 1)",
    [couche, version, JSON.stringify(["studio05_nature", "document", "repere_document", "constat", "juridiction", "debut_validite", "fin_validite"])]);
  await sql.query("INSERT INTO geodata_objets (couche_id, code, proprietes, geom) VALUES ($1, 'c12', $2, ST_SetSRID(ST_GeomFromGeoJSON($3), 4326))",
    [couche, JSON.stringify({ studio05_nature: "clause", document: "Règlement fictif", repere_document: "article 12", constat, juridiction: "Périmètre fictif", debut_validite: "2025-01-01" }),
      JSON.stringify(carre(1, 2, 0.004))]);
  await sql.query("UPDATE geodata_versions SET etat = 'publiee', publiee_le = now() WHERE id = $1", [version]);
  await sql.query("COMMIT");
  return couche;
}

async function jouer(langue, largeur) {
  const T = TEXTES[langue], essai = randomUUID().slice(0, 8), email = `clauses-${essai}@example.test`, anomalies = [];
  const contexte = await navigateur.newContext({ viewport: { width: largeur, height: 900 }, deviceScaleFactor: process.env.ECRANS === "tout" ? 2 : 1, serviceWorkers: "block",
    locale: langue === "fr" ? "fr-CH" : "en-GB" });
  assert.equal((await inscrireAvecContexte(contexte.request, BASE, { email, password: randomBytes(18).toString("hex") })).status, 201);
  await sql.query("UPDATE users SET display_name = $1 WHERE email = $2", [PERSONNE, email]);
  await contexte.addInitScript((l) => localStorage.setItem("fadi.langue", l), langue);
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

  // --- Une zone d'étude, deux variantes : la clause touche la première, pas la seconde.
  const zone = (nom, geometrie) => api("POST", "/geodata/api/zones", { nature: "zone", nom, provenance: "dessin", geometrie }, 201);
  const etudiee = await zone("Zone fictive", carre(1, 2, 0.01));
  const ouest = await zone("Variante ouest", carre(1.001, 2.001, 0.002)), est = await zone("Variante est", carre(1.006, 2.006, 0.002));
  const { rows: [{ espace_id: espace }] } = await sql.query("SELECT espace_id FROM geodata_zones WHERE id = $1", [etudiee.id]);
  const source = `clauses_${essai}`;
  const premiere = await publierReglement(espace, source, "v1", CONSTAT);
  const ref = ({ id, revision }) => ({ id: String(id), revision: String(revision) });
  const site = await api("POST", "/sites/api/sites", { fiche: { nom: "Site fictif" },
    parcelle: { vertices: carre(1000, 1000, 20).coordinates[0].slice(0, 4), crs: "EPSG:26191", units: "m", officialArea: 400 } }, 201);
  const nom = `Étude fictive ${essai}`;
  const { id } = await api("POST", "/studio05/api/studies", {
    creationId: randomUUID(), selectionContexte: { site: ref(site), zones: [{ role: "zone-etude", zone: ref(etudiee) }] },
    comparaison: { format: "studio.comparison-intent/2", variantes: [ouest, est].map((z) => ({ scenario: ref(z), definition: ref(z) })), contraintes: [], criteres: [], profils: [] },
    configuration: {
      schema: "studio05-brouillon/1", cadre: { nom, territoire: "Territoire fictif", question: "Question fictive ?", scenario: "A", phase: "Opportunité" },
      revision: 0, references: [], poids: [0, 0, 0, 0], contraintes: true, mode: "Environnemental", vue: "Perspective",
      couleurs: { Bâti: "#c8c0b4", Végétation: "#a1b59a", Eau: "#b5d3d6", Voirie: "#e5e2db" }, recit: [],
    },
  }, 201);
  const lire = async () => (await api("GET", `/studio05/api/studies/${id}`)).comparaison;

  const module = page.locator(".analyse-sites");
  const section = module.locator("details").filter({ has: page.locator(":scope > summary h2, :scope > summary").getByText(T.contraintes, { exact: true }) }).first();
  const varianteA = section.locator('[data-studio-clause-variante="A"]'), varianteB = section.locator('[data-studio-clause-variante="B"]');
  const comparer = async () => {
    await page.goto(BASE + "/studio/analyse-sites?onglet=cadrer");
    const etudes = page.locator("[data-etudes-section]");
    await etudes.locator(":scope > summary").click();
    await etudes.locator("select").locator("option").filter({ hasText: nom }).waitFor({ state: "attached" });
    await etudes.locator("select").selectOption({ label: nom });
    await etudes.getByRole("button", { name: T.ouvrir, exact: true }).first().click();
    await module.locator("header").getByText(nom, { exact: true }).waitFor();
    await module.locator('nav a[href*="onglet=comparer"]').click();
    await section.locator(":scope > summary").click();
  };
  const deplier = async () => {
    if (!await section.evaluate((d) => d.open)) await section.locator(":scope > summary").click();
    const plie = section.locator("details").first();
    await plie.waitFor();
    if (!await plie.evaluate((d) => d.open)) await plie.locator(":scope > summary").click();
  };
  const capture = async (nomCapture) => {
    await page.setViewportSize({ width: largeur, height: 2600 });
    await page.evaluate(() => { document.activeElement?.blur?.(); window.scrollTo(0, 0); });
    await section.screenshot({ path: `${OUT}/${nomCapture}-${langue}-${largeur}.png` });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${nomCapture} : la page ne défile pas de côté`);
    await page.setViewportSize({ width: largeur, height: 900 });
  };
  const contient = async (lieu, texte) => {
    await assert.doesNotReject(async () => {
      for (let i = 0; i < 60; i++) {
        if (espaces(await lieu.innerText()).includes(texte)) return;
        await page.waitForTimeout(100);
      }
      throw new Error(espaces(await lieu.innerText()));
    }, `« ${texte} » absent`);
  };
  const enregistrer = async () => {
    await Promise.all([
      page.waitForResponse((r) => r.request().method() === "PUT" && new URL(r.url()).pathname === `/studio05/api/studies/${id}` && r.ok()),
      section.getByRole("button", { name: T.enregistrer, exact: true }).click(),
    ]);
    // La révision créée est relue : la contrainte se replie, comme un seuil.
    await section.locator("details:not([open])").first().waitFor();
    await deplier();
  };

  // --- Choisir la clause : aucun avis proposé, un motif vide n'enregistre rien.
  await comparer();
  await section.getByRole("button", { name: T.ajouter, exact: true }).click();
  await deplier();
  const type = section.getByRole("combobox", { name: T.type, exact: true });
  await type.waitFor();
  assert.deepEqual(await type.locator("option").allTextContents(), [T.seuil, T.clause]);
  await type.selectOption({ label: T.clause });
  assert.match(await section.getByLabel(T.date, { exact: true }).inputValue(), /^\d{4}-\d\d-\d\d$/);
  await section.getByRole("combobox", { name: T.couche, exact: true }).selectOption(premiere);
  await section.getByRole("combobox", { name: T.choix, exact: true }).selectOption({ label: CLAUSE });
  for (const texte of [CLAUSE, T.cite(CONSTAT), "Périmètre fictif", T.validite(langue === "fr" ? "01.01.2025" : "01/01/2025"), "Zonage fictif, v1", T.limite]) await contient(section, texte);
  for (const variante of [varianteA, varianteB]) {
    await contient(variante, T.demande);
    assert.equal(await variante.getByRole("combobox", { name: T.avis, exact: true }).inputValue(), "");
    assert.equal(await variante.getByLabel(T.motif, { exact: true }).count(), 0);
  }
  await enregistrer();
  await contient(varianteA, T.attendu);
  await contient(varianteB, T.sansObjet);
  assert.equal(await varianteB.getByRole("combobox").count(), 0);
  await capture("1-sans-avis");

  const versions = async () => (await api("GET", `/studio05/api/studies/${id}`)).revision;
  const avant = await versions();
  await varianteA.getByRole("combobox", { name: T.avis, exact: true }).selectOption({ label: T.nonRespectee });
  await contient(varianteA, T.manque);
  assert.equal(await section.getByRole("button", { name: T.enregistrer, exact: true }).isDisabled(), true);
  await varianteA.getByLabel(T.motif, { exact: true }).fill("   ");
  await contient(varianteA, T.manque);
  await capture("2-motif-manquant");
  assert.equal(await versions(), avant);

  // --- L'avis motivé écarte la variante, avec son auteur et sa date ; l'autre reste sans objet.
  await varianteA.getByLabel(T.motif, { exact: true }).fill(MOTIF);
  await enregistrer();
  await varianteA.locator('[data-etat="echouee"]').getByText(T.nonRespectee, { exact: true }).waitFor();
  const jour = new Intl.DateTimeFormat(langue === "fr" ? "fr-CH" : "en-GB", { timeZone: "Europe/Zurich", day: "2-digit", month: "2-digit", year: "numeric" });
  const signature = (le) => `${T.de} ${PERSONNE}, ${jour.format(new Date(le))}`;
  const preuve = async () => (await lire()).preuves[0].contraintes[0];
  const signe = (await preuve()).avis;
  assert.deepEqual([signe.avis, signe.motif, signe.nom, signe.version], ["non_respectee", MOTIF, PERSONNE, `${source}_v1`]);
  await contient(varianteA, signature(signe.le));
  await contient(varianteA, T.cite(MOTIF));
  await contient(varianteB, T.nonTouchee);
  await contient(module.locator(".as-comparaison-carte").first(), T.ecartee);
  assert.deepEqual((await lire()).evaluation.variantes.map(({ etat }) => etat === "ecartee"), [true, false]);
  await capture("3-avis-enregistre");

  // --- La variante change : l'avis reste montré, à revoir, et n'écarte plus rien tant qu'il n'est pas redonné.
  await api("PUT", `/geodata/api/zones/${ouest.id}`, { revisionAttendue: ouest.revision, geometrie: carre(1.001, 2.001, 0.0025) });
  await comparer();
  await deplier();
  await contient(varianteA, T.aRevoir);
  assert.deepEqual([await varianteA.locator("[data-etat]").count(), await varianteA.getByRole("combobox").count()], [0, 0]);
  await module.getByRole("button", { name: T.actuelle, exact: true }).click();
  await contient(module.locator(".as-comparaison-carte").first(), langue === "fr" ? "Une contrainte dure reste non évaluée." : "A hard constraint");
  await deplier();
  for (const texte of [T.aRevoir, T.nonRespectee, signature(signe.le), T.cite(MOTIF)]) await contient(varianteA, texte);
  assert.equal(await varianteA.getByRole("combobox", { name: T.avis, exact: true }).inputValue(), "");
  assert.deepEqual([(await preuve()).etat, (await preuve()).motif, (await preuve()).avis.le], ["non_evaluee", "avis_a_revoir", signe.le]);
  await capture("4-variante-changee");
  await varianteA.getByRole("combobox", { name: T.avis, exact: true }).selectOption({ label: T.respectee });
  await varianteA.getByLabel(T.motif, { exact: true }).fill(MOTIF);
  await enregistrer();
  await varianteA.locator('[data-etat="satisfaite"]').getByText(T.respectee, { exact: true }).waitFor();
  assert.notEqual((await preuve()).avis.le, signe.le);

  // --- « Revoir cet avis » rouvre la saisie avec l'avis en place, et n'écrit rien.
  await varianteA.getByRole("button", { name: T.revoir, exact: true }).click();
  assert.equal(await varianteA.getByLabel(T.motif, { exact: true }).inputValue(), MOTIF);

  // --- Le règlement change : la version choisie est dite remplacée ; l'avis donné pour l'ancienne reste à revoir.
  const seconde = await publierReglement(espace, source, "v2", "Texte fictif modifié de la clause 12.");
  await comparer();
  await deplier();
  await contient(section, T.remplacee);
  await contient(varianteA, T.aRevoir);
  assert.equal(await varianteA.locator("[data-etat]").count(), 0);
  // Chaque carte garde le résultat enregistré, marqué à revoir.
  for (const carte of await module.locator(".as-comparaison-carte").all()) await contient(carte, T.reglement);
  await module.locator(".as-comparaison-cartes").screenshot({ path: `${OUT}/7-cartes-a-revoir-${langue}-${largeur}.png` });
  // Le résumé, lu section repliée, ne garde pas la conclusion d'avant.
  await contient(section.locator(":scope > summary"), langue === "fr" ? "Non évaluées : 1" : "Not evaluated: 1");
  await capture("5-reglement-remplace");
  await section.getByRole("combobox", { name: T.couche, exact: true }).selectOption(seconde);
  await section.getByRole("combobox", { name: T.choix, exact: true }).selectOption({ label: CLAUSE });
  await contient(varianteA, T.aRevoir);
  await enregistrer();
  await contient(varianteA, T.aRevoir);
  assert.ok(!espaces(await module.locator(".as-comparaison-cartes").innerText()).includes(T.reglement), "Enregistrée avec la version publiée, la carte n'est plus marquée.");
  assert.deepEqual([(await preuve()).etat, (await preuve()).motif, (await preuve()).avis.version], ["non_evaluee", "avis_a_revoir", `${source}_v1`]);
  await capture("6-clause-changee");

  assert.deepEqual(anomalies, []);
  await contexte.close();
  console.log(`✓ clause d'un règlement : ${langue} ${largeur}`);
}

try {
  const combinaisons = process.env.ECRANS === "tout" ? [["fr", 1280], ["en", 390], ["fr", 390], ["en", 1280]] : [["fr", 1280], ["en", 390]];
  for (const [langue, largeur] of combinaisons) await jouer(langue, largeur);
} finally {
  await navigateur.close();
  await sql.end();
}
