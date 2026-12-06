/** BASE_URL=http://localhost:3001 node apps/web/e2e/planche-gabarits-documentaires.mjs */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { chromium } from "playwright";
import { fixturesGabaritsD7 } from "./planche-gabarits-documentaires-fixtures.mjs";
import { inscrireAvecContexte, inscrireDansLaPage } from "./lib-inscription.mjs";
const base = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
// Conserver la recette dans la même étape de CI et dans E2E_DEFAUT ; la fixture ne touche qu'un compte de recette né ici.
async function ouvrirTemoin(nav, modele, lot) {
  const ctx = await nav.newContext({viewport: {width: 1440, height: 900}, locale: "fr-CH"});
  const email = `temoin-d7-${lot}-${randomUUID()}@example.com`;
  const compte = await inscrireAvecContexte(ctx.request, base, {email, password: randomUUID()});
  assert.equal(compte.status, 201);
  // La Sandbox ouvre le brouillon local : le témoin est posé sous son propre identifiant, puis ouvert par Menu › Ouvrir.
  const id = `recette-d7-${lot}-${randomUUID().slice(0, 8)}`;
  const ecrit = await ctx.request.put(`${base}/sandbox/planches/${id}`, {headers:{origin:base}, data:{nom:`Témoin D7 ${lot}`,modele,versionBase:0,operations:[]}});
  assert.equal(ecrit.status(), 200, await ecrit.text());
  const page = await ctx.newPage();
  await page.goto(base + "/sandbox");
  const vue = page.locator("[data-planche-vue]");
  await vue.locator("canvas").first().waitFor();
  await page.locator("[data-planche-menu-ouvrir]").click();
  await page.locator("[data-planche-menu-item='ouvrir']").click();
  await page.locator(`[data-planche-ouvrir-compte='${id}']`).click();
  await page.waitForFunction((ids) => ids.every((id) => window.fadiPlanche?.modele()?.annotations?.feuilles?.[id]),
    Object.keys(modele.annotations.feuilles));
  await vue.focus();
  await page.keyboard.press("Control+Alt+Shift+Digit1");
  const panneau = page.locator("[data-planche-feuilles]");
  await panneau.waitFor();
  return { ctx, page, panneau };
}

const choisirTemoin = async (panneau, id) => {
  await panneau.locator(`[data-planche-feuille="${id}"] button`).click();
  // Le volet des gabarits et celui des éditions sont posés à côté du panneau des feuilles, pas dedans.
  const gabarit = panneau.page().locator("[data-planche-gabarit]");
  if (!(await gabarit.evaluate((d) => d.open))) await gabarit.locator("summary").click();
  const edition = panneau.page().locator("[data-planche-editions]");
  if (!(await edition.evaluate((d) => d.open))) await edition.locator("summary").click();
  await panneau.locator(`[data-planche-feuille-apercu="${id}"]`).waitFor();
  return {gabarit, emettre:edition.getByRole("button",{name:"Émettre cet indice"})};
};

async function temoinsComplementaires(nav) {
  const f = fixturesGabaritsD7();
  const neg = await ouvrirTemoin(nav, f.avant, "gabarits");
  try {
    const valide = await choisirTemoin(neg.panneau, f.pc5);
    assert.deepEqual(await valide.gabarit.locator("[data-gabarit-role]").evaluateAll((rs) => rs.map((x) => x.dataset.etat)), Array(4).fill("prete"));
    assert.ok(await valide.emettre.isEnabled(), "PC5 : quatre vues parallèles distinctes à même échelle");
    const doublon = await choisirTemoin(neg.panneau, f.doublon);
    assert.deepEqual(await doublon.gabarit.locator("[data-gabarit-role]").evaluateAll((rs) => rs.map((x) => x.dataset.etat)), Array(4).fill("perimee"));
    assert.ok(await doublon.emettre.isDisabled(), "PC5 : la même direction deux fois bloque l’émission");
    const sans = await choisirTemoin(neg.panneau, f.soleil);
    assert.equal(await sans.gabarit.locator("[data-gabarit-role='ensoleillement']").getAttribute("data-etat"),"perimee");
    assert.ok(await sans.emettre.isDisabled(), "Ensoleillement sans provenance : source non évaluée");
    await neg.panneau.locator("[data-planche-commande='exporter-feuille-svg']").click();
    const refus = neg.panneau.locator("[data-planche-feuilles-erreur]");
    await refus.waitFor();
    assert.match(await refus.innerText(), /Émission impossible.*gabarit/u);
  } finally { await neg.ctx.close(); }

  const pos = await ouvrirTemoin(nav, f.apres, "source");
  try {
    const avec = await choisirTemoin(pos.panneau, f.soleil);
    assert.equal(await avec.gabarit.locator("[data-gabarit-role='ensoleillement']").getAttribute("data-etat"), "prete");
    const avant = await pos.page.evaluate(() => JSON.stringify(window.fadiPlanche.modele()));
    const fichier = pos.page.waitForEvent("download");
    await pos.panneau.locator("[data-planche-commande='exporter-feuille-svg']").click();
    const lisibilite = pos.panneau.locator("[data-planche-lisibilite-emettre]");
    const premier = await Promise.race([
      fichier.then((d) => ({d})),
      lisibilite.waitFor({state:"visible"}).then(() => ({d:null})),
    ]);
    if (!premier.d) await lisibilite.click();
    const d = premier.d ?? await fichier;
    // Le nom du fichier se lit dans la note : pour ce blob, Chromium sans tête a proposé « download » (6.12.2026).
    assert.match(await pos.panneau.locator("[data-planche-feuilles-note]").innerText(), /SVG écrit : \S+\.svg/u);
    assert.ok((await readFile(await d.path(), "utf8")).includes(f.attendu), "Le dessin reprend l'instant, le fuseau et le nord conservés par F17.");
    assert.equal(await pos.page.evaluate(() => JSON.stringify(window.fadiPlanche.modele())), avant, "Aucun recalcul ou changement du modèle après lecture/export.");
  } finally { await pos.ctx.close(); }
  console.log("C2 D7 complément : PC5 4 vues valides / doublon bloqué ; ensoleillement sans provenance refusé puis export originaire F17 à l’identique.");
}

const nav = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
try {
  const ctx = await nav.newContext({ viewport: {width: 1440, height: 900}, locale:"fr-CH" });
  const page = await ctx.newPage();
  await inscrireDansLaPage(page, `gabarit-d7-${Date.now()}@example.com`, "planche-gabarits-d7-123", base);
  await page.waitForURL(/\/(accueil|projets)$/);
  await page.goto(base + "/sandbox");
  const vue = page.locator("[data-planche-vue]");
  await vue.locator("canvas").first().waitFor();
  await page.waitForFunction(() => !!window.fadiPlanche);
  await vue.focus();
  await page.keyboard.press("r");
  const b = await vue.locator("canvas").first().boundingBox();
  assert.ok(b);
  await page.mouse.click(b.x + b.width * .35, b.y + b.height * .55);
  await page.mouse.move(b.x + b.width * .35 + 60, b.y + b.height * .55 + 30);
  await page.keyboard.type("4;3");
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().racine.faces).length > 0);
  await vue.focus();
  await page.keyboard.press("Control+Alt+Shift+Digit1");
  const panneau = page.locator("[data-planche-feuilles]");
  const gabarits = page.locator("[data-planche-gabarit]");
  await panneau.waitFor();
  await gabarits.locator("summary").click();
  await gabarits.getByRole("button",{name:"Enregistrer le brouillon"}).click();
  const role = gabarits.locator("[data-gabarit-role=implantation]");
  await role.locator("select").waitFor();
  assert.equal(await role.getAttribute("data-etat"), "a-lier");
  const editions = page.locator("[data-planche-editions]");
  await editions.locator("summary").click();
  const indice = panneau.locator("[data-planche-feuille-champ=indice]");
  await indice.fill("A");
  await indice.press("Enter");
  assert.equal(await editions.getByRole("button", {name:"Émettre cet indice"}).isEnabled(), false);
  await panneau.locator("[data-planche-commande=ajouter-fenetre]").click();
  await panneau.locator("[data-planche-fenetre-champ=echelle]").selectOption("100");
  await panneau.locator("[data-planche-fenetre-champ=coupe]").selectOption("aucune");
  const id = await role.locator("option").nth(1).getAttribute("value");
  assert.ok(id);
  const save=page.waitForResponse(r=>r.request().method()==="PUT" && /\/sandbox\/planches\/[^/]+$/.test(new URL(r.url()).pathname) && r.ok());
  await role.locator("select").selectOption(id);
  await page.waitForFunction(() => document.querySelector("[data-gabarit-role=implantation]")?.getAttribute("data-etat")==="prete");
  await save;
  // Attendre que la synchronisation soit au repos (aucun envoi en cours depuis 1,5 s) avant de recharger :
  // un envoi coupé par le rechargement ouvrirait le dialogue de conflit.
  const enCours = new Set();
  let dernier = Date.now();
  const estPlanche = (r) => r.method() === "PUT" && /\/sandbox\/planches\//.test(new URL(r.url()).pathname);
  page.on("request", (r) => { if (estPlanche(r)) { enCours.add(r); dernier = Date.now(); } });
  const fini = (r) => { if (enCours.delete(r)) dernier = Date.now(); };
  page.on("requestfinished", fini);
  page.on("requestfailed", fini);
  while (enCours.size > 0 || Date.now() - dernier < 1500) await page.waitForTimeout(100);
  await page.reload();
  await vue.locator("canvas").first().waitFor();
  await page.waitForFunction(() => !!window.fadiPlanche);
  await vue.focus();
  await page.keyboard.press("Control+Alt+Shift+Digit1");
  await gabarits.locator("summary").click();
  assert.equal(await role.getAttribute("data-etat"), "prete");
  assert.equal(await role.locator("select").inputValue(), id);
  console.log("C2 D7 : brouillon natif, refus avant liaison, échelle et association rechargées");
  await ctx.close();
  await temoinsComplementaires(nav);
} finally { await nav.close(); }
