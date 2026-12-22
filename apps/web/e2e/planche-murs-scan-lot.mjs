/**
 * F07.R-b : recette volontairement distincte du parcours historique (planche-murs-scan.mjs).
 * Vrai PNG calé, vrai import DXF millimétrique par l'extension du dépôt, Worker natif, aperçu,
 * dédoublonnage, rapport, niveau et un seul pas d'historique. Base PostgreSQL de recette locale.
 */
import { mkdirSync, readFileSync } from "node:fs";
import { deflateSync } from "node:zlib";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-murs-scan-lot";
const db = process.env.DATABASE_URL;
if (process.env.FADI_RECETTE_DB_JETABLE !== "1" || !db || ![db, BASE].every((u) => ["localhost", "127.0.0.1"].includes(new URL(u).hostname))) {
  throw new Error("La recette exige l’accord FADI_RECETTE_DB_JETABLE=1 et une application/base locales : insertion du paquet DXF si absent.");
}
mkdirSync(OUT, { recursive: true });
const pg = (await import("pg")).default;
const sql = new pg.Client({ connectionString: db });
await sql.connect();
try {
  const paquet = JSON.parse(readFileSync(new URL("../extensions/echanges-dxf/echanges-dxf.fadi-addon.json", import.meta.url), "utf8"));
  await sql.query("INSERT INTO addon_packages (addon_id, version, package, state, default_active) VALUES ($1, $2, $3::jsonb, 'disponible', false) ON CONFLICT (addon_id) DO NOTHING",
    [paquet.fiche.id, paquet.fiche.version, JSON.stringify(paquet)]);
} finally {
  await sql.end();
}

let echecs = 0;
function check(nom, ok, detail = "") {
  console.log(`${ok ? "✓" : "✗"} ${nom}${detail ? ` — ${detail}` : ""}`);
  if (!ok) echecs++;
}

function releve() {
  const L = 540, H = 440;
  const g = new Uint8Array(L * H).fill(245);
  const bande = (x0, x1, y0, y1, gris = 30) => {
    for (let y = y0; y < y1; y++) g.fill(gris, y * L + x0, y * L + x1);
  };
  for (const y of [35, 100, 196]) bande(21, 430, y, y + 12);
  bande(150, 190, 35, 47, 245); // porte de 0,80 m reconnue également par le raster
  bande(30, 140, 276, 277); // trait fin mesurable, non repris
  return { L, H, g };
}
function png({ L, H, g }) {
  const crc = (b) => {
    let c = ~0;
    for (const x of b) {
      c ^= x;
      for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
    return ~c >>> 0;
  };
  const bloc = (type, data) => {
    const t = Buffer.from(type);
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const c = Buffer.alloc(4);
    c.writeUInt32BE(crc(Buffer.concat([t, data])));
    return Buffer.concat([len, t, data, c]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(L, 0);
  ihdr.writeUInt32BE(H, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const lignes = Buffer.alloc((L * 3 + 1) * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < L; x++) lignes.set([g[y * L + x], g[y * L + x], g[y * L + x]], y * (L * 3 + 1) + 1 + x * 3);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), bloc("IHDR", ihdr), bloc("IDAT", deflateSync(lignes)), bloc("IEND", Buffer.alloc(0))]);
}


function dxf(fond) {
  const { pose } = fond;
  const c = Math.cos(pose.rotation), s = Math.sin(pose.rotation);
  const point = (u, v) => [(pose.x + pose.echelle * (c * u + s * v)) * 1000, (pose.y + pose.echelle * (s * u - c * v)) * 1000];
  const ligne = (calque, u, v, U, V) => {
    const [ax, ay] = point(u, v), [bx, by] = point(U, V);
    return [0, "LINE", 8, calque, 10, ax.toFixed(5), 20, ay.toFixed(5), 11, bx.toFixed(5), 21, by.toFixed(5)];
  };
  return Buffer.from([
    0, "SECTION", 2, "HEADER", 9, "$INSUNITS", 70, 4, 0, "ENDSEC",
    0, "SECTION", 2, "ENTITIES",
    ...ligne("A-PORTES-ID", 78, 41, 133, 41),
    ...ligne("A-PORTES-ID", 150, 41, 190, 41),
    ...ligne("A-PORTES-ID", 75, 253, 120, 253),
    ...ligne("A-FENETRES-ID", 261, 106, 332, 106),
    0, "ENDSEC", 0, "EOF", "",
  ].join("\n"));
}

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, locale: "fr-CH" });
  const page = await context.newPage();
  page.setDefaultTimeout(30000);
  page.on("filechooser", () => {});
  const erreurs = [];
  page.on("pageerror", (e) => erreurs.push(e.message));
  await inscrireDansLaPage(page, `scan-lot-${Date.now()}@example.com`, "planche-scan-etage-ci-123", BASE);
  await page.waitForURL(/\/(accueil|projets)$/);
  await page.goto(`${BASE}/extensions`, { waitUntil: "domcontentloaded" });
  const disponibles = page.locator('[data-extensions-option="disponibles"]');
  await disponibles.waitFor();
  await disponibles.click();
  const activer = page.locator('[data-extension="echanges-dxf"] [data-extension-installer]');
  await activer.waitFor();
  await activer.click();
  await activer.waitFor({ state: "detached" });
  await page.goto(`${BASE}/sandbox`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector("[data-planche-vue] canvas", { timeout: 60000 });
  await page.waitForFunction(() => !!window.fadiPlanche);
  await page.locator('[data-planche-brouillon][data-sauvegarde="enregistre"]').waitFor({ state: "attached", timeout: 60000 });

  const modele = () => page.evaluate(() => window.fadiPlanche.modele());
  const pas = () => page.evaluate(() => window.fadiPlanche.pas());
  const fonds = async () => Object.values((await modele()).annotations?.fonds ?? {});
  const murs = async () => Object.values((await modele()).annotations?.murs ?? {});
  const vue = page.locator("[data-planche-vue]");
  const cliquerFond = async (position) => {
    const fermer = page.locator("[data-planche-panneau='fonds'] .canevas-fermer");
    if (await fermer.count()) await fermer.evaluate((b) => b.click());
    await vue.focus();
    const b = await vue.locator("canvas").first().boundingBox();
    const e = await page.evaluate((p) => window.fadiPlanche.versEcran(p), position);
    await page.mouse.move(b.x + e.x, b.y + e.y, { steps: 4 });
    await page.mouse.click(b.x + e.x, b.y + e.y);
  };

  const niv = page.locator("[data-planche-niveaux]");
  await page.locator("[data-planche-panneau-icone='niveaux']").click();
  await niv.waitFor();
  await niv.locator("[data-planche-niveau-champ='nom']").fill("RDC");
  await niv.locator("[data-planche-niveau-champ='altitude']").fill("0");
  await niv.locator("[data-planche-niveau-champ='hauteur']").fill("4,20");
  await niv.locator("[data-planche-commande='ajouter-niveau']").click();
  await niv.locator("[data-planche-niveau]").first().waitFor();
  await niv.locator("[data-planche-commande='ajouter-niveau']").click();
  await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.niveaux ?? {}).length === 2);
  const niveaux = Object.values((await modele()).annotations.niveaux);
  const rdc = niveaux.find((n) => n.nom === "RDC");
  const autre = niveaux.find((n) => n.nom !== "RDC");
  if (!rdc || !autre) throw new Error("Les deux niveaux doivent exister avant l’import du scan.");
  const ligneRdc = niv.locator(`[data-planche-niveau="${rdc.id}"]`);
  await ligneRdc.click();
  await ligneRdc.elementHandle().then(async (e) => { if (!e || await e.getAttribute("aria-selected") !== "true") throw new Error("RDC non sélectionné."); });

  await page.locator("[data-planche-panneau='niveaux'] .canevas-fermer").click();

  await vue.focus();
  const choix = page.waitForEvent("filechooser");
  await page.keyboard.press("Control+Alt+Shift+F3");
  await (await choix).setFiles({ name: "releve-etage.png", mimeType: "image/png", buffer: png(releve()) });
  await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.fonds ?? {}).length === 1);
  check("le scan importé appartient à l’altitude choisie du RDC", (await fonds())[0].altitude === rdc.altitude);
  // --- Calage par longueur : 2 cm le pixel ---------------------------------------------------------------------------------
  await vue.focus();
  await page.keyboard.press("Control+Alt+Shift+F2");
  await cliquerFond({ x: 0.5, y: 0.5, z: 0 });
  await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations?.fonds ?? {})[0]?.points.length === 1);
  await cliquerFond({ x: 4.5, y: 0.5, z: 0 });
  await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations?.fonds ?? {})[0]?.points.length === 2);
  let [f] = await fonds();
  const [A, B] = f.points;
  const longueur = (Math.hypot(B.pixel.u - A.pixel.u, B.pixel.v - A.pixel.v) * 0.02).toFixed(6);
  await page.locator("[data-planche-fonds-longueur]").fill(longueur);
  await page.locator("[data-planche-fonds-longueur]").press("Enter");
  await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations.fonds)[0].longueur !== null);
  await vue.focus();
  await page.keyboard.press("Control+Alt+Shift+F4");
  await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations.fonds)[0].cale);
  [f] = await fonds();
  check("fond calé à 2 cm le pixel", Math.abs(f.pose.echelle - 0.02) < 1e-6, String(f.pose.echelle));
  await page.keyboard.press("Escape");
  await page.keyboard.press(" ");

  // Vraie commande DXF depuis le menu avec un fichier de deux calques. Aucun objet injecté dans la Planche.
  await page.locator("[data-planche-menu-ouvrir]").click();
  await page.locator('[data-planche-menu-item="importer"]').click();
  await page.locator('[data-planche-importer="dxf-importer"]').click();
  const fichier = page.locator('[data-planche-fichier-extension="ouvrir"]');
  await fichier.waitFor();
  await fichier.locator("[data-planche-fichier-champ]").setInputFiles({ name: "ouvertures-etage.dxf", mimeType: "application/dxf", buffer: dxf(f) });
  const dialogue = page.locator("[data-planche-saisie-extension]");
  await dialogue.waitFor();
  check("DXF lu en millimètres par l’extension existante", await dialogue.locator('[data-saisie-champ="unite"]').inputValue() === "4");
  await dialogue.locator("[data-planche-saisie-valider]").click();
  await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().definitions).filter((d) => ["A-PORTES-ID", "A-FENETRES-ID"].includes(d.nom)).length === 2);

  await vue.focus();
  await page.keyboard.press("Control+Shift+Space");
  await page.keyboard.press("Shift+B");
  await page.locator("[data-planche-deux-temps-commande='murs-scan']").waitFor();
  await page.keyboard.press("q");
  const panneau = page.locator("[data-planche-murs-scan]");
  await page.waitForFunction(() => document.querySelectorAll("[data-planche-murs-scan-ligne]").length === 3);
  const lot = panneau.locator("[data-planche-murs-scan-lot]");
  const champ = (c) => lot.locator(`[data-planche-murs-scan-lot-champ="${c}"]`);
  const appliquer = lot.locator("[data-planche-murs-scan-lot-appliquer]");
  const rapport = lot.locator("[data-planche-murs-scan-lot-rapport]");
  const avant = await modele(), pasAvant = await pas();
  const groupe = (nom) => Object.values(avant.racine.occurrences).find((o) => avant.definitions[o.definition]?.nom === nom);
  const porte = groupe("A-PORTES-ID"), fenetre = groupe("A-FENETRES-ID");
  check("deux groupes natifs distincts, nom de calque conservé", !!porte && !!fenetre && porte.id !== fenetre.id && !!porte.balise && !!fenetre.balise);
  await lot.locator("[data-planche-murs-scan-lot-actif]").check();
  const niveauxLot = lot.locator("[data-planche-murs-scan-lot-niveau]");
  // Une géométrie source d’un étage n’est pas réattribuable à un autre niveau par défaut.
  await niveauxLot.selectOption(autre.id);
  await champ("hauteurMur").fill("3,20");
  await rapport.locator('[data-planche-murs-scan-lot-motif="niveau"]').waitFor({ state: "attached" });
  check("autre niveau : refus annoncé, aucune pose", await appliquer.isDisabled() && (await murs()).length === 0);
  await niveauxLot.selectOption(rdc.id);
  await champ("porte").selectOption(porte.id);
  await champ("fenetre").selectOption(fenetre.id);
  await champ("hauteurPorte").fill("2,14");
  await champ("hauteurFenetre").fill("1,70");
  await champ("allege").fill("0,80");
  await rapport.locator("summary").click();
  // Le scan ne connaît aucune hauteur : le champ est vide, et une hauteur qui contredit le DXF se dit et bloque la pose.
  check("la barre Baie ne fournit aucune hauteur au scan", await champ("hauteurPorteScan").inputValue() === "");
  await champ("hauteurPorteScan").fill("2,30");
  const contradiction = rapport.locator('[data-planche-murs-scan-lot-motif="cotes-contradictoires"]');
  await contradiction.waitFor({ state: "attached" });
  check("contradiction DXF 2,14 m et scan 2,30 m dite, sans rien poser", /DXF hauteur 2,14 m.*Scan hauteur 2,30 m/.test(await contradiction.innerText()) &&
    await lot.locator('[data-planche-murs-scan-lot-avis="cotes-contradictoires"]').isVisible() && await appliquer.isDisabled() && (await pas()) === pasAvant);
  check("le nombre de contradictions est au singulier", /se contredisent à 1 endroit\./.test(await lot.locator('[data-planche-murs-scan-lot-avis="cotes-contradictoires"]').innerText()));
  await lot.locator('[data-planche-murs-scan-lot-avis="cotes-contradictoires"]').scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${OUT}/contradiction.png` });
  await page.setViewportSize({ width: 390, height: 900 });
  await lot.locator('[data-planche-murs-scan-lot-avis="cotes-contradictoires"]').scrollIntoViewIfNeeded();
  check("390 : les champs et l'avis tiennent dans le panneau", await lot.evaluate((n) => n.scrollWidth <= n.clientWidth + 1));
  await page.screenshot({ path: `${OUT}/contradiction-390.png` });
  await page.setViewportSize({ width: 1440, height: 900 });
  await champ("hauteurPorteScan").fill("2,14");
  await contradiction.waitFor({ state: "detached" });

  await page.waitForFunction(() => document.querySelectorAll('[data-planche-murs-scan-lot-motif="repris"]').length === 2);
  check("aperçu : rapports DXF, doublon raster, un trait raster ignoré et ouverture hors mur", (await rapport.locator('[data-planche-murs-scan-lot-motif="doublon-raster"]').count()) === 1 &&
    (await rapport.locator('[data-planche-murs-scan-lot-motif="trait-non-repris"]').count()) === 1 &&
    /A-PORTES-ID.*X.*Y/.test(await rapport.locator('[data-planche-murs-scan-lot-motif="sans-mur"]').innerText()));
  check("deux baies DXF montrées sur la scène native, l'ouverture vue aussi par le scan comptée une fois", (await page.evaluate(() => window.fadiPlanche.propositionsMurs()))?.baies === 3);
  check("aucune mutation en aperçu ; poser interdit avant les trois décisions", (await pas()) === pasAvant && JSON.stringify(await modele()) === JSON.stringify(avant) && await appliquer.isDisabled());
  for (const [num, choix] of [[1, "accepter"], [2, "accepter"], [3, "rejeter"]]) {
    await panneau.locator(`[data-planche-murs-scan-${choix}]`).click();
    await page.waitForFunction(([id, etat]) => document.querySelector(`[data-planche-murs-scan-ligne="${id}"]`)?.getAttribute("data-etat") === etat, [`m${num}`, choix === "accepter" ? "accepte" : "rejete"]);
  }
  check("décisions en mémoire : le troisième mur est un rejet volontaire, pas un élément non reconnu", (await rapport.locator('[data-planche-murs-scan-lot-motif="rejet-volontaire"]').count()) === 1 && (await pas()) === pasAvant && (await murs()).length === 0);
  await page.screenshot({ path: `${OUT}/apercu.png` });
  // Téléphone : chaque proposition se lit en entier, sans défiler de côté.
  await page.setViewportSize({ width: 390, height: 900 });
  const propositions = panneau.locator(".planche-murs-scan-table");
  await propositions.scrollIntoViewIfNeeded();
  check("390 : les propositions tiennent dans le panneau, sans défilement de côté", await propositions.evaluate((n) => {
    const corps = n.closest(".canevas-panneau-corps"), cadre = corps.getBoundingClientRect(), carte = n.closest("[data-planche-murs-scan]");
    return corps.scrollWidth <= corps.clientWidth + 1 && carte.scrollWidth <= carte.clientWidth + 1 && [...n.querySelectorAll("td")].every((c) => c.getBoundingClientRect().right <= cadre.right + 1);
  }));
  check("390 : l'état occupe sa ligne entière, dans les deux langues", await propositions.evaluate((n) => [...n.querySelectorAll("tbody tr")].every((l) => {
    const etat = l.querySelector(".planche-murs-scan-etat"), avant = etat.textContent, une = etat.clientHeight;
    etat.textContent = "accepted";
    const tient = etat.clientHeight === une && une < 2 * parseFloat(getComputedStyle(etat).lineHeight);
    etat.textContent = avant;
    return tient;
  })));
  await page.screenshot({ path: `${OUT}/propositions-390.png` });
  await page.setViewportSize({ width: 1440, height: 900 });
  await appliquer.click();
  await page.waitForFunction((h) => window.fadiPlanche.pas() === h + 1 && Object.keys(window.fadiPlanche.modele().annotations?.murs ?? {}).length === 2, pasAvant);
  const apres = await modele();
  const poses = await murs();
  const baies = poses.flatMap((w) => w.baies ?? []);
  check("2 murs à 3,20 m au RDC, 3 baies au total, un seul pas", baies.length === 3 && poses.every((w) => w.hauteur === 3.2 && apres.racine.occurrences[w.occurrence].niveau === rdc.id));
  const presque = (a, b) => Math.abs(a - b) < 1e-4;
  check("porte et fenêtre natives reprennent les largeurs en mètres et les cotes saisies", baies.some((b) => b.genre === "porte" && presque(b.largeur, 1.10) && b.hauteur === 2.14 && b.allege === 0) &&
    baies.some((b) => b.genre === "fenetre" && presque(b.largeur, 1.42) && b.hauteur === 1.7 && b.allege === 0.8));
  check("sources et étage voisin inchangés", [porte.id, fenetre.id].every((id) => JSON.stringify(apres.racine.occurrences[id]) === JSON.stringify(avant.racine.occurrences[id])) &&
    JSON.stringify(apres.annotations.niveaux[autre.id]) === JSON.stringify(avant.annotations.niveaux[autre.id]));
  await page.screenshot({ path: `${OUT}/pose.png` });
  await vue.focus();
  await page.keyboard.press("Control+z");
  await page.waitForFunction((h) => window.fadiPlanche.pas() === h && !Object.keys(window.fadiPlanche.modele().annotations?.murs ?? {}).length, pasAvant);
  check("Annuler retire tout le lot ; sources DXF et PNG restent", JSON.stringify(await modele()) === JSON.stringify(avant));
  await page.locator("[data-planche-retablir]").click();
  await page.waitForFunction((h) => window.fadiPlanche.pas() === h + 1 && Object.keys(window.fadiPlanche.modele().annotations?.murs ?? {}).length === 2, pasAvant);
  check("Rétablir rend les mêmes identifiants de murs et ouvertures", JSON.stringify(await modele()) === JSON.stringify(apres));
  check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
} finally {
  await browser.close();
}
if (echecs) process.exitCode = 1;
