/**
 * Recette « Rugosité et relief » d'une matière de la Planche (FAB-176). Données d'essai seulement : les quatre images sont
 * fabriquées ici, aucune matière réelle ; tout est effacé au début et à la fin.
 * - Administration : le fichier CSV et ses images (couleur, rugosité, relief, creux) ; un relief sans son sens est refusé ;
 * - Bibliothèque : la fiche dit ce que la matière déclare et le jour de lecture à la source ;
 * - Modifier : section « Rugosité et relief » pliée ; une valeur hors de 0 à 1 ne s'enregistre pas ; une valeur, puis un
 *   retrait, en un pas chacun ; Annuler ;
 * - Scène de présentation : rugosité dans le vert, creux dans le rouge, relief DirectX tourné dans le sens glTF, matière mate
 *   sans donnée ; 1 024 px au plus dans la version complète ; la présentation publiée s'ouvre ;
 * - français et anglais, 1280 et 390 px ; aucune erreur JavaScript. Captures dans OUT.
 *
 * Exige la base (promotion du compte de la recette en administrateur) :
 *   BASE_URL=http://localhost:3001 DATABASE_URL=… OUT=atelier-captures/planche-matieres-surfaces node apps/web/e2e/planche-matieres-surfaces.mjs
 */
import { mkdirSync, readFileSync } from "node:fs";
import { deflateSync } from "node:zlib";
import { chromium } from "playwright";
import pg from "pg";
import { inscrireDansLaPage } from "./lib-inscription.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-matieres-surfaces";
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

// --- Images d'essai fabriquées ici (aucune image réelle) ---------------------------------------------------------------
const crc32 = (b) => {
  let c = ~0;
  for (const x of b) {
    c ^= x;
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
};
const bloc = (type, donnees) => {
  const l = Buffer.alloc(4), c = Buffer.alloc(4), td = Buffer.concat([Buffer.from(type, "ascii"), donnees]);
  l.writeUInt32BE(donnees.length);
  c.writeUInt32BE(crc32(td));
  return Buffer.concat([l, td, c]);
};
/** PNG RVB carré de `n` px, couleur donnée par `f(x, y)`, x et y de 0 à 1. */
const png = (n, f) => {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(n, 0);
  ihdr.writeUInt32BE(n, 4);
  ihdr.set([8, 2], 8);
  const lignes = Array.from({ length: n }, (_, y) => Buffer.from([0, ...Array.from({ length: n }, (_, x) => f(x / n, y / n)).flat()]));
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), bloc("IHDR", ihdr), bloc("IDAT", deflateSync(Buffer.concat(lignes))), bloc("IEND", Buffer.alloc(0))]);
};
/** Carreaux de 25 cm, joints creux d'un vingtième. */
const joint = (x, y) => (x * 2) % 1 < 0.05 || (y * 2) % 1 < 0.05;
const ROUGE = 90, CREUX = 40, VERT = 60;
const IMAGES = {
  "recette-couleur.png": png(64, (x, y) => (joint(x, y) ? [120, 110, 100] : [170, 150, 130])),
  // Uniformes : leur valeur se relit dans l'image réunie, malgré la compression.
  "recette-rugosite.png": png(1500, () => [ROUGE, ROUGE, ROUGE]),
  "recette-creux.png": png(64, () => [CREUX, CREUX, CREUX]),
  "recette-relief.png": png(64, () => [128, VERT, 230]),
};
const CSV = [
  "identifiant;nom;categorie;couleur;version;source;image;largeur_m;hauteur_m;licence;rugosite;image_rugosite;image_relief;sens_relief;image_creux;lue_le",
  "recette-sf-carreau;Carreau de recette;Essai;#aa9682;1;https://exemple.test/carreau;recette-couleur.png;0,5;0,5;Licence d'essai;0,4;recette-rugosite.png;recette-relief.png;directx;recette-creux.png;2026-12-25",
  "recette-sf-sans-sens;Sans sens;Essai;#aa9682;1;Source de recette;recette-couleur.png;0,5;0,5;Licence d'essai;;;recette-relief.png;;;",
  "recette-sf-unie;Unie de recette;Essai;#5a8a7a;1;Source de recette;;;;;;;;;;",
].join("\n");

const sql = new pg.Client({ connectionString: process.env.DATABASE_URL });
await sql.connect();
const NOM_FICHIER = "recette-surfaces.csv";
const nettoyer = async () => {
  await sql.query("DELETE FROM sandbox_bibliotheque_matieres WHERE id LIKE 'recette-sf-%'");
  await sql.query("DELETE FROM sandbox_bibliotheque_fichiers WHERE nom = ANY($1)", [[NOM_FICHIER, ...Object.keys(IMAGES)]]);
};
await nettoyer();

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
const erreurs = [];
try {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2, locale: "fr-CH" });
  const page = await context.newPage();
  page.on("filechooser", () => {});
  page.setDefaultTimeout(30000);
  page.on("pageerror", (e) => erreurs.push(e.message));
  const email = `surfaces-${Date.now()}@example.com`;
  await inscrireDansLaPage(page, email, "planche-surfaces-ci-123", BASE);
  await page.waitForURL(/\/(accueil|projets)$/);
  await sql.query("UPDATE users SET platform_role = 'admin', totp_enabled_at = now() WHERE email = $1", [email]);
  await sql.query("UPDATE sessions SET mfa_verified_at = now() + interval '1 second' WHERE user_id = (SELECT id FROM users WHERE email = $1)", [email]);

  // ——— 1. Administration.
  await page.goto(`${BASE}/extensions`);
  await page.locator('[data-extensions-option="administration"]').click();
  const section = page.locator("[data-admin-matieres]");
  await section.waitFor();
  await section.locator("[data-admin-matieres-fichier]").setInputFiles([
    { name: NOM_FICHIER, mimeType: "text/csv", buffer: Buffer.from(CSV, "utf8") },
    ...Object.entries(IMAGES).map(([name, buffer]) => ({ name, mimeType: "image/png", buffer })),
  ]);
  const dialogue = page.locator('[data-admin-dialogue="matieres"]');
  await dialogue.waitFor();
  const refus = (await dialogue.locator("[data-admin-matieres-refus]").textContent()) ?? "";
  check("essai : un relief sans son sens est refusé, avec sa ligne", /ligne 3 :/.test(refus) && !/ligne [24] :/.test(refus), refus);
  const declare = (await dialogue.locator("[data-admin-matieres-surface='recette-sf-carreau']").textContent()) ?? "";
  check("essai : la matière dit ce qu'elle déclare", declare === "Rugosité, relief, creux ombrés", declare);
  await dialogue.screenshot({ path: `${OUT}/administration.png` });
  await dialogue.locator("[data-admin-matieres-ajouter]").click();
  await section.locator("[data-admin-matieres-importe]").waitFor();

  // ——— 2. Bibliothèque de la Planche.
  await page.goto(`${BASE}/sandbox`);
  await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
  await page.waitForFunction(() => !!window.fadiPlanche);
  await page.waitForTimeout(800);
  const P = (f, a) => page.evaluate(f, a);
  const modele = () => P(() => window.fadiPlanche.modele());
  const pas = () => P(() => window.fadiPlanche.pas());
  const vue = page.locator("[data-planche-vue]");
  const cliquer = async (q) => {
    const b = await page.locator("[data-planche-vue] canvas").boundingBox(), e = await P((x) => window.fadiPlanche.versEcran(x), q);
    await page.mouse.move(b.x + e.x, b.y + e.y, { steps: 4 });
    await page.mouse.click(b.x + e.x, b.y + e.y);
    await page.waitForTimeout(60);
  };
  const panneau = page.locator("[data-planche-panneau='materiaux']");
  const porte = async (touche, nom) => {
    await vue.focus();
    await page.keyboard.press("Escape");
    await page.keyboard.press("Control+Shift+Space");
    await page.keyboard.press("Shift+M");
    await page.locator(`[data-planche-deux-temps-commande='${nom}']`).waitFor();
    await page.keyboard.press(touche);
  };
  await vue.focus();
  await page.keyboard.press("r");
  await cliquer({ x: 0, y: 0, z: 0 });
  await page.keyboard.type("4;3");
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().racine.faces).length === 1);
  await porte("Shift+M", "materiaux");
  await panneau.locator("[data-planche-matieres-bibliotheque='lu']").waitFor();
  await panneau.locator("[data-planche-matieres-vignette='recette-sf-carreau']").click();
  const fiche = [await panneau.locator("[data-planche-matieres-fiche-surface]").textContent(), await panneau.locator("[data-planche-matieres-fiche-source]").textContent()].join(" | ");
  check("fiche : données déclarées et jour de lecture à la source", fiche.startsWith("Rugosité, relief, creux ombrés") && /Lue à la source le 25\.12\.2026/.test(fiche), fiche);
  /** L'écran de la commande en cours, aux deux largeurs. */
  const captures = async (nom, cible) => {
    for (const [l, h] of [[1280, 800], [390, 844]]) {
      await page.setViewportSize({ width: l, height: h });
      await page.waitForTimeout(250);
      await cible().scrollIntoViewIfNeeded();
      const deborde = await panneau.evaluate((x) => (x.scrollWidth <= x.clientWidth + 1 ? [] : [...x.querySelectorAll("*")].filter((e) => e.getBoundingClientRect().right > x.getBoundingClientRect().right + 1).map((e) => `${e.tagName}.${e.className}`)));
      check(`${nom}, ${l} px : rien ne déborde du panneau`, deborde.length === 0, deborde.slice(0, 6).join(", "));
      await page.screenshot({ path: `${OUT}/${nom}-${l}.png` });
    }
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.waitForTimeout(250);
  };
  await captures("bibliotheque-fr", () => panneau.locator("[data-planche-matieres-ajouter-peindre]"));
  await panneau.locator("[data-planche-matieres-ajouter-peindre]").click();
  await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations?.materiaux ?? {}).some((m) => m.surface));
  const mat = Object.values((await modele()).annotations.materiaux).find((m) => m.surface);
  await panneau.locator(".canevas-fermer").evaluate((b) => b.click());
  await cliquer({ x: 2, y: 1.5, z: 0 });
  check("la face est peinte, la matière garde ses trois images et sa valeur", Object.values((await modele()).racine.faces)[0].materiauRecto === mat.id && mat.surface.rugosite === 0.4 && mat.surface.sensRelief === "directx" && !!mat.surface.imageRugosite && !!mat.surface.imageRelief && !!mat.surface.imageCreux, JSON.stringify(mat.surface));

  // ——— 3. Scène de présentation, puis présentation publiée.
  await porte("f", "plan-de-vol");
  await page.locator("[data-planche-commande='accepter-plan-de-vol']").click();
  await page.waitForFunction(() => (window.fadiPlanche.modele().annotations?.planDeVol?.plans.length ?? 0) > 0);
  await porte("g", "scene-presentation");
  await page.locator("[data-planche-scene-presentation='prete']").waitFor();
  const attente = page.waitForEvent("download");
  await page.locator("[data-planche-commande='telecharger-scene']").click();
  await (await attente).saveAs(`${OUT}/surfaces.glb`);
  const glb = readFileSync(`${OUT}/surfaces.glb`), fin = 20 + glb.readUInt32LE(12), json = JSON.parse(glb.toString("utf8", 20, fin)), bin = glb.subarray(fin + 8);
  const m = json.materials.find((x) => x.normalTexture);
  /** Couleur au centre d'une image de la scène, et sa largeur. */
  const lue = (t) => {
    const i = json.images[json.textures[t.index].source], v = json.bufferViews[i.bufferView];
    return P(async ({ b64, type }) => {
      const b = await createImageBitmap(await (await fetch(`data:${type};base64,${b64}`)).blob(), { colorSpaceConversion: "none" });
      const g = Object.assign(document.createElement("canvas"), { width: b.width, height: b.height }).getContext("2d");
      g.drawImage(b, 0, 0);
      return { largeur: b.width, c: [...g.getImageData(b.width >> 1, b.height >> 1, 1, 1).data].slice(0, 3) };
    }, { b64: bin.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength).toString("base64"), type: i.mimeType });
  };
  const proche = (c, attendu) => attendu.every((x, k) => x === null || Math.abs(c[k] - x) <= 6);
  const orm = m && (await lue(m.pbrMetallicRoughness.metallicRoughnessTexture)), relief = m && (await lue(m.normalTexture));
  check(".glb : creux dans le rouge, rugosité dans le vert, 1 024 px au plus", !!orm && proche(orm.c, [CREUX, ROUGE, null]) && orm.largeur === 1024 && m.occlusionTexture.index === m.pbrMetallicRoughness.metallicRoughnessTexture.index && m.pbrMetallicRoughness.roughnessFactor === 1, JSON.stringify(orm));
  check(".glb : relief DirectX tourné dans le sens glTF", !!relief && proche(relief.c, [128, 255 - VERT, 230]), JSON.stringify(relief));
  await porte("u", "publier-presentation");
  const pub = page.locator("[data-planche-panneau='publication']");
  await pub.locator("[data-planche-publication='prete']").waitFor();
  await pub.locator("[data-planche-commande='envoyer-publication']").click();
  const item = pub.locator("[data-planche-publication-item][data-actif='oui']").first();
  await item.waitFor({ timeout: 120000 });
  const lien = await context.newPage();
  lien.on("pageerror", (e) => erreurs.push(e.message));
  await lien.goto(`${BASE}/presentation/${await item.getAttribute("data-planche-publication-item")}`);
  await lien.locator("[data-planche-lecteur='pret']").waitFor({ timeout: 120000 });
  check("la présentation publiée s'ouvre avec ses matières", true);
  await lien.close();
  await page.bringToFront();

  // ——— 4. Modifier : section « Rugosité et relief », en français puis en anglais.
  const modifier = async () => {
    await porte("m", "materiaux");
    await panneau.locator(`[data-planche-materiau-menu='${mat.id}']`).click();
    await panneau.locator("[data-planche-materiau-action='modifier']").click();
    return panneau.locator("[data-section-pliable='matiere-surface']");
  };
  const surface = async () => (await modele()).annotations.materiaux[mat.id].surface;
  let s = await modifier();
  check("section pliée par défaut, son résumé dit les images", !(await s.evaluate((x) => x.open)) && /3 images/.test((await s.locator("summary").textContent()) ?? ""));
  await s.locator("summary").click();
  await captures("modifier-fr", () => s);
  const p0 = await pas();
  await s.locator("[data-planche-surface-retirer='imageRugosite']").click();
  const valeur = s.locator("[data-planche-surface-rugosite]");
  check("image de rugosité retirée : la valeur du fichier reprend sa place", (await valeur.inputValue()) === "0,4");
  await valeur.fill("1,4");
  const enregistrer = panneau.locator("[data-planche-matieres-enregistrer]");
  if (await enregistrer.isEnabled()) await enregistrer.click();
  check("une valeur hors de 0 à 1 ne s'enregistre pas", (await pas()) === p0 && (await valeur.getAttribute("aria-invalid")) === "true");
  await valeur.fill("0,25");
  await enregistrer.click();
  await page.waitForFunction((n) => window.fadiPlanche.pas() === n, p0 + 1);
  const apres = await surface();
  check("valeur et retrait enregistrés en un pas", apres.rugosite === 0.25 && !apres.imageRugosite && !!apres.imageRelief, JSON.stringify(apres));
  await vue.focus();
  await page.keyboard.press("Escape");
  await page.keyboard.press("Control+z");
  await page.waitForFunction((n) => window.fadiPlanche.pas() === n, p0);
  check("Annuler rend l'image de rugosité", !!(await surface()).imageRugosite);

  await page.waitForTimeout(2500);
  await page.evaluate(() => localStorage.setItem("fadi.langue", "en"));
  await page.reload();
  await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
  await page.waitForFunction(() => Object.keys(window.fadiPlanche?.modele().racine.faces ?? {}).length === 1);
  s = await modifier();
  check("anglais : titre et résumé traduits", /Roughness and surface relief.*3 images/.test((await s.locator("summary").textContent()) ?? ""));
  await s.locator("summary").click();
  await captures("modifier-en", () => s);
  await porte("Shift+M", "materiaux");
  await panneau.locator("[data-planche-matieres-vignette='recette-sf-carreau']").click();
  const categorie = (await panneau.locator("[data-planche-matieres-categorie='Essai']").textContent()) ?? "";
  check("en anglais, la catégorie du fichier reste telle quelle", /^\s*Essai \(\d+\)/.test(categorie), categorie);
  await captures("bibliotheque-en", () => panneau.locator("[data-planche-matieres-fiche-surface]"));
  check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
} finally {
  await browser.close();
  await nettoyer();
  await sql.end();
}
console.log(echecs ? `${echecs} contrôle(s) en échec` : "Tout est vert");
process.exit(echecs ? 1 : 0);
