/**
 * Recette « Classes IFC des objets » de la Planche (famille F16 BIM, lot 0, point 27 validé par Roch le 29.11.2026 ;
 * maquette `analyses/familles/F16-BIM/maquettes/f16-lot-0-classes-ifc.png`) :
 * - deux niveaux, une dalle, un mur percé d'une fenêtre et d'une porte, un escalier, une géométrie libre ;
 * - « IFC structuré » (Ctrl+Maj+Espace, U) liste IfcSlab, IfcStair, IfcWall, IfcWindow, IfcDoor (portes,
 *   portes-fenêtres) et compte les objets génériques sur le total, sans rien classer d'office ;
 * - Maj+K : le contrôle avant émission nomme les objets génériques ;
 * - Maj+U : les baies sont écrites en IfcDoor et IfcWindow sans géométrie propre, avec leur repère, leur hauteur et
 *   leur largeur, rangées dans l'étage de leur mur ; le fichier est relu à l'identique, la part de génériques est dite ;
 * - aucune erreur JavaScript. Captures dans OUT.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-ifc-classes node apps/web/e2e/planche-ifc-classes.mjs
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { pointVisiblePlanche } from "./lib-cible-planche.mjs";
import { sectionsOuvertes } from "./lib-sections.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-ifc-classes";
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
await inscrireDansLaPage(page, `ifc-classes-${Date.now()}@example.com`, "planche-ifc-classes-ci-123", BASE);
await page.waitForURL(/\/(accueil|projets)$/);
await page.goto(`${BASE}/sandbox`);
await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
await page.waitForFunction(() => !!window.fadiPlanche);
await page.waitForTimeout(800);

const modele = () => page.evaluate(() => window.fadiPlanche.modele());
const vue = page.locator("[data-planche-vue]");
const niveauxPanneau = page.locator("[data-planche-niveaux]");
const deuxTemps = async (touche) => {
  await vue.focus();
  await page.keyboard.press("Escape");
  await page.keyboard.press("Control+Shift+Space");
  await page.locator("[data-planche-deux-temps]").waitFor();
  await page.keyboard.press(touche);
  await page.waitForTimeout(80);
};
const batiment = async (lettre, id) => {
  await deuxTemps("Shift+B");
  await page.locator(`[data-planche-deux-temps-commande='outil:${id}']`).waitFor();
  await page.keyboard.press(lettre);
};
const viser = async (p) => {
  const e = await pointVisiblePlanche(page, p);
  await page.mouse.move(e.x - 6, e.y - 4, { steps: 3 });
  await page.mouse.move(e.x, e.y, { steps: 3 });
  return e;
};
const cliquer = async (p) => {
  const e = await viser(p);
  await page.mouse.click(e.x, e.y);
};
const telechargements = [];
page.on("download", (d) => telechargements.push(d));
const attendre = async (n) => {
  for (let i = 0; i < 100 && telechargements.length < n; i++) await page.waitForTimeout(100);
  return Promise.all(telechargements.splice(0, n).map(async (d) => ({ nom: d.suggestedFilename(), octets: readFileSync(await d.path()) })));
};

// --- Deux niveaux, sol fini 0,08 -------------------------------------------------------------------------------------------
await page.locator("[data-planche-panneau-icone='niveaux']").click();
await niveauxPanneau.waitFor();
await niveauxPanneau.locator("[data-planche-niveau-champ='nom']").fill("RDC");
await niveauxPanneau.locator("[data-planche-niveau-champ='altitude']").fill("0");
await niveauxPanneau.locator("[data-planche-niveau-champ='hauteur']").fill("2,85");
await niveauxPanneau.locator("[data-planche-commande='ajouter-niveau']").click();
await niveauxPanneau.locator("[data-planche-niveau]").first().waitFor();
await niveauxPanneau.locator("[data-planche-commande='ajouter-niveau']").click();
await page.waitForFunction(() => document.querySelectorAll("[data-planche-niveau]").length === 2);
const niveaux = Object.values((await modele()).annotations?.niveaux ?? {});
const rdc = niveaux.find((n) => n.nom === "RDC");
for (const n of niveaux) {
  const champ = niveauxPanneau.locator(`[data-planche-niveau-sol-fini='${n.id}']`);
  await champ.fill("0,08");
  await champ.press("Enter");
  await page.waitForFunction((id) => window.fadiPlanche.modele().annotations.niveaux[id].solFini === 0.08, n.id);
}
await niveauxPanneau.locator(`[data-planche-niveau='${rdc.id}']`).click();
await niveauxPanneau.locator("[data-planche-commande='travailler-niveau']").click();
check("deux niveaux, sol fini 0,08, RDC niveau de travail", niveaux.length === 2 && !!rdc);

// --- Dalle -------------------------------------------------------------------------------------------------------------------
await batiment("f", "dalle");
await page.locator("[data-planche-dalle-barre]").waitFor();
for (const p of [{ x: 0, y: -4 }, { x: 6, y: -4 }, { x: 6, y: -1 }, { x: 0, y: -1 }]) await cliquer({ ...p, z: 0.08 });
await vue.focus();
await page.keyboard.press("Enter");
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.dalles ?? {}).length === 1);

// --- Mur de 6 m, une fenêtre, une porte --------------------------------------------------------------------------------------
await vue.focus();
await page.keyboard.press("Escape");
await page.keyboard.press("Control+Shift+M");
await page.locator("[data-planche-mur-barre]").waitFor();
const d = await viser({ x: 0, y: 0, z: 0.08 });
await page.mouse.click(d.x, d.y);
await page.mouse.move(d.x + 120, d.y, { steps: 6 });
await page.keyboard.press("ArrowRight");
await page.keyboard.type("6");
await page.keyboard.press("Enter");
await page.keyboard.press("Enter");
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.murs ?? {}).length === 1);
await page.keyboard.press("ArrowRight");
let [w] = Object.values((await modele()).annotations.murs);
const le = (t) => ({ x: w.axe[0].x + (w.axe[1].x - w.axe[0].x) * t, y: w.axe[0].y + (w.axe[1].y - w.axe[0].y) * t, z: w.axe[0].z + 2 });
await batiment("b", "baie");
const barre = page.locator("[data-planche-baie-barre]");
await barre.waitFor();
await viser(le(0.25));
await page.waitForFunction(() => !!window.fadiPlanche.etatOutil()?.cible);
await page.mouse.down();
await page.mouse.up();
await page.waitForFunction(() => (Object.values(window.fadiPlanche.modele().annotations?.murs ?? {})[0]?.baies ?? []).length === 1);
await barre.locator("[data-planche-option-valeur='genre:porte']").click();
[w] = Object.values((await modele()).annotations.murs);
await viser(le(0.75));
await page.waitForFunction(() => !!window.fadiPlanche.etatOutil()?.cible);
await page.mouse.down();
await page.mouse.up();
await page.waitForFunction(() => (Object.values(window.fadiPlanche.modele().annotations?.murs ?? {})[0]?.baies ?? []).length === 2);
[w] = Object.values((await modele()).annotations.murs);
check("mur de 6 m percé de F1 et P1", JSON.stringify(w.baies.map((b) => b.id).sort()) === JSON.stringify(["F1", "P1"]), JSON.stringify(w.baies.map((b) => b.id)));

// --- Escalier ------------------------------------------------------------------------------------------------------------------
await batiment("i", "escalier");
await page.locator("[data-planche-escalier-barre]").waitFor();
await cliquer({ x: 1, y: 2, z: 0.08 });
await cliquer({ x: 5, y: 2, z: 0.08 });
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.escaliers ?? {}).length === 1);

// --- Géométrie libre : un rectangle, sans classe ----------------------------------------------------------------------------
await vue.focus();
await page.keyboard.press("Escape");
await page.keyboard.press("r");
await cliquer({ x: 10, y: 0, z: 0.08 });
await viser({ x: 11, y: 1, z: 0.08 });
await page.keyboard.type("1;1");
await page.keyboard.press("Enter");
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().racine.faces).length > 0);
await vue.focus();
await page.keyboard.press("Escape");

// --- IFC structuré : classes listées, génériques comptés --------------------------------------------------------------------
await deuxTemps("u");
const exp = page.locator("[data-planche-ifc]");
await exp.waitFor();
const intro = (await exp.locator(".inspecteur-aide").first().textContent()) ?? "";
check("introduction : dalles, baies, toitures, escaliers", intro.includes("dalles, baies, toitures, escaliers"), intro);
const classes = (await exp.locator("[data-planche-ifc-classes]").textContent()) ?? "";
check(
  "classes écrites : IfcSlab, IfcStair, IfcWall, IfcWindow, IfcDoor (portes, portes-fenêtres), 1 générique sur 6",
  ["IfcSlab1 objet(s)", "IfcStair1 objet(s)", "IfcWall1 objet(s)", "IfcWindow1 objet(s)", "IfcDoor1 objet(s) (portes, portes-fenêtres)", "IfcBuildingElementProxy1 objet(s) générique(s) sur 6 (17 %), sans classe"].every((x) => classes.includes(x)),
  classes,
);
await page.screenshot({ path: `${OUT}/01-classes.png` });
await deuxTemps("Shift+K");
await page.waitForFunction(() => (document.querySelector("[data-planche-ifc-constats]")?.getAttribute("data-planche-ifc-constats") ?? "") !== "");
const generique = (await exp.locator("[data-planche-ifc-constat='generiques']").textContent()) ?? "";
check("Maj+K : l'objet générique est nommé, écrit en IfcBuildingElementProxy", generique.includes("1 objet(s) générique(s), écrit(s) en IfcBuildingElementProxy (Géométrie libre)"), generique);
await deuxTemps("Shift+U");
const [ifc] = await attendre(1);
const texte = ifc ? ifc.octets.toString("utf8") : "";
if (ifc) writeFileSync(`${OUT}/${ifc.nom}`, ifc.octets);
check("Maj+U : un fichier .ifc téléchargé", !!ifc && ifc.nom.endsWith(".ifc"), ifc?.nom);
check("dalle, escalier et mur avec leur classe", /=IFCSLAB\(/.test(texte) && /=IFCSTAIR\(/.test(texte) && /=IFCWALL\(/.test(texte));
const fenetre = /=IFCWINDOW\('[^']{22}',\$,'F1',\$,\$,#\d+,\$,'F1',([\d.]+),([\d.]+),/.exec(texte);
const porte = /=IFCDOOR\('[^']{22}',\$,'P1',\$,\$,#\d+,\$,'P1',([\d.]+),([\d.]+),/.exec(texte);
const baieF = w.baies.find((b) => b.id === "F1");
const baieP = w.baies.find((b) => b.id === "P1");
check("F1 en IfcWindow, P1 en IfcDoor, sans géométrie, hauteur et largeur écrites", !!fenetre && !!porte && Math.abs(Number(fenetre[1]) - baieF.hauteur) < 1e-9 && Math.abs(Number(fenetre[2]) - baieF.largeur) < 1e-9 && Math.abs(Number(porte[1]) - baieP.hauteur) < 1e-9, `${fenetre?.[0]} ${porte?.[0]}`);
const note = (await exp.locator("[data-planche-ifc-note]").textContent()) ?? "";
check("relu à l'identique : 6 objets, 6 GlobalId, dont 1 générique (17 %)", note.includes("Relu à l'identique : 2 étage(s), 6 objet(s)") && note.includes("6 GlobalId") && note.includes("Dont 1 générique(s) (17 %)."), note);
await page.screenshot({ path: `${OUT}/02-export.png` });

check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
await browser.close();
if (echecs > 0) {
  console.error(`Recette des classes IFC : ${echecs} contrôle(s) en échec.`);
  process.exit(1);
}
console.log("Recette des classes IFC : tous les contrôles passent.");
