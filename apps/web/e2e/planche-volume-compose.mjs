/**
 * Recette « Volumes modifiables » de la Planche (famille F04 « Solides et booléens », lot 1 ; volume composé D2-F1-015 ;
 * maquettes `analyses/familles/F04-Solides/maquettes/f04-lot1a-option.png`, `f04-lot1b-ouvert.png`,
 * `f04-lot1c-retouche.png`, validées le 29.11.2026, point 40) :
 * - Union, Soustraction, Intersection : case « Garder les volumes modifiables » dans la vue, décochée par défaut ; cochée,
 *   la consigne le dit et la Soustraction pose un volume composé (un objet, sources gardées) ;
 * - double-clic : le volume s'ouvre (fil d'Ariane « (ouvert) » et « Fermer le volume », encart des sources, dernier
 *   résultat estompé) ; déplacer le volume retiré puis Fermer le volume : résultat recalculé en un pas ;
 * - Échap et clic hors du volume ferment aussi ; Annuler revient dans le volume ouvert ;
 * - Pousser/Tirer sur le résultat fermé : refus motivé, « Ouvrir le volume » et « Finaliser » ; Finaliser en fait un
 *   groupe ordinaire ; aucune erreur JavaScript. Captures dans OUT.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-volume-compose node apps/web/e2e/planche-volume-compose.mjs
 */
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { attendu } from "./lib-attente.mjs";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { pointVisiblePlanche } from "./lib-cible-planche.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-volume-compose";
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
await inscrireDansLaPage(page, `volume-compose-${Date.now()}@example.com`, "planche-volume-ci-123", BASE);
await page.waitForURL(/\/(accueil|projets)$/);
await page.goto(`${BASE}/sandbox`);
await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
await page.waitForFunction(() => !!window.fadiPlanche);
await page.waitForTimeout(800);

const vue = page.locator("[data-planche-vue]");
const etat = () =>
  page.evaluate(() => {
    const P = window.fadiPlanche;
    const m = P.modele();
    const occs = Object.values(m.racine.occurrences);
    const vc = (o) => m.definitions[o.definition]?.volumeCompose ?? null;
    return { occurrences: occs.map((o) => o.id), volumes: occs.map(vc), outil: P.outil(), pas: P.pas(), dans: P.dans() ?? null, selection: P.selection(), booleens: P.booleens(), operation: P.derniereOperation() };
  });
/** Volume (m³) de chaque objet de la racine, faces de sa définition (fermé : le résultat). */
const volumes = () =>
  page.evaluate(() => {
    const m = window.fadiPlanche.modele();
    const vol = (occ) => {
      const d = m.definitions[occ.definition].contenu;
      let v = 0;
      for (const f of Object.values(d.faces)) {
        const q = f.exterieur.map((s) => d.sommets[s].position);
        for (let i = 1; i + 1 < q.length; i++) {
          const a = q[0], b = q[i], c = q[i + 1];
          v += (a.x * (b.y * c.z - b.z * c.y) - a.y * (b.x * c.z - b.z * c.x) + a.z * (b.x * c.y - b.y * c.x)) / 6;
        }
      }
      return Math.round(Math.abs(v) * 1000) / 1000;
    };
    return Object.values(m.racine.occurrences).map(vol).sort((x, y) => x - y);
  });
const point = async (q) => pointVisiblePlanche(page, q);
const survoler = async (q) => {
  const e = await point(q);
  await page.mouse.move(e.x - 5, e.y - 3, { steps: 2 });
  await page.mouse.move(e.x, e.y, { steps: 3 });
  return e;
};
const cliquer = async (q, n = 1) => {
  const e = await survoler(q);
  await page.mouse.click(e.x, e.y, { clickCount: n });
  await page.waitForTimeout(80);
};
const saisir = async (t) => {
  await page.keyboard.type(t);
  await page.keyboard.press("Enter");
  await page.waitForTimeout(80);
};
const barreEtat = () => page.locator("[data-planche-etat]").innerText();
const selectionner = async () => {
  await vue.focus();
  await page.keyboard.press("Escape");
  await page.keyboard.press(" ");
};
const capture = (nom) => page.screenshot({ path: `${OUT}/${nom}.png` });
/** Rectangle, Pousser/Tirer, triple-clic, Ctrl + G : un groupe solide (méthode de la recette des lots 4 à 6). */
const boiteSolide = async (coin, dims, hauteur, interieur, vers = interieur) => {
  await vue.focus();
  await page.keyboard.press("r");
  await cliquer(coin);
  await survoler(vers);
  await saisir(dims);
  await page.keyboard.press("p");
  await cliquer(interieur);
  await saisir(hauteur);
  await selectionner();
  await cliquer({ ...interieur, z: Number(hauteur.replace(",", ".")) }, 3);
  await page.keyboard.press("Control+g");
  await page.waitForTimeout(80);
};
const outil = async (id) => {
  await vue.focus();
  await page.keyboard.press("Escape");
  let b = page.locator(`.planche-outils [data-planche-outil="${id}"]`);
  if ((await b.count()) !== 1) {
    await page.locator("[data-planche-plus]").click();
    await page.waitForSelector("[data-planche-grille]");
    b = page.locator(`[data-planche-grille] [data-planche-outil="${id}"]`);
  }
  await b.click();
  await page.waitForTimeout(80);
  return (await etat()).outil === id;
};

// --- Deux boîtes 2 × 2 × 1,5 chevauchées de 1 m (A : x de 0 à 2 ; B : x de 1 à 3) -------------------------------------
await boiteSolide({ x: 0, y: 0, z: 0 }, "2;2", "1,5", { x: 0.5, y: 0.5, z: 0 });
await boiteSolide({ x: 3, y: 2, z: 0 }, "2;2", "1,5", { x: 2.5, y: 1, z: 0 });
check("deux groupes solides à la racine", (await etat()).occurrences.length === 2, JSON.stringify(await volumes()));
const A = { x: 0.5, y: 0.5, z: 1.5 };
const B = { x: 2.5, y: 1, z: 1.5 };

// --- 1a : la case dans la vue ---------------------------------------------------------------------------------------------
const option = page.locator("[data-planche-volume-option]");
check("Soustraction choisie", await outil("soustraction"));
await attendu(page.waitForFunction(() => window.fadiPlanche.booleens() === "ok", null, { timeout: 60000 }), "moteur booléen chargé");
check("case « Garder les volumes modifiables » dans la vue", (await option.count()) === 1 && (await option.innerText()).includes("Garder les volumes modifiables"), await option.innerText().catch(() => ""));
check("décochée par défaut", !(await option.locator("input").isChecked()));
for (const id of ["union", "intersection"]) {
  await outil(id);
  check(`case offerte par ${id}`, (await option.count()) === 1);
}
await outil("ajuster");
check("Découpe : pas de case", (await option.count()) === 0);
await outil("soustraction");
await option.locator("input").check();
check("cochée : la consigne le dit", (await barreEtat()).includes("Les volumes resteront modifiables."), await barreEtat());
await cliquer(A);
check("1er solide : consigne du 2e, avec la mention", (await barreEtat()).includes("deuxième solide. Les volumes resteront modifiables."), await barreEtat());
await survoler(B);
await capture("f04-lot1a-option");
await cliquer(B);
let e = await etat();
check("Soustraction : un seul objet, volume composé fermé de 3 m³", e.occurrences.length === 1 && e.volumes[0]?.ouvert === false && e.volumes[0]?.sources.length === 2 && JSON.stringify(await volumes()) === "[3]", `${JSON.stringify(await volumes())} ; ${JSON.stringify(e.volumes[0]?.sources.map((s) => s.operation))}`);
const vol = e.occurrences[0];

// --- 1b : ouvrir au double-clic, encart, fil d'Ariane, déplacer le volume retiré, fermer ---------------------------------
await selectionner();
await cliquer(B, 2);
await page.waitForTimeout(200);
e = await etat();
check("double-clic : le volume s'ouvre (contexte du volume, sources posées)", e.dans === vol && (await page.evaluate((id) => { const m = window.fadiPlanche.modele(); return m.definitions[m.racine.occurrences[id].definition].volumeCompose.ouvert; }, vol)), JSON.stringify({ dans: e.dans }));
const encart = page.locator("[data-planche-volume-encart]");
check("encart : 2 volumes sources, base et retirée", (await encart.count()) === 1 && /2 volumes sources/.test(await encart.innerText()) && /base/.test(await encart.innerText()) && /retirée/.test(await encart.innerText()), await encart.innerText().catch(() => ""));
check("fil d'Ariane : « (ouvert) » et « Fermer le volume »", /\(ouvert\)/.test(await page.locator("[data-planche-fil]").innerText()) && (await page.locator("[data-planche-volume-fermer]").count()) === 1, await page.locator("[data-planche-fil]").innerText().catch(() => ""));
check("barre d'état : volume ouvert, sources modifiables", (await barreEtat()).includes("Volume composé ouvert : les volumes sources sont modifiables."), await barreEtat());
const pasOuvert = e.pas;
// Volume retiré (A, x de 0 à 2) déplacé de 1,10 m vers +y : le recouvrement devient 1 × 0,9 × 1,5 = 1,35 m³.
// (Sans Échap : dans le volume ouvert, Échap le fermerait.)
await vue.focus();
await page.keyboard.press(" ");
await cliquer({ x: 0.3, y: 0.3, z: 1.5 });
check("le volume retiré se sélectionne comme un groupe", (await etat()).selection.length === 1, JSON.stringify((await etat()).selection));
await vue.focus();
await page.keyboard.press("m");
await cliquer({ x: 0.3, y: 0.3, z: 1.5 });
await survoler({ x: 0.3, y: 1.3, z: 1.5 });
await page.keyboard.press("ArrowLeft");
await survoler({ x: 0.3, y: 1.4, z: 1.5 });
await saisir("1,1");
await capture("f04-lot1b-ouvert");
await page.locator("[data-planche-volume-fermer]").click();
await page.waitForTimeout(300);
e = await etat();
check("Fermer le volume : contexte racine, volume fermé, un pas de plus", e.dans === null && e.volumes[0]?.ouvert === false && e.pas >= pasOuvert + 1, JSON.stringify({ dans: e.dans, pas: e.pas, avant: pasOuvert }));
check("résultat recalculé : 6 − 1,35 = 4,65 m³", JSON.stringify(await volumes()) === "[4.65]", JSON.stringify(await volumes()));
check("barre d'état : recalculé", (await barreEtat()).includes("Volume composé recalculé."), await barreEtat());

// --- Annuler revient dans le volume ouvert ; Échap ferme ; clic hors du volume ferme -------------------------------------
await page.keyboard.press("Control+z");
await page.waitForTimeout(200);
e = await etat();
check("Annuler la fermeture : retour dans le volume ouvert", e.dans === vol, JSON.stringify({ dans: e.dans }));
await vue.focus();
await page.keyboard.press(" ");
await page.keyboard.press("Escape");
await page.waitForTimeout(300);
e = await etat();
check("Échap : le volume se ferme et se recalcule", e.dans === null && e.volumes[0]?.ouvert === false && JSON.stringify(await volumes()) === "[4.65]", JSON.stringify({ dans: e.dans, v: await volumes() }));
await cliquer({ x: 2.5, y: 1, z: 1.5 }, 2);
await page.waitForTimeout(200);
check("rouvert au double-clic", (await etat()).dans === vol);
await cliquer({ x: 8, y: 8, z: 0 });
await page.waitForTimeout(300);
e = await etat();
check("clic hors du volume : fermé", e.dans === null && e.volumes[0]?.ouvert === false, JSON.stringify({ dans: e.dans }));

// --- 1c : Pousser/Tirer sur le résultat fermé, refus et recours ------------------------------------------------------------
await vue.focus();
await page.keyboard.press("Escape");
await page.keyboard.press("p");
await cliquer({ x: 2.5, y: 1, z: 1.5 });
const recours = page.locator("[data-planche-volume-recours]");
check("Pousser/Tirer : refus motivé", (await barreEtat()).includes("Volume composé : ouvrez-le pour modifier ses volumes sources, ou finalisez-le pour le retoucher directement."), await barreEtat());
check("recours : « Ouvrir le volume » et « Finaliser »", (await recours.locator("[data-planche-volume-ouvrir]").count()) === 1 && (await recours.locator("[data-planche-volume-finaliser]").count()) === 1);
await capture("f04-lot1c-retouche");
await recours.locator("[data-planche-volume-ouvrir]").click();
await page.waitForTimeout(200);
check("Ouvrir le volume : ouvert", (await etat()).dans === vol);
await page.locator("[data-planche-volume-fermer]").click();
await page.waitForTimeout(300);
await vue.focus();
await page.keyboard.press("Escape");
await page.keyboard.press("p");
await cliquer({ x: 2.5, y: 1, z: 1.5 });
// Règle d'or (relecture Codex) : Finaliser est une commande complète — icône propre, raccourci affiché, « Outils ▾ ».
const boutonFinaliser = page.locator('[data-planche-volume-finaliser][data-planche-commande="finaliser-volume"]');
check("Finaliser : commande avec icône et raccourci (porte Modification, F)", (await boutonFinaliser.locator("svg").count()) === 1 && ((await boutonFinaliser.getAttribute("title")) ?? "").includes("Maj+Q, F"), await boutonFinaliser.getAttribute("title"));
await boutonFinaliser.click();
await page.waitForTimeout(200);
e = await etat();
check("Finaliser : groupe ordinaire, même volume", e.volumes[0] === null && JSON.stringify(await volumes()) === "[4.65]", JSON.stringify({ v: await volumes(), vc: e.volumes[0] }));
// Annuler rend le volume composé ; Finaliser au clavier (Ctrl+Maj+Espace, Maj+Q, F) sur le volume sélectionné.
await vue.focus();
await page.keyboard.press("Control+z");
await page.waitForTimeout(200);
check("annuler Finaliser : volume composé fermé", (await etat()).volumes[0]?.ouvert === false);
await page.keyboard.press("Space");
await cliquer({ x: 2.5, y: 1, z: 1.5 });
await page.keyboard.press("Control+Shift+Space");
await page.keyboard.press("Shift+Q");
await page.keyboard.press("f");
await page.waitForTimeout(200);
e = await etat();
check("Finaliser au clavier : groupe ordinaire, même volume", e.volumes[0] === null && JSON.stringify(await volumes()) === "[4.65]", JSON.stringify({ v: await volumes(), vc: e.volumes[0] }));

check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
await browser.close();
console.log(echecs ? `${echecs} échec(s)` : "Recette réussie");
process.exit(echecs ? 1 : 0);
