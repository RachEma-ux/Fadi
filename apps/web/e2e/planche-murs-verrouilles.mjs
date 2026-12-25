/**
 * Recette X-211 : un mur verrouillé ne change jamais, et l'écran dit lequel est resté tel quel, et pourquoi.
 * - mur sous toiture dont la balise est verrouillée : la pente changée dans Info entité est refusée, rien ne bouge, le message
 *   nomme le mur et sa balise ;
 * - le mur raccordé à lui change d'épaisseur (Info entité) : l'opération passe en un pas, le mur verrouillé garde sa forme, un
 *   avis le nomme et se ferme ; Annuler le retire ;
 * - mur verrouillé lui-même : Info entité le dit, au lieu de « modifié à la main » ;
 * - balise déverrouillée : la même pente passe et le mur suit ;
 * - aucun débordement de l'avis ; aucune erreur JavaScript.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-murs-verrouilles LARGEUR=1280 LANGUE=fr-CH node apps/web/e2e/planche-murs-verrouilles.mjs
 */
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { tsImport } from "tsx/esm/api";
import { semer } from "./lib-etagere-dynamique.mjs";
import { deplierInfo } from "./lib-info-entite.mjs";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { sectionsOuvertes } from "./lib-sections.mjs";

const P = await tsImport("../../../packages/sandbox-planche-model/src/index.ts", import.meta.url);
const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-murs-verrouilles";
const LARGEUR = Number(process.env.LARGEUR ?? 1280);
const LANGUE = process.env.LANGUE ?? "fr-CH";
const EN = LANGUE.startsWith("en");
const TELEPHONE = LARGEUR < 800;
const SUITE = `${LARGEUR}-${EN ? "en" : "fr"}`;
mkdirSync(OUT, { recursive: true });
let echecs = 0;
const check = (nom, ok, detail = "") => {
  console.log(`${ok ? "✓" : "✗"} ${nom}${detail ? ` — ${detail}` : ""}`);
  if (!ok) echecs++;
};

// --- Dessin : un mur sous toiture, balise « Existant » verrouillée ; un second mur libre, raccordé en L ------------------------------
const reussi = (r) => { if (!r.ok) throw new Error(JSON.stringify(r)); return r; };
const reglages = { epaisseur: 0.2, hauteur: 2.5, reference: "axe" };
const v = (x, y) => ({ x, y, z: 0 });
const murs = reussi(P.poserMurs(P.modeleVide(), [[v(0, 0), v(4, 0)], [v(4, 0), v(4, 3)]], reglages));
const [NORD, EST] = murs.ids;
const toit = reussi(P.poserToiture(murs.modele, [v(-1, -1), v(5, -1), v(5, 1), v(-1, 1)], { type: "deux-pans", pente: 30, epaisseur: 0.2, decalage: 2.5, murs: [NORD] }, null));
let dessin = toit.modele;
const occ = (id) => dessin.annotations.murs[id].occurrence;
dessin = P.renommerOccurrence(dessin, occ(NORD), "Mur nord").modele;
dessin = P.renommerOccurrence(dessin, occ(EST), "Mur est").modele;
let BALISE = "";
dessin = P.modifierAnnotations(dessin, (a, id) => {
  BALISE = id("b");
  a.balises[BALISE] = { id: BALISE, nom: "Existant", couleur: "#8d8d8d", visible: true };
}).modele;
dessin = P.modifierBalise(P.baliserOccurrences(dessin, [occ(NORD)], BALISE).modele, BALISE, { verrouillee: true }).modele;
const brouillon = (modele) => JSON.stringify({ format: "sandbox-planche-brouillon/1", enregistreA: "2026-12-25T00:00:00.000Z", modele });
const TOIT = dessin.annotations.toitures[toit.id].occurrence;

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
const context = await sectionsOuvertes(browser.newContext({ viewport: { width: LARGEUR, height: TELEPHONE ? 844 : 800 }, deviceScaleFactor: 2, locale: LANGUE, ...(TELEPHONE ? { hasTouch: true, isMobile: true } : {}) }));
if (EN) await context.addInitScript(() => localStorage.setItem("fadi.langue", "en"));
const page = await context.newPage();
page.setDefaultTimeout(30_000);
const erreurs = [];
page.on("pageerror", (e) => erreurs.push(e.message));
await inscrireDansLaPage(page, `x211-${Date.now()}@example.com`, "planche-x211-ci-123", BASE);
await page.waitForURL(/\/(accueil|projets)$/);
await page.goto(`${BASE}/sandbox`);
await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60_000 });
await page.waitForFunction(() => !!window.fadiPlanche);
await semer(page, { texte: brouillon(dessin), id: occ(NORD) });

const pas = () => page.evaluate(() => window.fadiPlanche.pas());
/** Fiche, groupe et forme du mur : tout ce qui ne doit pas changer. */
const forme = (id) => page.evaluate((w) => {
  const m = window.fadiPlanche.modele(), f = m.annotations.murs[w], o = m.racine.occurrences[f.occurrence];
  return JSON.stringify([f, o, m.definitions[o.definition]]);
}, id);
const choisir = (ids) => page.evaluate((x) => window.fadiPlanche.choisir(x), ids);
const texte = async (l) => (await l.innerText()).replace(/\s+/g, " ").trim();
const PHRASE = EN
  ? "Wall “Mur nord” stays as it is: its tag “Existant” is locked. Unlock it (Tags panel) to change the wall."
  : "Le mur « Mur nord » reste tel quel : sa balise « Existant » est verrouillée. Déverrouillez-la (panneau Balises) pour le modifier.";

// --- Toiture changée : refusée en entier, le mur nommé ----------------------------------------------------------------------
const info = page.locator("[data-planche-panneau='info-entite']");
const ouvrirInfo = async (section) => {
  if ((await info.count()) === 0) {
    const icone = page.locator("[data-planche-panneau-icone='info-entite']");
    await icone.scrollIntoViewIfNeeded();
    await icone.click();
  }
  await info.waitFor();
  await deplierInfo(page, section);
};
const changerPente = async (valeur) => {
  await choisir([TOIT]);
  await ouvrirInfo("toiture");
  const champ = page.locator("[data-planche-info-toiture-pente]");
  await champ.fill(valeur);
  await champ.press("Enter");
};
const avant = await forme(NORD);
const pas0 = await pas();
await changerPente("40");
const avis = page.locator("[data-planche-murs-verrouilles]");
await avis.waitFor();
await avis.scrollIntoViewIfNeeded();
/** Tout le texte de l'avis est devant : rien ne le recouvre, panneau ouvert compris, et il tient dans l'écran. */
const lisible = () => avis.evaluate((e) => {
  const r = e.querySelector("span").getBoundingClientRect(), b = e.getBoundingClientRect();
  const devant = [[0.02, 0.5], [0.5, 0.1], [0.5, 0.9], [0.98, 0.5]].every(([x, y]) => e.contains(document.elementFromPoint(r.left + r.width * x, r.top + r.height * y)));
  return devant && b.left >= 0 && b.right <= innerWidth + 1 && b.bottom <= innerHeight + 1 && e.scrollWidth <= e.clientWidth + 1;
});
check("le refus est lisible, panneau ouvert", await lisible());
check("le refus dit que la toiture n'a pas changé, nomme le mur et sa balise", (await texte(avis)).startsWith((EN ? "The roof has not changed: one of its walls is locked. " : "La toiture n’a pas changé : un de ses murs est verrouillé. ") + PHRASE), await texte(avis));
check("toiture et mur inchangés, aucun pas", (await pas()) === pas0 && (await forme(NORD)) === avant && (await page.evaluate((t) => window.fadiPlanche.modele().annotations.toitures[t].pente, toit.id)) === 30);
await page.screenshot({ path: `${OUT}/1-toiture-refusee-${SUITE}.png` });

// --- Mur voisin épaissi : l'opération passe, l'avis dit ce qui n'a pas suivi --------------------------------------------------
await choisir([occ(EST)]);
await deplierInfo(page, "mur");
const couches = page.locator("[data-planche-info-mur-couches-saisie]");
await couches.fill(EN ? "0.15 ; 0.25" : "0,15 ; 0,25");
await couches.press("Enter");
await page.waitForFunction((n) => window.fadiPlanche.pas() === n + 1, pas0);
await avis.waitFor();
check("mur voisin épaissi en un pas", (await pas()) === pas0 + 1 && (await page.evaluate((w) => window.fadiPlanche.modele().annotations.murs[w].epaisseur, EST)) === 0.4);
check("le mur verrouillé garde sa forme, son groupe et sa fiche", (await forme(NORD)) === avant);
check("l'avis nomme le mur et dit pourquoi", (await texte(avis.locator("span").first())) === PHRASE, await texte(avis));
await avis.scrollIntoViewIfNeeded();
check("l'avis est lisible, panneau ouvert", await lisible());
await avis.scrollIntoViewIfNeeded();
await page.screenshot({ path: `${OUT}/2-voisin-tel-quel-${SUITE}.png` });
await avis.locator("button").click();
check("l'avis se ferme", (await avis.count()) === 0);
await page.locator("[data-planche-vue]").focus();
await page.keyboard.press("Control+z");
await page.waitForFunction((n) => window.fadiPlanche.pas() === n, pas0);
check("Annuler : aucun avis, mur toujours tel quel", (await avis.count()) === 0 && (await forme(NORD)) === avant);

// --- Info entité, trois cas (balise seule, mur seul, les deux) : la fiche dit ce qui retient le mur, pas « modifié à la main » ---
const surLui = (m) => ({ ...m, racine: { ...m.racine, occurrences: { ...m.racine.occurrences, [occ(NORD)]: { ...m.racine.occurrences[occ(NORD)], verrouille: true } } } });
const sansBalise = P.modifierBalise(dessin, BALISE, { verrouillee: false }).modele;
const MUR = EN
  ? "Wall “Mur nord” stays as it is: it is locked. Unlock it (Entity info or context menu) to change it."
  : "Le mur « Mur nord » reste tel quel : il est verrouillé. Déverrouillez-le (Info entité ou menu contextuel) pour le modifier.";
const DEUX = EN
  ? "Wall “Mur nord” stays as it is: it is locked, and so is its tag “Existant”. Unlock both (Entity info and Tags panel) to change it."
  : "Le mur « Mur nord » reste tel quel : il est verrouillé, et sa balise « Existant » aussi. Déverrouillez les deux (Info entité et panneau Balises) pour le modifier.";
const etatMur = page.locator("[data-planche-info-mur]");
for (const [cas, modele, phrase] of [["balise", dessin, PHRASE], ["mur", surLui(sansBalise), MUR], ["les-deux", surLui(dessin), DEUX]]) {
  await semer(page, { texte: brouillon(modele), id: occ(NORD) });
  await choisir([occ(NORD)]);
  await ouvrirInfo("mur");
  check(`Info entité (${cas}) dit pourquoi le mur ne change pas`, (await etatMur.getAttribute("data-planche-info-mur")) === "verrouille" && (await texte(etatMur)) === phrase, await texte(etatMur));
  check(`Info entité (${cas}) : ses couches ne se saisissent pas`, await couches.isDisabled());
  await etatMur.scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${OUT}/3-info-entite-${cas}-${SUITE}.png` });
}

// Le mur et sa balise verrouillés : l'avis dit les deux.
await semer(page, { texte: brouillon(surLui(dessin)), id: occ(NORD) });
await choisir([TOIT]);
await changerPente("40");
await avis.waitFor();
check("mur et balise verrouillés : l'avis dit les deux", (await texte(avis)).endsWith(DEUX), await texte(avis));
await page.screenshot({ path: `${OUT}/4-les-deux-${SUITE}.png` });

// --- Témoin : balise déverrouillée, la même pente passe et le mur suit ----------------------------------------------------------
await semer(page, { texte: brouillon(P.modifierBalise(dessin, BALISE, { verrouillee: false }).modele), id: occ(NORD) });
const libre = await forme(NORD);
await changerPente("40");
await page.waitForFunction((t) => window.fadiPlanche.modele().annotations.toitures[t].pente === 40, toit.id);
check("sans verrou, la toiture change et le mur suit", (await forme(NORD)) !== libre && (await avis.count()) === 0);

check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
await browser.close();
console.log(echecs === 0 ? "Recette X-211 : tout est vert." : `Recette X-211 : ${echecs} échec(s).`);
process.exit(echecs === 0 ? 0 : 1);
