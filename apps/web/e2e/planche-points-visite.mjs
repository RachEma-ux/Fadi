/**
 * Points d'intérêt et visite guidée, de l'auteur au client sans compte (X-358, PLA-356, PLA-345, PLA-366).
 * Le témoin est enregistré dans la Planche du compte de recette, puis partagé par un vrai lien de consultation : la copie
 * lue par le client est celle que le serveur a rangée.
 *
 * Prouve : un point privé absent de la réponse sans compte ; un point caché par un mur non montré, même regardé en face ;
 * Échap ferme la fiche, puis la visite guidée, puis la visite ; écrire un point n'interrompt pas la visite.
 * BASE_URL=http://localhost:3001 node apps/web/e2e/planche-points-visite.mjs
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { tsImport } from "tsx/esm/api";
import { inscrireDansLaPage } from "./lib-inscription.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-points-visite";
const ORIGINE = new URL(BASE).origin;
mkdirSync(OUT, { recursive: true });

const { ajouterNiveau, ajouterRectangle, creerLocal, creerPointVisite, figerDossierConsultation, modeleVide, modifierSolFini, poserBaie, poserMurs, v3 } =
  await tsImport("@parcours/sandbox-planche-model", import.meta.url);
function valeur(resultat) {
  assert(resultat.ok, JSON.stringify(resultat));
  return resultat;
}

const PRIVE = { nom: "Devis en cours", texte: "Texte que le client ne doit jamais lire" };

/** Deux pièces reliées par une porte ; dans la première, une cloison devant un des points. */
function temoin() {
  const niveau = valeur(ajouterNiveau(modeleVide(), { nom: "RDC", altitude: 0, hauteur: 3 }));
  let modele = valeur(modifierSolFini(niveau.modele, niveau.id, 0)).modele;
  const local = (numero, nom, x) => {
    const sol = ajouterRectangle(modele, v3(x, 0, 0), v3(4, 0, 0), v3(0, 4, 0)).modele;
    const l = valeur(creerLocal(sol, Object.keys(sol.racine.faces).find((id) => !modele.racine.faces[id]), { numero, nom, hauteur: 3 }));
    modele = l.modele;
    return l.id;
  };
  const hall = local("A", "Hall", 0), atelier = local("B", "Atelier", 4.2);
  // Deux pièces à l'écart, sans texte : celles que l'auteur peut encore choisir pour une étape.
  local("C", "Réserve", 20);
  local("D", "Archives", 25);
  const poser = (a, b, epaisseur) => {
    const r = valeur(poserMurs(modele, [[a, b]], { epaisseur, hauteur: 3, reference: "axe" }));
    modele = r.modele;
    return r.ids[0];
  };
  const refend = poser(v3(4.1, 0, 0), v3(4.1, 4, 0), 0.2);
  modele = valeur(poserBaie(modele, refend, { genre: "porte", distance: 1, largeur: 1, hauteur: 2.1, allege: 0, vantaux: 1, main: "gauche", cote: "gauche" })).modele;
  const cloison = poser(v3(3, 2.4, 0), v3(3, 4, 0), 0.1);
  const point = (ancre, saisie) => {
    const r = valeur(creerPointVisite(modele, ancre, { texte: "", lien: "", ...saisie }));
    modele = r.modele;
  };
  // « gauche » : le côté du hall, pour un mur qui monte vers +Y.
  point({ genre: "mur", id: cloison, part: 0.4, hauteur: 1.5, cote: "gauche" }, { nom: "Cloison du hall", texte: "Enduit lisse", montrer: true });
  point({ genre: "mur", id: refend, part: 0.9, hauteur: 1.5, cote: "gauche" }, { nom: "Derrière la cloison", montrer: true });
  point({ genre: "mur", id: cloison, part: 0.6, hauteur: 1.2, cote: "droite" }, { nom: "Dos de la cloison", montrer: true });
  point({ genre: "mur", id: cloison, part: 0.4, hauteur: 0.8, cote: "gauche" }, { ...PRIVE, montrer: false });
  point({ genre: "local", id: hall }, { nom: "Bienvenue dans le hall", texte: "Départ de la visite", montrer: true });
  point({ genre: "local", id: atelier }, { nom: "Atelier du rez", texte: "Lumière du nord", montrer: true });
  return { modele, hall, atelier };
}
const dessin = temoin();
const echeance = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Zurich" }).format(new Date(Date.now() + 30 * 86_400_000));

const PROFILS = [
  { nom: "bureau-fr", langue: "fr", width: 1280, height: 900, tactile: false },
  { nom: "telephone-en", langue: "en", width: 390, height: 844, tactile: true },
];

/** Points de la vue : le visiteur est tourné vers chacun par sa fiche, puis elle est fermée ; seul un mur peut alors le cacher. */
async function controlerLesPoints(page, attendu) {
  const point = (nom) => page.locator(".visite-point", { hasText: nom }).or(page.locator('.visite-point[aria-label="' + nom + '"]')).first();
  const fiche = page.locator('[data-visite-fiche="point"]');
  for (const [nom, cache] of attendu) {
    await point(nom).focus();
    await page.keyboard.press("Enter");
    await fiche.getByRole("heading", { name: nom, exact: true }).waitFor();
    await page.keyboard.press("Escape");
    await fiche.waitFor({ state: "detached" });
    await page.waitForFunction(() => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(() => ok(true)))));
    assert.equal(await point(nom).getAttribute("data-hors-vue"), cache ? "" : null, nom + (cache ? " : caché par la cloison" : " : montré"));
  }
}

/** Échap, une marche à la fois : fiche, visite guidée, visite. `sortie` : ce qui se voit une fois la visite quittée. */
async function controlerEchap(page, enVisite, nom, sortie) {
  const fiche = page.locator('[data-visite-fiche="point"]'), etape = page.locator('[data-visite-fiche="etape"]');
  await page.locator('.visite-point[aria-label="' + nom + '"]').focus();
  await page.keyboard.press("Enter");
  await fiche.waitFor();
  await page.keyboard.press("Escape");
  await fiche.waitFor({ state: "detached" });
  assert.equal(await enVisite.count(), 1, "Échap sur la fiche ne quitte pas la visite");
  await page.keyboard.press("g");
  await etape.getByRole("heading", { name: "Bienvenue dans le hall", exact: true }).waitFor();
  await page.keyboard.press("Escape");
  await etape.waitFor({ state: "detached" });
  assert.equal(await enVisite.count(), 1, "Échap sur la visite guidée ne quitte pas la visite");
  await page.keyboard.press("Escape");
  await enVisite.waitFor({ state: "detached" });
  await sortie.waitFor();
}

/** Visite guidée jusqu'à la seconde étape, où le bouton de pause devient « terminer ». */
async function suivreLesEtapes(page, bouton, arrivee) {
  const etape = page.locator('[data-visite-fiche="etape"]');
  await bouton.click();
  await etape.getByRole("heading", { name: "Bienvenue dans le hall", exact: true }).waitFor();
  await etape.locator("footer .est-principal").click();
  await etape.getByRole("heading", { name: "Atelier du rez", exact: true }).waitFor();
  await arrivee();
  await etape.locator('[data-visite-etape-bouton="terminer"]').click();
  await etape.waitFor({ state: "detached" });
}

async function auteur(context, page, profil) {
  const id = randomUUID();
  const r = await context.request.put(BASE + "/sandbox/planches/" + id, {
    headers: { origin: ORIGINE }, data: { nom: "Témoin des points", modele: dessin.modele, versionBase: 0, operations: [] },
  });
  assert(r.ok(), "Enregistrement de la Planche témoin : " + r.status() + " " + await r.text());
  await page.goto(BASE + "/sandbox");
  const vue = page.locator("[data-planche-vue]"), menu = page.locator("[data-planche-menu-ouvrir]");
  await vue.locator("canvas").waitFor();
  await page.waitForFunction(() => !!window.fadiPlanche);
  await menu.click();
  await page.locator('[data-planche-menu-item="ouvrir"]').click();
  await page.locator('[data-planche-ouvrir-compte="' + id + '"]').click();
  await page.waitForFunction((l) => !!window.fadiPlanche?.modele().annotations?.locaux?.[l], dessin.hall);
  await menu.click();
  await page.locator('[data-planche-menu-item="extensions"]').click();
  await page.locator('[data-planche-extensions-etat="compte"]').waitFor();
  await page.locator('[data-planche-extension-interrupteur="visite-virtuelle"]').click();
  await page.locator('[data-planche-extension-interrupteur="visite-virtuelle"][aria-checked="true"]').waitFor();
  await page.locator("[data-planche-extensions-fermer]").click();
  if (profil.tactile) {
    await page.locator("[data-planche-loupe-bouton]").tap();
    const famille = page.locator('[data-outils-famille="matieres-rendu"]');
    if (await famille.getAttribute("aria-expanded") === "false") await famille.tap();
    await page.locator('[data-outils-commande="visite-virtuelle"]').tap();
  } else {
    await vue.focus();
    await page.keyboard.press("Control+Shift+Space");
    await page.keyboard.press("Shift+KeyM");
    await page.locator('[data-planche-deux-temps-commande="visite-virtuelle"]').waitFor();
    await page.keyboard.press("Shift+KeyZ");
  }
  const visite = page.locator("[data-planche-visite]");
  await visite.locator("[data-planche-visite-depart]").selectOption(dessin.hall);
  await visite.locator("[data-planche-visite-demarrer]").click();
  await page.locator('[data-planche-visite="libre"]').waitFor();
  await visite.locator('[data-planche-visite-local="' + dessin.hall + '"]').waitFor();

  await controlerLesPoints(page, [["Cloison du hall", false], ["Derrière la cloison", true], ["Dos de la cloison", true]]);

  // Écrire un point pendant la visite : l'objet est pris au centre de la vue, et le visiteur n'a pas bougé.
  await page.locator('.visite-point[aria-label="Cloison du hall"]').focus();
  await page.keyboard.press("Enter");
  await page.locator('[data-visite-fiche="point"]').waitFor();
  await page.keyboard.press("Escape");
  const etat = () => page.evaluate(() => ({ camera: window.fadiPlanche.camera(), pas: window.fadiPlanche.pas(), points: Object.keys(window.fadiPlanche.modele().annotations.pointsVisite).length }));
  const avant = await etat();
  await page.locator("[data-planche-visite-points]").click();
  const panneau = page.locator("[data-visite-auteur]");
  await page.screenshot({ path: OUT + "/" + profil.nom + "-auteur.png" });
  await panneau.locator("footer button").click();
  await page.locator('[data-visite-auteur="visee"]').waitFor();
  const surface = await visite.locator(".planche-visite-rotation").boundingBox();
  if (profil.tactile) await page.touchscreen.tap(surface.x + surface.width / 2, surface.y + surface.height / 2);
  else {
    await visite.focus();
    await page.keyboard.press("Enter");
  }
  await page.locator('[data-visite-auteur="fiche"]').waitFor();
  await panneau.locator('[data-visite-auteur-champ="nom"]').fill("Point écrit en visite");
  assert.equal(await panneau.locator('[data-visite-auteur-champ="montrer"]').isChecked(), false, "Un point naît privé");
  await panneau.locator("[data-visite-auteur-enregistrer]").click();
  await page.locator('[data-visite-auteur="liste"]').waitFor();
  const apres = await etat();
  // Étape en cours d'écriture : changer de pièce garde le texte et la case ; le nom suit la pièce tant qu'il n'est pas changé.
  const champ = (c) => panneau.locator('[data-visite-auteur-champ="' + c + '"]');
  await panneau.locator('[data-visite-auteur-onglet="etapes"]').click();
  await panneau.locator("[data-visite-auteur-ajouter]").click();
  await champ("texte").fill("Texte déjà écrit");
  await champ("montrer").check();
  await champ("piece").selectOption({ label: "D Archives" });
  assert.equal(await champ("nom").inputValue(), "Archives");
  await champ("nom").fill("Mon étape");
  await champ("piece").selectOption({ label: "C Réserve" });
  assert.deepEqual([await champ("nom").inputValue(), await champ("texte").inputValue(), await champ("montrer").isChecked()], ["Mon étape", "Texte déjà écrit", true]);
  await page.keyboard.press("Escape");
  await page.locator('[data-visite-auteur="liste"]').waitFor();
  assert.deepEqual(apres.camera, avant.camera, "Écrire un point ne déplace pas le visiteur");
  assert.equal(apres.points, avant.points + 1);
  assert.equal(apres.pas, avant.pas + 1, "Un seul pas d'historique");
  assert.equal(await page.locator('[data-planche-visite="libre"]').count(), 1, "La visite continue");
  assert.equal(await visite.locator("[data-planche-visite-motif]").count(), 0, "Aucun message d'interruption");
  await page.keyboard.press("Escape");
  await panneau.waitFor({ state: "detached" });

  await suivreLesEtapes(page, page.locator("[data-planche-visite-etapes]"), () => visite.locator('[data-planche-visite-local="' + dessin.atelier + '"]').waitFor());
  // Retour au hall, où sont les points, par la première étape.
  await page.keyboard.press("g");
  await visite.locator('[data-planche-visite-local="' + dessin.hall + '"]').waitFor();
  await page.locator('[data-planche-visite="libre"]').waitFor();
  await page.keyboard.press("Escape");
  await controlerEchap(page, visite, "Cloison du hall", vue);
  return page.evaluate(() => window.fadiPlanche.modele());
}

async function client(browser, context, modele, options, profil) {
  const envoi = await context.request.post(BASE + "/sandbox/consultations", {
    headers: { origin: ORIGINE },
    data: { nom: "Témoin des points", modele: figerDossierConsultation(modele, { revision: "r", rubriques: ["visite"] }), mesure: false, echeance },
  });
  assert.equal(envoi.status(), 201, await envoi.text());
  const { lien } = await envoi.json();
  // Contexte neuf : aucun compte, aucun témoin de connexion.
  const anonyme = await browser.newContext(options);
  try {
    const page = await anonyme.newPage();
    page.setDefaultTimeout(30000);
    const erreurs = [], ecritures = [];
    page.on("pageerror", (e) => erreurs.push(e.message));
    page.on("request", (r) => { if (r.method() !== "GET") ecritures.push(r.url()); });
    await page.addInitScript((l) => localStorage.setItem("fadi.langue", l), profil.langue);
    await Promise.all([
      page.waitForResponse((r) => new URL(r.url()).pathname === "/consultation/api/" + lien.jeton),
      page.goto(BASE + "/consultation/" + lien.jeton),
    ]);
    // Le service worker sert /consultation/api : le corps vu par la page n'est pas toujours lisible
    // par Playwright. La même route est relue sans compte, depuis le même contexte anonyme.
    const relue = await anonyme.request.get(BASE + "/consultation/api/" + lien.jeton);
    assert.equal(relue.status(), 200);
    const lu = await relue.text();
    assert.deepEqual(JSON.parse(lu).modele.annotations.pointsClient.map((p) => p.nom), ["Cloison du hall", "Derrière la cloison", "Dos de la cloison", "Bienvenue dans le hall", "Atelier du rez"]);
    for (const secret of [PRIVE.nom, PRIVE.texte, "Point écrit en visite", "pointsVisite"]) assert(!lu.includes(secret), "Absent de la réponse sans compte : " + secret);
    await page.locator("[data-consultation-visiter]").click();
    const bulle = page.locator("[data-consultation-visite-bulle]");
    await bulle.locator("button").click();
    await bulle.waitFor({ state: "detached" });
    const visite = page.locator("[data-consultation-visite]"), lieu = (nom) => page.locator("[data-consultation-visite-lieu]", { hasText: nom });
    const etapes = page.locator("[data-consultation-visite-etapes]");
    await lieu("Hall").waitFor();
    // Le texte de l'étape du hall s'y lit aussi comme un point.
    assert.deepEqual(await page.locator(".visite-point").evaluateAll((l) => l.map((b) => b.getAttribute("aria-label"))),
      ["Cloison du hall", "Derrière la cloison", "Dos de la cloison", "Bienvenue dans le hall"], "Seuls les points montrés, sans trace des autres");
    await controlerLesPoints(page, [["Cloison du hall", false], ["Derrière la cloison", true], ["Dos de la cloison", true]]);
    await page.screenshot({ path: OUT + "/" + profil.nom + "-client.png" });
    // Pendant une étape, le nom de la pièce laisse sa place au texte : l'arrivée se lit à la position de l'œil.
    await suivreLesEtapes(page, etapes, () => page.waitForFunction(() => window.fadiConsultation.oeil().x > 4.2));
    await lieu("Atelier").waitFor();
    await etapes.click();
    await page.waitForFunction(() => window.fadiConsultation.oeil().x < 4);
    await page.locator('[data-visite-etape-bouton="terminer"]').click();
    await lieu("Hall").waitFor();
    await controlerEchap(page, visite, "Cloison du hall", page.locator("[data-consultation-visiter]"));
    assert.deepEqual(ecritures, [], "La visite du client n'écrit rien");
    assert.deepEqual(erreurs, []);
  } finally {
    await anonyme.close();
    const fin = await context.request.post(BASE + "/sandbox/consultations/" + lien.jeton + "/revoquer", { headers: { origin: ORIGINE } });
    assert(fin.ok(), "Lien de recette révoqué");
  }
}

async function recette(browser, profil) {
  const options = {
    viewport: { width: profil.width, height: profil.height }, deviceScaleFactor: 1, hasTouch: profil.tactile, isMobile: profil.tactile,
    locale: profil.langue === "en" ? "en-GB" : "fr-CH", reducedMotion: profil.tactile ? "reduce" : "no-preference",
  };
  const context = await browser.newContext(options);
  try {
    const page = await context.newPage();
    page.setDefaultTimeout(30000);
    const erreurs = [];
    page.on("pageerror", (e) => erreurs.push(e.message));
    await page.goto(BASE + "/inscription");
    if (profil.langue === "en") {
      await page.locator("[data-choix-langue]:visible").first().selectOption("en");
      await page.waitForFunction(() => document.documentElement.lang === "en");
    }
    await inscrireDansLaPage(page, "points-visite-" + randomUUID() + "@example.com", "planche-points-ci-123", BASE, { dejaSurLaPage: true });
    await page.waitForURL(/\/(accueil|projets)$/);
    const modele = await auteur(context, page, profil);
    assert.deepEqual(erreurs, []);
    console.log("✓ " + profil.nom + " : auteur, point caché, écriture sans interruption, étapes, Échap");
    await client(browser, context, modele, options, profil);
    console.log("✓ " + profil.nom + " : client sans compte, point privé absent, point caché, étapes, Échap");
  } finally {
    await context.close();
  }
}

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
try {
  for (const profil of PROFILS) await recette(browser, profil);
} finally {
  await browser.close();
}
