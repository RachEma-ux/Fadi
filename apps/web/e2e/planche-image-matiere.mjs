/**
 * Recette « Déposer son image pour une matière » de la Planche (famille F12, O71 ; maquette `f12-image-et-balises`, visa du
 * 25.12.2026). Aucune image réelle : un JPEG fabriqué, tourné (orientation 6), avec date, appareil et position inventés.
 * - Matière sans texture : choisir une image ou aller à la Bibliothèque ; rien n'est envoyé au choix ;
 * - largeur et licence vides, « Enregistrer » inactif ; hauteur déduite de l'image ;
 * - Enregistrer : nom, dépôt et texture en un pas ; l'image du serveur et celle de la Planche n'ont ni position, ni date,
 *   ni appareil, ni nom de fichier ; la photo est redressée ; la face montre ses deux couleurs à sa taille ;
 * - refus (côté, type, serveur) : l'ancienne texture et la saisie sont gardées ; Annuler pendant l'envoi n'écrit rien ;
 * - Annuler rend la matière d'avant ; téléphone sans débordement, boutons de 44 px ; anglais ; aucune erreur JavaScript.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-image-matiere node apps/web/e2e/planche-image-matiere.mjs
 */
import { randomBytes } from "node:crypto";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { sectionsOuvertes } from "./lib-sections.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-image-matiere";
mkdirSync(OUT, { recursive: true });
let echecs = 0;
const check = (nom, ok, detail = "") => {
  console.log(`${ok ? "✓" : "✗"} ${nom}${detail ? ` — ${detail}` : ""}`);
  if (!ok) echecs++;
};
const net = (s) => (s ?? "").replace(/[\u00a0\u202f]/g, " ");

const PHOTO = Buffer.from("/9j/4AAQSkZJRgABAQAAAQABAAD/4QDORXhpZgAATU0AKgAAAAgABAEPAAIAAAAOAAAAPgESAAMAAAABAAYAAAEyAAIAAAAUAAAATIglAAQAAAABAAAAYAAAAABBcHBhcmVpbEVzc2FpADIwMjA6MDE6MDIgMDM6MDQ6MDUAAAQAAQACAAAAAk4AAAAAAgAFAAAAAwAAAJYAAwACAAAAAkUAAAAABAAFAAAAAwAAAK4AAAAAAAAAAQAAAAEAAAACAAAAAQAAAAMAAAABAAAABAAAAAEAAAAFAAAAAQAAAAYAAAAB//4AE2NvbW1lbnRhaXJlLWVzc2Fp/9sAQwANCQoLCggNCwoLDg4NDxMgFRMSEhMnHB4XIC4pMTAuKS0sMzpKPjM2RjcsLUBXQUZMTlJTUjI+WmFaUGBKUVJP/9sAQwEODg4TERMmFRUmTzUtNU9PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09P/8IAEQgAEAAYAwEiAAIRAQMRAf/EABcAAQEBAQAAAAAAAAAAAAAAAAACAQX/xAAWAQEBAQAAAAAAAAAAAAAAAAAFAAT/2gAMAwEAAhADEAAAAefU1ttBS/8A/8QAFhABAQEAAAAAAAAAAAAAAAAAARAA/9oACAEBAAEFAsUn/8QAFxEAAwEAAAAAAAAAAAAAAAAAAQQQM//aAAgBAwEBPwFbUT//xAAXEQADAQAAAAAAAAAAAAAAAAABBBAz/9oACAECAQE/AWczP//EABQQAQAAAAAAAAAAAAAAAAAAACD/2gAIAQEABj8CX//EABQQAQAAAAAAAAAAAAAAAAAAACD/2gAIAQEAAT8hR//aAAwDAQACAAMAAAAQA+//xAAWEQEBAQAAAAAAAAAAAAAAAACxARD/2gAIAQMBAT8QaXP/xAAWEQEBAQAAAAAAAAAAAAAAAACxARD/2gAIAQIBAT8QEzP/xAAWEAEBAQAAAAAAAAAAAAAAAAAQQQD/2gAIAQEAAT8Q1tn/2XZpZGVvLWNhY2hlZS1lc3NhaQ==", "base64");
/** Côté annoncé hors bornes : la largeur de l'en-tête SOF devient 9 600 px. */
const GEANTE = (() => {
  const o = Buffer.from(PHOTO);
  const i = o.indexOf(Buffer.from([0xff, 0xc2]));
  o.writeUInt16BE(9600, i + 7);
  return o;
})();
const TRACES = ["Exif", "AppareilEssai", "2020:01:02", "commentaire-essai", "video-cachee-essai"];
const photo = (name, buffer = PHOTO) => ({ name, mimeType: "image/jpeg", buffer });

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
const erreurs = [];
try {
  const context = await sectionsOuvertes(browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, locale: "fr-CH" }));
  const page = await context.newPage();
  page.on("filechooser", () => {});
  page.setDefaultTimeout(30000);
  page.on("pageerror", (e) => erreurs.push(e.message));
  const envois = [];
  page.on("request", (r) => {
    if (r.method() === "POST" && new URL(r.url()).pathname === "/sandbox/textures") envois.push({ nom: r.headers()["x-fadi-nom"], octets: r.postDataBuffer() });
  });
  await inscrireDansLaPage(page, `image-matiere-${Date.now()}@example.com`, `r-${randomBytes(12).toString("hex")}`, BASE);
  await page.waitForURL(/\/(accueil|projets)$/);

  const ouvrirPlanche = async () => {
    await page.goto(`${BASE}/sandbox`);
    await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
    await page.waitForFunction(() => !!window.fadiPlanche);
    await page.waitForTimeout(800);
  };
  await ouvrirPlanche();
  const modele = () => page.evaluate(() => window.fadiPlanche.modele());
  const pas = () => page.evaluate(() => window.fadiPlanche.pas());
  const vue = page.locator("[data-planche-vue]");
  const canevas = page.locator("[data-planche-vue] canvas");
  const ecran = async (q) => { const b = await canevas.boundingBox(); const e = await page.evaluate((x) => window.fadiPlanche.versEcran(x), q); return { x: b.x + e.x, y: b.y + e.y }; };
  const cliquer = async (q) => { const e = await ecran(q); await page.mouse.move(e.x, e.y, { steps: 4 }); await page.mouse.click(e.x, e.y); await page.waitForTimeout(60); };
  const panneau = page.locator("[data-planche-panneau='materiaux']");
  const ouvrirPanneau = async () => {
    await vue.focus();
    await page.keyboard.press("Escape");
    await page.keyboard.press("Control+Shift+Space");
    await page.keyboard.press("Shift+M");
    await page.locator("[data-planche-deux-temps-commande='materiaux']").waitFor();
    await page.keyboard.press("m");
    await panneau.waitFor();
  };
  const fermer = async () => { await panneau.locator(".canevas-fermer").evaluate((b) => b.click()); await panneau.waitFor({ state: "detached" }); };

  // ——— 1. Une face, une matière créée et peinte.
  await vue.focus();
  await page.keyboard.press("r");
  await cliquer({ x: 0, y: 0, z: 0 });
  await page.keyboard.type("4;3");
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().racine.faces).length === 1);
  await ouvrirPanneau();
  await panneau.locator("[data-planche-materiau-nom]").fill("Mur photographié");
  await panneau.locator("[data-planche-materiau-creer]").click();
  await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations?.materiaux ?? {}).length === 1);
  const id = Object.keys((await modele()).annotations.materiaux)[0];
  const matiere = async () => (await modele()).annotations.materiaux[id];
  if ((await page.evaluate(() => window.fadiPlanche.outil())) !== "peinture") await panneau.locator(`[data-planche-materiau='${id}']`).click();
  await fermer(); // la face est derrière le panneau
  await cliquer({ x: 2, y: 1.5, z: 0 });
  const face = Object.keys((await modele()).racine.faces)[0];
  check("la face est peinte de la matière", (await modele()).racine.faces[face].materiauRecto === id);
  await ouvrirPanneau();
  const modifier = async () => {
    await panneau.locator(`[data-planche-materiau-menu='${id}']`).click();
    await panneau.locator("[data-planche-materiau-action='modifier']").click();
    await encart.waitFor();
  };
  const encart = panneau.locator(`[data-planche-matieres-modifier='${id}']`);
  const enregistrer = encart.locator("[data-planche-matieres-enregistrer]");
  const choisir = async (f) => { await encart.locator("[data-planche-texture-fichier]").setInputFiles(f); await encart.locator("[data-planche-texture-lecture]").waitFor({ state: "detached" }); };
  const remplir = async (champ, v) => encart.locator(`[data-planche-texture-champ-${champ}]`).fill(v);

  // ——— 2. Sans texture : deux chemins, aucun envoi au choix.
  await modifier();
  check("matière sans texture : « Choisir une image… », « Ouvrir la Bibliothèque », bornes dites", (await encart.locator("[data-planche-texture-aucune]").count()) === 1 && (await encart.locator("[data-planche-texture-bibliotheque]").count()) === 1 && net(await encart.textContent()).includes("PNG ou JPEG, 32 Mo et 8 192 px de côté au plus."));
  await encart.locator("[data-planche-texture-aucune]").scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${OUT}/1-sans-texture.png` });
  await choisir(photo("mur-geant.jpg", GEANTE));
  const refus = net(await encart.locator("[data-planche-texture-refus]").textContent());
  check("refus : trop grande, avec ses chiffres", refus === "« mur-geant.jpg » n'est pas déposée : 9 600 px de côté, 8 192 au plus.", refus);
  await choisir({ name: "notice.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4") });
  check("refus : autre fichier", net(await encart.locator("[data-planche-texture-refus]").textContent()).includes("PNG ou JPEG attendue"));
  await choisir(photo("IMG_20200102_030405.jpg"));
  await encart.locator("[data-planche-texture-choisie]").waitFor();
  check("image choisie : redressée (16 × 24 px), son nom à l'écran", net(await encart.locator("[data-planche-texture-image-choisie]").textContent()).startsWith("16 × 24 px") && net(await encart.textContent()).includes("IMG_20200102_030405.jpg"));
  check("rien n'est proposé : largeur et licence vides, hauteur non évaluée, « Enregistrer » inactif", (await encart.locator("[data-planche-texture-champ-largeur]").inputValue()) === "" && (await encart.locator("[data-planche-texture-champ-licence]").inputValue()) === "" && (await encart.locator("[data-planche-texture-hauteur]").textContent()) === "Non évaluée" && (await enregistrer.isDisabled()));
  await remplir("largeur", "500");
  check("la hauteur suit l'image", net(await encart.locator("[data-planche-texture-hauteur]").textContent()) === "750 mm, selon l'image");
  check("sans licence, toujours inactif", await enregistrer.isDisabled());
  await remplir("licence", "Photo personnelle");
  await remplir("source", "Chantier témoin");
  await encart.locator("[data-planche-matieres-modifier-nom]").fill("Mur de briques");
  await encart.locator("[data-planche-texture-choisie]").scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${OUT}/2-image-choisie.png` });
  check("rien n'est envoyé avant « Enregistrer »", envois.length === 0);

  // ——— 3. Enregistrer : un pas, sans trace de la photo.
  const p0 = await pas();
  await enregistrer.click();
  await encart.waitFor({ state: "detached" });
  const m1 = await matiere();
  const e1 = m1.texture?.empreinte;
  check("Enregistrer : nom, texture et source en un pas", (await pas()) === p0 + 1 && m1.nom === "Mur de briques" && m1.source === "Chantier témoin" && Math.abs(m1.texture.largeur - 0.5) < 1e-9 && Math.abs(m1.texture.hauteur - 0.75) < 1e-9 && m1.texture.licence === "Photo personnelle", JSON.stringify(m1));
  const image = (await modele()).annotations.textures[`tx-${e1}`].image;
  const copie = Buffer.from(image.slice(image.indexOf(",") + 1), "base64");
  const serveur = Buffer.from(await (await page.request.get(`${BASE}/sandbox/textures/${e1}/original`)).body());
  const trace = (o) => TRACES.filter((x) => o.includes(Buffer.from(x, "latin1")));
  check("la photo d'essai portait bien position, date et appareil", trace(PHOTO).length === TRACES.length);
  check("dépôt et copie : mêmes octets, ni position, ni date, ni appareil", serveur.equals(copie) && trace(copie).length === 0 && envois.length === 1 && trace(envois[0].octets ?? Buffer.alloc(0)).length === 0, trace(copie).join(", "));
  check("le nom du fichier, daté, ne part pas", envois[0].nom === "texture.jpg" && !JSON.stringify(await modele()).includes("IMG_2020"), envois[0].nom);
  const couleurs = await page.evaluate(async (src) => {
    const i = new Image();
    i.src = src;
    await i.decode();
    const c = document.createElement("canvas");
    c.width = i.width;
    c.height = i.height;
    const g = c.getContext("2d");
    g.drawImage(i, 0, 0);
    return { l: i.width, h: i.height, haut: [...g.getImageData(8, 4, 1, 1).data], bas: [...g.getImageData(8, 20, 1, 1).data] };
  }, image);
  check("les pixels sont ceux que l'on voyait : bleu en haut, rouge en bas", couleurs.l === 16 && couleurs.h === 24 && couleurs.haut[2] > couleurs.haut[0] && couleurs.bas[0] > couleurs.bas[2], JSON.stringify(couleurs));
  await fermer();
  await page.waitForFunction((e) => window.fadiPlanche.facesTexturees()?.[e] === 1, e1);
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${OUT}/3-face-texturee.png` });
  check("vue : la face porte la texture", true);

  // ——— 4. Une texture est là : un refus la garde et le dit.
  await ouvrirPanneau();
  await modifier();
  check("matière texturée : taille « saisie », jamais « lue dans le fichier »", /500 × 750 mm \(saisie/.test(net(await encart.locator("[data-planche-texture-taille]").textContent())));
  await choisir(photo("mur-geant.jpg", GEANTE));
  const garde = net(await encart.locator("[data-planche-texture-refus]").textContent());
  check("image refusée : l'ancienne texture reste et l'écran le dit", garde.endsWith("L'ancienne texture est gardée.") && (await encart.locator("[data-planche-texture-vignette]").count()) === 1 && (await matiere()).texture.empreinte === e1, garde);
  await encart.locator("[data-planche-texture-refus]").scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${OUT}/4-refus.png` });
  // Serveur injoignable : la saisie est gardée, rien ne change.
  await page.route("**/sandbox/textures", (r) => (r.request().method() === "POST" ? r.abort() : r.continue()));
  await choisir(photo("autre.jpg"));
  await remplir("largeur", "0,6 m");
  await remplir("licence", "Photo personnelle");
  const p1 = await pas();
  await enregistrer.click();
  await encart.locator("[data-planche-texture-refus]").waitFor();
  check("serveur injoignable : phrase, saisie gardée, texture d'avant, aucun pas", net(await encart.locator("[data-planche-texture-refus]").textContent()).includes("L'ancienne texture est gardée.") && (await encart.locator("[data-planche-texture-champ-largeur]").inputValue()) === "0,6 m" && (await matiere()).texture.largeur === m1.texture.largeur && (await pas()) === p1);
  // « Annuler » pendant l'envoi : rien n'est écrit quand la réponse arrive.
  await page.unroute("**/sandbox/textures");
  let laisser;
  const attente = new Promise((ok) => (laisser = ok));
  await page.route("**/sandbox/textures", async (r) => { await attente; await r.continue(); });
  const reponse = page.waitForResponse((r) => r.request().method() === "POST" && r.url().endsWith("/sandbox/textures"));
  await enregistrer.click();
  await encart.locator("[data-planche-texture-depot]").waitFor();
  await encart.getByRole("button", { name: "Annuler", exact: true }).click();
  laisser();
  await reponse;
  await page.waitForTimeout(400);
  check("Annuler pendant l'envoi : la matière ne change pas", (await pas()) === p1 && Math.abs((await matiere()).texture.largeur - 0.5) < 1e-9);
  await page.unroute("**/sandbox/textures");

  // ——— 5. Annuler rend la matière d'avant.
  await fermer();
  await vue.focus();
  await page.keyboard.press("Control+z");
  await page.waitForFunction((x) => !window.fadiPlanche.modele().annotations.materiaux[x].texture, id);
  check("Annuler : un seul pas rend le nom d'avant et retire l'image", (await matiere()).nom === "Mur photographié" && !(await modele()).annotations.textures);

  // ——— 6. Téléphone : pas de débordement, boutons de 44 px.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(300);
  await ouvrirPanneau();
  await modifier();
  await choisir(photo("mur.jpg"));
  await encart.locator("[data-planche-texture-choisie]").waitFor();
  const cadre = await encart.evaluate((e) => {
    const r = e.getBoundingClientRect();
    const dehors = [...e.querySelectorAll("*")].filter((x) => { const b = x.getBoundingClientRect(); return b.width > 0 && b.right > r.right + 1; }).map((x) => x.tagName + (x.className || ""));
    return { dehors, bas: [...e.querySelectorAll(".planche-matieres-valider button, .planche-textures-actions button")].map((b) => Math.round(b.getBoundingClientRect().height)) };
  });
  check("téléphone : rien ne dépasse de l'encart", cadre.dehors.length === 0, cadre.dehors.join(", "));
  check("téléphone : Enregistrer, Annuler et les boutons de l'image font 44 px", cadre.bas.length === 4 && cadre.bas.every((h) => h >= 44), cadre.bas.join(", "));
  await encart.locator("[data-planche-texture-choisie]").evaluate((e) => e.scrollIntoView({ block: "start" }));
  await page.screenshot({ path: `${OUT}/5-telephone.png` });
  await enregistrer.scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${OUT}/6-telephone-enregistrer.png` });

  // ——— 7. Anglais.
  await page.waitForTimeout(1500);
  await page.evaluate(() => localStorage.setItem("fadi.langue", "en"));
  await page.setViewportSize({ width: 1440, height: 900 });
  await ouvrirPlanche();
  await ouvrirPanneau();
  await modifier();
  const anglais = async () => net(await encart.innerText());
  check("anglais : matière sans texture", /None\. Upload an image/.test(await anglais()) && /8,192 px/.test(await anglais()), (await anglais()).slice(-400));
  await choisir(photo("mur-geant.jpg", GEANTE));
  check("anglais : refus", /was not uploaded: 9,600 px per side, 8,192 at most/.test(await anglais()));
  await choisir(photo("mur.jpg"));
  await remplir("largeur", "500");
  await page.waitForTimeout(200);
  check("anglais : image choisie", /Real width/.test(await anglais()) && /750 mm, from the image/.test(await anglais()) && !/Largeur|Hauteur|Licence \(|Saisissez/.test(await anglais()));
  await encart.locator("[data-planche-texture-choisie]").scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${OUT}/7-anglais.png` });
  await context.close();
} finally {
  check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
  await browser.close();
}
console.log(echecs ? `${echecs} échec(s)` : "Recette image d'une matière : tout est vert.");
process.exit(echecs ? 1 : 0);
