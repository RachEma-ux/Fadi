#!/usr/bin/env node
/**
 * GDE-L13a et L13b (jalon J6) : recette transversale du diagramme géospatial sur P.118, lots L01 à L11.
 *
 * API réelle et base JETABLE seulement (E2E_HORS : jamais en préproduction). Le jeu P.118 est décrit par
 * `donnees/gde-p118.json` : des références et des empreintes, aucune donnée. Les couches réelles sont importées depuis leurs
 * fiches qualifiées par la chaîne administrative (`geodata:import-reference`), après contrôle de l'empreinte du fichier.
 *
 * Rapport par lot (`OUT/gde-p118-rapport.json` et `.md`) : `verifie`, `partiel` (vérifié en partie, le reste nommé
 * « non évalué »), `non-integre` (module absent de la base) ou `echec`. Seul `echec` fait échouer la recette ; `partiel`
 * et `non-integre` ne sont jamais comptés comme vérifiés. Les colonnes « accepté » et « déployé » appartiennent au maître
 * d'ouvrage et à la Release : elles restent vides. Les mesures de l'axonométrie (L13) sont écrites sans seuil : elles servent de
 * référence au passage suivant, sur le même banc (dessin logiciel, jamais une vraie carte graphique).
 *
 *   FADI_RECETTE_JETABLE=oui GEODATA_AMORCAGE=1 BASE_URL=http://localhost:3001 DATABASE_URL=… OUT=atelier-captures/gde-p118 \
 *     node apps/web/e2e/gde-p118.mjs
 */
import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { chromium } from "playwright";
import { createServer } from "vite";
import { chaineJusquAuPortfolio } from "./lib-gde-chaine.mjs";
import { brouillonAnalytique, imageDiagramme, refusGlb, sansWebGl2 } from "./lib-gde-ecrans.mjs";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { deplierSection } from "./lib-gde-sections.mjs";
import { visiterP118 } from "./lib-p118-planche.mjs";
import { recuperer } from "../../../scripts/geodata/donnees-lourdes.mjs";
import { interceptionStable } from "./lib-interception-stable.mjs";

await recuperer(); // Données lourdes hors du suivi Git (X-343) : la recette relit les octets livrés.

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/gde-p118";
const RACINE = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
if (process.env.FADI_RECETTE_JETABLE !== "oui" || process.env.GEODATA_AMORCAGE !== "1" || !process.env.DATABASE_URL
  || !["localhost", "127.0.0.1"].includes(new URL(BASE).hostname)) {
  throw new Error("Recette GDE P.118 : API locale, base jetable (FADI_RECETTE_JETABLE=oui), DATABASE_URL et GEODATA_AMORCAGE=1 requis.");
}
mkdirSync(OUT, { recursive: true });
const sha = (octets) => createHash("sha256").update(octets).digest("hex");
/** Empreinte que porte la version publiée d'une fiche (copie de `empreinteAttendue`, empreinte-fiche.ts). */
const empreinteVersion = (fiche) => {
  const v = fiche.version, f = v.empreinte.toLowerCase(), a = v.annexes;
  const suite = [a?.douars, a?.concepts, a?.tableau, a?.prixPublies].filter(Boolean).map((x) => `:${x.empreinte.toLowerCase()}`).join("");
  return v.tableau ? sha(`${f}:${v.tableau.empreinte.toLowerCase()}${suite}`) : f;
};
const lire = (chemin) => readFileSync(join(RACINE, chemin));
const npmApi = (script, args) => execFileSync("npm", ["run", "-s", script, "--workspace=@fadi/api", "--", ...args], { cwd: RACINE, env: process.env, encoding: "utf8" });
const base = execFileSync("git", ["rev-parse", "HEAD"], { cwd: RACINE, encoding: "utf8" }).trim();

// ── Rapport ───────────────────────────────────────────────────────────────────────────────────────────────────────────
const rapport = {
  format: "fadi-gde-p118-rapport/1", base, debut: new Date().toISOString(), lots: [],
  // `null` tant que l'axonométrie n'a pas été mesurée : jamais un zéro à la place d'une mesure absente.
  mesures: { banc: null, rassemble: null, ecarte: null, animation: null, note: "non mesurées (L13)" },
};
const consigner = (lot, etat, preuves = {}) => {
  rapport.lots.push({ lot, etat, preuves, accepte: null, deploye: null });
  console.log(`${etat === "verifie" ? "✓" : etat === "echec" ? "✗" : "·"} ${lot} : ${etat}${preuves.erreur ? ` (${preuves.erreur})` : ""}`);
};
/** Motif public d'un échec : première ligne du message, élément attendu et ligne de la recette, sans nombre décimal (aucune position recopiée). */
function motifEchec(e) {
  const texte = String(e?.message ?? e).replace(/\x1b\[\d+m/g, "");
  const attendu = /waiting for (?!navigation|event).*/.exec(texte)?.[0], ligne = /gde-p118\.mjs:\d+/.exec(String(e?.stack ?? ""))?.[0];
  return [texte.split("\n")[0], attendu, ligne].filter(Boolean).join(" · ").replace(/-?\d+[.,]\d+/g, "…").slice(0, 400);
}
async function lot(nom, fn) {
  let preuves;
  // Le rapport et le journal sont publics : voir `motifEchec`.
  try { preuves = await fn(); } catch (e) {
    consigner(nom, "echec", { erreur: motifEchec(e) });
    return;
  }
  // GDE-L13b : ce qui n'a pas pu être prouvé sur ce jeu est nommé ; le lot est « partiel », jamais compté vérifié.
  consigner(nom, preuves?.nonEvalue?.length ? "partiel" : "verifie", preuves);
}
/** Tableau des mesures ; « non évalué » pour ce que le navigateur n'a pas donné. */
function lignesMesures(m) {
  if (!m.rassemble || !m.ecarte) return [];
  const v = (n) => n === null || n === undefined ? "non évalué" : String(n);
  return [`| Axonométrie | Appels de dessin | Triangles | Rendu médian (ms) | Mémoire JavaScript (Mo) |`, `|---|---|---|---|---|`,
    ...[["Calques rassemblés", m.rassemble], ["Calques écartés", m.ecarte]].map(([nom, e]) =>
      `| ${nom} | ${v(e.appelsDessin)} | ${v(e.triangles)} | ${v(e.renduMedianMs)} | ${v(e.memoireMo)} |`), ``,
    `Animation : ${v(m.animation?.images)} images, trame médiane ${v(m.animation?.trameMedianeMs)} ms, la plus longue ${v(m.animation?.trameMaxMs)} ms.`, ``];
}
function ecrireRapport() {
  rapport.fin = new Date().toISOString();
  writeFileSync(join(OUT, "gde-p118-rapport.json"), JSON.stringify(rapport, null, 2) + "\n");
  const lignes = rapport.lots.map((l) => `| ${l.lot} | ${l.etat} | ${[l.preuves.note ?? l.preuves.erreur ?? Object.keys(l.preuves).filter((k) => k !== "nonEvalue").join(", "),
    ...(l.preuves.nonEvalue ?? []).map((n) => "non évalué : " + n)].join(" ; ")} | | |`);
  writeFileSync(join(OUT, "gde-p118-rapport.md"), [
    `# Recette GDE P.118 (GDE-L13a, L13b)`, ``, `Base \`${base}\`, du ${rapport.debut} au ${rapport.fin} (UTC).`, ``,
    `| Lot | État | Preuves | Accepté | Déployé |`, `|---|---|---|---|---|`, ...lignes, ``,
    `Mesures (L13) : ${rapport.mesures.note}.`, ``, ...lignesMesures(rapport.mesures),
  ].join("\n"));
}

/**
 * Capture pour les artefacts publics de la CI : le dessin du diagramme (plan SVG, aperçu 3D, carte) est masqué par un
 * aplat posé en style, car le masque de Playwright passe sous une boîte de dialogue modale ; seuls les panneaux, verdicts et textes restent lisibles. Aucune coordonnée ni cadrage du site n'est publié.
 */
const MASQUE_CAPTURE = "svg[role=img], .gd-feuille svg:not(button svg, summary svg), .gd-diagramme-grille > section > h3 > [translate=no], .gd-choix-revision > [translate=no], .gd-diagramme footer input, canvas, .maplibregl-map, [data-gd-apercu-3d]";
const capturer = async (page, path) => {
  const style = await page.addStyleTag({ content: `:is(${MASQUE_CAPTURE}){filter:brightness(0) invert(.6)!important;background:#000!important}
    :is(${MASQUE_CAPTURE}) *{visibility:hidden!important}` });
  try {
    await page.screenshot({ path });
  } finally {
    await style.evaluate((el) => el.remove());
  }
};

// ── Jeu P.118 : références et empreintes ─────────────────────────────────────────────────────────────────────────────
const jeu = JSON.parse(lire("apps/web/e2e/donnees/gde-p118.json"));
assert.equal(sha(lire(jeu.zone.fichier)), jeu.zone.empreinte, "Fichier P.118 modifié : empreinte différente du manifeste");
const parcelle = JSON.parse(lire(jeu.zone.fichier));
const sommets = parcelle.vertexOrder.map((id) => {
  const b = parcelle.bornesWgs84FromSource.find((x) => x.id === id);
  assert.equal(b?.wgs84.frame, jeu.zone.repere);
  return [b.wgs84.lon, b.wgs84.lat];
});
const fiches = new Map(jeu.calques.map((c) => {
  const fiche = JSON.parse(lire(`docs/geodata/sources/${c.fiche}.json`));
  assert.equal(fiche.version.empreinte, c.empreinte, `${c.fiche} : empreinte de la fiche différente du manifeste`);
  assert.equal(sha(lire(`docs/geodata/sources/${fiche.version.fichier}`)), c.empreinte, `${c.fiche} : fichier livré différent de sa fiche`);
  assert.equal(fiche.version.synthetique, false, `${c.fiche} : le jeu P.118 n'admet que des versions réelles`);
  assert.equal(fiche.version.droits.export, "autorise", `${c.fiche} : droit d'export non autorisé par la fiche`);
  return [c.fiche, fiche];
}));

// Modèle pur lu par Vite, comme les recettes GDE-11 et L05 : validateur du contrat, encodage des calques DXF, timeline.
const vite = await createServer({ root: join(RACINE, "apps/web"), configFile: false, logLevel: "error",
  server: { middlewareMode: true, hmr: false }, optimizeDeps: { noDiscovery: true, include: [] } });
const modele = (f) => vite.ssrLoadModule(join(RACINE, "packages/geodata-model/src", f));
const { lireDefinitionDiagramme } = await modele("contrats-diagramme.ts");
const { calqueDxf } = await modele("export-diagramme.ts");
const gabaritsPresents = existsSync(join(RACINE, "packages/geodata-model/src/gabarits-plan.ts"));
const { gabaritsPlan, resoudrePlan } = gabaritsPresents ? await modele("gabarits-plan.ts") : {};
const timelinePresente = existsSync(join(RACINE, "packages/geodata-model/src/timeline-diagramme.ts"));

const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
await db.connect();
const navigateur = interceptionStable(await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined,
  args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] }));
try {
  const page = await navigateur.newPage({ viewport: { width: 1280, height: 900 }, acceptDownloads: true });
  const pagePrincipale = page;
  page.setDefaultTimeout(30000);
  /** Même compte dans un autre contexte (téléphone, navigateur sans WebGL2), fermé après usage. */
  const ailleurs = async (moteur, options, geste) => {
    const contexte = await moteur.newContext({ ...options, storageState: await page.context().storageState() });
    try {
      const autre = await contexte.newPage();
      autre.setDefaultTimeout(30000);
      autre.on("pageerror", (e) => erreurs.push(e.message));
      return await geste(autre);
    } finally { await contexte.close(); }
  };
  const erreurs = [], sorties = [];
  page.on("pageerror", (e) => erreurs.push(e.message));
  // Le rapport part dans les artefacts d'une CI publique : seule l'origine d'une sortie est notée (une adresse de tuile
  // ou de service porterait le cadrage du site).
  page.on("request", (r) => { const u = new URL(r.url()); if (u.origin !== new URL(BASE).origin && !/^(data|blob):/.test(r.url())) sorties.push(u.origin); });

  // ── Amorçage : compte de recette, rôles, import des fiches qualifiées (empreinte contrôlée par la chaîne) ──
  const courriel = `gde-p118-${Date.now().toString(36)}@example.test`;
  await inscrireDansLaPage(page, courriel, randomBytes(18).toString("hex"), BASE);
  await page.waitForURL(/\/(accueil|projets)/);
  for (const role of ["gestionnaire-donnees", "responsable-publication"]) npmApi("geodata:role", ["--email", courriel, "--role", role]);
  for (const c of jeu.calques) {
    const sortie = npmApi("geodata:import-reference", ["--fiche", c.fiche, "--preparateur", courriel, "--publier-par", courriel]);
    assert.match(sortie, /Version (\S+ )?publiée|Version déjà présente/, `${c.fiche} publiée`);
  }
  // Appels dans la page : cookie réel, même origine.
  const appel = async (methode, chemin, corps) => page.evaluate(async ({ methode, chemin, corps }) => {
    const r = await fetch("/geodata/api/" + chemin, { method: methode, headers: corps ? { "Content-Type": "application/json" } : {}, body: corps ? JSON.stringify(corps) : undefined });
    const type = r.headers.get("content-type") ?? "";
    if (type.includes("json")) return { statut: r.status, corps: await r.json() };
    const octets = new Uint8Array(await r.arrayBuffer());
    return { statut: r.status, type, octets: Array.from(octets) };
  }, { methode, chemin, corps });
  const ok = async (methode, chemin, corps, attendu = [200, 201]) => {
    const r = await appel(methode, chemin, corps);
    assert.ok([attendu].flat().includes(r.statut), `${methode} ${chemin} → ${r.statut} ${JSON.stringify(r.corps ?? "").slice(0, 300)}`);
    return r.corps ?? r;
  };
  await page.goto(BASE + "/geodata");

  // Couches retrouvées par l'empreinte de leur version : jamais par le titre.
  const couches = new Map();
  for (const c of jeu.calques) {
    const titre = fiches.get(c.fiche).couche?.titre ?? fiches.get(c.fiche).titre;
    const { couches: trouvees } = await ok("GET", "catalogue?q=" + encodeURIComponent(titre.slice(0, 60)));
    // Empreinte de la version : celle du fichier, ou, avec un tableau de valeurs et des annexes, la suite composée par la
    // chaîne d'import (même calcul que `empreinteAttendue`, apps/api/src/lib/geodata/empreinte-fiche.ts).
    const attendue = empreinteVersion(fiches.get(c.fiche));
    const k = trouvees.find((x) => x.version.empreinte === attendue);
    assert.ok(k, `${c.fiche} : aucune couche publiée avec l'empreinte ${attendue}`);
    couches.set(c.fiche, { coucheId: k.id, versionId: k.version.id, empreinte: k.version.empreinte, titre: k.titre,
      attribution: k.version.attribution, raster: k.typeGeometrie === "raster",
      preuve: { crs: k.version.crsSource, empreinte: k.version.empreinte, qualification: k.version.qualification?.etat } });
  }
  const id = (fiche) => couches.get(fiche).coucheId;
  const composition = (visibleRaster) => ({
    version: 1, fond: "neutre", camera: null,
    couches: jeu.calques.map((c) => ({ coucheId: id(c.fiche), versionId: couches.get(c.fiche).versionId, style: c.style,
      opacite: c.opacite ?? 1, filtre: null, visible: c.style.mode === "raster" ? visibleRaster : true })),
  });
  const [{ COMPOSITION_INITIALE }] = await Promise.all([modele("composition.ts")]);
  const carteDe = (visibleRaster) => ({ ...COMPOSITION_INITIALE, couches: composition(visibleRaster).couches });

  // ── Zone P.118 : quatre bornes S01, repère géographique, provenance et note CRS de la fiche ──
  const zone = await ok("POST", "zones", { nature: "zone", nom: jeu.zone.nom, provenance: jeu.zone.provenance,
    texte: parcelle.crsHypothesis, provenanceDetail: parcelle.sourceBlock, geometrie: { type: "Polygon", coordinates: [[...sommets, sommets[0]]] } });
  const ecart = Math.abs(zone.aireM2 - parcelle.areaLambert) / parcelle.areaLambert;
  assert.ok(ecart <= jeu.zone.aireToleranceRelative, `aire PostGIS ${zone.aireM2} m² vs Lambert ${parcelle.areaLambert} m²`);
  consigner("Zone P.118", "verifie", { zoneId: zone.id, revision: zone.revision, aireM2: zone.aireM2, aireLambertM2: parcelle.areaLambert, ecartRelatif: ecart });

  // ── L02 : découpage analytique PostGIS de la zone par les communes, résultat immuable et relu ──
  let decoupage, definitionL02, compoL02;
  await lot("L02 découpage", async () => {
    const communes = couches.get("hcp-rgph2024-population-communes");
    const compo = { ...COMPOSITION_INITIALE, couches: [{ coucheId: communes.coucheId, versionId: communes.versionId, visible: true, opacite: 1, filtre: null, style: { mode: "categories" } }] };
    const carte = await ok("POST", "cartes", { nom: "GDE P.118 · découpage", composition: compo });
    const d = {
      format: "geospatial-diagram/1", id: "p118-l02", revision: 1, gabarit: { id: "plan", version: "1" },
      demande: { format: "geospatial-diagram-reference/1", zone: { zoneId: zone.id, revision: zone.revision, crsSource: "OGC:CRS84" },
        composition: { carteId: carte.id, revision: carte.revision }, methode: { id: "gde-intersection-laea", version: "2" } },
      sources: [{ coucheId: communes.coucheId, versionId: communes.versionId, empreinte: communes.empreinte, analytique: true,
        spatial: { crsSource: "OGC:CRS84", unite: "deg", vertical: { etat: "sans objet" },
          repereLocal: { id: "laea-zone", origine: [0, 0, 0], axes: ["E", "N", "Z"], unite: "m", transformation: { id: "laea-wgs84-zone", version: "1" } } } }],
      decoupage: { mode: "zone", tolerance: 0, unite: "m" }, disponibilite: { etat: "disponible" }, resultats: [],
      presentation: { carte: compo, legende: [], masque: null, projection: "orthographique", espacementM: 0, annotations: [] },
    };
    const premier = await ok("POST", "decoupages", d);
    const codes = [...new Set(premier.resultat.objets.map((o) => o.code))].sort();
    assert.ok(codes.includes(jeu.attendus.communeIntersectee.code), `commune attendue absente : ${codes.join(", ")}`);
    assert.ok(Math.abs(premier.resultat.aireZoneM2 - parcelle.areaLambert) / parcelle.areaLambert <= jeu.zone.aireToleranceRelative);
    assert.ok(premier.resultat.aireCouverteM2 > 0 && premier.resultat.aireCouverteM2 <= premier.resultat.aireZoneM2 * (1 + 1e-9));
    // Empreintes comparées, jamais les résultats : un écart ne recopie pas la projection centrée sur la zone dans le rapport.
    // JSON canonique (clés triées) : la base rend les objets jsonb avec un autre ordre de clés.
    const canon = (v) => Array.isArray(v) ? `[${v.map(canon).join(",")}]` : v && typeof v === "object"
      ? `{${Object.keys(v).sort().map((k) => JSON.stringify(k) + ":" + canon(v[k])).join(",")}}` : JSON.stringify(v);
    const empreinte = (r) => sha(canon(r));
    assert.equal(empreinte(await ok("POST", "decoupages/relire", { ...d, resultats: [premier.reference] })), empreinte(premier), "relecture identique");
    assert.equal(empreinte(await ok("POST", "decoupages", d)), empreinte(premier), "même entrée, même résultat");
    decoupage = premier.reference;
    definitionL02 = { definition: { ...d, resultats: [premier.reference] }, carte: compo };
    compoL02 = compo;
    return { reference: premier.reference, codes, aireZoneM2: premier.resultat.aireZoneM2, aireCouverteM2: premier.resultat.aireCouverteM2 };
  });

  // ── L03 : diagramme P.118 dans Études (interface réelle), brouillon, réouverture, publication figée ──
  const carteDiagramme = await ok("POST", "cartes", { nom: "GDE P.118 · diagramme", composition: carteDe(true) });
  let diagramme;
  /** Carte du diagramme préparé depuis l'écran (GDE-L06), rouverte en anglais. */
  let carteEcran;
  const ouvrirDiagramme = async (carte = carteDiagramme, page = pagePrincipale) => {
    await page.goto(`${BASE}/geodata#carte=${carte.id}&z=${zone.id}`);
    await page.locator("[data-gd-menu]").click();
    const etudes = page.locator('[data-gd-volet="etudes"]');
    if (!(await etudes.isVisible())) await page.locator("[data-gd-menu-cartes]").click();
    await etudes.click();
    await page.locator('[data-gd-section-etudes="zones"] > summary').click();
    const li = page.locator(`[data-gd-zone="${zone.id}"]`);
    await li.locator("[data-gd-diagramme]").click();
    const d = page.getByRole("dialog");
    await d.locator('[data-gd-reglage="carte"]').first().waitFor();
    return d;
  };
  await lot("L03 calques et révisions", async () => {
    const d = await ouvrirDiagramme();
    const ordre = [...jeu.calques].reverse().map((c) => id(c.fiche));
    assert.deepEqual(await d.locator('[data-gd-reglage="carte"]').evaluateAll((ls) => ls.map((l) => l.querySelector("[id]")?.id ?? "")).then((ids) => ids.length), 3);
    await d.getByRole("button", { name: "Enregistrer le brouillon", exact: true }).click();
    await d.getByText("Brouillon enregistré", { exact: true }).waitFor();
    const { revisions } = await ok("GET", "diagrammes?zoneId=" + encodeURIComponent(zone.id));
    assert.equal(revisions.length, 1);
    diagramme = revisions[0];
    const relu = await ok("GET", `diagrammes/${diagramme.id}/1`);
    assert.deepEqual(relu.carte.couches.map((k) => k.coucheId), jeu.calques.map((c) => id(c.fiche)), "ordre de composition relu");
    await d.getByRole("button", { name: "Publier", exact: true }).click();
    await d.getByRole("button", { name: "Confirmer la publication", exact: true }).click();
    await d.getByText("Publication figée", { exact: true }).first().waitFor();
    const apres = (await ok("GET", "diagrammes?zoneId=" + encodeURIComponent(zone.id))).revisions;
    const publie = apres.find((v) => v.etat === "publie");
    assert.ok(publie, "révision publiée");
    diagramme = publie;
    const refus = await appel("POST", "diagrammes", { zoneId: zone.id, revisionZone: zone.revision, nom: "écriture concurrente", mode: "rectangle",
      carte: carteDe(true), traces: ["contour", "sommets"].map((type) => ({ type, visible: true, opacite: 1 })), precedent: { id: publie.id, revision: publie.revision } });
    assert.notEqual(refus.statut, 200, "une publication n'est jamais modifiée");
    // Les calques sont lus (nom et version de chaque couche) avant la capture : l'état de lecture n'est pas figé.
    await page.waitForFunction(() => !document.querySelector("dialog[open]")?.textContent?.includes("Vérification des sources"));
    assert.equal(await d.getByText(/gdcou_|gdver_/).count(), 0, "aucun identifiant technique à l'écran");
    if (OUT) await capturer(page, join(OUT, "gde-p118-fr1280-diagramme.png"));
    // Onglet Calques : nom et version de chaque couche, jamais l'identifiant technique.
    await d.getByRole("button", { name: "Calques", exact: true }).click();
    await d.evaluate((el) => { el.scrollTop = 0; el.querySelectorAll("aside, .geodata-page").forEach((x) => { x.scrollTop = 0; }); });
    assert.equal(await d.getByText(/gdcou_|gdver_/).count(), 0, "aucun identifiant technique dans Calques");
    if (OUT) await capturer(page, join(OUT, "gde-p118-fr1280-calques.png"));
    return { diagrammeId: publie.id, revision: publie.revision, ordreAffiche: ordre, refusEcriture: refus.statut };
  });

  // ── L01 : définition enregistrée relue en base et validée par le contrat pur ──
  let definition;
  await lot("L01 contrat", async () => {
    assert.ok(diagramme, "diagramme publié requis (L03)");
    const { rows: [r] } = await db.query("SELECT definition FROM geodata_diagrammes WHERE id=$1 AND revision=$2", [diagramme.id, diagramme.revision]);
    definition = lireDefinitionDiagramme(r.definition);
    assert.ok(definition, "définition valide pour geospatial-diagram/1");
    assert.equal(definition.format, "geospatial-diagram/1");
    assert.equal(definition.demande.zone.zoneId, zone.id);
    assert.equal(definition.demande.zone.revision, zone.revision);
    const sources = new Map(definition.sources.map((s) => [s.coucheId, s]));
    for (const c of jeu.calques) {
      assert.equal(sources.get(id(c.fiche))?.versionId, couches.get(c.fiche).versionId, `${c.fiche} : version`);
    }
    // Référence de la zone seulement (identifiant et révision) : aucune géométrie ni cadrage dans le rapport public.
    return { format: definition.format, sources: definition.sources.length, zone: { zoneId: definition.demande.zone.zoneId, revision: definition.demande.zone.revision } };
  });

  // ── T11 (E66) : le même diagramme publié, de Studio 05 au Portfolio, avant toute autre révision de la zone ──
  await lot("T11 chaîne GeoData, Studio, Portfolio", async () => {
    assert.ok(diagramme, "diagramme publié requis (L03)");
    return chaineJusquAuPortfolio({ page, navigateur, base: BASE, db, zone, parcelle, diagramme, capturer: (p, nom) => capturer(p, join(OUT, nom)) });
  });

  // ── J5 (E66) : visite de P.118 dans la Planche, de l'accueil à la direction, dessiné depuis l'exemple du dépôt ──
  await lot("J5 visite de P.118", () => visiterP118({ page, base: BASE, capturer: (p, nom) => capturer(p, join(OUT, nom)) }));

  // ── L05 : exports sous verdict serveur. Raster visible : refus motivé ; raster masqué : SVG, PDF, DXF, calque seul ──
  await lot("L05 exports", async () => {
    assert.ok(diagramme, "diagramme publié requis (L03)");
    const altitude = id("copernicus-dem-mar-altitude");
    const refuse = await ok("POST", `diagrammes/${diagramme.id}/${diagramme.revision}/exports`, { format: "svg" });
    assert.equal(refuse.etat, "refuse");
    assert.deepEqual(refuse.refus.map((x) => x.coucheId), [altitude], "seul le calque matriciel bloque, avec son motif");
    assert.equal(refuse.fichier, null);
    // Même refus dans l'interface (Alt+N sur la révision publiée).
    const d = await ouvrirDiagramme();
    await d.getByRole("button", { name: "Révisions", exact: true }).click();
    await deplierSection(d, "revisions");
    await d.getByRole("button", { name: "Rouvrir", exact: true }).click();
    await d.locator(".gd-choix-revision").filter({ hasText: "Publication figée" }).first().click();
    await d.getByText("Révision ouverte", { exact: true }).waitFor();
    // Comme T07 : focus rendu au diagramme (le bouton de révision cliqué a quitté la liste) avant le raccourci.
    await d.locator("[data-gd-exporter-diagramme]:not([disabled])").waitFor();
    await d.locator("section h3").first().click();
    await page.keyboard.press("Alt+n");
    await d.locator('[data-gd-export-verdict="refuse"]').waitFor();
    assert.equal(await d.locator(`[data-gd-export-refus="${altitude}"]`).count(), 1);
    await capturer(page, join(OUT, "gde-p118-fr1280-export-refus.png"));

    // Nouvelle révision sans le raster (geste de l'utilisateur, jamais une omission silencieuse).
    const copie = await ok("POST", "diagrammes", { zoneId: zone.id, revisionZone: zone.revision, nom: "P.118 sans altitude", mode: "rectangle",
      carte: carteDe(false), traces: ["contour", "sommets"].map((type) => ({ type, visible: true, opacite: 1 })) });
    const chemin = `diagrammes/${copie.id}/${copie.revision}/exports`;
    const svg = await ok("POST", chemin, { format: "svg" });
    assert.equal(svg.etat, "autorise", JSON.stringify(svg.refus));
    const fichier = (r) => ok("GET", r.fichier.replace("/geodata/api/", ""));
    const octetsSvg = Buffer.from((await fichier(svg)).octets);
    const lu = await page.evaluate((texte) => {
      const doc = new DOMParser().parseFromString(texte, "image/svg+xml");
      return { erreur: doc.getElementsByTagName("parsererror").length, groupes: [...doc.querySelectorAll("g[data-couche]")].map((g) => g.getAttribute("data-couche")),
        images: doc.querySelectorAll("image, foreignObject").length, meta: JSON.parse(doc.querySelector("metadata").textContent) };
    }, octetsSvg.toString("utf8"));
    const vectoriels = jeu.calques.filter((c) => c.style.mode !== "raster").map((c) => id(c.fiche));
    assert.equal(lu.erreur, 0);
    assert.deepEqual(lu.groupes, vectoriels, "un groupe par calque, dans l'ordre de composition");
    assert.equal(lu.images, 0);
    assert.equal(lu.meta.fond.inclus, false);
    for (const c of jeu.calques.filter((x) => x.style.mode !== "raster")) {
      assert.equal(lu.meta.calques.find((m) => m.coucheId === id(c.fiche))?.attribution, fiches.get(c.fiche).version.attribution, `${c.fiche} : attribution`);
    }
    assert.equal(sha(Buffer.from((await fichier(svg)).octets)), sha(octetsSvg), "deux remises, même fichier");
    const pdf = Buffer.from((await fichier(await ok("POST", chemin, { format: "pdf" }))).octets);
    assert.equal(pdf.subarray(0, 8).toString("latin1"), "%PDF-1.4");
    const dxf = Buffer.from((await fichier(await ok("POST", chemin, { format: "dxf" }))).octets).toString("latin1");
    for (const v of vectoriels) assert.ok(dxf.includes(`\nLAYER\n2\n${calqueDxf("CALQUE_" + v)}\n`), `calque DXF de ${v}`);
    const communes = id("hcp-rgph2024-population-communes");
    const seul = await ok("POST", chemin, { format: "svg", calque: communes });
    const groupesSeul = await page.evaluate((t) => [...new DOMParser().parseFromString(t, "image/svg+xml").querySelectorAll("g[data-couche]")].map((g) => g.getAttribute("data-couche")),
      Buffer.from((await fichier(seul)).octets).toString("utf8"));
    assert.deepEqual(groupesSeul, [communes]);
    return { refusRaster: refuse.id, autorise: svg.id, empreinteSvg: sha(octetsSvg), attributions: svg.attributions, octets: { svg: octetsSvg.length, pdf: pdf.length, dxf: dxf.length } };
  });

  // GDE-L11 : export GLB de la révision P.118 sans calque matriciel, relu (nœuds par calque, identifiants de version),
  // deux remises identiques ; la révision publiée avec l'altitude matricielle est refusée avec le motif de ce calque.
  await lot("L11 export GLB", async () => {
    assert.ok(diagramme && definitionL02, "révision L03 et résultat L02 requis");
    const fichier = async (r) => Buffer.from((await ok("GET", r.fichier.replace("/geodata/api/", ""))).octets);
    // Le GLB se tire des surfaces L02 : diagramme analytique portant le résultat épinglé du découpage de P.118.
    // Gabarit Superposition (seul gabarit analytique enregistrable) : même découpage L02, calculé par la route, épinglé.
    // Superposition : au moins deux calques visibles, ici les provinces et les communes, tous deux analytiques.
    const deux = ["hcp-rgph2024-population-provinces", "hcp-rgph2024-population-communes"].map((f) => couches.get(f));
    const compo = { ...COMPOSITION_INITIALE, couches: deux.map((c) => ({ coucheId: c.coucheId, versionId: c.versionId, visible: true, opacite: 1, filtre: null, style: { mode: "categories" } })) };
    const carte = await ok("POST", "cartes", { nom: "GDE P.118 · GLB", composition: compo });
    const base = definitionL02.definition, source0 = base.sources[0];
    const demande = { ...base, id: "p118-l11", gabarit: { id: "superposition", version: "1" }, resultats: [],
      demande: { ...base.demande, composition: { carteId: carte.id, revision: carte.revision } },
      sources: deux.map((c) => ({ ...source0, coucheId: c.coucheId, versionId: c.versionId, empreinte: c.empreinte })),
      presentation: { ...base.presentation, carte: compo } };
    const calcul = await ok("POST", "decoupages", demande);
    const analytique = await ok("POST", "diagrammes", { zoneId: zone.id, revisionZone: zone.revision, nom: "P.118 · GLB", mode: "rectangle",
      carte: compo, definition: { ...demande, resultats: [calcul.reference] },
      feuille: { gabarit: "superposition", version: "1", orientation: "portrait", legende: "dessous", terrain: null },
      traces: ["contour", "sommets"].map((type) => ({ type, visible: true, opacite: 1 })) });
    const chemin = `diagrammes/${analytique.id}/${analytique.revision}/exports`;
    const glb = await ok("POST", chemin, { format: "glb", espacementM: 0 });
    assert.equal(glb.etat, "autorise", JSON.stringify(glb.refus));
    const octets = await fichier(glb);
    assert.equal(octets.readUInt32LE(0), 0x46546c67, "en-tête glTF");
    assert.equal(octets.readUInt32LE(4), 2, "glTF 2.0");
    assert.equal(octets.readUInt32LE(8), octets.length, "longueur déclarée");
    const longueurJson = octets.readUInt32LE(12);
    assert.equal(octets.readUInt32LE(16), 0x4e4f534a, "bloc JSON");
    const gltf = JSON.parse(octets.subarray(20, 20 + longueurJson).toString("utf8").trimEnd());
    const calques = gltf.nodes.filter((n) => n.extras?.coucheId && n.extras?.rang !== undefined);
    assert.deepEqual(calques.map((n) => [n.extras.coucheId, n.extras.versionId]).sort(), deux.map((c) => [c.coucheId, c.versionId]).sort(), "un nœud par calque, version figée");
    assert.ok(gltf.nodes.some((n) => n.name === analytique.id), "racine nommée par le diagramme");
    assert.equal(sha(await fichier(await ok("POST", chemin, { format: "glb", espacementM: 0 }))), sha(octets), "deux remises, même fichier");
    // La révision publiée de L03 (avec l'altitude matricielle, sans résultat L02) n'a pas de GLB : refus motivé, aucun fichier.
    const refuse = await ok("POST", `diagrammes/${diagramme.id}/${diagramme.revision}/exports`, { format: "glb", espacementM: 0 });
    assert.equal(refuse.etat, "refuse");
    assert.equal(refuse.fichier, null);
    assert.ok(refuse.refus.length > 0 && refuse.refus.every((x) => x.motif), "refus motivé");
    return { autorise: glb.id, empreinteGlb: sha(octets), octets: octets.length, calques: calques.length, refusRaster: refuse.id };
  });

  // ── L04 : gabarits de plan sur P.118 (sans le raster). Attendu calculé par le modèle pur sur les preuves réelles des
  //    versions (repère, empreinte, qualification) et les terrains publiés pour la zone ; l'API et l'interface doivent
  //    rendre exactement ce verdict. Une famille sans source qualifiée reste « Indisponible ». ──
  if (!gabaritsPresents) consigner("L04 gabarits", "non-integre", { note: "gabarits-plan.ts absent de cette base" });
  else await lot("L04 gabarits", async () => {
    const vecteurs = jeu.calques.filter((c) => c.style.mode !== "raster").map((c) => couches.get(c.fiche).preuve);
    const { jeux } = await ok("GET", `diagrammes/terrains?zoneId=${encodeURIComponent(zone.id)}&revisionZone=${zone.revision}`);
    const attendu = Object.fromEntries(gabaritsPlan.map((g) => [g.id, !!resoudrePlan(g.id, true, vecteurs, g.relief && jeux.length > 0)]));
    // API : une feuille sans terrain n'est admise que si le gabarit est résolu sans relief.
    const api = {};
    for (const g of gabaritsPlan) {
      const r = await appel("POST", "diagrammes", { zoneId: zone.id, revisionZone: zone.revision, nom: "P.118 · " + g.titre, mode: "rectangle",
        carte: carteDe(false), traces: ["contour", "sommets"].map((type) => ({ type, visible: true, opacite: 1 })),
        feuille: { gabarit: g.id, version: "1", orientation: "paysage", legende: "droite", terrain: null } });
      api[g.id] = r.statut === 200;
      assert.equal(api[g.id], !!resoudrePlan(g.id, true, vecteurs, false), `${g.id} : verdict de l'API (${r.statut})`);
    }
    // Interface : chaque gabarit admis est actif, chaque autre affiche « Indisponible » avec son motif.
    const carteSansRaster = await ok("POST", "cartes", { nom: "GDE P.118 · gabarits", composition: carteDe(false) });
    const d = await ouvrirDiagramme(carteSansRaster);
    await d.getByRole("button", { name: "Mise en page", exact: true }).click();
    const cartes = d.locator(".gd-gabarit");
    await cartes.first().waitFor();
    // Attendre la lecture du diagramme ET des terrains : tant qu'une carte (celle du relief) affiche « Vérification des
    // sources », le verdict des autres n'est pas encore calculé sur la révision lue.
    await page.waitForFunction(() => [...document.querySelectorAll(".gd-gabarit")].length > 0
      && ![...document.querySelectorAll(".gd-gabarit p")].some((p) => p.textContent?.includes("Vérification des sources")));
    const ui = Object.fromEntries(await Promise.all(gabaritsPlan.map(async (g, i) => [g.id, !(await cartes.nth(i).locator("button").isDisabled())])));
    assert.deepEqual(ui, attendu, "interface conforme au modèle pur");
    for (const [i, g] of gabaritsPlan.entries()) if (!attendu[g.id]) assert.match(await cartes.nth(i).innerText(), /Indisponible/);
    await capturer(page, join(OUT, "gde-p118-fr1280-gabarits.png"));
    return { attendu, api, terrainsPublies: jeux.length, note: Object.entries(attendu).map(([k, v]) => `${k} ${v ? "admis" : "indisponible"}`).join(", ") };
  });

  // ── L10a : timeline (modèle pur) sur la définition P.118 enregistrée ──
  if (!timelinePresente) consigner("L10a timeline", "non-integre", { note: "timeline-diagramme.ts absent de cette base" });
  else await lot("L10a timeline", async () => {
    assert.ok(definition, "définition P.118 requise (L01)");
    const t = await modele("timeline-diagramme.ts");
    assert.equal(t.lireTimeline(definition).etat, "absente", "aucune timeline n'est inventée pour P.118");
    // Timeline de démonstration déclarée par la recette : présentation seulement (chapitres sur les calques réels).
    const [prov, comm] = [id("hcp-rgph2024-population-provinces"), id("hcp-rgph2024-population-communes")];
    const avec = lireDefinitionDiagramme({ ...structuredClone(definition), presentation: { ...structuredClone(definition.presentation),
      timeline: [{ id: "province", instantMs: 0, couches: [prov] }, { id: "commune", instantMs: 1000, couches: [prov, comm] }] } });
    assert.ok(avec, "timeline acceptée par le contrat L01");
    const tl = t.lireTimeline(avec);
    assert.deepEqual(t.chapitresTimeline(tl).map((c) => c.id), ["province", "commune"]);
    const rejeu = () => [0, 0.25, 0.5, 0.75, 1].map((p) => t.etatTimeline(tl, p));
    assert.deepEqual(rejeu(), rejeu(), "rejouée à l'identique");
    assert.deepEqual(t.etatTimeline(tl, 1).couches, [prov, comm]);
    return { chapitres: 2, note: "définition P.118 sans timeline (absente) ; timeline de démonstration déclarée par la recette, aucune donnée" };
  });

  // ── GDE-L13b : L06 à L09, L10b et L11 écrits pour P.118 (révision analytique L02, calques vectoriels). Ce que la recette ne peut
  //    pas prouver sur ce jeu est nommé dans `nonEvalue` : le lot est alors « partiel », jamais compté vérifié. ──
  const axo = await modele("axonometrie-diagramme.ts");
  const { decalagesEclates } = await modele("presentation-diagramme.ts");
  const { entreesCanoniquesDiagramme } = await modele("contrats-diagramme.ts");
  const { lireConteneurGlb } = await vite.ssrLoadModule(join(RACINE, "packages/sandbox-planche-model/src/formats-3d.ts"));
  const traces = ["contour", "sommets"].map((type) => ({ type, visible: true, opacite: 1 }));
  const vectoriels = jeu.calques.filter((c) => c.style.mode !== "raster").map((c) => id(c.fiche));
  // Révision analytique adossée au découpage L02 (gabarit Superposition, calques vectoriels du jeu) : sans `definition`
  // relue, le serveur ne sert ni lecture 3D ni GLB. Préparée une fois, à la demande du premier lot qui la vise.
  const carteVectorielle = { ...COMPOSITION_INITIALE, couches: composition(false).couches.filter((k) => vectoriels.includes(k.coucheId)) };
  const NOM_ANALYTIQUE = "P.118 · L13b";
  let analytique, carteDecoupee;
  const revisionAnalytique = () => (analytique ??= enregistrerAnalytique(NOM_ANALYTIQUE));
  /** Révision analytique, avec le récit du manifeste si `timeline` est donnée. */
  async function enregistrerAnalytique(nom, timeline, carteAnalytique = carteVectorielle) {
    assert.ok(decoupage, "découpage L02 requis");
    const carte = carteDecoupee = await ok("POST", "cartes", { nom: "GDE P.118 · L13b", composition: carteAnalytique });
    const fiche = (coucheId) => [...couches.values()].find((k) => k.coucheId === coucheId);
    const d = {
      format: "geospatial-diagram/1", id: "p118-l13b", revision: 1, gabarit: { id: "superposition", version: "1" },
      demande: { format: "geospatial-diagram-reference/1", zone: { zoneId: zone.id, revision: zone.revision, crsSource: "OGC:CRS84" },
        composition: { carteId: carte.id, revision: carte.revision }, methode: { id: "gde-intersection-laea", version: "2" } },
      sources: carteAnalytique.couches.map((k) => ({ coucheId: k.coucheId, versionId: k.versionId, empreinte: fiche(k.coucheId).empreinte, analytique: true,
        spatial: { crsSource: "OGC:CRS84", unite: "deg", vertical: { etat: "sans objet" },
          repereLocal: { id: "laea-zone", origine: [0, 0, 0], axes: ["E", "N", "Z"], unite: "m", transformation: { id: "laea-wgs84-zone", version: "1" } } } })),
      decoupage: { mode: "zone", tolerance: 0, unite: "m" }, disponibilite: { etat: "disponible" }, resultats: [],
      presentation: { carte: carteAnalytique, legende: [], masque: null, projection: "orthographique", espacementM: 0, annotations: [] },
    };
    const calcul = await ok("POST", "decoupages", d);
    for (const k of carteAnalytique.couches) {
      // Le serveur exige des objets de chaque calque dans le résultat ; message fixe, aucune géométrie dans le rapport.
      assert.ok(calcul.resultat.objets.some((o) => o.coucheId === k.coucheId), "calque vectoriel sans objet dans le découpage de la zone");
    }
    const r = await ok("POST", "diagrammes", { zoneId: zone.id, revisionZone: zone.revision, nom, mode: "rectangle",
      carte: carteAnalytique, traces, feuille: { gabarit: "superposition", version: "1", orientation: "paysage", legende: "droite", terrain: null },
      definition: { ...d, resultats: [calcul.reference], presentation: { ...d.presentation, ...(timeline ? { timeline } : {}) } } });
    const relue = lireDefinitionDiagramme(r.definition);
    assert.ok(relue && relue.resultats.length === 1 && relue.sources.every((s) => s.analytique), "révision analytique enregistrée");
    return r;
  }
  /** Couche de recette au droit d'export refusé : mêmes contours que la fiche des communes, publiée en base jetable. */
  async function importerSansExport() {
    const nom = "hcp-rgph2024-population-communes", origine = fiches.get(nom), dossier = mkdtempSync(join(tmpdir(), "gde-p118-"));
    const { tableau: _t, annexes: _a, ...version } = origine.version;
    const titre = "Recette GDE : export refusé";
    try {
      const chemin = join(dossier, "recette-gde-export-refuse.json");
      writeFileSync(chemin, JSON.stringify({ cle: "recette-gde-export-refuse", titre, description: "Fiche de recette, base jetable seulement.",
        producteur: origine.producteur, theme: origine.theme, couverture: origine.couverture,
        version: { ...version, droits: { ...version.droits, export: "refuse" } },
        couche: { titre, description: "Fiche de recette.", niveau: origine.couche.niveau, champCode: origine.couche.champCode, champNom: origine.couche.champNom,
          proprietesExposees: [origine.couche.champCode, origine.couche.champNom], styleDefaut: origine.couche.styleDefaut }, indicateurs: [] }));
      npmApi("geodata:import-reference", ["--fiche", chemin, "--fichier", join(RACINE, "docs/geodata/sources", version.fichier),
        "--preparateur", courriel, "--publier-par", courriel]);
    } finally {
      rmSync(dossier, { recursive: true, force: true });
    }
    const { couches: trouvees } = await ok("GET", "catalogue?q=" + encodeURIComponent(titre));
    const k = trouvees.find((x) => x.titre === titre);
    assert.ok(k, "couche de recette publiée");
    const lue = { coucheId: k.id, versionId: k.version.id, empreinte: k.version.empreinte, titre };
    couches.set("recette-gde-export-refuse", lue);
    return lue;
  }
  /** Lecture 3D d'une révision, préparée comme le client (lireAxonometrieDiagramme puis preparerAxonometrie). */
  const vue3D = async (rev) => {
    const lu = await ok("GET", `diagrammes/${rev.id}/${rev.revision}/axonometrie`);
    assert.equal(lu.etat, "disponible", `axonométrie indisponible : ${JSON.stringify(lu.refus ?? "").slice(0, 300)}`);
    const def = lireDefinitionDiagramme(lu.definition);
    assert.ok(def && def.id === rev.id && def.revision === rev.revision, "définition de la révision relue");
    const entree = entreesCanoniquesDiagramme(def);
    const vue = axo.preparerAxonometrie(def, { ...lu.contexte, empreinteEntrees: (v) => v === entree ? lu.empreinteEntrees : "" }, lu.geometries);
    assert.equal(vue.etat, "disponible", `vue 3D refusée : ${vue.motif}`);
    return vue;
  };
  /** Rouvre une révision par son nom dans l'interface (Révisions, Rouvrir). */
  const rouvrir = async (nom, dans = page, carte = carteDiagramme) => {
    const d = await ouvrirDiagramme(carte, dans);
    await d.getByRole("button", { name: "Révisions", exact: true }).click();
    await deplierSection(d, "revisions");
    await d.getByRole("button", { name: "Rouvrir", exact: true }).click();
    await d.locator(".gd-choix-revision").filter({ hasText: nom }).first().click();
    await d.getByText("Révision ouverte", { exact: true }).waitFor();
    return d;
  };
  const objetsDe = (vue) => vue.calques.flatMap((c) => c.objets.map((o) => o.objetId));
  let objets3D = [];

  // L06 : identité de picking stable (API, deux lectures) ; aller-retour 2D / 3D et repli à la perte de WebGL2 (interface,
  //       sur la révision analytique rouverte : l'interface n'applique pas elle-même le découpage L02).
  await lot("L06 axonométrie", async () => {
    const rev = await revisionAnalytique();
    const [a, b] = [await vue3D(rev), await vue3D(rev)];
    objets3D = objetsDe(a);
    assert.ok(objets3D.length > 0, "des objets P.118 en 3D");
    assert.deepEqual(objetsDe(b), objets3D, "même identité de picking à la relecture");
    assert.equal(new Set(objets3D).size, objets3D.length, "identités uniques");
    for (const c of a.calques) assert.ok(vectoriels.includes(c.coucheId), "calque 3D hors du jeu");
    // Interface réelle : la révision analytique est rouverte, puis Axonométrie.
    const d = await rouvrir(NOM_ANALYTIQUE);
    const calculs = [];
    const relever = (r) => { if (r.method() !== "GET" && /\/geodata\/api\/(decoupages|catalogue-thematique|diagrammes\/[^/]+\/\d+\/exports)/.test(r.url())) calculs.push(r.url()); };
    page.on("request", relever);
    let selectionStable = false, choisi;
    try {
      const plan = d.locator("svg[role=img]").first();
      await plan.waitFor();
      const svg = await plan.innerHTML();
      const modes = d.locator("[data-gd-modes-apercu]");
      await modes.getByRole("button", { name: "Axonométrie", exact: true }).click();
      const canvas = d.locator("canvas.gd-diagramme-canevas");
      await canvas.waitFor();
      // L10b (interface) : aucune timeline n'est inventée pour P.118.
      assert.equal(await d.locator("[data-gd-recit]").count(), 0, "aucun lecteur de récit sans timeline");
      const auCentre = d.getByRole("button", { name: "Sélectionner au centre" });
      await auCentre.focus();
      await page.keyboard.press("Enter");
      const selection = d.locator("[data-gd-objet-selectionne]");
      await selection.waitFor();
      choisi = (await selection.locator("[translate=no]").innerText()).trim();
      const candidats = a.calques.flatMap((c) => c.objets.filter((o) => o.sourceObjetId === choisi).map((o) => o.objetId));
      assert.equal(candidats.length, 1, "objet sélectionné = un seul objet de la lecture 3D (couche, version, objet)");
      await modes.getByRole("button", { name: "Plan", exact: true }).click();
      await canvas.waitFor({ state: "detached" });
      assert.equal(await plan.innerHTML(), svg, "plan identique après l'aller-retour");
      selectionStable = (await selection.filter({ hasText: choisi }).count()) === 1;
      assert.ok(selectionStable, "sélection conservée après l'aller-retour Plan");
      await modes.getByRole("button", { name: "Axonométrie", exact: true }).click();
      await canvas.waitFor();
      await canvas.evaluate((el) => {
        const extension = el.getContext("webgl2")?.getExtension("WEBGL_lose_context");
        if (!extension) throw new Error("WEBGL_lose_context indisponible sur le banc");
        extension.loseContext();
      });
      await d.getByRole("status").filter({ hasText: /contexte WebGL2/ }).waitFor();
      assert.equal(await plan.innerHTML(), svg, "repli : le plan reste celui d'avant");
    } finally {
      page.off("request", relever);
    }
    assert.deepEqual(calculs, [], "aucun calcul ni export pendant l'aperçu 3D");
    await capturer(page, join(OUT, "gde-p118-fr1280-axonometrie.png"));
    // Navigateur sans WebGL2 dès l'ouverture : la même révision, dans une page où la 3D n'obtient jamais de contexte.
    const contexteSans = await navigateur.newContext({ viewport: { width: 1280, height: 900 }, storageState: await page.context().storageState() });
    const sansWebgl = await contexteSans.newPage();
    try {
      const erreursSans = [];
      sansWebgl.on("pageerror", (e) => erreursSans.push(e.message));
      await sansWebgl.addInitScript(() => {
        const original = HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext = function (type, ...options) {
          return /^webgl/.test(type) ? null : original.call(this, type, ...options);
        };
      });
      const ds = await rouvrir(NOM_ANALYTIQUE, sansWebgl);
      await ds.locator("svg[role=img]").first().waitFor();
      await ds.locator("[data-gd-modes-apercu]").getByRole("button", { name: "Axonométrie", exact: true }).click();
      await ds.getByRole("status").filter({ hasText: "WebGL2 est indisponible. Le plan reste affiché." }).waitFor();
      assert.ok(await ds.locator("svg[role=img]").first().isVisible(), "sans WebGL2 : le plan reste affiché");
      assert.equal(await ds.locator("canvas.gd-diagramme-canevas").count(), 0, "sans WebGL2 : aucun canevas 3D");
      assert.deepEqual(erreursSans, [], "sans WebGL2 : aucune erreur de page");
    } finally {
      await contexteSans.close();
    }
    const dejaVus = new Set((await ok("GET", "diagrammes?zoneId=" + encodeURIComponent(zone.id))).revisions.map((v) => v.id));
    const { famille } = await brouillonAnalytique(await ouvrirDiagramme(carteDecoupee));
    const nouveaux = (await ok("GET", "diagrammes?zoneId=" + encodeURIComponent(zone.id))).revisions.filter((v) => !dejaVus.has(v.id));
    assert.equal(nouveaux.length, 1, "un brouillon enregistré depuis le catalogue thématique");
    assert.equal(objetsDe(await vue3D(nouveaux[0])).length, objets3D.length, "brouillon du catalogue : mêmes surfaces en 3D");
    assert.ok(famille, "famille du catalogue nommée");

    const sansWebGl = interceptionStable(await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined,
      args: ["--disable-gpu", "--disable-software-rasterizer", "--disable-3d-apis"] }));
    try {
      await ailleurs(sansWebGl, { viewport: { width: 1280, height: 900 } }, async (autre) => {
        await sansWebGl2(await rouvrir(NOM_ANALYTIQUE, autre));
      });
    } finally { await sansWebGl.close(); }
    // GDE-L06 (écran) : un diagramme neuf prépare sa vue 3D sans passer par l'API de la recette.
    const NOM_ECRAN = "Abords du terrain témoin", NOM_CARTE = `${NOM_ECRAN}, vue 3D`;
    const sesCartes = async () => (await ok("GET", "cartes?etat=active")).cartes.filter((c) => c.nom.startsWith(NOM_CARTE));
    carteEcran = await ok("POST", "cartes", { nom: "GDE P.118 · écran", composition: carteDe(true) });
    const e = await ouvrirDiagramme(carteEcran);
    await e.getByLabel("Nom du diagramme").fill(NOM_ECRAN);
    const modesEcran = e.locator("[data-gd-modes-apercu]");
    await modesEcran.getByRole("button", { name: "Axonométrie", exact: true }).click();
    const encadre = e.locator("[data-gd-preparer-3d]"), geste = encadre.locator(".gd-preparer-3d-geste");
    await encadre.waitFor();
    const nRaster = jeu.calques.length - vectoriels.length;
    // Un raster bloque : il est nommé dans une section pliée, le geste est fermé, « Ouvrir Calques » mène au retrait.
    assert.equal(await encadre.getAttribute("data-gd-preparer-3d"), "bloque");
    assert.ok(await geste.isDisabled(), "geste fermé tant qu'un calque bloque");
    const aDecouper = encadre.locator('[data-gd-section="calques-a-decouper"]');
    assert.equal(await aDecouper.evaluate((el) => el.open), false, "calques à découper pliés par défaut");
    assert.match(await aDecouper.innerText(), new RegExp(`${vectoriels.length} prêts? sur ${jeu.calques.length}`));
    await deplierSection(encadre, "calques-a-decouper");
    assert.equal(await aDecouper.getByText("Image ou relief : non découpé").count(), nRaster);
    await encadre.scrollIntoViewIfNeeded();
    await capturer(page, join(OUT, "gde-p118-fr1280-preparer-bloque.png"));
    await e.getByRole("button", { name: "Révisions", exact: true }).click();
    await encadre.getByRole("button", { name: "Ouvrir Calques" }).click();
    for (const c of jeu.calques.filter((x) => x.style.mode === "raster")) {
      await e.locator('[data-gd-reglage="carte"]').filter({ hasText: couches.get(c.fiche).titre }).first().getByRole("button", { name: "Retirer la couche" }).click();
    }
    await e.locator('[data-gd-preparer-3d="pret"]').waitFor();
    assert.ok((await encadre.innerText()).includes(NOM_CARTE), "carte annoncée avant le geste");
    await capturer(page, join(OUT, "gde-p118-fr1280-preparer.png"));
    // Panne du calcul après la carte : dite telle quelle, diagramme inchangé, carte reprise à l'essai suivant.
    const diagrammesAvant = (await ok("GET", `diagrammes?zoneId=${encodeURIComponent(zone.id)}`)).revisions.length;
    // Réponse perdue à la création de la carte : dite incertaine, puis la carte est reprise, jamais doublée.
    const perdue = async (r) => { if (r.request().method() !== "POST") return r.fallback(); await r.fetch(); return r.abort(); };
    await page.route("**/geodata/api/cartes", perdue);
    await geste.click();
    await encadre.getByRole("alert").filter({ hasText: "Aucune réponse du serveur" }).waitFor();
    assert.equal((await sesCartes()).length, 1, "la carte existe malgré la réponse perdue");
    await page.unroute("**/geodata/api/cartes", perdue);
    await page.route("**/geodata/api/decoupages", (r) => r.fulfill({ status: 503, contentType: "application/json",
      body: JSON.stringify({ error: "delai", message: "Délai de calcul dépassé." }) }), { times: 1 });
    await geste.click();
    const alerte = encadre.getByRole("alert");
    await alerte.filter({ hasText: "Délai de calcul dépassé." }).waitFor();
    assert.ok((await alerte.innerText()).includes(NOM_CARTE), "carte gardée, dite à l'écran");
    assert.equal((await ok("GET", `diagrammes?zoneId=${encodeURIComponent(zone.id)}`)).revisions.length, diagrammesAvant, "aucun diagramme enregistré après l'échec");
    const [gardee, ...autres] = await sesCartes();
    assert.ok(gardee && !autres.length, "une seule carte de vue 3D après l'échec");
    await alerte.scrollIntoViewIfNeeded();
    await capturer(page, join(OUT, "gde-p118-fr1280-preparer-echec.png"));
    const taille = page.viewportSize();
    await page.setViewportSize({ width: 390, height: 844 });
    assert.equal(await e.evaluate((el) => el.scrollWidth <= el.clientWidth), true, "préparation : aucun débordement à 390 px");
    await encadre.scrollIntoViewIfNeeded();
    await capturer(page, join(OUT, "gde-p118-fr390-preparer-echec.png"));
    await page.setViewportSize(taille);
    // Un réglage changé entre deux essais : la même carte prend une nouvelle révision, aucune seconde carte.
    await e.locator('[data-gd-reglage="carte"]').first().getByRole("slider").first().fill("60");
    await geste.filter({ hasText: "Réessayer" }).click();
    // L'axonométrie s'ouvre d'elle-même ; objet choisi en 3D, retrouvé en Plan.
    const canevasEcran = e.locator("canvas.gd-diagramme-canevas");
    await canevasEcran.waitFor({ timeout: 60000 });
    assert.deepEqual((await sesCartes()).map((c) => [c.id, c.revision]), [[gardee.id, gardee.revision + 1]], "même carte révisée, sans doublon");
    const centre = e.getByRole("button", { name: "Sélectionner au centre" });
    await centre.focus();
    await page.keyboard.press("Enter");
    const choixEcran = e.locator("[data-gd-objet-selectionne]");
    await choixEcran.waitFor();
    const objetEcran = (await choixEcran.locator("[translate=no]").innerText()).trim();
    assert.ok(a.calques.some((c) => c.objets.some((o) => o.sourceObjetId === objetEcran)), "objet du même découpage que l'API");
    await modesEcran.getByRole("button", { name: "Plan", exact: true }).click();
    await canevasEcran.waitFor({ state: "detached" });
    assert.ok(await choixEcran.filter({ hasText: objetEcran }).isVisible(), "objet choisi en 3D, retrouvé en Plan");
    // Un seul calque ne suffit pas à la mise en page Superposition : dit avant le geste, puis le retrait s'annule.
    await e.getByRole("button", { name: "Calques", exact: true }).click();
    await e.locator('[data-gd-reglage="carte"]').first().getByRole("button", { name: "Retirer la couche" }).click();
    await modesEcran.getByRole("button", { name: "Axonométrie", exact: true }).click();
    await encadre.getByText("La vue 3D demande au moins deux calques.").waitFor();
    assert.ok(await geste.isDisabled(), "geste fermé sous deux calques");
    await e.getByRole("button", { name: "Annuler", exact: true }).click();
    await modesEcran.getByRole("button", { name: "Axonométrie", exact: true }).click();
    await canevasEcran.waitFor({ timeout: 60000 });
    return { objets: objets3D.length, calques: a.calques.length, selectionStable, repli: "perte du contexte WebGL2 ; navigateur sans WebGL2",
      ecran: "vue 3D préparée à l'écran : calque bloquant, délai dépassé, carte reprise, objet choisi en 3D et en Plan" };
  });

  // GDE-L06 (écran, relecture E-27) : une division officielle de plus, pour retirer une couche sans passer sous deux calques.
  const troisCalques = async () => {
    const couchesTemoin = composition(true).couches.filter((k) => vectoriels.includes(k.coucheId));
    const cle = "hcp-rgph2024-population-regions";
    npmApi("geodata:import-reference", ["--fiche", cle, "--preparateur", courriel, "--publier-par", courriel]);
    const fiche = JSON.parse(lire(`docs/geodata/sources/${cle}.json`));
    const { couches: trouvees } = await ok("GET", "catalogue?q=" + encodeURIComponent((fiche.couche?.titre ?? fiche.titre).slice(0, 60)));
    const k = trouvees.find((x) => x.version.empreinte === empreinteVersion(fiche));
    assert.ok(k, `${cle} : couche publiée`);
    couchesTemoin.push({ coucheId: k.id, versionId: k.version.id, opacite: 1, filtre: null, visible: true, style: couchesTemoin.find((x) => x.style.mode === "simple").style });
    return ok("POST", "cartes", { nom: "GDE P.118 · trois calques", composition: { ...COMPOSITION_INITIALE, couches: couchesTemoin } });
  };
  const revisionsDe = async (nom) => (await ok("GET", `diagrammes?zoneId=${encodeURIComponent(zone.id)}`)).revisions.filter((r) => r.nom === nom);
  const preparer3D = async (dialogue) => {
    if (!await dialogue.locator("[data-gd-preparer-3d]").count())
      await dialogue.locator("[data-gd-modes-apercu]").getByRole("button", { name: "Axonométrie", exact: true }).click();
    await dialogue.locator(".gd-preparer-3d-geste").click();
  };
  const vuePrete = (dialogue) => dialogue.locator("canvas.gd-diagramme-canevas").waitFor({ timeout: 60000 });
  const retirerUneCouche = async (dialogue) => {
    const retrait = dialogue.locator('[data-gd-reglage="carte"]').first().getByRole("button", { name: "Retirer la couche" });
    if (!await retrait.isVisible()) await dialogue.getByRole("button", { name: "Calques", exact: true }).click();
    await retrait.click();
  };

  // Une publication reste lisible quand un autre brouillon prépare sa propre vue 3D ; sa carte refuse toute modification.
  await lot("L06 publication figée", async () => {
    const d = await ouvrirDiagramme(await troisCalques());
    const lire3D = async (r) => [(await appel("GET", `diagrammes/${r.id}/${r.revision}`)).statut, (await appel("GET", `diagrammes/${r.id}/${r.revision}/axonometrie`)).statut];
    const carteDuCalcul = async (r) => (await ok("GET", `diagrammes/${r.id}/${r.revision}`)).definition.demande.composition;
    await d.getByLabel("Nom du diagramme").fill("Témoin publié");
    await preparer3D(d);
    await vuePrete(d);
    await d.getByRole("button", { name: "Publier", exact: true }).click();
    await d.getByRole("button", { name: "Confirmer la publication", exact: true }).click();
    await d.getByText("Publication figée", { exact: true }).first().waitFor();
    const publiee = (await revisionsDe("Témoin publié")).find((r) => r.etat === "publie");
    assert.deepEqual(await lire3D(publiee), [200, 200], "publication lisible, en plan comme en 3D");
    const figee = await carteDuCalcul(publiee);
    await d.getByRole("button", { name: "Révisions", exact: true }).click();
    await deplierSection(d, "revisions");
    await d.getByRole("button", { name: "Nouveau brouillon", exact: true }).click();
    await d.getByLabel("Nom du diagramme").fill("Témoin suivant");
    await d.getByRole("button", { name: "Enregistrer le brouillon", exact: true }).click();
    await d.getByText("Brouillon enregistré", { exact: true }).waitFor();
    await retirerUneCouche(d);
    await preparer3D(d);
    await vuePrete(d);
    assert.deepEqual(await lire3D(publiee), [200, 200], "publication toujours lisible après la vue 3D d'un autre brouillon");
    assert.notEqual((await carteDuCalcul((await revisionsDe("Témoin suivant"))[0])).carteId, figee.carteId, "carte neuve pour le second brouillon");
    // Même règle pour tout écran qui le demanderait : modifier, renommer, archiver.
    const { composition: contenu } = await ok("GET", `cartes/${figee.carteId}`);
    for (const [methode, suite, corps] of [["PUT", "", { revisionAttendue: figee.revision, composition: contenu }],
      ["PUT", "", { revisionAttendue: figee.revision, nom: "Autre nom" }], ["POST", "/archiver", {}]]) {
      const r = await appel(methode, `cartes/${figee.carteId}${suite}`, corps);
      assert.deepEqual([r.statut, r.corps.error], [409, "carte_figee"], "carte d'une publication : jamais modifiée");
    }
    assert.deepEqual(await lire3D(publiee), [200, 200], "publication intacte après les refus");
    return { publication: "lisible en plan et en 3D après la préparation d'un autre brouillon", carteFigee: "modification, nom et archivage refusés" };
  });

  // Réponse perdue à l'enregistrement : dite inconnue, puis retrouvée à l'essai suivant, sans doublon ni conflit avec soi.
  await lot("L06 réponse perdue", async () => {
    const perdue = async (r) => { if (r.request().method() !== "POST") return r.fallback(); await r.fetch(); return r.abort(); };
    const d = await ouvrirDiagramme(await troisCalques());
    const nom = "Témoin sans réponse";
    await d.getByLabel("Nom du diagramme").fill(nom);
    try {
      for (const attendues of [1, 2]) {
        await page.route("**/geodata/api/diagrammes", perdue);
        await preparer3D(d);
        await d.locator("[data-gd-preparer-3d]").getByRole("alert").waitFor({ timeout: 60000 });
        assert.match(await d.locator("[data-gd-preparer-3d]").getByRole("alert").innerText(), /Résultat inconnu/, "l'écran ne prétend pas que rien n'a changé");
        assert.equal((await revisionsDe(nom)).length, attendues, "révision enregistrée malgré la réponse perdue");
        if (attendues === 1) for (const [largeur, hauteur] of [[390, 844], [1280, 900]]) {
          await page.setViewportSize({ width: largeur, height: hauteur });
          await d.locator("[data-gd-preparer-3d]").getByRole("alert").scrollIntoViewIfNeeded();
          await capturer(page, join(OUT, `gde-p118-fr${largeur}-preparer-inconnu.png`));
        }
        await page.unroute("**/geodata/api/diagrammes", perdue);
        await preparer3D(d);
        await vuePrete(d);
        const revisions = await revisionsDe(nom);
        assert.deepEqual([revisions.length, new Set(revisions.map((r) => r.id)).size], [attendues, 1], "même diagramme, même révision, aucun doublon");
        if (attendues === 1) await retirerUneCouche(d);
      }
      // Publication sans réponse : l'essai suivant rend la publication déjà figée.
      await page.route("**/geodata/api/diagrammes/*/publier", perdue);
      await d.getByRole("button", { name: "Publier", exact: true }).click();
      await d.getByRole("button", { name: "Confirmer la publication", exact: true }).click();
      await d.getByRole("status").filter({ hasText: "Résultat inconnu" }).waitFor();
      await page.unroute("**/geodata/api/diagrammes/*/publier", perdue);
      await d.getByRole("button", { name: "Publier", exact: true }).click();
      await d.getByRole("button", { name: "Confirmer la publication", exact: true }).click();
      await d.getByText("Publication figée", { exact: true }).first().waitFor();
      assert.deepEqual((await revisionsDe(nom)).map((r) => r.etat).sort(), ["brouillon", "brouillon", "publie"], "une seule publication");
    } finally {
      await page.unrouteAll({ behavior: "ignoreErrors" });
    }
    return { reprise: "création, révision et publication retrouvées après une réponse perdue" };
  });

  // Une réponse perdue ne sert qu'au diagramme qu'elle visait : ni un autre diagramme ouvert ensuite, ni une copie.
  await lot("L06 réponse perdue, autre diagramme", async () => {
    const perdue = async (r) => { if (r.request().method() !== "POST") return r.fallback(); await r.fetch(); return r.abort(); };
    const carte = await troisCalques();
    let d;
    const nommer = (nom) => d.getByLabel("Nom du diagramme").fill(nom);
    const enregistrer = () => d.getByRole("button", { name: "Enregistrer le brouillon", exact: true }).click();
    const enregistre = async () => { await enregistrer(); await d.getByText("Brouillon enregistré", { exact: true }).waitFor(); };
    const perdre = async () => {
      await page.route("**/geodata/api/diagrammes", perdue);
      await enregistrer();
      await d.getByRole("status").filter({ hasText: "Résultat inconnu" }).waitFor();
      await page.unroute("**/geodata/api/diagrammes", perdue);
    };
    const revisions = async () => {
      const bouton = d.getByRole("button", { name: "Révisions", exact: true });
      if (await bouton.getAttribute("aria-pressed") !== "true") await bouton.click();
      await deplierSection(d, "revisions");
    };
    const rouvrir = async (nom) => {
      await revisions();
      await d.getByRole("button", { name: "Rouvrir", exact: true }).click();
      await d.locator(".gd-choix-revision").filter({ hasText: nom }).first().click();
      const confirmer = d.getByRole("button", { name: "Confirmer le rechargement", exact: true });
      const ouverte = d.getByText("Révision ouverte", { exact: true });
      await confirmer.or(ouverte).first().waitFor();
      if (await confirmer.isVisible()) await confirmer.click();
      await ouverte.waitFor();
      assert.equal(await d.getByLabel("Nom du diagramme").inputValue(), nom);
    };
    try {
      for (const nom of ["Témoin Alpha", "Témoin Beta"]) {
        await page.goto("about:blank");
        d = await ouvrirDiagramme(carte);
        await nommer(nom);
        await enregistre();
      }
      const lire = async (nom) => (await revisionsDe(nom)).map((r) => [r.id, r.revision]);
      const [[alpha]] = await lire("Témoin Alpha"), [[beta]] = await lire("Témoin Beta");
      assert.notEqual(alpha, beta, "deux diagrammes distincts");
      await rouvrir("Témoin Alpha");
      await nommer("Témoin Alpha modifié");
      await perdre();
      await rouvrir("Témoin Beta");
      await nommer("Témoin Beta modifié");
      await enregistre();
      assert.deepEqual(await lire("Témoin Beta modifié"), [[beta, 2]], "la révision suivante de Beta, pas d'Alpha");
      await nommer("Témoin Beta encore");
      await perdre();
      await revisions();
      await d.getByRole("button", { name: "Nouveau brouillon", exact: true }).click();
      await nommer("Témoin copie");
      await enregistre();
      const [[copie, premiere], ...autres] = await lire("Témoin copie");
      assert.deepEqual([premiere, autres.length, [alpha, beta].includes(copie)], [1, 0, false], "une copie reste une copie");
      assert.deepEqual([await lire("Témoin Alpha modifié"), await lire("Témoin Beta encore")], [[[alpha, 2]], [[beta, 3]]], "révisions sans réponse gardées chez leur diagramme");
    } finally {
      await page.unrouteAll({ behavior: "ignoreErrors" });
    }
    return { autreDiagramme: "révision suivante chez le bon diagramme", copie: "nouveau diagramme, révision 1" };
  });

  // GDE-L13 (D1) : mesures de l'axonométrie avant et après éclatement, réglé dans l'écran. Aucun seuil : une mesure absente
  //                reste `null`, seules des égalités vraies par construction (géométrie inchangée) sont exigées.
  await lot("L13 mesures", async () => {
    await revisionAnalytique();
    const d = await rouvrir(NOM_ANALYTIQUE);
    await d.locator("[data-gd-modes-apercu]").getByRole("button", { name: "Axonométrie", exact: true }).click();
    await d.locator("canvas.gd-diagramme-canevas").waitFor();
    await page.waitForFunction(() => window.fadiMesuresDiagramme?.rendus.length > 0);
    const cdp = await page.context().newCDPSession(page);
    const arrondi = (n) => Math.round(n * 100) / 100;
    const mediane = (l) => l.length ? arrondi([...l].sort((a, b) => a - b)[Math.floor(l.length / 2)]) : null;
    /** Trente images demandées par la navigation (aller et retour de rotation), puis les compteurs de la dernière. */
    const mesurer = async () => {
      // Les deux états sont cadrés : un calque écarté hors de la vue ne serait pas dessiné et fausserait la comparaison.
      await d.getByRole("button", { name: "Cadrer", exact: true }).click();
      const m = await page.evaluate(async () => {
        const image = () => new Promise((ok) => requestAnimationFrame(() => ok()));
        const m = window.fadiMesuresDiagramme;
        m.rendus.length = 0;
        const boutons = [...document.querySelectorAll("[data-gd-axonometrie] .gd-axonometrie-scene button")].slice(0, 2);
        for (let i = 0; i < 30; i++) { boutons[i % 2].click(); await image(); await image(); }
        return { appelsDessin: m.appels, triangles: m.triangles, rendus: [...m.rendus] };
      });
      assert.ok(m.rendus.length > 0 && m.appelsDessin > 0 && m.triangles > 0, "l'axonométrie dessine");
      await cdp.send("HeapProfiler.collectGarbage");
      const { usedSize } = await cdp.send("Runtime.getHeapUsage");
      return { appelsDessin: m.appelsDessin, triangles: m.triangles, rendus: m.rendus.length, renduMedianMs: mediane(m.rendus), memoireMo: arrondi(usedSize / 1e6) };
    };
    const eclatement = d.locator("[data-gd-eclatement]");
    await deplierSection(d, "presentation");
    const rassemble = await mesurer();
    await eclatement.getByLabel("Espacement de présentation (m)").fill("10");
    // Trames pendant l'animation : intervalles entre deux images du navigateur, du clic à dix images sans nouveau rendu.
    const trames = page.evaluate(() => new Promise((ok) => {
      const m = window.fadiMesuresDiagramme, bouton = document.querySelector("[data-gd-eclatement] button");
      m.rendus.length = 0;
      const intervalles = [];
      let avant = null, vus = 0, calmes = 0;
      const suivre = (t) => {
        if (avant !== null && m.rendus.length > vus) intervalles.push(t - avant);
        avant = t;
        calmes = m.rendus.length > vus || vus === 0 ? 0 : calmes + 1;
        vus = m.rendus.length;
        if (calmes < 10) requestAnimationFrame(suivre); else ok(intervalles);
      };
      bouton.click();
      requestAnimationFrame(suivre);
    }));
    const intervalles = await trames;
    await eclatement.getByRole("status").filter({ hasText: "Calques écartés" }).waitFor();
    assert.ok(intervalles.length > 1, "éclatement animé");
    const ecarte = await mesurer();
    assert.equal(ecarte.triangles, rassemble.triangles, "éclater ne change pas la géométrie");
    assert.equal(ecarte.appelsDessin, rassemble.appelsDessin, "éclater ne change pas le nombre d'appels de dessin");
    await d.locator("[data-gd-modes-apercu]").getByRole("button", { name: "Plan", exact: true }).click();
    await page.waitForFunction(() => window.fadiMesuresDiagramme === undefined);
    await cdp.detach();
    rapport.mesures = { banc: "Chromium, dessin logiciel (SwiftShader), 1280 × 900", rassemble, ecarte,
      animation: { images: intervalles.length, trameMedianeMs: mediane(intervalles), trameMaxMs: arrondi(Math.max(...intervalles)) },
      note: "mesurées par dessin logiciel, sans seuil ; vraie carte graphique non évaluée" };
    return { note: "mesures écrites dans le rapport" };
  });

  // GDE-L13 (D2) : lecture annulée, résultat périmé, panne dite puis reprise, retour en 3D sans nouvel appel.
  await lot("L13 robustesse", async () => {
    const rev = await revisionAnalytique();
    const d = await rouvrir(NOM_ANALYTIQUE);
    const mode = (nom) => d.locator("[data-gd-modes-apercu]").getByRole("button", { name: nom, exact: true });
    const canvas = d.locator("canvas.gd-diagramme-canevas"), plan = d.locator("svg[role=img]").first();
    await plan.waitFor();
    const adresse = new RegExp(`/geodata/api/diagrammes/${rev.id}/${rev.revision}/axonometrie$`);
    let demandes = 0, traiter;
    const prochaine = () => { let recue; const attente = new Promise((r) => { recue = r; }); traiter = (route) => recue(route); return attente; };
    await page.route(adresse, (route) => { demandes++; return traiter ? traiter(route) : route.continue(); });
    try {
      // Lecture annulée : retour au Plan pendant la lecture, la demande est abandonnée par le navigateur.
      const premiere = prochaine();
      await mode("Axonométrie").click();
      const retenue = await premiere;
      const abandon = page.waitForEvent("requestfailed", (q) => adresse.test(q.url()));
      await mode("Plan").click();
      await abandon;
      assert.equal(await canvas.count(), 0, "lecture annulée : aucune vue 3D");
      assert.ok(await plan.isVisible(), "lecture annulée : le plan reste affiché");
      // Résultat périmé : la réponse retenue arrive après une nouvelle demande ; elle n'est jamais montrée.
      const seconde = prochaine();
      await mode("Axonométrie").click();
      const courante = await seconde;
      await retenue.fulfill({ status: 500, json: { error: "perime", message: "Réponse périmée" } }).catch(() => {});
      assert.equal(await d.locator("[data-gd-echec-3d]").count(), 0, "réponse périmée jamais affichée");
      await d.getByRole("status").filter({ hasText: "Ouverture de la vue 3D" }).waitFor();
      // Panne du calcul : dite, avec une reprise ; aucun ancien dessin 3D.
      await courante.fulfill({ status: 500, json: { error: "internal_error", message: "Erreur interne" } });
      const panne = d.locator("[data-gd-echec-3d]");
      await panne.waitFor();
      assert.equal(await canvas.count(), 0, "panne : aucune vue 3D");
      assert.ok(await plan.isVisible(), "panne : le plan reste affiché");
      traiter = undefined;
      await panne.getByRole("button", { name: "Réessayer", exact: true }).click();
      await canvas.waitFor();
      // Même révision : Plan puis Axonométrie reprennent la lecture reçue.
      const avant = demandes;
      await mode("Plan").click();
      await canvas.waitFor({ state: "detached" });
      await mode("Axonométrie").click();
      await canvas.waitFor();
      await page.waitForFunction(() => window.fadiMesuresDiagramme?.rendus.length > 0);
      assert.equal(demandes, avant, "même révision : aucun nouvel appel");
      return { demandes, note: "annulation, réponse périmée, panne puis reprise, retour en 3D sans nouvel appel" };
    } finally {
      await page.unroute(adresse);
    }
  });

  // L07 : éclaté 0 → espacement → 0, par le modèle pur et par l'export GLB du serveur (géométrie inchangée).
  await lot("L07 éclaté", async () => {
    const rev = await revisionAnalytique();
    const rangs = carteVectorielle.couches.map((_, i) => i);
    const ESPACEMENT = 100;
    assert.deepEqual(decalagesEclates(rangs, 0), rangs.map(() => 0));
    assert.deepEqual(decalagesEclates(rangs, ESPACEMENT), rangs.map((r) => r * ESPACEMENT));
    assert.equal(decalagesEclates(rangs, -1), null, "espacement négatif refusé");
    const glb = async (espacementM) => {
      const r = await ok("POST", `diagrammes/${rev.id}/${rev.revision}/exports`, { format: "glb", espacementM });
      assert.equal(r.etat, "autorise", JSON.stringify(r.refus ?? ""));
      return Buffer.from((await ok("GET", r.fichier.replace("/geodata/api/", ""))).octets);
    };
    const [zero, ecarte, retour] = [await glb(0), await glb(ESPACEMENT), await glb(0)];
    assert.equal(sha(retour), sha(zero), "0 → espacement → 0 : même fichier");
    const [lz, le] = [lireConteneurGlb(zero), lireConteneurGlb(ecarte)];
    assert.equal(sha(Buffer.from(le.bin)), sha(Buffer.from(lz.bin)), "géométrie et mesures identiques (tampon binaire)");
    const calques = (lu) => lu.json.nodes.filter((n) => n.extras?.coucheId && !n.extras?.objetId);
    // Décalages comparés, sans écrire de valeur de position dans le rapport : les horizontaux par égalité, message fixe.
    const horizontal = (lu) => calques(lu).map((n) => [n.extras.coucheId, n.translation?.[0] ?? 0, n.translation?.[1] ?? 0]);
    assert.ok(JSON.stringify(horizontal(lz)) === JSON.stringify(horizontal(le)), "éclater ne déplace aucun calque à l'horizontale");
    const horizontales = (lu) => lu.json.nodes.map((n) => [n.name, n.translation?.[0] ?? 0, n.translation?.[1] ?? 0]);
    assert.ok(JSON.stringify(horizontales(le)) === JSON.stringify(horizontales(lz)), "aucun nœud ne bouge à l'horizontale");
    assert.ok(calques(lz).every((n) => (n.translation?.[2] ?? 0) === 0), "espacement 0 : aucun décalage vertical");
    assert.ok(calques(le).every((n) => n.translation?.[2] === n.extras.rang * ESPACEMENT), "décalage vertical = rang × espacement");
    assert.equal(le.json.nodes[0].extras.espacementM, ESPACEMENT, "espacement relu dans le GLB");
    // Borne haute : le contrat n'en déclare pas, la seule limite est celle du dessin (nombres à simple précision). Au-delà,
    // l'écran refuse, le dit même section pliée, garde la vue, puis reprend avec un espacement admis.
    const d = await rouvrir(NOM_ANALYTIQUE);
    await d.locator("[data-gd-modes-apercu]").getByRole("button", { name: "Axonométrie", exact: true }).click();
    await d.locator("canvas.gd-diagramme-canevas").waitFor();
    await deplierSection(d, "presentation");
    const reglage = d.locator("[data-gd-eclatement]"), avis = "Cet espacement dépasse la capacité de rendu de l’aperçu.";
    const etat = reglage.getByRole("status");
    const champ = reglage.getByRole("spinbutton");
    const boutonReglage = (name) => reglage.getByRole("button", { name, exact: true });
    const appels = [];
    const releverCalcul = (q) => { if (q.method() !== "GET" && q.url().includes("/geodata/api/")) appels.push(q.method()); };
    page.on("request", releverCalcul);
    try {
      const rassemblee = await imageDiagramme(page, d);
      await champ.fill(String(ESPACEMENT));
      await boutonReglage("Éclater").click();
      await etat.filter({ hasText: "Calques écartés" }).waitFor();
      const imageEcartee = await imageDiagramme(page, d);
      assert.notEqual(imageEcartee, rassemblee, "les calques s'écartent à l'image");
      await champ.fill("1e39");
      await etat.filter({ hasText: avis }).waitFor();
      assert.equal(await imageDiagramme(page, d), imageEcartee, "au-delà de la borne, l'image reste");
      await champ.fill("-1");
      await etat.filter({ hasText: "Saisissez un espacement positif ou nul." }).waitFor();
      await champ.fill(String(ESPACEMENT));
      await etat.filter({ hasText: "Calques écartés" }).waitFor();
      await boutonReglage("Rassembler").click();
      await etat.filter({ hasText: "Calques rassemblés" }).waitFor();
      assert.equal(await imageDiagramme(page, d), rassemblee, "rassembler rétablit l'image");
      await boutonReglage("Éclater").click();
      await etat.filter({ hasText: "Calques écartés" }).waitFor();
    } finally { page.off("request", releverCalcul); }
    assert.deepEqual(appels, [], "éclatement : aucun calcul ni écriture de l'aperçu");
    const demande = page.waitForRequest(q => q.method() === "POST" && /\/diagrammes\/[^/]+\/\d+\/exports$/.test(q.url()));
    await d.locator("[data-gd-commande-glb]").click();
    assert.deepEqual((await demande).postDataJSON(), { format: "glb", espacementM: ESPACEMENT }, "le GLB reprend l'espacement affiché");
    await d.locator('[data-gd-export-verdict="autorise"]').waitFor();
    const [fichier] = await Promise.all([page.waitForEvent("download"), d.locator("[data-gd-export-telecharger]").click()]);
    assert.equal(sha(readFileSync(await fichier.path())), sha(ecarte), "GLB téléchargé : même fichier que l'API");
    await champ.fill("1e39");
    await etat.filter({ hasText: avis }).waitFor();
    const section = d.locator('[data-gd-section="presentation"] > summary');
    await section.click();
    assert.equal(await section.locator("..").getAttribute("open"), null, "présentation repliée");
    assert.ok((await section.innerText()).includes(avis), "refus visible dans le résumé, section pliée");
    assert.ok(await d.locator("canvas.gd-diagramme-canevas").isVisible(), "espacement refusé : la vue reste affichée");
    await section.click();
    await reglage.getByRole("spinbutton").fill(String(ESPACEMENT));
    await reglage.getByRole("status").filter({ hasText: "Calques écartés" }).waitFor();
    return { espacementM: ESPACEMENT, calques: calques(le).length, empreinteGeometrie: sha(Buffer.from(lz.bin)), refusAuDela: "capacité de rendu" };
  });

  // L08 : repère illustratif conservé à la réouverture ; une valeur mesurée sans indicateur déclaré est refusée.
  await lot("L08 annotations", async () => {
    const communes = couches.get("hcp-rgph2024-population-communes");
    // Relecture de L13b-r1 : la preuve illustrative et l'ancre viennent du serveur (POST diagrammes/reperes, comme
    // AnnotationsPlan), jamais d'une source écrite par la recette.
    const catalogue = await ok("POST", "diagrammes/reperes", { zoneId: zone.id, revisionZone: zone.revision, carte: carteDe(false) });
    const option = catalogue.options.find((o) => o.coucheId === communes.coucheId && o.preuve.statut === "illustratif");
    assert.ok(option, "repère illustratif proposé par le serveur pour la couche des communes");
    assert.equal(option.versionId, communes.versionId, "version du repère = version du jeu");
    const centre = catalogue.ancre;
    const repere = (preuve) => ({ format: "repere/1", crs: "OGC:CRS84", versionId: option.versionId, couleur: "#1a6b70",
      trait: "continu", epaisseur: 2, taille: 16, angle: 0, preuve });
    const illustratif = { id: "p118-repere", coucheId: communes.coucheId, texte: "Parcelle P.118", position: centre,
      repere: repere(option.preuve) };
    const r = await ok("POST", "diagrammes", { zoneId: zone.id, revisionZone: zone.revision, nom: "P.118 · repères", mode: "rectangle",
      carte: carteDe(false), traces, annotations: [illustratif] });
    const relu = await ok("GET", `diagrammes/${r.id}/${r.revision}`);
    assert.deepEqual(relu.annotations, [illustratif], "repère relu tel qu'enregistré");
    const invente = { ...illustratif, id: "p118-invente", texte: "Population", repere: repere({ statut: "mesure", indicateurId: "non-declare",
      code: jeu.attendus.communeIntersectee.code, methode: "Recette", versionMethode: "v1", titre: "Population", unite: "hab", valeur: 1, source: "Recette", position: centre }) };
    const refus = await appel("POST", "diagrammes", { zoneId: zone.id, revisionZone: zone.revision, nom: "P.118 · valeur inventée", mode: "rectangle",
      carte: carteDe(false), traces, annotations: [invente] });
    // Relecture E-27 de 832e9bcb (P3) : le 404 peut venir d'un autre motif que l'indicateur non déclaré ; aucun repère
    // « mesuré » accepté ne l'accompagne sur ce jeu, le motif n'est donc pas distingué.
    assert.equal(refus.statut, 404, "valeur mesurée sans indicateur déclaré : refusée (404)");
    return { relu: 1, refusValeurInventee: `${refus.statut}, refusé, motif non distingué`, sourceDuServeur: option.preuve.source,
      nonEvalue: ["statuts estimé, mesuré, calculé sur P.118 : aucune version du jeu ne déclare d'indicateur de repère",
        "refus de la valeur inventée : 404 sans motif distingué (aucun repère mesuré accepté pour comparer)"] };
  });

  // L09 : catalogue thématique sur la sélection P.118 (référence L09.0 chargée par la migration, comme sur toute installation).
  await lot("L09 catalogue", async () => {
    assert.ok(compoL02, "composition du découpage L02 requise");
    // Une couche seule ne se superpose à rien : aucune famille. Les deux calques découpés ensemble en ouvrent.
    const seule = await ok("POST", "catalogue-thematique", { definition: null, selection: { zoneId: zone.id, revision: zone.revision, carte: compoL02 } });
    assert.equal(seule.familles.filter((f) => f.disponible).length, 0, "une seule couche : aucune famille disponible");
    await revisionAnalytique();
    const lu = await ok("POST", "catalogue-thematique", { definition: null, selection: { zoneId: zone.id, revision: zone.revision, carte: carteVectorielle } });
    assert.equal(lu.familles.length, 36);
    const versions = new Map([...couches.values()].map((k) => [k.coucheId, k]));
    const disponibles = lu.familles.filter((f) => f.disponible);
    assert.ok(disponibles.length > 0, "au moins une famille disponible sur les deux calques découpés");
    for (const f of lu.familles) {
      if (f.etat !== "producteur-raccorde") {
        assert.equal(f.disponible, false, `${f.famille} : sans producteur raccordé, indisponible`);
        assert.equal(f.motif, f.condition);
      }
    }
    for (const f of disponibles) {
      assert.ok(f.preuve.sources.length > 0, `${f.famille} : au moins une source`);
      for (const s of f.preuve.sources) {
        const k = versions.get(s.coucheId);
        assert.ok(k && k.versionId === s.versionId && k.empreinte === s.empreinte && k.preuve.qualification === "qualifiee",
          `${f.famille} : source qualifiée du jeu P.118`);
        assert.ok(s.attribution.trim() && s.licence.trim(), `${f.famille} : attribution et licence`);
      }
    }
    return { familles: lu.familles.length, disponibles: disponibles.map((f) => f.famille), empreinteArchive: lu.empreinte,
      note: `${disponibles.length} famille(s) activée(s) sur preuve, ${lu.familles.length - disponibles.length} indisponible(s), non comptée(s)`,
      nonEvalue: ["règle « indisponible sans producteur raccordé » et nombre de familles : relus de l'archive L09.0, vrais par construction, sans valeur de preuve"] };
  });

  // L10b : pas de lecture déterministe, mouvement réduit, chapitres au clavier (modèle pur, timeline de la recette sur les
  //        calques réels) ; dans l'interface, aucun lecteur sans timeline et aucun calcul pendant l'aperçu (L06).
  if (!timelinePresente) consigner("L10b timeline (lecteur)", "non-integre", { note: "timeline-diagramme.ts absent de cette base" });
  else await lot("L10b timeline (lecteur)", async () => {
    assert.ok(definition, "définition P.118 requise (L01)");
    const t = await modele("timeline-diagramme.ts");
    const [prov, comm] = [id("hcp-rgph2024-population-provinces"), id("hcp-rgph2024-population-communes")];
    const tl = t.lireTimeline(lireDefinitionDiagramme({ ...structuredClone(definition), presentation: { ...structuredClone(definition.presentation),
      timeline: [{ id: "province", instantMs: 0, couches: [prov] }, { id: "commune", instantMs: 1000, couches: [prov, comm] }] } }));
    const options = { dureeMs: 1000, mouvementReduit: false };
    const pas = (n) => { let p = 0; for (let i = 0; i < n; i++) p = t.avancerTimeline(p, 1, 100, options); return p; };
    assert.equal(pas(5), 0.5, "cinq pas de 100 ms : moitié");
    assert.equal(pas(5), pas(5), "même lecture, même état");
    assert.equal(pas(20), 1, "jamais au-delà de la cible");
    assert.equal(t.avancerTimeline(0, 1, 100, { ...options, mouvementReduit: true }), 1, "mouvement réduit : saut direct");
    assert.equal(t.avancerTimeline(0.3, 1, 0, options), 0.3, "pas nul : aucun mouvement");
    assert.equal(t.progressionDuChapitre(tl, "commune"), 0.5, "accès direct au second chapitre");
    assert.equal(t.chapitreVoisin(tl, 0, "suivant"), 0.5, "chapitre suivant au clavier");
    assert.equal(t.chapitreVoisin(tl, 0.5, "suivant"), null, "rien après le dernier chapitre");
    assert.equal(t.chapitreVoisin(tl, 0.5, "precedent"), 0, "chapitre précédent au clavier");
    assert.equal(t.chapitreVoisin(tl, 0, "precedent"), null, "rien avant le premier");

    // Récit de démonstration du manifeste, enregistré avec le diagramme puis lu dans l'écran.
    const timeline = jeu.recit.chapitres.map(({ fiches: f, ...c }) => ({ ...c, couches: f.map(id) }));
    assert.ok(timeline.every((c) => c.titre.startsWith("Démonstration")), "récit marqué « Démonstration »");
    const rev = await enregistrerAnalytique(jeu.recit.nom, timeline);
    assert.deepEqual((await ok("GET", `diagrammes/${rev.id}/${rev.revision}`)).definition.presentation.timeline, timeline, "récit relu tel qu'enregistré");
    const d = await rouvrir(jeu.recit.nom);
    await d.locator("[data-gd-modes-apercu]").getByRole("button", { name: "Axonométrie", exact: true }).click();
    const recit = d.locator("[data-gd-recit]");
    await recit.waitFor();
    // Sections pliées par défaut, avec leur résumé ; les boutons de lecture restent visibles.
    assert.equal(await d.locator("[data-gd-axonometrie] details[data-gd-section][open]").count(), 0, "sections du récit pliées par défaut");
    // Légende pliée, avec son compte ; les attributions des données restent visibles ; un long calque reste replié dedans.
    const legende = d.locator('[data-gd-section="legende"]');
    assert.match(await legende.locator(":scope > summary").innerText(), /\d calques · [\d\s]+ entrées/, "légende résumée");
    assert.ok(await d.locator("[data-gd-attributions]").isVisible(), "attributions visibles, légende pliée");
    await deplierSection(d, "legende");
    assert.ok(await legende.locator("[data-gd-legende-pliee]").count() > 0, "un calque de plus de six entrées est replié");
    assert.equal(await legende.locator("[data-gd-legende-pliee][open]").count(), 0, "calques longs pliés par défaut");
    await legende.scrollIntoViewIfNeeded();
    await capturer(page, join(OUT, "gde-p118-fr1280-legende.png"));
    await legende.locator(":scope > summary").click();
    assert.ok(await recit.locator("[data-gd-lecture]").isVisible(), "lecture visible, sections pliées");
    await capturer(page, join(OUT, "gde-p118-fr1280-recit-plie.png"));
    await deplierSection(d, "progression", "chapitres", "calques-visibles");
    const appels = [];
    const relever = (q) => { if (/\/geodata\/api\/(decoupages|diagrammes)/.test(q.url())) appels.push(q.method()); };
    page.on("request", relever);
    try {
      assert.deepEqual(await recit.locator(".gd-chapitres button span").allTextContents(), timeline.map((c) => c.titre));
      assert.equal(await recit.getByText(/gdcou_|gdver_/).count(), 0, "aucun identifiant technique dans le récit");
      const progression = () => recit.locator("input[type=range]").inputValue().then(Number);
      const compteur = (n) => recit.locator("[data-gd-compteur]").filter({ hasText: `Chapitre ${n} sur ${timeline.length}` }).waitFor();
      const noms = recit.locator("[data-gd-calque-visible]");
      await compteur(1);
      assert.deepEqual(await noms.allTextContents(), [couches.get(jeu.recit.chapitres[0].fiches[0]).titre], "calque du premier chapitre, par son nom");
      // Chapitres au clavier et image de la scène aux positions déterministes.
      const premiereImage = await imageDiagramme(page, d);
      const actionner = async (cible) => { await cible.focus(); await page.keyboard.press("Enter"); };
      await actionner(recit.getByRole("button", { name: "Suivant", exact: true }));
      await compteur(2);
      assert.equal(await noms.count(), 2);
      assert.notEqual(await imageDiagramme(page, d), premiereImage, "le chapitre change l'image");
      await recit.locator(".gd-chapitres button").first().press("Space");
      await compteur(1);
      assert.equal(await imageDiagramme(page, d), premiereImage, "Espace revient à l'image du premier chapitre");
      await recit.getByRole("slider").press("ArrowRight");
      assert.equal(await progression(), 0.001, "la flèche avance d'un pas");
      await actionner(recit.getByRole("button", { name: "Suivant", exact: true }));
      await compteur(2);
      await actionner(recit.getByRole("button", { name: "Précédent", exact: true }));
      await compteur(1);
      await actionner(recit.locator(".gd-chapitres button").nth(1));
      await compteur(2);
      await actionner(recit.getByRole("button", { name: "Début", exact: true }));
      assert.equal(await progression(), 0);
      // Lecture, pause, puis mouvement réduit.
      const lecture = recit.locator("[data-gd-lecture]");
      await page.evaluate(() => { window.fadiMesuresDiagramme.rendus.length = 0; });
      await lecture.click();
      await page.waitForFunction(() => Number(document.querySelector("[data-gd-recit] input[type=range]").value) > 0.05);
      await lecture.filter({ hasText: "Mettre en pause" }).click();
      await lecture.filter({ hasText: "Lire" }).waitFor();
      const arret = await progression();
      assert.ok(arret > 0 && arret < 1, "pause en cours de lecture");
      assert.ok(await page.evaluate(() => window.fadiMesuresDiagramme.rendus.length) > 1, "la lecture dessine des images");
      await page.evaluate(() => new Promise((fini) => { let n = 0; const image = () => ++n < 10 ? requestAnimationFrame(image) : fini(); requestAnimationFrame(image); }));
      assert.equal(await progression(), arret, "en pause, plus aucun mouvement");
      await lecture.click();
      await page.waitForFunction(() => document.querySelector("[data-gd-recit] input[type=range]")?.value === "1");
      await compteur(timeline.length);
      await recit.getByRole("button", { name: "Début", exact: true }).click();
      await compteur(1);
      await page.emulateMedia({ reducedMotion: "reduce" });
      await recit.getByText("Mouvement réduit. Accès direct sans transition.", { exact: true }).waitFor();
      await lecture.click();
      await compteur(timeline.length);
      assert.equal(await progression(), 1, "mouvement réduit : accès direct à la fin");
      await capturer(page, join(OUT, "gde-p118-fr1280-recit.png"));
      await recit.getByRole("button", { name: "Vue initiale", exact: true }).click();
      await recit.locator("[data-gd-compteur]").waitFor({ state: "detached" });
    } finally {
      page.off("request", relever);
      await page.emulateMedia({ reducedMotion: null });
    }
    assert.deepEqual(appels, [], "aucun calcul ni lecture pendant le récit");
    // Même récit au toucher, sur un écran tactile de téléphone.
    const contexteTactile = await navigateur.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true,
      storageState: await page.context().storageState() });
    try {
      const mobile = await contexteTactile.newPage();
      mobile.setDefaultTimeout(30000);
      const t = await rouvrir(jeu.recit.nom, mobile);
      await t.locator("[data-gd-modes-apercu]").getByRole("button", { name: "Axonométrie", exact: true }).tap();
      const lecteur = t.locator("[data-gd-recit]");
      const chapitre = (n) => lecteur.locator("[data-gd-compteur]").filter({ hasText: `Chapitre ${n} sur ${timeline.length}` }).waitFor();
      await chapitre(1);
      await lecteur.scrollIntoViewIfNeeded();
      await capturer(mobile, join(OUT, "gde-p118-fr390-recit-plie.png"));
      await lecteur.locator('[data-gd-section="chapitres"] > summary').tap();
      await lecteur.locator(".gd-chapitres button").nth(1).tap();
      await chapitre(2);
      await lecteur.getByRole("button", { name: "Début", exact: true }).tap();
      await chapitre(1);
      await lecteur.locator('[data-gd-section="progression"] > summary').tap();
      const curseur = lecteur.getByRole("slider");
      await curseur.tap();
      const milieu = Number(await curseur.inputValue());
      assert.ok(milieu > 0.4 && milieu < 0.6, "curseur au toucher : milieu de la progression");
      await lecteur.locator("[data-gd-lecture]").tap();
      await mobile.waitForFunction((avant) => Number(document.querySelector("[data-gd-recit] input[type=range]").value) > avant, milieu);
      await lecteur.locator("[data-gd-lecture]").filter({ hasText: "Mettre en pause" }).tap();
      await lecteur.locator("[data-gd-lecture]").filter({ hasText: "Lire" }).waitFor();
      assert.equal(await t.evaluate((el) => el.scrollWidth <= el.clientWidth), true, "récit au toucher : aucun débordement à 390 px");
      await capturer(mobile, join(OUT, "gde-p118-fr390-recit.png"));
      await mobile.emulateMedia({ reducedMotion: "reduce" });
      await lecteur.getByText("Mouvement réduit. Accès direct sans transition.", { exact: true }).waitFor();
      const ecritures = [];
      const releverEcriture = q => { if (q.method() !== "GET" && q.url().includes("/geodata/api/")) ecritures.push(q.method()); };
      mobile.on("request", releverEcriture);
      try {
        await lecteur.locator(".gd-chapitres button").nth(1).tap();
        await chapitre(2);
        await lecteur.getByRole("button", { name: "Début", exact: true }).tap();
        await lecteur.locator("[data-gd-lecture]").tap();
        await chapitre(timeline.length);
        assert.equal(await curseur.inputValue(), "1", "au toucher en mouvement réduit, lecture directe jusqu'au terme");
      } finally { mobile.off("request", releverEcriture); }
      assert.deepEqual(ecritures, [], "récit tactile : aucune écriture GeoData");
    } finally {
      await contexteTactile.close();
    }
    // Actualiser les sources avec une composition sans les provinces : les chapitres touchés sont nommés avant le geste, qui
    // s'annule ; confirmé, il garde le reste du récit. Avec tous ses calques, le récit reste entier et rien n'est annoncé.
    const complete = await rouvrir(jeu.recit.nom);
    await complete.getByRole("button", { name: "Actualiser les sources" }).click();
    await complete.getByRole("button", { name: "Confirmer l’actualisation" }).waitFor();
    assert.equal(await complete.locator("[data-gd-perte-recit]").count(), 0, "aucune perte annoncée quand les calques restent");
    const reduite = await ok("POST", "cartes", { nom: "GDE P.118 · sans provinces", composition: { ...carteVectorielle, couches: carteVectorielle.couches.filter((k) => k.coucheId !== prov) } });
    await page.goto("about:blank");
    const partielle = await rouvrir(jeu.recit.nom, page, reduite);
    await partielle.getByRole("button", { name: "Actualiser les sources" }).click();
    const perte = partielle.locator("[data-gd-perte-recit]");
    await perte.waitFor();
    assert.deepEqual(await perte.locator("li").allTextContents(), timeline.map((c) => c.titre), "chapitres touchés, nommés avant le geste");
    // Couches nommées même quand la révision n'est pas lue par l'aperçu ; identifiants seulement sous « Références techniques ».
    const listes = partielle.locator('[data-gd-section="revisions"]');
    await page.waitForFunction(() => !document.querySelector('[data-gd-section="revisions"]')?.innerText.includes("Lecture de la couche"));
    const lisible = await listes.innerText();
    for (const k of carteVectorielle.couches) assert.ok(lisible.includes([...couches.values()].find((c) => c.coucheId === k.coucheId).titre), "couche nommée");
    assert.doesNotMatch(lisible, /gdcou_|gdver_/, "aucun identifiant technique hors de la section pliée");
    await perte.scrollIntoViewIfNeeded();
    await capturer(page, join(OUT, "gde-p118-fr1280-recit-perte.png"));
    await partielle.getByRole("button", { name: "Ne pas actualiser" }).click();
    await perte.waitFor({ state: "detached" });
    assert.ok(await partielle.getByText("Révision ouverte", { exact: true }).isVisible(), "geste annulé : la révision reste ouverte");
    await partielle.getByRole("button", { name: "Actualiser les sources" }).click();
    await partielle.getByRole("button", { name: "Confirmer l’actualisation" }).click();
    await partielle.locator("[data-gd-recit-garde]").waitFor();
    return { note: "récit de démonstration enregistré et relu ; lecture, pause, chapitres au clavier et au toucher, mouvement réduit dans l'écran ; chapitres touchés dits avant l'actualisation",
      chapitres: timeline.length };
  });

  // L11 : export GLB relu (identifiants et calques égaux à la lecture 3D) ; raster visible refusé avec son motif.
  await lot("L11 GLB (aller-retour 3D)", async () => {
    const rev = await revisionAnalytique();
    const r = await ok("POST", `diagrammes/${rev.id}/${rev.revision}/exports`, { format: "glb", espacementM: 0 });
    assert.equal(r.etat, "autorise", JSON.stringify(r.refus ?? ""));
    const lu = lireConteneurGlb(Buffer.from((await ok("GET", r.fichier.replace("/geodata/api/", ""))).octets));
    assert.equal(lu.json.asset?.version, "2.0");
    // Deux champs seulement, message fixe : un écart ne recopie jamais `extras` (repère local) dans le rapport.
    const racine = lu.json.nodes[0]?.extras ?? {};
    assert.ok(racine.diagrammeId === rev.id && racine.revision === rev.revision, "nœud racine : diagramme et révision attendus");
    const calques = lu.json.nodes.filter((n) => n.extras?.coucheId && !n.extras?.objetId);
    for (const n of calques) {
      const k = [...couches.values()].find((c) => c.coucheId === n.extras.coucheId);
      assert.ok(k && n.extras.versionId === k.versionId && n.extras.empreinte === k.empreinte, `calque GLB ${n.name} : version et empreinte`);
    }
    assert.deepEqual(calques.map((n) => n.extras.coucheId).sort(), [...new Set(vectoriels)].sort(), "un nœud par calque vectoriel");
    const ids = lu.json.nodes.filter((n) => n.extras?.objetId).map((n) => n.extras.objetId);
    const attendus = objets3D.length ? objets3D : objetsDe(await vue3D(rev));
    assert.ok(ids.length > 0, "des objets dans le GLB");
    assert.deepEqual([...ids].sort(), [...attendus].sort(), "aller-retour : mêmes identifiants qu'en 3D");
    const avecRaster = await ok("POST", "diagrammes", { zoneId: zone.id, revisionZone: zone.revision, nom: "P.118 · GLB raster", mode: "rectangle", carte: carteDe(true), traces });
    const refus = await ok("POST", `diagrammes/${avecRaster.id}/${avecRaster.revision}/exports`, { format: "glb", espacementM: 0 });
    assert.equal(refus.etat, "refuse");
    assert.deepEqual(refus.refus.map((x) => x.coucheId), [id("copernicus-dem-mar-altitude")], "seul le raster bloque, avec son motif");
    // Éclatement réglé dans l'écran, puis export : l'espacement demandé au serveur est celui de l'écran.
    const d = await rouvrir(NOM_ANALYTIQUE);
    await d.locator("[data-gd-modes-apercu]").getByRole("button", { name: "Axonométrie", exact: true }).click();
    await d.locator("canvas.gd-diagramme-canevas").waitFor();
    await deplierSection(d, "presentation");
    await d.getByLabel("Espacement de présentation (m)").fill("100");
    await d.locator("[data-gd-eclatement]").getByRole("button", { name: "Éclater", exact: true }).click();
    const demandeGlb = page.waitForRequest((q) => q.method() === "POST" && /\/diagrammes\/[^/]+\/\d+\/exports$/.test(q.url()));
    await d.locator("[data-gd-commande-glb]:not([disabled])").click();
    await d.locator('[data-gd-export-verdict="autorise"]').waitFor();
    assert.equal((await demandeGlb).postDataJSON().espacementM, 100, "espacement de l'écran transmis à l'export");
    // Droit d'export refusé : aucune fiche réelle du jeu ne le porte. Une fiche de recette reprend les contours des communes,
    // avec ce seul droit refusé ; elle n'est importée que dans la base jetable, par la même chaîne administrative.
    const refusee = await importerSansExport();
    const revSansExport = await enregistrerAnalytique("P.118 · droit d'export refusé", undefined,
      { ...carteVectorielle, couches: [...carteVectorielle.couches, { coucheId: refusee.coucheId, versionId: refusee.versionId, style: { mode: "categories" },
        opacite: 1, filtre: null, visible: true }] });
    const refusDroit = await ok("POST", `diagrammes/${revSansExport.id}/${revSansExport.revision}/exports`, { format: "glb", espacementM: 0 });
    assert.equal(refusDroit.etat, "refuse", "droit d'export refusé : aucun fichier");
    assert.equal(refusDroit.fichier, null);
    assert.deepEqual(refusDroit.refus.map((x) => x.coucheId), [refusee.coucheId], "seul le calque au droit refusé bloque");
    await refusGlb(await rouvrir("P.118 · droit d'export refusé"), refusee.coucheId);
    return { objets: ids.length, calques: calques.length, octets: lu.bin?.length ?? 0, refusRaster: refus.refus[0].motif,
      refusDroit: refusDroit.refus[0].motif, espacementEcranM: 100,
      nonEvalue: ["réutilisation d'un lien après retrait du droit d'export, puis retour du droit"] };
  });

  // ── EN 390 : diagramme P.118 et refus d'export en anglais, sans débordement ──
  await lot("EN 390", async () => {
    await page.evaluate(() => localStorage.setItem("fadi.langue", "en"));
    await page.setViewportSize({ width: 390, height: 844 });
    const d = await ouvrirDiagramme();
    await page.waitForFunction(() => document.documentElement.lang === "en");
    await d.getByRole("button", { name: "Layers", exact: true }).click();
    await page.waitForFunction(() => !document.querySelector("dialog[open]")?.textContent?.includes("Checking sources"));
    await d.evaluate((el) => { el.scrollTop = 0; el.querySelectorAll("aside, .geodata-page").forEach((x) => { x.scrollTop = 0; }); });
    assert.equal(await d.getByText(/gdcou_|gdver_/).count(), 0, "aucun identifiant technique dans Layers");
    await d.locator("aside").first().scrollIntoViewIfNeeded();
    await capturer(page, join(OUT, "gde-p118-en390-calques.png"));
    await d.getByRole("button", { name: "Revisions", exact: true }).click();
    await deplierSection(d, "revisions");
    await d.getByRole("button", { name: "Reopen", exact: true }).click();
    await d.locator(".gd-choix-revision").filter({ hasText: "Frozen publication", hasNotText: /Témoin/ }).first().click();
    await d.getByText("Revision opened", { exact: true }).waitFor();
    await d.locator("[data-gd-exporter-diagramme]").click();
    await d.locator('[data-gd-export-verdict="refuse"]').waitFor();
    assert.match(await d.locator("[data-gd-export-verdict]").innerText(), /Export refused\.[\s\S]*Raster layer/);
    assert.equal(await d.evaluate((el) => el.scrollWidth <= el.clientWidth), true, "aucun débordement à 390 px");
    await capturer(page, join(OUT, "gde-p118-en390-export-refus.png"));
    // Vue 3D à préparer, calque bloquant : textes anglais, sans débordement, à 390 et 1280.
    await page.goto("about:blank"); // seule l'ancre change : l'application ne rouvrirait pas la carte
    const bloque = await ouvrirDiagramme(carteEcran);
    await bloque.locator("[data-gd-modes-apercu]").getByRole("button", { name: "Axonometric", exact: true }).click();
    const aPreparer = bloque.locator('[data-gd-preparer-3d="bloque"]');
    await aPreparer.getByRole("button", { name: "Open Layers" }).waitFor();
    await deplierSection(aPreparer, "calques-a-decouper");
    assert.match(await aPreparer.innerText(), /Layers to clip[\s\S]*ready of[\s\S]*Image or terrain: not clipped/);
    for (const [largeur, hauteur] of [[1280, 900], [390, 844]]) {
      await page.setViewportSize({ width: largeur, height: hauteur });
      assert.equal(await bloque.evaluate((el) => el.scrollWidth <= el.clientWidth), true, `préparation : aucun débordement à ${largeur} px`);
      await aPreparer.scrollIntoViewIfNeeded();
      await capturer(page, join(OUT, `gde-p118-en${largeur}-preparer-bloque.png`));
    }
    // Enregistrement sans réponse : même message en anglais, à 1280 et 390.
    const temoin = await troisCalques();
    await page.goto("about:blank");
    const muet = await ouvrirDiagramme(temoin);
    await muet.locator("[data-gd-modes-apercu]").getByRole("button", { name: "Axonometric", exact: true }).click();
    const sansReponse = async (r) => (r.request().method() === "POST" ? r.abort() : r.fallback());
    await page.route("**/geodata/api/diagrammes", sansReponse);
    await muet.locator(".gd-preparer-3d-geste").click();
    const inconnu = muet.locator("[data-gd-preparer-3d]").getByRole("alert");
    await inconnu.waitFor({ timeout: 60000 });
    assert.match(await inconnu.innerText(), /^Unknown result: /);
    for (const [largeur, hauteur] of [[1280, 900], [390, 844]]) {
      await page.setViewportSize({ width: largeur, height: hauteur });
      assert.equal(await muet.evaluate((el) => el.scrollWidth <= el.clientWidth), true, `résultat inconnu : aucun débordement à ${largeur} px`);
      await inconnu.scrollIntoViewIfNeeded();
      await capturer(page, join(OUT, `gde-p118-en${largeur}-preparer-inconnu.png`));
    }
    await page.unroute("**/geodata/api/diagrammes", sansReponse);
    await page.goto("about:blank");
    await ouvrirDiagramme();
    if (!timelinePresente) return { note: "textes traduits, aucun débordement" };
    // Récit de démonstration en anglais : commandes traduites, chapitres (donnée) tels qu'écrits, sans débordement.
    await d.getByRole("button", { name: "Revisions", exact: true }).click();
    await deplierSection(d, "revisions");
    await d.getByRole("button", { name: "Reopen", exact: true }).click();
    await d.locator(".gd-choix-revision").filter({ hasText: jeu.recit.nom }).first().click();
    await d.getByText("Revision opened", { exact: true }).waitFor();
    await d.locator("[data-gd-modes-apercu]").getByRole("button", { name: "Axonometric", exact: true }).click();
    const recit = d.locator("[data-gd-recit]");
    await recit.getByRole("button", { name: "Play", exact: true }).waitFor();
    assert.deepEqual(await recit.locator(".gd-chapitres button span").allTextContents(), jeu.recit.chapitres.map((c) => c.titre));
    assert.equal(await d.evaluate((el) => el.scrollWidth <= el.clientWidth), true, "récit : aucun débordement à 390 px");
    await recit.scrollIntoViewIfNeeded();
    await capturer(page, join(OUT, "gde-p118-en390-recit-plie.png"));
    await deplierSection(d, "legende");
    await d.locator('[data-gd-section="legende"]').scrollIntoViewIfNeeded();
    await capturer(page, join(OUT, "gde-p118-en390-legende.png"));
    await deplierSection(d, "progression", "chapitres", "calques-visibles", "presentation");
    assert.equal(await d.evaluate((el) => el.scrollWidth <= el.clientWidth), true, "récit déplié : aucun débordement à 390 px");
    await recit.scrollIntoViewIfNeeded();
    await capturer(page, join(OUT, "gde-p118-en390-recit.png"));
    return { note: "textes traduits, aucun débordement, récit compris" };
  });

  rapport.erreursPage = erreurs;
  rapport.sortiesHorsOrigine = sorties;
  if (erreurs.length || sorties.length) consigner("Page", "echec", { erreurs, sorties });
} finally {
  ecrireRapport();
  await navigateur.close();
  await db.end();
  await vite.close();
}
const verifies = rapport.lots.filter((l) => l.etat === "verifie").length;
const echecs = rapport.lots.filter((l) => l.etat === "echec");
console.log(`GDE P.118 : ${verifies} vérifiés, ${rapport.lots.filter((l) => l.etat === "partiel").length} partiels, ${rapport.lots.filter((l) => l.etat === "non-integre").length} non intégrés, ${echecs.length} échec(s).`);
if (echecs.length) process.exit(1);
