/** F11.7 : placement de la saisie des jeux sur la vraie Planche, sans compte ni serveur.
 * CHROMIUM_PATH=/usr/bin/chromium node apps/web/e2e/planche-jeux-voisins-placement.mjs
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { chromium } from "playwright";

const scene = JSON.parse(readFileSync(
  new URL("../../../packages/sandbox-planche-model/src/fixtures/planche-f11-7-jeux.json", import.meta.url), "utf8",
));
const profils = [[1440, 940], [1280, 844], [1024, 768], [960, 844], [900, 844], [820, 844], [761, 700]];

// Même cascade que dans l'application, y compris les dimensions des boutons et les libellés anglais.
const { outputFiles } = await build({
  stdin: {
    resolveDir: fileURLToPath(new URL("../src/", import.meta.url)),
    loader: "tsx",
    contents: `
      import { createRoot } from "react-dom/client";
      import "./style.css";
      import "./modules/accueil/accueil.css";
      import SandboxPlanche from "./modules/sandbox/SandboxPlanche";
      import { demarrerLangue } from "./lib/i18n/demarrer";
      await demarrerLangue();
      createRoot(document.querySelector("#root")).render(<SandboxPlanche/>);
    `,
  },
  bundle: true, write: false, format: "esm", jsx: "automatic", outfile: "recette.js",
  external: ["node:module"],
  define: { "process.env.NODE_ENV": '"production"' },
  plugins: [{
    name: "ressources",
    setup(b) {
      b.onLoad({ filter: /.*/ }, (a) =>
        a.suffix === "?url" ? { contents: readFileSync(a.path), loader: "file" } : undefined);
    },
  }],
});

async function charger(page, langue) {
  await page.addInitScript((l) => localStorage.setItem("fadi.langue", l), langue);
  await page.route("**/*", (route) => {
    const chemin = new URL(route.request().url()).pathname;
    if (chemin === "/") return route.fulfill({
      contentType: "text/html",
      body: '<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/recette.css"><div id="root"></div><script type="module" src="/recette.js"></script>',
    });
    const fichier = outputFiles.find((f) => f.path.endsWith(chemin));
    if (!fichier) return route.fulfill({ status: 404, body: "{}" });
    return route.fulfill({
      contentType: chemin.endsWith(".css") ? "text/css" : "application/javascript",
      body: fichier.text,
    });
  });
  await page.goto("http://localhost/");
  // Attendre la première écriture avant d'installer la scène dans le brouillon de cette page éphémère.
  await page.locator('[data-planche-brouillon][data-sauvegarde="enregistre"]').waitFor({ state: "attached" });
  await page.evaluate((modele) => new Promise((resolve, reject) => {
    const requete = indexedDB.open("fadi-local");
    requete.onerror = () => reject(requete.error);
    requete.onsuccess = () => {
      const db = requete.result;
      const tx = db.transaction("keyValue", "readwrite");
      tx.onabort = () => reject(tx.error);
      tx.oncomplete = () => resolve();
      tx.objectStore("keyValue").put({
        key: "sandbox-planche-brouillon",
        value: JSON.stringify({ format: "sandbox-planche-brouillon/1", modele }),
        updatedAt: new Date().toISOString(),
      });
      db.close();
    };
  }), scene.modele);
  await page.reload();
  await page.waitForFunction((id) => !!window.fadiPlanche?.modele().racine.occurrences[id], scene.cible);
  assert.equal(await page.locator("html").getAttribute("lang"), langue);
}

async function verifierCibles(page, etape) {
  const obstacles = await page.locator("[data-planche-jeux-voisins]").evaluate((zone) => {
    const groupe = zone.querySelector(".planche-jeu-saisie");
    const echecs = [];
    if (groupe.scrollWidth > groupe.clientWidth + 1 || groupe.getBoundingClientRect().top < zone.getBoundingClientRect().top)
      echecs.push("saisie hors cadre");
    for (const el of zone.querySelectorAll("button, input")) {
      const b = el.getBoundingClientRect();
      const cible = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2);
      if (!el.contains(cible)) echecs.push({
        commande: el.dataset.plancheJeuDirection || el.innerText || el.tagName,
        obstacle: cible?.closest("button")?.title || cible?.className || "hors cadre",
      });
    }
    return echecs;
  });
  assert.deepEqual(obstacles, [], etape);
}

async function verifier(page, repliee) {
  // La colonne s'ouvre pliée (icônes seules) : le profil « ouverte » la déplie.
  if (!repliee) {
    await page.locator(".planche-colonne").hover();
    await page.locator(".planche-colonne-bascule").click();
    await page.locator(".planche:not(.colonne-repliee)").waitFor();
  }
  assert.equal(await page.locator(".planche-colonne-bascule").getAttribute("aria-expanded"), String(!repliee));
  const lire = () => page.evaluate(() => ({ modele: window.fadiPlanche.modele(), pas: window.fadiPlanche.pas() }));
  const debut = await lire();
  await page.evaluate((id) => window.fadiPlanche.choisir([id]), scene.cible);
  const vue = page.locator("[data-planche-vue]");
  await vue.focus();
  await page.keyboard.press("Control+Shift+Space");
  await page.keyboard.press("Shift+q");
  await page.keyboard.press("z");
  const cote = (d) => page.locator(`[data-planche-jeu-direction="${d}"]`);
  await cote("x+").waitFor();
  assert.equal(await page.locator("[data-planche-jeu-direction]").count(), 6);
  assert.match(await cote("x+").innerText(), /3[,.]000 m/);
  await verifierCibles(page, "avant saisie");
  await cote("x+").click();

  const changerAxe = async () => {
    for (const d of ["y-", "z-", "x+"]) {
      await cote(d).click();
      assert.equal(await cote(d).getAttribute("aria-pressed"), "true");
    }
  };
  const saisie = page.locator("[data-planche-jeu-saisie]");
  const prevoir = page.locator("[data-planche-jeu-prevoir]");
  const confirmer = page.locator("[data-planche-jeu-confirmer]");
  await saisie.waitFor();
  await verifierCibles(page, "saisie ouverte");
  await changerAxe();
  await saisie.fill("10 m");
  await prevoir.click();
  await page.locator('[data-planche-jeu-refus="collision"]').waitFor();
  await verifierCibles(page, "après refus");
  assert.ok(await confirmer.isDisabled());
  assert.deepEqual(await lire(), debut);
  await changerAxe();
  await saisie.fill("1 m");
  await prevoir.click();
  assert.ok(await confirmer.isEnabled());
  assert.deepEqual(await lire(), debut);
  await confirmer.click();
  await page.waitForFunction((p) => window.fadiPlanche.pas() === p + 1, debut.pas);
  const fin = await lire();
  const x = (m) => m.racine.occurrences[scene.cible].transformation[3];
  assert.equal(x(fin.modele), x(debut.modele) + 2);
  await vue.focus();
  await page.keyboard.press("Control+z");
  await page.waitForFunction((p) => window.fadiPlanche.pas() === p, debut.pas);
  assert.deepEqual(await lire(), debut);
}

const navigateur = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ["--enable-unsafe-swiftshader"] });
try {
  for (const [width, height] of profils) {
    for (const langue of ["en", "fr"]) {
      for (const repliee of [false, true]) {
        const profil = `${width} × ${height}, ${langue}, colonne ${repliee ? "repliée" : "ouverte"}`;
        const page = await navigateur.newPage({ viewport: { width, height } });
        const erreurs = [];
        page.on("pageerror", (e) => erreurs.push(e.message));
        try {
          await charger(page, langue);
          await verifier(page, repliee);
          assert.deepEqual(erreurs, []);
          console.log("F11.7 validée", profil);
        } catch (cause) {
          throw new Error(profil, { cause });
        } finally {
          await page.close();
        }
      }
    }
  }
} finally {
  await navigateur.close();
}
