#!/usr/bin/env node
/**
 * V02a · Chaîne GeoData → Studio → Parcours sur le P.118, avec V02-S2 (rattachement d'une étude d'Analyse de sites à un
 * projet). Aucun segment absent n'est simulé.
 *
 * Base jetable uniquement (compte créé, exemple P.118 importé) : API locale et FADI_RECETTE_JETABLE=oui exigés. La
 * recette est donc hors préproduction (E2E_HORS de deploy/preprod/fadi-preprod et référence de tests/run.sh).
 *
 *   Segment 1 · GeoData → Studio « Analyse de sites » : la référence du site est constituée dans GeoData au point du P.118
 *     (moyenne des bornes WGS84 de p118-parcel.json), importée dans Analyse de sites (« Reprendre la référence de site »),
 *     enregistrée dans l'étude, puis relue par l'API : même format, même entrée, même empreinte. PROUVÉ.
 *   Segment 2 · Analyse de sites → projet P.118 (V02-S2) : l'étude d'Analyse de sites est rattachée à la copie de travail
 *     du P.118 par l'API de V02-S2 (/studio05/api/studies/:id/project : le projet figure parmi les choix, rattachement à la
 *     révision attendue, relecture). Après la nouvelle révision, l'étude porte toujours la référence de GeoData, à la même
 *     empreinte. L'étude Studio du projet reprend ensuite cette référence depuis le bloc « Site de l'étude » de sa page
 *     (GET/PUT /projects/:p/studio/studies/:s/site) : relue, même référence, même empreinte, origine et révision. PROUVÉ.
 *   Segment 3 · Étude Studio du P.118 ↔ étape du Parcours : l'étude exemple de la copie de travail du P.118 est liée à une
 *     étape depuis la page de l'étude ; l'étape affiche « Études Studio liées » et son lien rouvre l'étude. PROUVÉ.
 *   Segment 4 · Conclusions validées Studio → Parcours (S04 / K5) et Portfolio (P01) : NON DISPONIBLE SUR MAIN, attendus
 *     avec la branche voie-d. Le rapport le déclare ; rien n'est revendiqué.
 *
 * Rapport JSON et captures dans OUT.
 *
 *   FADI_RECETTE_JETABLE=oui BASE_URL=http://localhost:3001 OUT=atelier-captures/v02-chaine-p118 node apps/web/e2e/v02-chaine-p118.mjs
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright";
import { inscrireDansLaPage } from "./lib-inscription.mjs";

// La base range la configuration en jsonb, qui réordonne les clés : comparer le contenu, clés triées, pas l'ordre d'écriture.
const canonique = (v) => JSON.stringify(v, (_, x) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) : x));
const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
if (!["localhost", "127.0.0.1"].includes(new URL(BASE).hostname) || process.env.FADI_RECETTE_JETABLE !== "oui") {
  throw new Error("Une API locale de recette jetable est requise (FADI_RECETTE_JETABLE=oui).");
}
const OUT = process.env.OUT ?? "atelier-captures/v02-chaine-p118";
mkdirSync(OUT, { recursive: true });
const erreurs = [];
let echecs = 0;
const check = (nom, ok, detail = "") => {
  console.log(`${ok ? "✓" : "✗"} ${nom}${detail ? ` — ${String(detail).slice(0, 400)}` : ""}`);
  if (!ok) echecs += 1;
  return ok;
};
const rapport = { recette: "V02a", base: BASE, segments: [] };
const segment = (id, titre, statut, preuves) => rapport.segments.push({ id, titre, statut, ...preuves });

// Point du P.118 : moyenne des bornes WGS84 de la source (aucune coordonnée ressaisie).
const parcelle = JSON.parse(readFileSync(new URL("../../api/src/data/examples/p118-parcel.json", import.meta.url), "utf8"));
const bornes = parcelle.vertexOrder.map((id) => parcelle.bornesWgs84FromSource.find((b) => b.id === id)?.wgs84);
if (bornes.some((b) => b?.frame !== "geographic")) throw new Error("p118-parcel.json : bornes WGS84 attendues.");
const arrondi = (v) => Math.round(v * 1e6) / 1e6;
const point = {
  lon: arrondi(bornes.reduce((s, b) => s + b.lon, 0) / bornes.length),
  lat: arrondi(bornes.reduce((s, b) => s + b.lat, 0) / bornes.length),
};

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || undefined,
  args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
});
try {
  const context = await browser.newContext({ viewport: { width: 1366, height: 900 }, deviceScaleFactor: 1 });
  await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: BASE });
  const page = await context.newPage();
  page.setDefaultTimeout(30_000);
  page.on("pageerror", (e) => erreurs.push(e.message));
  page.on("dialog", (d) => void d.dismiss());
  await inscrireDansLaPage(page, `v02-chaine-p118-${Date.now()}@example.test`, "v02-chaine-recette-123", BASE);
  await page.waitForURL(/\/(accueil|projets)$/);
  const api = async (method, path, data) => {
    // En-tête Origin : les écritures de Studio 05 le contrôlent, comme dans studio05-rattachement.mjs.
    const options = { timeout: 120_000, headers: { origin: BASE }, ...(data === undefined ? {} : { data }) };
    const r = await page.request[method](`${BASE}${path}`, options);
    return { status: r.status(), body: await r.json().catch(() => null) };
  };

  // Projet P.118 : l'exemple est une référence protégée (lecture seule). La copie de travail garde la provenance et
  // reçoit l'étude exemple Studio, modifiable : c'est elle qui porte les liens vers le Parcours.
  const imp = await api("post", "/examples/p118-exemple-complet/import");
  check("P.118 importé (201, référence protégée)", imp.status === 201 && imp.body?.exampleMode === "reference", String(imp.status));
  const copie = await api("post", `/projects/${imp.body.id}/copies`, {});
  const pid = copie.body?.id;
  const provenance = (await api("get", `/projects/${pid}`)).body?.sourceExampleId;
  const installe = await api("post", `/projects/${pid}/studio/exemple`);
  const sid = installe.body?.etude?.study?.id;
  check("copie de travail du P.118 : provenance conservée, étude exemple Studio installée", copie.status === 201 && provenance === "p118-exemple-complet"
    && [200, 201].includes(installe.status) && typeof sid === "string", `${copie.status} ${installe.status}`);

  // ── Segment 1 · GeoData → Analyse de sites ─────────────────────────────────────────────────────────────────────
  await page.goto(`${BASE}/geodata`);
  await page.locator("[data-gd-moteur]").waitFor({ state: "attached" }).catch(() => undefined);
  await page.evaluate(() => document.activeElement?.blur());
  await page.locator("body").press("Alt+q");
  await page.locator("[data-gd-volet-ouvert='site']").waitFor();
  await page.locator("[data-gd-site-lon]").fill(String(point.lon));
  await page.locator("[data-gd-site-lat]").fill(String(point.lat));
  await page.locator("[data-gd-site-coordonnees] button[type='submit']").click();
  await page.waitForFunction(({ lat }) => document.querySelector("[data-gd-site]")?.getAttribute("data-gd-site") === "ok"
    && document.querySelector("[data-gd-site-lieu]")?.textContent?.includes(lat.toFixed(5)), point, { timeout: 30_000 });
  const rubriques = await page.locator("[data-gd-site-rubrique]").evaluateAll((rs) => rs.map((r) => `${r.getAttribute("data-gd-site-rubrique")}:${r.getAttribute("data-gd-site-etat")}`));
  check("GeoData : site lu au point du P.118, chaque rubrique évaluée ou non évaluée (jamais une valeur inventée)", rubriques.length > 0 && rubriques.every((r) => /:(evaluee|non-evaluee)$/.test(r)), rubriques.join(" "));
  await page.screenshot({ path: join(OUT, "1-geodata-site-p118.png") });
  await page.locator("[data-gd-site-copier-reference]").click();
  await page.waitForFunction(() => window.__referenceSite != null);
  const reference = await page.evaluate(() => window.__referenceSite);
  const entree = reference?.entree;
  check("GeoData : référence du site constituée (format, empreinte SHA-256, entrée = point du P.118)", /^geodata\.reference-site\/[12]$/.test(reference?.format ?? "")
    && /^[0-9a-f]{64}$/.test(reference?.empreinte ?? "") && entree?.nature === "point" && entree.point?.lon === point.lon && entree.point?.lat === point.lat,
  `${reference?.format} ${JSON.stringify(entree?.point)}`);
  check("GeoData : chaque exclusion dit son motif (absence ≠ zéro)", (reference?.exclusions ?? []).every((x) => typeof x.motif === "string" && x.motif.length > 0), `${reference?.lectures?.length} lecture(s), ${reference?.exclusions?.length} exclusion(s)`);
  writeFileSync(join(OUT, "reference-site-p118.json"), JSON.stringify(reference, null, 2));

  await page.goto(`${BASE}/studio/analyse-sites?onglet=cadrer`);
  await page.getByLabel("Importer une configuration").setInputFiles({ name: "reference-site-p118.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(reference)) });
  await page.getByRole("button", { name: "Reprendre la référence de site" }).click();
  const repris = page.locator(".as-site-reference");
  await repris.waitFor();
  const texteRepris = (await repris.textContent()) ?? "";
  check("Analyse de sites : référence reprise et affichée (format, longitude, latitude)", texteRepris.includes(reference.format) && texteRepris.includes(String(point.lon)) && texteRepris.includes(String(point.lat)), texteRepris.slice(0, 200));
  const NOM = `V02 · Site du P.118 ${Date.now()}`;
  await page.getByLabel("Nom de l’étude").fill(NOM);
  await page.getByRole("button", { name: "Enregistrer le cadrage" }).click();
  // Le panneau « Études » est replié par défaut : l'ouvrir avant d'enregistrer.
  const sommaireEtudes = page.locator(".analyse-sites summary").filter({ hasText: /^Études$/ });
  if (await sommaireEtudes.locator("xpath=..").getAttribute("open") === null) await sommaireEtudes.click();
  const ecriture = page.waitForResponse((r) => new URL(r.url()).pathname === "/studio05/api/studies" && r.request().method() === "POST");
  await page.getByRole("button", { name: "Enregistrer", exact: true }).click();
  const reponse = await ecriture;
  const cree = await reponse.json().catch(() => null);
  const etudeSite = cree?.id;
  check("Analyse de sites : étude enregistrée (201)", reponse.status() === 201 && typeof etudeSite === "string", `${reponse.status()} ${JSON.stringify(cree).slice(0, 200)}`);
  const relue = await api("get", `/studio05/api/studies/${encodeURIComponent(etudeSite)}`);
  const refRelue = relue.body?.configuration?.referenceSite;
  const memeReference = canonique(refRelue) === canonique(reference);
  check("Analyse de sites : la référence relue par l'API est celle de GeoData, même contenu champ pour champ (même empreinte)", relue.status === 200 && memeReference && refRelue?.empreinte === reference.empreinte, `${relue.status} ${refRelue?.empreinte}`);
  await page.screenshot({ path: join(OUT, "2-analyse-sites-reference-reprise.png") });
  segment(1, "GeoData → Studio Analyse de sites", memeReference ? "prouve" : "echec", {
    point, format: reference.format, empreinte: reference.empreinte, lectures: reference.lectures.length, exclusions: reference.exclusions.length, etudeAnalyseSites: etudeSite,
  });

  // ── Segment 2 · Analyse de sites → projet P.118 (V02-S2) ───────────────────────────────────────────────────
  const cheminLien = `/studio05/api/studies/${encodeURIComponent(etudeSite)}/project`;
  const avant = await api("get", cheminLien);
  check("V02-S2 : l'étude n'est rattachée à aucun projet, la copie de travail du P.118 figure parmi les choix", avant.status === 200
    && avant.body?.project === null && (avant.body?.choices ?? []).some((p) => p.id === pid), `${avant.status} ${JSON.stringify(avant.body).slice(0, 200)}`);
  const rattache = await api("put", cheminLien, { projectId: pid, expectedRevision: avant.body?.revision });
  check("V02-S2 : rattachement à la révision attendue (200, nouvelle révision, projet P.118)", rattache.status === 200 && rattache.body?.project?.id === pid
    && rattache.body?.revision === avant.body?.revision + 1, `${rattache.status} ${JSON.stringify(rattache.body).slice(0, 200)}`);
  const apres = await api("get", cheminLien);
  const relueApres = await api("get", `/studio05/api/studies/${encodeURIComponent(etudeSite)}`);
  const referenceConservee = canonique(relueApres.body?.configuration?.referenceSite) === canonique(reference);
  const segment2 = check("V02-S2 : relu, l'étude est liée au P.118 et porte toujours la référence de GeoData (même empreinte)", apres.body?.project?.id === pid
    && relueApres.status === 200 && relueApres.body?.revision === rattache.body?.revision && referenceConservee,
  `${apres.body?.project?.id} r${relueApres.body?.revision} ${relueApres.body?.configuration?.referenceSite?.empreinte}`);
  // Reprise par l'étude Studio du projet : bloc « Site de l'étude » de la page de l'étude, puis relecture par l'API.
  const empreinteReference = reference.empreinte ?? reference.lecture?.empreinte;
  await page.goto(`${BASE}/studio/projets/${pid}/etudes/${sid}`);
  const blocSite = page.locator("[data-studio-site-etude]");
  await blocSite.locator("[data-studio-site-vide]").waitFor();
  await blocSite.locator("[data-studio-site-choix]").selectOption(String(etudeSite));
  const reprise = page.waitForResponse((r) => new URL(r.url()).pathname === `/projects/${pid}/studio/studies/${sid}/site` && r.request().method() === "PUT");
  await blocSite.locator("[data-studio-site-reprendre]").click();
  const repriseStatut = (await reprise).status();
  await blocSite.locator("[data-studio-site-fiche]").waitFor();
  const lu = await api("get", `/projects/${pid}/studio/studies/${sid}/site`);
  const siteLu = lu.body?.site;
  const repriseConforme = repriseStatut === 200 && lu.status === 200 && lu.body?.revision === 1 && siteLu?.origine?.etudeId === String(etudeSite)
    && siteLu?.origine?.revision === relueApres.body?.revision && siteLu?.empreinte === empreinteReference
    && JSON.stringify(siteLu?.reference) === JSON.stringify(reference);
  check("étude Studio du P.118 : référence reprise de l'étude rattachée (200, révision 1, origine et révision, même référence, même empreinte)", repriseConforme,
    `${repriseStatut} ${lu.status} r${lu.body?.revision} ${siteLu?.origine?.etudeId}/${siteLu?.origine?.revision} ${siteLu?.empreinte}`);
  const repereAffiche = (await blocSite.locator("[data-studio-site-ligne='repere']").textContent()) ?? "";
  const latAffichee = `${Math.abs(point.lat).toFixed(4).replace(".", ",")}° ${point.lat >= 0 ? "N" : "S"}`;
  check("bloc « Site de l'étude » : repère lu dans la référence reprise (latitude du P.118)", repereAffiche.includes(latAffichee), repereAffiche);
  await page.screenshot({ path: join(OUT, "2b-studio-site-etude.png") });
  segment(2, "Studio Analyse de sites → projet P.118 (V02-S2) → étude Studio du projet", segment2 && repriseConforme ? "prouve" : "echec", {
    projet: pid, revision: rattache.body?.revision, empreinte: empreinteReference, etudeStudio: sid, siteRevision: lu.body?.revision,
  });

  // ── Segment 3 · Étude Studio du P.118 ↔ étape du Parcours ──────────────────────────────────────────────────────
  const etapes = (await api("get", `/projects/${pid}/steps`)).body ?? [];
  const etape = etapes.find((s) => /site|terrain|parcelle/i.test(`${s.title}`)) ?? etapes[0];
  check("Parcours du P.118 : étapes lues, une étape du site choisie d'après son titre", Array.isArray(etapes) && etapes.length > 0 && Number.isInteger(etape?.number), etape ? `${etape.number} ${etape.title}` : "aucune");
  await page.goto(`${BASE}/studio/projets/${pid}/etudes/${sid}`);
  await page.locator(`[data-studio-etapes-liees] [data-studio-etape="${etape.number}"] input`).check();
  await page.locator("[data-studio-enregistrer-etapes]").click();
  await page.locator("[data-studio-etapes-liees] [role=status]").filter({ hasText: "Étapes liées enregistrées." }).waitFor();
  const liees = (await api("get", `/projects/${pid}/studio/studies/${sid}/steps`)).body?.steps ?? [];
  check("étude Studio du P.118 : étape liée enregistrée côté serveur", JSON.stringify(liees.map((s) => s.number)) === JSON.stringify([etape.number]), JSON.stringify(liees.map((s) => s.number)));
  const lecture = page.waitForResponse((r) => new URL(r.url()).pathname === `/projects/${pid}/studio/steps/${etape.number}/studies`);
  await page.goto(`${BASE}/projets/${pid}?module=parcours&etape=${etape.number}`);
  await lecture;
  const bloc = page.locator(`[data-studio-etudes-liees="${etape.number}"]`);
  await bloc.waitFor();
  const lien = bloc.locator(`a[data-studio-etude-liee="${sid}"]`);
  check("étape du Parcours : bloc « Études Studio liées » avec l'étude exemple du P.118", (await lien.count()) === 1, (await bloc.textContent())?.slice(0, 200));
  await page.screenshot({ path: join(OUT, "3-parcours-etude-liee.png") });
  await lien.click();
  await page.waitForURL(`${BASE}/studio/projets/${pid}/etudes/${sid}`);
  await page.locator(`[data-studio-etude="${sid}"]`).waitFor();
  check("étape du Parcours → étude Studio : la page de l'étude se rouvre", true);
  segment(3, "Étude Studio du P.118 ↔ étape du Parcours", "prouve", { projet: pid, etude: sid, etape: etape.number, titreEtape: etape.title });

  // ── Segment 4 · S04 / K5 et P01 : non disponibles sur main ─────────────────────────────────────────────────────
  segment(4, "Conclusions validées Studio → Parcours (S04 / K5) et Portfolio (P01)", "non-disponible-sur-main", {
    lot: "attendus avec la branche voie-d", revendique: false,
  });

  check("aucune erreur de page", erreurs.length === 0, erreurs.join(" | "));
} finally {
  await browser.close();
  rapport.echecs = echecs;
  writeFileSync(join(OUT, "rapport-v02a.json"), JSON.stringify(rapport, null, 2));
}
if (echecs) {
  console.error(`${echecs} contrôle(s) en échec`);
  process.exit(1);
}
console.log("V02a · chaîne P.118 : segments 1, 2 (V02-S2) et 3 prouvés, segment 4 déclaré non disponible sur main.");
