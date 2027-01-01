/**
 * B21 (F5-008) · Navigateur de la Planche sur un très gros arbre, comme après un import 3D (données synthétiques sous un
 * compte de recette : 3 000 pièces à la racine et 30 sous-ensembles de 40 pièces, une seule définition partagée).
 * Mesure l'ouverture (F2 jusqu'au champ de nom, plus longue tâche) et vérifie : premières lignes tout de suite, le reste
 * peu à peu jusqu'au total ; la recherche compte tout l'arbre ; une ligne choisie loin dans l'arbre est rendue et visible.
 *   BASE_URL=http://localhost:3001 node apps/web/e2e/planche-navigateur-gros-arbre.mjs
 * MESURE_SEULE=oui : seulement la mesure (pour comparer avec une version sans affichage peu à peu).
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { tsImport } from "tsx/esm/api";
import { inscrireAvecContexte } from "./lib-inscription.mjs";

const base = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const sortie = process.env.OUT ?? "atelier-captures/planche-navigateur-gros-arbre";
const mesureSeule = process.env.MESURE_SEULE === "oui";
mkdirSync(sortie, { recursive: true });
const M = await tsImport("@parcours/sandbox-planche-model", import.meta.url);
const v = M.v3;
const RACINE = 3000, SOUS_ENSEMBLES = 30, PAR_SOUS_ENSEMBLE = 40;

const m0 = M.ajouterRectangle(M.modeleVide(), v(0, 0, 0), v(0.2, 0, 0), v(0, 0.2, 0)).modele;
const piece = M.grouper(m0, [...Object.keys(m0.racine.faces), ...Object.keys(m0.racine.aretes)], { nom: "Pièce", genre: "composant" });
const brut = JSON.parse(JSON.stringify(piece.modele));
const defPiece = brut.racine.occurrences[piece.occurrence].definition;
let n = 0;
const id = (p) => `${p}${++n}`;
const occ = (definition, nom, x, y) => { const o = { id: id("o"), definition, nom, transformation: [1, 0, 0, x, 0, 1, 0, y, 0, 0, 1, 0, 0, 0, 0, 1] }; return [o.id, o]; };
const contenuVide = () => ({ ...JSON.parse(JSON.stringify({ ...brut.racine, occurrences: {} })), sommets: {}, aretes: {}, faces: {} });
const racine = contenuVide();
const occurrences = [];
for (let i = 0; i < RACINE; i++) occurrences.push(occ(defPiece, `Pièce ${i + 1}`, (i % 60) * 0.3, Math.floor(i / 60) * 0.3));
for (let s = 0; s < SOUS_ENSEMBLES; s++) {
  const def = { id: id("d"), nom: `Sous-ensemble ${s + 1}`, genre: "groupe", contenu: contenuVide() };
  for (let j = 0; j < PAR_SOUS_ENSEMBLE; j++) { const [k, o] = occ(defPiece, `Pièce ${s + 1}.${j + 1}`, j * 0.3, 0); def.contenu.occurrences[k] = o; }
  brut.definitions[def.id] = def;
  occurrences.push(occ(def.id, def.nom, 20 + s, 0));
}
racine.occurrences = Object.fromEntries(occurrences);
brut.racine = racine;
brut.prochainId = n + 10_000;
const modele = M.lireModelePlanche(brut);
assert.ok(modele, "modèle synthétique lisible");
const TOTAL = RACINE + SOUS_ENSEMBLES;
const derniere = occurrences[RACINE - 1][0];
// Toute dernière ligne de l'arbre : elle arrive avec la dernière tranche.
const bout = occurrences[TOTAL - 1][0];
// Vraie visibilité : la ligne est dans chaque zone défilante qui la contient, pas seulement dans la page.
const visibleDansLaZone = (cle) => {
  const el = document.querySelector(`[data-planche-navigateur-objet='${cle}']`);
  if (!el) return false;
  const r = el.getBoundingClientRect();
  for (let p = el.parentElement; p; p = p.parentElement) {
    if (!/auto|scroll|hidden/.test(getComputedStyle(p).overflowY)) continue;
    const z = p.getBoundingClientRect();
    if (r.top < z.top - 1 || r.bottom > z.bottom + 1) return false;
  }
  return r.height > 0 && r.top >= 0 && r.bottom <= window.innerHeight;
};

const navigateur = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
const c = await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: "fr-CH" });
const erreurs = [];
const check = (nom, ok, detail = "") => { assert.ok(ok, `${nom} ${detail}`); console.log(`✓ ${nom}`); };
try {
  const planche = `recette-b21-${randomUUID().slice(0, 8)}`;
  const compte = await inscrireAvecContexte(c.request, base, { email: `recette-b21-${randomUUID()}@example.com`, password: randomUUID() });
  assert.equal(compte.status, 201);
  const r = await c.request.put(`${base}/sandbox/planches/${planche}`, { headers: { origin: base }, data: { nom: "Témoin B21", modele, versionBase: 0, operations: [] } });
  assert.equal(r.status(), 200, await r.text());
  const ouvrirPlanche = async (page) => {
    page.setDefaultTimeout(60000);
    page.on("pageerror", (e) => erreurs.push(e.message));
    await page.goto(`${base}/sandbox?planche=${planche}`);
    await page.locator("[data-planche-vue] canvas").first().waitFor();
    await page.waitForFunction((k) => !!window.fadiPlanche?.modele().racine.occurrences[k], derniere);
    // Le dessin est chargé ; son premier affichage est fini quand le navigateur redevient libre.
    await page.evaluate(() => new Promise((fin) => requestIdleCallback(() => fin())));
  };
  const page = await c.newPage();
  await ouvrirPlanche(page);
  const vue = page.locator("[data-planche-vue]");

  // Mesure : F2 sur une pièce du début ouvre le Navigateur avec son champ de nom ; plus longue tâche pendant l'ouverture.
  await page.evaluate(() => {
    window.__b21 = [];
    window.__b21Observateur = new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__b21.push(e.duration); });
    window.__b21Observateur.observe({ type: "longtask" });
  });
  const premiere = occurrences[0][0];
  await page.evaluate((k) => window.fadiPlanche.choisir([k]), premiere);
  await page.waitForFunction((k) => JSON.stringify(window.fadiPlanche.selection()) === JSON.stringify([k]), premiere, { timeout: 10000 })
    .catch(async (e) => { console.log("sélection lue :", await page.evaluate(() => JSON.stringify(window.fadiPlanche.selection()))); throw e; });
  await vue.focus();
  const t0 = Date.now();
  await page.keyboard.press("F2");
  await page.locator("[data-planche-navigateur-nom]").waitFor({ timeout: 300000 }).catch(async (e) => { await page.screenshot({ path: `${sortie}/b21-echec-f2.png` }); throw e; });
  const ouverture = Date.now() - t0;
  const lignesOuverture = await page.locator("[data-planche-navigateur-objet]").count();
  await page.locator("[data-planche-navigateur-nom]").press("Escape");
  await page.waitForFunction((t) => document.querySelectorAll("[data-planche-navigateur-objet]").length === t, TOTAL, { timeout: 120000 });
  const complet = Date.now() - t0;
  const taches = await page.evaluate(() => [...window.__b21, ...window.__b21Observateur.takeRecords().map((e) => e.duration)]);
  const plusLongue = Math.round(Math.max(0, ...taches));
  console.log(`MESURE B21 : ouverture ${ouverture} ms (${lignesOuverture} lignes rendues), arbre entier ${complet} ms, plus longue tâche ${plusLongue} ms (${taches.length} tâches longues)`);
  if (mesureSeule) { console.log("MESURE_SEULE : vérifications sautées."); }
  else {
    check(`ouverture : premières lignes seulement (${lignesOuverture} sur ${TOTAL})`, lignesOuverture < TOTAL && lignesOuverture > 0);
    check("le reste vient peu à peu jusqu'au total, la note de progression s'efface",
      (await page.locator("[data-planche-navigateur-progression]").count()) === 0 && (await page.locator("[role=tree][aria-busy]").count()) === 0);
    const panneau = page.locator("[data-planche-navigateur]");
    const recherche = panneau.getByRole("textbox", { name: "Rechercher un objet…" });

    // Recherche : le compte porte sur tout l'arbre, y compris ce qui n'est pas encore rendu.
    await recherche.fill("piece");
    const statut = panneau.locator("span[role=status]");
    await statut.waitFor();
    const attendu = RACINE + SOUS_ENSEMBLES * PAR_SOUS_ENSEMBLE;
    check(`recherche « piece » : ${attendu} résultats comptés sur tout l'arbre`, (await statut.textContent()).includes(String(attendu)), await statut.textContent());
    const rendues = await page.locator("[data-planche-navigateur-objet]").count();
    check("après la recherche, l'affichage reprend par tranches", rendues < attendu + SOUS_ENSEMBLES, String(rendues));
    await recherche.fill("Pièce 3000");
    const exacte = page.locator(`[data-planche-navigateur-objet='${derniere}']`);
    await exacte.waitFor();
    check("recherche d'une pièce loin dans l'arbre : trouvée", (await exacte.count()) === 1);
    await recherche.fill("");

    // Sélection depuis la vue d'une ligne pas encore rendue : elle est rendue tout de suite, choisie et visible.
    await page.evaluate((k) => window.fadiPlanche.choisir([k]), derniere);
    const ligne = page.locator(`[data-planche-navigateur-objet='${derniere}']`);
    await ligne.waitFor();
    const enCours = (await page.locator("[data-planche-navigateur-progression]").count()) === 1;
    check("la dernière pièce choisie est rendue et marquée choisie", (await ligne.getAttribute("aria-selected")) === "true");
    await page.waitForFunction(visibleDansLaZone, derniere, { timeout: 10000 });
    check("et visible dans la zone défilée du Navigateur", true);
    console.log(`  (affichage encore en cours au moment de la sélection : ${enCours ? "oui" : "non"})`);
    await ligne.locator(".planche-ligne-choix").click();
    check("un clic sur la ligne garde la sélection", await page.evaluate((k) => JSON.stringify(window.fadiPlanche.selection()) === JSON.stringify([k]), derniere));
    await page.screenshot({ path: `${sortie}/b21-1440-navigateur.png` });

    // Page neuve : F2 sur la dernière pièce, pas encore rendue à l'ouverture, met son champ de nom en place tout de suite.
    {
      const p = await c.newPage();
      await ouvrirPlanche(p);
      await p.evaluate((k) => window.fadiPlanche.choisir([k]), derniere);
      await p.locator("[data-planche-vue]").focus();
      await p.keyboard.press("F2");
      const champ = p.locator(`[data-planche-navigateur-objet='${derniere}'] [data-planche-navigateur-nom]`);
      await champ.waitFor();
      await champ.evaluate((e) => e.scrollIntoView({ block: "center" }));
      const ecart = await p.locator("[data-planche-navigateur-ecart]").first().textContent().catch(() => "");
      const encore = (await p.locator("[data-planche-navigateur-progression]").count()) === 1;
      check(`F2 sur la dernière pièce pendant l'affichage peu à peu : son champ de nom est en place, après « ${ecart} »`,
        encore && /^\d[\d\u202f]* lignes à venir$/.test(ecart));
      await p.waitForFunction(visibleDansLaZone, derniere, { timeout: 10000 });
      check("et visible dans la zone défilée", true);
      await p.screenshot({ path: `${sortie}/b21-1440-fr-renommer-loin.png` });
      await champ.press("Escape");
      await p.close();
    }

    // Page neuve : la toute dernière ligne, choisie pendant le remplissage, ne bouge pas jusqu'à l'arbre entier compris.
    {
      const p = await c.newPage();
      await ouvrirPlanche(p);
      await p.evaluate((k) => window.fadiPlanche.choisir([k]), bout);
      await p.locator("[data-planche-vue]").focus();
      await p.keyboard.press("F2");
      await p.locator(`[data-planche-navigateur-objet='${bout}'] [data-planche-navigateur-nom]`).waitFor();
      const suivi = await p.evaluate(({ cle, total }) => new Promise((fin) => {
        const releve = { debut: 0, positions: [] };
        const compter = () => document.querySelectorAll("[data-planche-navigateur-objet]").length;
        document.querySelector(`[data-planche-navigateur-objet='${cle}']`).scrollIntoView({ block: "center" });
        releve.debut = compter();
        let entier = 0;
        const image = () => {
          releve.positions.push(document.querySelector(`[data-planche-navigateur-objet='${cle}']`)?.getBoundingClientRect().top ?? null);
          // Deux images après la dernière tranche : un saut tardif se verrait encore.
          if (compter() === total) entier++;
          if (entier > 2) fin(releve); else requestAnimationFrame(image);
        };
        requestAnimationFrame(image);
      }), { cle: bout, total: TOTAL });
      const ys = suivi.positions.map((y) => (y === null ? NaN : y));
      const ecartMax = Math.max(...ys) - Math.min(...ys);
      check(`la dernière ligne est suivie pendant le remplissage (${suivi.debut} lignes au départ, ${ys.length} images)`, suivi.debut < TOTAL);
      check(`elle reste à sa place jusqu'à l'arbre entier (écart ${ecartMax.toFixed(1)} px)`, ecartMax < 4);
      check("et visible dans la zone défilée à la fin", await p.evaluate(visibleDansLaZone, bout));
      await p.close();
    }

    // Captures de la note de progression (visa) : 1280 et 390, français et anglais, prises à l'ouverture.
    for (const langue of ["fr", "en"]) for (const largeur of [1280, 390]) {
      const p = await c.newPage({ viewport: { width: largeur, height: largeur < 500 ? 844 : 800 } });
      await p.addInitScript((l) => localStorage.setItem("fadi.langue", l), langue);
      await p.setViewportSize({ width: largeur, height: largeur < 500 ? 844 : 800 });
      await ouvrirPlanche(p);
      await p.evaluate((k) => window.fadiPlanche.choisir([k]), premiere);
      await p.locator("[data-planche-vue]").focus();
      await p.keyboard.press("F2");
      const note = p.locator("[data-planche-navigateur-progression]");
      await note.waitFor();
      const texte = await note.textContent();
      check(`note de progression ${langue} ${largeur} : ${texte}`, langue === "fr" ? /peu à peu : [\d\u202f\u00a0 ]+ lignes sur 3\u202f030\./.test(texte) : /bit by bit: [\d,]+ of 3,030 rows\./.test(texte));
      const tete = p.locator("[data-planche-panneau='navigateur'] .canevas-panneau-tete");
      const [bt, bf] = [await tete.boundingBox(), await tete.locator(".canevas-fermer").boundingBox()];
      check(`en-tête ${langue} ${largeur} : croix au bord droit, titre décollé du bord gauche`, Math.abs(bt.x + bt.width - (bf.x + bf.width)) < 2
        && (await tete.locator("h3").boundingBox()).x - bt.x >= 6);
      // La note se récrit à chaque paquet de lignes : défiler en une seule étape, sans attendre une note immobile.
      await note.evaluate((n) => n.scrollIntoView({ block: "nearest" }));
      await p.screenshot({ path: `${sortie}/b21-${largeur}-${langue}-progression.png` });
      await p.close();
    }
  }
  check("aucune erreur de page", erreurs.length === 0, erreurs.join(" | "));
} finally {
  await navigateur.close();
}
