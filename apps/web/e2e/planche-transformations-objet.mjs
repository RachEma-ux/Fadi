/** F05.4 — vraie Planche : XYZ, G/H et barre Déplacer. */
import { readFileSync } from "node:fs";
// Recette autonome, sans compte ni réseau. La vraie Planche est montée dans une page éphémère.
// CHROMIUM_PATH=/usr/bin/chromium node apps/web/e2e/planche-transformations-objet.mjs
import { build } from "esbuild";
import { chromium } from "playwright";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { deplierInfo } from "./lib-info-entite.mjs";
import { sectionsOuvertes } from "./lib-sections.mjs";

const { outputFiles } = await build({
  absWorkingDir: fileURLToPath(new URL("../", import.meta.url)),
  stdin: {
    resolveDir: fileURLToPath(new URL("../src/", import.meta.url)),
    loader: "tsx",
    contents: `
    import { createRoot } from "react-dom/client";
    import SandboxPlanche from "./modules/sandbox/SandboxPlanche";
    import "./modules/sandbox/sandbox.css";
    import { LANGUE } from "./lib/i18n";
    import { Traducteur } from "./lib/i18n/traduire";
    import { demarrerTraductionDom } from "./lib/i18n/dom";
    import en from "./lib/i18n/en.json";
    if (LANGUE === "en") demarrerTraductionDom(new Traducteur(en));
    createRoot(document.querySelector("#root")).render(<SandboxPlanche/>);
  `,
  },
  external: ["node:module"],
  plugins: [
    {
      name: "assets",
      setup(b) {
        b.onLoad({ filter: /.*/ }, (args) =>
          args.suffix === "?url" ? { contents: readFileSync(args.path), loader: "file" } : undefined,
        );
      },
    },
  ],
  jsx: "automatic",
  outfile: "recette.js",
  format: "esm",
  bundle: true,
  write: false,
  define: { "process.env.NODE_ENV": '"production"' },
});
const modele = JSON.parse(readFileSync(new URL("./donnees/planche-transformations-objet.json", import.meta.url), "utf8"));
// Témoin synthétique plus précis que l'affichage à six décimales.
const yInitial = 2.123456789;
modele.racine.occurrences.o7.transformation[7] = yInitial;
const ecarts = [];
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ["--enable-unsafe-swiftshader"] });
try {
  for (const [width, langue] of [
    [1280, "fr"],
    [390, "en"],
  ]) {
    const page = await sectionsOuvertes(browser.newPage({ viewport: { width, height: 844 } }));
    const erreurs = [];
    page.on("pageerror", (e) => {
      console.error(e.message);
      erreurs.push(e.message);
    });
    await page.addInitScript((l) => localStorage.setItem("fadi.langue", l), langue);
    page.setDefaultTimeout(45000);
    await page.route("**/*", (route) => {
      const path = new URL(route.request().url()).pathname;
      if (path === "/")
        return route.fulfill({
          contentType: "text/html",
          body: '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><style>*{box-sizing:border-box}body{margin:0;font:14px Arial}</style><link rel="stylesheet" href="/recette.css"><div id="root"></div><script type="module" src="/recette.js"></script>',
        });
      const fichier = outputFiles.find((f) => f.path.endsWith(path));
      if (fichier)
        return route.fulfill({
          body: fichier.text,
          contentType: path.endsWith(".css") ? "text/css" : "application/javascript",
        });
      return route.fulfill({ status: 404, body: "{}" });
    });
    await page.goto("http://localhost/");
    await page.waitForFunction(() => !!window.fadiPlanche);
    // Brouillon de la page écrit avant de semer (sinon il écrase la graine) ; page autonome sans serveur : seule
    // l'écriture locale est attendue.
    await page.waitForFunction(() => document.querySelector("[data-planche-brouillon][data-sauvegarde]")?.getAttribute("data-sauvegarde") === "enregistre");
    await page.evaluate(
      (v) =>
        new Promise((oui, non) => {
          const r = indexedDB.open("fadi-local");
          r.onerror = () => non(r.error);
          r.onsuccess = () => {
            const tx = r.result.transaction("keyValue", "readwrite");
            tx.objectStore("keyValue").put({
              key: "sandbox-planche-brouillon",
              value: JSON.stringify({ format: "sandbox-planche-brouillon/1", modele: v }),
              updatedAt: new Date().toISOString(),
            });
            tx.oncomplete = () => {
              r.result.close();
              oui(null);
            };
            tx.onerror = () => non(tx.error);
          };
        }),
      modele,
    );
    await page.reload();
    await page.waitForFunction(() => !!window.fadiPlanche?.modele().racine.occurrences.o7);
    const ouvrir = (nom) => page.locator(`[data-planche-panneau-icone='${nom}']`).click();
    const selectionner = async (id) => {
      await ouvrir("navigateur");
      await page.locator(`[data-planche-navigateur-objet='${id}'] .planche-ligne-choix`).click();
      await ouvrir("info-entite");
    };
    const pas = () => page.evaluate(() => window.fadiPlanche.pas());
    const vue = page.locator("[data-planche-vue]");
    await selectionner("o7");
    const form = page.locator("[data-planche-transformation-objet]");
    const axe = (k) => form.locator(`[data-planche-transformation-axe='${k}']`);
    await deplierInfo(page, "position");
    await form.waitFor();
    let p = await pas();
    assert.equal(await form.locator("button").innerText(), langue === "fr" ? "Appliquer la position" : "Apply position");
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    assert.ok(await form.evaluate((el) => el.scrollWidth <= el.clientWidth + 1));
    const geometrie = await form.evaluate(el => {
      const axes = [...el.querySelectorAll("input")];
      return {
        lisible: axes.every(a => {
          const ctx=document.createElement("canvas").getContext("2d");
          const style=getComputedStyle(a);ctx.font=style.font;
          const largeur=a.clientWidth-parseFloat(style.paddingLeft)-parseFloat(style.paddingRight);
          return a.scrollWidth<=a.clientWidth && ctx.measureText(a.value).width+2<=largeur;
        }),
        // Grand écran : trois champs sur une ligne, le nom au-dessus. Téléphone : un champ par ligne, le nom à gauche.
        ligne: new Set(axes.map(a => a.getBoundingClientRect().top)).size === (innerWidth > 760 ? 1 : 3),
        dessus: axes.every(a => {
          const l = a.closest("label").getBoundingClientRect(), c = a.getBoundingClientRect();
          return innerWidth > 760 ? l.top < c.top : l.left < c.left;
        }),
        unite: axes.every(a => a.nextElementSibling?.textContent === "m"),
        millimetre: axes.every(a => /^-?\d+([.,]\d{1,3})?$/.test(a.value)),
        hauteur: Math.min(...[...el.querySelectorAll("button, input, select")].map(a => a.offsetHeight)),
      };
    });
    if (!geometrie.lisible || !geometrie.ligne || !geometrie.dessus || !geometrie.unite || !geometrie.millimetre || geometrie.hauteur < 44) ecarts.push({width,geometrie});
    const rotation = await page.locator("[data-planche-transformation-rotation]").innerText();
    if (rotation.split("°").length !== 4) ecarts.push({width,rotation});
    await axe("x").fill("abc");
    await form.locator("button").click();
    await form.locator('[role="status"]').waitFor();
    assert.equal(await pas(), p);
    await form.locator("[data-planche-transformation-repere]").selectOption("parent");
    assert.equal(await pas(), p);
    assert.equal(await axe("x").inputValue(), "1");
    await axe("x").fill("3500 mm");
    await axe("z").fill(langue === "fr" ? "-1,25" : "-1.25");
    await form.locator("[data-planche-transformation-appliquer]").click();
    await page.waitForFunction(() => window.fadiPlanche.modele().racine.occurrences.o7.transformation[3] === 3.5);
    assert.equal(await pas(), ++p);
    const yLu = await page.evaluate(()=>window.fadiPlanche.modele().racine.occurrences.o7.transformation[7]);
    if (yLu !== yInitial) ecarts.push({width,yInitial,yLu});
    const raccourci = async (k) => {
      await vue.focus();
      await page.keyboard.press("Control+Shift+Space");
      await page.keyboard.press("Shift+Q");
      await page.keyboard.press(k);
    };
    await raccourci("h");
    await page.waitForFunction(() => Math.abs(window.fadiPlanche.modele().racine.occurrences.o7.transformation[1]) < 1e-7);
    assert.equal(await pas(), ++p);
    await raccourci("g");
    await page.waitForFunction(
      () => Math.abs(window.fadiPlanche.modele().racine.occurrences.o7.transformation[5] - 1) < 1e-7,
    );
    assert.equal(await pas(), ++p);
    const a = await page.evaluate(() => window.fadiPlanche.modele().racine.occurrences.o7.transformation);
    assert.deepEqual([a[3], a[7], a[11]], [3.5, yLu, -1.25]);
    await ouvrir("info-entite");
    await vue.focus();
    await page.keyboard.press("m");
    const option = page.locator('[data-planche-option="pas-objet"] select');
    await page.locator('[data-planche-option="pas-objet"]').waitFor();
    if (await option.count() !== 1) {
      ecarts.push({width,selecteur:"absent"});
      await page.close();
      continue;
    }
    assert.equal(await option.getAttribute("aria-label"), langue === "fr" ? "Pas de déplacement" : "Move increment");
    await option.selectOption("32-mm");
    assert.equal(await option.inputValue(), "32-mm");
    await option.selectOption("100-mm");
    assert.equal(await option.inputValue(), "100-mm");
    assert.ok(await option.locator('option[value="panneau"]').isDisabled());
    const box = await vue.locator("canvas").first().boundingBox();
    const x = box.x + box.width * 0.45,
      y = box.y + box.height * 0.56;
    await page.mouse.click(x, y);
    await page.waitForFunction(() => window.fadiPlanche.etatOutil()?.etape === 2);
    await page.keyboard.press("ArrowRight");
    await page.mouse.move(x + 82, y);
    await page.waitForFunction(() => {
      const e = window.fadiPlanche.etatOutil();
      return Math.abs(e.inference.point.x - e.base.x) > 0.05;
    });
    const delta = await page.evaluate(() => {
      const e = window.fadiPlanche.etatOutil();
      return Math.round((e.inference.point.x - e.base.x) * 10) / 10;
    });
    const mesure = page.locator("[data-planche-mesures]");
    await page.waitForFunction((distance) => {
      const texte = document.querySelector("[data-planche-mesures]").value.replace(",", ".");
      return Number.parseFloat(texte.replace(/^[^0-9]*/, "")) === Math.abs(distance);
    }, delta);
    assert.match(await mesure.inputValue(), /m$/);
    await page.mouse.click(x + 82, y);
    await page.waitForFunction((n) => window.fadiPlanche.pas() === n, ++p);
    const apres = await page.evaluate(() => window.fadiPlanche.modele().racine.occurrences.o7.transformation);
    assert.ok(Math.abs(apres[3] - a[3] - delta) < 1e-7);
    assert.deepEqual([apres[7], apres[11]], [a[7], a[11]]);
    await page.keyboard.press("Escape");
    await page.keyboard.press("Control+z");
    await page.waitForFunction(() => window.fadiPlanche.modele().racine.occurrences.o7.transformation[3] === 3.5);
    assert.deepEqual(erreurs, []);
    console.log(width, langue, "F05.4 : refus, repère, XYZ avec unités, H/G, aperçu, pose et annulation.");

    await page.close();
  }
  assert.deepEqual(ecarts, []);
} finally {
  await browser.close();
}
