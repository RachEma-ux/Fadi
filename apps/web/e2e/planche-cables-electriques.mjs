/**
 * Recette « Tracer les câbles » de la Planche, lot 2 (famille F21 ; maquettes
 * `analyses/familles/F21-Reseaux/maquettes/f21-lot2a-tracer-cable.png` et `f21-lot2b-cables-circuit.png`, validation
 * n° 102 du 05.12.2026), sur un modèle non trivial (sol avec local à plafond déclaré, mur en L hors du local, une prise
 * au mur et deux luminaires au plafond) :
 * - Ctrl+Maj+Espace, Maj+B, Maj+J choisit l'outil et ouvre le panneau en mode câble (titre et raccourci de la maquette) ;
 * - clic sur la prise P1 puis sur le luminaire L1 : chemin mur-plafond-mur calculé, plafond lu dans le local de l'arrivée
 *   (la prise n'est dans aucun local), longueur tracée affichée, réserve « non saisie » ;
 * - Mesures « 0,15;0,50 » : passage sous le plafond et réserve ; le coin du passage glissé à la souris ;
 * - « Poser » : un câble en un pas, balise Électricité, coins gardés ; la longueur du circuit devient évaluée ;
 * - onglet Circuits : le câble listé (tracé, réserve, total) ; « Modifier le chemin » le rouvre, la réserve changée est
 *   enregistrée en place ; « Supprimer » le retire en un pas, Annuler le rend ;
 * - (lot 3, validation n° 109) onglet Nomenclature : appareils par local, câbles par circuit, « Exporter le CSV » ;
 * - aucune retombée ni réserve fournie par la Planche ; aucune erreur JavaScript. Captures dans OUT.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-cables-electriques node apps/web/e2e/planche-cables-electriques.mjs
 */
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { pointVisiblePlanche } from "./lib-cible-planche.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-cables-electriques";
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
await inscrireDansLaPage(page, `cables-elec-${Date.now()}@example.com`, "planche-cables-elec-ci-123", BASE);
await page.waitForURL(/\/(accueil|projets)$/);
await page.goto(`${BASE}/sandbox`);
await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
await page.waitForFunction(() => !!window.fadiPlanche);
await page.waitForTimeout(800);

const modele = () => page.evaluate(() => window.fadiPlanche.modele());
const pas = () => page.evaluate(() => window.fadiPlanche.pas());
const appareils = async () => Object.values((await modele()).annotations?.appareils ?? {});
const murs = async () => Object.values((await modele()).annotations?.murs ?? {});
const choisir = (ids) => page.evaluate((ids) => window.fadiPlanche.choisir(ids), ids);
const vue = page.locator("[data-planche-vue]");
const boite = await page.locator("[data-planche-vue] canvas").boundingBox();
/** Ctrl+Maj+Espace, Maj+B puis une lettre : commande ou outil de la famille Bâtiment. */
const batiment = async (id, lettre) => {
  await vue.focus();
  await page.keyboard.press("Control+Shift+Space");
  await page.keyboard.press("Shift+B");
  await page.locator(`[data-planche-deux-temps-commande='${id}']`).waitFor();
  await page.keyboard.press(lettre);
};

// --- Sol de 6 × 4 m et local « Séjour », plafond déclaré à 2,50 -------------------------------------------------------------
await vue.focus();
await page.keyboard.press("r");
const cx = boite.x + boite.width * 0.35;
const cy = boite.y + boite.height * 0.55;
await page.mouse.move(cx, cy, { steps: 4 });
await page.mouse.click(cx, cy);
await page.mouse.move(cx + 60, cy + 30, { steps: 4 });
await page.keyboard.type("6;4");
await page.keyboard.press("Enter");
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().racine.faces).length === 1);
await page.keyboard.press("Space");
const sommets = Object.values((await modele()).racine.sommets).map((v) => v.position);
const xMin = Math.min(...sommets.map((p) => p.x));
const xMax = Math.max(...sommets.map((p) => p.x));
const yMin = Math.min(...sommets.map((p) => p.y));
const yMax = Math.max(...sommets.map((p) => p.y));
const face = Object.keys((await modele()).racine.faces)[0];
await page.keyboard.press("Control+a");
await page.keyboard.press("Control+Shift+D");
const panneauLocaux = page.locator("[data-planche-locaux]");
await panneauLocaux.waitFor();
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.locaux ?? {}).length === 1);
const champLocal = (c) => panneauLocaux.locator(`[data-planche-local-champ='${c}']`);
await champLocal("nom").fill("Séjour");
await champLocal("hauteur").fill("2,50");
await champLocal("hauteur").press("Enter");
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations.locaux)[0].hauteur === 2.5);
const local = Object.values((await modele()).annotations.locaux)[0];
check("sol 6 × 4 m et local « Séjour », plafond déclaré 2,50", Math.abs(xMax - xMin - 6) < 1e-9 && Math.abs(yMax - yMin - 4) < 1e-9 && local.nom === "Séjour" && local.face === face, JSON.stringify(local));
await page.locator("[data-planche-panneau='locaux'] .canevas-fermer").evaluate((b) => b.click());

// --- Circuit C1 (panneau du lot 0) -----------------------------------------------------------------------------------------
await batiment("reseaux-electriques", "Shift+O");
const panneau = page.locator("[data-planche-panneau='reseaux-electriques']");
await panneau.waitFor();
await panneau.locator("[data-planche-reseaux-nouveau]").click();
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.circuits ?? {}).length === 1);
const circuit = Object.values((await modele()).annotations.circuits)[0];

// --- Mur en L (5 m puis 3 m) hors du sol ---------------------------------------------------------------------------------
await vue.focus();
await page.keyboard.press("Control+Shift+M");
await page.locator("[data-planche-mur-barre]").waitFor();
await page.keyboard.press("Escape");
const depart = await pointVisiblePlanche(page, { x: xMin, y: yMax + 2, z: 0 });
await page.mouse.move(depart.x, depart.y, { steps: 4 });
await page.mouse.click(depart.x, depart.y);
await page.mouse.move(depart.x + 140, depart.y, { steps: 6 });
await page.keyboard.press("ArrowRight");
await page.keyboard.type("5");
await page.keyboard.press("Enter");
await page.keyboard.press("ArrowRight");
await page.mouse.move(depart.x + 140, depart.y - 120, { steps: 6 });
await page.keyboard.press("ArrowLeft");
await page.keyboard.type("3");
await page.keyboard.press("Enter");
await page.keyboard.press("ArrowLeft");
await page.keyboard.press("Enter");
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.murs ?? {}).length === 1);
await page.keyboard.press("Escape");
let [mur] = await murs();
check("mur en L tracé (deux segments)", mur.axe.length === 3, JSON.stringify(mur.axe));

// --- Prise P1 au mur (outil du lot 1, champ Mesures) -------------------------------------------------------------------------
await batiment("outil:appareil-electrique", "Shift+E");
await page.waitForFunction(() => window.fadiPlanche.outil() === "appareil-electrique");
await panneau.locator("[data-planche-reseaux-pose='appareil']").waitFor();
await panneau.locator("[data-planche-reseaux-pose-champ='circuit']").selectOption(circuit.id);
const [a0, a1] = mur.axe;
const L = Math.hypot(a1.x - a0.x, a1.y - a0.y);
const u = { x: (a1.x - a0.x) / L, y: (a1.y - a0.y) / L };
const n = { x: -u.y, y: u.x };
const surFace = (s, dist) => ({ x: a0.x + u.x * dist + n.x * s * (mur.epaisseur / 2 + 0.002), y: a0.y + u.y * dist + n.y * s * (mur.epaisseur / 2 + 0.002), z: a0.z + 1 });
let signe = 0;
for (const s of [-1, 1]) {
  const p = await pointVisiblePlanche(page, surFace(s, 1));
  await vue.focus();
  await page.mouse.move(p.x + 8, p.y, { steps: 3 });
  await page.mouse.move(p.x, p.y, { steps: 3 });
  await page.waitForTimeout(150);
  if (await page.evaluate(() => !!window.fadiPlanche.etatOutil()?.cible)) {
    signe = s;
    await page.mouse.click(p.x, p.y);
    break;
  }
}
await page.waitForFunction(() => !!window.fadiPlanche.etatOutil()?.fixee);
await page.keyboard.type("0,30;1");
await page.keyboard.press("Enter");
await page.waitForTimeout(150);
await page.keyboard.press("Enter");
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.appareils ?? {}).length === 1);
const p1 = (await appareils())[0];
check("prise P1 posée au mur, 0,30 m, circuit C1", signe !== 0 && p1.repere === "P1" && p1.circuit === circuit.id, JSON.stringify(p1));
await page.keyboard.press("Escape");

// --- Deux luminaires au plafond du local (trame du lot 1) --------------------------------------------------------------------
await batiment("trame-luminaires", "Shift+G");
await panneau.locator("[data-planche-reseaux-pose='trame']").waitFor();
await vue.focus();
await page.keyboard.press("Space");
const solP = await pointVisiblePlanche(page, { x: xMin + 0.7, y: yMin + 0.7, z: 0 });
await page.mouse.move(solP.x, solP.y, { steps: 3 });
await page.mouse.click(solP.x, solP.y);
await page.waitForFunction(() => (document.querySelector("[data-planche-reseaux-pose-ligne='local']")?.textContent ?? "").includes("Séjour"));
await panneau.locator("[data-planche-reseaux-pose-champ='circuit']").selectOption(circuit.id);
await vue.focus();
await page.keyboard.type("2x1");
await page.keyboard.press("Enter");
await page.waitForFunction(() => (window.fadiPlanche.reseaux()?.trame ?? 0) > 0);
await panneau.locator("[data-planche-reseaux-poser]").click();
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.appareils ?? {}).length === 3);
const l1 = (await appareils()).find((a) => a.repere === "L1");
check("luminaires L1 et L2 posés au plafond du local", !!l1 && l1.local === local.id, JSON.stringify(l1));

// --- Outil « Tracer les câbles » ---------------------------------------------------------------------------------------------
await batiment("outil:tracer-cables", "Shift+J");
await page.waitForFunction(() => window.fadiPlanche.outil() === "tracer-cables");
await panneau.locator("[data-planche-reseaux-pose='cable']").waitFor();
const tete = (await panneau.locator("header").textContent()) ?? "";
const raccourci = (await panneau.locator("[data-planche-panneau-raccourci]").textContent()) ?? "";
check("Maj+B, Maj+J : outil actif, panneau en mode câble, titre et raccourci de la maquette", tete.includes("Tracer les câbles") && raccourci.includes("Maj+J"), `${tete} | ${raccourci}`);
const ligne = async (c) => ((await panneau.locator(`[data-planche-reseaux-pose-ligne='${c}']`).textContent()) ?? "");
check(
  "avant les clics : départ et arrivée à cliquer, circuit C1 proposé, Poser grisé",
  (await ligne("depart")).includes("cliquez") && (await panneau.locator("[data-planche-reseaux-pose-champ='circuit']").inputValue()) === circuit.id && (await panneau.locator("[data-planche-reseaux-poser]").isDisabled()),
);
const centreP1 = { ...surFace(signe, p1.distance), z: a0.z + p1.hauteur };
const centreL1 = { x: l1.point.x, y: l1.point.y, z: l1.point.z + l1.hauteur };
const cliquer = async (p) => {
  const e = await pointVisiblePlanche(page, p);
  await vue.focus();
  await page.mouse.move(e.x + 6, e.y, { steps: 3 });
  await page.mouse.move(e.x, e.y, { steps: 3 });
  await page.mouse.click(e.x, e.y);
};
await cliquer(centreP1);
await page.waitForFunction((id) => window.fadiPlanche.etatOutil()?.depart === id, p1.id);
await cliquer(centreL1);
await page.waitForFunction((id) => window.fadiPlanche.etatOutil()?.arrivee === id, l1.id);
const plafond = (await panneau.locator("[data-planche-reseaux-cable-plafond]").textContent()) ?? "";
check(
  "clics sur P1 puis L1 : départ et arrivée lus, chemin calculé, plafond lu dans le local de l'arrivée (déclaré)",
  (await ligne("depart")).includes("P1 (cliqué)") && (await ligne("arrivee")).includes("L1 (cliqué)") && (await ligne("chemin")).includes("calculé") && plafond.includes("arrivée") && plafond.includes("déclarée"),
  `${await ligne("chemin")} | ${plafond}`,
);
check("longueur tracée évaluée, réserve vide (non saisie), Poser actif", /\d+,\d\d m/.test(await ligne("trace")) && (await panneau.locator("[data-planche-reseaux-pose-champ='reserve']").inputValue()) === "" && !(await panneau.locator("[data-planche-reseaux-poser]").isDisabled()), await ligne("trace"));
await vue.focus();
await page.keyboard.type("0,15;0,50");
await page.keyboard.press("Enter");
await page.waitForFunction(() => Math.abs((window.fadiPlanche.etatOutil()?.reserve ?? 0) - 0.5) < 1e-9);
// Les champs suivent l'état de l'outil au rendu suivant : on attend leur valeur affichée (course sous charge, #701).
await page.waitForFunction(() => document.querySelector("[data-planche-reseaux-pose-champ='passage']")?.value === "0,15" && document.querySelector("[data-planche-reseaux-pose-champ='reserve']")?.value === "0,50", undefined, { timeout: 15000 });
check(
  "Mesures « 0,15;0,50 » : passage 0,15 sous le plafond, réserve 0,50, total = tracé + réserve",
  (await panneau.locator("[data-planche-reseaux-pose-champ='passage']").inputValue()) === "0,15" && (await panneau.locator("[data-planche-reseaux-pose-champ='reserve']").inputValue()) === "0,50" && /\d+,\d\d m/.test(await ligne("total")),
  await ligne("total"),
);
// Coin calculé : le premier tronçon suit le mur de la prise, à l'altitude du passage (plafond 2,50 − 0,15).
const t = (centreL1.x - centreP1.x) * u.x + (centreL1.y - centreP1.y) * u.y;
const coin = { x: centreP1.x + u.x * t, y: centreP1.y + u.y * t, z: 2.35 };
const ec = await pointVisiblePlanche(page, coin);
// Le point d'arrivée du glisser est projeté sans panoramique (la poignée reste où elle est).
const vers = await page.evaluate((q) => {
  const r = document.querySelector("[data-planche-vue] canvas").getBoundingClientRect();
  const e = window.fadiPlanche.versEcran(q);
  return { x: r.left + e.x, y: r.top + e.y };
}, { x: coin.x + n.x * 0.5 * -signe, y: coin.y + n.y * 0.5 * -signe, z: 2.35 });
await vue.focus();
await page.mouse.move(ec.x, ec.y, { steps: 3 });
await page.mouse.down();
await page.mouse.move((ec.x + vers.x) / 2, (ec.y + vers.y) / 2, { steps: 6 });
await page.mouse.move(vers.x, vers.y, { steps: 6 });
await page.mouse.up();
await page.waitForFunction(() => (window.fadiPlanche.etatOutil()?.coins ?? null) !== null);
check("coin glissé à la souris : chemin « déplacé à la main »", (await ligne("chemin")).includes("main"), await ligne("chemin"));
await page.screenshot({ path: `${OUT}/1-tracer-cable.png` });
const pas0 = await pas();
await panneau.locator("[data-planche-reseaux-poser]").click();
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.cables ?? {}).length === 1);
let m = await modele();
const cable = Object.values(m.annotations.cables)[0];
check(
  "Poser : un câble en un pas, P1 à L1, circuit C1, passage 0,15, réserve 0,50, coin gardé, balise Électricité",
  (await pas()) === pas0 + 1 && cable.depart === p1.id && cable.arrivee === l1.id && cable.circuit === circuit.id && cable.passage === 0.15 && cable.reserve === 0.5 && Array.isArray(cable.coins) && cable.coins.length === 1 && m.annotations.balises[cable.balise]?.nom === "Électricité" && cable.chemin.length >= 4,
  JSON.stringify(cable),
);
await page.waitForFunction(() => (window.fadiPlanche.reseaux()?.cables ?? 0) === 1);
check("câble posé dessiné dans la vue", (await page.evaluate(() => window.fadiPlanche.reseaux()?.cables)) === 1);

// --- Onglet Circuits : la liste des câbles, Modifier le chemin, Supprimer ------------------------------------------------------
await page.keyboard.press("Escape");
await vue.focus();
await page.keyboard.press("Space");
await page.waitForFunction(() => window.fadiPlanche.outil() === "selection");
await panneau.locator("[data-planche-reseaux-onglet='circuits']").click();
const ligneCable = panneau.locator(`[data-planche-reseaux-cable='${cable.id}']`);
await ligneCable.waitFor();
const longueur = Number(await panneau.locator(`[data-planche-reseaux-circuit='${circuit.id}'] [data-planche-reseaux-longueur]`).getAttribute("data-planche-reseaux-longueur"));
const total = Number(await ligneCable.locator("[data-planche-reseaux-cable-total]").getAttribute("data-planche-reseaux-cable-total"));
check("onglet Circuits : câble « P1 à L1 » listé, longueur du circuit évaluée = total du câble", ((await ligneCable.textContent()) ?? "").includes("P1 à L1") && longueur > 0 && Math.abs(longueur - total) < 1e-9, `${longueur} | ${total}`);
await ligneCable.click();
await page.waitForFunction(() => (window.fadiPlanche.reseaux()?.["cable-choisi"] ?? 0) === 1);
await page.screenshot({ path: `${OUT}/2-cables-circuit.png` });
await panneau.locator("[data-planche-reseaux-cable-modifier]").click();
await page.waitForFunction((id) => window.fadiPlanche.outil() === "tracer-cables" && window.fadiPlanche.etatOutil()?.edition === id, cable.id);
await panneau.locator("[data-planche-reseaux-pose-champ='reserve']").fill("1,00");
await panneau.locator("[data-planche-reseaux-pose-champ='reserve']").press("Enter");
await page.waitForFunction(() => window.fadiPlanche.etatOutil()?.reserve === 1);
const pas1 = await pas();
await panneau.locator("[data-planche-reseaux-poser]").click();
await page.waitForFunction((id) => window.fadiPlanche.modele().annotations?.cables?.[id]?.reserve === 1, cable.id);
m = await modele();
check("Modifier le chemin : réserve 1,00 enregistrée en place, un pas, coin gardé, aucun câble en plus", (await pas()) === pas1 + 1 && Object.keys(m.annotations.cables).length === 1 && JSON.stringify(m.annotations.cables[cable.id].coins) === JSON.stringify(cable.coins));
await page.keyboard.press("Escape");
await vue.focus();
await page.keyboard.press("Space");
await panneau.locator("[data-planche-reseaux-onglet='circuits']").click();
await ligneCable.click();
await panneau.locator("[data-planche-reseaux-cable-supprimer]").click();
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.cables ?? {}).length === 0);
check("Supprimer : câble retiré, longueur du circuit de nouveau « non évaluée »", ((await panneau.locator(`[data-planche-reseaux-circuit='${circuit.id}'] [data-planche-reseaux-longueur]`).textContent()) ?? "").includes("non évaluée"));
await page.locator("[data-planche-annuler]").click();
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.cables ?? {}).length === 1);
check("Annuler rend le câble en un pas", true);

// --- Nomenclature (lot 3) : appareils par local, câbles par circuit, export CSV ----------------------------------------------
await page.keyboard.press("Escape");
await panneau.locator("[data-planche-reseaux-onglet='nomenclature']").click();
const nomen = panneau.locator("[data-planche-reseaux-nomenclature]");
await nomen.waitFor();
const ligneLocal = nomen.locator(`[data-planche-reseaux-nomenclature-appareil='${local.id}']`);
const ligneHors = nomen.locator("[data-planche-reseaux-nomenclature-appareil='hors-local']");
check(
  "Nomenclature : luminaires L1, L2 comptés dans « Séjour », prise P1 « hors local », total 3",
  ((await ligneLocal.textContent()) ?? "").includes("L1, L2") && ((await ligneHors.textContent()) ?? "").includes("P1") && (await nomen.locator("[data-planche-reseaux-nomenclature-total]").getAttribute("data-planche-reseaux-nomenclature-total")) === "3",
  `${await ligneLocal.textContent()} | ${await ligneHors.textContent()}`,
);
const ligneCircuit = (await nomen.locator(`[data-planche-reseaux-nomenclature-circuit='${circuit.id}']`).textContent()) ?? "";
check("câbles par circuit : C1, longueur en mètres", ligneCircuit.includes(circuit.nom) && / m$/.test(ligneCircuit.trim()), ligneCircuit);
await page.screenshot({ path: `${OUT}/3-nomenclature.png` });
const [telechargement] = await Promise.all([page.waitForEvent("download"), nomen.locator("[data-planche-reseaux-exporter-csv]").click()]);
const chemin = await telechargement.path();
const csv = (await import("node:fs")).readFileSync(chemin, "utf8");
const lignesCsv = csv.replace(/^\uFEFF/, "").trimEnd().split("\r\n");
check(
  "Exporter le CSV : nomenclature-electrique.csv, en-tête du débit, une ligne Câbles pour C1, total séparé",
  telechargement.suggestedFilename() === "nomenclature-electrique.csv" && csv.startsWith("\uFEFF") && lignesCsv[0].startsWith('"Section";"Local / circuit"') && lignesCsv.some((l) => l.startsWith('"Câbles";"C1";')) && lignesCsv[lignesCsv.length - 1].startsWith('"Total";;;;"3 appareils, 1 câble"'),
  lignesCsv.join(" | "),
);

// --- Export IFC (FAB-466) : appareils et câble comptés au panneau, écrits avec leur classe et sans corps --------------------
await page.keyboard.press("Escape");
await vue.focus();
await page.keyboard.press("Control+Shift+Space");
await page.locator("[data-planche-deux-temps]").waitFor();
await page.keyboard.press("u");
const ligneIfc = page.locator("[data-planche-ifc-classes] > div").filter({ hasText: "IfcDistributionElement" });
await ligneIfc.waitFor();
check("panneau IFC : 3 appareils électriques et 1 câble, sans volume", /: 3, câbles\s: 1, sans volume$/.test(((await ligneIfc.textContent()) ?? "").trim()), await ligneIfc.textContent());
await ligneIfc.scrollIntoViewIfNeeded();
await page.screenshot({ path: `${OUT}/4-ifc-electricite.png` });
const attenteIfc = page.waitForEvent("download");
await vue.focus();
await page.keyboard.press("Control+Shift+Space");
await page.locator("[data-planche-deux-temps]").waitFor();
await page.keyboard.press("Shift+U");
const ifcRecu = await attenteIfc;
const ifc = (await import("node:fs")).readFileSync(await ifcRecu.path(), "utf8");
const compte = (type) => (ifc.match(new RegExp(`=${type}\\(`, "g")) ?? []).length;
check("fichier IFC relu : une prise, deux luminaires, un câble et son circuit", compte("IFCOUTLET") === 1 && compte("IFCLIGHTFIXTURE") === 2 && compte("IFCCABLESEGMENT") === 1 && compte("IFCDISTRIBUTIONCIRCUIT") === 1);
check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
await browser.close();
if (echecs > 0) {
  console.error(`${echecs} contrôle(s) en échec`);
  process.exit(1);
}
console.log("Recette du tracé des câbles (lot 2) : tous les contrôles passent.");
