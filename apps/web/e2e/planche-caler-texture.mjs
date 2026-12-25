/**
 * Recette « Caler la texture » de la Planche (famille F12, lot 5b, validation 111 du 5.12.2026 ; maquettes
 * `analyses/familles/F12-Matieres/maquettes/f12-lot5c-caler.png`, `f12-lot5d-fil-pipette-projection.png` et
 * `f12-lot5e-telephone.png`). Aucune écriture en base hors du compte de la recette : la matière texturée arrive par un
 * fichier natif .planche fabriqué ici (damier d'essai, taille et licence d'essai), jamais par Fadi.
 * - Porte : Ctrl+Maj+Espace, Maj+M montre « Caler la texture » (L) ; sans face texturée choisie, la barre ne s'ouvre pas ;
 * - Barre : décalage, angle et taille du motif (la taille réelle du fichier), poignées déplacer, tourner, étirer dans la vue ;
 * - Mesures « décalage u;décalage v;angle » : aperçu seul, rien n'entre dans le modèle ; Entrée cale en un pas ; Annuler ;
 * - Poignée déplacer glissée : la saisie suit, le modèle ne change pas ; Échap ferme sans rien changer ;
 * - Fil du bois (un pas) le long du plus long côté du plateau ; Pipette : source puis une face cible par clic (un pas
 *   chacune), Échap termine la pipette ; projection boîte sur les six faces d'un cube (un pas, un repère commun) ;
 * - Clic droit : « Caler la texture » (ex-« Texture unique ») ouvre la barre ; Rétablir le calage par défaut ;
 * - téléphone ; aucune erreur JavaScript. Captures dans OUT.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-caler-texture node apps/web/e2e/planche-caler-texture.mjs
 */
import { createHash } from "node:crypto";
import { mkdirSync } from "node:fs";
import { deflateSync } from "node:zlib";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-caler-texture";
mkdirSync(OUT, { recursive: true });
let echecs = 0;
const check = (nom, ok, detail = "") => {
  console.log(`${ok ? "✓" : "✗"} ${nom}${detail ? ` — ${detail}` : ""}`);
  if (!ok) echecs++;
};

// --- Image d'essai fabriquée ici (aucune texture réelle) -----------------------------------------------------------------
const crc32 = (b) => {
  let c = ~0;
  for (const x of b) {
    c ^= x;
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
};
const bloc = (type, donnees) => {
  const l = Buffer.alloc(4);
  l.writeUInt32BE(donnees.length);
  const td = Buffer.concat([Buffer.from(type, "ascii"), donnees]);
  const c = Buffer.alloc(4);
  c.writeUInt32BE(crc32(td));
  return Buffer.concat([l, td, c]);
};
function damier(n, a, b) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(n, 0);
  ihdr.writeUInt32BE(n, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const lignes = [];
  for (let y = 0; y < n; y++) {
    const l = [0];
    for (let x = 0; x < n; x++) l.push(...((x < n / 2) === (y < n / 2) ? a : b));
    lignes.push(Buffer.from(l));
  }
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), bloc("IHDR", ihdr), bloc("IDAT", deflateSync(Buffer.concat(lignes))), bloc("IEND", Buffer.alloc(0))]);
}
const DAMIER = damier(16, [150, 100, 60], [220, 190, 140]);
const EMPREINTE = createHash("sha256").update(DAMIER).digest("hex");

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, locale: "fr-CH", acceptDownloads: true });
const page = await context.newPage();
page.on("filechooser", () => {}); // règle 11 c : aucun sélecteur natif ne reste ouvert (import du fichier natif)
page.setDefaultTimeout(30000);
const erreurs = [];
page.on("pageerror", (e) => erreurs.push(e.message));
await inscrireDansLaPage(page, `caler-texture-${Date.now()}@example.com`, "planche-caler-texture-ci-123", BASE);
await page.waitForURL(/\/(accueil|projets)$/);
await page.goto(`${BASE}/sandbox`);
await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
await page.waitForFunction(() => !!window.fadiPlanche);
await page.waitForTimeout(800);

const P = (f, a) => page.evaluate(f, a);
const modele = () => P(() => window.fadiPlanche.modele());
const pas = () => P(() => window.fadiPlanche.pas());
const poignees = () => P(() => window.fadiPlanche.poigneesCalage());
const vue = page.locator("[data-planche-vue]");
const boite = async () => page.locator("[data-planche-vue] canvas").boundingBox();
const ecran = async (q) => { const b = await boite(); const e = await page.evaluate((x) => window.fadiPlanche.versEcran(x), q); return { x: b.x + e.x, y: b.y + e.y }; };
const cliquer = async (q) => { const e = await ecran(q); await page.mouse.move(e.x, e.y, { steps: 4 }); await page.mouse.click(e.x, e.y); await page.waitForTimeout(100); };
const saisir = async (t) => { await page.keyboard.type(t); await page.keyboard.press("Enter"); await page.waitForTimeout(150); };
const rect = async (coin, dims) => { await vue.focus(); await page.keyboard.press("r"); await cliquer(coin); await saisir(dims); };
const barre = page.locator("[data-planche-caler-barre]");
const champ = (c) => barre.locator(`[data-planche-caler-champ='${c}']`);
const valeurs = async () => Object.fromEntries(await Promise.all(["decalageU", "decalageV", "angle", "largeur", "hauteur"].map(async (c) => [c, await champ(c).inputValue()])));
const porte = async (touche, garderSelection = true) => {
  await vue.focus();
  if (!garderSelection) await page.keyboard.press("Escape");
  await page.keyboard.press("Control+Shift+Space");
  await page.keyboard.press("Shift+M");
  await page.locator("[data-planche-deux-temps-commande='materiaux']").waitFor();
  if (touche) await page.keyboard.press(touche);
  await page.waitForTimeout(200);
};
const choisir = async (ids) => { await P((x) => window.fadiPlanche.choisir(x), ids); await page.waitForTimeout(100); };
const centre = (m, f) => {
  const pts = f.exterieur.map((s) => m.racine.sommets[s].position);
  return { x: pts.reduce((a, p) => a + p.x, 0) / pts.length, y: pts.reduce((a, p) => a + p.y, 0) / pts.length, z: pts.reduce((a, p) => a + p.z, 0) / pts.length };
};
const calage = async (id) => (await modele()).racine.faces[id]?.calage ?? null;

// --- Dessin d'essai : un plateau 2 × 0,6 m, un carré 1 × 1 m, un cube de 1 m -------------------------------------------------
await rect({ x: 0, y: 0, z: 0 }, "2;0,6");
await rect({ x: 0, y: 2, z: 0 }, "1;1");
await rect({ x: 4, y: 0, z: 0 }, "1;1");
await vue.focus();
await page.keyboard.press("p");
await cliquer({ x: 4.5, y: 0.5, z: 0 });
await saisir("1");
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().racine.faces).length === 8);
await page.keyboard.press("Space");
check("dessin d'essai : plateau, carré et cube (8 faces)", Object.keys((await modele()).racine.faces).length === 8);
// Une matière d'essai créée dans le panneau Matériaux ; sa texture d'essai arrive par un fichier natif fabriqué ici.
await porte("m", false);
const panneauMat = page.locator("[data-planche-panneau='materiaux']");
await panneauMat.waitFor();
await panneauMat.locator("[data-planche-materiau-nom]").fill("Chêne d'essai");
await panneauMat.locator("[data-planche-materiau-creer]").click();
await page.waitForTimeout(100);
await panneauMat.locator(".canevas-fermer").evaluate((b) => b.click());
const m0 = await modele();
const matId = Object.keys(m0.annotations.materiaux)[0];
const fichier = (() => {
  const m = structuredClone(m0);
  m.annotations.materiaux[matId].texture = { empreinte: EMPREINTE, largeur: 0.5, hauteur: 0.5, licence: "Licence d'essai libre", auteur: "Auteur de recette", largeurPx: 16, hauteurPx: 16, type: "image/png" };
  m.annotations.textures = { [`tx-${EMPREINTE}`]: { id: `tx-${EMPREINTE}`, empreinte: EMPREINTE, image: `data:image/png;base64,${DAMIER.toString("base64")}` } };
  for (const f of Object.values(m.racine.faces)) f.materiauRecto = matId;
  const texteModele = JSON.stringify({ format: "sandbox-planche-brouillon/1", enregistreA: new Date().toISOString(), modele: m });
  return JSON.stringify({ format: "fadi-planche/1", nom: "Caler la texture (recette)", exporteLe: new Date().toISOString(), empreinte: createHash("sha256").update(texteModele, "utf8").digest("hex"), modele: texteModele });
})();
await vue.focus();
await page.keyboard.press("Alt+F1");
await page.locator("[data-planche-natif-importer]").waitFor();
const [choix] = await Promise.all([page.waitForEvent("filechooser"), page.locator("[data-planche-natif-importer]").click()]);
await choix.setFiles({ name: "caler-texture-recette.planche", mimeType: "application/json", buffer: Buffer.from(fichier, "utf8") });
await page.waitForFunction(() => document.querySelector("[data-planche-natif-reimport]")?.getAttribute("data-planche-natif-reimport") === "conforme", null, { timeout: 15000 });
await page.waitForTimeout(800);
await page.locator("[data-planche-natif-image] .canevas-fermer, [data-planche-panneau='natif-image'] .canevas-fermer").first().evaluate((b) => b.click()).catch(() => {});
await page.waitForTimeout(300);
// Une Planche s'ouvre cadrée sur ses ouvrages (ici le cube) : « Cadrer » reprend aussi le plateau et le carré, posés à plat.
await page.locator("[data-planche-cadrer]").first().click();
await page.waitForTimeout(300);
await vue.focus();
await page.keyboard.press("Space");
const m1 = await modele();
const faces = Object.values(m1.racine.faces);
check("fichier natif d'essai ouvert : 8 faces de la matière texturée", faces.length === 8 && faces.every((f) => f.materiauRecto === matId) && !!m1.annotations.materiaux[matId]?.texture);
const aire = (f) => {
  const pts = f.exterieur.map((s) => m1.racine.sommets[s].position);
  let a = 0;
  for (let i = 0; i < pts.length; i++) a += pts[i].x * pts[(i + 1) % pts.length].y - pts[(i + 1) % pts.length].x * pts[i].y;
  return Math.abs(a / 2);
};
const plates = faces.filter((f) => Math.abs(f.normale.z) > 0.99 && f.exterieur.every((s) => Math.abs(m1.racine.sommets[s].position.z) < 1e-9));
const plateau = plates.find((f) => Math.abs(aire(f) - 1.2) < 1e-6);
const carre = plates.find((f) => centre(m1, f).y > 1.5);
const cube = faces.filter((f) => centre(m1, f).x > 3.9);
const dessus = cube.find((f) => centre(m1, f).z > 0.99);
check("plateau, carré, six faces du cube et son dessus repérés", !!plateau && !!carre && cube.length === 6 && !!dessus);

// --- Porte et refus sans face texturée choisie ------------------------------------------------------------------------------
await porte(null, false);
const entree = page.locator("[data-planche-deux-temps-commande='caler-texture']");
check("porte Maj+M : « Caler la texture » (L)", (await entree.count()) === 1 && /Caler la texture/.test((await entree.textContent()) ?? ""), (await entree.textContent()) ?? "");
await page.locator("[data-planche-deux-temps]").screenshot({ path: `${OUT}/f12-5b-porte.png` }).catch(() => page.screenshot({ path: `${OUT}/f12-5b-porte.png` }));
await page.keyboard.press("l");
await page.waitForTimeout(150);
check("sans face texturée choisie, la barre ne s'ouvre pas", (await barre.count()) === 0);

// --- Barre sur le plateau : réglages, taille réelle du fichier, poignées ------------------------------------------------------
await choisir([plateau.id]);
const p0 = await pas();
await porte("l");
await barre.waitFor();
const v0 = await valeurs();
check("barre : décalage 0 × 0, angle 0, motif 500 × 500 mm (taille réelle du fichier)", v0.decalageU === "0" && v0.decalageV === "0" && v0.angle === "0" && v0.largeur === "500" && v0.hauteur === "500", JSON.stringify(v0));
check("barre : taille réelle du fichier rappelée", /500 × 500 mm/.test((await barre.locator("[data-planche-caler-fichier]").textContent()) ?? ""));
check("vue : poignées déplacer, tourner, étirer", JSON.stringify(await poignees()) === JSON.stringify(["deplacer", "tourner", "etirer"]), JSON.stringify(await poignees()));
check("une seule face : boîte et cylindrique grisés", (await barre.locator("[data-planche-caler-projection='boite']").isDisabled()) && (await barre.locator("[data-planche-caler-projection='cylindrique']").isDisabled()));
await page.screenshot({ path: `${OUT}/f12-5b-barre.png` });

// --- Mesures : aperçu seul, puis Entrée cale en un pas ; Annuler -----------------------------------------------------------
await vue.focus();
await saisir("100;50;30");
const v1 = await valeurs();
check("Mesures « 100;50;30 » : décalage et angle saisis, rien n'entre dans le modèle", v1.decalageU === "100" && v1.decalageV === "50" && v1.angle === "30" && (await pas()) === p0 && (await calage(plateau.id)) === null, JSON.stringify(v1));
await page.screenshot({ path: `${OUT}/f12-5b-apercu.png` });
await vue.focus();
await page.keyboard.press("Enter");
await page.waitForTimeout(200);
const k1 = await calage(plateau.id);
check("Entrée : calage posé en un pas, barre fermée", (await pas()) === p0 + 1 && k1?.projection === "plane" && (await barre.count()) === 0, JSON.stringify(k1));
await porte("l");
await barre.waitFor();
const v2 = await valeurs();
check("réouverture : la barre relit 100 × 50 mm et 30°", v2.decalageU === "100" && v2.decalageV === "50" && v2.angle === "30", JSON.stringify(v2));
await vue.focus();
await page.keyboard.press("Escape");
await page.waitForTimeout(100);
check("Échap ferme la barre sans rien changer", (await barre.count()) === 0 && (await pas()) === p0 + 1 && (await poignees()).length === 0);
await vue.focus();
await page.keyboard.press("Control+z");
await page.waitForTimeout(200);
check("Annuler retire le calage", (await calage(plateau.id)) === null);

// --- Poignée déplacer glissée : la saisie suit, le modèle ne bouge pas ---------------------------------------------------------
await choisir([plateau.id]);
const p1 = await pas();
await porte("l");
await barre.waitFor();
const de = await ecran(plateau.exterieur.map((s) => m1.racine.sommets[s].position)[0]);
const vers = await ecran({ x: 0.5, y: 0.2, z: 0 });
await page.mouse.move(de.x, de.y, { steps: 3 });
await page.mouse.down();
await page.mouse.move((de.x + vers.x) / 2, (de.y + vers.y) / 2, { steps: 6 });
await page.mouse.move(vers.x, vers.y, { steps: 6 });
await page.mouse.up();
await page.waitForTimeout(200);
const v3 = await valeurs();
check("poignée déplacer glissée : le décalage suit, rien n'entre dans le modèle, la sélection reste", (v3.decalageU !== "0" || v3.decalageV !== "0") && (await pas()) === p1 && (await calage(plateau.id)) === null && JSON.stringify(await P(() => window.fadiPlanche.selection())) === JSON.stringify([plateau.id]), JSON.stringify(v3));
await barre.locator("[data-planche-caler-defaut]").click();
const v4 = await valeurs();
check("Rétablir le calage par défaut : 0 × 0, 0°, taille réelle", v4.decalageU === "0" && v4.decalageV === "0" && v4.angle === "0" && v4.largeur === "500", JSON.stringify(v4));
await barre.locator("[data-planche-caler-annuler]").click();
await page.waitForTimeout(100);
check("Annuler (barre) : rien n'a changé", (await barre.count()) === 0 && (await pas()) === p1);

// --- Fil du bois : le long du plus long côté, un pas ----------------------------------------------------------------------------
await choisir([plateau.id]);
await porte("l");
await barre.waitFor();
await barre.locator("[data-planche-caler-fil]").click();
await page.waitForTimeout(200);
const kf = await calage(plateau.id);
check("Fil du bois : un pas, motif le long du côté de 2 m (axe x)", (await pas()) === p1 + 1 && kf?.projection === "plane" && Math.abs(Math.abs(kf.axeU.x) - 1) < 1e-6, JSON.stringify(kf));
await page.screenshot({ path: `${OUT}/f12-5b-fil-du-bois.png` });

// --- Pipette : source, puis une face cible par clic -----------------------------------------------------------------------------
await barre.locator("[data-planche-caler-pipette]").click();
check("Pipette : invite à cliquer la face source", /face dont le calage/.test((await barre.locator("[data-planche-caler-aide]").textContent()) ?? ""));
await cliquer(centre(m1, plateau));
check("Pipette : source prise, invite aux faces cibles", /faces qui reçoivent/.test((await barre.locator("[data-planche-caler-aide]").textContent()) ?? "") && (await pas()) === p1 + 1);
await cliquer(centre(m1, carre));
check("Pipette : le carré reçoit le calage du plateau en un pas", (await pas()) === p1 + 2 && JSON.stringify(await calage(carre.id)) === JSON.stringify(kf));
await cliquer(centre(m1, dessus));
check("Pipette : le dessus du cube le reçoit aussi, un pas de plus", (await pas()) === p1 + 3 && JSON.stringify(await calage(dessus.id)) === JSON.stringify(kf));
await page.screenshot({ path: `${OUT}/f12-5b-pipette.png` });
await vue.focus();
await page.keyboard.press("Escape");
await page.waitForTimeout(100);
check("Échap termine la pipette, la barre reste", (await barre.count()) === 1 && (await barre.locator("[data-planche-caler-pipette]").getAttribute("aria-pressed")) === "false");
await page.keyboard.press("Escape");
await page.waitForTimeout(100);

// --- Projection boîte sur les six faces du cube --------------------------------------------------------------------------------
await choisir(cube.map((f) => f.id));
const p2 = await pas();
await porte("l");
await barre.waitFor();
check("six faces : boîte et cylindrique offerts", !(await barre.locator("[data-planche-caler-projection='boite']").isDisabled()) && !(await barre.locator("[data-planche-caler-projection='cylindrique']").isDisabled()));
await barre.locator("[data-planche-caler-projection='boite']").click();
await page.waitForTimeout(150);
check("boîte : aperçu seul, poignées retirées, champs de décalage grisés", (await pas()) === p2 && (await poignees()).length === 0 && (await champ("decalageU").isDisabled()) && !(await champ("largeur").isDisabled()));
await page.screenshot({ path: `${OUT}/f12-5b-boite.png` });
await barre.locator("[data-planche-caler-valider]").click();
await page.waitForTimeout(200);
const kb = await Promise.all(cube.map((f) => calage(f.id)));
check("Caler (boîte) : un pas, les six faces partagent un repère boîte", (await pas()) === p2 + 1 && kb.every((k) => k?.projection === "boite" && JSON.stringify(k) === JSON.stringify(kb[0])), JSON.stringify(kb[0]));

// --- Clic droit : « Caler la texture » ------------------------------------------------------------------------------------------
await choisir([carre.id]);
const ec = await ecran(centre(m1, carre));
await page.mouse.click(ec.x, ec.y, { button: "right" });
await page.waitForTimeout(150);
const item = page.locator("[data-planche-menu-contextuel] [data-planche-menu='texture-unique']");
check("menu contextuel : « Caler la texture » actif sur une face texturée", (await item.count()) === 1 && /Caler la texture/.test((await item.textContent()) ?? "") && !(await item.isDisabled()));
await item.click();
await barre.waitFor();
check("le menu ouvre la barre sur le carré", (await barre.count()) === 1 && (await poignees()).length === 3);

// --- Téléphone -------------------------------------------------------------------------------------------------------------------
await page.setViewportSize({ width: 390, height: 844 });
await page.waitForTimeout(500);
const bb = await barre.boundingBox();
check("téléphone : la barre tient dans la largeur", !!bb && bb.x >= -1 && bb.x + bb.width <= 391, JSON.stringify(bb));
await page.screenshot({ path: `${OUT}/f12-5b-telephone.png` });
await page.setViewportSize({ width: 1440, height: 900 });
await vue.focus();
await page.keyboard.press("Escape");

check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
await browser.close();
console.log(echecs === 0 ? "Recette Caler la texture : tout est vert." : `Recette Caler la texture : ${echecs} échec(s).`);
process.exit(echecs === 0 ? 0 : 1);
