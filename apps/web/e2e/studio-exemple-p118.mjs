#!/usr/bin/env node
/**
 * Recette de l'étude exemple de Studio du projet P.118 (« Escalier B et mezzanine »), par l'API et l'interface réelles
 * (même origine, base migrée) :
 *   1. import de l'exemple P.118 (POST /examples/p118-exemple-complet/import) → le projet porte l'étude « Exemple
 *      Studio — P.118 » et ses 6 variantes, une par niveau, nommées d'après l'exemple, dans l'ordre des niveaux ;
 *      chaque variante est peuplée par le contrat de commandes (révisions « authenticated-session » après
 *      l'initialisation) ; les poteaux issus du corpus sont relus à la révision initiale et en tête, par niveau ;
 *      la référence protégée reste protégée pour toute autre écriture (403 reference-protegee) ;
 *   2. page Studio du projet → étude → variante RDC : murs et ouvertures dessinés sur la Planche 2D, en nombre égal à
 *      ce que le convertisseur a produit (rapport renvoyé par POST …/studio/exemple) ; domaines et barre d'outils
 *      visibles ;
 *   3. « projet déjà importé sans étude » : une copie de travail du P.118 (POST /projects/:id/copies, provenance
 *      conservée, Studio non copié) n'a aucune étude (état `absente` dans la liste des études) → bouton « Charger
 *      l'exemple Studio P.118 » (propriétaire ; aria-busy et zone aria-live pendant le chargement) → étude créée,
 *      rapport des absents affichable (replié), lien vers l'étude ; un second appel est idempotent (200, même étude,
 *      rien écrit) ; le préfixe réservé est refusé dans un identifiant de requête du client (400) ; un projet hors
 *      exemple reçoit 409 exemple_indisponible, `exemple: null`, et ne voit pas le bouton. La REPRISE d'une installation
 *      interrompue (état `partielle`, libellé « Reprendre l'installation de l'exemple ») n'est pas provoquable par l'API
 *      publique : elle est couverte sans base par `apps/api/src/lib/studio-exemple.test.ts` ;
 *   4. archive : sauvegarder la copie (GET /projects/:id/archive), la supprimer, la restaurer (POST /projects/import) →
 *      l'étude exemple et ses 6 variantes sont restaurées (identifiants et documents identiques) ; l'installation la
 *      reconnaît complète (200).
 *
 * BASE_URL=http://localhost:3001 node apps/web/e2e/studio-exemple-p118.mjs
 */
import { chromium } from "playwright";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { isDeepStrictEqual } from "node:util";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { retirerProjetsDuPassage } from "./lib-menage.mjs";
import { attendu } from "./lib-attente.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const NIVEAUX = ["Sous-sol technique", "RDC", "Mezzanine", "R+1 · Formation", "R+2 · Bureaux", "R+3 · Direction"];
const NOM_ETUDE = "Exemple Studio — P.118";
const corpus = JSON.parse(await readFile(new URL("../../api/src/data/examples/p118-native-model.json", import.meta.url), "utf8"));
const attendusParNiveau = new Map(corpus.domains.levels.map(({ id: niveauId }) => [
  niveauId,
  corpus.domains.floorDesign.levels[niveauId].columns.map(({ id, p: [x, y], width, depth, height }) => ({
    id, niveauId, position: { x, y },
    provenance: { exampleId: "p118-exemple-complet", width, depth, height },
  })),
]));
const locauxParNiveau = new Map(corpus.domains.levels.map(({ id: niveauId }) => [
  niveauId,
  (corpus.domains.floorDesign.levels[niveauId].rooms ?? []).map(({ code, name, area, category, notes }) => ({
    id: `${niveauId}-espace-${code}`, niveauId, code, nom: name,
    provenance: { exampleId: "p118-exemple-complet", aireDeclaree: area, categorie: category || null, notes: notes || null },
  })),
]));
const parId = (poteaux) => new Map(poteaux.map((poteau) => [poteau?.id, poteau]));
const memesPoteaux = (lus, attendus) => Array.isArray(lus) && lus.length === attendus.length && isDeepStrictEqual(parId(lus), parId(attendus));
const erreurs = [];
let echecs = 0;
function check(nom, ok, detail = "") {
  console.log(`${ok ? "✓" : "✗"} ${nom}${detail ? ` — ${String(detail).slice(0, 400)}` : ""}`);
  if (!ok) echecs += 1;
}

const debut = Date.now();
const email = `studio-exemple-p118-${debut}@example.com`;
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
try {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  page.setDefaultTimeout(30000);
  page.on("pageerror", (e) => erreurs.push(e.message));
  page.on("dialog", (d) => void d.dismiss());
  await inscrireDansLaPage(page, email, "studio-exemple-ci-123", BASE);
  await page.waitForURL(/\/(accueil|projets)$/);
  const api = async (method, path, data) => {
    const r = await page.request[method](`${BASE}${path}`, data === undefined ? { timeout: 120000 } : { data, timeout: 120000 });
    return { status: r.status(), body: await r.json().catch(() => null) };
  };
  const studio = (pid) => `/projects/${pid}/studio`;
  const cheminVariante = (pid, sid, vid) => `${studio(pid)}/studies/${sid}/variants/${vid}`;
  const variantesDe = async (pid, sid) => (await api("get", `${studio(pid)}/studies/${sid}/variants`)).body?.variants ?? [];
  const poteauxDesVariantes = (pid, sid, variantes) => Promise.all(variantes.map(async ({ id }) => {
    const r = await api("get", cheminVariante(pid, sid, id));
    return r.status === 200 ? r.body?.revision?.document?.poteauxSource : null;
  }));

  // 1. Import de l'exemple : l'étude exemple est installée avec le projet.
  const t0 = Date.now();
  const imp = await api("post", "/examples/p118-exemple-complet/import");
  check("import de l'exemple P.118 : 201, référence protégée, studio.installe", imp.status === 201 && imp.body?.exampleMode === "reference" && imp.body?.studio?.installe === true, `${imp.status} en ${Date.now() - t0} ms ${JSON.stringify(imp.body?.studio)}`);
  const pid = imp.body.id;
  const liste = (await api("get", `${studio(pid)}/studies`)).body;
  const etudes = liste?.studies ?? [];
  check("liste des études : état de l'exemple « complete », étude désignée", liste?.exemple?.etat === "complete" && liste.exemple.studyId === etudes[0]?.id, JSON.stringify(liste?.exemple));
  check("import : une étude « Exemple Studio — P.118 »", etudes.length === 1 && etudes[0].name === NOM_ETUDE, JSON.stringify(etudes.map((s) => s.name)));
  const sid = etudes[0]?.id;
  const variantes = await variantesDe(pid, sid);
  check("import : 6 variantes, une par niveau, nommées d'après l'exemple, dans l'ordre des niveaux", JSON.stringify(variantes.map((v) => v.name)) === JSON.stringify(NIVEAUX), variantes.map((v) => v.name).join(" · "));
  const installe = await api("post", `${studio(pid)}/exemple`);
  check("installation déjà faite : 200, created false, même étude (rien écrit)", installe.status === 200 && installe.body?.created === false && installe.body?.etude?.study?.id === sid, String(installe.status));
  const rapport = installe.body?.rapport?.niveaux ?? [];
  check("rapport de conversion : 6 niveaux, escaliers et contours des espaces déclarés absents", rapport.length === 6 && rapport.every((n) => ["stairs", "rooms · polygons"].every((f) => n.rapport.absents.some((a) => a.famille === f))));
  check("rapport enregistré : version, empreinte, chaque niveau relié à sa variante (même ordre)", typeof installe.body?.rapport?.version === "number" && /^[0-9a-f]{12}$/.test(installe.body?.rapport?.empreinte ?? "")
    && JSON.stringify(rapport.map((n) => n.variantId)) === JSON.stringify(variantes.map((v) => v.id)));
  check("rapport exhaustif : clés non reprises déclarées (ex. walls · color, paths · height)", rapport.some((n) => n.rapport.absents.some((a) => a.famille === "walls · color")) && rapport.some((n) => n.rapport.absents.some((a) => a.famille === "paths · height")));
  check("poteaux de source : 6 niveaux identiques au corpus et 120 identités distinctes",
    isDeepStrictEqual(rapport.map((n) => n.niveauId), [...attendusParNiveau.keys()])
    && [...attendusParNiveau.values()].every((attendus) => attendus.length === 20)
    && new Set([...attendusParNiveau.values()].flat().map((poteau) => poteau.id)).size === 120);
  const lectures = await Promise.all(rapport.map(async ({ niveauId, variantId }, i) => {
    const chemin = cheminVariante(pid, sid, variantId);
    const [tete, historique] = await Promise.all([api("get", chemin), api("get", `${chemin}/revisions`)]);
    const racine = historique.body?.revisions?.at(-1);
    const sourceInitiale = i === 0 ? "study-initialization" : "variant-initialization";
    const initiale = racine?.source === sourceInitiale ? await api("get", `${chemin}/revisions/${racine.id}`) : null;
    return { niveauId, tete, initiale, racine };
  }));
  for (const [i, { niveauId, tete, racine, initiale }] of lectures.entries()) {
    const attendus = attendusParNiveau.get(niveauId) ?? [];
    const docTete = tete.body?.revision?.document, docInitial = initiale?.body?.revision?.document;
    check(`poteaux de source ${niveauId} : 20 implantations et provenances exactes, à la racine puis en tête`,
      attendus.length === 20 && initiale?.status === 200 && initiale.body.revision.id === racine.id && tete.status === 200
      && memesPoteaux(docInitial?.poteauxSource, attendus) && memesPoteaux(docTete?.poteauxSource, attendus));
    check(`poteaux de source ${niveauId} : aucun poteau calculable W3-B créé`,
      docTete?.architecture?.every((entite) => entite.type !== "column") === true);
    check(`poteaux de source ${niveauId} : 20 convertis, 0 refus, sections et matériaux non évalués, hauteurs déclarées`,
      isDeepStrictEqual(rapport[i].rapport.poteaux, {
        source: 20, convertis: 20, refuses: 0, sectionsNonEvaluees: 20, hauteursDeclarees: 20, hauteursNonEvaluees: 0, materiauxNonEvalues: 20,
      }), JSON.stringify(rapport[i].rapport.poteaux));
  }
  const locauxAttendus = lectures.flatMap(({ niveauId }) => locauxParNiveau.get(niveauId) ?? []);
  check("espaces déclarés : les 45 du corpus, étage, code, nom et aire, à la racine puis en tête", locauxAttendus.length === 45
    && ["initiale", "tete"].every((cle) => isDeepStrictEqual(lectures.flatMap((l) => l[cle]?.body?.revision?.document?.locauxSource ?? []), locauxAttendus)));
  const rdc = variantes.find((v) => v.name === "RDC");
  const revisions = (await api("get", `${studio(pid)}/studies/${sid}/variants/${rdc.id}/revisions`)).body?.revisions ?? [];
  check("RDC peuplé par le contrat de commandes : initialisation puis lots de commandes (aucune insertion directe)", revisions.length >= 2 && revisions.at(-1).source === "variant-initialization" && revisions.slice(0, -1).every((r) => r.source === "authenticated-session"), revisions.map((r) => r.source).join(", "));
  const ctxRdc = (await api("get", `${studio(pid)}/studies/${sid}/variants/${rdc.id}`)).body;
  const doc = ctxRdc.revision.document;
  const cRdc = rapport.find((n) => n.nom === "RDC").comptes;
  const murs = doc.architecture.filter((x) => x.type === "wall").length, ouvertures = doc.architecture.filter((x) => x.type === "opening").length;
  check("RDC : document = convertisseur (murs, ouvertures, cotes, polylignes, textes)", murs === cRdc.murs && ouvertures === cRdc.portes + cRdc.fenetres && doc.dimensions.length === cRdc.cotes
    && doc.objects.length === cRdc.polylignes && doc.annotations.length === cRdc.textes + cRdc.nomsLocaux && murs > 0 && ouvertures > 0, JSON.stringify(cRdc));
  check("RDC : base des murs = altitude du niveau (0 m)", doc.architecture.filter((x) => x.type === "wall").every((w) => w.base === 0));
  const refus = await api("post", `${studio(pid)}/studies`, { name: "Écriture dans la référence" });
  check("référence protégée : toute autre écriture Studio reste refusée (403 reference-protegee)", refus.status === 403 && refus.body?.motif === "reference-protegee", String(refus.status));
  check("référence protégée : l'étude exemple est en lecture seule", ctxRdc.canWrite === false);

  // 2. Interface : page du projet → étude → variante RDC.
  await page.goto(`${BASE}/studio/projets/${pid}`);
  await page.locator(`[data-studio-etude-carte="${sid}"]`).waitFor();
  check("page Studio du projet : l'étude exemple est listée, aucun bouton de chargement", (await page.locator("[data-studio-charger-exemple]").count()) === 0);
  await page.locator(`[data-studio-etude-carte="${sid}"] a`).first().click();
  await page.waitForURL(new RegExp(`/etudes/${sid}`));
  await page.getByText("R+3 · Direction").first().waitFor();
  for (const nom of NIVEAUX) check(`page de l'étude : variante « ${nom} »`, (await page.getByText(nom, { exact: true }).count()) >= 1);
  await page.goto(`${BASE}/studio/projets/${pid}/etudes/${sid}/variantes/${rdc.id}`);
  await page.locator("[data-studio-domaines]").waitFor();
  await page.locator('[data-studio-architecture][data-studio-type="wall"]').first().waitFor({ state: "attached" });
  const murs2d = await page.locator('[aria-label="Planche de dessin 2D"] [data-studio-architecture][data-studio-type="wall"]').count();
  const ouv2d = await page.locator('[aria-label="Planche de dessin 2D"] [data-studio-architecture][data-studio-type="opening"]').count();
  check("variante RDC : murs dessinés sur la Planche 2D = convertisseur", murs2d === cRdc.murs, `${murs2d} / ${cRdc.murs}`);
  check("variante RDC : ouvertures dessinées = convertisseur", ouv2d === cRdc.portes + cRdc.fenetres, `${ouv2d} / ${cRdc.portes + cRdc.fenetres}`);
  const nav = page.getByRole("navigation", { name: "Domaines du Studio" });
  check("variante RDC : les quatre domaines sont visibles", (await nav.getByRole("link").count()) === 4 && await nav.isVisible());
  check("variante RDC : la barre d'outils de dessin est visible", await page.locator('[role="toolbar"][aria-label="Outils de dessin"]').first().isVisible());
  // Référence protégée : outils désactivés avec leur raison ; « Travailler dans une copie » (action explicite) ouvre la
  // même variante dans une copie de travail, outils actifs, même domaine et même planche.
  const ligne = (p) => p.locator('[role="toolbar"][aria-label="Outils de dessin"] [data-studio-outil="studio.dessin.ligne"]').first();
  const outilActif = async (p) => { const b = ligne(p); return !(await b.isDisabled()) && (await b.getAttribute("aria-disabled")) !== "true"; };
  check("référence protégée : outil Ligne désactivé", !(await outilActif(page)));
  const bandeau = page.locator("[data-studio-reference-protegee]");
  check("référence protégée : bandeau « Exemple protégé » et action « Travailler dans une copie »", await bandeau.isVisible() && (await page.locator("[data-studio-copie-travail]").textContent())?.trim() === "Travailler dans une copie");
  await page.goto(`${BASE}/studio/projets/${pid}/etudes/${sid}/variantes/${rdc.id}?domaine=dessin&planche=3d`);
  await page.locator("[data-studio-copie-travail]").click();
  await page.waitForURL((u) => u.pathname.startsWith("/studio/projets/") && !u.pathname.startsWith(`/studio/projets/${pid}/`), { timeout: 120_000 });
  const [, , , pidTravail, , sidTravail, , vidTravail] = new URL(page.url()).pathname.split("/");
  const ctxTravail = (await api("get", `${studio(pidTravail)}/studies/${sidTravail}/variants/${vidTravail}`)).body;
  check("copie de travail ouverte : variante « RDC », modifiable, même domaine et même planche", ctxTravail?.variant?.name === rdc.name && ctxTravail?.canWrite === true && new URL(page.url()).search === "?domaine=dessin&planche=3d", `${ctxTravail?.variant?.name} ${ctxTravail?.canWrite} ${new URL(page.url()).search}`);
  await page.locator('[data-studio-planche="2d"]').click();
  await page.locator('[data-studio-planche="2d"][aria-pressed="true"]').waitFor();
  // La barre compacte range Ligne dans la rangée ou dans le menu « ▾ » de la famille Dessin, selon la place mesurée :
  // on contrôle l'état du bouton (actif ou non), pas sa visibilité, comme sur la référence protégée ci-dessus.
  await ligne(page).waitFor({ state: "attached" });
  await attendu(page.waitForFunction(() => {
    const b = document.querySelector('[role="toolbar"][aria-label="Outils de dessin"] [data-studio-outil="studio.dessin.ligne"]');
    return b && !b.disabled && b.getAttribute("aria-disabled") !== "true";
  }, undefined, { timeout: 30_000 }), "copie de travail : l'outil Ligne devient actif");
  check("copie de travail : Planche 2D, barre « Outils de dessin » visible", await page.locator('[role="toolbar"][aria-label="Outils de dessin"]').first().isVisible());
  check("copie de travail : outil Ligne actif, plus de bandeau « Exemple protégé »", await outilActif(page) && (await page.locator("[data-studio-reference-protegee]").count()) === 0);

  // 3. Projet déjà importé sans étude : une copie de travail (provenance conservée, Studio non copié).
  const copie = await api("post", `/projects/${pid}/copies`, {});
  const cid = copie.body?.id;
  const projetCopie = (await api("get", `/projects/${cid}`)).body;
  const etudesCopie = (await api("get", `${studio(cid)}/studies`)).body?.studies ?? [];
  check("copie de l'exemple : provenance P.118 conservée, aucune étude Studio", copie.status === 201 && projetCopie?.sourceExampleId === "p118-exemple-complet" && etudesCopie.length === 0, `${copie.status} ${etudesCopie.length}`);
  const listeCopie = (await api("get", `${studio(cid)}/studies`)).body;
  check("copie : état de l'exemple « absente »", listeCopie?.exemple?.etat === "absente" && listeCopie.exemple.studyId === null, JSON.stringify(listeCopie?.exemple));
  const reserve = await api("post", `${studio(cid)}/studies`, { name: "Préfixe réservé", requestId: "exemple-studio-p118.v2.000000000000" });
  check("préfixe réservé de l'exemple refusé dans un identifiant de requête client (400, rien créé)", reserve.status === 400 && reserve.body?.code === "request_id_reserve"
    && ((await api("get", `${studio(cid)}/studies`)).body?.studies ?? []).length === 0, `${reserve.status} ${JSON.stringify(reserve.body)}`);
  await page.goto(`${BASE}/studio/projets/${cid}`);
  const bouton = page.locator("[data-studio-charger-exemple]");
  await bouton.waitFor();
  check("page Studio d'un projet P.118 sans étude : bouton « Charger l'exemple Studio P.118 »", (await bouton.textContent())?.trim() === "Charger l’exemple Studio P.118");
  check("zone d'état aria-live présente", (await page.locator("[data-studio-exemple-statut]").getAttribute("aria-live")) === "polite");
  // Page du projet : action principale « Nouvelle étude » dans l'en-tête de page ; plus d'aperçu « document » des domaines.
  check("page du projet : « Nouvelle étude » en tête de page, aucun aperçu documentaire des domaines", (await page.locator(".studio-page-entete [data-studio-nouvelle-etude]").count()) === 1
    && (await page.locator("[data-studio-apercu-domaines]").count()) === 0);
  await bouton.click();
  const occupe = await page.locator("[data-studio-exemple-p118]").getAttribute("aria-busy").catch(() => null);
  await page.locator("[data-studio-ouvrir-exemple]").waitFor({ timeout: 120000 });
  check("pendant le chargement : aria-busy posé (ou chargement déjà fini)", occupe === "true" || occupe === "false", String(occupe));
  check("après installation : statut « Étude exemple installée. », aria-busy retombé", (await page.locator("[data-studio-exemple-statut]").textContent())?.trim() === "Étude exemple installée."
    && (await page.locator("[data-studio-exemple-p118]").getAttribute("aria-busy")) === "false");
  const rapportUi = page.locator("[data-studio-exemple-rapport]");
  check("rapport des absents replié par défaut, 6 niveaux", !(await rapportUi.evaluate((d) => d.open)) && (await rapportUi.locator("[data-studio-exemple-niveau]").count()) === 6);
  await rapportUi.locator(":scope > summary").click();
  const bilanPoteaux = rapportUi.locator("[data-studio-poteaux-source]");
  check("rapport P.118 : bilan des poteaux visible, sans changer le rapport des autres familles", await bilanPoteaux.isVisible()
    && (await rapportUi.locator(":scope > summary").textContent())?.trim() === "Rapport de conversion"
    && await rapportUi.getByText("stairs", { exact: true }).first().isVisible());
  const lireBilan = async (champ) => (await bilanPoteaux.locator(`[data-studio-poteaux-${champ}]`).textContent())?.trim();
  check("bilan visible : 120 poteaux, 120 sections non évaluées, 120 hauteurs déclarées, 0 refus",
    (await lireBilan("convertis")) === "120" && (await lireBilan("sections")) === "120"
    && (await lireBilan("hauteurs")) === "120" && (await lireBilan("refuses")) === "0");
  const bilanLocaux = rapportUi.locator("[data-studio-locaux-source]");
  await bilanLocaux.locator(":scope > summary").click();
  await bilanLocaux.locator("[data-studio-locaux-par-niveau] > summary").click();
  const lireLocaux = async (champ) => (await bilanLocaux.locator(`[data-studio-locaux-${champ}]`).textContent())?.trim();
  check("bilan visible : 45 espaces, 45 aires déclarées, 7 sans tracé, 14 aires en écart, 0 refus, 45 lignes", (await lireLocaux("repris")) === "45" && (await lireLocaux("aires")) === "45"
    && (await lireLocaux("sans-trace")) === "7" && (await lireLocaux("ecarts")) === "14 aires en écart avec le plan" && (await lireLocaux("refuses")) === "0" && (await bilanLocaux.locator("[data-studio-local]").count()) === 45);
  check("après le chargement : la page garde son action principale, sans aperçu documentaire", (await page.locator(".studio-page-entete [data-studio-nouvelle-etude]").count()) === 1 && (await page.locator("[data-studio-apercu-domaines]").count()) === 0);
  await page.locator("[data-studio-ouvrir-exemple]").click();
  await page.waitForURL(/\/etudes\/studio_study_/, { timeout: 120000 });
  const sidCopie = decodeURIComponent(page.url().split("/etudes/")[1].split(/[/?]/)[0]);
  await page.getByText("R+3 · Direction").first().waitFor();
  const variantesCopie = await variantesDe(cid, sidCopie);
  check("bouton : étude exemple créée et ouverte, 6 variantes", JSON.stringify(variantesCopie.map((v) => v.name)) === JSON.stringify(NIVEAUX), variantesCopie.map((v) => v.name).join(" · "));
  const ctxCopie = (await api("get", `${studio(cid)}/studies/${sidCopie}/variants/${variantesCopie[1].id}`)).body;
  check("copie de travail : l'étude exemple est modifiable (canWrite) et identique à celle de la référence", ctxCopie.canWrite === true && JSON.stringify({ ...ctxCopie.revision.document, id: "" }) === JSON.stringify({ ...doc, id: "" }));
  const deuxieme = await api("post", `${studio(cid)}/exemple`);
  const etudesApres = (await api("get", `${studio(cid)}/studies`)).body?.studies ?? [];
  check("second appel idempotent : 200, created false, même étude, aucune étude en plus", deuxieme.status === 200 && deuxieme.body?.created === false && deuxieme.body?.etude?.study?.id === sidCopie && etudesApres.length === 1, String(deuxieme.status));
  const autre = (await api("post", "/projects", { code: `P.EX.${randomUUID().slice(0, 6)}`, name: "Hors exemple (recette)" })).body;
  const horsExemple = await api("post", `${studio(autre.id)}/exemple`);
  check("projet hors exemple : 409 exemple_indisponible", horsExemple.status === 409 && horsExemple.body?.error === "exemple_indisponible", String(horsExemple.status));
  check("projet hors exemple : exemple null dans la liste des études", (await api("get", `${studio(autre.id)}/studies`)).body?.exemple === null);
  await page.goto(`${BASE}/studio/projets/${autre.id}`);
  await page.locator("[data-studio-aucune-etude]").waitFor();
  check("projet hors exemple : aucun bouton de chargement", (await page.locator("[data-studio-charger-exemple]").count()) === 0);

  // 4. Archive : sauvegarder, supprimer, restaurer la copie → l'étude exemple revient.
  const poteauxAvantArchive = await poteauxDesVariantes(cid, sidCopie, variantesCopie);
  check("avant archive : les 120 poteaux de source de la copie correspondent au corpus",
    poteauxAvantArchive.length === attendusParNiveau.size
    && [...attendusParNiveau.values()].every((attendus, i) => memesPoteaux(poteauxAvantArchive[i], attendus)));
  const archive = (await api("get", `/projects/${cid}/archive`)).body;
  check("archive de la copie : section Studio présente", !!archive?.studio, archive ? Object.keys(archive).join(",") : "");
  const suppression = await page.request.delete(`${BASE}/projects/${cid}`);
  check("copie supprimée avant la restauration (identifiants Studio libres)", suppression.status() === 204, String(suppression.status()));
  const restauration = await api("post", "/projects/import", archive);
  const rid = restauration.body?.projects?.[0]?.id;
  check("restauration : 201, partie Studio restaurée", restauration.status === 201 && restauration.body.projects[0].studio?.restored === true, JSON.stringify(restauration.body?.projects?.[0]?.studio ?? restauration.body).slice(0, 300));
  const etudesRestaurees = (await api("get", `${studio(rid)}/studies`)).body?.studies ?? [];
  const variantesRestaurees = etudesRestaurees.length ? await variantesDe(rid, etudesRestaurees[0].id) : [];
  check("restauration : étude exemple et ses 6 variantes (mêmes identifiants)", etudesRestaurees.length === 1 && etudesRestaurees[0].id === sidCopie && JSON.stringify(variantesRestaurees.map((v) => v.id)) === JSON.stringify(variantesCopie.map((v) => v.id)));
  const ctxRestaure = (await api("get", `${studio(rid)}/studies/${sidCopie}/variants/${variantesCopie[1].id}`)).body;
  check("restauration : document RDC identique", JSON.stringify(ctxRestaure?.revision?.document) === JSON.stringify(ctxCopie.revision.document));
  const apresRestauration = await api("post", `${studio(rid)}/exemple`);
  check("restauration : l'installation reconnaît l'étude complète (200, created false)", apresRestauration.status === 200 && apresRestauration.body?.created === false && apresRestauration.body?.etude?.study?.id === sidCopie, String(apresRestauration.status));
  check("restauration : les 120 poteaux gardent leurs identités, niveaux, positions et provenances",
    isDeepStrictEqual(await poteauxDesVariantes(rid, sidCopie, variantesRestaurees), poteauxAvantArchive));
  check("restauration : mêmes décomptes et qualifications des poteaux dans le rapport enregistré",
    isDeepStrictEqual(apresRestauration.body?.rapport?.niveaux.map((n) => n.rapport.poteaux),
      deuxieme.body?.rapport?.niveaux.map((n) => n.rapport.poteaux)));

  check("aucune erreur de page", erreurs.length === 0, erreurs.join(" | "));
} finally {
  // Avant la fermeture du navigateur, qui peut échouer.
  await retirerProjetsDuPassage({ base: BASE, email, password: "studio-exemple-ci-123", debut });
  await browser.close();
}
if (echecs) {
  console.error(`${echecs} contrôle(s) en échec`);
  process.exit(1);
}
console.log("Recette de l'étude exemple Studio P.118 : tous les contrôles passent.");
