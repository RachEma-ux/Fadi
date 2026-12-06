/**
 * Recette « Coloris » de la Planche (famille F12, lot 7b, maquette f12-lot7d validée le 6.12.2026) :
 * - une matière texturée (ici paramétrique) ; « Décliner un coloris » n'est offert qu'aux matières texturées ;
 * - au neutre (0 °, 100 %, 100 %) rien n'est proposé : « Créer » attend ; réglages par champs et par curseur ;
 * - aperçu en direct : vignette « après » filtrée, faces sélectionnées dans la vue, rien n'est écrit ;
 * - « Appliquer à la sélection » : nouvelle matière, même empreinte, aucune image en plus, face peinte, un pas ; Annuler ;
 * - vue : le lot de faces est dessiné avec le coloris (nuanceur) ; vignette de la liste filtrée ;
 * - coloris d'un coloris : les réglages repartent de la matière choisie ; « Créer le coloris » sans peindre ;
 * - nom déjà porté refusé ; trois lots de la même image comptés ;
 * - commande Maj+M puis Maj+O sur la matière choisie (sans texture : le panneau le dit) ; l'aperçu suit la sélection ;
 * - relecture par le serveur, téléphone, aucune erreur JavaScript.
 *
 * Lancement : API servant le web construit, puis
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-coloris node apps/web/e2e/planche-coloris.mjs
 */
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-coloris";
mkdirSync(OUT, { recursive: true });
let echecs = 0;
const check = (nom, ok, detail = "") => {
  console.log(`${ok ? "✓" : "✗"} ${nom}${detail ? ` — ${detail}` : ""}`);
  if (!ok) echecs++;
};

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, locale: "fr-CH", acceptDownloads: true });
const page = await context.newPage();
page.on("filechooser", () => {}); // règle 11 c : aucun sélecteur natif ne reste ouvert
page.setDefaultTimeout(30000);
const erreurs = [];
page.on("pageerror", (e) => erreurs.push(e.message));
try {
  await inscrireDansLaPage(page, `coloris-${Date.now()}@example.com`, "planche-coloris-ci-123", BASE);
  await page.waitForURL(/\/(accueil|projets)$/);
  await page.goto(`${BASE}/sandbox`);
  await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
  await page.waitForFunction(() => !!window.fadiPlanche);
  await page.waitForTimeout(800);

  const P = (f, a) => page.evaluate(f, a);
  const modele = () => P(() => window.fadiPlanche.modele());
  const pas = () => P(() => window.fadiPlanche.pas());
  const vue = page.locator("[data-planche-vue]");
  const boite = async () => page.locator("[data-planche-vue] canvas").boundingBox();
  const ecran = async (q) => { const b = await boite(); const e = await page.evaluate((x) => window.fadiPlanche.versEcran(x), q); return { x: b.x + e.x, y: b.y + e.y }; };
  const cliquer = async (q) => { const e = await ecran(q); await page.mouse.move(e.x, e.y, { steps: 4 }); await page.mouse.click(e.x, e.y); await page.waitForTimeout(100); };
  const saisir = async (t) => { await page.keyboard.type(t); await page.keyboard.press("Enter"); await page.waitForTimeout(150); };
  const rect = async (coin, dims) => { await vue.focus(); await page.keyboard.press("r"); await cliquer(coin); await saisir(dims); };
  const choisir = async (ids) => { await P((x) => window.fadiPlanche.choisir(x), ids); await page.waitForTimeout(100); };
  const porte = async (touche) => {
    await vue.focus();
    await page.keyboard.press("Control+Shift+Space");
    await page.keyboard.press("Shift+M");
    await page.locator("[data-planche-deux-temps-commande='materiaux']").waitFor();
    await page.keyboard.press(touche);
    await page.waitForTimeout(200);
  };

  // --- Dessin d'essai : deux rectangles, une brique paramétrique sur le premier ----------------------------------------
  await rect({ x: 0, y: 0, z: 0 }, "2;1");
  await rect({ x: 3, y: 0, z: 0 }, "2;1");
  await rect({ x: 6, y: 0, z: 0 }, "2;1");
  await vue.focus();
  await page.keyboard.press("Space");
  const faces = Object.keys((await modele()).racine.faces).sort((a, b) => a.localeCompare(b, "fr", { numeric: true }));
  check("dessin d'essai : trois faces", faces.length === 3);
  await choisir([faces[0]]);
  await porte("Shift+W");
  const pan = page.locator("[data-planche-panneau='materiaux']");
  const onglet = pan.locator("[data-planche-parametrique]");
  await onglet.waitFor();
  const champ = (c) => onglet.locator(`[data-planche-parametrique-champ='${c}']`);
  for (const [c, x] of Object.entries({ longueur: "220", hauteur: "65", joint: "10" })) await champ(c).fill(x);
  await onglet.locator("[data-planche-parametrique-couleur-code='0']").fill("#a5532f");
  await onglet.locator("[data-planche-parametrique-joint-code='1']").fill("#d9d2c4");
  await onglet.locator("[data-planche-parametrique-nom]").fill("Brique rouge 220×65");
  await page.waitForSelector("[data-planche-parametrique-vignette='460x300']", { timeout: 10000 });
  await onglet.locator("[data-planche-parametrique-appliquer]").click();
  await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations?.materiaux ?? {}).length === 1);
  const m0 = await modele();
  const brique = Object.values(m0.annotations.materiaux)[0];
  const E = brique.texture.empreinte;
  // Une matière sans texture : pas de coloris possible.
  await onglet.locator("[data-planche-parametrique-fermer]").click();
  await pan.locator("[data-planche-matieres-onglet-actif='modele']").waitFor();
  await pan.locator("[data-planche-materiau-nom]").fill("Enduit");
  await pan.locator("[data-planche-materiau-creer]").click();
  await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations?.materiaux ?? {}).some((x) => x.nom === "Enduit"));
  const enduit = Object.values((await modele()).annotations.materiaux).find((x) => x.nom === "Enduit");
  await pan.locator(`[data-planche-materiau-menu='${enduit.id}']`).click();
  check("menu d'une matière sans texture : pas de coloris", (await pan.locator("[data-planche-materiau-action='coloris']").count()) === 0 && (await pan.locator("[data-planche-materiau-action='modifier']").count()) === 1);
  await pan.locator(`[data-planche-materiau-menu='${enduit.id}']`).click();

  // --- 1. Le menu d'une matière texturée offre « Décliner un coloris » -------------------------------------------------
  await pan.locator(`[data-planche-materiau-menu='${brique.id}']`).click();
  check("menu d'une matière texturée : « Décliner un coloris »", (await pan.locator("[data-planche-materiau-action='coloris']").count()) === 1);
  await pan.locator("[data-planche-materiau-action='coloris']").click();
  const sec = pan.locator(`[data-planche-coloris='${brique.id}']`);
  await sec.waitFor();
  await choisir([faces[1]]);
  const filtre = () => sec.locator("[data-planche-coloris-apres]").getAttribute("data-planche-coloris-apres");
  check(
    "au neutre rien n'est proposé : 0 °, 100 %, 100 %, nom vide, « Créer » attend",
    (await sec.locator("[data-planche-coloris-champ='teinte']").inputValue()) === "0" && (await sec.locator("[data-planche-coloris-champ='saturation']").inputValue()) === "100" && (await sec.locator("[data-planche-coloris-nom]").inputValue()) === "" && (await sec.locator("[data-planche-coloris-creer]").isDisabled()) && /neutre/.test((await sec.locator("[data-planche-coloris-attente]").textContent()) ?? ""),
  );

  // --- 2. Réglages par champ et par curseur, aperçu en direct ----------------------------------------------------------
  await sec.locator("[data-planche-coloris-champ='teinte']").fill("-18");
  await sec.locator("[data-planche-coloris-curseur='saturation']").fill("70");
  await sec.locator("[data-planche-coloris-champ='luminosite']").fill("112");
  await page.waitForTimeout(300);
  const F = "hue-rotate(-18deg) saturate(70%) brightness(112%)";
  check("champ et curseur : la vignette « après » prend le filtre des trois réglages", (await filtre()) === F && (await sec.locator("[data-planche-coloris-champ='saturation']").inputValue()) === "70", await filtre());
  check("le nom est demandé", /nom/.test((await sec.locator("[data-planche-coloris-attente]").textContent()) ?? ""));
  await page.waitForFunction((f) => { const a = window.fadiPlanche.modeleAffiche(); const id = a?.racine.faces[f]?.materiauRecto; return !!id && !!a.annotations.materiaux[id]?.coloris; }, faces[1], { timeout: 10000 });
  check("aperçu : la face sélectionnée porte le coloris dans la vue, rien n'est écrit", Object.keys((await modele()).annotations.materiaux).length === 2 && !Object.values((await modele()).annotations.materiaux).some((x) => x.coloris));
  await page.waitForFunction((x) => (window.fadiPlanche.colorisAffiches() ?? []).includes(x), `${E}|${F}`, { timeout: 10000 }).then(() => check("vue : le lot de faces est dessiné avec le coloris (même image)", true), () => check("vue : le lot de faces est dessiné avec le coloris (même image)", false));
  await sec.locator("[data-planche-coloris-nom]").fill("Brique rosée");
  await page.waitForTimeout(300);
  await sec.screenshot({ path: `${OUT}/f12-7d-coloris.png` });
  await page.screenshot({ path: `${OUT}/f12-7d-vue.png` });

  // --- 3. Appliquer à la sélection : un pas, même empreinte, aucune image en plus -------------------------------------
  const p0 = await pas();
  await sec.locator("[data-planche-coloris-appliquer]").click();
  await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations?.materiaux ?? {}).some((x) => x.coloris));
  const m1 = await modele();
  const rose = Object.values(m1.annotations.materiaux).find((x) => x.coloris);
  check(
    "Appliquer à la sélection : nouvelle matière, même empreinte, aucune image en plus, face peinte, un pas",
    rose.nom === "Brique rosée" && rose.texture.empreinte === E && Object.keys(m1.annotations.textures).length === 1 && rose.coloris.teinte === -18 && rose.coloris.saturation === 70 && rose.coloris.luminosite === 112 && rose.coloris.couleurOrigine === "#a5532f" && m1.racine.faces[faces[1]].materiauRecto === rose.id && m1.racine.faces[faces[0]].materiauRecto === brique.id && (await pas()) === p0 + 1 && (await sec.count()) === 0,
    JSON.stringify(rose.coloris),
  );
  check("la matière d'origine ne change pas", JSON.stringify(m1.annotations.materiaux[brique.id]) === JSON.stringify(brique));
  check("liste : la vignette du coloris filtre l'image partagée", ((await pan.locator(`[data-planche-materiau='${rose.id}'] .planche-pastille`).getAttribute("style")) ?? "").includes("hue-rotate(-18deg)"));
  await vue.focus();
  await page.keyboard.press("Control+z");
  await page.waitForTimeout(300);
  check("Annuler : le coloris est retiré en un pas", !Object.values((await modele()).annotations.materiaux).some((x) => x.coloris) && !(await modele()).racine.faces[faces[1]].materiauRecto);

  // --- 4. Créer le coloris sans peindre, puis un coloris de ce coloris ---------------------------------------------------
  await choisir([]);
  await pan.locator(`[data-planche-materiau-menu='${brique.id}']`).click();
  await pan.locator("[data-planche-materiau-action='coloris']").click();
  await sec.waitFor();
  check("sans face sélectionnée, « Appliquer à la sélection » attend", await sec.locator("[data-planche-coloris-appliquer]").isDisabled());
  await sec.locator("[data-planche-coloris-champ='teinte']").fill("40");
  await sec.locator("[data-planche-coloris-nom]").fill("Brique ocre");
  await sec.locator("[data-planche-coloris-creer]").click();
  await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations?.materiaux ?? {}).some((x) => x.nom === "Brique ocre"));
  const m2 = await modele();
  const ocre = Object.values(m2.annotations.materiaux).find((x) => x.nom === "Brique ocre");
  check("Créer le coloris : la matière entre sans peindre de face", ocre.texture.empreinte === E && !Object.values(m2.racine.faces).some((f) => f.materiauRecto === ocre.id));
  await pan.locator(`[data-planche-materiau-menu='${ocre.id}']`).click();
  await pan.locator("[data-planche-materiau-action='coloris']").click();
  const sec2 = pan.locator(`[data-planche-coloris='${ocre.id}']`);
  await sec2.waitFor();
  check("coloris d'un coloris : les réglages repartent de la matière choisie", (await sec2.locator("[data-planche-coloris-champ='teinte']").inputValue()) === "40" && (await sec2.locator("[data-planche-coloris-creer]").isDisabled()));
  await pan.screenshot({ path: `${OUT}/f12-7d-panneau.png` });
  await sec2.locator("[data-planche-coloris-fermer]").click();

  // --- 4 bis. Commande « Décliner un coloris » (Maj+M puis Maj+O, revue Codex #736) et aperçu qui suit la sélection ----
  await pan.locator(`[data-planche-materiau='${enduit.id}']`).click();
  await porte("Shift+O");
  check("commande sur une matière sans texture : le panneau le dit", (await pan.isVisible()) && (await pan.locator(`[data-planche-coloris]`).count()) === 0 && /pas de texture/.test((await page.locator("body").textContent()) ?? ""));
  await pan.locator(`[data-planche-materiau='${ocre.id}']`).click();
  await porte("Shift+O");
  await sec2.waitFor({ timeout: 5000 }).then(() => check("Maj+M puis Maj+O : « Décliner un coloris » de la matière choisie", true), () => check("Maj+M puis Maj+O : « Décliner un coloris » de la matière choisie", false));
  await sec2.locator("[data-planche-coloris-champ='teinte']").fill("60");
  await sec2.locator("[data-planche-coloris-nom]").fill("Brique jaune");
  const coloreeAffichee = (f) => page.waitForFunction((x) => { const a = window.fadiPlanche.modeleAffiche(); const id = a?.racine.faces[x]?.materiauRecto; return !!id && a.annotations.materiaux[id]?.coloris?.teinte === 60; }, f, { timeout: 10000 }).then(() => true, () => false);
  await choisir([faces[0]]);
  const surA = await coloreeAffichee(faces[0]);
  await choisir([faces[1]]);
  const surB = await coloreeAffichee(faces[1]);
  const aRendue = await P((x) => { const a = window.fadiPlanche.modeleAffiche(); return a.racine.faces[x]?.materiauRecto; }, faces[0]);
  check("aperçu : il suit la sélection (face A, puis face B seule)", surA && surB && aRendue === brique.id, `${surA} ${surB} ${aRendue}`);
  check("aperçu : rien n'est écrit", !Object.values((await modele()).annotations.materiaux).some((x) => x.nom === "Brique jaune"));
  // Revue de Dot (#736) : un nom déjà porté (espaces de bord compris) est refusé avant tout pas.
  const pasNom = await pas();
  await sec2.locator("[data-planche-coloris-nom]").fill(" Brique ocre ");
  await page.waitForTimeout(200);
  check("nom déjà porté : « Créer » attend et le dit, aucun pas", (await sec2.locator("[data-planche-coloris-creer]").isDisabled()) && /porte déjà ce nom/.test((await sec2.locator("[data-planche-coloris-attente]").textContent()) ?? "") && (await pas()) === pasNom);
  // Trois lots de la même image (brique, jaune, verte) : la vue les compte tous.
  await sec2.locator("[data-planche-coloris-nom]").fill("Brique jaune");
  await choisir([faces[2]]);
  await sec2.locator("[data-planche-coloris-appliquer]").click();
  await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations?.materiaux ?? {}).some((x) => x.nom === "Brique jaune"));
  await pan.locator(`[data-planche-materiau-menu='${ocre.id}']`).click();
  await pan.locator("[data-planche-materiau-action='coloris']").click();
  await sec2.waitFor();
  await sec2.locator("[data-planche-coloris-champ='teinte']").fill("100");
  await sec2.locator("[data-planche-coloris-nom]").fill("Brique verte");
  await choisir([faces[1]]);
  await sec2.locator("[data-planche-coloris-appliquer]").click();
  await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations?.materiaux ?? {}).some((x) => x.nom === "Brique verte"));
  await page.waitForFunction((e) => (window.fadiPlanche.facesTexturees() ?? {})[e] === 3, E, { timeout: 10000 }).then(() => check("trois lots de la même image : trois faces texturées comptées", true), async () => check("trois lots de la même image : trois faces texturées comptées", false, JSON.stringify(await P(() => window.fadiPlanche.facesTexturees()))));
  await choisir([]);

  // Le serveur relit le dessin (coloris) et l'accepte.
  await page.waitForTimeout(2500);
  check("le serveur accepte le dessin : aucun refus de relecture", (await page.locator("[data-planche-serveur-refus]").count()) === 0, await page.locator("[data-planche-serveur-refus]").textContent().catch(() => ""));

  // --- 5. Téléphone ---------------------------------------------------------------------------------------------------
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(400);
  await pan.locator(`[data-planche-materiau-menu='${brique.id}']`).click();
  await pan.locator("[data-planche-materiau-action='coloris']").click();
  await sec.waitFor();
  await sec.scrollIntoViewIfNeeded();
  const deborde = await sec.evaluate((n) => {
    const panneau = n.closest(".planche-panneau") ?? n.parentElement;
    const bord = Math.min(panneau.getBoundingClientRect().right, window.innerWidth);
    return [...n.querySelectorAll("button, input, p, span, small, label")].some((e) => e.getBoundingClientRect().right > bord + 1);
  });
  check("téléphone : le coloris tient dans la largeur du panneau", !deborde);
  await page.screenshot({ path: `${OUT}/f12-7d-telephone.png` });

  check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
} finally {
  await browser.close();
}
if (echecs) {
  console.error(`${echecs} contrôle(s) en échec.`);
  process.exit(1);
}
console.log("Recette coloris : tout est vert.");
