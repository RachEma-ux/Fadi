/**
 * Recette de la famille F02 « Modification », lot 5 « Projeter sur une face » et « Déformer » (maquettes
 * `f02-lot5a-projeter.png`, `f02-lot5b-effiler.png`, `f02-lot5c-tordre-cisailler.png`, validées le 30 novembre 2026, point 85) :
 * - Ctrl+Maj+Espace, Maj+Q, S choisit Projeter sur une face ; panneau (perpendiculaire et groupe par défaut) ; contour de
 *   4 arêtes au-dessus d'un pan de toit, clic sur le pan, bouton Projeter → un groupe « Projection » posé sur le pan, un pas ;
 * - Ctrl+Maj+Espace, Maj+Q, D choisit Déformer ; panneau (Effiler, profil droit, axe bleu par défaut) ; « 50 » tapé dans
 *   Mesures → le dessus de la boîte devient 0,50 × 0,50, un pas ; Annuler ;
 * - poignée glissée vers l'axe : l'échelle apparaît dans Mesures ; Tordre : 12 tranches, « 90 » → un pas, faces redécoupées ;
 * - aucune erreur JavaScript. Captures dans OUT.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-f02-lot5 node apps/web/e2e/planche-f02-lot5.mjs
 */
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { pointVisiblePlanche } from "./lib-cible-planche.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-f02-lot5";
mkdirSync(OUT, { recursive: true });
let echecs = 0;
const check = (nom, ok, detail = "") => {
  console.log(`${ok ? "✓" : "✗"} ${nom}${detail ? ` — ${detail}` : ""}`);
  if (!ok) echecs++;
};

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, locale: "fr-CH" });
const page = await context.newPage();
page.setDefaultTimeout(30000);
const erreurs = [];
page.on("pageerror", (e) => erreurs.push(e.message));
await inscrireDansLaPage(page, `f02l5-${Date.now()}@example.com`, "planche-f02-ci-123", BASE);
await page.waitForURL(/\/(accueil|projets)$/);
await page.goto(`${BASE}/sandbox`);
await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
await page.waitForFunction(() => !!window.fadiPlanche);
await page.waitForTimeout(800);

const vue = page.locator("[data-planche-vue]");
const mesures = page.locator("[data-planche-mesures]");
const pas = () => page.evaluate(() => window.fadiPlanche.pas());
const corps = async () => (await page.locator("body").textContent()) ?? "";
const taper = async (texte) => {
  await mesures.fill(texte);
  await mesures.press("Enter");
};
const pt = (p) => `[${p.map((x) => String(x).replace(".", ",")).join(";")}]`;
const boucle = async (points) => {
  await vue.focus();
  await page.keyboard.press("l");
  await page.waitForFunction(() => window.fadiPlanche.outil() === "ligne");
  for (const p of [...points, points[0]]) await taper(pt(p));
  await vue.focus();
  await page.keyboard.press("Escape");
};
const survoler = async (p) => {
  const e = await pointVisiblePlanche(page, p);
  await page.mouse.move(e.x - 5, e.y - 3, { steps: 3 });
  await page.mouse.move(e.x, e.y, { steps: 3 });
  return e;
};
const cliquer = async (p) => {
  const e = await survoler(p);
  await page.mouse.click(e.x, e.y);
};
const porte = async (lettre, id) => {
  await vue.focus();
  await page.keyboard.press("Control+Shift+Space");
  await page.keyboard.press("Shift+Q");
  await page.locator(`[data-planche-deux-temps-commande='outil:${id}']`).waitFor();
  await page.keyboard.press(lettre);
  await page.waitForFunction((id) => window.fadiPlanche.outil() === id, id);
};
const occurrences = () => page.evaluate(() => Object.keys(window.fadiPlanche.modele().racine.occurrences).length);
const toutChoisir = () =>
  page.evaluate(() => {
    const c = window.fadiPlanche.modele().racine;
    window.fadiPlanche.choisir([...Object.keys(c.faces), ...Object.keys(c.aretes), ...Object.keys(c.occurrences)]);
  });

// --- Projeter sur une face : pan de toit (pente 26,6°) et contour au-dessus ------------------------------------------------
await boucle([[0, 0, 0], [4, 0, 0], [4, 3, 1.5], [0, 3, 1.5]]);
await boucle([[1.2, 1, 3], [2.8, 1, 3], [2.8, 2, 3], [1.2, 2, 3]]);
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().racine.faces).length === 2);
await page.evaluate(() => {
  const c = window.fadiPlanche.modele().racine;
  window.fadiPlanche.choisir(Object.values(c.aretes).filter((a) => c.sommets[a.a].position.z > 2.9 && c.sommets[a.b].position.z > 2.9).map((a) => a.id));
});
await vue.focus();
await page.keyboard.press("Control+Shift+Space");
await page.keyboard.press("Shift+Q");
await page.locator("[data-planche-deux-temps-commande='outil:projeter-face']").waitFor();
check("famille Modification : Projeter sur une face (S) et Déformer (D) listés", ((await page.locator("[data-planche-deux-temps-commande='outil:projeter-face']").textContent()) ?? "").includes("Projeter sur une face") && ((await page.locator("[data-planche-deux-temps-commande='outil:deformer']").textContent()) ?? "").includes("Déformer"));
await page.keyboard.press("s");
await page.waitForFunction(() => window.fadiPlanche.outil() === "projeter-face");
check("Ctrl+Maj+Espace, Maj+Q, S choisit Projeter sur une face", true);
const pp = page.locator("[data-planche-panneau='projeter-face']");
await pp.waitFor();
check("panneau : perpendiculaire et groupe par défaut", (await pp.locator("[data-planche-projeter-direction='face']").isChecked()) && (await pp.locator("[data-planche-projeter-resultat='groupe']").isChecked()));
check("barre d'état : cliquer la face cible", (await corps()).includes("Projeter sur une face : cliquez la face cible ; aperçu en bleu."));
await cliquer({ x: 0.5, y: 0.5, z: 0.25 });
await page.waitForFunction(() => document.querySelector("[data-planche-projeter-projetees]")?.getAttribute("data-planche-projeter-projetees") === "4");
check("aperçu : 4 arêtes projetées, pente 26,6°", ((await pp.locator("[data-planche-projeter-aire]").textContent()) ?? "").includes("pente 26,6°"), (await pp.locator("[data-planche-projeter-aire]").textContent()) ?? "");
await page.screenshot({ path: `${OUT}/5a-projeter.png` });
const pas0 = await pas();
await pp.locator("[data-planche-projeter-appliquer]").click();
await page.waitForFunction((n) => window.fadiPlanche.pas() === n + 1, pas0);
check("bouton Projeter : un pas, un groupe posé, le pan intact (2 faces)", (await occurrences()) === 1 && (await page.evaluate(() => Object.keys(window.fadiPlanche.modele().racine.faces).length)) === 2);
check("opération « Projeter sur une face » à l'historique", (await page.evaluate(() => window.fadiPlanche.derniereOperation())) === "Projeter sur une face");
const surLePan = await page.evaluate(() => {
  const m = window.fadiPlanche.modele();
  const occ = Object.values(m.racine.occurrences)[0];
  return Object.values(m.definitions[occ.definition].contenu.sommets).every((s) => Math.abs(-s.position.y + 2 * s.position.z) < 1e-6);
});
check("les arêtes projetées sont sur le plan du pan", surLePan);

// --- Déformer : boîte 1 × 1 × 2,4 à gauche (hors du panneau, qui couvre la droite de la vue) ---------------------------------------------------------------------------------
await vue.focus();
await page.keyboard.press("Escape");
await page.keyboard.press("Escape");
await boucle([[-3, 0, 0], [-2, 0, 0], [-2, 1, 0], [-3, 1, 0]]);
await vue.focus();
await page.keyboard.press("p");
await page.waitForFunction(() => window.fadiPlanche.outil() === "pousser-tirer");
await cliquer({ x: -2.5, y: 0.5, z: 0 });
await taper("2,4");
await vue.focus();
await page.keyboard.press("Escape");
const zmax = () => page.evaluate(() => Math.max(...Object.values(window.fadiPlanche.modele().racine.sommets).filter((s) => s.position.x < -1).map((s) => Math.abs(s.position.z))));
check("boîte de 2,40 m de haut", Math.abs((await zmax()) - 2.4) < 1e-6, String(await zmax()));
const choisirBoite = () =>
  page.evaluate(() => {
    const c = window.fadiPlanche.modele().racine;
    const boite = (ids) => ids.every((s) => c.sommets[s].position.x < -1);
    window.fadiPlanche.choisir([...Object.values(c.faces).filter((f) => boite(f.exterieur)).map((f) => f.id), ...Object.values(c.aretes).filter((a) => boite([a.a, a.b])).map((a) => a.id)]);
  });
await choisirBoite();
await porte("d", "deformer");
check("Ctrl+Maj+Espace, Maj+Q, D choisit Déformer", true);
const pd = page.locator("[data-planche-panneau='deformer']");
await pd.waitFor();
check("panneau : Effiler, profil droit, axe bleu par défaut", (await pd.locator("[data-planche-deformer-choix='effiler']").isChecked()) && (await pd.locator("[data-planche-deformer-profil='droit']").isChecked()) && (await pd.locator("[data-planche-deformer-axe='z']").isChecked()));
const haut = () =>
  page.evaluate(() => {
    const c = window.fadiPlanche.modele().racine;
    const zs = Object.values(c.sommets).filter((s) => s.position.x < -1).map((s) => s.position);
    const z = Math.max(...zs.map((p) => Math.abs(p.z)));
    const h = zs.filter((p) => Math.abs(Math.abs(p.z) - z) < 1e-6);
    return { dx: Math.max(...h.map((p) => p.x)) - Math.min(...h.map((p) => p.x)), dy: Math.max(...h.map((p) => p.y)) - Math.min(...h.map((p) => p.y)), n: h.length, total: zs.length };
  });
const pas1 = await pas();
await taper("50");
await page.waitForFunction((n) => window.fadiPlanche.pas() === n + 1, pas1);
const h1 = await haut();
check("effiler 50 % : le dessus devient 0,50 × 0,50, un pas", Math.abs(h1.dx - 0.5) < 1e-6 && Math.abs(h1.dy - 0.5) < 1e-6, JSON.stringify(h1));
check("opération « Déformer » à l'historique", (await page.evaluate(() => window.fadiPlanche.derniereOperation())) === "Déformer");
await page.screenshot({ path: `${OUT}/5b-effiler.png` });
await vue.focus();
await page.keyboard.press("Control+z");
await page.waitForFunction((n) => window.fadiPlanche.pas() === n, pas1);
check("Annuler : la boîte revient (1,00 × 1,00)", Math.abs((await haut()).dx - 1) < 1e-6);
// Annuler vide la sélection : la boîte est rechoisie.
await choisirBoite();

// --- Poignée ----------------------------------------------------------------------------------------------------------
const ecran = (p) => page.evaluate((p) => window.fadiPlanche.versEcran(p), p);
const zh = await zmax();
const signe = (await page.evaluate(() => Math.max(...Object.values(window.fadiPlanche.modele().racine.sommets).filter((s) => s.position.x < -1).map((s) => s.position.z)))) > 0 ? 1 : -1;
const box = await page.locator("[data-planche-vue] canvas").first().boundingBox();
const a = await ecran({ x: -2, y: 0.5, z: signe * zh });
const b = await ecran({ x: -2.25, y: 0.5, z: signe * zh });
if (a && b && box) {
  // versEcran rend des coordonnées dans le canevas de la vue.
  await page.mouse.move(box.x + a.x, box.y + a.y, { steps: 3 });
  await page.mouse.down();
  await page.mouse.move(box.x + (a.x + b.x) / 2, box.y + (a.y + b.y) / 2, { steps: 4 });
  await page.mouse.move(box.x + b.x, box.y + b.y, { steps: 4 });
  await page.mouse.up();
  await page.waitForTimeout(300);
}
const valeurPoignee = (await pd.locator("[data-planche-deformer-valeur]").textContent()) ?? "";
check("poignée glissée vers l'axe : l'échelle s'affiche (environ 50 %)", /^(4\d|5\d),\d %$/.test(valeurPoignee.trim()), valeurPoignee);
await page.screenshot({ path: `${OUT}/5b-poignee.png` });

// --- Tordre -----------------------------------------------------------------------------------------------------------
await pd.locator("[data-planche-deformer-choix='tordre']").check();
await page.waitForFunction(() => document.querySelector("[data-planche-panneau='deformer']")?.getAttribute("data-planche-deformer-mode") === "tordre");
check("Tordre : 12 tranches par défaut", (await pd.locator("[data-planche-deformer-tranches]").inputValue()) === "12" && (await pd.locator("[data-planche-deformer-tranches-effectives]").getAttribute("data-planche-deformer-tranches-effectives")) === "12");
const pas2 = await pas();
await taper("90");
await page.waitForFunction((n) => window.fadiPlanche.pas() === n + 1, pas2);
const h2 = await haut();
check("tordre 90° : un pas, la boîte redécoupée en 12 tranches (13 × 4 sommets)", h2.total === 52, JSON.stringify(h2));
await page.screenshot({ path: `${OUT}/5c-tordre.png` });

check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
await browser.close();
if (echecs) {
  console.log(`${echecs} contrôle(s) en échec`);
  process.exit(1);
}
console.log("Recette F02 lot 5 : tout est vert");
