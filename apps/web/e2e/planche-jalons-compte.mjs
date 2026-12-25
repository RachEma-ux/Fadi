/**
 * Recette F19 « jalons sur le compte » (suite du lot 1 ; accord du coordinateur sous délégation, 30.11.2026 ; rien de
 * visible de nouveau). Deux appareils du même compte : A (ce navigateur) et B (un autre contexte, même session, aucune
 * donnée locale) :
 * - A pose un jalon « Esquisse », en dérive une variante, y pose le jalon « Variante 1 » : registre, contenus et origine
 *   partent sur le serveur ;
 * - B ouvre la variante depuis son compte : origine (« jalon « Esquisse » ») et jalon « Variante 1 » (même empreinte)
 *   présents ; la consultation du jalon relit son contenu du serveur (aucune copie locale) ;
 * - B pose un jalon « Retour B » ; A, en revenant sur la variante, voit les deux jalons (registres réunis, rien perdu) ;
 * - (22.12.2026) un jalon lourd (plus de 256 Ko) arrive sur le compte et se relit sur B ; un jalon que le compte refuse le
 *   dit dans « Versions et jalons », et repart à la réouverture de la Planche ;
 * - aucune erreur JavaScript. Captures dans OUT.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-jalons-compte node apps/web/e2e/planche-jalons-compte.mjs
 */
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-jalons-compte";
mkdirSync(OUT, { recursive: true });
let echecs = 0;
const check = (nom, ok, detail = "") => {
  console.log(`${ok ? "✓" : "✗"} ${nom}${detail ? ` — ${detail}` : ""}`);
  if (!ok) echecs++;
};

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
const erreurs = [];

/** Outils de recette d'une page de la Planche. */
function outils(page) {
  const racine = page.locator("[data-sandbox-planche]");
  const vue = page.locator("[data-planche-vue]");
  const modele = () => page.evaluate(() => window.fadiPlanche.modele());
  const panneau = (id) => racine.locator(`[data-planche-panneau='${id}']`);
  const deuxTemps = async (touche) => {
    await vue.focus();
    await page.keyboard.press("Control+Shift+Space");
    await page.waitForTimeout(80);
    await page.keyboard.press(touche);
    await page.waitForTimeout(200);
  };
  const versions = async () => {
    if ((await panneau("versions-jalons").count()) === 0) await deuxTemps("v");
    await panneau("versions-jalons").waitFor({ timeout: 5000 });
  };
  const jalons = () =>
    racine.locator("[data-planche-versions-jalon]").evaluateAll((l) =>
      l.map((x) => ({ id: x.getAttribute("data-planche-versions-jalon"), nom: x.querySelector("b")?.textContent ?? "", empreinte: (x.querySelector("small")?.textContent ?? "").match(/empreinte ([0-9a-f]{4}…[0-9a-f]{4})/)?.[1] ?? null })),
    );
  return {
    racine,
    vue,
    modele,
    panneau,
    deuxTemps,
    versions,
    jalons,
    definitions: async () => Object.keys((await modele()).definitions).length,
    nomCourant: () => page.locator("[data-planche-menu-ouvrir]").getAttribute("data-planche-nom"),
    async ouvrirPlanche() {
      await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
      await page.waitForFunction(() => !!window.fadiPlanche);
      await page.waitForTimeout(800);
    },
    async rectangleGroupe(fx, fy) {
      const faces = Object.keys((await modele()).racine.faces).length;
      await vue.focus();
      await page.keyboard.press("r");
      const b = await page.locator("[data-planche-vue] canvas").boundingBox();
      await page.mouse.move(b.x + b.width * fx, b.y + b.height * fy, { steps: 4 });
      await page.mouse.click(b.x + b.width * fx, b.y + b.height * fy);
      await page.mouse.move(b.x + b.width * fx + 60, b.y + b.height * fy + 30, { steps: 4 });
      await page.keyboard.type("4;3");
      await page.keyboard.press("Enter");
      await page.waitForFunction((n) => Object.keys(window.fadiPlanche.modele().racine.faces).length > n, faces);
      await page.keyboard.press("Space");
      await page.keyboard.press("Control+a");
      await page.waitForTimeout(120);
      await page.keyboard.press("Control+g");
      await page.waitForTimeout(300);
      await page.keyboard.press("Escape");
    },
    async poserJalon(nom) {
      await this.versions();
      const n = await racine.locator("[data-planche-versions-jalon]").count();
      await racine.locator("[data-planche-versions-poser]").click();
      await page.locator("[data-planche-mesures-jalon]").waitFor({ timeout: 5000 });
      await page.locator("[data-planche-mesures]").fill(nom);
      await page.locator("[data-planche-mesures]").press("Enter");
      await page.waitForFunction((k) => document.querySelectorAll("[data-planche-versions-jalon]").length === k, n + 1, { timeout: 5000 });
    },
    async choisirJalon(nom) {
      await racine.locator("[data-planche-versions-jalon]").filter({ has: page.locator("b", { hasText: nom }) }).locator("button").click();
      await page.waitForTimeout(150);
    },
    async ouvrir(id, duCompte = false) {
      await page.locator("[data-planche-menu-ouvrir]").click();
      const sel = duCompte ? `[data-planche-ouvrir-compte='${id}']` : `[data-planche-ouvrir='${id}']`;
      if ((await page.locator(sel).count()) === 0) await page.locator("[data-planche-menu-item='ouvrir']").click();
      await page.locator(sel).click();
      await page.waitForTimeout(1200);
    },
  };
}

try {
  // ——— Appareil A
  const ctxA = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, locale: "fr-CH" });
  const pageA = await ctxA.newPage();
  pageA.setDefaultTimeout(30000);
  pageA.on("pageerror", (e) => erreurs.push(`A : ${e.message}`));
  await inscrireDansLaPage(pageA, `jalons-compte-${Date.now()}@example.com`, "planche-jalons-ci-123", BASE);
  await pageA.waitForURL(/\/(accueil|projets)$/);
  await pageA.goto(`${BASE}/sandbox`);
  const A = outils(pageA);
  await A.ouvrirPlanche();
  const api = async (chemin) => {
    const r = await ctxA.request.get(`${BASE}${chemin}`);
    return r.ok() ? r.json() : null;
  };
  const attendre = async (condition, nom) => {
    const fin = Date.now() + 20000;
    for (;;) {
      const v = await condition();
      if (v) return v;
      if (Date.now() > fin) throw new Error(`attente : ${nom}`);
      await pageA.waitForTimeout(300);
    }
  };

  await A.rectangleGroupe(0.35, 0.55);
  await A.poserJalon("Esquisse");
  const esquisse = (await A.jalons()).find((j) => j.nom === "Esquisse");
  const vb = await attendre(async () => {
    const v = await api("/sandbox/planches/brouillon/versions");
    return v && v.jalons.includes(esquisse.id) ? v : null;
  }, "jalon Esquisse sur le serveur");
  check("A : le jalon « Esquisse » et son contenu sont sur le compte", vb.registre.jalons.some((j) => j.id === esquisse.id && j.nom === "Esquisse"), JSON.stringify(vb.jalons));

  await A.choisirJalon("Esquisse");
  const origineNom = await A.nomCourant();
  await A.racine.locator("[data-planche-versions-deriver]").click();
  await pageA.waitForFunction((n) => document.querySelector("[data-planche-menu-ouvrir]")?.getAttribute("data-planche-nom") !== n, origineNom, { timeout: 10000 });
  await pageA.waitForTimeout(800);
  const varianteNom = await A.nomCourant();
  await A.rectangleGroupe(0.2, 0.3);
  await A.poserJalon("Variante 1");
  const jalonsA = await A.jalons();
  const liste = await attendre(async () => {
    const l = await api("/sandbox/planches");
    return l?.planches.find((p) => p.nom === varianteNom) ? l : null;
  }, "variante sur le serveur");
  const varianteId = liste.planches.find((p) => p.nom === varianteNom).id;
  const vv = await attendre(async () => {
    const v = await api(`/sandbox/planches/${varianteId}/versions`);
    return v && v.infos?.origine && v.jalons.length === 1 ? v : null;
  }, "origine et jalon de la variante sur le serveur");
  check("A : origine de la variante (Planche et jalon « Esquisse ») sur le compte", vv.infos.origine.planche === "brouillon" && vv.infos.origine.jalon === esquisse.id && vv.infos.origine.nomJalon === "Esquisse", JSON.stringify(vv.infos));
  const modeleVariante = JSON.stringify((await A.modele()).racine.occurrences);

  // ——— Appareil B : même compte, rien dans ce navigateur.
  const ctxB = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, locale: "fr-CH", storageState: { cookies: await ctxA.cookies(), origins: [] } });
  const pageB = await ctxB.newPage();
  pageB.setDefaultTimeout(30000);
  pageB.on("pageerror", (e) => erreurs.push(`B : ${e.message}`));
  await pageB.goto(`${BASE}/sandbox`);
  const B = outils(pageB);
  await B.ouvrirPlanche();
  await B.ouvrir(varianteId, true);
  await pageB.waitForFunction((n) => document.querySelector("[data-planche-menu-ouvrir]")?.getAttribute("data-planche-nom") === n, varianteNom, { timeout: 10000 });
  // Le nom s'affiche avant que le dessin soit posé : le dessin est attendu, puis jugé.
  await pageB.waitForFunction((voulu) => JSON.stringify(window.fadiPlanche.modele().racine.occurrences) === voulu, modeleVariante, { timeout: 10000 }).catch(() => {});
  check("B : la variante s'ouvre depuis le compte, avec son dessin", JSON.stringify((await B.modele()).racine.occurrences) === modeleVariante);
  await B.versions();
  await B.racine.locator("[data-planche-versions-jalon]").first().waitFor({ timeout: 10000 });
  const origineB = (await B.racine.locator("[data-planche-versions-origine]").textContent().catch(() => "")) ?? "";
  check("B : origine de la variante affichée (jalon « Esquisse »)", origineB.includes("jalon « Esquisse »"), origineB);
  const jalonsB = await B.jalons();
  check("B : le jalon « Variante 1 » est là, même empreinte qu'en A", JSON.stringify(jalonsB) === JSON.stringify(jalonsA), JSON.stringify(jalonsB));
  await B.choisirJalon("Variante 1");
  await B.deuxTemps("g");
  await B.racine.locator("[data-planche-consultation]").waitFor({ timeout: 10000 }).catch(() => undefined);
  const bandeauB = (await B.racine.locator("[data-planche-consultation]").textContent().catch(() => "")) ?? "";
  check("B : consulter « Variante 1 » relit son contenu du compte", bandeauB.includes("« Variante 1 »") && (await B.definitions()) >= 1, bandeauB);
  await pageB.screenshot({ path: `${OUT}/b-consultation.png` });
  await B.deuxTemps("g");
  await B.poserJalon("Retour B");
  const jalonsB2 = await B.jalons();
  await attendre(async () => {
    const v = await api(`/sandbox/planches/${varianteId}/versions`);
    return v && v.jalons.length === 2 ? v : null;
  }, "jalon de B sur le serveur");

  // ——— Retour sur A : la variante réunit les jalons des deux appareils.
  await A.ouvrir("brouillon");
  await A.ouvrir(varianteId);
  await A.versions();
  await pageA.waitForFunction(() => document.querySelectorAll("[data-planche-versions-jalon]").length === 2, null, { timeout: 10000 }).catch(() => undefined);
  const jalonsA2 = await A.jalons();
  check("A : les deux jalons (« Retour B » et « Variante 1 »), rien perdu", JSON.stringify(jalonsA2) === JSON.stringify(jalonsB2), JSON.stringify(jalonsA2));
  await pageA.screenshot({ path: `${OUT}/a-jalons-reunis.png` });

  // ——— Jalon lourd : refusé, il le dit ; accepté, il se relit sur l'autre appareil.
  const sort = (page, nom) => page.locator("[data-planche-versions-jalon]").filter({ has: page.locator("b", { hasText: nom }) }).locator("[data-planche-versions-sort]");
  check("aucun avis tant que les jalons sont sur le compte", (await pageA.locator("[data-planche-versions-sort]").count()) === 0);
  await A.vue.focus();
  await pageA.keyboard.press("Alt+F1");
  const natif = pageA.locator("[data-planche-natif-exporter]");
  await natif.waitFor();
  const [d] = await Promise.all([pageA.waitForEvent("download"), natif.click()]);
  const planche = JSON.parse(readFileSync(await d.path(), "utf8"));
  const lourd = JSON.parse(planche.modele);
  const vide = Object.fromEntries(Object.keys(lourd.modele.racine).map((k) => [k, {}]));
  lourd.modele.definitions.releve = { id: "releve", nom: "Relevé", genre: "composant", contenu: vide, description: '"'.repeat(3 * 1024 * 1024) };
  const texte = JSON.stringify(lourd);
  const [choix] = await Promise.all([pageA.waitForEvent("filechooser"), pageA.locator("[data-planche-natif-importer]").click()]);
  await choix.setFiles({ name: "lourd.planche", mimeType: "application/json", buffer: Buffer.from(JSON.stringify({ ...planche, nom: "Relevé lourd", empreinte: createHash("sha256").update(texte, "utf8").digest("hex"), modele: texte }), "utf8") });
  await pageA.waitForFunction(() => !!window.fadiPlanche.modele().definitions.releve);
  const lourdNom = await A.nomCourant();
  const refuser = (route) => (route.request().method() === "PUT" ? route.fulfill({ status: 413, contentType: "application/json", body: '{"error":"payload_too_large"}' }) : route.continue());
  await pageA.route("**/sandbox/planches/*/jalons/*", refuser);
  await A.poserJalon("Relevé complet");
  await sort(pageA, "Relevé complet").waitFor();
  const avis = (await sort(pageA, "Relevé complet").textContent()) ?? "";
  check("A : le jalon refusé le dit", avis === "Trop lourd pour votre compte : gardé dans ce navigateur seulement.", avis);
  await pageA.screenshot({ path: `${OUT}/a-jalon-refuse.png` });
  await pageA.unroute("**/sandbox/planches/*/jalons/*", refuser);
  const lourdId = await attendre(async () => (await api("/sandbox/planches"))?.planches.find((p) => p.nom === lourdNom)?.id ?? null, "Planche lourde sur le serveur");
  await A.ouvrir("brouillon");
  await A.ouvrir(lourdId);
  await attendre(async () => ((await api(`/sandbox/planches/${lourdId}/versions`))?.jalons.length === 1), "jalon lourd sur le serveur");
  await A.versions();
  await sort(pageA, "Relevé complet").waitFor({ state: "detached" });
  check("A : Planche rouverte, le jalon lourd est parti sur le compte et l'avis disparaît", (await A.jalons()).length === 1);
  await pageB.reload();
  await B.ouvrirPlanche();
  await B.ouvrir(lourdId, true);
  await B.versions();
  await B.choisirJalon("Relevé complet");
  await B.deuxTemps("g");
  await B.racine.locator("[data-planche-consultation]").waitFor();
  const lu = await pageB.evaluate(() => window.fadiPlanche.modele().definitions.releve?.description.length ?? 0);
  check("B : le jalon lourd se relit en entier depuis le compte", lu === 3 * 1024 * 1024, `${lu} caractères`);
} catch (e) {
  check("déroulé de la recette", false, e instanceof Error ? e.message : String(e));
}
check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
await browser.close();
if (echecs) {
  console.log(`${echecs} contrôle(s) en échec`);
  process.exit(1);
}
