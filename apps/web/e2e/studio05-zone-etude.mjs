// Recette « publier une étude qui a une zone d'étude » (Studio 05, 22.12.2026), sur l'application réelle et sa base.
// Un compte inscrit par le lien du courriel prépare par l'API un projet, une zone GeoData synthétique (carré construit
// par une fonction, aucune coordonnée réelle) et deux études rattachées : l'une retient la zone comme zone d'étude,
// l'autre comme zone de contexte. Dans Livrer, avant l'envoi, l'auteur lit exactement ce que les membres liront de la
// zone (nom et surface, ni forme ni position, nom réservé aux membres qui peuvent exporter), puis choisit ou non de montrer
// la forme (E90 : case décochée à chaque fois, aperçu, retrait définitif confirmé) ; l'étude à zone de contexte
// montre son motif, visible et non recouvert, et Publier reste inactif. La publication garde le nom et la surface figés.
// Le rattachement à un projet, définitif, se confirme : la fenêtre le dit et nomme le projet.
// Passages : FR 1280, FR 390, EN 1280, EN 390. CAPTURES=<dossier> enregistre les vues.
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const CAPTURES = process.env.CAPTURES ?? "";
const sel = Date.now().toString(36);
const carre = (x0, y0, d) => [[x0, y0], [x0 + d, y0], [x0 + d, y0 + d], [x0, y0 + d], [x0, y0]];
const NOM_ZONE = "Zone de recette";

const TEXTES = {
  fr: {
    etudes: "Études", choisir: "Choisir une étude", ouvrir: "Ouvrir", publier: "Publier", voir: "Voir",
    apercu: (s) => `Ce que les membres du projet qui peuvent exporter liront de la zone d’étude : ${NOM_ZONE}, ${s} m². Ni sa forme ni sa position. Les autres membres liront « Zone d’étude non montrée ».`,
    vue: (s) => `Zone d’étude : ${NOM_ZONE}, ${s} m²`,
    lireProjets: "Rattacher à un projet", projet: "Projet de rattachement", rattacher: "Rattacher au projet", rattachee: "Rattachée",
    confirmer: "Rattacher définitivement l’étude ?", definitif: "Ce rattachement est définitif : l’étude ne pourra plus être détachée ni changer de projet.",
    motif: "Publication impossible pour l’instant : une zone de contexte ou de comparaison ne se publie pas encore.",
    limiteForme: "Ils verront aussi sa forme, sans sa position. Les autres membres liront « Zone d’étude non montrée ».",
    montrerForme: "Montrer aussi la forme de la zone d’étude", forme: "Forme de la zone d’étude", nord: "Nord",
    lieu: "Un contour reconnaissable peut quand même faire retrouver le lieu.", garde: "Un document déjà exporté la garde.",
    montree: "Forme montrée aux membres du projet qui peuvent exporter.", retirer: "Retirer la forme", question: "Retirer la forme de cette publication ?",
    definitifForme: "C’est définitif : pour la montrer, publiez de nouveau. Un document déjà exporté la garde.", retiree: /^Forme retirée par l’auteur le \d{2}\.\d{2}\.\d{4}\.$/,
  },
  en: {
    etudes: "Studies", choisir: "Choose a study", ouvrir: "Open", publier: "Publish", voir: "View",
    apercu: (s) => `What project members who can export will read of the study area: ${NOM_ZONE}, ${s} m². Neither its shape nor its position. Other members will read “Study area not shown”.`,
    vue: (s) => `Study area: ${NOM_ZONE}, ${s} m²`,
    lireProjets: "Attach to a project", projet: "Project to attach to", rattacher: "Attach to the project", rattachee: "Attached",
    confirmer: "Attach the study permanently?", definitif: "This attachment is permanent: the study can no longer be detached or moved to another project.",
    motif: "Publication not possible yet: a context or comparison area cannot be published yet.",
    limiteForme: "They will also see its shape, without its position. Other members will read “Study area not shown”.",
    montrerForme: "Also show the shape of the study area", forme: "Shape of the study area", nord: "North",
    lieu: "A recognisable outline may still reveal the place.", garde: "A document already exported keeps it.",
    montree: "Shape shown to project members who can export.", retirer: "Withdraw the shape", question: "Withdraw the shape from this publication?",
    definitifForme: "This is permanent: to show it, publish again. A document already exported keeps it.", retiree: /^Shape withdrawn by the author on \d{2}\.\d{2}\.\d{4}\.$/,
  },
};
// Séparateur de milliers ôté : le nombre s'écrit à la française et le traducteur le convertit (règle du 22.12.2026).
const espaces = (t) => t.replace(/[\s\u202f\u00a0]+/gu, " ").replace(/(\d)[ ,.'](?=\d{3}(?!\d))/gu, "$1").trim();
const surfaceEn = (n) => String(n);

/** Contrôle motifVisible : le texte est à l'écran, dans la largeur de la fenêtre, et rien ne le recouvre. */
async function motifVisible(locator, message) {
  await locator.scrollIntoViewIfNeeded();
  const ok = await locator.evaluate((n) => {
    const b = n.getBoundingClientRect();
    const haut = document.elementFromPoint(b.left + Math.min(8, b.width / 2), b.top + b.height / 2);
    return b.width > 0 && b.height > 0 && b.left >= -1 && b.right <= innerWidth + 1 && b.top >= 0 && b.bottom <= innerHeight + 1
      && (haut === n || n.contains(haut));
  });
  assert.ok(ok, message);
}

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
try {
  // Préparation : compte, projet, site, zone et deux études, par l'API de l'application.
  const prep = await browser.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: "block" });
  const page0 = await prep.newPage();
  await inscrireDansLaPage(page0, `zone-etude-${sel}@example.com`, "zone-etude-ci-123", BASE);
  await page0.waitForURL(/\/(accueil|projets)$/);
  const api = async (method, path, data) => {
    const r = await prep.request.fetch(`${BASE}${path}`, { method, headers: { origin: BASE }, ...(data === undefined ? {} : { data }) });
    if (!r.ok()) throw new Error(`Préparation : ${method} ${path} → ${r.status()} ${await r.text()}`);
    return r.json();
  };
  const projet = await api("POST", "/projects", { code: `P.ZE.${sel}`, name: "Projet de recette zone d’étude" });
  const site = await api("POST", "/sites/api/sites", { fiche: { nom: "Site de recette" },
    parcelle: { vertices: carre(1000, 1000, 20).slice(0, 4), crs: "EPSG:26191", units: "m", officialArea: 400 } });
  const zone = await api("POST", "/geodata/api/zones", { nature: "zone", nom: NOM_ZONE, provenance: "dessin",
    geometrie: { type: "Polygon", coordinates: [[[1, 2], [1.012, 2.0015], [1.0135, 2.007], [1.0065, 2.0062], [1.0055, 2.0105], [0.9988, 2.009], [1, 2]]] } });
  const surface = Math.round(zone.aireM2);
  const configuration = (nom) => ({
    schema: "studio05-brouillon/1", cadre: { nom, territoire: "Territoire de recette", question: "Question de recette", scenario: "A", phase: "Opportunité" },
    revision: 0, references: [], poids: [0, 0, 0, 0], contraintes: true, mode: "Environnemental", vue: "Perspective",
    couleurs: { Bâti: "#000000", Végétation: "#111111", Eau: "#222222", Voirie: "#333333" }, recit: [],
  });
  const ref = { site: { id: String(site.id), revision: String(site.revision) } };
  const zoneRef = { id: String(zone.id), revision: String(zone.revision) };
  const etude = async (nom, role) => {
    const e = await api("POST", "/studio05/api/studies", { creationId: crypto.randomUUID(), configuration: configuration(nom),
      selectionContexte: { ...ref, zones: role ? [{ role, zone: zoneRef }] : [] } });
    if (role) await api("PUT", `/studio05/api/studies/${e.id}/rattachement`, { projectId: projet.id });
    return String(e.id);
  };
  const avecZone = await etude("Étude avec zone d’étude", "zone-etude");
  const avecContexte = await etude("Étude avec zone de contexte", "contexte");
  // Une étude sans projet par passage : le rattachement ne se fait qu'une fois.
  const libres = [];
  for (let i = 0; i < 4; i++) libres.push(await etude(`Étude sans projet ${i + 1}`, null));
  // Relecture d'une étude : un simple changement de nom de sa zone la laisse lisible ; un contour modifié est nommé.
  const temoin = await api("POST", "/geodata/api/zones", { nature: "zone", nom: "Zone témoin", provenance: "dessin",
    geometrie: { type: "Polygon", coordinates: [carre(3, 2, 0.01)] } });
  const relue = await api("POST", "/studio05/api/studies", { creationId: crypto.randomUUID(), configuration: configuration("Étude relue"),
    selectionContexte: { ...ref, zones: [{ role: "zone-etude", zone: { id: String(temoin.id), revision: String(temoin.revision) } }] } });
  const lire = () => api("GET", `/studio05/api/studies/${relue.id}`);
  const avant = await lire();
  const renommee = await api("PUT", `/geodata/api/zones/${temoin.id}`, { revisionAttendue: temoin.revision, nom: "Zone témoin renommée" });
  const apresNom = await lire();
  assert.equal(apresNom.contexteIndisponible, undefined);
  assert.deepEqual(apresNom.configuration, avant.configuration);
  await api("PUT", `/geodata/api/zones/${temoin.id}`, { revisionAttendue: renommee.revision, geometrie: { type: "Polygon", coordinates: [carre(3, 2, 0.02)] } });
  const apresContour = await lire();
  assert.deepEqual([apresContour.contexteIndisponible, apresContour.motifContexte], [true, "zone_modifiee"]);
  assert.equal(apresContour.configuration.contexteSite, undefined);
  const session = await prep.storageState();
  await prep.close();

  let publiee = false;
  for (const [langue, largeur] of [["fr", 1280], ["fr", 390], ["en", 1280], ["en", 390]]) {
    const t = TEXTES[langue];
    const ctx = await browser.newContext({ viewport: { width: largeur, height: 900 }, storageState: session, serviceWorkers: "block" });
    await ctx.addInitScript((l) => localStorage.setItem("fadi.langue", l), langue);
    const page = await ctx.newPage();
    const incidents = [];
    page.on("pageerror", (e) => incidents.push(e.message));
    const module = page.locator(".analyse-sites");
    const ouvrirEtude = async (id) => {
      await page.goto(`${BASE}/studio/analyse-sites?onglet=cadrer`);
      const sommaire = module.locator("summary").filter({ hasText: new RegExp(`^${t.etudes}`) });
      await sommaire.click();
      const panneau = sommaire.locator("xpath=..");
      await panneau.getByLabel(t.choisir, { exact: true }).selectOption(id);
      await Promise.all([
        page.waitForResponse((r) => r.request().method() === "GET" && new URL(r.url()).pathname === `/studio05/api/studies/${id}`),
        panneau.getByRole("button", { name: t.ouvrir, exact: true }).first().click(),
      ]);
      await module.locator('nav a[href*="onglet=livrer"]').click();
    };

    // Rattachement définitif : la confirmation le dit avant le geste et nomme le projet ; renoncer n'envoie rien.
    const libre = libres.shift();
    const poses = [];
    page.on("request", (r) => { if (r.method() === "PUT" && r.url().endsWith("/rattachement")) poses.push(r.url()); });
    await ouvrirEtude(libre);
    const sectionProjet = module.locator('details[data-livrer-section="projet"]');
    await sectionProjet.locator("summary").click();
    await sectionProjet.getByRole("button", { name: t.lireProjets, exact: true }).click();
    await sectionProjet.getByRole("combobox", { name: t.projet, exact: true }).selectOption(projet.id);
    const rattacher = sectionProjet.getByRole("button", { name: t.rattacher, exact: true });
    const confirmation = page.getByRole("dialog", { name: t.confirmer, exact: true });
    await rattacher.click();
    await motifVisible(confirmation.getByText(t.definitif, { exact: true }), `${langue} ${largeur} : « définitif » lisible avant le geste`);
    await confirmation.getByText(`Projet de recette zone d’étude (${projet.code})`, { exact: true }).waitFor();
    if (CAPTURES) await page.screenshot({ path: `${CAPTURES}/rattachement-${langue}-${largeur}.png` });
    // Geste définitif : la fenêtre s'ouvre sur « Annuler », Entrée renonce.
    assert.equal(await confirmation.locator("[data-annuler]").evaluate((b) => b === document.activeElement), true, "focus sur Annuler");
    await page.keyboard.press("Enter");
    await confirmation.waitFor({ state: "detached" });
    assert.deepEqual(poses, [], "renoncer n'envoie rien");
    await rattacher.click();
    await confirmation.locator("[data-confirm]").click();
    await sectionProjet.locator("summary").getByText(t.rattachee, { exact: true }).waitFor();
    assert.equal(poses.length, 1);
    // Le bouton a disparu avec le geste : le focus revient à l'en-tête du panneau, qui est un titre de la page.
    await page.waitForFunction(() => document.activeElement?.closest("[data-livrer-section]")?.getAttribute("data-livrer-section") === "projet");
    for (const nom of ["projet", "publications", "destinataires"]) assert.equal(await module.locator(`details[data-livrer-section="${nom}"] > summary h2`).count(), 1);

    // Étude à zone d'étude : l'auteur lit, avant l'envoi, ce que les membres liront.
    await ouvrirEtude(avecZone);
    const apercu = module.locator("[data-livrer-zone-etude]");
    await apercu.waitFor();
    assert.equal(espaces(await apercu.innerText()), t.apercu(surfaceEn(surface, langue)));
    assert.equal(await module.locator("[data-livrer-motif-publication]").count(), 0);
    await motifVisible(apercu, "La ligne de zone d'étude est visible, non recouverte.");
    const publier = module.getByRole("button", { name: t.publier, exact: true });
    assert.equal(await publier.isDisabled(), false);
    // Aperçu du brouillon (auteur seul) : noms du site et de la zone, aucun identifiant technique hors de la section
    // pliée « Références techniques », surface arrondie au m² (visa du 22.12.2026).
    const contexteApercu = module.locator("[data-contexte-references]").locator("xpath=..");
    await contexteApercu.waitFor();
    const lu = await contexteApercu.evaluate((n) => {
      const copie = n.cloneNode(true);
      copie.querySelector("details")?.remove();
      return { visible: copie.textContent, plie: n.querySelector("details").textContent, ouvert: n.querySelector("details").open };
    });
    assert.ok(!/site_|gdzone_/.test(lu.visible), "Aucun identifiant technique hors des références pliées.");
    assert.ok(lu.visible.includes("Site de recette") && lu.visible.includes(NOM_ZONE), "Le site et la zone par leur nom.");
    assert.ok(espaces(lu.visible).includes(String(surface)) && !/\d\.\d{4,}/.test(lu.visible), "Surface arrondie au m².");
    assert.ok(/site_/.test(lu.plie) && /gdzone_/.test(lu.plie) && !lu.ouvert, "Références techniques pliées par défaut.");
    if (CAPTURES) await page.screenshot({ path: `${CAPTURES}/livrer-zone-etude-${langue}-${largeur}.png` });
    if (!publiee) {
      await Promise.all([
        page.waitForResponse((r) => r.request().method() === "POST" && new URL(r.url()).pathname === `/studio05/api/studies/${avecZone}/publications` && r.status() === 201),
        publier.click(),
      ]);
      publiee = true;
      await publier.and(page.locator(":focus")).waitFor();
    }
    // Publications : section pliée par défaut (règle du 22.12.2026), ouverte avant d'agir.
    const publications = module.locator('details[data-livrer-section="publications"]');
    await publications.waitFor();
    if (!await publications.evaluate((d) => d.open)) await publications.locator(":scope > summary").click();

    // E90 : la forme, au choix de l'auteur.
    const caseForme = module.getByRole("checkbox", { name: t.montrerForme, exact: true });
    const figure = module.locator('[data-livrer-section="publier"] [data-forme-zone-etude]');
    assert.equal(await caseForme.isChecked(), false, "La case est décochée à chaque publication.");
    assert.equal(await figure.count(), 0);
    if (CAPTURES) await module.locator('[data-livrer-section="publier"]').screenshot({ path: `${CAPTURES}/forme-1-decochee-${langue}-${largeur}.png` });
    await caseForme.check();
    await figure.waitFor();
    const annonce = espaces(await module.locator('[data-livrer-section="publier"]').innerText());
    for (const phrase of [t.limiteForme, t.lieu, t.garde, t.nord]) assert.ok(annonce.includes(phrase), phrase);
    assert.ok(/(^|\s)500 m(\s|$)/u.test(annonce), "La barre d'échelle est ronde.");
    assert.equal(await figure.getByRole("img", { name: t.forme, exact: true }).count(), 1);
    // Amené au bas de l'écran (tabulation, défilement), le bouton ne passe pas sous la barre du téléphone.
    assert.ok(await publier.evaluate((n) => {
      n.scrollIntoView({ block: "end", behavior: "instant" });
      const b = n.getBoundingClientRect();
      return n.contains(document.elementFromPoint(b.left + b.width / 2, b.bottom - 2));
    }), "La barre du bas ne recouvre pas Publier.");
    await motifVisible(publier, "Publier reste visible et atteignable sous le dessin.");
    if (CAPTURES) await page.screenshot({ path: `${CAPTURES}/forme-2-cochee-${langue}-${largeur}.png` });
    const chemin = `/studio05/api/studies/${avecZone}/publications`;
    const [envoi] = await Promise.all([
      page.waitForResponse((r) => r.request().method() === "POST" && new URL(r.url()).pathname === chemin && r.status() === 201),
      publier.click(),
    ]);
    assert.equal(envoi.request().postDataJSON().forme, true);
    const derniere = publications.locator(".as-publications > li").first();
    await derniere.getByText(t.montree, { exact: true }).waitFor();
    assert.equal(await caseForme.isChecked(), false, "Le choix ne passe pas à la publication suivante.");
    const [lecture] = await Promise.all([
      page.waitForResponse((r) => r.request().method() === "GET" && new RegExp(`^${chemin}/\\d+$`).test(new URL(r.url()).pathname)),
      derniere.getByRole("button", { name: t.voir, exact: true }).click(),
    ]);
    const servie = await lecture.json();
    assert.ok(Math.max(...servie.forme.flat(3).map(Math.abs)) > 500, "Le contour est en mètres.");
    assert.ok(!JSON.stringify(servie.publication).includes("forme"), "Le rapport figé ne porte pas la forme.");
    const dessin = module.locator(".as-livrer-apercu [data-forme-zone-etude]");
    await motifVisible(dessin.locator("figcaption"), "Le dessin de la publication est visible, échelle et nord compris.");
    if (CAPTURES) await module.locator(".as-livrer-apercu article.as-paper").screenshot({ path: `${CAPTURES}/forme-3-lue-${langue}-${largeur}.png` });
    if (CAPTURES) await publications.screenshot({ path: `${CAPTURES}/forme-3-liste-${langue}-${largeur}.png` });
    const exporter = async () => {
      const [f] = await Promise.all([page.waitForEvent("download"),
        derniere.getByRole("button", { name: langue === "fr" ? "Exporter en HTML" : "Export HTML", exact: true }).click()]);
      let contenu = "";
      for await (const morceau of await f.createReadStream()) contenu += morceau.toString();
      return contenu;
    };
    assert.ok((await exporter()).includes("<figure>"), "Le document exporté porte le dessin.");
    const retraits = [];
    page.on("request", (r) => { if (r.method() === "DELETE") retraits.push(new URL(r.url()).pathname); });
    const fenetre = page.getByRole("dialog", { name: t.question, exact: true });
    await derniere.getByRole("button", { name: t.retirer, exact: true }).click();
    await motifVisible(fenetre.getByText(t.definitifForme, { exact: true }), "Le retrait est dit définitif avant le geste.");
    if (CAPTURES) await page.screenshot({ path: `${CAPTURES}/forme-4-confirmation-${langue}-${largeur}.png` });
    await page.keyboard.press("Enter");
    await fenetre.waitFor({ state: "detached" });
    assert.deepEqual(retraits, [], "renoncer n'envoie rien");
    await derniere.getByRole("button", { name: t.retirer, exact: true }).click();
    await fenetre.locator("[data-confirm]").click();
    const etatForme = derniere.locator('[data-livrer-etat-forme="retiree"]');
    await etatForme.waitFor();
    assert.match(espaces(await etatForme.innerText()), t.retiree);
    assert.equal(retraits.length, 1);
    await dessin.waitFor({ state: "detached" });
    assert.equal(await derniere.getByRole("button", { name: t.retirer, exact: true }).count(), 0);
    assert.ok(!(await exporter()).includes("<figure>"), "Une forme retirée ne s'exporte plus.");
    if (CAPTURES) await publications.screenshot({ path: `${CAPTURES}/forme-5-retiree-${langue}-${largeur}.png` });
    await module.getByRole("button", { name: t.voir, exact: true }).first().click();
    const vue = module.locator("[data-livrer-vue-zone-etude]");
    await vue.waitFor();
    assert.equal(espaces(await vue.innerText()), t.vue(surfaceEn(surface, langue)));
    // Récit vide de la publication : « Aucun. » (masculin, le récit).
    assert.ok((await module.locator(".as-livrer-apercu article.as-paper").innerText()).includes(langue === "fr" ? "Aucun." : "None."));
    // Aucune source citée : la liste se lit « Aucune source retenue. », jamais un titre seul.
    assert.ok((await module.locator(".as-livrer-apercu article.as-paper").innerText()).includes(langue === "fr" ? "Aucune source retenue." : "No source retained."));
    await motifVisible(vue, "La zone d'étude de la publication est visible.");
    // Document HTML exporté : écrit en français, nombres compris, quelle que soit la langue de l'interface.
    const [fichier] = await Promise.all([
      page.waitForEvent("download"),
      module.getByRole("button", { name: langue === "fr" ? "Exporter en HTML" : "Export HTML", exact: true }).first().click(),
    ]);
    let html = "";
    for await (const morceau of await fichier.createReadStream()) html += morceau.toString();
    assert.ok(html.includes(`Zone d’étude : ${NOM_ZONE}, ${surface.toLocaleString("fr-FR")} m²`), "Surface du document à la française.");
    assert.ok(!html.includes(surface.toLocaleString("en-GB")), "Aucun nombre à l'anglaise dans le document.");
    if (CAPTURES) await page.screenshot({ path: `${CAPTURES}/livrer-publication-${langue}-${largeur}.png` });

    // Étude à zone de contexte : motif lu avant l'envoi, visible, Publier inactif.
    await ouvrirEtude(avecContexte);
    const motif = module.locator("[data-livrer-motif-publication]");
    await motif.waitFor();
    assert.equal(espaces(await motif.innerText()), t.motif);
    await motifVisible(motif, "Le motif est visible, non recouvert.");
    assert.equal(await module.getByRole("button", { name: t.publier, exact: true }).isDisabled(), true);
    assert.equal(await module.locator("[data-livrer-zone-etude]").count(), 0);
    if (CAPTURES) await page.screenshot({ path: `${CAPTURES}/livrer-motif-${langue}-${largeur}.png` });

    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), "Aucun débordement horizontal.");
    assert.deepEqual(incidents, []);
    await ctx.close();
    console.log(`Zone d'étude dans Livrer vérifiée (${langue}, ${largeur} px).`);
  }
} finally {
  await browser.close();
}
