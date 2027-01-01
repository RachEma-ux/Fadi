/**
 * E66, T11 : la chaîne GeoData → diagramme → Studio 05 → Portfolio, jouée à l'écran sur P.118 à la suite de `gde-p118.mjs`
 * (même compte, même zone, même révision publiée du diagramme : rien n'est importé ni calculé une seconde fois).
 *
 * Ce qui est exigé : aucun projet avant la remise (GeoData et l'étude s'en passent), aucun calcul ni écriture GeoData après
 * la publication du diagramme, et la même révision du diagramme d'un bout à l'autre.
 * L'approbation de la remise passe par l'API : l'administration n'a pas d'écran pour Studio 05 (Studio 06 seulement). La
 * recette le nomme dans `nonEvalue`.
 */
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { partagerEnBase } from "./lib-partage-sql.mjs";
import { listeFamilles, ouvrirAuPassage, ouvrirSection, SECTIONS_ETAPES } from "./lib-sections-pliees.mjs";

/** Requêtes GeoData qui calculent ou écrivent ; la relecture d'une référence publiée n'en est pas une. */
const calculeOuEcrit = (r) => {
  const chemin = new URL(r.url()).pathname;
  return r.method() !== "GET" && chemin.startsWith("/geodata/api/") && !/\/(relecture|relire)$/.test(chemin);
};

export async function chaineJusquAuPortfolio({ page, navigateur, base, db, zone, parcelle, diagramme, capturer }) {
  const marque = randomBytes(3).toString("hex");
  const appel = (p, methode, chemin, corps) => p.evaluate(async ({ methode, chemin, corps }) => {
    const r = await fetch(chemin, { method: methode, headers: corps ? { "Content-Type": "application/json" } : {}, body: corps ? JSON.stringify(corps) : undefined });
    return { statut: r.status, corps: await r.json().catch(() => null) };
  }, { methode, chemin, corps });
  const attendre = (methode, motif, action) => Promise.all([
    page.waitForResponse((r) => r.request().method() === methode && motif.test(new URL(r.url()).pathname)), action()]).then(([r]) => r);

  // Le diagramme est publié et le compte n'a encore aucun projet.
  assert.deepEqual((await appel(page, "GET", "/projects")).corps, [], "aucun projet requis par GeoData ni par le diagramme");
  async function revisionsZone() {
    const lecture = await appel(page, "GET", "/geodata/api/diagrammes?zoneId=" + encodeURIComponent(zone.id));
    assert.equal(lecture.statut, 200, "révisions de la zone accessibles à l'auteur");
    return lecture.corps.revisions.map(r => [r.id, r.revision, r.etat]).sort((a, b) =>
      a[0].localeCompare(b[0]) || a[1] - b[1] || a[2].localeCompare(b[2]));
  }
  function verifierAdresseDiagramme(href) {
    const { hash } = new URL(href, base);
    const params = new URLSearchParams(hash.slice(1));
    assert.equal(params.get("z"), zone.id, "zone de la référence d'origine");
    assert.equal(params.get("d"), [diagramme.id, diagramme.revision, zone.revision].join("~"), "identité et révision du diagramme d'origine");
  }
  const revisionsAvant = await revisionsZone();
  const calculs = [], projetsLus = [];
  const relever = (r) => {
    if (calculeOuEcrit(r)) calculs.push(`${r.method()} ${new URL(r.url()).pathname}`);
    if (new URL(r.url()).pathname === "/projects" && r.resourceType() === "fetch") projetsLus.push(r.method());
  };

  // Site de projet P.118 : la parcelle cadastrale de l'exemple public, liée à la zone GeoData.
  const nomSite = `Site P.118 ${marque}`;
  const site = await appel(page, "POST", "/sites/api/sites", { nom: nomSite, lien: { genre: "zone-geodata", cible: zone.id },
    parcelle: { vertices: parcelle.vertices.map((s) => [s.x, s.y]), vertexIds: parcelle.vertexOrder, crs: parcelle.crs, units: parcelle.units,
      officialArea: parcelle.officialArea, parcelNumber: parcelle.parcelNumber, commune: parcelle.commune } });
  assert.equal(site.statut, 201, JSON.stringify(site.corps).slice(0, 200));

  // ── Studio 05 : cadrer, retenir le site et la zone, enregistrer ──
  const nomEtude = `Étude P.118 ${marque}`;
  const studio = page.locator(".analyse-sites");
  const onglet = (nom) => studio.getByRole("navigation").getByRole("link", { name: nom }).click();
  page.on("request", relever);
  try {
    await ouvrirAuPassage(page, `${SECTIONS_ETAPES}, details[data-livrer-section]`);
    await page.goto(`${base}/studio/analyse-sites?onglet=cadrer`);
    await studio.getByLabel("Nom de l’étude", { exact: true }).fill(nomEtude);
    await studio.getByRole("button", { name: "Enregistrer le cadrage", exact: true }).click();
    await onglet(/Analyser/);
    await (await listeFamilles(studio)).locator("button").filter({ hasText: "Parcelles et repères" }).click();
    const parcelleJuridique = studio.getByRole("article", { name: "Parcelle juridique", exact: true });
    await parcelleJuridique.getByRole("combobox").selectOption({ label: `${nomSite} / 1` });
    await parcelleJuridique.getByRole("button", { name: "Retenir la référence", exact: true }).click();
    const zoneEtude = studio.getByRole("article", { name: "Zone d’étude", exact: true });
    await zoneEtude.getByRole("combobox").selectOption({ value: JSON.stringify([zone.id, zone.revision]) });
    await zoneEtude.getByRole("button", { name: "Retenir la référence", exact: true }).click();
    const enregistrer = async (methode) => {
      await onglet(/Cadrer/);
      const etudes = studio.locator("[data-etudes-section]");
      await ouvrirSection(etudes);
      const r = await attendre(methode, /^\/studio05\/api\/studies(\/\d+)?$/, () => etudes.getByRole("button", { name: "Enregistrer", exact: true }).click());
      assert.ok(r.ok(), `enregistrement de l'étude : ${r.status()} ${(await r.text()).slice(0, 200)}`);
      await etudes.getByRole("status").filter({ hasText: /^Enregistré$/ }).waitFor();
      return r.json();
    };
    const etude = await enregistrer("POST");

    // ── Présenter : le diagramme publié de la zone, puis le récit qui le cite ──
    const presenter = async (nom) => {
      await onglet(/Présenter/);
      await studio.getByRole("tablist", { name: "Présenter", exact: true }).getByRole("tab", { name: nom, exact: true }).click();
      return studio.getByRole("tabpanel", { name: nom, exact: true });
    };
    const vues = await presenter("Vues");
    const choix = vues.getByLabel("Diagramme GeoData publié", { exact: true });
    await choix.waitFor();
    const options = await choix.locator("option").allTextContents();
    assert.equal(options.length, 2, `un seul diagramme publié pour la zone : ${options.length - 1} proposé(s)`);
    await choix.selectOption({ index: 1 });
    await vues.locator('[data-gd-diagramme-public="disponible"]').waitFor();
    verifierAdresseDiagramme(await vues.locator("[data-presenter-geodata]").getAttribute("href"));
    await capturer(page, "gde-p118-chaine-studio.png");
    const recit = await presenter("Récit");
    await recit.getByRole("button", { name: "Ajouter la vue au récit", exact: true }).click();
    await recit.getByText("1 carte sur 24", { exact: true }).waitFor();
    const revision = await enregistrer("PUT");
    assert.equal(revision.revision, etude.revision + 1);
    assert.deepEqual(projetsLus, [], "l'étude ne lit ni ne demande aucun projet");

    // ── Livrer : le projet n'apparaît qu'ici ──
    const projet = await appel(page, "POST", "/projects", { code: `P118-${marque}`, name: `Projet P.118 ${marque}` });
    assert.equal(projet.statut, 201, JSON.stringify(projet.corps).slice(0, 200));
    await onglet(/Livrer/);
    await studio.getByRole("button", { name: "Rattacher à un projet", exact: true }).click();
    await studio.getByRole("combobox", { name: "Projet de rattachement" }).selectOption(projet.corps.id);
    await studio.getByRole("button", { name: "Rattacher au projet", exact: true }).click();
    await page.getByRole("dialog", { name: "Rattacher définitivement l’étude ?", exact: true }).locator("[data-confirm]").click();
    await studio.locator(".as-badge").filter({ hasText: /^Rattachée$/ }).waitFor();
    await studio.locator("[data-livrer-zone]")
      .filter({ hasText: "vous seul lisez ces références" }).waitFor();
    await studio.locator("[data-livrer-zone-etude]").filter({ hasText: "Ni sa forme ni sa position." }).waitFor();
    const publier = await attendre("POST", /\/publications$/, () => studio.getByRole("button", { name: "Publier", exact: true }).click());
    assert.equal(publier.status(), 201, (await publier.text()).slice(0, 300));
    const publication = await publier.json();
    // Le rapport figé garde les références de la zone pour son auteur, jamais un contour ; le texte affiché avant l'a dit.
    const figee = (await appel(page, "GET", `/studio05/api/studies/${etude.id}/publications/${publication.id}`)).corps.publication;
    assert.deepEqual(figee.rapport.contexteSite.perimetres.filter((p) => p.role === "zone-etude"), [], "la zone passe par son nom et sa surface");
    assert.ok(figee.rapport.zoneEtude?.nom, "nom de la zone figé");
    assert.deepEqual(figee.rapport.recit.map((c) => c.reference.diagramme?.zone), [{ id: zone.id, revision: zone.revision }]);
    assert.doesNotMatch(JSON.stringify(figee), /"(?:coordinates|vertices|geom|contour)"/);
    const proposer = await attendre("POST", /\/transmissions$/, () => studio.getByRole("button", { name: "Proposer au Parcours", exact: true }).click());
    assert.equal(proposer.status(), 201, (await proposer.text()).slice(0, 300));
    const remise = await proposer.json();

    // ── Portfolio avant l'approbation : rien à ajouter ──
    const ouvrirPortfolio = async () => {
      await page.goto(`${base}/projets/${projet.corps.id}?module=parcours`);
      const volet = page.locator("[data-portfolio-projet]");
      await volet.locator("summary").first().click();
      return volet;
    };
    let portfolio = await ouvrirPortfolio();
    await portfolio.getByRole("button", { name: "Ajouter depuis les validations", exact: true }).click();
    await portfolio.locator(".portfolio-edition").getByText("Aucun résultat validé disponible", { exact: true }).waitFor();

    // ── Approbation par un autre compte, administrateur (deux paires d'yeux) ──
    const contexteAdmin = await navigateur.newContext();
    try {
      const admin = await contexteAdmin.newPage();
      const courriel = `gde-p118-admin-${marque}@example.test`;
      await inscrireDansLaPage(admin, courriel, randomBytes(18).toString("hex"), base);
      await admin.waitForURL(/\/(accueil|projets)/);
      const chemin = `/studio05/api/decisions/${remise.id}`, corps = { etat: "approuvee", motif: "Recette P.118" };
      assert.equal((await appel(admin, "POST", chemin, corps)).statut, 404, "un compte ordinaire n'approuve pas");
      const { rows: [compte] } = await db.query("UPDATE users SET platform_role = 'admin', totp_enabled_at = now() WHERE email = $1 RETURNING id", [courriel]);
      await db.query("UPDATE sessions SET mfa_verified_at = now() WHERE user_id = $1", [compte.id]);
      const decision = await appel(admin, "POST", chemin, corps);
      assert.equal(decision.statut, 200, JSON.stringify(decision.corps));

      // Numéros de zone pour son auteur seul ; nom et surface selon le droit d'export, sinon une limite écrite les remplace.
      const sansZone = (corps, qui) => assert.ok(!JSON.stringify(corps).includes(zone.id), `${qui} : la zone n'est pas servie`);
      const horsProjet = await appel(admin, "GET", chemin);
      assert.equal(horsProjet.corps.publicationFigee, null, "administrateur hors du projet : références seulement");
      sansZone(horsProjet.corps, "administrateur hors du projet");
      await partagerEnBase(db, projet.corps.id, compte.id, "lecteur");
      for (const exporte of [false, true]) {
        const droit = await appel(page, "PATCH", `/projects/${projet.corps.id}/members/${compte.id}`, { canExport: exporte });
        assert.equal(droit.statut, 200, JSON.stringify(droit.corps));
        const qui = `membre ${exporte ? "avec" : "sans"} droit d'export`;
        const lu = await appel(admin, "GET", chemin);
        sansZone(lu.corps, qui);
        assert.ok(!JSON.stringify(lu.corps).includes(diagramme.id), `${qui} : numéro du diagramme réservé à l'auteur`);
        const { limites, zoneEtude } = lu.corps.publicationFigee.rapport;
        assert.equal(limites.obligatoires.some((l) => l.texte === "Zone d’étude non montrée"), !exporte, `${qui} : limite écrite`);
        assert.equal(Boolean(zoneEtude), exporte, `${qui} : nom et surface`);
        const valides = await appel(admin, "GET", `/projects/${projet.corps.id}/portfolio/validations`);
        assert.ok(JSON.stringify(valides.corps).includes('"reserve":"auteur"') && !JSON.stringify(valides.corps).includes(diagramme.id), `${qui} : un diagramme cité, réservé à l'auteur`);
        sansZone(valides.corps, `Portfolio, ${qui}`);
      }
    } finally { await contexteAdmin.close(); }
    const visiteur = await navigateur.newContext();
    try {
      for (const chemin of [`/studio05/api/decisions/${remise.id}`, `/studio05/api/studies/${etude.id}/publications/${publication.id}`, `/projects/${projet.corps.id}/portfolio`]) {
        const statut = (await visiteur.request.get(base + chemin)).status();
        assert.ok([401, 404].includes(statut), `visiteur, ${chemin} : ${statut}`);
      }
    } finally { await visiteur.close(); }

    // ── Portfolio : ajouter l'étude, enregistrer une version, rouvrir le diagramme cité ──
    portfolio = await ouvrirPortfolio();
    await portfolio.getByRole("button", { name: "Ajouter depuis les validations", exact: true }).click();
    await portfolio.getByRole("checkbox", { name: new RegExp(nomEtude) }).check();
    const version = await attendre("POST", /\/portfolio\/versions$/, () => portfolio.getByRole("button", { name: "Enregistrer une version", exact: true }).click());
    assert.equal(version.status(), 201, (await version.text()).slice(0, 300));
    const cites = portfolio.locator('[data-portfolio-version-lue="1"] [data-portfolio-diagrammes="1"]');
    await cites.locator("summary").click();
    await capturer(page, "gde-p118-chaine-portfolio.png");
    const lien = cites.getByRole("link");
    verifierAdresseDiagramme(await lien.getAttribute("href"));
    await lien.click();
    await page.waitForURL(/\/geodata/);
    verifierAdresseDiagramme(page.url());
    const ouvert = page.getByRole("dialog");
    await ouvert.getByText("Publication figée", { exact: true }).first().waitFor();
    assert.deepEqual(calculs, [], "du diagramme publié au Portfolio, aucun calcul ni écriture GeoData");
    assert.deepEqual(await revisionsZone(), revisionsAvant, "aucun diagramme ni aucune révision supplémentaire dans la zone");
    return { etude: etude.id, publication: publication.id, decision: remise.decision, versionPortfolio: 1,
      nonEvalue: ["approbation de la remise à l'écran : l'administration n'a pas de page pour Studio 05, le geste passe par l'API"] };
  } finally { page.off("request", relever); }
}
