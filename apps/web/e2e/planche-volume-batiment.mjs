/**
 * Recette « Volume vers bâtiment » de la Planche (cas 4 du catalogue des extensions, lot C1, suite point 5a : D4-F5-023 ;
 * maquette `cas-4/maquettes/c1-suite-5a-volume.png`) :
 * - un volume d'esquisse OBJ (emprise 10 × 8 m tirée de 8,40 m) importé, sélectionné ;
 * - la commande (Ctrl+Maj+Espace, Maj+B, W) ouvre le panneau ; aperçu sans rien modifier : 3 étages R, R+1, R+2 aux
 *   altitudes 0,00 / 2,80 / 5,60, 4 murs chacun, 240 m² indicatifs ;
 * - réglage illisible : refusé, dit, « Créer » grisé ;
 * - « Créer » en un pas par étage : 3 niveaux, 3 dalles, 12 murs rattachés ; Annuler retire le dernier niveau ;
 * - nouvelle création à 4,20 m / 0,31 m avec un poteau en plan attribué à R+1 et un autre contour hors emprise ;
 * - rapport lisible avant/après, solide IfcColumn sans modifier le tracé, deux Annuler/Rétablir et niveau voisin intact ;
 * - aucune erreur JavaScript. Captures dans OUT.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-volume-batiment node apps/web/e2e/planche-volume-batiment.mjs
 */
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-volume-batiment";
mkdirSync(OUT, { recursive: true });
let echecs = 0;
const check = (nom, ok, detail = "") => {
  console.log(`${ok ? "✓" : "✗"} ${nom}${detail ? ` — ${detail}` : ""}`);
  if (!ok) echecs++;
};

/** Volume d'esquisse : boîte de 10 × 8 × 8,40 m, six faces quadrangulaires (valeurs de recette). */
const volumeObj = () =>
  Buffer.from(["v 0 0 0", "v 10 0 0", "v 10 8 0", "v 0 8 0", "v 0 0 8.4", "v 10 0 8.4", "v 10 8 8.4", "v 0 8 8.4", "f 1 4 3 2", "f 5 6 7 8", "f 1 2 6 5", "f 2 3 7 6", "f 3 4 8 7", "f 4 1 5 8"].join("\n") + "\n");

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, locale: "fr-CH" });
const page = await context.newPage();
// Écouteur posé à la création de la page : le sélecteur de fichier ouvert sous charge n'échappe pas à la recette (#606).
page.on("filechooser", () => {});
page.setDefaultTimeout(30000);
const erreurs = [];
page.on("pageerror", (e) => erreurs.push(e.message));
await inscrireDansLaPage(page, `volume-${Date.now()}@example.com`, "planche-volume-batiment-ci-123", BASE);
await page.waitForURL(/\/(accueil|projets)$/);
await page.goto(`${BASE}/sandbox`, { waitUntil: "domcontentloaded" });
await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
await page.waitForFunction(() => !!window.fadiPlanche);
await page.locator('[data-planche-brouillon][data-sauvegarde="enregistre"]').waitFor({ state: "attached", timeout: 60000 });


const modele = () => page.evaluate(() => window.fadiPlanche.modele());
const pas = () => page.evaluate(() => window.fadiPlanche.pas());
const vue = page.locator("[data-planche-vue]");
const panneau = page.locator("[data-planche-volume]");
const compter = (m) => ({ niveaux: Object.keys(m.annotations?.niveaux ?? {}).length, dalles: Object.keys(m.annotations?.dalles ?? {}).length, murs: Object.keys(m.annotations?.murs ?? {}).length });

// --- Import de l'esquisse et des contours via la vraie commande OBJ ---------------------------------------------------
async function importerObj(nom, buffer, nombre) {
  await page.locator("[data-planche-menu-ouvrir]").click();
  if (!(await page.locator("[data-planche-importer='obj']").isVisible().catch(() => false))) {
    await page.locator("[data-planche-menu-item='importer']").click();
  }
  const choix = page.waitForEvent("filechooser");
  await page.locator("[data-planche-importer='obj']").click();
  await (await choix).setFiles({ name: nom, mimeType: "text/plain", buffer });
  await page.waitForFunction((n) => Object.keys(window.fadiPlanche.modele().racine.occurrences).length === n
    && !document.querySelector("[data-planche-import-cours]"), nombre, { timeout: 25000 }).catch(async (e) => {
    const etat = await page.locator("[data-planche-etat]").textContent().catch(() => "");
    const total = Object.keys((await modele()).racine.occurrences).length;
    await page.screenshot({ path: `${OUT}/import-echec.png` });
    throw new Error(`Import OBJ ${nom} : attendu ${nombre}, obtenu ${total} ; ${etat} ; JS : ${erreurs.join(" | ")}`, { cause: e });
  });
}
const planObj = (x, y) => Buffer.from([
  `v ${x} ${y} 0`, `v ${x + 0.5} ${y} 0`, `v ${x + 0.5} ${y + 0.8} 0`, `v ${x} ${y + 0.8} 0`, "f 1 2 3 4",
].join("\n") + "\n");
await importerObj("esquisse.obj", volumeObj(), 1);
const m0 = await modele();
const occ = Object.keys(m0.racine.occurrences)[0];
const pas0 = await pas();
check("volume importé : un objet de six faces", !!occ && Object.keys(m0.definitions[m0.racine.occurrences[occ].definition].contenu.faces).length === 6);
await page.locator("[data-planche-cadrer]").first().click();
await page.waitForFunction(() => window.fadiPlanche.facesRendues() === 6);

// --- Commande : Ctrl+Maj+Espace, Maj+B, W ----------------------------------------------------------------------------
async function ouvrirVolume() {
  await page.evaluate((ids) => window.fadiPlanche.choisir(ids), [occ]);
  await vue.focus();
  await page.keyboard.press("Control+Shift+Space");
  await page.locator("[data-planche-deux-temps]").waitFor();
  await page.keyboard.press("Shift+B");
  await page.locator("[data-planche-deux-temps-commande='volume-batiment']").waitFor();
  await page.keyboard.press("w");
  await panneau.waitFor();
}
await ouvrirVolume();
check("la commande ouvre le panneau « Volume vers bâtiment »", (await page.evaluate(() => window.fadiPlanche.panneau())) === "volume-batiment");
const saisie = (cle) => panneau.locator(`[data-planche-volume-saisie='${cle}']`);
check("hauteur et épaisseur de dalle à renseigner, Créer est désactivé",
  (await saisie("hauteur").inputValue()) === "" && (await saisie("dalles").inputValue()) === "" &&
  (await panneau.locator("[data-planche-volume-creer]").isDisabled()));
check("autres valeurs conservées : murs 0,20 m à l'intérieur, niveau R au pied du volume",
  (await saisie("murs").inputValue()) === "0,20" && (await panneau.locator("[data-planche-volume-cote]").inputValue()) === "interieur" &&
  (await saisie("nom").inputValue()) === "R" && (await saisie("altitude").inputValue()) === "0,00");
await saisie("hauteur").fill("2,80");
await saisie("dalles").fill("0,20");
await page.waitForSelector("[data-planche-volume='pret']");
const lignes = await panneau.locator("[data-planche-volume-niveau]").evaluateAll((l) => l.map((x) => [x.getAttribute("data-planche-volume-niveau"), Number(x.getAttribute("data-altitude")), x.querySelectorAll("td")[2]?.textContent]));
check("aperçu : R, R+1, R+2 à 0 / 2,8 / 5,6 m, 4 murs chacun", JSON.stringify(lignes) === JSON.stringify([["R", 0, "4"], ["R+1", 2.8, "4"], ["R+2", 5.6, "4"]]), JSON.stringify(lignes));
const total = Number(await panneau.locator("[data-planche-volume-total]").getAttribute("data-planche-volume-total"));
check("total : 240 m² indicatifs, 12 murs", Math.abs(total - 240) < 1e-6 && /indicatif/.test((await panneau.locator("[data-planche-volume-total]").textContent()) ?? ""), String(total));
check("note : 8,40 m = 3 étages de 2,80 m", /8,40 m = 3 étages de 2,80 m/.test((await panneau.locator("[data-planche-volume-note]").textContent()) ?? ""));
// Tout se lit sans défiler de côté, au bureau comme au téléphone ; le raccourci se lit au survol de l'en-tête.
for (const width of [1440, 390]) {
  await page.setViewportSize({ width, height: 900 });
  const vue = await panneau.evaluate((n, ligne) => {
    const corps = n.closest(".canevas-panneau-corps"), cadre = corps.getBoundingClientRect();
    const hors = [...n.querySelectorAll(ligne)].filter((c) => { const r = c.getBoundingClientRect(); return r.width > 0 && (r.right > cadre.right + 1 || r.left < cadre.left - 1); });
    return { defile: n.scrollWidth - n.clientWidth > 1 || corps.scrollWidth - corps.clientWidth > 1, hors: hors.map((c) => c.textContent) };
  }, ".planche-table-blocs :is(tr, td)");
  check(`${width} : « Volume vers bâtiment » tient dans le panneau, sans défilement de côté`, !vue.defile && vue.hors.length === 0, JSON.stringify(vue));
  await panneau.locator("[data-planche-volume-niveau]").first().scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${OUT}/volume-panneau-${width}.png` });
}
await page.setViewportSize({ width: 1440, height: 900 });
const tete = page.locator("[data-planche-panneau] > .canevas-panneau-tete");
check("raccourci : au survol de l'en-tête, absent du titre", Boolean(await tete.getAttribute("title")) && (await tete.locator("[data-planche-panneau-raccourci]").count()) === 0);
check("aperçu : rien n'est modifié", (await pas()) === pas0 && compter(await modele()).niveaux === 0);
await page.screenshot({ path: `${OUT}/volume-apercu.png` });

// --- Refus : réglage illisible ------------------------------------------------------------------------------------------
await saisie("hauteur").fill("0");
await page.waitForSelector("[data-planche-volume='refuse'] [data-planche-volume-erreur]");
check("hauteur 0 : refusé, dit, « Créer » grisé", /Réglage illisible/.test((await panneau.locator("[data-planche-volume-erreur]").textContent()) ?? "") && (await panneau.locator("[data-planche-volume-creer]").isDisabled()));
await saisie("hauteur").fill("2,80");
await page.waitForSelector("[data-planche-volume='pret']");

// --- Créer ---------------------------------------------------------------------------------------------------------------
await panneau.locator("[data-planche-volume-creer]").click();
await page.waitForFunction((p) => window.fadiPlanche.pas() === p + 3, pas0);
const m1 = await modele();
const n1 = compter(m1);
const niveauxNoms = Object.values(m1.annotations?.niveaux ?? {}).map((n) => n.nom).sort();
const mursRattaches = Object.values(m1.annotations?.murs ?? {}).every((w) => !!m1.racine.occurrences[w.occurrence]?.niveau);
check("Créer : trois pas, 3 niveaux, 3 dalles, 12 murs rattachés, volume masqué, panneau fermé", n1.niveaux === 3 && n1.dalles === 3 && n1.murs === 12 && mursRattaches && JSON.stringify(niveauxNoms) === JSON.stringify(["R", "R+1", "R+2"]) && m1.racine.occurrences[occ]?.masquee === true && (await page.evaluate(() => window.fadiPlanche.panneau())) === null, JSON.stringify(n1));
check("message : niveaux, dalles et murs créés", /3 niveaux \(R à R\+2\), 3 dalles et 12 murs créés/.test((await page.locator("[data-planche-etat]").first().textContent()) ?? ""));
await page.screenshot({ path: `${OUT}/volume-cree.png` });
async function historique(touche, cible) {
  await vue.focus();
  await page.keyboard.press(touche);
  await page.waitForFunction((p) => window.fadiPlanche.pas() === p, cible);
}
const etatSans = (m) => {
  const n = compter(m);
  return n.niveaux === 0 && n.dalles === 0 && n.murs === 0 && !m.racine.occurrences[occ]?.masquee;
};
await historique("Control+Z", pas0 + 2);
const m2 = await modele();
check("Annuler une fois : R+2 retiré avec sa dalle et ses quatre murs, esquisse visible",
  compter(m2).niveaux === 2 && compter(m2).dalles === 2 && compter(m2).murs === 8 && !m2.racine.occurrences[occ]?.masquee);
await historique("Control+Z", pas0 + 1);
await historique("Control+Z", pas0);
check("Annuler jusqu’au début : le volume revient seul, visible", etatSans(await modele()) && Object.keys((await modele()).racine.occurrences).length === 1);

// --- Paramètres saisis, sources explicites et rapport -----------------------------------------------------------------
await importerObj("Poteaux-haut.obj", planObj(2, 2), 2);
await importerObj("Hors-emprise.obj", planObj(12, 2), 3);
const sources = Object.keys((await modele()).racine.occurrences).filter((id) => id !== occ);
const avant = await modele();
const avantSources = await pas();
await ouvrirVolume();
await saisie("hauteur").fill("4,20");
await saisie("dalles").fill("0,31");
await page.waitForFunction(() => {
  const l = document.querySelectorAll("[data-planche-volume-niveau]");
  return l.length === 2 && Number(l[1].getAttribute("data-altitude")) === 4.2;
});
const groupe = panneau.locator("[data-planche-volume-groupe]");
const etage = panneau.locator("[data-planche-volume-etage-poteaux]");
const ajouter = panneau.locator("[data-planche-volume-ajouter-source]");
await groupe.selectOption(sources[0]);
check("un groupe seul ne suffit pas : l’étage doit être explicitement affecté", await ajouter.isDisabled());
await etage.selectOption("R+1");
await ajouter.click();
await groupe.selectOption(sources[1]);
await etage.selectOption("R");
await ajouter.click();
const signal = panneau.locator("[data-planche-volume-signal='hors-emprise']");
await signal.waitFor();
await panneau.locator("details summary").click();
await panneau.locator("[data-planche-volume-apercu-etage='R+1'] [data-planche-volume-poteau]").waitFor();
check("aperçu : un poteau seulement sur R+1, le contour hors emprise est identifié sur R",
  (await panneau.locator("[data-planche-volume-niveau='R'] [data-planche-volume-nb-poteaux]").textContent()) === "0" &&
  (await panneau.locator("[data-planche-volume-niveau='R+1'] [data-planche-volume-nb-poteaux]").textContent()) === "1" &&
  (await signal.textContent()).includes(sources[1]));
check("aperçu : modèle byte à byte inchangé, aucun pas créé",
  (await pas()) === avantSources && JSON.stringify(await modele()) === JSON.stringify(avant));
await page.screenshot({ path: `${OUT}/volume-poteau-apercu.png` });
await panneau.locator("[data-planche-volume-creer]").click();
await page.waitForFunction((p) => window.fadiPlanche.pas() === p + 2, avantSources);
const specifique = await modele();
const niv = Object.values(specifique.annotations.niveaux).sort((a, b) => a.altitude - b.altitude);
const dalles = Object.values(specifique.annotations.dalles);
const murs = Object.values(specifique.annotations.murs);
const proche = (a, b) => Math.abs(a - b) < 1e-9;
const attaches = (o, n) => specifique.racine.occurrences[o.occurrence]?.niveau === n.id;
check("hauteur de 4,20 m : deux niveaux de la bonne hauteur et à la bonne altitude",
  niv.length === 2 && niv.every((n, i) => proche(n.hauteur, 4.2) && proche(n.altitude, i * 4.2)),
  JSON.stringify(niv.map((n) => [n.nom, n.altitude, n.hauteur])));
check("épaisseur de 0,31 m : une dalle par niveau, altitudes et épaisseurs réelles",
  dalles.length === 2 && niv.every((n) => dalles.filter((d) => attaches(d, n) &&
    proche(d.epaisseur, 0.31) && d.contour.every((q) => proche(q.z, n.altitude + 0.31))).length === 1));
check("quatre murs par niveau, sur chaque dalle et hauteur nette 3,89 m",
  murs.length === 8 && niv.every((n) => murs.filter((w) => attaches(w, n) &&
    proche(w.hauteur, 3.89) && w.axe.every((q) => proche(q.z, n.altitude + 0.31))).length === 4));
const poteaux = (m) => Object.values(m.racine.occurrences).filter((o) => m.definitions[o.definition]?.classeIfc?.classe === "IfcColumn");
const crees = poteaux(specifique);
const contenu = crees[0] && specifique.definitions[crees[0].definition].contenu;
const z = contenu ? Object.values(contenu.sommets).map((s) => s.position.z) : [];
check("un poteau natif IfcColumn, six faces et hauteur 3,89 m, uniquement sur R+1",
  crees.length === 1 && crees[0].niveau === niv[1]?.id && Object.keys(contenu.faces).length === 6 &&
  proche(Math.min(...z), 4.51) && proche(Math.max(...z), 8.4));
check("les groupes sources sont conservés sans modification",
  sources.every((id) => JSON.stringify(avant.racine.occurrences[id]) === JSON.stringify(specifique.racine.occurrences[id])));
await panneau.locator("[data-planche-volume-signal='hors-emprise']").waitFor();
check("le rapport après création identifie toujours le contour non converti",
  (await panneau.getAttribute("data-planche-volume")) === "fini" && (await panneau.locator("[data-planche-volume-signal='hors-emprise']").textContent()).includes(sources[1]));
await panneau.locator("button").last().click();
await historique("Control+Z", avantSources + 1);
const apresAnnulation = await modele();
check("Annuler R+1 : poteau retiré, R et ses éléments inchangés",
  poteaux(apresAnnulation).length === 0 && compter(apresAnnulation).murs === 4 &&
  JSON.stringify(apresAnnulation.annotations.niveaux[niv[0].id]) === JSON.stringify(specifique.annotations.niveaux[niv[0].id]) &&
  !apresAnnulation.racine.occurrences[occ]?.masquee);
await historique("Control+Z", avantSources);
check("Annuler R : état antérieur restauré, sources toujours présentes", JSON.stringify(await modele()) === JSON.stringify(avant));
await historique("Control+Y", avantSources + 1);
await historique("Control+Y", avantSources + 2);
check("Rétablir deux fois : même bâtiment, même poteau et esquisse de nouveau masquée", JSON.stringify(await modele()) === JSON.stringify(specifique));

check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
await browser.close();
if (echecs) {
  console.error(`${echecs} contrôle(s) en échec`);
  process.exit(1);
}
console.log("Recette volume vers bâtiment : tout est vert.");
