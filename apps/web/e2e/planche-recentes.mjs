/**
 * Recette « Récentes et Répéter » de la Planche (famille F20 Interface et productivité, lot 0, point 38 de Roch ;
 * maquettes `analyses/familles/F20-Interface/maquettes/f20-lot0-a` à `-d`) :
 * - compte neuf : pas de groupe « Récentes » ; des outils choisis au clavier puis une commande lancée par le menu par
 *   familles entrent en tête des récentes, sans doublon, Sélection exclue ;
 * - liste Outils (loupe), champ vide : groupe « Récentes » en tête, dans l'ordre ; dès qu'on tape, la recherche reprend ;
 * - récentes enregistrées avec le compte (relues après rechargement, servies par /sandbox/preferences) ;
 * - Ctrl+Maj+Espace : les 4 plus récentes en tête, flèches puis Entrée lancent la choisie ; famille Maj+L Collaboration
 *   affichée ; dans la porte, « R Répéter la dernière commande (Déplacer) » reprend l'outil et la barre d'état le dit ;
 * - téléphone (390 px) : même groupe dans la liste de la loupe ; aucune erreur JavaScript. Captures dans OUT.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-recentes node apps/web/e2e/planche-recentes.mjs
 */
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { attendreDansLaPage } from "./lib-attente.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-recentes";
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
await inscrireDansLaPage(page, `recentes-${Date.now()}@example.com`, "planche-recentes-ci-123", BASE);
await page.waitForURL(/\/(accueil|projets)$/);
const ouvrirPlanche = async () => {
  await page.goto(`${BASE}/sandbox`);
  await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
  await page.waitForFunction(() => !!window.fadiPlanche);
  await page.waitForTimeout(600);
};
await ouvrirPlanche();
const vue = page.locator("[data-planche-vue]");
const outil = () => page.evaluate(() => window.fadiPlanche.outil());
const recentesListe = () => page.locator("[data-outils-recente]").evaluateAll((l) => l.map((e) => e.getAttribute("data-outils-recente")));
const ouvrirLoupe = async () => {
  await page.locator("[data-planche-recherche]").first().click();
  await page.locator("[data-planche-outils-liste]").waitFor();
};
const fermerLoupe = async () => {
  await page.keyboard.press("Escape");
  await page.locator("[data-planche-outils-liste]").waitFor({ state: "detached" });
};
const recentesServeur = () => page.evaluate(async () => (await (await fetch("/sandbox/preferences", { credentials: "include" })).json()).recentes);

// --- Compte neuf : aucune récente ----------------------------------------------------------------------------------------
check("API du compte neuf : récentes vides", JSON.stringify(await recentesServeur()) === "[]");
await ouvrirLoupe();
check("compte neuf : pas de groupe « Récentes »", (await page.locator("[data-outils-groupe='recentes']").count()) === 0);
await fermerLoupe();

// --- Outils au clavier (Rectangle, Ligne, Rectangle, Pousser/Tirer, Sélection), puis une commande (Versions et jalons) ----
for (const touche of ["r", "l", "r", "p"]) {
  await vue.focus();
  await page.keyboard.press(touche);
  await page.waitForTimeout(150);
}
await page.keyboard.press("Space");
await page.waitForTimeout(150);
check("outil Sélection repris", (await outil()) === "selection", await outil());
await vue.focus();
await page.keyboard.press("Control+Shift+Space");
await page.keyboard.press("v");
const attendues = ["commande:versions", "outil:pousser-tirer", "outil:rectangle", "outil:ligne"];
await attendreDansLaPage(page, async (liste) => {
  const reponse = await fetch("/sandbox/preferences", { credentials: "include" });
  return reponse.ok && JSON.stringify((await reponse.json()).recentes) === JSON.stringify(liste);
}, attendues, { timeout: 10000 });
check("récentes enregistrées sur le compte, la plus récente d'abord, sans doublon ni Sélection", JSON.stringify(await recentesServeur()) === JSON.stringify(attendues), JSON.stringify(await recentesServeur()));
await page.keyboard.press("Escape");

// Un navigateur antérieur à F20 envoie le même PUT sans « recentes » : la valeur persistée doit survivre.
const ancienneEcriture = await page.evaluate(async () => {
  const donnees = await (await fetch("/sandbox/preferences", { credentials: "include" })).json();
  const { profil, barrePersonnelle, favoris, regroupements, extensions, scripts } = donnees;
  const r = await fetch("/sandbox/preferences", {
    credentials: "include", method: "PUT", headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify({ profil, barrePersonnelle, favoris, regroupements, extensions, scripts }),
  });
  return { statut: r.status, recentes: (await r.json()).recentes };
});
check("un PUT historique sans le champ préserve les récentes", ancienneEcriture.statut === 200 && JSON.stringify(ancienneEcriture.recentes) === JSON.stringify(attendues) && JSON.stringify(await recentesServeur()) === JSON.stringify(attendues), String(ancienneEcriture.statut));

// --- Liste Outils (loupe), champ vide ----------------------------------------------------------------------------------
await ouvrirLoupe();
const groupe = page.locator("[data-outils-groupe='recentes']");
check("groupe « Récentes » en tête de la liste", (await page.locator(".planche-outils-arbre > [data-outils-groupe]").first().getAttribute("data-outils-groupe")) === "recentes");
check("ordre des récentes dans la liste", JSON.stringify(await recentesListe()) === JSON.stringify(attendues), JSON.stringify(await recentesListe()));
check("titre du groupe", ((await groupe.locator(".planche-outils-famille").textContent()) ?? "").includes("Récentes"));
await page.screenshot({ path: `${OUT}/1-recentes-ordinateur.png` });
await page.locator("[data-outils-recherche]").fill("rect");
await page.waitForTimeout(150);
check("dès qu'on tape, le groupe s'efface et la recherche reprend", (await groupe.count()) === 0 && (await page.locator("[data-outils-outil='rectangle']").count()) > 0);
await page.locator("[data-outils-recherche]").fill("");
await page.locator("[data-outils-recente='outil:ligne']").click();
await page.waitForTimeout(200);
check("un clic sur une récente reprend l'outil", (await outil()) === "ligne", await outil());
await page.keyboard.press("Escape");
await page.keyboard.press("Space");

// --- Rechargement : relues depuis le compte ------------------------------------------------------------------------------
await ouvrirPlanche();
await ouvrirLoupe();
check("après rechargement, les récentes reviennent du compte", (await recentesListe())[0] === "outil:ligne", JSON.stringify(await recentesListe()));
await fermerLoupe();

// --- Menu par familles : Récentes à l'ouverture, flèches et Entrée -------------------------------------------------------
await vue.focus();
await page.keyboard.press("Control+Shift+Space");
const encadre = page.locator("[data-planche-deux-temps]");
await encadre.waitFor();
const dt = await page.locator("[data-planche-deux-temps-recente]").evaluateAll((l) => l.map((e) => e.getAttribute("data-planche-deux-temps-recente")));
check("encadré : 4 récentes en tête", dt.length === 4 && dt[0] === "outil:ligne", JSON.stringify(dt));
check("encadré : famille Maj+L Collaboration affichée", (await page.locator("[data-planche-deux-temps-porte='collaboration']").count()) === 1);
await page.screenshot({ path: `${OUT}/2-menu-par-familles.png` });
await page.keyboard.press("ArrowDown");
await page.keyboard.press("ArrowDown");
await page.keyboard.press("ArrowDown");
check("flèches : la troisième est choisie", (await page.locator("[data-planche-deux-temps-recente].est-choisi").getAttribute("data-planche-deux-temps-recente")) === dt[2]);
await page.keyboard.press("Enter");
await page.waitForTimeout(200);
check("Entrée lance la récente choisie", (await outil()) === dt[2].slice(6), `${await outil()} / ${dt[2]}`);

// --- Répéter : Déplacer, Sélection, puis Ctrl+Maj+Espace, Maj+L, R ------------------------------------------------------
await vue.focus();
await page.keyboard.press("Escape");
await page.keyboard.press("m");
await page.waitForTimeout(150);
await page.keyboard.press("Space");
await page.waitForTimeout(150);
check("retour à Sélection avant de répéter", (await outil()) === "selection");
await page.keyboard.press("Control+Shift+Space");
await page.keyboard.press("Shift+L");
const repeter = page.locator("[data-planche-deux-temps-commande='repeter-commande']");
await repeter.waitFor();
check("porte Collaboration : R Répéter la dernière commande (Déplacer)", /R\s*Répéter la dernière commande\s*\(Déplacer\)/.test((await repeter.textContent()) ?? ""), (await repeter.textContent()) ?? "");
await page.screenshot({ path: `${OUT}/3-porte-collaboration.png` });
await page.keyboard.press("r");
await page.waitForTimeout(250);
check("Répéter reprend Déplacer", (await outil()) === "deplacer", await outil());
const message = (await page.locator("[data-planche-message]").textContent().catch(() => "")) ?? "";
check("la barre d'état dit ce qui a été répété", message.includes("Répété : Déplacer"), message);

// --- Barre d'opérations et raccourci refusé -------------------------------------------------------------------------------
const boutonRepeter = page.locator('[data-planche-commande="repeter-commande"]');
check("ordinateur : bouton Répéter nommé dans la barre d'opérations", (await boutonRepeter.count()) === 1 && (await boutonRepeter.textContent())?.includes("Répéter"));
await vue.focus();
await page.keyboard.press("Space");
await page.keyboard.press("Control+g");
await boutonRepeter.click();
check("Ctrl+G sans sélection ne remplace pas la commande à répéter", (await outil()) === "deplacer", await outil());
check("Ctrl+G refusé et Répéter ne sont pas dans les récentes", !(await recentesServeur()).some((c) => c === "commande:groupe" || c === "commande:repeter-commande"));

// --- Téléphone ----------------------------------------------------------------------------------------------------------
await page.setViewportSize({ width: 390, height: 844 });
await ouvrirPlanche();
await ouvrirLoupe();
check("téléphone : groupe « Récentes » dans la liste de la loupe", (await recentesListe())[0] === "outil:deplacer", JSON.stringify(await recentesListe()));
await page.screenshot({ path: `${OUT}/4-recentes-telephone.png` });

// La barre contextuelle du téléphone doit enregistrer un vrai Grouper, pas le dernier outil.
await fermerLoupe();
check("téléphone : bouton Répéter nommé dans la barre d'opérations", (await boutonRepeter.count()) === 1 && (await boutonRepeter.textContent())?.includes("Répéter"));
// Préparer la géométrie au bureau : à 390 px, le volet mobile peut recouvrir ces coordonnées.
await page.setViewportSize({ width: 1440, height: 900 });
await page.locator("[data-planche-bandeau-actions]").waitFor();
await vue.focus();
await page.keyboard.press("r");
const origine = await page.evaluate(() => window.fadiPlanche.versEcran({ x: 0, y: 0, z: 0 }));
const coin = await page.evaluate(() => window.fadiPlanche.versEcran({ x: 2, y: 2, z: 0 }));
const toile = page.locator("[data-planche-vue] canvas").first();
await toile.click({ position: origine });
await toile.click({ position: coin });
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().racine.faces).length > 0);
await page.setViewportSize({ width: 390, height: 844 });
await page.locator(".barre-actions [data-planche-commande='groupe']").waitFor();
await vue.focus();
await page.keyboard.press("m");
await page.keyboard.press("Space");
await page.keyboard.press("Control+a");
const boutonGroupe = page.locator('[data-planche-commande="groupe"]');
await boutonGroupe.click();
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().racine.occurrences).length === 1);
await attendreDansLaPage(page, async () => ((await (await fetch("/sandbox/preferences", { credentials: "include" })).json()).recentes ?? [])[0] === "commande:groupe");
const apresGroupe = await recentesServeur();
check("barre contextuelle : Grouper devient la première récente, une seule fois", apresGroupe[0] === "commande:groupe" && apresGroupe.filter((c) => c === "commande:groupe").length === 1);
await ouvrirLoupe();
check("Grouper est visible dans le groupe Récentes", (await recentesListe())[0] === "commande:groupe");
await fermerLoupe();

check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
await browser.close();
console.log(echecs === 0 ? "Recette « Récentes et Répéter » : tout est vert." : `Recette « Récentes et Répéter » : ${echecs} échec(s).`);
process.exit(echecs === 0 ? 0 : 1);
