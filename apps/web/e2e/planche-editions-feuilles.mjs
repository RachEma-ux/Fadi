/** BASE_URL=http://localhost:3001 node apps/web/e2e/planche-editions-feuilles.mjs */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";

const base = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
const contexte = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: "fr-CH" });
const page = await contexte.newPage();
const erreurs = [];
page.on("pageerror", (e) => erreurs.push(e.message));
try {
  await inscrireDansLaPage(page, `editions-d6-${Date.now()}@example.com`, "planche-editions-d6-123", base);
  await page.waitForURL(/\/(accueil|projets)$/);
  await page.goto(base + "/sandbox");
  const vue = page.locator("[data-planche-vue]");
  const canvas = vue.locator("canvas").first();
  await canvas.waitFor();
  await page.waitForFunction(() => !!window.fadiPlanche);
  await vue.focus();
  await page.keyboard.press("r");
  const boite = await canvas.boundingBox();
  await page.mouse.click(boite.x + boite.width * 0.35, boite.y + boite.height * 0.55);
  await page.mouse.move(boite.x + boite.width * 0.35 + 60, boite.y + boite.height * 0.55 + 30);
  await page.keyboard.type("4;3");
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().racine.faces).length > 0);
  await vue.focus();
  await page.keyboard.press("Control+Alt+Shift+Digit1");
  await page.locator("[data-planche-feuilles]").waitFor();
  await vue.focus();
  await page.keyboard.press("Control+Alt+Shift+Digit2");
  const panneau = page.locator("[data-planche-feuilles]");
  const editions = page.locator("[data-planche-editions]");
  await panneau.locator("[data-planche-commande='ajouter-fenetre']").click();
  await editions.locator("summary").click();
  const indice = panneau.locator("[data-planche-feuille-champ='indice']");
  const position = panneau.locator("[data-planche-fenetre-champ='position']");

  const modifier = async (champ, valeur) => {
    const synchronisation = page.waitForResponse((r) =>
      r.request().method() === "PUT" && /\/sandbox\/planches\/[^/]+$/.test(new URL(r.url()).pathname) && r.ok());
    await champ.fill(valeur);
    await champ.press("Enter");
    await synchronisation;
  };
  const emettre = async () => {
    await editions.getByRole("button", { name: "Émettre cet indice" }).click();
    const requete = page.waitForResponse((r) => r.request().method() === "POST" && r.url().endsWith("/editions"));
    await editions.getByRole("button", { name: "Confirmer l’émission" }).click();
    const reponse = await requete;
    assert.equal(reponse.status(), 201);
    return reponse.json();
  };
  await modifier(indice, "A");
  await editions.getByRole("button", { name: "Émettre cet indice" }).click();
  await editions.getByRole("button", { name: "Annuler", exact: true }).click();
  assert.equal(await editions.getByRole("link", { name: /Lien de l’édition/ }).count(), 0);
  const a = await emettre();
  const api = base + "/sandbox/planches";
  const pdfA = api + "/editions/" + a.jeton + "/pdf";
  const empreinte = async (url) => {
    const reponse = await contexte.request.get(url);
    assert.ok(reponse.ok());
    return createHash("sha256").update(await reponse.body()).digest("hex");
  };
  assert.equal(await empreinte(pdfA), a.sha256);
  await modifier(position, "62 ; 45");
  await modifier(indice, "B");
  const b = await emettre();
  assert.notEqual(b.sha256, a.sha256);
  assert.equal(await empreinte(pdfA), a.sha256);
  assert.equal(a.courant, b.courant);

  const autre = await browser.newContext();
  try {
    const visiteur = await autre.newPage();
    await visiteur.goto(base + "/feuille-emise/" + a.jeton);
    await visiteur.getByRole("link", { name: "Se connecter" }).waitFor();
    assert.equal(await visiteur.locator("[data-edition-feuille]").count(), 0);
    assert.equal((await autre.request.get(pdfA)).status(), 401);
  } finally { await autre.close(); }

  const arrivee = await contexte.newPage();
  await arrivee.goto(base + "/feuille-en-vigueur/" + a.courant);
  await arrivee.locator("[data-edition-feuille='B']").waitFor();
  await arrivee.getByRole("button", { name: "Enregistrer le visa" }).click();
  await arrivee.getByText("Visa enregistré.", { exact: true }).waitFor();
  await arrivee.goto(base + "/feuille-emise/" + a.jeton);
  await arrivee.locator("[data-edition-feuille='A']").waitFor();
  assert.deepEqual(erreurs, []);
  console.log("C2 D6 : préparations, A/B, PDF figé, lien privé, courant et visa validés");
} finally { await browser.close(); }
