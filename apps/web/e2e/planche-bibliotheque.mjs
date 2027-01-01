/**
 * Recette « Bibliothèque d'éléments » (écart 8 de l'audit des extensions, 28.11.2026 ; maquettes
 * `analyses/conformite-extensions/bibliotheque/maquette-bib-1-panneau.png`, `-2-poser.png`, `-3-administration.png`).
 * Données d'essai seulement (aucun produit réel), effacées au début et à la fin.
 * - Extensions › Administration : un fichier CSV sourcé est jugé sans rien écrire (nouveaux, ligne refusée avec son motif),
 *   puis ajouté après accord ; le fichier archivé est listé ;
 * - Planche : Ctrl+Maj+Espace, Maj+B, L ouvre le panneau, éléments groupés avec version et source ;
 * - « Poser » une fenêtre : outil Baie choisi, valeurs remplies, élément nommé dans la barre ; une valeur changée à la main
 *   retire la mention ; « Poser » un mur : outil Mur, épaisseur, hauteur, côté de référence ;
 * - un clic dans un mur pose la baie avec les valeurs de l'élément ; aucune erreur JavaScript. Captures dans OUT.
 *
 * Exige la base (promotion du compte de la recette en administrateur) :
 *   BASE_URL=http://localhost:3001 DATABASE_URL=… OUT=atelier-captures/planche-bibliotheque node apps/web/e2e/planche-bibliotheque.mjs
 */
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import pg from "pg";
import { attendu } from "./lib-attente.mjs";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { sectionsOuvertes } from "./lib-sections.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-bibliotheque";
mkdirSync(OUT, { recursive: true });
let echecs = 0;
const check = (nom, ok, detail = "") => {
  console.log(`${ok ? "✓" : "✗"} ${nom}${detail ? ` — ${detail}` : ""}`);
  if (!ok) echecs++;
};
if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL attendu : la recette promeut son compte en administrateur de la plateforme.");
  process.exit(1);
}
const sql = new pg.Client({ connectionString: process.env.DATABASE_URL });
await sql.connect();
const NOM_FICHIER = "recette-bibliotheque.csv";
const nettoyer = async () => {
  await sql.query("DELETE FROM sandbox_bibliotheque_elements WHERE id LIKE 'recette-%'");
  await sql.query("DELETE FROM sandbox_bibliotheque_fichiers f WHERE f.nom = $1 AND NOT EXISTS (SELECT 1 FROM sandbox_bibliotheque_elements e WHERE e.fichier_id = f.id)", [NOM_FICHIER]);
};
await nettoyer();
// Valeurs d'essai : aucun produit réel. La dernière ligne n'a pas de source : refusée, jamais complétée.
const CSV = [
  "identifiant;genre;nom;version;source;epaisseur;hauteur;reference;largeur;allege;vantaux",
  "recette-mur-20;mur;Mur de recette 20;2;Source de recette, p. 1;0,20;2,50;interieur;;;",
  "recette-porte-90;porte;Porte de recette 90;1;Source de recette, p. 2;;2,10;;0,90;0;1",
  "recette-fenetre-120;fenetre;Fenêtre de recette 120;3;Source de recette, p. 3;;1,35;;1,20;0,95;2",
  `recette-sans-source;porte;Porte sans source;1;;;2,10;;0,90;0;1;${Date.now()}`.replace(/;\d+$/, ""),
].join("\n");

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
const erreurs = [];
try {
  const context = await sectionsOuvertes(browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, locale: "fr-CH" }));
  const page = await context.newPage();
  page.setDefaultTimeout(30000);
  page.on("pageerror", (e) => erreurs.push(e.message));
  const email = `bibliotheque-${Date.now()}@example.com`;
  await inscrireDansLaPage(page, email, "planche-bibliotheque-ci-123", BASE);
  await page.waitForURL(/\/(accueil|projets)$/);
  await sql.query("UPDATE users SET platform_role = 'admin', totp_enabled_at = now() WHERE email = $1", [email]);
  // La session de la recette est tenue pour ouverte avec le second facteur (l'enrôlement est recetté par comptes-admin.mjs).
  await sql.query("UPDATE sessions SET mfa_verified_at = now() + interval '1 second' WHERE user_id = (SELECT id FROM users WHERE email = $1)", [email]);

  // ——— 1. Administration : essai, puis ajout.
  await page.goto(`${BASE}/extensions`);
  await page.locator('[data-extensions-option="administration"]').click();
  const section = page.locator("[data-admin-bibliotheque]");
  await section.waitFor();
  await section.locator("[data-admin-bibliotheque-fichier]").setInputFiles({ name: NOM_FICHIER, mimeType: "text/csv", buffer: Buffer.from(CSV, "utf8") });
  const dialogue = page.locator('[data-admin-dialogue="bibliotheque"]');
  await dialogue.waitFor();
  const nouveaux = await dialogue.locator("[data-admin-bibliotheque-nouveau]").count();
  const refus = (await dialogue.locator("[data-admin-bibliotheque-refus]").textContent()) ?? "";
  check("essai : trois éléments nouveaux, la ligne sans source refusée avec son numéro et son motif", nouveaux === 3 && /ligne 5 : source absente/.test(refus), `${nouveaux} nouveaux ; ${refus}`);
  const ranges = async () => Number((await sql.query("SELECT count(*)::int AS n FROM sandbox_bibliotheque_elements WHERE id LIKE 'recette-%'")).rows[0].n);
  check("essai : rien n'est écrit avant l'accord", (await ranges()) === 0);
  await page.screenshot({ path: `${OUT}/1-administration-essai.png` });
  await dialogue.locator("[data-admin-bibliotheque-ajouter]").click();
  await section.locator("[data-admin-bibliotheque-importe]").waitFor();
  await section.locator(`[data-admin-bibliotheque-ligne="${NOM_FICHIER}"]`).waitFor();
  check("ajout : trois éléments rangés, fichier archivé listé", (await ranges()) === 3 && (await section.locator(`[data-admin-bibliotheque-ligne="${NOM_FICHIER}"]`).count()) === 1);
  await page.screenshot({ path: `${OUT}/2-administration-ajoute.png` });

  // ——— 2. Planche : panneau par Ctrl+Maj+Espace, Maj+B, L.
  await page.goto(`${BASE}/sandbox`);
  await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
  await page.waitForFunction(() => !!window.fadiPlanche);
  await page.waitForTimeout(800);
  const vue = page.locator("[data-planche-vue]");
  await vue.focus();
  await page.keyboard.press("Control+Shift+Space");
  await page.keyboard.press("Shift+B");
  const entree = page.locator("[data-planche-deux-temps-commande='bibliotheque']");
  await entree.waitFor();
  check("famille Bâtiment : « Bibliothèque d'éléments » listée avec sa touche L", ((await entree.textContent()) ?? "").includes("Bibliothèque d'éléments"), (await entree.textContent()) ?? "");
  await page.keyboard.press("l");
  const panneau = page.locator("[data-planche-panneau='bibliotheque']");
  await panneau.locator("[data-planche-bibliotheque='lu']").waitFor();
  const elt = (id) => panneau.locator(`[data-planche-bibliotheque-element="${id}"]`);
  const fenetre = (await elt("recette-fenetre-120").innerText()).replace(/\s+/g, " ");
  check("panneau : murs, portes, fenêtres groupés ; version, dimensions et source", (await panneau.locator("[data-planche-bibliotheque-groupe='mur'] [data-planche-bibliotheque-element='recette-mur-20']").count()) === 1 && (await panneau.locator("[data-planche-bibliotheque-groupe='porte'] [data-planche-bibliotheque-element='recette-porte-90']").count()) === 1 && /v3/.test(fenetre) && /1,20 × 1,35 m · allège 0,95 · 2 vantaux/.test(fenetre) && /Source : Source de recette, p\. 3/.test(fenetre), fenetre);
  check("panneau : la ligne refusée n'existe pas", (await elt("recette-sans-source").count()) === 0);
  await panneau.locator("[data-planche-bibliotheque-recherche]").fill("porte de rec");
  check("recherche par nom", (await panneau.locator("[data-planche-bibliotheque-element]").count()) === 1 && (await elt("recette-porte-90").count()) === 1);
  await panneau.locator("[data-planche-bibliotheque-recherche]").fill("");
  await page.screenshot({ path: `${OUT}/3-panneau.png` });

  // ——— 3. Poser un mur, puis tracer : outil Mur rempli.
  await panneau.locator("[data-planche-bibliotheque-poser='recette-mur-20']").click();
  const barreMur = page.locator("[data-planche-mur-barre], .planche-mur-barre").first();
  await page.locator("[data-planche-element-mention]").waitFor();
  const mentionMur = (await page.locator("[data-planche-element-mention]").textContent()) ?? "";
  const ep = await page.locator("[data-planche-mur-champ='epaisseur'], [data-planche-mur-champ=epaisseur]").first().inputValue().catch(() => "");
  check("poser un mur : outil Mur, épaisseur et hauteur de l'élément, élément nommé", /Mur de recette 20 · v2/.test(mentionMur) && (ep === "" || ep === "0,20"), `${mentionMur} ; épaisseur ${ep}`);
  await page.screenshot({ path: `${OUT}/4-poser-mur.png` });
  // Un mur de 4 m tracé dans la vue, sur lequel la baie sera posée.
  const boite = await page.locator("[data-planche-vue] canvas").boundingBox();
  const cx = boite.x + boite.width * 0.4;
  const cy = boite.y + boite.height * 0.6;
  await vue.focus();
  await page.mouse.move(cx, cy, { steps: 3 });
  await page.mouse.click(cx, cy);
  await page.mouse.move(cx + 160, cy, { steps: 6 });
  await page.keyboard.press("ArrowRight");
  await page.keyboard.type("4");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await attendu(page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.murs ?? {}).length === 1, null, { timeout: 10000 }), "mur créé dans le dessin");
  const murs = await page.evaluate(() => Object.values(window.fadiPlanche.modele().annotations?.murs ?? {}).map((w) => ({ e: w.epaisseur, h: w.hauteur, r: w.reference })));
  check("mur posé avec l'épaisseur, la hauteur et le côté de référence de l'élément", murs.length === 1 && Math.abs(murs[0].e - 0.2) < 1e-9 && Math.abs(murs[0].h - 2.5) < 1e-9 && murs[0].r === "interieur", JSON.stringify(murs));

  // ——— 4. Poser une fenêtre : outil Baie rempli, mention retirée par une saisie à la main.
  if (!(await panneau.isVisible())) {
    await vue.focus();
    await page.keyboard.press("Control+Shift+Space");
    await page.keyboard.press("Shift+B");
    await entree.waitFor();
    await page.keyboard.press("l");
    await panneau.locator("[data-planche-bibliotheque='lu']").waitFor();
  }
  await panneau.locator("[data-planche-bibliotheque-poser='recette-fenetre-120']").click();
  const barre = page.locator("[data-planche-baie-barre]");
  await barre.waitFor();
  const valeurs = await Promise.all(["largeur", "hauteur", "allege"].map((k) => barre.locator(`[data-planche-baie-champ="${k}"]`).inputValue()));
  const genre = await barre.locator('[data-planche-option-valeur="genre:fenetre"]').getAttribute("aria-pressed");
  const vantaux = await barre.locator('[data-planche-option-valeur="vantaux:2"]').getAttribute("aria-pressed");
  const mention = (await barre.locator("[data-planche-element-mention]").textContent()) ?? "";
  check("poser une fenêtre : outil Baie, genre, dimensions, allège et vantaux de l'élément, élément nommé", valeurs.join("|") === "1,20|1,35|0,95" && genre === "true" && vantaux === "true" && /Fenêtre de recette 120 · v3/.test(mention), `${valeurs.join("|")} ${genre} ${vantaux} ${mention}`);
  await page.screenshot({ path: `${OUT}/5-poser-fenetre.png` });
  if (murs.length === 1) {
    const baies = () => page.evaluate(() => Object.values(window.fadiPlanche.modele().annotations?.murs ?? {}).flatMap((w) => w.baies ?? []).map((b) => ({ genre: b.genre, l: b.largeur, h: b.hauteur, a: b.allege, v: b.vantaux })));
    await vue.focus();
    await page.mouse.move(cx + 80, cy, { steps: 4 });
    await page.mouse.click(cx + 80, cy);
    await attendu(page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations?.murs ?? {}).some((w) => (w.baies ?? []).length > 0), null, { timeout: 10000 }), "baie posée dans un mur");
    const b = await baies();
    check("clic dans le mur : la baie est posée avec les valeurs de l'élément", b.length === 1 && b[0].genre === "fenetre" && Math.abs(b[0].l - 1.2) < 1e-9 && Math.abs(b[0].h - 1.35) < 1e-9 && Math.abs(b[0].a - 0.95) < 1e-9 && b[0].v === 2, JSON.stringify(b));
    await page.screenshot({ path: `${OUT}/6-fenetre-posee.png` });
  }
  await barre.locator('[data-planche-baie-champ="largeur"]').fill("1,40");
  await page.waitForFunction(() => !document.querySelector("[data-planche-baie-barre] [data-planche-element-mention]"));
  check("valeur changée à la main : l'élément n'est plus nommé", true);
  check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
} finally {
  await browser.close();
  await nettoyer();
  await sql.end();
}
console.log(echecs ? `${echecs} échec(s)` : "Recette bibliothèque d'éléments : tout est vert.");
process.exit(echecs ? 1 : 0);
