/**
 * Recette « gabarits de l'unité de vie » (cas 4, C3.5c), sur l'API réelle et la vraie Planche.
 *
 * Cinq locaux : un grand, une cuisine avec un plan de travail, une chambre avec un lit, un local étroit, un local avec un
 * objet sans classe. Tout est « non évalué » au départ ; dimensions et sources d'essai saisies, les résultats disent « tient »
 * ou « ne tient pas », dans le panneau, dans la vue et dans le CSV. Rien ne change dans le dessin.
 *
 *   BASE_URL=http://localhost:3001 API_LOG=api.log NODE_OPTIONS=--import=tsx node apps/web/e2e/planche-gabarits.mjs
 *   QUATRE_VUES=1 : 390 et 1280 px, en français et en anglais.
 */
import assert from "node:assert/strict";
import { mkdirSync, readFileSync } from "node:fs";
import { chromium } from "playwright";
import { ajouterRectangle, boiteOccurrence, creerLocal, deplacer, grouper, modeleVide, modifierDefinition, pousserTirer, v3 } from "@parcours/sandbox-planche-model";
import { inscrireAvecContexte } from "./lib-inscription.mjs";

const BASE = process.env.BASE_URL ?? "http://localhost:3001";
const OUT = process.env.OUT ?? "atelier-captures/planche-gabarits";
mkdirSync(OUT, { recursive: true });
const TEXTES = {
  fr: { vide: "Aucun local désigné", dimension: /Cercle : non évalué, dimension à saisir/, source: /source à saisir/, resume: "5 locaux, 2 à revoir, 1 non évalué",
    sejour: "Cercle : tient, marge 2,60 m", chambre: /À gauche du lit : ne tient pas, 0,42 m au plus/, pied: /Au pied du lit : tient/, wc: /Cercle : ne tient pas, 1,1(6|59) m au plus/, inconnu: /un objet posé au sol n’a pas de classe · Coffre/,
    reserve: /débattement des portes/, csv: /Non contrôlés : débattement/ },
  en: { vide: "No room designated", dimension: /Circle: not assessed, dimension to enter/, source: /source to enter/, resume: "5 rooms, 2 to review, 1 not assessed",
    sejour: "Circle: fits, 2.60 m to spare", chambre: /Left of the bed: does not fit, 0\.42 m at most/, pied: /Foot of the bed: fits/, wc: /Circle: does not fit, 1\.1(6|59) m at most/, inconnu: /an object standing on the floor has no class · Coffre/,
    reserve: /door swings/, csv: /Not checked: door swings/ },
};

function dessin() {
  let m = modeleVide();
  const nouvelle = (a, b) => Object.keys(b.racine.faces).find((f) => !a.racine.faces[f]);
  const local = (numero, nom, usage, [x, y, l, p]) => {
    const r = ajouterRectangle(m, v3(x, y, 0), v3(l, 0, 0), v3(0, p, 0)).modele;
    const c = creerLocal(r, nouvelle(m, r), { numero, nom, ...(usage ? { usage } : {}) });
    assert.ok(c.ok);
    m = c.modele;
  };
  const objet = (nom, classe, [x, y, l, p, h]) => {
    const r = ajouterRectangle(m, v3(x + 50, y, 20), v3(l, 0, 0), v3(0, p, 0)).modele;
    const s = pousserTirer(r, nouvelle(m, r), h).modele;
    const g = grouper(s, Object.keys(s.racine.faces).filter((f) => !m.racine.faces[f]));
    const d = deplacer(g.modele, [g.occurrence], v3(-50, 0, -boiteOccurrence(g.modele, g.occurrence).min.z)).modele;
    m = modifierDefinition(d, d.racine.occurrences[g.occurrence].definition, { nom, ...(classe ? { classeIfc: { classe } } : {}) }).modele;
  };
  local("101", "Séjour", "Séjour", [0, 3, 5, 4]);
  local("102", "Cuisine", "Cuisine", [6, 3, 2.4, 3]);
  local("103", "Chambre", "Chambre", [0, -1, 3.2, 3.4]);
  local("105", "WC", "WC", [4, -1, 1.16, 1.8]);
  local("106", "Réserve", "", [6, -1, 2, 2]);
  objet("Plan de travail", "IfcFurniture", [6, 5.4, 2.4, 0.6, 0.9]);
  objet("Lit", "IfcFurniture", [0.42, -1, 1.6, 2, 0.5]);
  objet("Coffre", null, [6.2, -0.8, 0.5, 0.5, 0.8]);
  return m;
}

const navigateur = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined, args: ["--enable-unsafe-swiftshader"] });
try {
  for (const [largeur, langue] of [[1280, "fr"], [390, "en"], ...(process.env.QUATRE_VUES ? [[1280, "en"], [390, "fr"]] : [])]) {
    const dit = TEXTES[langue], suffixe = `${largeur}-${langue}`, T = `${Date.now()}-${suffixe}`, cle = `gabarits-${T}`;
    const contexte = await navigateur.newContext({ serviceWorkers: "block", viewport: { width: largeur, height: 900 }, deviceScaleFactor: 2, acceptDownloads: true });
    await contexte.addInitScript((l) => localStorage.setItem("fadi.langue", l), langue);
    const r = await inscrireAvecContexte(contexte.request, BASE, { email: `gabarits-${T}@example.test`, password: `${crypto.randomUUID()}-Aa1`, displayName: "Essai" });
    assert.equal(r.status, 201, JSON.stringify(r));
    const pose = await contexte.request.put(`${BASE}/sandbox/planches/${cle}`, { headers: { origin: BASE }, data: { nom: "Maison d'essai", modele: dessin(), versionBase: 0, operations: [] } });
    assert.ok(pose.ok(), await pose.text());

    const page = await contexte.newPage(), erreurs = [];
    page.on("pageerror", (e) => erreurs.push(e.message));
    await page.goto(`${BASE}/sandbox?planche=${cle}`);
    await page.waitForFunction(() => Object.keys(window.fadiPlanche?.modele().annotations?.locaux ?? {}).length === 5);
    const geometrie = () => page.evaluate(() => { 
      // L'ordre des clés dépend de la reconstruction du modèle : il ne dit rien du dessin.
      const trier = (_, v) => (v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v);
      const m = window.fadiPlanche.modele();
      return JSON.stringify([m.racine, m.definitions], trier);
    });
    const avant = await geometrie();
    const ouvrir = async () => {
      await page.locator("[data-planche-vue]").focus();
      for (const touche of ["Control+Shift+Space", "Shift+B", "0"]) await page.keyboard.press(touche);
      await page.locator(".c3-gabarits").waitFor();
    };
    const saisies = page.locator("[data-section-pliable='gabarits']"), locaux = page.locator("[data-section-pliable='gabarits-locaux']");
    const deplier = async (s) => { if (!(await s.getAttribute("open").then((x) => x !== null))) await s.locator("> summary").click(); };
    await ouvrir();
    // Pliées au départ, avec leur résumé.
    assert.equal(await locaux.getAttribute("open"), null);
    assert.equal((await page.locator("[data-c3-gabarits-resume]").innerText()).trim(), dit.vide);
    await deplier(locaux);
    assert.match(await page.locator("[data-c3-gabarits-reserve]").innerText(), dit.reserve);
    const lire = async (numero) => (await ligne(numero).innerText()).replaceAll("\u00a0", " ");
    const ligne = (numero) => page.locator(`[data-c3-gabarit-local='${numero}']`);
    for (const numero of ["101", "102", "103", "105", "106"]) {
      const choix = page.locator("[data-c3-gabarit-choix]");
      await choix.selectOption(await choix.locator("option", { hasText: `${numero} ·` }).getAttribute("value"));
      await page.locator("[data-c3-gabarit-designer]").click();
      await ligne(numero).waitFor();
      if (numero === "103") {
        const lit = page.locator("[data-c3-gabarit-lit]");
        assert.equal(await lit.locator("option").count(), 2);
        await lit.selectOption({ label: "Lit" });
      }
    }
    // Aucune dimension fournie : rien n'est évalué, rien n'est dessiné.
    assert.match(await ligne("101").innerText(), dit.dimension);
    assert.equal(await page.locator("[data-planche-marque-gabarit]").count(), 0);
    await deplier(saisies);
    const champs = (g) => page.locator(`[data-c3-gabarit='${g}'] input`);
    await champs("cercle").nth(0).fill("0");
    await champs("cercle").nth(0).press("Enter");
    await page.locator("[data-c3-gabarit='cercle'] [role=alert]").waitFor();
    await champs("cercle").nth(0).fill("1,4");
    await champs("cercle").nth(0).press("Enter");
    await page.waitForFunction((s) => new RegExp(s).test(document.querySelector("[data-c3-gabarit-local='101']").innerText), dit.source.source);
    await champs("cercle").nth(1).fill("Texte d'essai, art. 3");
    for (const [g, v] of [["lit-cote", "0,7"], ["lit-pied", "0,9"]]) {
      await champs(g).nth(0).fill(v);
      await champs(g).nth(1).fill("Texte d'essai, art. 3");
    }
    await champs("lit-pied").nth(1).press("Enter");
    await page.waitForFunction((s) => document.querySelector("[data-c3-gabarits-resume]").innerText.trim() === s, dit.resume);
    assert.ok((await lire("101")).includes(dit.sejour), await lire("101"));
    assert.match(await lire("103"), dit.chambre);
    assert.match(await lire("103"), dit.pied);
    assert.match(await lire("105"), dit.wc);
    assert.match(await ligne("106").innerText(), dit.inconnu);
    // Un local choisi se montre seul ; aucun choisi, tous. Le dernier désigné est choisi, et son objet sans classe interdit de juger.
    assert.equal(await page.locator("[data-planche-marque-gabarit]").count(), 0);
    await ligne("106").locator("button").click();
    // La vue dit la même chose que le panneau, en toutes lettres : quatre cercles et trois passages.
    const marques = await page.locator("[data-planche-marque-gabarit]").allInnerTexts();
    assert.equal(marques.length, 7, marques.join(" | "));
    assert.ok(marques.every((x) => /^(Tient|Ne tient pas|Fits|Does not fit)/.test(x)), marques.join(" | "));
    const debord = await page.evaluate(() => { const p = document.querySelector(".c3-gabarits"); return [p.scrollWidth - p.clientWidth, document.documentElement.scrollWidth - innerWidth]; });
    assert.ok(debord.every((x) => x <= 0), debord.join());
    await page.screenshot({ path: `${OUT}/panneau-${suffixe}.png` });

    const [fichier] = await Promise.all([page.waitForEvent("download"), page.locator("[data-c3-gabarits-csv]").click()]);
    const csv = readFileSync(await fichier.path(), "utf8");
    assert.match(csv, dit.csv);
    assert.equal(csv.trim().split("\r\n").length, 1 + 8 + 1);
    assert.match(csv, /105;WC;WC;[^;]+;1,4;Texte d'essai, art\. 3;1,1(6|59);/);

    await ligne("105").locator("button").click();
    await page.waitForFunction(() => document.querySelectorAll("[data-planche-marque-gabarit]").length === 1);
    await locaux.locator("[data-c3-gabarits-locaux]").evaluate((x) => x.scrollIntoView({ block: "start" }));
    // Au téléphone, le résultat a sa propre ligne : son en-tête, qui tomberait sous « Local », n'est pas montré.
    assert.equal(await page.locator("[data-c3-gabarits-locaux] thead th").last().isVisible(), largeur > 600);
    await page.screenshot({ path: `${OUT}/locaux-${suffixe}.png` });
    await page.locator("[data-c3-gabarit-aller]").click();
    await page.locator("[data-planche-marque-gabarit]").first().waitFor();
    if (largeur < 600) await page.locator(".c3-gabarits").waitFor({ state: "detached" });
    // L'étiquette du gabarit ne couvre ni le nom ni la surface d'un local.
    const couvre = await page.evaluate(() => {
      const boites = (s) => [...document.querySelectorAll(s)].map((e) => e.getBoundingClientRect()).filter((r) => r.width > 0);
      const locaux = boites(".planche-etiquette-local");
      return { locaux: locaux.length, couverts: boites("[data-planche-marque-gabarit]").filter((g) => locaux.some((l) => g.right > l.left && g.left < l.right && g.bottom > l.top && g.top < l.bottom)).length };
    });
    assert.ok(couvre.locaux > 0 && couvre.couverts === 0, JSON.stringify(couvre));
    await page.screenshot({ path: `${OUT}/vue-${suffixe}.png` });
    assert.ok((await geometrie()) === avant, "le dessin a changé");

    // Le panneau fermé retire les gabarits ; saisies et locaux désignés restent dans le projet.
    if (largeur >= 600) {
      await page.locator("[data-planche-vue]").focus();
      await page.keyboard.press("Control+z");
      await page.waitForFunction((s) => document.querySelector("[data-c3-gabarits-resume]").innerText.trim() !== s, dit.resume);
    }
    assert.deepEqual(erreurs, []);
    console.log(suffixe, "OK");
    await contexte.close();
  }
} finally {
  await navigateur.close();
}
