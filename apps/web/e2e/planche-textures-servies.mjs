/**
 * Recette « Textures servies par le serveur » de la Planche (famille F12, lot 5c, repris de #699 ; validé par le
 * coordinateur le 5.12.2026). Données d'essai seulement (aucune texture réelle : l'image est un damier fabriqué ici, plus
 * grand que les 4 096 px d'une image embarquée), effacées au début et à la fin.
 * - Administration : l'import range aussi l'image sous `/sandbox/textures` (une fois par empreinte) avec ses tâches de
 *   dérivés (vignette, 1K, 2K, 4K ; WebP et KTX2) ; le navigateur de l'administrateur produit et dépose les WebP,
 *   contrôlés par le serveur ; les KTX2 restent à produire pour le Compute Engine ;
 * - Routes : état de la texture, tâches en attente (administrateur seulement), refus d'un type inconnu et d'un dérivé
 *   aux mauvaises dimensions ;
 * - Planche : « Ajouter et peindre » pose la matière avec sa texture, sans copie de l'image dans la Planche ; la vue
 *   charge un dérivé WebP servi et la face montre le damier ;
 * - aucune erreur JavaScript. Captures dans OUT.
 *
 * Exige la base (promotion du compte de la recette en administrateur) :
 *   BASE_URL=http://localhost:3001 DATABASE_URL=… OUT=atelier-captures/planche-textures-servies node apps/web/e2e/planche-textures-servies.mjs
 */
import { createHash } from "node:crypto";
import { mkdirSync } from "node:fs";
import { deflateSync } from "node:zlib";
import { chromium } from "playwright";
import pg from "pg";
import { inscrireDansLaPage } from "./lib-inscription.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-textures-servies";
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

// --- Image d'essai fabriquée ici (aucune image réelle) -----------------------------------------------------------------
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
/** PNG RVB : damier de 2 × 2 cases, couleurs a et b, `n` px de côté. */
function damier(n, a, b) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(n, 0);
  ihdr.writeUInt32BE(n, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const moitie = (c) => Buffer.from(Array.from({ length: n / 2 }, () => c).flat());
  const haut = Buffer.concat([Buffer.from([0]), moitie(a), moitie(b)]);
  const bas = Buffer.concat([Buffer.from([0]), moitie(b), moitie(a)]);
  const lignes = Buffer.concat(Array.from({ length: n }, (_, y) => (y < n / 2 ? haut : bas)));
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), bloc("IHDR", ihdr), bloc("IDAT", deflateSync(lignes)), bloc("IEND", Buffer.alloc(0))]);
}
const ROUGE = [200, 40, 40];
const BLEU = [40, 70, 200];
// 4 200 px : au-delà des 4 096 px d'une image embarquée, sous les 8 192 px d'un original.
const COTE = 4200;
const DAMIER = damier(COTE, ROUGE, BLEU);
const EMPREINTE = createHash("sha256").update(DAMIER).digest("hex");

const sql = new pg.Client({ connectionString: process.env.DATABASE_URL });
await sql.connect();
const NOM_FICHIER = "recette-textures-servies.csv";
const IMAGE = "recette-damier-grand.png";
const nettoyer = async () => {
  await sql.query("DELETE FROM sandbox_bibliotheque_matieres WHERE id LIKE 'recette-sv-%'");
  await sql.query("DELETE FROM sandbox_bibliotheque_fichiers f WHERE f.nom = ANY($1) AND NOT EXISTS (SELECT 1 FROM sandbox_bibliotheque_matieres m WHERE m.fichier_id = f.id) AND NOT EXISTS (SELECT 1 FROM sandbox_bibliotheque_matieres_textures t WHERE t.image_id = f.id) AND NOT EXISTS (SELECT 1 FROM sandbox_bibliotheque_elements e WHERE e.fichier_id = f.id)", [[NOM_FICHIER, IMAGE]]);
  await sql.query("DELETE FROM sandbox_textures_derives WHERE texture_id = $1", [EMPREINTE]);
  await sql.query("DELETE FROM sandbox_textures WHERE id = $1", [EMPREINTE]);
};
await nettoyer();
// Valeurs d'essai : aucune texture réelle.
const CSV = [
  "identifiant;nom;categorie;couleur;version;source;image;largeur_m;hauteur_m;licence;auteur",
  "recette-sv-grand;Grand damier de recette;Essai;#7a5a8a;1;Source de recette, p. 1;recette-damier-grand.png;0,5;0,5;Licence d'essai libre;Auteur de recette",
].join("\n");

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
const erreurs = [];
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, locale: "fr-CH" });
  const page = await context.newPage();
  page.on("filechooser", () => {}); // règle 11 c : aucun sélecteur natif ne reste ouvert (import du CSV et de l'image)
  page.setDefaultTimeout(60000);
  page.on("pageerror", (e) => erreurs.push(e.message));
  const email = `textures-servies-${Date.now()}@example.com`;
  await inscrireDansLaPage(page, email, "planche-textures-servies-ci-123", BASE);
  await page.waitForURL(/\/(accueil|projets)$/);
  await sql.query("UPDATE users SET platform_role = 'admin', totp_enabled_at = now() WHERE email = $1", [email]);
  await sql.query("UPDATE sessions SET mfa_verified_at = now() + interval '1 second' WHERE user_id = (SELECT id FROM users WHERE email = $1)", [email]);

  // ——— 1. Administration : import ; l'image est rangée sous /sandbox/textures avec ses tâches ; dérivés WebP produits.
  await page.goto(`${BASE}/extensions`);
  await page.locator('[data-extensions-option="administration"]').click();
  const section = page.locator("[data-admin-matieres]");
  await section.waitFor();
  await section.locator("[data-admin-matieres-fichier]").setInputFiles([
    { name: NOM_FICHIER, mimeType: "text/csv", buffer: Buffer.from(CSV, "utf8") },
    { name: IMAGE, mimeType: "image/png", buffer: DAMIER },
  ]);
  const dialogue = page.locator('[data-admin-dialogue="matieres"]');
  await dialogue.waitFor();
  await dialogue.locator("[data-admin-matieres-ajouter]").click();
  await section.locator("[data-admin-matieres-importe]").waitFor();
  const original = (await sql.query("SELECT size, largeur_px, hauteur_px FROM sandbox_textures WHERE id = $1", [EMPREINTE])).rows[0];
  check("import : l'original est rangé sous son empreinte, tel quel", original?.size === DAMIER.length && original?.largeur_px === COTE && original?.hauteur_px === COTE, JSON.stringify(original));
  const taches = (await sql.query("SELECT niveau, format, largeur_px FROM sandbox_textures_derives WHERE texture_id = $1 ORDER BY format, largeur_px", [EMPREINTE])).rows;
  check(
    "import : une tâche par niveau et par format (vignette, 1K, 2K, 4K ; WebP et KTX2), jamais agrandie",
    taches.length === 8 && taches.filter((x) => x.format === "webp").map((x) => x.largeur_px).join() === "256,1024,2048,4096",
    JSON.stringify(taches),
  );
  await page.waitForFunction(() => /^\d+$/.test(document.querySelector("[data-admin-matieres]")?.getAttribute("data-admin-matieres-derives") ?? ""), undefined, { timeout: 120000 });
  const etats = (await sql.query("SELECT format, etat, producteur, count(*)::int AS n FROM sandbox_textures_derives WHERE texture_id = $1 GROUP BY 1, 2, 3 ORDER BY 1", [EMPREINTE])).rows;
  check(
    "dérivés : les quatre WebP produits par le navigateur de l'administrateur et contrôlés ; les KTX2 attendent le Compute Engine",
    JSON.stringify(etats) === JSON.stringify([{ format: "ktx2", etat: "a-produire", producteur: null, n: 4 }, { format: "webp", etat: "pret", producteur: "navigateur", n: 4 }]),
    JSON.stringify(etats),
  );

  // ——— 2. Routes : état, file du Compute Engine, refus.
  const api = page.request;
  const etat = await (await api.get(`${BASE}/sandbox/textures/${EMPREINTE}`)).json();
  check("route : état de la texture (pixels, dérivés)", etat.texture?.pixels?.largeur === COTE && etat.texture.derives.filter((d) => d.etat === "pret").length === 4, JSON.stringify(etat.texture?.pixels));
  const file = await (await api.get(`${BASE}/sandbox/textures/taches?format=ktx2`)).json();
  check("route : file du Compute Engine (tâches KTX2 en attente, contrat texture.derive)", file.taches?.filter((x) => x.image === EMPREINTE).length === 4 && file.taches[0]?.methode === "texture.derive", String(file.taches?.length));
  const junk = await api.post(`${BASE}/sandbox/textures`, { headers: { "Content-Type": "application/octet-stream", "X-Fadi-Nom": "x.gif" }, data: Buffer.from("GIF89a pas une texture") });
  check("route : un type non reconnu dans les octets est refusé (415)", junk.status() === 415, String(junk.status()));
  const webp = Buffer.alloc(30);
  webp.write("RIFF", 0, "latin1");
  webp.write("WEBP", 8, "latin1");
  webp.write("VP8X", 12, "latin1");
  webp.writeUIntLE(99, 24, 3);
  webp.writeUIntLE(99, 27, 3);
  const mauvais = await api.put(`${BASE}/sandbox/textures/${EMPREINTE}/derives/2k.ktx2`, { headers: { "Content-Type": "application/octet-stream", "X-Fadi-Producteur": "navigateur" }, data: webp });
  check("route : un dérivé d'un autre format est refusé (422)", mauvais.status() === 422, String(mauvais.status()));
  const derive = await api.get(`${BASE}/sandbox/textures/${EMPREINTE}/derives/1k.webp`);
  check("route : un dérivé prêt est servi (WebP, gardé en cache)", derive.status() === 200 && derive.headers()["content-type"] === "image/webp" && /immutable/.test(derive.headers()["cache-control"] ?? ""), derive.headers()["content-type"]);

  // ——— 3. Planche : la matière entre avec sa texture, sans copie ; la vue charge un dérivé servi.
  await page.goto(`${BASE}/sandbox`);
  await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
  await page.waitForFunction(() => !!window.fadiPlanche);
  await page.waitForTimeout(800);
  const P = (f, a) => page.evaluate(f, a);
  const modele = () => P(() => window.fadiPlanche.modele());
  const vue = page.locator("[data-planche-vue]");
  const canevas = page.locator("[data-planche-vue] canvas");
  const ecran = async (q) => { const b = await canevas.boundingBox(); const e = await page.evaluate((x) => window.fadiPlanche.versEcran(x), q); return { x: b.x + e.x, y: b.y + e.y }; };
  const cliquer = async (q) => { const e = await ecran(q); await page.mouse.move(e.x, e.y, { steps: 4 }); await page.mouse.click(e.x, e.y); await page.waitForTimeout(60); };
  const panneau = page.locator("[data-planche-panneau='materiaux']");
  await vue.focus();
  await page.keyboard.press("r");
  await cliquer({ x: 0, y: 0, z: 0 });
  await page.keyboard.type("4;3");
  await page.keyboard.press("Enter");
  await page.waitForTimeout(100);
  const face = Object.values((await modele()).racine.faces)[0];
  check("une face dessinée", !!face);
  await vue.focus();
  await page.keyboard.press("Escape");
  await page.keyboard.press("Control+Shift+Space");
  await page.keyboard.press("Shift+M");
  await page.locator("[data-planche-deux-temps-commande='materiaux']").waitFor();
  await page.keyboard.press("Shift+M");
  await panneau.locator("[data-planche-matieres-bibliotheque='lu']").waitFor();
  await panneau.locator("[data-planche-matieres-vignette='recette-sv-grand']").click();
  await panneau.locator("[data-planche-matieres-ajouter-peindre]").click();
  await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations?.materiaux ?? {}).some((m) => m.texture));
  const m1 = await modele();
  const grand = Object.values(m1.annotations.materiaux).find((m) => m.bibliotheque?.id === "recette-sv-grand");
  check(
    "Ajouter et peindre : la matière entre avec sa texture, sans copie de l'image dans la Planche",
    grand?.texture?.empreinte === EMPREINTE && grand.texture.largeurPx === COTE && !m1.annotations.textures?.[`tx-${EMPREINTE}`],
    JSON.stringify(grand?.texture),
  );
  const message = (await page.locator(".planche-message").allTextContents()).join(" ");
  check("message : la texture est lue sur le serveur", /lue sur le serveur/.test(message), message);
  await panneau.locator(".canevas-fermer").evaluate((b) => b.click());
  await cliquer({ x: 2, y: 1.5, z: 0 });
  check("la face peinte porte la matière", (await modele()).racine.faces[face.id]?.materiauRecto === grand.id);
  await vue.focus();
  await page.keyboard.press("Escape");
  await page.mouse.move(5, 5);
  await page.waitForFunction((e) => /\.webp$/.test(window.fadiPlanche.sourcesTextures()?.[e] ?? ""), EMPREINTE, { timeout: 60000 });
  const source = await P((e) => window.fadiPlanche.sourcesTextures()?.[e], EMPREINTE);
  const dessinees = await P(() => window.fadiPlanche.facesTexturees());
  check("vue : la face est dessinée avec sa texture, chargée depuis un dérivé WebP servi", dessinees?.[EMPREINTE] === 1 && /^(vignette|1k|2k|4k)\.webp$/.test(source ?? ""), `${source} ${JSON.stringify(dessinees)}`);
  await page.waitForTimeout(500);
  const centre = await ecran({ x: 2, y: 1.5, z: 0 });
  const png = await page.screenshot({ clip: { x: centre.x - 30, y: centre.y - 30, width: 60, height: 60 } });
  const n = await page.evaluate(
    async ({ b64, couleurs }) => {
      const img = new Image();
      img.src = `data:image/png;base64,${b64}`;
      await img.decode();
      const k = document.createElement("canvas");
      k.width = img.width;
      k.height = img.height;
      const g = k.getContext("2d");
      g.drawImage(img, 0, 0);
      const px = g.getImageData(0, 0, img.width, img.height).data;
      const r = couleurs.map(() => 0);
      for (let i = 0; i < px.length; i += 4) couleurs.forEach((x, j) => { if (Math.abs(px[i] - x[0]) + Math.abs(px[i + 1] - x[1]) + Math.abs(px[i + 2] - x[2]) < 150) r[j]++; });
      return { r, total: px.length / 4 };
    },
    { b64: png.toString("base64"), couleurs: [ROUGE, BLEU] },
  );
  check("pixels : la face montre le damier servi (les deux couleurs de l'image)", n.r[0] > n.total * 0.2 && n.r[1] > n.total * 0.2, JSON.stringify(n));
  await page.screenshot({ path: `${OUT}/f12-5c-vue-texture-servie.png` });

  // ——— 4. Caméra : en se rapprochant, la vue remplace le dérivé par un plus grand, sans mise à jour du modèle.
  const NIVEAUX = ["vignette", "1k", "2k", "4k"];
  const rang = (s) => NIVEAUX.indexOf(String(s ?? "").split(".")[0]);
  const avantZoom = rang(source);
  const centreZoom = await ecran({ x: 2, y: 1.5, z: 0 });
  await page.mouse.move(centreZoom.x, centreZoom.y);
  for (let i = 0; i < 12; i++) {
    await page.mouse.wheel(0, -400);
    await page.waitForTimeout(40);
  }
  const plusGrand = await page
    .waitForFunction(({ e, r }) => ["vignette", "1k", "2k", "4k"].indexOf(String(window.fadiPlanche.sourcesTextures()?.[e] ?? "").split(".")[0]) > r, { e: EMPREINTE, r: avantZoom }, { timeout: 20000 })
    .then(() => true, () => false);
  const apresZoom = await P((e) => window.fadiPlanche.sourcesTextures()?.[e], EMPREINTE);
  check("caméra : en se rapprochant, un dérivé plus grand remplace le premier", plusGrand && avantZoom < NIVEAUX.length - 1, `${source} → ${apresZoom}`);

  // ——— 5. Lien de consultation : la personne sans compte voit la texture servie, et seulement celle-là.
  const lien = await api.post(`${BASE}/sandbox/consultations`, { data: { nom: "Recette textures servies", modele: await modele(), echeance: null, mesure: false } });
  const jeton = (await lien.json()).lien?.jeton;
  check("consultation : lien créé avec le dessin texturé", lien.status() === 201 && /^[A-Za-z0-9_-]{32}$/.test(jeton ?? ""), String(lien.status()));
  const anonyme = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1, locale: "fr-CH" });
  try {
    const visiteur = await anonyme.newPage();
    visiteur.on("filechooser", () => {}); // règle 11 c
    visiteur.on("pageerror", (e) => erreurs.push(`consultation : ${e.message}`));
    const compteExige = await visiteur.request.get(`${BASE}/sandbox/textures/${EMPREINTE}/original`);
    const autre = await visiteur.request.get(`${BASE}/consultation/api/${jeton}/textures/${"0".repeat(64)}/original`);
    const parLien = await visiteur.request.get(`${BASE}/consultation/api/${jeton}/textures/${EMPREINTE}`);
    check(
      "consultation : sans compte, la texture du dessin est lisible par le lien ; ni par /sandbox/textures ni une autre image",
      compteExige.status() === 401 && autre.status() === 404 && parLien.status() === 200,
      `${compteExige.status()} ${autre.status()} ${parLien.status()}`,
    );
    await visiteur.goto(`${BASE}/consultation/${jeton}`);
    await visiteur.waitForFunction(() => !!window.fadiConsultation, undefined, { timeout: 60000 });
    const vu = await visiteur
      .waitForFunction((e) => /^(vignette|1k|2k|4k)\.webp$|^original$/.test(window.fadiConsultation.sourcesTextures()?.[e] ?? ""), EMPREINTE, { timeout: 60000 })
      .then(() => true, () => false);
    const sourceLien = await visiteur.evaluate((e) => window.fadiConsultation.sourcesTextures()?.[e], EMPREINTE);
    check("consultation : la vue du lien charge la texture servie (pas la couleur seule)", vu, String(sourceLien));
    await visiteur.screenshot({ path: `${OUT}/f12-5c-consultation-texture.png` });
  } finally {
    await anonyme.close();
  }

  check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
} finally {
  await browser.close();
  await nettoyer();
  await sql.end();
}
if (echecs) {
  console.error(`${echecs} contrôle(s) en échec.`);
  process.exit(1);
}
console.log("Recette textures servies : tout est vert.");
