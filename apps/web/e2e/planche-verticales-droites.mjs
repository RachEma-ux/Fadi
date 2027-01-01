/**
 * Recette « Perspective, verticales droites » (PL1-221). Un bloc fictif de 8 × 6 × 9 m, vu de la rue :
 * - le réglage redresse les montants, la cible reste au centre, et chaque sommet est où un calcul séparé le place ;
 * - l'image montre l'arête à cette place ; accrochage, clic sur une face et étiquette de local suivent ;
 * - la scène garde le réglage ; l'image PNG et la présentation montrent la même vue ;
 * - un regard trop incliné est dit à l'écran ; raccourci Ctrl+Maj+Espace, Maj+S, V ; français et anglais, 1280 et 390 px.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-verticales-droites node apps/web/e2e/planche-verticales-droites.mjs
 */
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync } from "node:fs";
import { chromium } from "playwright";
import { tsImport } from "tsx/esm/api";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { cameraPosee, images } from "./lib-camera-posee.mjs";
import { sectionsOuvertes } from "./lib-sections.mjs";

const { REGLAGES_DEFAUT, accepterPlanDeVol, ajouterNiveau, ajouterRectangle, ajouterScenePlan, ajouterScenes, creerLocal, modeleVide, modifierAnnotations, pousserTirer } = await tsImport("../../../packages/sandbox-planche-model/src/index.ts", import.meta.url);

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-verticales-droites";
mkdirSync(OUT, { recursive: true });
let echecs = 0;
const check = (nom, ok, detail = "") => {
  console.log(`${ok ? "✓" : "✗"} ${nom}${detail ? ` — ${detail}` : ""}`);
  if (!ok) echecs++;
};

// --- Bloc fictif, local devant lui, deux scènes à la même place et un plan de vol qui les enchaîne ---------------------
const OEIL = { x: 17, y: -15, z: 1.6 }, CIBLE = { x: 4, y: 3, z: 5.5 }, CHAMP = 50;
const bloc = () => {
  const ok = (r) => { if (!r.ok) throw new Error(JSON.stringify(r)); return r; };
  let m = ok(ajouterNiveau(modeleVide(), { nom: "RDC", altitude: 0, hauteur: 3 })).modele;
  m = ajouterRectangle(m, { x: 0, y: 0, z: 0 }, { x: 8, y: 0, z: 0 }, { x: 0, y: 6, z: 0 }).modele;
  m = pousserTirer(m, Object.keys(m.racine.faces)[0], 9).modele;
  const avant = new Set(Object.keys(m.racine.faces));
  m = ajouterRectangle(m, { x: 2, y: -7, z: 0 }, { x: 4, y: 0, z: 0 }, { x: 0, y: 3, z: 0 }).modele;
  m = ok(creerLocal(m, Object.keys(m.racine.faces).find((f) => !avant.has(f)), { numero: "0.01", nom: "Terrasse" })).modele;
  m = modifierAnnotations(m, (x) => { x.reglages = { ...REGLAGES_DEFAUT, ...x.reglages }; }).modele;
  const vue = { position: OEIL, cible: CIBLE, champDeVision: CHAMP, projection: "perspective" };
  const s = ajouterScenes(m, [{ nom: "Rue", ...vue }, { nom: "Rue droite", ...vue, verticales: true }]);
  const a = ok(ajouterScenePlan(s.modele, { plans: [], champDeVision: CHAMP }, s.extra[0], null));
  return accepterPlanDeVol(s.modele, ok(ajouterScenePlan(s.modele, a.plan, s.extra[1], 0)).plan);
};
/** Calcul séparé, écrit pour la recette : œil fixe, axe horizontal vers la cible, image remontée pour la garder au centre. */
const attendu = (p, l, h) => {
  const d = { x: CIBLE.x - OEIL.x, y: CIBLE.y - OEIL.y, z: CIBLE.z - OEIL.z }, plat = Math.hypot(d.x, d.y), long = Math.hypot(plat, d.z);
  const devant = ((p.x - OEIL.x) * d.x + (p.y - OEIL.y) * d.y) / plat, droite = ((p.x - OEIL.x) * d.y - (p.y - OEIL.y) * d.x) / plat;
  const pixels = (h / 2 / Math.tan((CHAMP * Math.PI) / 360)) * (plat / long);
  return { x: l / 2 + (pixels * droite) / devant, y: h / 2 - pixels * ((p.z - OEIL.z) / devant - d.z / plat) };
};
const COINS = [0, 8].flatMap((x) => [0, 6].flatMap((y) => [0, 9].map((z) => ({ x, y, z }))));
const ARETE = (z) => ({ x: 8, y: 0, z });

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
const context = await sectionsOuvertes(browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1, locale: "fr-CH", reducedMotion: "reduce" }));
const page = await context.newPage();
page.setDefaultTimeout(30000);
const erreurs = [];
page.on("pageerror", (e) => erreurs.push(e.message));
let rangees = 0, refuse = false;
page.on("response", (r) => {
  if (r.request().method() !== "PUT" || !/\/sandbox\/planches\//.test(r.url())) return;
  if (r.ok()) rangees++;
  else refuse = `${r.status()}`;
});
await inscrireDansLaPage(page, `verticales-${Date.now()}@example.com`, "planche-verticales-ci-123", BASE);
await page.waitForURL(/\/(accueil|projets)$/);
const canevas = page.locator("[data-planche-vue] canvas").first();
const ouvrirPlanche = async () => {
  await page.goto(`${BASE}/sandbox`);
  await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
  await page.waitForFunction(() => !!window.fadiPlanche);
};
await ouvrirPlanche();
const horodatage = new Date().toISOString();
const brouillon = JSON.stringify({ format: "sandbox-planche-brouillon/1", enregistreA: horodatage, modele: bloc() });
await page.locator("[data-planche-natif-fichier]").setInputFiles({ name: "bloc.planche", mimeType: "application/json", buffer: Buffer.from(JSON.stringify({ format: "fadi-planche/1", nom: "Bloc exemple", exporteLe: horodatage, empreinte: createHash("sha256").update(brouillon).digest("hex"), modele: brouillon })) });
await page.waitForFunction(() => window.fadiPlanche.modele().annotations?.planDeVol?.plans.length === 2);

const modele = () => page.evaluate(() => window.fadiPlanche.modele());
const camera = () => page.evaluate(() => window.fadiPlanche.camera());
const ecran = (l) => page.evaluate((x) => x.map((p) => window.fadiPlanche.versEcran(p)), l);
const panneau = page.locator("[data-planche-panneau='scenes']");
const scenes = async (ouvert) => {
  if (((await panneau.count()) > 0) !== ouvert) await page.locator("[data-planche-panneau-icone='scenes']").first().click();
  await panneau.waitFor({ state: ouvert ? "visible" : "detached" });
};
const rappeler = async (nom) => {
  await scenes(true);
  await panneau.getByText(nom, { exact: true }).first().click();
  await cameraPosee(page);
};
const ecart = (a, b) => Math.max(...a.map((p, i) => Math.hypot(p.x - b[i].x, p.y - b[i].y)));
/** Colonne la plus sombre près de `x`, à la hauteur `y` d'une image PNG : la place réelle d'un trait vertical. */
const colonneSombre = (png, points, marge = 8) => page.evaluate(async ({ b64, points, marge }) => {
  const i = await createImageBitmap(await (await fetch(`data:image/png;base64,${b64}`)).blob());
  const c = new OffscreenCanvas(i.width, i.height).getContext("2d", { willReadFrequently: true });
  c.drawImage(i, 0, 0);
  return points.map(({ x, y }) => {
    const x0 = Math.round(x) - marge, d = c.getImageData(x0, Math.round(y), 2 * marge + 1, 1).data;
    let sombre = Infinity, ou = NaN;
    for (let k = 0; k <= 2 * marge; k++) { const v = d[4 * k] + d[4 * k + 1] + d[4 * k + 2]; if (v < sombre) { sombre = v; ou = x0 + k + 0.5; } }
    return ou - x;
  });
}, { b64: png.toString("base64"), points, marge });

// --- Réglage, calcul et image --------------------------------------------------------------------------------------------
await rappeler("Rue");
const GAUCHE = (z) => ({ x: 0, y: 0, z });
const penche = await ecran([GAUCHE(0), GAUCHE(9)]);
/** Écart entre le libellé du local et la place de son centre : le même dans les deux perspectives. */
const libelle = async () => {
  // Après Échap, l'étiquette est redessinée : attendre qu'elle soit de nouveau visible avant de la mesurer.
  await page.locator("[data-planche-etiquette-local]").first().waitFor({ state: "visible" });
  const [e, [p], v] = [await page.locator("[data-planche-etiquette-local]").first().boundingBox(), await ecran([{ x: 4, y: -5.5, z: 0.01 }]), await canevas.boundingBox()];
  return { x: e.x + e.width / 2 - v.x - p.x, y: e.y + e.height / 2 - v.y - p.y };
};
const libelleOrdinaire = await libelle();
check("scène ordinaire : le montant penche", Math.abs(penche[1].x - penche[0].x) > 8, `${(penche[1].x - penche[0].x).toFixed(1)} px`);
await scenes(false);
await page.screenshot({ path: `${OUT}/1-fr-1280-avant.png` });
await scenes(true);
await panneau.locator("[data-planche-verticales-droites]").check();
await page.waitForFunction(() => window.fadiPlanche.camera().verticales === true);
await cameraPosee(page);
let b = await canevas.boundingBox();
const coins = await ecran(COINS);
check("chaque sommet est où le calcul séparé le place", ecart(coins, COINS.map((p) => attendu(p, b.width, b.height))) < 0.5, `écart ${ecart(coins, COINS.map((p) => attendu(p, b.width, b.height))).toFixed(3)} px`);
const [centre] = await ecran([CIBLE]);
check("la cible reste au centre", Math.hypot(centre.x - b.width / 2, centre.y - b.height / 2) < 0.5);
await page.screenshot({ path: `${OUT}/2-fr-1280-panneau.png` });
await scenes(false);
const hauteurs = [1, 3, 5, 7].map(ARETE);
const dansPage = (l) => l.map((p) => ({ x: p.x + b.x, y: p.y + b.y }));
const image = await page.screenshot({ path: `${OUT}/3-fr-1280-apres.png` });
const traits = await colonneSombre(image, dansPage(hauteurs.map((p) => attendu(p, b.width, b.height))));
check("l'image montre l'arête droite, à la place calculée", traits.every((d) => Math.abs(d) <= 1.5), traits.map((d) => d.toFixed(1)).join(" ; "));

// --- Accrochage, clic sur une face, étiquette -------------------------------------------------------------------------------
const viser = async (p) => {
  const e = attendu(p, b.width, b.height);
  await page.mouse.move(b.x + e.x + 14, b.y + e.y + 9);
  await page.mouse.move(b.x + e.x + 3, b.y + e.y - 2, { steps: 4 });
  return { x: b.x + e.x + 3, y: b.y + e.y - 2 };
};
await page.locator("[data-planche-vue]").focus();
b = await canevas.boundingBox();
await page.keyboard.press("l");
const aretes0 = new Set(Object.keys((await modele()).racine.aretes));
for (const p of [ARETE(9), { x: 0, y: 0, z: 0 }]) {
  const e = await viser(p);
  await images(page, 2);
  await page.mouse.click(e.x, e.y);
}
await page.waitForFunction((n) => Object.keys(window.fadiPlanche.modele().racine.aretes).length > n, aretes0.size);
const m1 = await modele();
const trace = Object.values(m1.racine.aretes).filter((a) => !aretes0.has(a.id)).map((a) => [a.a, a.b].map((s) => m1.racine.sommets[s]?.position)).flat();
check("un trait accroché aux deux coins passe exactement par eux", trace.length === 2 && trace.every((p) => p && [ARETE(9), { x: 0, y: 0, z: 0 }].some((q) => Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z) < 1e-9)), JSON.stringify(trace));
await page.keyboard.press("Escape");
await page.keyboard.press("Control+z");
await page.waitForFunction((n) => Object.keys(window.fadiPlanche.modele().racine.aretes).length === n, aretes0.size);
await page.keyboard.press("Space");
for (const [nom, p, dans] of [["façade", { x: 3, y: 0, z: 6.5 }, (q) => Math.abs(q.y) < 1e-9], ["pignon", { x: 8, y: 2.5, z: 2 }, (q) => Math.abs(q.x - 8) < 1e-9]]) {
  const e = attendu(p, b.width, b.height), avant = JSON.stringify(await page.evaluate(() => window.fadiPlanche.selection()));
  await page.mouse.click(b.x + e.x, b.y + e.y);
  await page.waitForFunction((x) => window.fadiPlanche.selection().length === 1 && JSON.stringify(window.fadiPlanche.selection()) !== x, avant);
  const m = await modele(), [id] = await page.evaluate(() => window.fadiPlanche.selection()), f = m.racine.faces[id];
  check(`clic sur la ${nom} : la bonne face est choisie`, !!f && f.exterieur.every((s) => dans(m.racine.sommets[s].position)), id ?? "rien");
}
await page.keyboard.press("Escape");
const l = await libelle();
check("l'étiquette du local est posée au même endroit de lui", Math.hypot(l.x - libelleOrdinaire.x, l.y - libelleOrdinaire.y) < 1.5, `${l.x.toFixed(1)} ; ${l.y.toFixed(1)} px`);

// --- Scène enregistrée, puis rappelée ---------------------------------------------------------------------------------------
await scenes(true);
await panneau.locator("[data-planche-scene-ajouter]").click();
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations.scenes).length === 3);
const nouvelle = Object.values((await modele()).annotations.scenes).at(-1);
check("une scène ajoutée garde le réglage", nouvelle.verticales === true && nouvelle.projection === "perspective");
await rappeler("Rue");
check("une scène d'avant reste en perspective ordinaire", (await camera()).verticales === undefined && !(await panneau.locator("[data-planche-verticales-droites]").isChecked()));
await rappeler("Rue droite");
check("la scène rappelée redresse la vue", (await camera()).verticales === true && ecart(await ecran(COINS), coins) < 0.5);

// --- Image exportée -----------------------------------------------------------------------------------------------------------
await scenes(false);
await page.locator("[data-planche-menu-ouvrir]").click();
const [fichier] = await Promise.all([page.waitForEvent("download"), page.locator("[data-planche-menu-item='png']").click()]);
const exporte = readFileSync(await fichier.path());
const taille = { l: exporte.readUInt32BE(16), h: exporte.readUInt32BE(20) };
const traitsExport = await colonneSombre(exporte, hauteurs.map((p) => attendu(p, taille.l, taille.h)));
check("l'image PNG exportée montre la même vue", traitsExport.every((d) => Math.abs(d) <= 2.5), `${taille.l} × ${taille.h} : ${traitsExport.map((d) => d.toFixed(1)).join(" ; ")}`);

// --- Regard trop incliné ------------------------------------------------------------------------------------------------------
await rappeler("Rue droite");
const avis = panneau.locator("[data-planche-verticales-incline]");
check("regard peu incliné : aucun avis", (await avis.count()) === 0);
const orbiter = async (dy) => {
  b = await canevas.boundingBox();
  await page.mouse.move(b.x + 200, b.y + b.height * 0.4);
  await page.mouse.down({ button: "middle" });
  await page.mouse.move(b.x + 200, b.y + b.height * 0.4 + dy, { steps: 6 });
  await page.mouse.up({ button: "middle" });
};
await orbiter(300);
await avis.waitFor();
check("regard trop incliné : l'écran le dit, le choix reste coché", ((await avis.textContent()) ?? "").includes("trop incliné") && (await panneau.locator("[data-planche-verticales-droites]").isChecked()));
const avisVue = page.locator("[data-planche-avis-regard]");
/** L'avis de la vue se lit en entier, sans couvrir de bouton. */
const avisLisible = () => avisVue.evaluate((e) => {
  const r = e.getBoundingClientRect();
  return [[r.left + 4, r.top + 4], [r.right - 4, r.top + 4], [r.left + 4, r.bottom - 4], [r.right - 4, r.bottom - 4]].every(([x, y]) => {
    e.style.pointerEvents = "auto";
    const vu = document.elementFromPoint(x, y);
    e.style.pointerEvents = "none";
    const dessous = document.elementFromPoint(x, y);
    return vu === e && !!dessous && !dessous.closest("button, a, input, [data-planche-panneau], [role='toolbar']");
  });
});
await scenes(false);
check("panneau fermé : l'avis reste dans la vue, sans couvrir de bouton", await avisLisible());
await page.screenshot({ path: `${OUT}/4-fr-1280-incline.png` });
await rappeler("Rue droite");
check("retour à la scène : l'avis disparaît", (await avis.count()) === 0 && (await avisVue.count()) === 0);

// --- Raccourci ------------------------------------------------------------------------------------------------------------------
await scenes(false);
const raccourci = async (attendue) => {
  await page.locator("[data-planche-vue]").focus();
  await page.keyboard.press("Control+Shift+Space");
  await page.keyboard.press("Shift+S");
  await page.locator("[data-planche-deux-temps-commande='verticales-droites']").waitFor();
  await page.keyboard.press("v");
  await page.waitForFunction((v) => (window.fadiPlanche.camera().verticales === true) === v, attendue);
};
await raccourci(false);
const sans = (await camera()).verticales;
await raccourci(true);
check("Ctrl+Maj+Espace, Maj+S, V : retire puis remet les verticales droites", sans === undefined && (await camera()).verticales === true);
await page.keyboard.press("Escape");

// --- Présentation -----------------------------------------------------------------------------------------------------------------
await page.locator("[data-planche-vue]").focus();
await page.keyboard.press("Control+Shift+Space");
await page.keyboard.press("Shift+M");
await page.locator("[data-planche-deux-temps-commande='lire-presentation']").waitFor();
await page.keyboard.press("a");
const lecteur = page.locator("[data-planche-lecteur]");
await page.locator("[data-planche-lecteur='pret']").waitFor();
/** Bord gauche du bloc, à deux hauteurs : la colonne où l'image change le plus. */
const bord = async (rang) => {
  await lecteur.locator(`[data-planche-lecteur-point='${rang}']`).click();
  await page.locator(`[data-planche-lecteur-plan='${rang}']`).waitFor();
  await cameraPosee(page);
  const r = await lecteur.boundingBox();
  const png = await page.screenshot({ path: `${OUT}/5-fr-1280-presentation-${rang}.png` });
  const points = [2, 7].map((z) => attendu(GAUCHE(z), r.width, r.height)).map((p) => ({ x: p.x + r.x, y: p.y + r.y }));
  return page.evaluate(async ({ b64, points }) => {
    const i = await createImageBitmap(await (await fetch(`data:image/png;base64,${b64}`)).blob());
    const c = new OffscreenCanvas(i.width, i.height).getContext("2d", { willReadFrequently: true });
    c.drawImage(i, 0, 0);
    return points.map(({ x, y }) => {
      const x0 = Math.round(x) - 60, d = c.getImageData(x0, Math.round(y), 121, 1).data;
      let saut = 0, ou = NaN;
      for (let k = 2; k < 119; k++) { const v = [0, 1, 2].reduce((s, n) => s + Math.abs(d[4 * (k + 2) + n] - d[4 * (k - 2) + n]), 0); if (v > saut) { saut = v; ou = x0 + k + 0.5; } }
      return ou - x;
    });
  }, { b64: png.toString("base64"), points });
};
const ordinaire = await bord(1), droite = await bord(2);
check("présentation : le premier point garde la perspective ordinaire", Math.abs(ordinaire[1] - ordinaire[0]) > 3, ordinaire.map((x) => x.toFixed(1)).join(" ; "));
check("présentation : le second montre la même vue que la Planche", droite.every((x) => Math.abs(x) <= 2.5), droite.map((x) => x.toFixed(1)).join(" ; "));
await lecteur.locator("[data-planche-lecteur-quitter]").click();
await lecteur.waitFor({ state: "detached" });

// --- Anglais et téléphone -----------------------------------------------------------------------------------------------------------
for (const [langue, largeur, hauteur] of [["fr", 390, 844], ["en", 1280, 800], ["en", 390, 844]]) {
  if (langue === "en") await page.evaluate(() => localStorage.setItem("fadi.langue", "en"));
  await page.setViewportSize({ width: largeur, height: hauteur });
  await page.reload();
  await page.waitForFunction(() => window.fadiPlanche?.modele().annotations?.planDeVol?.plans.length === 2);
  await rappeler("Rue droite");
  const choix = panneau.locator("label", { has: page.locator("[data-planche-verticales-droites]") });
  await choix.scrollIntoViewIfNeeded();
  const texte = ((await choix.textContent()) ?? "").trim(), deborde = await choix.evaluate((e) => e.scrollWidth > e.clientWidth + 1);
  check(`${langue}, ${largeur} px : le choix est lisible en entier`, texte === (langue === "fr" ? "Perspective, verticales droites" : "Perspective, straight verticals") && !deborde, texte);
  await page.screenshot({ path: `${OUT}/6-${langue}-${largeur}-panneau.png` });
  await scenes(false);
  await page.screenshot({ path: `${OUT}/6-${langue}-${largeur}-vue.png` });
  await orbiter(300);
  await avisVue.waitFor();
  check(`${langue}, ${largeur} px : l'avis se lit dans la vue, sans couvrir de bouton`, await avisLisible(), (await avisVue.textContent()) ?? "");
  await page.screenshot({ path: `${OUT}/6-${langue}-${largeur}-incline.png` });
}
check("le serveur relit la Planche enregistrée avec le réglage", rangees > 0 && !refuse, refuse || `${rangees} enregistrement(s)`);
check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
await browser.close();
if (echecs > 0) {
  console.error(`${echecs} contrôle(s) en échec`);
  process.exit(1);
}
