/**
 * Recette « Planche changée sur un autre appareil » (X-433) :
 * - inchangée ici depuis le dernier envoi accepté : à la réouverture, la version du compte se pose à l'écran sans question
 *   ni écriture, même quand la liste des Planches tarde de 1,5 s ; le geste suivant part sur elle, sans conflit ;
 * - un geste fait pendant la lecture, un outil commencé, ou un dessin d'ici jamais envoyé : la question s'ouvre, et
 *   l'écran garde exactement le dessin d'ici ; « Garder la mienne » l'enregistre.
 *
 * Écrit dans la base (Planche du compte de la recette) :
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-changee-ailleurs node apps/web/e2e/planche-changee-ailleurs.mjs
 */
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { interceptionStable } from "./lib-interception-stable.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-changee-ailleurs";
mkdirSync(OUT, { recursive: true });
let echecs = 0;
const check = (nom, ok, detail = "") => {
  console.log(`${ok ? "✓" : "✗"} ${nom}${detail ? ` — ${detail}` : ""}`);
  if (!ok) echecs++;
};
const PLANCHE = `${BASE}/sandbox/planches/brouillon`;
const estLaListe = (u) => u.pathname === "/sandbox/planches";
const estLaPlanche = (u) => u.pathname === "/sandbox/planches/brouillon";

const browser = interceptionStable(await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined }));
const erreurs = [];
try {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1, locale: "fr-CH" });
  const page = await context.newPage();
  page.setDefaultTimeout(30000);
  page.on("pageerror", (e) => erreurs.push(e.message));
  // Le dialogue est guetté dès le premier rendu : une question ouverte puis refermée compte aussi.
  await page.addInitScript(() => {
    window.__questions = 0;
    new MutationObserver(() => { if (document.querySelector("[data-planche-serveur-conflit]")) window.__questions += 1; }).observe(document, { childList: true, subtree: true });
  });
  const ecritures = [];
  page.on("request", (r) => { if (r.method() === "PUT" && estLaPlanche(new URL(r.url()))) ecritures.push(r.url()); });
  await inscrireDansLaPage(page, `ailleurs-${Date.now()}@example.com`, "planche-ailleurs-ci-123", BASE);
  await page.waitForURL(/\/(accueil|projets)$/);

  const prete = async () => {
    await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
    await page.waitForFunction(() => !!window.fadiPlanche);
  };
  const faces = () => page.evaluate(() => Object.keys(window.fadiPlanche.modele().racine.faces).length);
  const facesDe = (n) => page.waitForFunction((k) => Object.keys(window.fadiPlanche?.modele().racine.faces ?? {}).length === k, n);
  // Lu et écrit hors de la page : c'est l'autre appareil, les retards posés sur la page ne le touchent pas.
  const duCompte = async () => (await context.request.get(PLANCHE)).json();
  const ecrireAilleurs = async (modele) => {
    const g = await duCompte();
    const r = await context.request.put(PLANCHE, { data: { nom: g.nom, modele, versionBase: g.version, operations: [] }, headers: { Origin: BASE } });
    if (!r.ok()) throw new Error(`écriture d'un autre appareil : ${r.status()} ${await r.text()}`);
    return (await r.json()).version;
  };
  /** Le compte a exactement le dessin de l'écran (`n` faces) et la page le sait. */
  const enregistree = async (n) => {
    const fin = Date.now() + 20000;
    while (Object.keys((await duCompte()).modele.racine.faces).length !== n) {
      if (Date.now() > fin) throw new Error(`dessin de ${n} face(s) jamais arrivé au compte`);
      await page.waitForTimeout(100);
    }
    await page.waitForFunction(() => { const b = document.querySelector("[data-planche-brouillon][data-sauvegarde]"); return b?.getAttribute("data-serveur") === "enregistre" && b.getAttribute("data-sauvegarde") === "enregistre"; });
  };
  const viser = async (fx, fy) => {
    const c = await page.locator("[data-planche-vue] canvas").boundingBox();
    await page.locator("[data-planche-vue]").focus();
    await page.keyboard.press("r");
    await page.mouse.move(c.x + c.width * fx, c.y + c.height * fy, { steps: 4 });
    await page.mouse.click(c.x + c.width * fx, c.y + c.height * fy);
    await page.mouse.move(c.x + c.width * fx + 40, c.y + c.height * fy + 20, { steps: 4 });
  };
  const rectangle = async (fx, fy) => {
    const n = await faces();
    await viser(fx, fy);
    await page.keyboard.type("2;1");
    await page.keyboard.press("Enter");
    await facesDe(n + 1);
  };
  /** Retient les lectures choisies ; `lues` se résout à la première, `lacher` les rend toutes. */
  const retenir = async (cible) => {
    let vue, lacher;
    const lues = new Promise((ok) => { vue = ok; });
    const attente = new Promise((ok) => { lacher = ok; });
    await page.route(cible, async (route) => {
      if (route.request().method() !== "GET") return route.continue();
      vue();
      await attente;
      return route.continue().catch(() => undefined);
    });
    return { lues, lacher };
  };
  const dialogue = page.locator("[data-planche-serveur-conflit] [role=alertdialog]");
  const garderLaMienne = async () => {
    await dialogue.locator("[data-planche-serveur-choix='mienne']").click();
    await page.locator("[data-planche-serveur-conflit]").waitFor({ state: "detached" });
    await enregistree(await faces());
  };

  await page.goto(`${BASE}/sandbox`);
  await prete();
  await rectangle(0.35, 0.4);
  await enregistree(1);
  const unRectangle = (await duCompte()).modele;
  await rectangle(0.6, 0.4);
  await enregistree(2);
  // Une première réouverture : la réponse du serveur est rangée, rien n'a bougé.
  await page.reload();
  await prete();
  await facesDe(2);
  await enregistree(2);

  // ——— 1. Changée ailleurs, inchangée ici, liste lente.
  const v3 = await ecrireAilleurs(unRectangle);
  ecritures.length = 0;
  await page.route(estLaListe, async (route) => {
    await new Promise((ok) => setTimeout(ok, 1500));
    return route.continue().catch(() => undefined);
  });
  await page.reload();
  await prete();
  await facesDe(1);
  await enregistree(1);
  await page.waitForTimeout(1500);
  check("changée ailleurs, inchangée ici, liste en retard de 1,5 s : la version du compte s'ouvre sans question", (await page.evaluate(() => window.__questions)) === 0 && (await faces()) === 1, `${await faces()} face`);
  check("rien n'est écrit au compte", ecritures.length === 0 && (await duCompte()).version === v3, `${ecritures.length} écriture(s), version ${v3}`);
  await page.screenshot({ path: `${OUT}/1-version-du-compte.png` });
  await page.unroute(estLaListe);
  await rectangle(0.6, 0.6);
  await enregistree(2);
  check("le geste suivant part sur elle, sans conflit", (await page.evaluate(() => window.__questions)) === 0 && (await duCompte()).version > v3 && Object.keys((await duCompte()).modele.racine.faces).length === 2);
  await page.reload();
  await prete();
  await facesDe(2);
  await enregistree(2);
  check("rouverte encore : la version prise est bien rangée ici, aucune question", (await page.evaluate(() => window.__questions)) === 0);

  // ——— 2. Un geste pendant la lecture du dessin du compte.
  await ecrireAilleurs(unRectangle);
  let lecture = await retenir(estLaPlanche);
  await page.reload();
  await prete();
  await facesDe(2);
  await lecture.lues;
  await rectangle(0.35, 0.65);
  lecture.lacher();
  await dialogue.waitFor();
  check("geste pendant la lecture : la question s'ouvre, le dessin d'ici est entier à l'écran", (await faces()) === 3, `${await faces()} faces`);
  await page.screenshot({ path: `${OUT}/2-geste-pendant-la-lecture.png` });
  await page.unroute(estLaPlanche);
  await garderLaMienne();
  check("« Garder la mienne » enregistre ce geste", Object.keys((await duCompte()).modele.racine.faces).length === 3);

  // ——— 3. Outil commencé pendant la lecture : premier point posé, rien de dessiné encore.
  await page.reload();
  await prete();
  await facesDe(3);
  await enregistree(3);
  await ecrireAilleurs(unRectangle);
  lecture = await retenir(estLaPlanche);
  await page.reload();
  await prete();
  await facesDe(3);
  await lecture.lues;
  await viser(0.5, 0.25);
  lecture.lacher();
  await dialogue.waitFor();
  check("outil commencé pendant la lecture : la question reste, le dessin d'ici ne change pas", (await faces()) === 3, `${await faces()} faces`);
  await page.unroute(estLaPlanche);
  await garderLaMienne();

  // ——— 4. Dessin d'ici jamais envoyé, puis version d'un autre appareil.
  await page.keyboard.press("Escape");
  await page.route(estLaPlanche, (route) => (route.request().method() === "PUT" ? route.abort() : route.continue()));
  const avant = await faces();
  await rectangle(0.7, 0.25);
  await page.waitForFunction(() => document.querySelector("[data-planche-brouillon][data-sauvegarde]")?.getAttribute("data-serveur") === "attente");
  await ecrireAilleurs(unRectangle);
  await page.unroute(estLaPlanche);
  await page.reload();
  await prete();
  await dialogue.waitFor();
  check("dessin d'ici jamais envoyé : la question s'ouvre, rien n'est remplacé", (await faces()) === avant + 1, `${await faces()} faces`);
  await garderLaMienne();
  check("et ce dessin arrive au compte", Object.keys((await duCompte()).modele.racine.faces).length === avant + 1);

  check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
} catch (e) {
  for (const p of browser.contexts().flatMap((c) => c.pages())) await p.screenshot({ path: `${OUT}/echec.png` }).catch(() => undefined);
  echecs++;
  console.error(e);
} finally {
  await browser.close();
}
if (echecs) {
  console.error(`${echecs} contrôle(s) en échec`);
  process.exit(1);
}
console.log("recette planche-changee-ailleurs : tout est vert");
