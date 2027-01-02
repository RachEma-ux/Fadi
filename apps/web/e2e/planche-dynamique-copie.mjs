/**
 * Recette DC-1 : panneau « Composants dynamiques » en sections pliées, et changement d'une seule copie.
 * - trois étagères identiques : tout est plié, les résumés donnent les valeurs, « Les 3 copies » est choisi au départ ;
 * - une option changée vaut pour les trois ; « Celle-ci seulement », au clavier, sépare la copie : un pas, dit par un message,
 *   le métré compte toujours tout, Annuler la réunit ;
 * - l'outil Interagir suit le même choix et sa consigne le dit ;
 * - liste de choix en lignes « libellé, valeur » : ajouter, modifier, retirer ;
 * - tableau des valeurs (DC-2) : résultats du dessin, « Copies » sans l'original, erreur à sa ligne, rien à saisir ;
 * - aucun débordement ; au téléphone un résumé passe à la ligne ; aucune erreur JavaScript.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-dynamique-copie LARGEUR=1280 LANGUE=fr-CH node apps/web/e2e/planche-dynamique-copie.mjs
 */
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { graine, semer } from "./lib-etagere-dynamique.mjs";
import { attendu } from "./lib-attente.mjs";
import { inscrireDansLaPage } from "./lib-inscription.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-dynamique-copie";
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
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
const context = await browser.newContext({ viewport: { width: LARGEUR, height: TELEPHONE ? 844 : 800 }, deviceScaleFactor: 2, locale: LANGUE, ...(TELEPHONE ? { hasTouch: true, isMobile: true } : {}) });
if (EN) await context.addInitScript(() => localStorage.setItem("fadi.langue", "en"));
const page = await context.newPage();
page.setDefaultTimeout(30_000);
const erreurs = [];
page.on("pageerror", (e) => erreurs.push(e.message));
await inscrireDansLaPage(page, `dc1-${Date.now()}@example.com`, "planche-dc1-ci-123", BASE);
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

// Trois étagères de 2 m, une option « Porte » à deux choix, une action au clic.
const g = graine(1);
{
  const p = JSON.parse(g.texte);
  const m = p.modele;
  m.racine.occurrences.o902 = { ...m.racine.occurrences.o901, id: "o902", transformation: [1, 0, 0, 0, 0, 1, 0, 4, 0, 0, 1, 0, 0, 0, 0, 1] };
  const d = m.definitions[g.definition].dynamique;
  d.parametres.push({ nom: "Porte", valeur: "oui", option: { libelle: "Porte", choix: [{ libelle: "Avec", valeur: "oui" }, { libelle: "Sans", valeur: "non" }] } });
  d.surClic = 'ALTER("Porte", "oui", "non")';
  g.texte = JSON.stringify(p);
}
const COPIES = [g.id, "o901", "o902"];
await semer(page, g);
/** Valeur d'une option dans chaque copie, et si les copies partagent leur définition. */
const valeurs = (nom) => page.evaluate(([ids, n]) => {
  const m = window.fadiPlanche.modele();
  return ids.map((i) => m.definitions[m.racine.occurrences[i].definition].dynamique.parametres.find((p) => p.nom === n).valeur).join(" ");
}, [COPIES, nom]);
const definitions = () => page.evaluate((ids) => new Set(ids.map((i) => window.fadiPlanche.modele().racine.occurrences[i].definition)).size, COPIES);
const devient = (nom, attendu) => page.waitForFunction(([ids, n, a]) => {
  const m = window.fadiPlanche.modele();
  return ids.map((i) => m.definitions[m.racine.occurrences[i].definition].dynamique.parametres.find((p) => p.nom === n).valeur).join(" ") === a;
}, [COPIES, nom, attendu], { timeout: 10_000 }).then(() => true, () => false);
const pas = () => page.evaluate(() => window.fadiPlanche.pas());
/** Annuler vide la sélection : la même copie est reprise ensuite. */
const annuler = async () => {
  await page.evaluate(() => document.activeElement?.blur?.());
  const avant = await pas();
  await page.keyboard.press("Control+z");
  await page.waitForFunction((n) => window.fadiPlanche.pas() !== n, avant);
  await page.evaluate(() => window.fadiPlanche.choisir(["o901"]));
};
const avantOuverture = JSON.stringify(JSON.parse(g.texte).modele.definitions[g.definition].dynamique);
check("un ancien dessin ne change pas à l'ouverture", (await page.evaluate((d) => JSON.stringify(window.fadiPlanche.modele().definitions[d].dynamique), g.definition)) === avantOuverture);

await page.evaluate(() => window.fadiPlanche.choisir(["o901"]));
const icone = page.locator('[data-planche-panneau-icone="dynamique"]');
await icone.scrollIntoViewIfNeeded();
await icone.click();
const panneau = page.locator('[data-planche-dynamique="dynamique"]');
await panneau.waitFor();
const section = (nom) => panneau.locator(`details[data-section-pliable="${nom}"]`);
const ouvrir = async (nom) => { if (!(await section(nom).evaluate((e) => e.open))) await section(nom).locator("summary").first().click(); };
const texte = async (l) => (await l.innerText()).replace(/\s+/g, " ").trim();
const deborde = () => panneau.evaluate((e) => [e, ...e.querySelectorAll("*")].filter((x) => x.checkVisibility() && x.clientWidth > 0 && x.scrollWidth > x.clientWidth + 1 && getComputedStyle(x).overflowX !== "visible" && !["INPUT", "SELECT"].includes(x.tagName)).map((x) => x.className || x.tagName).join(","));

// --- Panneau plié -------------------------------------------------------------------------------------------------------
check("tout est plié à l'ouverture", (await panneau.locator("details[open]").count()) === 0);
check("l'en-tête compte les copies", (await texte(panneau.locator("[data-planche-dynamique-copies]"))) === (EN ? "3 copies in the drawing" : "3 copies dans le dessin"));
const resumes = await panneau.locator("details .planche-section-resume").evaluateAll((l) => l.filter((e) => e.offsetParent).map((e) => e.innerText.replace(/\s+/g, " ")));
check("le résumé des options donne leurs valeurs", resumes[0] === (EN ? "Largeur 2.00 m · Repère A · Porte Avec" : "Largeur 2,00 m · Repère A · Porte Avec"), resumes[0]);
check("le résumé du tableau compte les valeurs et les erreurs", resumes[2] === (EN ? "5 values, no error" : "5 valeurs, aucune erreur"), resumes[2]);
check("le résumé des formules les compte", resumes[3] === (EN ? "3 parameters · 2 rules · reacts to a click" : "3 paramètres · 2 règles · réagit au clic"), resumes[3]);
check("un seul dessin de chevron", (await panneau.locator("details").count()) === (await panneau.locator("details.planche-section-pliable").count()));
const toutes = panneau.locator('[data-planche-dynamique-portee="toutes"]');
const seule = panneau.locator('[data-planche-dynamique-portee="seule"]');
check("« Les 3 copies » est choisi au départ", (await toutes.isChecked()) && (await texte(toutes.locator("xpath=.."))) === (EN ? "All 3 copies" : "Les 3 copies"));
const haut = await panneau.locator(".planche-dynamique-portee label").evaluateAll((l) => Math.min(...l.map((e) => e.getBoundingClientRect().height)));
check("choix assez hauts au doigt", haut >= 44, String(haut));
if (TELEPHONE) {
  const coupes = await panneau.locator(".planche-section-resume .est-abregeable").evaluateAll((l) => l.filter((e) => e.offsetParent && (e.scrollWidth > e.clientWidth + 1 || getComputedStyle(e).whiteSpace === "nowrap")).length);
  check("téléphone : aucun résumé coupé", coupes === 0, String(coupes));
}
check("panneau plié : rien ne déborde", (await deborde()) === "", await deborde());
await page.screenshot({ path: `${OUT}/plie-${SUITE}.png` });

// --- Les trois, puis une seule ------------------------------------------------------------------------------------------
await ouvrir("dynamique-options");
const option = (nom) => panneau.locator(`[data-planche-dynamique-option="${nom}"]`);
await option("Repere").fill("B");
await option("Repere").press("Enter");
check("les choix saisis ne sont pas traduits", (await option("Porte").locator("option").allInnerTexts()).join(" ") === "Avec Sans");
check("« Les 3 copies » : l'option change partout", (await devient("Repere", "B B B")) && (await definitions()) === 1, await valeurs("Repere"));
await annuler();
await devient("Repere", "A A A");
await attendu(page.waitForFunction(() => document.querySelector('[data-planche-dynamique-option="LenX"]')?.checkVisibility(), undefined, { timeout: 10_000 }), "option de longueur visible après Annuler");
check("après Annuler, la section des options reste ouverte pour le composant repris", await option("LenX").isVisible());
await toutes.focus();
await page.keyboard.press("ArrowRight");
check("« Celle-ci seulement » se choisit au clavier", (await seule.isChecked()) && (await page.evaluate(() => document.activeElement?.getAttribute("data-planche-dynamique-portee"))) === "seule");
check("l'aide dit que la copie se sépare", (await texte(panneau.locator("[data-planche-dynamique-portee-aide]"))).includes(EN ? "separated from the others" : "se sépare des autres"));
await panneau.locator(".planche-dynamique-tete").scrollIntoViewIfNeeded();
await page.screenshot({ path: `${OUT}/celle-ci-${SUITE}.png` });
const composants = () => page.evaluate(() => Object.keys(window.fadiPlanche.modele().racine.occurrences).length);
const [avantPas, avantCompte] = [await pas(), await composants()];
await option("LenX").fill("4");
await option("LenX").press("Enter");
await page.waitForFunction(() => { const m = window.fadiPlanche.modele(); return m.definitions[m.racine.occurrences.o901.definition].dynamique.parametres[0].valeur !== "2 m"; });
const tablettes = await page.evaluate((ids) => { const m = window.fadiPlanche.modele(); return ids.map((i) => Object.keys(m.definitions[m.racine.occurrences[i].definition].contenu.occurrences).length).join(" "); }, COPIES);
check("« Celle-ci seulement » : une copie recalculée, les deux autres intactes", tablettes === "5 9 5" && (await definitions()) === 2, tablettes);
check("la séparation et le changement font un seul pas", (await pas()) === avantPas + 1 && (await composants()) === avantCompte);
const message = await texte(page.locator("[data-planche-message]"));
check("un message dit la séparation et nomme le composant", (EN ? /Copy separated from the others: “.+”\./ : /Copie séparée des autres : « .+ »\./).test(message), message);
check("la copie séparée est seule : plus de choix à faire", (await panneau.locator(".planche-dynamique-portee").count()) === 0 && (await texte(panneau.locator("[data-planche-dynamique-copies]"))) === (EN ? "only one in the drawing" : "seul dans le dessin"));
await page.screenshot({ path: `${OUT}/separee-${SUITE}.png` });
await annuler();
await page.waitForFunction((ids) => new Set(ids.map((i) => window.fadiPlanche.modele().racine.occurrences[i].definition)).size === 1, COPIES);
check("Annuler réunit la copie", (await valeurs("LenX")) === "2 m 2 m 2 m");

// --- Au clic, par l'outil Interagir -------------------------------------------------------------------------------------
const cliquer = async (id) => {
  const outil = page.locator('[data-planche-outil="interagir"]:visible');
  if (await outil.count()) await outil.first().click();
  else await page.keyboard.press("Control+Shift+F");
  await page.waitForFunction(() => window.fadiPlanche.outil() === "interagir");
  // Au téléphone, la barre d'actions couvre le haut du dessin : la première pièce de la copie que rien ne couvre.
  const centres = await page.evaluate((i) => {
    const m = window.fadiPlanche.modele();
    const mul = (M, q) => ({ x: M[0] * q.x + M[1] * q.y + M[2] * q.z + M[3], y: M[4] * q.x + M[5] * q.y + M[6] * q.z + M[7], z: M[8] * q.x + M[9] * q.y + M[10] * q.z + M[11] });
    const o = m.racine.occurrences[i], pieces = Object.values(m.definitions[o.definition].contenu.occurrences);
    return [pieces[2], ...pieces.filter((_, k) => k !== 2)].map((t) => {
      const pts = Object.values(m.definitions[t.definition].contenu.sommets).map((s) => mul(o.transformation, mul(t.transformation, s.position)));
      const c = (k) => (Math.min(...pts.map((q) => q[k])) + Math.max(...pts.map((q) => q[k]))) / 2;
      return window.fadiPlanche.versEcran({ x: c("x"), y: c("y"), z: c("z") });
    });
  }, id);
  const cadre = await page.locator("[data-planche-vue] canvas").first().boundingBox();
  const p = await page.evaluate(([l, x, y]) => l.find((p) => document.elementFromPoint(x + p.x, y + p.y)?.tagName === "CANVAS") ?? null, [centres, cadre.x, cadre.y]);
  if (!p) throw new Error(`${id} : aucune pièce visible à toucher`);
  if (TELEPHONE) await page.touchscreen.tap(cadre.x + p.x, cadre.y + p.y);
  else await page.mouse.click(cadre.x + p.x, cadre.y + p.y);
};
// Le panneau peut couvrir l'étagère : il est fermé avant le clic, et le choix demeure.
const fermer = async () => {
  await icone.scrollIntoViewIfNeeded();
  await icone.click();
  await panneau.waitFor({ state: "detached" });
};
await fermer();
await page.evaluate(() => document.activeElement?.blur?.());
await page.locator("[data-planche-cadrer]").first().click();
await cliquer("o902");
check("Interagir : seule la copie cliquée réagit", await devient("Porte", "oui oui non"), await valeurs("Porte"));
if (!TELEPHONE) check("la consigne d'Interagir le dit", (await texte(page.locator("body"))).includes(EN ? "only that copy reacts" : "seule cette copie réagit"));
await annuler();
await devient("Porte", "oui oui oui");
await page.evaluate(() => window.fadiPlanche.choisir(["o901"]));
await icone.scrollIntoViewIfNeeded();
await icone.click();
await panneau.waitFor();
check("le choix demeure à la réouverture du panneau", await seule.isChecked());
await toutes.check();
await fermer();
await cliquer("o902");
check("« Les 3 copies » : le clic les change toutes", await devient("Porte", "non non non"), await valeurs("Porte"));
await annuler();
await devient("Porte", "oui oui oui");

// --- Liste de choix en lignes --------------------------------------------------------------------------------------------
await icone.scrollIntoViewIfNeeded();
await icone.click();
await panneau.waitFor();
await ouvrir("dynamique-formules");
await ouvrir("dynamique-parametres");
const liste = panneau.locator('[data-planche-dynamique-liste="Porte"]');
const champ = (cle, k) => liste.locator(`[data-planche-dynamique-choix="${cle}"]`).nth(k);
const choix = () => page.evaluate((d) => window.fadiPlanche.modele().definitions[d].dynamique.parametres[2].option.choix?.map((c) => `${c.libelle}=${c.valeur}`).join(" "), g.definition);
const choixDevient = (a) => page.waitForFunction(([d, x]) => window.fadiPlanche.modele().definitions[d].dynamique.parametres[2].option.choix?.map((c) => `${c.libelle}=${c.valeur}`).join(" ") === x, [g.definition, a], { timeout: 10_000 }).then(() => true, () => false);
check("les choix sont en lignes", (await liste.locator('[data-planche-dynamique-choix="libelle"]').count()) === 2 && (await champ("libelle", 0).inputValue()) === "Avec" && (await champ("valeur", 0).inputValue()) === "oui");
check("la valeur saisie n'est pas traduite", (await texte(panneau.locator('[data-planche-dynamique-vaut="Porte"] strong'))) === "oui");
const lignePas = await pas();
await liste.locator("[data-planche-dynamique-choix-ajouter]").click();
check("une ligne vide n'enregistre rien", (await pas()) === lignePas && (await liste.locator('[data-planche-dynamique-choix="libelle"]').count()) === 3);
await champ("libelle", 2).fill("Vitrée");
await champ("libelle", 2).press("Enter");
check("ajouter : une valeur vide vaut son libellé", await choixDevient("Avec=oui Sans=non Vitrée=Vitrée"), await choix());
await champ("valeur", 2).fill("verre");
await champ("valeur", 2).press("Enter");
check("modifier la valeur", await choixDevient("Avec=oui Sans=non Vitrée=verre"), await choix());
await liste.scrollIntoViewIfNeeded();
await page.screenshot({ path: `${OUT}/choix-${SUITE}.png` });
await liste.getByRole("button", { name: EN ? "Remove choice 3" : "Retirer le choix 3" }).click();
check("retirer un choix", await choixDevient("Avec=oui Sans=non"), await choix());
// Au clavier seul : libellé, Tab, valeur, Entrée. La valeur va dans sa case, jamais aux raccourcis de la Planche.
const outil = await page.evaluate(() => window.fadiPlanche.outil());
const clavierPas = await pas();
await liste.locator("[data-planche-dynamique-choix-ajouter]").click();
await page.keyboard.type("Vitree");
await page.keyboard.press("Tab");
check("Tab passe du libellé à la valeur sans rien enregistrer", (await page.evaluate(() => document.activeElement?.getAttribute("data-planche-dynamique-choix"))) === "valeur" && (await pas()) === clavierPas);
await page.keyboard.type("clair");
await page.keyboard.press("Enter");
check("ajouter au clavier : libellé et valeur en un pas", (await choixDevient("Avec=oui Sans=non Vitree=clair")) && (await pas()) === clavierPas + 1, await choix());
await champ("libelle", 2).click();
await page.keyboard.press("Control+a");
await page.keyboard.type("Claire");
await page.keyboard.press("Tab");
check("modifier un libellé puis Tab : le curseur va à la valeur", (await choixDevient("Avec=oui Sans=non Claire=clair")) && (await page.evaluate(() => document.activeElement?.getAttribute("data-planche-dynamique-choix"))) === "valeur", await choix());
check("l'outil n'a pas changé", (await page.evaluate(() => window.fadiPlanche.outil())) === outil);
await liste.locator("[data-planche-dynamique-choix-ajouter]").click();
await liste.getByRole("button", { name: EN ? "Remove choice 4" : "Retirer le choix 4" }).click();
check("retirer une ligne neuve vide n'enregistre rien", (await choix()) === "Avec=oui Sans=non Claire=clair" && (await liste.locator('[data-planche-dynamique-choix="libelle"]').count()) === 3);
// --- Tableau des valeurs (DC-2) ------------------------------------------------------------------------------------------
await ouvrir("dynamique-tableau");
const tableau = panneau.locator("[data-planche-dynamique-tableau]");
const objetRegle = await page.evaluate((d) => window.fadiPlanche.modele().definitions[d].dynamique.regles[0].objet, g.definition);
const ligneTableau = (cle) => tableau.locator(`[data-planche-dynamique-tableau-ligne="${cle}"]`);
const resultat = async (cle) => texte(ligneTableau(cle).locator(".est-resultat"));
check("tableau : une option donne sa saisie et son résultat", (await resultat("LenX")) === (EN ? "2.00 m" : "2,00 m") && (await resultat("Porte")) === "Avec", `${await resultat("LenX")} ${await resultat("Porte")}`);
check("tableau : « Copies » dit que l'original n'est pas compté", (await resultat(`${objetRegle}:Copies`)) === (EN ? "4 besides the original" : "4 en plus de l'original"), await resultat(`${objetRegle}:Copies`));
check("tableau : une valeur par tablette se lit en étendue", (await resultat(`${objetRegle}:X`)) === (EN ? "0.00 m to 2.00 m" : "0,00 m à 2,00 m"), await resultat(`${objetRegle}:X`));
const formuleLue = ligneTableau(`${objetRegle}:Copies`).locator("code:visible");
check("tableau : la formule est écrite une seule fois, telle que saisie", (await formuleLue.count()) === 1 && (await texte(formuleLue)) === "=CEILING(LenX/0.5,1)");
check("tableau : les résultats vont jusqu'au bord droit", await tableau.evaluate((e) => [...e.querySelectorAll(".est-resultat")].every((c) => Math.abs(c.getBoundingClientRect().right - e.getBoundingClientRect().right) < 2)));
check("tableau : lecture seule", (await tableau.locator("input, select, textarea, button").count()) === 0);
await section("dynamique-tableau").evaluate((e) => e.scrollIntoView({ block: "start" }));
await page.screenshot({ path: `${OUT}/tableau-${SUITE}.png` });
await ouvrir("dynamique-regles");
const regleX = panneau.locator(`[data-planche-dynamique-regle="${objetRegle}:X"] :is(input, textarea)`).first();
await regleX.fill("=Copy/0");
await regleX.blur();
const erreurTableau = tableau.locator("[data-planche-dynamique-tableau-erreur]");
await erreurTableau.first().waitFor();
check("tableau : l'erreur est à sa ligne, les autres résultats restent", (await erreurTableau.count()) === 1 && (await texte(erreurTableau)) === (EN ? "Division by zero." : "Division par zéro.") && (await resultat(`${objetRegle}:X`)) === (EN ? "Not evaluated" : "Non évalué") && (await ligneTableau(`${objetRegle}:X`).evaluate((e) => !!e.nextElementSibling?.querySelector("[data-planche-dynamique-tableau-erreur]"))) && (await resultat(`${objetRegle}:Copies`)).startsWith("4 "), `${await erreurTableau.count()} · ${await texte(erreurTableau.first())}`);
const resumeTableau = section("dynamique-tableau").locator(".planche-section-resume").first();
check("tableau : le résumé plié compte l'erreur et porte l'icône d'alerte", (await texte(resumeTableau)) === (EN ? "5 values, 1 error" : "5 valeurs, 1 erreur") && (await resumeTableau.locator("svg").count()) === 1, await texte(resumeTableau));
await section("dynamique-tableau").evaluate((e) => e.scrollIntoView({ block: "start" }));
await page.screenshot({ path: `${OUT}/tableau-erreur-${SUITE}.png` });
check("sections ouvertes : rien ne déborde", (await deborde()) === "", await deborde());
check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
await browser.close();
console.log(echecs ? `${echecs} échec(s)` : "Recette DC-1 : tout est conforme.");
process.exit(echecs ? 1 : 0);
