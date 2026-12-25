/**
 * Recette « Panneaux solaires » de la Planche, lot 4 (famille F21 ; maquettes
 * `analyses/familles/F21-Reseaux/maquettes/f21-lot4a-pan-calepine.png` et `f21-lot4b-rangees-toiture-plate.png`,
 * validation n° 112 du 05.12.2026), sur un modèle non trivial (toiture monopente 10 × 6 à 30° traversée par une cheminée
 * groupée, toiture plate 12 × 9,5) :
 * - Ctrl+Maj+Espace, Maj+B, Maj+P choisit l'outil et ouvre le panneau en mode solaire (titre et raccourci de la maquette) ;
 *   tous les champs sont vides, Poser est grisé ;
 * - toiture plate sans Emplacement : refus nommé, entraxe « non évaluée » ;
 * - clic sur le pan en pente ; Mesures « 1;1,5 », marge, joints, recul, fixations au panneau : 36 places, celles que touche
 *   la cheminée (recul compris) retirées et comptées ; Tab passe portrait / paysage ;
 * - « Poser » : un pas, une définition « Panneau solaire 1 x 1,5 », une occurrence par panneau balisée « Solaire » ;
 *   Annuler retire tout en un pas ;
 * - Emplacement saisi (latitude 46,95, nord 0) : toiture plate en rangées inclinées à 30°, soleil de midi du 21 décembre
 *   et entraxe calculés (maquette 4b : 3 rangées de 6, 18 panneaux) ; aucune erreur JavaScript. Captures dans OUT.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-panneaux-solaires node apps/web/e2e/planche-panneaux-solaires.mjs
 */
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { pointVisiblePlanche } from "./lib-cible-planche.mjs";
import { sectionsOuvertes } from "./lib-sections.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-panneaux-solaires";
mkdirSync(OUT, { recursive: true });
let echecs = 0;
const check = (nom, ok, detail = "") => {
  console.log(`${ok ? "✓" : "✗"} ${nom}${detail ? ` — ${detail}` : ""}`);
  if (!ok) echecs++;
};

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
const context = await sectionsOuvertes(browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, locale: "fr-CH" }));
const page = await context.newPage();
page.setDefaultTimeout(30000);
const erreurs = [];
page.on("pageerror", (e) => erreurs.push(e.message));
await inscrireDansLaPage(page, `solaire-${Date.now()}@example.com`, "planche-solaire-ci-123", BASE);
await page.waitForURL(/\/(accueil|projets)$/);
await page.goto(`${BASE}/sandbox`);
await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
await page.waitForFunction(() => !!window.fadiPlanche);
await page.waitForTimeout(800);

const racine = page.locator("[data-sandbox-planche]");
const vue = page.locator("[data-planche-vue]");
const modele = () => page.evaluate(() => window.fadiPlanche.modele());
const pas = () => page.evaluate(() => window.fadiPlanche.pas());
const toitures = async () => Object.values((await modele()).annotations?.toitures ?? {});
const cliquer = async (p) => {
  const e = await pointVisiblePlanche(page, p);
  await page.mouse.move(e.x - 6, e.y - 4, { steps: 3 });
  await page.mouse.move(e.x, e.y, { steps: 3 });
  await page.mouse.click(e.x, e.y);
  await page.waitForTimeout(60);
};
const saisir = async (t) => {
  await vue.focus();
  await page.keyboard.type(t);
  await page.keyboard.press("Enter");
  await page.waitForTimeout(100);
};
const batiment = async (id, lettre) => {
  await vue.focus();
  await page.keyboard.press("Control+Shift+Space");
  await page.keyboard.press("Shift+B");
  await page.locator(`[data-planche-deux-temps-commande='${id}']`).waitFor();
  await page.keyboard.press(lettre);
};

// --- Cheminée : boîte 0,8 × 0,8 × 10 groupée --------------------------------------------------------------------------------
await vue.focus();
await page.keyboard.press("r");
await cliquer({ x: 4.6, y: 2, z: 0 });
await page.mouse.move(10, 10);
await saisir("0,8;0,8");
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().racine.faces).length === 1);
const sol = Object.keys((await modele()).racine.faces)[0];
await vue.focus();
await page.keyboard.press("p");
await cliquer({ x: 4.6 + 0.4 * Math.sign(1), y: 2.4, z: 0 });
await saisir("10");
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().racine.faces).length === 6);
await page.evaluate(() => {
  const r = window.fadiPlanche.modele().racine;
  window.fadiPlanche.choisir([...Object.keys(r.faces), ...Object.keys(r.aretes)]);
});
await vue.focus();
await page.keyboard.press("Control+g");
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().racine.occurrences).length === 1);
await page.keyboard.press("Escape");
const zs = Object.values((await modele()).definitions).flatMap((d) => Object.values(d.contenu?.sommets ?? {}).map((s) => s.position.z));
check("cheminée 0,8 × 0,8 × 10 groupée", !!sol && Object.keys((await modele()).racine.occurrences).length === 1, JSON.stringify({ zmin: Math.min(...zs), zmax: Math.max(...zs) }));

// --- Toitures : monopente 10 × 6 à 30°, plate 12 × 9,5 -------------------------------------------------------------------------
// Vue reculée pour voir les deux toitures (molette au centre de la vue).
{
  const t = await page.locator("[data-planche-vue] canvas").boundingBox();
  await page.mouse.move(t.x + t.width / 2, t.y + t.height / 2);
  for (let i = 0; i < 4; i++) {
    await page.mouse.wheel(0, 300);
    await page.waitForTimeout(80);
  }
}
await batiment("outil:toiture", "o");
const barre = page.locator("[data-planche-toiture-barre]");
await barre.waitFor();
await barre.locator("[data-planche-option-valeur='type:monopente']").click();
await barre.locator("[data-planche-toiture-champ='pente']").fill("30");
const poserToiture = async (points, n) => {
  for (const p of points) await cliquer({ ...p, z: 0 });
  await vue.focus();
  await page.keyboard.press("Enter");
  for (let i = 0; i < 4 && (await toitures()).length < n; i++) {
    await page.waitForTimeout(400);
    if ((await toitures()).length < n) {
      await vue.focus();
      await page.keyboard.press("Enter");
    }
  }
  await page.waitForFunction((n) => Object.keys(window.fadiPlanche.modele().annotations?.toitures ?? {}).length === n, n);
};
await poserToiture([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 6 }, { x: 0, y: 6 }], 1);
await barre.locator("[data-planche-option-valeur='type:plate']").click();
await poserToiture([{ x: 14, y: 0 }, { x: 26, y: 0 }, { x: 26, y: 9.5 }, { x: 14, y: 9.5 }], 2);
const [pente, plate] = [(await toitures()).find((t) => t.type === "monopente"), (await toitures()).find((t) => t.type === "plate")];
check("toitures posées : monopente 30° et plate", !!pente && pente.pente === 30 && !!plate, JSON.stringify((await toitures()).map((t) => [t.type, t.pente, t.egout, t.contour.map((p) => [+p.x.toFixed(2), +p.y.toFixed(2)])])));
await vue.focus();
await page.keyboard.press("Escape");
await page.keyboard.press("Space");

/** Point du dessus de la monopente : base + épaisseur + tan(pente) × distance à l'égout. */
const dessusPente = (x, y) => {
  const c = pente.contour;
  const a = c[pente.egout];
  const b = c[(pente.egout + 1) % c.length];
  const L = Math.hypot(b.x - a.x, b.y - a.y);
  const n = { x: -(b.y - a.y) / L, y: (b.x - a.x) / L };
  const aire = c.reduce((s, p, i) => s + p.x * c[(i + 1) % c.length].y - c[(i + 1) % c.length].x * p.y, 0);
  const s = aire < 0 ? -1 : 1;
  const d = ((x - a.x) * n.x + (y - a.y) * n.y) * s;
  return { x, y, z: a.z + pente.epaisseur + Math.tan((30 * Math.PI) / 180) * d };
};
const dessusPlate = (x, y) => ({ x, y, z: plate.contour[0].z + plate.epaisseur });

// --- Outil Panneaux solaires ----------------------------------------------------------------------------------------------------
await batiment("outil:panneaux-solaires", "Shift+P");
const panneau = racine.locator("section.planche-panneau");
const forme = page.locator("[data-planche-reseaux-pose='solaire']");
await forme.waitFor();
const tete = (await panneau.locator("header").first().textContent()) ?? "";
check(
  "Maj+B, Maj+P : outil actif, panneau en mode solaire, titre et raccourci de la maquette",
  (await page.evaluate(() => window.fadiPlanche.outil())) === "panneaux-solaires" && tete.includes("Panneaux solaires") && tete.includes("Ctrl+Maj+Espace, Maj+B, Maj+P"),
  tete,
);
const champ = (c) => forme.locator(`[data-planche-reseaux-pose-champ='${c}']`);
const remplir = async (valeurs) => {
  for (const [c, v] of Object.entries(valeurs)) {
    await champ(c).fill(v);
    await champ(c).press("Enter");
    await page.waitForTimeout(60);
  }
};
const vides = await Promise.all(["largeur", "longueur", "marge", "joint", "recul", "fixations"].map(async (c) => (await champ(c).inputValue()) === ""));
check("rien n'est proposé : champs vides, Poser grisé", vides.every(Boolean) && (await forme.locator("[data-planche-reseaux-poser]").isDisabled()), JSON.stringify(vides));

// Toiture plate sans Emplacement : refus nommé.
await cliquer(dessusPlate(20, 5));
await forme.locator("[data-planche-reseaux-pose-champ='inclinaison']").waitFor();
await remplir({ largeur: "1,13", longueur: "1,72", marge: "0,50", joint: "0,02", recul: "0,20", fixations: "4", inclinaison: "30" });
const erreurPlate = (await forme.locator("[data-planche-reseaux-erreur]").textContent().catch(() => "")) ?? "";
check(
  "toiture plate sans Emplacement : refus nommé, entraxe non évaluée, Poser grisé",
  erreurPlate.includes("Emplacement non saisi") && ((await forme.locator("[data-planche-reseaux-pose-ligne='entraxe']").textContent()) ?? "").includes("non évaluée") && (await forme.locator("[data-planche-reseaux-poser]").isDisabled()),
  erreurPlate,
);

// Pan en pente : clic, Mesures, champs.
await cliquer(dessusPente(2, 1));
await page.waitForFunction(() => window.fadiPlanche.etatOutil()?.toiture && Object.values(window.fadiPlanche.modele().annotations.toitures).find((t) => t.id === window.fadiPlanche.etatOutil().toiture)?.type === "monopente");
check("clic sur le pan : « Toiture …, pan 1, pente 30,0° (cliqué) »", ((await forme.locator("[data-planche-reseaux-pose-ligne='pan']").textContent()) ?? "").includes("pente 30,0°"));
await saisir("1;1,5");
await remplir({ marge: "0,30" });
check("Mesures « 1;1,5 » : largeur et longueur du panneau", (await champ("largeur").inputValue()) === "1,00" && (await champ("longueur").inputValue()) === "1,50");
const resultat = async () => ({
  panneaux: (await forme.locator("[data-planche-reseaux-pose-ligne='panneaux']").textContent()) ?? "",
  surface: (await forme.locator("[data-planche-reseaux-pose-ligne='surface']").textContent()) ?? "",
  fixations: (await forme.locator("[data-planche-reseaux-pose-ligne='fixations']").textContent()) ?? "",
});
const r1 = await resultat();
const m1 = /(\d+) \((\d+) retirés : obstacle\)/.exec(r1.panneaux);
const gardes = m1 ? Number(m1[1]) : 0;
const retires = m1 ? Number(m1[2]) : 0;
check("calepinage : 36 places, la cheminée en retire (recul compris), fixations = 4 par panneau", !!m1 && gardes + retires === 36 && retires > 0 && r1.fixations.includes(String(gardes * 4)) && r1.surface.includes(`${(gardes * 1.5).toFixed(2).replace(".", ",")} m²`), JSON.stringify(r1));
const ap = await page.evaluate(() => window.fadiPlanche.etatOutil());
check("aperçu : l'outil garde le pan et les valeurs saisies", ap.orientation === "portrait" && ap.fixations === 4 && ap.marge === 0.3, JSON.stringify(ap));
await page.screenshot({ path: `${OUT}/1-pan-calepine.png` });
await vue.focus();
await page.keyboard.press("Tab");
await page.waitForTimeout(100);
check("Tab : paysage", (await forme.locator("[data-planche-reseaux-orientation='paysage']").getAttribute("aria-pressed")) === "true");
await forme.locator("[data-planche-reseaux-orientation='portrait']").click();
await page.waitForTimeout(100);

const pas0 = await pas();
await forme.locator("[data-planche-reseaux-poser]").click();
await page.waitForFunction((n) => window.fadiPlanche.pas() === n + 1, pas0);
let m = await modele();
const balise = Object.values(m.annotations.balises ?? {}).find((b) => b.nom === "Solaire");
const poses = Object.values(m.racine.occurrences).filter((o) => balise && o.balise === balise.id);
const defs = new Set(poses.map((o) => o.definition));
check(
  "Poser : un pas, une définition « Panneau solaire 1 x 1,5 », une occurrence par panneau balisée « Solaire »",
  poses.length === gardes && defs.size === 1 && m.definitions[[...defs][0]]?.nom === "Panneau solaire 1 x 1,5",
  JSON.stringify({ poses: poses.length, defs: defs.size }),
);
await page.screenshot({ path: `${OUT}/2-panneaux-poses.png` });
await vue.focus();
await page.keyboard.press("Control+z");
await page.waitForFunction((n) => window.fadiPlanche.pas() === n, pas0);
m = await modele();
check("Annuler retire tout le calepinage en un pas", Object.values(m.racine.occurrences).filter((o) => balise && o.balise === balise.id).length === 0);

// --- Emplacement saisi, puis rangées sur la toiture plate ----------------------------------------------------------------------
await vue.focus();
await page.keyboard.press("Escape");
await page.keyboard.press("Space");
await racine.locator("[data-planche-menu-ouvrir]").click();
await racine.locator('[data-planche-menu-item="extensions"]').click();
await page.locator('[data-planche-extension-interrupteur="emplacement"]').click();
await page.waitForTimeout(600);
await page.keyboard.press("Escape");
await page.keyboard.press("Escape");
await racine.locator('[data-planche-panneau-icone="emplacement"]').click();
await page.waitForTimeout(200);
const lieu = racine.locator("[data-planche-lieu]");
for (const [c, v] of [["lieu", "Recette solaire"], ["latitude", "46,95"], ["longitude", "7,44"], ["nord", "0"]]) await lieu.locator(`[data-planche-lieu-champ="${c}"]`).fill(v);
await lieu.locator("[data-planche-lieu-enregistrer]").click();
await page.waitForFunction(() => window.fadiPlanche.modele().annotations?.reglages?.emplacement?.latitude === 46.95);
check("Emplacement enregistré : latitude 46,95, nord 0", true);

await batiment("outil:panneaux-solaires", "Shift+P");
await forme.waitFor();
await cliquer(dessusPlate(20, 5));
await forme.locator("[data-planche-reseaux-pose-champ='inclinaison']").waitFor();
await vue.focus();
await page.keyboard.press("Tab");
await remplir({ largeur: "1,13", longueur: "1,72", marge: "0,50", joint: "0,02", recul: "0,20", fixations: "4", inclinaison: "30" });
const ligne = async (l) => (await forme.locator(`[data-planche-reseaux-pose-ligne='${l}']`).textContent()) ?? "";
const [soleil, entraxe, rangees, panneaux] = [await ligne("soleil"), await ligne("entraxe"), await ligne("rangees"), await ligne("panneaux")];
check(
  "toiture plate : Emplacement lu, soleil de midi du 21 décembre 19,6°, entraxe 2,56 m, 3 rangées, 18 panneaux (maquette 4b)",
  (await ligne("emplacement")).includes("latitude 46,95°") && soleil.includes("19,6°") && soleil.includes("21 décembre") && /2,56\d* m/.test(entraxe) && rangees.includes("3") && panneaux.includes("18"),
  [soleil, entraxe, rangees, panneaux, JSON.stringify(await page.evaluate(() => window.fadiPlanche.etatOutil()))].join(" | "),
);
await page.screenshot({ path: `${OUT}/3-rangees-toiture-plate.png` });
const pas1 = await pas();
await forme.locator("[data-planche-reseaux-poser]").click();
await page.waitForFunction((n) => window.fadiPlanche.pas() === n + 1, pas1);
m = await modele();
const b2 = Object.values(m.annotations.balises ?? {}).find((b) => b.nom === "Solaire");
const rangs = Object.values(m.racine.occurrences).filter((o) => b2 && o.balise === b2.id);
const zmax = Math.max(...rangs.map((o) => o.transformation[11]));
check("Poser : 18 panneaux en rangées, bord bas sur le dessus de la toiture plate", rangs.length === 18 && Math.abs(zmax - dessusPlate(0, 0).z) < 1e-6, String(rangs.length));

check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
await browser.close();
if (echecs) {
  console.log(`${echecs} contrôle(s) en échec`);
  process.exit(1);
}
console.log("Recette des panneaux solaires (lot 4) : tous les contrôles passent.");
