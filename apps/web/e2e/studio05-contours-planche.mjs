#!/usr/bin/env node
/**
 * Contours des variantes d'une étude de site insérés dans une Planche (STU-213), sur la vraie API et la vraie base, sans
 * réponse simulée : une étude qui compare trois variantes est publiée puis remise à une Planche du compte. Aperçu sans
 * calage puis calé, variante sans contour listée avec son motif, contour de la révision remise même si la zone a changé,
 * groupe verrouillé, place exacte dans le dessin enregistré, retour vers Studio 05 sans déverrouiller, annulation, seconde insertion annoncée, emplacement loin du
 * site à confirmer, étude refermée ; un autre compte ne lit rien ; aucune coordonnée ne sort. Joué en français à 390 px et en anglais à
 * 1280 px ; `ECRANS=tout` y ajoute les deux autres combinaisons (captures). Données fictives, au large.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/studio05-contours-planche \
 *     node apps/web/e2e/studio05-contours-planche.mjs
 */
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { appelant } from "./lib-envoi-mesures.mjs";
import { inscrireAvecContexte } from "./lib-inscription.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/studio05-contours-planche";
mkdirSync(OUT, { recursive: true });

const NOM = "Étude de site fictive";
const rectangle = (o, s, e, n) => [[o, s], [e, s], [e, n], [o, n], [o, s]];
const ETUDE = [rectangle(-28, 30, -27.999, 30.0008)];
// Les deux premières variantes partagent un côté.
const COMPACTE = [rectangle(-27.9998, 30.0002, -27.9995, 30.0005)];
const EN_L = [[[-27.9995, 30.0002], [-27.9992, 30.0002], [-27.9992, 30.0004], [-27.9993, 30.0004], [-27.9993, 30.0006], [-27.9995, 30.0006], [-27.9995, 30.0002]]];
const CALE = { latitude: 30.0003, longitude: -27.9996, nord: 30, nordStatut: "declaree" };

/** Place attendue dans le dessin, calculée ici sans le code de l'application : plan tangent WGS 84 à l'emplacement, tourné du nord. */
function attendu(e, [lon, lat]) {
  const r = Math.PI / 180, a = 6378137, e2 = 0.00669437999014, s = Math.sin(e.latitude * r), w = 1 - e2 * s * s;
  const est = (lon - e.longitude) * r * (a / Math.sqrt(w)) * Math.cos(e.latitude * r), nord = (lat - e.latitude) * r * (a * (1 - e2)) / w ** 1.5;
  return [est * Math.cos(e.nord * r) + nord * Math.sin(e.nord * r), nord * Math.cos(e.nord * r) - est * Math.sin(e.nord * r)];
}

const TEXTES = {
  fr: { groupe: (n) => `${NOM}, révision ${n}, `, pose: /2 contours posés dans/, deja: /est déjà dans le dessin/, motif: /son contour n’a pas été gardé/, loin: /^L’emplacement de cette Planche est à [\d\s]+\sm du centre/, second: "Insérer un second groupe", defaire: /l’annulation \(Ctrl\+Z\) le retire ensuite/ },
  en: { groupe: (n) => `${NOM}, revision ${n}, `, pose: /2 outlines placed in/, deja: /is already in the drawing/, motif: /outline was not kept/, loin: /^This Planche’s location is [\d,]+\sm from/, second: "Insert a second group", defaire: /undo \(Ctrl\+Z\) removes it afterwards/ },
};

const navigateur = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });

async function jouer(langue, largeur) {
  const T = TEXTES[langue];
  const essai = `${langue}-${largeur}-${randomUUID().slice(0, 8)}`;
  const anomalies = [];
  const compte = async (nom) => {
    const contexte = await navigateur.newContext({ viewport: { width: largeur, height: largeur < 600 ? 844 : 900 }, deviceScaleFactor: 2, serviceWorkers: "block" });
    assert.equal((await inscrireAvecContexte(contexte.request, BASE, { email: `${nom}-${essai}@example.test`, password: randomBytes(18).toString("hex") })).status, 201);
    await contexte.addInitScript((l) => localStorage.setItem("fadi.langue", l), langue);
    return { contexte, api: appelant({ request: contexte.request }, BASE) };
  };
  const auteur = await compte("auteur"), autre = await compte("autre");
  const { api } = auteur;
  const page = await auteur.contexte.newPage();
  // RALENTI=8 : processeur huit fois plus lent, comme une machine de CI chargée.
  if (process.env.RALENTI) await (await auteur.contexte.newCDPSession(page)).send("Emulation.setCPUThrottlingRate", { rate: Number(process.env.RALENTI) });
  page.on("pageerror", (e) => anomalies.push(e.message));
  page.on("response", (r) => { if (r.url().startsWith(BASE) && r.status() >= 400) anomalies.push(`${r.status()} ${r.request().method()} ${new URL(r.url()).pathname}`); });

  // --- L'étude : une zone d'étude et trois variantes ; la troisième est citée à une révision qui n'a jamais été gardée.
  const zone = async (nom, anneaux) => (await api("POST", "/geodata/api/zones", { nature: "zone", nom, geometrie: { type: "Polygon", coordinates: anneaux } }, 201)).id;
  const reviser = (id, revisionAttendue, est) => api("PUT", `/geodata/api/zones/${id}`, { revisionAttendue, geometrie: { type: "Polygon", coordinates: [rectangle(-27.9998, 30.0001, est, 30.0002)] } });
  const etudeZone = await zone("Zone fictive", ETUDE), [a, b, c] = [await zone("Compacte", COMPACTE), await zone("En L", EN_L), await zone("Ancienne", COMPACTE)];
  await reviser(c, 1, -27.9994);
  const site = await api("POST", "/sites/api/sites", { fiche: { nom: "Site fictif" } }, 201);
  const projet = await api("POST", "/projects", { code: "CTR-" + essai.slice(-6), name: "Projet fictif" }, 201);
  const variante = (id) => ({ scenario: { id, revision: "1" }, definition: { id, revision: "1" } });
  const etude = {
    configuration: {
      schema: "studio05-brouillon/1", cadre: { nom: NOM, territoire: "Exemple", question: "Question fictive ?", scenario: "A", phase: "Opportunité" }, revision: 0, references: [], poids: [0, 0, 0, 0],
      contraintes: true, mode: "Environnemental", vue: "Perspective", couleurs: { Bâti: "#c8c0b4", Végétation: "#a1b59a", Eau: "#b5d3d6", Voirie: "#e5e2db" }, recit: [],
    },
    sources: [], selectionContexte: { site: { id: site.id, revision: "1" }, zones: [{ role: "zone-etude", zone: { id: etudeZone, revision: "1" } }] },
    comparaison: { format: "studio.comparison-intent/2", variantes: [a, b, c].map(variante), criteres: [], contraintes: [], profils: [] },
  };
  const { id: etudeId } = await api("POST", "/studio05/api/studies", { creationId: randomUUID(), ...etude }, 201);
  await api("PUT", `/studio05/api/studies/${etudeId}/rattachement`, { projectId: projet.id });
  const { id: publication } = await api("POST", `/studio05/api/studies/${etudeId}/publications`, { requestId: randomUUID(), revision: 1, conclusion: null, limites: [] }, 201);
  // La première variante change après la publication : la Planche doit recevoir le contour de la révision remise.
  await reviser(a, 1, -27.9994);

  // --- La Planche, enregistrée par la page elle-même, puis la remise.
  const enregistree = (p) => p.locator(`[data-planche-brouillon][data-sauvegarde="enregistre"][data-serveur="enregistre"]`).waitFor({ state: "attached", timeout: 15_000 }).catch(async (e) => { await p.screenshot({ path: `${OUT}/echec.png` }); throw new Error(`${await p.locator("[data-planche-brouillon]").evaluate((x) => JSON.stringify(x.dataset))} ${e.message}`); });
  await page.goto(BASE + "/sandbox");
  await enregistree(page);
  const [{ id: planche }] = (await api("GET", "/sandbox/planches")).planches;
  const { id: remise } = await api("POST", `/studio05/api/studies/${etudeId}/publications/${publication}/remises`, { requestId: randomUUID(), producteur: "00", destination: planche }, 201);

  const dialogue = page.locator("[data-planche-contours]");
  const inserer = dialogue.locator("[data-planche-contours-inserer]");
  const reponses = [];
  page.on("response", async (r) => { if (r.url().includes("/contours?")) reponses.push(await r.text().catch(() => "")); });
  const ouvrir = async () => {
    await page.locator("[data-planche-menu-ouvrir]").click();
    await page.locator("[data-planche-menu-item='informations']").click();
    await page.locator(`[data-planche-info-action="contours-${remise}"]:not([disabled])`).click();
    await dialogue.locator("svg.planche-contours-apercu").waitFor();
  };
  const capture = async (nom) => {
    assert.ok(await page.evaluate(() => { const d = document.querySelector("[data-planche-contours]"); return !d || (d.scrollWidth <= d.clientWidth && d.getBoundingClientRect().right <= innerWidth); }), `${nom} : rien ne dépasse de côté`);
    await page.screenshot({ path: `${OUT}/${nom}-${langue}-${largeur}.png` });
  };
  /** La Planche telle que le serveur la garde ; `attendus` : attendre que ce nombre de groupes y soit enregistré. */
  const lirePlanche = async (attendus) => {
    for (let essais = 0; ; essais++) {
      await enregistree(page);
      const { modele } = await api("GET", `/sandbox/planches/${planche}`);
      const groupes = Object.values(modele.racine.occurrences).filter((o) => o.donnees?.["contours-etude"]);
      if (attendus === undefined || groupes.length === attendus || essais === 40) return { modele, groupes };
      await page.waitForTimeout(250);
    }
  };
  /**
   * Emplacement de la Planche, posé par l'API comme un autre appareil le ferait, puis pris par « Ouvrir une Planche » : la
   * page a déjà tout envoyé et reste ouverte. Rouvrir l'adresse `?planche=` renvoie le dessin d'ici au bout de 300 ms ; si
   * la liste du compte répond plus tard, l'écran demande de choisir entre les deux versions.
   */
  const placer = async (emplacement) => {
    await enregistree(page);
    const p = await api("GET", `/sandbox/planches/${planche}`);
    const reglages = { ...p.modele.annotations?.reglages, emplacement };
    await api("PUT", `/sandbox/planches/${planche}`, { nom: p.nom, versionBase: p.version, operations: [], modele: { ...p.modele, annotations: { guides: {}, cotes: {}, textes: {}, plansDeCoupe: {}, materiaux: {}, balises: {}, ...p.modele.annotations, reglages } } });
    // « Retour » des informations laisse le menu ouvert.
    await page.locator("[data-planche-menu-ouvrir][aria-expanded='false'], [data-planche-menu-item='ouvrir']").first().waitFor();
    if (!(await page.locator("[data-planche-menu-item='ouvrir']").isVisible())) await page.locator("[data-planche-menu-ouvrir]").click();
    await page.locator("[data-planche-menu-item='ouvrir']").click();
    await page.locator(`[data-planche-ouvrir='${planche}'] [data-planche-plus-recente='${p.version + 1}']`).waitFor();
    await page.locator(`[data-planche-ouvrir='${planche}']`).click();
    await page.waitForFunction((latitude) => window.fadiPlanche.modele().annotations?.reglages?.emplacement?.latitude === latitude, emplacement.latitude);
    await enregistree(page);
    assert.equal((await lirePlanche()).modele.annotations.reglages.emplacement.latitude, emplacement.latitude);
  };

  // --- Sans emplacement : posé au centre de l'étude, annoncé en orange ; fermer ne change rien.
  await page.reload();
  await enregistree(page);
  const avant = await lirePlanche();
  await page.locator("[data-planche-menu-ouvrir]").click();
  await page.locator("[data-planche-menu-item='informations']").click();
  await page.locator(`[data-planche-info-carte="contours-${remise}"]`).scrollIntoViewIfNeeded();
  await capture("1-carte");
  await page.locator(`[data-planche-info-action="contours-${remise}"]:not([disabled])`).click();
  await dialogue.locator("svg.planche-contours-apercu").waitFor();
  await dialogue.locator('[data-planche-contours-avis="centre"].est-orange').waitFor();
  assert.deepEqual(await dialogue.locator("[data-planche-contours-variante]").evaluateAll((l) => l.map((x) => x.getAttribute("data-planche-contours-variante"))), ["lue", "lue", "non_conservee"]);
  assert.match(await dialogue.locator('[data-planche-contours-variante="non_conservee"]').innerText(), T.motif);
  assert.match(await dialogue.innerText(), T.defaire);
  await capture("2-centre");
  // Échap ferme l'aperçu seul ; l'écran des informations reste.
  await page.keyboard.press("Escape");
  await dialogue.waitFor({ state: "detached" });
  await page.locator("[data-planche-info-fermer]").click();
  assert.deepEqual((await lirePlanche()).modele, avant.modele, "un aperçu refermé ne change rien au dessin");

  // --- Calé : le groupe arrive à sa place, à la révision remise ; l'annulation le retire d'un seul pas.
  await placer(CALE);
  await ouvrir();
  await dialogue.locator('[data-planche-contours-avis="cale"]').waitFor();
  assert.equal(await inserer.getAttribute("data-planche-contours-inserer"), "2");
  await capture("3-cale");
  await inserer.click();
  await dialogue.waitFor({ state: "detached" });
  await page.locator("[data-planche-message], .planche-message").filter({ hasText: T.pose }).first().waitFor({ timeout: 10_000 }).catch(async (e) => { await page.screenshot({ path: `${OUT}/echec.png` }); throw e; });
  await capture("4-pose");
  assert.ok(await page.locator("[data-planche-etat]").evaluate((e) => e.scrollWidth <= e.clientWidth && e.scrollHeight <= e.clientHeight + 1), "le compte se lit en entier");
  const pose = await lirePlanche(1);
  assert.equal(pose.groupes.length, 1);
  const [groupe] = pose.groupes, { definitions } = pose.modele;
  assert.equal(groupe.verrouille, true);
  assert.ok(definitions[groupe.definition].nom.startsWith(T.groupe(1)), definitions[groupe.definition].nom);
  assert.deepEqual({ ...groupe.donnees["contours-etude"], insereLe: "" }, { etude: etudeId, revision: 1, placement: "cale", insereLe: "" });
  const sous = Object.values(definitions[groupe.definition].contenu.occurrences).map((o) => definitions[o.definition]);
  for (const [nom, [anneau]] of [["Compacte", COMPACTE], ["En L", EN_L]]) {
    const lus = Object.values(sous.find((d) => d.nom === nom).contenu.sommets).map((s) => s.position);
    assert.equal(lus.length, anneau.length - 1, nom);
    for (const p of anneau) {
      const [x, y] = attendu(CALE, p);
      assert.ok(lus.some((q) => Math.hypot(q.x - x, q.y - y) < 0.001 && q.z === 0), `${nom} : sommet attendu au millimètre`);
    }
  }
  // Retour vers Studio 05 : le groupe reste verrouillé, chaque contour revient au même lieu.
  const retour = await api("GET", `/studio05/api/scenarios/sources/00/${planche}/contours`);
  assert.deepEqual([retour.repere.etat, retour.trouves, retour.refus], ["qualifie", 2, []]);
  for (const [nom, [anneau]] of [["Compacte", COMPACTE], ["En L", EN_L]]) {
    const { points } = retour.contours.find((x) => x.groupe === nom);
    assert.equal(points.length, anneau.length - 1, nom);
    for (const [lon, lat] of anneau) assert.ok(points.some(([x, y]) => Math.abs(x - lon) < 1e-8 && Math.abs(y - lat) < 1e-8), `${nom} : retour au millimètre`);
  }
  await page.keyboard.press("Control+z");
  const annule = await lirePlanche(0);
  assert.deepEqual([annule.groupes.length, annule.modele.racine], [0, avant.modele.racine], "un seul pas d'annulation");
  await page.keyboard.press("Control+Shift+z");
  assert.equal((await lirePlanche(1)).groupes.length, 1);

  // --- La même révision encore : annoncée, puis ajoutée à côté de la première, une variante écartée.
  await ouvrir();
  await dialogue.getByText(T.deja).waitFor();
  await inserer.getByText(T.second).waitFor();
  await capture("5-deja");
  await dialogue.locator("input[type=checkbox]").nth(1).uncheck();
  await inserer.click();
  await dialogue.waitFor({ state: "detached" });
  const deux = await lirePlanche(2);
  assert.equal(deux.groupes.length, 2);
  assert.deepEqual(deux.groupes.find((g) => g.id === groupe.id), groupe, "le premier groupe n'a pas bougé");
  assert.deepEqual(deux.groupes.map((g) => Object.keys(deux.modele.definitions[g.definition].contenu.occurrences).length).sort(), [1, 2]);

  // --- Emplacement loin du site : la distance, et rien sans confirmation.
  await placer({ ...CALE, latitude: 30.02 });
  await ouvrir();
  assert.match(await dialogue.locator("[data-planche-contours-variante]").first().innerText(), /963\sm²/, "la surface ne dépend pas de l'emplacement");
  assert.match((await dialogue.locator('[data-planche-contours-avis="loin"]').innerText()).trim(), T.loin);
  assert.ok(await inserer.isDisabled());
  await capture("6-loin");
  await dialogue.locator("[data-planche-contours-confirmer]").check();
  assert.ok(await inserer.isEnabled());
  await page.locator("[data-planche-contours-annuler]").click();
  assert.equal((await lirePlanche()).groupes.length, 2);

  // --- Ce qui sort du serveur : des mètres, jamais une coordonnée ; rien pour un autre compte ; fermé quand l'étude se ferme.
  assert.ok(reponses.length >= 4);
  for (const r of reponses) for (const mot of ["27.99", "30.00", "latitude", "longitude", "coordinates"]) assert.ok(!r.includes(mot), `« ${mot} » ne sort pas du serveur`);
  const { version } = await api("GET", `/sandbox/planches/${planche}`);
  const adresse = `/sandbox/planches/${planche}/etudes-recues/${remise}/contours?version=`;
  await autre.api("GET", adresse + version, undefined, 404);
  assert.equal((await api("GET", adresse + (version + 1), undefined, 409)).error, "version");
  await api("POST", `/studio05/api/studies/${etudeId}/archive`, { expectedRevision: 1 }, 204);
  assert.equal((await api("GET", adresse + version, undefined, 409)).error, "etude_fermee");

  assert.deepEqual(anomalies.filter((x) => x !== "404 GET /sandbox/planches/brouillon/versions"), []);
  await auteur.contexte.close();
  await autre.contexte.close();
  console.log(`✓ contours d'une étude dans la Planche, ${langue} ${largeur} px`);
}

try {
  const toutes = [["fr", 390], ["en", 1280], ["fr", 1280], ["en", 390]];
  for (const [langue, largeur] of process.env.ECRANS === "tout" ? toutes : toutes.slice(0, 2)) await jouer(langue, largeur);
} finally {
  await navigateur.close();
}
