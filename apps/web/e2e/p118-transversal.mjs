#!/usr/bin/env node
/**
 * E95 · Témoin P.118 de bout en bout (demandes C04-061, PL2-018, PL2-035, PL2-037) : une seule recette crée, modifie,
 * rouvre, exporte et relit l'exemple public P.118 dans l'Atelier, le Studio puis la Planche.
 *
 *   1. Atelier : copie de travail, un mur créé et un mur existant épaissi dans l'inspecteur ; annuler, rétablir, recharger ;
 *      plan, coupe, façade et IFC sortent de la même révision ;
 *   2. Studio : l'IFC de cette révision, lu par le dialogue ; annuler, rétablir, enregistrer, recharger, réexporter ;
 *   3. Planche : le même fichier, par le dialogue ; annuler, rétablir, enregistrer, recharger, réexporter ;
 *   4. les douze cases de `docs/planche/analyses/LOD-2-backlog.md` : chacune acceptée, ou refusée avec ses motifs.
 *
 * Une case est acceptée si toutes ses preuves tiennent ; ce qui manque la refuse, et le motif est lu dans le modèle, jamais
 * supposé. Les verdicts attendus sont écrits ici (`VERDICTS`) : une case qui change, dans un sens ou dans l'autre, arrête la
 * recette et demande de relire le tableau du dépôt. Aucune coordonnée n'est écrite dans la sortie.
 *
 *   NODE_OPTIONS=--import=tsx BASE_URL=http://localhost:3001 node apps/web/e2e/p118-transversal.mjs
 */
import { randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { retirerProjetsDuPassage } from "./lib-menage.mjs";
import { genererVueDefinition } from "../../../packages/atelier-model/src/documents/vues.ts";
import { svgVue } from "../../../packages/atelier-model/src/documents/rendu-svg.ts";
import { lireStep } from "../../../packages/atelier-model/src/studio/import-ifc/step.ts";
import { modeleVide } from "../../../packages/sandbox-planche-model/src/geometrie-libre.ts";
import { lireIfcStructure } from "../../../packages/sandbox-planche-model/src/ifc-structure.ts";
import { attendrePlancheAffichee } from "./lib-attente.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/p118-transversal";
mkdirSync(OUT, { recursive: true });

/** Verdict attendu de chaque case : « acceptee » ou « refusee ». Les motifs sont mesurés à chaque passage. */
const VERDICTS = {
  "P118-01": "refusee", "P118-02": "refusee", "P118-03": "refusee", "P118-04": "refusee", "P118-05": "refusee", "P118-06": "refusee",
  "P118-07": "refusee", "P118-08": "refusee", "P118-09": "refusee", "P118-10": "acceptee", "P118-11": "refusee", "P118-12": "acceptee",
};
const EXEMPLE = JSON.parse(readFileSync(new URL("../../api/src/data/examples/p118-native-model.json", import.meta.url), "utf8"));
/** Mur de l'exemple épaissi par la recette : trois ouvertures, lu comme un mur par le Studio. */
const MUR = "EX118-r1-W-020", EPAISSEUR_AVANT = 0.15, EPAISSEUR = 0.25, MUR_CREE = "e95-mur-cree";
/** Le STEP écrit neuf décimales : l'écart toléré est au micromètre, et la valeur lue est affichée telle quelle. */
const TOL = 1e-6;
const DELAI = 120_000;

let echecs = 0;
const check = (nom, ok, detail = "") => {
  console.log(`${ok ? "✓" : "✗"} ${nom}${detail === "" ? "" : ` : ${String(detail).slice(0, 400)}`}`);
  if (!ok) echecs++;
  return ok;
};
const egal = (a, b) => Math.abs(a - b) <= TOL;
const memes = (a, b) => a.size === b.size && [...a].every((x) => b.has(x));
const compter = (l, cle) => l.reduce((m, x) => ({ ...m, [cle(x)]: (m[cle(x)] ?? 0) + 1 }), {});

/** GlobalId de chaque objet de l'Atelier, lu dans le fichier lui-même (`Fadi_Identite`) : rien n'est recalculé. */
function identites(step) {
  const ent = step.entites, out = new Map();
  for (const e of ent.values()) {
    if (e.type !== "IFCRELDEFINESBYPROPERTIES") continue;
    const jeu = ent.get(e.attrs[5]?.n);
    if (jeu?.attrs[2]?.v !== "Fadi_Identite") continue;
    const id = jeu.attrs[4].v.map((r) => ent.get(r.n)).find((p) => p?.attrs[0]?.v === "Identifiant")?.attrs[2]?.v?.[0]?.v;
    for (const r of e.attrs[4].v) if (id) out.set(id, ent.get(r.n).attrs[0].v);
  }
  return out;
}
const parType = (step, type) => [...step.entites.values()].filter((e) => e.type === type);

/** Étendue d'un nuage de points le long d'une direction. */
const etendue = (pts, d) => pts.reduce(([a, b], p) => { const t = p.x * d.x + p.y * d.y; return [Math.min(a, t), Math.max(b, t)]; }, [Infinity, -Infinity]);
const sommets = (o) => Array.from({ length: o.positions.length / 3 }, (_, i) => ({ x: o.positions[3 * i], y: o.positions[3 * i + 1], z: o.positions[3 * i + 2] }));
const pointsDe = (p) => (p.type === "ligne" ? [p.a, p.b] : p.type === "poly" ? p.points : []);

const debut = Date.now(), email = `p118-transversal-${debut}@example.com`, motDePasse = `Recette-${randomBytes(18).toString("base64url")}-1`;
const navigateur = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
try {
  const ctx = await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: "fr-CH", acceptDownloads: true });
  await ctx.addInitScript(() => localStorage.setItem("fadi.langue", "fr"));
  const page = await ctx.newPage();
  page.setDefaultTimeout(60_000);
  const erreurs = [];
  page.on("pageerror", (e) => erreurs.push(e.message));
  await inscrireDansLaPage(page, email, motDePasse, BASE);
  await page.waitForURL(/\/(accueil|projets)$/);
  const appel = async (methode, chemin, data) => {
    const r = await page.request[methode](BASE + chemin, { ...(data === undefined ? {} : { data }), timeout: DELAI });
    if (!r.ok()) throw new Error(`${methode} ${chemin.replace(/proj_[\w-]+/g, "…")} : ${r.status()} ${(await r.text()).slice(0, 300)}`);
    return r;
  };
  const lire = async (...a) => (await appel(...a)).json();

  // ------------------------------------------------------------------------------------------------------------------
  // 1. Atelier
  // ------------------------------------------------------------------------------------------------------------------
  const reference = await lire("post", "/examples/p118-exemple-complet/import");
  const pid = (await lire("post", `/projects/${reference.id}/copies`, { name: "P.118 de bout en bout" })).id;
  const atelier = `/projects/${pid}/atelier`;
  const modele = async (revision) => lire("get", `${atelier}/model${revision === undefined ? "" : `?revision=${revision}`}`);
  const depart = await modele();
  const ouvrirAtelier = async () => {
    await page.goto(`${BASE}/projets/${pid}?module=atelier`);
    await page.waitForSelector(".plan2d .plan-objets [data-objet]");
    await page.waitForFunction(() => /^Enregistré · r\d+/.test(document.querySelector(".barre-sync")?.textContent ?? ""));
  };
  const atteindre = async (voulu, quoi) => {
    for (const fin = Date.now() + 30_000; ; await page.waitForTimeout(250)) {
      const m = await modele();
      if (voulu(m.modele)) return m;
      if (Date.now() > fin) throw new Error(`Atelier : ${quoi} n'arrive pas au serveur (r${m.revision})`);
    }
  };
  const ep = (m) => m.objets[MUR]?.params.epaisseur.value;
  const point = (x, y) => ({ x, y, frame: "local", unit: "m" }), metres = (value) => ({ value, unit: "m" });

  // Créer : un mur isolé, parallèle au mur modifié, et les trois vues qui regardent la modification.
  const source = depart.modele.objets[MUR];
  const a = source.params.a, b = source.params.b, longueur = Math.hypot(b.x - a.x, b.y - a.y);
  const u = { x: (b.x - a.x) / longueur, y: (b.y - a.y) / longueur }, n = { x: -u.y, y: u.x };
  const ouvertures = Object.values(depart.modele.objets).filter((o) => o.params.murHoteId === MUR);
  // Abscisse du mur libre de toute ouverture : la coupe y passe.
  const libre = Array.from({ length: 99 }, (_, i) => ((i + 1) * longueur) / 100)
    .map((t) => [t, Math.min(t, longueur - t, ...ouvertures.map((o) => Math.abs(t - o.params.position * longueur) - o.params.largeur.value / 2))])
    .sort((x, y) => y[1] - x[1])[0][0];
  const P = (t, d) => point(a.x + u.x * t + n.x * d, a.y + u.y * t + n.y * d);
  await lire("post", `${atelier}/commands`, {
    requestId: `e95-${debut}`, baseRevision: depart.revision, contract: "atelier-commands/3", label: "Mur et vues du témoin",
    commands: [
      { type: "objet.creer", params: { id: MUR_CREE, classe: "mur", niveauId: source.niveauId, params: { a: P(libre - 0.5, 1.2), b: P(libre + 0.5, 1.2), epaisseur: metres(0.1), hauteur: metres(2.4), nom: "Mur du témoin" } } },
      { type: "vue.creer", params: { id: "e95-plan", type: "plan", titre: "Plan R+1", echelle: 100, niveauId: source.niveauId } },
      { type: "vue.creer", params: { id: "e95-coupe", type: "coupe", titre: "Coupe sur le mur", echelle: 100, ligneA: P(libre, -30), ligneB: P(libre, 30) } },
      { type: "vue.creer", params: { id: "e95-facade", type: "facade", titre: "Façade sud", echelle: 100, orientation: "sud" } },
    ],
  });
  await ouvrirAtelier();
  const cree = await modele();
  check("Atelier : mur créé et trois vues, relus au serveur", cree.modele.objets[MUR_CREE]?.classe === "mur" && ["e95-plan", "e95-coupe", "e95-facade"].every((v) => cree.modele.definitions[v]), `r${cree.revision}`);

  // Modifier, annuler, rétablir dans l'écran, puis recharger la page.
  await page.locator(".nav-niveaux button", { hasText: depart.modele.niveaux[source.niveauId].nom }).first().click();
  await page.getByLabel("Filtrer les objets").fill(MUR);
  await page.locator(`.nav-objets button[data-objet="${MUR}"]`).click();
  const champ = page.locator('.inspecteur input[id$="-epaisseur"]');
  await champ.fill(String(EPAISSEUR).replace(".", ","));
  await champ.press("Enter");
  await atteindre((m) => ep(m) === EPAISSEUR, "l'épaisseur saisie");
  await champ.evaluate((e) => e.blur());
  await page.keyboard.press("Control+z");
  const annule = await atteindre((m) => ep(m) === EPAISSEUR_AVANT, "l'annulation");
  const annulation = JSON.stringify(annule.modele.objets) === JSON.stringify(cree.modele.objets);
  await page.keyboard.press("Control+y");
  await atteindre((m) => ep(m) === EPAISSEUR, "le rétablissement");
  await ouvrirAtelier();
  const fige = await modele(), r = fige.revision, etat = fige.modele;
  const historiqueAtelier = [
    check("Atelier : annuler rend les objets d'avant, à l'identique", annulation),
    check("Atelier : après rétablir et recharger, l'épaisseur saisie est gardée", ep(etat) === EPAISSEUR && etat.objets[MUR_CREE] !== undefined, `${EPAISSEUR_AVANT} m, puis ${ep(etat)} m, r${r}`),
    check("Atelier : l'état d'avant la modification se relit encore", ep((await modele(cree.revision)).modele) === EPAISSEUR_AVANT, `r${cree.revision}`),
  ];

  // Exporter : IFC et trois vues, tous de la révision r.
  const ifcHttp = await appel("get", `/projects/${pid}/documents/atelier/modele.ifc`), ifc = await ifcHttp.text();
  writeFileSync(`${OUT}/p118-atelier.ifc`, ifc);
  const step = lireStep(ifc), guid = identites(step), objetDe = new Map([...guid].map(([id, g]) => [g, id]));
  check("Atelier : l'IFC est celui de la révision enregistrée", Number(ifcHttp.headers()["x-model-revision"]) === r, `r${ifcHttp.headers()["x-model-revision"]}`);
  const vues = {};
  for (const v of ["plan", "coupe", "facade"]) {
    const svg = await (await appel("get", `/projects/${pid}/documents/atelier/vues/e95-${v}.svg`)).text();
    writeFileSync(`${OUT}/${v}.svg`, svg);
    vues[v] = genererVueDefinition(etat, `e95-${v}`);
    vues[v].memeRevision = svg === svgVue(vues[v], r);
  }

  // ------------------------------------------------------------------------------------------------------------------
  // 2. Studio
  // ------------------------------------------------------------------------------------------------------------------
  const etudes = `/projects/${pid}/studio/studies`;
  const etude = await lire("post", etudes, { name: "P.118 de bout en bout" });
  const studio = `${etudes}/${etude.study.id}/variants/${etude.variant.id}`;
  const ecranStudio = `${BASE}/studio/projets/${pid}/etudes/${etude.study.id}/variantes/${etude.variant.id}`;
  await page.goto(ecranStudio);
  await page.locator(`[data-studio-revision-affichee="${etude.revision.id}"]`).waitFor({ state: "attached" });
  await page.evaluate(() => document.activeElement?.blur());
  await page.keyboard.press("Shift+F9");
  await page.locator("[data-studio-import-ifc-fichier]").setInputFiles(`${OUT}/p118-atelier.ifc`);
  const rapport = page.locator("[data-studio-import-ifc-rapport]");
  await rapport.waitFor({ timeout: DELAI });
  const natifsAnnonces = Number(await rapport.getAttribute("data-studio-import-ifc-objets")), autresAnnonces = Number(await rapport.getAttribute("data-studio-import-ifc-non-natifs"));
  await page.locator("[data-studio-import-ifc-ajouter]").click();
  await rapport.waitFor({ state: "detached", timeout: DELAI });
  const murs2d = page.locator('[data-studio-architecture][data-studio-type="wall"]');
  await murs2d.first().waitFor({ state: "attached", timeout: DELAI });
  const mursAvant = await murs2d.count();
  await page.evaluate(() => document.activeElement?.blur());
  await page.keyboard.press("Control+z");
  await page.waitForFunction(() => document.querySelectorAll('[data-studio-architecture][data-studio-type="wall"]').length === 0, null, { timeout: DELAI });
  await page.keyboard.press("Control+y");
  await page.waitForFunction((k) => document.querySelectorAll('[data-studio-architecture][data-studio-type="wall"]').length === k, mursAvant, { timeout: DELAI });
  // L'enregistrement part en plusieurs lots : il est fini quand la tête du serveur porte tout ce que l'aperçu annonçait.
  await page.keyboard.press("Control+s");
  /** Ce que le Studio reprend comme objets à lui : murs, baies et volumes. */
  const repris = (d) => [...(d.architecture ?? []), ...(d.solides ?? [])];
  let tete = null;
  for (const fin = Date.now() + DELAI; !tete; await page.waitForTimeout(500)) {
    const x = (await lire("get", studio)).revision;
    if (repris(x.document).length === natifsAnnonces && (x.document.nonNatifs ?? []).length === autresAnnonces) tete = x;
    else if (Date.now() > fin) throw new Error(`Studio : enregistrement incomplet, ${repris(x.document).length} et ${(x.document.nonNatifs ?? []).length} objets sur ${natifsAnnonces} et ${autresAnnonces}`);
  }
  await page.goto(ecranStudio);
  await page.locator(`[data-studio-revision-affichee="${tete.id}"]`).waitFor({ state: "attached", timeout: DELAI });
  await page.waitForFunction((k) => document.querySelectorAll('[data-studio-architecture][data-studio-type="wall"]').length === k, mursAvant, { timeout: DELAI });
  const doc = tete.document, revisionsStudio = (await lire("get", `${studio}/revisions`)).revisions;
  const historiqueStudio = [
    check("Studio : annuler retire tout l'import, rétablir le rend, l'enregistrement se rouvre", revisionsStudio[0].id === tete.id && revisionsStudio.at(-1).id === etude.revision.id && doc.architecture.filter((o) => o.type === "wall").length === mursAvant, `${mursAvant} murs`),
  ];
  const dansStudio = new Map([...repris(doc).filter((o) => o.id.startsWith("ifc-")).map((o) => [o.id.slice(4), o]), ...(doc.nonNatifs ?? []).map((o) => [o.origine.identifiant, o])]);
  const murStudio = dansStudio.get(guid.get(MUR)), creeStudio = dansStudio.get(guid.get(MUR_CREE));
  const ifcStudio = await (await appel("get", `${studio}/export?format=ifc`)).text();
  writeFileSync(`${OUT}/p118-studio.ifc`, ifcStudio);

  // ------------------------------------------------------------------------------------------------------------------
  // 3. Planche
  // ------------------------------------------------------------------------------------------------------------------
  const PLANCHE = `p118-transversal-${debut}`;
  await lire("put", `/sandbox/planches/${PLANCHE}`, { nom: "P.118 de bout en bout", modele: modeleVide(), versionBase: 0, operations: [] });
  const ouvrirPlanche = async () => {
    await page.goto(`${BASE}/sandbox`);
    await page.waitForFunction(() => Boolean(window.fadiPlanche));
    await page.locator("[data-planche-menu-ouvrir]").click();
    await page.locator("[data-planche-menu-item='ouvrir']").click();
    await page.locator(`[data-planche-ouvrir-compte='${PLANCHE}']`).or(page.locator(`[data-planche-ouvrir='${PLANCHE}']`)).first().click();
    await page.waitForSelector("[data-planche-vue] canvas");
    // La toile de la Planche quittée reste à l'écran pendant l'ouverture : le dessin demandé doit y être avant tout geste.
    await attendrePlancheAffichee(page, PLANCHE, { timeout: DELAI });
  };
  const deuxTemps = async (touche) => {
    await page.locator("[data-planche-vue]").focus();
    await page.keyboard.press("Control+Shift+Space");
    await page.locator("[data-planche-deux-temps]").waitFor();
    await page.keyboard.press(touche);
  };
  const niveauxPlanche = (k) => page.waitForFunction((x) => Object.keys(window.fadiPlanche.modele().annotations?.niveaux ?? {}).length === x, k, { timeout: DELAI });
  await ouvrirPlanche();
  await deuxTemps("o");
  await page.locator("[data-planche-import-ifc-entree]").setInputFiles(`${OUT}/p118-atelier.ifc`);
  await page.waitForFunction(() => Number(document.querySelector("[data-planche-import-ifc]")?.getAttribute("data-planche-import-ifc")) > 0, null, { timeout: DELAI });
  await deuxTemps("Shift+O");
  await niveauxPlanche(6);
  const objetsPlanche = await page.evaluate(() => Object.keys(window.fadiPlanche.modele().racine.occurrences).length);
  await page.locator("[data-planche-vue]").focus();
  await page.keyboard.press("Control+z");
  await niveauxPlanche(0);
  await page.keyboard.press("Control+y");
  await niveauxPlanche(6);
  let serveur = null;
  for (const fin = Date.now() + DELAI; !serveur; await page.waitForTimeout(1000)) {
    const m = (await lire("get", `/sandbox/planches/${PLANCHE}`)).modele;
    if (Object.keys(m.racine.occurrences).length === objetsPlanche && Object.keys(m.annotations?.niveaux ?? {}).length === 6) serveur = m;
    else if (Date.now() > fin) throw new Error("Planche : l'import n'est pas enregistré");
  }
  await ouvrirPlanche();
  await niveauxPlanche(6);
  await page.screenshot({ path: `${OUT}/planche-rouverte.png` });
  const rouverte = await page.evaluate(() => window.fadiPlanche.modele());
  const telechargement = page.waitForEvent("download", { timeout: DELAI });
  await deuxTemps("u");
  await page.locator("[data-planche-ifc]").waitFor();
  await deuxTemps("Shift+U");
  const ifcPlanche = readFileSync(await (await telechargement).path(), "utf8");
  writeFileSync(`${OUT}/p118-planche.ifc`, ifcPlanche);
  const lue = lireIfcStructure(ifc), relue = lireIfcStructure(ifcPlanche);
  const dansPlanche = new Map(Object.values(rouverte.racine.occurrences).filter((o) => o.ifc).map((o) => [o.ifc.globalId, o]));
  const reluParId = new Map(relue.objets.map((o) => [o.globalId, o])), luParId = new Map(lue.objets.map((o) => [o.globalId, o]));
  const historiquePlanche = [
    check("Planche : annuler retire tout l'import, rétablir le rend, l'enregistrement se rouvre", memes(new Set(Object.keys(serveur.racine.occurrences)), new Set(Object.keys(rouverte.racine.occurrences))), `${objetsPlanche} objets`),
  ];

  // ------------------------------------------------------------------------------------------------------------------
  // 4. Les douze cases
  // ------------------------------------------------------------------------------------------------------------------
  const cases = {};
  /** `preuves` : ce que la recette a établi (une preuve fausse est un défaut, elle l'arrête) ; `manques` : ce qui refuse la case. */
  const juger = (cle, titre, preuves, manques) => {
    for (const [nom, ok, detail] of preuves) check(`${cle} · ${nom}`, ok, detail ?? "");
    const motifs = manques.filter(([manque]) => manque).map(([, motif]) => motif);
    cases[cle] = { titre, verdict: motifs.length || preuves.some(([, ok]) => !ok) ? "refusee" : "acceptee", preuves: preuves.map(([nom, ok, detail]) => ({ nom, ok, detail: detail ?? null })), motifs };
  };
  const objets = Object.values(etat.objets), deClasse = (...c) => objets.filter((o) => c.includes(o.classe));
  const murs = deClasse("mur"), dalles = deClasse("dalle"), poteaux = deClasse("poteau"), baies = deClasse("porte", "fenetre");

  // 01 · contour et repère
  const parcelle = etat.site.parcelle;
  const crsIfc = parType(step, "IFCPROJECTEDCRS").map((e) => e.attrs[0]?.v);
  juger("P118-01", "Contour et repère", [
    ["le repère du fichier est celui de la parcelle", crsIfc.length === 1 && crsIfc[0] === parcelle.crs, crsIfc.join()],
    ["l'aire déclarée et l'aire calculée restent distinctes", parcelle.aire.value !== parcelle.aireOfficielle.value, `${parcelle.aireOfficielle.value} m² déclarés, ${parcelle.aire.value} m² calculés`],
  ], [
    [/hypoth/i.test(parcelle.sourceCrs), "la source ne donne pas le numéro du repère : celui du projet est une hypothèse"],
    [parcelle.champs?.validation?.conformant !== true, "la source du contour n'est pas certifiée"],
  ]);

  // 02 · six niveaux
  const niveaux = Object.values(etat.niveaux), altitude = (e) => e.elevation?.value ?? e.altitude?.value ?? e.z?.value;
  const etagesRelus = new Map(relue.etages.map((e) => [e.globalId, e]));
  const mursStudio = doc.architecture.filter((o) => o.type === "wall" && objetDe.has(o.id.slice(4)));
  const altitudes = new Map(lue.etages.map((e) => [e.nom, e.altitude]));
  juger("P118-02", "Correspondance des six niveaux", [
    ["six niveaux dans l'Atelier, le fichier et la Planche rouverte, mêmes identités, noms et altitudes", niveaux.length === 6 && lue.etages.length === 6 && lue.etages.every((e) => { const x = etagesRelus.get(e.globalId); return x && x.nom === e.nom && egal(x.altitude, e.altitude); }), lue.etages.map((e) => `${e.nom} ${e.altitude} m`).join(", ")],
    ["Studio : la base de chaque mur est l'altitude de son niveau", mursStudio.length > 0 && mursStudio.every((o) => { const m = etat.objets[objetDe.get(o.id.slice(4))]; return egal(o.base, altitudes.get(etat.niveaux[m.niveauId].nom) + (m.params.decalageBase?.value ?? 0)); }), `${mursStudio.length} murs`],
  ], [
    [!parType(step, "IFCPROJECTEDCRS").some((e) => e.attrs[3]?.v), "aucun niveau de référence déclaré pour les altitudes : elles sont relatives au ±0,00 du projet"],
    [!(doc.niveaux ?? []).length, "le Studio reprend les étages en calques, sans niveau propre"],
  ]);

  // 03 · épaisseurs
  const largeurDe = (o, d) => { const [x, y] = etendue(sommets(o), d); return y - x; };
  const murPlanche = reluParId.get(guid.get(MUR)), creePlanche = reluParId.get(guid.get(MUR_CREE));
  juger("P118-03", "Épaisseurs des murs et des dalles", [
    ["mur modifié : même épaisseur dans l'Atelier, le Studio et la Planche réexportée", egal(murStudio?.thickness, EPAISSEUR) && egal(largeurDe(murPlanche, n), EPAISSEUR), `${ep(etat)}, ${murStudio?.thickness} et ${largeurDe(murPlanche, n)} m`],
    ["mur créé : même épaisseur dans les trois", egal(creeStudio?.thickness, 0.1) && egal(largeurDe(creePlanche, n), 0.1), `${creeStudio?.thickness} et ${largeurDe(creePlanche, n)} m`],
    ["Studio : chaque mur lu garde l'épaisseur de l'Atelier", mursStudio.every((o) => egal(o.thickness, etat.objets[objetDe.get(o.id.slice(4))].params.epaisseur.value)), `${mursStudio.length} murs`],
    ["dalles : même épaisseur dans la Planche réexportée", dalles.length === 6 && dalles.every((d) => { const z = sommets(reluParId.get(guid.get(d.id))).map((p) => p.z); return egal(Math.max(...z) - Math.min(...z), d.params.epaisseur.value); }), `${dalles.length} dalles`],
  ], [
    [mursStudio.length < murs.length, `le Studio ne lit comme murs que ${mursStudio.length} murs sur ${murs.length} : les autres, raccordés en biais, y sont des volumes`],
    [/non définie/.test(EXEMPLE.domains.floorDesign.meta.structure.thicknessStatus), "épaisseurs des dalles non fixées par un bureau d'études, d'après l'exemple lui-même"],
  ]);

  // 04 · baies et murs hôtes
  const perce = new Map(parType(step, "IFCRELVOIDSELEMENT").map((e) => [e.attrs[5].n, e.attrs[4].n]));
  const hoteIfc = new Map(parType(step, "IFCRELFILLSELEMENT").map((e) => [step.entites.get(e.attrs[5].n).attrs[0].v, step.entites.get(perce.get(e.attrs[4].n))?.attrs[0]?.v]));
  const bonHote = baies.filter((o) => hoteIfc.get(guid.get(o.id)) === guid.get(o.params.murHoteId)).length;
  const relationsPlanche = (() => {
    const s = lireStep(ifcPlanche), p = new Map(parType(s, "IFCRELVOIDSELEMENT").map((e) => [e.attrs[5].n, e.attrs[4].n]));
    return new Map(parType(s, "IFCRELFILLSELEMENT").map((e) => [s.entites.get(e.attrs[5].n).attrs[0].v, s.entites.get(p.get(e.attrs[4].n))?.attrs[0]?.v]));
  })();
  const hotePlanche = baies.filter((o) => relationsPlanche.get(guid.get(o.id)) === guid.get(o.params.murHoteId)).length;
  const baiesStudio = doc.architecture.filter((o) => o.type === "opening").length;
  juger("P118-04", "Baies et murs hôtes", [
    ["le fichier de l'Atelier rattache chaque porte et chaque fenêtre à son mur", bonHote === baies.length, `${bonHote} sur ${baies.length}`],
    ["chaque porte et chaque fenêtre arrive dans la Planche rouverte", baies.every((o) => dansPlanche.has(guid.get(o.id))), `${baies.length}`],
    ["la Planche les réexporte rattachées au même mur", hotePlanche === baies.length, `${hotePlanche} sur ${baies.length}`],
  ], [
    [baiesStudio < baies.length, `le Studio reprend ${baiesStudio} baies dans leur mur sur ${baies.length}`],
  ]);

  // 05 · escalier principal et noyau
  const volees = deClasse("escalier");
  const noyaux = objets.filter((o) => o.classe.startsWith("noyau")).length + parType(step, "IFCTRANSPORTELEMENT").length;
  juger("P118-05", "Escalier principal, trémie et noyau", [
    ["les volées à corps du fichier arrivent toutes dans la Planche", lue.objets.filter((o) => /^IfcStair/.test(o.classe)).every((o) => dansPlanche.has(o.globalId)), `${lue.objets.filter((o) => /^IfcStair/.test(o.classe)).length} corps pour ${volees.length} volées dessinées`],
  ], [
    [noyaux === 0, "aucun noyau d'ascenseur déclaré : il reste une zone et des murs"],
    [!volees.some((o) => o.params.principal === true), "aucun escalier n'est désigné comme principal"],
  ]);

  // 06 · espaces
  const espaces = deClasse("espace", "piece"), dansIfc = parType(step, "IFCSPACE").length;
  juger("P118-06", "Espaces fermés et volumes", [
    ["chaque pièce et chaque espace a son IfcSpace, identité reprise", espaces.every((o) => guid.has(o.id)) && dansIfc === espaces.length, `${dansIfc}`],
  ], [
    [espaces.every((o) => !o.params.hauteur), `hauteur d'aucun des ${espaces.length} espaces déclarée : volume non évalué`],
    [!espaces.some((o) => dansPlanche.has(guid.get(o.id))), "la Planche ne reprend pas les espaces du fichier comme objets"],
  ]);

  // 07 · structure
  const structure = JSON.stringify(etat.ontologies ?? null).includes("structure");
  const poteauxIci = (m) => poteaux.filter((o) => m.has(guid.get(o.id))).length;
  juger("P118-07", "Éléments de structure", [
    ["les poteaux gardent leur identité dans le Studio et la Planche", poteaux.length === 120 && poteauxIci(dansStudio) === 120 && poteauxIci(dansPlanche) === 120, `${poteaux.length}, ${poteauxIci(dansStudio)} et ${poteauxIci(dansPlanche)}`],
  ], [
    [poteaux.some((o) => /non dimensionnée/.test(o.params.statutConception ?? "")), "sections des poteaux non dimensionnées, d'après l'exemple lui-même"],
    [!doc.architecture.some((o) => o.type === "column"), "le Studio garde les poteaux comme éléments reçus, pas comme poteaux"],
  ]);

  // 08 · architecture et structure
  const piles = new Map();
  for (const o of poteaux) {
    const pile = [...piles.values()].find((l) => Math.hypot(l[0].params.point.x - o.params.point.x, l[0].params.point.y - o.params.point.y) <= TOL);
    if (pile) pile.push(o); else piles.set(o.id, [o]);
  }
  juger("P118-08", "Alignement de l'architecture et de la structure", [
    ["les poteaux sont à l'aplomb l'un de l'autre sur les six niveaux", piles.size === 20 && [...piles.values()].every((l) => l.length === 6), `${piles.size} files de ${[...new Set([...piles.values()].map((l) => l.length))].join("/")}`],
  ], [
    [!structure, "aucun modèle de structure dans le projet : l'alignement entre les deux disciplines n'est pas évalué"],
  ]);

  // 09 · collisions
  const controle = await lire("get", `${atelier}/collisions`);
  juger("P118-09", "Collisions de la révision", [
    ["le contrôle porte sur la révision exportée", controle.revision === r, `r${controle.revision}, ${controle.collisions.length} constats ${JSON.stringify(compter(controle.collisions, (c) => c.type))}`],
  ], [
    [controle.collisions.length > 0, `${controle.collisions.length} constats ouverts`],
    [!structure, "aucun modèle de structure dans le projet : la paire architecture et structure n'est pas évaluée"],
  ]);

  // 10 · plan, coupe et façade de la même révision, comparés au fichier de la même révision
  const axes = { plan: null, coupe: { o: P(libre, -30), d: n }, facade: { o: { x: 0, y: 0 }, d: { x: 1, y: 0 } } };
  const ecarts = {};
  for (const [v, axe] of Object.entries(axes)) {
    const parObjet = new Map();
    for (const p of vues[v].primitives) if (p.objetId && ["mur", "poteau", "dalle", "fenetre"].includes(etat.objets[p.objetId]?.classe)) parObjet.set(p.objetId, [...(parObjet.get(p.objetId) ?? []), ...pointsDe(p)]);
    let compares = 0, dehors = [];
    for (const [id, pts] of parObjet) {
      const o = luParId.get(guid.get(id));
      if (!o || pts.length === 0) continue;
      compares++;
      // En plan, une fenêtre se dessine sur toute l'épaisseur de son mur : elle se compare à elle-même et à son mur réunis.
      const hote = v === "plan" ? luParId.get(guid.get(etat.objets[id].params.murHoteId)) : undefined;
      const s = [...sommets(o), ...(hote ? sommets(hote) : [])], cadre = axe ? s.map((p) => ({ x: (p.x - axe.o.x) * axe.d.x + (p.y - axe.o.y) * axe.d.y, y: p.z })) : s;
      const ecart = Math.max(...[{ x: 1, y: 0 }, { x: 0, y: 1 }].flatMap((d) => { const [x0, x1] = etendue(pts, d), [y0, y1] = etendue(cadre, d); return [y0 - x0, x1 - y1]; }));
      if (ecart > TOL) dehors.push(`${id} ${ecart}`);
    }
    ecarts[v] = { compares, dehors };
  }
  const coteMur = (v, d) => { const [x, y] = etendue(vues[v].primitives.filter((p) => p.type === "poly" && p.objetId === MUR).flatMap(pointsDe), d); return y - x; };
  const enPlan = coteMur("plan", n), enCoupe = coteMur("coupe", { x: 1, y: 0 });
  const reperes = (v) => vues[v].primitives.filter((p) => p.type === "texte" && niveaux.some((x) => p.texte.startsWith(x.nom))).map((p) => `${p.texte} ${p.position.y}`).sort().join("|");
  juger("P118-10", "Plan, coupe et façade", [
    ["les trois vues servies sont celles de la révision exportée", Object.values(vues).every((v) => v.memeRevision), `r${r}`],
    ["le mur modifié a la même épaisseur en plan et en coupe", egal(enPlan, EPAISSEUR) && egal(enCoupe, EPAISSEUR), `${enPlan} et ${enCoupe} m`],
    ["la coupe et la façade portent les mêmes niveaux aux mêmes hauteurs", reperes("coupe") === reperes("facade") && reperes("coupe").split("|").length === 6],
    ...Object.entries(ecarts).map(([v, e]) => [`${v} : chaque objet dessiné tient dans le volume du fichier`, e.compares > 0 && e.dehors.length === 0, `${e.compares} objets${e.dehors.length ? `, ${e.dehors.length} dehors : ${e.dehors.slice(0, 4).join(" ; ")}` : ""}`]),
  ], []);

  // 11 · IFC et fidélité
  const etiquettesStudio = new Map(parType(lireStep(ifcStudio), "IFCWALL").map((e) => [e.attrs[7]?.v, e.attrs[0].v]));
  const attendus = new Set(lue.objets.map((o) => o.globalId));
  const classes = lue.objets.filter((o) => reluParId.get(o.globalId)?.classe !== o.classe);
  const parIdentite = [...guid.values()], absentsStudio = parIdentite.filter((g) => !dansStudio.has(g));
  juger("P118-11", "IFC et fidélité de l'échange", [
    ["chaque identité du fichier est unique", new Set(parIdentite).size === guid.size, `${guid.size}`],
    ["les objets lus par la Planche en ressortent avec la même identité", memes(attendus, new Set(relue.objets.map((o) => o.globalId))), `${attendus.size} objets`],
    ["le Studio annonce ce qu'il reprend et ce qu'il garde tel quel", repris(doc).length === natifsAnnonces && (doc.nonNatifs ?? []).length === autresAnnonces, `${natifsAnnonces} repris, ${autresAnnonces} gardés`],
  ], [
    [classes.length > 0, `${classes.length} objets changent de classe au retour de la Planche`],
    [autresAnnonces > 0, `${autresAnnonces} objets reçus par le Studio sans équivalent modifiable`],
    [[...etiquettesStudio].some(([t, g]) => t !== `ifc-${g}`), "le Studio réexporte ses murs sous un nouveau GlobalId : celui de l'Atelier n'y reste que dans l'étiquette"],
    [absentsStudio.length > 0, `${absentsStudio.length} identités de l'Atelier absentes du Studio`],
    [true, "relecture par un outil tiers non jouée sur ce fichier"],
  ]);

  // 12 · historique suivi d'un module à l'autre
  const suivi = (id) => [guid.has(id), dansStudio.has(guid.get(id)), dansPlanche.has(guid.get(id)), reluParId.has(guid.get(id))];
  juger("P118-12", "Enregistrer, rouvrir, annuler, rétablir", [
    ["Atelier : annuler, rétablir, recharger, relire une ancienne révision", historiqueAtelier.every(Boolean)],
    ["Studio : annuler, rétablir, enregistrer, rouvrir", historiqueStudio.every(Boolean)],
    ["Planche : annuler, rétablir, enregistrer, rouvrir", historiquePlanche.every(Boolean)],
    ["le mur créé et le mur modifié se suivent par la même identité dans les trois modules", [MUR, MUR_CREE].every((id) => suivi(id).every(Boolean))],
    ["Studio, réexport : chacun des deux murs porte l'identité reçue de l'Atelier dans son étiquette", [MUR, MUR_CREE].every((id) => etiquettesStudio.has(`ifc-${guid.get(id)}`))],
  ], []);

  // Verdicts
  writeFileSync(`${OUT}/verdicts.json`, JSON.stringify({ revision: r, cases }, null, 2));
  console.log(`\nP.118, révision r${r} · douze cases`);
  for (const [cle, c] of Object.entries(cases)) console.log(`${cle} ${c.titre} : ${c.verdict === "acceptee" ? "acceptée" : `refusée · ${c.motifs.join(" ; ") || "preuve en défaut"}`}`);
  for (const [cle, v] of Object.entries(VERDICTS)) check(`${cle} : verdict attendu`, cases[cle]?.verdict === v, `${cases[cle]?.verdict ?? "non jugée"}, attendu ${v}`);
  check("aucune erreur JavaScript", erreurs.length === 0, erreurs.join(" | "));
} catch (e) {
  check("la recette va jusqu'au bout", false, e.stack ?? e);
} finally {
  await navigateur.close();
  await retirerProjetsDuPassage({ base: BASE, email, password: motDePasse, debut });
}
console.log(echecs ? `✗ ${echecs} en échec` : "✓ P.118 créé, modifié, rouvert, exporté et relu dans les trois modules");
process.exit(echecs ? 1 : 0);
