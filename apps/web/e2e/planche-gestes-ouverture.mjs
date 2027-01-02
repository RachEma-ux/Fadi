/**
 * Recette « Gestes pendant une ouverture » de la Planche : l'écran tient encore le dessin de la Planche quittée. Un jalon,
 * une présentation, une image, un envoi à Blender, le choix d'un conflit et une session de dessin ne prennent pas ce dessin sous le nom
 * de la Planche qui s'ouvre. Une session ouverte ou rejointe pendant un changement de Planche n'écrit rien dans l'autre.
 * Aucune erreur JavaScript. Captures dans OUT.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-gestes-ouverture node apps/web/e2e/planche-gestes-ouverture.mjs
 */
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { attendu } from "./lib-attente.mjs";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { appelPlaywright, inviterEtAccepter } from "./lib-invitations.mjs";
import { interceptionStable } from "./lib-interception-stable.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-gestes-ouverture";
mkdirSync(OUT, { recursive: true });
let echecs = 0;
const check = (nom, ok, detail = "") => {
  console.log(`${ok ? "✓" : "✗"} ${nom}${detail ? ` — ${detail}` : ""}`);
  if (!ok) echecs++;
};
const ATTENTE = "s'ouvre encore. Recommencez dans un instant.";

const browser = interceptionStable(await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined }));
const erreurs = [];
/** Une personne connectée, avec les gestes de la Planche dont la recette a besoin. */
const ouvrir = async (nom) => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, locale: "fr-CH", acceptDownloads: true });
  const page = await context.newPage();
  page.setDefaultTimeout(30000);
  page.on("pageerror", (e) => erreurs.push(`${nom} : ${e.message}`));
  const email = `gestes-${nom}-${Date.now()}@example.com`;
  await inscrireDansLaPage(page, email, `gestes-ouverture-${nom}-ci-123`, BASE);
  await page.waitForURL(/\/(accueil|projets)$/);
  const appel = appelPlaywright(context.request, BASE);
  const actionner = (sel) => page.evaluate((x) => document.querySelector(x).click(), sel);
  const nbFaces = () => page.evaluate(() => Object.keys(window.fadiPlanche.modele().racine.faces).length);
  const menuFerme = () => page.locator("[data-planche-menu-item='ouvrir']").waitFor({ state: "detached" });
  const menu = async (item) => {
    await actionner("[data-planche-menu-ouvrir]");
    await page.locator(`[data-planche-menu-item='${item}']`).waitFor({ state: "attached" });
    await actionner(`[data-planche-menu-item='${item}']`);
  };
  const touches = async (...t) => {
    await page.locator("[data-planche-vue]").focus();
    for (const k of ["Control+Shift+Space", ...t]) await page.keyboard.press(k);
  };
  const q = {
    page, email, appel, actionner, nbFaces, menuFerme, touches,
    attendreFaces: (k) => page.waitForFunction((n) => Object.keys(window.fadiPlanche.modele().racine.faces).length === n, k),
    enregistree: () => page.locator('[data-planche-brouillon][data-sauvegarde="enregistre"][data-serveur="enregistre"]').waitFor({ state: "attached" }),
    annonce: async () => (await page.locator("[data-planche-message]").first().textContent()) ?? "",
    async rectangle(fx, fy) {
      const n = await nbFaces();
      await page.locator("[data-planche-vue]").focus();
      await page.keyboard.press("r");
      const c = await page.locator("[data-planche-vue] canvas").boundingBox();
      await page.mouse.move(c.x + c.width * fx, c.y + c.height * fy, { steps: 4 });
      await page.mouse.click(c.x + c.width * fx, c.y + c.height * fy);
      await page.mouse.move(c.x + c.width * fx + 40, c.y + c.height * fy + 20, { steps: 4 });
      await page.keyboard.type("2;1");
      await page.keyboard.press("Enter");
      await page.waitForFunction((k) => Object.keys(window.fadiPlanche.modele().racine.faces).length > k, n);
      await page.keyboard.press("Space");
      await page.keyboard.press("Escape");
    },
    async nouvelle(nom) {
      await menu("nouvelle");
      await page.locator("[data-planche-volet-nom]").fill(nom);
      await actionner("[data-planche-volet-valider]");
      await menuFerme();
      await q.attendreFaces(0);
    },
    async ouvrirPlanche(id) {
      await menuFerme();
      await menu("ouvrir");
      await page.locator(`[data-planche-ouvrir='${id}']`).waitFor({ state: "attached" });
      await actionner(`[data-planche-ouvrir='${id}']`);
    },
    panneau: () => page.evaluate(() => window.fadiPlanche.panneau()),
    async session() {
      if ((await q.panneau()) !== "session-dessin") await touches("Shift+B", "m");
      await page.locator("[data-planche-session]").waitFor();
    },
    async planches() {
      const parId = {};
      for (const p of (await appel("GET", "/sandbox/planches")).body.planches) parId[p.id] = { nom: p.nom, faces: Object.keys((await appel("GET", `/sandbox/planches/${p.id}`)).body.modele.racine.faces).length };
      return parId;
    },
    /** La prochaine lecture d'un dessin dont la clé contient `partie` attend `rendre` : la Planche reste « en ouverture ». */
    retenir: (partie) => page.evaluate((k) => {
      const lire = IDBObjectStore.prototype.get;
      window.lectureRetenue = null;
      IDBObjectStore.prototype.get = function (demandee, ...suite) {
        const demande = lire.call(this, demandee, ...suite);
        const cle = String(demandee);
        if (!window.lectureRetenue && (k === null ? cle.startsWith("sandbox-planche-brouillon/") : cle === k)) {
          IDBObjectStore.prototype.get = lire;
          Object.defineProperty(demande, "onsuccess", { set(f) { window.lectureRetenue = () => f?.call(demande, { type: "success", target: demande, stopPropagation() {}, preventDefault() {} }); } });
          let refuser = null;
          Object.defineProperty(demande, "onerror", { get: () => refuser, set(f) { refuser = f; } });
          window.lectureRefusee = () => refuser?.call(demande, { type: "error", target: { error: new DOMException("Lecture impossible", "UnknownError") }, stopPropagation() {}, preventDefault() {} });
        }
        return demande;
      };
    }, partie),
    retenue: () => page.waitForFunction(() => !!window.lectureRetenue),
    rendre: () => page.evaluate(() => window.lectureRetenue()),
    /** La lecture retenue échoue : le dessin de la Planche demandée n'arrive pas. */
    refuserLecture: () => page.evaluate(() => window.lectureRefusee()),
  };
  return q;
};

try {
  const hote = await ouvrir("hote");
  const lea = await ouvrir("lea");
  const projet = await hote.appel("POST", "/projects", { code: `GO-${Date.now().toString(36).slice(-5)}`, name: "Maison Morel" });
  const pid = projet.body?.id;
  check("projet créé, Léa éditrice", projet.status === 201 && (await inviterEtAccepter(hote.appel, lea.appel, pid, lea.email, "editeur")).ok);
  for (const q of [hote, lea]) {
    await q.page.goto(`${BASE}/sandbox`);
    await q.page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
    await q.page.waitForFunction(() => !!window.fadiPlanche);
    await q.enregistree();
  }
  // Deux Planches chez l'hôte : la première a un rectangle, « Voisine » en a deux.
  await hote.rectangle(0.35, 0.55);
  await hote.enregistree();
  const nbA = await hote.nbFaces();
  await hote.nouvelle("Voisine");
  await hote.rectangle(0.3, 0.3);
  await hote.rectangle(0.6, 0.6);
  await hote.enregistree();
  const nbB = await hote.nbFaces();
  const voisine = Object.entries(await hote.planches()).find(([, p]) => p.nom === "Voisine")[0];
  const cleB = `sandbox-planche-brouillon/${voisine}`;
  await hote.ouvrirPlanche("brouillon");
  await hote.attendreFaces(nbA);
  await hote.enregistree();
  const jalonsDe = async (id) => (await hote.appel("GET", `/sandbox/planches/${id}/versions`)).body?.registre?.jalons ?? [];
  const emissionsDe = async (id) => (await hote.appel("GET", `/sandbox/planches/${id}/versions`)).body?.registre?.emissions ?? [];
  const jusqua = async (lire, bon) => {
    let v = await lire();
    for (const fin = Date.now() + 20000; Date.now() < fin && !bon(v); await hote.page.waitForTimeout(250)) v = await lire();
    return v;
  };

  // --- Jalon ----------------------------------------------------------------------------------------------------------
  const poserJalon = async (nom) => {
    if ((await hote.panneau()) !== "versions-jalons") await hote.touches("v");
    await hote.page.locator("[data-planche-versions-poser]").waitFor();
    await hote.actionner("[data-planche-versions-poser]");
    await hote.page.locator("[data-planche-mesures-jalon]").waitFor();
    await hote.page.locator("[data-planche-mesures]").fill(nom);
    await hote.page.locator("[data-planche-mesures]").press("Enter");
  };
  await hote.retenir(cleB);
  await hote.ouvrirPlanche(voisine);
  await hote.retenue();
  await hote.menuFerme();
  await poserJalon("Trop tôt");
  const ditJalon = await hote.annonce();
  await hote.page.screenshot({ path: `${OUT}/jalon-pendant-ouverture.png` });
  await hote.rendre();
  await hote.attendreFaces(nbB);
  await poserJalon("À temps");
  await hote.page.locator("[data-planche-versions-jalon]").first().waitFor();
  const jalons = await jusqua(() => jalonsDe(voisine), (l) => l.some((j) => j.nom === "À temps"));
  check("jalon pendant une ouverture : rien n'est rangé, la personne est prévenue", !jalons.some((j) => j.nom === "Trop tôt") && ditJalon.includes(ATTENTE), `${jalons.map((j) => j.nom).join(", ")} · ${ditJalon}`);
  const contenu = await jusqua(async () => (await hote.appel("GET", `/sandbox/planches/${voisine}/jalons/${jalons.find((j) => j.nom === "À temps")?.id}`)).body, (c) => !!c?.contenu);
  const nbJalon = contenu?.contenu ? Object.keys((typeof contenu.contenu === "string" ? JSON.parse(contenu.contenu) : contenu.contenu).racine.faces).length : -1;
  check("jalon posé une fois la Planche ouverte : il fige le dessin de cette Planche", nbJalon === nbB && (await jalonsDe("brouillon")).length === 0, `${nbJalon} faces pour ${nbB}`);

  // --- Fichier tiré de l'écran : nom et registre du dessin affiché ---------------------------------------------------------
  await hote.retenir("sandbox-planche-brouillon");
  await hote.ouvrirPlanche("brouillon");
  await hote.retenue();
  await hote.menuFerme();
  const [fichier] = await Promise.all([hote.page.waitForEvent("download"), (async () => {
    await hote.actionner("[data-planche-menu-ouvrir]");
    await hote.page.locator("[data-planche-menu-item='png']").waitFor({ state: "attached" });
    await hote.actionner("[data-planche-menu-item='png']");
  })()]);
  await hote.rendre();
  await hote.attendreFaces(nbA);
  const emises = await jusqua(() => emissionsDe(voisine), (l) => l.length > 0);
  check("image tirée pendant une ouverture : elle porte le nom de son dessin et se note dans son registre", fichier.suggestedFilename() === "Voisine.png" && emises.some((e) => e.fichier === "Voisine.png") && (await emissionsDe("brouillon")).length === 0 && (await jalonsDe("brouillon")).length === 0, `${fichier.suggestedFilename()} · ${JSON.stringify(emises)}`);
  await hote.menuFerme();
  await hote.ouvrirPlanche(voisine);
  await hote.attendreFaces(nbB);

  // --- Présentation publiée -----------------------------------------------------------------------------------------------
  const publiees = async () => (await hote.appel("GET", "/sandbox/presentations")).body.presentations.length;
  await hote.ouvrirPlanche("brouillon");
  await hote.attendreFaces(nbA);
  await hote.menuFerme();
  await hote.touches("Shift+M", "f");
  await hote.page.locator("[data-planche-panneau='plan-de-vol'] [data-planche-commande='accepter-plan-de-vol']:enabled").click();
  await hote.page.waitForFunction(() => (window.fadiPlanche.modele().annotations?.planDeVol?.plans.length ?? 0) > 0);
  await hote.enregistree();
  await hote.retenir(cleB);
  await hote.ouvrirPlanche(voisine);
  await hote.retenue();
  await hote.menuFerme();
  await hote.touches("Shift+M", "u");
  const publication = hote.page.locator("[data-planche-panneau='publication']");
  await publication.locator("[data-planche-commande='envoyer-publication']:enabled").click();
  await publication.getByText(ATTENTE).or(publication.locator("[data-planche-publication-item]")).first().waitFor();
  const ditPublication = await publication.innerText();
  await hote.page.screenshot({ path: `${OUT}/presentation-pendant-ouverture.png` });
  check("présentation pendant une ouverture : rien n'est publié, la personne est prévenue", (await publiees()) === 0 && ditPublication.includes(ATTENTE), `${await publiees()} publiée(s)`);
  await hote.rendre();
  await hote.attendreFaces(nbB);
  await hote.ouvrirPlanche("brouillon");
  await hote.attendreFaces(nbA);
  await hote.menuFerme();
  if ((await hote.panneau()) !== "publication") await hote.touches("Shift+M", "u");
  await publication.locator("[data-planche-publication='prete']").waitFor();
  await publication.locator("[data-planche-commande='envoyer-publication']:enabled").click();
  await publication.locator("[data-planche-publication-item][data-actif='oui']").first().waitFor();
  check("présentation une fois la Planche ouverte : elle est publiée", (await publiees()) === 1);

  // --- Blender ------------------------------------------------------------------------------------------------------------
  const pont = "http://127.0.0.1:41726";
  const envois = [];
  await hote.page.context().route(`${pont}/**`, async (route) => {
    const r = route.request();
    const headers = { "access-control-allow-origin": new URL(BASE).origin, "access-control-allow-headers": "authorization,content-type", "access-control-allow-methods": "GET,POST,OPTIONS", "cache-control": "no-store" };
    if (r.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
    const chemin = new URL(r.url()).pathname;
    if (chemin === "/deposer") envois.push(r.postDataBuffer()?.length ?? 0);
    const corps = JSON.stringify(chemin === "/appairer" ? { token: "N".repeat(43) } : chemin === "/etat" ? { etat: "pret", moteur: "BLENDER_EEVEE", objets: 0, revisionImage: 0, revisionModele: 0, revisionCommande: 0, erreur: null } : { revisionCommande: 1 });
    return route.fulfill({ status: chemin === "/deposer" ? 202 : 200, headers: { ...headers, "content-length": String(Buffer.byteLength(corps)) }, contentType: "application/json", body: corps });
  });
  await hote.retenir(cleB);
  await hote.ouvrirPlanche(voisine);
  await hote.retenue();
  await hote.menuFerme();
  await hote.touches("Shift+L", "b");
  const blender = hote.page.locator("[data-planche-blender]");
  await blender.getByLabel("Code temporaire").fill("1234ABCD");
  await blender.getByRole("button", { name: "Appairer", exact: true }).click();
  const envoyer = blender.getByRole("button", { name: "Envoyer la Planche visible", exact: true });
  await envoyer.click();
  await attendu(blender.getByRole("alert").getByText("La Planche a changé").waitFor({ timeout: 10000 }), "refus « La Planche a changé » affiché");
  check("Blender pendant une ouverture : aucun dessin n'est envoyé", envois.length === 0, `${envois.length} envoi(s)`);
  await hote.rendre();
  await hote.attendreFaces(nbB);
  const depot = hote.page.context().waitForEvent("request", (r) => r.url() === `${pont}/deposer` && r.method() === "POST");
  await envoyer.click();
  await depot;
  check("Blender une fois la Planche ouverte : son dessin est envoyé", true);
  await hote.touches("Shift+L", "b");

  // --- Conflit : le choix ne porte que sur le dessin de la Planche nommée ---------------------------------------------------
  await hote.page.locator("[data-planche-blender]").waitFor({ state: "detached" });
  await hote.enregistree();
  const lue = (await hote.appel("GET", `/sandbox/planches/${voisine}`)).body;
  const dansA = (await hote.appel("GET", "/sandbox/planches/brouillon")).body;
  const ailleurs = await hote.appel("PUT", `/sandbox/planches/${voisine}`, { nom: lue.nom, modele: dansA.modele, versionBase: lue.version, operations: [] });
  check("un autre appareil enregistre « Voisine »", ailleurs.status === 200, String(ailleurs.status));
  await hote.rectangle(0.55, 0.3);
  const nbConflit = await hote.nbFaces();
  const dialogue = hote.page.locator("[data-planche-serveur-conflit]");
  await dialogue.waitFor();
  await hote.ouvrirPlanche("brouillon");
  await hote.attendreFaces(nbA);
  await hote.retenir(cleB);
  await hote.ouvrirPlanche(voisine);
  await hote.retenue();
  check("conflit pendant une ouverture : aucun choix proposé sur le dessin d'une autre Planche", (await dialogue.locator("[data-planche-serveur-choix]").count()) === 0 && (await hote.nbFaces()) === nbA);
  await hote.rendre();
  await dialogue.locator("[data-planche-serveur-choix='deux']").click();
  await dialogue.waitFor({ state: "detached" });
  await hote.attendreFaces(nbA);
  const partagees = await jusqua(hote.planches, (l) => Object.values(l).some((p) => p.nom !== "Voisine" && p.faces === nbConflit));
  const copies = Object.entries(partagees).filter(([id]) => id !== voisine && id !== "brouillon");
  check("conflit, garder les deux : la copie porte le dessin d'ici, la Planche celui du compte", copies.length === 1 && copies[0][1].faces === nbConflit && partagees[voisine].faces === nbA && partagees.brouillon.faces === nbA, JSON.stringify(partagees));
  const nbVoisine = nbA;
  await hote.menuFerme();
  await hote.ouvrirPlanche("brouillon");
  await hote.rectangle(0.62, 0.7);
  await hote.enregistree();
  const nbPremiere = await hote.nbFaces();

  // --- Session de projet ------------------------------------------------------------------------------------------------
  const sessions = async () => (await hote.appel("GET", `/projects/${pid}/sessions-dessin`)).body.sessions;
  const ouvertes = async () => (await sessions()).filter((s) => !s.closeLe && s.statut !== "close");
  await hote.retenir(cleB);
  await hote.ouvrirPlanche(voisine);
  await hote.retenue();
  await hote.menuFerme();
  await hote.session();
  await hote.page.locator("[data-planche-session-projet]").selectOption(pid);
  await hote.page.locator("[data-planche-session-ouvrir]").click();
  await hote.page.locator(".planche-session-erreur, [data-planche-session-bandeau]").first().waitFor();
  const ditSession = await hote.page.locator("[data-planche-session]").innerText();
  await hote.page.screenshot({ path: `${OUT}/session-pendant-ouverture.png` });
  check("session de projet pendant une ouverture : aucune session, la personne est prévenue", (await sessions()).length === 0 && ditSession.includes(ATTENTE), `${(await sessions()).length} session(s)`);
  await hote.rendre();
  await hote.attendreFaces(nbVoisine);
  // La demande est en route, une autre Planche s'ouvre : la session ne s'ouvre pas sur elle.
  let laisser;
  const retenueReseau = new Promise((f) => (laisser = f));
  const adresse = `**/projects/${pid}/sessions-dessin`;
  await hote.page.context().route(adresse, async (r) => {
    if (r.request().method() === "POST") await retenueReseau;
    await r.continue();
  });
  const demande = hote.page.context().waitForEvent("request", (r) => r.method() === "POST" && r.url().endsWith("/sessions-dessin"));
  await hote.page.locator("[data-planche-session-ouvrir]").click();
  await demande;
  await hote.ouvrirPlanche("brouillon");
  await hote.attendreFaces(nbPremiere);
  laisser();
  const restantes = await jusqua(sessions, (l) => l.length === 0 ? false : true).then(() => jusqua(ouvertes, (l) => l.length === 0));
  await hote.page.context().unroute(adresse);
  await hote.enregistree();
  const apres = await hote.planches();
  check("session demandée puis autre Planche ouverte : aucune session ne reste, chaque Planche garde son dessin", restantes.length === 0 && apres.brouillon.faces === nbPremiere && apres[voisine].faces === nbVoisine && (await hote.nbFaces()) === nbPremiere, `${restantes.length} · ${JSON.stringify(apres)}`);

  // --- Rejoindre une session pendant que sa Planche s'ouvre ----------------------------------------------------------------
  await hote.session();
  await hote.page.locator("[data-planche-session-projet]").selectOption(pid);
  await hote.page.locator("[data-planche-session-ouvrir]").click();
  await hote.page.locator("[data-planche-session-bandeau='connecte']").waitFor();
  const idLea = await hote.page.locator("[data-planche-session-membre] option", { hasText: lea.email }).getAttribute("value");
  await hote.page.locator("[data-planche-session-membre]").selectOption(idLea);
  await hote.page.locator("[data-planche-session-inviter]").click();
  await hote.page.locator(`[data-planche-session-participant='${idLea}']`).waitFor();
  for (const [x, y] of [[0.3, 0.3], [0.6, 0.6], [0.45, 0.2], [0.65, 0.2]]) await lea.rectangle(x, y);
  await lea.enregistree();
  const nbLea = await lea.nbFaces();
  // Sans Planche à part pour la session, Léa n'y entre pas : son écran et son compte gardent son dessin.
  const rejoindreSansPlanche = async (cas) => {
    await lea.page.locator("[data-planche-session-rejoindre]").first().click();
    await lea.page.locator(".planche-session-erreur, [data-planche-session-bandeau]").first().waitFor();
    const dit = await lea.page.locator("[data-planche-session]").innerText();
    await lea.page.screenshot({ path: `${OUT}/rejoindre-${cas}.png` });
    const compte = await lea.planches();
    return { ok: dit.includes("Session non rejointe") && (await lea.page.locator("[data-planche-session-bandeau]").count()) === 0 && (await lea.nbFaces()) === nbLea && compte.brouillon.faces === nbLea && Object.keys(compte).length === 1, dit, compte };
  };
  const recharger = async () => {
    await lea.page.reload();
    await lea.page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
    await lea.attendreFaces(nbLea);
    await lea.enregistree();
    await lea.session();
    await lea.page.locator("[data-planche-session-rejoindre]").first().waitFor();
  };
  /** Range `combien` Planches dans la liste de ce navigateur (la première, puis des lignes sans dessin). */
  const garnir = (combien) => lea.page.evaluate(async (total) => {
    const fini = (d) => new Promise((ok, non) => { d.onsuccess = () => ok(d.result); d.onerror = () => non(d.error); });
    for (const { name } of await indexedDB.databases()) {
      const base = await fini(indexedDB.open(name));
      if (base.objectStoreNames.contains("keyValue")) {
        const rangement = base.transaction("keyValue", "readwrite").objectStore("keyValue");
        for (const ligne of await fini(rangement.getAll())) {
          if (ligne.key !== "sandbox-planches-index") continue;
          const liste = JSON.parse(ligne.value);
          const [premiere] = liste.planches;
          liste.planches = Array.from({ length: total }, (_, i) => (i === 0 ? premiere : { ...premiere, id: `essai${i}`, nom: `Étude ${i}` }));
          await fini(rangement.put({ ...ligne, value: JSON.stringify(liste) }));
          base.close();
          return liste.planches.length;
        }
      }
      base.close();
    }
    return 0;
  }, combien);
  await lea.session();
  await lea.page.locator("[data-planche-session-rejoindre]").first().waitFor();
  // La place manque : le dessin d'une nouvelle Planche, puis sa ligne dans la liste, ne s'écrivent pas.
  for (const cas of ["sans-place", "liste-refusee"]) {
    await lea.page.evaluate((refus) => {
      const ecrire = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function (valeur, ...suite) {
        const cle = String(valeur?.key);
        if (refus === "sans-place" ? cle.startsWith("sandbox-planche-brouillon/") : cle === "sandbox-planches-index" && JSON.parse(valeur.value).planches.length > 1) throw new DOMException("Espace insuffisant", "QuotaExceededError");
        return ecrire.call(this, valeur, ...suite);
      };
    }, cas);
    const r = await rejoindreSansPlanche(cas);
    check(`rejoindre une session, navigateur sans place (${cas}) : Léa est prévenue, son dessin ne change pas`, r.ok, `${nbLea} faces · ${JSON.stringify(r.compte)} · ${r.dit.replace(/\s+/g, " ").slice(0, 200)}`);
    await recharger();
  }
  check("50 Planches chez Léa", (await garnir(50)) === 50);
  await recharger();
  const pleine = await rejoindreSansPlanche("cinquante");
  check("rejoindre une session avec 50 Planches : Léa est prévenue, son dessin ne change pas", pleine.ok && pleine.dit.includes("50 Planches"), `${nbLea} faces · ${JSON.stringify(pleine.compte)} · ${pleine.dit.replace(/\s+/g, " ").slice(0, 200)}`);
  await garnir(1);
  await recharger();
  // La Planche préparée pour la session ne se lit pas : la demande se termine et le dit, la fenêtre ne reste pas occupée.
  await lea.retenir(null);
  await lea.page.locator("[data-planche-session-rejoindre]").first().click();
  await lea.retenue();
  await lea.refuserLecture();
  const finie = await lea.page.locator(".planche-session-erreur").waitFor({ timeout: 15000 }).then(() => true, () => false);
  await lea.page.screenshot({ path: `${OUT}/rejoindre-illisible.png` });
  check("rejoindre une session dont la Planche ne se lit pas : Léa est prévenue, aucune session ne commence", finie && (await lea.page.locator("[data-planche-session-bandeau]").count()) === 0 && (await lea.page.locator("[data-planche-session-rejoindre]").first().isEnabled()), (await lea.page.locator("[data-planche-session]").innerText()).replace(/\s+/g, " ").slice(0, 200));
  await lea.ouvrirPlanche("brouillon");
  await lea.attendreFaces(nbLea);
  await lea.enregistree();
  check("rejoindre une session dont la Planche ne se lit pas : le dessin de Léa ne change pas", (await lea.planches()).brouillon.faces === nbLea, `${nbLea} faces`);
  await garnir(1);
  await recharger();
  await lea.retenir(null);
  await lea.page.locator("[data-planche-session-rejoindre]").first().click();
  await lea.retenue();
  // L'écran de Léa tient encore son propre dessin : l'hôte dessine, puis Léa dessine.
  await hote.rectangle(0.55, 0.3);
  await hote.enregistree();
  const nbSession = await hote.nbFaces();
  await lea.rectangle(0.2, 0.75);
  const avantRendre = await lea.nbFaces();
  await lea.rendre();
  await lea.page.locator("[data-planche-session-bandeau='connecte']").waitFor();
  await lea.attendreFaces(nbSession).catch(() => undefined);
  await lea.enregistree();
  const chezLea = await jusqua(lea.planches, (l) => l.brouillon.faces === avantRendre);
  check("rejoindre une session pendant que sa Planche s'ouvre : le dessin de Léa garde son dernier trait et ne reçoit rien de la session", avantRendre === nbLea + 1 && chezLea.brouillon.faces === avantRendre, `${nbLea} puis ${avantRendre} · ${JSON.stringify(chezLea)}`);
  check("rejoindre une session pendant que sa Planche s'ouvre : la session ne reçoit rien du dessin de Léa", (await lea.nbFaces()) === nbSession && (await hote.nbFaces()) === nbSession, `hôte ${await hote.nbFaces()}, Léa ${await lea.nbFaces()}, attendu ${nbSession}`);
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
console.log("recette planche-gestes-ouverture : tout est vert");
