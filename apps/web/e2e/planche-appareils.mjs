/**
 * Recette F19, lot 1 « Mes Planches sur tous mes appareils » (D11-F18-053 ; point 28 validé le 29.11.2026 ; maquettes
 * `analyses/familles/F19-Collaboration/maquettes/f19-lot1a-liste.png` et `f19-lot1b-ouverte.png`). Un autre appareil est
 * simulé par des écritures directes sur l'API du compte (même session, autre navigateur) :
 * - « Ouvrir une Planche » : deux groupes, « Dans ce navigateur » (versions) puis « Sur votre compte, pas encore dans ce
 *   navigateur » (version, date, « serveur ») ;
 * - ouvrir une Planche du compte la copie ici, à la même version ; message ; elle passe dans le premier groupe ;
 * - plus récente sur le serveur et rien de changé ici : badge, puis la version du serveur est prise, avec message ;
 * - plus récente sur le serveur et modifiée ici : le dialogue de conflit déjà validé s'ouvre ;
 * - la réponse du serveur arrive avant que le dessin d'ici soit relu (ordre imposé par la recette) : le dialogue attend que
 *   votre dessin soit affiché, et « Prendre celle du serveur » met de côté ce dessin-là, pas celui de la Planche quittée ;
 * - ce dialogue garde le clavier : Ctrl+Z ne touche pas au dessin derrière, Tab n'en sort pas ; une autre Planche ouverte
 *   pendant l'écriture du choix ne remplace pas la version choisie ;
 * - ce dessin ne se relit pas : le dialogue le dit et ne propose que de le relire ; une autre Planche s'ouvre pendant qu'un
 *   choix s'exécute : rien d'elle ne part, le choix est abandonné et le dialogue revient avec la Planche concernée ;
 * - serveur injoignable : premier groupe seul et une ligne qui le dit ; confirmation de suppression « … de ce navigateur
 *   et de votre compte » ; aucune erreur JavaScript. Captures dans OUT.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-appareils node apps/web/e2e/planche-appareils.mjs
 */
import { isDeepStrictEqual } from "node:util";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { attendrePlancheAffichee, attendu } from "./lib-attente.mjs";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { interceptionStable } from "./lib-interception-stable.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-appareils";
mkdirSync(OUT, { recursive: true });
let echecs = 0;
const check = (nom, ok, detail = "") => {
  console.log(`${ok ? "✓" : "✗"} ${nom}${detail ? ` — ${detail}` : ""}`);
  if (!ok) echecs++;
};

const browser = interceptionStable(await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined }));
const erreurs = [];
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, locale: "fr-CH" });
  const page = await context.newPage();
  // Ordre imposé : `retenirLecture(cle)` garde la réponse de la base du navigateur pour cette clé jusqu'à `rendreLecture()`.
  await page.addInitScript(() => {
    let cleRetenue = null;
    let rendre = [];
    window.lecturesRetenues = () => rendre.length;
    let lecturesPermises = 0;
    window.lectureEchoue = null;
    window.refuserLecture = (cle, apres) => { window.lectureEchoue = cle; lecturesPermises = apres; };
    window.retenirLecture = (cle) => { cleRetenue = cle; };
    window.rendreLecture = () => { cleRetenue = null; const r = rendre; rendre = []; r.forEach((f) => f()); };
    const lire = IDBObjectStore.prototype.get;
    // `couperApres(condition)` : dès qu'une écriture qui la remplit est faite, plus rien ne s'écrit ni ne part, comme une page coupée.
    let couperSi = null;
    let plusRien = false;
    window.pageCoupee = false;
    window.couperApres = (genre, id, version, faces) => { couperSi = { genre, id, version, faces }; };
    const ecrire = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (ligne, ...suite) {
      if (plusRien) throw new DOMException("page coupée par la recette", "AbortError");
      const demande = ecrire.call(this, ligne, ...suite);
      const c = couperSi;
      if (c && (c.genre === "dessin" ? ligne?.key === `sandbox-planche-brouillon/${c.id}` && Object.keys(JSON.parse(ligne.value).modele.racine.faces).length === c.faces : ligne?.key === "sandbox-planche-brouillon:serveur" && JSON.parse(ligne.value).versions[c.id] === c.version)) {
        plusRien = true;
        this.transaction.addEventListener("complete", () => { window.pageCoupee = true; });
      }
      return demande;
    };
    IDBObjectStore.prototype.get = function (cle) {
      if (cle === window.lectureEchoue && --lecturesPermises < 0) throw new DOMException("lecture refusée par la recette", "DataError");
      const demande = lire.call(this, cle);
      if (cleRetenue === null || cle !== cleRetenue) return demande;
      Object.defineProperty(demande, "onsuccess", {
        set(suite) { demande.addEventListener("success", (e) => { const appeler = () => suite.call(demande, e); if (cleRetenue === null) appeler(); else rendre.push(appeler); }); },
      });
      return demande;
    };
  });
  page.setDefaultTimeout(30000);
  page.on("pageerror", (e) => erreurs.push(e.message));
  await inscrireDansLaPage(page, `appareils-${Date.now()}@example.com`, "planche-appareils-ci-123", BASE);
  await page.waitForURL(/\/(accueil|projets)$/);
  await page.goto(`${BASE}/sandbox`);
  await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
  await page.waitForFunction(() => !!window.fadiPlanche);
  await page.waitForTimeout(800);

  const vue = page.locator("[data-planche-vue]");
  const faces = () => page.evaluate(() => Object.keys(window.fadiPlanche.modele().racine.faces).length);
  const serveur = async () => (await (await context.request.get(`${BASE}/sandbox/planches`)).json()).planches;
  const attendreServeur = async (condition, nom) => {
    const fin = Date.now() + 20000;
    for (;;) {
      const l = await serveur();
      if (condition(l)) return l;
      if (Date.now() > fin) throw new Error(`serveur : ${nom} — ${JSON.stringify(l)}`);
      await page.waitForTimeout(250);
    }
  };
  /** Écriture de « l'autre appareil » : même compte, hors de ce navigateur (indépendante du mode hors ligne de la page). */
  const ecrireAilleurs = async (id, nom, modele, versionBase) => {
    const r = await context.request.put(`${BASE}/sandbox/planches/${id}`, { data: { nom, modele, versionBase, operations: [] } });
    return { status: r.status(), corps: await r.json() };
  };
  /** `desQuePose` : appelé aussitôt la face créée, avant toute autre touche. */
  const rectangle = async (fx, fy, desQuePose = () => {}) => {
    const n = await faces();
    await vue.focus();
    await page.keyboard.press("r");
    const cadre = await page.locator("[data-planche-vue] canvas").boundingBox();
    const x = cadre.x + cadre.width * fx;
    const y = cadre.y + cadre.height * fy;
    await page.mouse.move(x, y, { steps: 4 });
    await page.mouse.click(x, y);
    await page.mouse.move(x + 40, y + 20, { steps: 4 });
    await page.keyboard.type("2;1");
    await page.keyboard.press("Enter");
    await page.waitForFunction((k) => Object.keys(window.fadiPlanche.modele().racine.faces).length > k, n);
    desQuePose();
    await page.keyboard.press("Space");
    await page.keyboard.press("Escape");
  };
  const ouvrirListe = async () => {
    await page.locator("[data-planche-menu-ouvrir]").click();
    await page.locator("[data-planche-menu-item='ouvrir']").click();
    await page.locator("[data-planche-ouvrir]").first().waitFor();
  };
  const fermerMenu = async () => {
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
  };
  const texte = async (sel) => (((await page.locator(sel).first().textContent()) ?? "").replace(/\s+/g, " ").trim());
  /** Message de la Planche qui contient `debut` (attendu jusqu'à 10 s), texte nettoyé. */
  const message = async (debut) => {
    await attendu(page.waitForFunction((d) => [...document.querySelectorAll("[data-planche-message]")].some((e) => (e.textContent ?? "").replace(/\s+/g, " ").includes(d)), debut, { timeout: 10000 }), `message « ${debut} »`);
    const tous = (await page.locator("[data-planche-message]").allTextContents()).map((x) => x.replace(/\s+/g, " ").trim().replace(/^\| /, ""));
    return tous.find((x) => x.includes(debut)) ?? tous.join(" | ");
  };

  // ——— 0. Ce navigateur : le brouillon, enregistré sur le serveur. Deux états du dessin servent à « l'autre appareil ».
  await rectangle(0.35, 0.55);
  await attendreServeur((l) => l.some((p) => p.id === "brouillon" && p.version >= 1), "brouillon envoyé");
  const m1 = await page.evaluate(() => window.fadiPlanche.modele());
  await rectangle(0.6, 0.35);
  const m2 = await page.evaluate(() => window.fadiPlanche.modele());
  const nb1 = Object.keys(m1.racine.faces).length;
  const nb2 = Object.keys(m2.racine.faces).length;
  const id = "pautreappareil01";
  const e1 = await ecrireAilleurs(id, "Relevé atelier", m1, 0);
  check("autre appareil : « Relevé atelier » enregistrée sur le compte (version 1)", e1.status === 200 && e1.corps.version === 1, JSON.stringify(e1));
  const vBrouillon = (await attendreServeur((l) => l.some((p) => p.id === "brouillon"), "brouillon")).find((p) => p.id === "brouillon").version;

  // ——— 1. Deux groupes dans « Ouvrir une Planche ».
  await ouvrirListe();
  await page.locator(`[data-planche-ouvrir-compte='${id}']`).waitFor();
  const groupes = await page.locator(".planche-menu-groupe").allTextContents();
  check("deux groupes : « Dans ce navigateur », puis « Sur votre compte, pas encore dans ce navigateur »", JSON.stringify(groupes) === JSON.stringify(["Dans ce navigateur", "Sur votre compte, pas encore dans ce navigateur"]), JSON.stringify(groupes));
  const ligneLocale = await texte("[data-planche-ouvrir='brouillon']");
  check("Planche de ce navigateur : sa version du serveur", ligneLocale.startsWith("Brouillon Sandbox") && new RegExp(`· version (${vBrouillon}|${vBrouillon + 1})$`).test(ligneLocale), ligneLocale);
  const ligneCompte = await texte(`[data-planche-ouvrir-compte='${id}']`);
  check("Planche du compte : version, date et « serveur »", /^Relevé atelier· version 1, \d\d\.\d\d à \d\d:\d\dserveur$/.test(ligneCompte), ligneCompte);
  await page.screenshot({ path: `${OUT}/1-deux-groupes.png` });

  // ——— 2. Ouvrir une Planche du compte : copiée ici, à la même version.
  await page.locator(`[data-planche-ouvrir-compte='${id}']`).click();
  await page.waitForFunction((k) => Object.keys(window.fadiPlanche.modele().racine.faces).length === k, nb1);
  const msg2 = await message("ouverte depuis votre compte");
  check("message : ouverte depuis votre compte, version et date", /^« Relevé atelier » ouverte depuis votre compte : version 1, enregistrée le \d\d\.\d\d\.\d{4} à \d\d:\d\d\. Elle est maintenant aussi dans ce navigateur\.$/.test(msg2), msg2);
  const nomAffiche = await page.evaluate(() => (document.querySelector("[data-planche-bandeau]")?.closest("[data-planche-racine], body")?.textContent ?? "").includes("Relevé atelier"));
  check("la Planche ouverte est nommée à l'écran", nomAffiche);
  await page.screenshot({ path: `${OUT}/2-ouverte-du-compte.png` });
  await ouvrirListe();
  await page.waitForFunction(() => document.querySelectorAll(".planche-menu-groupe").length === 1 || document.querySelector("[data-planche-ouvrir-compte]") === null);
  check("elle a rejoint « Dans ce navigateur »", (await page.locator(`[data-planche-ouvrir='${id}']`).count()) === 1 && (await page.locator("[data-planche-ouvrir-compte]").count()) === 0);
  const lv = (await serveur()).find((p) => p.id === id);
  check("le serveur n'a pas reçu de nouvelle version (même dessin)", lv?.version === 1, JSON.stringify(lv));

  // ——— 3. Plus récente sur le serveur, rien de changé ici : badge, puis version du serveur prise.
  await page.locator("[data-planche-ouvrir='brouillon']").click();
  await page.waitForFunction((k) => Object.keys(window.fadiPlanche.modele().racine.faces).length === k, nb2);
  const e2 = await ecrireAilleurs(id, "Relevé atelier", m2, 1);
  check("autre appareil : version 2 de « Relevé atelier »", e2.status === 200 && e2.corps.version === 2, JSON.stringify(e2));
  await ouvrirListe();
  const badge = page.locator(`[data-planche-ouvrir='${id}'] [data-planche-plus-recente]`);
  await badge.waitFor();
  check("badge « plus récente sur le serveur : v2 »", (await badge.textContent()) === "plus récente sur le serveur : v2", (await badge.textContent()) ?? "");
  await page.screenshot({ path: `${OUT}/3-plus-recente.png` });
  await page.locator(`[data-planche-ouvrir='${id}']`).click();
  await page.waitForFunction((k) => Object.keys(window.fadiPlanche.modele().racine.faces).length === k, nb2);
  const msg3 = await message("ouverte dans sa version du serveur");
  check("version du serveur prise, avec message", /^« Relevé atelier » ouverte dans sa version du serveur : version 2, enregistrée le \d\d\.\d\d\.\d{4} à \d\d:\d\d depuis un autre appareil\.$/.test(msg3), msg3);
  check("aucun dialogue de conflit", (await page.locator("[data-planche-serveur-conflit]").count()) === 0);
  await page.screenshot({ path: `${OUT}/4-version-serveur-prise.png` });

  // ——— 4. Plus récente sur le serveur et modifiée ici : le dialogue de conflit s'ouvre.
  await page.route("**/sandbox/planches/*", (route) => (route.request().method() === "PUT" ? route.abort() : route.continue()));
  await rectangle(0.25, 0.3);
  const facesLocales = await page.evaluate(() => window.fadiPlanche.modele().racine.faces);
  await page.waitForTimeout(1500);
  await ouvrirListe();
  await page.locator("[data-planche-ouvrir='brouillon']").click();
  await page.waitForFunction((k) => Object.keys(window.fadiPlanche.modele().racine.faces).length === k, nb2);
  const e3 = await ecrireAilleurs(id, "Relevé atelier", m1, 2);
  check("autre appareil : version 3 pendant que ce navigateur a un changement non envoyé", e3.status === 200 && e3.corps.version === 3, JSON.stringify(e3));
  await page.unroute("**/sandbox/planches/*");
  await ouvrirListe();
  await page.locator(`[data-planche-ouvrir='${id}'] [data-planche-plus-recente]`).waitFor();
  // Ordre imposé : le serveur refuse l'envoi (409) alors que le dessin d'ici n'est pas encore relu.
  await page.evaluate((cle) => window.retenirLecture(cle), `sandbox-planche-brouillon/${id}/journal`);
  await page.locator(`[data-planche-ouvrir='${id}']`).click();
  const dialogue = page.locator("[data-planche-serveur-conflit] [role=alertdialog]");
  await page.waitForFunction(() => window.lecturesRetenues() > 0 && document.querySelector("[data-planche-brouillon]")?.getAttribute("data-serveur") === "conflit");
  check("réponse du serveur avant la lecture du dessin d'ici : aucun choix proposé sur le dessin de la Planche quittée", (await faces()) === nb2 && (await dialogue.count()) === 0, `${await faces()} faces affichées, ${await dialogue.count()} dialogue`);
  await page.evaluate(() => window.rendreLecture());
  await dialogue.waitFor();
  const tdial = ((await dialogue.textContent()) ?? "").replace(/\s+/g, " ");
  check("modifiée ici : le dialogue de conflit déjà validé s'ouvre (version 3 d'ailleurs)", tdial.includes("Cette Planche a changé sur le serveur") && tdial.includes("version 3 ;"), tdial);
  const nbLocales = Object.keys(facesLocales).length;
  check("le dialogue décrit votre dessin, pas celui de la Planche quittée", nbLocales !== nb2 && new RegExp(`dans ce navigateur\\s*${nbLocales} faces`).test(tdial), `${nbLocales} faces attendues`);
  check("rien n'est remplacé en silence : votre dessin reste affiché", isDeepStrictEqual(await page.evaluate(() => window.fadiPlanche.modele().racine.faces), facesLocales), `${await faces()} faces`);
  await page.screenshot({ path: `${OUT}/5-conflit.png` });
  // Le clavier reste au dialogue.
  await page.keyboard.press("Control+z");
  const parcours = [];
  for (let i = 0; i < 5; i++) {
    await page.keyboard.press("Tab");
    parcours.push(await page.evaluate(() => document.activeElement?.getAttribute("data-planche-serveur-choix") ?? "dehors"));
  }
  await page.keyboard.press("Shift+Tab");
  parcours.push(await page.evaluate(() => document.activeElement?.getAttribute("data-planche-serveur-choix") ?? "dehors"));
  check("dialogue ouvert : Tab et Maj+Tab restent dans ses trois choix", parcours.join(" ") === "deux mienne serveur deux mienne deux", parcours.join(" "));
  await page.keyboard.press("Control+z");
  check("dialogue ouvert : Ctrl+Z ne touche pas au dessin derrière", isDeepStrictEqual(await page.evaluate(() => window.fadiPlanche.modele().racine.faces), facesLocales), `${await faces()} faces`);
  // Un choix s'exécute (version du serveur en cours de lecture) et une autre Planche s'ouvre : rien d'elle ne part.
  const planchesAvant = JSON.stringify((await serveur()).map((p) => [p.id, p.version]).sort());
  let laisserLire;
  const lectureLibre = new Promise((r) => { laisserLire = r; });
  let lectureDemandee;
  const lectureVue = new Promise((r) => { lectureDemandee = r; });
  await context.route(`**/sandbox/planches/${id}`, async (route) => {
    if (route.request().method() === "GET") { lectureDemandee(); await lectureLibre; }
    await route.continue();
  });
  await dialogue.locator("[data-planche-serveur-choix='deux']").click();
  await lectureVue;
  // Le dialogue couvre la page : le menu est actionné par le code, comme le ferait un raccourci.
  const actionner = (sel) => page.evaluate((s) => document.querySelector(s).click(), sel);
  const ouvrirSousDialogue = async (planche) => {
    await actionner("[data-planche-menu-ouvrir]");
    await page.locator("[data-planche-menu-item='ouvrir']").waitFor({ state: "attached" });
    await actionner("[data-planche-menu-item='ouvrir']");
    await page.locator(`[data-planche-ouvrir='${planche}']`).waitFor({ state: "attached" });
    await actionner(`[data-planche-ouvrir='${planche}']`);
  };
  await ouvrirSousDialogue("brouillon");
  await page.waitForFunction((k) => Object.keys(window.fadiPlanche.modele().racine.faces).length === k, nb2);
  const reponseLue = page.waitForResponse((r) => r.url().endsWith(`/sandbox/planches/${id}`) && r.request().method() === "GET");
  laisserLire();
  await (await reponseLue).finished();
  await context.unroute(`**/sandbox/planches/${id}`);
  check("une autre Planche s'ouvre pendant le choix : elle reste affichée, sans dialogue", (await faces()) === nb2 && (await dialogue.count()) === 0, `${await faces()} faces`);
  // Retour sur la Planche concernée, dont le dessin ne se relit pas : le dialogue le dit et ne propose que de le relire.
  await ouvrirListe();
  // La comparaison avec le serveur lit le dessin une première fois ; c'est la lecture suivante, pour l'afficher, qui échoue.
  await page.evaluate((cle) => window.refuserLecture(cle, 1), `sandbox-planche-brouillon/${id}`);
  await page.locator(`[data-planche-ouvrir='${id}']`).click();
  await dialogue.locator("[data-planche-serveur-relire]").waitFor();
  check("dessin non relu : le dialogue le dit et ne propose aucune copie", (await dialogue.locator("[data-planche-serveur-illisible]").count()) === 1 && (await dialogue.locator("[data-planche-serveur-choix]").count()) === 0);
  await page.screenshot({ path: `${OUT}/5-dessin-non-relu.png` });
  await page.evaluate(() => { window.lectureEchoue = null; });
  await dialogue.locator("[data-planche-serveur-relire]").click();
  await dialogue.locator("[data-planche-serveur-choix='serveur']").waitFor();
  check("relu : les choix reviennent avec votre dessin", isDeepStrictEqual(await page.evaluate(() => window.fadiPlanche.modele().racine.faces), facesLocales), `${await faces()} faces`);
  const planchesApres = JSON.stringify((await serveur()).map((p) => [p.id, p.version]).sort());
  check("choix abandonné : aucune copie ni version envoyée", planchesApres === planchesAvant, `${planchesAvant} → ${planchesApres}`);
  // « Prendre celle du serveur », et une autre Planche s'ouvre pendant que le dessin d'ici est mis de côté (écriture retenue).
  await page.evaluate((cle) => window.retenirLecture(cle), `sandbox-planche-versions/${id}`);
  await dialogue.locator("[data-planche-serveur-choix='serveur']").click();
  await page.waitForFunction(() => window.lecturesRetenues() > 0);
  await ouvrirSousDialogue("brouillon");
  await page.waitForFunction((k) => Object.keys(window.fadiPlanche.modele().racine.faces).length === k, nb2);
  await page.evaluate(() => window.rendreLecture());
  await page.locator("[data-planche-brouillon][data-sauvegarde='enregistre'][data-serveur='enregistre']").waitFor({ state: "attached" });
  await ouvrirListe();
  await page.locator(`[data-planche-ouvrir='${id}']`).click();
  await page.waitForFunction((k) => Object.keys(window.fadiPlanche.modele().racine.faces).length === k, nb1);
  await page.locator("[data-planche-brouillon][data-sauvegarde='enregistre'][data-serveur='enregistre']").waitFor({ state: "attached" });
  const gardee = await (await context.request.get(`${BASE}/sandbox/planches/${id}`)).json();
  check("une autre Planche s'ouvre pendant l'écriture du choix : la version choisie reste au serveur et ici", gardee.version === 3 && isDeepStrictEqual(gardee.modele.racine.faces, m1.racine.faces) && (await dialogue.count()) === 0, `version ${gardee.version}, ${Object.keys(gardee.modele.racine.faces).length} faces, ${await dialogue.count()} dialogue`);
  // Témoin : le dessin d'ici est retrouvé entier dans les versions mises de côté.
  const cotes = await page.evaluate((debut) => new Promise((ok, non) => {
    const o = indexedDB.open("fadi-local");
    o.onerror = () => non(o.error);
    o.onsuccess = () => {
      const d = o.result.transaction("keyValue").objectStore("keyValue").getAll();
      d.onerror = () => non(d.error);
      d.onsuccess = () => { o.result.close(); ok(d.result.filter((v) => v.key.startsWith(debut)).map((v) => v.value)); };
    };
  }), `sandbox-planche-jalon/${id}/`);
  const facesDe = (v) => { try { const o = JSON.parse(v); return (o.modele ?? o).racine.faces; } catch { return null; } };
  check("« Prendre celle du serveur » : votre dessin est mis de côté en entier", cotes.some((v) => isDeepStrictEqual(facesDe(v), facesLocales)), `${cotes.length} version(s) mise(s) de côté, ${cotes.map((v) => Object.keys(facesDe(v) ?? {}).length).join(", ")} faces`);

  // ——— 4 bis (revue Codex de #630). La Planche déjà ouverte prend aussi sa version plus récente du serveur.
  const e4 = await ecrireAilleurs(id, "Relevé atelier", m2, 3);
  check("autre appareil : version 4 de la Planche ouverte ici", e4.status === 200 && e4.corps.version === 4, JSON.stringify(e4));
  await ouvrirListe();
  await page.locator(`[data-planche-ouvrir='${id}'] [data-planche-plus-recente]`).waitFor();
  await page.locator(`[data-planche-ouvrir='${id}']`).click();
  await page.waitForFunction((k) => Object.keys(window.fadiPlanche.modele().racine.faces).length === k, nb2);
  const msg4 = await message("ouverte dans sa version du serveur : version 4");
  check("Planche déjà ouverte : version 4 du serveur prise", msg4.includes("version 4"), msg4);

  // ——— Page coupée pendant la prise d'une version : la version de l'autre appareil n'est jamais remplacée sans choix.
  let versionPrise = 4;
  for (const moment of ["version", "dessin"]) {
    const cible = (await faces()) === nb1 ? m2 : m1;
    await page.locator("[data-planche-brouillon][data-sauvegarde='enregistre'][data-serveur='enregistre']").waitFor({ state: "attached" });
    const ailleurs = await ecrireAilleurs(id, "Relevé atelier", cible, versionPrise);
    versionPrise = ailleurs.corps.version;
    await ouvrirListe();
    await page.locator(`[data-planche-ouvrir='${id}'] [data-planche-plus-recente]`).waitFor();
    // La liste ouverte, plus rien d'autre n'écrit ce dessin que la prise de la version, puis l'enregistrement du navigateur.
    await context.route("**/sandbox/planches/*", (route) => (route.request().method() === "PUT" ? route.abort() : route.continue()));
    await page.evaluate(([genre, p, v, n]) => window.couperApres(genre, p, v, n), [moment, id, versionPrise, Object.keys(cible.racine.faces).length]);
    await page.locator(`[data-planche-ouvrir='${id}']`).click();
    await page.waitForFunction(() => window.pageCoupee);
    await page.goto("about:blank");
    await context.unroute("**/sandbox/planches/*");
    // Rouverte, la page envoie toujours le dessin qu'elle a gardé : le contrôle attend la réponse à cet envoi.
    const envoi = page.waitForResponse((r) => r.url().endsWith(`/sandbox/planches/${id}`) && r.request().method() === "PUT");
    await page.goto(`${BASE}/sandbox`);
    await (await envoi).finished();
    await page.waitForFunction(() => /^(enregistre|conflit)$/.test(document.querySelector("[data-planche-brouillon]")?.getAttribute("data-serveur") ?? ""));
    const apres = await (await context.request.get(`${BASE}/sandbox/planches/${id}`)).json();
    check(`page coupée juste après l'écriture ${moment === "dessin" ? "du dessin" : "de la version"} : la version de l'autre appareil reste sur le serveur`, apres.version === versionPrise && isDeepStrictEqual(apres.modele.racine.faces, cible.racine.faces), `version ${apres.version} pour ${versionPrise} attendue, ${Object.keys(apres.modele.racine.faces).length} faces pour ${Object.keys(cible.racine.faces).length}`);
    if (await dialogue.count()) {
      await dialogue.locator("[data-planche-serveur-choix='serveur']").click();
      await page.locator("[data-planche-serveur-conflit]").waitFor({ state: "detached" });
    }
    await page.waitForFunction((k) => Object.keys(window.fadiPlanche.modele().racine.faces).length === k, Object.keys(cible.racine.faces).length);
  }

  // ——— 4 ter (revue Codex de #630). Renommée ici sans envoi : la version plus récente ne l'écrase pas, conflit.
  await page.route("**/sandbox/planches/*", (route) => (route.request().method() === "PUT" ? route.abort() : route.continue()));
  await page.locator("[data-planche-menu-ouvrir]").click();
  await page.locator("[data-planche-menu-item='renommer']").click();
  await page.locator("[data-planche-volet-nom]").fill("Relevé renommé ici");
  await page.locator("[data-planche-volet-valider]").click();
  await page.waitForFunction(() => document.querySelector("[data-planche-menu-ouvrir]")?.getAttribute("data-planche-nom") === "Relevé renommé ici", null, { timeout: 10000 });
  await fermerMenu();
  await page.waitForTimeout(1500);
  const e5 = await ecrireAilleurs(id, "Relevé atelier", m1, versionPrise);
  check("autre appareil : nouvelle version pendant un renommage non envoyé", e5.status === 200 && e5.corps.version === versionPrise + 1, JSON.stringify(e5));
  await page.unroute("**/sandbox/planches/*");
  await ouvrirListe();
  await page.locator(`[data-planche-ouvrir='${id}'] [data-planche-plus-recente]`).waitFor();
  await page.locator(`[data-planche-ouvrir='${id}']`).click();
  await dialogue.waitFor();
  check("renommage non envoyé : le conflit s'ouvre, le nom n'est pas remplacé", (await faces()) === nb2 && (await page.locator("[data-planche-menu-ouvrir]").getAttribute("data-planche-nom")) === "Relevé renommé ici", `${await faces()} faces`);
  await dialogue.locator("[data-planche-serveur-choix='serveur']").click();
  await page.locator("[data-planche-serveur-conflit]").waitFor({ state: "detached" });

  // ——— 4 quater. Un trait posé pendant que la version du serveur est lue n'est jamais remplacé : le conflit s'ouvre.
  const surLeServeur = async () => (await serveur()).find((p) => p.id === id).version;
  await page.locator("[data-planche-brouillon][data-sauvegarde='enregistre'][data-serveur='enregistre']").waitFor({ state: "attached" });
  let lacher;
  const retenue = new Promise((fini) => { lacher = fini; });
  let lue;
  const lecture = new Promise((fini) => { lue = fini; });
  await page.route(`**/sandbox/planches/${id}`, async (route) => {
    if (route.request().method() === "GET") { lue(); await retenue; }
    await route.continue();
  });
  const avantTrait = await faces();
  const e6 = await ecrireAilleurs(id, "Relevé atelier", m2, await surLeServeur());
  check("autre appareil : nouvelle version de la Planche ouverte ici", e6.status === 200, JSON.stringify(e6));
  await ouvrirListe();
  await page.locator(`[data-planche-ouvrir='${id}'] [data-planche-plus-recente]`).waitFor();
  await page.locator(`[data-planche-ouvrir='${id}']`).click();
  await lecture;
  await rectangle(0.25, 0.3);
  lacher();
  await dialogue.waitFor();
  check("trait posé pendant la lecture : il reste à l'écran et le conflit s'ouvre", (await faces()) === avantTrait + 1, `${await faces()} faces, ${avantTrait} avant le trait`);
  await page.screenshot({ path: `${OUT}/6-trait-pendant-la-prise.png` });
  await page.unroute(`**/sandbox/planches/${id}`);
  await dialogue.locator("[data-planche-serveur-choix='mienne']").click();
  await page.locator("[data-planche-serveur-conflit]").waitFor({ state: "detached" });
  await page.locator("[data-planche-brouillon][data-serveur='enregistre']").waitFor({ state: "attached" });

  // ——— 4 quinquies. Envoi de cette Planche encore en route après dix secondes : l'ouverture le dit, rien n'est remplacé.
  let repondre;
  const muet = new Promise((fini) => { repondre = fini; });
  await page.route(`**/sandbox/planches/${id}`, async (route) => {
    if (route.request().method() === "PUT") await muet;
    await route.continue();
  });
  const enRoute = page.waitForRequest((r) => r.method() === "PUT" && r.url().endsWith(`/planches/${id}`));
  await rectangle(0.7, 0.65);
  await enRoute;
  const pendant = await faces();
  const e7 = await ecrireAilleurs(id, "Relevé atelier", m1, await surLeServeur());
  check("autre appareil : nouvelle version pendant un envoi qui n'aboutit pas", e7.status === 200, JSON.stringify(e7));
  await ouvrirListe();
  await page.locator(`[data-planche-ouvrir='${id}'] [data-planche-plus-recente]`).waitFor();
  await page.locator(`[data-planche-ouvrir='${id}']`).click();
  await page.waitForFunction(() => [...document.querySelectorAll("[data-planche-message]")].some((e) => e.textContent.includes("encore en cours")), null, { timeout: 15000 });
  check("envoi encore en route : le message le dit, le dessin reste", (await faces()) === pendant, await message("encore en cours"));
  await page.setViewportSize({ width: 390, height: 844 });
  const lisible = await page.waitForFunction(() => {
    const m = document.querySelector("[data-planche-message]")?.getBoundingClientRect(), p = document.querySelector("[data-planche-etat]")?.getBoundingClientRect();
    return m && p && m.width > 0 && m.left >= p.left && m.right <= p.right + 1 && m.top >= p.top && m.bottom <= p.bottom + 1;
  }, null, { timeout: 5000 }).then(() => true, () => false);
  check("390 px : le message se lit en entier, à la place de la consigne", lisible);
  await page.screenshot({ path: `${OUT}/7-envoi-en-cours.png` });
  await page.setViewportSize({ width: 1440, height: 900 });
  repondre();
  await dialogue.waitFor();
  check("l'envoi aboutit enfin : le conflit s'ouvre", (await faces()) === pendant);
  await page.unroute(`**/sandbox/planches/${id}`);
  await dialogue.locator("[data-planche-serveur-choix='serveur']").click();
  await page.locator("[data-planche-serveur-conflit]").waitFor({ state: "detached" });

  // ——— 4 sexies. Un trait posé juste avant qu'une autre Planche s'affiche reste dans celle qu'on quitte, même si l'envoi échoue.
  const affichee = (x) => attendrePlancheAffichee(page, x);
  const faisDe = async (x) => Object.keys((await (await context.request.get(`${BASE}/sandbox/planches/${x}`)).json()).modele.racine.faces).length;
  const suivante = "pautreappareil02";
  const e8 = await ecrireAilleurs(suivante, "Relevé voisin", m1, 0);
  check("autre appareil : « Relevé voisin » enregistrée sur le compte", e8.status === 200, JSON.stringify(e8));
  await page.locator("[data-planche-brouillon][data-sauvegarde='enregistre'][data-serveur='enregistre']").waitFor({ state: "attached" });
  let ouvrirVoisin;
  const voisinRetenu = new Promise((fini) => { ouvrirVoisin = fini; });
  let demandee;
  const voisinDemande = new Promise((fini) => { demandee = fini; });
  await page.route(`**/sandbox/planches/${suivante}/versions`, async (route) => { demandee(); await voisinRetenu; await route.continue(); });
  await page.route(`**/sandbox/planches/${id}`, (route) => (route.request().method() === "PUT" ? route.abort() : route.continue()));
  await ouvrirListe();
  await page.locator(`[data-planche-ouvrir-compte='${suivante}']`).click();
  await voisinDemande;
  const avantBascule = await faces();
  await rectangle(0.3, 0.7, ouvrirVoisin);
  await affichee(suivante);
  check("la Planche qui s'ouvre ne reçoit pas le trait", (await faces()) === nb1 && (await faisDe(suivante)) === nb1, `${await faces()} faces`);
  await page.reload();
  await affichee(suivante);
  await page.unroute(`**/sandbox/planches/${id}`);
  await page.unroute(`**/sandbox/planches/${suivante}/versions`);
  await ouvrirListe();
  await page.locator(`[data-planche-ouvrir='${id}']`).click();
  await affichee(id);
  check("trait posé juste avant la bascule, envoi refusé, page rechargée : il est dans la Planche quittée", (await faces()) === avantBascule + 1, `${await faces()} faces, ${avantBascule} avant le trait`);
  await page.locator("[data-planche-brouillon][data-serveur='enregistre']").waitFor({ state: "attached" });
  check("le réseau revenu, le compte reçoit ce trait", (await faisDe(id)) === avantBascule + 1, `${await faisDe(id)} faces`);

  // La Planche qui s'ouvre est plus récente sur le compte : l'historique de celle qu'on quitte reste le sien.
  const garde = (cle) => page.evaluate((c) => new Promise((ok, ko) => {
    const o = indexedDB.open("fadi-local");
    o.onerror = () => ko(o.error);
    o.onsuccess = () => { const q = o.result.transaction("keyValue").objectStore("keyValue").get(c); q.onerror = () => ko(q.error); q.onsuccess = () => { o.result.close(); ok(q.result?.value ?? null); }; };
  }), cle);
  const historiqueDe = async (x) => (Object.values(JSON.parse((await garde(`sandbox-planche-brouillon/${x}/journal`)) ?? "{}")).find(Array.isArray) ?? []).map((e) => e.description);
  const histoire = await historiqueDe(id);
  const e10 = await ecrireAilleurs(suivante, "Relevé voisin", m2, 1);
  check("autre appareil : version 2 de « Relevé voisin »", e10.status === 200, JSON.stringify(e10));
  await ouvrirListe();
  await page.locator(`[data-planche-ouvrir='${suivante}'] [data-planche-plus-recente]`).waitFor();
  // Son dessin n'est relu qu'une fois la bascule décidée : le trait arrive entre les deux.
  await page.evaluate((x) => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (ligne, ...suite) {
      if (ligne?.key === "sandbox-planches-index" && JSON.parse(ligne.value).courante === x) { IDBObjectStore.prototype.put = put; window.retenirLecture(`sandbox-planche-brouillon/${x}`); }
      return put.call(this, ligne, ...suite);
    };
  }, suivante);
  await page.locator(`[data-planche-ouvrir='${suivante}']`).click();
  await page.waitForFunction(() => window.lecturesRetenues() > 0);
  let dessines = 0;
  await rectangle(0.2, 0.75, () => { dessines = page.evaluate(() => { const n = Object.keys(window.fadiPlanche.modele().racine.faces).length; window.rendreLecture(); return n; }); });
  dessines = await dessines;
  await affichee(suivante);
  await page.locator(`[data-planche-brouillon][data-serveur='enregistre']`).waitFor({ state: "attached" });
  await ouvrirListe();
  await page.locator(`[data-planche-ouvrir='${id}']`).click();
  await affichee(id);
  const apresTrait = await historiqueDe(id);
  check("Planche ouverte plus récente sur le compte : le trait et l'historique restent à celle qu'on quitte", (await faces()) === dessines && histoire.length > 0 && apresTrait.length <= histoire.length + 1 && histoire.every((d, i) => apresTrait[i] === d), `${await faces()} faces sur ${dessines}, historique ${histoire.length} puis ${apresTrait.length}`);

  // ——— 4 septies. Page mise en arrière-plan juste après un trait, puis coupée sans avertissement : le trait est gardé. La même
  // chose pendant qu'une autre Planche s'ouvre : il est gardé sous celle qui est à l'écran.
  const enArrierePlan = (p) => p.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  const couperApresTrait = async (fx, avant = async () => {}) => {
    await page.locator("[data-planche-brouillon][data-sauvegarde='enregistre'][data-serveur='enregistre']").waitFor({ state: "attached" });
    await avant();
    let partie;
    await rectangle(fx, 0.8, () => { partie = enArrierePlan(page); });
    await partie;
    const n = await faces();
    const cle = `sandbox-planche-brouillon/${id}`;
    for (const fin = Date.now() + 10000; Object.keys(JSON.parse(await garde(cle)).modele.racine.faces).length !== n && Date.now() < fin;) await page.waitForTimeout(50);
    return n;
  };
  // Le geste part à la mise en arrière-plan, pas 300 ms plus tard : l'enregistrement ordinaire est retenu par la recette.
  await page.addInitScript(() => {
    const attendre = window.setTimeout.bind(window);
    window.setTimeout = (f, ms, ...suite) => attendre(f, ms === 300 && window.sansMinuterie ? 3_600_000 : ms, ...suite);
  });
  const rouvrir = async (x) => {
    await page.reload();
    await affichee(x);
  };
  await rouvrir(id);
  const sansMinuterie = () => page.evaluate(() => { window.sansMinuterie = true; });
  page.on("dialog", (d) => void d.accept());
  const n1 = await couperApresTrait(0.35, sansMinuterie);
  await rouvrir(id);
  check("page en arrière-plan juste après un trait, puis coupée : le trait est gardé", (await faces()) === n1, `${await faces()} faces, ${n1} dessinées`);
  let jamais;
  const muette = new Promise((fini) => { jamais = fini; });
  const n2 = await couperApresTrait(0.5, async () => {
    await sansMinuterie();
    const e9 = await ecrireAilleurs("pautreappareil03", "Relevé lointain", m1, 0);
    check("autre appareil : « Relevé lointain » enregistrée sur le compte", e9.status === 200, JSON.stringify(e9));
    await page.route("**/sandbox/planches/pautreappareil03/versions", async (route) => { await muette; await route.abort().catch(() => undefined); });
    const lue3 = page.waitForRequest((r) => r.url().endsWith("/pautreappareil03/versions"));
    await ouvrirListe();
    await page.locator("[data-planche-ouvrir-compte='pautreappareil03']").click();
    await lue3;
  });
  await rouvrir(id);
  jamais();
  await page.unroute("**/sandbox/planches/pautreappareil03/versions");
  check("la même chose pendant l'ouverture d'une autre : gardé sous la Planche à l'écran", (await faces()) === n2, `${await faces()} faces, ${n2} dessinées`);

  // ——— 4 octies. Dessin gardé illisible à l'ouverture : un trait sur la feuille vide ne passe jamais par-dessus, ni en
  // arrière-plan, ni par « Enregistrer », ni en ouvrant une autre Planche ; « Réessayer » rend le dessin et range le trait.
  await page.locator("[data-planche-brouillon][data-sauvegarde='enregistre'][data-serveur='enregistre']").waitFor({ state: "attached" });
  const cleGardee = `sandbox-planche-brouillon/${id}`;
  const surLeCompte = async () => (await serveur()).find((p) => p.id === id)?.version;
  const etatGarde = async () => JSON.stringify([await garde(cleGardee), await surLeCompte()]);
  const facesGardees = await faces();
  const intact = await etatGarde();
  await page.addInitScript((cle) => { if (sessionStorage.getItem("lecture-refusee")) window.refuserLecture(cle, 0); }, cleGardee);
  const ouvrirIllisible = async () => {
    await page.evaluate(() => sessionStorage.setItem("lecture-refusee", "1"));
    await page.reload();
    await page.locator("[data-planche-sauvegarde-erreur]").waitFor();
    await page.evaluate(() => { sessionStorage.removeItem("lecture-refusee"); window.sansMinuterie = false; });
    await rectangle(0.5, 0.5);
  };
  // L'état gardé se lit par une base ouverte sans le refus : la recette le lève le temps de sa lecture.
  const sansRefus = async (lire) => {
    await page.evaluate(() => { window.refusEnCours = window.lectureEchoue; window.lectureEchoue = null; });
    const r = await lire();
    await page.evaluate(() => { window.lectureEchoue = window.refusEnCours; });
    return r;
  };
  await ouvrirIllisible();
  check("dessin illisible à l'ouverture : la feuille est vide, le trait s'y pose", (await faces()) === 1, `${await faces()} face`);
  await enArrierePlan(page);
  await page.waitForTimeout(1500);
  check("dessin illisible, un trait, page en arrière-plan : le dessin gardé est intact ici et sur le compte", (await sansRefus(etatGarde)) === intact);
  await page.evaluate(() => Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "visible" }));
  await page.locator("[data-planche-menu-ouvrir]").click();
  await page.locator("[data-planche-menu-item='enregistrer']").click();
  await page.waitForTimeout(1000);
  check("« Enregistrer » : intact aussi, et l'erreur reste affichée", (await sansRefus(etatGarde)) === intact && (await page.locator("[data-planche-sauvegarde-erreur]").isVisible()));
  await page.evaluate(() => { window.lectureEchoue = null; });
  await page.locator("[data-planche-sauvegarde-erreur] button").click();
  await page.waitForFunction((n) => Object.keys(window.fadiPlanche.modele().racine.faces).length === n, facesGardees);
  check("« Réessayer » : le dessin gardé revient, et le trait est rangé dans « Versions et jalons »", (await page.locator("[data-sandbox-planche]").innerText()).includes("« Version de ce navigateur, mise de côté »".replaceAll("« ", "«\u00a0").replaceAll(" »", "\u00a0»")));
  await page.waitForTimeout(1000);
  check("après « Réessayer » : le dessin écrit est celui d'avant", Object.keys(JSON.parse(await garde(cleGardee)).modele.racine.faces).length === facesGardees);
  await ouvrirIllisible();
  await ouvrirListe();
  await page.locator(`[data-planche-ouvrir]:not([data-planche-ouvrir='${id}'])`).first().click();
  await page.waitForFunction((x) => document.querySelector("[data-planche-affichee]")?.getAttribute("data-planche-affichee") !== x, id);
  await page.evaluate(() => { window.lectureEchoue = null; });
  const ranges = await message("sont rangés dans ses");
  check("ouvrir une autre Planche sur un dessin illisible : les traits faits dessus sont rangés, et c'est dit", /ouverte\. Les traits faits sans le dessin de « .+ » sont rangés dans ses « Versions et jalons »\.$/.test(ranges), ranges);
  check("ouvrir une autre Planche sur un dessin illisible : il reste intact", Object.keys(JSON.parse(await garde(cleGardee)).modele.racine.faces).length === facesGardees);
  await ouvrirListe();
  await page.locator(`[data-planche-ouvrir='${id}']`).click();
  await affichee(id);
  check("rouvert ensuite, le dessin est entier", (await faces()) === facesGardees, `${await faces()} faces sur ${facesGardees}`);

  // Lecture lente, sans échec : un trait posé avant la réponse ne remplace pas le dessin gardé non plus.
  const calme = () => page.locator("[data-planche-brouillon][data-sauvegarde='enregistre'][data-serveur='enregistre']").waitFor({ state: "attached" });
  const gardeesMaintenant = async () => Object.keys(JSON.parse(await garde(cleGardee)).modele.racine.faces).length;
  await calme();
  await page.addInitScript((cle) => { if (sessionStorage.getItem("lecture-lente")) window.retenirLecture(cle); }, cleGardee);
  await page.evaluate(() => sessionStorage.setItem("lecture-lente", "1"));
  await page.reload();
  await page.waitForFunction(() => !!window.fadiPlanche && window.lecturesRetenues() > 0);
  await rectangle(0.5, 0.5);
  await page.evaluate(() => { sessionStorage.removeItem("lecture-lente"); window.rendreLecture(); });
  await affichee(id);
  await calme();
  check("lecture lente, un trait avant la réponse : le dessin gardé reprend l'écran et reste écrit", (await faces()) === facesGardees && (await gardeesMaintenant()) === facesGardees, `${await faces()} faces à l'écran, ${await gardeesMaintenant()} gardées, ${facesGardees} attendues`);

  // « Réessayer » pendant la consultation d'un jalon : au retour, c'est le dessin gardé qui revient, pas le trait.
  const deuxTemps = async (touche) => {
    await vue.focus();
    await page.keyboard.press("Control+Shift+Space");
    await page.locator("[data-planche-deux-temps]").waitFor();
    await page.keyboard.press(touche);
  };
  const consultation = page.locator("[data-planche-consultation]");
  await ouvrirIllisible();
  await deuxTemps("v");
  await page.locator("[data-planche-versions-jalon]").first().locator("button").first().click();
  await deuxTemps("g");
  await consultation.waitFor();
  await page.evaluate(() => { window.lectureEchoue = null; });
  await page.locator("[data-planche-sauvegarde-erreur] button").click();
  await affichee(id);
  await deuxTemps("g");
  await consultation.waitFor({ state: "detached" });
  await calme();
  check("« Réessayer » pendant la consultation d'un jalon, puis retour : le dessin gardé revient et reste écrit", (await faces()) === facesGardees && (await gardeesMaintenant()) === facesGardees, `${await faces()} faces à l'écran, ${await gardeesMaintenant()} gardées, ${facesGardees} attendues`);

  // Une autre Planche ne se lit pas : l'écran tient encore celle qu'on quittait. L'avis le dit et reste après un trait et un
  // passage en arrière-plan ; la choisir de nouveau la relit.
  const avisLecture = page.locator("[data-planche-sauvegarde-erreur]");
  const autreGardee = await garde("sandbox-planche-brouillon");
  const facesAutre = Object.keys(JSON.parse(autreGardee).modele.racine.faces).length;
  check("les deux Planches n'ont pas le même nombre de faces", facesAutre !== facesGardees && facesAutre !== facesGardees + 1, `${facesAutre} et ${facesGardees}`);
  await page.evaluate(() => window.refuserLecture("sandbox-planche-brouillon", 0));
  await ouvrirListe();
  await page.locator("[data-planche-ouvrir='brouillon']").click();
  await avisLecture.waitFor();
  check("et rien ne la dit « ouverte »", !(await page.locator("[data-planche-message]").allTextContents()).some((x) => x.includes("ouverte")));
  await page.screenshot({ path: `${OUT}/lecture-echouee-autre.png` });
  // L'avis reste : panneau ouvert, il ne couvre ni son titre, ni sa croix, ni la fin de sa liste, à toutes les largeurs.
  const taille = page.viewportSize();
  if (!(await page.locator("[data-planche-panneau='versions-jalons']").count())) await deuxTemps("v");
  for (const [width, height] of [[1440, 900], [900, 900], [390, 844]]) {
    await page.setViewportSize({ width, height });
    await page.locator("[data-planche-vue]").first().evaluate((e) => e.scrollIntoView({ block: "center" }));
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${OUT}/lecture-echouee-panneau-${width}.png` });
    const vu = await page.evaluate(() => {
      const panneau = document.querySelector("[data-planche-panneau='versions-jalons']"), avis = document.querySelector("[data-planche-sauvegarde-erreur]");
      const touche = (e) => { const r = e.getBoundingClientRect(), x = document.elementFromPoint(r.x + Math.min(r.width / 2, 40), r.y + r.height / 2); return !!x && (e.contains(x) || x.contains(e)); };
      const a = avis.getBoundingClientRect(), p = panneau.getBoundingClientRect();
      const r = { couvre: a.left < p.right && a.right > p.left && a.top < p.bottom && a.bottom > p.top, titre: touche(panneau.querySelector("h3")), croix: touche(panneau.querySelector(".canevas-fermer")), avis: touche(avis.querySelector("span")) && touche(avis.querySelector("button")) && avis.clientHeight > 40 && avis.scrollHeight <= avis.clientHeight + 1, hauteur: Math.round(p.height) };
      panneau.scrollTop = panneau.scrollHeight;
      const fin = [...panneau.querySelectorAll("p, li, button")].filter((e) => e.checkVisibility() && e.getBoundingClientRect().height > 0).at(-1);
      return { ...r, fin: touche(fin) };
    });
    check(`${width} px, panneau ouvert : l'avis laisse voir et toucher le titre, la croix et la fin de la liste`, !vu.couvre && vu.titre && vu.croix && vu.avis && vu.fin && vu.hauteur > 200, JSON.stringify(vu));
  }
  await page.setViewportSize(taille);
  await rectangle(0.3, 0.3);
  const facesQuittee = await faces();
  await enArrierePlan(page);
  for (const fin = Date.now() + 10000; (await gardeesMaintenant()) !== facesQuittee && Date.now() < fin;) await page.waitForTimeout(50);
  await page.evaluate(() => Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "visible" }));
  await page.waitForTimeout(500);
  const dit = ((await avisLecture.count()) ? await texte("[data-planche-sauvegarde-erreur]") : "aucun avis");
  check("autre Planche illisible, un trait, arrière-plan : le trait reste à la Planche à l'écran et l'avis le dit encore", (await gardeesMaintenant()) === facesQuittee && /n'a pas pu être lue\. .*À l'écran : « .+ », vos traits y restent\./.test(dit), dit);
  await page.evaluate(() => { window.lectureEchoue = null; });
  await ouvrirListe();
  await page.locator("[data-planche-ouvrir='brouillon']").click();
  await affichee("brouillon");
  await calme();
  check("choisie de nouveau, elle s'ouvre, entière, et l'avis part", (await faces()) === facesAutre && isDeepStrictEqual(facesDe(await garde("sandbox-planche-brouillon")), facesDe(autreGardee)) && (await avisLecture.count()) === 0, `${await faces()} faces sur ${facesAutre}, ${await avisLecture.count()} avis`);
  await ouvrirListe();
  await page.locator(`[data-planche-ouvrir='${id}']`).click();
  await affichee(id);
  await calme();

  // Deux Planches illisibles de suite : les traits faits sur chaque feuille sont rangés chez la bonne, une seule fois même
  // quand la seconde est choisie par un double clic.
  const jalonsDe = (x) => page.evaluate((x) => new Promise((ok, non) => {
    const o = indexedDB.open("fadi-local");
    o.onerror = () => non(o.error);
    o.onsuccess = () => { const q = o.result.transaction("keyValue").objectStore("keyValue").getAllKeys(); q.onerror = () => non(q.error); q.onsuccess = () => { o.result.close(); ok(q.result.filter((k) => String(k).startsWith(`sandbox-planche-jalon/${x}/`)).length); }; };
  }), x);
  const [jalonsPremiere, jalonsSeconde] = [await jalonsDe(id), await jalonsDe("brouillon")];
  await ouvrirIllisible();
  // Un dessin déjà rangé ne l'est pas deux fois : un second trait le rend nouveau.
  await rectangle(0.65, 0.35);
  await page.evaluate(() => window.refuserLecture("sandbox-planche-brouillon", 0));
  await ouvrirListe();
  await page.locator("[data-planche-ouvrir='brouillon']").evaluate((b) => { b.click(); b.click(); });
  for (const fin = Date.now() + 10000; !(await texte("[data-planche-sauvegarde-erreur]")).includes("Brouillon") && Date.now() < fin;) await page.waitForTimeout(50);
  await page.waitForTimeout(500);
  await rectangle(0.3, 0.3);
  await page.evaluate(() => { window.lectureEchoue = null; });
  await page.locator("[data-planche-sauvegarde-erreur] button").click();
  await affichee("brouillon");
  await calme();
  const [rangesPremiere, rangesSeconde] = [(await jalonsDe(id)) - jalonsPremiere, (await jalonsDe("brouillon")) - jalonsSeconde];
  check("deux Planches illisibles de suite, double clic : chaque trait est rangé une fois, chez la sienne", rangesPremiere === 1 && rangesSeconde === 1 && (await faces()) === facesAutre, `${rangesPremiere} et ${rangesSeconde} rangés, ${await faces()} faces sur ${facesAutre}`);
  await ouvrirListe();
  await page.locator(`[data-planche-ouvrir='${id}']`).click();
  await affichee(id);
  await calme();

  // « Enregistrer sous » après une lecture échouée : la copie s'enregistre ensuite toute seule, l'original reste intact.
  await ouvrirIllisible();
  await page.screenshot({ path: `${OUT}/lecture-echouee-vide.png` });
  await page.locator("[data-planche-menu-ouvrir]").click();
  await page.locator("[data-planche-menu-item='enregistrer-sous']").click();
  await page.locator("[data-planche-volet-nom]").fill("Copie de secours");
  await page.locator("[data-planche-volet-valider]").click();
  await avisLecture.waitFor({ state: "detached" });
  await calme();
  await rectangle(0.65, 0.35);
  const copie = JSON.parse(await garde("sandbox-planches-index")).courante;
  for (const fin = Date.now() + 10000; Object.keys(JSON.parse(await garde(`sandbox-planche-brouillon/${copie}`)).modele.racine.faces).length !== 2 && Date.now() < fin;) await page.waitForTimeout(50);
  await page.evaluate(() => { window.lectureEchoue = null; });
  check("« Enregistrer sous » après une lecture échouée : la copie s'enregistre toute seule, l'original est intact", copie !== id && Object.keys(JSON.parse(await garde(`sandbox-planche-brouillon/${copie}`)).modele.racine.faces).length === 2 && (await gardeesMaintenant()) === facesQuittee);
  await page.locator("[data-planche-menu-ouvrir]").click();
  await page.locator("[data-planche-menu-item='supprimer']").click();
  await page.locator("[data-planche-menu-volet='supprimer'] [data-planche-volet-valider]").click();
  await page.waitForFunction((x) => document.querySelector("[data-planche-affichee]")?.getAttribute("data-planche-affichee") !== x, copie);
  await ouvrirListe();
  await page.locator(`[data-planche-ouvrir='${id}']`).click();
  await affichee(id);

  // ——— 5. Serveur injoignable : premier groupe seul, une ligne le dit.
  await page.route("**/sandbox/planches", (route) => (route.request().method() === "GET" ? route.abort() : route.continue()));
  await ouvrirListe();
  await page.locator("[data-planche-compte-injoignable]").waitFor();
  check("serveur injoignable : « Planches du compte : serveur injoignable »", (await texte("[data-planche-compte-injoignable]")) === "Planches du compte : serveur injoignable");
  check("serveur injoignable : les Planches de ce navigateur restent", (await page.locator("[data-planche-ouvrir]").count()) === 3);
  await page.unroute("**/sandbox/planches");
  await fermerMenu();

  // ——— 6. Texte de suppression : « de ce navigateur et de votre compte » (rien n'est supprimé ici).
  await page.locator("[data-planche-menu-ouvrir]").click();
  await page.locator("[data-planche-menu-item='supprimer']").click();
  const conf = await texte("[data-planche-menu-volet='supprimer'] p");
  check("confirmation : « … de ce navigateur et de votre compte ? »", conf === "Supprimer la Planche « Relevé atelier » de ce navigateur et de votre compte ? Cette action ne peut pas être annulée.", conf);
  await fermerMenu();

  check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
} catch (e) {
  echecs++;
  console.error(e);
} finally {
  await browser.close();
}
if (echecs) {
  console.error(`${echecs} contrôle(s) en échec`);
  process.exit(1);
}
console.log("recette planche-appareils : tout est vert");
