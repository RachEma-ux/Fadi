/**
 * Recette « Liste des scènes organisée » de la Planche (F14, lots 0 et 1 ; maquettes
 * `analyses/familles/F14-Scenes/maquettes/f14-lot0-*` et `f14-lot1-*`, validées le 29.11.2026) :
 * - Ctrl+Maj+Espace, Maj+M ouvre « Matières et rendu » : rubrique « Scènes » avec R, D, O ;
 * - panneau Scènes : trois scènes ; menu ⋯ : Renommer (champ en place), Dupliquer (copie juste après, champ ouvert),
 *   Monter / Descendre ; « Nouveau dossier » (champ en place) ; « Ranger dans… » ; glisser une scène dans le dossier ;
 *   un dossier se replie ; supprimer le dossier remet ses scènes hors dossier, à sa place ;
 * - Ctrl+Maj+Espace, Maj+M, R renomme la scène active, D la duplique, O crée un dossier ;
 * - supprimer une scène citée par une feuille ouvre l'alerte (Annuler garde la scène, Supprimer l'enlève) ;
 * - rappeler une scène fait glisser la vue (jamais avec les animations réduites), d'aplomb même après « Dessus » ;
 * - un pointeur retiré par le navigateur termine le geste ;
 * - au téléphone : menu ⋯ en bas de l'écran avec son titre, sans poignée ;
 * - aucune erreur JavaScript. Captures dans OUT.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-scenes-liste node apps/web/e2e/planche-scenes-liste.mjs
 */
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { attendu } from "./lib-attente.mjs";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { sectionsOuvertes } from "./lib-sections.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-scenes-liste";
mkdirSync(OUT, { recursive: true });
let echecs = 0;
const check = (nom, ok, detail = "") => {
  console.log(`${ok ? "✓" : "✗"} ${nom}${detail ? ` — ${detail}` : ""}`);
  if (!ok) echecs++;
};

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
const context = await sectionsOuvertes(browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, locale: "fr-CH" }));
const page = await context.newPage();
page.setDefaultTimeout(30000);
const erreurs = [];
page.on("pageerror", (e) => erreurs.push(e.message));
await inscrireDansLaPage(page, `scenes-liste-${Date.now()}@example.com`, "planche-scenes-liste-ci-123", BASE);
await page.waitForURL(/\/(accueil|projets)$/);
await page.goto(`${BASE}/sandbox`);
await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
await page.waitForFunction(() => !!window.fadiPlanche);
await page.waitForTimeout(800);

const modele = () => page.evaluate(() => window.fadiPlanche.modele());
const racine = page.locator("[data-sandbox-planche]");
const hote = page.locator("[data-planche-vue]");
const scenes = async () => Object.values((await modele()).annotations?.scenes ?? {});
const dossiers = async () => (await modele()).annotations?.reglages?.dossiersScenes ?? [];
const ouvrirPanneau = async (id) => {
  if ((await racine.locator(`[data-planche-panneau='${id}']`).count()) === 0) await racine.locator(`[data-planche-panneau-icone='${id}']`).click();
  return racine.locator(`[data-planche-panneau='${id}']`);
};
// Ordre affiché : noms des lignes, dossier entre crochets suivi de ses scènes.
const arbre = async () =>
  page.locator(".planche-liste-scenes-arbre > li").evaluateAll((lis) =>
    lis.map((li) => {
      const nom = li.querySelector(".planche-liste-scenes-nom")?.textContent?.trim() ?? li.querySelector("[data-planche-scene-champ-nom]")?.value ?? "";
      return li.hasAttribute("data-planche-scene-dossier") ? `[${nom}]` : `${li.classList.contains("est-dans-dossier") ? "  " : ""}${nom}`;
    }),
  );
const menu = async (genre, id, action) => {
  await page.locator(`[data-planche-scene-menu='${genre}:${id}']`).click();
  await page.locator(`[data-planche-scene-action='${action}']`).click();
  await page.waitForTimeout(80);
};
const nommer = async (nom) => {
  const champ = page.locator("[data-planche-scene-champ-nom]");
  await champ.waitFor();
  await champ.fill(nom);
  await champ.press("Enter");
  await page.waitForTimeout(120);
};
const troisTemps = async (lettre) => {
  await hote.focus();
  await page.keyboard.press("Control+Shift+Space");
  await page.locator("[data-planche-deux-temps]").waitFor();
  await page.keyboard.press("Shift+M");
  await page.waitForTimeout(60);
  if (lettre) await page.keyboard.press(lettre);
};

// --- Lot 0 : famille Maj+M « Matières et rendu », rubrique « Scènes » -------------------------------------------------
await troisTemps(null);
const popup = page.locator("[data-planche-deux-temps]");
const rubrique = popup.locator("[data-planche-deux-temps-rubrique='scene']");
check(
  "Maj+M : « Matières et rendu », rubrique Scènes avec R, D, O, V, Maj+V",
  ((await popup.textContent()) ?? "").includes("Matières et rendu") &&
    ((await rubrique.locator(".planche-deux-temps-titre").textContent()) ?? "") === "Scènes" &&
    (await rubrique.locator("[data-planche-deux-temps-commande]").evaluateAll((l) => l.map((x) => x.getAttribute("data-planche-deux-temps-commande")).sort().join(","))) ===
      // F14.3/F14.4 (série 3) : V exporte les images des scènes, Maj+V recalcule les vignettes.
      ["renommer-scene", "dupliquer-scene", "dossier-scenes", "exporter-images-scenes", "recalculer-vignettes-scenes"].sort().join(","),
);
await popup.screenshot({ path: `${OUT}/1-famille-maj-m.png` });
await page.keyboard.press("Escape");

// --- Trois scènes -----------------------------------------------------------------------------------------------------
const panneau = await ouvrirPanneau("scenes");
for (let i = 0; i < 3; i++) {
  await panneau.locator("[data-planche-scene-ajouter]").click();
  await page.waitForTimeout(80);
}
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.scenes ?? {}).length === 3);
const [a, b, c] = (await scenes()).map((s) => s.id);

// Renommer (menu ⋯) : champ en place, Entrée valide.
await menu("scene", a, "renommer");
await nommer("Vue d'ensemble");
await menu("scene", b, "renommer");
await nommer("Façade sud");
await menu("scene", c, "renommer");
await nommer("Façade est");
check("Renommer : nom changé dans le modèle et la liste", (await scenes()).map((s) => s.nom).join("|") === "Vue d'ensemble|Façade sud|Façade est", JSON.stringify(await arbre()));

// Échap annule le renommage.
await menu("scene", a, "renommer");
await page.locator("[data-planche-scene-champ-nom]").fill("Perdu");
await page.locator("[data-planche-scene-champ-nom]").press("Escape");
await page.waitForTimeout(100);
check("Échap annule le renommage", (await scenes()).find((s) => s.id === a).nom === "Vue d'ensemble");

// Dupliquer : copie juste après la source, champ ouvert sur la copie.
await menu("scene", b, "dupliquer");
await page.locator("[data-planche-scene-champ-nom]").waitFor();
const copie = (await scenes()).find((s) => s.nom === "Façade sud (copie)");
check("Dupliquer : « Façade sud (copie) » juste après la source, champ ouvert", !!copie && JSON.stringify(await arbre()).includes('"Façade sud","Façade sud (copie)","Façade est"'), JSON.stringify(await arbre()));
await page.locator("[data-planche-scene-champ-nom]").press("Escape");
await menu("scene", copie.id, "supprimer");
await page.waitForFunction((id) => !window.fadiPlanche.modele().annotations.scenes[id], copie.id);
check("Supprimer une scène non citée : sans alerte", (await page.locator("[data-planche-scene-supprimer-alerte]").count()) === 0 && (await scenes()).length === 3);

// Monter / Descendre.
await menu("scene", c, "monter");
check("Monter : « Façade est » avant « Façade sud »", JSON.stringify(await arbre()) === JSON.stringify(["Vue d'ensemble", "Façade est", "Façade sud"]), JSON.stringify(await arbre()));
await menu("scene", c, "descendre");
check("Descendre : ordre rétabli", JSON.stringify(await arbre()) === JSON.stringify(["Vue d'ensemble", "Façade sud", "Façade est"]), JSON.stringify(await arbre()));
await panneau.screenshot({ path: `${OUT}/2-liste.png` });

// Nouveau dossier (bouton) : créé à la fin, champ en place.
await panneau.locator("[data-planche-scene-dossier-nouveau]").click();
await nommer("Façades");
const d = (await dossiers())[0];
check("Nouveau dossier « Façades » créé à la fin", !!d && d.nom === "Façades" && (await arbre()).at(-1) === "[Façades]", JSON.stringify(await arbre()));

// Ranger dans… : la scène entre dans le dossier.
await page.locator(`[data-planche-scene-menu='scene:${b}']`).click();
await page.locator("[data-planche-scene-action='ranger']").click();
await page.locator(`[data-planche-scene-ranger='${d.id}']`).click();
await page.waitForTimeout(100);
check("Ranger dans « Façades »", (await scenes()).find((s) => s.id === b).dossier === d.id, JSON.stringify(await arbre()));

// Glisser « Façade est » sur le dossier (milieu de la ligne) : rangée dedans.
await page.locator(`[data-planche-scene='${c}']`).dragTo(page.locator(`[data-planche-scene-dossier='${d.id}']`));
await page.waitForTimeout(150);
check("Glisser sur le dossier : rangée dedans", (await scenes()).find((s) => s.id === c).dossier === d.id, JSON.stringify(await arbre()));
// Glisser le dossier avant « Vue d'ensemble » (moitié haute).
const cibleHaut = page.locator(`[data-planche-scene='${a}']`);
// Un défilement du panneau pendant le glisser l'annulerait : les deux lignes sont d'abord à l'écran.
await page.locator('[data-planche-panneau="scenes"]').evaluate((p) => { p.scrollTop = 0; });
await page.locator(`[data-planche-scene-dossier='${d.id}']`).dragTo(cibleHaut, { targetPosition: { x: 40, y: 3 } });
await page.waitForTimeout(150);
check("Glisser le dossier en tête de liste", (await arbre())[0] === "[Façades]", JSON.stringify(await arbre()));
await panneau.screenshot({ path: `${OUT}/3-dossier.png` });

// Replier / déplier le dossier.
await page.locator(`[data-planche-scene-dossier-basculer='${d.id}']`).click();
check("Dossier replié : ses scènes masquées", (await page.locator(`[data-planche-scene='${b}']`).count()) === 0);
await page.locator(`[data-planche-scene-dossier-basculer='${d.id}']`).click();
check("Dossier déplié", (await page.locator(`[data-planche-scene='${b}']`).count()) === 1);

// Scène active dans un dossier replié : Maj+M, R rouvre le dossier et montre le champ.
await page.locator(`[data-planche-scene-choisir='${b}']`).click();
await page.waitForTimeout(120);
await page.locator(`[data-planche-scene-dossier-basculer='${d.id}']`).click();
await troisTemps("r");
const champReplie = page.locator("[data-planche-scene-champ-nom]");
await attendu(champReplie.waitFor({ timeout: 5000 }), "champ de renommage visible");
check("Maj+M, R dans un dossier replié : dossier rouvert, champ visible", (await champReplie.count()) === 1 && (await page.locator(`[data-planche-scene='${b}']`).count()) === 1);
if (await champReplie.count()) await champReplie.press("Escape");

// Trois temps sur la scène active : R renomme, D duplique, O crée un dossier.
await page.locator(`[data-planche-scene-choisir='${a}']`).click();
await page.waitForTimeout(120);
await troisTemps("r");
await nommer("Vue générale");
check("Maj+M, R : renomme la scène active", (await scenes()).find((s) => s.id === a).nom === "Vue générale");
await troisTemps("d");
await page.locator("[data-planche-scene-champ-nom]").waitFor();
await page.locator("[data-planche-scene-champ-nom]").press("Escape");
check("Maj+M, D : duplique la scène active", (await scenes()).some((s) => s.nom === "Vue générale (copie)"));
await troisTemps("o");
await nommer("Intérieurs");
check("Maj+M, O : nouveau dossier", (await dossiers()).map((x) => x.nom).join("|") === "Façades|Intérieurs");

// Supprimer le dossier « Façades » : ses scènes reviennent hors dossier, à sa place.
await menu("dossier", d.id, "supprimer");
await page.waitForTimeout(120);
const apres = await arbre();
check("Supprimer le dossier : scènes remises hors dossier, à sa place", JSON.stringify(apres.slice(0, 2)) === JSON.stringify(["Façade sud", "Façade est"]) && (await scenes()).every((s) => !s.dossier) && (await scenes()).length === 4, JSON.stringify(apres));

// --- Scène citée par une feuille : alerte -----------------------------------------------------------------------------
await hote.focus();
await page.keyboard.press("Control+Alt+Shift+Digit1");
await page.locator("[data-planche-feuilles]").waitFor();
await hote.focus();
await page.keyboard.press("Control+Alt+Shift+Digit2");
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.feuilles ?? {}).length === 1);
await page.locator("[data-planche-panneau='feuilles'] [data-planche-commande='ajouter-fenetre']").click();
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations.feuilles)[0].fenetres.length === 1);
await page.locator("[data-planche-fenetre-champ='scene']").selectOption(b);
await page.waitForFunction((id) => Object.values(window.fadiPlanche.modele().annotations.feuilles)[0].fenetres[0].scene === id, b);
await ouvrirPanneau("scenes");
await menu("scene", b, "supprimer");
const alerte = page.locator("[data-planche-scene-supprimer-alerte]");
await alerte.waitFor();
check("Scène citée : alerte avec la feuille", ((await alerte.textContent()) ?? "").includes("Façade sud"));
await alerte.screenshot({ path: `${OUT}/4-alerte.png` });
await page.locator("[data-planche-scene-supprimer-annuler]").click();
check("Annuler garde la scène", (await alerte.count()) === 0 && !!(await scenes()).find((s) => s.id === b));
await menu("scene", b, "supprimer");
await page.locator("[data-planche-scene-supprimer-confirmer]").click();
await page.waitForFunction((id) => !window.fadiPlanche.modele().annotations.scenes[id], b);
check("Supprimer depuis l'alerte enlève la scène", true);

// --- Rappel d'une scène : trajet, vue d'aplomb (FAB-232) --------------------------------------------------------------
const panneauScenes = await ouvrirPanneau("scenes");
const transition = () => page.evaluate(() => window.fadiPlanche.transition());
const auRepos = () => page.waitForFunction(() => window.fadiPlanche.transition().affichee === null);
// Pente de la verticale du dessin à l'écran (0 = d'aplomb) : l'axe Z d'un point à l'autre.
const penche = () =>
  page.evaluate(() => {
    const [o, z] = [{ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 1 }].map((p) => window.fadiPlanche.versEcran(p));
    return Math.abs(z.x - o.x) / Math.max(1, Math.abs(z.y - o.y));
  });
const choisirScene = (id) => page.locator(`[data-planche-scene-choisir='${id}']`).click();
const vueStandard = (nom) => panneauScenes.locator(`[data-planche-vue-standard='${nom}']`).click();
await choisirScene(a);
await auRepos();
const cameraScene = await page.evaluate(() => window.fadiPlanche.camera());
await vueStandard("dessus");
const avantTrajet = (await transition()).images;
// Première pose montrée, relevée dans la page à l'image qui suit le clic.
const enRoute = await page.evaluate(
  (id) =>
    new Promise((resolve) => {
      document.querySelector(`[data-planche-scene-choisir='${id}']`).click();
      const lire = () => {
        const tr = window.fadiPlanche.transition();
        if (tr.affichee && tr.images > 1) resolve({ montree: tr.affichee.position, travail: window.fadiPlanche.camera().position });
        else requestAnimationFrame(lire);
      };
      requestAnimationFrame(lire);
      setTimeout(() => resolve(null), 3000);
    }),
  a,
);
const ecart = (p, q) => Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z);
check("Rappel d'une scène : la vue glisse, la caméra de travail est déjà celle de la scène", !!enRoute && ecart(enRoute.travail, cameraScene.position) < 1e-6 && ecart(enRoute.montree, cameraScene.position) > 0.01, JSON.stringify(enRoute));
await auRepos();
check("Le trajet s'arrête sur la scène", (await transition()).images > avantTrajet && ecart((await page.evaluate(() => window.fadiPlanche.camera())).position, cameraScene.position) < 1e-6);
check("Une scène rappelée après « Dessus » est d'aplomb", (await penche()) < 0.01, String(await penche()));

const cadreVue = await hote.boundingBox();
const milieu = { x: cadreVue.x + cadreVue.width * 0.35, y: cadreVue.y + cadreVue.height * 0.6 };
await vueStandard("dessus");
await page.mouse.move(milieu.x, milieu.y);
await page.mouse.down({ button: "middle" });
await page.mouse.move(milieu.x + 2, milieu.y - 60, { steps: 4 });
await page.mouse.up({ button: "middle" });
const est = await page.evaluate(() => {
  const [o, x] = [{ x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }].map((p) => window.fadiPlanche.versEcran(p));
  return { x: x.x - o.x, y: x.y - o.y };
});
check("L'orbite part de la vue « Dessus » sans la faire pivoter ni la pencher", (await penche()) < 0.01 && est.x > 0 && Math.abs(est.y) < est.x * 0.1, JSON.stringify({ penche: await penche(), est }));

// La molette prend la main : plus de trajet.
await choisirScene(a);
await page.mouse.move(milieu.x, milieu.y);
await page.mouse.wheel(0, -120);
check("La molette interrompt le trajet", (await transition()).affichee === null);

// Un clic d'outil pendant le trajet le termine sans rien poser ; le suivant pose son point.
await vueStandard("dessus");
await hote.focus();
await page.keyboard.press("l");
const etape = () => page.evaluate(() => JSON.stringify(window.fadiPlanche.etatOutil()?.etape ?? null));
const etapeRepos = await etape();
await page.mouse.move(milieu.x, milieu.y);
await page.evaluate((id) => document.querySelector(`[data-planche-scene-choisir='${id}']`).click(), a);
await page.waitForFunction(() => window.fadiPlanche.transition().affichee !== null);
await page.mouse.down();
await page.mouse.up();
check("Clic d'outil pendant le trajet : la vue arrive, aucun point posé", (await transition()).affichee === null && (await etape()) === etapeRepos, await etape());
await page.mouse.click(milieu.x, milieu.y);
check("Clic suivant : le point est posé", (await etape()) !== etapeRepos, await etape());
await page.keyboard.press("Escape");
await page.keyboard.press("Space");

// Animations réduites : la scène est posée d'un coup.
await page.emulateMedia({ reducedMotion: "reduce" });
await vueStandard("iso");
const sansTrajet = (await transition()).images;
await choisirScene(a);
await page.waitForTimeout(200);
check("Animations réduites : aucun trajet", (await transition()).images === sansTrajet && (await transition()).affichee === null);
await page.emulateMedia({ reducedMotion: null });

// --- Pointeur retiré par le navigateur en plein geste (R2-064) --------------------------------------------------------
const cameraAvant = await page.evaluate(() => window.fadiPlanche.camera().position);
const retirer = () => page.evaluate(() => {
  const c = document.querySelector("[data-planche-vue] canvas");
  for (let id = 0; id < 50; id++) if (c.hasPointerCapture(id)) c.releasePointerCapture(id);
});
await page.mouse.move(milieu.x, milieu.y);
await page.mouse.down({ button: "middle" });
await page.mouse.move(milieu.x + 30, milieu.y, { steps: 3 });
await retirer();
const cameraRetrait = await page.evaluate(() => window.fadiPlanche.camera().position);
await page.mouse.move(milieu.x + 120, milieu.y + 40, { steps: 4 });
const cameraApres = await page.evaluate(() => window.fadiPlanche.camera().position);
await page.mouse.up({ button: "middle" });
check("Pointeur retiré : l'orbite s'arrête là, la souris ne tourne plus la vue", ecart(cameraAvant, cameraRetrait) > 0.01 && ecart(cameraRetrait, cameraApres) < 1e-9, JSON.stringify({ cameraRetrait, cameraApres }));
await page.mouse.down({ button: "middle" });
await page.mouse.move(milieu.x + 60, milieu.y, { steps: 3 });
await page.mouse.up({ button: "middle" });
check("Le geste suivant reprend normalement", ecart(cameraApres, await page.evaluate(() => window.fadiPlanche.camera().position)) > 0.01);

// --- Téléphone : menu en bas de l'écran, avec son titre, sans poignée -------------------------------------------------
await page.setViewportSize({ width: 390, height: 844 });
await page.waitForTimeout(400);
await ouvrirPanneau("scenes");
await page.locator(`[data-planche-scene-menu='scene:${a}']`).click();
const feuille = page.locator(".planche-liste-scenes-menu");
const boite = await feuille.boundingBox();
check(
  "Téléphone : menu en bas avec son titre, poignée masquée",
  !!boite && boite.y + boite.height > 600 && (await page.locator(".planche-liste-scenes-menu-titre").isVisible()) && !(await page.locator(".planche-liste-scenes-poignee").first().isVisible()),
  JSON.stringify(boite),
);
await page.screenshot({ path: `${OUT}/5-telephone.png` });

check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
await browser.close();
if (echecs) {
  console.error(`${echecs} échec(s)`);
  process.exit(1);
}
console.log("Recette « Liste des scènes organisée » : tout est vert.");
