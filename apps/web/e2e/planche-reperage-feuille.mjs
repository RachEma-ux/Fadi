/**
 * Recette « Repérage sur la feuille », lot D4c (C2, volet D : D7-F11-212, -110, R-003, -100, -159 ; maquette
 * `analyses/familles/C2-Presentation/maquettes/d4/c2-d4c-coordonnees-notes-surfaces.png`), dans le panneau Feuilles :
 * - gabarit d'agence d'essai déclarant un symbole « Arbre » (SVG, 6 m réels) ; rectangle de 20 × 10 m ;
 * - feuille, fenêtre de dessus au 1:200 : carroyage « système non déclaré » puis, après le point de base EPSG:2056 déclaré
 *   (Emplacement), croisillons et valeurs E, N ;
 * - points coordonnés (Maj+M, Y) sur deux sommets, tableau projeté posé d'un toucher, export CSV avec le système en tête ;
 * - note du projet saisie dans la table, posée (Maj+M, Z) sur un sommet, légende « article non lié » ;
 * - surface hachurée (Maj+M, Maj+H) sur les quatre sommets : légende et aire calculée ;
 * - symbole du gabarit (Maj+M, Maj+S) posé, tourné de 90° ; flèche de principe à trois points ; aucune erreur JS.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-reperage-feuille node apps/web/e2e/planche-reperage-feuille.mjs
 */
import { mkdirSync, readFileSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-reperage-feuille";
mkdirSync(OUT, { recursive: true });
let echecs = 0;
const check = (nom, ok, detail = "") => {
  console.log(`${ok ? "✓" : "✗"} ${nom}${detail ? ` — ${detail}` : ""}`);
  if (!ok) echecs++;
};

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
const context = await browser.newContext({ viewport: { width: 1440, height: 1600 }, deviceScaleFactor: 1, locale: "fr-CH", acceptDownloads: true });
const page = await context.newPage();
// Consigne de recette : un sélecteur de fichier éventuel est intercepté dès la création de la page.
page.on("filechooser", () => {});
page.setDefaultTimeout(30000);
const erreurs = [];
page.on("pageerror", (e) => erreurs.push(e.message));
await inscrireDansLaPage(page, `reperage-feuille-${Date.now()}@example.com`, "planche-reperage-feuille-ci-123", BASE);
await page.waitForURL(/\/(accueil|projets)$/);
await page.goto(`${BASE}/sandbox`);
await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
await page.waitForFunction(() => !!window.fadiPlanche);
await page.waitForTimeout(800);

const racine = page.locator("[data-sandbox-planche]");
const vue = page.locator("[data-planche-vue]");
const modele = () => page.evaluate(() => window.fadiPlanche.modele());
const feuille = async () => Object.values((await modele()).annotations?.feuilles ?? {})[0];
const porte = async (id, touche) => {
  await vue.focus();
  await page.keyboard.press("Control+Shift+Space");
  await page.keyboard.press("Shift+M");
  await page.locator(`[data-planche-deux-temps-commande='${id}']`).waitFor();
  await page.keyboard.press(touche);
};

// --- Gabarit d'agence d'essai avec un symbole 2D ----------------------------------------------------------------------------
const svgArbre = '<svg viewBox="0 0 10 10"><circle cx="5" cy="5" r="5"/><line x1="0" y1="5" x2="10" y2="5"/><line x1="5" y1="0" x2="5" y2="10"/></svg>';
const gabarit = {
  format: "fadi-gabarit/1",
  nom: "Agence · Repérage",
  source: "Gabarit d'essai de la recette (aucune donnée réelle)",
  unite: "m",
  pas: 0.001,
  balises: [{ nom: "Projeté", couleur: "#1d2a25" }],
  symboles: [{ nom: "Arbre", svg: svgArbre, taille: 6, reel: true }],
};
await vue.focus();
await page.keyboard.press("Control+Shift+9");
const pGabarit = racine.locator("[data-planche-panneau='gabarit']");
await pGabarit.waitFor();
await page.locator("[data-planche-gabarit-fichier]").setInputFiles({ name: "agence-reperage.fadi-gabarit.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(gabarit), "utf8") });
await pGabarit.locator("[data-planche-gabarit-note]").waitFor();
await pGabarit.locator("[data-planche-commande='creer-planche-gabarit']").click();
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.balises ?? {}).length === 1, null, { timeout: 30000 });

// --- Rectangle de 20 × 10 m -------------------------------------------------------------------------------------------------
const boite = await page.locator("[data-planche-vue] canvas").boundingBox();
await vue.focus();
await page.keyboard.press("r");
await page.mouse.move(boite.x + boite.width * 0.4, boite.y + boite.height * 0.5, { steps: 4 });
await page.mouse.click(boite.x + boite.width * 0.4, boite.y + boite.height * 0.5);
await page.mouse.move(boite.x + boite.width * 0.4 + 60, boite.y + boite.height * 0.5 + 30, { steps: 4 });
await page.keyboard.type("20;10");
await page.keyboard.press("Enter");
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().racine.faces).length >= 1);
await page.keyboard.press("Space");
await page.evaluate(() => window.fadiPlanche.choisir([]));

// --- Feuille, fenêtre de dessus au 1:200 ------------------------------------------------------------------------------------
const panneau = page.locator("[data-planche-feuilles]");
await vue.focus();
await page.keyboard.press("Control+Alt+Shift+Digit1");
await panneau.waitFor();
await vue.focus();
await page.keyboard.press("Control+Alt+Shift+Digit2");
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations?.feuilles ?? {}).length === 1);
await page.locator("[data-planche-panneau='feuilles'] [data-planche-commande='ajouter-fenetre']").click();
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations.feuilles)[0].fenetres.length === 1);
await panneau.locator("[data-planche-fenetre-champ='echelle']").selectOption("200");
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations.feuilles)[0].fenetres[0].echelle === 200);
const apercu = async () => decodeURIComponent((await panneau.locator("[data-planche-feuille-apercu]").getAttribute("src")) ?? "");
const img = panneau.locator("[data-planche-feuille-apercu]");
// Toucher un point du papier (mm) sur l'aperçu.
const toucherPapier = async (x, y) => {
  const svg = await apercu();
  const [, , L, H] = (svg.match(/viewBox="([^"]+)"/)?.[1] ?? "0 0 420 297").split(/\s+/).map(Number);
  await img.scrollIntoViewIfNeeded();
  const r = await img.boundingBox();
  await page.mouse.click(r.x + (x / L) * r.width, r.y + (y / H) * r.height);
  await page.waitForTimeout(80);
};

// --- Carroyage : sans point de base, « système non déclaré » ----------------------------------------------------------------
const puceCarroyage = panneau.locator("[data-planche-annotation='carroyage']");
await puceCarroyage.click();
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations.feuilles)[0].fenetres[0].carroyage === true);
let svg = await apercu();
check("carroyage sans point de base : « système non déclaré », rien tracé", svg.includes("système non déclaré") && !/>E \d/.test(svg));
check("réglage : « Tous les 10 m » au 1:200, système non déclaré", (await puceCarroyage.textContent()).includes("10 m") && (await panneau.locator("[data-planche-reperage-systeme='']").count()) === 1);

// --- Point de base déclaré (Emplacement) ------------------------------------------------------------------------------------
await page.locator("[data-planche-menu-ouvrir]").click();
await page.locator('[data-planche-menu-item="extensions"]').click();
await page.locator('[data-planche-extensions] [data-planche-extension-interrupteur="emplacement"]').click();
await page.waitForTimeout(600);
await page.keyboard.press("Escape");
await page.keyboard.press("Escape");
await vue.focus();
await page.keyboard.press("Control+Shift+B");
const section = page.locator("[data-planche-point-de-base]");
await section.waitFor();
const champ = (c) => section.locator(`[data-planche-point-de-base-champ='${c}']`);
await champ("e").fill("2 600 000");
await champ("n").fill("1 200 000");
await champ("systeme").fill("EPSG:2056");
await champ("rotation").fill("0");
await champ("rotation").press("Enter");
await page.waitForFunction(() => window.fadiPlanche.modele().annotations?.reglages?.pointDeBase?.systeme === "EPSG:2056");
await vue.focus();
await page.keyboard.press("Control+Alt+Shift+Digit1");
await panneau.waitFor();
await page.waitForTimeout(300);
if ((await panneau.locator("[data-planche-annotation='carroyage']").count()) === 0) {
  const f = await feuille();
  const w0 = f.fenetres[0];
  await toucherPapier(w0.x + 5, w0.y + 5);
}
await panneau.locator("[data-planche-reperage-systeme='EPSG:2056']").waitFor();
svg = await apercu();
check("carroyage avec point de base : croisillons, valeurs « E 2 600 … » et « N 1 200 … »", !svg.includes("système non déclaré") && />E 2 600 \d{3}</.test(svg) && />N 1 200 \d{3}</.test(svg));
await panneau.locator("[data-planche-feuille-apercu]").screenshot({ path: `${OUT}/1-carroyage.png` });

// --- Points coordonnés (Maj+M, Y) ------------------------------------------------------------------------------------------
await porte("points-coordonnes", "y");
await panneau.locator("[data-planche-reperage='point']").waitFor();
const sommets = panneau.locator("[data-planche-cote-sommet]");
await sommets.first().waitFor();
check("mode point : sommets du modèle accrochables", (await sommets.count()) >= 4, String(await sommets.count()));
// Les quatre coins du rectangle sur l'écran (pour le contour de la surface).
const coins = [];
{
  const [, , L, H] = ((await apercu()).match(/viewBox="([^"]+)"/)?.[1] ?? "0 0 420 297").split(/\s+/).map(Number);
  for (let i = 0; i < Math.min(4, await sommets.count()); i++) {
    const st = await sommets.nth(i).evaluate((e) => ({ l: parseFloat(e.style.left), t: parseFloat(e.style.top) }));
    coins.push({ x: (st.l / 100) * L, y: (st.t / 100) * H });
  }
}
await sommets.nth(0).click();
await page.waitForFunction(() => (Object.values(window.fadiPlanche.modele().annotations.feuilles)[0].fenetres[0].pointsCoordonnes ?? []).length === 1);
await sommets.nth(2).click();
await page.waitForFunction(() => (Object.values(window.fadiPlanche.modele().annotations.feuilles)[0].fenetres[0].pointsCoordonnes ?? []).length === 2);
let w = (await feuille()).fenetres[0];
check("P1 et P2 posés sur deux sommets", w.pointsCoordonnes.map((p) => p.numero).join(",") === "1,2");
const wModele = await page.evaluate(() => window.fadiPlanche.modele());
check("D5 : points liés à deux identifiants de sommets natifs distincts",
  new Set(w.pointsCoordonnes.map((p) => p.sommet)).size === 2 &&
  w.pointsCoordonnes.every((p) => p.sommet &&
    Object.hasOwn(wModele.racine.sommets, p.sommet)));
svg = await apercu();
check("P1 et P2 numérotés sur l'aperçu", svg.includes(">P1<") && svg.includes(">P2<"));
await panneau.locator("[data-planche-reperage-terminer]").click();

// Tableau projeté posé d'un toucher, export CSV.
await panneau.locator("[data-planche-reperage-systeme-choix]").selectOption("projete");
await panneau.locator("[data-planche-reperage-placer-tableau]").click();
await panneau.locator("[data-planche-reperage='tableau']").waitFor();
await toucherPapier(250, 40);
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations.feuilles)[0].tableauPoints?.systeme === "projete", null, { timeout: 5000 }).catch(async (e) => { console.log(await panneau.locator("[data-planche-feuilles-erreur], [data-planche-reperage]").allTextContents(), JSON.stringify((await feuille()).tableauPoints)); await panneau.screenshot({ path: `${OUT}/echec-tableau.png` }); throw e; });
svg = await apercu();
check("tableau des points projeté : système EPSG:2056 et valeurs E lues du point de base", svg.includes("EPSG:2056") && svg.includes(">E<") && svg.includes(">N<") && /2600\d{3},\d{3}/.test(svg));
const [telechargement] = await Promise.all([page.waitForEvent("download"), panneau.locator("[data-planche-reperage-csv]").click()]);
const csv = readFileSync(await telechargement.path(), "utf8");
check("CSV : système en tête, puis N°;E;N;H et deux lignes", csv.split("\n")[0].startsWith("# Système EPSG:2056") && csv.split("\n")[1] === "N°;E;N;H" && csv.trim().split("\n").length === 4, csv.split("\n").slice(0, 2).join(" | "));
check("H « non évaluée » sans niveau de référence", csv.includes("non évaluée"));

// --- Notes repérées (Maj+M, Z) ---------------------------------------------------------------------------------------------
await panneau.locator("[data-planche-notes-projet] > summary").click();
const nouvelle = (c) => panneau.locator(`[data-planche-note-champ='${c}']`);
await nouvelle("code").fill("M2");
await nouvelle("texte").fill("Enduit minéral");
await nouvelle("lot").fill("Maçonnerie");
await panneau.locator("[data-planche-note-ajouter]").click();
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations?.notes ?? {}).length === 1);
check("note M2 ajoutée à la table du projet", (await panneau.locator("[data-planche-note-projet='M2']").count()) === 1);
await porte("noter-objet", "z");
await panneau.locator("[data-planche-reperage='note']").waitFor();
check("la note est proposée dans le mode", (await panneau.locator("[data-planche-reperage-note] option").count()) === 1);
await sommets.nth(1).click();
await page.waitForFunction(() => (Object.values(window.fadiPlanche.modele().annotations.feuilles)[0].fenetres[0].notes ?? []).length === 1);
svg = await apercu();
check("bulle M2 posée ; légende « Maçonnerie » avec « article non lié »", svg.includes(">M2<") && svg.includes("Maçonnerie") && svg.includes("article non lié"));
await panneau.locator("[data-planche-reperage-terminer]").click();

// --- Surface hachurée (Maj+M, Maj+H) ----------------------------------------------------------------------------------------
await porte("surface-hachuree", "Shift+H");
await panneau.locator("[data-planche-reperage='surface']").waitFor();
await panneau.locator("[data-planche-reperage-legende]").fill("Emprise");
// Les sommets d'accroche ne sont pas listés dans l'ordre du contour : on les touche dans l'ordre angulaire autour du centre.
const centre = { x: coins.reduce((a, c) => a + c.x, 0) / coins.length, y: coins.reduce((a, c) => a + c.y, 0) / coins.length };
coins.sort((a, b) => Math.atan2(a.y - centre.y, a.x - centre.x) - Math.atan2(b.y - centre.y, b.x - centre.x));
for (const c of coins) await toucherPapier(c.x, c.y);
check("quatre points du contour saisis", (await panneau.locator("[data-planche-reperage]").getAttribute("data-planche-reperage-points")) === "4");
await panneau.locator("[data-planche-reperage-fermer]").click();
await page.waitForFunction(() => (Object.values(window.fadiPlanche.modele().annotations.feuilles)[0].fenetres[0].surfaces ?? []).length === 1);
const aire = await panneau.locator("[data-planche-surface-aire]").textContent();
const aireNum = Number(aire.replace(/[^\d,]/g, "").replace(",", "."));
check("aire calculée : 200,00 m² (20 × 10 m, coins accrochés aux sommets)", Math.abs(aireNum - 200) < 0.05, aire);
svg = await apercu();
check("légende « Emprise · … m² » sur la feuille", /Emprise · \d+,\d\d m²/.test(svg));
await panneau.locator("[data-planche-surface-legende]").fill("Emprise bâtie");
await panneau.locator("[data-planche-surface-legende]").press("Enter");
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations.feuilles)[0].fenetres[0].surfaces[0].legende === "Emprise bâtie");
check("légende modifiée en un pas", true);
await panneau.locator("[data-planche-reperage-terminer]").click();
await panneau.locator("[data-planche-reperage-fenetre]").screenshot({ path: `${OUT}/2-reglages-fenetre.png` });

// --- Symbole du gabarit (Maj+M, Maj+S) et flèche de principe ---------------------------------------------------------------
await porte("poser-symbole", "Shift+S");
await panneau.locator("[data-planche-reperage='symbole']").waitFor();
check("bibliothèque : le symbole « Arbre » du gabarit", (await panneau.locator("[data-planche-reperage-symbole] option").count()) === 1);
w = (await feuille()).fenetres[0];
await toucherPapier(w.x + 20, w.y + 20);
await page.waitForFunction(() => (Object.values(window.fadiPlanche.modele().annotations.feuilles)[0].symboles ?? []).length === 1);
const sym = (await feuille()).symboles[0];
check("symbole posé en mètres réels, lié à la fenêtre", sym.nom === "Arbre" && sym.taille === 6 && sym.fenetre === w.id);
await panneau.locator("[data-planche-reperage-genre='fleche']").click();
await panneau.locator("[data-planche-reperage='fleche']").waitFor();
await toucherPapier(250, 150);
await toucherPapier(290, 150);
await toucherPapier(290, 180);
await panneau.locator("[data-planche-reperage-fleche-finir]").click();
await page.waitForFunction(() => (Object.values(window.fadiPlanche.modele().annotations.feuilles)[0].fleches ?? []).length === 1);
check("flèche de principe à trois points", (await feuille()).fleches[0].points.length === 3);
await panneau.locator("[data-planche-reperage-terminer]").click();
await panneau.locator("[data-planche-symbole-tourner]").click();
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations.feuilles)[0].symboles[0].rotation === 90);
check("symbole tourné de 90° en un pas", true);
await panneau.locator("[data-planche-feuille-apercu]").screenshot({ path: `${OUT}/3-feuille.png` });
await panneau.locator("[data-planche-reperage-feuille]").screenshot({ path: `${OUT}/4-annotations-feuille.png` });
await panneau.screenshot({ path: `${OUT}/5-panneau.png` });

check("aucune erreur JS", erreurs.length === 0, erreurs.join(" | "));
await browser.close();
console.log(echecs ? `${echecs} échec(s)` : "Recette « Repérage sur la feuille » : tout est vert.");
process.exit(echecs ? 1 : 0);
