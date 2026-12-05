/**
 * Recette « Bibliothèque de matières et palettes » de la Planche (famille F12, lot 2, validation #93 du 4.12.2026 ;
 * maquettes `analyses/familles/F12-Matieres/maquettes/f12-lot2a-*.png` à `f12-lot2d-*.png`). Données d'essai seulement
 * (aucune matière réelle), effacées au début et à la fin.
 * - Affectation : l'administrateur importe un fichier CSV sourcé après l'essai (ligne refusée avec son motif) ; la Planche
 *   lit la bibliothèque (Ctrl+Maj+Espace, Maj+M, Maj+M), catégories du fichier, recherche ; « Ajouter et peindre » copie
 *   la matière en un pas avec sa provenance, la choisit pour le Pot de peinture ; un deuxième ajout ne duplique rien ;
 * - Rendu : la face peinte porte la matière, de la couleur et de l'opacité du fichier ;
 * - Réouverture : la Planche rouverte garde la matière et sa provenance (identifiant, version, source) ;
 * - Format : la palette exportée (Maj+M, Maj+P) transporte nom, couleur, opacité, épaisseur, source, provenance et omet
 *   la hachure et l'emploi ; une palette illisible est refusée sans rien changer ;
 * - Substitutions : une palette importée (Maj+M, Maj+I) montre son bilan (déjà là, ajoutée, renommée « (2) »), ajoute
 *   en un pas sans modifier l'existant ; Annuler rétablit ;
 * - téléphone ; aucune erreur JavaScript. Captures dans OUT.
 *
 * Exige la base (promotion du compte de la recette en administrateur) :
 *   BASE_URL=http://localhost:3001 DATABASE_URL=… OUT=atelier-captures/planche-matieres-bibliotheque node apps/web/e2e/planche-matieres-bibliotheque.mjs
 */
import { mkdirSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";
import pg from "pg";
import { inscrireDansLaPage } from "./lib-inscription.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-matieres-bibliotheque";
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
const NOM_FICHIER = "recette-matieres.csv";
const nettoyer = async () => {
  await sql.query("DELETE FROM sandbox_bibliotheque_matieres WHERE id LIKE 'recette-%'");
  await sql.query("DELETE FROM sandbox_bibliotheque_fichiers f WHERE f.nom = $1 AND NOT EXISTS (SELECT 1 FROM sandbox_bibliotheque_matieres m WHERE m.fichier_id = f.id) AND NOT EXISTS (SELECT 1 FROM sandbox_bibliotheque_elements e WHERE e.fichier_id = f.id)", [NOM_FICHIER]);
};
await nettoyer();
// Valeurs d'essai : aucune matière réelle. La dernière ligne a une couleur illisible : refusée, jamais devinée.
const CSV = [
  "identifiant;nom;categorie;couleur;version;source;opacite;epaisseur",
  "recette-chene;Chêne de recette;Bois;#A77A4A;2;Source de recette, p. 1;;0,022",
  "recette-meleze;Mélèze de recette;Bois;#c49a68;1;Source de recette, p. 2;;",
  "recette-verre;Verre de recette;Verre;#9cc3d8;1;Source de recette, p. 3;40 %;",
  "recette-zinc;Zinc de recette;Métal;gris anthracite;1;Source de recette, p. 4;;",
].join("\n");

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
const erreurs = [];
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, locale: "fr-CH", acceptDownloads: true });
  const page = await context.newPage();
  page.on("filechooser", () => {}); // règle 11 c : aucun sélecteur natif ne reste ouvert (import du CSV et des palettes)
  page.setDefaultTimeout(30000);
  page.on("pageerror", (e) => erreurs.push(e.message));
  const email = `matieres-bib-${Date.now()}@example.com`;
  await inscrireDansLaPage(page, email, "planche-matieres-bib-ci-123", BASE);
  await page.waitForURL(/\/(accueil|projets)$/);
  await sql.query("UPDATE users SET platform_role = 'admin', totp_enabled_at = now() WHERE email = $1", [email]);
  await sql.query("UPDATE sessions SET mfa_verified_at = now() + interval '1 second' WHERE user_id = (SELECT id FROM users WHERE email = $1)", [email]);

  // ——— 1. Administration : essai, puis ajout.
  await page.goto(`${BASE}/extensions`);
  await page.locator('[data-extensions-option="administration"]').click();
  const section = page.locator("[data-admin-matieres]");
  await section.waitFor();
  await section.locator("[data-admin-matieres-fichier]").setInputFiles({ name: NOM_FICHIER, mimeType: "text/csv", buffer: Buffer.from(CSV, "utf8") });
  const dialogue = page.locator('[data-admin-dialogue="matieres"]');
  await dialogue.waitFor();
  const nouvelles = await dialogue.locator("[data-admin-matieres-nouveau]").count();
  const refus = (await dialogue.locator("[data-admin-matieres-refus]").textContent()) ?? "";
  check("essai : trois matières nouvelles, la couleur illisible refusée avec son numéro de ligne et son motif", nouvelles === 3 && /ligne 5 : couleur illisible/.test(refus), `${nouvelles} ; ${refus}`);
  const rangees = async () => Number((await sql.query("SELECT count(*)::int AS n FROM sandbox_bibliotheque_matieres WHERE id LIKE 'recette-%'")).rows[0].n);
  check("essai : rien n'est écrit avant l'accord", (await rangees()) === 0);
  await dialogue.screenshot({ path: `${OUT}/f12-2b-administration.png` });
  await dialogue.locator("[data-admin-matieres-ajouter]").click();
  await section.locator("[data-admin-matieres-importe]").waitFor();
  check("ajout : trois matières rangées, fichier archivé listé", (await rangees()) === 3 && (await section.locator(`[data-admin-matieres-ligne="${NOM_FICHIER}"]`).count()) === 1);

  // ——— 2. Planche : deux faces, porte Maj+M.
  await page.goto(`${BASE}/sandbox`);
  await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
  await page.waitForFunction(() => !!window.fadiPlanche);
  await page.waitForTimeout(800);
  const P = (f, a) => page.evaluate(f, a);
  const modele = () => P(() => window.fadiPlanche.modele());
  const pas = () => P(() => window.fadiPlanche.pas());
  const vue = page.locator("[data-planche-vue]");
  const boite = async () => page.locator("[data-planche-vue] canvas").boundingBox();
  const ecran = async (q) => { const b = await boite(); const e = await page.evaluate((x) => window.fadiPlanche.versEcran(x), q); return { x: b.x + e.x, y: b.y + e.y }; };
  const cliquer = async (q) => { const e = await ecran(q); await page.mouse.move(e.x, e.y, { steps: 4 }); await page.mouse.click(e.x, e.y); await page.waitForTimeout(60); };
  const saisir = async (t) => { await page.keyboard.type(t); await page.keyboard.press("Enter"); await page.waitForTimeout(80); };
  const rect = async (coin, dims) => { await vue.focus(); await page.keyboard.press("r"); await cliquer(coin); await saisir(dims); };
  const panneau = page.locator("[data-planche-panneau='materiaux']");
  const porte = async (...touches) => {
    await vue.focus();
    await page.keyboard.press("Escape");
    await page.keyboard.press("Control+Shift+Space");
    await page.keyboard.press("Shift+M");
    await page.locator("[data-planche-deux-temps-commande='materiaux']").waitFor();
    for (const t of touches) await page.keyboard.press(t);
    await page.waitForTimeout(150);
  };
  const matieres = async () => Object.values((await modele()).annotations?.materiaux ?? {});
  await rect({ x: 0, y: 0, z: 0 }, "4;3");
  await rect({ x: 5, y: 0, z: 0 }, "2;3");
  check("deux faces dessinées", Object.keys((await modele()).racine.faces).length === 2);

  await porte();
  const commandes = await page.locator("[data-planche-deux-temps-commande]").evaluateAll((l) => l.map((x) => x.getAttribute("data-planche-deux-temps-commande")));
  check("la porte Maj+M montre Bibliothèque de matières, Exporter et Importer la palette", ["bibliotheque-materiaux", "exporter-palette", "importer-palette"].every((x) => commandes.includes(x)), commandes.join(", "));
  await page.keyboard.press("Shift+M");
  await panneau.locator("[data-planche-matieres-bibliotheque='lu']").waitFor();

  // ——— 3. Onglet Bibliothèque : catégories, recherche, fiche.
  const vignettes = () => panneau.locator("[data-planche-matieres-vignette^='recette-']");
  const puces = await panneau.locator("[data-planche-matieres-categorie]").allTextContents();
  check("Maj+M, Maj+M ouvre l'onglet Bibliothèque : trois vignettes, catégories du fichier avec leur nombre", (await vignettes().count()) === 3 && puces.includes("Bois (2)") && puces.includes("Verre (1)") && !puces.some((x) => /Métal/.test(x)), puces.join(" | "));
  await panneau.locator("[data-planche-matieres-categorie='Verre']").click();
  check("filtre par catégorie : Verre seule", (await vignettes().count()) === 1);
  await panneau.locator("[data-planche-matieres-categorie='']").click();
  await panneau.locator("[data-planche-matieres-bibliotheque-recherche]").fill("MELEZE");
  check("recherche sans accents ni casse", (await vignettes().count()) === 1);
  await panneau.locator("[data-planche-matieres-bibliotheque-recherche]").fill("");
  await panneau.locator("[data-planche-matieres-vignette='recette-chene']").click();
  const fiche = (await panneau.locator("[data-planche-matieres-fiche='recette-chene']").textContent()) ?? "";
  check("fiche : couleur, épaisseur, source, version, fichier", /#a77a4a/.test(fiche) && /0,022 m/.test(fiche) && /Source de recette, p\. 1 · version 2/.test(fiche) && fiche.includes(NOM_FICHIER), fiche);
  await page.screenshot({ path: `${OUT}/f12-2a-bibliotheque.png` });

  // ——— 4. Affectation et rendu.
  let p0 = await pas();
  await panneau.locator("[data-planche-matieres-ajouter-peindre]").click();
  await page.waitForTimeout(100);
  const chene = (await matieres()).find((m) => m.bibliotheque?.id === "recette-chene");
  check("Ajouter et peindre : matière copiée en un pas avec sa provenance, choisie pour le Pot de peinture", !!chene && chene.couleur === "#a77a4a" && chene.epaisseur === 0.022 && chene.source === "Source de recette, p. 1" && chene.bibliotheque.version === 2 && (await pas()) === p0 + 1 && (await P(() => window.fadiPlanche.materiau())) === chene.id && (await P(() => window.fadiPlanche.outil())) === "peinture", JSON.stringify(chene));
  check("la vignette dit « dans le modèle »", (await panneau.locator("[data-planche-matieres-dans-modele='recette-chene']").count()) === 1);
  p0 = await pas();
  await panneau.locator("[data-planche-matieres-ajouter]").click();
  await page.waitForTimeout(80);
  check("un deuxième ajout ne duplique rien", (await matieres()).filter((m) => m.bibliotheque?.id === "recette-chene").length === 1 && (await pas()) === p0);
  await panneau.locator("[data-planche-matieres-vignette='recette-verre']").click();
  await panneau.locator("[data-planche-matieres-ajouter]").click();
  await page.waitForTimeout(80);
  const verre = (await matieres()).find((m) => m.bibliotheque?.id === "recette-verre");
  check("Ajouter au modèle : le verre garde son opacité de 40 %", verre?.opacite === 0.4, JSON.stringify(verre));
  await panneau.locator(".canevas-fermer").evaluate((b) => b.click());
  await cliquer({ x: 2, y: 1.5, z: 0 });
  const peinte = Object.values((await modele()).racine.faces).find((f) => f.materiauRecto === chene.id);
  check("rendu : la face peinte porte la matière de la bibliothèque", !!peinte);

  // ——— 5. Format : export de la palette.
  const [telechargement] = await Promise.all([page.waitForEvent("download"), porte("Shift+P")]);
  const palette = JSON.parse(await readFile(await telechargement.path(), "utf8"));
  const pc = palette.matieres?.find((x) => x.nom === "Chêne de recette");
  check("palette exportée : format fadi-palette v1, nom, couleur, épaisseur, source et provenance transportés", palette.format === "fadi-palette" && palette.version === 1 && telechargement.suggestedFilename().endsWith(".palette.json") && pc?.couleur === "#a77a4a" && pc?.epaisseur === 0.022 && pc?.source === "Source de recette, p. 1" && pc?.bibliotheque?.id === "recette-chene" && pc?.bibliotheque?.version === 2, JSON.stringify(pc));
  check("palette exportée : la hachure et l'emploi ne sont pas transportés", palette.matieres.every((x) => !("motif" in x) && !("faces" in x) && !("id" in x)));

  // ——— 6. Réouverture.
  await page.waitForTimeout(2500);
  await page.reload();
  await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
  await page.waitForFunction(() => !!window.fadiPlanche);
  await page.waitForTimeout(800);
  const conflit = page.locator("[data-planche-serveur-conflit]");
  if (await conflit.count()) await page.getByText("Prendre celle du serveur").click();
  const rouvert = (await matieres()).find((m) => m.bibliotheque?.id === "recette-chene");
  check("réouverture : la matière et sa provenance sont gardées, la face reste peinte", rouvert?.bibliotheque?.version === 2 && rouvert?.source === "Source de recette, p. 1" && Object.values((await modele()).racine.faces).some((f) => f.materiauRecto === rouvert?.id), JSON.stringify(rouvert));

  // ——— 7. Substitutions : import d'une palette.
  const n0 = (await matieres()).length;
  const autre = { format: "fadi-palette", version: 1, matieres: [pc, { nom: "Tuile de recette", couleur: "#9b4a37", source: "Source de recette, p. 5" }, { nom: "Chêne de recette", couleur: "#123456" }] };
  const choisir = page.waitForEvent("filechooser");
  await porte("Shift+I");
  await (await choisir).setFiles({ name: "recette.palette.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(autre), "utf8") });
  const encart = panneau.locator("[data-planche-matieres-palette]");
  await encart.waitFor();
  const resultats = await encart.locator("[data-planche-matieres-palette-ligne]").evaluateAll((l) => l.map((x) => x.getAttribute("data-planche-matieres-palette-ligne")));
  const texte = (await encart.textContent()) ?? "";
  check("bilan : déjà là, ajoutée, renommée « (2) » ; ce que le fichier transporte et omet est dit", JSON.stringify(resultats) === JSON.stringify(["deja", "ajoutee", "renommee"]) && texte.includes("Chêne de recette (2)") && /omet : la hachure de coupe/.test(texte), texte);
  check("bilan : rien n'est encore importé", (await matieres()).length === n0);
  await page.screenshot({ path: `${OUT}/f12-2c-palette.png` });
  p0 = await pas();
  await encart.locator("[data-planche-matieres-palette-importer]").click();
  await page.waitForTimeout(100);
  const apres = await matieres();
  check("import : deux matières ajoutées en un pas, l'existante inchangée", apres.length === n0 + 2 && (await pas()) === p0 + 1 && apres.find((m) => m.id === chene.id)?.couleur === "#a77a4a" && apres.some((m) => m.nom === "Chêne de recette (2)" && m.couleur === "#123456"));
  await vue.focus();
  await page.keyboard.press("Control+z");
  await page.waitForTimeout(120);
  check("Annuler retire les matières importées", (await matieres()).length === n0);

  // Palette illisible : refusée, rien ne change.
  const choisir2 = page.waitForEvent("filechooser");
  await porte("Shift+I");
  await (await choisir2).setFiles({ name: "faux.palette.json", mimeType: "application/json", buffer: Buffer.from("{pas du json", "utf8") });
  await page.waitForTimeout(200);
  check("palette illisible : refusée sans rien changer", (await matieres()).length === n0 && (await panneau.locator("[data-planche-matieres-palette]").count()) === 0);

  // ——— 8. Téléphone.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(300);
  await porte("Shift+M");
  await panneau.locator("[data-planche-matieres-bibliotheque='lu']").waitFor();
  await page.screenshot({ path: `${OUT}/f12-2d-telephone.png` });
  check("téléphone : l'onglet Bibliothèque s'ouvre", (await vignettes().count()) === 3);
  await context.close();
} finally {
  check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
  await browser.close();
  await nettoyer();
  await sql.end();
}
console.log(echecs ? `${echecs} échec(s)` : "Recette bibliothèque de matières : tout est vert.");
process.exit(echecs ? 1 : 0);
