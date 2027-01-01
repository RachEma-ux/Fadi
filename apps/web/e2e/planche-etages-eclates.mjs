/**
 * Étages éclatés (22 décembre 2026) : une fois l'axonométrie éclatée, on prend un étage et on le déplace. Affichage
 * seulement : le modèle, les cotes et les exports ne bougent pas, « Rassembler » remet tout. Souris à 1280 px, doigt à
 * 390 px ; fichier .planche de synthèse, sans donnée de projet.
 */
import assert from "node:assert/strict";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { chromium } from "playwright";
import { tsImport } from "tsx/esm/api";
import { attendu } from "./lib-attente.mjs";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { sectionsOuvertes } from "./lib-sections.mjs";

const base = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const out = process.env.OUT ?? "atelier-captures/planche-etages-eclates";
const { ajouterNiveau, ajouterRectangle, creerLocal, modeleVide, modifierAnnotations, mursDuModele, poserMurs, rattacherAuNiveau } = await tsImport("../../../packages/sandbox-planche-model/src/index.ts", import.meta.url);
const ok = (r) => { assert(r.ok, JSON.stringify(r)); return r; };
const check = (nom, vrai, detail = "") => { console.log(`${vrai ? "OK" : "ÉCHEC"} ${nom}${vrai || !detail ? "" : ` — ${detail}`}`); assert(vrai, `${nom} ${detail}`); };

/** Trois étages de 3 m : quatre murs et un local par étage, un mur haut de deux étages, une cote entre deux étages. */
function immeuble() {
  let m = modeleVide();
  const niveaux = [];
  for (const [i, nom] of ["RDC", "R+1", "R+2"].entries()) {
    const r = ok(ajouterNiveau(m, { nom, altitude: 3 * i, hauteur: 3 }));
    m = r.modele;
    niveaux.push(r.id);
  }
  const murs = (z, hauteur, n, points) => {
    const r = ok(poserMurs(m, [points.map(([x, y]) => ({ x, y, z }))], { epaisseur: 0.2, hauteur, reference: "axe" }));
    const lie = rattacherAuNiveau(r.modele, mursDuModele(r.modele).filter((w) => r.ids.includes(w.id)).map((w) => w.occurrence), n);
    assert(lie.modele);
    m = lie.modele;
  };
  for (const [i, n] of niveaux.entries()) {
    murs(3 * i, 2.8, n, [[0, 0], [10, 0], [10, 6], [0, 6], [0, 0]]);
    const avant = new Set(Object.keys(m.racine.faces));
    m = ajouterRectangle(m, { x: 1, y: 1, z: 3 * i }, { x: 4, y: 0, z: 0 }, { x: 0, y: 4, z: 0 }).modele;
    m = ok(creerLocal(m, Object.keys(m.racine.faces).find((k) => !avant.has(k)), { numero: `${i}01`, nom: "Pièce" })).modele;
  }
  murs(3, 5.8, niveaux[1], [[0, 7], [10, 7]]);
  return modifierAnnotations(m, (a) => {
    a.cotes["entre"] = { id: "entre", genre: "lineaire", a: { x: 0, y: 0, z: 0 }, b: { x: 0, y: 0, z: 6 }, position: { x: -2, y: 0, z: 0 } };
    a.cotes["etage"] = { id: "etage", genre: "lineaire", a: { x: 0, y: 0, z: 3 }, b: { x: 0, y: 0, z: 5.8 }, position: { x: -1, y: 0, z: 3 } };
    a.scenes["vue"] = { id: "vue", nom: "Vue", position: { x: 30, y: -30, z: 25 }, cible: { x: 5, y: 3, z: 4 }, champDeVision: 35, projection: "perspective" };
  }).modele;
}
const fichier = (modele) => {
  const horodatage = new Date().toISOString();
  const brouillon = JSON.stringify({ format: "sandbox-planche-brouillon/1", enregistreA: horodatage, modele });
  return { name: "etages.planche", mimeType: "application/json", buffer: Buffer.from(JSON.stringify({ format: "fadi-planche/1", nom: "Recette étages éclatés", exporteLe: horodatage, empreinte: createHash("sha256").update(brouillon).digest("hex"), modele: brouillon })) };
};
const modele = immeuble();
/** Le même immeuble sur une parcelle de 200 m de côté, tracée à plat au sol. */
const surParcelle = (() => {
  const coins = [[-95, -97], [105, -97], [105, 103], [-95, 103]];
  const sommets = Object.fromEntries(coins.map(([x, y], i) => [`parcelle-s${i}`, { id: `parcelle-s${i}`, position: { x, y, z: 0 } }]));
  const aretes = Object.fromEntries(coins.map((_, i) => [`parcelle-a${i}`, { id: `parcelle-a${i}`, a: `parcelle-s${i}`, b: `parcelle-s${(i + 1) % 4}` }]));
  return { ...modele, racine: { ...modele.racine, sommets: { ...modele.racine.sommets, ...sommets }, aretes: { ...modele.racine.aretes, ...aretes } } };
})();

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
const lire = (page) => page.evaluate(() => JSON.stringify(window.fadiPlanche.modele()));
const libre = (l) => l.evaluate((e) => {
  const r = e.getBoundingClientRect();
  const dessus = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
  return r.width >= 40 && r.height >= 40 && r.left >= 0 && r.right <= innerWidth && (dessus === e || e.contains(dessus));
});

async function ouvrir(largeur, tactile) {
  const c = await sectionsOuvertes(browser.newContext({ locale: "fr-CH", viewport: { width: largeur, height: tactile ? 844 : 900 }, hasTouch: tactile, isMobile: tactile, acceptDownloads: true }));
  const page = await c.newPage();
  page.setDefaultTimeout(30000);
  const erreurs = [];
  page.on("pageerror", (e) => erreurs.push(e.message));
  await inscrireDansLaPage(page, `etages-eclates-${randomUUID()}@example.com`, randomBytes(18).toString("base64url"), base);
  await page.waitForURL(/\/(accueil|projets)$/);
  await page.goto(`${base}/sandbox`);
  await page.locator("[data-planche-vue] canvas").waitFor({ timeout: 60000 });
  await page.waitForFunction(() => !!window.fadiPlanche);
  return { c, page, erreurs };
}
/** La vue a rendu la géométrie courante et jugé ses étiquettes : cadrage, pastilles et poignées sont à leur place. */
const posee = (page) => page.locator('[data-planche-etiquettes="a-jour"]').waitFor({ state: "attached" });
async function charger(page) {
  await page.locator("[data-planche-natif-fichier]").setInputFiles(fichier(modele));
  await page.waitForFunction(() => Object.keys(window.fadiPlanche.modele().annotations?.niveaux ?? {}).length === 3);
  await posee(page);
  for (const x of await page.locator("section.planche-panneau .canevas-fermer").all()) await x.click().catch(() => undefined);
}
/** Le dessin entier est dans la vue, au téléphone entre les outils et la colonne. */
const dansLaVue = () => {
  const c = document.querySelector("[data-planche-vue] canvas").getBoundingClientRect();
  const etroit = innerWidth <= 760;
  const [g, d] = etroit ? [document.querySelector(".planche-outils").getBoundingClientRect().right, document.querySelector(".planche-colonne").getBoundingClientRect().left] : [c.left, c.right];
  return [0, 10].every((x) => [0, 7].every((y) => [0, 8.8].every((z) => { const e = window.fadiPlanche.versEcran({ x, y, z }); return e && e.x + c.left >= g && e.y >= 0 && e.x + c.left <= d && e.y <= c.height; })));
};
const entier = (page) => page.evaluate(dansLaVue);
/** Part de la vue prise par l'immeuble, en largeur ou en hauteur (la plus grande des deux). */
const part = (page) => page.evaluate(() => {
  const c = document.querySelector("[data-planche-vue] canvas").getBoundingClientRect();
  const e = [0, 10].flatMap((x) => [0, 7].flatMap((y) => [0, 8.8].map((z) => window.fadiPlanche.versEcran({ x, y, z }))));
  const etendue = (k) => Math.max(...e.map((p) => p[k])) - Math.min(...e.map((p) => p[k]));
  return Math.max(etendue("x") / c.width, etendue("y") / c.height);
});
const camera = (page) => page.evaluate(() => JSON.stringify(window.fadiPlanche.camera()));
/** Ouverture : le dessin est cadré ; une vue bougée pendant le chargement, une Planche vide ou un enregistrement ne le sont pas. */
/** Molette au milieu de la vue, jusque dans le dessin. */
async function zoomer(page) {
  const toile = page.locator("[data-planche-vue] canvas");
  const b = await toile.boundingBox();
  for (let i = 0; i < 8; i++) await toile.dispatchEvent("wheel", { deltaY: -240, clientX: b.x + b.width / 2, clientY: b.y + b.height / 2, bubbles: true, cancelable: true });
  await posee(page);
}

/** Ouvre par le menu une Planche de ce navigateur ; `attendre` : ce que sa ligne doit d'abord montrer. */
async function ouvrirParLeMenu(page, id, attendre = null) {
  await page.locator("[data-planche-menu-ouvrir]").click();
  const ligne = page.locator(`[data-planche-ouvrir='${id}']`);
  if ((await ligne.count()) === 0) await page.locator("[data-planche-menu-item='ouvrir']").click();
  if (attendre) await page.locator(attendre).first().waitFor();
  await ligne.click();
}

/** Vue choisie sur un détail : la même Planche rechargée (brouillon, original, version du serveur) ne la reprend jamais. */
async function vueGardee(page, l) {
  await zoomer(page);
  const choisie = await camera(page);
  check(`${l} : vue choisie sur un détail`, !(await entier(page)));
  /** Attend le dessin rechargé, puis le temps d'un cadrage. */
  const recharger = async (nom, geste, fini = () => window.fadiPlanche.modele() !== window.__avant) => {
    await page.evaluate(() => { window.__avant = window.fadiPlanche.modele(); });
    await geste();
    await page.waitForFunction(fini);
    await page.waitForTimeout(500);
    check(`${l} : ${nom}, la vue choisie reste`, (await camera(page)) === choisie);
  };
  const essai = async (bouton) => {
    if ((await page.locator("[data-planche-panneau=brouillon]").count()) === 0) {
      await page.locator("[data-planche-vue]").focus();
      await page.keyboard.press("Control+Shift+Space");
      await page.locator("[data-planche-deux-temps]").waitFor();
      await page.keyboard.press("Shift+V");
    }
    await page.locator(`[data-planche-brouillon-${bouton}]`).click();
  };
  const bandeau = page.locator("[data-planche-brouillon-bandeau]");
  await recharger("« Essayer en brouillon »", async () => { await essai("essayer"); await bandeau.waitFor(); });
  await recharger("« Abandonner »", async () => { await essai("abandonner"); await bandeau.waitFor({ state: "detached" }); });
  await recharger("« Essayer en brouillon » de nouveau", async () => { await essai("essayer"); await bandeau.waitFor(); });
  await recharger("« Appliquer »", async () => { await essai("appliquer"); await bandeau.waitFor({ state: "detached" }); }, () => window.fadiPlanche.pas() === 1);
  // Version plus récente enregistrée ailleurs, prise pour la Planche déjà ouverte.
  await page.locator("[data-planche-brouillon][data-sauvegarde='enregistre'][data-serveur='enregistre']").waitFor({ state: "attached" });
  await page.waitForTimeout(500);
  const nom = await page.locator("[data-planche-menu-ouvrir]").getAttribute("data-planche-nom");
  const id = await page.evaluate(async (n) => {
    const lire = async (u, o) => (await fetch(u, { credentials: "include", ...o })).json();
    const p = (await lire("/sandbox/planches")).planches.find((x) => x.nom === n);
    const s = await lire(`/sandbox/planches/${p.id}`);
    s.modele.annotations.niveaux[Object.keys(s.modele.annotations.niveaux)[0]].nom = "Rez";
    await lire(`/sandbox/planches/${p.id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ nom: n, modele: s.modele, versionBase: p.version, operations: [] }) });
    return p.id;
  }, nom);
  // Rien n'a changé ici : la page n'envoie rien de cette Planche pendant la prise, surtout pas le dessin d'avant.
  const envois = [];
  const noter = (r) => { if (r.method() === "PUT" && r.url().endsWith(`/planches/${id}`)) envois.push(r.url()); };
  page.on("request", noter);
  await recharger("version plus récente du serveur prise", async () => {
    await ouvrirParLeMenu(page, id, "[data-planche-plus-recente]");
    await page.waitForFunction(() => Object.values(window.fadiPlanche.modele().annotations.niveaux).some((n) => n.nom === "Rez"));
  });
  page.off("request", noter);
  check(`${l} : version du serveur prise, l'ancien dessin ne repart pas`, envois.length === 0, `${envois.length} envoi(s)`);
  await page.keyboard.press("Escape");
  return id;
}

async function ouverture(largeur) {
  const { c, page } = await ouvrir(largeur, largeur < 760);
  const l = `${largeur} px`;
  const vide = await camera(page);
  await page.waitForFunction(() => document.querySelector("[data-planche-brouillon]")?.getAttribute("data-sauvegarde") !== "chargement");
  await posee(page);
  check(`${l} : Planche vide, la vue ne bouge pas`, (await camera(page)) === vide);
  await charger(page);
  check(`${l} : Planche ouverte, tout le dessin est dans la partie libre de la vue`, await entier(page));
  await page.screenshot({ path: `${out}/0-ouverture-${largeur}.png` });
  const cadree = await camera(page);
  await page.locator("[data-planche-brouillon][data-sauvegarde='enregistre'][data-serveur='enregistre']").waitFor({ state: "attached" });
  check(`${l} : enregistrée puis relue, la vue ne bouge pas`, (await camera(page)) === cadree);
  // Molette tournée sans arrêt pendant qu'une autre Planche se charge : la vue reste celle de la personne.
  await page.evaluate(() => {
    const avant = window.fadiPlanche.modele();
    const toile = document.querySelector("[data-planche-vue] canvas");
    const b = toile.getBoundingClientRect();
    const tourner = () => {
      if (window.fadiPlanche.modele() !== avant) return void (window.__bougee = true);
      toile.dispatchEvent(new WheelEvent("wheel", { deltaY: -120, clientX: b.x + b.width / 2, clientY: b.y + b.height / 2, bubbles: true, cancelable: true }));
      setTimeout(tourner, 4);
    };
    tourner();
  });
  await page.locator("[data-planche-natif-fichier]").setInputFiles(fichier(modele));
  await page.waitForFunction(() => window.__bougee === true);
  await posee(page);
  check(`${l} : vue bougée avant la fin du chargement, elle n'est pas reprise`, !(await entier(page)));
  const idA = await vueGardee(page, l);
  // Planche A, puis B (même taille), zoom dans B, retour à A : A est cadrée, elle ne garde pas la caméra de B.
  await page.evaluate(() => { window.__avant = window.fadiPlanche.modele(); });
  await page.locator("[data-planche-natif-fichier]").setInputFiles(fichier(modele));
  await page.waitForFunction(() => window.fadiPlanche.modele() !== window.__avant);
  await posee(page);
  check(`${l} : autre Planche ouverte, elle est cadrée`, await entier(page));
  await zoomer(page);
  check(`${l} : zoom dans le dessin de la seconde`, !(await entier(page)));
  await page.evaluate(() => { window.__avant = window.fadiPlanche.modele(); });
  await ouvrirParLeMenu(page, idA);
  await page.waitForFunction(() => window.fadiPlanche.modele() !== window.__avant);
  // Le cadrage suit le chargement, plus ou moins vite selon la machine : il est attendu, puis jugé.
  await attendu(page.waitForFunction(dansLaVue, null, { timeout: 10000 }), "Planche cadrée au retour");
  check(`${l} : retour à la première Planche, elle est cadrée`, await entier(page));
  // Immeuble sur sa parcelle : l'ouverture prend l'immeuble, « Cadrer » prend aussi la parcelle.
  await page.evaluate(() => { window.__avant = window.fadiPlanche.modele(); });
  await page.locator("[data-planche-natif-fichier]").setInputFiles(fichier(surParcelle));
  await page.waitForFunction(() => window.fadiPlanche.modele() !== window.__avant);
  await posee(page);
  check(`${l} : immeuble sur sa parcelle, il est entier et occupe la vue`, (await entier(page)) && (await part(page)) > 0.4, String(await part(page)));
  await page.screenshot({ path: `${out}/0-parcelle-${largeur}.png` });
  await page.locator("[data-planche-vue]").focus();
  await page.keyboard.press("Shift+Z");
  await page.waitForFunction(() => { const e = window.fadiPlanche.versEcran({ x: 105, y: 103, z: 0 }); const c = document.querySelector("[data-planche-vue] canvas"); return e && e.x > 0 && e.y > 0 && e.x < c.clientWidth && e.y < c.clientHeight; });
  check(`${l} : « Cadrer » prend aussi la parcelle`, (await part(page)) < 0.2, String(await part(page)));
  await c.close();
}
/** Première image du .zip « série d'images des scènes » (rangée sans compression). */
async function imageDeSerie(page, nom) {
  await page.locator("[data-planche-vue]").focus();
  await page.keyboard.press("Control+Shift+Space");
  await page.keyboard.press("Shift+T");
  const [zip] = await Promise.all([page.waitForEvent("download"), page.keyboard.press("Shift+E")]);
  const o = readFileSync(await zip.path());
  assert.equal(o.readUInt32LE(0), 0x04034b50);
  const debut = 30 + o.readUInt16LE(26) + o.readUInt16LE(28);
  const png = o.subarray(debut, debut + o.readUInt32LE(18));
  writeFileSync(`${out}/${nom}.png`, png);
  return createHash("sha256").update(png).digest("hex");
}
const resume = (page) => page.locator("[data-etages-resume]").innerText();
const valeurs = async (page) => ((await page.locator("[data-etage-valeurs]").getAttribute("data-etage-valeurs")) ?? "").split(";").map(Number);

/** Vise le sol du local de R+2, 6 m au-dessus de sa vraie place avec un écart de 3 m. */
const viserHaut = (page) => viserEtage(page, 12);
/** Point de la page où se dessine le sol d'un local à l'altitude `z`, déplacé à plat de (`dx`, `dy`). */
const viserEtage = async (page, z, dx = 0, dy = 0) => {
  const p = await page.evaluate((q) => window.fadiPlanche.versEcran(q), { x: 3 + dx, y: 3 + dy, z });
  const b = await page.locator("[data-planche-vue]").boundingBox();
  return { x: b.x + p.x, y: b.y + p.y };
};
const pris = (page) => page.locator("[data-etage-pastille][aria-pressed=true] b").allInnerTexts().then((x) => x.join());

async function souris() {
  const { c, page, erreurs } = await ouvrir(1280, false);
  const l = "1280 px";
  await page.locator("[data-planche-etages]").click();
  check(`${l} : sans niveau d'étage, « non évalué » et rien n'est éclaté`, (await page.locator("[data-planche-etages-non-evalues]").getAttribute("data-planche-etages-non-evalues")) === "niveaux" && (await page.locator("[data-etage-pastille]").count()) === 0);
  await page.locator("[data-etages-fermer]").click();
  await charger(page);
  const avant = await lire(page);
  // Les tirets des axes gardent le pas de la caméra d'avant l'export : masqués, il ne reste que le modèle à comparer.
  await page.locator("[data-planche-menu-bandeau=affichage]").click();
  await page.locator("[data-planche-menu-bandeau-entree=axes]").click();
  await page.keyboard.press("Escape");
  const serie = await imageDeSerie(page, "4-serie-avant");
  const cotes = async () => (await page.locator(".planche-etiquette-cote").allTextContents()).sort().join(" | ");
  const reelles = await cotes();
  check(`${l} : deux cotes lues avant d'éclater, 2,80 m et 6 m`, /2,8/.test(reelles) && /6/.test(reelles), reelles);
  const menus = await page.locator("[data-planche-menus-bandeau] > .planche-bandeau-menu > button").allInnerTexts();
  check(`${l} : « Vues » vient juste après « Caméra »`, menus.indexOf("Vues") === menus.indexOf("Caméra") + 1, menus.join(", "));
  await page.locator("[data-planche-menu-bandeau=vues]").click();
  const entrees = page.locator("[data-planche-menu-bandeau-liste=vues] [data-planche-menu-bandeau-entree]");
  check(`${l} : « Vues » contient « Éclater l'axonométrie », seule`, (await entrees.count()) === 1 && /Éclater l'axonométrie/.test(await entrees.first().innerText()));
  await entrees.first().click();
  const pastilles = page.locator("[data-etage-pastille]");
  await pastilles.first().waitFor();
  await posee(page);
  const noms = await pastilles.locator("b").allInnerTexts();
  check(`${l} : une pastille par étage, du haut vers le bas`, noms.join() === "R+2,R+1,RDC", noms.join());
  check(`${l} : écart de départ = hauteur d'étage déclarée (3 m)`, Number(await page.locator("[data-etages-ecart]").getAttribute("data-etages-ecart")) === 3);
  check(`${l} : les deux accès montrent la vue active`, (await page.locator("[data-planche-etages]").getAttribute("aria-pressed")) === "true" && (await page.locator("[data-planche-menu-bandeau=vues]").getAttribute("data-actif")) !== null);

  const haut = await viserHaut(page);
  await page.mouse.click(haut.x, haut.y);
  await page.locator("[data-etage-pastille][aria-pressed=true]").waitFor();
  check(`${l} : cliquer l'étage lui-même le prend`, (await pris(page)) === "R+2", await pris(page));
  await pastilles.nth(1).click();
  const plat = page.locator("[data-etage-poignee=plat]");
  const b = await plat.boundingBox();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + 200, b.y + 40, { steps: 8 });
  await page.mouse.up();
  const v1 = await valeurs(page);
  check(`${l} : l'étage pris suit la souris, à plat`, Math.hypot(v1[0], v1[1]) > 1 && v1[2] === 0, v1.join(";"));
  check(`${l} : seule la valeur qui a bougé est écrite`, (await page.locator("[data-etage-valeurs] span").count()) === 1);
  check(`${l} : le bandeau le dit, affichage seulement`, /^R\+1 déplacé, affichage seulement/.test(await resume(page)), await resume(page));
  await page.screenshot({ path: `${out}/1-deplace-1280.png` });
  // Témoin : la vraie distance ou rien, jamais l'écart affiché (la cote de 6 m en relierait 9 ou plus dans la vue).
  const eclatees = await cotes();
  check(`${l} : la cote d'un étage garde la vraie distance, aucune cote ne montre l'écart affiché`, eclatees !== "" && reelles.split(" | ").includes(eclatees) && /2,8/.test(eclatees), `${reelles} → ${eclatees}`);
  check(`${l} : le modèle n'a pas changé d'un octet`, (await lire(page)) === avant);

  await page.locator("[data-planche-vue]").focus();
  await page.keyboard.press("Control+z");
  await page.waitForFunction(() => !document.querySelector("[data-etage-valeurs]"));
  check(`${l} : Ctrl+Z annule le déplacement de la vue, pas le modèle`, (await lire(page)) === avant);
  await page.keyboard.press("Control+y");
  await page.waitForSelector("[data-etage-valeurs]");
  check(`${l} : Ctrl+Y le rétablit`, (await valeurs(page)).join() === v1.join());
  await page.locator("[data-planche-vue]").focus();
  await page.keyboard.type("12;3");
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => document.querySelector("[data-etage-valeurs]")?.getAttribute("data-etage-valeurs")?.endsWith(";3"));
  const v2 = await valeurs(page);
  check(`${l} : « 12;3 » tapé déplace l'étage de 12 m à plat et 3 m en hauteur`, Math.abs(Math.hypot(v2[0], v2[1]) - 12) < 0.02, v2.join(";"));

  // Témoin : aucune commande qui modifie ou mesure ne prend une dimension dans la vue éclatée.
  const refus = async (nom, geste) => {
    await page.locator("[data-etage-pastille]").first().click();
    await geste();
    await page.waitForFunction(() => document.querySelector("[data-etages-resume]")?.getAttribute("data-etages-resume") === "refus");
    check(`${l} : ${nom} refusé, avec la raison à côté de « Rassembler »`, /Rassemblez les étages/.test(await resume(page)) && (await page.locator("[data-etages-rassembler]").isVisible()) && (await page.evaluate(() => window.fadiPlanche.outil())) === "selection" && (await lire(page)) === avant);
  };
  for (const [nom, touche] of [["Ligne", "l"], ["Rectangle", "r"], ["Pousser/Tirer", "p"], ["Mètre", "t"], ["Gomme", "e"]]) {
    await refus(nom, async () => { await page.locator("[data-planche-vue]").focus(); await page.keyboard.press(touche); });
  }

  await page.locator("[data-etages-deplier]").click();
  check(`${l} : réglages repliés, un résumé par ligne`, (await page.locator("[data-etages-section=etages]").innerText()).includes("3, dont 1 déplacé") && (await page.locator("[data-etage-ligne]").count()) === 0);
  check(`${l} : la cote entre deux étages est masquée et comptée`, (await page.locator("[data-etages-cotes]").innerText()).startsWith("1 cote entre deux étages, masquée"));
  // Curseur d'écart en cours (valeur vue, pas encore posée) : R+1, déjà déplacé, se vise là où il est dessiné.
  await pastilles.filter({ hasText: "R+1" }).click();
  const [dx, dy, dz] = await valeurs(page);
  await pastilles.filter({ hasText: "R+2" }).click();
  const curseur = page.locator("[data-etages-curseur]");
  await curseur.evaluate((e) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(e, "5"); e.dispatchEvent(new Event("input", { bubbles: true })); });
  const vise = await viserEtage(page, 3 + 5 + dz, dx, dy);
  await page.mouse.click(vise.x, vise.y);
  check(`${l} : pendant le réglage de l'écart, l'étage se prend là où il est dessiné`, (await pris(page)) === "R+1", await pris(page));
  await curseur.evaluate((e) => { e.focus(); e.blur(); });
  await page.locator("[data-etages-section=ouvrages]").click();
  await page.locator("[data-etages-ouvrages=a-part]").click();
  check(`${l} : le mur haut de deux étages se met à part`, (await pastilles.count()) === 4);
  await page.locator("[data-etages-ouvrages=masques]").click();
  check(`${l} : ou se masque`, (await pastilles.count()) === 3 && /masqués/.test(await page.locator("[data-etages-section=ouvrages]").innerText()));
  await page.locator("[data-etages-deplier]").click();

  // Panneau « Fichier natif et image » : l'avis et « Rassembler » précèdent l'export.
  await page.locator("[data-planche-vue]").focus();
  await page.keyboard.press("Alt+F1");
  const avis = page.locator("[data-etages-avis-image]");
  await avis.waitFor();
  check(`${l} : le panneau d'image prévient avant l'export, « Rassembler » à côté`, /L'image montre la vue éclatée/.test(await avis.innerText()) && (await avis.locator("button").isVisible()));
  const [image] = await Promise.all([page.waitForEvent("download"), page.locator("[data-planche-image-exporter]").click()]);
  check(`${l} : image PNG téléchargée`, readFileSync(await image.path()).subarray(1, 4).toString() === "PNG");
  await page.waitForFunction(() => document.querySelector("[data-etages-resume]")?.getAttribute("data-etages-resume") === "image");
  check(`${l} : l'image exportée est annoncée éclatée`, /L'image montre la vue éclatée/.test(await resume(page)));

  check(`${l} : la série d'images des scènes suit le modèle, image identique à celle d'avant`, (await imageDeSerie(page, "5-serie-vue-eclatee")) === serie);
  check(`${l} : la vue éclatée est toujours là après cet export`, (await pastilles.count()) === 3 && (await page.evaluate(() => JSON.stringify(window.fadiPlanche.modeleAffiche()))) !== avant);

  // Panneau Scènes ouvert : la vignette se calcule sans toucher aux étages déplacés.
  const vueEtages = () => page.evaluate(() => JSON.stringify([window.fadiPlanche.modeleAffiche(), window.fadiPlanche.camera()]));
  const etagesAvant = await vueEtages();
  // L'export de la série a déjà ouvert le panneau : la vignette est redemandée, une image neuve remplace la précédente.
  const vignette = page.locator("img[data-planche-scene-vignette=vue]");
  await page.locator("li[data-planche-scene=vue]").scrollIntoViewIfNeeded();
  await vignette.waitFor();
  const ancienne = await vignette.getAttribute("src");
  await page.locator("[data-planche-scene-vignettes-actualiser]").click();
  await page.waitForFunction((x) => { const i = document.querySelector("img[data-planche-scene-vignette=vue]"); return !!i && i.src !== x; }, ancienne);
  check(`${l} : la vignette d'une scène laisse les étages déplacés et la caméra en place`, (await vueEtages()) === etagesAvant);
  await page.locator("[data-planche-panneau-icone=scenes]").click();

  await page.locator("[data-etages-rassembler]").click();
  await page.waitForFunction(() => !document.querySelector("[data-planche-etages-bandeau]"));
  check(`${l} : « Rassembler » remet tout, le modèle affiché est le modèle`, (await page.evaluate(() => JSON.stringify(window.fadiPlanche.modeleAffiche()))) === avant && (await lire(page)) === avant);
  check(`${l} : les deux cotes reviennent, mêmes valeurs`, (await cotes()) === reelles, await cotes());
  await page.locator("[data-planche-etages]").click();
  await pastilles.first().waitFor();
  check(`${l} : « Étages » ouvre la même vue, sans déplacement gardé`, /3 étages, écart 3/.test(await resume(page)), await resume(page));
  await page.locator("[data-planche-etages]").click();

  await page.locator("[data-choix-langue]").first().selectOption("en");
  await page.waitForFunction(() => document.querySelector("[data-planche-menu-bandeau=vues]")?.textContent?.includes("Views"));
  await page.locator("[data-planche-etages]").click();
  await pastilles.first().waitFor();
  check(`${l} : en anglais`, /3 storeys, spacing 3/.test(await resume(page)) && /Reassemble/.test(await page.locator("[data-etages-rassembler]").innerText()), await resume(page));
  check(`${l} : aucune erreur de page`, erreurs.length === 0, erreurs.join(" | "));
  await c.close();
}

/** Rangée du bas : boutons, listes et champ côte à côte, entiers dans la rangée. */
const rangeeLibre = (page) => page.locator(".planche-saisie").evaluate((p) => {
  const r = [...p.querySelectorAll("button, select, input")].map((e) => e.getBoundingClientRect()).filter((x) => x.width > 0).sort((a, b) => a.left - b.left);
  const cadre = p.getBoundingClientRect();
  return r.length >= 6 && r.every((x, i) => x.left >= cadre.left - 1 && x.right <= cadre.right + 1 && (i === 0 || x.left >= r[i - 1].right - 1));
});
/** La triade d'orientation ne touche aucun des deux ronds bleus. */
const triadeLibre = (page) => page.evaluate(() => {
  const t = document.querySelector("[data-planche-triade]").getBoundingClientRect();
  return t.width > 0 && [...document.querySelectorAll("[data-etage-poignee]")].every((e) => { const r = e.getBoundingClientRect(); return r.right <= t.left || r.left >= t.right || r.bottom <= t.top || r.top >= t.bottom; });
});
async function doigt(largeur) {
  const { c, page, erreurs } = await ouvrir(largeur, true);
  const l = `${largeur} px`;
  await charger(page);
  // Langue et périphérique : rubrique « Réglages » du menu ☰.
  await page.locator("[data-planche-menu-ouvrir]").tap();
  await page.locator('[data-planche-menu-item="reglages"]').tap();
  const reglages = page.locator("[data-planche-menu-reglages]");
  const zones = await reglages.locator("select").evaluateAll((l) => l.map((e) => e.getBoundingClientRect().height));
  check(`${l} : langue et périphérique, 44 px de haut au toucher`, zones.length === 2 && zones.every((n) => n >= 43.9), zones.join(", "));
  const [langue, peripherique] = [reglages.getByRole("combobox", { name: "Langue de l'interface" }), reglages.getByRole("combobox", { name: "Périphérique de navigation" })];
  check(`${l} : langue et périphérique gardent leur nom et leur valeur pour un lecteur d'écran`, (await langue.locator("option:checked").innerText()) === "Français" && (await peripherique.locator("option:checked").innerText()) === "Souris");
  for (let n = 0; n < 2 && (await page.locator(".planche-menu").count()); n++) await page.keyboard.press("Escape");
  await reglages.waitFor({ state: "detached" });
  check(`${l} : Planche ouverte, tout le dessin est dans la partie libre de la vue`, await entier(page));
  check(`${l} : rangée du bas sans chevauchement`, await rangeeLibre(page));
  const ctrl = page.locator("[data-planche-mod=Ctrl]");
  const [fond, voisin] = await Promise.all([ctrl, page.locator("[data-planche-mod=Alt]")].map((e) => e.evaluate((x) => getComputedStyle(x).backgroundColor)));
  await ctrl.tap();
  // Chromium garde la teinte de l'appui environ 150 ms après un toucher bref : son retour est attendu, une touche qui reste teintée échoue.
  const relachee = await page.waitForFunction((repos) => { const c = getComputedStyle(document.querySelector("[data-planche-mod=Ctrl]")); return `${c.backgroundColor} ${c.webkitTapHighlightColor}` === repos; }, `${fond} rgba(0, 0, 0, 0)`, { timeout: 3000 }).then(() => true, () => false);
  check(`${l} : une touche brève ne paraît pas rester enfoncée`, fond === voisin && relachee);
  const avant = await lire(page);
  const [vues, etages] = [page.locator("[data-planche-vues]"), page.locator("[data-planche-etages]")];
  await etages.scrollIntoViewIfNeeded();
  check(`${l} : « Vues » et « Étages » entiers et libres dans la colonne`, (await libre(vues)) && (await libre(etages)));
  const icones = await page.locator(".planche-colonne svg[data-picto]").evaluateAll((x) => x.map((e) => e.getAttribute("data-picto")));
  check(`${l} : aucune icône en double dans la colonne`, new Set(icones).size === icones.length, icones.join(" "));
  await page.screenshot({ path: `${out}/2-colonne-${largeur}.png` });
  await vues.tap();
  await page.locator("[data-planche-vues-entree=eclater-axonometrie]").tap();
  const pastilles = page.locator("[data-etage-pastille]");
  await pastilles.first().waitFor();
  await posee(page);
  for (let i = 0; i < 3; i++) check(`${l} : pastille ${i + 1} libre sous le doigt`, await libre(pastilles.nth(i)));
  await etages.scrollIntoViewIfNeeded();
  check(`${l} : vue éclatée, « Vues » et « Étages » restent à portée`, (await libre(vues)) && (await libre(etages)));
  const haut = await viserHaut(page);
  await page.touchscreen.tap(haut.x, haut.y);
  await page.locator("[data-etage-pastille][aria-pressed=true]").waitFor();
  check(`${l} : toucher l'étage lui-même le prend`, (await pris(page)) === "R+2", await pris(page));
  await pastilles.nth(1).tap();
  const plat = page.locator("[data-etage-poignee=plat]");
  await plat.waitFor();
  await posee(page);
  check(`${l} : un étage pris, la colonne s'efface et les poignées sont libres`, !(await page.locator(".planche-colonne").isVisible()) && (await libre(plat)) && (await libre(page.locator("[data-etage-poignee=hauteur]"))));
  const b = await plat.boundingBox();
  const cdp = await c.newCDPSession(page);
  const toucher = (type, x, y) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y }] });
  const [x, y] = [b.x + b.width / 2, b.y + b.height / 2];
  await toucher("touchStart", x, y);
  for (let i = 1; i <= 6; i++) await toucher("touchMove", x + 8 * i, y + 4 * i);
  await toucher("touchEnd");
  await page.waitForSelector("[data-etage-valeurs]");
  const v = await valeurs(page);
  check(`${l} : l'étage suit le doigt`, Math.hypot(v[0], v[1]) > 0.5 && v[2] === 0, v.join(";"));
  check(`${l} : après le geste, les poignées restent libres`, (await libre(plat)) && (await libre(page.locator("[data-etage-poignee=hauteur]"))));
  await page.screenshot({ path: `${out}/3-deplace-${largeur}.png` });
  check(`${l} : vue éclatée, rangée du bas sans chevauchement et triade libre`, (await rangeeLibre(page)) && (await triadeLibre(page)));
  // Étage tiré jusque dans le coin haut droit, là où est la triade : les ronds passent dessous.
  const b2 = await plat.boundingBox();
  const vue = await page.locator("[data-planche-vue]").boundingBox();
  await toucher("touchStart", b2.x + 24, b2.y + 24);
  for (let i = 1; i <= 8; i++) await toucher("touchMove", b2.x + 24 + ((vue.x + vue.width - 30 - b2.x - 24) * i) / 8, b2.y + 24 + ((vue.y + 40 - b2.y - 24) * i) / 8);
  // Le doigt s'arrête avant de se lever : après un geste lancé, le navigateur ignore l'appui suivant.
  await page.waitForTimeout(200);
  await toucher("touchEnd");
  await posee(page);
  check(`${l} : étage tiré dans le coin de la triade, les ronds restent à côté et sous le doigt`, (await triadeLibre(page)) && (await libre(plat)) && (await libre(page.locator("[data-etage-poignee=hauteur]"))));
  await page.locator("[data-etages-rassembler]").tap();
  await page.waitForFunction(() => !document.querySelector("[data-planche-etages-bandeau]"));
  check(`${l} : « Rassembler » remet tout, outils et colonne reviennent, modèle identique`, (await page.locator(".planche-outils").first().isVisible()) && (await page.locator(".planche-colonne").isVisible()) && (await lire(page)) === avant);
  check(`${l} : aucune erreur de page`, erreurs.length === 0, erreurs.join(" | "));
  await c.close();
}

/** Le local du dernier étage se lit vu de dessus : son libellé s'efface pendant le déplacement, puis revient. */
async function libelles(largeur) {
  const { c, page, erreurs } = await ouvrir(largeur, true);
  const l = `${largeur} px`;
  await charger(page);
  const visibles = () => page.locator(".planche-etiquette-local").evaluateAll((x) => x.filter((e) => e.getClientRects().length > 0).length);
  /** Un libellé se lit, une fois les étiquettes jugées sur le dessin affiché. */
  const lisibles = () => page.waitForFunction(() => document.querySelector('[data-planche-etiquettes="a-jour"]') !== null
    && [...document.querySelectorAll(".planche-etiquette-local")].some((e) => e.getClientRects().length > 0), null, { timeout: 5000 }).then(() => true, () => false);
  await page.locator("[data-planche-vues]").tap();
  await page.locator("[data-planche-vues-entree=eclater-axonometrie]").tap();
  await page.locator("[data-etage-pastille]").first().waitFor();
  await page.locator("[data-planche-panneau-icone=scenes]").click();
  await page.locator("[data-planche-vue-standard=dessus]").click();
  await page.locator("[data-planche-panneau=scenes] .canevas-fermer").first().click();
  check(`${l} : vue éclatée de dessus, un libellé de local se lit`, await lisibles());
  await page.locator("[data-etage-pastille]").first().tap();
  await page.locator("[data-etage-poignee=plat]").waitFor();
  await posee(page);
  check(`${l} : un étage pris, les libellés de locaux s'effacent`, (await visibles()) === 0);
  await page.locator("[data-etages-rassembler]").tap();
  await page.waitForFunction(() => !document.querySelector("[data-planche-etages-bandeau]"));
  check(`${l} : étages rassemblés, les libellés de locaux reviennent`, await lisibles());
  check(`${l} : libellés, aucune erreur de page`, erreurs.length === 0, erreurs.join(" | "));
  await c.close();
}

/** Profil de rendu : au téléphone, sa pastille reste au-dessus du bandeau des étages, replié ou déplié. */
async function profil(largeur) {
  const { c, page, erreurs } = await ouvrir(largeur, true);
  const l = `${largeur} px`;
  await charger(page);
  await page.locator("[data-planche-menu-ouvrir]").tap();
  await page.locator('[data-planche-menu-item="extensions"]').tap();
  await page.locator('[data-planche-extension-interrupteur="profils-rendu"]').tap();
  await page.locator('[data-planche-extension-interrupteur="profils-rendu"][aria-checked="true"]').waitFor();
  await page.locator("[data-planche-extensions-fermer]").tap();
  const pastille = page.locator("[data-planche-profils] > button");
  await pastille.waitFor();
  check(`${l} : la pastille du profil ne couvre ni le bouton Agents ni les outils`, (await libre(pastille)) && (await libre(page.locator("[data-planche-bouton-agents]"))) && (await libre(page.locator(".planche-outils button").last())));
  await page.locator("[data-planche-vues]").tap();
  await page.locator("[data-planche-vues-entree=eclater-axonometrie]").tap();
  await page.locator("[data-etage-pastille]").first().waitFor();
  await posee(page);
  const audessus = () => page.waitForFunction(() => {
    const [p, b] = ["[data-planche-profils] > button", "[data-planche-etages-bandeau]"].map((s) => document.querySelector(s).getBoundingClientRect());
    return p.height >= 44 && p.bottom <= b.top;
  }, null, { timeout: 5000 }).then(() => true, () => false);
  check(`${l} : étages éclatés, la pastille du profil est au-dessus du bandeau et libre sous le doigt`, (await audessus()) && (await libre(pastille)));
  const etages = page.locator("[data-etage-pastille]");
  for (let i = 0; i < 3; i++) check(`${l} : avec la pastille du profil, étage ${i + 1} libre sous le doigt`, await libre(etages.nth(i)));
  await page.screenshot({ path: `${out}/4-profil-${largeur}.png` });
  await page.locator("[data-etages-deplier]").tap();
  check(`${l} : bandeau déplié, la pastille du profil suit`, (await audessus()) && (await libre(pastille)));
  await page.locator("[data-etages-deplier]").tap();
  await pastille.tap();
  await page.locator("[data-planche-profils] [role=dialog] input[type=radio]").nth(2).check();
  await page.locator('[data-planche-profil="architectural"]').waitFor();
  await page.locator("[data-planche-profils] [role=dialog] header button").tap();
  check(`${l} : le profil se change sans quitter la vue éclatée`, (await libre(pastille)) && (await page.locator("[data-planche-etages-bandeau]").isVisible()));
  await page.locator("[data-etages-rassembler]").tap();
  await page.waitForFunction(() => !document.querySelector("[data-planche-etages-bandeau]"));
  check(`${l} : profil et étages, aucune erreur de page`, erreurs.length === 0, erreurs.join(" | "));
  await c.close();
}

try {
  mkdirSync(out, { recursive: true });
  await ouverture(1280);
  await ouverture(390);
  await souris();
  await doigt(390);
  await doigt(360);
  await libelles(390);
  await profil(390);
} finally {
  await browser.close();
}
