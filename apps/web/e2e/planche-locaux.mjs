/**
 * Recette « Locaux » de la Planche (cas 4 du catalogue des extensions, étape 3 : D9-F10-016 ;
 * maquette `analyses/catalogue-extensions/cas-4/maquettes/etape-3-locaux.png`) :
 * - sans face choisie, « Créer un local » est grisé avec son motif ;
 * - une face de sol choisie, Ctrl+Maj+D crée le local (un pas) : surface, périmètre, numéro proposé, étiquette en plan ;
 * - nom, usage et hauteur déclarée modifiés dans le formulaire : volume calculé ;
 * - une paroi déplacée de 0,20 m : la surface suit exactement ; effacer la face : « contour ouvert », hors du total ;
 * - étiquette seulement quand le local se voit (22 décembre 2026) : cachée sous une toiture, rendue quand elle est masquée,
 *   absente quand le sol est masqué ;
 * - Annuler revient en arrière ; aucune erreur JavaScript. Captures dans OUT.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-locaux node apps/web/e2e/planche-locaux.mjs
 */
import { createHash } from "node:crypto";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-locaux";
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
await inscrireDansLaPage(page, `locaux-${Date.now()}@example.com`, "planche-locaux-ci-123", BASE);
await page.waitForURL(/\/(accueil|projets)$/);
await page.goto(`${BASE}/sandbox`);
await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
await page.waitForFunction(() => !!window.fadiPlanche);
await page.waitForTimeout(800);

const modele = () => page.evaluate(() => window.fadiPlanche.modele());
const pas = () => page.evaluate(() => window.fadiPlanche.pas());
// versEcran rend des coordonnées relatives au canevas.
const ecran = async (p) => {
  const b = await page.locator("[data-planche-vue] canvas").first().boundingBox();
  const e = await page.evaluate((q) => window.fadiPlanche.versEcran(q), p);
  return { x: b.x + e.x, y: b.y + e.y };
};
const cliquer = async (q) => {
  const e = await ecran(q);
  await page.mouse.move(e.x, e.y, { steps: 4 });
  await page.mouse.click(e.x, e.y);
  await page.waitForTimeout(60);
};
const vue = page.locator("[data-planche-vue]");
const panneau = page.locator("[data-planche-locaux]");

// Sol de 4 × 3 m à l'origine.
await vue.focus();
await page.keyboard.press("r");
const boite = await page.locator("[data-planche-vue] canvas").boundingBox();
const cx = boite.x + boite.width * 0.35;
const cy = boite.y + boite.height * 0.55;
await page.mouse.move(cx, cy, { steps: 4 });
await page.mouse.click(cx, cy);
await page.mouse.move(cx + 60, cy + 30, { steps: 4 });
await page.keyboard.type("4;3");
await page.keyboard.press("Enter");
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().racine.faces).length === 1);
await page.keyboard.press("Space");
// Le premier coin peut s'accrocher ailleurs que sur l'origine : on relit le sol tracé.
const sommets = Object.values((await modele()).racine.sommets).map((v) => v.position);
const xMin = Math.min(...sommets.map((p) => p.x));
const xMax = Math.max(...sommets.map((p) => p.x));
const yMin = Math.min(...sommets.map((p) => p.y));
const yMax = Math.max(...sommets.map((p) => p.y));
const centre = { x: (xMin + xMax) / 2, y: (yMin + yMax) / 2, z: 0 };
check("sol tracé de 4 × 3 m", Math.abs(xMax - xMin - 4) < 1e-9 && Math.abs(yMax - yMin - 3) < 1e-9, JSON.stringify({ xMin, xMax, yMin, yMax }));

// --- Panneau et motif sans face choisie ------------------------------------------------------------------------------
await page.locator("[data-planche-panneau-icone='locaux']").click();
await panneau.waitFor();
check("panneau Locaux ouvert depuis la colonne", (await page.evaluate(() => window.fadiPlanche.panneau())) === "locaux");
check("sans local : le panneau le dit", (await panneau.locator("[data-planche-locaux-vide]").count()) === 1);
check("sans face choisie : « Créer un local » grisé avec son motif", (await panneau.locator("[data-planche-commande='creer-local']").isDisabled()) && ((await panneau.locator("[data-planche-commande='creer-local']").getAttribute("title")) ?? "").includes("Choisissez une seule face de sol"));

// --- Face choisie, Ctrl+Maj+D ---------------------------------------------------------------------------------------
await page.locator("[data-planche-panneau='locaux'] .canevas-fermer").evaluate((b) => b.click());
await vue.focus();
// Tout sélectionner : la face de sol est la seule face (ses arêtes ne comptent pas).
await page.keyboard.press("Control+a");
const face = Object.keys((await modele()).racine.faces)[0];
check("la face de sol est choisie", JSON.stringify(await page.evaluate(() => window.fadiPlanche.selection())).includes(face));
const pas0 = await pas();
await page.keyboard.press("Control+Shift+D");
await panneau.waitFor();
await page.waitForFunction((n) => window.fadiPlanche.pas() === n + 1, pas0);
let m = await modele();
const local = Object.values(m.annotations?.locaux ?? {})[0];
check("Ctrl+Maj+D crée le local sur la face, en un pas, numéro « 1 »", local && local.face === face && local.numero === "1", JSON.stringify(local));
const ligne = panneau.locator(`[data-planche-local='${local?.id}']`);
check("surface calculée : 12,00 m², périmètre 14,00 m", Math.abs(Number(await ligne.locator("[data-planche-local-surface]").getAttribute("data-planche-local-surface")) - 12) < 1e-9 && (await ligne.textContent())?.includes("14,00 m"), (await ligne.textContent()) ?? "");
check("hauteur sous plafond non évaluée sans plafond ni déclaration", (await ligne.locator("[data-planche-local-hauteur]").getAttribute("data-planche-local-hauteur")) === "non-evaluee");
check("étiquette liée posée en plan", await page.locator(".planche-etiquette-local").first().textContent().then((t) => (t ?? "").includes("12,00 m²")));

// --- Formulaire : nom, usage, hauteur déclarée -----------------------------------------------------------------------
const champ = (c) => panneau.locator(`[data-planche-local-champ='${c}']`);
await champ("numero").fill("101");
await champ("nom").fill("Séjour");
await champ("usage").fill("Séjour");
await champ("hauteur").fill("2,50");
await champ("hauteur").press("Enter");
await page.waitForFunction((id) => window.fadiPlanche.modele().annotations.locaux[id].numero === "101", local.id);
check("formulaire : numéro, nom, usage et hauteur déclarée enregistrés ; volume 30,00 m³", (await ligne.textContent())?.includes("30,00 m³") && (await ligne.locator("[data-planche-local-hauteur]").getAttribute("data-planche-local-hauteur")) === "declaree", (await ligne.textContent()) ?? "");
await page.screenshot({ path: `${OUT}/1-locaux.png` });
check("« Supprimer le local » : commande avec icône et raccourci (Ctrl+F3)", ((await panneau.locator("[data-planche-commande='supprimer-local']").getAttribute("title")) ?? "").includes("Ctrl+F3") && (await panneau.locator("[data-planche-commande='supprimer-local'] svg").count()) === 1 && !(await panneau.locator("[data-planche-commande='supprimer-local']").isDisabled()));

// --- Paroi déplacée de 0,20 m : la surface suit -----------------------------------------------------------------------
await page.locator("[data-planche-panneau='locaux'] .canevas-fermer").evaluate((b) => b.click());
await vue.focus();
await page.keyboard.press("Escape");
await page.keyboard.press("m");
await cliquer({ x: xMax, y: centre.y, z: 0 });
await page.keyboard.press("ArrowRight");
await page.keyboard.type("0,2");
await page.keyboard.press("Enter");
await page.waitForTimeout(300);
await page.keyboard.press("Space");
await page.locator("[data-planche-panneau-icone='locaux']").click();
await panneau.waitFor();
const surface = Number(await ligne.locator("[data-planche-local-surface]").getAttribute("data-planche-local-surface"));
check("paroi déplacée de 0,20 m : surface 12,60 m² exactement", Math.abs(surface - 12.6) < 1e-9, String(surface));

// --- Face effacée : contour ouvert, hors du total ; Annuler la rend ----------------------------------------------------
await page.locator("[data-planche-panneau='locaux'] .canevas-fermer").evaluate((b) => b.click());
await vue.focus();
await page.keyboard.press("Control+a");
await page.keyboard.press("Delete");
await page.waitForFunction((f) => !window.fadiPlanche.modele().racine.faces[f], face);
await page.locator("[data-planche-panneau-icone='locaux']").click();
await panneau.waitFor();
check("face effacée : « contour ouvert », jamais une surface fausse", (await ligne.getAttribute("data-planche-local-etat")) === "contour-ouvert" && (await ligne.locator("[data-planche-local-surface]").count()) === 0);
check("total : 0,00 m² (0 local évalué sur 1)", Number(await panneau.locator("[data-planche-locaux-total]").getAttribute("data-planche-locaux-total")) === 0 && ((await panneau.textContent()) ?? "").includes("0 locaux évalués sur 1"));
await page.screenshot({ path: `${OUT}/2-contour-ouvert.png` });
await page.locator("[data-planche-annuler]").click();
await page.waitForFunction((f) => !!window.fadiPlanche.modele().racine.faces[f], face);
check("Annuler rend la face et la surface du local", Math.abs(Number(await ligne.locator("[data-planche-local-surface]").getAttribute("data-planche-local-surface")) - 12.6) < 1e-9);

// --- Étiquette seulement quand le local se voit (demande du maître d'ouvrage, 22 décembre 2026) -------------------------
await page.locator("[data-planche-panneau='locaux'] .canevas-fermer").evaluate((b) => b.click());
const base = await modele();
/** Le dessin de la recette, sous une toiture débordante à 1 m ; ouvert comme fichier natif. */
const ouvrirSousToiture = async ({ toitureMasquee, solMasque, niveaux = {}, objet = null, coupe = false }) => {
  const x = structuredClone(base);
  // Une cote sur le premier bord du sol et un texte à repère posé sur ce sol (lot 2 du 22 décembre 2026).
  const [s0, s1] = base.racine.faces[face].exterieur;
  const [p0, p1] = [base.racine.sommets[s0].position, base.racine.sommets[s1].position];
  x.annotations = {
    ...x.annotations,
    niveaux,
    cotes: { c901: { id: "c901", genre: "lineaire", a: p0, b: p1, sommets: [s0, s1], position: { ...p0, x: p0.x + (centre.x - p0.x) * 0.2, y: p0.y + (centre.y - p0.y) * 0.2 } } },
    textes: { t901: { id: "t901", genre: "repere", ancre: { x: centre.x, y: centre.y, z: 0 }, entite: face, position: { x: centre.x, y: centre.y, z: 4 }, texte: "Sol fini" } },
  };
  const r = x.racine;
  const [a, b, c, d] = [[-3, -3], [3, -3], [3, 3], [-3, 3]].map(([dx, dy], i) => {
    r.sommets[`v90${i}`] = { id: `v90${i}`, position: { x: centre.x + dx, y: centre.y + dy, z: 1 } };
    return `v90${i}`;
  });
  for (const [i, [p, q]] of [[a, b], [b, c], [c, d], [d, a]].entries()) r.aretes[`e91${i}`] = { id: `e91${i}`, a: p, b: q };
  r.faces.f920 = { id: "f920", exterieur: [a, b, c, d], trous: [], normale: { x: 0, y: 0, z: 1 }, ...(toitureMasquee ? { masquee: true } : {}) };
  if (solMasque) {
    r.faces[face] = { ...r.faces[face], masquee: true };
    for (const id of Object.keys(base.racine.aretes)) r.aretes[id] = { ...r.aretes[id], masquee: true };
  }
  if (objet) {
    // Un objet à 0,50 m, à côté du sol, avec sa cote et son texte : ils suivent son calque, son étage et l'isolement.
    const [x0, y0, z0] = [xMax + 0.8, yMin, 0.5];
    const coins = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([dx, dy], i) => ({ id: `v95${i}`, position: { x: x0 + dx, y: y0 + dy, z: z0 } }));
    const bords = coins.map((s, i) => ({ id: `e95${i}`, a: s.id, b: coins[(i + 1) % 4].id }));
    const parId = (l) => Object.fromEntries(l.map((e) => [e.id, e]));
    x.definitions.d950 = { id: "d950", nom: "Table", genre: "groupe", contenu: { sommets: parId(coins), aretes: parId(bords), faces: { f950: { id: "f950", exterieur: coins.map((s) => s.id), trous: [], normale: { x: 0, y: 0, z: 1 } } }, courbes: {}, occurrences: {} } };
    r.occurrences.o950 = { id: "o950", definition: "d950", transformation: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], balise: "b950", ...(niveaux.n901 ? { niveau: "n901" } : {}) };
    x.annotations.balises = { ...x.annotations.balises, b950: { id: "b950", nom: "Mobilier", couleur: "#888888", visible: objet.calqueVisible } };
    x.annotations.cotes.c950 = { id: "c950", genre: "lineaire", chemin: ["o950"], a: coins[0].position, b: coins[1].position, sommets: ["v950", "v951"], position: { x: x0 + 0.5, y: y0 + 0.3, z: z0 } };
    x.annotations.textes.t950 = { id: "t950", genre: "repere", ancre: { x: x0 + 0.5, y: y0 + 0.7, z: z0 }, entite: "o950", position: { x: x0 + 0.5, y: y0 + 0.7, z: 2 }, texte: "Table" };
  }
  if (coupe) x.annotations.plansDeCoupe = { p950: { id: "p950", origine: { x: centre.x, y: centre.y, z: 0.25 }, normale: { x: 0, y: 0, z: 1 }, u: { x: 1, y: 0, z: 0 }, w: { x: 0, y: 1, z: 0 }, demiU: 4, demiW: 4, actif: true, inverse: false, nom: "Coupe basse" } };
  x.prochainId = Math.max(x.prochainId, 1000);
  const texte = JSON.stringify({ format: "sandbox-planche-brouillon/1", enregistreA: new Date().toISOString(), modele: x });
  const fichier = JSON.stringify({ format: "fadi-planche/1", nom: "Locaux sous toiture (recette)", exporteLe: new Date().toISOString(), empreinte: createHash("sha256").update(texte, "utf8").digest("hex"), modele: texte });
  await vue.focus();
  await page.keyboard.press("Alt+F1");
  await page.locator("[data-planche-natif-importer]").waitFor();
  const [choix] = await Promise.all([page.waitForEvent("filechooser"), page.locator("[data-planche-natif-importer]").click()]);
  await choix.setFiles({ name: "locaux-toiture.planche", mimeType: "application/json", buffer: Buffer.from(fichier, "utf8") });
  await page.waitForFunction(([t, s, f, n, o, v, c]) => {
    const { racine: { faces, occurrences }, annotations } = window.fadiPlanche.modele();
    return faces.f920 && !!occurrences.o950 === o && (!o || annotations.balises.b950.visible === v) && !!annotations.plansDeCoupe?.p950 === c && Object.keys(annotations.niveaux ?? {}).length === n && !!faces.f920.masquee === t && !!faces[f]?.masquee === s;
  }, [toitureMasquee, solMasque, face, Object.keys(niveaux).length, !!objet, !!objet?.calqueVisible, coupe]);
  await page.locator("[data-planche-panneau='natif-image'] .canevas-fermer").first().evaluate((b) => b.click());
};
const etiquetteLocal = page.locator(".planche-etiquette-local");
const etiquetteCote = page.locator("[data-planche-cote='c901']");
const etiquetteTexte = page.locator(".planche-etiquette-texte", { hasText: "Sol fini" });
const coteObjet = page.locator("[data-planche-cote='c950']");
const texteObjet = page.locator(".planche-etiquette-texte", { hasText: "Table" });
const attendue = (etat, etiquette = etiquetteLocal) => etiquette.waitFor({ state: etat, timeout: 8000 }).then(() => true, () => false);
/** La vue a jugé les étiquettes sur le modèle et la sélection courants : ce qui se lit ensuite n'est plus provisoire. */
const jugee = async (ids) => {
  await page.waitForFunction((x) => {
    const d = document.querySelector(".planche-etiquettes")?.dataset;
    return d?.plancheEtiquettes === "a-jour" && (d.plancheEtiquettesSelection ?? "").split("|").filter(Boolean).sort().join("|") === x;
  }, [...ids].sort().join("|"));
};
const choisir = async (ids) => {
  await page.evaluate((x) => window.fadiPlanche.choisir(x), ids);
  await jugee(ids);
};
const vues = async (...etiquettes) => (await Promise.all(etiquettes.map((e) => e.isVisible()))).every(Boolean);
const cachees = async (...etiquettes) => (await Promise.all(etiquettes.map((e) => e.isVisible()))).every((v) => !v);

await ouvrirSousToiture({ toitureMasquee: true, solMasque: false });
check("toiture masquée : l'étiquette du local se voit", await attendue("visible"));
check("toiture masquée : la cote et le texte à repère se voient", (await attendue("visible", etiquetteCote)) && (await attendue("visible", etiquetteTexte)));
// Case « Étiquettes des locaux » (bandeau, Affichage) : elle retire les étiquettes, même celle du local choisi, sans toucher
// aux cotes ni aux textes ; cochée, la règle « une étiquette suit son sol » reprend seule.
const basculerEtiquettes = async () => {
  await page.locator("[data-planche-menu-bandeau=affichage]").click();
  await page.locator("[data-planche-menu-bandeau-entree=etiquettes-locaux]").click();
  await page.keyboard.press("Escape");
};
await choisir([face]);
await basculerEtiquettes();
await page.waitForFunction(() => document.querySelectorAll(".planche-etiquette-local").length === 0);
check("étiquettes des locaux décochées : aucune, même pour le local choisi ; la cote et le texte restent", (await etiquetteLocal.count()) === 0 && (await vues(etiquetteCote, etiquetteTexte)));
await basculerEtiquettes();
check("étiquettes des locaux recochées : l'étiquette revient", await attendue("visible"));
await choisir([]);
await ouvrirSousToiture({ toitureMasquee: false, solMasque: false });
check("toiture affichée entre la caméra et le sol : l'étiquette du local est cachée", (await attendue("hidden")) && (await etiquetteLocal.count()) === 1);
check("sous la toiture : ni cote, ni texte à repère (posé au-dessus, mais lié au sol caché)", (await attendue("hidden", etiquetteCote)) && (await attendue("hidden", etiquetteTexte)) && (await etiquetteCote.count()) === 1);
await page.screenshot({ path: `${OUT}/3-sous-toiture.png` });
await choisir(["c901"]);
check("cote sélectionnée seule sous la toiture : elle reste lisible, pas le texte", (await vues(etiquetteCote)) && (await cachees(etiquetteTexte)));
await choisir(["t901"]);
check("texte sélectionné seul sous la toiture : il reste lisible, pas la cote", (await vues(etiquetteTexte)) && (await cachees(etiquetteCote)));
await choisir([face]);
check("sol sélectionné sous la toiture : le local choisi garde son étiquette", await vues(etiquetteLocal));
await choisir(["c901", "t901", face]);
check("sélection multiple sous la toiture : ni local, ni cote, ni texte", await cachees(etiquetteLocal, etiquetteCote, etiquetteTexte));
await vue.focus();
await page.keyboard.press("Control+a");
await page.waitForFunction((n) => window.fadiPlanche.selection().length > n, 3);
const tout = await page.evaluate(() => window.fadiPlanche.selection());
await jugee(tout);
check("Tout sélectionner (Ctrl+A) sous la toiture : ni local, ni cote, ni texte", tout.includes(face) && (await cachees(etiquetteLocal, etiquetteCote, etiquetteTexte)), `${tout.length} entités`);
await choisir([]);
check("sélection vidée : les étiquettes restent cachées", await cachees(etiquetteLocal, etiquetteCote, etiquetteTexte));

// Rien n'est rangé pendant un geste : le modèle change (toiture effacée) sous une orbite tenue, le rangement attend le lâcher.
const compteur = async (nom) => Number((await page.locator(".planche-etiquettes").getAttribute(nom)) ?? 0);
const calculs = () => compteur("data-planche-occultations");
await choisir(["f920"]);
const avantGeste = await calculs();
const reports = await compteur("data-planche-occultations-reportees");
const cv = await page.locator("[data-planche-vue] canvas").first().boundingBox();
await vue.focus();
await page.mouse.move(cv.x + cv.width / 2, cv.y + cv.height / 2);
await page.mouse.down({ button: "middle" });
await page.mouse.move(cv.x + cv.width / 2 + 6, cv.y + cv.height / 2, { steps: 2 });
await page.keyboard.press("Delete");
await page.waitForFunction(() => !window.fadiPlanche.modele().racine.faces.f920);
// Le rangement s'est présenté deux fois et a été remis : le geste le retient vraiment.
await page.waitForFunction((n) => Number(document.querySelector(".planche-etiquettes")?.getAttribute("data-planche-occultations-reportees")) >= n + 2, reports);
const pendantGeste = await calculs();
await page.mouse.up({ button: "middle" });
await page.waitForFunction((n) => Number(document.querySelector(".planche-etiquettes")?.getAttribute("data-planche-occultations")) > n, avantGeste);
check("visibilité des étiquettes : aucun rangement pendant un geste tenu, un rangement après le lâcher", pendantGeste === avantGeste, `${avantGeste} → ${pendantGeste} → ${await calculs()}`);

await ouvrirSousToiture({ toitureMasquee: true, solMasque: true });
await choisir([]);
check("sol et bords masqués : leur cote et leur texte ne sont pas affichés", (await etiquetteCote.count()) === 0 && (await etiquetteTexte.count()) === 0);
await choisir([face]);
check("sol du local masqué : pas d'étiquette, même sélectionné", (await etiquetteLocal.count()) === 1 && (await cachees(etiquetteLocal)));
await choisir(["c901"]);
check("sol et bords masqués, cote sélectionnée : toujours pas affichée", (await etiquetteCote.count()) === 0);

// Calque masqué, coupe, isolement, étage isolé : la cote et le texte d'un objet partent avec lui.
await ouvrirSousToiture({ toitureMasquee: true, solMasque: false, objet: { calqueVisible: false } });
await choisir([]);
check("calque de l'objet masqué : ni sa cote ni son texte ; ceux du sol restent", (await coteObjet.count()) === 0 && (await texteObjet.count()) === 0 && (await vues(etiquetteCote, etiquetteTexte)));
await ouvrirSousToiture({ toitureMasquee: true, solMasque: false, objet: { calqueVisible: true }, coupe: true });
await choisir([]);
check("objet au-dessus de la coupe : cote et texte cachés ; ceux du sol, gardés par la coupe, restent", (await coteObjet.count()) === 1 && (await cachees(coteObjet, texteObjet)) && (await vues(etiquetteCote, etiquetteTexte)));
await choisir(["c950"]);
check("cote coupée : cachée même sélectionnée", (await coteObjet.count()) === 1 && (await cachees(coteObjet)));

const niveaux = { n901: { id: "n901", nom: "RDC", altitude: 0, hauteur: 3 }, n902: { id: "n902", nom: "R+1", altitude: 3, hauteur: 3 } };
await ouvrirSousToiture({ toitureMasquee: true, solMasque: false, niveaux, objet: { calqueVisible: true } });
await choisir([]);
check("tout affiché : local, cotes et textes du sol et de l'objet se voient", await vues(etiquetteLocal, etiquetteCote, etiquetteTexte, coteObjet, texteObjet));
await page.screenshot({ path: `${OUT}/4-objet.png` });
await choisir([face]);
await vue.focus();
await page.keyboard.press("Alt+Shift+I");
await page.locator("[data-planche-isolement]").waitFor();
await jugee([face]);
check("sol isolé : la cote et le texte de l'objet partent, la cote du sol reste", (await coteObjet.count()) === 0 && (await texteObjet.count()) === 0 && (await vues(etiquetteCote)));
await page.locator("[data-planche-isolement-quitter]").click();
await page.locator("[data-planche-isolement]").waitFor({ state: "detached" });
await jugee([face]);
check("isolement levé : la cote et le texte de l'objet reviennent", await vues(coteObjet, texteObjet));

// Étage isolé : un local ou un objet d'un autre étage n'a pas d'étiquette, même sélectionné.
await choisir([]);
await vue.focus();
await page.keyboard.press("Control+Shift+Space");
await page.locator("[data-planche-deux-temps]").waitFor();
await page.keyboard.press("Shift+B");
await page.locator("[data-planche-deux-temps-famille='batiment']").waitFor();
await page.keyboard.press("e");
await page.locator("[data-planche-etage-niveau='n902']").click();
await page.locator("[data-planche-etage='n902']").waitFor();
await choisir([face]);
check("étage R+1 isolé, local du RDC sélectionné : pas d'étiquette", (await page.evaluate(() => window.fadiPlanche.selection())).includes(face) && (await cachees(etiquetteLocal)));
check("étage R+1 isolé : ni cote ni texte de l'objet du RDC", (await coteObjet.count()) === 0 && (await texteObjet.count()) === 0);
await choisir(["c950"]);
check("étage R+1 isolé, cote de l'objet du RDC sélectionnée : toujours pas affichée", (await coteObjet.count()) === 0);
await choisir([]);
await page.locator("[data-planche-etage-niveau='n901']").click();
await page.locator("[data-planche-etage='n901']").waitFor();
check("étage RDC isolé : le local du RDC, la cote et le texte de l'objet se voient", (await attendue("visible")) && (await attendue("visible", coteObjet)) && (await attendue("visible", texteObjet)));

check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
await browser.close();
if (echecs > 0) {
  console.error(`${echecs} contrôle(s) en échec`);
  process.exit(1);
}
console.log("Recette des locaux : tous les contrôles passent.");
