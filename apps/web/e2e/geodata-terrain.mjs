#!/usr/bin/env node
/**
 * Recette de l'interface du terrain haute résolution dans GeoData (plan v1.0, lot TER-05, Issue #381), dans un vrai
 * navigateur (WebGL logiciel), contre l'API construite qui sert l'application.
 *
 * Données : les services `/geodata/api/terrain/…` sont INTERCEPTÉS par le navigateur et répondent avec un jeu
 * SYNTHÉTIQUE étiqueté « test seulement » (aucune donnée réelle, aucun site réel). La chaîne serveur (import, traitement,
 * qualité, publication, point, profil, statistiques, tuiles, courbes) est vérifiée sur base réelle par les suites DB-3
 * `geodata-terrain.test.ts` et `geodata-terrain-services.test.ts` ; cette recette vérifie ce que l'interface en fait :
 * Alt+H / Alt+O / Alt+U et leurs icônes, choix MNT / MNS, étiquette toujours affichée, couches et opacité, légende
 * verrouillée puis adaptée (portée dite), équidistances jamais sous le seuil, altitude arrondie à la précision de la
 * source, profil (raccord, lacune, interpolation), point indisponible jamais chiffré, terrain désactivé, anglais.
 *
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/geodata-terrain node apps/web/e2e/geodata-terrain.mjs
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tsImport } from "tsx/esm/api";
import { deflateSync } from "node:zlib";
import { chromium, devices } from "playwright";
import { cameraGeoData, LIRE_CAMERA } from "./lib-camera-geodata.mjs";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { attendu } from "./lib-attente.mjs";
import { parametresLus } from "./lib-lecture-position.mjs";
import { interceptionStable } from "./lib-interception-stable.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/geodata-terrain";
mkdirSync(OUT, { recursive: true });
let echecs = 0;
const check = (nom, ok, detail = "") => {
  console.log(`${ok ? "✓" : "✗"} ${nom}${detail ? ` — ${detail}` : ""}`);
  if (!ok) echecs++;
};
const MDP = "geodata-terrain-recette-123";
const suffixe = Date.now().toString(36);

// ——— Jeu synthétique « test seulement » (servi par interception) ———
const ETIQUETTE = "Données synthétiques — test seulement";
const COUV = [[[[6.99, 46.99], [7.01, 46.99], [7.01, 47.01], [6.99, 47.01], [6.99, 46.99]]]];
const source = (versionId, titre, pas) => ({
  versionId, cle: versionId, titre, produit: "MNT", niveau: "leve-local", etiquette: ETIQUETTE,
  pas: { metres: pas, declare: { valeur: pas, unite: "m" } }, repere: { crs: "EPSG:4326", unite: "degre" },
  referenceVerticale: { statut: "declaree", code: "EPSG:5728", libelle: "Référence fictive de test", origine: "documentation", source: "fixture de test" },
  unite: "m", qualite: { etat: "conforme", rmsez: 0.08, p95: 0.15, n: 40 }, precisionDeclaree: { texte: "±0,1 m (fixture)", verticaleM: 0.1, source: "fixture" },
  date: "2026-01-15", publieeLe: "2026-11-01T09:00:00.000Z", attribution: "Fixture de test Fadi", licence: { nom: "Fixture de test", url: null },
});
const JEU_A = { ...source("ter-test-a", "Jeu synthétique A", 0.5), couverture: { type: "MultiPolygon", coordinates: COUV }, droits: { consultation: "autorise", calcul: "autorise", tuiles: "autorise", export: "autorise" }, plageAltitude: [480, 620], courbes: { equidistanceMinimale: 0.25, calculees: [0.25] } };
const JEU_B = { acces: "local", empreinte: "b".repeat(64), ...source("ter-test-b", "Jeu synthétique B", 2), couverture: { type: "MultiPolygon", coordinates: [[[[7.01, 46.99], [7.03, 46.99], [7.03, 47.01], [7.01, 47.01], [7.01, 46.99]]]] }, droits: JEU_A.droits, plageAltitude: [590, 700], courbes: { equidistanceMinimale: 1, calculees: [1] } };

/** PNG 1 × 1 opaque (tuile d'image valide). */
function png1x1() {
  const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (b) => { let c = 0xffffffff; for (const x of b) c = crcTable[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const bloc = (type, data) => { const l = Buffer.alloc(4); l.writeUInt32BE(data.length); const t = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(t)); return Buffer.concat([l, t, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(1, 0); ihdr.writeUInt32BE(1, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), bloc("IHDR", ihdr), bloc("IDAT", deflateSync(Buffer.from([0, 165, 184, 90, 200]))), bloc("IEND", Buffer.alloc(0))]);
}
const PNG = png1x1();

// Fond mondial à la demande (TER-09) : version « mondiale » synthétique (couverture déclarée du monde entier, lue à la
// demande) et levé local synthétique près de 8,25° E / 47,05° N — test seulement, aucune donnée réelle.
const JEU_M = {
  ...source("ter-test-mondial", "Fond mondial synthétique", 30.9), niveau: "mondial", acces: "a-la-demande", doi: "10.0000/test.seulement",
  qualite: { etat: "non-evaluee", rmsez: null, p95: null, n: 0 }, precisionDeclaree: null,
  couverture: { type: "MultiPolygon", coordinates: [[[[-180, -65], [180, -65], [180, 85], [-180, 85], [-180, -65]]]] }, droits: JEU_A.droits, plageAltitude: [0, 4000],
  courbes: { equidistanceMinimale: 10, calculees: [10, 20, 25, 50, 100] }, fondMondial: { zoomMinimal: 8, zoomMinimalCourbes: 12, couverture: "declaree" },
};
const JEU_L = { ...source("ter-test-local", "Levé local synthétique", 0.25), couverture: { type: "MultiPolygon", coordinates: [[[[8.24, 47.04], [8.26, 47.04], [8.26, 47.06], [8.24, 47.06], [8.24, 47.04]]]] }, droits: JEU_A.droits, plageAltitude: [430, 470], courbes: { equidistanceMinimale: 0.5, calculees: [0.5] } };
let modeMondial = false;
/** Surface synthétique servie avec le MNT, pour les comparer (GEO-245) ; aucune au départ. */
let jeuxMns = [];
/** Seconde version du même produit, publiée en même temps (GWS-450) ; absente au départ. */
let secondeVersion = false;
let referenceSeconde = null;
const JEU_V2 = { ...JEU_A, versionId: "ter-test-a2", titre: "Jeu synthétique A, version 2", date: "2026-01-01" };
/** Exports du compte (GWS-409) ; droits et échec réglés par les contrôles. */
const exportsTerrain = [];
let exportEnEchec = false, exportAutorise = false;
const jeuMns = (verticale = {}) => ({ ...JEU_A, ...source("ter-test-s", "Surface synthétique", 0.25), produit: "MNS", date: null,
  referenceVerticale: { statut: "declaree", code: "EPSG:5728", libelle: "Référence fictive de test", origine: "documentation", source: "fixture de test", ...verticale } });
let pointsChargement = 0;
let tuilesMondialEnPanne = false;

const appels = [];
let terrainActif = true;
/** Réponse du catalogue MNT retardée (réponse périmée après un changement de produit) ; statistiques indisponibles. */
let retardMNT = 0;
let statistiquesIndisponibles = false;
// G14. Même témoin que le service, calculé par le noyau et jamais injecté en production.
const modeleG14 = await tsImport("../../../packages/geodata-model/src/visibilite.ts", import.meta.url);
let porteeG14 = 10, casG14 = "mur";
let attentePointG14, attenteCatalogueG14;
function visibiliteTest(reference) {
  const p = (x, y) => ({ repere: "local", x, y, z: 0 });
  const observateur = p(0, 0), cible = p(5, 0), porteeM = porteeG14;
  const revision = "temoin-" + porteeM;
  const scene = { revision, observateur, rayonCouvertM: 20, volumes: [
    { id: "mur", contour: [p(12, -1), p(13, -1), p(13, 1), p(12, 1)], bas: -1, haut: 12 },
  ] };
  if (casG14 === "croise") scene.volumes[0].contour = [p(1, 1), p(2, 2), p(1, 2), p(2, 1)];
  if (casG14 === "interieur") scene.volumes[0].contour = [p(-1, -1), p(1, -1), p(1, 1), p(-1, 1)];
  const piece = { chemin: "test", empreinte: "test" };
  return { etat: "évalué", valeur: { reference, revision, observateur, cible,
    provenance: { version: "test", ...piece, fiche: piece, fichierTerrain: piece, terrain: reference.versionId,
      derive: "test", objet: "test", ficheObjet: "test", empreinteObjet: "test", verticale: "test", interpolee: false,
      couverture: "test", rayonM: 20, porteeM, attribution: "test", licence: "test", algorithme: "test", divisions: 360 },
    visee: modeleG14.ligneDeVisee(scene, cible), isoviste: modeleG14.isovisteHorizontale(scene, porteeM, 360),
    ciel: modeleG14.fractionCielVisible(scene, porteeM, 360), horizon: modeleG14.ligneHorizon(scene, porteeM, 360, 0) } };
}

/** Carte Visibilité pliée par défaut : la déplier avant de lire son contenu ; elle reste ouverte pour les points suivants. */
async function deplierVisibilite(page) {
  const carte = page.locator("details[data-gd-visibilite]");
  await carte.waitFor();
  if (!await carte.evaluate(d => d.open)) await carte.locator(":scope > summary").click();
}

// Compter à l'entrée de fetch, avant qu'une annulation immédiate puisse masquer le POST au routage Playwright.
async function verifierConcordance(contexte, langue) {
  for (const cas of ["consultation refusée", "B simultané", "A simultané", "B après catalogue"]) {
    const page = await contexte.newPage();
    page.on("pageerror", e => erreurs.push(e.message));
    try {
      const largeur = langue === "fr" ? 1280 : 390;
      await page.setViewportSize({ width: largeur, height: 900 });
      await page.goto(`${BASE}/geodata#v=7,47,14,0`);
      const carte = page.locator(".maplibregl-canvas");
      await carte.waitFor();
      const simultane = cas.endsWith("simultané");
      const sourceB = cas.startsWith("B");
      const a = cas === "consultation refusée" ? { ...JEU_A, droits: { ...JEU_A.droits, consultation: "refuse" } } : JEU_A;
      await page.evaluate(({ jeux, sourcePoint, simultane }) => {
        const fetchInitial = window.fetch;
        const banc = window.bancG14 = { posts: [], lectures: {} };
        window.fetch = async (url, options) => {
          const chemin = new URL(url, location.href).pathname;
          if (chemin.endsWith("/terrain/visibilite") && options?.method === "POST") {
            banc.posts.push(JSON.parse(options.body).versionId);
          }
          const reponse = await fetchInitial(url, options);
          const lecture = chemin.match(/\/terrain\/(jeux|point)$/)?.[1];
          if (lecture) {
            const lire = reponse.json.bind(reponse);
            reponse.json = async () => {
              const corps = await lire();
              const resultat = lecture === "jeux" ? { jeux } : { ...corps, source: sourcePoint };
              if (!simultane && lecture === "jeux") return resultat;
              return new Promise(resolve => { banc.lectures[lecture] = () => resolve(resultat); });
            };
          }
          return reponse;
        };
      }, { jeux: [a, { ...JEU_B, couverture: JEU_A.couverture }], sourcePoint: sourceB ? JEU_B : JEU_A, simultane });
      await page.locator("[data-gd-terrain-bouton]").click();
      const fond = page.locator("[data-gd-terrain-jeu='ter-test-a'] input:checked");
      if (simultane) await page.waitForFunction(() => !!window.bancG14.lectures.jeux);
      else await fond.waitFor({ state: "attached" });
      await page.locator("[data-gd-terrain-outil='altitude']").click();
      if (largeur === 390) {
        const volet = await page.locator("[data-gd-volet-ouvert='terrain']").boundingBox();
        await page.mouse.click(largeur / 2, volet.y - 30);
      } else await carte.click();
      await page.waitForFunction(() => !!window.bancG14.lectures.point);
      await page.locator("[data-gd-terrain-point] [role=status]").waitFor({ state: "attached" });
      // Les deux promesses sont résolues dans la même tâche, avant le rendu du catalogue.
      await page.evaluate(() => {
        window.bancG14.lectures.jeux?.();
        window.bancG14.lectures.point();
      });
      await fond.waitFor({ state: "attached" });
      const permis = cas === "A simultané" || cas === "B après catalogue";
      if (permis) await page.locator("[data-gd-visibilite] [data-gd-ciel]").waitFor({ state: "attached" });
      else await page.locator("[data-gd-terrain-point]").waitFor({ state: "detached" });
      const posts = await page.evaluate(() => window.bancG14.posts);
      check(`G14 ${langue} ${largeur} ${cas}`, permis
        ? posts.length === 1 && posts[0] === (sourceB ? JEU_B : JEU_A).versionId
        : posts.length === 0 && !await page.locator("[data-gd-visibilite]").count(), JSON.stringify(posts));
    } finally {
      await page.close();
    }
  }
}

async function verifierCatalogueInitial(contexte, langue) {
  for (const cas of ["concordant", "vide", "vide en cours", "calcul refusé",
    "A absent en cours", "source différente en cours", "choix manuel en cours", "calcul refusé en cours", "concordant en cours"]) {
    await verifierArriveeCatalogue(contexte, langue, cas);
  }
}

/** Fin réelle d'une lecture : « recue », « refusee », ou « arretee » quand l'écran l'a abandonnée (GWS-299). */
const finDeLecture = async (requete) => {
  const reponse = await requete.response();
  if (!reponse) return requete.failure() ? "arretee" : "inconnue";
  await reponse.finished();
  return reponse.ok() ? "recue" : "refusee";
};
async function verifierArriveeCatalogue(contexte, langue, cas) {
  const page = await contexte.newPage();
  page.on("pageerror", e => erreurs.push(e.message));
  let liberer, rendrePoint;
  const lectures = () => appels.filter(a => a.includes("/terrain/visibilite")).length;
  const initial = lectures();
  attenteCatalogueG14 = new Promise(resolve => { liberer = resolve; });
  try {
    const demande = page.waitForRequest(/\/terrain\/jeux(?:\?|$)/);
    await page.goto(`${BASE}/geodata#v=7,47,14,0`);
    const carte = page.locator(".maplibregl-canvas");
    await carte.waitFor();
    await page.locator("[data-gd-terrain-bouton]").click();
    await demande;
    await page.locator("[data-gd-terrain-outil='altitude']").click();
    if (cas.endsWith(" en cours")) attentePointG14 = new Promise(resolve => { rendrePoint = resolve; });
    const demandePoint = page.waitForRequest(/\/terrain\/point(?:\?|$)/);
    await carte.click();
    const requete = await demandePoint;
    const ciel = page.locator("[data-gd-visibilite] [data-gd-ciel]");
    if (cas.startsWith("vide")) {
      if (!rendrePoint) await page.locator("[data-gd-terrain-altitude]").waitFor();
      liberer([]);
      const motif = page.locator("[data-gd-terrain-aucun]");
      await motif.filter({ hasText: langue === "fr" ? "Aucun jeu publié" : "No published dataset" }).waitFor();
      if (rendrePoint) {
        rendrePoint();
        // GWS-299 : le catalogue vide arrête la lecture en cours ; aucune réponse ne peut plus arriver.
        check("G14 " + langue + " catalogue " + cas + " : lecture en cours arrêtée", (await finDeLecture(requete)) === "arretee");
        await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      }
      check("G14 " + langue + " catalogue " + cas, !await page.locator("[data-gd-terrain-point], [data-gd-visibilite]").count()
        && lectures() === initial);
      const avantClic = lectures();
      await carte.click();
      const refus = page.locator("[data-gd-terrain-point] [role=alert]");
      await refus.filter({ hasText: langue === "fr" ? "altitude indisponible" : "elevation unavailable" }).waitFor();
      check("G14 " + langue + " nouvelle saisie après catalogue " + cas, lectures() === avantClic
        && !await page.locator("[data-gd-terrain-altitude], [data-gd-visibilite]").count());
      return;
    }
    if (rendrePoint) {
      const autre = cas === "source différente en cours" || cas === "A absent en cours";
      const manuel = cas === "choix manuel en cours";
      const refuse = cas === "calcul refusé en cours";
      const a = refuse ? { ...JEU_A, droits: { ...JEU_A.droits, calcul: "refuse" } } : JEU_A;
      // A peut rester consultable dans le catalogue alors que seul B couvre le centre de la vue.
      const jeux = autre ? [{ ...JEU_B, couverture: JEU_A.couverture }, { ...a, couverture: JEU_B.couverture }] : [a, JEU_B];
      liberer(cas === "A absent en cours" ? [JEU_B] : jeux);
      const jeu = id => page.locator("[data-gd-terrain-jeu='ter-test-" + id + "'] input");
      await page.locator("[data-gd-terrain-jeu='ter-test-" + (autre ? "b" : "a") + "'] input:checked").waitFor({ state: "attached" });
      if (manuel) {
        const details = page.locator("details[data-gd-terrain-details]");
        if (!await details.evaluate(d => d.open)) await details.locator("summary").first().click();
        await jeu("b").check();
        await jeu("a").check(); // Revenir à A ne doit pas réactiver la demande initiale.
      }
      rendrePoint();
      const fin = await finDeLecture(requete);
      if (autre || manuel) {
        await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
        check("G14 " + langue + " " + cas, fin === (manuel ? "arretee" : "recue") && lectures() === initial
          && !await page.locator("[data-gd-terrain-point], [data-gd-visibilite], [data-gd-visibilite-droits]").count());
      } else {
        const motif = page.locator("[data-gd-visibilite-droits]").filter({ hasText: langue === "fr"
          ? "Le calcul n’est pas autorisé pour cette source." : "Calculation is not permitted for this source." });
        if (!refuse) await deplierVisibilite(page);
        await (refuse ? motif : ciel).waitFor();
        check("G14 " + langue + " " + cas, fin === "recue" && await jeu("a").isChecked()
          && await page.locator("[data-gd-terrain-altitude='512.3456']").isVisible()
          && lectures() === initial + (refuse ? 0 : 1)
          && (refuse ? !await page.locator("[data-gd-visibilite]").count()
            : /ter-test-a/.test(await page.locator("[data-gd-visibilite] [data-gd-references-techniques]").textContent())));
      }
      return;
    }
    const point = page.locator("[data-gd-terrain-altitude]");
    await point.waitFor();
    const altitude = await point.textContent();
    check("G14 " + langue + " avant le catalogue " + cas, lectures() === initial
      && !await page.locator("[data-gd-visibilite], [data-gd-visibilite-droits]").count());
    if (cas === "calcul refusé") {
      liberer([{ ...JEU_A, droits: { ...JEU_A.droits, calcul: "refuse" } }]);
      const motif = page.locator("[data-gd-visibilite-droits]");
      await motif.filter({ hasText: langue === "fr" ? "Visibilité non évaluée. Le calcul n’est pas autorisé pour cette source." : "Visibility not evaluated. Calculation is not permitted for this source." }).waitFor();
      check("G14 " + langue + " consultation sans calcul", await point.isVisible() && await point.textContent() === altitude
        && !await page.locator("[data-gd-visibilite]").count() && lectures() === initial);
      const suivant = page.waitForResponse(/\/terrain\/point(?:\?|$)/);
      await carte.click();
      await (await suivant).finished();
      await motif.waitFor();
      check("G14 " + langue + " nouveau point sans POST", await point.isVisible() && lectures() === initial);
      return;
    }
    liberer([JEU_B, JEU_A]);
    const fond = page.locator("[data-gd-terrain-jeu='ter-test-a'] input");
    await fond.waitFor({ state: "attached" });
    await deplierVisibilite(page);
    await ciel.waitFor();
    check("G14 " + langue + " catalogue initial A après le point A", await fond.isChecked()
      && await point.isVisible() && await ciel.isVisible() && await point.textContent() === altitude
      && lectures() === initial + 1
      && /ter-test-a/.test(await page.locator("[data-gd-visibilite] [data-gd-references-techniques]").textContent()));
  } finally {
    liberer([]);
    rendrePoint?.();
    attentePointG14 = undefined;
    attenteCatalogueG14 = undefined;
    await page.close();
  }
}

async function verifierG14(page, libelle, canevas) {
  const panneau = page.locator("[data-gd-visibilite]");
  await panneau.waitFor();
  check("G14 " + libelle + " carte pliée par défaut", !await panneau.evaluate(d => d.open)
    && (await panneau.locator("[data-gd-visibilite-resume]").innerText()).trim() !== "");
  await deplierVisibilite(page);
  for (const portee of [10, 20]) {
    if (portee === 20) {
      porteeG14 = 20;
      await page.mouse.click(canevas.x + canevas.width / 2 + 3, canevas.y + canevas.height / 2);
    }
    const ciel = panneau.locator("[data-gd-ciel]");
    await ciel.locator("[data-gd-portee]").filter({ hasText: libelle }).filter({ hasText: portee + " m" }).waitFor({ timeout: 8000 });
    const valeur = await ciel.innerText();
    const horizon = (await panneau.locator("[data-gd-horizon]").textContent()).replace(/\s+/g, " ");
    check("GEO-082 " + libelle + " " + portee + " m : ligne d'horizon", portee === 10 ? /dégagé sur tout le tour|all the way round/.test(horizon)
      : /45°|45,0°|45\.0°/.test(horizon) && /Est|East/.test(horizon) && /mur/.test(horizon), horizon);
    const [csv] = await Promise.all([page.waitForEvent("download"), panneau.locator("[data-gd-horizon-csv]").click()]);
    const lignes = readFileSync(await csv.path(), "utf8").split("\r\n");
    check("GEO-082 " + libelle + " " + portee + " m : export", csv.suggestedFilename() === "geodata-ligne-d-horizon.csv" && lignes.length > 360
      && lignes.some(l => /;45;mur$/.test(l)) === (portee !== 10) && lignes.some(l => l.includes("Référence verticale : test")), lignes.slice(0, 3).join(" | "));
    const preuve = await panneau.locator("[data-gd-preuves] [data-gd-portee]").innerText();
    check("G14 " + libelle + " " + portee + " m dans le ciel et la provenance", preuve.includes(libelle)
      && preuve.includes(portee + " m") && (portee === 10 ? valeur.includes("100 %") : /98[,.]1 %/.test(valeur)), valeur);
    const taille = page.viewportSize();
    for (const width of [1280, 390]) {
      await page.setViewportSize({ width, height: 900 });
      await panneau.locator("[data-gd-preuves] summary").first().click();
      check("G14 " + libelle + " " + portee + " m, largeur " + width,
        await panneau.evaluate(el => el.scrollWidth <= el.clientWidth && el.getBoundingClientRect().width <= innerWidth));
      const prefixe = ["g14", libelle, portee, width].join("-");
      await panneau.locator("[data-gd-preuves]").screenshot({ path: join(OUT, prefixe + "-preuves.png") });
      await panneau.locator("[data-gd-preuves] summary").first().click();
      await panneau.locator("[data-gd-horizon]").screenshot({ path: join(OUT, prefixe + "-horizon.png") });
      await ciel.evaluate(el => el.scrollIntoView({ block: "center" }));
      await page.screenshot({ path: join(OUT, prefixe + "-ciel.png") });
    }
    await page.setViewportSize(taille);
    await page.waitForFunction(({ taille, canevas }) => {
      const rect = document.querySelector(".maplibregl-canvas")?.getBoundingClientRect();
      return innerWidth === taille.width && innerHeight === taille.height && rect
        && ["x", "y", "width", "height"].every(cle => Math.abs(rect[cle] - canevas[cle]) < 1);
    }, { taille, canevas });
    canevas = await page.locator(".maplibregl-canvas").boundingBox();
  }
  porteeG14 = 10;
  const fr = libelle === "Portée horizontale";
  for (const [i, cas] of ["croise", "interieur", "revision", "relief", "absent"].entries()) {
    casG14 = cas;
    await page.mouse.click(canevas.x + canevas.width / 2 + 5 + i, canevas.y + canevas.height / 2);
    const attendu = {
      croise: fr ? "strictement convexe" : "strictly convex",
      interieur: fr ? "Aire nulle" : "Zero area",
      revision: fr ? "preuves ont changé" : "evidence changed",
      relief: fr ? "Le relief mesuré contredit les données de visibilité." : "The measured terrain conflicts with the visibility data.",
      absent: fr ? "Aucun inventaire" : "No single verified",
    }[cas];
    await panneau.getByText(attendu, { exact: false }).first().waitFor({ timeout: 10000 });
    check("G14 " + libelle + " " + cas, !(await panneau.locator("polygon:not([data-gd-horizon] polygon)").count())
      && (cas === "interieur" ? (await panneau.locator("[data-gd-ciel]").innerText()).includes("0 %")
        : !(await panneau.locator("[data-gd-ciel]").count())));
  }
  casG14 = "mur";
  for (const action of ["effacer", "changer de fond"]) {
    const posts = () => appels.filter(a => a.startsWith("POST ") && a.includes("/terrain/visibilite")).length;
    const avant = posts();
    const point = /\/terrain\/point(?:\?|$)/;
    let liberer;
    attentePointG14 = new Promise(resolve => { liberer = resolve; });
    const demande = page.waitForRequest(point);
    await page.mouse.click(canevas.x + canevas.width / 2 + 11, canevas.y + canevas.height / 2);
    const requete = await demande;
    const details = page.locator("details[data-gd-terrain-details]");
    const jeu = id => page.locator("[data-gd-terrain-jeu='ter-test-" + id + "'] input");
    if (action === "effacer") await page.locator("[data-gd-terrain-effacer]").click();
    else {
      if (!await details.evaluate(d => d.open)) await details.locator("summary").first().click();
      await jeu("b").check();
    }
    liberer();
    attentePointG14 = undefined;
    const fin = await finDeLecture(requete);
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    check("G14 " + libelle + " réponse tardive après " + action, fin === "arretee" && posts() === avant
      && !await page.locator("[data-gd-terrain-point], [data-gd-visibilite]").count());
    if (action !== "effacer") {
      await jeu("a").check();
      await details.locator("summary").first().click();
    }
  }
}

async function intercepter(ctx) {
  await ctx.route(/\/geodata\/api\/terrain\//, async (route) => {
    const req = route.request();
    const u = new URL(req.url());
    appels.push(`${req.method()} ${u.pathname}${u.search}`);
    const json = (corps, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(corps) });
    if (!terrainActif) return json({ error: "not_found", message: "Le terrain haute résolution n'est pas activé sur ce serveur." }, 404);
    const p = u.pathname.replace(/^\/geodata\/api\/terrain/, "");
    if (p === "/visibilite") {
      // Les deux interceptions (pic et descente) ont le même contrat HTTP, sans mesure.
      if (casG14 === "relief") return json({ etat: "non évalué", motif: "relief", valeur: null });
      if (casG14 === "absent") return route.continue();
      if (modeMondial) return json({ etat: "non évalué", motif: "inventaire", valeur: null });
      const reponse = visibiliteTest(req.postDataJSON());
      if (casG14 === "revision") reponse.valeur.revision = "remplacee";
      return json(reponse);
    }
    if (p === "/jeux" && attenteCatalogueG14) return json({ jeux: await attenteCatalogueG14 });
    if (p === "/jeux" && parametresLus(req).get("produit") !== "MNS" && retardMNT) await new Promise((r) => setTimeout(r, retardMNT));
    if (/^\/comparaison\/.*\/tuiles\//.test(p)) return route.fulfill({ status: 200, contentType: "image/png", body: PNG });
    // Deux jeux du même produit : un écart, jamais une hauteur (GWS-421).
    if (/^\/comparaison\/ter-test-a\/ter-test-a2\/point$/.test(p)) return json({ comparable: true, mode: "ecart", lon: 7, lat: 47, depart: 512.3, compare: 511.1, ecart: -1.2 });
    if (p === "/comparaison/ter-test-a/ter-test-a2") return json({ comparable: true, mode: "ecart", pas: 0.5, grille: { pas: 0.5, colonnes: 40, lignes: 25 }, bilan: { cellules: 1000, comparees: 800, moyenne: -0.44, min: -3.21, max: 1.08 } });
    if (/^\/comparaison\/.*\/point$/.test(p)) return json({ comparable: true, lon: 7, lat: 47, mnt: 512.3, mns: 511.7, hauteur: -0.6 });
    // Exports du relief (GWS-409) : liste du compte, demande, fichier ; le premier passage est « en préparation ».
    if (p === "/exports" && req.method() === "POST") {
      const demande = req.postDataJSON();
      exportsTerrain.unshift({ id: `gdte-${exportsTerrain.length + 1}`, etat: "en_attente", format: demande.format, titre: "Jeu synthétique A", emprise: demande.emprise, equidistance: demande.equidistance ?? null,
        nomFichier: null, taille: null, motif: null, creeLe: "2026-11-02T09:00:00.000Z", expireLe: "2026-11-03T09:00:00.000Z" });
      return json({ id: exportsTerrain[0].id }, 202);
    }
    if (p === "/exports") {
      const reponse = json({ exports: exportsTerrain.map((e) => ({ ...e })) });
      for (const e of exportsTerrain) if (e.etat === "en_attente") Object.assign(e, exportEnEchec ? { etat: "echec", motif: "Aucune courbe de niveau dans cette emprise : agrandissez-la ou choisissez une équidistance plus petite." } : { etat: "pret", nomFichier: "relief.tif", taille: 3_200_000 });
      return reponse;
    }
    if (/^\/exports\/.*\/fichier$/.test(p)) return route.fulfill({ status: 200, contentType: "image/tiff", body: Buffer.from("fichier synthétique") });
    if (p.startsWith("/comparaison/")) return json({ comparable: true, pas: 0.5, bilan: { cellules: 1000, comparees: 450, sousLeSol: 6, max: 16.04 } });
    if (p === "/jeux") return json({ jeux: parametresLus(req).get("produit") === "MNS" ? jeuxMns : modeMondial ? [JEU_M, JEU_L] : [JEU_B, ...(secondeVersion ? [{ ...JEU_V2, ...(referenceSeconde && { referenceVerticale: referenceSeconde }) }] : []), exportAutorise ? { ...JEU_A, droits: { ...JEU_A.droits, telechargement: "autorise" } } : JEU_A] });
    if (modeMondial && p === "/point") {
      const lu = parametresLus(req), lon = Number(lu.get("lon")), lat = Number(lu.get("lat"));
      // Première réponse « chargement » (lecture distante plus longue que le délai) : l'interface redemande, jamais une valeur.
      if (pointsChargement > 0) { pointsChargement--; return json({ disponible: false, lon, lat, altitude: null, etat: "chargement", motif: "Altitude indisponible (jamais estimée) — Fond mondial synthétique : Lecture de la source distante en cours : réessayer dans un instant." }); }
      return json({ disponible: true, lon, lat, altitude: 221.37, echantillonnage: "bilineaire", source: { ...source("ter-test-mondial", "Fond mondial synthétique", 30.9), niveau: "mondial", acces: "a-la-demande", doi: "10.0000/test.seulement", qualite: { etat: "non-evaluee", rmsez: null, p95: null, n: 0 }, precisionDeclaree: null } });
    }
    if (modeMondial && tuilesMondialEnPanne && p.startsWith("/tuiles/ter-test-mondial/")) return route.fulfill({ status: 503, contentType: "application/json", headers: { "Retry-After": "3", "X-Terrain-Etat": "indisponible" }, body: JSON.stringify({ error: "source_distante_indisponible", message: "Source distante en erreur (HTTP 500)." }) });
    if (p === "/point") {
      if (attentePointG14) await attentePointG14;
      const lu = parametresLus(req), lon = Number(lu.get("lon")), lat = Number(lu.get("lat"));
      if (lon < 6.99 || lon > 7.03 || lat < 46.99 || lat > 47.01) return json({ disponible: false, lon, lat, altitude: null, etat: "hors-couverture", absence: "hors-emprise", motif: "Hors de l'emprise : aucun relief publié ne s'étend jusqu'à ce point. Altitude indisponible, jamais estimée." });
      return json({ disponible: true, lon, lat, altitude: 512.3456, echantillonnage: "bilineaire", source: source("ter-test-a", "Jeu synthétique A", 0.5) });
    }
    if (p === "/profil") {
      const demande = req.postDataJSON();
      if (demande.versionId === JEU_B.versionId) {
        const point = { lon: 7.02, lat: 47, source: JEU_B.versionId, interpolee: false };
        const points = [{ ...point, chainage: 0, altitude: 0 }, { ...point, lon: 7.021, chainage: 100, altitude: 1 }];
        return json({ points, transitions: [], lacunes: [], sources: [JEU_B], referencesEcartees: [],
          recu: { versionId: JEU_B.versionId, empreinte: JEU_B.empreinte, droits: JEU_B.droits, echantillons: points } });
      }
      const pts = [];
      for (let i = 0; i <= 40; i++) pts.push({ chainage: i * 25, lon: 7 + i * 0.0003, lat: 47, altitude: i >= 18 && i <= 22 ? null : 500 + i * 2, source: i >= 18 && i <= 22 ? null : i < 18 ? "ter-test-a" : "ter-test-b", interpolee: i > 30, ...(i >= 18 && i <= 22 && { absence: i < 21 ? "hors-emprise" : "sans-donnee" }) });
      return json({ points: pts, transitions: [{ chainage: 450, de: "ter-test-a", vers: null }, { chainage: 575, de: null, vers: "ter-test-b" }], lacunes: [{ debut: 450, fin: 550 }], sources: [source("ter-test-a", "Jeu synthétique A", 0.5), source("ter-test-b", "Jeu synthétique B", 2)], referencesEcartees: [], chainage: "mètres, projection transverse de Mercator locale (WGS 84) centrée sur le premier sommet" });
    }
    // Légende adaptée à la vue (TER-09) : plage de la vue lue sur un aperçu ; en échec avec les statistiques indisponibles.
    if (p === "/plage") return json({ versionId: u.searchParams.get("versionId"), plage: statistiquesIndisponibles ? null : modeMondial ? [180.2, 320.7] : [500.5, 540.25], portee: "vue" });
    if (p === "/statistiques" && statistiquesIndisponibles) return json({ indisponible: true, motif: "Aucune version publiée ne recoupe la zone : statistiques indisponibles." });
    if (p === "/statistiques") return json({ statistiques: { cellulesZone: 100, cellulesValides: 90, min: 500.5, max: 540.25, moyenne: 520, ecartType: 10 }, surfaceZoneM2: 25, surfaceValideM2: 22.5, couvertureValide: 0.9, source: source("ter-test-a", "Jeu synthétique A", 0.5) });
    if (p.startsWith("/tuiles/")) return route.fulfill({ status: 200, contentType: "image/png", body: PNG });
    if (p.startsWith("/courbes/")) return route.fulfill({ status: 200, contentType: "application/vnd.mapbox-vector-tile", body: Buffer.alloc(0) });
    return json({ error: "not_found", message: "inconnu" }, 404);
  });
}

const navigateur = interceptionStable(await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] }));
const ctx = await navigateur.newContext({ viewport: { width: 1440, height: 900 } });
await intercepter(ctx);
const page = await ctx.newPage();
const erreurs = [];
page.on("pageerror", (e) => erreurs.push(e.message));

await inscrireDansLaPage(page, `gd-terrain-${suffixe}@example.test`, MDP, BASE);
await page.waitForURL(/\/(accueil|projets)/);
await verifierConcordance(page.context(), "fr");
await verifierCatalogueInitial(page.context(), "fr");
await page.goto(`${BASE}/geodata#v=7,47,14,0`);
await page.locator("[data-geodata-page]").waitFor();
await page.locator(".maplibregl-canvas").waitFor({ timeout: 20_000 });
await page.waitForTimeout(1500);

// ——— Règle d'or : icône propre et raccourci de chaque commande ———
const boutonTerrain = await page.locator("[data-gd-terrain-bouton]").evaluate((b) => ({ touche: b.getAttribute("aria-keyshortcuts"), icone: b.querySelector("path")?.getAttribute("d") }));
const iconesBarre = await page.locator("[data-gd-barre-outil] path, [data-gd-donnees] path").evaluateAll((ps) => ps.map((p) => p.getAttribute("d")));
const outilsBarre = await page.locator("[data-gd-barre-outil]").count();
check("règle d'or : bouton « Terrain » de la carte (à côté de « Données »), icône propre, raccourci Alt+H ; la barre d'outils garde ses 18 outils (dont « Que sait-on d'ici ? », P13, et la vue 3D, E34) plus Colorgram (CG-B, #692)", boutonTerrain.touche === "Alt+H" && !iconesBarre.includes(boutonTerrain.icone) && outilsBarre === 19, `${outilsBarre} outils`);
const boiteTerrain = await page.locator("[data-gd-terrain-bouton]").boundingBox(), boiteDonnees = await page.locator("[data-gd-donnees]").boundingBox();
check("bouton « Terrain » : à droite de « Données », même ligne, sans chevauchement", boiteTerrain.x >= boiteDonnees.x + boiteDonnees.width && Math.abs(boiteTerrain.y - boiteDonnees.y) <= 2, JSON.stringify({ boiteDonnees, boiteTerrain }));

// ——— Alt+H : panneau Terrain ———
await page.evaluate(() => document.activeElement?.blur());
await page.keyboard.press("Alt+h");
await page.locator("[data-gd-terrain]").waitFor();
await page.locator("[data-gd-terrain-jeu]").first().waitFor({ state: "attached" });
check("Alt+H ouvre le panneau Terrain ; bouton « Terrain » enfoncé", (await page.locator("[data-gd-volet-ouvert='terrain']").count()) === 1 && (await page.locator("[data-gd-terrain-bouton]").getAttribute("aria-pressed")) === "true");
const commandes = await page.locator("[data-gd-terrain-outil]").evaluateAll((bs) => bs.map((b) => ({ cle: b.dataset.gdTerrainOutil, touche: b.getAttribute("aria-keyshortcuts"), icone: b.querySelector("path")?.getAttribute("d") })));
check("règle d'or : Altitude au point (Alt+O) et Profil du terrain (Alt+U), commandes du panneau, chacune son icône (distincte des autres)", commandes.map((c) => `${c.cle}:${c.touche}`).join(",") === "altitude:Alt+O,profil:Alt+U" && new Set([...commandes.map((c) => c.icone), boutonTerrain.icone, ...iconesBarre]).size === new Set(iconesBarre).size + 3, JSON.stringify(commandes.map((c) => c.touche)));
// Panneau resserré (TER-09) : couches et outils en haut ; jeux et sources repliés par défaut sous « Sources et précision ».
check("panneau : résumé d'une ligne, couches en haut, « Sources et précision » repliée par défaut", (await page.locator("[data-gd-terrain-resume-jeu]").count()) === 1 && (await page.locator("[data-gd-terrain-couche='altitude']").isVisible()) && !(await page.locator("details[data-gd-terrain-details]").evaluate((d) => d.open)) && !(await page.locator("[data-gd-terrain-jeu='ter-test-a'] input").isVisible()));
await page.locator("[data-gd-terrain-details] > summary").click();
const ordre = await page.locator("[data-gd-terrain-jeu]").evaluateAll((ls) => ls.map((l) => l.dataset.gdTerrainJeu));
check("jeux publiés : le plus fin d'abord, choisi par défaut", ordre.join(",") === "ter-test-a,ter-test-b" && (await page.locator("[data-gd-terrain-jeu='ter-test-a'] input").isChecked()), ordre.join(","));
const etiquettes = await page.locator("[data-gd-terrain-etiquette]").allTextContents();
check("étiquette « test seulement » toujours affichée avec chaque jeu et dans « Sources et précision »", etiquettes.length >= 3 && etiquettes.every((t) => t.includes("test seulement")), `${etiquettes.length}`);
check("Sources et précision : référence verticale, RMSEz / P95, pas, attribution", /Référence fictive de test \(EPSG:5728\)/.test(await page.locator("[data-gd-terrain-rubrique-sources]").textContent()) && /RMSEz 0,080 m · P95 0,150 m · 40 points/.test(await page.locator("[data-gd-terrain-rubrique-sources]").textContent()));
check("G09 : version et unité publiées sans inventer une couverture de zone",
  (await page.locator("[data-gd-terrain-controle-version]").textContent()) === "ter-test-a" &&
  (await page.locator("[data-gd-terrain-controle-unite]").textContent()) === "m" &&
  (await page.locator("[data-gd-terrain-controle-couverture]").textContent()) === "Non évaluée pour la zone");
await page.waitForTimeout(1500);
check("couche Altitude : tuiles demandées pour la version choisie", appels.some((a) => /\/tuiles\/ter-test-a\/altitude\/\d+\/\d+\/\d+/.test(a)), appels.filter((a) => a.includes("tuiles")).slice(0, 2).join(" "));
await page.waitForFunction(() => /vue courante/.test(document.querySelector("[data-gd-terrain-portee]")?.textContent ?? ""));
check("légende adaptée à la vue par défaut : plage de la vue lue (501 → 540 m), portée « vue courante »", appels.some((a) => a.startsWith("GET /geodata/api/terrain/plage?versionId=ter-test-a")) && /501 m/.test(await page.locator("[data-gd-terrain-legende='m']").textContent()) && /540 m/.test(await page.locator("[data-gd-terrain-legende='m']").textContent()));
await page.locator("[data-gd-terrain-mode-legende='verrouillee']").check();
await page.waitForTimeout(600);
check("légende verrouillée : plage complète de la version (480 → 620 m) et portée dite", /480 m/.test(await page.locator("[data-gd-terrain-legende='m']").textContent()) && /620 m/.test(await page.locator("[data-gd-terrain-legende='m']").textContent()) && /verrouillée/.test(await page.locator("[data-gd-terrain-portee]").textContent()));
await page.screenshot({ path: join(OUT, "01-terrain-panneau.png") });

// ——— Légende adaptée à la vue ———
await page.locator("[data-gd-terrain-adapter]").click();
await page.waitForFunction(() => /vue courante/.test(document.querySelector("[data-gd-terrain-portee]")?.textContent ?? ""));
await page.waitForTimeout(1200);
check("Adapter à la vue : plage de la vue demandée pour la version, légende 501 → 540 m, portée « vue courante »", appels.some((a) => a.startsWith("GET /geodata/api/terrain/plage?")) && /501 m/.test(await page.locator("[data-gd-terrain-legende='m']").textContent()) && /540 m/.test(await page.locator("[data-gd-terrain-legende='m']").textContent()));
check("tuiles redemandées avec la portée explicite (min / max)", appels.some((a) => /\/tuiles\/ter-test-a\/altitude\/.*\?min=500\.50&max=540\.25$/.test(a)));
// Nouvelle adaptation en échec : la plage précédente ne survit pas, couleurs et tuiles reviennent à la version.
statistiquesIndisponibles = true;
// Pendant la lecture, l'ancienne plage reste affichée (aucun clignotement) : une tuile à cette portée peut encore partir. La
// règle porte sur les tuiles demandées une fois l'échec affiché et la première tuile sans portée partie.
const sansPortee = page.waitForRequest((r) => /\/tuiles\/ter-test-a\/altitude\//.test(r.url()) && !r.url().includes("min="));
await page.locator("[data-gd-terrain-adapter]").click();
await page.locator("[data-gd-terrain-adaptation-erreur]").waitFor();
await sansPortee;
const tuilesAvant = appels.length;
await page.waitForTimeout(1200);
check("adaptation en échec : légende revenue à la plage de la version (480 → 620 m), tuiles sans portée", /480 m/.test(await page.locator("[data-gd-terrain-legende='m']").textContent()) && /620 m/.test(await page.locator("[data-gd-terrain-legende='m']").textContent()) && /verrouillée/.test(await page.locator("[data-gd-terrain-portee]").textContent()) && !appels.slice(tuilesAvant).some((a) => /\/tuiles\/ter-test-a\/altitude\/.*\?min=500/.test(a)));
statistiquesIndisponibles = false;
await page.locator("[data-gd-terrain-mode-legende='verrouillee']").check();
check("retour à la légende verrouillée", /verrouillée/.test(await page.locator("[data-gd-terrain-portee]").textContent()));

// ——— Pente, ombrage, opacité ———
await page.locator("[data-gd-terrain-visible='pente']").check();
await page.locator("[data-gd-terrain-visible='ombrage']").check();
await page.locator("[data-gd-terrain-opacite='ombrage']").fill("0.3");
await page.waitForTimeout(1500);
check("Pente et Ombrage : tuiles demandées ; légende de pente fixe 0 → 45°", appels.some((a) => /\/tuiles\/ter-test-a\/pente\//.test(a)) && appels.some((a) => /\/tuiles\/ter-test-a\/ombrage\//.test(a)) && /45 °/.test(await page.locator("[data-gd-terrain-legende='°']").textContent()));

// ——— Courbes : jamais sous le seuil ———
const options = await page.locator("[data-gd-terrain-equidistance] option").evaluateAll((os) => os.map((o) => Number(o.value)));
check("équidistances proposées : jamais sous le seuil (0,25 m pour A)", options.length > 0 && options.every((e) => e >= 0.25) && options[0] === 0.25, options.join(","));
await page.locator("[data-gd-terrain-jeu='ter-test-b'] input").check();
const optionsB = await page.locator("[data-gd-terrain-equidistance] option").evaluateAll((os) => os.map((o) => Number(o.value)));
check("version B (seuil 1 m) : aucune équidistance sous 1 m ; seuil affiché", optionsB.every((e) => e >= 1) && optionsB[0] === 1 && /1 m/.test(await page.locator("[data-gd-terrain-equidistance-min]").textContent()), optionsB.join(","));
await page.locator("[data-gd-terrain-jeu='ter-test-a'] input").check();
await page.locator("[data-gd-terrain-courbes-visible]").check();
await page.locator("[data-gd-terrain-equidistance]").selectOption("1");
await page.waitForTimeout(1500);
const couchesListe = await page.locator("[data-gd-terrain-couche]").evaluateAll((ds) => ds.map((d) => d.dataset.gdTerrainCouche));
check("couches : « Courbes de niveau » dans la liste (Altitude, Pente, Orientation, Ombrage, Courbes de niveau), avec son opacité", couchesListe.join(",") === "altitude,pente,orientation,ombrage,contours" && (await page.locator("[data-gd-terrain-couche='contours']").textContent()).includes("Courbes de niveau") && !(await page.locator("[data-gd-terrain-opacite='contours']").isDisabled()), couchesListe.join(","));
check("courbes : tuiles vectorielles demandées à l'équidistance choisie", appels.some((a) => /\/courbes\/ter-test-a\/\d+\/\d+\/\d+\?equidistance=1$/.test(a)));

// ——— Alt+O : altitude au point ———
await page.evaluate(() => document.activeElement?.blur());
await page.keyboard.press("Alt+o");
check("Alt+O : outil Altitude au point actif", (await page.locator("[data-gd-terrain-outil='altitude']").getAttribute("aria-pressed")) === "true");
const canevas = await page.locator(".maplibregl-canvas").boundingBox();
await page.mouse.click(canevas.x + canevas.width / 2, canevas.y + canevas.height / 2);
await page.locator("[data-gd-terrain-altitude]").waitFor();
check("altitude au point : arrondie à la précision mesurée (RMSEz 0,08 m → 0,1 m) : « 512,3 m »", (await page.locator("[data-gd-terrain-altitude]").textContent()).trim() === "512,3 m");
check("altitude au point : bulle à l'endroit touché avec la valeur (« 512,3 m »)", ((await page.locator("[data-gd-terrain-bulle]").textContent()) ?? "").trim() === "512,3 m");
check("altitude au point : source, référence verticale et étiquette jointes", (await page.locator("[data-gd-terrain-point] [data-gd-terrain-sources]").count()) === 1 && /test seulement/.test(await page.locator("[data-gd-terrain-point] [data-gd-terrain-etiquette]").textContent()));
await page.screenshot({ path: join(OUT, "02-altitude-point.png") });

// ——— GWS-299 : une lecture remplacée est arrêtée, sa réponse tardive ne s'affiche jamais ———
{
  const motif = (url) => url.pathname === "/geodata/api/terrain/point";
  const demandes = [], arretees = [];
  let liberer; const retenue = new Promise((resolve) => { liberer = resolve; });
  const suivreArret = (r) => { if (motif(new URL(r.url()))) arretees.push(r.url()); };
  page.on("requestfailed", suivreArret);
  const lecture = async (route) => {
    const lu = parametresLus(route.request()), rang = demandes.push(route.request().url());
    if (rang === 1) await retenue;
    await route.fulfill({ json: { disponible: true, lon: Number(lu.get("lon")), lat: Number(lu.get("lat")), altitude: rang === 1 ? 599.9 : 501.2, echantillonnage: "bilineaire", source: source("ter-test-a", "Jeu synthétique A", 0.5) } }).catch(() => {});
  };
  await page.route(motif, lecture);
  const attendreDemandes = async (n) => { for (let i = 0; i < 100 && demandes.length < n; i++) await page.waitForTimeout(50); };
  await page.mouse.click(canevas.x + canevas.width / 2 + 9, canevas.y + canevas.height / 2);
  await attendreDemandes(1);
  await page.waitForTimeout(500); // deux clics distincts, jamais un double-clic
  await page.mouse.click(canevas.x + canevas.width / 2 - 9, canevas.y + canevas.height / 2);
  await page.locator("[data-gd-terrain-altitude]").getByText("501,2 m").waitFor();
  check("lecture remplacée : la première requête est arrêtée dans le navigateur", demandes.length === 2 && arretees.length === 1 && arretees[0] === demandes[0], `${demandes.length} demandes, ${arretees.length} arrêtées`);
  liberer();
  await page.waitForTimeout(500);
  check("réponse tardive : le dernier résultat reste affiché", (await page.locator("[data-gd-terrain-altitude]").textContent()).trim() === "501,2 m");
  await page.unroute(motif, lecture);
  page.off("requestfailed", suivreArret);
}

await verifierG14(page, "Portée horizontale", canevas);

// ——— Alt+U : profil ———
await page.evaluate(() => document.activeElement?.blur());
await page.keyboard.press("Alt+u");
check("Alt+U : outil Profil du terrain actif", (await page.locator("[data-gd-terrain-outil='profil']").getAttribute("aria-pressed")) === "true");
await page.mouse.click(canevas.x + 400, canevas.y + 300);
await page.mouse.click(canevas.x + 700, canevas.y + 400);
await page.mouse.dblclick(canevas.x + 900, canevas.y + 420);
await page.locator("[data-gd-terrain-profil]").waitFor();
const corps = appels.find((a) => a.startsWith("POST /geodata/api/terrain/profil"));
check("profil : ligne envoyée au service", !!corps);
check("profil : lacune grisée (jamais comblée), raccords entre jeux, segment interpolé en pointillé", (await page.locator("[data-gd-profil-lacune]").count()) === 1 && (await page.locator("[data-gd-profil-transition]").count()) === 2 && (await page.locator("[data-gd-profil-segment='interpole']").count()) >= 1 && (await page.locator("[data-gd-profil-segment='natif']").count()) >= 2);
check("O50 · profil : hors de l'emprise et sans donnée, chacun avec son étendue", /450 m – 500 m/.test(await page.locator("[data-gd-profil-lacunes] [data-gd-absence='hors-emprise']").textContent()) && /525 m – 550 m/.test(await page.locator("[data-gd-profil-lacunes] [data-gd-absence='sans-donnee']").textContent()));
check("profil : lacunes listées et raccords nommés", (await page.locator("[data-gd-profil-lacunes]").count()) === 1 && /Jeu synthétique A/.test(await page.locator("[data-gd-profil-raccords]").textContent()));
check("G09 : bilan d'échantillonnage distinct de la précision du profil", (await page.locator("[data-gd-profil-natifs]").textContent()) === "26" && (await page.locator("[data-gd-profil-interpoles]").textContent()) === "10" && (await page.locator("[data-gd-profil-sans-altitude]").textContent()) === "5");
await page.screenshot({ path: join(OUT, "03-profil.png") });
// La version locale impose le couple choisi. Changer de version retire immédiatement le profil.
// Les essais de visibilité à 390 px ont recréé le panneau : la liste des jeux est de nouveau pliée.
if (!await page.locator("[data-gd-terrain-details]").evaluate(d => d.open)) await page.locator("[data-gd-terrain-details] > summary").click();
await page.locator("[data-gd-terrain-jeu='ter-test-b'] input").check();
await page.locator("[data-gd-terrain-profil]").waitFor({ state: "detached" });
await page.evaluate(() => document.activeElement?.blur());
if ((await page.locator("[data-gd-terrain-outil='profil']").getAttribute("aria-pressed")) !== "true")
  await page.keyboard.press("Alt+u");
const appelLocal = page.waitForRequest(r => r.url().endsWith("/terrain/profil"));
await page.mouse.click(canevas.x + 400, canevas.y + 300);
await page.mouse.dblclick(canevas.x + 700, canevas.y + 400);
const local = (await appelLocal).postDataJSON();
check("Profil local lié à sa version et son empreinte", local.versionId === JEU_B.versionId && local.empreinte === JEU_B.empreinte && !("projectId" in local));
await page.locator("[data-gd-terrain-profil]").waitFor();
await page.locator("[data-gd-terrain-jeu='ter-test-a'] input").check();
await page.locator("[data-gd-terrain-profil]").waitFor({ state: "detached" });

// ——— Point hors couverture : jamais chiffré ———
await page.evaluate(() => document.activeElement?.blur());
await page.keyboard.press("Alt+o");
// Vue élargie (zoom 12 centré sur 7° E, 47° N) : un point à l'ouest du centre est hors de la couverture fictive
// (6,99–7,03° E) ; le panneau Données couvre le bord gauche de la carte.
// La caméra est lue dans la session de l'onglet (D-GD-61) : on attend que chaque recul de zoom soit appliqué et la carte immobile, au
// lieu d'un délai fixe — sur un banc lent, l'animation du double-clic du profil ou d'un recul n'était pas finie et le clic
// tombait encore dans la couverture (6,99° E).
const zoomCamera = async () => Number((await cameraGeoData(page))?.split(",")[2]);
const cameraImmobile = async () => {
  let avant = null;
  for (let i = 0; i < 40; i++) { const h = await cameraGeoData(page); if (h === avant) return; avant = h; await page.waitForTimeout(500); }
};
await cameraImmobile();
const zoomDepart = await zoomCamera();
for (const recul of [1, 2]) {
  await page.locator("[data-gd-barre-outil='zoom-moins']").click();
  await page.waitForFunction(`Number((${LIRE_CAMERA})?.split(",")[2]) <= ${zoomDepart - recul + 0.01}`, undefined, { timeout: 15000 });
}
await cameraImmobile();
await page.mouse.click(canevas.x + 420, canevas.y + 300);
const indispo = page.locator("[data-gd-terrain-point] [data-gd-terrain-indisponible]");
// La réponse du serveur, pas un délai : poste chargé, la lecture peut dépasser la seconde.
await attendu(indispo.or(page.locator("[data-gd-terrain-altitude]")).first().waitFor({ timeout: 15000 }), "réponse d’altitude hors couverture");
if (await indispo.count()) check("point hors couverture : « indisponible », aucune valeur", /indisponible/.test(await indispo.textContent()) && (await page.locator("[data-gd-terrain-altitude]").count()) === 0);
else check("point hors couverture : « indisponible », aucune valeur", false, appels.filter((a) => a.includes("/point")).join(" | "));

// ——— GEO-245 : comparer le MNT et le MNS, section pliée ———
const comparaison = page.locator("[data-gd-comparaison]"), sommaireComparaison = comparaison.locator(":scope > summary");
const appelsComparaison = () => appels.filter((a) => a.includes("/terrain/comparaison/"));
check("comparaison : pliée, rien n'est lu", (await comparaison.getAttribute("open")) === null && !appelsComparaison().length);
await sommaireComparaison.click();
await comparaison.locator("[data-gd-comparaison-absente]").waitFor();
check("comparaison : sans MNS publié, « Non évalué » et aucun calcul", !appelsComparaison().length);
await sommaireComparaison.click();
jeuxMns = [jeuMns({ code: "EPSG:3855", libelle: "Autre référence fictive" })];
await sommaireComparaison.click();
await comparaison.locator("[data-gd-comparaison-refus='references-differentes']").waitFor();
check("comparaison : deux références verticales, aucun calcul ni couche", !appelsComparaison().length && (await comparaison.locator("[data-gd-terrain-visible='hauteur']").count()) === 0);
await sommaireComparaison.click();
jeuxMns = [jeuMns()];
await sommaireComparaison.click();
await comparaison.locator("[data-gd-comparaison-bilan]").waitFor();
const texteBilan = (await comparaison.locator("[data-gd-comparaison-bilan]").innerText()).replace(/\s+/g, " ");
check("comparaison : plus grande hauteur, parts comparée, non évaluée et sous le MNT", /16,0 m/.test(texteBilan) && /45 %/.test(texteBilan) && /55 %/.test(texteBilan) && /0,6 %/.test(texteBilan), texteBilan);
check("comparaison : les deux jeux nommés, date absente « Non connue »", /Jeu synthétique A/.test(await comparaison.innerText()) && /Surface synthétique/.test(await comparaison.innerText()) && /Non connue/.test(await comparaison.innerText()));
await comparaison.locator("[data-gd-terrain-visible='hauteur']").check();
await page.waitForTimeout(1500);
check("comparaison : vue trop éloignée, le zoom nécessaire est dit et aucune tuile n'est demandée", /niveau de zoom 1[67]/.test(await comparaison.locator("[data-gd-comparaison-zoom-minimal]").innerText()) && !appelsComparaison().some((a) => a.includes("/tuiles/")));
// Un clic peut se perdre pendant l'animation précédente : on avance jusqu'à ce que le message parte.
for (let i = 0; i < 12 && await comparaison.locator("[data-gd-comparaison-zoom-minimal]").count(); i++) {
  await page.locator("[data-gd-barre-outil='zoom-plus']").click();
  await cameraImmobile();
}
for (let i = 0; i < 30 && !appelsComparaison().some((a) => a.includes("/tuiles/")); i++) await page.waitForTimeout(500);
check("comparaison : de près, tuiles de hauteur des deux versions demandées", appelsComparaison().some((a) => /\/comparaison\/ter-test-a\/ter-test-s\/tuiles\//.test(a)), appelsComparaison().slice(-3).join(" | "));
await comparaison.locator("[data-gd-terrain-visible='hauteur']").uncheck();
// GWS-421, GWS-450 : une seconde version du même produit se choisit dans la même section ; elle donne un écart.
secondeVersion = true;
await page.locator("[data-gd-terrain-produit='MNS']").check();
await page.locator("[data-gd-terrain-produit='MNT']").check();
const choixComparaison = comparaison.locator("[data-gd-comparaison-choix]");
await choixComparaison.locator("option[value='ter-test-a2']").waitFor({ state: "attached" });
check("comparaison : la surface reste proposée d'abord, le jeu affiché n'est jamais proposé", (await choixComparaison.inputValue()) === "ter-test-s" && (await choixComparaison.locator("option[value='ter-test-a']").count()) === 0);
await choixComparaison.selectOption("ter-test-a2");
await comparaison.locator("[data-gd-comparaison-bilan='ecart']").waitFor();
const texteEcart = (await comparaison.innerText()).replace(/\s+/g, " ");
check("comparaison : écart moyen, du plus bas au plus haut, signes écrits", /Écart moyen −0,4 m/.test(texteEcart) && /−3,2 m \/ \+1,1 m/.test(texteEcart) && /80 %/.test(texteEcart), texteEcart);
check("comparaison : deux jeux du même produit ne donnent jamais une hauteur", /Jeu affiché Jeu comparé/.test(texteEcart) && !/Hauteur au-dessus|MNS sous le MNT|bâtiment/.test(texteEcart.replace("Hauteur au-dessus du sol, ou écart entre deux jeux", "")));
await Promise.all([
  page.waitForRequest(/ter-test-a\/ter-test-a2\/tuiles\//, { timeout: 15_000 }),
  comparaison.locator("[data-gd-terrain-visible='hauteur']").check(),
]);
await comparaison.locator("[data-gd-terrain-legende='ecart']").waitFor();
check("comparaison : tuiles d'écart des deux versions, légende dans les deux sens", appelsComparaison().some((a) => /ter-test-a\/ter-test-a2\/tuiles\//.test(a)) && (await comparaison.locator("[data-gd-terrain-legende='ecart'] p").count()) === 7);
await page.setViewportSize({ width: 1440, height: 1600 });
await comparaison.screenshot({ path: join(OUT, "08-ecart-deux-jeux.png") });
await page.setViewportSize({ width: 1440, height: 900 });
await cameraImmobile();
await comparaison.locator("[data-gd-terrain-visible='hauteur']").uncheck();
check("comparaison : les dates des deux jeux restent lisibles", /Date des données 2026-01-15 2026-01-01/.test(texteEcart), texteEcart);
check("comparaison : la consigne vaut aussi au doigt", /touchez la carte/.test(texteEcart) && !/cliquez/i.test(texteEcart));
// Référence verticale différente ou inconnue : un motif, jamais un écart chiffré.
for (const [reference, motif] of [
  [{ statut: "declaree", code: "EPSG:3855", libelle: "Autre référence fictive", origine: "documentation", source: "fixture de test" }, "references-differentes"],
  [{ statut: "non-declaree", indice: null }, "reference-non-declaree"],
]) {
  referenceSeconde = reference;
  await page.locator("[data-gd-terrain-produit='MNS']").check();
  await page.locator("[data-gd-terrain-produit='MNT']").check();
  await choixComparaison.locator("option[value='ter-test-a2']").waitFor({ state: "attached" });
  await choixComparaison.selectOption("ter-test-a2");
  const refusEcart = comparaison.locator(`[data-gd-comparaison-refus='${motif}']`);
  await refusEcart.waitFor();
  check(`comparaison : ${motif}, écart refusé avec son motif, aucun chiffre ni couche`, /Écarts non évalués/.test(await refusEcart.innerText())
    && (await comparaison.locator("[data-gd-comparaison-bilan], [data-gd-terrain-visible='hauteur']").count()) === 0);
}
referenceSeconde = null;
await sommaireComparaison.click();
jeuxMns = [];
secondeVersion = false;
await page.locator("[data-gd-terrain-produit='MNS']").check();
await page.locator("[data-gd-terrain-produit='MNT']").check();

// ——— GWS-409 : exporter ce terrain, section pliée ———
const exportTerrain = page.locator("[data-gd-export-terrain]"), sommaireExport = exportTerrain.locator(":scope > summary");
const appelsExports = () => appels.filter((a) => a.includes("/terrain/exports"));
check("export : plié, rien n'est lu", (await exportTerrain.getAttribute("open")) === null && !appelsExports().length);
await sommaireExport.click();
await exportTerrain.locator("[data-gd-export-refus]").waitFor();
check("export : droit absent, le motif remplace le formulaire", /droits/.test(await exportTerrain.locator("[data-gd-export-refus]").innerText()) && (await exportTerrain.locator("[data-gd-export-preparer]").count()) === 0);
exportAutorise = true;
await page.locator("[data-gd-terrain-produit='MNS']").check();
await page.locator("[data-gd-terrain-produit='MNT']").check();
await exportTerrain.locator("[data-gd-export-preparer]").waitFor({ state: "attached" });
if ((await exportTerrain.getAttribute("open")) === null) await sommaireExport.click();
await exportTerrain.locator("[data-gd-export-preparer]").click();
await exportTerrain.locator("[data-gd-export-etat='en_attente']").waitFor();
await exportTerrain.locator("[data-gd-export-etat='pret']").waitFor({ timeout: 15000 });
const lignePrete = (await exportTerrain.locator("[data-gd-export-etat='pret']").innerText()).replace(/\s+/g, " ");
check("export : prêt, avec son rectangle, sa taille et son échéance à l'heure suisse", /Rectangle de \d.* m sur/.test(lignePrete) && /3,2 Mo/.test(lignePrete) && /10:00|10 h 00/.test(lignePrete), lignePrete);
const [fichierExport] = await Promise.all([page.waitForEvent("download"), exportTerrain.locator("[data-gd-export-telecharger]").first().click()]);
check("export : le fichier se télécharge sous son nom", fichierExport.suggestedFilename() === "relief.tif", fichierExport.suggestedFilename());
exportEnEchec = true;
await exportTerrain.locator("[data-gd-export-format]").selectOption("courbes-dxf");
check("export : le système et l'unité du DXF se lisent avant de le préparer", /Système EPSG:4326, coordonnées en degrés, altitudes en mètres\. Un logiciel de dessin/.test(await exportTerrain.locator("[data-gd-export-repere]").innerText()));
await exportTerrain.locator("[data-gd-export-preparer]").click();
await exportTerrain.locator("[data-gd-export-etat='echec']").waitFor({ timeout: 15000 });
check("export : un échec dit quoi changer", /équidistance plus petite/.test(await exportTerrain.locator("[data-gd-export-etat='echec']").innerText()) && exportsTerrain[0].equidistance === 0.25);
await sommaireExport.click();

// ——— MNS : le MNT n'est jamais affiché à sa place ———
await page.locator("[data-gd-terrain-produit='MNS']").check();
await page.locator("[data-gd-terrain-aucun]").waitFor();
check("MNS sans jeu publié : rien d'affiché, résultats du MNT effacés", (await page.locator("[data-gd-terrain-jeu]").count()) === 0 && (await page.locator("[data-gd-terrain-point]").count()) === 0);
// Réponse périmée : un catalogue MNT lent qui arrive après le choix du MNS est ignoré.
retardMNT = 1500;
await page.locator("[data-gd-terrain-produit='MNT']").check();
await page.locator("[data-gd-terrain-produit='MNS']").check();
await page.waitForTimeout(2500);
check("réponse périmée : le catalogue MNT arrivé après le choix du MNS est ignoré", (await page.locator("[data-gd-terrain-produit='MNS']").isChecked()) && (await page.locator("[data-gd-terrain-jeu]").count()) === 0 && (await page.locator("[data-gd-terrain-aucun]").count()) === 1);
retardMNT = 0;
await page.locator("[data-gd-terrain-produit='MNT']").check();

// ——— Terrain désactivé côté serveur ———
terrainActif = false;
// La première page n'est plus lue : elle est fermée avant d'ouvrir la suivante. Sa carte WebGL (rendu logiciel
// SwiftShader) restait active et disputait les deux cœurs du banc à la nouvelle page, qui ne s'affichait parfois pas
// dans les 30 s (attente de [data-geodata-page] en échec, sans autre erreur).
await page.close();
const p2 = await ctx.newPage();
p2.on("pageerror", (e) => erreurs.push(e.message));
await p2.goto(`${BASE}/geodata`);
await p2.locator("[data-geodata-page]").waitFor({ timeout: 60000 });
await p2.locator("[data-gd-terrain-bouton]").click();
await p2.locator("[data-gd-terrain-erreur]").waitFor();
check("terrain désactivé : message du serveur, aucune valeur", /pas activé/.test(await p2.locator("[data-gd-terrain-erreur]").textContent()));
await p2.close();
terrainActif = true;

// ——— Fond mondial à la demande (TER-09) : toute zone affichée, levé local prioritaire sur son emprise ———
modeMondial = true;
const pm = await ctx.newPage();
pm.on("pageerror", (e) => erreurs.push(e.message));
await pm.goto(`${BASE}/geodata#v=-7.106,33.53,13,0`);
await pm.locator(".maplibregl-canvas").waitFor({ timeout: 20_000 });
await pm.waitForTimeout(1000);
await pm.locator("[data-gd-terrain-bouton]").click();
await pm.locator("[data-gd-terrain-jeu='ter-test-mondial']").waitFor({ state: "attached" });
await pm.waitForTimeout(1500);
check("fond mondial : hors de tout levé (Benslimane, zoom 13), le fond mondial est choisi et ses tuiles demandées", (await pm.locator("[data-gd-terrain-jeu='ter-test-mondial'] input").isChecked()) && appels.some((a) => /\/tuiles\/ter-test-mondial\/altitude\/1[34]\//.test(a)), appels.filter((a) => a.includes("mondial")).slice(0, 2).join(" "));
check("fond mondial : « lu à la demande » dit avec le jeu", (await pm.locator("[data-gd-terrain-a-la-demande]").count()) === 1);
// Altitude au point : « chargement » d'abord, puis la valeur (nouvelle demande automatique), avec DOI et accès.
pointsChargement = 1;
await pm.evaluate(() => document.activeElement?.blur());
await pm.keyboard.press("Alt+o");
const cm = await pm.locator(".maplibregl-canvas").boundingBox();
const avantPoint = appels.filter((a) => a.includes("/terrain/point")).length;
await pm.mouse.click(cm.x + cm.width / 2, cm.y + cm.height / 2);
await pm.locator("[data-gd-terrain-altitude]").waitFor({ timeout: 15_000 });
check("altitude au point du fond mondial : « chargement » puis valeur, redemandée automatiquement", appels.filter((a) => a.includes("/terrain/point")).length - avantPoint === 2 && /221/.test(await pm.locator("[data-gd-terrain-altitude]").textContent()));
check("Sources et précision du fond mondial : DOI et accès « à la demande »", /10\.0000\/test\.seulement/.test(await pm.locator("[data-gd-terrain-point] [data-gd-terrain-sources]").textContent()) && /lu à la demande/.test(await pm.locator("[data-gd-terrain-point] [data-gd-terrain-sources]").textContent()));
await pm.screenshot({ path: join(OUT, "05-fond-mondial.png") });
// Zoom insuffisant : message, aucune tuile demandée sous le zoom minimal.
await pm.goto(`${BASE}/geodata#v=-7.106,33.53,6,0`);
await pm.locator(".maplibregl-canvas").waitFor({ timeout: 20_000 });
await pm.locator("[data-gd-terrain-bouton]").click();
await pm.locator("[data-gd-terrain-zoom-minimal]").waitFor();
await pm.waitForTimeout(1500);
check("fond mondial sous le zoom minimal (6 < 8) : message, aucune tuile demandée", /niveau de zoom 8/.test(await pm.locator("[data-gd-terrain-zoom-minimal]").textContent()) && !appels.some((a) => /\/tuiles\/ter-test-mondial\/[a-z]+\/[0-7]\//.test(a)));
// Levé local : la vue centrée sur son emprise le choisit (priorité TER-D16, plus fin) ; ailleurs, le fond mondial.
await pm.goto(`${BASE}/geodata#v=8.25,47.05,15,0`);
await pm.locator(".maplibregl-canvas").waitFor({ timeout: 20_000 });
await pm.locator("[data-gd-terrain-bouton]").click();
await pm.locator("[data-gd-terrain-jeu='ter-test-local']").waitFor({ state: "attached" });
await pm.waitForTimeout(1200);
check("levé local prioritaire sur son emprise : choisi quand la vue y est centrée", await pm.locator("[data-gd-terrain-jeu='ter-test-local'] input").isChecked());
// Source distante indisponible : tuiles refusées, nouveaux essais, puis « indisponible » dit (jamais une valeur).
tuilesMondialEnPanne = true;
await pm.goto(`${BASE}/geodata#v=2.35,48.85,12,0`);
await pm.locator(".maplibregl-canvas").waitFor({ timeout: 20_000 });
await pm.locator("[data-gd-terrain-bouton]").click();
await pm.locator("[data-gd-terrain-jeu='ter-test-mondial']").waitFor({ state: "attached" });
await attendu(pm.locator("[data-gd-terrain-tuiles-indisponibles]").waitFor({ timeout: 40_000 }), "avant « source distante indisponible (Paris) : nouveaux essais puis « indisponible » dit, aucune … »");
check("source distante indisponible (Paris) : nouveaux essais puis « indisponible » dit, aucune valeur estimée", (await pm.locator("[data-gd-terrain-tuiles-indisponibles]").count()) === 1 && appels.some((a) => /\/tuiles\/ter-test-mondial\/altitude\/1[23]\/.*essai=3/.test(a)), `${appels.filter((a) => a.includes("essai")).length} essais ; ${appels.slice(-4).join(" ")} ; choisi ${await pm.locator("[data-gd-terrain-jeu] input:checked").evaluate((i) => i.closest("[data-gd-terrain-jeu]").dataset.gdTerrainJeu).catch(() => "?")}`);
tuilesMondialEnPanne = false;
await pm.close();
// Téléphone (format Pixel 7, émulation — pas un appareil réel, porte G3 non passée) : le terrain remplit la vue en un geste,
// altitude au point en bulle à l'endroit touché.
const tel = await navigateur.newContext({ ...devices["Pixel 7"], storageState: await ctx.storageState() });
await intercepter(tel);
const pt = await tel.newPage();
pt.on("pageerror", (e) => erreurs.push(e.message));
await pt.goto(`${BASE}/geodata#v=-7.106,33.53,10,0`);
await pt.locator(".maplibregl-canvas").waitFor({ timeout: 20_000 });
await pt.locator("[data-gd-terrain-bouton]").click();
await pt.locator("[data-gd-terrain-resume-jeu]").waitFor();
await pt.waitForTimeout(1500);
await pt.screenshot({ path: join(OUT, "06-telephone-terrain.png") });
// Le crédit de licence se lit en entier : ni sous la barre d'outils de droite, ni sous la barre du bas.
const creditLibre = await pt.evaluate(() => {
  const r = (s) => document.querySelector(s)?.getBoundingClientRect();
  const c = r(".maplibregl-ctrl-attrib"), outils = r(".gd-barre-outils"), bas = r(".gd-barre-bas");
  return !!c && !!outils && !!bas && c.right <= outils.left && c.bottom <= bas.top;
});
check("téléphone : crédit du relief hors des barres", creditLibre);
check("téléphone : un geste (bouton Terrain) affiche l'altitude du fond mondial et sa légende adaptée à la vue", appels.some((a) => /\/tuiles\/ter-test-mondial\/altitude\//.test(a)) && /vue courante/.test((await pt.locator("[data-gd-terrain-portee]").textContent()) ?? ""));
await pt.locator("[data-gd-terrain-outil='altitude']").tap();
// Panneau ouvert en bas de l'écran : on touche la carte juste au-dessus de lui.
const volet = await pt.locator("[data-gd-volet-ouvert='terrain']").boundingBox();
const ct = await pt.locator(".maplibregl-canvas").boundingBox();
await pt.touchscreen.tap(ct.x + ct.width * 0.4, volet.y - 30);
await pt.locator("[data-gd-terrain-bulle]").waitFor({ timeout: 15_000 }).catch(async () => { await pt.screenshot({ path: join(OUT, "07-debug.png") }); });
await pt.waitForTimeout(500);
await pt.screenshot({ path: join(OUT, "07-telephone-bulle.png") });
check("téléphone : altitude au point en bulle à l'endroit touché", /221/.test((await pt.locator("[data-gd-terrain-bulle]").textContent()) ?? ""));
await tel.close();
modeMondial = false;

// ——— Interface anglaise : aucun résidu français dans le panneau Terrain ———
const en = await (await navigateur.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
await intercepter(en.context());
await en.goto(`${BASE}/inscription`);
await en.locator("[data-choix-langue]").selectOption("en");
await en.waitForFunction(() => document.documentElement.lang === "en");
await inscrireDansLaPage(en, `gd-terrain-en-${suffixe}@example.test`, MDP, BASE, { dejaSurLaPage: true });
await en.waitForURL(/\/(accueil|projets)/);
await verifierConcordance(en.context(), "en");
await verifierCatalogueInitial(en.context(), "en");
await en.goto(`${BASE}/geodata#v=7,47,14,0`);
await en.locator(".maplibregl-canvas").waitFor({ timeout: 20_000 });
await en.locator("[data-gd-terrain-bouton]").click();
await en.locator("[data-gd-terrain-jeu]").first().waitFor({ state: "attached" });
for (const c of ["pente", "ombrage"]) await en.locator(`[data-gd-terrain-visible='${c}']`).check();
await en.locator("[data-gd-terrain-courbes-visible]").check();
await en.locator("[data-gd-terrain-outil='altitude']").click();
const c2 = await en.locator(".maplibregl-canvas").boundingBox();
await en.mouse.click(c2.x + c2.width / 2, c2.y + c2.height / 2);
await en.locator("[data-gd-terrain-altitude]").waitFor();
await verifierG14(en, "Horizontal range", c2);
await en.locator("[data-gd-terrain-outil='profil']").click();
await en.mouse.click(c2.x + 400, c2.y + 300);
await en.mouse.dblclick(c2.x + 800, c2.y + 400);
await en.locator("[data-gd-terrain-profil]").waitFor();
await en.waitForTimeout(800);
const FR = /[éèêàùçœ«»]|\b(le|la|les|des|du|une|est|sont|pour|avec|aucun|aucune|sans|dans|sur|au|aux|et|ou|ce|cette|vos|votre|carte|couche|valeur)\b/i;
const textes = await en.evaluate(() => {
  const out = [];
  const exclu = (n) => { for (let e = n.parentElement; e; e = e.parentElement) { if (e.getAttribute("translate") === "no" || ["SCRIPT", "STYLE", "OPTION"].includes(e.tagName)) return true; const s = getComputedStyle(e); if (s.display === "none" || s.visibility === "hidden") return true; } return false; };
  const racines = [document.querySelector("[data-gd-volet-ouvert='terrain']"), document.querySelector("[data-gd-barre-outils]"), document.querySelector("[data-gd-terrain-bouton]")];
  for (const r of racines) {
    if (!r) continue;
    const w = document.createTreeWalker(r, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) { const t = n.textContent.replace(/\s+/g, " ").trim(); if (t.length >= 3 && !exclu(n)) out.push(t); }
    for (const e of r.querySelectorAll("[aria-label], [title]")) for (const a of ["aria-label", "title"]) { const v = e.getAttribute(a); if (v && v.length >= 3 && !e.closest("[translate='no']")) out.push(v); }
  }
  return out;
});
const residus = [...new Set(textes.filter((t) => FR.test(t)))];
writeFileSync(join(OUT, "residus-anglais.txt"), residus.join("\n"));
check("interface anglaise : panneau Terrain, bouton Terrain et barre d'outils sans résidu français", residus.length === 0, residus.slice(0, 8).join(" | "));
check("G09 : contrôle du profil traduit", /Profile quality check/.test(await en.locator("[data-gd-profil-controle] h4").textContent()));
check("interface anglaise : titres anglais (Terrain profile, Sources and accuracy)", /Terrain profile/.test(await en.locator("[data-gd-terrain-profil-resultat] h3").textContent()) && /Sources and accuracy/.test(await en.locator("[data-gd-terrain-rubrique-sources] h3").textContent()));
await en.screenshot({ path: join(OUT, "04-anglais.png") });
// Écart entre deux versions en anglais (GWS-421), au format ordinateur puis téléphone.
secondeVersion = true;
await en.goto(`${BASE}/geodata#v=7,47,18,0`);
await en.reload();
await en.locator("[data-gd-terrain-bouton]").click();
const compareEn = en.locator("[data-gd-comparaison]");
await compareEn.locator(":scope > summary").click();
await compareEn.locator("[data-gd-comparaison-choix]").selectOption("ter-test-a2");
await compareEn.locator("[data-gd-comparaison-bilan='ecart']").waitFor();
await compareEn.locator("[data-gd-terrain-visible='hauteur']").check();
await compareEn.locator("[data-gd-terrain-legende='ecart']").waitFor();
await compareEn.getByText("Mean difference").first().waitFor();
const ecartEn = (await compareEn.evaluate((r) => { const c = r.cloneNode(true); c.querySelectorAll("[translate='no'], option").forEach((e) => e.remove()); return c.textContent; })).replace(/\s+/g, " ");
check("interface anglaise : le produit de chaque jeu à comparer est traduit", (await compareEn.locator("[data-gd-comparaison-choix] optgroup").evaluateAll((g) => g.map((x) => x.label))).join() === "DTM");
check("interface anglaise : écart entre deux jeux traduit, nombres compris", /Mean difference/.test(ecartEn) && /−0\.4 m/.test(ecartEn) && /\+1\.1 m/.test(ecartEn) && !FR.test(ecartEn), ecartEn);
await en.setViewportSize({ width: 1440, height: 1600 });
await compareEn.screenshot({ path: join(OUT, "09-ecart-anglais.png") });
await en.setViewportSize({ width: 390, height: 1700 });
await en.waitForFunction(() => { const r = document.querySelector("[data-gd-comparaison]"); return r && r.clientWidth <= 390; });
check("écart à 390 px : rien ne déborde", await compareEn.evaluate((r) => r.scrollWidth <= r.clientWidth + 1));
await compareEn.screenshot({ path: join(OUT, "10-ecart-telephone.png") });
await en.setViewportSize({ width: 1440, height: 900 });
secondeVersion = false;
// Fond mondial en anglais (TER-09) : messages de zoom minimal et d'accès à la demande traduits.
modeMondial = true;
await en.goto(`${BASE}/geodata#v=-7.106,33.53,6,0`);
await en.locator(".maplibregl-canvas").waitFor({ timeout: 20_000 });
await en.locator("[data-gd-terrain-bouton]").click();
await en.locator("[data-gd-terrain-zoom-minimal]").waitFor();
await en.waitForTimeout(800);
const textesM = [await en.locator("[data-gd-terrain-zoom-minimal]").textContent(), await en.locator("[data-gd-terrain-a-la-demande]").textContent()];
check("interface anglaise : messages du fond mondial traduits", /Zoom in further/.test(textesM[0]) && /read on demand/.test(textesM[1]) && !textesM.some((t) => FR.test(t)), textesM.join(" | "));
modeMondial = false;

// C05-220 : la ligne du profil ouvert dans Source est dessinée sur la carte. La couleur de la ligne de profil (#5b3a8c) est
// relevée dans les ordres de dessin de la carte : relire son image prend plus de 30 s avec le rendu logiciel d'un banc chargé.
await en.addInitScript(() => {
  window.__violets = 0;
  const { uniform4f } = WebGL2RenderingContext.prototype, voulue = [0x5b, 0x3a, 0x8c].map((c) => c / 255);
  WebGL2RenderingContext.prototype.uniform4f = function (lieu, ...c) {
    if (voulue.every((v, k) => Math.abs(v - c[k]) < 0.004)) window.__violets++;
    return uniform4f.call(this, lieu, ...c);
  };
});
await en.goto(`${BASE}/geodata/source#v=7.02,47,14,0`);
await en.reload();
await en.locator('[data-gd-presentation-mode="profil"]').click();
await en.locator("[data-gd-source-profil-points]").fill("7.015 47\n7.025 47");
await en.waitForTimeout(3000);
const sansLigne = await en.evaluate(() => window.__violets);
await en.locator("[data-gd-source-profil-tracer]").click();
await en.locator("[data-gd-source-profil-resultat]").waitFor();
const avecLigne = await en.waitForFunction(() => window.__violets > 0, null, { timeout: 60_000 }).then(() => true, () => false);
check("C05-220 : la ligne du profil de Source est dessinée sur la carte, seulement après le tracé", sansLigne === 0 && avecLigne, `${sansLigne} avant`);

check("aucune erreur JavaScript", erreurs.length === 0, erreurs.slice(0, 3).join(" | "));
await navigateur.close();
console.log(echecs ? `\n${echecs} échec(s)` : "\nRecette du terrain (TER-05, TER-09) : tout est conforme.");
process.exit(echecs ? 1 : 0);
