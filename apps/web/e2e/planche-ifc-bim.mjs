/**
 * Recette « Rubrique BIM d'Info entité » de la Planche (famille F16 BIM, lot 1, point 72 validé le 30.11.2026 ;
 * maquette `analyses/familles/F16-BIM/maquettes/f16-lot-1-rubrique-bim.png`) :
 * - un composant « Poteau » posé deux fois et un mur de 6 m percé d'une fenêtre ;
 * - Ctrl+Maj+Espace, Maj+I, C (« Classer l'objet ») ouvre Info entité sur la rubrique BIM : classe en liste fermée, type,
 *   GlobalId ; la classe et le type vont sur le composant (ses 2 occurrences changent ensemble), en un pas chacun ;
 * - le mur montre sa classe fixe (IfcWall) et ses baies ;
 * - « IFC structuré » compte les objets classés à la main ; Maj+U écrit IfcColumn avec son type (ObjectType, USERDEFINED) ;
 * - aucune erreur JavaScript. Captures dans OUT.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-ifc-bim node apps/web/e2e/planche-ifc-bim.mjs
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { pointVisiblePlanche } from "./lib-cible-planche.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-ifc-bim";
mkdirSync(OUT, { recursive: true });
let echecs = 0;
const check = (nom, ok, detail = "") => {
  console.log(`${ok ? "✓" : "✗"} ${nom}${detail ? ` — ${detail}` : ""}`);
  if (!ok) echecs++;
};

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, locale: "fr-CH", acceptDownloads: true });
const page = await context.newPage();
page.setDefaultTimeout(30000);
const erreurs = [];
page.on("pageerror", (e) => erreurs.push(e.message));
await inscrireDansLaPage(page, `ifc-bim-${Date.now()}@example.com`, "planche-ifc-bim-ci-123", BASE);
await page.waitForURL(/\/(accueil|projets)$/);
await page.goto(`${BASE}/sandbox`);
await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
await page.waitForFunction(() => !!window.fadiPlanche);
await page.waitForTimeout(800);

const modele = () => page.evaluate(() => window.fadiPlanche.modele());
const pas = () => page.evaluate(() => window.fadiPlanche.pas());
const vue = page.locator("[data-planche-vue]");
const saisir = async (t) => {
  await page.keyboard.type(t);
  await page.keyboard.press("Enter");
  await page.waitForTimeout(150);
};
const viser = async (p) => {
  const e = await pointVisiblePlanche(page, p);
  await page.mouse.move(e.x - 6, e.y - 4, { steps: 3 });
  await page.mouse.move(e.x, e.y, { steps: 3 });
  return e;
};
const deuxTemps = async (touche) => {
  await vue.focus();
  await page.keyboard.press("Escape");
  await page.keyboard.press("Control+Shift+Space");
  await page.locator("[data-planche-deux-temps]").waitFor();
  await page.keyboard.press(touche);
  await page.waitForTimeout(80);
};
const telechargements = [];
page.on("download", (d) => telechargements.push(d));
const attendre = async (n) => {
  for (let i = 0; i < 100 && telechargements.length < n; i++) await page.waitForTimeout(100);
  return Promise.all(telechargements.splice(0, n).map(async (d) => ({ nom: d.suggestedFilename(), octets: readFileSync(await d.path()) })));
};

// --- Composant « Poteau » (boîte de 1 m), posé deux fois -----------------------------------------------------------------
const faces = () => page.evaluate(() => Object.keys(window.fadiPlanche.modele().racine.faces).length);
await vue.focus();
await page.keyboard.press("l");
await viser({ x: 10.5, y: 0.5, z: 0 });
for (const p of ["[10;0;0]", "[11;0;0]", "[11;1;0]", "[10;1;0]", "[10;0;0]"]) await saisir(p);
await page.keyboard.press("Escape");
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().racine.faces).length === 1);
await page.keyboard.press("p");
const c = await pointVisiblePlanche(page, { x: 10.5, y: 0.5, z: 0 });
await page.mouse.move(c.x, c.y, { steps: 4 });
await page.mouse.click(c.x, c.y);
await page.mouse.move(c.x, c.y - 60, { steps: 6 });
await saisir("1");
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().racine.faces).length === 6, null, { timeout: 8000 });
await page.keyboard.press("Escape");
check("une boîte de 1 m", (await faces()) === 6);
await page.evaluate(() => {
  const c = window.fadiPlanche.modele().racine;
  window.fadiPlanche.choisir([...Object.keys(c.faces), ...Object.keys(c.aretes)]);
});
await vue.focus();
await page.keyboard.press("g");
await page.locator("[data-planche-composant-nom]").fill("Poteau");
await page.locator("[data-planche-composant-creer]").click();
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().racine.occurrences).length === 1);
await vue.focus();
await page.keyboard.press("Control+c");
await page.keyboard.press("Control+v");
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().racine.occurrences).length === 2);
const [poteau] = Object.keys((await modele()).racine.occurrences);
check("composant Poteau posé deux fois", !!poteau);

// --- Mur de 6 m percé d'une fenêtre -----------------------------------------------------------------------------------------
await vue.focus();
await page.keyboard.press("Escape");
await page.keyboard.press("Control+Shift+M");
await page.locator("[data-planche-mur-barre]").waitFor();
const d = await viser({ x: 0, y: 0, z: 0 });
await page.mouse.click(d.x, d.y);
await page.mouse.move(d.x + 120, d.y, { steps: 6 });
await page.keyboard.press("ArrowRight");
await page.keyboard.type("6");
await page.keyboard.press("Enter");
await page.keyboard.press("Enter");
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.murs ?? {}).length === 1);
await page.keyboard.press("ArrowRight");
let [w] = Object.values((await modele()).annotations.murs);
await deuxTemps("Shift+B");
await page.locator("[data-planche-deux-temps-commande='outil:baie']").waitFor();
await page.keyboard.press("b");
await page.locator("[data-planche-baie-barre]").waitFor();
await viser({ x: w.axe[0].x + (w.axe[1].x - w.axe[0].x) * 0.5, y: w.axe[0].y + (w.axe[1].y - w.axe[0].y) * 0.5, z: w.axe[0].z + 2 });
await page.waitForFunction(() => !!window.fadiPlanche.etatOutil()?.cible);
await page.mouse.down();
await page.mouse.up();
await page.waitForFunction(() => (Object.values(window.fadiPlanche.modele().annotations?.murs ?? {})[0]?.baies ?? []).length === 1);
[w] = Object.values((await modele()).annotations.murs);
check("mur de 6 m percé de F1", w.baies[0]?.id === "F1", JSON.stringify(w.baies.map((b) => b.id)));
await vue.focus();
await page.keyboard.press("Escape");

// --- Maj+I, C : Info entité s'ouvre sur la rubrique BIM ---------------------------------------------------------------------
// Échap désélectionne : la sélection se fait après lui, juste avant les deux temps.
await vue.focus();
await page.keyboard.press("Escape");
await page.evaluate((id) => window.fadiPlanche.choisir([id]), poteau);
await vue.focus();
await page.keyboard.press("Control+Shift+Space");
await page.locator("[data-planche-deux-temps]").waitFor();
await page.keyboard.press("Shift+I");
await page.locator("[data-planche-deux-temps-commande='classer-objet-ifc']").waitFor();
await page.keyboard.press("c");
const rubrique = page.locator("[data-planche-info-bim]");
await rubrique.waitFor();
check("Ctrl+Maj+Espace, Maj+I, C ouvre Info entité sur la rubrique BIM", (await page.evaluate(() => window.fadiPlanche.panneau())) === "info-entite" && (await rubrique.getAttribute("data-planche-info-bim")) === "generique");
const titre = (await rubrique.textContent()) ?? "";
check("titre BIM et raccourci montré", titre.includes("BIM") && titre.includes("Maj+I"), titre);
const choix = page.locator("[data-planche-info-bim-choix]");
const options = await choix.locator("option").allTextContents();
check("liste fermée : générique d'abord, 8 classes, puis la mention des outils", options.length === 9 && options[0] === "Générique (IfcBuildingElementProxy)" && options.includes("Poteau (IfcColumn)") && !options.some((o) => o.includes("IfcWall")), options.join(" | "));
const gid = (await page.locator("[data-planche-info-bim-global-id]").textContent()) ?? "";
check("GlobalId montré (22 caractères)", /^[0-9A-Za-z_$]{22}$/.test(gid), gid);
const pas0 = await pas();
await choix.selectOption("IfcColumn");
await page.waitForFunction((id) => {
  const m = window.fadiPlanche.modele();
  return m.definitions[m.racine.occurrences[id].definition].classeIfc?.classe === "IfcColumn";
}, poteau);
check("classe IfcColumn posée sur le composant, en un pas", (await pas()) === pas0 + 1);
const type = page.locator("[data-planche-info-bim-type]");
await type.fill("Poteau 30×30");
await type.press("Enter");
await page.waitForFunction((id) => {
  const m = window.fadiPlanche.modele();
  return m.definitions[m.racine.occurrences[id].definition].classeIfc?.type === "Poteau 30×30";
}, poteau);
check("type posé en un pas", (await pas()) === pas0 + 2);
const note = (await page.locator("[data-planche-info-bim-composant]").textContent()) ?? "";
check("note : les 2 occurrences du composant changent ensemble", note.includes("ses 2 occurrences changent ensemble"), note);
const blocs = await page.locator("[data-planche-info-bim-proprietes] summary, [data-planche-info-bim-donnees] summary").allTextContents();
check("propriétés et données attachées repliées, « aucune »", blocs.length === 2 && blocs.every((b) => b.includes("aucune")), blocs.join(" | "));
const largeurs = await page.evaluate(() => {
  const r = document.querySelector("[data-planche-info-bim]");
  let p = r?.parentElement;
  while (p && p.scrollWidth <= p.clientWidth + 1 && p !== document.body) p = p.parentElement;
  const dl = r?.closest("dl");
  return { dl: dl ? [dl.scrollWidth, dl.clientWidth, dl.getBoundingClientRect().right] : null, deborde: p && p !== document.body ? [p.className, p.scrollWidth, p.clientWidth, p.getBoundingClientRect().right] : null, items: [...(dl?.children ?? [])].filter((e) => e.getBoundingClientRect().right > (dl?.getBoundingClientRect().right ?? 0) + 1).map((e) => e.outerHTML.slice(0, 80)) };
});
check("la rubrique tient dans la largeur d'Info entité (aucune ligne ne déborde)", largeurs.items.length === 0, JSON.stringify(largeurs));
await page.screenshot({ path: `${OUT}/01-rubrique-composant.png` });

// --- Le mur : classe fixe et baies --------------------------------------------------------------------------------------------
[w] = Object.values((await modele()).annotations.murs);
await page.evaluate((id) => window.fadiPlanche.choisir([id]), w.occurrence);
await page.waitForFunction(() => document.querySelector("[data-planche-info-bim]")?.getAttribute("data-planche-info-bim") === "mur");
const classeMur = (await page.locator("[data-planche-info-bim-classe]").textContent()) ?? "";
check("mur : IfcWall (d'après le mur, fixe), sans liste", classeMur.includes("IfcWall") && classeMur.includes("(d'après le mur, fixe)") && (await page.locator("[data-planche-info-bim-choix]").count()) === 0, classeMur);
const baies = (await page.locator("[data-planche-info-bim-baies]").textContent()) ?? "";
check("baies du mur dépliées : F1 IfcWindow, 1,20 × …", baies.includes("F1") && baies.includes("IfcWindow, 1,20 ×"), baies);
await page.screenshot({ path: `${OUT}/02-rubrique-mur.png` });

// --- IFC structuré et export ---------------------------------------------------------------------------------------------------
await deuxTemps("u");
const exp = page.locator("[data-planche-ifc]");
await exp.waitFor();
const classes = (await exp.locator("[data-planche-ifc-classes]").textContent()) ?? "";
check("IFC structuré : IfcColumn 2 objets classés à la main, plus aucun générique", classes.includes("IfcColumn2 objet(s) (classés à la main)") && !classes.includes("IfcBuildingElementProxy"), classes);
await deuxTemps("Shift+U");
const [ifc] = await attendre(1);
const texte = ifc ? ifc.octets.toString("utf8") : "";
if (ifc) writeFileSync(`${OUT}/${ifc.nom}`, ifc.octets);
const colonnes = texte.match(/=IFCCOLUMN\('[^']{22}',(?:#\d+|\$),'Poteau',\$,'Poteau 30\\X2\\00D7\\X0\\30',#\d+,#\d+,\$,\.USERDEFINED\.\);/g) ?? [];
check("Maj+U : 2 IfcColumn avec le type en ObjectType et USERDEFINED", colonnes.length === 2, texte.split("\n").find((l) => l.includes("IFCCOLUMN")) ?? "");
const relu = (await exp.locator("[data-planche-ifc-note]").textContent()) ?? "";
check("relu à l'identique", relu.includes("Relu à l'identique"), relu);
await page.screenshot({ path: `${OUT}/03-ifc.png` });

check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
await browser.close();
if (echecs > 0) {
  console.error(`Recette de la rubrique BIM : ${echecs} contrôle(s) en échec.`);
  process.exit(1);
}
console.log("Recette de la rubrique BIM : tous les contrôles passent.");
