/**
 * La recette publie son MNT synthétique à lacunes sur base jetable (rayon de 500 m).
 * K1_LIEU contient le JSON {lon,lat,id} de son centre et de sa version. Aucun appui de production.
 * P.118 sert uniquement de témoin d’ouverture de l’Atelier : sans position déclarée, il ne reçoit aucun relief.
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdirSync, readFileSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { preparerMntK1 } from "./lib-k1-mnt.mjs";

assert.equal(process.env.FADI_RECETTE_JETABLE, "oui");
const base = new URL(process.env.BASE_URL).origin;
await preparerMntK1(base);
const { lon, lat, id } = JSON.parse(process.env.K1_LIEU);
const systemeVertical = "EPSG:5728"; // celui du MNT synthétique (lib-k1-mnt.mjs)
const out = process.env.OUT ?? "atelier-captures/k1";
mkdirSync(out, { recursive: true });

async function emettre(page) {
  await page.goto(base + "/geodata");
  await page.locator("[data-gd-moteur]").first().waitFor();
  await page.locator("body").press("Alt+q");
  await page.locator("[data-gd-site-lon]").fill(lon.toFixed(6));
  await page.locator("[data-gd-site-lat]").fill(lat.toFixed(6));
  await page.locator("[data-gd-site-coordonnees] button[type=submit]").click();
  await page.locator("[data-gd-site-lieu]").filter({ hasText: String(lat).slice(0, 5) }).waitFor();
  const formulaire = page.locator("[data-k1-transmission]");
  assert.ok(await formulaire.isHidden(), "section pliée par défaut");
  await page.locator(".gd-k1 > summary").click();
  const telecharger = formulaire.locator("button[type=submit]");
  await telecharger.locator('[data-tabler="download"]').waitFor();
  assert.equal((await telecharger.innerText()).trim(), await page.locator("html").getAttribute("lang") === "en" ? "Download terrain" : "Télécharger le relief");
  assert.ok(await telecharger.isDisabled());
  await formulaire.locator("[name=nord]").fill("0");
  await formulaire.locator("[name=produit]").selectOption("MNT");
  await formulaire.locator("[name=version]").selectOption(id);
  assert.ok(await telecharger.isDisabled());
  await formulaire.locator("[name=zero]").fill("0");
  await telecharger.scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${out}/${await page.locator("html").getAttribute("lang")}-${page.viewportSize().width}-geodata.png` });
  const lecture = page.waitForResponse(r => r.url().endsWith("/terrain/k1"));
  const fichier = page.waitForEvent("download");
  await telecharger.click();
  const reponse = await lecture;
  assert.equal(reponse.status(), 200);
  const preuve = await reponse.json();
  const chemin = await (await fichier).path();
  const doc = JSON.parse(readFileSync(chemin, "utf8"));
  assert.deepEqual(doc, preuve.contrat);
  assert.equal(doc.terrain.versionId, id);
  assert.equal(doc.repere.zero, 0);
  assert.doesNotMatch(JSON.stringify(doc), /"projectId"|"recu"|"altitude":(?:null|-?\d)/);
  const points = doc.terrain.profils.flat();
  assert.ok(points.some(p => p.couverte) && points.some(p => !p.couverte));
  return { chemin, preuve };
}

// Observer les tampons de la vraie scène, y compris quand le panneau est fermé.
function suivreTampons() {
  const gl = WebGL2RenderingContext.prototype;
  const { bufferData, deleteBuffer } = gl;
  const tailles = new Map();
  gl.bufferData = function(cible, donnees, ...reste) {
    const resultat = bufferData.call(this, cible, donnees, ...reste);
    if (cible === this.ELEMENT_ARRAY_BUFFER && donnees instanceof Uint32Array)
      tailles.set(this.getParameter(this.ELEMENT_ARRAY_BUFFER_BINDING), donnees.length);
    return resultat;
  };
  gl.deleteBuffer = function(tampon) {
    tailles.delete(tampon);
    return deleteBuffer.call(this, tampon);
  };
  window.maillagePresent = n => [...tailles.values()].includes(n);
}

function indicesAttendus(rangs) {
  let n = 0;
  for (let y = 1; y < rangs.length; y++) for (let x = 1; x < rangs[y].length; x++) {
    if (!rangs[y-1][x-1].couverte || !rangs[y][x].couverte) continue;
    if (rangs[y-1][x].couverte) n += 3;
    if (rangs[y][x-1].couverte) n += 3;
  }
  return n;
}

async function versions(page, touche) {
  await page.locator("[data-planche-vue]").focus();
  await page.keyboard.press("Control+Shift+Space");
  await page.keyboard.press(touche);
}

/** Emplacement, ±0,00 et système vertical saisis dans la Planche, comme une personne ; `lat` décale le site au besoin. */
async function declarerSite(page, { premier, latitude, nord }) {
  const racine = page.locator("[data-sandbox-planche]");
  const point = v => String(v).replace(".", ",");
  if (premier) {
    await racine.locator("[data-planche-menu-ouvrir]").click();
    await racine.locator('[data-planche-menu-item="extensions"]').click();
    await page.locator('[data-planche-extension-interrupteur="emplacement"]').click();
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
  }
  await racine.locator('[data-planche-panneau-icone="emplacement"]').click();
  const lieu = racine.locator("[data-planche-lieu]");
  for (const [champ, valeur] of [["lieu", "Site d'essai"], ["latitude", point(latitude)], ["longitude", point(lon.toFixed(6))], ["nord", point(nord)]])
    await lieu.locator(`[data-planche-lieu-champ="${champ}"]`).fill(valeur);
  await lieu.locator("[data-planche-lieu-enregistrer]").click();
  if (premier) {
    const zero = racine.locator("[data-planche-zero]");
    await zero.locator("summary").click();
    await zero.locator("[data-planche-zero-valeur]").click();
    await zero.locator("[data-planche-zero-saisie]").fill("0,00");
    await zero.locator("[data-planche-zero-saisie]").press("Enter");
    await racine.locator('[data-planche-zero="0"]').waitFor();
    await zero.locator("[data-planche-zero-systeme]").fill(systemeVertical);
    await zero.locator("[data-planche-zero-systeme]").press("Enter");
  }
  await page.locator('[data-sandbox-planche] [data-planche-panneau-icone="affichage"]').click();
}

/** Le document ne se pose pas : sans repère déclaré, ou avec un repère différent, le motif est affiché. */
async function refuser(page, chemin, n, etat, motif, capture) {
  const panneau = page.locator("[data-terrain-a10]");
  await panneau.locator("input[type=file]").setInputFiles(chemin);
  await page.locator(`[data-terrain-a10="${etat}"][aria-busy="false"]`).waitFor();
  assert.match(await panneau.innerText(), motif);
  assert.equal(await page.evaluate(n => window.maillagePresent(n), n), false);
  await panneau.locator("button.terrain-a10-ouvrir").scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${out}/${capture}.png` });
}

async function controler(page, { chemin, preuve }, nom) {
  const panneau = page.locator("[data-terrain-a10]");
  const entree = panneau.locator("input[type=file]");
  const n = indicesAttendus(preuve.contrat.terrain.profils);
  const attendre = present => page.waitForFunction(([n, present]) => window.maillagePresent(n) === present, [n, present]);
  assert.ok(n > 0);
  await attendre(false);
  assert.ok(await entree.isHidden());
  assert.equal((await panneau.locator("button.terrain-a10-ouvrir").innerText()).trim(),
    nom.startsWith("en") ? "Open a terrain file" : "Ouvrir un relief");
  if (nom.endsWith("-planche")) {
    const en = nom.startsWith("en");
    await refuser(page, chemin, n, "site-non-compare", en ? /Not evaluated: no location/ : /Non évalué : aucun emplacement/, nom + "-sans-emplacement");
    await declarerSite(page, { premier: true, latitude: (lat + 0.01).toFixed(6), nord: 10 });
    await refuser(page, chemin, n, "site-different", en ? /Location difference[\s\S]*1,11[0-9.]* m[\s\S]*10°/ : /Écart d’emplacement[\s\S]*1\s11[0-9,]* m[\s\S]*10°/, nom + "-autre-site");
    await declarerSite(page, { premier: false, latitude: lat.toFixed(6), nord: 0 });
  }
  const choisir = page.waitForEvent("filechooser");
  await panneau.locator("button.terrain-a10-ouvrir").click();
  await (await choisir).setFiles(chemin);
  await attendre(true);
  const affiche = page.locator('[data-terrain-a10="evalue"]');
  const couverture = affiche.locator(`[data-terrain-a10-couverture="${preuve.qualification.couverture}"]`);
  await couverture.filter({ hasText: nom.startsWith("en") ? "outside coverage" : "hors couverture" }).waitFor();
  await affiche.locator('[data-terrain-a10-positionnement="non-evalue"]').waitFor();
  assert.ok(await panneau.evaluate(e => e.scrollWidth <= e.clientWidth + 1));
  await panneau.locator("button.terrain-a10-ouvrir").scrollIntoViewIfNeeded();
  await page.screenshot({ path: out + "/" + nom + ".png" });
  await entree.setInputFiles({ name: "autre.json", mimeType: "application/json", buffer: Buffer.from("{}") });
  await attendre(false);
  await entree.setInputFiles(chemin);
  await attendre(true);
  // Refus simulé du serveur lors d’une relecture, après une première lecture réelle.
  await page.route("**/geodata/api/terrain/k1", route => route.fulfill({ status: 403 }), { times: 1 });
  const retrait = page.waitForResponse(r => r.url().endsWith("/terrain/k1") && r.status() === 403);
  // Une relecture réussie vaut 60 s (useTerrainK1) : avancer l'horloge de la page pour que le retour relise.
  await page.evaluate(() => { const maintenant = Date.now; Date.now = () => maintenant() + 61_000; });
  await page.evaluate(() => window.dispatchEvent(new Event("pageshow")));
  await retrait;
  await attendre(false);
  await page.locator('[data-terrain-a10="version-numerique-non-attestee"][aria-busy="false"]').waitFor();
  assert.equal(await couverture.count(), 0);
  if (nom.endsWith("-planche")) {
    await versions(page, "v");
    await page.locator("[data-planche-versions-poser]").click();
    await page.locator("[data-planche-mesures-jalon]").fill("Témoin K1");
    await page.locator("[data-planche-mesures]").press("Enter");
    const jalon = page.locator("[data-planche-versions-jalon]").filter({ hasText: "Témoin K1" });
    await jalon.waitFor();
    await page.locator('[data-sandbox-planche] [data-planche-panneau-icone="affichage"]').click();
    await entree.setInputFiles(chemin);
    await attendre(true);
    await versions(page, "v");
    await jalon.locator("button").click();
    await versions(page, "g");
    await page.locator("[data-planche-consultation]").waitFor();
    await attendre(false);
    console.log(nom, "consultation historique sans tuiles");
  }
  console.log(nom, n, "indices", "couverture vérifiée, appuis non évalués, retrait vérifié");
}
/** L'Atelier ne déclare pas de position géographique : le relief y est dit non évalué, jamais posé. */
async function controlerAtelier(page, { chemin, preuve }, nom) {
  await refuser(page, chemin, indicesAttendus(preuve.contrat.terrain.profils), "site-non-compare",
    nom.startsWith("en") ? /Not evaluated: no location/ : /Non évalué : aucun emplacement/, nom);
  console.log(nom, "relief non posé, aucun emplacement");
}
async function ouvrirAtelier(page) {
  await page.goto(`${base}/projets`);
  await page.locator(".example-card").filter({ hasText: "P.118" }).first().locator("button").first().click();
  await page.waitForURL(/\/projets\/proj_/);
  const projet = page.url().split("?")[0];
  await page.goto(`${projet}?module=atelier`);
  await page.locator(".plan2d .plan-objets [data-objet]").first().waitFor();
  await page.locator(".barre-mode").getByRole("button", { name: "3D", exact: true }).click();
  await page.waitForFunction(() => window.fadiMesures3D?.moteur === "webgl2" && window.fadiMesures3D.triangles > 0);
  const affichage = page.locator('[data-panneau-icone="affichage"]');
  if (!await affichage.isVisible()) {
    const reglages = page.locator("[data-reglages]");
    await reglages.locator("summary").click();
    await reglages.locator("[data-disposition-canevas]").click();
    await affichage.waitFor();
    // Le menu ⚙ reste ouvert après le choix : le refermer par son résumé (Échap ne ferme pas un <details>).
    if (await page.locator("[data-reglages][open]").count()) await reglages.locator("summary").click();
  }
  await affichage.click();
}

const navigateur = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
try {
  for (const langue of ["fr", "en"]) for (const width of [1280, 390]) {
    const page = await navigateur.newPage({ viewport: { width, height: 850 }, hasTouch: width < 500, isMobile: width < 500 });
    await page.addInitScript(suivreTampons);
    const erreurs = [];
    page.on("pageerror", e => erreurs.push(e.message));
    page.on("response", r => {
      if (!r.url().endsWith("/terrain/k1")) return;
      assert.ok(!("projectId" in r.request().postDataJSON()));
      console.log("POST K1", r.status());
    });
    const cas = langue + "-" + width;
    try {
      await page.goto(base + "/inscription");
      if (langue === "en") await page.locator("[data-choix-langue]").selectOption("en");
      await page.waitForFunction(l => document.documentElement.lang === l, langue);
      await inscrireDansLaPage(page, randomUUID() + "@example.test", randomUUID() + "Aa1!", base, { dejaSurLaPage: true });
      await page.waitForURL(/\/(accueil|projets)$/);
      const document = await emettre(page);
      await page.goto(base + "/sandbox");
      await page.locator("[data-planche-vue] canvas").waitFor();
      await page.locator('[data-sandbox-planche] [data-planche-panneau-icone="affichage"]').click();
      await controler(page, document, cas + "-planche");
      await ouvrirAtelier(page);
      await controlerAtelier(page, document, cas + "-atelier");
      assert.deepEqual(erreurs, []);
    } catch (e) {
      console.error(cas, erreurs, await page.locator("[data-terrain-a10] [role=status], [data-k1-transmission] [role=alert]").allTextContents());
      await page.screenshot({ path: out + "/" + cas + "-echec.png" });
      throw e;
    } finally { await page.close(); }
  }
} finally { await navigateur.close(); }
