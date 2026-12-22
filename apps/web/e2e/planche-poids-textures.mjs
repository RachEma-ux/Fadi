/**
 * Recette « Poids des textures et textures manquantes » de la Planche (famille F12, lot 6, mission M7 ; maquettes
 * `analyses/familles/F12-Matieres/maquettes/f12-lot6a` à `6d`, validées par le coordinateur le 6.12.2026). Aucune écriture
 * en base hors du compte de la recette : les images d'essai (damiers) sont fabriquées ici et déposées par le compte sous
 * /sandbox/textures (lot 5c) ; la Planche arrive par un fichier natif .planche fabriqué ici. Aucune texture de Fadi.
 * - Info modèle, section Textures : une ligne par image, poids de la copie, faces, état (copie entière, servie par le
 *   serveur, manquante), jauge du budget ;
 * - Réduire une copie (niveaux des dérivés, poids calculé avant l'accord), un pas ; Annuler ; Revenir à l'original (relu
 *   sur le serveur, empreinte contrôlée), un pas ;
 * - Sélectionner les faces d'une texture manquante ;
 * - Relevé avant le lien de consultation (manquante) et avant l'export .planche (manquante, sans copie) : rien n'est bloqué ;
 * - téléphone ; aucune erreur JavaScript. Captures dans OUT.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-poids-textures node apps/web/e2e/planche-poids-textures.mjs
 */
import { createHash } from "node:crypto";
import { mkdirSync } from "node:fs";
import { deflateSync } from "node:zlib";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { sectionsOuvertes } from "./lib-sections.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-poids-textures";
mkdirSync(OUT, { recursive: true });
let echecs = 0;
const check = (nom, ok, detail = "") => {
  console.log(`${ok ? "✓" : "✗"} ${nom}${detail ? ` — ${detail}` : ""}`);
  if (!ok) echecs++;
};

// --- Images d'essai fabriquées ici (aucune texture réelle) -----------------------------------------------------------------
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
// Copie entière dans la Planche (2 048 px) ; servie par le serveur seulement (4 200 px, trop grande pour voyager) ;
// manquante (empreinte d'essai qu'aucun serveur ne connaît).
// La section tient dans son panneau : rien ne dépasse le bord droit visible du panneau (ni tableau, ni bouton).
const debordeDuPanneau = (n) => {
  const panneau = n.closest(".planche-panneau") ?? n.parentElement;
  const bord = Math.min(panneau.getBoundingClientRect().right, window.innerWidth);
  return n.scrollWidth > n.clientWidth + 1 || [...n.querySelectorAll("table, button, p")].some((e) => e.getBoundingClientRect().right > bord + 1);
};
// Bloc de texte propre à chaque passage : l'empreinte du parquet est nouvelle, aucun serveur ne la connaît avant qu'il soit
// rangé (les pixels ne changent pas).
const marquer = (png, texte) => Buffer.concat([png.subarray(0, png.length - 12), bloc("tEXt", Buffer.from(`Comment\0${texte}`, "latin1")), png.subarray(png.length - 12)]);
const PARQUET = marquer(damier(2048, [200, 150, 90], [150, 100, 60]), `recette-poids-textures-${Date.now()}-${Math.random()}`);
const BRIQUE = damier(4200, [170, 70, 40], [220, 210, 190]);
const E_PARQUET = createHash("sha256").update(PARQUET).digest("hex");
const E_BRIQUE = createHash("sha256").update(BRIQUE).digest("hex");
const E_BETON = createHash("sha256").update(`recette-poids-textures-${Date.now()}`).digest("hex");

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
const context = await sectionsOuvertes(browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, locale: "fr-CH", acceptDownloads: true }));
const page = await context.newPage();
page.on("filechooser", () => {}); // règle 11 c : aucun sélecteur natif ne reste ouvert (import du fichier natif)
page.setDefaultTimeout(30000);
const erreurs = [];
page.on("pageerror", (e) => erreurs.push(e.message));
try {
  await inscrireDansLaPage(page, `poids-textures-${Date.now()}@example.com`, "planche-poids-textures-ci-123", BASE);
  await page.waitForURL(/\/(accueil|projets)$/);
  // Images d'essai rangées par le compte de la recette (lot 5c) : originaux relus pour « Revenir à l'original ».
  // Le parquet n'est rangé qu'après les contrôles de la vue : d'ici là, seule sa copie dans la Planche le dessine.
  const ranger = async (nom, octets) => {
    const r = await page.request.post(`${BASE}/sandbox/textures`, { headers: { "Content-Type": "application/octet-stream", "X-Fadi-Nom": nom }, data: octets });
    check(`image d'essai rangée sous /sandbox/textures (${nom})`, r.status() === 201 || r.status() === 200, String(r.status()));
  };
  await ranger("brique-essai.png", BRIQUE);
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
  const cliquer = async (q) => { const e = await ecran(q); await page.mouse.move(e.x, e.y, { steps: 4 }); await page.mouse.click(e.x, e.y); await page.waitForTimeout(100); };
  const saisir = async (t) => { await page.keyboard.type(t); await page.keyboard.press("Enter"); await page.waitForTimeout(150); };
  const rect = async (coin, dims) => { await vue.focus(); await page.keyboard.press("r"); await cliquer(coin); await saisir(dims); };

  // --- Dessin d'essai : quatre rectangles, quatre matières (deux emploient l'image du béton) ----------------------------
  await rect({ x: 0, y: 0, z: 0 }, "2;1");
  await rect({ x: 3, y: 0, z: 0 }, "2;1");
  await rect({ x: 6, y: 0, z: 0 }, "2;1");
  await rect({ x: 3, y: 3, z: 0 }, "2;1");
  await vue.focus();
  await page.keyboard.press("Escape");
  await page.keyboard.press("Control+Shift+Space");
  await page.keyboard.press("Shift+M");
  await page.locator("[data-planche-deux-temps-commande='materiaux']").waitFor();
  await page.keyboard.press("m");
  const panneauMat = page.locator("[data-planche-panneau='materiaux']");
  await panneauMat.waitFor();
  for (const nom of ["Parquet d'essai", "Brique d'essai", "Béton d'essai", "Béton bis"]) {
    await panneauMat.locator("[data-planche-materiau-nom]").fill(nom);
    await panneauMat.locator("[data-planche-materiau-creer]").click();
    await page.waitForTimeout(100);
  }
  await panneauMat.locator(".canevas-fermer").evaluate((b) => b.click());
  const m0 = await modele();
  const ids = Object.fromEntries(Object.values(m0.annotations.materiaux).map((x) => [x.nom, x.id]));
  const faces0 = Object.values(m0.racine.faces).sort((a, b) => a.id.localeCompare(b.id, "fr", { numeric: true }));
  check("dessin d'essai : quatre faces, quatre matières", faces0.length === 4 && Object.keys(ids).length === 4);
  const fichier = (() => {
    const m = structuredClone(m0);
    const tex = (empreinte, px) => ({ empreinte, largeur: 0.5, hauteur: 0.5, licence: "Licence d'essai libre", auteur: "Auteur de recette", largeurPx: px, hauteurPx: px, type: "image/png" });
    m.annotations.materiaux[ids["Parquet d'essai"]].texture = tex(E_PARQUET, 2048);
    m.annotations.materiaux[ids["Brique d'essai"]].texture = tex(E_BRIQUE, 4200);
    m.annotations.materiaux[ids["Béton d'essai"]].texture = tex(E_BETON, 1024);
    m.annotations.materiaux[ids["Béton bis"]].texture = tex(E_BETON, 1024);
    m.annotations.textures = { [`tx-${E_PARQUET}`]: { id: `tx-${E_PARQUET}`, empreinte: E_PARQUET, image: `data:image/png;base64,${PARQUET.toString("base64")}` } };
    // Rectangles en (0, 0), (3, 0), (6, 0) et (3, 3). « Béton d'essai » peint celui en (6, 0), « Béton bis » celui en (3, 3).
    const xDe = (f) => Math.min(...f.exterieur.map((s) => m.racine.sommets[s].position.x));
    const yDe = (f) => Math.min(...f.exterieur.map((s) => m.racine.sommets[s].position.y));
    for (const f of Object.values(m.racine.faces)) f.materiauRecto = ids[yDe(f) > 2 ? "Béton bis" : xDe(f) < 1 ? "Parquet d'essai" : xDe(f) < 4 ? "Brique d'essai" : "Béton d'essai"];
    const texteModele = JSON.stringify({ format: "sandbox-planche-brouillon/1", enregistreA: new Date().toISOString(), modele: m });
    return JSON.stringify({ format: "fadi-planche/1", nom: "Poids des textures (recette)", exporteLe: new Date().toISOString(), empreinte: createHash("sha256").update(texteModele, "utf8").digest("hex"), modele: texteModele });
  })();
  await vue.focus();
  await page.keyboard.press("Alt+F1");
  await page.locator("[data-planche-natif-importer]").waitFor();
  const [choix] = await Promise.all([page.waitForEvent("filechooser"), page.locator("[data-planche-natif-importer]").click()]);
  await choix.setFiles({ name: "poids-textures-recette.planche", mimeType: "application/json", buffer: Buffer.from(fichier, "utf8") });
  await page.waitForFunction(() => document.querySelector("[data-planche-natif-reimport]")?.getAttribute("data-planche-natif-reimport") === "conforme", null, { timeout: 15000 });
  await page.waitForTimeout(800);
  await page.locator("[data-planche-panneau='natif-image'] .canevas-fermer").first().evaluate((b) => b.click()).catch(() => {});
  await page.waitForTimeout(300);
  const m1 = await modele();
  check("fichier natif d'essai ouvert : quatre matières texturées, une seule copie", Object.values(m1.annotations.materiaux).filter((x) => x.texture).length === 4 && Object.keys(m1.annotations.textures ?? {}).length === 1);

  // --- 1. Info modèle, section Textures --------------------------------------------------------------------------------
  await page.locator("[data-planche-panneau-icone='info-modele']").click();
  const im = page.locator("[data-planche-panneau='info-modele']");
  const section = im.locator("[data-planche-info-textures]");
  await section.waitFor();
  const ligne = (e) => section.locator(`[data-planche-texture-ligne='${e}']`);
  await page.waitForFunction((e) => ["servie"].includes(document.querySelector(`[data-planche-texture-ligne='${e}']`)?.getAttribute("data-planche-texture-etat") ?? ""), E_BRIQUE, { timeout: 30000 });
  await page.waitForFunction((e) => document.querySelector(`[data-planche-texture-ligne='${e}']`)?.getAttribute("data-planche-texture-etat") === "manquante", E_BETON, { timeout: 30000 });
  const etats = async () => Object.fromEntries(await Promise.all([E_PARQUET, E_BRIQUE, E_BETON].map(async (e) => [e, await ligne(e).getAttribute("data-planche-texture-etat")])));
  const e1 = await etats();
  check(
    "section Textures : trois lignes (une image, une ligne : deux matières pour le béton) ; copie entière, servie par le serveur, manquante",
    (await section.locator("[data-planche-texture-ligne]").count()) === 3 && e1[E_PARQUET] === "entiere" && e1[E_BRIQUE] === "servie" && e1[E_BETON] === "manquante",
    JSON.stringify(Object.values(e1)),
  );
  const copie = Number(await ligne(E_PARQUET).locator("[data-planche-texture-copie]").getAttribute("data-planche-texture-copie"));
  check("poids de la copie : les octets de l'image gardée", copie === PARQUET.length, `${copie} / ${PARQUET.length}`);
  const jauge0 = Number(await section.locator("[data-planche-textures-jauge]").getAttribute("data-planche-textures-jauge"));
  check("jauge du budget des images de la Planche", jauge0 > 0, String(jauge0));
  await section.scrollIntoViewIfNeeded();
  check("grand écran : la section et ses boutons tiennent dans le panneau Info modèle", !(await section.evaluate(debordeDuPanneau)));
  await im.screenshot({ path: `${OUT}/f12-6a-info-modele-textures.png` });

  // --- 2. Réduire, Annuler, Revenir à l'original -----------------------------------------------------------------------
  // Tant que le parquet n'est pas sur le serveur, la vue le dessine depuis la copie de la Planche, et la suit.
  const vueParquet = (px) => page.waitForFunction(({ e, px }) => window.fadiPlanche.sourcesTextures()?.[e] === "planche" && window.fadiPlanche.largeursTextures()?.[e] === px, { e: E_PARQUET, px }, { timeout: 15000 }).then(() => true, () => false);
  check("vue : le parquet dessiné depuis sa copie entière (2 048 px)", await vueParquet(2048));
  await ligne(E_PARQUET).locator("[data-planche-texture-reduire]").click();
  const dlg = section.locator("[data-planche-textures-reduire]");
  await dlg.waitFor();
  const niveaux = await dlg.locator("[data-planche-textures-niveau]").evaluateAll((l) => l.map((b) => b.getAttribute("data-planche-textures-niveau")));
  check("niveaux proposés : ceux des dérivés, plus petits que la copie (1K, vignette)", JSON.stringify(niveaux) === JSON.stringify(["1k", "vignette"]), JSON.stringify(niveaux));
  await page.waitForFunction(() => !document.querySelector("[data-planche-textures-reduire-ok]")?.hasAttribute("disabled"), null, { timeout: 30000 });
  const texteNiveau = (await dlg.locator("[data-planche-textures-niveau='1k']").textContent()) ?? "";
  check("poids de la réduction calculé avant l'accord", /1\s?024 px · ≈ \d/.test(texteNiveau), texteNiveau);
  await dlg.screenshot({ path: `${OUT}/f12-6b-reduire.png` });
  const p0 = await pas();
  await dlg.locator("[data-planche-textures-reduire-ok]").click();
  await page.waitForFunction((e) => !!window.fadiPlanche.modele().annotations?.textures?.[`tx-${e}`]?.reduction, E_PARQUET);
  const m2 = await modele();
  const reduite = m2.annotations.textures[`tx-${E_PARQUET}`];
  check(
    "Réduire : la copie passe à 1 024 px sous la même empreinte, en un pas",
    reduite.reduction?.largeurPx === 1024 && reduite.reduction?.hauteurPx === 1024 && reduite.image !== `data:image/png;base64,${PARQUET.toString("base64")}` && (await pas()) === p0 + 1,
    `${JSON.stringify(reduite.reduction)} pas ${p0} → ${await pas()}`,
  );
  check("ligne : « réduite à 1024 px »", (await ligne(E_PARQUET).getAttribute("data-planche-texture-etat")) === "reduite");
  check("vue : la copie réduite est dessinée (1 024 px), sans recharger la page", await vueParquet(1024), JSON.stringify(await P((e) => [window.fadiPlanche.sourcesTextures()?.[e], window.fadiPlanche.largeursTextures()?.[e]], E_PARQUET)));
  await vue.focus();
  await page.keyboard.press("Control+z");
  await page.waitForTimeout(300);
  check("Annuler : copie entière rétablie", !(await modele()).annotations.textures[`tx-${E_PARQUET}`].reduction && (await ligne(E_PARQUET).getAttribute("data-planche-texture-etat")) === "entiere");
  check("vue : Annuler redessine la copie entière (2 048 px)", await vueParquet(2048));
  // L'original du parquet est rangé maintenant : « Revenir à l'original » le relit sur le serveur.
  await ranger("parquet-essai.png", PARQUET);
  await ligne(E_PARQUET).locator("[data-planche-texture-reduire]").click();
  await page.waitForFunction(() => !document.querySelector("[data-planche-textures-reduire-ok]")?.hasAttribute("disabled"), null, { timeout: 30000 });
  await dlg.locator("[data-planche-textures-niveau='vignette']").click();
  await dlg.locator("[data-planche-textures-reduire-ok]").click();
  await page.waitForFunction((e) => window.fadiPlanche.modele().annotations?.textures?.[`tx-${e}`]?.reduction?.largeurPx === 256, E_PARQUET);
  const p1 = await pas();
  await ligne(E_PARQUET).locator("[data-planche-texture-original]").click();
  await page.waitForFunction((e) => { const x = window.fadiPlanche.modele().annotations?.textures?.[`tx-${e}`]; return !!x && !x.reduction; }, E_PARQUET, { timeout: 30000 });
  const m3 = await modele();
  check(
    "Revenir à l'original : l'image d'origine (relue sur le serveur, empreinte contrôlée) en un pas",
    m3.annotations.textures[`tx-${E_PARQUET}`].image === `data:image/png;base64,${PARQUET.toString("base64")}` && (await pas()) === p1 + 1,
  );

  // --- 3. Sélectionner les faces d'une texture manquante ---------------------------------------------------------------
  await ligne(E_BETON).locator("[data-planche-texture-selectionner]").click();
  await page.waitForTimeout(200);
  const sel = await P(() => window.fadiPlanche.selection?.() ?? null);
  const betons = Object.values(m3.racine.faces).filter((f) => f.materiauRecto === ids["Béton d'essai"] || f.materiauRecto === ids["Béton bis"]).map((f) => f.id).sort();
  check(
    "Sélectionner ses faces : les faces de toutes les matières qui emploient l'image manquante (2)",
    Array.isArray(sel) && betons.length === 2 && JSON.stringify([...sel].sort()) === JSON.stringify(betons),
    JSON.stringify(sel),
  );
  await page.locator("[data-planche-panneau='info-modele'] .canevas-fermer").evaluate((b) => b.click());

  // --- 4. Relevé avant le lien de consultation et avant l'export ---------------------------------------------------------
  await vue.focus();
  await page.keyboard.press("Escape");
  await page.keyboard.press("Control+Alt+7");
  const consult = page.locator("[data-planche-consultations]");
  await consult.waitFor();
  await page.waitForSelector("[data-planche-textures-avis='partage'] [data-planche-textures-manquantes]", { timeout: 30000 });
  const avisPartage = (await consult.locator("[data-planche-textures-avis='partage']").textContent()) ?? "";
  check(
    "lien de consultation : 1 texture manquante relevée, création du lien toujours possible",
    /1 texture\(s\) manquante\(s\)/.test(avisPartage) && /Béton d'essai/.test(avisPartage) && !(await consult.locator("[data-planche-commande='creer-lien']").isDisabled()),
    avisPartage,
  );
  await consult.screenshot({ path: `${OUT}/f12-6c-partage.png` });
  await page.locator("[data-planche-panneau='consultations'] .canevas-fermer").evaluate((b) => b.click());
  await vue.focus();
  await page.keyboard.press("Alt+F1");
  const natif = page.locator("[data-planche-natif-image]");
  await natif.waitFor();
  await page.waitForSelector("[data-planche-textures-avis='export'] [data-planche-textures-manquantes]", { timeout: 30000 });
  const avisExport = (await natif.locator("[data-planche-textures-avis='export']").textContent()) ?? "";
  check(
    "export .planche : 1 texture sans copie (servie) et 1 manquante relevées, l'export reste possible",
    /1 texture\(s\) sans copie/.test(avisExport) && /Brique d'essai/.test(avisExport) && /Béton d'essai/.test(avisExport) && !(await natif.locator("[data-planche-natif-exporter]").isDisabled()),
    avisExport,
  );
  await natif.screenshot({ path: `${OUT}/f12-6c-export.png` });
  await page.locator("[data-planche-panneau='natif-image'] .canevas-fermer").first().evaluate((b) => b.click()).catch(() => {});

  // --- 5. Téléphone ----------------------------------------------------------------------------------------------------
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(500);
  await page.locator("[data-planche-panneau-icone='info-modele']").click().catch(() => {});
  const sectionTel = page.locator("[data-planche-info-textures]");
  if (await sectionTel.count()) {
    await sectionTel.scrollIntoViewIfNeeded();
    const deborde = await sectionTel.evaluate(debordeDuPanneau);
    check("téléphone : la section tient dans la largeur", !deborde);
    await page.screenshot({ path: `${OUT}/f12-6d-telephone.png` });
  } else check("téléphone : Info modèle ouvert", false);

  check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
} finally {
  await browser.close();
}
if (echecs) {
  console.error(`${echecs} contrôle(s) en échec.`);
  process.exit(1);
}
console.log("Recette poids des textures : tout est vert.");
