/**
 * Recette « Toiture » de la Planche (cas 4 du catalogue des extensions, lot C1, étape 4b : D4-F5-053 ; maquette
 * `analyses/catalogue-extensions/cas-4/maquettes/c1-etape-4b-toiture.png`) :
 * - Ctrl+Maj+Espace, Maj+B, O choisit l'outil Toiture ; la famille Bâtiment et la recherche de l'encadré le listent ;
 * - barre d'options : nom et raccourci, type (Plate, Monopente, Deux pans, Quatre pans), pente, épaisseur, base « du niveau brut » et débord ;
 *   valeur invalide signalée ;
 * - deux pans : contour tracé fermé par Entrée, puis Entrée pour le côté le plus long : posée en un pas, faîtage calculé ;
 * - Info entité : type, pente, épaisseur, faîtage et surface rampante calculés ; pente modifiée en un pas ; type plate ;
 * - aperçu avant pose plate ; croupe et profil natif d’un mur ; lucarnes réelles et annulation. Captures dans OUT.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-toiture node apps/web/e2e/planche-toiture.mjs
 */
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { pointVisiblePlanche } from "./lib-cible-planche.mjs";
import { deplierInfo } from "./lib-info-entite.mjs";
import { sectionsOuvertes } from "./lib-sections.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-toiture";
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
await inscrireDansLaPage(page, `toiture-${Date.now()}@example.com`, "planche-toiture-ci-123", BASE);
await page.waitForURL(/\/(accueil|projets)$/);
await page.goto(`${BASE}/sandbox`, { waitUntil: "domcontentloaded" });
await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
await page.waitForFunction(() => !!window.fadiPlanche);


const modele = () => page.evaluate(() => window.fadiPlanche.modele());
const pas = () => page.evaluate(() => window.fadiPlanche.pas());
const toitures = async () => Object.values((await modele()).annotations?.toitures ?? {});
const vue = page.locator("[data-planche-vue]");
const cliquerPoint = async (p) => {
  const point = { ...p, z: p.z ?? 0 };
  // Si le point n'est pas encore dans le frustum, dézoomer comme un utilisateur avant le panoramique de ciblage.
  const cadrable = () => page.evaluate((q) => {
    const xy = window.fadiPlanche.versEcran(q);
    const c = document.querySelector("[data-planche-vue] canvas").getBoundingClientRect();
    return !!xy && xy.x >= -24 && xy.x <= c.width + 24 && xy.y >= -24 && xy.y <= c.height + 24;
  }, point);
  for (let essai = 0; essai < 8 && !(await cadrable()); essai++) {
    const centre = await page.evaluate(() => {
      const c = document.querySelector("[data-planche-vue] canvas");
      const r = c.getBoundingClientRect();
      for (const fx of [0.5, 0.4, 0.6, 0.3, 0.7]) {
        const x = r.left + r.width * fx, y = r.top + r.height * 0.55;
        if (document.elementFromPoint(x, y) === c) return { x, y };
      }
      return null;
    });
    if (!centre) throw new Error("Zone de dessin inaccessible au zoom.");
    await page.mouse.move(centre.x, centre.y);
    await page.mouse.wheel(0, 220);
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  }
  const e = await pointVisiblePlanche(page, point);
  await page.mouse.move(e.x - 6, e.y - 4, { steps: 3 });
  await page.mouse.move(e.x, e.y, { steps: 3 });
  await page.mouse.click(e.x, e.y);
};
/** Clique les sommets d'une boucle du plan z = 0 puis la ferme. */
const boucle = async (points) => {
  for (const p of points) await cliquerPoint(p);
  await vue.focus();
  await page.keyboard.press("Enter");
};

// --- Recherche de l’encadré depuis une Planche ouverte, avant les gestes de pose ----
await vue.focus();
await page.keyboard.press("Control+Shift+Space");
const rechercheToiture = "[data-planche-deux-temps-recherche]";
await page.locator(rechercheToiture).waitFor();
await page.keyboard.press("Tab");
await page.waitForFunction((s) => document.activeElement === document.querySelector(s), rechercheToiture);
await page.keyboard.insertText("toiture");
await page.locator("[data-planche-deux-temps-resultat='outil:toiture']").waitFor();
check("recherche « toiture » : l'outil Toiture est trouvé", true);
await page.keyboard.press("Escape");
await page.locator("[data-planche-deux-temps]").waitFor({ state: "hidden" });

// --- Outil Toiture par le menu par familles ------------------------------------------------------------------------------
await vue.focus();
await page.keyboard.press("Control+Shift+Space");
await page.keyboard.press("Shift+B");
await page.locator("[data-planche-deux-temps-commande='outil:toiture']").waitFor();
check("famille Bâtiment : l'outil Toiture est listé avec sa touche O", ((await page.locator("[data-planche-deux-temps-commande='outil:toiture']").textContent()) ?? "").includes("Toiture"));
await page.keyboard.press("o");
const barre = page.locator("[data-planche-toiture-barre]");
await barre.waitFor();
check("Ctrl+Maj+Espace, Maj+B, O choisit l'outil Toiture", (await page.evaluate(() => window.fadiPlanche.outil())) === "toiture");
const texteBarre = (await barre.textContent()) ?? "";
check(
  "barre d'options : nom et raccourci, Deux pans, 35°, 0,30, base 0,00 du niveau brut",
  (await barre.locator('.planche-options-tete[title="Toiture (Ctrl+Maj+Espace, Maj+B, O)"]').count()) === 1 &&
    (await barre.locator("[data-planche-option-valeur='type:deux-pans']").getAttribute("aria-pressed")) === "true" &&
    (await barre.locator("[data-planche-option-valeur^='type:']").count()) === 4 &&
    (await barre.locator("[data-planche-toiture-champ='debord']").inputValue()) === "0,00" &&
    (await barre.locator("[data-planche-toiture-champ='pente']").inputValue()) === "35" &&
    (await barre.locator("[data-planche-toiture-champ='epaisseur']").inputValue()) === "0,30" &&
    (await barre.locator("[data-planche-toiture-champ='base']").inputValue()) === "0,00" &&
    texteBarre.includes("du niveau brut"),
  texteBarre,
);
await barre.locator("[data-planche-toiture-champ='pente']").fill("0");
check("pente nulle : signalée", (await barre.locator("[data-planche-toiture-champ='pente'][aria-invalid='true']").count()) === 1);
await barre.locator("[data-planche-toiture-champ='pente']").fill("35");

// --- Deux pans sur un contour 10 × 8 : Entrée ferme, Entrée prend le côté le plus long --------------------------------------
const pas0 = await pas();
await boucle([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 8 }, { x: 0, y: 8 }]);
await page.waitForFunction(() => !!window.fadiPlanche.etatOutil()?.contour);
check("contour fermé : la consigne demande le côté d’égout", ((await page.locator("body").textContent()) ?? "").includes("côté d’égout"));
await barre.locator("[data-planche-toiture-apercu='pret']").waitFor();
check("aperçu deux pans sans écriture", (await pas()) === pas0 && (await toitures()).length === 0);
await vue.focus();
await page.keyboard.press("Enter");
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.toitures ?? {}).length === 1);
let [toit] = await toitures();
const z0 = toit.contour[0].z;
check("Entrée : toiture à deux pans posée en un pas, égout sur le côté le plus long, sélectionnée", (await pas()) === pas0 + 1 && toit.type === "deux-pans" && toit.pente === 35 && [0, 2].includes(toit.egout) && JSON.stringify(await page.evaluate(() => window.fadiPlanche.selection())).includes(toit.occurrence), JSON.stringify({ t: toit.type, e: toit.egout }));
await page.screenshot({ path: `${OUT}/1-toiture-deux-pans.png` });

// --- Info entité ----------------------------------------------------------------------------------------------------------
await page.locator("[data-planche-panneau-icone='info-entite']").click();
const info = page.locator("[data-planche-panneau='info-entite']");
await deplierInfo(page, "toiture");
await info.locator("[data-planche-info-toiture-type]").waitFor();
const faitage = Number(await info.locator("[data-planche-info-toiture-faitage]").getAttribute("data-planche-info-toiture-faitage"));
const attendu = z0 + 0.3 + 4 * Math.tan((35 * Math.PI) / 180);
check(
  "Info entité : Deux pans, 35°, 0,30, faîtage calculé, surface rampante",
  (await info.locator("[data-planche-info-toiture-type]").inputValue()) === "deux-pans" &&
    (await info.locator("[data-planche-info-toiture-pente]").inputValue()) === "35" &&
    (await info.locator("[data-planche-info-toiture-epaisseur]").inputValue()) === "0,30" &&
    Math.abs(faitage - attendu) < 0.05 &&
    ((await info.locator("[data-planche-info-toiture-faitage]").textContent()) ?? "").includes("(calculé)") &&
    ((await info.locator("[data-planche-info-toiture-surface]").textContent()) ?? "").includes("m²"),
  String(faitage),
);
await info.screenshot({ path: `${OUT}/2-info-entite-toiture.png` });
const pas1 = await pas();
const pente = info.locator("[data-planche-info-toiture-pente]");
await pente.fill("30");
await pente.press("Enter");
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations.toitures)[0].pente === 30);
check("pente modifiée : 30°, en un pas, même toiture", (await pas()) === pas1 + 1 && (await toitures())[0].id === toit.id);
await info.locator("[data-planche-info-toiture-type]").selectOption("plate");
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations.toitures)[0].type === "plate");
check("type plate : la ligne Pente disparaît", (await info.locator("[data-planche-info-toiture-pente]").count()) === 0);
await vue.focus();
await page.keyboard.press("Control+z");
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations.toitures)[0].type === "deux-pans");
check("Annuler : deux pans revient", true);

// --- Toiture plate : validation après aperçu ------------------------------------------------------------------------
await barre.locator("[data-planche-option-valeur='type:plate']").click();
check("type Plate : la pente est désactivée", await barre.locator("[data-planche-toiture-champ='pente']").isDisabled());
const pas2 = await pas();
await boucle([{ x: 14, y: 0 }, { x: 18, y: 0 }, { x: 18, y: 3 }, { x: 14, y: 3 }]);
await barre.locator("[data-planche-toiture-apercu='pret']").waitFor();
check("toiture plate : aperçu sans écriture", (await pas()) === pas2);
await barre.locator("[data-planche-toiture-valider]").click();
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.toitures ?? {}).length === 2);
check("toiture plate posée en un pas", (await pas()) === pas2 + 1 && (await toitures()).some((x) => x.type === "plate" && x.pente === null));
// Une plate passée en Monopente dans Info entité reprend la pente saisie dans la barre (35°), même barre sur « Plate ».
await page.waitForFunction(() => document.querySelector("[data-planche-info-toiture-type]")?.value === "plate");
await info.locator("[data-planche-info-toiture-type]").selectOption("monopente");
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations.toitures).some((x) => x.type === "monopente"));
check("plate passée en Monopente dans Info entité : pente 35° de la barre", (await toitures()).some((x) => x.type === "monopente" && x.pente === 35));

// --- Sélection du toit natif, lucarne contextualisée, refus hors pan et géométrie percée ---------------------------------
await page.evaluate((id) => {
  const f = window.fadiPlanche;
  f.choisir([f.modele().annotations.toitures[id].occurrence]);
}, toit.id);
await barre.locator("[data-planche-toiture-mode-valeur='lucarne']").click();
const pasLucarnes = await pas();
const poser = barre.locator("[data-planche-toiture-valider]");
const coord = (c) => barre.locator(`[data-planche-lucarne-champ='${c}']`);
await coord("x").fill("5");
await coord("y").fill("-10");
check("deux pans recouvrables : choix automatique ou l’un des deux pans", (await barre.locator("[data-planche-lucarne-pan] option").count()) === 3);
await barre.locator("[data-planche-toiture-apercu='refus']").waitFor();
check("hors pan : percement refusé, pose indisponible et modèle intact", await poser.isDisabled() && (await pas()) === pasLucarnes);
await coord("y").fill("2");
for (const type of ["jacobine", "rampante", "chien-assis"]) {
  await barre.locator("[data-planche-lucarne-type]").selectOption(type);
  await barre.locator("[data-planche-toiture-apercu='pret']").waitFor();
  const avant = await modele();
  const pasAvant = await pas();
  await poser.click();
  await page.waitForFunction((id) => {
    const m = window.fadiPlanche.modele();
    const occ = m.racine.occurrences[m.annotations.toitures[id].occurrence];
    const c = m.definitions[occ.definition].contenu;
    return Object.values(c.faces).filter((f) => f.trous.length).length >= 2;
  }, toit.id);
  const m = await modele();
  const holeCount = Object.values(m.definitions[m.racine.occurrences[m.annotations.toitures[toit.id].occurrence].definition].contenu.faces).filter((f) => f.trous.length).length;
  check(`${type} : vrai percement du pan, un seul pas`, holeCount >= 2 && (await pas()) === pasAvant + 1);
  await page.screenshot({ path: `${OUT}/4-lucarne-${type}.png` });
  await vue.focus();
  await page.keyboard.press("Control+z");
  await page.waitForFunction((n) => window.fadiPlanche.pas() === n, pasAvant);
  check(`${type} : annuler restaure exactement la toiture`, JSON.stringify((await modele()).annotations.toitures[toit.id]) === JSON.stringify(avant.annotations.toitures[toit.id]));
  // L’annulation rétablit la géométrie. On ne réutilise jamais une cible devenue périmée.
  await page.evaluate((id) => {
    const f = window.fadiPlanche;
    f.choisir([f.modele().annotations.toitures[id].occurrence]);
  }, toit.id);
  if ((await barre.getAttribute("data-planche-toiture-mode")) !== "lucarne") {
    await barre.locator("[data-planche-toiture-mode-valeur='lucarne']").click();
    await coord("x").fill("5");
    await coord("y").fill("2");
  }
}

// --- Quatre pans et profil du mur fermé désigné, une transaction --------------------------------------
// Un mur réellement fermé, sous forme de Planche native issue de poserMurs (pas une géométrie recréée dans la recette).
// Le fichier est ouvert par l’interface et les gestes réellement sous test commencent avec la toiture.
const temoinMur = JSON.parse(readFileSync(new URL("./donnees/planche-toiture-mur.json", import.meta.url), "utf8"));
const dateTemoin = "2026-12-07T00:00:00Z";
const texteNatif = JSON.stringify({ format: "sandbox-planche-brouillon/1", enregistreA: dateTemoin, modele: temoinMur });
const fichierNatif = JSON.stringify({
  format: "fadi-planche/1", nom: "Mur fermé pour la toiture", exporteLe: dateTemoin,
  empreinte: createHash("sha256").update(texteNatif, "utf8").digest("hex"), modele: texteNatif,
});
await vue.focus();
await page.keyboard.press("Alt+F1");
const importer = page.locator("[data-planche-natif-importer]");
await importer.waitFor();
const [choix] = await Promise.all([page.waitForEvent("filechooser"), importer.click()]);
await choix.setFiles({ name: "mur-ferme-toiture.planche", mimeType: "application/json", buffer: Buffer.from(fichierNatif, "utf8") });
await page.locator("[data-planche-natif-reimport='conforme']").waitFor();
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations?.murs ?? {}).some((w) => w.ferme));
const fermerNatif = page.locator("[data-planche-natif-image] .canevas-fermer, [data-planche-panneau='natif-image'] .canevas-fermer").first();
if (await fermerNatif.isVisible()) await fermerNatif.click();
const mur = Object.values((await modele()).annotations.murs).find((w) => w.ferme);
check("mur fermé natif ouvert dans l’application, pas encore de toiture", mur != null && (await toitures()).length === 0);
// En vue oblique la face du mur peut masquer le point au sol. Désigner son intérieur en vue de dessus native.
await page.locator("[data-planche-panneau-icone='scenes']").click();
const scenes = page.locator("[data-planche-panneau='scenes']");
await scenes.locator("[data-planche-vue-standard='dessus']").click();
await scenes.locator(".canevas-fermer").click();
await vue.focus();
await page.keyboard.press("Control+Shift+Space");
await page.keyboard.press("Shift+B");
await page.locator("[data-planche-deux-temps-commande='outil:toiture']").waitFor();
await page.keyboard.press("o");
await barre.waitFor();
await barre.locator("[data-planche-option-valeur='type:quatre-pans']").click();
await barre.locator("[data-planche-toiture-champ='pente']").fill("35");
await barre.locator("[data-planche-toiture-champ='base']").fill("2,80");
await barre.locator("[data-planche-toiture-champ='debord']").fill("0,40");
await barre.locator("[data-planche-option-valeur='contour:murs']").click();
await barre.locator("[data-planche-toiture-ajuster-murs]").check();
const avantCroupe = await modele();
const pasCroupe = await pas();
await cliquerPoint({ x: 5, y: 4 });
await barre.locator("[data-planche-toiture-apercu='pret']").waitFor();
const cote = (c) => barre.locator(`[data-planche-toiture-apercu-cote='${c}']`).getAttribute("data-altitude");
const egoutCroupe = Number(await cote("egout"));
const faitageCroupe = Number(await cote("faitage"));
check("aperçu quatre pans : égout et faîtage calculés et aucune écriture", Number.isFinite(egoutCroupe) && faitageCroupe > egoutCroupe && (await pas()) === pasCroupe && JSON.stringify(await modele()) === JSON.stringify(avantCroupe));
await page.screenshot({ path: `${OUT}/3-apercu-croupe.png` });
await barre.locator("[data-planche-toiture-valider]").click();
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations?.toitures ?? {}).some((t) => t.type === "quatre-pans"));
const h = (await toitures()).find((t) => t.type === "quatre-pans");
const premierProfil = (await modele()).annotations.murs[mur.id].profilToiture;
check("quatre pans et mur attaché au vrai toit, même identifiant de mur et un seul pas", h.debord === 0.4 && premierProfil?.toiture === h.id && (await pas()) === pasCroupe + 1);

await barre.locator("[data-planche-toiture-mode-valeur='modifier']").click();
await barre.locator("[data-planche-toiture-champ='pente']").fill("45");
await barre.locator("[data-planche-toiture-apercu='pret']").waitFor();
check("modifier pente : la cote en aperçu change avant le modèle", Number(await cote("faitage")) > faitageCroupe && (await modele()).annotations.toitures[h.id].pente === 35);
await barre.locator("[data-planche-toiture-valider]").click();
await page.waitForFunction((id) => window.fadiPlanche.modele().annotations.toitures[id].pente === 45, h.id);
check("modifier pente recalcule le profil du mur dans le même pas", (await pas()) === pasCroupe + 2 && JSON.stringify((await modele()).annotations.murs[mur.id].profilToiture) !== JSON.stringify(premierProfil));
await vue.focus();
await page.keyboard.press("Control+z");
await page.waitForFunction((id) => window.fadiPlanche.modele().annotations.toitures[id].pente === 35, h.id);
check("Annuler restaure toit et profil antérieurs ensemble", JSON.stringify((await modele()).annotations.murs[mur.id].profilToiture) === JSON.stringify(premierProfil));

check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
await browser.close();
if (echecs) {
  console.log(`${echecs} contrôle(s) en échec`);
  process.exit(1);
}
console.log("Recette toiture : tout est vert");
