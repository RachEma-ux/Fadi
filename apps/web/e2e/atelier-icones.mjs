/**
 * Icônes de l'Atelier : barre, navigateur, en-tête, menus, palette, Canevas et commandes 3D montrent des icônes SVG et plus aucun
 * symbole de texte ; libellés inchangés ; l'œil et la sélection d'une classe tiennent sur sa ligne (44 px au toucher) ; les
 * boutons gardent leur nom et leur effet. 390 / 1280, français et anglais, axe-core.
 *
 *   PASSAGES=1280-fr,390-en BASE_URL=http://localhost:3001 node apps/web/e2e/atelier-icones.mjs
 */
import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";

const BASE = process.env.BASE_URL ?? "http://localhost:3001";
const OUT = process.env.OUT ?? "docs/atelier/captures";
const PASSAGES = (process.env.PASSAGES ?? "1280-fr,390-fr,1280-en,390-en").split(",");
const AXE_SCRIPT = createRequire(import.meta.url).resolve("axe-core/axe.min.js");
mkdirSync(OUT, { recursive: true });
let echecs = 0, passage = "";
const check = (nom, ok, detail = "") => { console.log(`${ok ? "✓" : "✗"} ${passage} · ${nom}${!ok && detail ? ` — ${detail}` : ""}`); if (!ok) echecs += 1; };

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
const compte = await browser.newContext();
const accueil = await compte.newPage();
await inscrireDansLaPage(accueil, `icones-${Date.now()}-${process.pid}@example.com`, "modifier-pass-123", BASE);
await accueil.waitForURL(/\/(projets|accueil)/);
const session = await compte.storageState();
const post = async (c, data) => (await compte.request.post(`${BASE}${c}`, { data, headers: { origin: BASE } })).json();
const ref = (await post("/examples/p118-exemple-complet/import")).id;
const pid = (await post(`/projects/${ref}/copies`, { name: "Icônes" })).id;

for (passage of PASSAGES) {
  const [largeur, langue] = passage.split("-");
  const mobile = largeur === "390", en = langue === "en", T = (fr, anglais) => (en ? anglais : fr);
  const ctx = await browser.newContext({ storageState: session, viewport: { width: Number(largeur), height: mobile ? 844 : 900 }, hasTouch: mobile, isMobile: mobile, deviceScaleFactor: 2 });
  if (en) await ctx.addInitScript(() => localStorage.setItem("fadi.langue", "en"));
  const page = await ctx.newPage();
  const erreurs = [];
  page.on("pageerror", (e) => erreurs.push(e.message));
  /** Symboles encore employés comme icônes dans les commandes visibles (les dessins du plan et le contenu saisi n'en sont pas). */
  const symboles = (racine) => page.locator(racine).evaluateAll((els) => els.flatMap((el) => [...el.querySelectorAll("button, summary, a, h3")]).filter((b) => b.checkVisibility() && !b.closest("[translate=no]"))
    .flatMap((b) => [b.textContent, getComputedStyle(b, "::before").content, getComputedStyle(b, "::after").content].filter((t) => /[\u2190-\u21FF\u2217\u229E\u2315\u2302\u26F6\u2699\u2500-\u27BF\u28FF\u283F\u{1F300}-\u{1FAFF}]/u.test(t ?? ""))));
  const sansSymbole = async (nom, racine) => { const r = await symboles(racine); check(`${nom} : plus aucun symbole de texte`, r.length === 0, JSON.stringify(r)); };
  await page.goto(`${BASE}/projets/${pid}?module=atelier`);
  await page.locator(".plan2d .plan-objets [data-objet]").first().waitFor({ timeout: 30000 });

  const barre = page.locator(".atelier-n-outils > button");
  const attendus = T(["Rechercher", "Sélection", "Mur", "Porte", "Fenêtre", "Dalle", "Escalier", "Pièce"], ["Search", "Select", "Wall", "Door", "Window", "Slab", "Staircase", "Room"]);
  const outils = await barre.evaluateAll((els) => els.map((b) => ({ texte: b.textContent.trim(), icone: b.querySelector("svg")?.dataset.icone, large: b.querySelector("svg")?.getBoundingClientRect().width })));
  check("barre : mêmes libellés, même ordre", JSON.stringify(outils.map((o) => o.texte)) === JSON.stringify(attendus), JSON.stringify(outils));
  check("barre : une icône propre par outil, de 18 px", outils.every((o) => o.icone && o.large === 18) && new Set(outils.map((o) => o.icone)).size === outils.length, JSON.stringify(outils));
  await sansSymbole("barre, en-tête et barre d'annulation", ".atelier-n-barre, .atelier-n-outils, .atelier-stage-header, [data-barre-actions]");
  check("en-tête : retour et accueil gardent leur nom", (await page.locator(".atelier-stage-actions .stage-icon-btn").evaluateAll((els) => els.every((b) => b.querySelector("svg") && b.getAttribute("aria-label")))));
  await page.screenshot({ path: `${OUT}/icones-barre-${passage}.png` });

  await page.locator("[data-menu-principal] > summary").click();
  await page.locator('[data-menu="exporter"]').click();
  const chevron = await page.locator('[data-menu="exporter"] svg').evaluate((s) => getComputedStyle(s).transform);
  check("menu Fichier : le chevron du sous-menu ouvert est tourné", chevron !== "none", chevron);
  await sansSymbole("menu Fichier", "[data-menu-principal]");
  await page.locator("[data-menu-principal] > summary").click();

  await page.locator("[data-palette-bouton]").click();
  const lignes = page.locator("#palette-resultats li[role=option]");
  await lignes.first().waitFor();
  check("palette : chaque outil porte une icône", await lignes.evaluateAll((els) => els.length > 5 && els.every((l) => l.querySelector(".palette-picto svg"))));
  const favori = lignes.nth(1).locator(".palette-favori");
  const avant = await favori.getAttribute("aria-pressed");
  await favori.click();
  check("palette : épingler change l'étoile et l'état", (await favori.getAttribute("aria-pressed")) !== avant && (await favori.locator("svg.est-plein").count()) === (avant === "true" ? 0 : 1));
  await favori.click();
  await sansSymbole("palette", "#palette-resultats");
  await page.keyboard.press("Escape");

  if (mobile) await page.locator(".atelier-n-onglets button").nth(1).click();
  const cible = mobile ? 44 : 30;
  const classes = await page.locator(".nav-classe").evaluateAll((els) => els.map((e) => {
    const plage = document.createRange();
    plage.selectNodeContents(e.querySelector("summary"));
    const t = plage.getBoundingClientRect();
    return [...e.querySelectorAll(".nav-classe-actions button")].map((b) => { const r = b.getBoundingClientRect(); return { l: r.width, h: r.height, ecart: Math.abs(t.top + t.height / 2 - r.top - r.height / 2), icone: !!b.querySelector("svg") }; });
  }));
  check(`navigateur : l'œil et la sélection sur la ligne de leur catégorie, cible de ${cible} px`, classes.length > 3 && classes.flat().every((b) => b.icone && b.ecart <= 2 && b.l >= cible && b.h >= cible), JSON.stringify(classes.slice(0, 2)));
  const triangles = await page.locator(".atelier-n-gauche summary, .atelier-n-droite summary").evaluateAll((els) => els.filter((e) => e.checkVisibility() && getComputedStyle(e).display === "list-item" && (getComputedStyle(e).listStyleType !== "none" || !getComputedStyle(e, "::before").maskImage.startsWith("url"))).map((e) => e.textContent));
  check("listes repliées : le chevron de Fadi, plus de triangle du navigateur", triangles.length === 0, triangles.join(" | "));
  if (mobile) {
    const fin = await page.locator(".atelier-n-gauche").evaluate((panneau) => {
      let d = panneau; while (d && !(d.scrollHeight > d.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(d).overflowY))) d = d.parentElement;
      d = d ?? document.scrollingElement; d.scrollTop = d.scrollHeight;
      const visibles = [...panneau.querySelectorAll("button, summary, input, select, p")].filter((e) => e.checkVisibility());
      return { bas: Math.max(...visibles.map((e) => e.getBoundingClientRect().bottom)), barre: document.querySelector("[data-barre-actions]").getBoundingClientRect().top, defile: d.className || d.tagName };
    });
    check("onglet Projet défilé à fond : la dernière ligne est au-dessus de la barre flottante", fin.bas <= fin.barre, JSON.stringify(fin));
    await page.screenshot({ path: `${OUT}/icones-projet-fin-${passage}.png` });
  }
  const champs = await page.locator(".nav-ensembles").evaluate((zone) => {
    const bord = zone.getBoundingClientRect();
    return [...zone.querySelectorAll(".nav-formulaire-ensemble input:not([type=checkbox]), .nav-formulaire-ensemble select")].map((e) => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return { nom: e.getAttribute("aria-label"), h: Math.round(r.height), g: r.left - bord.left, d: bord.right - r.right, rayon: s.borderTopLeftRadius, trait: s.borderTopWidth }; });
  });
  check("« Ensembles d'affichage » : champs au style de Fadi, dégagés des bords", champs.length === 2 && champs.every((c) => c.h >= (mobile ? 44 : 32) && c.g >= 8 && c.d >= 8 && c.rayon === "4px" && c.trait === "1px"), JSON.stringify(champs));
  if (en) {
    const reste = await page.evaluate(() => [...document.querySelectorAll(".module-nav button, .sync-indicator, .editing-lock, .editing-lock button, [aria-label^=Notifications]")].flatMap((e) => [e.textContent, e.title, e.getAttribute("aria-label")]).filter((t) => t && /Accueil|écriture|Vous seul|Réserver|non lue|alerte/.test(t)));
    check("en-tête du dossier : aucun texte resté en français", reste.length === 0, reste.join(" | "));
  }
  const mur = page.locator('[data-classe-bascule="mur"]');
  await mur.scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${OUT}/icones-navigateur-${passage}.png` });
  await mur.click();
  check("navigateur : masquer une classe change l'œil et retire la sélection", (await mur.locator('[data-icone="tabler:eye-off"]').count()) === 1 && (await page.locator('[data-classe-selection="mur"]').count()) === 0);
  await mur.click();
  await sansSymbole("navigateur", ".navigateur");
  await page.addScriptTag({ path: AXE_SCRIPT });
  const axe = await page.evaluate(async () => (await window.axe.run(".atelier-n", { runOnly: ["wcag2a", "wcag2aa"] })).violations.filter((v) => ["serious", "critical"].includes(v.impact)).map((v) => `${v.id} : ${v.nodes[0]?.html.slice(0, 160)}`));
  check("axe-core : aucune violation grave", axe.length === 0, axe.join(" | "));

  if (!mobile) {
    await page.locator("[data-reglages] > summary").click();
    await page.locator("[data-disposition-canevas]").click();
    await page.locator("[data-canevas-colonne]").waitFor();
    check("Canevas : chaque panneau a son icône", await page.locator(".canevas-icone").evaluateAll((els) => els.length >= 12 && els.every((b) => b.querySelector("svg")) && new Set(els.map((b) => b.querySelector("svg").dataset.icone)).size === els.length));
    await sansSymbole("Canevas", ".atelier-n");
    await page.screenshot({ path: `${OUT}/icones-canevas-${passage}.png` });
  }
  check("aucune erreur dans la page", erreurs.length === 0, erreurs.join(" | "));
  await ctx.close();
}
await browser.close();
console.log(echecs ? `${echecs} échec(s)` : "Tout est vert.");
process.exit(echecs ? 1 : 0);
