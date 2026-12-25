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
const fP2 = JSON.parse(readFileSync(new URL("./fixtures/planche-impression-3d-p2.json", import.meta.url), "utf8"));
const nomPlanche = "recette-impression-3d";
const nomPlancheAretes = "recette-impression-3d-aretes";
const nomPlancheP2 = "recette-impression-3d-p2";
// Locale UTF-8 imposée au navigateur : sous une locale C, Chromium nomme « download » un fichier au nom accentué
// (« Recette_des_arêtes_non_exportées-mm.stl »), et la recette échouerait selon le banc.
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined,
  env: { ...process.env, LANG: "C.UTF-8", LC_ALL: "C.UTF-8" } });
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 1300 }, locale: "fr-CH", acceptDownloads: true });
  const page = await ctx.newPage();
  const routesPlanches = new Set([nomPlanche, nomPlancheAretes, nomPlancheP2].map((nom) => `/sandbox/planches/${nom}`));
  const sauvegardes = new Set();
  let derniereSauvegarde = Date.now();
  page.on("request", (requete) => {
    if (requete.method() === "PUT" && routesPlanches.has(new URL(requete.url()).pathname)) {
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
  const ouvrir = async (nom = nomPlanche, occurrence = f.plaque) => {
    await page.goto(`${BASE}/sandbox`);
    await page.waitForFunction(() => Boolean(window.fadiPlanche));
    await page.locator("[data-planche-menu-ouvrir]").click();
    await page.locator("[data-planche-menu-item='ouvrir']").click();
    // Après un premier passage, la Planche de recette est aussi gardée dans ce navigateur : l'entrée locale la rouvre.
    await page.locator(`[data-planche-ouvrir='${nom}']`).or(page.locator(`[data-planche-ouvrir-compte='${nom}']`)).first().click();
    await page.waitForFunction((id) => Boolean(window.fadiPlanche?.modele().racine.occurrences[id]), occurrence);
  };
  const reouvrir = async (nom, occurrence) => {
    // Laisser finir les PUT du dessin avant de quitter ou de rouvrir la Planche.
    await attendreSynchroAuRepos(page);
    const limite = Date.now() + 30_000;
    while (sauvegardes.size > 0 || Date.now() - derniereSauvegarde < 1_500) {
      assert(Date.now() < limite, "La synchronisation de la Planche ne revient pas au repos.");
      await page.waitForTimeout(100);
    }
    await ouvrir(nom, occurrence);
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
  const verifierOmissions = async (aretes = 1, annotations = 1) => {
    const avertissement = bouton("omis");
    assert.equal(await avertissement.count(), 1, `Le rapport doit annoncer ${aretes} arête(s) et ${annotations} annotation(s) omises.`);
    assert.equal(await avertissement.getAttribute("data-impression-omis-aretes"), String(aretes));
    assert.equal(await avertissement.getAttribute("data-impression-omis-annotations"), String(annotations));
    assert.match(await avertissement.innerText(), /Le STL laisse de côté \d+ arête\(s\) visible\(s\) sans face exportée/);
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
  assert.equal(await bouton("omis").count(), 0, "Les omissions hors sélection ne sont pas annoncées.");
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

  await page.evaluate((ids) => window.fadiPlanche.choisir(ids), [f.plaque, f.areteLibre, f.guide]);
  await rapport("200 x 100 x 10");
  await verifierOmissions();
  assert.equal((await octets(() => bouton("exporter").click())).match(/facet normal/g)?.length, 12);
  await page.evaluate((id) => window.fadiPlanche.choisir([id]), f.plaque);

  await page.evaluate(() => { window.recetteRetenirImpression = true; });
  await bouton("lancer").click();
  await page.waitForFunction(() => Boolean(window.recetteReponseRetenue));
  await bouton("annuler").click();
  await page.evaluate(() => { window.recetteReponseRetenue?.(); window.recetteRetenirImpression = false; });
  assert.equal(await bouton("dimensions").count(), 0);
  assert(await page.evaluate(() => window.recetteArretsImpression >= 3));
  await bouton("portee").selectOption("tout");
  await rapport("300 x 100 x 10");
  await verifierOmissions();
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
  console.log("Impression 3D : plateau, parois, interruptions, profils, STL et omissions annoncées avant export.");

  // Isoler la plaque et le rectangle pour que seules ses arêtes devenues sans face exportée soient comptées.
  const modeleAretes = structuredClone(f.modele);
  delete modeleAretes.racine.aretes[f.areteLibre];
  delete modeleAretes.annotations.guides[f.guide];
  const aretesRectangle = Object.keys(modeleAretes.racine.aretes);
  assert.equal(aretesRectangle.length, 4);
  assert(aretesRectangle.includes(f.areteFace));
  const rAretes = await ctx.request.put(`${BASE}/sandbox/planches/${nomPlancheAretes}`, {
    data: { nom: "Recette des arêtes non exportées", modele: modeleAretes, versionBase: 0, operations: [] },
  });
  assert(rAretes.ok(), `fixture des arêtes non exportées : ${rAretes.status()} ${await rAretes.text()}`);
  await reouvrir(nomPlancheAretes, f.plaque);
  // Les deux dessins partagent l'identifiant de la plaque. Attendre le rectangle de la nouvelle Planche.
  await page.waitForFunction(({ face, areteLibre }) => {
    const c = window.fadiPlanche?.modele().racine;
    return Boolean(c?.faces[face] && !c.aretes[areteLibre]);
  }, { face: f.face, areteLibre: f.areteLibre });
  const choisir = (ids) => page.evaluate((selection) => window.fadiPlanche.choisir(selection), ids);
  await ouvrirControle();
  await choisir([f.plaque, f.areteFace]);
  assert.deepEqual(await page.evaluate(() => window.fadiPlanche.selection()), [f.plaque, f.areteFace]);
  assert.equal(await bouton("portee").inputValue(), "selection");
  for (const [champ, valeur] of Object.entries({ x: "200", y: "120", z: "20", echelle: "20", seuil: "10.1" })) await choix(champ).fill(valeur);
  const verifierPlaque = async () => {
    const stl = await octets(() => bouton("exporter").click());
    assert.equal((stl.match(/facet normal/g) ?? []).length, 12);
    assert.equal(stl, seul, "Le STL doit avoir les mêmes octets que la plaque seule.");
  };
  await rapport("200 x 100 x 10");
  await verifierOmissions(1, 0);
  await verifierPlaque();

  const masquer = async (ids) => {
    await choisir(ids);
    await page.locator('[data-planche-menu-bandeau="edition"]').click();
    await page.locator('[data-planche-menu-bandeau-entree="masquer"]').click();
    await page.waitForFunction((entites) => {
      const c = window.fadiPlanche.modele().racine;
      return entites.every((id) => (c.faces[id] ?? c.aretes[id])?.masquee);
    }, ids);
  };
  await masquer([f.face]);
  await bouton("portee").selectOption("tout");
  await rapport("200 x 100 x 10");
  await verifierOmissions(4, 0);
  await verifierPlaque();

  await masquer([f.areteFace]);
  await rapport("200 x 100 x 10");
  await verifierOmissions(3, 0);
  await verifierPlaque();

  await masquer(aretesRectangle.filter((id) => id !== f.areteFace));
  await rapport("200 x 100 x 10");
  assert.equal(await bouton("omis").count(), 0, "Un rectangle entièrement masqué ne produit aucun avis.");
  await verifierPlaque();
  console.log("Impression 3D : une arête sélectionnée sans sa face, puis 4, 3 et 0 arêtes visibles ; STL de la plaque identique.");

  // Des faces coïncidentes opposées ont un volume nul malgré leurs arêtes jointives. Un cube de 0,1 mm à 1:1 000 000
  // est volumique, mais ses sommets coïncident après l'arrondi d'écriture du STL.
  const rP2 = await ctx.request.put(`${BASE}/sandbox/planches/${nomPlancheP2}`, { data: { nom: "Recette des refus STL", modele: fP2.modele, versionBase: 0, operations: [] } });
  assert(rP2.ok(), `fixture des refus STL : ${rP2.status()} ${await rP2.text()}`);
  await reouvrir(nomPlancheP2, fP2.volumeNul);
  await page.evaluate((id) => window.fadiPlanche.choisir([id]), fP2.volumeNul);
  await ouvrirControle();
  const telechargementsInterdits = [];
  page.on("download", (dl) => telechargementsInterdits.push(dl.suggestedFilename()));
  const verifierRefus = async (motif) => {
    await bouton("exporter").click();
    const refus = page.locator(`[data-impression-refus='${motif}']`);
    await refus.waitFor();
    assert((await refus.innerText()).trim(), `Le refus ${motif} doit indiquer son motif.`);
    assert.equal(await bouton("forcer").count(), 0);
    assert.deepEqual(telechargementsInterdits, []);
  };

  for (const [champ, valeur] of Object.entries({ x: "200", y: "120", z: "20", echelle: "20", seuil: "0.6" })) await choix(champ).fill(valeur);
  await bouton("lancer").click();
  await bouton("volume-nul").filter({ hasText: "Faux solide témoin" }).waitFor();
  await verifierRefus("volume-nul");
  await page.screenshot({ path: `${OUT}/impression-refus-volume-nul.png` });

  await page.evaluate((id) => window.fadiPlanche.choisir([id]), fP2.petitCube);
  await choix("echelle").fill("1000000");
  await bouton("lancer").click();
  await bouton("dimensions").waitFor();
  assert.equal(await bouton("volume-nul").filter({ hasText: "Cube témoin" }).count(), 0);
  await verifierRefus("degenerescence");
  await page.screenshot({ path: `${OUT}/impression-refus-degenerescence.png` });

  assert.equal(await page.evaluate(() => window.fadiPlanche.pas()), 0);
  assert.deepEqual(erreurs, []);
  console.log("Impression 3D : les deux refus STL sont motivés, sans forçage ni téléchargement.");
} finally { await browser.close(); }
