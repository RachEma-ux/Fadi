/**
 * Recette « Étages répétés » de la Planche (cas 4 du catalogue, lot C1, étape 1c : D4-F5-117 ; maquette
 * `c1-etape-1c-etages-repetes.png`) :
 * - Ctrl+Maj+Espace, Maj+B, R ouvre « Répéter l'étage » sur l'étage choisi ; 3 fois → R+2, R+3, R+4 au pas de l'étage,
 *   liés à R+1 et remplis de copies de ses objets (Entrée, un pas) ; colonne Lien : « source de 3 », « R+1 » ;
 * - déplacer l'objet de R+1 déplace ses copies dans le même pas d'annulation ;
 * - déplacer une copie sur R+3 en fait une exception (« 1 exception »), qui ne suit plus la source ; Annuler l'efface ;
 *   « Rétablir » (Maj+B, X) remet la copie à l'image de la source ;
 * - « Détacher » (Maj+B, D) rompt le lien de R+2 sans rien déplacer ; aucune erreur JavaScript.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-etages-repetes node apps/web/e2e/planche-etages-repetes.mjs
 */
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-etages-repetes";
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
await inscrireDansLaPage(page, `etages-repetes-${Date.now()}@example.com`, "planche-etages-repetes-ci-123", BASE);
await page.waitForURL(/\/(accueil|projets)$/);
await page.goto(`${BASE}/sandbox`);
await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
await page.waitForFunction(() => !!window.fadiPlanche);
await page.waitForTimeout(800);

const modele = () => page.evaluate(() => window.fadiPlanche.modele());
const pas = () => page.evaluate(() => window.fadiPlanche.pas());
const panneau = page.locator("[data-planche-niveaux]");
const lignes = panneau.locator("[data-planche-niveau]");
const hote = page.locator("[data-planche-vue]");
const canvas = page.locator("[data-planche-vue] canvas");
const ecran = async (p) => {
  const b = await canvas.first().boundingBox();
  const e = await page.evaluate((q) => window.fadiPlanche.versEcran(q), p);
  return { x: b.x + e.x, y: b.y + e.y };
};
const deuxTemps = async (lettre) => {
  await hote.focus();
  await page.keyboard.press("Control+Shift+Space");
  await page.locator("[data-planche-deux-temps]").waitFor();
  await page.keyboard.press("Shift+B");
  await page.waitForTimeout(60);
  await page.keyboard.press(lettre);
};
const copies = (m, etage) => Object.values(m.racine.occurrences).filter((o) => o.niveau === etage && o.copieDe);
/** Déplace un objet de la racine de 1 m vers +x (Déplacer, saisie de la distance). */
const deplacerObjet = async (occ) => {
  await page.evaluate((id) => window.fadiPlanche.choisir([id]), occ);
  // Tout le bâtiment dans la vue (les étages hauts sortent du cadre initial).
  await hote.focus();
  await page.keyboard.press("Shift+Z");
  await page.waitForTimeout(400);
  const m = await modele();
  const t = m.racine.occurrences[occ].transformation;
  // Un sommet de l'objet, en coordonnées du modèle (contenu de sa définition transformé).
  const s0 = Object.values(m.definitions[m.racine.occurrences[occ].definition].contenu.sommets)[0].position;
  const q = { x: t[0] * s0.x + t[1] * s0.y + t[2] * s0.z + t[3], y: t[4] * s0.x + t[5] * s0.y + t[6] * s0.z + t[7], z: t[8] * s0.x + t[9] * s0.y + t[10] * s0.z + t[11] };
  const p = await ecran(q);
  await hote.focus();
  await page.keyboard.press("Escape");
  await page.evaluate((id) => window.fadiPlanche.choisir([id]), occ);
  await page.keyboard.press("m");
  await page.mouse.move(p.x, p.y, { steps: 4 });
  await page.mouse.click(p.x, p.y);
  await page.keyboard.press("ArrowRight");
  await page.keyboard.type("1");
  await page.keyboard.press("Enter");
  await page.waitForFunction(({ id, x }) => Math.abs(window.fadiPlanche.modele().racine.occurrences[id].transformation[3] - x - 1) < 1e-6, { id: occ, x: t[3] });
  await page.keyboard.press("Space");
};

// --- RDC et R+1, un objet sur R+1 -----------------------------------------------------------------------------------
await page.locator("[data-planche-panneau-icone='niveaux']").click();
await panneau.waitFor();
await panneau.locator("[data-planche-niveau-champ='nom']").fill("RDC");
await panneau.locator("[data-planche-niveau-champ='altitude']").fill("0");
await panneau.locator("[data-planche-niveau-champ='hauteur']").fill("2,85");
await panneau.locator("[data-planche-commande='ajouter-niveau']").click();
await lignes.first().waitFor();
await panneau.locator("[data-planche-commande='ajouter-niveau']").click();
await page.waitForFunction(() => document.querySelectorAll("[data-planche-niveau]").length === 2);
let m = await modele();
const r1 = Object.values(m.annotations.niveaux).find((n) => n.nom === "R+1");
await panneau.locator(`[data-planche-niveau='${r1.id}']`).click();
await panneau.locator("[data-planche-commande='travailler-niveau']").click();
const b = await canvas.boundingBox();
await hote.focus();
await page.keyboard.press("r");
await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 4 });
await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
await page.mouse.move(b.x + b.width / 2 + 60, b.y + b.height / 2 + 30, { steps: 4 });
await page.keyboard.type("3;2");
await page.keyboard.press("Enter");
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().racine.faces).length > 0);
await page.keyboard.press("Space");
await page.evaluate(() => {
  const r = window.fadiPlanche.modele().racine;
  window.fadiPlanche.choisir([...Object.keys(r.faces), ...Object.keys(r.aretes)]);
});
await hote.focus();
await page.keyboard.press("Control+g");
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().racine.occurrences).length === 1);
await panneau.locator("[data-planche-commande='travailler-niveau']").click();
m = await modele();
const source = Object.values(m.racine.occurrences)[0];
check("un objet rattaché à R+1", source.niveau === r1.id);

// --- Répéter l'étage : Ctrl+Maj+Espace, Maj+B, R ----------------------------------------------------------------------
const bouton = panneau.locator("[data-planche-commande='repeter-etage']");
check("« Répéter l'étage » dans la barre : icône et raccourci Maj+B, R", (await bouton.locator("svg").count()) === 1 && ((await bouton.getAttribute("title")) ?? "").includes("Maj+B, R"));
await deuxTemps("r");
const form = panneau.locator(`[data-planche-repetition='${r1.id}']`);
await form.waitFor();
check("formulaire ouvert sur R+1 : 1 fois, 2,85, R+2", (await form.locator("[data-planche-repetition-champ='fois']").inputValue()) === "1" && (await form.locator("[data-planche-repetition-champ='hauteur']").inputValue()) === "2,85" && (await form.locator("[data-planche-repetition-champ='noms']").inputValue()) === "R+2");
await form.locator("[data-planche-repetition-champ='fois']").fill("3");
check("3 fois : noms proposés R+2, R+3, R+4", (await form.locator("[data-planche-repetition-champ='noms']").inputValue()) === "R+2, R+3, R+4");
const pas0 = await pas();
await form.locator("[data-planche-repetition-champ='fois']").press("Enter");
await page.waitForFunction(() => document.querySelectorAll("[data-planche-niveau]").length === 5);
m = await modele();
const lies = Object.values(m.annotations.niveaux).filter((n) => n.lien?.source === r1.id).sort((a, x) => a.altitude - x.altitude);
check("R+2, R+3, R+4 créés en un pas, au pas de 2,85 m, liés à R+1", (await pas()) === pas0 + 1 && lies.map((n) => `${n.nom}@${n.altitude}`).join(" ") === "R+2@5.7 R+3@8.55 R+4@11.4", lies.map((n) => `${n.nom}@${n.altitude}`).join(" "));
check("chaque étage lié porte une copie décalée de l'objet", lies.every((n) => {
  const c = copies(m, n.id);
  return c.length === 1 && c[0].copieDe === source.id && Math.abs(c[0].transformation[11] - source.transformation[11] - (n.altitude - 2.85)) < 1e-6;
}));
check("colonne Lien : R+1 « source de 3 », R+2 lié à R+1", ((await panneau.locator(`[data-planche-niveau='${r1.id}'] [data-planche-niveau-lien]`).textContent()) ?? "").includes("source de 3") && ((await panneau.locator(`[data-planche-niveau='${lies[0].id}'] [data-planche-niveau-lien]`).textContent()) ?? "").includes("R+1"));

// --- La source bouge : les copies suivent dans le même pas ------------------------------------------------------------
const pas1 = await pas();
await deplacerObjet(source.id);
m = await modele();
check("déplacer l'objet de R+1 déplace ses copies, en un seul pas", (await pas()) === pas1 + 1 && lies.every((n) => Math.abs(copies(m, n.id)[0].transformation[3] - m.racine.occurrences[source.id].transformation[3]) < 1e-6));

// --- Une copie modifiée devient une exception -------------------------------------------------------------------------
const r3 = lies[1];
const copieR3 = copies(m, r3.id)[0].id;
await deplacerObjet(copieR3);
const ligneR3 = panneau.locator(`[data-planche-niveau='${r3.id}']`);
if ((await panneau.count()) === 0) await page.locator("[data-planche-panneau-icone='niveaux']").click();
await panneau.waitFor();
await page.waitForFunction((id) => document.querySelector(`[data-planche-niveau='${id}'] [data-planche-niveau-exceptions]`) !== null, r3.id);
check("copie déplacée sur R+3 : « 1 exception »", ((await ligneR3.textContent()) ?? "").includes("1 exception"));
await page.screenshot({ path: `${OUT}/1-etages-lies.png` });
const xException = (await modele()).racine.occurrences[copieR3].transformation[3];
await deplacerObjet(source.id);
m = await modele();
check("la source bouge encore : l'exception reste, R+2 suit", Math.abs(m.racine.occurrences[copieR3].transformation[3] - xException) < 1e-6 && Math.abs(copies(m, lies[0].id)[0].transformation[3] - m.racine.occurrences[source.id].transformation[3]) < 1e-6);

// --- Rétablir (Maj+B, X) -----------------------------------------------------------------------------------------------
if ((await panneau.count()) === 0) await page.locator("[data-planche-panneau-icone='niveaux']").click();
await panneau.waitFor();
await ligneR3.click();
const pas2 = await pas();
await deuxTemps("x");
await page.waitForFunction((n) => window.fadiPlanche.pas() === n + 1, pas2);
m = await modele();
const c3 = copies(m, r3.id)[0];
check("Rétablir : plus d'exception, la copie de R+3 revient à l'image de la source", !m.annotations.niveaux[r3.id].lien.exceptions && Math.abs(c3.transformation[3] - m.racine.occurrences[source.id].transformation[3]) < 1e-6);

// --- Détacher R+2 (Maj+B, D) -------------------------------------------------------------------------------------------
await panneau.locator(`[data-planche-niveau='${lies[0].id}']`).click();
const avantDetache = JSON.stringify(copies(m, lies[0].id)[0].transformation);
await deuxTemps("d");
await page.waitForFunction((id) => !window.fadiPlanche.modele().annotations.niveaux[id].lien, lies[0].id);
m = await modele();
const objetR2 = Object.values(m.racine.occurrences).find((o) => o.niveau === lies[0].id);
check("Détacher R+2 : lien rompu, objet resté en place, sans marque de copie", !!objetR2 && !objetR2.copieDe && JSON.stringify(objetR2.transformation) === avantDetache);
check("R+1 : « source de 2 »", ((await panneau.locator(`[data-planche-niveau='${r1.id}'] [data-planche-niveau-lien]`).textContent()) ?? "").includes("source de 2"));

check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
await browser.close();
if (echecs > 0) {
  console.error(`Recette des étages répétés : ${echecs} contrôle(s) en échec.`);
  process.exit(1);
}
console.log("Recette des étages répétés : tous les contrôles passent.");
