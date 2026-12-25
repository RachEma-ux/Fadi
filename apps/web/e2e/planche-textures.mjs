/**
 * Recette « Matière texturée » de la Planche (famille F12, lot 5a, validation 111 du 5.12.2026 ; maquettes
 * `analyses/familles/F12-Matieres/maquettes/f12-lot5a-*.png`, `f12-lot5b-*.png` et `f12-lot5e-*.png`). Données d'essai
 * seulement (aucune texture réelle : l'image est un damier fabriqué ici), effacées au début et à la fin.
 * - Administration : le fichier CSV est choisi avec ses images ; l'essai montre les textures et refuse avec leur motif
 *   une taille absente, une licence absente, une image absente du choix, une image hors bornes ; rien n'est écrit avant
 *   l'accord ; l'ajout archive l'image employée par son empreinte ;
 * - Planche : l'onglet Bibliothèque montre la vignette texturée ; « Ajouter et peindre » pose la matière texturée et son
 *   image en un pas ; la face peinte montre la texture (lecture des pixels de la vue : le damier à sa taille réelle) ;
 * - Scène de présentation (FAB-012) : la texture est dans le .glb téléchargé, dans le lien publié et dans le fichier hors ligne ;
 * - Modifier : section Texture (taille réelle, licence) ; « Retirer la texture » en un pas ; Annuler ;
 * - Sans texture : une fois tout annulé, la vue rend exactement les mêmes pixels qu'avant (capture comparée) ;
 * - Réouverture : la Planche rouverte garde la matière texturée et son image ;
 * - téléphone ; aucune erreur JavaScript. Captures dans OUT.
 *
 * Exige la base (promotion du compte de la recette en administrateur) :
 *   BASE_URL=http://localhost:3001 DATABASE_URL=… OUT=atelier-captures/planche-textures node apps/web/e2e/planche-textures.mjs
 */
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { deflateSync } from "node:zlib";
import { chromium } from "playwright";
import pg from "pg";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { sectionsOuvertes } from "./lib-sections.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-textures";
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
  const lignes = [];
  for (let y = 0; y < n; y++) {
    const l = [0];
    for (let x = 0; x < n; x++) l.push(...((x < n / 2) === (y < n / 2) ? a : b));
    lignes.push(Buffer.from(l));
  }
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), bloc("IHDR", ihdr), bloc("IDAT", deflateSync(Buffer.concat(lignes))), bloc("IEND", Buffer.alloc(0))]);
}
/** En-tête PNG seul annonçant une image de 9 000 px : hors bornes (8 192 px depuis le lot 5c), refusée avant tout décodage. */
function enTeteGeant() {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(9000, 0);
  ihdr.writeUInt32BE(10, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), bloc("IHDR", ihdr)]);
}
const ROUGE = [200, 40, 40];
const BLEU = [40, 70, 200];
const DAMIER = damier(16, ROUGE, BLEU);
const EMPREINTE = createHash("sha256").update(DAMIER).digest("hex");

const sql = new pg.Client({ connectionString: process.env.DATABASE_URL });
await sql.connect();
const NOM_FICHIER = "recette-textures.csv";
const IMAGES = ["recette-damier.png", "recette-geante.png"];
const nettoyer = async () => {
  await sql.query("DELETE FROM sandbox_bibliotheque_matieres WHERE id LIKE 'recette-tx-%'");
  await sql.query("DELETE FROM sandbox_bibliotheque_fichiers f WHERE f.nom = ANY($1) AND NOT EXISTS (SELECT 1 FROM sandbox_bibliotheque_matieres m WHERE m.fichier_id = f.id) AND NOT EXISTS (SELECT 1 FROM sandbox_bibliotheque_matieres_textures t WHERE t.image_id = f.id) AND NOT EXISTS (SELECT 1 FROM sandbox_bibliotheque_elements e WHERE e.fichier_id = f.id)", [[NOM_FICHIER, ...IMAGES]]);
};
await nettoyer();
// Valeurs d'essai : aucune texture réelle. Lignes 3 à 6 refusées, jamais devinées.
const CSV = [
  "identifiant;nom;categorie;couleur;version;source;image;largeur_m;hauteur_m;licence;auteur",
  "recette-tx-damier;Damier de recette;Essai;#7a5a8a;1;Source de recette, p. 1;recette-damier.png;0,5;0,5;Licence d'essai libre;Auteur de recette",
  "recette-tx-sans-taille;Sans taille;Essai;#7a5a8a;1;Source de recette, p. 2;recette-damier.png;;0,5;Licence d'essai libre;",
  "recette-tx-sans-licence;Sans licence;Essai;#7a5a8a;1;Source de recette, p. 3;recette-damier.png;0,5;0,5;;",
  "recette-tx-absente;Image absente;Essai;#7a5a8a;1;Source de recette, p. 4;recette-absente.png;0,5;0,5;Licence d'essai libre;",
  "recette-tx-geante;Image géante;Essai;#7a5a8a;1;Source de recette, p. 5;recette-geante.png;0,5;0,5;Licence d'essai libre;",
  "recette-tx-unie;Unie de recette;Essai;#5a8a7a;1;Source de recette, p. 6;;;;;",
].join("\n");

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
const erreurs = [];
try {
  const context = await sectionsOuvertes(browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, locale: "fr-CH" }));
  const page = await context.newPage();
  page.on("filechooser", () => {}); // règle 11 c : aucun sélecteur natif ne reste ouvert (import du CSV et des images)
  page.setDefaultTimeout(30000);
  page.on("pageerror", (e) => erreurs.push(e.message));
  const email = `textures-${Date.now()}@example.com`;
  await inscrireDansLaPage(page, email, "planche-textures-ci-123", BASE);
  await page.waitForURL(/\/(accueil|projets)$/);
  await sql.query("UPDATE users SET platform_role = 'admin', totp_enabled_at = now() WHERE email = $1", [email]);
  await sql.query("UPDATE sessions SET mfa_verified_at = now() + interval '1 second' WHERE user_id = (SELECT id FROM users WHERE email = $1)", [email]);

  // ——— 1. Administration : fichier et images choisis ensemble, essai, puis ajout.
  await page.goto(`${BASE}/extensions`);
  await page.locator('[data-extensions-option="administration"]').click();
  const section = page.locator("[data-admin-matieres]");
  await section.waitFor();
  await section.locator("[data-admin-matieres-fichier]").setInputFiles([
    { name: NOM_FICHIER, mimeType: "text/csv", buffer: Buffer.from(CSV, "utf8") },
    { name: IMAGES[0], mimeType: "image/png", buffer: DAMIER },
    { name: IMAGES[1], mimeType: "image/png", buffer: enTeteGeant() },
  ]);
  const dialogue = page.locator('[data-admin-dialogue="matieres"]');
  await dialogue.waitFor();
  const nouvelles = await dialogue.locator("[data-admin-matieres-nouveau]").evaluateAll((l) => l.map((x) => x.getAttribute("data-admin-matieres-nouveau")));
  const refus = (await dialogue.locator("[data-admin-matieres-refus]").textContent()) ?? "";
  check("essai : deux matières nouvelles (une texturée, une unie)", JSON.stringify(nouvelles.sort()) === JSON.stringify(["recette-tx-damier", "recette-tx-unie"]), nouvelles.join(", "));
  check(
    "essai : refus motivés (taille absente, licence absente, image absente du choix, image hors bornes)",
    /ligne 3 : taille réelle absente/.test(refus) && /ligne 4 : licence absente/.test(refus) && /ligne 5 : image absente du choix/.test(refus) && /ligne 6 : image de plus de 8 192 px/.test(refus),
    refus,
  );
  const taille = (await dialogue.locator("[data-admin-matieres-taille='recette-tx-damier']").textContent()) ?? "";
  check("essai : la texture montre sa vignette et sa taille réelle lue dans le fichier", (await dialogue.locator("[data-admin-matieres-vignette='recette-tx-damier']").count()) === 1 && /500\s×\s500 mm/.test(taille.replace(/ /g, " ")), taille);
  const rangees = async () => Number((await sql.query("SELECT count(*)::int AS n FROM sandbox_bibliotheque_matieres WHERE id LIKE 'recette-tx-%'")).rows[0].n);
  const images = async () => Number((await sql.query("SELECT count(*)::int AS n FROM sandbox_bibliotheque_fichiers WHERE empreinte = $1", [EMPREINTE])).rows[0].n);
  check("essai : rien n'est écrit avant l'accord", (await rangees()) === 0 && (await images()) === 0);
  await dialogue.screenshot({ path: `${OUT}/f12-5b-administration.png` });
  await dialogue.locator("[data-admin-matieres-ajouter]").click();
  await section.locator("[data-admin-matieres-importe]").waitFor();
  const tx = (await sql.query("SELECT t.largeur, t.hauteur, t.licence, f.empreinte FROM sandbox_bibliotheque_matieres_textures t JOIN sandbox_bibliotheque_fichiers f ON f.id = t.image_id WHERE t.id = 'recette-tx-damier'")).rows[0];
  check("ajout : deux matières rangées, l'image employée archivée une fois par son empreinte avec sa taille et sa licence", (await rangees()) === 2 && (await images()) === 1 && tx?.empreinte === EMPREINTE && tx?.largeur === 0.5 && tx?.licence === "Licence d'essai libre", JSON.stringify(tx));
  check("l'image hors bornes n'est pas archivée", Number((await sql.query("SELECT count(*)::int AS n FROM sandbox_bibliotheque_fichiers WHERE nom = $1", [IMAGES[1]])).rows[0].n) === 0);

  // ——— 2. Planche : deux faces vues de dessus, capture de référence sans texture.
  await page.goto(`${BASE}/sandbox`);
  await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
  await page.waitForFunction(() => !!window.fadiPlanche);
  await page.waitForTimeout(800);
  const P = (f, a) => page.evaluate(f, a);
  const modele = () => P(() => window.fadiPlanche.modele());
  const pas = () => P(() => window.fadiPlanche.pas());
  const vue = page.locator("[data-planche-vue]");
  const canevas = page.locator("[data-planche-vue] canvas");
  const boite = async () => canevas.boundingBox();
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
  const fermerPanneau = async () => {
    if (await panneau.count()) await panneau.locator(".canevas-fermer").evaluate((b) => b.click());
    await vue.focus();
    await page.keyboard.press("Escape");
    await page.mouse.move(5, 5);
    await page.waitForTimeout(400);
  };
  /**
   * Capture de la vue autour des deux faces (le reste de l'écran porte l'outil actif et la barre d'état, qui changent
   * avec la commande choisie et ne sont pas le rendu des faces).
   */
  const capture = async () => {
    const b = await boite();
    const coins = [];
    for (const q of [{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 3 }, { x: 0, y: 3 }, { x: 5, y: 0 }, { x: 7, y: 0 }, { x: 7, y: 3 }, { x: 5, y: 3 }]) coins.push(await ecran({ ...q, z: 0 }));
    const x0 = Math.max(b.x, Math.min(...coins.map((c) => c.x)) - 8), y0 = Math.max(b.y, Math.min(...coins.map((c) => c.y)) - 8);
    const x1 = Math.min(b.x + b.width, Math.max(...coins.map((c) => c.x)) + 8), y1 = Math.min(b.y + b.height - 40, Math.max(...coins.map((c) => c.y)) + 8);
    return page.screenshot({ clip: { x: x0, y: y0, width: x1 - x0, height: y1 - y0 } });
  };
  /** Pixels d'une capture lus dans la page : nombre de pixels proches de chaque couleur dans un carré autour d'un point. */
  const couleursAutour = async (png, centre, demi) =>
    page.evaluate(
      async ({ b64, c, d, couleurs }) => {
        const img = new Image();
        img.src = `data:image/png;base64,${b64}`;
        await img.decode();
        const k = document.createElement("canvas");
        k.width = img.width;
        k.height = img.height;
        const g = k.getContext("2d");
        g.drawImage(img, 0, 0);
        const px = g.getImageData(Math.round(c.x - d), Math.round(c.y - d), 2 * d, 2 * d).data;
        const n = couleurs.map(() => 0);
        for (let i = 0; i < px.length; i += 4) {
          couleurs.forEach((x, j) => {
            if (Math.abs(px[i] - x[0]) + Math.abs(px[i + 1] - x[1]) + Math.abs(px[i + 2] - x[2]) < 150) n[j]++;
          });
        }
        return { n, total: px.length / 4 };
      },
      { b64: png.toString("base64"), c: centre, d: demi, couleurs: [ROUGE, BLEU] },
    );
  await rect({ x: 0, y: 0, z: 0 }, "4;3");
  await rect({ x: 5, y: 0, z: 0 }, "2;3");
  check("deux faces dessinées", Object.keys((await modele()).racine.faces).length === 2);
  const faceA = Object.values((await modele()).racine.faces)[0];
  await fermerPanneau();
  const pas0 = await pas();
  const reference = await capture();
  /** Point du modèle dans une capture (coordonnées relatives au coin de la capture). */
  const dansCapture = async (q) => {
    const coins = [];
    for (const c of [{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 3 }, { x: 0, y: 3 }, { x: 5, y: 0 }, { x: 7, y: 0 }, { x: 7, y: 3 }, { x: 5, y: 3 }]) coins.push(await ecran({ ...c, z: 0 }));
    const b = await boite();
    const x0 = Math.max(b.x, Math.min(...coins.map((c) => c.x)) - 8), y0 = Math.max(b.y, Math.min(...coins.map((c) => c.y)) - 8);
    const e = await ecran(q);
    return { x: e.x - x0, y: e.y - y0 };
  };
  const centreA = await dansCapture({ x: 2, y: 1.5, z: 0 });
  const avant = await couleursAutour(reference, centreA, 30);
  check("sans texture : la face ne montre pas le damier", avant.n[0] < avant.total * 0.05 && avant.n[1] < avant.total * 0.05, JSON.stringify(avant));

  // ——— 3. Bibliothèque : vignette texturée, fiche, « Ajouter et peindre » en un pas.
  await porte("Shift+M");
  await panneau.locator("[data-planche-matieres-bibliotheque='lu']").waitFor();
  check("onglet Bibliothèque : la vignette montre la texture", (await panneau.locator(`[data-planche-matieres-vignette-texture='${EMPREINTE}']`).count()) === 1);
  await panneau.locator("[data-planche-matieres-vignette='recette-tx-damier']").click();
  const fiche = ((await panneau.locator("[data-planche-matieres-fiche-texture]").textContent()) ?? "").replace(/ /g, " ");
  check("fiche : taille réelle, licence et auteur de la texture", /500 × 500 mm/.test(fiche) && fiche.includes("Licence d'essai libre") && fiche.includes("Auteur de recette"), fiche);
  await page.screenshot({ path: `${OUT}/f12-5a-bibliotheque.png` });
  await panneau.locator("[data-planche-matieres-ajouter-peindre]").click();
  await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations?.materiaux ?? {}).some((m) => m.texture));
  const m1 = await modele();
  const damierM = Object.values(m1.annotations.materiaux).find((m) => m.bibliotheque?.id === "recette-tx-damier");
  check(
    "Ajouter et peindre : matière texturée et son image posées en un pas, image gardée une fois par son empreinte",
    damierM?.texture?.empreinte === EMPREINTE && damierM.texture.largeur === 0.5 && Object.keys(m1.annotations.textures ?? {}).join() === `tx-${EMPREINTE}` && (await pas()) === pas0 + 1 && (await P(() => window.fadiPlanche.outil())) === "peinture",
    JSON.stringify(damierM),
  );
  await panneau.locator(".canevas-fermer").evaluate((b) => b.click());
  await cliquer({ x: 2, y: 1.5, z: 0 });
  const peinte = (await modele()).racine.faces[faceA.id];
  check("la face peinte porte la matière texturée", peinte?.materiauRecto === damierM.id);
  await fermerPanneau();
  await page.waitForTimeout(500);
  const dessinees = await P(() => window.fadiPlanche.facesTexturees());
  check("vue : la face est dessinée avec sa texture (un maillage par texture)", dessinees?.[EMPREINTE] === 1, JSON.stringify(dessinees));
  const texturee = await capture();
  const apres = await couleursAutour(texturee, centreA, 30);
  check("pixels : la face montre le damier, les deux couleurs de l'image", apres.n[0] > apres.total * 0.2 && apres.n[1] > apres.total * 0.2, JSON.stringify(apres));
  // À l'échelle : une case du damier = 0,25 m ; les cases se comptent le long de x sur 1 m (4 cases).
  const changements = await page.evaluate(
    async ({ b64, a, b }) => {
      const img = new Image();
      img.src = `data:image/png;base64,${b64}`;
      await img.decode();
      const k = document.createElement("canvas");
      k.width = img.width;
      k.height = img.height;
      const g = k.getContext("2d");
      g.drawImage(img, 0, 0);
      let n = 0;
      let prec = null;
      for (let i = 0; i <= 200; i++) {
        const x = Math.round(a.x + ((b.x - a.x) * i) / 200);
        const y = Math.round(a.y + ((b.y - a.y) * i) / 200);
        const p = g.getImageData(x, y, 1, 1).data;
        const c = p[0] > p[2] ? "r" : "b";
        if (prec && c !== prec) n++;
        prec = c;
      }
      return n;
    },
    { b64: texturee.toString("base64"), a: await dansCapture({ x: 1.13, y: 1.6, z: 0 }), b: await dansCapture({ x: 2.13, y: 1.6, z: 0 }) },
  );
  check("échelle : le motif de 0,5 m se répète à sa taille réelle (4 cases de damier par mètre)", changements >= 3 && changements <= 5, String(changements));
  await page.screenshot({ path: `${OUT}/f12-5a-vue-texturee.png` });

  // ——— 3 bis. Scène de présentation (FAB-012) : la texture dans le .glb, le lecteur, le lien publié et le fichier hors ligne.
  const commande = async (touche, nom) => {
    await vue.focus();
    await page.keyboard.press("Control+Shift+Space");
    await page.keyboard.press("Shift+M");
    await page.locator(`[data-planche-deux-temps-commande='${nom}']`).waitFor();
    await page.keyboard.press(touche);
  };
  await commande("f", "plan-de-vol");
  await page.locator("[data-planche-commande='accepter-plan-de-vol']").click();
  await page.waitForFunction(() => (window.fadiPlanche.modele().annotations?.planDeVol?.plans.length ?? 0) > 0);
  await commande("g", "scene-presentation");
  await page.locator("[data-planche-scene-presentation='prete']").waitFor();
  const ligneTx = (await page.locator("[data-planche-scene-ligne='textures']").textContent()) ?? "";
  check("scène de présentation : une texture comptée, aucune absente", /1/.test(ligneTx) && !/aucune|introuvable/.test(ligneTx), ligneTx);
  await page.locator("[data-planche-scene-ligne='textures']").scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${OUT}/fab012-panneau.png` });
  const attente = page.waitForEvent("download");
  await page.locator("[data-planche-commande='telecharger-scene']").click();
  const chemin = `${OUT}/textures-presentation.glb`;
  await (await attente).saveAs(chemin);
  const glb = readFileSync(chemin);
  const json = JSON.parse(glb.toString("utf8", 20, 20 + glb.readUInt32LE(12)));
  const matiere = json.materials.find((m) => m.pbrMetallicRoughness.baseColorTexture);
  check(".glb téléchargé : la matière porte son image, les faces leurs coordonnées", json.images?.length === 1 && !!matiere && json.meshes.some((m) => m.primitives.some((p) => p.attributes.TEXCOORD_0 !== undefined)), JSON.stringify(json.images));
  /** Rouge et bleu du damier au centre du lecteur (l'éclairage les assombrit : on compare les composantes). */
  const damierDansLecteur = async (p) => {
    // Page entière : le lecteur remplace sa toile s'il passe à la version allégée.
    // Bande du milieu : au téléphone, l'arrivée recule pour montrer tout le dessin, qui n'occupe plus tout l'écran.
    const { width, height } = p.viewportSize();
    const png = await p.screenshot({ clip: { x: 0, y: height * 0.35, width, height: height * 0.3 } });
    return page.evaluate(async (b64) => {
      const img = new Image();
      img.src = `data:image/png;base64,${b64}`;
      await img.decode();
      const k = document.createElement("canvas");
      k.width = img.width;
      k.height = img.height;
      const g = k.getContext("2d");
      g.drawImage(img, 0, 0);
      const px = g.getImageData(0, 0, k.width, k.height).data;
      let r = 0, b = 0;
      for (let i = 0; i < px.length; i += 4) {
        if (px[i] > 1.6 * px[i + 2] && px[i] > 60) r++;
        // Bleu du damier, pas celui du ciel de jour, bien plus clair en vert.
        if (px[i + 2] > 1.6 * px[i] && px[i + 2] > 1.6 * px[i + 1] && px[i + 2] > 60) b++;
      }
      return { r: r / (px.length / 4), b: b / (px.length / 4) };
    }, png.toString("base64"));
  };
  const voit = (c) => c.r > 0.01 && c.b > 0.01;
  /** Le lecteur reste « pret » pendant qu'il remplace sa toile (passage à la version allégée) : on relit jusqu'à voir le damier. */
  const attendreDamier = async (p) => {
    const fin = Date.now() + 15000;
    let c = await damierDansLecteur(p);
    while (!voit(c) && Date.now() < fin) {
      await p.waitForTimeout(250);
      c = await damierDansLecteur(p);
    }
    return c;
  };
  await commande("u", "publier-presentation");
  const pub = page.locator("[data-planche-panneau='publication']");
  await pub.locator("[data-planche-publication='prete']").waitFor();
  await pub.locator("[data-planche-commande='envoyer-publication']").click();
  const item = pub.locator("[data-planche-publication-item][data-actif='oui']").first();
  await item.waitFor({ timeout: 120000 });
  const jeton = await item.getAttribute("data-planche-publication-item");
  const lien = await context.newPage();
  lien.on("pageerror", (e) => erreurs.push(e.message));
  for (const [nom, taille] of [["1280", { width: 1280, height: 800 }], ["390", { width: 390, height: 844 }]]) {
    await lien.setViewportSize(taille);
    await lien.goto(`${BASE}/presentation/${jeton}`);
    await lien.locator("[data-planche-lecteur='pret']").waitFor({ timeout: 120000 });
    const c = await attendreDamier(lien);
    check(`présentation publiée, ${nom} px : le damier se voit`, voit(c), JSON.stringify(c));
    await lien.screenshot({ path: `${OUT}/fab012-lien-${nom}.png` });
  }
  await lien.close();
  await pub.locator("[data-planche-publication-sortie='fichier']").click();
  const [html] = await Promise.all([page.waitForEvent("download", { timeout: 120000 }), pub.locator("[data-planche-commande='envoyer-publication']").click()]);
  await html.saveAs(`${OUT}/textures-hors-ligne.html`);
  const horsLigne = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: "fr-CH" });
  await horsLigne.setOffline(true);
  const ph = await horsLigne.newPage();
  ph.on("pageerror", (e) => erreurs.push(e.message));
  await ph.goto(pathToFileURL(resolve(`${OUT}/textures-hors-ligne.html`)).href);
  await ph.locator("[data-planche-lecteur='pret']").waitFor({ timeout: 120000 });
  const cHors = await attendreDamier(ph);
  check("fichier hors ligne : le damier se voit sans réseau", voit(cHors), JSON.stringify(cHors));
  await horsLigne.close();
  await page.bringToFront();

  // ——— 4. Modifier : section Texture ; Retirer la texture en un pas ; Annuler.
  await porte("m");
  await panneau.locator(`[data-planche-materiau-menu='${damierM.id}']`).click();
  await panneau.locator("[data-planche-materiau-action='modifier']").click();
  const sectionTx = panneau.locator(`[data-planche-texture='${damierM.id}']`);
  await sectionTx.waitFor();
  const st = ((await sectionTx.textContent()) ?? "").replace(/ /g, " ");
  check("Modifier : section Texture (vignette, taille réelle, pixels, licence, provenance, empreinte)", (await sectionTx.locator("[data-planche-texture-vignette]").count()) === 1 && /500 × 500 mm/.test(st) && /16 × 16 px/.test(st) && st.includes("Licence d'essai libre") && st.includes("recette-tx-damier") && st.includes(EMPREINTE.slice(0, 4)), st);
  check("liste : la pastille de la matière montre sa texture", (await panneau.locator(`[data-planche-materiau-texture='${EMPREINTE}']`).count()) === 1);
  await sectionTx.locator("[data-planche-texture-retirer]").scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${OUT}/f12-5a-modifier.png` });
  const p1 = await pas();
  await sectionTx.locator("[data-planche-texture-retirer]").click();
  await page.waitForTimeout(150);
  const sans = await modele();
  check("Retirer la texture : un pas, la matière reste avec sa couleur, l'image quitte la Planche", (await pas()) === p1 + 1 && !sans.annotations.materiaux[damierM.id].texture && sans.annotations.materiaux[damierM.id].couleur === "#7a5a8a" && !sans.annotations.textures);
  await fermerPanneau();
  check("vue : plus aucune face texturée", Object.keys((await P(() => window.fadiPlanche.facesTexturees())) ?? {}).length === 0);
  await vue.focus();
  await page.keyboard.press("Control+z");
  await page.waitForTimeout(300);
  check("Annuler rend la texture et son image", (await modele()).annotations.materiaux[damierM.id]?.texture?.empreinte === EMPREINTE && (await P(() => window.fadiPlanche.facesTexturees()))?.[EMPREINTE] === 1);

  // ——— 5. Sans texture : tout annulé, la vue rend les mêmes pixels qu'avant.
  while ((await pas()) > pas0) {
    await vue.focus();
    await page.keyboard.press("Control+z");
    await page.waitForTimeout(120);
  }
  await fermerPanneau();
  await page.waitForTimeout(400);
  const rendue = await capture();
  const ecart = await page.evaluate(
    async ({ a, b }) => {
      const lire = async (b64) => {
        const img = new Image();
        img.src = `data:image/png;base64,${b64}`;
        await img.decode();
        const k = document.createElement("canvas");
        k.width = img.width;
        k.height = img.height;
        const g = k.getContext("2d");
        g.drawImage(img, 0, 0);
        return g.getImageData(0, 0, k.width, k.height);
      };
      const x = await lire(a);
      const y = await lire(b);
      if (x.width !== y.width || x.height !== y.height) return { n: -1 };
      let n = 0;
      const boite = { x0: Infinity, y0: Infinity, x1: -1, y1: -1 };
      for (let i = 0; i < x.data.length; i += 4) {
        if (x.data[i] !== y.data[i] || x.data[i + 1] !== y.data[i + 1] || x.data[i + 2] !== y.data[i + 2]) {
          n++;
          const p = i / 4;
          const px = p % x.width, py = Math.floor(p / x.width);
          boite.x0 = Math.min(boite.x0, px);
          boite.y0 = Math.min(boite.y0, py);
          boite.x1 = Math.max(boite.x1, px);
          boite.y1 = Math.max(boite.y1, py);
        }
      }
      return { n, boite };
    },
    { a: reference.toString("base64"), b: rendue.toString("base64") },
  );
  check("une Planche sans texture rend les mêmes pixels qu'avant (capture comparée)", ecart.n === 0, JSON.stringify(ecart));
  if (ecart.n !== 0) {
    writeFileSync(`${OUT}/f12-5a-reference.png`, reference);
    writeFileSync(`${OUT}/f12-5a-rendue.png`, rendue);
  }
  while ((await pas()) < pas0 + 2) {
    await vue.focus();
    await page.keyboard.press("Control+y");
    await page.waitForTimeout(120);
  }
  check("Rétablir rend la face texturée", (await modele()).racine.faces[faceA.id]?.materiauRecto === damierM.id && (await P(() => window.fadiPlanche.facesTexturees()))?.[EMPREINTE] === 1);

  // ——— 6. Réouverture.
  await page.waitForTimeout(2500);
  await page.reload();
  await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
  await page.waitForFunction(() => !!window.fadiPlanche);
  await page.waitForTimeout(1200);
  const conflit = page.locator("[data-planche-serveur-conflit]");
  if (await conflit.count()) await page.getByText("Prendre celle du serveur").click();
  const rouvert = await modele();
  const mr = Object.values(rouvert.annotations?.materiaux ?? {}).find((m) => m.bibliotheque?.id === "recette-tx-damier");
  check("réouverture : la matière texturée et son image sont gardées, la face reste texturée", mr?.texture?.empreinte === EMPREINTE && !!rouvert.annotations.textures?.[`tx-${EMPREINTE}`]?.image && (await P(() => window.fadiPlanche.facesTexturees()))?.[EMPREINTE] === 1, JSON.stringify(mr?.texture));

  // ——— 7. Téléphone.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(300);
  await porte("Shift+M");
  await panneau.locator("[data-planche-matieres-bibliotheque='lu']").waitFor();
  await page.screenshot({ path: `${OUT}/f12-5e-telephone.png` });
  check("téléphone : l'onglet Bibliothèque montre la vignette texturée", (await panneau.locator(`[data-planche-matieres-vignette-texture='${EMPREINTE}']`).count()) === 1);
  await context.close();
} finally {
  check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
  await browser.close();
  await nettoyer();
  await sql.end();
}
console.log(echecs ? `${echecs} échec(s)` : "Recette matière texturée : tout est vert.");
process.exit(echecs ? 1 : 0);
