/**
 * Recette F19, lot 3 « Planche du compte en référence liée ; extraire en Planche liée » (point 74 validé le 30.11.2026 ;
 * maquettes `analyses/familles/F19-Collaboration/maquettes/f19-lot3a-reference-planche.png`, `f19-lot3b-extraire.png`) :
 * - deux groupes ; le premier choisi, Ctrl+Maj+Espace, Maj+L, X demande le nom dans Mesures (proposé « … – extrait ») ;
 *   Entrée : une nouvelle Planche sur le compte, l'objet remplacé ici par sa référence verrouillée, en une opération ;
 *   Annuler remet l'objet, la Planche extraite reste sur le compte ;
 * - Ctrl+Maj+Espace, Maj+L, I : choix parmi les Planches du compte (pas celle ouverte) ; la prise est affichée d'un bloc,
 *   « Planche de votre compte · version 1, prise le … » ;
 * - nouvelle version de la source sur le serveur : « nouvelle version disponible : v2 », « Recharger la version 2 » garde
 *   le placement ; rien ne change tout seul ;
 * - une Planche qui prend celle ouverte en référence est refusée dans le choix (aucune boucle) ;
 * - source retirée du compte : la référence reste listée, « introuvable », non affichée ;
 * - clic droit sur un objet : « Extraire en Planche liée » ; aucune erreur JavaScript. Captures dans OUT.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-reference-planche node apps/web/e2e/planche-reference-planche.mjs
 */
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { attendreDansLaPage, attendu as exiger } from "./lib-attente.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-reference-planche";
mkdirSync(OUT, { recursive: true });
let echecs = 0;
const check = (nom, ok, detail = "") => {
  console.log(`${ok ? "✓" : "✗"} ${nom}${detail ? ` — ${detail}` : ""}`);
  if (!ok) echecs++;
};

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
const erreurs = [];
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, locale: "fr-CH" });
  const page = await context.newPage();
  page.setDefaultTimeout(30000);
  page.on("pageerror", (e) => erreurs.push(e.message));
  await inscrireDansLaPage(page, `refplanche-${Date.now()}@example.com`, "planche-reference-ci-123", BASE);
  await page.waitForURL(/\/(accueil|projets)$/);
  await page.goto(`${BASE}/sandbox`);
  await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
  await page.waitForFunction(() => !!window.fadiPlanche);
  await page.waitForTimeout(800);

  const modele = () => page.evaluate(() => window.fadiPlanche.modele());
  const racine = page.locator("[data-sandbox-planche]");
  const vue = page.locator("[data-planche-vue]");
  const texte = async (loc) => ((await loc.textContent()) ?? "").replace(/\s+/g, " ").trim();
  const message = async (attendu) => {
    await exiger(page.waitForFunction((d) => [...document.querySelectorAll("[data-planche-message]")].some((e) => (e.textContent ?? "").includes(d)), attendu, { timeout: 15000 }), `message « ${attendu} »`);
    const tous = (await page.locator("[data-planche-message]").allTextContents()).map((x) => x.replace(/\s+/g, " ").trim().replace(/^\| /, ""));
    return tous.find((x) => x.includes(attendu)) ?? tous.join(" | ");
  };
  const planchesServeur = () => page.evaluate(async () => (await (await fetch("/sandbox/planches", { credentials: "include" })).json()).planches);
  const references = async () => Object.values((await modele()).annotations?.references ?? {});
  const saisir = async (t) => {
    await page.keyboard.type(t);
    await page.keyboard.press("Enter");
    await page.waitForTimeout(120);
  };
  const deuxTemps = async (lettre, id) => {
    await vue.focus();
    await page.keyboard.press("Control+Shift+Space");
    await page.keyboard.press("Shift+L");
    await page.locator(`[data-planche-deux-temps-commande='${id}']`).waitFor();
    await page.keyboard.press(lettre);
  };
  /** Rectangle de 4 × 3 m, groupé seul : renvoie l'identifiant du groupe. */
  const boiteGroupe = async (fx, fy) => {
    const avant = new Set(Object.keys((await modele()).racine.occurrences));
    const faces = Object.keys((await modele()).racine.faces).length;
    await vue.focus();
    await page.keyboard.press("r");
    const b = await page.locator("[data-planche-vue] canvas").boundingBox();
    await page.mouse.move(b.x + b.width * fx, b.y + b.height * fy, { steps: 4 });
    await page.mouse.click(b.x + b.width * fx, b.y + b.height * fy);
    await page.mouse.move(b.x + b.width * fx + 60, b.y + b.height * fy + 30, { steps: 4 });
    await saisir("4;3");
    await page.waitForFunction((n) => Object.keys(window.fadiPlanche.modele().racine.faces).length > n, faces);
    await page.keyboard.press("Space");
    const m = await modele();
    await page.evaluate((ids) => window.fadiPlanche.choisir(ids), [...Object.keys(m.racine.faces), ...Object.keys(m.racine.aretes)]);
    await vue.focus();
    await page.keyboard.press("Control+g");
    await page.waitForFunction((n) => Object.keys(window.fadiPlanche.modele().racine.occurrences).length > n, avant.size);
    await page.keyboard.press("Escape");
    return Object.keys((await modele()).racine.occurrences).find((id) => !avant.has(id));
  };

  // ——— 0. Deux groupes ; la Planche ouverte part sur le compte.
  const g1 = await boiteGroupe(0.35, 0.55);
  const g2 = await boiteGroupe(0.15, 0.3);
  check("deux groupes de la racine", !!g1 && !!g2 && g1 !== g2, `${g1} ${g2}`);
  await attendreDansLaPage(page, async () => ((await (await fetch("/sandbox/planches", { credentials: "include" })).json()).planches ?? []).length > 0, undefined, { timeout: 30000, intervalle: 500 });
  const ouverte = (await planchesServeur())[0];
  check("la Planche ouverte est sur le compte", !!ouverte?.id, JSON.stringify(ouverte));
  const modeleDeuxGroupes = await modele();

  // ——— 1. Extraire en Planche liée (Ctrl+Maj+Espace, Maj+L, X) : nom dans Mesures, une opération.
  await page.evaluate((x) => window.fadiPlanche.choisir([x]), g1);
  const pas = await page.evaluate(() => window.fadiPlanche.pas());
  await deuxTemps("x", "extraire-planche-liee");
  await page.locator("[data-planche-mesures-extrait]").waitFor();
  const propose = await page.locator("[data-planche-mesures]").inputValue();
  check("Mesures propose « <Planche> – extrait »", / – extrait$/.test(propose), propose);
  await page.locator("[data-planche-mesures]").fill("Cuisine");
  await page.locator("[data-planche-mesures]").press("Enter");
  await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations?.references ?? {}).some((r) => r.source?.extraite), undefined, { timeout: 30000 });
  const msg = await message("extrait dans la Planche");
  check("message : 1 objet extrait, version 1 sur votre compte, Annuler le remet", msg === "1 objet extrait dans la Planche « Cuisine » (version 1, sur votre compte) ; il est remplacé ici par sa référence, à la même place. Annuler le remet.", msg);
  const m1 = await modele();
  const ref1 = Object.values(m1.annotations.references)[0];
  check("l'objet a quitté le dessin, l'autre reste", !m1.racine.occurrences[g1] && !!m1.racine.occurrences[g2]);
  check("remplacé par la référence verrouillée à la même place", ref1?.format === "planche" && ref1.verrouille && ref1.placement.x === 0 && ref1.placement.y === 0 && ref1.triangles > 0, JSON.stringify(ref1));
  check("une seule opération", (await page.evaluate(() => window.fadiPlanche.pas())) === pas + 1);
  const cuisine = (await planchesServeur()).find((p) => p.nom === "Cuisine");
  check("la Planche « Cuisine » est sur le compte (version 1)", cuisine?.version === 1 && ref1?.source?.planche === cuisine.id, JSON.stringify(cuisine));
  await racine.locator(`[data-planche-reference='${ref1.id}'][data-etat='chargee']`).waitFor();
  const fiche1 = await texte(racine.locator(`[data-planche-reference='${ref1.id}'] small`));
  check("fiche : « Planche de votre compte · version 1, extraite le … »", /^Planche de votre compte · version 1, extraite le \d\d\.\d\d à \d\d:\d\d$/.test(fiche1), fiche1);
  await page.screenshot({ path: `${OUT}/1-extraite.png` });
  await vue.focus();
  await page.keyboard.press("Control+z");
  await page.waitForFunction((x) => !!window.fadiPlanche.modele().racine.occurrences[x], g1);
  check("Annuler remet l'objet et retire la référence", (await references()).length === 0);
  check("la Planche extraite reste sur le compte", (await planchesServeur()).some((p) => p.id === cuisine?.id));

  // ——— 2. Planche en référence (Ctrl+Maj+Espace, Maj+L, I) : choix parmi les Planches du compte.
  await deuxTemps("i", "reference-planche");
  const choix = racine.locator("[data-planche-choix-planche]");
  await page.waitForFunction(() => { const c = document.querySelector("[data-planche-choix-planche]"); return c && !["lecture"].includes(c.getAttribute("data-planche-choix-planche")); });
  const entrees = await choix.locator("[data-planche-choix-planche-entree]").evaluateAll((l) => l.map((e) => e.getAttribute("data-planche-choix-planche-entree")));
  check("choix : les Planches du compte, sans celle ouverte", entrees.includes(cuisine.id) && !entrees.includes(ouverte.id), JSON.stringify(entrees));
  await choix.locator(`[data-planche-choix-planche-entree='${cuisine.id}']`).click();
  await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations?.references ?? {}).length === 1);
  const ref2 = (await references())[0];
  check("prise : format planche, version 1, verrouillée", ref2.format === "planche" && ref2.source.version === 1 && !ref2.source.extraite && ref2.verrouille, JSON.stringify(ref2.source));
  await racine.locator(`[data-planche-reference='${ref2.id}'][data-etat='chargee']`).waitFor();
  const fiche2 = await texte(racine.locator(`[data-planche-reference='${ref2.id}'] small`));
  check("fiche : « Planche de votre compte · version 1, prise le … · N triangles »", /^Planche de votre compte · version 1, prise le \d\d\.\d\d à \d\d:\d\d · [\d  ]+ triangles$/.test(fiche2), fiche2);
  check("aucun badge de nouvelle version", (await racine.locator("[data-planche-reference-nouvelle]").count()) === 0);

  // ——— 3. Nouvelle version de la source : badge, « Recharger la version 2 », placement gardé.
  const ecrit = await page.evaluate(async ([id, m]) => (await fetch(`/sandbox/planches/${id}`, { method: "PUT", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ nom: "Cuisine", modele: m, versionBase: 1, operations: [] }) })).status, [cuisine.id, modeleDeuxGroupes]);
  check("la source passe à la version 2 sur le serveur", ecrit === 200, String(ecrit));
  check("rien ne change tout seul", (await references())[0].source.version === 1);
  // Ouvrir le choix relit les Planches du compte ; le refermer laisse la fiche.
  await deuxTemps("i", "reference-planche");
  await racine.locator("[data-planche-reference-nouvelle='2']").waitFor({ timeout: 15000 });
  await deuxTemps("i", "reference-planche");
  const badge = await texte(racine.locator("[data-planche-reference-nouvelle='2']"));
  check("« nouvelle version disponible : v2 » et « Recharger la version 2 »", badge === "nouvelle version disponible : v2Recharger la version 2", badge);
  await page.screenshot({ path: `${OUT}/2-nouvelle-version.png` });
  await racine.locator(`[data-planche-reference-recharger-planche='${ref2.id}']`).click();
  await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations?.references ?? {})[0]?.source?.version === 2);
  const ref3 = (await references())[0];
  check("rechargée : version 2, placement gardé, plus de triangles", ref3.source.version === 2 && ref3.version === 2 && JSON.stringify(ref3.placement) === JSON.stringify(ref2.placement) && ref3.triangles > ref2.triangles, `${ref2.triangles} → ${ref3.triangles}`);

  // ——— 4. Une Planche qui prend celle ouverte en référence est refusée (aucune boucle).
  const boucle = await page.evaluate(async ([ouverteId, m]) => {
    const refs = Object.fromEntries(Object.entries(m.annotations.references).map(([k, r]) => [k, { ...r, source: { ...r.source, planche: ouverteId } }]));
    const corps = { nom: "Boucle", modele: { ...m, annotations: { ...m.annotations, references: refs } }, versionBase: 0, operations: [] };
    return (await fetch("/sandbox/planches/pboucle0001", { method: "PUT", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corps) })).status;
  }, [ouverte.id, await modele()]);
  check("une Planche « Boucle » prend celle ouverte en référence", boucle === 200, String(boucle));
  await deuxTemps("i", "reference-planche");
  await page.waitForFunction(() => document.querySelector("[data-planche-choix-planche-entree='pboucle0001']") !== null);
  const refusee = racine.locator("[data-planche-choix-planche-entree='pboucle0001']");
  check("« Boucle » refusée : elle prend déjà cette Planche en référence", (await refusee.isDisabled()) && (await texte(refusee)).endsWith("refusée : elle prend déjà cette Planche en référence"), await texte(refusee));
  await page.screenshot({ path: `${OUT}/3-choix.png` });
  await deuxTemps("i", "reference-planche");

  // ——— 5. Source retirée du compte : listée « introuvable », non affichée, rien n'est supprimé.
  const retire = await page.evaluate(async (id) => (await fetch(`/sandbox/planches/${id}?version=2`, { method: "DELETE", credentials: "include" })).status, cuisine.id);
  check("la source est retirée du compte", retire === 204, String(retire));
  await deuxTemps("i", "reference-planche");
  await racine.locator(`[data-planche-reference='${ref2.id}'][data-etat='introuvable']`).waitFor({ timeout: 15000 });
  const fiche5 = await texte(racine.locator(`[data-planche-reference='${ref2.id}'] small`));
  check("listée « introuvable », toujours dans le dessin", fiche5.endsWith("Planche source introuvable sur votre compte : non affichée") && (await references()).length === 1, fiche5);

  // ——— 6. Clic droit sur un objet : « Extraire en Planche liée ».
  const p = await page.evaluate((x) => { const m = window.fadiPlanche.modele(); const f = Object.values(m.definitions[m.racine.occurrences[x].definition].contenu.sommets); const t = m.racine.occurrences[x].transformation; const c = f.reduce((a, s) => ({ x: a.x + s.position.x / f.length, y: a.y + s.position.y / f.length, z: 0 }), { x: 0, y: 0, z: 0 }); return window.fadiPlanche.versEcran({ x: c.x + t[3], y: c.y + t[7], z: 0 }); }, g2);
  const b = await page.locator("[data-planche-vue] canvas").boundingBox();
  await page.evaluate(() => window.fadiPlanche.choisir([]));
  await page.mouse.click(b.x + p.x, b.y + p.y, { button: "right" });
  await page.waitForFunction(() => (window.fadiPlanche.menu() ?? []).length > 0);
  check("clic droit sur l'objet : « Extraire en Planche liée » au menu", (await page.evaluate(() => window.fadiPlanche.menu())).includes("extraire-planche-liee"), JSON.stringify(await page.evaluate(() => window.fadiPlanche.menu())));
  await page.keyboard.press("Escape");

  check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
} catch (e) {
  check("déroulé de la recette", false, e instanceof Error ? e.message : String(e));
} finally {
  await browser.close();
}
console.log(echecs ? `recette planche-reference-planche : ${echecs} échec(s)` : "recette planche-reference-planche : tout est vert");
process.exit(echecs ? 1 : 0);
