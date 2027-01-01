/**
 * Recette « Matières paramétriques » de la Planche (famille F12, lot 7a ; maquettes validées le 6.12.2026 :
 * `analyses/familles/F12-Matieres/maquettes/f12-lot7a-generer-brique.png` à `f12-lot7e-telephone.png`). Aucune donnée
 * fournie par Fadi : dimensions, joints et couleurs sont saisis par la recette ; la texture est fabriquée dans le navigateur.
 * - Porte : Ctrl+Maj+Espace, Maj+M puis Maj+W ouvre l'onglet « Paramétrique » du panneau Matériaux ;
 * - champs vides : rien n'est proposé, « Créer » attend ; brique panneresse saisie : motif 230 × 150 mm (une rangée décalée d'une demi-brique), image 460 × 300 px ;
 * - aperçu : la face sélectionnée montre la matière dans la vue, le modèle ne change pas ;
 * - hachure cochée : le pas papier est demandé ; « Appliquer à la sélection » : matière, texture, hachure de source
 *   « paramétrique » et face peinte en un pas ; Annuler ; de nouveau ;
 * - carrelage décalé 1/3, parquet bâton rompu, pierre en assises réglées : leur motif ; anglais : règle des proportions ;
 * - Modifier les paramètres : texture refaite (nouvelle empreinte), même hachure refaite, un pas ;
 * - palette : les paramètres voyagent, la texture est refaite à l'import ; téléphone ; aucune erreur JavaScript.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-matieres-parametriques node apps/web/e2e/planche-matieres-parametriques.mjs
 */
import { mkdirSync, readFileSync } from "node:fs";
import { chromium } from "playwright";
import { attendu } from "./lib-attente.mjs";
import { inscrireDansLaPage } from "./lib-inscription.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-matieres-parametriques";
mkdirSync(OUT, { recursive: true });
let echecs = 0;
const check = (nom, ok, detail = "") => {
  console.log(`${ok ? "✓" : "✗"} ${nom}${detail ? ` — ${detail}` : ""}`);
  if (!ok) echecs++;
};

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, locale: "fr-CH", acceptDownloads: true });
const page = await context.newPage();
page.on("filechooser", () => {}); // règle 11 c : aucun sélecteur natif ne reste ouvert (import de palette)
page.setDefaultTimeout(30000);
const erreurs = [];
page.on("pageerror", (e) => erreurs.push(e.message));
try {
  await inscrireDansLaPage(page, `parametriques-${Date.now()}@example.com`, "planche-parametriques-ci-123", BASE);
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

  // --- Dessin d'essai : deux rectangles ----------------------------------------------------------------------------------
  await rect({ x: 0, y: 0, z: 0 }, "2;1");
  await rect({ x: 3, y: 0, z: 0 }, "2;1");
  await vue.focus();
  await page.keyboard.press("Space");
  const m0 = await modele();
  const faces = Object.keys(m0.racine.faces).sort((a, b) => a.localeCompare(b, "fr", { numeric: true }));
  check("dessin d'essai : deux faces", faces.length === 2);
  await choisir([faces[0]]);

  // --- 1. Porte Maj+M puis Maj+W : onglet Paramétrique, rien n'est proposé ---------------------------------------------------
  await porte("Shift+W");
  const pan = page.locator("[data-planche-panneau='materiaux']");
  const onglet = pan.locator("[data-planche-parametrique]");
  await onglet.waitFor();
  check("porte Maj+M puis Maj+W : onglet Paramétrique du panneau Matériaux", (await pan.locator("[data-planche-matieres-onglet-actif]").getAttribute("data-planche-matieres-onglet-actif")) === "parametrique");
  const champ = (c) => onglet.locator(`[data-planche-parametrique-champ='${c}']`);
  const valeursVides = await Promise.all(["longueur", "hauteur", "joint"].map((c) => champ(c).inputValue()));
  check(
    "rien n'est proposé : champs vides, couleur vide, « Créer » attend",
    valeursVides.every((v) => v === "") && (await onglet.locator("[data-planche-parametrique-couleur-code='0']").inputValue()) === "" && (await onglet.locator("[data-planche-parametrique-creer]").isDisabled()),
    JSON.stringify(valeursVides),
  );
  check("la saisie manquante est dite", /longueur/i.test((await onglet.locator("[data-planche-parametrique-attente]").textContent()) ?? ""));

  // --- 2. Brique panneresse ----------------------------------------------------------------------------------------------
  const remplir = async (v) => {
    for (const [c, x] of Object.entries(v)) await champ(c).fill(x);
  };
  await remplir({ longueur: "220", hauteur: "65", joint: "10" });
  const couleurs = ["#a5532f", "#b5613b", "#9a4a2a"];
  await onglet.locator("[data-planche-parametrique-couleur-code='0']").fill(couleurs[0]);
  for (let i = 1; i < couleurs.length; i++) {
    await onglet.locator("[data-planche-parametrique-couleur-ajouter]").click();
    await onglet.locator(`[data-planche-parametrique-couleur-code='${i}']`).fill(couleurs[i]);
  }
  check("plusieurs couleurs : la graine est demandée", (await champ("graine").count()) === 1 && (await champ("graine").inputValue()) === "");
  await champ("graine").fill("7");
  await onglet.locator("[data-planche-parametrique-joint-code='1']").fill("#d9d2c4");
  await page.waitForSelector("[data-planche-parametrique-vignette='460x300']", { timeout: 10000 });
  check("motif d'une période : 230 × 150 mm ; image 2 px par mm : 460 × 300 px", (await onglet.locator("[data-planche-parametrique-motif]").getAttribute("data-planche-parametrique-motif")) === "230x150");
  // Aperçu : la face sélectionnée montre la matière dans la vue ; le modèle n'a pas changé.
  await page.waitForFunction((f) => { const a = window.fadiPlanche.modeleAffiche(); const id = a?.racine.faces[f]?.materiauRecto; return !!id && !!a.annotations.materiaux[id]?.parametrique; }, faces[0], { timeout: 10000 });
  const p0 = await pas();
  check("aperçu : la face sélectionnée porte la matière dans la vue, rien n'est écrit", Object.keys((await modele()).annotations?.materiaux ?? {}).length === 0);
  // Saisie changée : l'aperçu de l'ancienne saisie quitte la vue tout de suite (revue de Dot sur #728).
  await champ("longueur").fill("221");
  const retire = await page.waitForFunction((f) => !window.fadiPlanche.modeleAffiche()?.racine.faces[f]?.materiauRecto, faces[0], { timeout: 180, polling: 10 }).then(() => true, () => false);
  check("saisie changée : l'aperçu de l'ancienne saisie quitte la vue avant la nouvelle image", retire);
  await champ("longueur").fill("220");
  await page.waitForSelector("[data-planche-parametrique-vignette='460x300']", { timeout: 10000 });
  // Hachure : le pas papier est demandé.
  await onglet.locator("[data-planche-parametrique-hachure]").check();
  check("hachure cochée : le pas des assises sur le plan (mm papier) est demandé", (await champ("pasPapier").inputValue()) === "" && (await onglet.locator("[data-planche-parametrique-appliquer]").isDisabled()));
  await champ("pasPapier").fill("1,5");
  await onglet.locator("[data-planche-parametrique-nom]").fill("Brique rouge 220×65");
  await page.waitForTimeout(400);
  await onglet.screenshot({ path: `${OUT}/f12-7a-brique.png` });
  await page.screenshot({ path: `${OUT}/f12-7a-vue.png` });
  await onglet.locator("[data-planche-parametrique-appliquer]").click();
  await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations?.materiaux ?? {}).length === 1);
  const m1 = await modele();
  const mat = Object.values(m1.annotations.materiaux)[0];
  const motif = m1.annotations.motifs?.[mat.motif];
  check(
    "Appliquer à la sélection : matière, paramètres, texture à la taille du motif, hachure « paramétrique », face peinte, en un pas",
    mat.parametrique?.appareil === "panneresse" && Math.abs(mat.texture.largeur - 0.23) < 1e-9 && mat.texture.largeurPx === 460 && !!m1.annotations.textures[`tx-${mat.texture.empreinte}`] &&
      motif?.source.genre === "parametrique" && motif.familles[0].dy === 1.5 && m1.racine.faces[faces[0]].materiauRecto === mat.id && !m1.racine.faces[faces[1]].materiauRecto && (await pas()) === p0 + 1,
    JSON.stringify({ texture: mat.texture, motif: motif?.familles?.length }),
  );
  await page.waitForFunction((e) => (window.fadiPlanche.facesTexturees()?.[e] ?? 0) >= 1, mat.texture.empreinte, { timeout: 10000 }).then(() => check("vue : la face est dessinée avec la texture fabriquée", true), () => check("vue : la face est dessinée avec la texture fabriquée", false));
  await vue.focus();
  await page.keyboard.press("Control+z");
  await page.waitForTimeout(300);
  check("Annuler : matière, texture et hachure retirées en un pas", Object.keys((await modele()).annotations?.materiaux ?? {}).length === 0 && Object.keys((await modele()).annotations?.motifs ?? {}).length === 0);
  await choisir([faces[0]]);
  await onglet.locator("[data-planche-parametrique-appliquer]").click();
  await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations?.materiaux ?? {}).length === 1);
  const matId = Object.keys((await modele()).annotations.materiaux)[0];

  // --- 3. Autres genres : leur motif (sans les créer) --------------------------------------------------------------------
  const genre = async (g, a, v, fin) => {
    await onglet.locator(`[data-planche-parametrique-genre='${g}']`).click();
    await onglet.locator(`[data-planche-parametrique-appareil='${a}']`).click();
    await remplir(v);
    await attendu(page.waitForFunction((x) => document.querySelector("[data-planche-parametrique-motif]")?.getAttribute("data-planche-parametrique-motif")?.endsWith(x) ?? false, fin, { timeout: 10000 }), `motif qui finit par « ${fin} »`);
    return onglet.locator("[data-planche-parametrique-motif]").getAttribute("data-planche-parametrique-motif").catch(() => null);
  };
  check("carrelage décalé 1/3 : trois rangées dans le motif (603 × 909 mm)", (await genre("carrelage", "decale", { longueur: "600", hauteur: "300", joint: "3", decalage: "1/3" }, "603x909")) === "603x909");
  await onglet.screenshot({ path: `${OUT}/f12-7b-carrelage.png` });
  check("parquet bâton rompu : période rectangulaire du réseau tourné de 45° (566 × 99 mm)", (await genre("parquet", "baton-rompu", { longueur: "400", hauteur: "70", joint: "0" }, "566x99")) === "566x99");
  check("pierre en assises réglées : deux assises saisies (300;200, joint 15 → 530 mm de haut)", ((await genre("pierre", "assises-reglees", { assises: "300;200", longueurMin: "250", longueurMax: "600", joint: "15" }, "x530")) ?? "").endsWith("x530"));
  await onglet.locator("[data-planche-parametrique-genre='brique']").click();
  await onglet.locator("[data-planche-parametrique-appareil='anglais']").click();
  await remplir({ longueur: "220", hauteur: "65", joint: "10", largeur: "100" });
  await page.waitForTimeout(300);
  check("anglais : la longueur doit valoir deux largeurs plus un joint (règle de l'appareil)", /deux largeurs/.test((await onglet.locator("[data-planche-parametrique-attente]").textContent()) ?? ""));
  await onglet.locator("[data-planche-parametrique-fermer]").click();

  // --- 4. Modifier les paramètres --------------------------------------------------------------------------------------
  await pan.locator(`[data-planche-materiau-menu='${matId}']`).click();
  await pan.locator("[data-planche-materiau-action='modifier']").click();
  const section = pan.locator(`[data-planche-materiau-parametres='${matId}']`);
  await section.waitFor();
  check("Modifier : paramètres gardés et hachure associée rappelés", /Panneresse/.test((await section.textContent()) ?? "") && (await section.locator("[data-planche-materiau-hachure]").count()) === 1);
  await pan.screenshot({ path: `${OUT}/f12-7c-parametres.png` });
  const bords = await pan.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return [...el.querySelectorAll("[data-planche-matieres-onglet]")].map((b) => { const x = b.getBoundingClientRect(); return x.right <= r.right + 1 && x.height < 48; });
  });
  check("les quatre onglets tiennent dans le panneau, chacun sur une ligne", bords.length === 4 && bords.every(Boolean), JSON.stringify(bords));
  await section.locator(`[data-planche-materiau-modifier-parametres='${matId}']`).click();
  await onglet.waitFor();
  check("Modifier les paramètres : la saisie de la matière est reprise", (await champ("longueur").inputValue()) === "220" && (await champ("joint").inputValue()) === "10" && (await onglet.getAttribute("data-planche-parametrique")) === "modifier");
  const avant = (await modele()).annotations.materiaux[matId];
  await champ("joint").fill("12");
  check("saisie changée : l'ancienne image ne vaut plus, « Enregistrer » attend la nouvelle", await onglet.locator("[data-planche-parametrique-creer]").isDisabled());
  await champ("pasPapier").fill("2");
  await page.waitForSelector("[data-planche-parametrique-motif='232x154']", { timeout: 10000 });
  const p1 = await pas();
  await onglet.locator("[data-planche-parametrique-creer]").click();
  await page.waitForFunction((id) => window.fadiPlanche.modele().annotations.materiaux[id]?.parametrique?.joint === 0.012, matId);
  const m2 = await modele();
  const apres = m2.annotations.materiaux[matId];
  check(
    "Enregistrer : texture refaite (nouvelle empreinte, ancienne image retirée), même hachure refaite, un pas",
    apres.texture.empreinte !== avant.texture.empreinte && !m2.annotations.textures[`tx-${avant.texture.empreinte}`] && apres.motif === avant.motif && m2.annotations.motifs[apres.motif].familles[0].dy === 2 && (await pas()) === p1 + 1,
  );

  // --- 5. Palette : les paramètres voyagent, la texture est refaite à l'import --------------------------------------------
  await pan.locator(".canevas-fermer").evaluate((b) => b.click()).catch(() => {});
  const [dl] = await Promise.all([page.waitForEvent("download"), porte("Shift+P")]);
  const palette = readFileSync(await dl.path(), "utf8");
  const pj = JSON.parse(palette);
  const pm = (pj.matieres ?? []).find((x) => x.parametrique?.joint === 0.012);
  check("palette exportée : les paramètres de la matière y sont, sans sa texture", !!pm && !("texture" in pm), JSON.stringify(pm ?? null).slice(0, 200));
  // Import dans la même Planche sous un autre nom : la matière entre avec ses paramètres, sa texture et sa hachure refaites.
  if (pm) {
    const importee = { ...pj, matieres: [{ ...pm, nom: "Brique importée" }] };
    const [choix] = await Promise.all([page.waitForEvent("filechooser"), porte("Shift+I")]);
    await choix.setFiles({ name: "parametriques.palette.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(importee), "utf8") });
    await page.locator("[data-planche-matieres-palette-importer]").click();
    await attendu(page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations?.materiaux ?? {}).some((x) => x.nom === "Brique importée" && x.texture), null, { timeout: 15000 }), "matière importée avec sa texture");
    const m3 = await modele();
    const x = Object.values(m3.annotations?.materiaux ?? {}).find((y) => y.nom === "Brique importée");
    check(
      "palette importée : la matière entre avec ses paramètres, sa texture refaite (même empreinte) et sa propre hachure",
      !!x?.parametrique && x.texture?.empreinte === apres.texture.empreinte && !!m3.annotations.motifs?.[x.motif] && x.motif !== apres.motif,
      JSON.stringify({ e: x?.texture?.empreinte, m: x?.motif }),
    );
  }

  // Le serveur relit le dessin (paramètres et hachure « paramétrique ») et l'accepte.
  await page.waitForTimeout(2500);
  check("le serveur accepte le dessin : aucun refus de relecture", (await page.locator("[data-planche-serveur-refus]").count()) === 0, await page.locator("[data-planche-serveur-refus]").textContent().catch(() => ""));

  // --- 6. Téléphone ---------------------------------------------------------------------------------------------------
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(400);
  await porte("Shift+W");
  await onglet.waitFor();
  const deborde = await onglet.evaluate((n) => {
    const panneau = n.closest(".planche-panneau") ?? n.parentElement;
    const bord = Math.min(panneau.getBoundingClientRect().right, window.innerWidth);
    return n.scrollWidth > n.clientWidth + 1 || [...n.querySelectorAll("button, input, p")].some((e) => e.getBoundingClientRect().right > bord + 1);
  });
  check("téléphone : l'onglet tient dans la largeur du panneau", !deborde);
  await page.screenshot({ path: `${OUT}/f12-7e-telephone.png` });

  check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
} finally {
  await browser.close();
}
if (echecs) {
  console.error(`${echecs} contrôle(s) en échec.`);
  process.exit(1);
}
console.log("Recette matières paramétriques : tout est vert.");
