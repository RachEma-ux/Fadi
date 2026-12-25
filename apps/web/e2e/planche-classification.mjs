/**
 * Recette « Tables de classification » de la Planche (famille F16 BIM, lot 4, point 83 validé le 30.11.2026 ; maquettes
 * `analyses/familles/F16-BIM/maquettes/f16-lot-4a-administration.png` et `f16-lot-4b-classer.png`). Table d'essai
 * seulement (aucune table réelle), effacée au début et à la fin.
 * - Extensions › Administration : nom, édition et source saisis, fichier CSV (code ; libellé ; parent) jugé sans rien
 *   écrire (codes, niveaux, lignes refusées avec leur motif), puis rangé après accord ; la table est listée ;
 * - Planche : composant « Poteau » posé deux fois ; Ctrl+Maj+Espace, Maj+I, C ouvre la rubrique BIM ; la recherche « pote »
 *   trouve les codes par libellé ; le choix pose le code sur le composant (2 occurrences), en un pas ; retrait en un pas ;
 * - pinceau : 4ᵉ case « Code de classification » cochée ; le modèle montre son code ; le code va sur un composant « Bloc » ;
 * - « IFC structuré » : ligne IfcClassification ; Maj+U écrit IfcClassification, IfcClassificationReference et
 *   IfcRelAssociatesClassification, relus à l'identique ; aucune erreur JavaScript. Captures dans OUT.
 *
 * Exige la base (promotion du compte de la recette en administrateur) :
 *   BASE_URL=http://localhost:3001 DATABASE_URL=… OUT=atelier-captures/planche-classification node apps/web/e2e/planche-classification.mjs
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { chromium } from "playwright";
import pg from "pg";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { pointVisiblePlanche } from "./lib-cible-planche.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-classification";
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
const TABLE = "Table de recette";
const nettoyer = async () => {
  await sql.query("DELETE FROM sandbox_classification_codes WHERE table_id IN (SELECT id FROM sandbox_classification_tables WHERE nom = $1)", [TABLE]);
  await sql.query("DELETE FROM sandbox_classification_tables WHERE nom = $1", [TABLE]);
};
await nettoyer();
// Table d'essai : aucun code réel. « X 9.1 » a un parent absent, « B 2 » est en double : deux lignes refusées.
const CSV = ["code;libellé;parent", "B;Gros œuvre;", "B 2;Poteaux;B", "B 2.1;Poteau porteur;B 2", "B 2.2;Poteau non porteur;B 2", "X 9.1;Orphelin;X 9", "B 2;Encore;B"].join("\n");

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
const erreurs = [];
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, locale: "fr-CH", acceptDownloads: true });
  const page = await context.newPage();
  page.setDefaultTimeout(30000);
  page.on("pageerror", (e) => erreurs.push(e.message));
  const telechargements = [];
  page.on("download", (d) => telechargements.push(d));
  const email = `classification-${Date.now()}@example.com`;
  await inscrireDansLaPage(page, email, "planche-classification-ci-123", BASE);
  await page.waitForURL(/\/(accueil|projets)$/);
  await sql.query("UPDATE users SET platform_role = 'admin', totp_enabled_at = now() WHERE email = $1", [email]);
  // La session de la recette est tenue pour ouverte avec le second facteur (l'enrôlement est recetté par comptes-admin.mjs).
  await sql.query("UPDATE sessions SET mfa_verified_at = now() + interval '1 second' WHERE user_id = (SELECT id FROM users WHERE email = $1)", [email]);

  // ——— 1. Administration : essai, puis rangement.
  await page.goto(`${BASE}/extensions`);
  await page.locator('[data-extensions-option="administration"]').click();
  const section = page.locator("[data-admin-classifications]");
  await section.waitFor();
  check("bouton du fichier inactif tant que nom, édition et source manquent", await section.locator("[data-admin-classifications-choisir]").isDisabled());
  await section.locator("[data-admin-classifications-nom]").fill(TABLE);
  await section.locator("[data-admin-classifications-edition]").fill("2026");
  await section.locator("[data-admin-classifications-source]").fill("Fichier de recette");
  await section.locator("[data-admin-classifications-fichier]").setInputFiles({ name: "recette-classification.csv", mimeType: "text/csv", buffer: Buffer.from(CSV, "utf8") });
  const essai = section.locator("[data-admin-classifications-essai]");
  await essai.waitFor();
  const texteEssai = (await essai.textContent()) ?? "";
  const refus = (await section.locator("[data-admin-classifications-refus]").textContent()) ?? "";
  const codesRanges = async () => Number((await sql.query("SELECT count(*)::int AS n FROM sandbox_classification_codes c JOIN sandbox_classification_tables t ON t.id = c.table_id WHERE t.nom = $1", [TABLE])).rows[0].n);
  check("essai : 4 codes lus, 3 niveaux, rien n'est écrit", texteEssai.includes("4 code(s) lu(s), 3 niveau(x)") && (await codesRanges()) === 0, texteEssai);
  check("essai : 2 lignes refusées avec leur motif", refus.includes("2 ligne(s) refusée(s)") && refus.includes("ligne 6 « X 9.1 » : parent inconnu") && refus.includes("ligne 7 « B 2 » : code en double"), refus);
  await page.screenshot({ path: `${OUT}/1-administration-essai.png` });
  await section.locator("[data-admin-classifications-ranger]").click();
  await section.locator("[data-admin-classifications-range]").waitFor();
  const ligne = section.locator(`[data-admin-classifications-ligne="${TABLE} 2026"]`);
  await ligne.waitFor();
  check("rangée : 4 codes en base, table listée avec sa source et son fichier", (await codesRanges()) === 4 && ((await ligne.textContent()) ?? "").includes("Fichier de recette") && ((await ligne.textContent()) ?? "").includes("recette-classification.csv"));
  await page.screenshot({ path: `${OUT}/2-administration-rangee.png` });
  await ligne.locator("[data-admin-classifications-telecharger]").click();
  for (let i = 0; i < 50 && telechargements.length < 1; i++) await page.waitForTimeout(100);
  const archive = telechargements.length ? readFileSync(await telechargements.shift().path(), "utf8") : "";
  check("fichier archivé téléchargé tel quel", archive === CSV);

  // ——— 2. Planche : composant Poteau posé deux fois.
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
  const faces = () => page.evaluate(() => Object.keys(window.fadiPlanche.modele().racine.faces).length);
  const boite = async (x0, y0, nom, occurrences) => {
    await vue.focus();
    await page.keyboard.press("Escape");
    await page.evaluate(() => window.fadiPlanche.choisir([]));
    const avant = await faces();
    await vue.focus();
    await page.keyboard.press("l");
    await viser({ x: x0 + 0.5, y: y0 + 0.5, z: 0 });
    for (const p of [`[${x0};${y0};0]`, `[${x0 + 1};${y0};0]`, `[${x0 + 1};${y0 + 1};0]`, `[${x0};${y0 + 1};0]`, `[${x0};${y0};0]`]) await saisir(p);
    await page.keyboard.press("Escape");
    await page.keyboard.press("p");
    const c = await pointVisiblePlanche(page, { x: x0 + 0.5, y: y0 + 0.5, z: 0 });
    await page.mouse.move(c.x, c.y, { steps: 4 });
    await page.mouse.click(c.x, c.y);
    await page.mouse.move(c.x, c.y - 60, { steps: 6 });
    await saisir("1");
    await page.waitForFunction((n) => Object.keys(window.fadiPlanche.modele().racine.faces).length === n + 6, avant, { timeout: 8000 });
    await page.keyboard.press("Escape");
    await page.evaluate(() => {
      const c = window.fadiPlanche.modele().racine;
      window.fadiPlanche.choisir([...Object.keys(c.faces), ...Object.keys(c.aretes)]);
    });
    await vue.focus();
    await page.keyboard.press("g");
    await page.locator("[data-planche-composant-nom]").fill(nom);
    await page.locator("[data-planche-composant-creer]").click();
    await page.waitForFunction((n) => Object.keys(window.fadiPlanche.modele().racine.occurrences).length === n, occurrences);
    return page.evaluate((n) => {
      const m = window.fadiPlanche.modele();
      return Object.keys(m.racine.occurrences).find((id) => m.definitions[m.racine.occurrences[id].definition].nom === n);
    }, nom);
  };
  const poteau = await boite(10, 0, "Poteau", 1);
  await vue.focus();
  await page.keyboard.press("Control+c");
  await page.keyboard.press("Control+v");
  await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().racine.occurrences).length === 2);
  check("composant Poteau posé deux fois", !!poteau);

  // ——— 3. Rubrique BIM : recherche par libellé, code posé sur le composant.
  await vue.focus();
  await page.keyboard.press("Escape");
  await page.evaluate((id) => window.fadiPlanche.choisir([id]), poteau);
  await vue.focus();
  await page.keyboard.press("Control+Shift+Space");
  await page.locator("[data-planche-deux-temps]").waitFor();
  await page.keyboard.press("Shift+I");
  await page.locator("[data-planche-deux-temps-commande='classer-objet-ifc']").waitFor();
  await page.keyboard.press("c");
  await page.locator("[data-planche-info-bim]").waitFor();
  const chercher = page.locator("[data-planche-info-bim-classification-chercher]");
  await chercher.waitFor();
  await chercher.fill("pote");
  const resultats = page.locator("[data-planche-info-bim-classification-resultats]");
  await resultats.waitFor();
  const texteResultats = (await resultats.textContent()) ?? "";
  check("« pote » : 3 codes trouvés par libellé, groupés par table", texteResultats.includes(`${TABLE} 2026 · 3 résultats`) && texteResultats.includes("B 2.1 · Poteau porteur") && texteResultats.includes("B 2 · Poteaux (niveau 2)"), texteResultats);
  await page.screenshot({ path: `${OUT}/3-recherche.png` });
  const pas0 = await pas();
  await page.locator('[data-planche-info-bim-classification-choix="B 2.1"]').click();
  await page.locator('[data-planche-info-bim-code="B 2.1"]').waitFor();
  const codes = await page.evaluate((id) => {
    const m = window.fadiPlanche.modele();
    return m.definitions[m.racine.occurrences[id].definition].classifications ?? [];
  }, poteau);
  check("B 2.1 posé sur le composant (table, édition, source, code, libellé), en un pas", JSON.stringify(codes) === JSON.stringify([{ table: TABLE, edition: "2026", source: "Fichier de recette", code: "B 2.1", libelle: "Poteau porteur" }]) && (await pas()) === pas0 + 1, JSON.stringify(codes));
  const note = (await page.locator("[data-planche-info-bim-classification-note]").textContent()) ?? "";
  check("note : le code va sur le composant (2 occurrences), un code par table", note.includes("ses 2 occurrences") && note.includes("un code par table"), note);
  const debord = await page.evaluate(() => {
    const dl = document.querySelector("[data-planche-info-bim]")?.closest("dl");
    const droite = dl?.getBoundingClientRect().right ?? 0;
    return [...(dl?.querySelectorAll("[data-planche-info-bim-classification] *") ?? [])].filter((e) => e.getBoundingClientRect().right > droite + 1).map((e) => e.outerHTML.slice(0, 80));
  });
  check("la classification tient dans la largeur d'Info entité", debord.length === 0, JSON.stringify(debord));
  await page.screenshot({ path: `${OUT}/4-code-pose.png` });
  await page.locator('[data-planche-info-bim-code-retirer="B 2.1"]').click();
  await page.waitForFunction(() => document.querySelectorAll("[data-planche-info-bim-code]").length === 0);
  check("retrait en un pas", (await pas()) === pas0 + 2);
  await chercher.fill("b 2.1");
  await page.locator('[data-planche-info-bim-classification-choix="B 2.1"]').click();
  await page.locator('[data-planche-info-bim-code="B 2.1"]').waitFor();
  check("recherche par code : B 2.1 reposé", (await pas()) === pas0 + 3);

  // ——— 4. Pinceau : 4ᵉ case, code recopié sur un composant Bloc.
  const bloc = await boite(10, -4, "Bloc", 3);
  check("composant Bloc posé", !!bloc);
  await vue.focus();
  await page.keyboard.press("Escape");
  await page.evaluate(() => window.fadiPlanche.choisir([]));
  await deuxTemps("Shift+I");
  await page.locator("[data-planche-deux-temps-commande='outil:pinceau-proprietes']").waitFor();
  await page.keyboard.press("Shift+C");
  await page.waitForFunction(() => window.fadiPlanche.outil() === "pinceau-proprietes");
  await page.locator("[data-planche-pinceau-barre]").waitFor();
  const cases = await page.evaluate(() => [...document.querySelectorAll("[data-planche-pinceau-case]")].map((c) => `${c.getAttribute("data-planche-pinceau-case")}:${c.checked}`));
  check("pinceau : 4ᵉ case « Code de classification » cochée", cases.join(",") === "classe:true,jeux:true,classification:true,balise:false" && ((await page.locator("[data-planche-pinceau-barre]").textContent()) ?? "").includes("Code de classification"), cases.join(","));
  const cliquer = async (p) => {
    const e = await viser(p);
    await page.waitForTimeout(120);
    await page.mouse.click(e.x, e.y);
    await page.waitForTimeout(250);
  };
  await cliquer({ x: 10.5, y: 0.5, z: 1 });
  const modeleBarre = (await page.locator("[data-planche-pinceau-modele]").textContent()) ?? "";
  check("la barre montre le code du modèle", modeleBarre.includes("· B 2.1"), modeleBarre);
  await page.locator("[data-planche-pinceau-case='classe']").uncheck();
  const pasPinceau = await pas();
  await cliquer({ x: 10.5, y: -3.5, z: 1 });
  const peint = await page.evaluate((id) => {
    const m = window.fadiPlanche.modele();
    return (m.definitions[m.racine.occurrences[id].definition].classifications ?? []).map((c) => c.code);
  }, bloc);
  check("Bloc peint : B 2.1, en un pas", peint.join() === "B 2.1" && (await pas()) === pasPinceau + 1, JSON.stringify(peint));
  await page.screenshot({ path: `${OUT}/5-pinceau.png` });
  await vue.focus();
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");

  // ——— 5. IFC structuré : ligne IfcClassification, export relu.
  await deuxTemps("u");
  const exp = page.locator("[data-planche-ifc]");
  await exp.waitFor();
  const classes = (await exp.locator("[data-planche-ifc-classes]").textContent()) ?? "";
  check("IFC structuré : IfcClassification 1 table, 3 objets codés", classes.includes("IfcClassification1 table(s), 3 objet(s) codé(s) (IfcClassificationReference)"), classes);
  await deuxTemps("Shift+U");
  for (let i = 0; i < 100 && telechargements.length < 1; i++) await page.waitForTimeout(100);
  const ifc = telechargements.length ? readFileSync(await telechargements.shift().path()) : null;
  const texte = ifc ? ifc.toString("utf8") : "";
  if (ifc) writeFileSync(`${OUT}/recette-classification.ifc`, ifc);
  check("Maj+U : IfcClassification (source, édition, nom)", /=IFCCLASSIFICATION\('Fichier de recette','2026',\$,'Table de recette'(?:,\$,\$,\$)?\);/.test(texte), texte.split("\n").find((l) => l.includes("IFCCLASSIFICATION(")) ?? "");
  check("Maj+U : IfcClassificationReference B 2.1 Poteau porteur", /=IFCCLASSIFICATIONREFERENCE\(\$,'B 2\.1','Poteau porteur',#\d+/.test(texte));
  const rels = texte.split("\n").filter((l) => l.includes("IFCRELASSOCIATESCLASSIFICATION"));
  check("Maj+U : un IfcRelAssociatesClassification par composant (Poteau ×2, Bloc)", rels.length === 2 && rels.some((l) => /\(#\d+,#\d+\),#\d+\);$/.test(l)), rels.join(" | "));
  const relu = (await exp.locator("[data-planche-ifc-note]").textContent()) ?? "";
  check("relu à l'identique, 3 codes de classification", relu.includes("Relu à l'identique") && relu.includes("3 code(s) de classification"), relu);
  await page.screenshot({ path: `${OUT}/6-ifc.png` });

  // ——— 6. Copier, tout annuler, dessiner autre chose, coller : l'objet copié revient, avec ses propres mesures (G3-007).
  const contexteCopie = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: "fr-CH" });
  const copie = await contexteCopie.newPage();
  copie.setDefaultTimeout(30000);
  copie.on("pageerror", (e) => erreurs.push(e.message));
  await inscrireDansLaPage(copie, `copie-${Date.now()}@example.com`, "planche-classification-ci-123", BASE);
  await copie.waitForURL(/\/(accueil|projets)$/);
  await copie.goto(`${BASE}/sandbox`);
  await copie.waitForFunction(() => !!window.fadiPlanche);
  await copie.waitForTimeout(1000);
  const dessin = copie.locator("[data-planche-vue]").first();
  const cadre = await dessin.locator("canvas").first().boundingBox();
  const largeurs = () => copie.evaluate(() => {
    const m = window.fadiPlanche.modele();
    return Object.values(m.racine.occurrences).map((o) => {
      const xs = Object.values(m.definitions[o.definition].contenu.sommets).map((p) => p.position.x);
      return (Math.max(...xs) - Math.min(...xs)).toFixed(2);
    }).join(" et ");
  });
  const carre = async (cote) => {
    await copie.keyboard.press("Escape");
    await dessin.focus();
    await copie.keyboard.press("l");
    const p = await copie.evaluate(() => window.fadiPlanche.versEcran({ x: 1, y: 1, z: 0 }));
    await copie.mouse.move(cadre.x + p.x, cadre.y + p.y);
    const mesures = copie.locator("[data-planche-mesures]").first();
    for (const [x, y] of [[0, 0], [cote, 0], [cote, cote], [0, cote], [0, 0]]) {
      await mesures.fill(`[${x};${y};0]`);
      await mesures.press("Enter");
      await copie.waitForTimeout(120);
    }
    await copie.keyboard.press("Escape");
    await copie.evaluate(() => { const c = window.fadiPlanche.modele().racine; window.fadiPlanche.choisir([...Object.keys(c.faces), ...Object.keys(c.aretes)]); });
    await dessin.focus();
    await copie.keyboard.press("g");
    await copie.locator("[data-planche-composant-creer]").click();
    await copie.waitForFunction(() => Object.keys(window.fadiPlanche.modele().racine.occurrences).length === 1);
  };
  const objets = () => copie.evaluate(() => { const c = window.fadiPlanche.modele().racine; return Object.keys(c.sommets).length + Object.keys(c.occurrences).length; });
  await carre(1);
  await dessin.focus();
  await copie.keyboard.press("Control+c");
  for (let i = 0; i < 10 && (await objets()) > 0; i++) {
    await dessin.focus();
    await copie.keyboard.press("Control+z");
    await copie.waitForTimeout(200);
  }
  await carre(3);
  await copie.keyboard.press("Escape");
  await dessin.focus();
  await copie.keyboard.press("Control+v");
  await copie.waitForFunction(() => Object.keys(window.fadiPlanche.modele().racine.occurrences).length === 2);
  check("copié puis annulé : coller rend l'objet copié, 1 m, à côté de celui de 3 m", (await largeurs()) === "3.00 et 1.00", await largeurs());
  await contexteCopie.close();
  check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
} finally {
  await browser.close();
  await nettoyer();
  await sql.end();
}
if (echecs > 0) {
  console.error(`Recette des tables de classification : ${echecs} contrôle(s) en échec.`);
  process.exit(1);
}
console.log("Recette des tables de classification : tous les contrôles passent.");
