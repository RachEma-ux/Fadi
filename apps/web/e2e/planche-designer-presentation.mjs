/**
 * Recette « Designer de présentation » de la Planche (lot A16a ; plan `A16a-PLAN.md` et maquette `A16a-maquette.html`,
 * visés par le coordinateur) :
 * - un sol de 6 × 4 m devenu local « Séjour » ; deux scènes de « Mes scènes » : « Vue jardin » en perspective,
 *   « Coupe AA » en projection parallèle ;
 * - Maj+M, F calcule le parcours (trois plans) ; « Ajouter une scène » (Maj+M, 1) ouvre la liste « Ajouter une scène
 *   après le plan 2 » : la scène en perspective est ajoutable, la scène parallèle est refusée avec son motif ;
 * - la scène ajoutée devient le plan 3, badge « Scène » ; rouverte, la liste la dit « déjà dans le parcours (plan 3) » ;
 * - Monter la remonte au plan 2 ; Retirer enlève « Vue d'ensemble » ; rien n'est écrit dans la Planche avant
 *   « Accepter » ; Accepter écrit arrivée, scène, local en un pas ;
 * - « Recalculer » avec une scène ajoutée ouvre une confirmation en ligne « Recalculer retire 1 scène ajoutée »
 *   (Confirmer, Annuler) ; Annuler garde le parcours ;
 * - après rechargement, le parcours est relu ; le lecteur (Maj+M, A) montre le plan 2 sous le nom de la scène ;
 * - en anglais sur téléphone (390 × 844) : badge, liste et confirmation de « Recalculer » traduits, liste tenue dans
 *   l'écran ;
 * - aucune erreur JavaScript ; le compte jetable est supprimé à la fin. Captures dans OUT.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-designer-presentation node apps/web/e2e/planche-designer-presentation.mjs
 */
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { sectionsOuvertes } from "./lib-sections.mjs";
import { attendreSynchroAuRepos } from "./lib-synchro-planche.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-designer-presentation";
mkdirSync(OUT, { recursive: true });
let echecs = 0;
const check = (nom, ok, detail = "") => {
  console.log(`${ok ? "✓" : "✗"} ${nom}${detail ? ` — ${detail}` : ""}`);
  if (!ok) echecs++;
};

const EMAIL = `designer-presentation-${Date.now()}@example.com`;
const MOT_DE_PASSE = "planche-designer-presentation-ci-123";
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
const context = await sectionsOuvertes(browser.newContext({ viewport: { width: 1280, height: 860 }, deviceScaleFactor: 1, locale: "fr-CH" }));
const page = await context.newPage();
page.setDefaultTimeout(30000);
const erreurs = [];
page.on("pageerror", (e) => erreurs.push(e.message));

// Compte jetable : supprimé à la fin, même si un contrôle échoue en route.
const supprimerCompte = async (p) => {
  const statut = await p
    .evaluate(async (corps) => (await fetch("/auth/me", { method: "DELETE", credentials: "include", headers: { "content-type": "application/json" }, body: JSON.stringify(corps) })).status, { password: MOT_DE_PASSE, confirm: "SUPPRIMER" })
    .catch(() => 0);
  return statut === 202;
};

try {
  await inscrireDansLaPage(page, EMAIL, MOT_DE_PASSE, BASE);
  await page.waitForURL(/\/(accueil|projets)$/);
  await page.goto(`${BASE}/sandbox`);
  await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
  await page.waitForFunction(() => !!window.fadiPlanche);

  const modele = () => page.evaluate(() => window.fadiPlanche.modele());
  const pas = () => page.evaluate(() => window.fadiPlanche.pas());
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

  // --- Sol de 6 × 4 m, local « Séjour » ------------------------------------------------------------------------------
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
  check("sol de 6 × 4 m devenu local « Séjour »", true);

  // --- Deux scènes : une en perspective, une en projection parallèle --------------------------------------------------
  if ((await racine.locator("[data-planche-panneau='scenes']").count()) === 0) await racine.locator("[data-planche-panneau-icone='scenes']").click();
  const panneauScenes = racine.locator("[data-planche-panneau='scenes']");
  await panneauScenes.waitFor();
  const nommer = async (id, nom) => {
    await page.locator(`[data-planche-scene-menu='scene:${id}']`).click();
    await page.locator("[data-planche-scene-action='renommer']").click();
    const champ = page.locator("[data-planche-scene-champ-nom]");
    await champ.waitFor();
    await champ.fill(nom);
    await champ.press("Enter");
    await page.waitForFunction(([i, n]) => window.fadiPlanche.modele().annotations.scenes[i].nom === n, [id, nom]);
  };
  await panneauScenes.locator("[data-planche-scene-ajouter]").click();
  await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.scenes ?? {}).length === 1);
  const perspective = Object.values((await modele()).annotations.scenes)[0];
  await nommer(perspective.id, "Vue jardin");
  await panneauScenes.locator("[data-planche-projection-parallele]").check();
  await page.waitForFunction(() => window.fadiPlanche.camera().projection === "parallele");
  await panneauScenes.locator("[data-planche-scene-ajouter]").click();
  await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.scenes ?? {}).length === 2);
  const parallele = Object.values((await modele()).annotations.scenes).find((s) => s.id !== perspective.id);
  await nommer(parallele.id, "Coupe AA");
  check("deux scènes : « Vue jardin » en perspective, « Coupe AA » en projection parallèle", perspective.projection === "perspective" && parallele.projection === "parallele", `${perspective.projection} / ${parallele.projection}`);
  await panneauScenes.locator("input[name='planche-projection']").first().check();
  await page.waitForFunction(() => window.fadiPlanche.camera().projection === "perspective");

  // --- Parcours calculé, puis la scène ajoutée après le plan 2 ---------------------------------------------------------
  await vue.focus();
  await page.keyboard.press("Escape");
  await troisTemps("f", "plan-de-vol");
  const panneau = page.locator("[data-planche-panneau='plan-de-vol']");
  await panneau.waitFor();
  await page.waitForFunction(() => document.querySelectorAll("[data-planche-vol-plan]").length === 3);
  check("Maj+M, F : parcours calculé de trois plans", true);
  const ajouter = panneau.locator(".planche-plan-de-vol-barre [data-planche-commande='ajouter-scene-vol']");
  check("barre : « Ajouter une scène » actif, sa touche affichée", !(await ajouter.isDisabled()) && ((await ajouter.textContent()) ?? "").includes("1"), (await ajouter.textContent()) ?? "");
  await panneau.locator("[data-planche-vol-plan='2'] > button").click();
  await page.waitForFunction(() => document.querySelector("[data-planche-vol-plan='2']")?.classList.contains("est-courant"));
  check("plan 2 choisi : Monter, Descendre, Retirer sur sa ligne", (await panneau.locator("[data-planche-vol-plan='2'] [data-planche-vol-actions] [data-planche-commande]").count()) === 3);
  await troisTemps("1", "ajouter-scene-vol");
  const liste = page.locator("[data-planche-vol-ajout]");
  await liste.waitFor();
  check("Maj+M, 1 : liste « Ajouter une scène après le plan 2 »", ((await liste.textContent()) ?? "").includes("Ajouter une scène après le plan 2"), (await liste.textContent()) ?? "");
  const boutonPerspective = liste.locator(`[data-planche-vol-ajout-scene='${perspective.id}']`);
  const boutonParallele = liste.locator(`[data-planche-vol-ajout-scene='${parallele.id}']`);
  check("« Vue jardin » ajoutable", (await boutonPerspective.getAttribute("data-etat")) === "ajoutable" && !(await boutonPerspective.isDisabled()));
  check(
    "« Coupe AA » refusée avec son motif (projection parallèle)",
    (await boutonParallele.getAttribute("data-etat")) === "parallele" && (await boutonParallele.isDisabled()) && ((await boutonParallele.textContent()) ?? "").includes("projection parallèle"),
    (await boutonParallele.textContent()) ?? "",
  );
  await page.screenshot({ path: `${OUT}/1-liste-ajout.png` });
  await boutonPerspective.click();
  await liste.waitFor({ state: "detached" });
  await page.waitForFunction(() => document.querySelectorAll("[data-planche-vol-plan]").length === 4);
  const ligne3 = panneau.locator("[data-planche-vol-plan='3']");
  check("la scène devient le plan 3, avec le badge « Scène »", ((await ligne3.textContent()) ?? "").includes("Vue jardin") && (await ligne3.locator("[data-planche-vol-badge-scene]").count()) === 1 && (await ligne3.getAttribute("class"))?.includes("est-courant"), (await ligne3.textContent()) ?? "");
  check("rien n'est écrit dans la Planche avant « Accepter »", (await modele()).annotations?.planDeVol === undefined);
  await ajouter.click();
  await liste.waitFor();
  check("rouverte, la liste dit « déjà dans le parcours (plan 3) »", (await boutonPerspective.getAttribute("data-etat")) === "deja" && ((await boutonPerspective.textContent()) ?? "").includes("déjà dans le parcours (plan 3)"), (await boutonPerspective.textContent()) ?? "");
  await page.keyboard.press("Escape");
  await liste.waitFor({ state: "detached" });
  check("Échap ferme la liste", true);

  // --- Recalculer avec une scène ajoutée : confirmation en ligne, Annuler garde le parcours ---------------------------
  const recalculer = panneau.locator(".planche-plan-de-vol-barre [data-planche-commande='recalculer-plan-de-vol']");
  await recalculer.click();
  const confirmation = panneau.locator("[data-planche-vol-recalcul-confirmation]");
  await confirmation.waitFor();
  check(
    "Recalculer : confirmation en ligne « Recalculer retire 1 scène ajoutée », Confirmer et Annuler",
    ((await confirmation.locator("p").textContent()) ?? "") === "Recalculer retire 1 scène ajoutée" &&
      ((await confirmation.locator("[data-planche-vol-recalcul-confirmer]").textContent()) ?? "").trim() === "Confirmer" &&
      ((await confirmation.locator("[data-planche-vol-recalcul-annuler]").textContent()) ?? "").trim() === "Annuler",
    (await confirmation.textContent()) ?? "",
  );
  check("la confirmation ouverte ne change pas le parcours", (await panneau.locator("[data-planche-vol-plan]").count()) === 4);
  await confirmation.locator("[data-planche-vol-recalcul-annuler]").click();
  await confirmation.waitFor({ state: "detached" });
  check("Annuler : la scène ajoutée reste le plan 3", (await panneau.locator("[data-planche-vol-plan]").count()) === 4 && ((await ligne3.textContent()) ?? "").includes("Vue jardin"), (await ligne3.textContent()) ?? "");

  // --- Monter, puis Retirer « Vue d'ensemble » -------------------------------------------------------------------------
  await ligne3.locator("[data-planche-commande='monter-plan-vol']").click();
  await page.waitForFunction(() => document.querySelector("[data-planche-vol-plan='2']")?.textContent?.includes("Vue jardin"));
  check("Monter : la scène passe au plan 2", (await panneau.locator("[data-planche-vol-plan='2']").getAttribute("class"))?.includes("est-courant") ?? false);
  await panneau.locator("[data-planche-vol-plan='1'] > button").click();
  await page.waitForFunction(() => document.querySelector("[data-planche-vol-plan='1']")?.classList.contains("est-courant"));
  check("premier plan : Monter grisé", await panneau.locator("[data-planche-vol-plan='1'] [data-planche-commande='monter-plan-vol']").isDisabled());
  await panneau.locator("[data-planche-vol-plan='4'] > button").click();
  await page.waitForFunction(() => document.querySelector("[data-planche-vol-plan='4']")?.classList.contains("est-courant"));
  check("dernier plan : Descendre grisé", await panneau.locator("[data-planche-vol-plan='4'] [data-planche-commande='descendre-plan-vol']").isDisabled());
  await panneau.locator("[data-planche-vol-plan='4'] [data-planche-commande='retirer-plan-vol']").click();
  await page.waitForFunction(() => document.querySelectorAll("[data-planche-vol-plan]").length === 3);
  const textes = await panneau.locator("[data-planche-vol-plan]").allTextContents();
  check("Retirer : « Vue d'ensemble » enlevée", textes[0]?.includes("Arrivée") && textes[1]?.includes("Vue jardin") && textes[2]?.includes("Séjour"), textes.join(" | "));
  await page.screenshot({ path: `${OUT}/2-parcours.png` });

  // --- Accepter : un pas -----------------------------------------------------------------------------------------------
  const pas0 = await pas();
  await panneau.locator("[data-planche-commande='accepter-plan-de-vol']").click();
  await page.waitForFunction(() => (window.fadiPlanche.modele().annotations?.planDeVol?.plans.length ?? 0) === 3);
  const plan = (await modele()).annotations.planDeVol;
  check(
    "Accepter : arrivée, scène, local écrits en un pas ; la scène est citée par son identifiant",
    (await pas()) === pas0 + 1 && plan.plans.map((p) => p.nature).join(",") === "arrivee,scene,local" && plan.plans[1].ref === perspective.id,
    JSON.stringify(plan.plans.map((p) => [p.nature, p.ref ?? ""])),
  );

  // --- Rechargement, puis lecteur ----------------------------------------------------------------------------------------
  await attendreSynchroAuRepos(page);
  await page.reload();
  await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
  await page.waitForFunction(() => (window.fadiPlanche?.modele().annotations?.planDeVol?.plans ?? []).map((p) => p.nature).join(",") === "arrivee,scene,local");
  check("après rechargement : le parcours est relu", true);
  await troisTemps("a", "lire-presentation");
  const lecteur = page.locator("[data-planche-lecteur]");
  await page.locator("[data-planche-lecteur='pret']").waitFor();
  await lecteur.locator("[data-planche-lecteur-suivant]").click();
  await page.locator("[data-planche-lecteur-plan='2']").waitFor();
  check("lecteur : le plan 2 porte le nom de la scène", ((await lecteur.locator(".planche-lecteur-scene h2").textContent()) ?? "") === "Vue jardin", (await lecteur.locator(".planche-lecteur-scene h2").textContent()) ?? "");
  await page.screenshot({ path: `${OUT}/3-lecteur.png` });
  await page.keyboard.press("Escape");
  await lecteur.waitFor({ state: "detached" });
  check("aucune erreur JavaScript (français, ordinateur)", erreurs.length === 0, erreurs.join(" | "));
  await attendreSynchroAuRepos(page);
  await page.close();

  // --- Anglais, téléphone 390 × 844 -------------------------------------------------------------------------------------
  const tel = await context.newPage();
  tel.setDefaultTimeout(30000);
  tel.on("pageerror", (e) => erreurs.push(e.message));
  await tel.addInitScript(() => localStorage.setItem("fadi.langue", "en"));
  await tel.setViewportSize({ width: 390, height: 844 });
  await tel.goto(`${BASE}/sandbox`);
  await tel.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
  await tel.waitForFunction(() => (window.fadiPlanche?.modele().annotations?.planDeVol?.plans.length ?? 0) === 3);
  await tel.locator("[data-planche-vue]").focus();
  await tel.keyboard.press("Control+Shift+Space");
  await tel.keyboard.press("Shift+M");
  await tel.locator("[data-planche-deux-temps-commande='plan-de-vol']").waitFor();
  await tel.keyboard.press("f");
  const panneauEn = tel.locator("[data-planche-panneau='plan-de-vol']");
  await panneauEn.waitFor();
  await tel.waitForFunction(() => document.querySelectorAll("[data-planche-vol-plan]").length === 3);
  check("anglais : badge « Scene » sur le plan 2", ((await panneauEn.locator("[data-planche-vol-plan='2'] [data-planche-vol-badge-scene]").textContent()) ?? "").trim() === "Scene");
  await panneauEn.locator(".planche-plan-de-vol-barre [data-planche-commande='ajouter-scene-vol']").click();
  const listeEn = tel.locator("[data-planche-vol-ajout]");
  await listeEn.waitFor();
  const texteEn = (await listeEn.textContent()) ?? "";
  check("anglais : liste traduite, scène parallèle refusée avec son motif", texteEn.includes("Add a scene at the start of the path") && texteEn.includes("parallel projection: cannot join the flight") && texteEn.includes("already in the path"), texteEn);
  const cadre = await listeEn.boundingBox();
  check("téléphone : la liste tient dans l'écran", !!cadre && cadre.x >= 0 && cadre.x + cadre.width <= 391, JSON.stringify(cadre));
  await tel.screenshot({ path: `${OUT}/4-telephone-en.png` });
  await tel.keyboard.press("Escape");
  await listeEn.waitFor({ state: "detached" });
  await panneauEn.locator(".planche-plan-de-vol-barre [data-planche-commande='recalculer-plan-de-vol']").click();
  const confirmationEn = panneauEn.locator("[data-planche-vol-recalcul-confirmation]");
  await confirmationEn.waitFor();
  check(
    "anglais : confirmation « Recalculating removes 1 added scene », Confirm et Cancel",
    ((await confirmationEn.locator("p").textContent()) ?? "") === "Recalculating removes 1 added scene" &&
      ((await confirmationEn.locator("[data-planche-vol-recalcul-confirmer]").textContent()) ?? "").trim() === "Confirm" &&
      ((await confirmationEn.locator("[data-planche-vol-recalcul-annuler]").textContent()) ?? "").trim() === "Cancel",
    (await confirmationEn.textContent()) ?? "",
  );
  await confirmationEn.locator("[data-planche-vol-recalcul-annuler]").click();
  await confirmationEn.waitFor({ state: "detached" });
  check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
  check("compte jetable supprimé", await supprimerCompte(tel));
} catch (e) {
  check("déroulé de la recette", false, e instanceof Error ? e.message : String(e));
  const p = context.pages().at(-1);
  if (p) await supprimerCompte(p);
} finally {
  await browser.close();
}
if (echecs > 0) {
  console.error(`${echecs} contrôle(s) en échec`);
  process.exit(1);
}
console.log("Recette du designer de présentation : tous les contrôles passent.");
