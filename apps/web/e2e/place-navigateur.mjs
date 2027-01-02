/**
 * Place du navigateur pleine (CPT-136). La base locale est réellement remplie jusqu'au refus de Chromium (quota posé par
 * le protocole du navigateur ; il garde sa mesure une trentaine de secondes) :
 * - un ancien modèle relisible au serveur est retiré et le dessin s'enregistre ;
 * - quand cela ne suffit plus, la Planche et Paramètres disent ce qui prend la place, et rien de non envoyé n'a disparu ;
 * - la place revenue, « Réessayer » enregistre.
 * Chromium ne rend la place d'une valeur effacée que depuis son nouveau moteur de stockage ; avant (141, celui de la CI),
 * rien ne la rend, pas même la suppression de la base. La recette le mesure d'abord. Sur un tel navigateur, le refus levé
 * par le retrait est imposé à l'écriture, et la place revient par un quota plus grand ; les contrôles sont les mêmes.
 * CAPTURES=1 : images à 390 et 1280 px, en français et en anglais.
 */
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { interceptionStable } from "./lib-interception-stable.mjs";

const BASE = process.env.BASE_URL ?? "http://localhost:3001";
const OUT = process.env.OUT ?? "e2e-out/place-navigateur";
const CAPTURES = process.env.CAPTURES === "1";
mkdirSync(OUT, { recursive: true });
let echecs = 0;
const check = (nom, ok, detail = "") => {
  console.log(`${ok ? "✓" : "✗"} ${nom}${detail ? ` — ${detail}` : ""}`);
  if (!ok) echecs++;
};

const browser = interceptionStable(await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined }));
try {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: CAPTURES ? 2 : 1, locale: "fr-CH" });
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  await inscrireDansLaPage(page, `place-${Date.now()}@example.com`, "place-navigateur-ci-123", BASE);
  await page.waitForURL(/\/(accueil|projets)$/);
  await page.goto(`${BASE}/sandbox`);
  await page.waitForFunction(() => !!window.fadiPlanche, null, { timeout: 60000 });
  const etat = page.locator("[data-planche-brouillon]");
  await page.waitForFunction(() => document.querySelector("[data-planche-brouillon]")?.getAttribute("data-sauvegarde") !== "chargement");

  const cdp = await context.newCDPSession(page);
  /** Les fichiers de l'application (service worker) comptent dans la même place : on attend qu'ils soient tous là. */
  const occupe = () => page.evaluate(async () => (await navigator.storage.estimate()).usage ?? 0);
  await page.evaluate(() => navigator.serviceWorker?.ready);
  for (let avant = -1, ici = await occupe(); ici !== avant;) { avant = ici; await page.waitForTimeout(1500); ici = await occupe(); }
  const rendLaPlace = await page.evaluate(async () => {
    const nom = "recette-place-rendue", usage = async () => (await navigator.storage.estimate()).usage ?? 0;
    const db = await new Promise((r, e) => { const o = indexedDB.open(nom); o.onupgradeneeded = () => o.result.createObjectStore("a"); o.onsuccess = () => r(o.result); o.onerror = () => e(o.error); });
    const faire = (f) => new Promise((r, e) => { const t = db.transaction("a", "readwrite"); f(t.objectStore("a")); t.oncomplete = () => r(); t.onabort = () => e(t.error); });
    let texte = ""; while (texte.length < 3_000_000) texte += Math.random().toString(36).slice(2);
    await faire((s) => s.put(texte, 1));
    const pleine = await usage();
    await faire((s) => s.delete(1));
    await new Promise((r) => setTimeout(r, 1000));
    const rendue = pleine - (await usage()) > 2_000_000;
    db.close(); indexedDB.deleteDatabase(nom);
    return rendue;
  });
  console.log(`Chromium ${browser.version()} ${rendLaPlace ? "rend" : "ne rend pas"} la place d'une valeur effacée.`);
  const poserQuota = async (marge) => {
    await cdp.send("Storage.overrideQuotaForOrigin", { origin: new URL(BASE).origin, quotaSize: (await occupe()) + marge });
    // Chromium garde sa mesure de la place une trentaine de secondes : le quota posé ne vaut qu'ensuite.
    await page.waitForTimeout(31000);
  };
  await poserQuota(14_000_000);
  /** Écrit ou lit directement la base locale de l'application, comme l'aurait laissée une session précédente. */
  const base = (f, arg) => page.evaluate(async ([source, a]) => {
    const db = await new Promise((r, e) => { const o = indexedDB.open("fadi-local"); o.onsuccess = () => r(o.result); o.onerror = () => e(o.error); });
    const attendre = (q) => new Promise((r, e) => { q.onsuccess = () => r(q.result); q.onerror = () => e(q.error); });
    try { return await new Function("db", "attendre", "a", `return (${source})(db, attendre, a)`)(db, attendre, a); } finally { db.close(); }
  }, [f.toString(), arg]);
  const texteLong = 3_000_000;
  await base(async (db, attendre, n) => {
    const t = db.transaction(["modelCache", "comPhotos"], "readwrite");
    const bruit = () => { let s = ""; while (s.length < n) s += Math.random().toString(36).slice(2); return s.slice(0, n); };
    await attendre(t.objectStore("modelCache").put({ projectId: "ancien", modele: bruit(), revision: 1, nativeId: "a", fetchedAt: "2026-01-01T00:00:00Z" }));
    await attendre(t.objectStore("modelCache").put({ projectId: "recent", modele: bruit(), revision: 1, nativeId: "b", fetchedAt: "2026-01-02T00:00:00Z" }));
    await attendre(t.objectStore("comPhotos").put({ id: "photo-en-attente", userId: "u", projectId: "p", conversationId: "c", blob: new Blob([new Uint8Array(1_200_000)]), mime: "image/jpeg", width: 1, height: 1, createdAt: "2026-01-02T00:00:00Z" }));
  }, texteLong);
  /** Remplit la base jusqu'au refus, à 200 octets près. */
  const remplir = () => base(async (db, attendre) => {
    let taille = 1_000_000, ecrits = 0;
    while (taille > 200) {
      let bloc = ""; while (bloc.length < taille) bloc += Math.random().toString(36).slice(2);
      const t = db.transaction("keyValue", "readwrite");
      const fini = new Promise((r) => { t.oncomplete = () => r(true); t.onabort = () => r(false); });
      t.objectStore("keyValue").put({ key: `sandbox-planche-remplissage-${crypto.randomUUID()}`, value: bloc.slice(0, taille), updatedAt: "2026-01-01T00:00:00Z" }).onerror = (e) => e.preventDefault();
      if (await fini) ecrits += 1; else taille = Math.floor(taille / 2);
      if (ecrits > 200) throw new Error("quota jamais atteint");
    }
    return ecrits;
  });
  const vider = async () => {
    await base(async (db, attendre) => {
      const t = db.transaction("keyValue", "readwrite").objectStore("keyValue");
      for (const c of await attendre(t.getAllKeys())) if (String(c).startsWith("sandbox-planche-remplissage-")) await attendre(t.delete(c));
    });
    if (!rendLaPlace) await poserQuota(10_000_000);
  };
  const cles = () => base(async (db, attendre) => {
    const t = db.transaction(["modelCache", "comPhotos", "keyValue"]);
    return { modeles: await attendre(t.objectStore("modelCache").getAllKeys()), photos: await attendre(t.objectStore("comPhotos").getAllKeys()), dessins: (await attendre(t.objectStore("keyValue").getAllKeys())).filter((c) => c.startsWith("sandbox-planche")).length };
  });

  const vue = page.locator("[data-planche-vue]");
  const rectangle = async (fx, fy) => {
    await vue.focus();
    await page.keyboard.press("Escape");
    await page.keyboard.press("r");
    const cadre = await page.locator("[data-planche-vue] canvas").boundingBox();
    await page.mouse.move(cadre.x + cadre.width * fx, cadre.y + cadre.height * fy, { steps: 4 });
    await page.mouse.down(); await page.mouse.up();
    // Vers la droite, à l'horizontale : entre les deux axes du sol, jamais le long de l'un d'eux (rectangle plat, refusé).
    await page.mouse.move(cadre.x + cadre.width * fx + 80, cadre.y + cadre.height * fy, { steps: 4 });
    await page.mouse.down(); await page.mouse.up();
  };
  const attendre = (valeur) => page.waitForFunction((v) => document.querySelector("[data-planche-brouillon]")?.getAttribute("data-sauvegarde") === v, valeur, { timeout: 20000 }).then(() => true, () => false);
  await rectangle(0.4, 0.4);
  check("dessin enregistré, place libre", await attendre("enregistre"), await etat.getAttribute("data-sauvegarde"));

  if (rendLaPlace) await remplir();
  else await page.evaluate(() => {
    // Même refus que Chromium pour les dessins, levé par l'effacement réel de l'ancien modèle.
    const { put, delete: effacer } = IDBObjectStore.prototype;
    window.refusImposes = 0;
    IDBObjectStore.prototype.put = function (...a) {
      if (this.name === "keyValue" && String(a[0]?.key).startsWith("sandbox-planche")) { window.refusImposes++; throw new DOMException("Quota exceeded.", "QuotaExceededError"); }
      return put.apply(this, a);
    };
    IDBObjectStore.prototype.delete = function (cle) {
      if (this.name === "modelCache" && cle === "ancien") Object.assign(IDBObjectStore.prototype, { put, delete: effacer });
      return effacer.call(this, cle);
    };
  });
  await rectangle(0.55, 0.45);
  const apresRetrait = await attendre("enregistre");
  if (!rendLaPlace) check("place juste dépassée : l'écriture a d'abord été refusée", (await page.evaluate(() => window.refusImposes)) > 0);
  const k1 = await cles();
  check("place juste dépassée : l'ancien modèle relisible est retiré et le dessin s'enregistre", apresRetrait && !k1.modeles.includes("ancien") && k1.modeles.includes("recent"), JSON.stringify(k1));

  const bandeau = page.locator("[data-planche-sauvegarde-erreur] [data-place-pleine]");
  // Le dessin enregistré par « Réessayer » part encore vers le serveur quand la page est rechargée en anglais : sa réponse
  // perdue, la page doit le reconnaître, sans dire que la Planche a changé ailleurs.
  let perdus = 0;
  const perdreLaReponse = async (route) => {
    if (route.request().method() !== "PUT") return route.continue();
    await route.fetch().then((r) => { if (r.ok()) perdus += 1; }, () => undefined);
  };
  const ENVOI_PLANCHE = /\/sandbox\/planches\/[^/?]+$/;
  /** Un petit dessin peut encore se loger dans les pages rendues par le précédent : on remplit et dessine jusqu'au refus. */
  const jusquAuRefus = async () => {
    for (let i = 0; i < 6; i++) {
      await remplir();
      await rectangle(0.3 + 0.07 * i, 0.35 + 0.07 * i);
      if (await bandeau.waitFor({ timeout: 2500 }).then(() => true, () => false)) return;
    }
    const dialogues = await page.locator("[role=dialog], [role=alertdialog]").allInnerTexts();
    throw new Error(`la place n'a jamais manqué ; dialogues ouverts : ${JSON.stringify(dialogues)}`);
  };
  await jusquAuRefus();
  const texte = await bandeau.innerText();
  const k2 = await cles();
  check("place épuisée : la Planche dit ce qui l'occupe", /Mo de dessins de la Planche, 1,2 Mo de travail pas encore envoyé, \d/.test(texte), texte);
  check("aucun travail pas encore envoyé n'est retiré", k2.photos.includes("photo-en-attente") && k2.dessins >= k1.dessins, JSON.stringify(k2));
  const largeurs = async (nom) => {
    for (const [l, h] of [[1280, 800], [390, 844]]) {
      await page.setViewportSize({ width: l, height: h });
      await page.waitForTimeout(500);
      const boite = await bandeau.boundingBox();
      check(`${nom}, ${l} px : le message tient dans l'écran`, !!boite && boite.x >= 0 && boite.x + boite.width <= l && boite.y + boite.height <= h, JSON.stringify(boite));
      if (CAPTURES) await page.screenshot({ path: `${OUT}/place-planche-${nom}-${l}.png` });
    }
    await page.setViewportSize({ width: 1280, height: 800 });
  };
  await largeurs("fr");

  await vider();
  await page.route(ENVOI_PLANCHE, perdreLaReponse);
  await page.locator("[data-planche-sauvegarde-erreur] button").click();
  check("place revenue : « Réessayer » enregistre et le message part", await attendre("enregistre") && await bandeau.count() === 0);
  for (let i = 0; i < 100 && !perdus; i++) await page.waitForTimeout(100);
  check("le serveur a reçu ce dessin, sa réponse n'est pas lue", perdus > 0, `${perdus} envoi(s)`);

  for (const langue of ["fr", "en"]) {
    await page.evaluate((l) => localStorage.setItem("fadi.langue", l), langue);
    if (langue === "en") {
      await page.goto(`${BASE}/sandbox`);
      await page.waitForFunction(() => !!window.fadiPlanche);
      await attendre("enregistre");
      const serveur = await page.waitForFunction(() => ["enregistre", "conflit"].find((e) => e === document.querySelector("[data-planche-brouillon]")?.getAttribute("data-serveur")), null, { timeout: 20000 }).then((h) => h.jsonValue(), () => "sans réponse");
      check("rouverte en anglais, la Planche reconnaît son dessin : aucun choix de version demandé", serveur === "enregistre", serveur);
      await jusquAuRefus();
      const anglais = await bandeau.innerText();
      check("message lisible en anglais, nombres compris", /MB of Planche drawings, 1\.2 MB of work not sent yet/.test(anglais), anglais);
      await largeurs("en");
      await vider();
      await page.locator("[data-planche-sauvegarde-erreur] button").click();
      await attendre("enregistre");
    }
    await page.goto(`${BASE}/parametres`);
    await page.unroute(ENVOI_PLANCHE, perdreLaReponse);
    const place = page.locator("[data-place-locale]");
    await place.locator("li").first().waitFor();
    const lignes = await place.locator("li").allInnerTexts();
    check(`Paramètres (${langue}) : place occupée par nature`, lignes.length >= 3 && lignes[1].includes(langue === "fr" ? "1,2 Mo" : "1.2 MB"), JSON.stringify(lignes));
    if (CAPTURES) for (const [l, h] of [[1280, 800], [390, 844]]) {
      await page.setViewportSize({ width: l, height: h });
      await place.scrollIntoViewIfNeeded();
      await page.locator("section.settings-section", { has: place }).screenshot({ path: `${OUT}/place-parametres-${langue}-${l}.png` });
    }
    await page.setViewportSize({ width: 1280, height: 800 });
  }
} finally {
  await browser.close();
}
console.log(echecs ? `\n${echecs} échec(s).` : "\nRecette de la place du navigateur : tout est conforme.");
process.exit(echecs ? 1 : 0);
