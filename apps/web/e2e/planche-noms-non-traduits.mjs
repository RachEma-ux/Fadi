/**
 * Noms du projet jamais traduits (règle D-163 : les données du projet ne se traduisent pas). Interface en anglais,
 * données synthétiques sous un compte de recette : objets, composants, balise et matière portent des noms français qui
 * sont aussi des libellés du dictionnaire (« Pièce 2 », « Escalier », « Fenêtre », « Toiture », « Dalle »). Chaque nom
 * doit rester tel quel dans le Navigateur (lignes, recherche), Info entité, Composants, Balises et Matériaux.
 *   BASE_URL=http://localhost:3001 node apps/web/e2e/planche-noms-non-traduits.mjs
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { tsImport } from "tsx/esm/api";
import { inscrireAvecContexte } from "./lib-inscription.mjs";

const base = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const sortie = process.env.OUT ?? "atelier-captures/planche-noms-non-traduits";
mkdirSync(sortie, { recursive: true });
const M = await tsImport("@parcours/sandbox-planche-model", import.meta.url);
const v = M.v3;
const surface = (m, x) => M.ajouterRectangle(m, v(x, 0, 0), v(1, 0, 0), v(0, 1, 0)).modele;
const grouperSurface = (m, nom, genre = "groupe") => M.grouper(m, [...Object.keys(m.racine.faces), ...Object.keys(m.racine.aretes)], { nom, genre });
const a = grouperSurface(surface(M.modeleVide(), 0), "Escalier");
const b = grouperSurface(surface(a.modele, 2), "Fenêtre", "composant");
const c = grouperSurface(surface(b.modele, 4), "Mur");
const annote = M.modifierAnnotations(c.modele, (x) => {
  x.balises.toiture = { id: "toiture", nom: "Toiture", couleur: "#d06022", visible: true };
  x.materiaux.dalle = { id: "dalle", nom: "Dalle", couleur: "#808080" };
}).modele;
const balise = M.baliserOccurrences(annote, [a.occurrence], "toiture", {}).modele;
const brut = JSON.parse(JSON.stringify(balise));
brut.racine.occurrences[b.occurrence].nom = "Pièce 2";
const modele = M.lireModelePlanche(brut);
assert.ok(modele);

const navigateur = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
const ctx = await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: "en-GB" });
await ctx.addInitScript(() => localStorage.setItem("fadi.langue", "en"));
const erreurs = [];
const check = (nom, ok, detail = "") => { assert.ok(ok, `${nom} ${detail}`); console.log(`✓ ${nom}`); };
try {
  const id = `recette-noms-${randomUUID().slice(0, 8)}`;
  const compte = await inscrireAvecContexte(ctx.request, base, { email: `recette-noms-${randomUUID()}@example.com`, password: randomUUID() });
  assert.equal(compte.status, 201);
  const r = await ctx.request.put(`${base}/sandbox/planches/${id}`, { headers: { origin: base }, data: { nom: "Noms du projet", modele, versionBase: 0, operations: [] } });
  assert.equal(r.status(), 200, await r.text());
  const page = await ctx.newPage();
  page.setDefaultTimeout(30000);
  page.on("pageerror", (e) => erreurs.push(e.message));
  await page.goto(base + "/sandbox");
  const vue = page.locator("[data-planche-vue]");
  await vue.locator("canvas").first().waitFor({ timeout: 60000 });
  await page.waitForTimeout(1500);
  if (!(await page.evaluate((k) => !!window.fadiPlanche?.modele().racine.occurrences[k], a.occurrence))) {
    await page.locator("[data-planche-menu-ouvrir]").click();
    await page.locator("[data-planche-menu-item='ouvrir']").click();
    await page.locator(`[data-planche-ouvrir-compte='${id}']`).click();
    await page.waitForFunction((k) => !!window.fadiPlanche?.modele().racine.occurrences[k], a.occurrence);
  }
  await page.waitForTimeout(800);
  // Le texte affiché d'un panneau, une fois la traduction de l'interface passée (elle agit à l'affichage).
  const texte = async (sel) => { await page.waitForTimeout(400); return (await page.locator(sel).first().innerText()).replace(/\s+/g, " "); };
  const traduits = [];
  const garde = (lieu, t, noms) => { for (const n of noms) { if (t.includes(n)) console.log(`✓ ${lieu} : « ${n} » non traduit`); else { console.log(`✗ ${lieu} : « ${n} » traduit → ${t.slice(0, 300)}`); traduits.push(`${lieu} : ${n}`); } } };

  // Navigateur (F2 sur « Pièce 2 »), lignes et recherche.
  await page.evaluate((k) => window.fadiPlanche.choisir([k]), b.occurrence);
  await vue.focus();
  await page.keyboard.press("F2");
  await page.locator("[data-planche-navigateur-nom]").press("Escape");
  const nav = "[data-planche-navigateur]";
  check("l'interface est en anglais", /Search/.test(await page.locator(`${nav} input`).first().getAttribute("placeholder")));
  garde("Navigateur", await texte(nav), ["Escalier", "Pièce 2", "Mur", "Toiture"]);
  await page.locator(`${nav} input`).first().fill("piece");
  garde("Navigateur, recherche", await texte(nav), ["Pièce 2"]);
  await page.locator(`${nav} input`).first().fill("");
  await page.screenshot({ path: `${sortie}/noms-navigateur-en.png` });

  // Info entité sur « Pièce 2 » (composant « Fenêtre »).
  await page.locator("[data-planche-panneau-icone='info-entite']").click();
  garde("Info entité (listes Matière et Balise)", await texte("[data-planche-panneau='info-entite']"), ["Dalle", "Toiture"]);
  garde("Info entité (champ Définition)", await page.locator("[data-planche-info-definition]").inputValue(), ["Fenêtre"]);
  await page.screenshot({ path: `${sortie}/noms-info-entite-en.png` });

  // Composants, Balises, Matériaux : listes du projet.
  for (const [icone, noms] of [["composants", ["Fenêtre"]], ["balises", ["Toiture"]], ["materiaux", ["Dalle"]]]) {
    await page.locator(`[data-planche-panneau-icone='${icone}']`).click();
    const sel = (await page.locator(`[data-planche-panneau='${icone}']`).count()) ? `[data-planche-panneau='${icone}']` : ".sandbox-planche";
    garde(icone, await texte(sel), noms);
    await page.screenshot({ path: `${sortie}/noms-${icone}-en.png` });
  }
  check("aucun nom du projet traduit", traduits.length === 0, traduits.join(" | "));
  check("aucune erreur de page", erreurs.length === 0, erreurs.join(" | "));
} finally {
  await navigateur.close();
}
