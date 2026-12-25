/**
 * Recette DC-3 : section « Comportements » d'un composant dynamique, sans écrire de formule.
 * - les règles d'un ancien dessin se relisent en cartes et en résumé ; l'ouvrir ne change rien au dessin ;
 * - « Répéter » : champs vides, ce qui manque est nommé, « Valider » inactif ; la phrase est celle du moteur ; un seul pas ;
 * - la fiche rouverte rend ses valeurs ; modifier, supprimer, Annuler ;
 * - « Montrer ou cacher » et « Réagir au clic », au clavier seul ; l'outil Interagir suit la fiche ;
 * - une formule écrite à la main reste une formule, sans crayon, et aucune fiche ne la remplace ;
 * - noms et valeurs saisis jamais traduits ; aucun débordement ; aucune erreur JavaScript.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-dynamique-comportements LARGEUR=1280 LANGUE=fr-CH node apps/web/e2e/planche-dynamique-comportements.mjs
 */
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { graine, semer } from "./lib-etagere-dynamique.mjs";
import { inscrireDansLaPage } from "./lib-inscription.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-dynamique-comportements";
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
const egal = (nom, vu, attendu) => check(nom, vu === attendu, vu === attendu ? "" : `« ${vu} » au lieu de « ${attendu} »`);
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
const context = await browser.newContext({ viewport: { width: LARGEUR, height: TELEPHONE ? 844 : 900 }, deviceScaleFactor: 2, locale: LANGUE, ...(TELEPHONE ? { hasTouch: true, isMobile: true } : {}) });
if (EN) await context.addInitScript(() => localStorage.setItem("fadi.langue", "en"));
const page = await context.newPage();
page.setDefaultTimeout(30_000);
const erreurs = [];
page.on("pageerror", (e) => erreurs.push(e.message));
await inscrireDansLaPage(page, `dc3-${Date.now()}@example.com`, "planche-dc3-ci-123", BASE);
await page.waitForURL(/\/(accueil|projets)$/);
await page.goto(`${BASE}/sandbox`);
await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60_000 });
await page.waitForFunction(() => !!window.fadiPlanche);
await page.locator("[data-planche-menu-ouvrir]").click();
await page.locator('[data-planche-menu-item="extensions"]').click();
await page.locator('[data-planche-extension-interrupteur="dynamiques"]').click();
await page.waitForFunction(() => document.querySelector('[data-planche-extension-interrupteur="dynamiques"]')?.getAttribute("aria-checked") !== "false");
await page.keyboard.press("Escape");
await page.keyboard.press("Escape");

// Étagère de 2 m d'un ancien dessin : une tablette répétée par ses formules, une option « Porte » à deux choix, un fond.
const g = graine(1);
const { objet, fond } = (() => {
  const p = JSON.parse(g.texte), d = p.modele.definitions[g.definition];
  const o = d.dynamique.regles[0].objet;
  d.dynamique.parametres.push({ nom: "Porte", valeur: "oui", option: { libelle: "Porte", choix: [{ libelle: "Avec", valeur: "oui" }, { libelle: "Sans", valeur: "non" }] } });
  d.contenu.occurrences[o].nom = "Tablette";
  d.contenu.occurrences.o950 = { ...d.contenu.occurrences[o], id: "o950", nom: "Fond", transformation: [2, 0, 0, 0, 0, 0.1, 0, 0.5, 0, 0, 1, 0, 0, 0, 0, 1] };
  g.texte = JSON.stringify(p);
  return { objet: o, fond: "o950" };
})();
await semer(page, g);
const dynamique = () => page.evaluate((d) => window.fadiPlanche.modele().definitions[d].dynamique, g.definition);
const regles = async (o) => Object.fromEntries((await dynamique()).regles.filter((r) => r.objet === o).map((r) => [r.attribut, r.formule]));
const objets = () => page.evaluate((d) => Object.keys(window.fadiPlanche.modele().definitions[d].contenu.occurrences).length, g.definition);
const pas = () => page.evaluate(() => window.fadiPlanche.pas());
const depart = JSON.stringify(JSON.parse(g.texte).modele.definitions[g.definition]);
await page.evaluate((i) => window.fadiPlanche.choisir([i]), g.id);
const icone = page.locator('[data-planche-panneau-icone="dynamique"]');
await icone.scrollIntoViewIfNeeded();
await icone.click();
const panneau = page.locator('[data-planche-dynamique="dynamique"]');
await panneau.waitFor();
const section = panneau.locator('details[data-section-pliable="dynamique-comportements"]');
const texte = async (l) => (await l.innerText()).replace(/\s+/g, " ").trim();
const carte = (cle) => section.locator(`[data-planche-comportement="${cle}"]`);
const fiche = section.locator("[data-planche-comportement-fiche]");
const champ = (nom) => fiche.locator(`[data-planche-comportement-champ="${nom}"]`);
const effet = () => texte(fiche.locator("[data-planche-comportement-effet]"));
const valider = fiche.locator("[data-planche-comportement-valider]");
const ouvrir = (cle) => section.locator(`[data-planche-comportement-ouvrir="${cle}"]`);
const resume = () => texte(section.locator("[data-planche-comportement-resume]"));
const actif = () => page.evaluate(() => document.activeElement?.getAttribute("data-planche-comportement-champ") ?? document.activeElement?.getAttribute("data-planche-comportement-ouvrir"));
const deborde = () => section.evaluate((e) => [e, ...e.querySelectorAll("*")].filter((x) => x.checkVisibility() && x.clientWidth > 0 && x.scrollWidth > x.clientWidth + 1 && getComputedStyle(x).overflowX !== "visible" && !["INPUT", "SELECT"].includes(x.tagName)).map((x) => x.className || x.tagName).join(","));
const cadrer = () => section.evaluate((e) => e.scrollIntoView({ block: "start" }));
const annuler = async () => {
  await page.evaluate(() => document.activeElement?.blur?.());
  const avant = await pas();
  await page.keyboard.press("Control+z");
  await page.waitForFunction((n) => window.fadiPlanche.pas() !== n, avant);
  await page.evaluate((i) => window.fadiPlanche.choisir([i]), g.id);
  await panneau.waitFor();
  if (!(await section.evaluate((e) => e.open))) await section.locator("summary").first().click();
};

// --- Relire un ancien dessin ---------------------------------------------------------------------------------------------
check("la section est pliée au départ", !(await section.evaluate((e) => e.open)));
egal("le résumé plié dit le comportement relu", await resume(), EN ? "Repeats" : "Se répète");
await section.locator("summary").first().click();
await page.waitForFunction((c) => /\d/.test(document.querySelector(`[data-planche-comportement="${c}"] small`)?.textContent ?? ""), `repeter:${objet}`);
egal("carte : la règle et l'effet du moteur", await texte(carte(`repeter:${objet}`)), EN ? "Tablette repeats Along Largeur, every 0.50 m at most: 5 instances, every 0.50 m." : "Tablette se répète Sur Largeur, tous les 0,50 m au plus : 5 exemplaires, tous les 0,50 m.");
check("ouvrir la section ne change pas le dessin", JSON.stringify(await page.evaluate((d) => window.fadiPlanche.modele().definitions[d], g.definition)) === depart && (await pas()) === 0);

// --- Répéter : modifier, puis supprimer -----------------------------------------------------------------------------------
await ouvrir(`repeter:${objet}`).click();
egal("la fiche rouverte rend ses valeurs", [await champ("objet").inputValue(), await champ("direction").inputValue(), await champ("longueur").inputValue(), (await champ("ecart").inputValue()).replace(/\s/g, " "), await champ("debut").inputValue(), await champ("fin").inputValue()].join("|"), `${objet}|X|LenX|${EN ? "0.50" : "0,50"} m||`);
egal("un retrait vide se lit « Aucun »", await champ("debut").getAttribute("placeholder"), EN ? "None" : "Aucun");
await champ("ecart").fill("0,4");
await champ("fin").fill("20 cm");
egal("un nombre nu prend l'unité du projet en quittant le champ", await champ("ecart").inputValue(), "0,4 m");
egal("la phrase est l'effet du moteur", await effet(), EN ? "6 instances, every 0.36 m. Beyond 2.20 m, there would be 7." : "6 exemplaires, tous les 0,36 m. Au-delà de 2,20 m, il y en aurait 7.");
check("rien n'est écrit avant de valider", (await pas()) === 0 && (await objets()) === 6);
await fiche.locator("summary").click();
check("les formules écrites se lisent", (await texte(fiche.locator("[data-planche-comportement-formules]"))).includes("=CEILING(ROUND((LenX-0.2)/0.4,6),1)"));
await cadrer();
await page.screenshot({ path: `${OUT}/repeter-${SUITE}.png` });
check("fiche : rien ne déborde", (await deborde()) === "", await deborde());
await valider.scrollIntoViewIfNeeded();
await page.screenshot({ path: `${OUT}/repeter-bas-${SUITE}.png` });
if (TELEPHONE) check("boutons assez hauts au doigt", await fiche.locator("button, select, input").evaluateAll((l) => l.every((e) => e.getBoundingClientRect().height >= 43.5)));
await valider.click();
await page.waitForFunction(() => window.fadiPlanche.pas() === 1);
check("valider : un seul pas, le dessin suit", (await objets()) === 7 && (await regles(objet)).X === "=Copy*(LenX-0.2)/CEILING(ROUND((LenX-0.2)/0.4,6),1)", JSON.stringify(await regles(objet)));
await page.waitForFunction((c) => document.activeElement?.getAttribute("data-planche-comportement-ouvrir") === c, `repeter:${objet}`).then(() => check("le curseur revient au crayon", true), async () => check("le curseur revient au crayon", false, await actif()));
await ouvrir(`repeter:${objet}`).click();
await fiche.locator("[data-planche-comportement-supprimer]").click();
await page.waitForFunction(() => window.fadiPlanche.pas() === 2);
check("supprimer retire ses deux règles et les exemplaires", (await objets()) === 2 && Object.keys(await regles(objet)).length === 0);
egal("résumé vide", await resume(), EN ? "None" : "Aucun");

// --- Répéter : fiche neuve, au clavier -------------------------------------------------------------------------------------
await ouvrir("+repeter").focus();
await page.keyboard.press("Enter");
await fiche.waitFor();
egal("la fiche neuve prend le curseur", await actif(), "objet");
check("fiche neuve : tout est vide", (await fiche.locator("[data-planche-comportement-champ]").evaluateAll((l) => l.every((e) => e.value === ""))) && (await valider.isDisabled()));
egal("ce qui manque est nommé", await effet(), EN ? "Missing: Object, Direction, Along the length of, Maximum spacing." : "Il manque : Objet, Direction, Sur la longueur de, Écart maximal.");
const outil = await page.evaluate(() => window.fadiPlanche.outil());
await page.keyboard.type("Fond");
await page.keyboard.press("Tab");
await page.keyboard.type(EN ? "Height" : "Hauteur");
await page.keyboard.press("Tab");
await page.keyboard.type("Largeur");
await page.keyboard.press("Tab");
await page.keyboard.type("0,8");
egal("au clavier : l'effet se lit à mesure", await effet(), EN ? "4 instances, every 0.67 m. Beyond 2.40 m, there would be 5." : "4 exemplaires, tous les 0,67 m. Au-delà de 2,40 m, il y en aurait 5.");
await champ("ecart").fill("0,001");
check("trop d'exemplaires : l'erreur du moteur, rien à valider", (await valider.isDisabled()) && (await effet()).includes("200"), await effet());
await champ("ecart").fill("0,8");
await champ("objet").focus();
await page.keyboard.press("Escape");
await fiche.waitFor({ state: "detached" });
check("Échap ferme la fiche sans rien écrire, l'outil n'a pas changé", (await pas()) === 2 && (await page.evaluate(() => window.fadiPlanche.outil())) === outil);
egal("Échap rend le curseur au bouton", await actif(), "+repeter");

// --- Montrer ou cacher -----------------------------------------------------------------------------------------------------
await ouvrir("+montrer").click();
await champ("objet").selectOption({ label: "Fond" });
await champ("selon").selectOption({ label: "Porte" });
egal("les valeurs proposées sont les choix, non traduits", (await champ("valeur").locator("option").allInnerTexts()).slice(1).join(" "), "Avec Sans");
await champ("valeur").selectOption({ label: "Sans" });
egal("effet : caché en ce moment", await effet(), EN ? "At the moment: hidden." : "En ce moment : caché.");
await champ("valeur").selectOption({ label: "Avec" });
egal("effet : visible en ce moment", await effet(), EN ? "At the moment: visible." : "En ce moment : visible.");
await cadrer();
await page.screenshot({ path: `${OUT}/montrer-${SUITE}.png` });
await valider.click();
await page.waitForFunction(() => window.fadiPlanche.pas() === 3);
egal("règle écrite", (await regles(fond)).Hidden, '=IF(Porte="oui",0,1)');

// --- Réagir au clic --------------------------------------------------------------------------------------------------------
await ouvrir("+clic").click();
await champ("option").selectOption({ label: "Porte" });
await champ("premiere").selectOption({ label: "Avec" });
egal("il manque la seconde valeur", await effet(), EN ? "Missing: Second value." : "Il manque : Seconde valeur.");
await champ("seconde").selectOption({ label: "Sans" });
egal("effet du prochain clic", await effet(), EN ? "On the next click, Porte goes to “Sans”, then to “Avec”." : "Au prochain clic, Porte passe à « Sans », puis à « Avec ».");
await cadrer();
await page.screenshot({ path: `${OUT}/clic-${SUITE}.png` });
await valider.click();
await page.waitForFunction(() => window.fadiPlanche.pas() === 4);
check("un composant n'a qu'une action au clic", await ouvrir("+clic").isDisabled());
await ouvrir("+repeter").click();
await champ("objet").selectOption({ label: "Tablette" });
await champ("direction").selectOption("X");
await champ("longueur").selectOption("LenX");
await champ("ecart").fill("0,5");
await valider.click();
await page.waitForFunction(() => window.fadiPlanche.pas() === 5);
egal("résumé des trois comportements", await resume(), EN ? "Repeats · shows depending on Porte · reacts to a click" : "Se répète · se montre selon Porte · réagit au clic");
egal("carte « se montre »", await texte(carte(`montrer:${fond}`)), EN ? "Fond shows When Porte is “Avec”." : "Fond se montre Quand Porte est « Avec ».");
egal("carte « au clic »", await texte(carte("clic:")), EN ? "On click Porte goes from “Avec” to “Sans”, then back." : "Au clic Porte passe de « Avec » à « Sans », puis revient.");
check("cartes : rien ne déborde", (await deborde()) === "", await deborde());
await cadrer();
await page.screenshot({ path: `${OUT}/cartes-${SUITE}.png` });
await section.locator("[data-planche-comportement-ouvrir]").last().scrollIntoViewIfNeeded();
await page.screenshot({ path: `${OUT}/cartes-bas-${SUITE}.png` });

// --- Formule écrite à la main ------------------------------------------------------------------------------------------------
await panneau.locator('details[data-section-pliable="dynamique-formules"] > summary').click();
await panneau.locator('details[data-section-pliable="dynamique-regles"] > summary').click();
const main = panneau.locator(`[data-planche-dynamique-regle="${fond}:Hidden"] :is(input, textarea)`).first();
await main.fill('=IF(LenX>1,0,1)');
await main.blur();
await page.waitForFunction(() => window.fadiPlanche.pas() === 6);
check("formule à la main : montrée telle quelle, sans crayon", (await texte(carte(`montrer:${fond}`))).endsWith("=IF(LenX>1,0,1)") && (await carte(`montrer:${fond}`).locator("button").count()) === 0, await texte(carte(`montrer:${fond}`)));
await ouvrir("+montrer").click();
await champ("objet").selectOption({ label: "Fond" });
await champ("selon").selectOption({ label: "Porte" });
await champ("valeur").selectOption({ label: "Avec" });
check("une fiche ne la remplace pas", (await valider.isDisabled()) && (await effet()).startsWith(EN ? "Fond already has a rule for" : "Fond a déjà une règle pour"), await effet());
await fiche.locator("[data-planche-comportement-annuler]").click();
await cadrer();
await page.screenshot({ path: `${OUT}/formule-${SUITE}.png` });
egal("la formule est intacte", (await regles(fond)).Hidden, "=IF(LenX>1,0,1)");
await annuler();
egal("Annuler rend la carte", await texte(carte(`montrer:${fond}`)), EN ? "Fond shows When Porte is “Avec”." : "Fond se montre Quand Porte est « Avec ».");

// Annuler pendant qu'une fiche est ouverte la ferme : elle ne peut plus écrire sur autre chose.
await ouvrir(`repeter:${objet}`).click();
await fiche.waitFor();
await annuler();
check("Annuler ferme la fiche d'un comportement retiré", (await fiche.count()) === 0 && Object.keys(await regles(objet)).length === 0);

check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
await browser.close();
console.log(echecs ? `${echecs} échec(s)` : "Recette DC-3 : tout est conforme.");
process.exit(echecs ? 1 : 0);
