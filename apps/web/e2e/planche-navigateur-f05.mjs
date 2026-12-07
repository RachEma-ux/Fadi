/** Planche réelle, témoin F05.2 (données synthétiques sous un compte de recette). BASE_URL=http://localhost:3001 node apps/web/e2e/planche-navigateur-f05.mjs */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { tsImport } from "tsx/esm/api";
import { inscrireAvecContexte } from "./lib-inscription.mjs";

const base = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const sortie = process.env.OUT ?? "atelier-captures/planche-navigateur-f05";
mkdirSync(sortie, { recursive: true });
const M = await tsImport("@parcours/sandbox-planche-model", import.meta.url);
const v = M.v3;
const surface = (m, x, y) => M.ajouterRectangle(m, v(x, y, 0), v(2, 0, 0), v(0, 1, 0)).modele;
const grouperSurface = (m, nom) => M.grouper(m, [...Object.keys(m.racine.faces), ...Object.keys(m.racine.aretes)], { nom });
const o = grouperSurface(surface(M.modeleVide(), 1, 2), "Établi");
const p = M.grouper(o.modele, [o.occurrence], { nom: "RDC" });
const g = M.grouper(p.modele, [p.occurrence], { nom: "Bâtiment" });
const enfant = grouperSurface(surface(g.modele, 8, 2), "Assise");
const interieur = M.grouper(enfant.modele, [enfant.occurrence], { nom: "Intérieur" });
const partage = M.grouper(interieur.modele, [interieur.occurrence], { nom: "Module", genre: "composant" });
const avecCopie = M.copier(partage.modele, [partage.occurrence], v(6, 0, 0)).modele;
const deuxieme = Object.keys(avecCopie.racine.occurrences).find((id) => id !== partage.occurrence && id !== g.occurrence);
assert.ok(deuxieme);
const baseBalise = M.modifierAnnotations(avecCopie, (a) => {
  a.balises.structure = { id: "structure", nom: "Structure", couleur: "#d06022", visible: true };
}).modele;
const balise = M.baliserOccurrences(baseBalise, [o.occurrence], "structure", { dans: p.occurrence }).modele;
const modele = M.lireModelePlanche(JSON.parse(JSON.stringify(balise)));
assert.ok(modele);

const navigateur = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
const c = await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: "fr-CH" });
const erreurs = [];
const check = (nom, ok) => { assert.ok(ok, nom); console.log(`✓ ${nom}`); };
try {
  const id = `recette-f05-${randomUUID().slice(0, 8)}`;
  const compte = await inscrireAvecContexte(c.request, base, { email: `recette-f05-${randomUUID()}@example.com`, password: randomUUID() });
  assert.equal(compte.status, 201);
  const r = await c.request.put(`${base}/sandbox/planches/${id}`, { headers: { origin: base }, data: { nom: "Témoin F05.2", modele, versionBase: 0, operations: [] } });
  assert.equal(r.status(), 200, await r.text());
  const page = await c.newPage();
  page.setDefaultTimeout(15000);
  page.on("pageerror", (e) => erreurs.push(e.message));
  await page.goto(base + "/sandbox");
  const vue = page.locator("[data-planche-vue]");
  await vue.locator("canvas").first().waitFor({ timeout: 60000 });
  await page.locator("[data-planche-menu-ouvrir]").click();
  await page.locator("[data-planche-menu-item='ouvrir']").click();
  await page.locator(`[data-planche-ouvrir-compte='${id}']`).click();
  await page.waitForFunction(id => !!window.fadiPlanche?.modele().racine.occurrences[id], g.occurrence);
  const pas = () => page.evaluate(() => window.fadiPlanche.pas());
  const contenu = () => page.evaluate(() => JSON.stringify(window.fadiPlanche.modele()));
  const selection = () => page.evaluate(() => window.fadiPlanche.selection());
  const faces = () => page.evaluate(() => window.fadiPlanche.facesRendues());
  const pasInit = await pas();
  const contenuInit = await contenu();
  const ligne = (...ids) => page.locator("[data-planche-navigateur-objet]").and(page.locator(`[data-planche-navigateur-chemin='${JSON.stringify(ids)}']`));
  const boutonMenu = (...ids) => ligne(...ids).locator("[data-planche-navigateur-menu-bouton]");
  const action = (nom) => page.locator(`[data-planche-navigateur-action='${nom}']`);
  const menu = page.locator("[data-planche-navigateur-menu]");

  // F2 est l'accès natif au Navigateur ; annuler le champ préserve chaque octet du témoin.
  await page.evaluate(id => window.fadiPlanche.choisir([id]), g.occurrence);
  await vue.focus();
  await page.keyboard.press("F2");
  await page.locator("[data-planche-navigateur-nom]").press("Escape");
  const panneau = page.locator("[data-planche-navigateur]");
  const recherche = panneau.getByRole("textbox", { name: "Rechercher un objet…" });
  await panneau.locator("[data-planche-navigateur-filtres]").click();
  await recherche.fill("ETABLI");
  await panneau.locator("[data-planche-navigateur-filtre='genre']").selectOption("groupe");
  await panneau.locator("[data-planche-navigateur-filtre='balise']").selectOption("structure");
  await panneau.locator("[data-planche-navigateur-filtre='visibilite']").selectOption("visible");
  await panneau.locator("[data-planche-navigateur-filtre='verrou']").selectOption("libre");
  const chemin = [g.occurrence, p.occurrence, o.occurrence];
  const rang = ligne(...chemin);
  await rang.waitFor();
  check("filtres combinés ET, texte sans accent, 1 résultat avec deux parents atténués",
    (await panneau.getByRole("status").textContent()).includes("1")
    && await ligne(g.occurrence).getAttribute("data-planche-navigateur-correspond") === "false"
    && await ligne(g.occurrence,p.occurrence).getAttribute("data-planche-navigateur-correspond") === "false");
  const pastille = rang.locator("[data-planche-navigateur-balise='structure']");
  check("balise nommée et pastille de couleur native", (await pastille.textContent()).trim() === "Structure"
    && await pastille.locator("span").evaluate((e) => getComputedStyle(e).backgroundColor) === "rgb(208, 96, 34)");
  check("sélection exclue annoncée, aucun changement de dessin", await panneau.getByText("Sélection hors filtres").count() === 1 && await contenu() === contenuInit);
  await panneau.locator("[data-planche-navigateur-filtre='verrou']").selectOption("verrouille");
  check("combinaison incompatible : pas de faux résultat", await rang.count() === 0 && (await panneau.getByRole("status").textContent()).includes("0"));
  await panneau.locator("[data-planche-navigateur-effacer-filtres]").click();
  check("effacer les filtres restitue les dépliages manuels (ici aucun)", await rang.count() === 0);

  // Ouvrir le contexte de la seconde occurrence puis sélectionner son enfant : suivi par chemin exact.
  await ligne(deuxieme).locator(".planche-ligne-choix").dblclick();
  await page.waitForFunction(id => window.fadiPlanche.dans() === id, deuxieme);
  await page.evaluate(id => window.fadiPlanche.choisir([id]), interieur.occurrence);
  await ligne(deuxieme, interieur.occurrence).waitFor();
  check("suivi ouvre uniquement la deuxième instance partageant l'identifiant intérieur",
    await ligne(deuxieme, interieur.occurrence).getAttribute("aria-selected") === "true" && await ligne(partage.occurrence, interieur.occurrence).count() === 0);
  await ligne(deuxieme, interieur.occurrence).locator(".planche-deplier").click();
  const partageChemin = [deuxieme, interieur.occurrence, enfant.occurrence];
  await boutonMenu(...partageChemin).focus();
  await page.keyboard.press("Shift+F10");
  await menu.waitFor();
  check("menu de ligne séparé, sans changer la sélection ou le contexte", await page.locator("[data-planche-menu-contextuel]").count() === 0
    && JSON.stringify(await selection()) === JSON.stringify([interieur.occurrence]));
  check("remonter dans un contexte partagé est désactivé avec motif", await action("remonter").getAttribute("aria-disabled") === "true" && (await action("remonter").textContent()).includes("partagé"));
  await page.keyboard.press("ArrowDown");
  check("navigation clavier de Cibler à Renommer", await action("renommer").evaluate((b) => b === b.ownerDocument.activeElement));
  await page.keyboard.press("Escape");
  check("Échap rend le focus au déclencheur", await menu.count() === 0 && await boutonMenu(...partageChemin).evaluate((b) => b === b.ownerDocument.activeElement));
  check("ouverture et refus sans mutation ni nouveau pas", await contenu() === contenuInit && await pas() === pasInit);

  // Objet privé imbriqué : remonter par O-4 vers le grand-parent, un seul pas, mêmes sommets monde.
  await panneau.locator("[data-planche-navigateur-racine] > button").click();
  await ligne(g.occurrence).locator(".planche-deplier").click();
  await ligne(g.occurrence,p.occurrence).locator(".planche-deplier").click();
  const monde = async () => Array.from(M.matriceMonde(JSON.parse(await contenu()),o.occurrence)).map((x) => x.toFixed(8)).join(",");
  const mondeAvant = await monde();
  await boutonMenu(...chemin).click();
  await action("remonter").click();
  await ligne(g.occurrence,o.occurrence).waitFor();
  check("remonter vers grand-parent, sans déplacement monde et en un pas", await monde() === mondeAvant && await pas() === pasInit + 1 && await ligne(...chemin).count() === 0);
  await vue.focus();
  await page.keyboard.press("Control+z");
  await rang.waitFor();
  check("Annuler restaure chemin et modèle à l'identique", await contenu() === contenuInit && await pas() === pasInit);

  // O-5 par ligne sans modifier le choix du canevas.
  const avantFaces = await faces();
  await ligne(g.occurrence).locator(".planche-ligne-choix").click();
  await boutonMenu(...chemin).click();
  await action("isoler").click();
  await page.locator("[data-planche-isolement]").waitFor();
  await page.waitForFunction(() => window.fadiPlanche.facesRendues() === 1);
  check("Isoler vise la ligne et conserve le choix canevas, modèle et pas", avantFaces >= 3 && await faces() === 1
    && JSON.stringify(await selection()) === JSON.stringify([g.occurrence]) && await contenu() === contenuInit && await pas() === pasInit);
  await boutonMenu(...chemin).click();
  check("même menu propose Quitter l’isolement", (await action("isoler").textContent()).includes("Quitter"));
  await action("isoler").click();
  await page.locator("[data-planche-isolement]").waitFor({ state: "detached" });
  await page.waitForFunction((n) => window.fadiPlanche.facesRendues() === n, avantFaces);
  check("restauration native de la vue, ni écriture ni pas d’historique", await contenu() === contenuInit && await pas() === pasInit);
  await boutonMenu(g.occurrence).click();
  check("objet racine : Remonter refusé avec motif", (await action("remonter").textContent()).includes("racine") && await action("remonter").getAttribute("aria-disabled") === "true");
  await page.keyboard.press("Escape");

  // Régression O-4 : même zone centrale du DnD, sans déplacer la pose monde.
  await rang.dragTo(panneau.locator("[data-planche-navigateur-racine]"));
  await ligne(o.occurrence).waitFor();
  check("glisser vers la racine O-4 reste opérationnel, pose monde préservée", await monde() === mondeAvant && await pas() === pasInit + 1);
  check("zéro erreur JavaScript", erreurs.length === 0);
  await page.screenshot({ path: `${sortie}/f05-navigateur.png` });
  // Le menu et les filtres sont réellement relus en anglais, à largeur téléphone.
  await page.evaluate(() => localStorage.setItem("fadi.langue", "en"));
  await page.setViewportSize({ width: 390, height: 830 });
  await page.reload();
  await page.waitForFunction(() => document.documentElement.lang === "en" && !!window.fadiPlanche?.modele());
  await page.evaluate(id => window.fadiPlanche.choisir([id]), g.occurrence);
  await vue.focus();
  await page.keyboard.press("F2");
  await page.locator("[data-planche-navigateur-nom]").press("Escape");
  await panneau.getByRole("button", { name: "Filters" }).click();
  check("anglais réel : filtres et texte de recherche traduits", await panneau.getByRole("textbox", { name: "Search an object…" }).count() === 1
    && await panneau.getByLabel("Visibility").count() === 1 && await panneau.getByText("Clear filters", { exact: true }).count() === 1);
  await boutonMenu(g.occurrence).click();
  const remonter = action("remonter");
  // Le menu se place après son premier rendu (mesure puis bornage) : attendre que la boîte bornée tienne, 3 s au plus,
  // plutôt que de la mesurer à l'instant de l'ouverture (rouge intermittent observé à l'intégration, 1 fois sur 3).
  const borneStable = async (loc, f) => {
    for (const fin = Date.now() + 3000; ;) {
      if (await loc.evaluate(f)) return true;
      if (Date.now() > fin) return false;
      await page.waitForTimeout(100);
    }
  };
  check("menu anglais sur écran de 390 px : action, raison et boîte bornée", (await remonter.textContent()).includes("Move up one level")
    && (await remonter.textContent()).includes("already at the root")
    && await borneStable(menu, (el) => {
      const rect = el.getBoundingClientRect(), doc = el.ownerDocument;
      const horizon = doc.querySelector("[data-fd-barre-bas]")?.getBoundingClientRect().top ?? doc.defaultView.innerHeight;
      const derniere = el.querySelector("[role=menuitem]:last-child[data-planche-navigateur-action=supprimer]");
      return rect.left >= 7 && rect.right <= doc.defaultView.innerWidth - 7 && rect.bottom <= horizon - 7
        && (derniere?.getBoundingClientRect().bottom ?? Infinity) <= horizon - 7;
    }));
  check("aucune erreur JavaScript après la bascule anglaise", erreurs.length === 0);
  await page.screenshot({ path: `${sortie}/f05-navigateur-en-mobile.png` });

} finally {
  await c.close();
  await navigateur.close();
}
