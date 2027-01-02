/**
 * Studio 05 · accessibilité (ASP-L16-4, QA-02 et QA-30) sur les sept onglets, le globe et les seize familles d'Analyser :
 * axe-core (WCAG 2.2 A et AA, contraste compris), contour de focus mesuré à chaque arrêt de la touche Tab, page agrandie
 * à 200 % sans défilement en largeur ni commande perdue. Compte et serveur réels ; territoires et catalogue du globe
 * fictifs. 1 280 px en français, 390 px en anglais.
 */
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { chromium } from "playwright";
import { inscrireAvecContexte } from "./lib-inscription.mjs";
import { listeFamilles } from "./lib-sections-pliees.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "";
if (OUT) mkdirSync(OUT, { recursive: true });
const AXE = createRequire(import.meta.url).resolve("axe-core/axe.min.js");
const ONGLETS = ["globe-map", "cadrer", "donnees", "analyser", "comparer", "presenter", "livrer"];
const FAMILLES = 16;
const constats = [];
const constater = (ou, quoi) => { constats.push(`${ou} · ${quoi}`); };

const catalogue = {
  reference: { catalogue: { id: "catalogue-essai", revision: "1" }, dateInstantane: "2024-01-01", geometrieAffichage: null, attribution: "Attribution d’essai" },
  pays: [{ id: "XX", nom: "Contrée d’essai" }], fournisseurs: [{ id: "f1", nom: "Producteur d’essai" }],
  notices: [{ id: "n1", paysId: "XX", fournisseurId: "f1", categories: ["bld"], anneeDeclaree: 2024, derive: false, licenceDeclaree: null, lien: "https://example.invalid/notice" }],
};

/** Contour de l'élément qui a le focus, mesuré dans la page : présent, contrasté, et ni coupé ni recouvert. */
function mesurerFocus() {
  const el = document.activeElement;
  if (!el || el === document.body) return null;
  const nom = (el.getAttribute("aria-label") || el.innerText || el.closest("label")?.innerText || el.getAttribute("href") || "").trim().replace(/\s+/g, " ").slice(0, 50);
  const dans = !!el.closest(".analyse-sites");
  const s = getComputedStyle(el), r = el.getBoundingClientRect();
  const rgb = (c) => { const m = c.match(/[\d.]+/g)?.map(Number) ?? [0, 0, 0, 0]; return m.length < 4 ? [...m, 1] : m; };
  const lum = ([a, b, c]) => { const f = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(a) + 0.7152 * f(b) + 0.0722 * f(c); };
  const epaisseur = s.outlineStyle === "none" ? 0 : parseFloat(s.outlineWidth), ecart = parseFloat(s.outlineOffset);
  // Fond sur lequel le contour est posé : dedans s'il est rentré, sinon celui du parent.
  let fondDe = ecart < 0 ? el : el.parentElement, fond = [255, 255, 255, 1];
  for (; fondDe; fondDe = fondDe.parentElement) { const c = rgb(getComputedStyle(fondDe).backgroundColor); if (c[3] > 0.99) { fond = c; break; } }
  const [l1, l2] = [lum(rgb(s.outlineColor)), lum(fond)].sort((a, b) => b - a);
  const d = epaisseur + ecart, cadre = { g: r.left - d, h: r.top - d, dr: r.right + d, b: r.bottom + d };
  const coupes = new Set();
  for (let p = el.parentElement; p; p = p.parentElement) {
    const ps = getComputedStyle(p);
    if (ps.overflowX === "visible" && ps.overflowY === "visible") continue;
    if (p === document.body || p === document.documentElement) continue;
    const b = p.getBoundingClientRect(), g = b.left + p.clientLeft, h = b.top + p.clientTop;
    if (cadre.g < g - 0.5) coupes.add("gauche");
    if (cadre.h < h - 0.5) coupes.add("haut");
    if (cadre.dr > g + p.clientWidth + 0.5) coupes.add("droite");
    if (cadre.b > h + p.clientHeight + 0.5) coupes.add("bas");
  }
  if (cadre.g < -0.5) coupes.add("gauche de l'écran");
  if (cadre.dr > innerWidth + 0.5) coupes.add("droite de l'écran");
  // Recouvert : aucun point de l'élément n'est au-dessus (barre fixe du téléphone, en-tête).
  const points = [[0.5, 0.5], [0.1, 0.5], [0.9, 0.5], [0.5, 0.15], [0.5, 0.85]].map(([x, y]) => [r.left + r.width * x, r.top + r.height * y]);
  const visible = points.some(([x, y]) => { const t = document.elementFromPoint(x, y); return t && (el.contains(t) || t.contains(el) && t.closest("label") === el.closest("label") && t.closest("label")); });
  return { dans, nom, balise: el.tagName.toLowerCase(), type: el.type ?? "", epaisseur, contraste: Math.round((l1 + 0.05) / (l2 + 0.05) * 10) / 10, coupes: [...coupes], visible, cle: `${el.tagName}|${nom}|${Math.round(r.left + scrollX)}|${Math.round(r.top + scrollY)}` };
}

async function parcourirFocus(page, ou) {
  await page.evaluate(() => { document.activeElement?.blur?.(); scrollTo(0, 0); });
  const studio = page.locator(".analyse-sites");
  await studio.locator("a").first().focus();
  // Le focus posé par script suit la même règle que Tab après une première touche.
  await page.keyboard.press("Shift+Tab");
  let arrets = 0, dehors = 0;
  for (let i = 0; i < 260 && dehors < 2; i++) {
    await page.keyboard.press("Tab");
    const m = await page.evaluate(mesurerFocus);
    if (!m?.dans) { if (arrets) dehors++; continue; }
    arrets++;
    const quoi = `${m.balise}${m.type ? `[${m.type}]` : ""} « ${m.nom} »`;
    if (m.epaisseur < 2) constater(ou, `focus sans contour : ${quoi}`);
    else if (m.contraste < 3) constater(ou, `contour peu contrasté (${m.contraste}) : ${quoi}`);
    if (m.coupes.length) constater(ou, `contour coupé (${m.coupes.join(", ")}) : ${quoi}`);
    if (!m.visible) constater(ou, `focus recouvert : ${quoi}`);
  }
  assert.ok(arrets >= 7, `${ou} : ${arrets} arrêts de tabulation`);
  return arrets;
}

async function axe(page, ou) {
  await page.addScriptTag({ path: AXE });
  const violations = await page.evaluate(async () => (await window.axe.run(document.querySelector(".analyse-sites"), {
    runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
  })).violations.flatMap((v) => v.nodes.map((n) => `${v.id} [${v.impact}] ${n.target.join(" ")} — ${(n.any[0] ?? n.all[0] ?? n.none[0])?.message ?? ""}`)));
  for (const v of violations) constater(ou, v);
}

/** Commandes visibles, nommées : ce que l'agrandissement ne doit pas faire perdre. */
const commandes = (page) => page.evaluate(() => [...document.querySelectorAll(".analyse-sites :is(a[href], button, input, select, textarea, summary)")]
  .filter((e) => e.checkVisibility({ visibilityProperty: true }))
  .map((e) => `${e.tagName.toLowerCase()} ${(e.getAttribute("aria-label") || (/^(INPUT|SELECT|TEXTAREA)$/.test(e.tagName) ? e.closest("label")?.childNodes[0]?.textContent : e.textContent) || "").replace(/[▴▾]/g, "").trim().replace(/\s+/g, " ")}`));

const debords = (page) => page.evaluate(() => {
  const sortie = [];
  if (document.documentElement.scrollWidth > innerWidth) sortie.push(`page large de ${document.documentElement.scrollWidth} px pour ${innerWidth}`);
  for (const e of document.querySelectorAll(".analyse-sites *")) {
    if (!e.checkVisibility() || e.closest("svg")) continue;
    const s = getComputedStyle(e);
    // Libellé gardé pour les lecteurs d'écran seulement : boîte d'un pixel au plus, masquée par clip-path.
    const boite = e.getBoundingClientRect();
    if (boite.width <= 1 && boite.height <= 1 && s.clipPath !== "none") continue;
    const texte = [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
    if (texte && /hidden|clip/.test(s.overflowX) && e.scrollWidth > e.clientWidth + 1) sortie.push(`texte coupé : ${e.tagName.toLowerCase()} « ${e.textContent.trim().slice(0, 40)} »`);
    if (texte && /hidden|clip/.test(s.overflowY) && e.scrollHeight > e.clientHeight + 1) sortie.push(`texte coupé en hauteur : ${e.tagName.toLowerCase()} « ${e.textContent.trim().slice(0, 40)} »`);
  }
  return sortie;
});

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
async function jouer(largeur, langue) {
  const contexte = await browser.newContext({ viewport: { width: largeur, height: largeur < 500 ? 844 : 900 }, serviceWorkers: "block" });
  await contexte.addInitScript((l) => localStorage.setItem("fadi.langue", l), langue);
  await inscrireAvecContexte(contexte.request, BASE, { email: `studio05-a11y-${largeur}-${Date.now()}@example.com`, password: "studio05-accessibilite-ci-123" });
  const page = await contexte.newPage();
  page.setDefaultTimeout(20_000);
  const erreurs = [];
  page.on("pageerror", (e) => erreurs.push(e.message));
  const servir = (chemin, json) => page.route((u) => u.pathname === chemin, (r) => r.fulfill({ json }));
  await servir("/geodata/api/territoires", { pays: [{ code: "XX", nom: "Contrée d’essai" }] });
  await servir("/geodata/api/territoires/XX/unites", { unites: [{ code: "X-1", nom: "Province d’essai", rang: 1, emprise: [-60, 17, -50, 27] }] });
  await servir("/geodata/api/territoires/XX/unites/X-1", { attribution: "Contour d’essai", contour: { type: "Polygon", coordinates: [[[-60, 17], [-50, 17], [-50, 27], [-60, 27], [-60, 17]]] } });
  await servir("/studio05/api/catalogues/actif", { catalogue });
  // Une référence sans espace, plus longue que l'écran d'un téléphone : elle se coupe, la page ne s'élargit pas.
  await servir("/geodata/api/registre-sources", { registre: { sources: [{ id: "R-1", producteur: "Producteur d’essai", niveau_preuve: "D",
    jeu_ou_service: "Jeu d’essai (DOI 10.0000/ESSAI/REFERENCE_LONGUE_SANS_ESPACE/REFERENCE_LONGUE_SANS_ESPACE.001)",
    licence_indicative: "https://example.invalid/licence/reference-longue-sans-espace/reference-longue-sans-espace" }] } });
  await servir("/studio05/api/catalogues/catalogue-essai/versions/1", catalogue);
  await page.goto(`${BASE}/studio/analyse-sites`);
  const studio = page.locator(".analyse-sites");
  await studio.waitFor();
  const repos = async () => { await page.waitForLoadState("networkidle"); await page.waitForTimeout(250); };
  const onglet = async (id) => { await studio.locator(`nav a[href$="${id === "globe-map" ? "analyse-sites" : "onglet=" + id}"]`).click(); await studio.locator(`.as-page[data-onglet="${id}"]`).waitFor(); await repos(); };
  const deplier = () => page.evaluate(() => { for (const d of document.querySelectorAll(".analyse-sites details")) d.open = true; });

  async function ecran(ou, etape) {
    await axe(page, ou);
    const arrets = await parcourirFocus(page, ou);
    for (const d of await debords(page)) constater(ou, d);
    if (OUT) await page.screenshot({ path: `${OUT}/${etape}-${largeur}-${langue}.png`, fullPage: true });
    // 200 % : la fenêtre compte deux fois moins de pixels CSS.
    const avant = await commandes(page);
    const { width, height } = page.viewportSize();
    await page.setViewportSize({ width: Math.max(320, Math.round(width / 2)), height: Math.round(height / 2) });
    await page.waitForTimeout(150);
    for (const d of await debords(page)) constater(ou, `à 200 % : ${d}`);
    const apres = await commandes(page);
    for (const c of avant) if (!apres.includes(c)) constater(ou, `à 200 % : commande perdue : ${c}`);
    if (OUT) await page.screenshot({ path: `${OUT}/${etape}-${largeur}-${langue}-200.png`, fullPage: true });
    await page.setViewportSize({ width, height });
    console.log(`${largeur} ${langue} · ${ou} : ${arrets} arrêts, ${avant.length} commandes`);
  }

  await studio.getByRole("button", { name: "Contrée d’essai", exact: true }).click();
  await studio.getByRole("button", { name: "Province d’essai", exact: true }).click();
  await repos();
  for (const [i, id] of ONGLETS.entries()) {
    if (i) await onglet(id);
    if (id === "analyser") {
      for (let f = 0; f < FAMILLES; f++) {
        // La liste des familles est une section pliée : l'ouvrir avant chaque choix (un choix la replie à l'étroit).
        await (await listeFamilles(studio)).locator("button").nth(f).click();
        await repos();
        await deplier();
        await ecran(`analyser, famille ${String(f + 1).padStart(2, "0")}`, `analyser-${String(f + 1).padStart(2, "0")}`);
      }
      continue;
    }
    await deplier();
    await repos();
    await ecran(id, id);
  }
  assert.deepEqual(erreurs, []);
  await contexte.close();
}

try {
  const essais = (process.env.ESSAIS ?? "1280-fr,390-en").split(",").map((e) => e.split("-"));
  await Promise.all(essais.map(([l, langue]) => jouer(Number(l), langue)));
} finally {
  await browser.close();
}
const uniques = [...new Set(constats)];
for (const c of uniques) console.log("✗ " + c);
assert.equal(uniques.length, 0, `${uniques.length} constat(s) d'accessibilité`);
console.log("Studio 05 L16-4 : focus, axe-core et agrandissement vérifiés sur les sept onglets et les seize familles.");
