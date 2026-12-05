/**
 * Recette « Nuanciers et teintes du modèle » de la Planche (famille F12, lot 3, validation 98 du 4.12.2026 ; maquettes
 * `analyses/familles/F12-Matieres/maquettes/f12-lot3a-*.png` à `f12-lot3e-*.png`). Données d'essai seulement (aucun
 * nuancier réel : Fadi n'en fournit aucun, l'administrateur charge le fichier), effacées au début et à la fin.
 * - Administration : l'essai d'un fichier CSV sourcé montre les teintes nouvelles et les lignes refusées avec leur motif,
 *   rien n'est écrit avant l'accord ; l'ajout range les teintes et archive le fichier ;
 * - Affectation : Ctrl+Maj+Espace, Maj+M, Maj+N ouvre l'onglet Nuanciers ; choix du nuancier, recherche par code ou nom,
 *   fiche ; « Créer et peindre » crée la matière avec sa référence en un pas et la choisit pour le Pot de peinture ; une
 *   deuxième création ne duplique rien ; la face peinte prend la couleur du fichier ;
 * - Référence : dans Modifier, « Associer » garde la couleur, « Associer et prendre la teinte » la change ; Annuler
 *   rétablit ; « Retirer » enlève la référence ;
 * - Teintes du modèle (Maj+M, Maj+T) : teinte la plus proche, ΔE 2000 et palier de chaque matière ; Sélectionner ;
 *   Remplacer en un pas, Annuler rétablit ; export CSV ;
 * - Format : la palette exportée transporte la référence ; Réouverture : la référence est gardée ;
 * - téléphone ; aucune erreur JavaScript. Captures dans OUT.
 *
 * Exige la base (promotion du compte de la recette en administrateur) :
 *   BASE_URL=http://localhost:3001 DATABASE_URL=… OUT=atelier-captures/planche-matieres-nuanciers node apps/web/e2e/planche-matieres-nuanciers.mjs
 */
import { mkdirSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";
import pg from "pg";
import { inscrireDansLaPage } from "./lib-inscription.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-matieres-nuanciers";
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
const NOM_FICHIER = "recette-nuancier.csv";
const NUANCIER = "Nuancier de recette";
const nettoyer = async () => {
  await sql.query("DELETE FROM sandbox_nuanciers_teintes WHERE nuancier = $1", [NUANCIER]);
  await sql.query(
    "DELETE FROM sandbox_bibliotheque_fichiers f WHERE f.nom = $1 AND NOT EXISTS (SELECT 1 FROM sandbox_nuanciers_teintes t WHERE t.fichier_id = f.id) AND NOT EXISTS (SELECT 1 FROM sandbox_bibliotheque_matieres m WHERE m.fichier_id = f.id) AND NOT EXISTS (SELECT 1 FROM sandbox_bibliotheque_elements e WHERE e.fichier_id = f.id)",
    [NOM_FICHIER],
  );
};
await nettoyer();
// Valeurs d'essai : aucune teinte réelle. La ligne 5 répète un code (doublon), la ligne 6 a une couleur illisible :
// refusées, jamais devinées.
const CSV = [
  "nuancier;code;nom;couleur;source",
  `${NUANCIER};RN 140;Terre de recette;#B4623F;Source de recette, p. 9`,
  `${NUANCIER};RN 220;Ciel de recette;#6f95b8;Source de recette, p. 10`,
  `${NUANCIER};RN 310;Sable de recette;#d9c39a;Source de recette, p. 11`,
  `${NUANCIER};rn 140;Terre de recette bis;#b4623f;Source de recette, p. 12`,
  `${NUANCIER};RN 999;Rouge de recette;rouge vif;Source de recette, p. 13`,
].join("\n");

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
const erreurs = [];
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, locale: "fr-CH", acceptDownloads: true });
  const page = await context.newPage();
  page.on("filechooser", () => {}); // règle 11 c : aucun sélecteur natif ne reste ouvert (import du CSV)
  page.setDefaultTimeout(30000);
  page.on("pageerror", (e) => erreurs.push(e.message));
  const email = `matieres-nuanciers-${Date.now()}@example.com`;
  await inscrireDansLaPage(page, email, "planche-matieres-nua-ci-123", BASE);
  await page.waitForURL(/\/(accueil|projets)$/);
  await sql.query("UPDATE users SET platform_role = 'admin', totp_enabled_at = now() WHERE email = $1", [email]);
  await sql.query("UPDATE sessions SET mfa_verified_at = now() + interval '1 second' WHERE user_id = (SELECT id FROM users WHERE email = $1)", [email]);

  // ——— 1. Administration : essai, puis ajout.
  await page.goto(`${BASE}/extensions`);
  await page.locator('[data-extensions-option="administration"]').click();
  const section = page.locator("[data-admin-nuanciers]");
  await section.waitFor();
  await section.locator("[data-admin-nuanciers-fichier]").setInputFiles({ name: NOM_FICHIER, mimeType: "text/csv", buffer: Buffer.from(CSV, "utf8") });
  const dialogue = page.locator('[data-admin-dialogue="nuanciers"]');
  await dialogue.waitFor();
  const nouvelles = await dialogue.locator("[data-admin-nuanciers-nouveau]").count();
  const refus = (await dialogue.locator("[data-admin-nuanciers-refus]").textContent()) ?? "";
  check("essai : trois teintes nouvelles ; doublon et couleur illisible refusés avec leur ligne et leur motif", nouvelles === 3 && /ligne 5 : même code/.test(refus) && /ligne 6 : couleur écran illisible/.test(refus), `${nouvelles} ; ${refus}`);
  const rangees = async () => Number((await sql.query("SELECT count(*)::int AS n FROM sandbox_nuanciers_teintes WHERE nuancier = $1", [NUANCIER])).rows[0].n);
  check("essai : rien n'est écrit avant l'accord", (await rangees()) === 0);
  await dialogue.screenshot({ path: `${OUT}/f12-3d-administration.png` });
  await dialogue.locator("[data-admin-nuanciers-ajouter]").click();
  await section.locator("[data-admin-nuanciers-importe]").waitFor();
  check("ajout : trois teintes rangées, fichier archivé listé", (await rangees()) === 3 && (await section.locator(`[data-admin-nuanciers-ligne="${NOM_FICHIER}"]`).count()) === 1);
  const couleurBase = (await sql.query("SELECT couleur FROM sandbox_nuanciers_teintes WHERE nuancier = $1 AND code = 'RN 140'", [NUANCIER])).rows[0]?.couleur;
  check("la couleur est rangée en minuscules, telle que le fichier la donne", couleurBase === "#b4623f", couleurBase);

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
  const annuler = async () => { await vue.focus(); await page.keyboard.press("Control+z"); await page.waitForTimeout(120); };
  const matieres = async () => Object.values((await modele()).annotations?.materiaux ?? {});
  const matiere = async (id) => (await modele()).annotations?.materiaux?.[id];
  await rect({ x: 0, y: 0, z: 0 }, "4;3");
  await rect({ x: 5, y: 0, z: 0 }, "2;3");
  check("deux faces dessinées", Object.keys((await modele()).racine.faces).length === 2);

  await porte();
  const commandes = await page.locator("[data-planche-deux-temps-commande]").evaluateAll((l) => l.map((x) => x.getAttribute("data-planche-deux-temps-commande")));
  check("la porte Maj+M montre Nuanciers et Teintes du modèle", ["nuanciers", "teintes-du-modele"].every((x) => commandes.includes(x)), commandes.join(", "));
  await page.keyboard.press("Shift+N");
  await panneau.locator("[data-planche-nuanciers='lu']").waitFor();

  // ——— 3. Onglet Nuanciers : choix, recherche, fiche.
  await panneau.locator("[data-planche-nuanciers] [data-planche-nuancier-choix]").selectOption(NUANCIER);
  const teintes = () => panneau.locator("[data-planche-nuancier-teinte^='RN ']");
  check("Maj+M, Maj+N ouvre l'onglet Nuanciers : les trois teintes du fichier", (await teintes().count()) === 3);
  const recherche = panneau.locator("[data-planche-nuanciers-recherche]");
  await recherche.fill("CIEL");
  check("recherche par nom, sans casse", (await teintes().count()) === 1 && (await panneau.locator("[data-planche-nuancier-teinte='RN 220']").count()) === 1);
  await recherche.fill("rn 31");
  check("recherche par code", (await teintes().count()) === 1 && (await panneau.locator("[data-planche-nuancier-teinte='RN 310']").count()) === 1);
  await recherche.fill("");
  await panneau.locator("[data-planche-nuancier-teinte='RN 140']").click();
  const fiche = (await panneau.locator("[data-planche-nuancier-fiche='RN 140']").textContent()) ?? "";
  check("fiche : code, nom, couleur écran, source, fichier", /RN 140 · Terre de recette/.test(fiche) && fiche.includes("#b4623f") && fiche.includes("Source de recette, p. 9") && fiche.includes(NOM_FICHIER), fiche);
  await page.screenshot({ path: `${OUT}/f12-3a-nuanciers.png` });

  // ——— 4. Créer et peindre ; rendu.
  let p0 = await pas();
  await panneau.locator("[data-planche-nuancier-creer-peindre]").click();
  await page.waitForTimeout(100);
  const terre = (await matieres()).find((m) => m.nuancier?.code === "RN 140");
  check(
    "Créer et peindre : matière créée en un pas avec sa référence, choisie pour le Pot de peinture",
    !!terre && terre.couleur === "#b4623f" && terre.nom === "Terre de recette (RN 140)" && terre.nuancier.nuancier === NUANCIER && terre.nuancier.source === "Source de recette, p. 9" && (await pas()) === p0 + 1 && (await P(() => window.fadiPlanche.materiau())) === terre.id && (await P(() => window.fadiPlanche.outil())) === "peinture",
    JSON.stringify(terre),
  );
  check("la teinte dit « dans le modèle »", (await panneau.locator("[data-planche-nuancier-dans-modele='RN 140']").count()) === 1);
  p0 = await pas();
  await panneau.locator("[data-planche-nuancier-creer]").click();
  await page.waitForTimeout(80);
  check("une deuxième création ne duplique rien", (await matieres()).filter((m) => m.nuancier?.code === "RN 140").length === 1 && (await pas()) === p0);
  await panneau.locator(".canevas-fermer").evaluate((b) => b.click());
  await cliquer({ x: 2, y: 1.5, z: 0 });
  const peinte = Object.entries((await modele()).racine.faces).find(([, f]) => f.materiauRecto === terre.id);
  check("rendu : la face peinte porte la matière, de la couleur du fichier", !!peinte);

  // ——— 5. Référence dans Modifier : Associer garde la couleur, Associer et prendre la teinte la change.
  await porte("m");
  await panneau.locator("[data-planche-materiau-creation]").waitFor();
  const creer = async (nom, couleur) => {
    await panneau.locator("[data-planche-materiau-nom]").fill(nom);
    await panneau.locator("[data-planche-materiau-couleur]").fill(couleur);
    await panneau.locator("[data-planche-materiau-creer]").click();
    await page.waitForTimeout(100);
    return (await matieres()).find((m) => m.nom === nom);
  };
  const brique = await creer("Brique de recette", "#b5643e");
  const bleu = await creer("Bleu de recette", "#7a9ec0");
  check("deux matières créées à la main, sans référence", brique?.couleur === "#b5643e" && !brique?.nuancier && bleu?.couleur === "#7a9ec0", JSON.stringify([brique, bleu]));
  await panneau.locator(`[data-planche-materiau-menu="${brique.id}"]`).click();
  await panneau.locator("[data-planche-materiau-action='modifier']").click();
  const reference = panneau.locator(`[data-planche-matieres-reference="${brique.id}"]`);
  await reference.waitFor();
  await reference.locator("[data-planche-nuancier-choix]").selectOption(NUANCIER);
  const proches = await reference.locator("[data-planche-matieres-reference-teinte]").evaluateAll((l) => l.map((x) => x.getAttribute("data-planche-matieres-reference-teinte")));
  const premiere = (await reference.locator("[data-planche-matieres-reference-teinte='RN 140']").textContent()) ?? "";
  check("Modifier : teintes proches classées par ΔE 2000, la plus proche en tête avec son palier", proches[0] === "RN 140" && proches.length === 3 && /très proche/.test(premiere), `${proches.join(", ")} ; ${premiere}`);
  await page.screenshot({ path: `${OUT}/f12-3b-reference.png` });
  p0 = await pas();
  await reference.locator("[data-planche-matieres-associer='RN 140']").click();
  await page.waitForTimeout(100);
  let b = await matiere(brique.id);
  check("Associer : la référence est notée en un pas, la couleur reste", b?.nuancier?.code === "RN 140" && b?.couleur === "#b5643e" && (await pas()) === p0 + 1, JSON.stringify(b));
  const nomEnCours = panneau.locator(`[data-planche-matieres-modifier="${brique.id}"] [data-planche-matieres-modifier-nom]`);
  await nomEnCours.fill("Brique en cours de saisie");
  await panneau.locator(`[data-planche-matieres-reference="${brique.id}"] [data-planche-matieres-associer-teinte='RN 140']`).click();
  await page.waitForTimeout(100);
  b = await matiere(brique.id);
  check("Associer et prendre la teinte : la couleur devient celle de la teinte", b?.nuancier?.code === "RN 140" && b?.couleur === "#b4623f", JSON.stringify(b));
  const couleurChamp = await panneau.locator(`[data-planche-matieres-modifier="${brique.id}"] [data-planche-matieres-modifier-couleur]`).inputValue();
  check("Modifier reste ouvert : le nom en cours de saisie est gardé, seul le champ couleur suit", (await nomEnCours.inputValue()) === "Brique en cours de saisie" && couleurChamp === "#b4623f" && b?.nom === "Brique de recette", couleurChamp);
  await nomEnCours.fill("Brique de recette");
  await annuler();
  b = await matiere(brique.id);
  check("Annuler rétablit la couleur, la référence associée reste", b?.couleur === "#b5643e" && b?.nuancier?.code === "RN 140", JSON.stringify(b));
  check("la liste montre la référence de la matière", (await panneau.locator(`[data-planche-materiau-reference="${brique.id}"]`).count()) === 1);
  await panneau.locator(`[data-planche-matieres-reference="${brique.id}"] [data-planche-matieres-reference-retirer]`).click();
  await page.waitForTimeout(100);
  check("Retirer enlève la référence", !(await matiere(brique.id))?.nuancier);
  await annuler();
  check("Annuler remet la référence", (await matiere(brique.id))?.nuancier?.code === "RN 140");

  // ——— 6. Teintes du modèle : tableau, Sélectionner, Remplacer, export CSV.
  await panneau.locator(`[data-planche-matieres-modifier="${brique.id}"] > p > button[type="button"]`).click(); // Annuler de Modifier
  await porte("Shift+T");
  const encart = panneau.locator("[data-planche-teintes-modele]");
  await encart.waitFor();
  await encart.locator("[data-planche-nuancier-choix]").selectOption(NUANCIER);
  const ligne = (id) => encart.locator(`[data-planche-teintes-ligne="${id}"]`);
  await ligne(terre.id).waitFor();
  const paliers = await encart.locator("[data-planche-teintes-ligne]").evaluateAll((l) => l.map((x) => [x.getAttribute("data-planche-teintes-ligne"), x.getAttribute("data-planche-teintes-palier")]));
  const texteTerre = (await ligne(terre.id).textContent()) ?? "";
  const texteBrique = (await ligne(brique.id).textContent()) ?? "";
  check(
    "Maj+M, Maj+T : une ligne par matière, classée par ΔE ; la matière du nuancier est exacte, la brique très proche",
    paliers.length === 3 && paliers[0][0] === terre.id && /0,0 · exacte/.test(texteTerre) && paliers.find((x) => x[0] === brique.id)?.[1] === "tres-proche" && /RN 140/.test(texteBrique) && (await ligne(terre.id).locator("[data-planche-teintes-remplacer]").count()) === 0,
    `${JSON.stringify(paliers)} ; ${texteBrique}`,
  );
  check("« Remplacer les très proches » compte la brique", !(await encart.locator("[data-planche-teintes-remplacer-proches]").isDisabled()) && /\(1\)|1/.test((await encart.locator("[data-planche-teintes-remplacer-proches]").textContent()) ?? ""));
  await encart.scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${OUT}/f12-3c-teintes-du-modele.png` });
  await ligne(terre.id).locator("[data-planche-teintes-selectionner]").click();
  await page.waitForTimeout(120);
  const selection = await P(() => window.fadiPlanche.selection());
  check("Sélectionner : la face peinte de la matière est sélectionnée", !!peinte && selection.includes(peinte[0]), JSON.stringify(selection));
  p0 = await pas();
  await ligne(brique.id).locator("[data-planche-teintes-remplacer]").click();
  await page.waitForTimeout(100);
  b = await matiere(brique.id);
  check("Remplacer : la couleur devient la teinte exacte, en un pas", b?.couleur === "#b4623f" && b?.nuancier?.code === "RN 140" && (await pas()) === p0 + 1, JSON.stringify(b));
  await annuler();
  check("Annuler rétablit la couleur de la brique", (await matiere(brique.id))?.couleur === "#b5643e");
  const [telechargement] = await Promise.all([page.waitForEvent("download"), encart.locator("[data-planche-teintes-exporter]").click()]);
  const csv = await readFile(await telechargement.path(), "utf8");
  const lignesCsv = csv.replace(/^﻿/, "").trim().split("\n");
  check(
    "export CSV : en-tête attendu, une ligne par matière, ΔE à virgule décimale",
    telechargement.suggestedFilename().endsWith(".teintes-Nuancier-de-recette.csv") && lignesCsv[0] === "matiere;couleur;nuancier;code;nom;delta_e_2000;faces;objets;source" && lignesCsv.length === 4 && lignesCsv.some((l) => l.startsWith("Terre de recette (RN 140);#b4623f;Nuancier de recette;RN 140;Terre de recette;0,0;1;")),
    `${telechargement.suggestedFilename()} ; ${lignesCsv.join(" | ")}`,
  );

  // ——— 7. Format : la palette exportée transporte la référence.
  const [telechargement2] = await Promise.all([page.waitForEvent("download"), porte("Shift+P")]);
  const palette = JSON.parse(await readFile(await telechargement2.path(), "utf8"));
  const pt = palette.matieres?.find((x) => x.nom === "Terre de recette (RN 140)");
  check("palette exportée : la référence de nuancier est transportée", pt?.nuancier?.nuancier === NUANCIER && pt?.nuancier?.code === "RN 140" && pt?.nuancier?.source === "Source de recette, p. 9", JSON.stringify(pt));

  // ——— 8. Réouverture.
  await page.waitForTimeout(2500);
  await page.reload();
  await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
  await page.waitForFunction(() => !!window.fadiPlanche);
  await page.waitForTimeout(800);
  const conflit = page.locator("[data-planche-serveur-conflit]");
  if (await conflit.count()) await page.getByText("Prendre celle du serveur").click();
  const rouvert = await matieres();
  check(
    "réouverture : les références sont gardées, la face reste peinte",
    rouvert.find((m) => m.id === terre.id)?.nuancier?.code === "RN 140" && rouvert.find((m) => m.id === brique.id)?.nuancier?.code === "RN 140" && Object.values((await modele()).racine.faces).some((f) => f.materiauRecto === terre.id),
    JSON.stringify(rouvert),
  );

  // ——— 9. Téléphone.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(300);
  await porte("Shift+N");
  await panneau.locator("[data-planche-nuanciers='lu']").waitFor();
  await panneau.locator("[data-planche-nuanciers] [data-planche-nuancier-choix]").selectOption(NUANCIER);
  check("téléphone : l'onglet Nuanciers s'ouvre", (await teintes().count()) === 3);
  await porte("Shift+T");
  await encart.waitFor();
  await encart.locator("[data-planche-nuancier-choix]").selectOption(NUANCIER);
  const deborde = await panneau.evaluate((x) => x.scrollWidth > x.clientWidth + 1);
  await page.screenshot({ path: `${OUT}/f12-3e-telephone.png` });
  check("téléphone : Teintes du modèle en rangées, sans défilement horizontal", (await encart.locator("[data-planche-teintes-ligne]").count()) === 3 && !deborde);
  await context.close();
} finally {
  check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
  await browser.close();
  await nettoyer();
  await sql.end();
}
console.log(echecs ? `${echecs} échec(s)` : "Recette nuanciers : tout est vert.");
process.exit(echecs ? 1 : 0);
