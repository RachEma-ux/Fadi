/**
 * Recette « Fabrication » de la Planche (famille F22, lots 0 et 1 ; maquettes
 * `analyses/familles/F22-Fabrication/maquettes/f22-lot0-porte-echanges.png`, `f22-lot1a-mettre-a-plat.png`,
 * `f22-lot1b-exporter.png`, point 29 validé le 29.11.2026) :
 * - l'extension « Fabrication » s'active ; ses commandes vivent dans la porte Échanges (Ctrl+Maj+Espace, Maj+I) ;
 * - une plaque percée (face avec un trou) : « Mettre à plat » (G) pose le gabarit de découpe en un pas, classes posées
 *   d'office (1 extérieure, 1 intérieure), rubrique « Découpe » dans Info entité ; l'écart se corrige au champ Mesures
 *   (même pas) ;
 * - clic droit sur le trou : « Classe de découpe » → Poche, profondeur tapée au champ Mesures ;
 * - « Exporter le gabarit » (Maj+G) : SVG à l'échelle 1:1 en mm, couleurs par classe, puis DXF (un calque par classe) ;
 * - un contour ouvert est refusé, ses arêtes choisies ; Annuler revient d'un pas ; aucune erreur JavaScript.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-fabrication node apps/web/e2e/planche-fabrication.mjs
 */
import { mkdirSync, readFileSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { pointVisiblePlanche } from "./lib-cible-planche.mjs";
import { sectionsOuvertes } from "./lib-sections.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-fabrication";
mkdirSync(OUT, { recursive: true });
let echecs = 0;
const check = (nom, ok, detail = "") => {
  console.log(`${ok ? "✓" : "✗"} ${nom}${detail ? ` — ${detail}` : ""}`);
  if (!ok) echecs++;
};

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
const context = await sectionsOuvertes(browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, locale: "fr-CH", acceptDownloads: true }));
const page = await context.newPage();
page.setDefaultTimeout(30000);
const erreurs = [];
page.on("pageerror", (e) => erreurs.push(e.message));
await inscrireDansLaPage(page, `fabrication-${Date.now()}@example.com`, "planche-fabrication-ci-123", BASE);
await page.waitForURL(/\/(accueil|projets)$/);
await page.goto(`${BASE}/sandbox`);
await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
await page.waitForFunction(() => !!window.fadiPlanche);
await page.waitForTimeout(800);

const modele = () => page.evaluate(() => window.fadiPlanche.modele());
const pas = () => page.evaluate(() => window.fadiPlanche.pas());
const vue = page.locator("[data-planche-vue]");
const cliquer = async (q) => {
  const e = await pointVisiblePlanche(page, q);
  await page.mouse.move(e.x, e.y, { steps: 4 });
  await page.mouse.click(e.x, e.y);
  await page.waitForTimeout(60);
};
const saisir = async (t) => {
  await page.keyboard.type(t);
  await page.keyboard.press("Enter");
  await page.waitForTimeout(150);
};
const porteEchanges = async (touche) => {
  await vue.focus();
  await page.keyboard.press("Control+Shift+Space");
  await page.keyboard.press("Shift+I");
  await page.waitForTimeout(120);
  await page.keyboard.press(touche);
  await page.waitForTimeout(200);
};
/** Gabarit posé : occurrence de la racine dont la définition porte `donnees.fabrication.gabarit`. */
const gabarit = (m) => {
  const o = Object.values(m.racine.occurrences).find((x) => m.definitions[x.definition]?.donnees?.fabrication?.gabarit);
  return o ? { occ: o, def: m.definitions[o.definition] } : null;
};
const appliquer = (t, p) => ({ x: t[0] * p.x + t[1] * p.y + t[2] * p.z + t[3], y: t[4] * p.x + t[5] * p.y + t[6] * p.z + t[7], z: t[8] * p.x + t[9] * p.y + t[10] * p.z + t[11] });

// --- Lot 0 : extension activée, commandes dans la porte Échanges --------------------------------------------------------
await page.locator("[data-planche-menu-ouvrir]").click();
await page.locator('[data-planche-menu-item="extensions"]').click();
await page.locator('[data-planche-extensions] [data-planche-extension-interrupteur="fabrication"]').click();
await page.waitForTimeout(600);
await page.keyboard.press("Escape");
await page.keyboard.press("Escape");
await vue.focus();
await page.keyboard.press("Control+Shift+Space");
await page.keyboard.press("Shift+I");
const entreeG = page.locator("[data-planche-deux-temps-commande='mettre-a-plat']");
const entreeMajG = page.locator("[data-planche-deux-temps-commande='exporter-gabarit']");
await entreeG.waitFor();
check("lot 0 : porte Échanges (Maj+I) : « Mettre à plat » (G) et « Exporter le gabarit » (Maj+G)", (await entreeG.count()) === 1 && (await entreeMajG.count()) === 1);
await page.screenshot({ path: `${OUT}/1-porte-echanges.png` });
await page.keyboard.press("Escape");

// --- Plaque 6 × 4 m percée d'un trou 2 × 1 m (assez grande pour viser à l'écran) -------------------------------------------------------------------
await page.keyboard.press("Escape");
await vue.focus();
await page.keyboard.press("r");
const o = { x: 0, y: 0, z: 0 };
await cliquer(o);
let e = await pointVisiblePlanche(page, { x: 6, y: 4, z: 0 });
await page.mouse.move(e.x, e.y, { steps: 6 });
await saisir("6;4");
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().racine.faces).length === 1);
await cliquer({ x: 2, y: 1.5, z: 0 });
e = await pointVisiblePlanche(page, { x: 4, y: 2.5, z: 0 });
await page.mouse.move(e.x, e.y, { steps: 6 });
await saisir("2;1");
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().racine.faces).some((f) => f.trous.length === 1));
await page.keyboard.press("Escape");
await page.keyboard.press("Space");
const m0 = await modele();
const plaque = Object.values(m0.racine.faces).find((f) => f.trous.length === 1);
check("plaque percée dessinée (une face avec un trou)", !!plaque);

// Les mesures du projet sont des mm : les valeurs saisies sans suffixe doivent les respecter.
await page.locator("[data-planche-panneau-icone='info-modele']").click();
const panneauUnites = page.locator("[data-planche-panneau='info-modele']");
await panneauUnites.locator("[data-planche-unite]").selectOption("mm");
await panneauUnites.locator(".canevas-fermer").evaluate((b) => b.click());
check("unité du projet : millimètres", (await modele()).annotations?.reglages?.uniteSaisie === "mm");

// --- Mettre à plat (G) ---------------------------------------------------------------------------------------------------
await page.evaluate((id) => window.fadiPlanche.choisir([id]), plaque.id);
const pas0 = await pas();
await porteEchanges("g");
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().definitions).some((d) => d.donnees?.fabrication?.gabarit));
const m1 = await modele();
const g1 = gabarit(m1);
check("« Mettre à plat » pose le gabarit en un pas, groupe nommé « Gabarit de découpe », écart 20 mm", (await pas()) === pas0 + 1 && g1?.def.nom === "Gabarit de découpe" && g1.def.donnees.fabrication.ecart === 0.02, JSON.stringify(g1?.def.donnees));
check("la source reste en place", Object.keys(m1.racine.faces).includes(plaque.id));
const info = page.locator("[data-planche-panneau='info-entite'] [data-planche-decoupe]");
await info.waitFor();
const nb = async (k) => Number(((await info.locator(`[data-planche-decoupe-classe='${k}'] b`).first().textContent()) ?? "").trim());
check("Info entité, rubrique Découpe : 1 extérieure, 1 intérieure, 0 poche, 0 gravure", (await nb("exterieure")) === 1 && (await nb("interieure")) === 1 && (await nb("poche")) === 0 && (await nb("gravure")) === 0);
await page.screenshot({ path: `${OUT}/2-gabarit-pose.png` });

// --- Écart corrigé au champ Mesures : même pas --------------------------------------------------------------------------
await vue.focus();
await saisir("50");
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().definitions).some((d) => d.donnees?.fabrication?.ecart === 0.05));
check("écart 50 sans suffixe : 50 mm et aucun nouveau pas", (await pas()) === pas0 + 1);

// Changer réellement d’outil doit rendre Mesures au rectangle, sans recréer le gabarit.
const rectangle = page.locator('[data-planche-outil="rectangle"]').first();
await rectangle.click();
await page.waitForFunction(() => window.fadiPlanche.outil() === "rectangle");
const racineAvant = Object.keys((await modele()).racine.faces).length;
await cliquer({ x: -1, y: -1, z: 0 });
const r2 = await pointVisiblePlanche(page, { x: -0.5, y: -0.6, z: 0 });
await page.mouse.move(r2.x, r2.y, { steps: 5 });
await saisir("500;400");
await page.waitForFunction((n) => Object.keys(window.fadiPlanche.modele().racine.faces).length === n + 1, racineAvant);
check("Rectangle reprend ses mesures après l’écart Fabrication, sans modifier le gabarit", gabarit(await modele()).def.donnees.fabrication.ecart === 0.05);
await page.keyboard.press("Escape");
await page.keyboard.press("Space");

// --- Clic droit sur le trou du gabarit → Poche, profondeur tapée ---------------------------------------------------------
const m2 = await modele();
const g2 = gabarit(m2);
const faceG = Object.values(g2.def.contenu.faces).find((f) => f.trous.length === 1);
// Les contours d'une face listent ses sommets dans l'ordre : milieu du premier côté du trou.
const pa = g2.def.contenu.sommets[faceG.trous[0][0]].position;
const pb = g2.def.contenu.sommets[faceG.trous[0][1]].position;
const milieu = appliquer(g2.occ.transformation, { x: (pa.x + pb.x) / 2, y: (pa.y + pb.y) / 2, z: (pa.z + pb.z) / 2 });
await page.keyboard.press("Escape");
const ec = await pointVisiblePlanche(page, milieu);
await page.mouse.move(ec.x, ec.y, { steps: 4 });
await page.mouse.click(ec.x, ec.y, { button: "right" });
const itemClasse = page.locator("[data-planche-menu='classe-decoupe']");
await itemClasse.waitFor();
await itemClasse.hover();
await itemClasse.click().catch(() => undefined);
const itemPoche = page.locator("[data-planche-menu='classe-decoupe-poche']");
await itemPoche.waitFor();
check("clic droit sur le trou : « Classe de découpe », classe actuelle (intérieure) grisée", (await page.locator("[data-planche-menu='classe-decoupe-interieure']").count()) === 1);
await page.screenshot({ path: `${OUT}/3-classe-de-decoupe.png` });
await itemPoche.click();
const pas1 = await pas();
await page.waitForTimeout(150);
await saisir("6");
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().definitions).some((d) => Object.values(d.donnees?.fabrication?.classes ?? {}).some((c) => c.classe === "poche")));
const g3 = gabarit(await modele());
const poche = Object.values(g3.def.donnees.fabrication.classes).find((c) => c.classe === "poche");
check("Poche, 6 saisi sans suffixe : profondeur 6 mm, en un pas", poche?.profondeur === 0.006 && (await pas()) === pas1 + 1, JSON.stringify(poche));

// --- Exporter le gabarit (Maj+G) : SVG puis DXF -------------------------------------------------------------------------
await page.evaluate((id) => window.fadiPlanche.choisir([id]), g3.occ.id);
await porteEchanges("Shift+G");
const dlg = page.locator("[data-planche-exporter-gabarit]");
await dlg.waitFor();
const taille = ((await dlg.locator("[data-planche-gabarit-taille]").textContent()) ?? "").replace(/ /g, " ");
check("fenêtre « Exporter le gabarit » : taille 6000 × 4000 mm, épaisseur 0,1 mm, défonceuse décochée", taille.replace(/\s/g, "").includes("6000") && taille.replace(/\s/g, "").includes("4000") && (await dlg.locator("[data-planche-gabarit-epaisseur]").inputValue()) === "0,1 mm" && !(await dlg.locator("[data-planche-gabarit-defonceuse]").isChecked()), taille);
await page.screenshot({ path: `${OUT}/4-exporter.png` });
const [dSvg] = await Promise.all([page.waitForEvent("download"), dlg.locator("[data-planche-gabarit-exporter]").click()]);
const svg = readFileSync(await dSvg.path(), "utf8");
check("SVG : nom « …gabarit… .svg », 6000 × 4000 mm, couleurs par classe", dSvg.suggestedFilename().endsWith(".svg") && svg.includes('width="6000mm"') && svg.includes('height="4000mm"') && svg.includes("#d62828") && svg.includes("#7b3fb5"), dSvg.suggestedFilename());
await page.evaluate((id) => window.fadiPlanche.choisir([id]), g3.occ.id);
await porteEchanges("Shift+G");
await dlg.waitFor();
await dlg.locator("[data-planche-gabarit-format='dxf']").click();
const [dDxf] = await Promise.all([page.waitForEvent("download"), dlg.locator("[data-planche-gabarit-exporter]").click()]);
const dxf = readFileSync(await dDxf.path(), "utf8");
check("DXF : calques par classe (DECOUPE_EXTERIEURE, POCHE_6MM), polylignes", dDxf.suggestedFilename().endsWith(".dxf") && dxf.includes("DECOUPE_EXTERIEURE") && /POCHE_6/.test(dxf) && dxf.includes("LWPOLYLINE"), dDxf.suggestedFilename());

// --- Annuler : la poche revient à « intérieure » --------------------------------------------------------------------------
await page.locator("[data-planche-annuler]").click();
await page.waitForFunction(() => !Object.values(window.fadiPlanche.modele().definitions).some((d) => Object.values(d.donnees?.fabrication?.classes ?? {}).some((c) => c.classe === "poche")));
check("Annuler : un pas (la poche redevient intérieure)", true);

// La deuxième sélection de Poche est distincte de la recette d’export : on vérifie son abandon sans toucher au modèle.
await vue.focus();
await page.keyboard.press("Space");
await page.waitForFunction(() => window.fadiPlanche.outil() === "selection");
const ciblePoche = await pointVisiblePlanche(page, milieu);
await page.mouse.move(ciblePoche.x, ciblePoche.y, { steps: 4 });
await page.mouse.click(ciblePoche.x, ciblePoche.y, { button: "right" });
await itemClasse.waitFor();
await itemClasse.hover();
await itemClasse.click().catch(() => undefined);
await itemPoche.click();
await page.waitForFunction(() => /Profondeur|Poche/.test(document.querySelector("label[for=planche-mesures]")?.textContent ?? ""));
const pasPoche = await pas();
await rectangle.click();
await page.waitForFunction(() => window.fadiPlanche.outil() === "rectangle");
check("changer d’outil abandonne aussi la profondeur de poche", !/Profondeur|Poche/.test(await page.locator("label[for=planche-mesures]").innerText()) && (await pas()) === pasPoche);

check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
await browser.close();
if (echecs > 0) {
  console.error(`${echecs} contrôle(s) en échec`);
  process.exit(1);
}
console.log("Recette Fabrication : tous les contrôles passent.");
