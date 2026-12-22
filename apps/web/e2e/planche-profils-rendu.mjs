/**
 * A13 — profils de rendu. Matrice FR/EN à 1440/390 px et retour au même PNG CAO.
 * Le cas de présentation reprend le plan de vol C2 et vérifie le retour sans recréer le lecteur.
 * BASE_URL=http://localhost:3001 node apps/web/e2e/planche-profils-rendu.mjs
 */
import { strict as assert } from "node:assert";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { chromium, devices } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-profils-rendu";
const ID = "profils-rendu";
const libelles = {
  fr: { titre: "Profils de rendu", groupe: "Matières et rendu", technique: "Technique", analytique: "Analytique", architectural: "Architectural", cinematique: "Cinématique", retour: "Revenir à Technique", indisponible: "Plan de vol indisponible", fermer: "Fermer", styleChoisi: "Profil Technique rétabli : Architectural impose son propre style." },
  en: { titre: "Rendering profiles", groupe: "Materials and rendering", technique: "Technical", analytique: "Analytical", architectural: "Architectural", cinematique: "Cinematic", retour: "Return to Technical", indisponible: "Flight path unavailable", fermer: "Close", styleChoisi: "Back to Technical: Architectural applies its own style." },
};

mkdirSync(OUT, { recursive: true });
const navigateur = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
const rapport = [];

async function ouvrirMenu(page, entree) {
  await page.locator("[data-planche-menu-ouvrir]").click();
  const item = page.locator('[data-planche-menu-item="' + entree + '"]');
  await item.click();
}

async function basculerExtension(page, active) {
  await ouvrirMenu(page, "extensions");
  const interrupteur = page.locator('[data-planche-extension-interrupteur="' + ID + '"]');
  await interrupteur.waitFor();
  const etat = await interrupteur.getAttribute("aria-checked");
  assert.equal(etat, String(!active), "Le réglage précédent du compte est visible");
  await interrupteur.click();
  await page.locator('[data-planche-extension-interrupteur="' + ID + '"][aria-checked="' + active + '"]').waitFor();
}

async function pngCao(page) {
  const [fichier] = await Promise.all([page.waitForEvent("download"), ouvrirMenu(page, "png")]);
  return readFileSync(await fichier.path());
}

/** Compare deux PNG sans laisser `assert` calculer la différence octet par octet : elle épuise la mémoire. */
function memePng(obtenu, attendu, message) {
  if (obtenu.equals(attendu)) return;
  writeFileSync(join(OUT, "ecart-attendu.png"), attendu);
  writeFileSync(join(OUT, "ecart-obtenu.png"), obtenu);
  assert.fail(message + " (images gardées : ecart-attendu.png et ecart-obtenu.png)");
}

async function cadrage(page) {
  return page.evaluate(() => ({
    camera: window.fadiPlanche.camera(),
    selection: window.fadiPlanche.selection(),
    options: window.fadiPlanche.options(),
    pas: window.fadiPlanche.pas(),
    modele: window.fadiPlanche.modele(),
  }));
}

async function commande(page, lettre) {
  await page.locator("[data-planche-vue]").focus();
  await page.keyboard.press("Control+Shift+Space");
  await page.keyboard.press("Shift+M");
  await page.keyboard.press(lettre);
}

async function dessiner(page) {
  const vue = page.locator("[data-planche-vue]");
  const canvas = vue.locator("canvas").first();
  await canvas.waitFor({ timeout: 60000 });
  await page.waitForFunction(() => !!window.fadiPlanche);
  await vue.focus();
  await page.keyboard.press("r");
  const boite = await canvas.boundingBox();
  assert.ok(boite);
  const x = boite.x + boite.width * 0.4;
  const y = boite.y + boite.height * 0.5;
  await page.mouse.move(x, y, { steps: 4 });
  await page.mouse.click(x, y);
  await page.mouse.move(x + 52, y + 22, { steps: 4 });
  await page.keyboard.type("6;4");
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().racine.faces).length === 1);
  await page.keyboard.press("Space");
  await page.keyboard.press("Control+a");
}

/** Cadence de présentation du navigateur, mesurée indépendamment du temps CPU de rendu. */
const cadence = (page) => page.evaluate(() => new Promise((resolve) => {
  let images = 0;
  requestAnimationFrame((depart) => {
    const image = (instant) => {
      images++;
      const duree = instant - depart;
      if (duree >= 2000) resolve(images * 1000 / duree);
      else requestAnimationFrame(image);
    };
    requestAnimationFrame(image);
  });
}));

async function verifierC2(page, mots, mobile) {
  await page.keyboard.press("Control+Shift+D");
  await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.locaux ?? {}).length === 1);
  await page.keyboard.press("Escape");
  await commande(page, "f");
  const vol = page.locator('[data-planche-panneau="plan-de-vol"]');
  await vol.locator('[data-planche-commande="accepter-plan-de-vol"]').click();
  await page.waitForFunction(() => (window.fadiPlanche.modele().annotations?.planDeVol?.plans.length ?? 0) > 0);
  const avant = await cadrage(page);

  await commande(page, "Shift+J");
  const enEdition = page.locator("[data-planche-profils]").getByRole("dialog", { name: mots.titre });
  await enEdition.getByRole("radio", { name: mots.cinematique }).click(); // le choix ouvre le lecteur : le sélecteur d’édition disparaît, pas d’état coché à attendre
  const lecteur = page.locator('[data-planche-lecteur="pret"]');
  await lecteur.waitFor();
  const profil = lecteur.locator("[data-planche-profils]");
  const canvas = lecteur.locator("canvas.planche-lecteur-rendu");
  const camera = () => lecteur.getAttribute("data-planche-lecteur-camera");
  await page.waitForFunction(() => !!document.querySelector("[data-planche-lecteur-camera]"));
  assert.equal(await profil.getAttribute("data-planche-profil"), "cinematique");
  const cadenceCinematique = await cadence(page);
  const version = await lecteur.getAttribute("data-planche-lecteur-version");
  if (mobile) assert.equal(version, "allegee");
  const debut = await camera();
  const canevasInitial = await canvas.elementHandle();
  assert.ok(canevasInitial);
  await profil.getByRole("button").click();
  await profil.getByRole("radio", { name: mots.architectural }).check();
  await page.waitForFunction(() => {
    const el = document.querySelector("[data-planche-lecteur-effets]");
    return el && !/\b(halo|grain)\b/.test(el.getAttribute("data-planche-lecteur-effets") ?? "");
  });
  const cadenceArchitecturale = await cadence(page);
  await profil.getByRole("button", { name: mots.retour }).click();
  assert.equal(await profil.getAttribute("data-planche-profil"), "technique");
  assert.equal(await camera(), debut);
  const versionApres = await lecteur.getAttribute("data-planche-lecteur-version");
  if (versionApres === version) assert.ok(await canvas.evaluate((element, avant) => element === avant, canevasInitial));
  else assert.deepEqual([version, versionApres], ["complete", "allegee"]);
  await canevasInitial.dispose();
  assert.equal(await lecteur.getAttribute("data-planche-lecteur-mouvement"), "reduit");
  await lecteur.locator("[data-planche-lecteur-quitter]").click();
  await lecteur.waitFor({ state: "detached" });
  assert.deepEqual(await cadrage(page), avant);
  return { version, versionApres, cadenceCinematique, cadenceArchitecturale };
}

try {
  for (const langue of ["fr", "en"]) {
    for (const largeur of [1440, 390]) {
      const mobile = largeur === 390;
      const contexte = await navigateur.newContext({
        ...(mobile ? devices["Pixel 7"] : {}),
        viewport: { width: largeur, height: mobile ? 844 : 900 },
        locale: langue === "fr" ? "fr-CH" : "en-GB",
        reducedMotion: "reduce",
      });
      try {
        const mots = libelles[langue];
        const page = await contexte.newPage();
        page.setDefaultTimeout(30000);
        const erreurs = [];
        page.on("pageerror", (e) => erreurs.push(e.message));
        page.on("filechooser", () => {});
        await page.goto(BASE + "/inscription");
        if (langue === "en") await page.locator("[data-choix-langue]").selectOption("en");
        await page.waitForFunction((l) => document.documentElement.lang === l, langue);
        await inscrireDansLaPage(page, "profils-rendu-" + langue + "-" + largeur + "-" + Date.now() + "@example.com",
          "planche-profils-rendu-ci-123", BASE, { dejaSurLaPage: true });
        await page.waitForURL(/\/(accueil|projets)$/);
        await page.goto(BASE + "/sandbox");
        await dessiner(page);
        const selecteur = page.locator("[data-planche-profils]");
        assert.equal(await selecteur.count(), 0, "Extension désactivée au premier affichage");

        // En filaire, le profil Architectural doit passer à l'affichage des matières sans changer les réglages CAO.
        if (!mobile) {
          await page.locator('[data-planche-menu-bandeau="affichage"]').click();
          await page.locator('[data-planche-menu-bandeau-entree="mode-filaire"]').click();
          await page.waitForFunction(() => window.fadiPlanche.options().modeFace === "filaire");
        }
        const avant = await cadrage(page);
        const pngAvant = await pngCao(page);
        await basculerExtension(page, true);
        await page.screenshot({ path: join(OUT, langue + "-" + largeur + "-menu.png") });
        await page.locator("[data-planche-extensions-fermer]").click();
        memePng(await pngCao(page), pngAvant, "Le profil initial conserve les pixels de la CAO");

        // Liste Outils : bouton « Outils » de la barre du haut, ou loupe quand la Planche n’a pas de barre du haut.
        const outils = page.locator("[data-planche-outils-bouton], [data-planche-loupe-bouton]").first();
        await outils.click();
        await page.getByRole("menuitem", { name: mots.groupe, exact: true }).click();
        const lanceur = page.locator('[data-outils-commande="' + ID + '"]');
        await lanceur.locator('[data-picto="tabler:filters"]').waitFor({ state: "attached" });
        await lanceur.click();

        const panneau = selecteur.getByRole("dialog", { name: mots.titre });
        const technique = panneau.getByRole("radio", { name: mots.technique });
        assert.ok(await technique.isChecked());
        const panneauRect = await panneau.boundingBox();
        assert.ok(panneauRect && panneauRect.x >= 0 && panneauRect.x + panneauRect.width <= largeur);
        assert.ok(await panneau.getByRole("radio", { name: mots.cinematique }).isDisabled());
        assert.ok(await panneau.getByText(mots.indisponible).isVisible());
        await technique.press("ArrowDown");
        assert.ok(await panneau.getByRole("radio", { name: mots.analytique }).isChecked());
        memePng(await pngCao(page), pngAvant, "Une analyse absente conserve la vue technique");
        await panneau.getByRole("radio", { name: mots.architectural }).check();
        assert.equal(await selecteur.getAttribute("data-planche-profil"), "architectural");
        await page.screenshot({ path: join(OUT, langue + "-" + largeur + "-vue.png") });
        if (!mobile) assert.ok(!(await pngCao(page)).equals(pngAvant), "Les faces et matières sont visibles en Architectural");
        await panneau.getByRole("button", { name: mots.retour }).click();
        await panneau.waitFor({ state: "detached" });
        assert.equal(await selecteur.getAttribute("data-planche-profil"), "technique");
        assert.deepEqual(await cadrage(page), avant);
        memePng(await pngCao(page), pngAvant, "Le retour restitue le PNG CAO initial");
        await page.screenshot({ path: join(OUT, langue + "-" + largeur + "-retour.png") });

        if (!mobile) {
          await commande(page, "Shift+J");
          await panneau.waitFor();
          await page.keyboard.press("Escape");
          assert.ok(await page.locator("[data-planche-vue]").evaluate((vue) => vue.ownerDocument.activeElement === vue));
        }
        await selecteur.getByRole("button").click();
        await panneau.getByRole("radio", { name: mots.architectural }).check();
        if (!mobile) {
          // Un style choisi sous un profil qui impose le sien : retour à Technique, dit à côté de la pastille.
          await panneau.getByRole("button", { name: mots.fermer, exact: true }).click();
          await page.locator('[data-planche-menu-bandeau="affichage"]').click();
          await page.locator('[data-planche-menu-bandeau-entree="mode-filaire"]').click();
          await page.locator('[data-planche-profil="technique"]').waitFor();
          assert.ok(await page.getByText(mots.styleChoisi).first().isVisible(), "Le retour au profil Technique est dit");
          await page.keyboard.press("Escape");
          memePng(await pngCao(page), pngAvant, "Le style choisi est celui de l'image");
          await selecteur.getByRole("button").click();
          await panneau.getByRole("radio", { name: mots.architectural }).check();
        }
        await basculerExtension(page, false);
        await selecteur.waitFor({ state: "detached" });
        await page.locator("[data-planche-extensions-fermer]").click();
        memePng(await pngCao(page), pngAvant, "Désactiver l'extension restitue le rendu technique");
        let c2;
        if ((langue === "fr" && !mobile) || (langue === "en" && mobile)) {
          await basculerExtension(page, true);
          await page.locator("[data-planche-extensions-fermer]").click();
          c2 = await verifierC2(page, mots, mobile);
        }
        assert.deepEqual(erreurs, [], "Aucune erreur JavaScript");
        rapport.push({ langue, largeur, navigateur: navigateur.version(), largeurPanneau: panneauRect.width, c2 });
        console.log("A13", langue, largeur, "menu, profils, PNG de référence et retour vérifiés");
      } finally {
        await contexte.close();
      }
    }
  }
  writeFileSync(join(OUT, "rapport.json"), JSON.stringify(rapport, null, 2) + "\n");
} finally {
  await navigateur.close();
}
