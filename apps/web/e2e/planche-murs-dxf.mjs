/**
 * Extension plomada, M3 : murs depuis un DXF vectoriel. Menu Importer, fichier lu, calques cochés à la main, recherche
 * hors du fil principal, champs de pose vides qui bloquent avec leur motif, acceptation une à une (un pas chacune),
 * annulation qui remet la proposition en attente, « Accepter les restantes » confirmé, puis téléphone 390 px.
 * M3-r1 : Ctrl+Z juste après « Accepter », porte trouvée en naviguant, largeur maximale d'une baie, allège seulement
 * avec une fenêtre, chaque mur en cours visible en entier à 1280 et 390 px,
 * calques en lignes, épaisseur choisie annoncée et dessinée, façade en deux tronçons de part et d'autre de 180°.
 */
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdirSync, readFileSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";

const base = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const out = process.env.OUT ?? "atelier-captures/planche-murs-dxf";
const fixture = JSON.parse(readFileSync(new URL("./fixtures/planche-ajuster-dynamique.json", import.meta.url), "utf8"));
// Planche sans objet au départ : les murs du plan se lisent seuls dans la vue.
const vide = { ...fixture.modele, racine: { ...fixture.modele.racine, sommets: {}, aretes: {}, faces: {}, courbes: {}, occurrences: {} } };
const id = "recette-murs-dxf";
mkdirSync(out, { recursive: true });

/** Plan d'essai en mm : trois murs de 200 mm (dont un avec une porte à arc de battant), un calque de cotes à ignorer. */
function dxf() {
  const e = [];
  const ligne = (calque, x1, y1, x2, y2) => e.push("0", "LINE", "8", calque, "10", x1, "20", y1, "11", x2, "21", y2);
  // Mur bas, de 0 à 6000, avec une porte de 900 entre 2000 et 2900.
  ligne("A-MUR", 0, 0, 2000, 0); ligne("A-MUR", 2900, 0, 6000, 0);
  ligne("A-MUR", 0, 200, 2000, 200); ligne("A-MUR", 2900, 200, 6000, 200);
  ligne("A-MUR", 2000, 0, 2000, 200); ligne("A-MUR", 2900, 0, 2900, 200);
  e.push("0", "ARC", "8", "A-MUR", "10", 2000, "20", 200, "40", 900, "50", 0, "51", 90);
  // Mur gauche et mur droit.
  ligne("A-MUR", 0, 200, 0, 4000); ligne("A-MUR", 200, 200, 200, 4000);
  ligne("A-MUR", 5800, 200, 5800, 4000); ligne("A-MUR", 6000, 200, 6000, 4000);
  ligne("A-COTE", 0, -500, 6000, -500);
  e.push("0", "TEXT", "8", "A-COTE", "10", 3000, "20", -600, "1", "6000");
  return ["0", "SECTION", "2", "HEADER", "9", "$INSUNITS", "70", 4, "0", "ENDSEC", "0", "SECTION", "2", "ENTITIES", ...e, "0", "ENDSEC", "0", "EOF"].join("\n");
}

/**
 * Appartement en mm, six murs : façade basse en deux tronçons (celui de gauche tracé à l'envers, avec 0,1 µm d'écart sur
 * 4 m, donc de l'autre côté de 180°), façade haute à trois traits (10, 20 ou 30 cm), deux pignons, un refend, une cloison.
 */
function dxfSixMurs() {
  const e = [];
  const ligne = (x1, y1, x2, y2) => e.push("0", "LINE", "8", "A-MUR", "10", x1, "20", y1, "11", x2, "21", y2);
  for (const y of [0, 200]) { ligne(4000, y, 0, y + 0.0001); ligne(5000, y, 10000, y); }
  for (const y of [7700, 7900, 8000]) ligne(0, y, 10000, y);
  for (const x of [0, 200, 9800, 10000]) ligne(x, 200, x, 7700);
  for (const x of [6000, 6150]) ligne(x, 200, x, 7700);
  for (const y of [4000, 4100]) ligne(200, y, 6000, y);
  e.push("0", "TEXT", "8", "A-TEXTE-DESIGNATION-DES-LOCAUX", "10", 3000, "20", 2000, "1", "Séjour");
  return ["0", "SECTION", "2", "HEADER", "9", "$INSUNITS", "70", 4, "0", "ENDSEC", "0", "SECTION", "2", "ENTITIES", ...e, "0", "ENDSEC", "0", "EOF"].join("\n");
}

const TEXTES = {
  fr: { unCoche: "Calques : 1 coché sur 2", aChoisir: /épaisseur à choisir/, epaisseur: "épaisseur", epaisseurs: ["10,0 cm", "20,0 cm", "30,0 cm"] },
  en: { unCoche: "Layers: 1 of 2 checked", aChoisir: /thickness to choose/, epaisseur: "thickness", epaisseurs: ["10.0 cm", "20.0 cm", "30.0 cm"] },
};
/** Ouvre la Planche de la recette, puis Importer > Murs depuis un DXF… ; rend le panneau. */
async function ouvrirPanneau(p) {
  await p.goto(`${base}/sandbox`);
  await p.waitForFunction(() => !!window.fadiPlanche);
  await p.locator("[data-planche-menu-ouvrir]").click();
  await p.locator("[data-planche-menu-item='ouvrir']").click();
  await p.locator(`[data-planche-ouvrir-compte='${id}']`).or(p.locator(`[data-planche-ouvrir='${id}']`)).first().click();
  await p.waitForFunction((x) => !!window.fadiPlanche?.modele().definitions[x], Object.keys(fixture.modele.definitions)[0]);
  await p.locator("[data-planche-menu-ouvrir]").click();
  await p.locator("[data-planche-menu-item='importer']").click();
  await p.locator("[data-planche-importer='murs-dxf']").click();
  const panneau = p.locator("[data-planche-murs-dxf]");
  await panneau.waitFor();
  return panneau;
}
/** Appartement de six murs à une largeur : calques, cotes au doigt, chaque mur en cours visible, épaisseur choisie montrée. */
async function essaiSixMurs(p, panneau, largeur, hauteur, langue) {
  const T = TEXTES[langue];
  await p.setViewportSize({ width: largeur, height: hauteur });
  // Plier une section retire son repère de la liste : toujours la première encore ouverte.
  const ouvertes = panneau.locator("details[open] > summary");
  while (await ouvertes.count()) await ouvertes.first().click();
  await panneau.locator("input[type=file]").setInputFiles({ name: `six-murs-${largeur}.dxf`, mimeType: "application/dxf", buffer: Buffer.from(dxfSixMurs()) });
  await panneau.locator("[data-planche-murs-dxf-nom]").filter({ hasText: `six-murs-${largeur}.dxf · mm` }).waitFor();
  const calques = panneau.locator("[data-planche-murs-dxf-section='calques'] summary");
  await calques.click();
  // Une ligne par calque : case à gauche, nom au milieu, nombre à droite, à la même hauteur.
  const lignes = await panneau.locator("label.planche-murs-dxf-calque").evaluateAll((l) => l.map((x) => [...x.children].map((y) => { const r = y.getBoundingClientRect(); return { g: r.left, d: r.right, m: (r.top + r.bottom) / 2, l: r.width }; })));
  assert.equal(lignes.length, 2);
  for (const [c, nom, nb] of lignes) assert.ok(c.d <= nom.g && nom.d <= nb.g && Math.abs(c.m - nom.m) < 2 && Math.abs(nb.m - nom.m) < 2 && c.l < 30 && nom.l > 120, `${langue} ${largeur} : calque mal aligné ${JSON.stringify([c, nom, nb])}`);
  await panneau.locator("[data-planche-murs-dxf-calque='A-MUR']").check();
  assert.equal((await calques.innerText()).trim(), T.unCoche);
  // Titre dans l'alignement du contenu, icône blanche sur le bouton principal.
  const gauche = (x) => x.evaluate((e) => { const r = document.createRange(); r.selectNodeContents(e); return r.getBoundingClientRect().left; });
  const ecart = (await gauche(p.locator("[data-planche-panneau='murs-dxf'] .canevas-panneau-tete h3"))) - (await panneau.locator("[data-planche-murs-dxf-fichier]").evaluate((e) => e.getBoundingClientRect().left));
  assert.ok(Math.abs(ecart) < 1.5, `${langue} ${largeur} : titre décalé de ${ecart} px`);
  assert.equal(await panneau.locator("[data-planche-murs-dxf-chercher] .sandbox-picto").evaluate((e) => getComputedStyle(e).color), "rgb(255, 255, 255)");
  await p.screenshot({ path: `${out}/${langue}-${largeur}-calques.png` });
  await calques.click();
  await panneau.locator("[data-planche-murs-dxf-chercher]").click();
  // La façade basse est un seul mur avec sa baie, malgré ses deux tronçons de sens opposés.
  await panneau.locator("[data-planche-murs-dxf-propositions='6']").waitFor();
  if (largeur < 760) {
    // Au doigt : boutons, champs, listes et titres de sections d'au moins 44 px, sections dépliées.
    const pliees = panneau.locator("details:not([open]) > summary");
    while (await pliees.count()) await pliees.first().click();
    const petits = await panneau.locator("button, summary, select, input:not([type=checkbox]):not([type=file])").evaluateAll((l) => l.filter((e) => e.getClientRects().length > 0 && e.getBoundingClientRect().height < 43.9).map((e) => `${e.tagName} ${e.textContent} ${e.getBoundingClientRect().height}`));
    assert.deepEqual(petits, []);
    await p.screenshot({ path: `${out}/${langue}-${largeur}-champs.png` });
    while (await ouvertes.count()) await ouvertes.first().click();
  }
  const courante = panneau.locator("[data-planche-murs-dxf-courante]");
  const canevas = p.locator("[data-planche-vue] canvas").first();
  const vus = [];
  for (let i = 0; i < 6; i++) {
    await p.waitForTimeout(150);
    const mur = await courante.evaluate((x) => ({ id: x.dataset.plancheMursDxfCourante, texte: x.textContent, points: x.dataset.plancheMursDxfAxe.split(" ").map(Number) }));
    const bo = await canevas.boundingBox();
    const [ax, ay, bx, by, z] = mur.points;
    const visible = [];
    for (const t of [0, 0.25, 0.5, 0.75, 1]) {
      const e = await p.evaluate((c) => window.fadiPlanche.versEcran(c), { x: ax + (bx - ax) * t, y: ay + (by - ay) * t, z });
      visible.push(!!e && (await canevas.evaluate((cv, q) => document.elementFromPoint(q.x, q.y) === cv, { x: bo.x + e.x, y: bo.y + e.y })));
    }
    vus.push({ id: mur.id, visible: visible.every(Boolean) });
    const choix = panneau.locator("[data-planche-murs-dxf-epaisseur]");
    if (await choix.count()) {
      // Trois traits : rien n'est annoncé avant le choix ; ensuite l'épaisseur et l'axe montrés sont ceux choisis.
      assert.match(mur.texte, T.aChoisir);
      assert.deepEqual((await choix.locator("option").allInnerTexts()).slice(1), T.epaisseurs);
      const axes = [7.95, 7.8, 7.85];
      for (const [k, label] of T.epaisseurs.entries()) {
        await choix.selectOption({ label });
        await courante.filter({ hasText: `${T.epaisseur} ${label}` }).waitFor();
        assert.ok(Math.abs(Number((await courante.getAttribute("data-planche-murs-dxf-axe")).split(" ")[1]) - axes[k]) < 1e-6, `axe de ${label}`);
        await panneau.locator("[data-planche-murs-dxf-accepter]").scrollIntoViewIfNeeded();
        await p.screenshot({ path: `${out}/${langue}-${largeur}-epaisseur-${label.slice(0, 2)}.png` });
      }
    }
    if (await courante.locator("[data-planche-murs-dxf-baie]").count()) await p.screenshot({ path: `${out}/${langue}-${largeur}-mur-en-cours.png` });
    await panneau.locator("[data-planche-murs-dxf-suivante]").click();
  }
  assert.equal(new Set(vus.map((v) => v.id)).size, 6);
  assert.ok(vus.every((v) => v.visible), `${langue} ${largeur} : mur en cours caché ${JSON.stringify(vus)}`);
}

const navigateur = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
try {
  const ctx = await navigateur.newContext({ viewport: { width: 1440, height: 960 }, locale: "fr-CH" });
  const p = await ctx.newPage(), erreurs = [];
  p.on("pageerror", (x) => erreurs.push(x.message));
  await inscrireDansLaPage(p, `murs-dxf-${Date.now()}@example.com`, randomBytes(18).toString("hex") + "A9!", base);
  await p.waitForURL(/\/(accueil|projets)$/);
  const r = await ctx.request.put(`${base}/sandbox/planches/${id}`, { data: { nom: "Murs depuis un DXF", modele: vide, versionBase: 0, operations: [] } });
  assert(r.ok(), `${r.status()} ${await r.text()}`);
  const murs = () => p.evaluate(() => Object.values(window.fadiPlanche.modele().annotations?.murs ?? {}));

  const panneau = await ouvrirPanneau(p);
  await panneau.locator("input[type=file]").setInputFiles({ name: "plan-rdc.dxf", mimeType: "application/dxf", buffer: Buffer.from(dxf()) });
  await panneau.locator("[data-planche-murs-dxf-nom]").filter({ hasText: "plan-rdc.dxf · mm" }).waitFor();

  // Rien n'est coché : la recherche est bloquée avec son motif. Une ligne par calque : case, nom entier, nombre.
  assert.equal(await panneau.locator("[data-planche-murs-dxf-chercher]").isDisabled(), true);
  await panneau.locator("[data-planche-murs-dxf-section='calques'] summary").click();
  const ligneMur = panneau.locator("label.planche-murs-dxf-calque").filter({ has: p.locator("[data-planche-murs-dxf-calque='A-MUR']") });
  await ligneMur.filter({ hasText: "A-MUR" }).waitFor();
  assert.equal((await ligneMur.locator(".planche-murs-dxf-calque-nombre").innerText()).trim(), "11");
  await panneau.locator("[data-planche-murs-dxf-calque='A-MUR']").check();
  await panneau.locator("[data-planche-murs-dxf-ignorees]").filter({ hasText: "arcs 1" }).waitFor();
  // L'écart et la largeur maximale d'une baie s'ouvrent vides (réglages de recherche, non devinés) et bloquent.
  await panneau.locator("[data-planche-murs-dxf-section='recherche'] summary").click();
  assert.equal(await panneau.locator("[data-planche-murs-dxf-saisie='ecart']").inputValue(), "");
  assert.equal(await panneau.locator("[data-planche-murs-dxf-saisie='baieMax']").inputValue(), "");
  await panneau.locator("[data-planche-murs-dxf-saisie='ecart']").fill("5");
  assert.equal(await panneau.locator("[data-planche-murs-dxf-chercher]").isDisabled(), true);
  await panneau.locator("[data-planche-murs-dxf-saisie='baieMax']").fill("1,5");
  await panneau.locator("[data-planche-murs-dxf-chercher]").click();
  await panneau.locator("[data-planche-murs-dxf-propositions]").waitFor();
  const proposes = Number(await panneau.locator("[data-planche-murs-dxf-propositions]").getAttribute("data-planche-murs-dxf-propositions"));
  assert.equal(proposes, 3);
  // L'arc qui qualifie la porte n'est plus compté « ignoré ».
  await panneau.locator("[data-planche-murs-dxf-ignorees]").filter({ hasText: "arcs 0" }).waitFor();

  // La porte n'est pas forcément la première proposition : on la cherche avec « suivante ».
  const porte = panneau.locator("[data-planche-murs-dxf-courante] [data-planche-murs-dxf-baie='porte']");
  for (let i = 0; i < proposes && !(await porte.count()); i++) await panneau.locator("[data-planche-murs-dxf-suivante]").click();
  await porte.waitFor();
  assert.notEqual(await porte.getAttribute("data-planche-murs-dxf-sens"), "non-evalue", "le sens de la porte est lu sur l'arc");
  await p.screenshot({ path: `${out}/bureau-propositions.png` });

  // Hauteur vide : Accepter bloqué avec son motif. Sans fenêtre, l'allège n'est pas demandée.
  assert.equal(await panneau.locator("[data-planche-murs-dxf-accepter]").isDisabled(), true);
  await panneau.locator("[data-planche-murs-dxf-motif-pose]").waitFor();
  await panneau.locator("[data-planche-murs-dxf-section='pose'] summary").click();
  await panneau.locator("[data-planche-murs-dxf-saisie='hauteur']").fill("2,6");
  await panneau.locator("[data-planche-murs-dxf-saisie='baieHauteur']").fill("2,1");
  assert.equal(await panneau.locator("[data-planche-murs-dxf-saisie='baieAllege']").inputValue(), "");
  assert.equal(await panneau.locator("[data-planche-murs-dxf-motif-pose]").count(), 0);
  const avant = (await murs()).length;
  await panneau.locator("[data-planche-murs-dxf-accepter]").click();
  await p.waitForFunction((n) => Object.keys(window.fadiPlanche.modele().annotations?.murs ?? {}).length === n + 1, avant);
  assert.ok((await murs()).some((m) => m.provenance === "dxf"), "le mur accepté garde « proposé depuis un DXF »");

  // Ctrl+Z juste après « Accepter » (le focus est sur le bouton) : le mur est annulé, la saisie garde sa valeur.
  await p.keyboard.press("Control+z");
  await p.waitForFunction((n) => Object.keys(window.fadiPlanche.modele().annotations?.murs ?? {}).length === n, avant);
  await panneau.locator("[data-planche-murs-dxf-compte]").filter({ hasText: "acceptées : 0" }).waitFor();
  assert.equal(await panneau.locator("[data-planche-murs-dxf-saisie='hauteur']").inputValue(), "2,6");

  // Accepter les restantes : un seul pas.
  await panneau.locator("[data-planche-murs-dxf-restantes]").click();
  await p.waitForFunction((n) => Object.keys(window.fadiPlanche.modele().annotations?.murs ?? {}).length === n + 3, avant);
  await p.keyboard.press("Control+z");
  await p.waitForFunction((n) => Object.keys(window.fadiPlanche.modele().annotations?.murs ?? {}).length === n, avant);

  // Appartement de six murs, au bureau puis au téléphone : chaque mur en cours se voit en entier.
  await essaiSixMurs(p, panneau, 1280, 800, "fr");
  await essaiSixMurs(p, panneau, 390, 844, "fr");
  const h = await panneau.locator("[data-planche-murs-dxf-accepter]").evaluate((b) => b.getBoundingClientRect().height);
  assert.ok(h >= 44, `bouton Accepter de ${h} px`);
  await panneau.locator("[data-planche-murs-dxf-restantes]").click();
  await panneau.locator("[data-planche-murs-dxf-confirmer]").waitFor();
  await p.screenshot({ path: `${out}/telephone-confirmer.png` });
  await panneau.locator("[data-planche-murs-dxf-confirmer-non]").click();
  assert.equal((await murs()).length, avant);
  // En anglais, aux deux largeurs. Une seule page à la fois sur la même Planche.
  await p.close();
  const pe = await ctx.newPage();
  pe.on("pageerror", (x) => erreurs.push(x.message));
  await pe.addInitScript(() => localStorage.setItem("fadi.langue", "en"));
  const anglais = await ouvrirPanneau(pe);
  await anglais.locator("input[type=file]").setInputFiles({ name: "plan.dxf", mimeType: "application/dxf", buffer: Buffer.from(dxf()) });
  await anglais.locator("[data-planche-murs-dxf-section='recherche'] summary").click();
  await anglais.locator("[data-planche-murs-dxf-saisie='ecart']").fill("5");
  await anglais.locator("[data-planche-murs-dxf-saisie='baieMax']").fill("1.5");
  await essaiSixMurs(pe, anglais, 1280, 800, "en");
  await essaiSixMurs(pe, anglais, 390, 844, "en");
  assert.deepEqual(erreurs, []);
  console.log("Murs depuis un DXF, en français et en anglais : calques en liste, largeur de baie bloquante, porte cherchée et son sens, allège non demandée, Ctrl+Z après Accepter, restantes, six murs sur six visibles à 1280 et 390 px, épaisseur choisie montrée.");
} finally {
  await navigateur.close();
}
