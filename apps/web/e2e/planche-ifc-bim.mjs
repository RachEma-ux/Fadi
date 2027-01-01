/**
 * Recette « Rubrique BIM d'Info entité » de la Planche (famille F16 BIM, lot 1, point 72 validé le 30.11.2026 ;
 * maquette `analyses/familles/F16-BIM/maquettes/f16-lot-1-rubrique-bim.png`) :
 * - un composant « Poteau » posé deux fois et un mur de 6 m percé d'une fenêtre ;
 * - Ctrl+Maj+Espace, Maj+I, C (« Classer l'objet ») ouvre Info entité sur la rubrique BIM : classe en liste fermée, type,
 *   GlobalId ; la classe et le type vont sur le composant (ses 2 occurrences changent ensemble), en un pas chacun ;
 * - le mur montre sa classe fixe (IfcWall) et ses baies ;
 * - « IFC structuré » compte les objets classés à la main ; Maj+U écrit IfcColumn avec son type (ObjectType, USERDEFINED) ;
 * - (lot 2, point 75 validé le 30.11.2026 ; maquette `f16-lot-2-proprietes.png`) propriétés en jeux nommés saisies dans la
 *   rubrique (jeu, nom, valeur, genre ; un pas par ajout ou retrait), valeur vide « non évaluée » ; « IFC structuré » compte
 *   les jeux, signale la propriété non évaluée, écrit l'IfcPropertySet partagé par les 2 occurrences et le relit ;
 * - (lot 3, point 78 ; maquette `f16-lot-3-pinceau.png`) Ctrl+Maj+Espace, Maj+I, Maj+C : pinceau de propriétés ; le Poteau
 *   prélevé peint un composant « Bloc » (classe, type et jeu, un pas) ; sur le mur, refus motivé ; case « Classe IFC et
 *   type » décochée, le jeu seul va sur le mur ; Échap relâche le modèle ;
 * - aucune erreur JavaScript. Captures dans OUT.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-ifc-bim node apps/web/e2e/planche-ifc-bim.mjs
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { chromium } from "playwright";
import { attendu } from "./lib-attente.mjs";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { pointVisiblePlanche } from "./lib-cible-planche.mjs";
import { deplierInfo } from "./lib-info-entite.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-ifc-bim";
mkdirSync(OUT, { recursive: true });
let echecs = 0;
const check = (nom, ok, detail = "") => {
  console.log(`${ok ? "✓" : "✗"} ${nom}${detail ? ` — ${detail}` : ""}`);
  if (!ok) echecs++;
};

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, locale: "fr-CH", acceptDownloads: true });
const page = await context.newPage();
page.setDefaultTimeout(30000);
const erreurs = [];
page.on("pageerror", (e) => erreurs.push(e.message));
await inscrireDansLaPage(page, `ifc-bim-${Date.now()}@example.com`, "planche-ifc-bim-ci-123", BASE);
await page.waitForURL(/\/(accueil|projets)$/);
await page.goto(`${BASE}/sandbox`);
await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
await page.waitForFunction(() => !!window.fadiPlanche);
await page.waitForTimeout(800);

const modele = () => page.evaluate(() => window.fadiPlanche.modele());
const pas = () => page.evaluate(() => window.fadiPlanche.pas());
const vue = page.locator("[data-planche-vue]");
const saisir = async (t) => {
  await page.keyboard.type(t);
  await page.keyboard.press("Enter");
  await page.waitForTimeout(150);
};
const viser = async (p) => {
  const e = await pointVisiblePlanche(page, p);
  await page.mouse.move(e.x - 6, e.y - 4, { steps: 3 });
  await page.mouse.move(e.x, e.y, { steps: 3 });
  return e;
};
const deuxTemps = async (touche) => {
  await vue.focus();
  await page.keyboard.press("Escape");
  await page.keyboard.press("Control+Shift+Space");
  await page.locator("[data-planche-deux-temps]").waitFor();
  await page.keyboard.press(touche);
  await page.waitForTimeout(80);
};
const telechargements = [];
page.on("download", (d) => telechargements.push(d));
const attendre = async (n) => {
  for (let i = 0; i < 100 && telechargements.length < n; i++) await page.waitForTimeout(100);
  return Promise.all(telechargements.splice(0, n).map(async (d) => ({ nom: d.suggestedFilename(), octets: readFileSync(await d.path()) })));
};

// --- Composant « Poteau » (boîte de 1 m), posé deux fois -----------------------------------------------------------------
const faces = () => page.evaluate(() => Object.keys(window.fadiPlanche.modele().racine.faces).length);
await vue.focus();
await page.keyboard.press("l");
await viser({ x: 10.5, y: 0.5, z: 0 });
for (const p of ["[10;0;0]", "[11;0;0]", "[11;1;0]", "[10;1;0]", "[10;0;0]"]) await saisir(p);
await page.keyboard.press("Escape");
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().racine.faces).length === 1);
await page.keyboard.press("p");
const c = await pointVisiblePlanche(page, { x: 10.5, y: 0.5, z: 0 });
await page.mouse.move(c.x, c.y, { steps: 4 });
await page.mouse.click(c.x, c.y);
await page.mouse.move(c.x, c.y - 60, { steps: 6 });
await saisir("1");
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().racine.faces).length === 6, null, { timeout: 8000 });
await page.keyboard.press("Escape");
check("une boîte de 1 m", (await faces()) === 6);
await page.evaluate(() => {
  const c = window.fadiPlanche.modele().racine;
  window.fadiPlanche.choisir([...Object.keys(c.faces), ...Object.keys(c.aretes)]);
});
await vue.focus();
await page.keyboard.press("g");
await page.locator("[data-planche-composant-nom]").fill("Poteau");
await page.locator("[data-planche-composant-creer]").click();
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().racine.occurrences).length === 1);
await vue.focus();
await page.keyboard.press("Control+c");
await page.keyboard.press("Control+v");
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().racine.occurrences).length === 2);
const [poteau] = Object.keys((await modele()).racine.occurrences);
check("composant Poteau posé deux fois", !!poteau);

// --- Mur de 6 m percé d'une fenêtre -----------------------------------------------------------------------------------------
await vue.focus();
await page.keyboard.press("Escape");
await page.keyboard.press("Control+Shift+M");
await page.locator("[data-planche-mur-barre]").waitFor();
const d = await viser({ x: 0, y: 0, z: 0 });
await page.mouse.click(d.x, d.y);
await page.mouse.move(d.x + 120, d.y, { steps: 6 });
await page.keyboard.press("ArrowRight");
await page.keyboard.type("6");
await page.keyboard.press("Enter");
await page.keyboard.press("Enter");
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.murs ?? {}).length === 1);
await page.keyboard.press("ArrowRight");
let [w] = Object.values((await modele()).annotations.murs);
await deuxTemps("Shift+B");
await page.locator("[data-planche-deux-temps-commande='outil:baie']").waitFor();
await page.keyboard.press("b");
await page.locator("[data-planche-baie-barre]").waitFor();
await viser({ x: w.axe[0].x + (w.axe[1].x - w.axe[0].x) * 0.5, y: w.axe[0].y + (w.axe[1].y - w.axe[0].y) * 0.5, z: w.axe[0].z + 2 });
await page.waitForFunction(() => !!window.fadiPlanche.etatOutil()?.cible);
await page.mouse.down();
await page.mouse.up();
await page.waitForFunction(() => (Object.values(window.fadiPlanche.modele().annotations?.murs ?? {})[0]?.baies ?? []).length === 1);
[w] = Object.values((await modele()).annotations.murs);
check("mur de 6 m percé de F1", w.baies[0]?.id === "F1", JSON.stringify(w.baies.map((b) => b.id)));
await vue.focus();
await page.keyboard.press("Escape");

// --- Maj+I, C : Info entité s'ouvre sur la rubrique BIM ---------------------------------------------------------------------
// Échap désélectionne : la sélection se fait après lui, juste avant les deux temps.
await vue.focus();
await page.keyboard.press("Escape");
await page.evaluate((id) => window.fadiPlanche.choisir([id]), poteau);
await vue.focus();
await page.keyboard.press("Control+Shift+Space");
await page.locator("[data-planche-deux-temps]").waitFor();
await page.keyboard.press("Shift+I");
await page.locator("[data-planche-deux-temps-commande='classer-objet-ifc']").waitFor();
await page.keyboard.press("c");
const rubrique = page.locator("[data-planche-info-bim]");
await rubrique.waitFor();
check("Ctrl+Maj+Espace, Maj+I, C ouvre Info entité sur la rubrique BIM", (await page.evaluate(() => window.fadiPlanche.panneau())) === "info-entite" && (await rubrique.getAttribute("data-planche-info-bim")) === "generique");
check("la commande déplie la rubrique BIM et place le clavier sur la liste", await page.evaluate(() => document.querySelector("[data-section-pliable='bim']")?.open === true && document.activeElement?.matches("[data-planche-info-bim-choix]") === true));
const titre = (await rubrique.textContent()) ?? "";
check("titre BIM et raccourci montré", titre.includes("BIM") && titre.includes("Maj+I"), titre);
const choix = page.locator("[data-planche-info-bim-choix]");
const options = await choix.locator("option").allTextContents();
check("liste fermée : générique d'abord, 8 autres classes, 4 pièces d'escalier et de rampe ; la mention des outils est en note", options.length === 13 && (await page.locator("[data-planche-info-bim-outils]").textContent()).includes("posés avec leur outil") && options[0] === "Générique (IfcBuildingElementProxy)" && options.includes("Poteau (IfcColumn)") && options.includes("Mobilier (IfcFurnishingElement)") && !options.some((o) => o.includes("IfcWall")), options.join(" | "));
const gid = (await page.locator("[data-planche-info-bim-global-id]").textContent()) ?? "";
check("GlobalId montré (22 caractères)", /^[0-9A-Za-z_$]{22}$/.test(gid), gid);
const pas0 = await pas();
await choix.selectOption("IfcColumn");
await page.waitForFunction((id) => {
  const m = window.fadiPlanche.modele();
  return m.definitions[m.racine.occurrences[id].definition].classeIfc?.classe === "IfcColumn";
}, poteau);
check("classe IfcColumn posée sur le composant, en un pas", (await pas()) === pas0 + 1);
const type = page.locator("[data-planche-info-bim-type]");
await type.fill("Poteau 30×30");
await type.press("Enter");
await page.waitForFunction((id) => {
  const m = window.fadiPlanche.modele();
  return m.definitions[m.racine.occurrences[id].definition].classeIfc?.type === "Poteau 30×30";
}, poteau);
check("type posé en un pas", (await pas()) === pas0 + 2);
const resumeBim = (await page.locator("[data-section-pliable='bim'] > summary .planche-section-resume").textContent()) ?? "";
check("résumé plié : la classe en clair, « Poteau (IfcColumn) »", resumeBim === "Poteau (IfcColumn)", resumeBim);
const note = (await page.locator("[data-planche-info-bim-composant]").textContent()) ?? "";
check("note : les 2 occurrences du composant changent ensemble", note.includes("ses 2 occurrences changent ensemble"), note);
const blocs = await page.locator("[data-planche-info-bim-proprietes] summary, [data-planche-info-bim-donnees] summary").allTextContents();
check("propriétés et données attachées repliées, « Aucune »", blocs.length === 2 && blocs.every((b) => b.includes("Aucune")), blocs.join(" | "));
const largeurs = await page.evaluate(() => {
  const r = document.querySelector("[data-planche-info-bim]");
  let p = r?.parentElement;
  while (p && p.scrollWidth <= p.clientWidth + 1 && p !== document.body) p = p.parentElement;
  const dl = r?.closest("dl");
  return { dl: dl ? [dl.scrollWidth, dl.clientWidth, dl.getBoundingClientRect().right] : null, deborde: p && p !== document.body ? [p.className, p.scrollWidth, p.clientWidth, p.getBoundingClientRect().right] : null, items: [...(dl?.children ?? [])].filter((e) => e.getBoundingClientRect().right > (dl?.getBoundingClientRect().right ?? 0) + 1).map((e) => e.outerHTML.slice(0, 80)) };
});
check("la rubrique tient dans la largeur d'Info entité (aucune ligne ne déborde)", largeurs.items.length === 0, JSON.stringify(largeurs));
await page.screenshot({ path: `${OUT}/01-rubrique-composant.png` });

// --- (Lot 2) Propriétés en jeux nommés, sur le composant ------------------------------------------------------------------------
await page.locator("[data-planche-info-bim-proprietes] summary").click();
const ajout = page.locator("[data-planche-info-bim-ajout]");
await ajout.waitFor();
const ajouterPropriete = async (jeu, nom, valeur, genre) => {
  const avant = await pas();
  await page.locator("[data-planche-info-bim-ajout-jeu]").fill(jeu);
  await page.locator("[data-planche-info-bim-ajout-nom]").fill(nom);
  await page.locator("[data-planche-info-bim-ajout-valeur]").fill(valeur);
  await page.locator("[data-planche-info-bim-ajout-genre]").selectOption(genre);
  await page.locator("[data-planche-info-bim-ajouter]").click();
  await attendu(page.waitForFunction((n) => window.fadiPlanche.pas() === n, avant + 1, { timeout: 5000 }), "ajout de la propriété enregistré dans l'historique");
  return (await pas()) === avant + 1;
};
const genres = await page.locator("[data-planche-info-bim-ajout-genre] option").allTextContents();
check("quatre genres : Texte, Nombre, Booléen (Oui / Non), Longueur (m)", genres.join("|") === "Texte|Nombre|Booléen (Oui / Non)|Longueur (m)", genres.join(" | "));
const unPas = [await ajouterPropriete("Pset_ColumnCommon", "Reference", "P-30", "texte"), await ajouterPropriete("Pset_ColumnCommon", "LoadBearing", "Oui", "booleen"), await ajouterPropriete("Pset_ColumnCommon", "FireRating", "", "texte")];
check("trois propriétés ajoutées, un pas chacune", unPas.every(Boolean), JSON.stringify(unPas));
const jeuxDef = await page.evaluate((id) => {
  const m = window.fadiPlanche.modele();
  return m.definitions[m.racine.occurrences[id].definition].proprietesIfc;
}, poteau);
check("le jeu va sur la définition du composant", JSON.stringify(jeuxDef) === JSON.stringify([{ nom: "Pset_ColumnCommon", proprietes: [{ nom: "Reference", genre: "texte", valeur: "P-30" }, { nom: "LoadBearing", genre: "booleen", valeur: true }, { nom: "FireRating", genre: "texte", valeur: null }] }]), JSON.stringify(jeuxDef));
const resumeProps = (await page.locator("[data-planche-info-bim-proprietes] summary").textContent()) ?? "";
check("résumé : 1 jeu, 3 propriétés", resumeProps.includes("1 jeu, 3 propriétés"), resumeProps);
const nonEvaluee = (await page.locator("[data-planche-info-bim-propriete='FireRating']").textContent()) ?? "";
check("valeur vide montrée « non évaluée »", nonEvaluee.includes("non évaluée"), nonEvaluee);
check("jeu marqué « saisi »", (await page.locator("[data-planche-info-bim-origine]").first().textContent())?.trim() === "saisi");
const noteJeu = (await page.locator("[data-planche-info-bim-ajout-note]").textContent()) ?? "";
check("note : les propriétés vont sur le composant (ses 2 occurrences)", noteJeu.includes("ses 2 occurrences"), noteJeu);
// Une valeur qui ne se lit pas dans le genre choisi n'est pas ajoutée.
await page.locator("[data-planche-info-bim-ajout-nom]").fill("Hauteur");
await page.locator("[data-planche-info-bim-ajout-valeur]").fill("trois");
await page.locator("[data-planche-info-bim-ajout-genre]").selectOption("longueur");
check("valeur illisible dans le genre : Ajouter reste grisé", await page.locator("[data-planche-info-bim-ajouter]").isDisabled());
await page.locator("[data-planche-info-bim-ajout-valeur]").fill("");
const pasRetrait = await pas();
await page.locator("[data-planche-info-bim-retirer='LoadBearing']").click();
await page.waitForFunction(() => document.querySelectorAll("[data-planche-info-bim-propriete]").length === 2);
check("croix : LoadBearing retirée en un pas", (await pas()) === pasRetrait + 1);
const debord2 = await page.evaluate(() => {
  const dl = document.querySelector("[data-planche-info-bim]")?.closest("dl");
  const droite = dl?.getBoundingClientRect().right ?? 0;
  return [...(dl?.querySelectorAll("[data-planche-info-bim-proprietes] *") ?? [])].filter((e) => e.getBoundingClientRect().right > droite + 1).map((e) => e.outerHTML.slice(0, 80));
});
check("les propriétés tiennent dans la largeur d'Info entité", debord2.length === 0, JSON.stringify(debord2));
await page.screenshot({ path: `${OUT}/01b-proprietes.png` });

// --- Le mur : classe fixe et baies --------------------------------------------------------------------------------------------
[w] = Object.values((await modele()).annotations.murs);
await page.evaluate((id) => window.fadiPlanche.choisir([id]), w.occurrence);
await page.waitForFunction(() => document.querySelector("[data-planche-info-bim]")?.getAttribute("data-planche-info-bim") === "mur");
const classeMur = (await page.locator("[data-planche-info-bim-classe]").textContent()) ?? "";
check("mur : IfcWall (d'après le mur, fixe), sans liste", classeMur.includes("IfcWall") && classeMur.includes("(d'après le mur, fixe)") && (await page.locator("[data-planche-info-bim-choix]").count()) === 0, classeMur);
const resumeMur = (await page.locator("[data-section-pliable='bim'] > summary .planche-section-resume").textContent()) ?? "";
check("résumé plié du mur : « Mur (IfcWall) »", resumeMur.startsWith("Mur (IfcWall"), resumeMur);
const baies = (await page.locator("[data-planche-info-bim-baies]").textContent()) ?? "";
check("baies du mur dépliées : F1 IfcWindow, 1,20 × …", baies.includes("F1") && baies.includes("IfcWindow, 1,20 ×"), baies);
await page.screenshot({ path: `${OUT}/02-rubrique-mur.png` });

// --- Sections pliées : saisie gardée au repli, ouverture retenue par genre d'objet, cases à gauche ----------------------------
const autrePoteau = Object.keys((await modele()).racine.occurrences).find((o) => o !== poteau && o !== w.occurrence);
const sectionInfo = (nom) => page.locator(`[data-planche-panneau="info-entite"] [data-section-pliable="${nom}"]`);
const ouverte = (nom) => sectionInfo(nom).evaluate((e) => e.open);
await page.evaluate((id) => window.fadiPlanche.choisir([id]), poteau);
await page.locator('[data-planche-info="composant"]').waitFor();
check("composant : Position, Niveau, Affichage et Accrochage pliés d'abord", !(await ouverte("position")) && !(await ouverte("niveau")) && !(await ouverte("affichage")) && !(await ouverte("accrochage")));
await deplierInfo(page, "position");
const axeX = page.locator("[data-planche-transformation-axe='x']");
const pasSaisie = await pas();
await axeX.fill("12,5");
await sectionInfo("position").locator("summary").click();
await page.waitForFunction(() => !document.querySelector('[data-section-pliable="position"]').open);
await sectionInfo("position").locator("summary").click();
await axeX.waitFor();
check("saisie en cours gardée quand la section se replie, rien d'écrit", (await axeX.inputValue()) === "12,5" && (await pas()) === pasSaisie);
await page.evaluate((id) => window.fadiPlanche.choisir([id]), autrePoteau);
await page.waitForFunction(() => document.querySelector("[data-planche-transformation-axe='x']")?.value !== "12,5");
check("autre objet du même genre : Position reste ouverte", await ouverte("position"));
await page.evaluate((id) => window.fadiPlanche.choisir([id]), w.occurrence);
await page.locator("[data-planche-info-mur]").waitFor({ state: "attached" });
check("autre genre : Position est pliée", !(await ouverte("position")));
await page.evaluate((id) => window.fadiPlanche.choisir([id]), poteau);
await page.locator('[data-planche-info="composant"]').waitFor();
check("retour au premier genre : Position ouverte", await ouverte("position"));
await deplierInfo(page, "affichage");
const casesAffichage = await sectionInfo("affichage").locator("label").evaluateAll((ls) => ls.map((l) => {
  const c = l.querySelector("input").getBoundingClientRect(), r = document.createRange();
  r.selectNodeContents(l.lastChild);
  const x = r.getBoundingClientRect();
  return c.right <= x.left && c.top < x.bottom && x.top < c.bottom;
}));
check("Verrouillé et Masqué : case à gauche, libellé à côté", casesAffichage.length === 2 && casesAffichage.every(Boolean), JSON.stringify(casesAffichage));

// --- IFC structuré et export ---------------------------------------------------------------------------------------------------
await deuxTemps("u");
const exp = page.locator("[data-planche-ifc]");
await exp.waitFor();
const classes = (await exp.locator("[data-planche-ifc-classes]").textContent()) ?? "";
check("IFC structuré : IfcColumn 2 objets classés à la main, plus aucun générique", classes.includes("IfcColumn2 objet(s) (classés à la main)") && !classes.includes("IfcBuildingElementProxy"), classes);
check("IFC structuré : IfcPropertySet 1 jeu sur 2 objets, dont 1 non évaluée", classes.includes("IfcPropertySet1 jeu(x) sur 2 objet(s) (2 propriété(s), dont 1 non évaluée(s))"), classes);
await deuxTemps("Shift+U");
const [ifc] = await attendre(1);
const texte = ifc ? ifc.octets.toString("utf8") : "";
if (ifc) writeFileSync(`${OUT}/${ifc.nom}`, ifc.octets);
const colonnes = texte.match(/=IFCCOLUMN\('[^']{22}',(?:#\d+|\$),'Poteau',\$,'Poteau 30\\X2\\00D7\\X0\\30',#\d+,#\d+,\$,\.USERDEFINED\.\);/g) ?? [];
check("Maj+U : 2 IfcColumn avec le type en ObjectType et USERDEFINED", colonnes.length === 2, texte.split("\n").find((l) => l.includes("IFCCOLUMN")) ?? "");
const relu = (await exp.locator("[data-planche-ifc-note]").textContent()) ?? "";
check("relu à l'identique, jeux de propriétés compris", relu.includes("Relu à l'identique") && relu.includes("1 jeu(x) de propriétés"), relu);
// (FAA-512) Les quantités du métré, deux poteaux et un mur : annoncées avant l'export, écrites par objet, relues à part des propriétés.
check("quantités du métré : annoncées, écrites et relues", /IfcElementQuantityQuantités du métré\s: 3, volume non évalué\s: 0/.test(classes) && /quantités du métré\s: 3/.test(relu) && /IFCQUANTITYVOLUME\('NetVolume',\$,\$,2\.676,\$\)/.test(texte), `${classes} · ${relu}`);
const jeuEcrit = texte.match(/=IFCPROPERTYSET\('[^']{22}',(?:#\d+|\$),'Pset_ColumnCommon',\$,\(#\d+,#\d+\)\);/);
check("Maj+U : IfcPropertySet Pset_ColumnCommon écrit", !!jeuEcrit, texte.split("\n").find((l) => l.includes("IFCPROPERTYSET")) ?? "");
check("FireRating écrite sans valeur (NominalValue absente)", texte.includes("IFCPROPERTYSINGLEVALUE('FireRating',$,$,$)"));
const rel = texte.split("\n").find((l) => l.includes("IFCRELDEFINESBYPROPERTIES")) ?? "";
check("jeu partagé par les 2 occurrences", /\(#\d+,#\d+\),#\d+\);$/.test(rel), rel);
const constats = (await exp.locator("[data-planche-ifc-constats]").textContent()) ?? "";
check("contrôle : 1 propriété non évaluée, nommée", constats.includes("1 propriété(s) non évaluée(s), écrite(s) sans valeur") && constats.includes("FireRating"), constats);
await page.screenshot({ path: `${OUT}/03-ifc.png` });

// --- (Lot 3) Pinceau de propriétés -----------------------------------------------------------------------------------------------
await vue.focus();
await page.keyboard.press("Escape");
await page.keyboard.press("Escape");
await page.evaluate(() => window.fadiPlanche.choisir([]));
await vue.focus();
await page.keyboard.press("l");
await viser({ x: 10.5, y: -3.5, z: 0 });
for (const p of ["[10;-4;0]", "[11;-4;0]", "[11;-3;0]", "[10;-3;0]", "[10;-4;0]"]) await saisir(p);
await page.keyboard.press("Escape");
const facesAvantBloc = await faces();
await page.keyboard.press("p");
const cb = await pointVisiblePlanche(page, { x: 10.5, y: -3.5, z: 0 });
await page.mouse.move(cb.x, cb.y, { steps: 4 });
await page.mouse.click(cb.x, cb.y);
await page.mouse.move(cb.x, cb.y - 60, { steps: 6 });
await saisir("1");
await page.waitForFunction((n) => Object.keys(window.fadiPlanche.modele().racine.faces).length === n + 5, facesAvantBloc, { timeout: 8000 });
await page.keyboard.press("Escape");
await page.evaluate(() => {
  const c = window.fadiPlanche.modele().racine;
  window.fadiPlanche.choisir([...Object.keys(c.faces), ...Object.keys(c.aretes)]);
});
await vue.focus();
await page.keyboard.press("g");
await page.locator("[data-planche-composant-nom]").fill("Bloc");
await page.locator("[data-planche-composant-creer]").click();
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().racine.occurrences).length === 4);
const bloc = await page.evaluate(() => {
  const m = window.fadiPlanche.modele();
  return Object.keys(m.racine.occurrences).find((id) => m.definitions[m.racine.occurrences[id].definition].nom === "Bloc");
});
check("composant Bloc posé", !!bloc);
await vue.focus();
await page.keyboard.press("Escape");
await page.evaluate(() => window.fadiPlanche.choisir([]));
await deuxTemps("Shift+I");
await page.locator("[data-planche-deux-temps-commande='outil:pinceau-proprietes']").waitFor();
await page.keyboard.press("Shift+C");
await page.waitForFunction(() => window.fadiPlanche.outil() === "pinceau-proprietes");
const barrePinceau = page.locator("[data-planche-pinceau-barre]");
await barrePinceau.waitFor();
const texteBarre = (await barrePinceau.textContent()) ?? "";
check("Ctrl+Maj+Espace, Maj+I, Maj+C : pinceau de propriétés, barre avec son raccourci", texteBarre.includes("Pinceau de propriétés") && texteBarre.includes("Maj+I") && texteBarre.includes("Modèle : cliquez un objet"), texteBarre);
const cases = await page.evaluate(() => [...document.querySelectorAll("[data-planche-pinceau-case]")].map((c) => `${c.getAttribute("data-planche-pinceau-case")}:${c.checked}`));
check("cases : classe, jeux et code de classification cochées, balise décochée", cases.join(",") === "classe:true,jeux:true,classification:true,balise:false", cases.join(","));
const cliquer = async (p) => {
  const e = await viser(p);
  await page.waitForTimeout(120);
  await page.mouse.click(e.x, e.y);
  await page.waitForTimeout(250);
};
await cliquer({ x: 10.5, y: 0.5, z: 1 });
const selModele = await page.evaluate(() => window.fadiPlanche.selection());
check("premier clic : le Poteau devient le modèle (sélectionné)", selModele.length === 1 && selModele[0] === poteau, JSON.stringify(selModele));
const modeleBarre = (await page.locator("[data-planche-pinceau-modele]").textContent()) ?? "";
check("la barre dit ce que porte le modèle", modeleBarre.includes("IfcColumn « Poteau 30×30 »") && modeleBarre.includes("1 jeu(x)"), modeleBarre);
const pasPinceau = await pas();
await cliquer({ x: 10.5, y: -3.5, z: 1 });
const peint = await page.evaluate((id) => {
  const m = window.fadiPlanche.modele();
  const d = m.definitions[m.racine.occurrences[id].definition];
  return { classe: d.classeIfc, jeux: (d.proprietesIfc ?? []).map((j) => j.nom) };
}, bloc);
check("clic suivant : Bloc peint (IfcColumn « Poteau 30×30 », Pset_ColumnCommon), en un pas", peint.classe?.classe === "IfcColumn" && peint.classe?.type === "Poteau 30×30" && peint.jeux.join() === "Pset_ColumnCommon" && (await pas()) === pasPinceau + 1, JSON.stringify(peint));
[w] = Object.values((await modele()).annotations.murs);
const surMur = { x: w.axe[0].x + (w.axe[1].x - w.axe[0].x) * 0.2, y: w.axe[0].y + (w.axe[1].y - w.axe[0].y) * 0.2, z: w.axe[0].z + 1 };
await cliquer(surMur);
const refus = await page.evaluate(() => window.fadiPlanche.etatOutil()?.erreur ?? "");
check("sur le mur : refus motivé, rien ne change", refus.includes("Refusé : la classe de cet objet est fixe (IfcWall)") && (await pas()) === pasPinceau + 1, refus);
await page.screenshot({ path: `${OUT}/04-pinceau-refus.png` });
await page.locator("[data-planche-pinceau-case='classe']").uncheck();
await cliquer(surMur);
const jeuMur = await page.evaluate((id) => {
  const m = window.fadiPlanche.modele();
  return (m.definitions[m.racine.occurrences[id].definition].proprietesIfc ?? []).map((j) => j.nom);
}, w.occurrence);
check("classe décochée : le jeu seul va sur le mur, en un pas", jeuMur.join() === "Pset_ColumnCommon" && (await pas()) === pasPinceau + 2, JSON.stringify(jeuMur));
await page.screenshot({ path: `${OUT}/05-pinceau.png` });
await vue.focus();
await page.keyboard.press("Escape");
await page.waitForFunction(() => window.fadiPlanche.selection().length === 0);
check("Échap relâche le modèle", (await page.locator("[data-planche-pinceau-modele]").textContent())?.includes("cliquez un objet") ?? false);

check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
await browser.close();
if (echecs > 0) {
  console.error(`Recette de la rubrique BIM : ${echecs} contrôle(s) en échec.`);
  process.exit(1);
}
console.log("Recette de la rubrique BIM : tous les contrôles passent.");
