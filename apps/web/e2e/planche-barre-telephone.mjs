import { readFileSync } from "node:fs";
// Planche au téléphone : rangée de saisie sans recouvrement (aide, Maj, Ctrl, Alt, Mesures, OK), consigne sur une ligne
// au-dessus, langue et périphérique dans le menu ☰ « Réglages ». Recette autonome, sans compte ni réseau : la vraie Planche
// et les vrais styles, montés dans une page éphémère avec la marge de la page Sandbox. À 761 px, rien ne change.
// Options d'un outil : le bouton Agents et la colonne de panneaux restent au-dessus d'elles, entiers et touchables.
// Clavier du téléphone (simulé : page réduite, ou fenêtre visible seule) : champ, OK et refus restent au-dessus, debout et couché.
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

/** Champ et OK entiers dans la fenêtre visible, au-dessus de tout ; message de refus entier, sans la consigne. */
const visibles = (page) => page.evaluate(() => {
  const vv = window.visualViewport, haut = vv.offsetTop, bas = vv.offsetTop + vv.height;
  const vu = (s) => {
    const e = document.querySelector(`.planche-pied ${s}`), r = e?.getBoundingClientRect();
    return !!r && r.height > 0 && r.top >= haut - 0.5 && r.bottom <= bas + 0.5 && r.left >= -0.5 && r.right <= innerWidth + 0.5 && e.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
  };
  const etat = document.querySelector("[data-planche-etat]"), message = document.querySelector("[data-planche-message]");
  return { champ: vu("[data-planche-mesures]"), ok: vu(".planche-ok"), message: !!message && vu("[data-planche-etat]") && etat.scrollHeight <= etat.clientHeight + 1 && etat.scrollWidth <= etat.clientWidth + 1, texte: message?.innerText.trim() ?? "", pose: document.querySelector(".planche-pied").dataset.clavier ?? null, bord: bas - document.querySelector(".planche-pied").getBoundingClientRect().bottom };
});
const INACTIVE = { fr: "Le champ Mesures n'accepte pas de valeur à cette étape.", en: "The Measurements field accepts no value at this step." };
async function verifierClavier(page, racine, { la, largeur, hauteur, visible, langue }) {
  const champ = racine.locator("[data-planche-mesures]"), ok = racine.locator(".planche-pied .planche-ok").last();
  await page.evaluate(() => { window.okTouche = 0; document.querySelector(".planche-saisie .planche-ok").addEventListener("click", () => { window.okTouche++; }); });
  const cas = [
    ["page réduite", () => page.setViewportSize({ width: largeur, height: visible }), () => page.setViewportSize({ width: largeur, height: hauteur })],
    ["fenêtre visible réduite", () => page.evaluate((h) => simulerClavier(h, 0), visible), () => page.evaluate(() => simulerClavier(null, null))],
    ["fenêtre visible réduite et décalée", () => page.evaluate(([h, d]) => simulerClavier(h, d), [visible, hauteur - visible]), () => page.evaluate(() => simulerClavier(null, null))],
  ];
  // Sélection : aucune valeur n'est attendue, OK le dit (rien ne se passait).
  await champ.fill("abc");
  await ok.tap();
  let sans = await visibles(page);
  assert.ok(sans.message && sans.texte === INACTIVE[langue], `${la} : saisie sans objet annoncée ${JSON.stringify(sans)}`);
  await champ.fill("");
  await racine.locator('[data-planche-outil="ligne"]').first().click();
  let appuis = 1;
  assert.equal(await champ.evaluate((e) => getComputedStyle(e).fontSize), "16px", `${la} : police du champ (pas de zoom à la saisie)`);
  for (const [nom, ouvrir, fermer] of cas) {
    await champ.tap();
    await ouvrir();
    await page.waitForFunction(() => document.querySelector(".planche-pied").dataset.clavier === "ouvert");
    await champ.fill("12");
    let v = await visibles(page);
    assert.equal(v.message, false, `${la}, ${nom} : la frappe efface la réponse précédente`);
    assert.deepEqual([v.champ, v.ok, Math.abs(v.bord) <= 1], [true, true, true], `${la}, ${nom} : champ et OK juste au-dessus du clavier ${JSON.stringify(v)}`);
    if (nom === "fenêtre visible réduite" && process.env.OUT) await page.waitForTimeout(300), await page.screenshot({ path: `${process.env.OUT}/clavier-${largeur}-${langue}.png` });
    await champ.fill("abc");
    await ok.tap();
    appuis++;
    assert.equal(await page.evaluate(() => window.okTouche), appuis, `${la}, ${nom} : OK agit au premier appui`);
    v = await visibles(page);
    assert.ok(v.message && /abc.*\[x, y, z\]/.test(v.texte), `${la}, ${nom} : refus lisible en entier ${JSON.stringify(v)}`);
    assert.deepEqual([v.champ, v.ok], [true, true], `${la}, ${nom} : champ et OK visibles avec le refus`);
    assert.equal(/^Saisie /.test(v.texte), langue === "fr", `${la}, ${nom} : refus dans la langue de l'interface ${v.texte}`);
    if (nom === "fenêtre visible réduite" && process.env.OUT) await page.waitForTimeout(300), await page.screenshot({ path: `${process.env.OUT}/refus-clavier-${largeur}-${langue}.png` });
    await fermer();
    await page.waitForFunction(() => document.querySelector(".planche-pied").dataset.clavier === undefined);
    await racine.locator(".planche-pied").scrollIntoViewIfNeeded();
    v = await visibles(page);
    assert.ok(v.message, `${la}, ${nom} : refus lisible en entier, clavier fermé ${JSON.stringify(v)}`);
    if (nom === "fenêtre visible réduite" && process.env.OUT) await page.waitForTimeout(300), await page.screenshot({ path: `${process.env.OUT}/refus-${largeur}-${langue}.png` });
    // Champ vidé après un refus : il reste vide, champ quitté et dessin survolé compris.
    await champ.fill("");
    assert.equal(await champ.inputValue(), "", `${la}, ${nom} : champ vidé, il reste vide`);
    await champ.blur();
    const vue = await racine.locator("[data-planche-vue] canvas").first().boundingBox();
    await page.mouse.move(vue.x + vue.width / 2, vue.y + 200);
    await page.mouse.move(vue.x + vue.width / 2 + 9, vue.y + 205);
    await page.waitForTimeout(50);
    assert.equal(await champ.inputValue(), "", `${la}, ${nom} : la saisie refusée ne revient pas`);
  }
  // Sans clavier, Maj, Ctrl et Alt ne déplacent pas la rangée.
  for (const mod of ["Maj", "Ctrl", "Alt"]) {
    const b = racine.locator(`[data-planche-mod="${mod}"]`), y = () => b.evaluate((e) => e.getBoundingClientRect().y);
    await b.scrollIntoViewIfNeeded();
    const avant = await y();
    await b.tap();
    assert.ok(Math.abs((await y()) - avant) <= 0.5 && (await racine.locator(".planche-pied").getAttribute("data-clavier")) === null, `${la} : ${mod} ne déplace pas la rangée`);
  }
}

/** Outils à options, de la plus courte à la plus haute : le bouton Agents entier et touchable, la colonne au-dessus. */
async function verifierOptions(page, racine, la, fichier) {
  for (const outil of ["selection", "decalage", "deplacer", "pousser-tirer", "selection"]) {
    await racine.locator(`[data-planche-outil="${outil}"]`).first().evaluate((e) => e.click());
    await page.waitForFunction((o) => window.fadiPlanche.outil() === o && !!document.querySelector(".planche-options-outil") === (o !== "selection"), outil);
    const lire = () => page.evaluate(() => {
      const b = document.querySelector("[data-planche-bouton-agents]"), r = b.getBoundingClientRect(), c = document.querySelector(".planche-colonne").getBoundingClientRect();
      const o = document.querySelector(".planche-options-outil")?.getBoundingClientRect();
      const libre = [[0.5, 0.5], [0.12, 0.5], [0.88, 0.5], [0.5, 0.12], [0.5, 0.88]].every(([x, y]) => b.contains(document.elementFromPoint(r.x + r.width * x, r.y + r.height * y)));
      return { libre, colonne: !o || c.bottom <= o.top + 0.5, reste: Math.round(c.height), ecart: o ? Math.round(o.top - r.bottom) : null };
    });
    // Tailles relues après la mise en page (ResizeObserver) : la place se fait à l'image suivante.
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    const v = await lire();
    assert.ok(v.libre && v.colonne && v.reste >= 44, `${la}, ${outil} : bouton Agents et colonne au-dessus des options ${JSON.stringify(v)}`);
    if (process.env.OUT && outil !== "selection") await page.screenshot({ path: `${process.env.OUT}/options-${outil}-${fichier}.png` });
  }
}

/**
 * Options pliées : une ligne (nom, résumé, chevron) à la prise de l'outil, dépliée s'il manque une valeur obligatoire,
 * repliée au premier point posé ; le choix de la personne tient pour la session ; dépliée, la barre laisse la vue.
 */
async function verifierPli(page, racine, la, langue) {
  const prendre = async (outil, touches) => {
    await racine.locator("[data-planche-vue]").focus();
    for (const k of touches) await page.keyboard.press(k);
    await page.waitForFunction((o) => window.fadiPlanche.outil() === o, outil);
  };
  const tete = racine.locator("[data-planche-options-plier]");
  const ouverte = () => tete.getAttribute("aria-expanded");
  const resume = async () => (await racine.locator("[data-planche-options-resume]").innerText()).replace(/\s+/g, " ").trim();
  const mesurerPli = () => page.evaluate(() => {
    const b = document.querySelector("[data-options-pliees]").getBoundingClientRect(), t = document.querySelector("[data-planche-options-plier]").getBoundingClientRect();
    const coupe = (nom, boutons) => {
      const c = document.querySelector(nom).getBoundingClientRect();
      return [...document.querySelectorAll(boutons)].filter((e) => { const r = e.getBoundingClientRect(); return r.height && r.top < c.bottom - 2 && r.bottom > c.bottom + 2; }).length;
    };
    return { h: b.height, tete: t.height, bas: b.bottom, vue: innerHeight, coupes: coupe(".planche-colonne", ".planche-colonne .canevas-icone") };
  });

  await prendre("mur", ["Control+Shift+M"]);
  assert.equal(await ouverte(), "false", `${la} : Mur se prend plié`);
  assert.equal(await resume(), langue === "fr" ? "· 0,20 m · 2,50 m · Axe" : "· 0.20 m · 2.50 m · Axis", `${la} : résumé du Mur`);
  assert.equal(await racine.locator(".planche-options-nom").innerText(), langue === "fr" ? "Mur" : "Wall", `${la} : nom sans raccourci`);
  assert.match(await tete.getAttribute("title"), /\(Ctrl\+/, `${la} : raccourci en info-bulle`);
  let m = await mesurerPli();
  assert.ok(m.tete >= 43.9 && m.h <= 68, `${la} : une ligne de 44 px ${JSON.stringify(m)}`);

  const epaisseur = racine.locator('[data-planche-mur-champ="epaisseur"]');
  await tete.click();
  m = await mesurerPli();
  assert.ok(m.h <= m.vue * 0.4 + 2, `${la} : dépliée, 40 % de la hauteur au plus ${JSON.stringify(m)}`);
  if (m.vue < 500 && la.includes("844")) assert.equal(m.coupes, 0, `${la} : aucune icône coupée`);
  assert.equal(await epaisseur.inputValue(), langue === "fr" ? "0,20" : "0.20", `${la} : nombre dans la langue de l'écran`);
  for (const v of ["", "0,3", "0.3"]) {
    await epaisseur.fill(v);
    assert.equal(await epaisseur.inputValue(), v, `${la} : ce qui est tapé reste tel quel`);
    await epaisseur.blur();
    assert.equal(await epaisseur.inputValue(), langue === "en" ? v.replace(",", ".") : v, `${la} : champ quitté, vide s'il est vidé`);
    assert.equal(await epaisseur.getAttribute("aria-invalid"), String(v === ""), `${la} : « ${v} » ${v ? "se lit" : "n'est pas 0"}`);
  }

  await prendre("pousser-tirer", ["p"]);
  assert.equal(await ouverte(), "false", `${la} : le choix du Mur ne vaut que pour le Mur`);
  assert.match(await resume(), langue === "fr" ? /^· 0,00 m · / : /^· 0\.00 m · /, `${la} : Pousser/Tirer dit la distance d'abord`);
  const mots = (await resume()).split(" · ").map((x) => x.replace("· ", ""));
  assert.ok(mots.length <= 3 && new Set(mots).size === mots.length, `${la} : trois valeurs au plus, sans répétition ${mots}`);
  await prendre("mur", ["Control+Shift+M"]);
  assert.equal(await ouverte(), "true", `${la} : Mur se reprend déplié, comme laissé`);

  await prendre("profile", ["Shift+Q"]);
  assert.equal(await ouverte(), "true", `${la} : Profilé s'ouvre, sa section manque`);
  assert.equal(await resume(), langue === "fr" ? "Valeur à saisir" : "Value needed");
  const etat = await racine.locator("[data-planche-etat]").innerText();
  assert.ok(langue === "fr" ? /Cliquez le début/.test(etat) : /^Click the start of the member\. First choose/.test(etat), `${la} : consigne dans la langue de l'écran ${etat}`);
  await racine.locator("[data-planche-profiles-mode]").selectOption("saisie");
  await racine.locator('[data-planche-profiles-champ="largeur"]').fill("100");
  await racine.locator('[data-planche-profiles-champ="hauteur"]').fill("200");
  assert.equal(await ouverte(), "true", `${la} : la barre ne se plie pas pendant la saisie`);
  const vue = await racine.locator("[data-planche-vue] canvas").first().boundingBox();
  const libre = await page.evaluate(({ x, y, l, h }) => {
    for (let j = 0.2; j < 0.9; j += 0.1) for (let i = 0.25; i < 0.8; i += 0.1) {
      const X = x + l * i, Y = y + h * j;
      if (Y > 0 && Y < innerHeight && document.elementFromPoint(X, Y)?.tagName === "CANVAS") return [X, Y];
    }
    return null;
  }, { x: vue.x, y: vue.y, l: vue.width, h: vue.height });
  assert.ok(libre, `${la} : le dessin reste touchable, barre dépliée`);
  await page.touchscreen.tap(...libre);
  await page.waitForFunction(() => document.querySelector("[data-planche-options-plier]").getAttribute("aria-expanded") === "false");
  assert.match(await resume(), /100\s?mm · 200\s?mm/, `${la} : résumé du Profilé`);
  await tete.click();
  await racine.locator('[data-planche-profiles-champ="hauteur"]').fill("100");
  await tete.click();
  assert.match(await resume(), /100\s?mm · 100\s?mm/, `${la} : section carrée, les deux côtés sont dits`);

  await page.keyboard.press("Escape");
  if (process.env.OUT) await page.screenshot({ path: `${process.env.OUT}/pli-profile-${la.replace(/ /g, "-")}.png` });
  if (la.includes("390")) await verifierActionPliee(page, racine, la, langue, prendre);
  await racine.locator('[data-planche-outil="selection"]').first().evaluate((e) => e.click());
}

/** Toiture pliée : le refus d'un contour en L, puis le bouton qui pose un contour juste, restent sous les yeux. */
async function verifierActionPliee(page, racine, la, langue, prendre) {
  const tracer = async (points) => {
    await prendre("selection", ["Escape", " "]);
    await prendre("toiture", ["Control+Shift+Space", "Shift+B", "o"]);
    for (const [x, y] of points) {
      const p = await page.evaluate((q) => {
        const c = document.querySelector("[data-planche-vue] canvas").getBoundingClientRect(), e = window.fadiPlanche.versEcran(q);
        const X = c.x + e.x, Y = c.y + e.y;
        return { X, Y, libre: document.elementFromPoint(X, Y)?.tagName === "CANVAS" };
      }, { x, y, z: 0 });
      assert.ok(p.libre, `${la} : point ${x};${y} touchable`);
      await page.mouse.move(p.X, p.Y);
      await page.mouse.click(p.X, p.Y);
      await page.waitForTimeout(120);
    }
    assert.equal(await racine.locator("[data-planche-options-plier]").getAttribute("aria-expanded"), "false", `${la} : Toiture pliée`);
  };
  const [statut, valider] = [racine.locator("[data-planche-toiture-apercu]"), racine.locator("[data-planche-toiture-valider]")];
  await tracer([[-1, -1], [0, -1], [0, -0.5], [-0.5, -0.5], [-0.5, 0], [-1, 0], [-1, -1]]);
  await racine.locator("[data-planche-toiture-apercu=refus]").waitFor();
  assert.match(await statut.innerText(), langue === "fr" ? /contour convexe/ : /convex/, `${la} : refus lisible, barre pliée`);
  assert.equal(await racine.locator(".planche-options-nom").innerText(), langue === "fr" ? "Toiture" : "Roof", `${la} : nom de l'outil dans la langue de l'écran`);
  assert.ok(!(await racine.locator("[data-planche-options-resume]").innerText()).includes(langue === "fr" ? "Toiture" : "Roof"), `${la} : le résumé ne répète pas le nom`);
  assert.equal(await valider.isVisible(), false, `${la} : rien à valider sur un refus`);
  if (process.env.OUT) await page.screenshot({ path: `${process.env.OUT}/pli-toiture-refus-${langue}.png` });
  await tracer([[-1, -1], [0, -1], [0, 0], [-1, 0], [-1, -1]]);
  await racine.locator("[data-planche-toiture-apercu=pret]").waitFor({ state: "attached" });
  const b = await valider.boundingBox();
  assert.ok(b && b.height >= 43.9, `${la} : le bouton qui pose la toiture reste, barre pliée ${JSON.stringify(b)}`);
  if (process.env.OUT) await page.screenshot({ path: `${process.env.OUT}/pli-toiture-pret-${langue}.png` });
  await valider.click();
  await page.waitForFunction(() => window.fadiPlanche.pas() > 0);
  await page.keyboard.press("Escape");
}

// Pour rejouer une partie : LANGUES=fr LARGEURS=390,844. Sans elles, tout est joué.
const LANGUES = (process.env.LANGUES ?? "fr,en").split(",");
const voulue = (l) => !process.env.LARGEURS || process.env.LARGEURS.split(",").includes(String(l));
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ["--enable-unsafe-swiftshader"] });
async function ouvrir(langue, largeur, hauteur, tel) {
  const ctx = await browser.newContext({ viewport: { width: largeur, height: hauteur }, ...(tel ? { hasTouch: true, isMobile: true } : {}) });
  const page = await ctx.newPage();
  const erreurs = [];
  page.on("pageerror", (e) => erreurs.push(e.message));
  await page.addInitScript((l) => localStorage.setItem("fadi.langue", l), langue);
  // Chrome pour Android et Safari pour iPhone : le clavier ne réduit que la fenêtre visible, la page garde sa hauteur.
  await page.addInitScript(() => {
    const vv = window.visualViewport, simule = { height: null, offsetTop: null };
    for (const c of ["height", "offsetTop"]) { const lire = Object.getOwnPropertyDescriptor(VisualViewport.prototype, c).get; Object.defineProperty(vv, c, { get: () => simule[c] ?? lire.call(vv) }); }
    window.simulerClavier = (height, offsetTop) => { Object.assign(simule, { height, offsetTop }); vv.dispatchEvent(new Event("resize")); };
  });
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
  return { ctx, page, erreurs };
}
/** Panneau Agents au clavier : le focus y entre, Échap le ferme et rend le focus au bouton, qui reste entier et lisible. */
async function verifierAgents(page, racine, la) {
  const bouton = racine.locator("[data-planche-bouton-agents]");
  await bouton.scrollIntoViewIfNeeded();
  const vu = await bouton.evaluate((b) => {
    const r = b.getBoundingClientRect();
    const pts = [[0.5, 0.5], [0.12, 0.5], [0.88, 0.5]].map(([i, j]) => document.elementFromPoint(r.x + r.width * i, r.y + r.height * j));
    return { libre: pts.every((e) => e && b.contains(e)), texte: getComputedStyle(b).color, icone: getComputedStyle(b.querySelector("svg")).color };
  });
  assert.ok(vu.libre, `${la} : bouton Agents touchable jusqu'à ses bords`);
  assert.equal(vu.icone, vu.texte, `${la} : icône Agents de la couleur du texte`);
  await bouton.focus();
  await page.keyboard.press("Enter");
  const panneau = racine.locator('[data-planche-panneau="agents"]');
  await panneau.waitFor();
  await page.waitForFunction(() => document.activeElement?.closest('[data-planche-panneau="agents"]'));
  await page.keyboard.press("Escape");
  await panneau.waitFor({ state: "detached" });
  await page.waitForFunction(() => document.activeElement?.matches("[data-planche-bouton-agents]"));
}
try {
  for (const langue of LANGUES) for (const largeur of [320, 360, 390, 430, 761, 1280].filter(voulue)) {
    const tel = largeur <= 760;
    const { ctx, page, erreurs } = await ouvrir(langue, largeur, 780, tel);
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

    await verifierOptions(page, racine, la, `${largeur}-${langue}`);
    await verifierAgents(page, racine, la);
    await verifierPli(page, racine, la, langue);

    // Saisie : le champ garde sa largeur quand on tape.
    await racine.locator("[data-planche-mesures]").fill("12,345");
    assert.deepEqual((await page.evaluate(mesurer)).recouvrements, []);
    await racine.locator("[data-planche-mesures]").fill("");

    // Clavier ouvert pendant la saisie, page réduite ou fenêtre visible seule réduite (page parfois décalée).
    await verifierClavier(page, racine, { la, largeur, hauteur: 780, visible: 430, langue });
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
  // Téléphone couché, sous et au-dessus de la limite de 760 px.
  for (const langue of LANGUES) for (const largeur of [740, 844].filter(voulue)) {
    const la = `couché ${largeur} ${langue}`;
    const { ctx, page, erreurs } = await ouvrir(langue, largeur, 360, true);
    const racine = page.locator("[data-sandbox-planche]");
    await racine.locator(".planche-pied").scrollIntoViewIfNeeded();
    await verifierClavier(page, racine, { la, largeur, hauteur: 360, visible: 190, langue });
    await page.setViewportSize({ width: largeur, height: 390 });
    await verifierAgents(page, racine, la);
    await verifierPli(page, racine, la, langue);
    assert.deepEqual(erreurs, []);
    console.log(la, "saisie au-dessus du clavier, refus entier, rangée stable OK");
    await ctx.close();
  }
} finally { await browser.close(); }
