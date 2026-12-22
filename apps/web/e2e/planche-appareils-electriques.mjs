/**
 * Recette « Appareils électriques et trame de luminaires » de la Planche, lot 1 (famille F21 ; maquettes
 * `analyses/familles/F21-Reseaux/maquettes/f21-lot1a-poser-appareil.png` et `f21-lot1b-trame-luminaires.png`, point 42
 * validé le 29.11.2026), sur un modèle non trivial (sol avec local déclaré, mur en L) :
 * - Ctrl+Maj+Espace, Maj+B, Maj+E choisit l'outil et ouvre le panneau en mode pose (titre et raccourci de la maquette) ;
 * - survol d'une face du mur : hauteur depuis la dalle brute (aucun sol fini saisi) et distance à l'angle lues ; clic fixe la
 *   place ; hauteur et distance corrigées au panneau ; « Poser » pose P1 en un pas, avec la balise Électricité et le circuit ;
 * - second appareil par le champ Mesures (« 0,30;2 » puis Entrée vide) : P2 ; symboles et repères dessinés ;
 * - le mur scindé (Info entité, Scinder) : les appareils suivent la moitié qui porte leur place, rien n'est signalé ;
 * - Ctrl+Maj+Espace, Maj+B, Maj+G : mode trame ; un clic sur le sol choisit le local ; Mesures « 3x2 » ; aperçu bleu ;
 *   « Poser » pose six luminaires L1 à L6 en un pas, sous le plafond déclaré ; Annuler les retire ;
 * - onglet Appareils (plan de branchement du 22.12.2026) : un appareil choisi change de repère (repère pris refusé) et de
 *   circuit, un autre est retiré après confirmation, un pas chacun ; Annuler le remet ;
 * - aucune hauteur fournie par la Planche ; aucune erreur JavaScript. Captures dans OUT.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-appareils-electriques node apps/web/e2e/planche-appareils-electriques.mjs
 */
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { pointVisiblePlanche } from "./lib-cible-planche.mjs";
import { deplierInfo } from "./lib-info-entite.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-appareils-electriques";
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
await inscrireDansLaPage(page, `appareils-elec-${Date.now()}@example.com`, "planche-appareils-elec-ci-123", BASE);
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

// --- Outil « Poser un appareil électrique » ---------------------------------------------------------------------------------
await batiment("outil:appareil-electrique", "Shift+E");
await page.waitForFunction(() => window.fadiPlanche.outil() === "appareil-electrique");
await panneau.waitFor();
await panneau.locator("[data-planche-reseaux-pose='appareil']").waitFor();
const tete = (await panneau.locator("header").textContent()) ?? "";
const raccourci = (await panneau.locator("[data-planche-panneau-raccourci]").textContent()) ?? "";
check("Maj+B, Maj+E : outil actif, panneau en mode pose, titre et raccourci de la maquette", tete.includes("Poser un appareil électrique") && raccourci.includes("Maj+E"), `${tete} | ${raccourci}`);
check("avant de viser : hauteur et distance « visez la face d'un mur », Poser grisé", ((await panneau.locator("[data-planche-reseaux-pose-ligne='hauteur']").textContent()) ?? "").includes("visez") && (await panneau.locator("[data-planche-reseaux-poser]").isDisabled()));
await panneau.locator("[data-planche-reseaux-pose-champ='circuit']").selectOption(circuit.id);

// Une face du premier segment, à 1 m du départ et à mi-hauteur : on survole les deux faces, la visible répond.
const [a0, a1] = mur.axe;
const L = Math.hypot(a1.x - a0.x, a1.y - a0.y);
const u = { x: (a1.x - a0.x) / L, y: (a1.y - a0.y) / L };
const n = { x: -u.y, y: u.x };
const surFace = (s, cote, dist) => ({ x: a0.x + u.x * dist + n.x * s * (mur.epaisseur / 2 + 0.002), y: a0.y + u.y * dist + n.y * s * (mur.epaisseur / 2 + 0.002), z: a0.z + 1 });
let signe = 0;
for (const s of [-1, 1]) {
  const p = await pointVisiblePlanche(page, surFace(s, null, 1));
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
const lu = await panneau.locator("[data-planche-reseaux-pose-champ='hauteur']").inputValue();
const ligneHauteur = (await panneau.locator("[data-planche-reseaux-pose-ligne='hauteur']").textContent()) ?? "";
check("clic sur la face : place fixée, hauteur lue depuis la dalle brute (aucun sol fini saisi)", signe !== 0 && /^\d+,\d\d/.test(lu) && ligneHauteur.includes("dalle brute"), `${lu} | ${ligneHauteur}`);
await panneau.locator("[data-planche-reseaux-pose-champ='hauteur']").fill("0,30");
await panneau.locator("[data-planche-reseaux-pose-champ='hauteur']").press("Enter");
await panneau.locator("[data-planche-reseaux-pose-champ='distance']").fill("1,20");
await panneau.locator("[data-planche-reseaux-pose-champ='distance']").press("Enter");
await page.waitForFunction(() => Math.abs((window.fadiPlanche.etatOutil()?.fixee?.hauteur ?? 0) - 0.3) < 1e-9);
check("hauteur 0,30 et distance 1,20 saisies au panneau", (await panneau.locator("[data-planche-reseaux-pose-champ='distance']").inputValue()) === "1,20" && ((await panneau.locator("[data-planche-reseaux-pose-ligne='support']").textContent()) ?? "").includes("mur"));
await page.screenshot({ path: `${OUT}/1-poser-appareil.png` });
const pas0 = await pas();
await panneau.locator("[data-planche-reseaux-poser]").click();
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.appareils ?? {}).length === 1);
let m = await modele();
const p1 = Object.values(m.annotations.appareils)[0];
const balise = p1.balise ? m.annotations.balises[p1.balise] : null;
check(
  "Poser : P1 (prise) en un pas, sur le mur, 0,30 m depuis la dalle brute, circuit C1, balise Électricité",
  (await pas()) === pas0 + 1 && p1.repere === "P1" && p1.genre === "prise" && p1.support === mur.id && Math.abs(p1.hauteur - 0.3) < 1e-9 && p1.reference === "brut" && p1.circuit === circuit.id && balise?.nom === "Électricité",
  JSON.stringify(p1),
);
check("repère suivant proposé : P2", (await panneau.locator("[data-planche-reseaux-pose-champ='repere']").inputValue()) === "P2");

// --- Second appareil par le champ Mesures ----------------------------------------------------------------------------------
const q = await pointVisiblePlanche(page, surFace(signe, null, 3));
await vue.focus();
await page.mouse.move(q.x + 8, q.y, { steps: 3 });
await page.mouse.move(q.x, q.y, { steps: 3 });
await page.mouse.click(q.x, q.y);
await page.waitForFunction(() => !!window.fadiPlanche.etatOutil()?.fixee);
await page.keyboard.type("0,30;2");
await page.keyboard.press("Enter");
await page.waitForTimeout(150);
await page.keyboard.press("Enter");
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.appareils ?? {}).length === 2);
const p2 = (await appareils()).find((a) => a.repere === "P2");
check("Mesures « 0,30;2 » puis Entrée : P2 posé à 0,30 m", !!p2 && Math.abs(p2.hauteur - 0.3) < 1e-9 && p2.support === mur.id, JSON.stringify(p2));
await page.waitForFunction(() => (window.fadiPlanche.reseaux()?.appareils ?? 0) >= 6);
check("symboles dessinés (3 polylignes par prise) et repères affichés", (await page.evaluate(() => window.fadiPlanche.reseaux()?.appareils)) === 6 && (await page.locator("[data-planche-reseaux-repere]").count()) === 2);
await page.screenshot({ path: `${OUT}/2-deux-prises.png` });

// --- Le mur scindé : les appareils suivent ----------------------------------------------------------------------------------
await page.keyboard.press("Escape");
await vue.focus();
await page.keyboard.press("Space");
await choisir([mur.occurrence]);
await page.locator("[data-planche-panneau-icone='info-entite']").click();
const info = page.locator("[data-planche-panneau='info-entite']");
await deplierInfo(page, "mur");
await info.locator("[data-planche-info-mur-scinder]").click();
const scinder = page.locator("[data-planche-panneau='scinder-mur']");
await scinder.waitFor();
await scinder.locator("[data-planche-scinder-distance]").fill("2,00");
await page.waitForTimeout(150);
await scinder.locator("[data-planche-scinder-valider]").click();
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.murs ?? {}).length === 2);
m = await modele();
const apres = Object.values(m.annotations.appareils);
const sur = (a) => m.annotations.murs[a.support];
const p1b = apres.find((a) => a.repere === "P1");
const p2b = apres.find((a) => a.repere === "P2");
check(
  "Scinder à 2,00 : P1 reste sur la première moitié, P2 passe sur la seconde, mêmes hauteurs",
  !!sur(p1b) && !!sur(p2b) && p1b.support !== p2b.support && Math.abs(p1b.hauteur - 0.3) < 1e-9 && Math.abs(p2b.hauteur - 0.3) < 1e-9,
  JSON.stringify(apres.map((a) => [a.repere, a.support, a.distance])),
);
await page.locator("[data-planche-panneau='scinder-mur'] .canevas-fermer").evaluate((b) => b.click()).catch(() => {});

// --- Trame de luminaires ----------------------------------------------------------------------------------------------------
await batiment("trame-luminaires", "Shift+G");
await panneau.locator("[data-planche-reseaux-pose='trame']").waitFor();
const teteT = (await panneau.locator("header").textContent()) ?? "";
check("Maj+B, Maj+G : panneau en mode trame, titre et raccourci", teteT.includes("Trame de luminaires") && ((await panneau.locator("[data-planche-panneau-raccourci]").textContent()) ?? "").includes("Maj+G"), teteT);
await vue.focus();
await page.keyboard.press("Space");
const solP = await pointVisiblePlanche(page, { x: xMin + 0.7, y: yMin + 0.7, z: 0 });
await page.mouse.move(solP.x, solP.y, { steps: 3 });
await page.mouse.click(solP.x, solP.y);
await page.waitForFunction(() => (document.querySelector("[data-planche-reseaux-pose-ligne='local']")?.textContent ?? "").includes("Séjour"));
check("clic sur le sol : local « Séjour (cliqué) »", ((await panneau.locator("[data-planche-reseaux-pose-ligne='local']").textContent()) ?? "").includes("Séjour (cliqué)"));
await panneau.locator("[data-planche-reseaux-pose-champ='circuit']").selectOption(circuit.id);
await vue.focus();
await page.keyboard.type("3x2");
await page.keyboard.press("Enter");
// L'aperçu 1 × 1 existe dès le clic sur le sol (trame > 0 avant la saisie) : attendre l'état 3 × 2 lui-même. Le champ nx
// (brouillon repris par effet) et l'aperçu bleu (dessiné par effet) suivent le rendu des repères d'un tour.
await page
  .waitForFunction(
    () =>
      document.querySelector("[data-planche-reseaux-pose-champ='nx']")?.value === "3" &&
      window.fadiPlanche.reseaux()?.trame === 18 &&
      (document.querySelector("[data-planche-reseaux-pose-ligne='reperes']")?.textContent ?? "").includes("L1 à L6"),
    null,
    { timeout: 15_000 },
  )
  .catch(() => {});
const reperes = (await panneau.locator("[data-planche-reseaux-pose-ligne='reperes']").textContent()) ?? "";
const nx3 = await panneau.locator("[data-planche-reseaux-pose-champ='nx']").inputValue();
const trame3 = await page.evaluate(() => window.fadiPlanche.reseaux()?.trame);
const poses3 = (await appareils()).length;
check("Mesures « 3x2 » : trame 3 × 2, aperçu bleu (6 luminaires de 3 polylignes), repères L1 à L6, rien posé", nx3 === "3" && trame3 === 18 && reperes.includes("L1 à L6") && poses3 === 2, JSON.stringify({ nx: nx3, trame: trame3, reperes, poses: poses3 }));
const note = (await panneau.locator("[data-planche-reseaux-trame-note]").textContent()) ?? "";
check("hauteur sous plafond 2,50 m, déclarée au local", note.includes("2,50") && note.includes("déclarée"), note);
await page.screenshot({ path: `${OUT}/3-trame-apercu.png` });
const pasT = await pas();
await panneau.locator("[data-planche-reseaux-poser]").click();
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.appareils ?? {}).length === 8);
const lum = (await appareils()).filter((a) => a.genre === "luminaire");
check(
  "Poser : six luminaires L1 à L6 en un pas, au plafond (retombée 0), dans le local, circuit C1",
  (await pas()) === pasT + 1 && lum.length === 6 && lum.every((a) => a.local === local.id && a.circuit === circuit.id && a.support === null && Math.abs(a.point.z + a.hauteur - 2.5) < 1e-6) && lum.map((a) => a.repere).sort().join() === "L1,L2,L3,L4,L5,L6",
  JSON.stringify(lum.map((a) => [a.repere, a.point, a.hauteur])),
);
await page.screenshot({ path: `${OUT}/4-trame-posee.png` });
await page.locator("[data-planche-annuler]").click();
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.appareils ?? {}).length === 2);
check("Annuler retire la trame en un pas", (await appareils()).every((a) => a.genre === "prise"));

// --- Changer le repère ou le circuit, retirer un appareil (plan de branchement du 22.12.2026, ligne 1) -----------------------
// La trame reste ouverte dans le panneau : « Annuler » de la pose ramène la liste des appareils.
await panneau.locator("[data-planche-reseaux-onglet='appareils']").click();
if (await panneau.locator("[data-planche-reseaux-pose-annuler]").count()) await panneau.locator("[data-planche-reseaux-pose-annuler]").first().click();
const actions = panneau.locator("[data-planche-reseaux-actions-appareil]");
await actions.waitFor();
check("onglet Appareils : « Changer le repère ou le circuit » et « Retirer l'appareil » inactifs sans appareil choisi",
  (await actions.locator("[data-planche-reseaux-appareil-modifier]").isDisabled()) && (await actions.locator("[data-planche-reseaux-appareil-retirer]").isDisabled()));
const idP1 = (await appareils()).find((a) => a.repere === "P1").id;
const idP2 = (await appareils()).find((a) => a.repere === "P2").id;
await panneau.locator(`[data-planche-reseaux-appareil='${idP1}']`).click();
await actions.locator("[data-planche-reseaux-appareil-modifier]").click();
const champRepere = panneau.locator("[data-planche-reseaux-appareil-champ='repere']");
await champRepere.fill("P2");
await actions.locator("[data-planche-reseaux-appareil-valider]").click();
const refus = ((await panneau.locator("[data-planche-reseaux-erreur]").textContent().catch(() => "")) ?? "").trim();
check("repère déjà pris (P2) : refusé par le modèle, message lisible, rien n'est écrit", refus === "Un appareil porte déjà ce repère." && (await appareils()).some((a) => a.id === idP1 && a.repere === "P1"), refus);
const pasR = await pas();
await champRepere.fill("PC-SEJ-1");
await panneau.locator("[data-planche-reseaux-appareil-champ='circuit']").selectOption("");
await page.screenshot({ path: `${OUT}/5-changer-repere.png` });
await actions.locator("[data-planche-reseaux-appareil-valider]").click();
await page.waitForFunction((id) => window.fadiPlanche.modele().annotations?.appareils?.[id]?.repere === "PC-SEJ-1", idP1);
const p1r = (await appareils()).find((a) => a.id === idP1);
check("repère « PC-SEJ-1 » et circuit retiré : un pas, même place, même hauteur", (await pas()) === pasR + 1 && p1r.circuit === null && Math.abs(p1r.hauteur - 0.3) < 1e-9, JSON.stringify(p1r));
await panneau.locator(`[data-planche-reseaux-appareil='${idP2}']`).click();
await actions.locator("[data-planche-reseaux-appareil-retirer]").click();
const question = ((await actions.locator("[data-planche-reseaux-retrait-question]").textContent()) ?? "").trim();
check("Retirer demande une confirmation et ne retire rien encore", question.includes("P2") && (await appareils()).length === 2, question);
await page.screenshot({ path: `${OUT}/6-retirer-confirmation.png` });
await actions.locator("[data-planche-reseaux-appareil-confirmer]").click();
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.appareils ?? {}).length === 1);
check("« Retirer définitivement » : P2 retiré en un pas, la liste ne le montre plus", (await pas()) === pasR + 2 && (await panneau.locator(`[data-planche-reseaux-appareil='${idP2}']`).count()) === 0);
await page.screenshot({ path: `${OUT}/7-appareil-retire.png` });
await page.setViewportSize({ width: 390, height: 844 });
await page.waitForTimeout(400);
await panneau.locator("[data-planche-reseaux-actions-appareil]").evaluate((e) => e.scrollIntoView({ block: "center" })).catch(() => {});
await page.screenshot({ path: `${OUT}/8-actions-390.png` });
await page.setViewportSize({ width: 1440, height: 900 });
await page.locator("[data-planche-annuler]").click();
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.appareils ?? {}).length === 2);
check("Annuler remet P2 en place", (await appareils()).some((a) => a.id === idP2 && a.repere === "P2"));
check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
await browser.close();
if (echecs > 0) {
  console.error(`${echecs} contrôle(s) en échec`);
  process.exit(1);
}
console.log("Recette des appareils électriques et de la trame (lot 1) : tous les contrôles passent.");
