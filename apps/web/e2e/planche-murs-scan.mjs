/**
 * Recette « Murs depuis un plan scanné » de la Planche (cas 4 du catalogue des extensions, lot C1, suite point 5b :
 * D4-F23-036 ; maquette `cas-4/maquettes/c1-suite-5b-scan.png` ; « Ok » de Roch sur le point 20, dont 20e) :
 * - un plan poché PNG (10 × 8 m à 2 cm le pixel : murs de 0,30 m, cloison de 0,10 m, porte de 0,90 m, fenêtre de 1,60 m)
 *   importé comme fond ; non calé, la commande refuse et le dit ;
 * - calé par deux points (longueur), la commande (Ctrl+Maj+Espace, Maj+B, Q) détecte hors du fil principal : 5 murs
 *   proposés un par un, épaisseur au cm, écart au trait au mm, propositions dessinées sur le fond ;
 * - les largeurs de baies viennent des pixels calés du PNG, sans calque ; Entrée accepte un mur et ses baies en un pas ;
 * - Suppr rejette sans pas, Tab passe ; réglage illisible refusé ; Annuler revient
 *   (la proposition redevient à accepter, Rétablir la rend acceptée) ;
 * - aucune erreur JavaScript. Captures dans OUT.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-murs-scan node apps/web/e2e/planche-murs-scan.mjs
 */
import { mkdirSync } from "node:fs";
import { deflateSync } from "node:zlib";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-murs-scan";
mkdirSync(OUT, { recursive: true });
let echecs = 0;
const check = (nom, ok, detail = "") => {
  console.log(`${ok ? "✓" : "✗"} ${nom}${detail ? ` — ${detail}` : ""}`);
  if (!ok) echecs++;
};

/** Plan poché de recette (valeurs de dessin) : 540 × 440 px à 2 cm le pixel, 20 px de marge. */
function planPoche() {
  const L = 540;
  const H = 440;
  const g = new Uint8Array(L * H).fill(245);
  const X = (m) => 20 + Math.round(m / 0.02);
  const remplir = (x0, y0, x1, y1, v) => {
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) g[y * L + x] = v;
  };
  remplir(X(0), X(0), X(10) - 1, X(0.3) - 1, 30);
  remplir(X(0), X(7.7), X(10) - 1, X(8) - 1, 30);
  remplir(X(0), X(0), X(0.3) - 1, X(8) - 1, 30);
  remplir(X(9.7), X(0), X(10) - 1, X(8) - 1, 30);
  remplir(X(4.95), X(0.3), X(5.05) - 1, X(7.7) - 1, 30);
  remplir(X(2), X(7.7), X(2.9) - 1, X(8) - 1, 245); // porte
  remplir(X(6), X(0), X(7.6) - 1, X(0.3) - 1, 245); // fenêtre
  remplir(X(6), X(0.15), X(7.6) - 1, X(0.15), 30); // vitrage
  return { L, H, g };
}

function png({ L, H, g }) {
  const crc = (b) => {
    let c = ~0;
    for (const x of b) {
      c ^= x;
      for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
    return ~c >>> 0;
  };
  const bloc = (type, data) => {
    const t = Buffer.from(type);
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const c = Buffer.alloc(4);
    c.writeUInt32BE(crc(Buffer.concat([t, data])));
    return Buffer.concat([len, t, data, c]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(L, 0);
  ihdr.writeUInt32BE(H, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const lignes = Buffer.alloc((L * 3 + 1) * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < L; x++) lignes.set([g[y * L + x], g[y * L + x], g[y * L + x]], y * (L * 3 + 1) + 1 + x * 3);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), bloc("IHDR", ihdr), bloc("IDAT", deflateSync(lignes)), bloc("IEND", Buffer.alloc(0))]);
}

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, locale: "fr-CH" });
const page = await context.newPage();
// Écouteur posé à la création de la page : le sélecteur de fichier ouvert sous charge n'échappe pas à la recette (#606).
page.on("filechooser", () => {});
page.setDefaultTimeout(30000);
const erreurs = [];
page.on("pageerror", (e) => erreurs.push(e.message));
await inscrireDansLaPage(page, `scan-${Date.now()}@example.com`, "planche-murs-scan-ci-123", BASE);
await page.waitForURL(/\/(accueil|projets)$/);
await page.goto(`${BASE}/sandbox`);
await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
await page.waitForFunction(() => !!window.fadiPlanche);
await page.waitForTimeout(800);

const modele = () => page.evaluate(() => window.fadiPlanche.modele());
const pas = () => page.evaluate(() => window.fadiPlanche.pas());
const fonds = async () => Object.values((await modele()).annotations?.fonds ?? {});
const murs = async () => Object.values((await modele()).annotations?.murs ?? {});
const vue = page.locator("[data-planche-vue]");
const panneau = page.locator("[data-planche-murs-scan]");
const ecran = async (p) => {
  const b = await page.locator("[data-planche-vue] canvas").first().boundingBox();
  const e = await page.evaluate((q) => window.fadiPlanche.versEcran(q), p);
  return { x: b.x + e.x, y: b.y + e.y };
};
const cliquerFond = async (q) => {
  const fermer = page.locator("[data-planche-panneau='fonds'] .canevas-fermer");
  if (await fermer.count()) await fermer.evaluate((b) => b.click());
  await page.waitForTimeout(100);
  await vue.focus();
  const e = await ecran(q);
  await page.mouse.move(e.x, e.y, { steps: 4 });
  await page.mouse.click(e.x, e.y);
  await page.waitForTimeout(80);
};
const ouvrir = async () => {
  await vue.focus();
  await page.keyboard.press("Control+Shift+Space");
  await page.keyboard.press("Shift+B");
  await page.locator("[data-planche-deux-temps-commande='murs-scan']").waitFor();
  await page.keyboard.press("q");
  await panneau.waitFor();
};
const message = () => page.locator("[data-planche-etat]").first().textContent().then((t) => t ?? "");

// --- Fond non calé : refusé, dit -----------------------------------------------------------------------------------------
await vue.focus();
const choix = page.waitForEvent("filechooser");
await page.keyboard.press("Control+Alt+Shift+F3");
await (await choix).setFiles({ name: "releve-1974.png", mimeType: "image/png", buffer: png(planPoche()) });
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.fonds ?? {}).length === 1);
await ouvrir();
check("la commande ouvre le panneau « Murs depuis un plan scanné »", (await page.evaluate(() => window.fadiPlanche.panneau())) === "murs-scan");
await page.waitForSelector("[data-planche-murs-scan='refuse'] [data-planche-murs-scan-erreur]");
check("fond non calé : refusé, dit, « Accepter » grisé", /Fond non calé/.test((await panneau.locator("[data-planche-murs-scan-erreur]").textContent()) ?? "") && (await panneau.locator("[data-planche-murs-scan-accepter]").isDisabled()));
await panneau.locator("[data-planche-murs-scan-fermer]").click();

// --- Calage par longueur : 2 cm le pixel ---------------------------------------------------------------------------------
await vue.focus();
await page.keyboard.press("Control+Alt+Shift+F2");
const pas0 = await pas();
await cliquerFond({ x: 0.5, y: 0.5, z: 0 });
await page.waitForFunction((n) => window.fadiPlanche.pas() === n + 1, pas0);
await cliquerFond({ x: 4.5, y: 0.5, z: 0 });
await page.waitForFunction((n) => window.fadiPlanche.pas() === n + 2, pas0);
let [f] = await fonds();
const [A, B] = f.points;
const longueur = (Math.hypot(B.pixel.u - A.pixel.u, B.pixel.v - A.pixel.v) * 0.02).toFixed(6);
await page.locator("[data-planche-fonds-longueur]").fill(longueur);
await page.locator("[data-planche-fonds-longueur]").press("Enter");
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations.fonds)[0].longueur !== null);
await vue.focus();
await page.keyboard.press("Control+Alt+Shift+F4");
await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations.fonds)[0].cale);
[f] = await fonds();
check("fond calé à 2 cm le pixel", Math.abs(f.pose.echelle - 0.02) < 1e-6, String(f.pose.echelle));
await page.keyboard.press("Escape");
await page.keyboard.press(" ");

// --- Détection --------------------------------------------------------------------------------------------------------
await ouvrir();
await page.waitForSelector("[data-planche-murs-scan='pret']", { timeout: 20000 });
check("réglages de départ : 0,08 à 0,50 m, 0,50 m au moins", (await panneau.locator("[data-planche-murs-scan-saisie='epaisseurMin']").inputValue()) === "0,08" && (await panneau.locator("[data-planche-murs-scan-saisie='epaisseurMax']").inputValue()) === "0,50" && (await panneau.locator("[data-planche-murs-scan-saisie='longueur']").inputValue()) === "0,50");
const lignes = () => panneau.locator("[data-planche-murs-scan-ligne]").evaluateAll((l) => l.map((x) => ({ id: x.getAttribute("data-planche-murs-scan-ligne"), etat: x.getAttribute("data-etat"), e: Number(x.getAttribute("data-epaisseur")), l: Number(x.getAttribute("data-longueur")), ecart: Number(x.getAttribute("data-ecart")), baies: [...x.querySelectorAll("[data-planche-murs-scan-baie]")].map((b) => b.getAttribute("data-planche-murs-scan-baie")) })));
let l = await lignes();
check("5 murs proposés : 4 de 0,30 m, une cloison de 0,10 m ; le premier en cours", l.length === 5 && l.filter((x) => x.e === 0.3).length === 4 && l.filter((x) => x.e === 0.1).length === 1 && l[0].etat === "en-cours" && l.slice(1).every((x) => x.etat === "a-venir"), JSON.stringify(l.map((x) => [x.id, x.e, x.l.toFixed(2), x.baies])));
check("une porte et une fenêtre relevées", l.flatMap((x) => x.baies).sort().join(",") === "fenetre,porte");
const largeurBaieTemoin = { porte: 0.90, fenetre: 1.60 };
for (const [genre, largeur] of Object.entries(largeurBaieTemoin)) {
  const baie = panneau.locator(`[data-planche-murs-scan-baie='${genre}']`);
  const texte = (await baie.count()) === 1 ? (await baie.textContent()) ?? "" : "";
  check(`largeur mesurée dans le PNG (${genre}) : ${largeur.toFixed(2)} m`,
    // Jeton numérique complet (« Porte 0,90 m ») : une sous-chaîne accepterait aussi « 10,90 » (revue Codex de #760).
    // Le signe fait partie du jeton (revue #760) : « -0,90 » ou « −0,90 » ne passent pas pour « 0,90 ».
    (texte.match(/[-\u2212]?\d+(?:,\d+)?\s*m\b/g) ?? []).map((x) => x.replace(/\s*m$/, "")).join("|") === largeur.toFixed(2).replace(".", ","), texte);
}
check("écart au trait affiché au mm (sous 5 mm)", l.every((x) => x.ecart < 5));
check("propositions dessinées sur le fond : une en cours, quatre à venir", JSON.stringify(await page.evaluate(() => window.fadiPlanche.propositionsMurs())) === JSON.stringify({ "a-venir": 4, courante: 1, baies: l[0].baies.length }), JSON.stringify(await page.evaluate(() => window.fadiPlanche.propositionsMurs())));
check("détection : rien n'est modifié", (await murs()).length === 0);
await page.screenshot({ path: `${OUT}/scan-propositions.png` });

// --- Entrée : accepter le mur en cours (un pas), avec sa baie ----------------------------------------------------------
const premier = l[0];
const pasAvant = await pas();
await panneau.focus();
await page.keyboard.press("Enter");
await page.waitForFunction((n) => window.fadiPlanche.pas() === n + 1, pasAvant);
let w = await murs();
check("Entrée accepte : un mur de la Planche, épaisseur relevée, un pas", w.length === 1 && w[0].epaisseur === premier.e && Math.abs(w[0].axe[0].z - f.altitude) < 1e-9, JSON.stringify(w.map((x) => [x.epaisseur, x.hauteur])));
const baiesPosees = w[0]?.baies ?? [];
check("ses ouvertures issues du raster sont réellement posées dans le mur, aux largeurs relevées",
  premier.baies.length > 0 && baiesPosees.length === premier.baies.length &&
    baiesPosees.every((b, i) => b.genre === premier.baies[i] && Math.abs(b.largeur - largeurBaieTemoin[b.genre]) < 1e-6),
  JSON.stringify(baiesPosees.map((b) => [b.genre, b.largeur])));
const murTemoin = w[0]?.id;
check("message : mur accepté, écart au trait, proposition suivante", /Mur 1 accepté \(0,30 × .* m, écart au trait \d+ mm\) · proposition suivante : mur 2/.test(await message()), await message());
l = await lignes();
check("ligne 1 « accepté », ligne 2 en cours", l[0].etat === "accepte" && l[1].etat === "en-cours");

// --- Suppr : rejeter ; Tab : passer -------------------------------------------------------------------------------------
await panneau.focus();
await page.keyboard.press("Delete");
await page.waitForFunction(() => document.querySelector("[data-planche-murs-scan-ligne='m2']")?.getAttribute("data-etat") === "rejete");
check("Suppr rejette : rien n'est posé ni ajouté à l'historique",
  (await murs()).length === 1 && (await pas()) === pasAvant + 1 && /Mur 2 rejeté/.test(await message()));
await panneau.focus();
await page.keyboard.press("Tab");
await page.waitForFunction(() => document.querySelector("[data-planche-murs-scan-ligne='m4']")?.getAttribute("data-etat") === "en-cours");
check("Tab passe à la suivante : le mur 3 reste à venir", (await lignes())[2].etat === "a-venir");
const avantSecond = await pas();
await panneau.locator("[data-planche-murs-scan-accepter]").click();
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.murs ?? {}).length === 2);
check("Accepter (bouton) : second mur posé, en un seul pas", (await lignes())[3].etat === "accepte" && (await pas()) === avantSecond + 1);
check("propositions dessinées : deux acceptées", (await page.evaluate(() => window.fadiPlanche.propositionsMurs()))?.acceptees === 2);
await page.screenshot({ path: `${OUT}/scan-acceptes.png` });

// --- Réglage illisible ---------------------------------------------------------------------------------------------------
await panneau.locator("[data-planche-murs-scan-saisie='epaisseurMin']").fill("0,60");
await page.waitForSelector("[data-planche-murs-scan='refuse'] [data-planche-murs-scan-erreur]");
check("épaisseur 0,60 à 0,50 : refusé, dit", /Réglage illisible/.test((await panneau.locator("[data-planche-murs-scan-erreur]").textContent()) ?? ""));
await panneau.locator("[data-planche-murs-scan-saisie='epaisseurMin']").fill("0,08");
await page.waitForSelector("[data-planche-murs-scan='pret']", { timeout: 20000 });

// --- Annuler -------------------------------------------------------------------------------------------------------------
await panneau.locator("[data-planche-murs-scan-fermer]").click();
await vue.focus();
await page.keyboard.press("Control+Z");
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.murs ?? {}).length === 1);
const apresRetrait = await murs();
check("Annuler : le dernier mur accepté est retiré, le mur témoin et ses baies restent, retour au pas précédent",
  apresRetrait.length === 1 && apresRetrait[0].id === murTemoin &&
    JSON.stringify(apresRetrait[0].baies ?? []) === JSON.stringify(baiesPosees) &&
    (await pas()) === avantSecond);
// Relecture #620 : la décision suit l'historique ; le mur annulé redevient une proposition à accepter, Rétablir la rend acceptée.
await ouvrir();
await page.waitForSelector("[data-planche-murs-scan='pret']", { timeout: 20000 });
// La détection reprend à la réouverture : attendre les cinq lignes et le mur 1 « accepté » (état observable).
await page.waitForFunction(() => document.querySelectorAll("[data-planche-murs-scan-ligne]").length === 5 && document.querySelector("[data-planche-murs-scan-ligne='m1']")?.getAttribute("data-etat") === "accepte", undefined, { timeout: 20000 });
let apresAnnuler = await lignes();
check("Annuler : la proposition du mur retiré n'est plus « acceptée », le mur 1 l'est toujours", apresAnnuler[0].etat === "accepte" && apresAnnuler[3].etat !== "accepte", JSON.stringify(apresAnnuler.map((x) => [x.id, x.etat])));
await page.locator("[data-planche-retablir]").click();
await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.murs ?? {}).length === 2);
await page.waitForFunction(() => document.querySelector("[data-planche-murs-scan-ligne='m4']")?.getAttribute("data-etat") === "accepte");
check("Rétablir : le mur revient et sa proposition est de nouveau « acceptée »", (await lignes())[3].etat === "accepte");

check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
await browser.close();
if (echecs) {
  console.error(`${echecs} contrôle(s) en échec`);
  process.exit(1);
}
console.log("Recette murs depuis un plan scanné : tout est vert.");
