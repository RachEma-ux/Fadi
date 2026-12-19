/** F22.2 : plateau, parois, profils du compte, périmètre, interruption et STL millimétrique dans la Planche. */
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdirSync, readFileSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { attendreSynchroAuRepos } from "./lib-synchro-planche.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-impression-3d";
mkdirSync(OUT, { recursive: true });
const f = JSON.parse(readFileSync(new URL("./fixtures/planche-impression-3d.json", import.meta.url), "utf8"));
const nomPlanche = "recette-impression-3d";
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 1300 }, locale: "fr-CH", acceptDownloads: true });
  const page = await ctx.newPage();
  const sauvegardes = new Set();
  let derniereSauvegarde = Date.now();
  page.on("request", (requete) => {
    if (requete.method() === "PUT" && new URL(requete.url()).pathname === `/sandbox/planches/${nomPlanche}`) {
      sauvegardes.add(requete);
      derniereSauvegarde = Date.now();
    }
  });
  const sauvegardeTerminee = (requete) => {
    if (sauvegardes.delete(requete)) derniereSauvegarde = Date.now();
  };
  page.on("requestfinished", sauvegardeTerminee);
  page.on("requestfailed", sauvegardeTerminee);
  // Le vrai Worker tourne, mais la recette peut en retenir la réponse pour vérifier Annuler sans course de vitesse.
  await page.addInitScript(() => {
    const Native = window.Worker;
    window.Worker = class extends Native {
      constructor(url, opt) {
        super(url, opt);
        this.impression = opt?.name === "fadi-planche-impression";
        if (!this.impression) return;
        this.transfererReponse = null;
        Object.defineProperty(this, "onmessage", { configurable: true, set: (fn) => { this.transfererReponse = fn; } });
        this.addEventListener("message", (e) => {
          if (!window.recetteRetenirImpression) this.transfererReponse?.(e);
          else if (e.data?.genre === "fini") window.recetteReponseRetenue = () => this.transfererReponse?.(e);
        });
      }
      terminate() {
        if (this.impression) window.recetteArretsImpression = (window.recetteArretsImpression ?? 0) + 1;
        return super.terminate();
      }
    };
  });
  const erreurs = [];
  page.on("pageerror", (e) => erreurs.push(e.message));
  await inscrireDansLaPage(page, `impression-${Date.now()}@example.com`, randomBytes(18).toString("hex") + "A9!", BASE);
  await page.waitForURL(/\/(accueil|projets)$/);
  const r = await ctx.request.put(`${BASE}/sandbox/planches/${nomPlanche}`, { data: { nom: "Recette impression 3D", modele: f.modele, versionBase: 0, operations: [] } });
  assert(r.ok(), `fixture : ${r.status()} ${await r.text()}`);
  const ouvrir = async () => {
    await page.goto(`${BASE}/sandbox`);
    await page.waitForFunction(() => Boolean(window.fadiPlanche));
    await page.locator("[data-planche-menu-ouvrir]").click();
    await page.locator("[data-planche-menu-item='ouvrir']").click();
    // Après un premier passage, la Planche de recette est aussi gardée dans ce navigateur : l'entrée locale la rouvre.
    await page.locator(`[data-planche-ouvrir='${nomPlanche}']`).or(page.locator(`[data-planche-ouvrir-compte='${nomPlanche}']`)).first().click();
    await page.waitForFunction((id) => Boolean(window.fadiPlanche?.modele().racine.occurrences[id]), f.plaque);
  };
  const reouvrir = async () => {
    // Deux réouvertures prouvent que les profils viennent du serveur. Laisser finir les PUT du dessin avant de quitter.
    await attendreSynchroAuRepos(page);
    const limite = Date.now() + 30_000;
    while (sauvegardes.size > 0 || Date.now() - derniereSauvegarde < 1_500) {
      assert(Date.now() < limite, "La synchronisation de la Planche ne revient pas au repos.");
      await page.waitForTimeout(100);
    }
    await ouvrir();
  };
  const ouvrirControle = async () => {
    await page.locator("[data-planche-vue]").focus();
    await page.keyboard.press("Control+Shift+Space");
    await page.keyboard.press("Shift+I");
    await page.keyboard.press("Shift+D");
    await page.locator("[data-planche-impression-3d]").waitFor();
  };
  const choix = (k) => page.locator(`[data-impression-champ='${k}']`);
  const bouton = (k) => page.locator(`[data-impression-${k}]`);
  const rapport = async (x) => {
    await bouton("lancer").click();
    await page.waitForFunction((v) => document.querySelector("[data-impression-dimensions]")?.textContent.includes(v), x);
  };
  const octets = async (act) => {
    const [dl] = await Promise.all([page.waitForEvent("download"), act()]);
    assert.match(dl.suggestedFilename(), /-mm\.stl$/);
    return readFileSync(await dl.path(), "utf8");
  };
  await ouvrir();
  // Le contrôle d'impression 3D appartient à l'extension « Contrôle et nettoyage », inactive par défaut.
  await page.locator("[data-planche-menu-ouvrir]").click();
  await page.locator('[data-planche-menu-item="extensions"]').click();
  await page.locator('[data-planche-extensions] [data-planche-extension-interrupteur="controle"]').click();
  await page.waitForTimeout(600);
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await page.evaluate((id) => window.fadiPlanche.choisir([id]), f.plaque);
  await ouvrirControle();
  assert.equal(await bouton("portee").inputValue(), "selection");
  for (const k of ["x", "y", "z", "echelle", "seuil"]) assert.equal(await choix(k).inputValue(), "");
  for (const [k, n] of Object.entries({ x: "200", y: "120", z: "20", echelle: "20", seuil: "10.1" })) await choix(k).fill(n);
  await rapport("200 x 100 x 10");
  assert.match(await bouton("depasse").textContent(), /: -$/);
  await choix("x").fill("180");
  await rapport("200 x 100 x 10");
  assert.match(await bouton("depasse").textContent(), /: X$/);
  assert.match(await bouton("borne").textContent(), /2 \/ 1 \/ 1/);
  assert.match(await bouton("parois").textContent(), /: 2\./);
  await bouton("parois").locator("input").check();
  await page.waitForFunction(() => (window.fadiPlanche.defautsSolide()?.bords ?? 0) === 8);
  const seul = await octets(() => bouton("exporter").click());
  assert.match(seul, /^solid Planche_mm/);
  assert.equal((seul.match(/facet normal/g) ?? []).length, 12);
  assert.match(seul, /vertex 200 100 10/);
  assert.doesNotMatch(seul, /vertex 300/);

  await page.evaluate(() => { window.recetteRetenirImpression = true; });
  await bouton("lancer").click();
  await page.waitForFunction(() => Boolean(window.recetteReponseRetenue));
  await bouton("annuler").click();
  await page.evaluate(() => { window.recetteReponseRetenue?.(); window.recetteRetenirImpression = false; });
  assert.equal(await bouton("dimensions").count(), 0);
  assert(await page.evaluate(() => window.recetteArretsImpression >= 3));
  await bouton("portee").selectOption("tout");
  await rapport("300 x 100 x 10");
  await bouton("exporter").click();
  await bouton("forcer").waitFor();
  const force = await octets(() => bouton("forcer").click());
  assert.equal((force.match(/facet normal/g) ?? []).length, 14);
  await page.locator("[data-planche-impression-3d] li button").first().click();
  assert.deepEqual(await page.evaluate(() => window.fadiPlanche.selection()), [f.face]);
  assert.equal(await page.evaluate(() => window.fadiPlanche.pas()), 0);

  const profilTemoin = { nom: "Mon plateau témoin", plateauMm: [180, 120, 20], echelle: 20, seuilMm: 10.1 };
  const estProfil = (methode) => (r) => new URL(r.url()).pathname === "/sandbox/preferences/profils-impression" && r.request().method() === methode;
  await bouton("nom").fill(profilTemoin.nom);
  const [enregistre] = await Promise.all([page.waitForResponse(estProfil("PUT")), bouton("enregistrer").click()]);
  assert(enregistre.ok());
  assert((await enregistre.json()).profils.some((p) => p.nom === profilTemoin.nom));
  await bouton("profils").locator("option").filter({ hasText: profilTemoin.nom }).waitFor({ state: "attached" });
  await reouvrir();
  const [relu] = await Promise.all([page.waitForResponse(estProfil("GET")), ouvrirControle()]);
  assert(relu.ok());
  assert.match(relu.headers()["cache-control"] ?? "", /no-store/);
  const temoins = (await relu.json()).profils;
  assert.deepEqual(temoins.find((p) => p.nom === profilTemoin.nom), profilTemoin);
  await bouton("profils").selectOption(profilTemoin.nom);
  assert.equal(await choix("x").inputValue(), "180");
  assert.equal(await choix("echelle").inputValue(), "20");
  await page.screenshot({ path: `${OUT}/impression-3d.png` });
  const [supprime] = await Promise.all([page.waitForResponse(estProfil("DELETE")), bouton("supprimer").click()]);
  assert(supprime.ok());
  assert.deepEqual((await supprime.json()).profils, []);
  await reouvrir();
  const [sansProfil] = await Promise.all([page.waitForResponse(estProfil("GET")), ouvrirControle()]);
  assert(sansProfil.ok());
  assert.deepEqual((await sansProfil.json()).profils, []);
  assert.equal(await bouton("profils").count(), 0);
  assert.deepEqual(erreurs, []);
  console.log("Impression 3D : plateau, parois, interruptions, profils et deux exports contrôlés.");
} finally { await browser.close(); }
