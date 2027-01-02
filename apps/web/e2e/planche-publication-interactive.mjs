/**
 * Recette « Publication interactive » de la Planche (lot A17 ; plan `A17-PLAN.md` et maquette `A17-maquette.html`, visés
 * par le coordinateur le 20.12.2026) :
 * - deux comptes jetables : A (propriétaire) crée une organisation et y invite B (lien d'invitation lu dans le courriel
 *   ou rendu par l'API) ;
 * - A : sol de 6 × 4 m devenu local « Séjour », scène « Vue jardin » de « Mes scènes » ajoutée au parcours (A16a),
 *   plan de vol accepté ;
 * - panneau Publier (Maj+M, U) : « Qui peut ouvrir le lien », « Moi seul » coché par défaut ; résumé « dont 1 scène de
 *   « Mes scènes » » ; Publier : la publication porte « Moi seul » ;
 * - B, membre de l'organisation : « Présentation indisponible » ; A ouvre le lien aux organisations (Maj+M, 6) : B lit
 *   le lecteur, plan 2 au nom de la scène ; A restreint (bouton de la ligne) : B voit de nouveau « indisponible » ;
 * - en anglais sur téléphone (390 × 844) : choix traduits, actions de ligne avec leur libellé, panneau dans l'écran ;
 * - aucune erreur JavaScript ; les deux comptes jetables sont supprimés à la fin. Captures dans OUT.
 *
 * Hors de la recette de préproduction (E2E_HORS, motif écrit dans `deploy/preprod/fadi-preprod`) : l'invitation dans
 * l'organisation lit le courriel envoyé (lib-invitations) ; elle reste en CI.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-publication-interactive node apps/web/e2e/planche-publication-interactive.mjs
 */
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { sectionsOuvertes } from "./lib-sections.mjs";
import { jetonDuCourriel } from "./lib-invitations.mjs";
import { interceptionStable } from "./lib-interception-stable.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-publication-interactive";
mkdirSync(OUT, { recursive: true });
let echecs = 0;
const check = (nom, ok, detail = "") => {
  console.log(`${ok ? "✓" : "✗"} ${nom}${detail ? ` — ${detail}` : ""}`);
  if (!ok) echecs++;
};

const RUN = Date.now();
const A = { email: `publication-a-${RUN}@example.com`, motDePasse: "planche-publication-a-ci-123" };
const B = { email: `publication-b-${RUN}@example.com`, motDePasse: "planche-publication-b-ci-123" };
const browser = interceptionStable(await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined }));
const ctxA = await sectionsOuvertes(browser.newContext({ viewport: { width: 1280, height: 860 }, deviceScaleFactor: 1, locale: "fr-CH" }));
const ctxB = await browser.newContext({ viewport: { width: 1280, height: 860 }, deviceScaleFactor: 1, locale: "fr-CH" });
const page = await ctxA.newPage();
const pageB = await ctxB.newPage();
for (const p of [page, pageB]) p.setDefaultTimeout(30000);
const erreurs = [];
page.on("pageerror", (e) => erreurs.push(e.message));
pageB.on("pageerror", (e) => erreurs.push(e.message));

/** Appel JSON de l'API dans la session de la page. */
const appel = (p, methode, chemin, corps) =>
  p.evaluate(
    async ([m, c, b]) => {
      const r = await fetch(c, { method: m, credentials: "include", headers: { "content-type": "application/json" }, body: b === undefined ? undefined : JSON.stringify(b) });
      return { status: r.status, body: await r.json().catch(() => null) };
    },
    [methode, chemin, corps],
  );
const supprimer = async (p, compte) => (await appel(p, "DELETE", "/auth/me", { password: compte.motDePasse, confirm: "SUPPRIMER" }).catch(() => ({ status: 0 }))).status === 202;

try {
  // --- Deux comptes, une organisation commune ---------------------------------------------------------------------------
  await inscrireDansLaPage(page, A.email, A.motDePasse, BASE);
  await page.waitForURL(/\/(accueil|projets)$/);
  await inscrireDansLaPage(pageB, B.email, B.motDePasse, BASE);
  await pageB.waitForURL(/\/(accueil|projets)$/);
  const org = await appel(page, "POST", "/organizations", { name: `Atelier publication ${RUN}` });
  const orgId = org.body?.organization?.id;
  const invitation = await appel(page, "POST", `/organizations/${orgId}/invitations`, { email: B.email, role: "membre" });
  const lien = invitation.body?.mail?.link;
  const jeton = typeof lien === "string" ? decodeURIComponent(lien.split("#jeton=")[1]) : await jetonDuCourriel(B.email, "/compte/invitation");
  const accepte = await appel(pageB, "POST", "/auth/invitations/accept", { token: jeton });
  check("organisation de A ; B y entre par l'invitation", org.status === 201 && invitation.status === 202 && accepte.status === 200 && accepte.body?.organizationId === orgId, `${org.status} ${invitation.status} ${accepte.status}`);

  // --- Planche de A : local, scène, parcours conçu accepté -------------------------------------------------------------
  await page.goto(`${BASE}/sandbox`);
  await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
  await page.waitForFunction(() => !!window.fadiPlanche);
  const modele = () => page.evaluate(() => window.fadiPlanche.modele());
  const vue = page.locator("[data-planche-vue]");
  const canevas = page.locator("[data-planche-vue] canvas").first();
  const racine = page.locator("[data-sandbox-planche]");
  const troisTemps = async (lettre, commande) => {
    await vue.focus();
    await page.keyboard.press("Control+Shift+Space");
    await page.keyboard.press("Shift+M");
    await page.locator(`[data-planche-deux-temps-commande='${commande}']`).waitFor();
    await page.keyboard.press(lettre);
  };
  await vue.focus();
  await page.keyboard.press("r");
  const boite = await canevas.boundingBox();
  const cx = boite.x + boite.width * 0.35;
  const cy = boite.y + boite.height * 0.55;
  await page.mouse.move(cx, cy, { steps: 4 });
  await page.mouse.click(cx, cy);
  await page.mouse.move(cx + 60, cy + 30, { steps: 4 });
  await page.keyboard.type("6;4");
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().racine.faces).length === 1);
  await page.keyboard.press("Space");
  await page.keyboard.press("Control+a");
  await page.keyboard.press("Control+Shift+D");
  await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.locaux ?? {}).length === 1);
  const panneauLocaux = page.locator("[data-planche-locaux]");
  await panneauLocaux.waitFor();
  const local = Object.values((await modele()).annotations.locaux)[0];
  await panneauLocaux.locator("[data-planche-local-champ='nom']").fill("Séjour");
  await panneauLocaux.locator("[data-planche-local-champ='nom']").press("Enter");
  await page.waitForFunction((id) => window.fadiPlanche.modele().annotations.locaux[id].nom === "Séjour", local.id);
  if ((await racine.locator("[data-planche-panneau='scenes']").count()) === 0) await racine.locator("[data-planche-panneau-icone='scenes']").click();
  const panneauScenes = racine.locator("[data-planche-panneau='scenes']");
  await panneauScenes.waitFor();
  await panneauScenes.locator("[data-planche-scene-ajouter]").click();
  await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.scenes ?? {}).length === 1);
  const scene = Object.values((await modele()).annotations.scenes)[0];
  await page.locator(`[data-planche-scene-menu='scene:${scene.id}']`).click();
  await page.locator("[data-planche-scene-action='renommer']").click();
  await page.locator("[data-planche-scene-champ-nom]").fill("Vue jardin");
  await page.locator("[data-planche-scene-champ-nom]").press("Enter");
  await page.waitForFunction((id) => window.fadiPlanche.modele().annotations.scenes[id].nom === "Vue jardin", scene.id);
  await vue.focus();
  await page.keyboard.press("Escape");
  await troisTemps("f", "plan-de-vol");
  const panneauVol = page.locator("[data-planche-panneau='plan-de-vol']");
  await panneauVol.waitFor();
  await page.waitForFunction(() => document.querySelectorAll("[data-planche-vol-plan]").length === 3);
  await panneauVol.locator("[data-planche-vol-plan='1'] > button").click();
  await panneauVol.locator(".planche-plan-de-vol-barre [data-planche-commande='ajouter-scene-vol']").click();
  await page.locator(`[data-planche-vol-ajout-scene='${scene.id}']`).click();
  await page.waitForFunction(() => document.querySelectorAll("[data-planche-vol-plan]").length === 4);
  await panneauVol.locator("[data-planche-commande='accepter-plan-de-vol']").click();
  await page.waitForFunction(() => (window.fadiPlanche.modele().annotations?.planDeVol?.plans ?? []).map((p) => p.nature).join(",") === "arrivee,scene,local,ensemble");
  check("parcours conçu accepté : la scène au plan 2", true);

  // --- Panneau Publier : « Moi seul » par défaut ------------------------------------------------------------------------
  await troisTemps("u", "publier-presentation");
  const panneau = page.locator("[data-planche-panneau='publication']");
  await panneau.locator("[data-planche-publication='prete']").waitFor();
  const choixMoi = panneau.locator("[data-planche-publication-audience-choix='moi']");
  const choixOrg = panneau.locator("[data-planche-publication-audience-choix='organisations']");
  await page.waitForFunction(() => document.querySelector("[data-planche-publication-audience-choix='organisations']")?.hasAttribute("disabled") === false);
  check("« Qui peut ouvrir le lien » : « Moi seul » coché par défaut, « Membres de mes organisations » proposé", (await choixMoi.getAttribute("aria-checked")) === "true" && (await choixOrg.getAttribute("aria-checked")) === "false");
  const valeurPlan = ((await panneau.locator("[data-planche-publication-valeur='plan']").textContent()) ?? "").trim();
  check("résumé : « 4 plans, dont 1 scène de « Mes scènes » »", valeurPlan.startsWith("4 plans, dont 1 scène de « Mes scènes »"), valeurPlan);
  check("fichier hors ligne dit non révocable", ((await panneau.locator("[data-planche-publication-sortie='fichier']").textContent()) ?? "").includes("non révocable une fois remis"));
  await panneau.locator("[data-planche-commande='envoyer-publication']").click();
  const ligne = panneau.locator("[data-planche-publication-item][data-actif='oui']").first();
  await ligne.waitFor({ timeout: 120000 });
  const jetonPub = await ligne.getAttribute("data-planche-publication-item");
  check("publiée : la ligne porte « Moi seul »", ((await ligne.locator("[data-planche-publication-audience-ligne]").getAttribute("data-planche-publication-audience-ligne")) ?? "") === "moi" && (await ligne.locator("[data-planche-commande='ouvrir-presentation-organisations']").count()) === 1);
  await page.screenshot({ path: `${OUT}/1-publiee-moi.png` });
  // Montrée dans un projet : la ligne ne dit plus « Moi seul » ; cachée, elle le redit.
  const montrer = (adresse, montre) => page.evaluate(async ([jeton, u, m]) => {
    const appel = async (url, method, corps) => {
      const r = await fetch(url, { method, credentials: "include", headers: { "Content-Type": "application/json" }, ...(corps ? { body: JSON.stringify(corps) } : {}) });
      if (!r.ok) throw new Error(`${method} ${url} : ${r.status}`);
      return r.status === 204 ? null : r.json();
    };
    let lien = u;
    if (!lien) {
      const contenus = `/projects/${(await appel("/projects", "POST", { code: `PUB-${Date.now()}`, name: "Projet d'essai" })).id}/contenus`;
      await appel(contenus, "POST", { genre: "presentation", cible: jeton });
      lien = `${contenus}/${(await appel(contenus, "GET")).contenus[0].id}/montre`;
    }
    await appel(lien, "PUT", { montre: m });
    return lien;
  }, [jetonPub, adresse, montre]);
  const badge = panneau.locator(`[data-planche-publication-item='${jetonPub}'] [data-planche-publication-audience-ligne]`);
  const relire = async () => {
    await panneau.locator(".canevas-fermer").first().click();
    await panneau.waitFor({ state: "detached" });
    // Tant que la relecture est retenue, aucune ancienne audience ne doit réapparaître.
    const lecture = "**/sandbox/presentations";
    const { promise: feuVert, resolve: liberer } = Promise.withResolvers();
    await page.route(lecture, async (route) => {
      await feuVert;
      await route.fallback(); // Conserver aussi la réponse simulée de PLA-431.
    }, { times: 1 });
    try {
      await Promise.all([page.waitForRequest(lecture), troisTemps("u", "publier-presentation")]);
      await panneau.waitFor();
      check("réouverture : aucune audience périmée pendant la lecture", !(await badge.isVisible()));
    } finally {
      liberer();
    }
    await panneau.locator("[data-planche-publication='prete']").waitFor();
    await badge.waitFor();
    return ((await badge.textContent()) ?? "").trim();
  };
  const lienProjet = await montrer(null, true);
  const montree = await relire();
  check("montrée dans un projet : la ligne dit « Moi et les membres du projet, sans la position »", montree === "Moi et les membres du projet, sans la position", montree);
  await page.screenshot({ path: `${OUT}/1b-montree-projet.png` });
  await montrer(lienProjet, false);
  const cachee = await relire();
  check("cachée dans le projet : la ligne redit « Moi seul »", cachee === "Moi seul", cachee);

  // --- B, membre : indisponible tant que l'audience est « moi » --------------------------------------------------------
  const etatPageB = async () => {
    await pageB.goto(`${BASE}/presentation/${jetonPub}`);
    await pageB.waitForFunction(() => {
      const e = document.querySelector("[data-presentation-page]")?.getAttribute("data-presentation-page");
      return e && e !== "chargement";
    });
    return pageB.locator("[data-presentation-page]").first().getAttribute("data-presentation-page");
  };
  check("B, membre de l'organisation : « Présentation indisponible » (audience « moi »)", (await etatPageB()) === "indisponible");

  // --- A ouvre aux organisations (Maj+M, 6) : B lit le parcours conçu ---------------------------------------------------
  await troisTemps("6", "ouvrir-presentation-organisations");
  await page.waitForFunction((j) => document.querySelector(`[data-planche-publication-item='${j}'] [data-planche-publication-audience-ligne]`)?.getAttribute("data-planche-publication-audience-ligne") === "organisations", jetonPub);
  check("Maj+M, 6 : la ligne porte « Organisations », Restreindre la remplace", (await ligne.locator("[data-planche-commande='restreindre-presentation']").count()) === 1);
  check("B : le lecteur s'ouvre", (await etatPageB()) === "pret");
  const lecteurB = pageB.locator("[data-planche-lecteur]");
  await pageB.locator("[data-planche-lecteur='pret']").waitFor();
  await lecteurB.locator("[data-planche-lecteur-suivant]").click();
  await pageB.locator("[data-planche-lecteur-plan='2']").waitFor();
  check("B : plan 2 au nom de la scène conçue", ((await lecteurB.locator(".planche-lecteur-scene h2").textContent()) ?? "") === "Vue jardin", (await lecteurB.locator(".planche-lecteur-scene h2").textContent()) ?? "");
  await pageB.screenshot({ path: `${OUT}/2-lecteur-membre.png` });

  // --- Position : A garde sa copie, B lit la copie sans position (ni direction du soleil) --------------------------------
  const lue = async (p, j) => (await appel(p, "GET", `/presentation/api/${j}`)).body?.publication;
  const soleil = { x: 0.3, y: -0.5, z: 0.8 };
  // Retenir la liste réelle avant la seconde publication. La lecture suivante doit gagner.
  await panneau.locator(".canevas-fermer").first().click();
  await panneau.waitFor({ state: "detached" });
  const retenirListe = () => page.evaluate(() => {
    const lire = window.fetch;
    window.listeRetenue = false;
    const consommee = Promise.withResolvers();
    window.listeConsommee = consommee.promise;
    const retenue = Promise.withResolvers();
    window.libererListe = retenue.resolve;
    window.fetch = async (...args) => {
      const reponse = await lire(...args);
      if (new URL(reponse.url).pathname === "/sandbox/presentations") {
        window.fetch = lire;
        window.listeRetenue = true;
        await retenue.promise;
        const json = reponse.json.bind(reponse);
        reponse.json = async () => {
          const corps = await json();
          // Après la lecture JSON, laisser le client traiter la réponse et React rendre le résultat.
          requestAnimationFrame(() => requestAnimationFrame(() => consommee.resolve()));
          return corps;
        };
      }
      return reponse;
    };
  });
  const libererListe = () => page.evaluate(async () => {
    window.libererListe();
    await window.listeConsommee;
  });
  await retenirListe();
  await page.evaluate(() => {
    const copies = [];
    Object.defineProperty(navigator, "clipboard", {
      configurable: true, value: { copies, writeText: async (texte) => { copies.push(texte); } },
    });
  });
  await troisTemps("u", "publier-presentation");
  await page.waitForFunction(() => window.listeRetenue);
  await troisTemps("Shift+l", "copier-lien-presentation");
  check("Maj+L pendant la lecture : aucun lien issu de l’ancienne liste", await page.evaluate(() => navigator.clipboard.copies.length === 0));
  const avecSoleil = await appel(page, "POST", "/sandbox/presentations", { publication: { ...(await lue(page, jetonPub)), soleil, abords: { aucunSitue: true, sans: null, credits: [], accord: false } }, echeance: null, audience: "organisations" });
  const jetonSoleil = avecSoleil.body?.presentation?.jeton;
  const cibleChoisie = panneau.locator(`[data-planche-publication-item='${jetonPub}'][aria-current='true']`);
  const autre = panneau.locator(`[data-planche-publication-item='${jetonSoleil}']`);
  try {
    await relire();
    await autre.waitFor();
    check("après relecture : la publication choisie reste sélectionnée", await cibleChoisie.isVisible());
  } finally {
    await libererListe();
  }
  await troisTemps("Shift+l", "copier-lien-presentation");
  const copies = await page.evaluate(() => navigator.clipboard.copies);
  check("réponses inversées : liste récente et lien choisi conservés", await autre.isVisible() && await cibleChoisie.isVisible()
    && copies.length === 1 && copies[0].endsWith(`/presentation/${jetonPub}`));
  const [chezA, chezB] = [await lue(page, jetonSoleil), await lue(pageB, jetonSoleil)];
  check("le propriétaire relit la direction du soleil, un membre non ; la scène lui est servie", JSON.stringify(chezA?.soleil) === JSON.stringify(soleil) && chezB?.soleil === null && chezB?.scenes?.complete?.length > 0, `${avecSoleil.status}`);
  const illisible = await appel(page, "POST", "/sandbox/presentations", { publication: { ...chezA, scenes: { complete: "AAAA", allegee: "AAAA" } }, echeance: null, audience: "organisations" });
  check("copie sans position impossible : non ouverte aux organisations", illisible.status === 409 && illisible.body?.error === "non_montrable", `${illisible.status} ${illisible.body?.error}`);
  await appel(page, "POST", `/sandbox/presentations/${jetonSoleil}/revoquer`, {});
  await relire();

  // --- A restreint (bouton de la ligne) : B ne lit plus ------------------------------------------------------------------
  await retenirListe();
  await ligne.locator("[data-planche-commande='restreindre-presentation']").click();
  await page.waitForFunction(() => window.listeRetenue);
  try {
    await troisTemps("Shift+l", "copier-lien-presentation");
    const copier = ligne.locator("[data-planche-commande='copier-lien-presentation']");
    if (await copier.isVisible() && await copier.isEnabled()) await copier.click();
    check("après restriction : section ouverte sans ancienne ligne pendant la relecture",
      await panneau.locator("[data-section-pliable='publication-publiees'][open]").isVisible() && !(await badge.isVisible()));
    check("après restriction : ni Maj+L ni la ligne ne copient avant le retour du GET",
      await page.evaluate(() => navigator.clipboard.copies.length === 1));
  } finally {
    await libererListe();
  }
  await page.waitForFunction((j) => document.querySelector(`[data-planche-publication-item='${j}'] [data-planche-publication-audience-ligne]`)?.getAttribute("data-planche-publication-audience-ligne") === "moi", jetonPub);
  await ligne.locator("[data-planche-commande='copier-lien-presentation']").click();
  const apresRestriction = await page.evaluate(() => navigator.clipboard.copies);
  check("copie rétablie après relecture", apresRestriction.length === 2 && apresRestriction[1].endsWith(`/presentation/${jetonPub}`));
  await page.evaluate(() => { delete navigator.clipboard; });
  check("Restreindre : la ligne revient à « Moi seul », sans révocation", (await ligne.getAttribute("data-actif")) === "oui");
  check("B : de nouveau « Présentation indisponible »", (await etatPageB()) === "indisponible");
  // En échec, le panneau explique le refus de lecture sans revenir aux anciennes audiences.
  await panneau.locator(".canevas-fermer").first().click();
  await panneau.waitFor({ state: "detached" });
  await page.route("**/sandbox/presentations", (route) => route.fulfill({ status: 503, json: {} }), { times: 1 });
  await troisTemps("u", "publier-presentation");
  await panneau.locator("[data-planche-publication-note]").filter({ hasText: "Serveur injoignable. Réessayez plus tard." }).waitFor();
  check("lecture refusée : motif affiché sans ancienne audience", !(await badge.isVisible()));

  // --- Publication antérieure au choix : privée, dite à son auteur, rouverte en un geste au même lien (PLA-431) -----------
  const listeServie = "**/sandbox/presentations";
  await page.route(listeServie, async (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    const r = await route.fetch(), corps = await r.json();
    return route.fulfill({ response: r, json: { ...corps, presentations: corps.presentations.map((x) => (x.jeton === jetonPub ? { ...x, audienceReprise: true } : x)) } });
  });
  await relire();
  const reprise = ligne.locator("[data-planche-publication-reprise]");
  check("publication antérieure : la ligne dit qu'elle ne s'ouvre plus que pour l'auteur", ((await reprise.textContent()) ?? "").startsWith("Publiée avant ce réglage : le lien ne s'ouvre plus que pour vous."), (await reprise.textContent()) ?? "");
  await page.screenshot({ path: `${OUT}/1c-publication-anterieure.png` });
  await page.unroute(listeServie);
  await ligne.locator("[data-planche-commande='ouvrir-presentation-organisations']").click();
  await page.waitForFunction((j) => document.querySelector(`[data-planche-publication-item='${j}'] [data-planche-publication-audience-ligne]`)?.getAttribute("data-planche-publication-audience-ligne") === "organisations", jetonPub);
  check("rouverte en un geste : la phrase part, B lit au même lien", (await reprise.count()) === 0 && (await etatPageB()) === "pret");
  await ligne.locator("[data-planche-commande='restreindre-presentation']").click();
  await page.waitForFunction((j) => document.querySelector(`[data-planche-publication-item='${j}'] [data-planche-publication-audience-ligne]`)?.getAttribute("data-planche-publication-audience-ligne") === "moi", jetonPub);
  check("aucune erreur JavaScript (français, ordinateur)", erreurs.length === 0, erreurs.join(" | "));

  // --- Anglais, téléphone 390 × 844 ---------------------------------------------------------------------------------------
  const tel = await ctxA.newPage();
  tel.setDefaultTimeout(30000);
  tel.on("pageerror", (e) => erreurs.push(e.message));
  await tel.addInitScript(() => localStorage.setItem("fadi.langue", "en"));
  await tel.setViewportSize({ width: 390, height: 844 });
  await tel.goto(`${BASE}/sandbox`);
  await tel.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
  await tel.waitForFunction(() => !!window.fadiPlanche);
  await tel.locator("[data-planche-vue]").focus();
  await tel.keyboard.press("Control+Shift+Space");
  await tel.keyboard.press("Shift+M");
  await tel.locator("[data-planche-deux-temps-commande='publier-presentation']").waitFor();
  await tel.keyboard.press("u");
  const panneauEn = tel.locator("[data-planche-panneau='publication']");
  await panneauEn.locator("[data-planche-publication='prete']").waitFor();
  await panneauEn.locator(`[data-planche-publication-item='${jetonPub}']`).waitFor();
  const audienceEn = (await panneauEn.locator("[data-planche-publication-audience]").textContent()) ?? "";
  check("anglais : « Who can open the link », « Only me », « Members of my organisations »", audienceEn.includes("Who can open the link") && audienceEn.includes("Only me") && audienceEn.includes("Members of my organisations"), audienceEn);
  const boutonOuvrir = panneauEn.locator(`[data-planche-publication-item='${jetonPub}'] [data-planche-commande='ouvrir-presentation-organisations']`);
  check("téléphone : action de ligne sous le texte, avec son libellé", (await boutonOuvrir.locator(".planche-publication-libelle").isVisible()) && ((await boutonOuvrir.textContent()) ?? "").includes("Open to my organisations"), (await boutonOuvrir.textContent()) ?? "");
  const cadre = await panneauEn.boundingBox();
  check("téléphone : le panneau tient dans l'écran", !!cadre && cadre.x >= 0 && cadre.x + cadre.width <= 391, JSON.stringify(cadre));
  await tel.screenshot({ path: `${OUT}/3-telephone-en.png` });
  check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
} catch (e) {
  check("déroulé de la recette", false, e instanceof Error ? e.message : String(e));
} finally {
  check("comptes jetables supprimés", (await supprimer(pageB, B)) && (await supprimer(page, A)));
  await browser.close();
}
if (echecs > 0) {
  console.error(`${echecs} contrôle(s) en échec`);
  process.exit(1);
}
console.log("Recette de la publication interactive : tous les contrôles passent.");
