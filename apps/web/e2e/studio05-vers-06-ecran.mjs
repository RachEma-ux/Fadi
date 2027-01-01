#!/usr/bin/env node
/**
 * QA-29, écrans, sur la vraie API et sans réponse simulée : envoyer les mesures d'une publication depuis Livrer (Studio 05),
 * les reprendre dans un poste d'Analyser (Studio 06), adopter une nouvelle révision, revenir à la valeur d'avant, puis lire
 * une source retirée et une transmission empêchée. Joué en français à 1280 px et en anglais à 390 px ; `ECRANS=tout` y
 * ajoute les deux autres combinaisons (captures).
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/studio05-vers-06-ecran node apps/web/e2e/studio05-vers-06-ecran.mjs
 */
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { appelant, creerEconomique, documentEconomique, etudeDeSitePubliee } from "./lib-envoi-mesures.mjs";
import { inscrireDansLaPage } from "./lib-inscription.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/studio05-vers-06-ecran";
mkdirSync(OUT, { recursive: true });

const TEXTES = {
  fr: {
    parcours: "Parcours : non proposée", nonEnvoyee: (r) => `Studio 06 : révision ${r} non envoyée`, recue: (r) => `Studio 06 : révision ${r} reçue`,
    sansEtude: "Studio 06 : aucune étude à choisir", privee: "Les mesures de cette couche partent, la couche reste privée.", part: /^Partent : /,
    aReprendre: "1 mesure à reprendre", reprise: "1 mesure reprise", aMettreAJour: "1 poste à mettre à jour", retiree: "Source retirée, 1 poste concerné",
    adopter: (v) => `Adopter ${v}`, revenir: (v) => `Revenir à ${v}`, annuler: "Annuler la reprise", etude: "Coût du site, exemple fictif", proposer: "Proposer au Parcours",
    refus: /^Étude archivée, transmission impossible/, quoiFaire: /Remplacez la quantité dans Analyser/, suspendue: /^Suspendue : étude archivée, .*La demande et ses dates restent/, locale: "fr-FR",
    autre: "Variante du site, exemple fictif", resumeDifferentes: "Studio 06 : révisions différentes selon l’étude", revision: (r) => `Révision ${r},`,
    differentes: "Vos études économiques n’ont pas toutes la même révision de cette étude de site.",
    unites: /^Les unités diffèrent : la quantité vient de Studio 05 en m², le prix porte sur m³\. Rien n’est converti\./,
  },
  en: {
    parcours: "Journey: not proposed", nonEnvoyee: (r) => `Studio 06: revision ${r} not sent`, recue: (r) => `Studio 06: revision ${r} received`,
    sansEtude: "Studio 06: no study to choose", privee: "This layer’s measurements are sent; the layer stays private.", part: /^Sent: /,
    aReprendre: "1 measurement to take over", reprise: "1 measurement taken over", aMettreAJour: "1 item to update", retiree: "Source withdrawn, 1 item affected",
    adopter: (v) => `Adopt ${v}`, revenir: (v) => `Go back to ${v}`, annuler: "Undo the takeover", etude: "Site cost, fictitious example", proposer: "Propose to the Journey",
    refus: /^Study archived, transmission not possible/, quoiFaire: /Replace the quantity in Analyse/, suspendue: /^Suspended: study archived, .*The request and its dates stay/, locale: "en-US",
    autre: "Site variant, fictitious example", resumeDifferentes: "Studio 06: revisions differ between studies", revision: (r) => `Revision ${r},`,
    differentes: "Your economic studies do not all have the same revision of this site study.",
    unites: /^The units differ: the quantity comes from Studio 05 in m², the price is per m³\. Nothing is converted\./,
  },
};
const espaces = (t) => t.replace(/\s+/g, " ").trim();

const navigateur = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });

async function jouer(langue, largeur) {
  const T = TEXTES[langue];
  const contexte = await navigateur.newContext({ viewport: { width: largeur, height: 900 }, deviceScaleFactor: process.env.ECRANS === "tout" ? 2 : 1, serviceWorkers: "block" });
  const page = await contexte.newPage();
  const anomalies = [];
  page.on("pageerror", (e) => anomalies.push("page : " + e.message));
  await inscrireDansLaPage(page, `ecran-${langue}-${largeur}-${Date.now().toString(36)}@example.test`, randomBytes(18).toString("hex"), BASE);
  await page.waitForURL(/\/(accueil|projets)/);
  page.on("response", (r) => { if (r.url().startsWith(BASE) && r.status() >= 400) anomalies.push(`${r.status()} ${r.request().method()} ${new URL(r.url()).pathname}`); });
  await contexte.addInitScript((l) => localStorage.setItem("fadi.langue", l), langue);
  const api = appelant(page, BASE);
  const surface = (v) => (Math.round(v * 100) / 100).toLocaleString(T.locale) + "\u00a0m²";
  const capture = async (nom, bloc) => {
    // Écran haut le temps de la capture : ni barre du bas ni lien d'évitement par-dessus le bloc.
    await page.setViewportSize({ width: largeur, height: 2600 });
    await page.evaluate(() => { document.activeElement?.blur?.(); window.scrollTo(0, 0); });
    await bloc.screenshot({ path: `${OUT}/${nom}-${langue}-${largeur}.png` });
    await page.setViewportSize({ width: largeur, height: 900 });
  };
  const sansDebordement = async (nom) => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${nom} : la page ne défile pas de côté`);

  const site = await etudeDeSitePubliee(api, `QA29-${langue.toUpperCase()}`);
  const p1 = await site.publier(0);
  const module05 = page.locator(".analyse-sites");
  const destinataires = module05.locator('details[data-livrer-section="destinataires"]');
  const resume05 = async () => espaces(await destinataires.locator(".as-section-ligne").innerText());
  /** Ouvre l'étude de site depuis la liste de Cadrer, puis Livrer. */
  const livrer = async () => {
    await page.goto(BASE + "/studio/analyse-sites?onglet=cadrer");
    const etudes = module05.locator("[data-etudes-section]");
    await etudes.locator(":scope > summary").click();
    const choix = etudes.locator("select");
    await choix.locator("option").filter({ hasText: "Étude de site fictive" }).waitFor({ state: "attached" });
    await choix.selectOption({ label: "Étude de site fictive" });
    await etudes.getByRole("button", { name: langue === "fr" ? "Ouvrir" : "Open", exact: true }).first().click();
    await module05.locator("header").getByText("Étude de site fictive", { exact: true }).waitFor();
    await module05.locator('nav a[href*="onglet=livrer"]').click();
    await destinataires.waitFor();
  };
  const ouvrir = async (section) => { if (!await section.evaluate((d) => d.open)) await section.locator(":scope > summary").click(); };

  // --- Aucune étude économique du projet : l'écran le dit et mène à Studio 06.
  await livrer();
  assert.equal(await destinataires.evaluate((d) => d.open), false, "pliée par défaut");
  assert.equal(await resume05(), `${T.parcours}. ${T.sansEtude}.`);
  await ouvrir(destinataires);
  await capture("05-E-sans-etude", destinataires);

  // --- Avant l'envoi : ce qui part et la règle de la couche personnelle, au-dessus du bouton.
  const document = documentEconomique(site.projet.id, T.etude);
  const etude = await creerEconomique(api, document);
  await livrer();
  assert.equal(await resume05(), `${T.parcours}. ${T.nonEnvoyee(p1.revision)}.`);
  assert.equal(await destinataires.evaluate((d) => d.open), false, "une première remise n'ouvre rien");
  await ouvrir(destinataires);
  const envoi = destinataires.locator("[data-livrer-envoi]");
  const geste = envoi.locator("[data-livrer-envoi-geste]");
  const haut = async (l) => (await l.boundingBox()).y;
  assert.ok(await haut(envoi.getByText(T.privee, { exact: true })) < await haut(geste), "la couche reste privée : dit avant le geste");
  assert.ok(await haut(envoi.getByText(T.part)) < await haut(geste), "ce qui part : dit avant le geste");
  await destinataires.getByRole("button", { name: T.proposer, exact: true }).waitFor();
  const caseConclusion = destinataires.locator("label.as-case");
  const [cadre, coche] = [await caseConclusion.boundingBox(), await caseConclusion.locator("input").boundingBox()];
  assert.ok(cadre.height >= 44 && cadre.height < 60 && coche.x - cadre.x < 2, `case et libellé sur une ligne, à gauche, 44 px : ${JSON.stringify([cadre, coche])}`);
  await sansDebordement("Livrer");
  await capture("05-A-non-envoyee", destinataires);

  // --- Envoi : la section reste ouverte sur le reçu.
  await geste.click();
  await destinataires.locator('[data-livrer-envoi="recue"]').waitFor();
  assert.equal(await destinataires.evaluate((d) => d.open), true);
  assert.equal(await resume05(), `${T.parcours}. ${T.recue(p1.revision)}.`);
  await capture("05-B-recue", destinataires);

  // --- Studio 06 : section pliée, puis reprise dans un poste au m². Rien n'est entré avant le geste.
  await envoi.locator(`a[href$="?etude=${etude}"]`).click();
  const analyser = async () => {
    await page.locator('[data-studio-economie-onglet="analyser"]').click();
    await mesures.waitFor();
  };
  const mesures = page.locator("[data-studio-mesures-recues]");
  const sectionMesures = mesures.locator("details");
  const resume06 = async () => espaces(await mesures.locator(".as-section-ligne").innerText());
  const ouverte = (n) => page.locator('[data-studio-economie-mode="enregistree"]').filter({ hasText: new RegExp(`\\b${n}$`) }).waitFor();
  await ouverte(1);
  await analyser();
  assert.equal(await sectionMesures.evaluate((d) => d.open), false, "pliée par défaut");
  assert.equal(await resume06(), T.aReprendre);
  await capture("06-A-pliee", mesures);
  await ouvrir(sectionMesures);
  assert.doesNotMatch(await mesures.innerText(), langue === "en" ? /[Mm]esure descriptive|période déclarée/ : /Descriptive/, "limites dans la langue de l'écran");
  await capture("06-B-mesures", mesures);
  const v1 = p1.emprise;
  assert.ok((await mesures.innerText()).includes(surface(v1)), "valeur et unité insécables");
  await mesures.locator("[data-studio-mesure-reprendre]").click();
  assert.deepEqual(await mesures.locator("[data-studio-mesure-poste] option").allInnerTexts(), ["Aménagement"], "ni le poste au m³ ni le forfait");
  assert.match(espaces(await mesures.locator("[data-studio-mesure-unites]").innerText()), /m² .*Terrassement.*\(m³\)|m²; .*Terrassement.*\(m³\)/, "le poste au m³ est nommé avec son unité");
  await sansDebordement("Analyser");
  await capture("06-C-reprise", mesures);
  await mesures.locator("[data-studio-mesure-confirmer]").click();
  const poste = page.locator('[data-studio-poste="p1"]');
  const postes = page.locator("[data-studio-estimation] details").first();
  await ouvrir(postes);
  await poste.locator('[data-studio-poste-mesure="p1"]').waitFor();
  assert.equal(await resume06(), T.reprise);
  // Annuler la reprise rend le poste tel qu'il était ; elle se refait.
  await mesures.getByRole("button", { name: T.annuler, exact: true }).click();
  await poste.locator('[data-studio-poste-mesure="p1"]').waitFor({ state: "detached" });
  assert.equal(await resume06(), T.aReprendre);
  await mesures.locator("[data-studio-mesure-reprendre]").click();
  await mesures.locator("[data-studio-mesure-confirmer]").click();
  // Renommer le poste garde la quantité et son origine.
  await page.locator('[data-studio-poste-modifier="p1"]').click();
  const formulaire = page.locator('[data-studio-poste-formulaire="p1"]');
  await formulaire.locator("input").first().fill("Démolition");
  // Un prix au m³ ne reçoit pas une mesure en m² : le bouton est inactif, avec son motif, avant tout clic.
  const unitePrix = formulaire.locator("fieldset.studio-economie-valeur:not([data-studio-valeur-conservee]) input").nth(1);
  const appliquer = formulaire.locator("[data-studio-poste-appliquer]");
  assert.equal(await unitePrix.inputValue(), "XTS/m²", "l'unité du prix se lit avec son exposant");
  assert.match(espaces(await formulaire.locator("[data-studio-valeur-conservee]").innerText()), /\d m² /);
  for (const saisie of ["XTS/m3", "XTS/m³"]) {
    await unitePrix.fill(saisie);
    assert.match(espaces(await formulaire.locator("[data-studio-poste-unites]").innerText()), T.unites);
    assert.equal(await appliquer.isDisabled(), true, "inactif tant que les unités diffèrent");
  }
  await capture("06-C3-unites-differentes", formulaire);
  await unitePrix.fill("XTS/m²");
  assert.equal(await appliquer.isDisabled(), false);
  await formulaire.locator("[data-studio-poste-appliquer]").click();
  await poste.getByText("Démolition", { exact: true }).waitFor();
  await poste.locator('[data-studio-poste-mesure="p1"]').waitFor();
  const enregistrer = async (n) => { await page.locator("[data-studio-etude-enregistrer]").click(); await ouverte(n); };
  await enregistrer(2);
  const quantite = async () => (await api("GET", `/studio06/api/etudes/${etude}`)).etude.scenarios[0].postes[0].valorisation.quantite.valeur;
  assert.equal(await quantite(), v1, "valeur de la mesure, sans arrondi");
  assert.equal((await api("GET", `/studio06/api/etudes/${etude}`)).etude.scenarios[0].postes[0].valorisation.prixUnitaire.unite, "XTS/m2", "l'unité enregistrée ne change pas");

  // --- Nouvelle révision du site : Destinataires s'ouvre d'elle-même, le bouton nomme la révision.
  const p2 = await site.publier(1);
  await livrer();
  await destinataires.locator('[data-livrer-envoi="nouvelle-revision"]').waitFor();
  assert.equal(await destinataires.evaluate((d) => d.open), true, "ouverte : révision non envoyée après une première remise");
  assert.equal(await resume05(), `${T.parcours}. ${T.nonEnvoyee(p2.revision)}.`);
  await capture("05-C-nouvelle-revision", destinataires);
  await geste.click();
  await destinataires.locator('[data-livrer-envoi="recue"]').waitFor();
  assert.equal(await destinataires.locator("[data-livrer-envoi-differentes]").count(), 0, "une seule étude : rien à comparer");

  // --- Une autre étude du projet garde la révision d'avant : la section s'ouvre et nomme les deux ; l'envoi les aligne.
  const autreEtude = await creerEconomique(api, documentEconomique(site.projet.id, T.autre));
  await api("POST", `${site.chemin}/publications/${p1.id}/envois`, { requestId: randomUUID(), etude: autreEtude }, 201);
  await livrer();
  const differentes = destinataires.locator("[data-livrer-envoi-differentes]");
  await differentes.waitFor();
  assert.equal(await destinataires.evaluate((d) => d.open), true, "ouverte : deux révisions différentes");
  assert.equal(await resume05(), `${T.parcours}. ${T.resumeDifferentes}.`);
  assert.equal(espaces(await differentes.innerText()), `${T.differentes} ${T.revision(p2.revision)} ${T.etude} ${T.revision(p1.revision)} ${T.autre}`);
  assert.equal(await envoi.locator("[data-livrer-envoi-etude]").inputValue(), autreEtude, "l'étude en retard est proposée");
  // Plusieurs études nommées : chaque nom ouvre la sienne, aucun bouton ne laisse deviner laquelle s'ouvre.
  const adresses = (zone) => zone.locator("a").evaluateAll((l) => l.map((x) => [x.textContent, x.getAttribute("href")]));
  const [une, autre] = [[T.etude, etude], [T.autre, autreEtude]].map(([nom, cle]) => [nom, `/studio/analyse-economique?etude=${cle}`]);
  assert.deepEqual(await adresses(differentes), [une, autre]);
  assert.equal(await envoi.locator(".as-lien-bouton").count(), 0);
  await sansDebordement("deux révisions");
  await capture("05-F-deux-revisions", destinataires);
  await geste.click();
  await differentes.waitFor({ state: "detached" });
  assert.deepEqual((await adresses(envoi)).sort(), [une, autre].sort(), "études alignées : chaque nom ouvre la sienne");
  assert.equal(await resume05(), `${T.parcours}. ${T.recue(p2.revision)}.`);

  // --- Studio 06 s'ouvre sur le poste à mettre à jour : avant, après ; adopter, revenir, adopter.
  await page.goto(`${BASE}/studio/analyse-economique?etude=${etude}`);
  await ouverte(2);
  await analyser();
  await mesures.locator("details[open]").waitFor();
  assert.equal(await resume06(), T.aMettreAJour);
  const maj = mesures.locator('[data-studio-mesure-a-jour="p1"]');
  const texte = await maj.innerText();
  for (const v of [v1, p2.emprise]) assert.ok(texte.includes(surface(v)), `${surface(v)} dans « ${texte} »`);
  await sansDebordement("mise à jour");
  await capture("06-D-nouvelle-valeur", mesures);
  await maj.getByRole("button", { name: T.adopter(surface(p2.emprise)), exact: true }).click();
  assert.equal(await resume06(), T.reprise);
  await capture("06-D2-adoptee", mesures);
  await mesures.getByRole("button", { name: T.revenir(surface(v1)), exact: true }).click();
  await maj.waitFor();
  assert.equal(await resume06(), T.aMettreAJour, "la valeur d'avant est revenue");
  await maj.locator("button").click();
  await enregistrer(3);
  assert.equal(await quantite(), p2.emprise);
  // L'historique rend aussi la révision d'avant l'adoption, mesure comprise ; l'écran repart ensuite de la dernière valeur.
  assert.equal((await api("POST", `/studio06/api/etudes/${etude}/versions/2/repartir`, { requestId: randomUUID(), expectedRevision: 3 })).revision, 4);
  assert.equal(await quantite(), v1, "révision 2 reprise par l'historique");

  // --- Transmission proposée, puis source retirée : dite dans Analyser, et le bouton de Publier porte son motif.
  const publication = await api("POST", `/studio06/api/etudes/${etude}/publications`, { requestId: randomUUID(), revision: 4, scenarios: ["A"], comparaison: null, conclusion: null, limites: [] }, 201);
  await api("POST", `/studio06/api/etudes/${etude}/publications/${publication.id}/transmissions`, { requestId: randomUUID(), conclusion: false }, 201);
  await api("POST", `${site.chemin}/archive`, { expectedRevision: p2.revision }, 204);
  await page.goto(`${BASE}/studio/analyse-economique?etude=${etude}`);
  await ouverte(4);
  await analyser();
  assert.equal(await resume06(), T.retiree);
  await ouvrir(sectionMesures);
  assert.ok((await mesures.locator("[data-studio-mesures-retirees]").innerText()).includes(surface(v1)), "le poste garde sa valeur");
  assert.equal(await mesures.locator("[data-studio-mesure-reprendre]").count(), 0);
  await capture("06-E-source-retiree", mesures);
  await page.locator('[data-studio-economie-onglet="publier"]').click();
  const publier = page.locator("#studio-economie-panneau-publier");
  const publications = publier.locator("details").filter({ has: page.locator("[data-studio-publication-ouvrir], .studio-economie-liste") });
  await publications.first().waitFor({ state: "attached" });
  await ouvrir(publications.last());
  await publications.last().getByRole("button").last().click();
  const empechement = publier.locator("[data-studio-transmettre-empechement]");
  await empechement.getByText(T.refus).waitFor();
  assert.match(espaces(await empechement.innerText()), T.quoiFaire);
  assert.equal(await publier.locator("[data-studio-transmettre-proposer]").isDisabled(), true, "inactif tant que l'export n'est pas permis");
  const suivie = publier.locator("[data-studio-transmission]");
  assert.match(espaces(await suivie.locator("[data-studio-transmission-suspendue]").innerText()), T.suspendue);
  assert.match(await suivie.innerText(), /\d{2}[./]\d{2}[./]\d{4}/, "la demande garde sa date");
  await sansDebordement("Publier");
  await capture("06-F-transmission", publier);
  assert.deepEqual(anomalies, [], "aucune erreur de page ni réponse en échec");
  await contexte.close();
  return `${surface(v1)} puis ${surface(p2.emprise)}`;
}

try {
  const cas = process.env.ECRANS === "tout" ? [["fr", 1280], ["en", 390], ["fr", 390], ["en", 1280]] : [["fr", 1280], ["en", 390]];
  for (const [langue, largeur] of cas) console.log(`${langue}, ${largeur} px : ${await jouer(langue, largeur)}, envoyés, repris, adoptés, remis ; source retirée et transmission empêchée dites à l'écran.`);
} finally {
  await navigateur.close();
}
