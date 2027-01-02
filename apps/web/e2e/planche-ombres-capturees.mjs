/**
 * Recette « Ombres capturées » de la Planche (famille F17 « Analyses », lot 4 ; maquettes
 * `analyses/familles/F17-Analyses/maquettes/f17-lot4/f17-lot4a-capturer-ombre.png`, `f17-lot4b-serie-ombres.png` et
 * `f17-lot4c-ombres-cumulees.png`, validées le 5 décembre 2026, n° 105) :
 * - capturer l'ombre (Ctrl+Maj+Espace, Maj+T, F) : refus sans Emplacement, sans face ; poteau de 0,5 × 0,5 × 1 m sur un
 *   toit : aire = a · H / tan(h) · (|sin az| + |cos az|), calculée à la main depuis le soleil affiché ; groupe
 *   « Ombre 21.06 13 h 00 » sous la balise « Ombres capturées » ; un pas d'annulation (annuler, rétablir) ; refus
 *   motivés : soleil couché, face qui tourne le dos au soleil, rien ne porte ombre ;
 * - série (Maj+T, Maj+S) : un groupe par heure, heures de nuit dites sans groupe, toute la série en un pas ;
 * - ombres cumulées (Maj+T, Maj+O) : petite grille, journée du 21 juin, calcul hors du fil principal, tableau en %,
 *   légende commune, hypothèses, « Conformité : non évaluée », modèle inchangé ; « Effacer la carte » ;
 * - aucune erreur JavaScript. Captures dans OUT.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-ombres-capturees node apps/web/e2e/planche-ombres-capturees.mjs
 */
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { sectionsOuvertes } from "./lib-sections.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-ombres-capturees";
mkdirSync(OUT, { recursive: true });
let echecs = 0;
const check = (nom, ok, detail = "") => {
  console.log(`${ok ? "✓" : "✗"} ${nom}${detail ? ` — ${detail}` : ""}`);
  if (!ok) echecs++;
};

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
const context = await sectionsOuvertes(browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, locale: "fr-CH", timezoneId: "Europe/Zurich" }));
const page = await context.newPage();
page.setDefaultTimeout(30000);
const erreurs = [];
page.on("pageerror", (e) => erreurs.push(e.message));
page.on("console", (m) => {
  if (m.type() === "error" && !/Failed to load resource/.test(m.text())) erreurs.push(m.text().slice(0, 300));
});
await inscrireDansLaPage(page, `ombres-capturees-${Date.now()}@example.com`, "planche-ombres-capturees-ci-123", BASE);
await page.waitForURL(/\/(accueil|projets)$/);
await page.goto(`${BASE}/sandbox`);
await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
await page.waitForFunction(() => !!window.fadiPlanche);
await page.waitForTimeout(800);

const racine = page.locator("[data-sandbox-planche]");
const vue = page.locator("[data-planche-vue]");
const modele = () => page.evaluate(() => window.fadiPlanche.modele());
const pas = () => page.evaluate(() => window.fadiPlanche.pas());
const choisir = (ids) => page.evaluate((x) => window.fadiPlanche.choisir(x), ids);
const toile = async () => page.locator("[data-planche-vue] canvas").boundingBox();
const ecran = async (q) => {
  const b = await toile();
  const e = await page.evaluate((x) => window.fadiPlanche.versEcran(x), q);
  return { x: b.x + e.x, y: b.y + e.y };
};
const survoler = async (q) => {
  const e = await ecran(q);
  await page.mouse.move(e.x, e.y, { steps: 4 });
  return e;
};
const cliquer = async (q) => {
  const e = await survoler(q);
  await page.mouse.click(e.x, e.y);
  await page.waitForTimeout(40);
};
const saisir = async (t) => {
  await page.keyboard.type(t);
  await page.keyboard.press("Enter");
  await page.waitForTimeout(120);
};
const icone = async (id) => {
  await racine.locator(`[data-planche-panneau-icone="${id}"]`).click();
  await page.waitForTimeout(200);
};
const commande = async (...touches) => {
  await vue.focus();
  await page.keyboard.press("Control+Shift+Space");
  await page.waitForTimeout(80);
  await page.keyboard.press("Shift+T");
  await page.waitForTimeout(80);
  for (const t of touches) await page.keyboard.press(t);
  await page.waitForTimeout(300);
};
/** Face de la racine dont tous les sommets vérifient le prédicat. */
const faceOu = async (pred) => {
  const c = (await modele()).racine;
  return Object.values(c.faces).find((f) => f.exterieur.every((s) => pred(c.sommets[s].position)))?.id ?? null;
};
/** Groupes d'ombres posés à la racine (nom de leur définition). */
const ombres = async () => {
  const m = await modele();
  return Object.values(m.racine.occurrences).map((o) => ({ nom: o.nom ?? m.definitions[o.definition]?.nom, balise: o.balise ? m.annotations?.balises?.[o.balise]?.nom : null })).filter((o) => o.nom?.startsWith("Ombre "));
};
const nombre = (s) => Number(s.replace(/\s/g, "").replace(",", ".").replace(/[^\d.-]/g, ""));

// Boîte 4 × 3 × 3, puis un poteau de 0,5 × 0,5 × 1 m au milieu du toit.
await vue.focus();
await page.keyboard.press("r");
await cliquer({ x: 0, y: 0, z: 0 });
await survoler({ x: 2, y: 1.5, z: 0 });
await saisir("4;3");
await page.keyboard.press("p");
await cliquer({ x: 2, y: 1.5, z: 0 });
await saisir("3");
await page.keyboard.press("Escape");
// Le toit se voit presque par la tranche : approcher le pointeur du poteau, pour viser sa face et non une arête.
await survoler({ x: 2, y: 1.5, z: 3 });
for (let i = 0; i < 4; i++) {
  await page.mouse.wheel(0, -240);
  await page.waitForTimeout(80);
}
await page.keyboard.press("r");
await cliquer({ x: 1.75, y: 1.25, z: 3 });
await survoler({ x: 2.1, y: 1.6, z: 3 });
await saisir("0,5;0,5");
await page.keyboard.press("p");
await cliquer({ x: 2, y: 1.5, z: 3 });
await saisir("1");
await page.keyboard.press("Escape");
const toit = await faceOu((p) => Math.abs(p.z - 3) < 1e-6);
const toitAnneau = await (async () => {
  const c = (await modele()).racine;
  return Object.values(c.faces).find((f) => f.trous.length === 1 && f.exterieur.every((s) => Math.abs(c.sommets[s].position.z - 3) < 1e-6))?.id ?? null;
})();
const dessusPoteau = await faceOu((p) => Math.abs(p.z - 4) < 1e-6);
const nord = await faceOu((p) => Math.abs(p.y - 3) < 1e-6);
check("boîte 4 × 3 × 3 et poteau : toit (percé du poteau), dessus du poteau et façade nord trouvés", !!toitAnneau && !!dessusPoteau && !!nord, String([toit, toitAnneau, dessusPoteau, nord]));

// 1. Refus sans Emplacement, puis sans face (rien n'est modifié).
await icone("ombres");
const capt = racine.locator("[data-planche-capturer-ombre]");
await capt.waitFor();
const pas0 = await pas();
await commande("f");
check("Capturer : sans Emplacement, refus motivé", (await capt.locator("[data-planche-ombre-refus]").innerText()).includes("Emplacement"));
check("Capturer : bouton refusé sans Emplacement, avec son raccourci", (await capt.locator('[data-planche-commande="capturer-ombre"]').isDisabled()) && (await capt.locator('[data-planche-commande="capturer-ombre"]').innerText()).includes("Maj+T, F"));
check("Capturer : le refus sans Emplacement ne modifie pas le modèle", (await pas()) === pas0, `${pas0} → ${await pas()}`);

await racine.locator("[data-planche-menu-ouvrir]").click();
await racine.locator('[data-planche-menu-item="extensions"]').click();
await page.locator('[data-planche-extension-interrupteur="emplacement"]').click();
await page.waitForTimeout(600);
await page.keyboard.press("Escape");
await page.keyboard.press("Escape");
await icone("emplacement");
const lieu = racine.locator("[data-planche-lieu]");
for (const [champ, valeur] of [["lieu", "Parcelle exemple"], ["latitude", "46,2"], ["longitude", "6,15"], ["nord", "0"]]) await lieu.locator(`[data-planche-lieu-champ="${champ}"]`).fill(valeur);
await lieu.locator("[data-planche-lieu-enregistrer]").click();
await page.waitForTimeout(400);
await icone("ombres");
const opt = racine.locator("[data-planche-ombres]");
await opt.locator("[data-planche-ombres-fuseau]").selectOption("Europe/Zurich");
await opt.locator('[data-planche-option="date"]').fill("2026-06-21");
await opt.locator('[data-planche-option="heure"]').fill("13");
await opt.locator('[data-planche-option="heure"]').dispatchEvent("input");
await page.waitForTimeout(300);
await choisir([]);
// L'Emplacement, le fuseau, la date et l'heure sont des pas du modèle : on compte à partir d'ici.
const pasAvant = await pas();
await commande("f");
check("Capturer : face non choisie, refus motivé", (await capt.locator("[data-planche-ombre-refus]").innerText()).includes("face"), await capt.locator("[data-planche-ombre-refus]").innerText());
check("Capturer : le refus sans face ne modifie pas le modèle", (await pas()) === pasAvant, `${pasAvant} → ${await pas()}`);

// 2. Capture sur le toit : aire calculée à la main depuis le soleil affiché par les Ombres.
await choisir([toitAnneau]);
await page.waitForFunction(() => document.querySelector("[data-planche-ombre-face] b")?.textContent.includes("m²"));
check("Capturer : face choisie nommée avec son aire", (await capt.locator("[data-planche-ombre-face] b").innerText()).includes("m²"), await capt.locator("[data-planche-ombre-face] b").innerText());
const az = Number(await opt.locator("[data-planche-ombres-azimut]").getAttribute("data-planche-ombres-azimut"));
const h = Number(await opt.locator("[data-planche-ombres-hauteur]").getAttribute("data-planche-ombres-hauteur"));
const RAD = Math.PI / 180;
const attendu = ((0.5 * 1) / Math.tan(h * RAD)) * (Math.abs(Math.sin(az * RAD)) + Math.abs(Math.cos(az * RAD)));
await commande("f");
await capt.locator("[data-planche-ombre-groupe]").waitFor();
const aire = nombre(await capt.locator("[data-planche-ombre-aire] b").innerText());
check("Capturer : aire = a · H / tan(h) · (|sin az| + |cos az|) à 0,01 m² près", Math.abs(aire - attendu) < 0.011, `${aire} m² ; attendu ${attendu.toFixed(3)} (az ${az.toFixed(1)}°, h ${h.toFixed(1)}°)`);
check("Capturer : groupe « Ombre 21.06 13 h 00 »", (await capt.locator("[data-planche-ombre-groupe] b").innerText()).trim() === "Ombre 21.06 13 h 00");
check("Capturer : conformité non évaluée, hypothèses écrites", (await capt.locator("[data-planche-ombre-conformite] b").innerText()).trim() === "non évaluée" && (await capt.locator("[data-planche-ombre-hypotheses]").innerText()).includes("non évalués"));
let g = await ombres();
check("Capturer : groupe posé sous la balise « Ombres capturées »", g.length === 1 && g[0].nom === "Ombre 21.06 13 h 00" && g[0].balise === "Ombres capturées", JSON.stringify(g));
check("Capturer : un seul pas d'annulation", (await pas()) === pasAvant + 1, `${pasAvant} → ${await pas()}`);
await page.screenshot({ path: `${OUT}/1-ombre-capturee.png` });
// Le résultat ouvre la section une fois ; repliée à la main, elle le reste quand le panneau change.
const section = racine.locator('[data-section-pliable="capturer-ombre"]');
await section.locator("> summary").click();
await opt.locator('[data-planche-option="ombres"]').click();
await page.waitForTimeout(300);
await opt.locator('[data-planche-option="ombres"]').click();
await page.waitForTimeout(300);
check("Capturer : la section repliée reste pliée, son résumé nomme le groupe", !(await section.evaluate((d) => d.open)) && (await section.locator("> summary").innerText()).includes("Ombre 21.06 13 h 00"));
await section.locator("> summary").click();
await vue.focus();
await page.keyboard.press("Control+z");
await page.waitForTimeout(300);
check("Annuler : le groupe disparaît", (await ombres()).length === 0);
await page.keyboard.press("Control+y");
await page.waitForTimeout(300);
check("Rétablir : le groupe revient", (await ombres()).length === 1);

// 3. Refus motivés : soleil couché, face tournée contre le soleil, rien ne porte ombre.
const pas1 = await pas();
await opt.locator('[data-planche-option="heure"]').fill("1");
await opt.locator('[data-planche-option="heure"]').dispatchEvent("input");
await page.waitForTimeout(200);
await commande("f");
check("Refus : soleil couché", (await capt.locator("[data-planche-ombre-refus]").innerText()).includes("couché"));
await opt.locator('[data-planche-option="heure"]').fill("13");
await opt.locator('[data-planche-option="heure"]').dispatchEvent("input");
await page.waitForTimeout(200);
await choisir([nord]);
await page.waitForTimeout(200);
await commande("f");
check("Refus : la façade nord tourne le dos au soleil", (await capt.locator("[data-planche-ombre-refus]").innerText()).includes("dos au soleil"));
await choisir([dessusPoteau]);
await page.waitForTimeout(200);
await commande("f");
check("Refus : rien ne porte ombre sur le dessus du poteau", (await capt.locator("[data-planche-ombre-refus]").innerText()).includes("Rien ne porte ombre"));
check("Refus : modèle inchangé", (await pas()) === pas1);
await capt.screenshot({ path: `${OUT}/2-refus.png` });

// 4. Série : de 4:00 à 20:00 toutes les 2 h ; 4:00 est de nuit.
await choisir([toitAnneau]);
await page.waitForTimeout(200);
const serie = racine.locator("[data-planche-serie-ombres]");
await serie.locator("[data-planche-serie-ombres-de]").fill("04:00");
await serie.locator("[data-planche-serie-ombres-a]").fill("20:00");
await serie.locator("[data-planche-serie-ombres-pas]").selectOption("2");
await page.waitForTimeout(200);
check("Série : 9 heures demandées", (await serie.locator("[data-planche-serie-ombres-compte] b").innerText()).startsWith("9 "), await serie.locator("[data-planche-serie-ombres-compte] b").innerText());
check("Série : bouton avec son raccourci", (await serie.locator('[data-planche-commande="capturer-serie-ombres"]').innerText()).includes("Maj+T, Maj+S"));
const pas2 = await pas();
await commande("Shift+S");
await serie.locator("[data-planche-serie-ombres-tableau]").waitFor();
const groupes = await serie.locator('[data-planche-serie-ombres-ligne="groupe"]').count();
const sans = await serie.locator('[data-planche-serie-ombres-ligne="sans"]').allTextContents();
check("Série : une ligne par heure", groupes + sans.length === 9, `${groupes} + ${sans.length}`);
check("Série : 4:00 dite sans groupe, soleil couché", sans.some((l) => l.includes("4:00") && l.includes("soleil couché")), sans.join(" | "));
g = await ombres();
check("Série : un groupe par heure qui porte ombre, sous la balise", g.length === 1 + groupes && g.every((x) => x.balise === "Ombres capturées"), String(g.length));
check("Série : toute la série en un seul pas", (await pas()) === pas2 + 1);
await page.screenshot({ path: `${OUT}/3-serie.png` });
await vue.focus();
await page.keyboard.press("Control+z");
await page.waitForTimeout(300);
check("Série : annulée en un pas, il reste la première ombre", (await ombres()).length === 1);
await page.keyboard.press("Control+y");
await page.waitForTimeout(300);

// 5. Ombres cumulées : toit, grille au pas de 0,5 m, 21 juin, de 0 h à 24 h au pas de 10 min.
const cumul = racine.locator("[data-planche-ombres-cumulees]");
await cumul.locator("[data-planche-cumul-pas]").click();
await vue.focus();
await saisir("0,5");
await page.keyboard.press("Escape");
await cumul.locator("[data-planche-cumul-du]").fill("2026-06-21");
await cumul.locator("[data-planche-cumul-au]").fill("2026-06-21");
await cumul.locator("[data-planche-cumul-pas-jours]").selectOption("1");
await cumul.locator("[data-planche-cumul-pas-minutes]").selectOption("10");
await page.waitForTimeout(200);
check("Cumulées : une face, points de la petite grille", (await cumul.locator("[data-planche-cumul-faces] b").innerText()).startsWith("1 (") && nombre((await cumul.locator("[data-planche-cumul-points] b").innerText()).split("/")[0]) > 10);
check("Cumulées : bouton avec son raccourci", (await cumul.locator('[data-planche-commande="ombres-cumulees"]').innerText()).includes("Maj+T, Maj+O"));
const avant = JSON.stringify(await modele());
await commande("Shift+O");
await cumul.locator("[data-planche-cumul-tableau]").waitFor({ timeout: 60000 });
const moy = nombre(await cumul.locator("[data-planche-cumul-moyenne]").innerText());
const min = nombre(await cumul.locator("[data-planche-cumul-min]").innerText());
const max = nombre(await cumul.locator("[data-planche-cumul-max]").innerText());
check("Cumulées : parts en %, le pied du poteau plus à l'ombre que la moyenne", min >= 0 && max > moy && moy >= min && max <= 100, `${min} / ${moy} / ${max}`);
// Durée du jour du 21 juin par 46,2° N sans réfraction : 2·acos(−tan φ · tan δ)/15 = 15,58 h ; le dénominateur est
// compté au pas de temps (10 min), donc à un pas près.
const definition = await cumul.locator("[data-planche-cumul-definition]").innerText();
const soleilLeve = nombre(definition.match(/\(([\d,]+) h/)?.[1] ?? "");
const dureeJour = (2 * Math.acos(-Math.tan(46.2 * RAD) * Math.tan(23.44 * RAD))) / RAD / 15;
check("Cumulées : soleil levé ce jour-là = durée du jour à un pas de 10 min près (dénominateur écrit)", Math.abs(soleilLeve - dureeJour) <= 10 / 60 + 0.05, `${soleilLeve} h ; durée du jour ${dureeJour.toFixed(2)} h`);
check("Cumulées : hypothèses et conformité non évaluée", (await cumul.locator("[data-planche-cumul-hypotheses]").innerText()).includes("non évalués") && (await cumul.locator("[data-planche-cumul-conformite] b").innerText()).trim() === "non évaluée");
const legende = page.locator("[data-superposition]");
check("Cumulées : légende commune à cinq classes en %", (await legende.locator("[data-superposition-classe]").count()) === 5 && (await legende.innerText()).includes("Part du temps à l'ombre") && /^\d+ à \d+ %$/.test(await legende.locator("[data-superposition-plage]").innerText()));
check("Cumulées : affichage seul, le modèle n'est pas modifié", JSON.stringify(await modele()) === avant);
await page.screenshot({ path: `${OUT}/4-ombres-cumulees.png` });
// Dessin modifié (annuler, rétablir) : la carte quitte la vue, qui dit pourquoi ; « Recalculer » la refait.
await vue.focus();
await page.keyboard.press("Control+z");
const retiree = page.locator("[data-superposition-retiree]");
await retiree.waitFor();
await page.keyboard.press("Control+y");
check("Cumulées : carte périmée retirée, avec son motif", (await legende.count()) === 0 && (await retiree.innerText()).includes("Ombres cumulées") && (await retiree.locator('[role="status"]').innerText()).length > 10, await retiree.innerText());
await retiree.locator("[data-planche-superposition-recalculer]").click();
await legende.waitFor({ timeout: 60000 });
check("Cumulées : carte recalculée", (await retiree.count()) === 0 && (await legende.locator("[data-superposition-classe]").count()) === 5);
// Période changée après le calcul : le pourcentage du 21 juin ne reste pas sous une autre période.
await cumul.locator("[data-planche-cumul-au]").fill("2026-06-22");
await page.waitForTimeout(300);
check("Cumulées : période changée, résultat retiré et dit", (await cumul.locator("[data-planche-cumul-tableau]").count()) === 0 && (await legende.count()) === 0 && (await cumul.innerText()).includes("Résultat retiré"));
await cumul.locator("[data-planche-cumul-au]").fill("2026-06-21");
if (!(await cumul.locator("[data-planche-cumul-tableau]").count())) await cumul.locator('[data-planche-commande="ombres-cumulees"]').click();
await cumul.locator("[data-planche-cumul-tableau]").waitFor({ timeout: 60000 });
check("Cumulées : recalcul de la même période, même moyenne", nombre(await cumul.locator("[data-planche-cumul-moyenne]").innerText()) === moy);
await cumul.locator("[data-planche-cumul-effacer]").click();
check("Cumulées : carte effacée, légende retirée", (await legende.count()) === 0 && (await cumul.locator("[data-planche-cumul-tableau]").count()) === 0);

check("aucune erreur de page", erreurs.length === 0, erreurs.join(" | "));
await browser.close();
console.log(echecs ? `${echecs} échec(s)` : "Recette Ombres capturées : tout est vert.");
process.exit(echecs ? 1 : 0);
