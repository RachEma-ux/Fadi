import { readFileSync } from "node:fs";
// Planche au téléphone : rangée de saisie sans recouvrement (aide, Maj, Ctrl, Alt, Mesures, OK), consigne sur une ligne
// au-dessus, langue et périphérique dans le menu ☰ « Réglages ». Recette autonome, sans compte ni réseau : la vraie Planche
// et les vrais styles, montés dans une page éphémère avec la marge de la page Sandbox. À 761 px, rien ne change.
// CHROMIUM_PATH=/usr/bin/chromium node apps/web/e2e/planche-barre-telephone.mjs
import { build } from "esbuild";
import { chromium } from "playwright";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";

const { outputFiles } = await build({
  absWorkingDir: fileURLToPath(new URL("../", import.meta.url)),
  stdin: { resolveDir: fileURLToPath(new URL("../src/", import.meta.url)), loader: "tsx", contents: `
    import { createRoot } from "react-dom/client";
    import "./style.css";
    import SandboxPlanche from "./modules/sandbox/SandboxPlanche";
    import "./modules/sandbox/sandbox.css";
    import { LANGUE } from "./lib/i18n";
    import { Traducteur } from "./lib/i18n/traduire";
    import { demarrerTraductionDom } from "./lib/i18n/dom";
    import en from "./lib/i18n/en.json";
    if (LANGUE === "en") demarrerTraductionDom(new Traducteur(en));
    createRoot(document.querySelector("#root")).render(<SandboxPlanche/>);
  ` },
  external: ["node:module"],
  plugins: [{ name: "assets", setup(b) { b.onLoad({ filter: /.*/ }, (args) => (args.suffix === "?url" ? { contents: readFileSync(args.path), loader: "file" } : undefined)); } }],
  loader: { ".woff2": "dataurl", ".woff": "dataurl", ".svg": "dataurl", ".png": "dataurl" },
  jsx: "automatic", outfile: "recette.js", format: "esm", bundle: true, write: false,
  define: { "process.env.NODE_ENV": '"production"' },
});

/** Éléments de la rangée de saisie qui se voient, avec leur cadre ; recouvrements deux à deux. */
const mesurer = () => {
  const q = (s) => document.querySelector(`.planche-pied ${s}`);
  const cadre = (e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, d: r.right, b: r.bottom, l: r.width, h: r.height }; };
  const noms = { aide: ".planche-saisie .canevas-bas .lien", maj: '[data-planche-mod="Maj"]', ctrl: '[data-planche-mod="Ctrl"]', alt: '[data-planche-mod="Alt"]', mesure: "[data-planche-mesures]", ok: ".planche-ok" };
  const vus = Object.entries(noms).map(([nom, s]) => [nom, q(s)]);
  // Listes déroulantes de la rangée comprises : c'est le périphérique qui passait sous Maj.
  document.querySelectorAll(".planche-pied .planche-saisie select").forEach((e, i) => vus.push([`liste ${i + 1}`, e]));
  const cadres = Object.fromEntries(vus.filter(([, e]) => e).map(([n, e]) => [n, cadre(e)]));
  const l = Object.entries(cadres), recouvrements = [];
  for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++) {
    const [a, A] = l[i], [b, B] = l[j];
    if (Math.min(A.d, B.d) - Math.max(A.x, B.x) > 0.5 && Math.min(A.b, B.b) - Math.max(A.y, B.y) > 0.5) recouvrements.push(`${a} × ${b}`);
  }
  const caches = l.filter(([, c]) => { const e = document.elementFromPoint(c.x + c.l / 2, c.y + c.h / 2); return !vus.some(([, v]) => v && (v === e || v.contains(e))); }).map(([n]) => n);
  const pied = cadre(document.querySelector(".planche-pied")), etat = document.querySelector("[data-planche-etat]"), s = getComputedStyle(etat);
  return { cadres, recouvrements, caches, pied, etat: { ...cadre(etat), coupe: s.textOverflow, blanc: s.whiteSpace, texte: etat.innerText.trim(), visible: document.elementFromPoint(cadre(etat).x + 8, cadre(etat).y + cadre(etat).h / 2)?.closest("[data-planche-etat]") === etat }, page: document.documentElement.scrollWidth - document.documentElement.clientWidth };
};

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ["--enable-unsafe-swiftshader"] });
try {
  for (const langue of ["fr", "en"]) for (const largeur of [320, 360, 390, 430, 761, 1280]) {
    const tel = largeur <= 760;
    const ctx = await browser.newContext({ viewport: { width: largeur, height: 780 }, ...(tel ? { hasTouch: true, isMobile: true } : {}) });
    const page = await ctx.newPage();
    const erreurs = [];
    page.on("pageerror", (e) => erreurs.push(e.message));
    await page.addInitScript((l) => localStorage.setItem("fadi.langue", l), langue);
    await page.route("**/*", (route) => {
      const path = new URL(route.request().url()).pathname;
      if (path === "/") return route.fulfill({ contentType: "text/html", body: `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/recette.css"><style>body{margin:0}#root{padding:14px}</style><div id="root"></div><script type="module" src="/recette.js"></script>` });
      const f = outputFiles.find((x) => x.path.endsWith(path));
      if (f) return route.fulfill({ body: f.text, contentType: path.endsWith(".css") ? "text/css" : "application/javascript" });
      return route.fulfill({ status: 404, body: "" });
    });
    await page.goto("http://localhost/");
    await page.waitForFunction(() => !!window.fadiPlanche);
    await page.locator("[data-planche-etat]").waitFor({ state: "attached" });
    const racine = page.locator("[data-sandbox-planche]");
    await racine.locator(".planche-pied").scrollIntoViewIfNeeded();
    if (!tel) {
      // À partir de 761 px : langue et périphérique restent dans la barre d'état, sans rubrique « Réglages ».
      assert.equal(await racine.locator(".planche-bas .canevas-bas select").count(), 2, `${largeur} : listes dans la barre d'état`);
      await racine.locator("[data-planche-menu-ouvrir]").click();
      assert.equal(await racine.locator('[data-planche-menu-item="reglages"]').count(), 0);
      assert.deepEqual(erreurs, []);
      await ctx.close();
      continue;
    }
    const m = await page.evaluate(mesurer);
    const la = `${largeur} ${langue}`;
    assert.deepEqual(m.recouvrements, [], `${la} : aucun recouvrement`);
    assert.deepEqual(m.caches, [], `${la} : rien n'est caché`);
    assert.deepEqual(Object.keys(m.cadres), ["aide", "maj", "ctrl", "alt", "mesure", "ok"], `${la} : la rangée ne porte que la saisie`);
    for (const [n, c] of Object.entries(m.cadres)) {
      assert.ok(c.h >= 43.9 && c.l >= (n === "mesure" ? 95.9 : 43.9), `${la} : ${n} fait ${c.l.toFixed(1)} × ${c.h.toFixed(1)}`);
      assert.ok(c.x >= m.pied.x - 0.5 && c.d <= m.pied.d + 0.5, `${la} : ${n} dans la barre`);
      if (largeur >= 360) assert.ok(Math.abs(c.y - m.cadres.aide.y) <= 1, `${la} : ${n} sur la même ligne`);
    }
    // Consigne : une ligne visible au-dessus de la rangée, coupée par des points de suspension.
    assert.ok(m.etat.visible && m.etat.texte.length > 10, `${la} : consigne visible`);
    assert.ok(m.etat.h <= 26 && m.etat.b <= m.cadres.aide.y + 0.5, `${la} : consigne sur une ligne, au-dessus`);
    assert.deepEqual([m.etat.coupe, m.etat.blanc], ["ellipsis", "nowrap"]);
    assert.ok(m.page <= 1, `${la} : la page ne déborde pas`);
    if (process.env.OUT) await page.screenshot({ path: `${process.env.OUT}/barre-${largeur}-${langue}.png` });

    // Saisie : le champ garde sa largeur quand on tape.
    await racine.locator("[data-planche-mesures]").fill("12,345");
    assert.deepEqual((await page.evaluate(mesurer)).recouvrements, []);
    await racine.locator("[data-planche-mesures]").fill("");
    assert.equal(await racine.locator("[data-planche-mesures]").evaluate((e) => getComputedStyle(e).fontSize), "16px", `${la} : police du champ (pas de zoom à la saisie)`);

    // Clavier qui réduit la fenêtre pendant la saisie : le champ et OK restent entiers et libres ; OK agit au premier appui.
    await racine.locator("[data-planche-mesures]").tap();
    await page.setViewportSize({ width: largeur, height: 430 });
    await racine.locator("[data-planche-mesures]").pressSequentially("1");
    const clavier = await page.evaluate(() => ["[data-planche-mesures]", ".planche-ok"].map((s) => {
      const e = document.querySelector(`.planche-pied ${s}`), r = e.getBoundingClientRect();
      return r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth && document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) === e;
    }));
    assert.deepEqual(clavier, [true, true], `${la} : champ et OK visibles, fenêtre de 430 px`);
    assert.deepEqual((await page.evaluate(mesurer)).recouvrements, []);
    if (process.env.OUT) await page.screenshot({ path: `${process.env.OUT}/clavier-${largeur}-${langue}.png` });
    await racine.locator("[data-planche-mesures]").fill("");
    await page.evaluate(() => { window.okTouche = 0; document.querySelector(".planche-pied .planche-ok").addEventListener("click", () => { window.okTouche++; }); });
    await racine.locator(".planche-ok").tap();
    assert.equal(await page.evaluate(() => window.okTouche), 1, `${la} : OK agit au premier appui`);
    await page.setViewportSize({ width: largeur, height: 780 });
    await racine.locator(".planche-pied").scrollIntoViewIfNeeded();

    // Langue et périphérique : menu ☰, rubrique « Réglages », libellés visibles, cibles de 44 px, effet gardé.
    await racine.locator("[data-planche-menu-ouvrir]").click();
    const entree = racine.locator('[data-planche-menu-item="reglages"]');
    assert.equal((await entree.innerText()).trim(), langue === "fr" ? "Réglages" : "Settings");
    assert.equal(await entree.locator("svg").count(), 2, "icône et chevron");
    await entree.click();
    const zone = racine.locator("[data-planche-menu-reglages]");
    await zone.scrollIntoViewIfNeeded();
    assert.deepEqual(await zone.locator("label > span").allInnerTexts(), langue === "fr" ? ["Langue de l'interface", "Périphérique de navigation"] : ["Interface language", "Navigation device"]);
    for (const h of await zone.locator("select").evaluateAll((l) => l.map((e) => e.getBoundingClientRect().height))) assert.ok(h >= 43.9, `liste de ${h} px`);
    if (process.env.OUT) await page.screenshot({ path: `${process.env.OUT}/reglages-${largeur}-${langue}.png` });
    await zone.locator("[data-nav-peripherique-rapide]").selectOption("trackpad");
    assert.equal(await zone.locator("[data-nav-peripherique-rapide]").inputValue(), "trackpad");
    assert.deepEqual(erreurs, []);
    console.log(la, "barre sans recouvrement, champ", m.cadres.mesure.l.toFixed(0), "px, consigne sur une ligne, Réglages OK");
    await ctx.close();
  }
} finally { await browser.close(); }
