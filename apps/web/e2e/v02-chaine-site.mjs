#!/usr/bin/env node
/**
 * V02 · Chaîne GeoData → Studio → Parcours sur un SITE FICTIF (un point en mer, projet vide créé par la recette). Aucun
 * segment absent n'est simulé.
 *
 * Base jetable uniquement (compte, projet et étude créés) : API locale et FADI_RECETTE_JETABLE=oui exigés. La recette est
 * donc hors préproduction (E2E_HORS de deploy/preprod/fadi-preprod et référence de tests/run.sh).
 *
 *   Segment 1 · GeoData → Studio « Analyse de sites » : la référence du site est constituée dans GeoData, importée dans
 *     Analyse de sites (« Reprendre la référence de site »), enregistrée dans l'étude, puis relue : même empreinte.
 *   Segment 2 · Analyse de sites → projet → étude Studio : l'étude d'analyse est rattachée au projet, puis l'étude Studio
 *     du projet reprend sa référence depuis le bloc « Site de l'étude » (plié par défaut) : même référence, même
 *     empreinte, origine et révision ; une révision périmée est refusée ; le retrait rend le bloc vide.
 *   Segment 3 · Étude Studio ↔ étape du Parcours : l'étude est liée à une étape, dont le lien rouvre l'étude.
 *   Segment 4 · Validation : l'étape n'est terminée que par un geste dans le Parcours ; le site repris reste figé.
 *
 * Le masquage de la position sans droit d'export est contrôlé par `position-projet.test.ts` et `position-membres.mjs`.
 * Rapport JSON et captures (1280 et 390 px, français et anglais) dans OUT.
 *
 * Passage réel d'un site privé (GWS-303) : `V02_POINT=lon,lat`, hors CI, avec OUT hors du dépôt (refusé sinon). Le rapport
 * et les captures portent alors la position : ils ne sont jamais versionnés.
 *
 *   FADI_RECETTE_JETABLE=oui BASE_URL=http://localhost:3001 OUT=atelier-captures/v02-chaine-site node apps/web/e2e/v02-chaine-site.mjs
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { isAbsolute, join, relative, resolve } from "node:path";
import { chromium } from "playwright";
import { attendu } from "./lib-attente.mjs";
import { inscrireDansLaPage } from "./lib-inscription.mjs";
import { ouvrirSection } from "./lib-sections-pliees.mjs";

// La base range la configuration en jsonb, qui réordonne les clés : comparer le contenu, clés triées, pas l'ordre d'écriture.
const canonique = (v) => JSON.stringify(v, (_, x) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) : x));
const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
if (!["localhost", "127.0.0.1"].includes(new URL(BASE).hostname) || process.env.FADI_RECETTE_JETABLE !== "oui") {
  throw new Error("Une API locale de recette jetable est requise (FADI_RECETTE_JETABLE=oui).");
}
const OUT = process.env.OUT ?? "atelier-captures/v02-chaine-site";
const reel = process.env.V02_POINT?.split(",").map(Number);
if (reel) {
  if (reel.length !== 2 || !reel.every(Number.isFinite)) throw new Error("V02_POINT attend « longitude,latitude ».");
  const chemin = relative(resolve(new URL("../../..", import.meta.url).pathname), resolve(OUT));
  if (!chemin.startsWith("..") && !isAbsolute(chemin)) throw new Error("OUT doit être hors du dépôt : un site privé n'est jamais versionné.");
}
mkdirSync(OUT, { recursive: true });
const erreurs = [];
let echecs = 0;
const check = (nom, ok, detail = "") => {
  console.log(`${ok ? "✓" : "✗"} ${nom}${detail ? ` — ${String(detail).slice(0, 400)}` : ""}`);
  if (!ok) echecs += 1;
  return ok;
};
const rapport = { recette: "V02", base: BASE, segments: [] };
const segment = (id, titre, statut, preuves) => rapport.segments.push({ id, titre, statut, ...preuves });

// Point FICTIF, en mer, sauf passage réel demandé : aucune position de projet réel dans la recette versionnée ni la CI.
const point = reel ? { lon: reel[0], lat: reel[1] } : { lon: -12, lat: 30 };
const lieuAttendu = (langue) => {
  const n = (v) => v.toLocaleString(langue === "en" ? "en-US" : "fr-FR", { minimumFractionDigits: 6, maximumFractionDigits: 6 });
  return `Latitude ${n(point.lat)}°, longitude ${n(point.lon)}°`;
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
  let repondre = (d) => d.dismiss();
  page.on("dialog", (d) => void repondre(d));
  await inscrireDansLaPage(page, `v02-chaine-${Date.now()}@example.test`, "v02-chaine-recette-123", BASE);
  await page.waitForURL(/\/(accueil|projets)$/);
  const api = async (method, path, data) => {
    // En-tête Origin : les écritures de Studio 05 le contrôlent, comme pour tout client du navigateur.
    const options = { timeout: 120_000, headers: { origin: BASE }, ...(data === undefined ? {} : { data }) };
    const r = await page.request[method](`${BASE}${path}`, options);
    return { status: r.status(), body: await r.json().catch(() => null) };
  };

  // Projet et étude Studio vides, créés pour la recette : l'étude porte le site repris et les liens vers le Parcours.
  const projet = await api("post", "/projects", { code: "V02", name: "Projet témoin V02" });
  const pid = projet.body?.id;
  const cree2 = await api("post", `/projects/${pid}/studio/studies`, { name: "Étude Studio témoin", requestId: crypto.randomUUID() });
  const sid = cree2.body?.study?.id;
  check("projet et étude Studio témoins créés", projet.status === 201 && cree2.status === 201 && typeof sid === "string", `${projet.status} ${cree2.status} ${JSON.stringify(cree2.body).slice(0, 200)}`);

  // ── Segment 1 · GeoData → Analyse de sites ─────────────────────────────────────────────────────────────────────
  await page.goto(`${BASE}/geodata`);
  await attendu(page.locator("[data-gd-moteur]").waitFor({ state: "attached" }), "carte GeoData présente");
  await page.evaluate(() => document.activeElement?.blur());
  await page.locator("body").press("Alt+q");
  await page.locator("[data-gd-volet-ouvert='site']").waitFor();
  // « Lire un autre lieu » est une section pliée : ouverte avant la saisie.
  const lieuPlie = page.locator('[data-gd-pli-bouton="lieu"]');
  await lieuPlie.waitFor();
  if ((await lieuPlie.getAttribute("aria-expanded")) === "false") await lieuPlie.click();
  await page.locator("[data-gd-site-lon]").fill(String(point.lon));
  await page.locator("[data-gd-site-lat]").fill(String(point.lat));
  await page.locator("[data-gd-site-coordonnees] button[type='submit']").click();
  await page.waitForFunction(({ lat }) => document.querySelector("[data-gd-site]")?.getAttribute("data-gd-site") === "ok"
    && document.querySelector("[data-gd-site-lieu]")?.textContent?.includes(lat.toFixed(6)), point, { timeout: 30_000 });
  const rubriques = await page.locator("[data-gd-site-rubrique]").evaluateAll((rs) => rs.map((r) => `${r.getAttribute("data-gd-site-rubrique")}:${r.getAttribute("data-gd-site-etat")}`));
  check("GeoData : site lu au point fictif, chaque rubrique évaluée ou non évaluée (jamais une valeur inventée)", rubriques.length > 0 && rubriques.every((r) => /:(evaluee|non-evaluee)$/.test(r)), rubriques.join(" "));
  await page.screenshot({ path: join(OUT, "1-geodata-site.png") });
  await page.locator("[data-gd-site-copier-reference]").click();
  await page.waitForFunction(() => window.__referenceSite != null);
  const reference = await page.evaluate(() => window.__referenceSite);
  const entree = reference?.entree;
  check("GeoData : référence du site constituée (format, empreinte SHA-256, entrée = point fictif)", /^geodata\.reference-site\/[12]$/.test(reference?.format ?? "")
    && /^[0-9a-f]{64}$/.test(reference?.empreinte ?? "") && entree?.nature === "point" && entree.point?.lon === point.lon && entree.point?.lat === point.lat,
  `${reference?.format} ${JSON.stringify(entree?.point)}`);
  check("GeoData : chaque exclusion dit son motif (absence ≠ zéro)", (reference?.exclusions ?? []).every((x) => typeof x.motif === "string" && x.motif.length > 0), `${reference?.lectures?.length} lecture(s), ${reference?.exclusions?.length} exclusion(s)`);
  writeFileSync(join(OUT, "reference-site.json"), JSON.stringify(reference, null, 2));

  await page.goto(`${BASE}/studio/analyse-sites?onglet=cadrer`);
  await page.getByLabel("Importer une configuration").setInputFiles({ name: "reference-site.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(reference)) });
  await page.getByRole("button", { name: "Reprendre la référence de site" }).click();
  const repris = page.locator(".as-site-reference");
  // Section pliée par défaut : ouverte comme le ferait la personne.
  await ouvrirSection(page.locator("details[data-cadrer-section]").filter({ has: repris }));
  await repris.waitFor();
  const texteRepris = (await repris.textContent()) ?? "";
  check("Analyse de sites : référence reprise et affichée (format, longitude, latitude)", texteRepris.includes(reference.format) && texteRepris.includes(String(point.lon)) && texteRepris.includes(String(point.lat)), texteRepris.slice(0, 200));
  const NOM = "Analyse du site témoin";
  await page.getByLabel("Nom de l’étude").fill(NOM);
  await page.getByRole("button", { name: "Enregistrer le cadrage" }).click();
  // Le panneau « Études » est replié par défaut : l'ouvrir avant d'enregistrer.
  const sommaireEtudes = page.locator(".analyse-sites summary").filter({ hasText: /^Études/ });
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

  // ── Segment 2 · Analyse de sites → projet → étude Studio ───────────────────────────────────────────────────────
  const cheminLien = `/studio05/api/studies/${encodeURIComponent(etudeSite)}/rattachement`;
  const cheminSite = `/projects/${pid}/studio/studies/${sid}/site`;
  const lien0 = await api("get", cheminLien);
  const vide = await api("get", cheminSite);
  check("avant rattachement : étude autonome, aucune étude proposée à la reprise", lien0.body?.rattachee === false && vide.status === 200
    && vide.body?.revision === 0 && vide.body?.site === null && vide.body?.choices?.length === 0, JSON.stringify(vide.body).slice(0, 200));
  const rattache = await api("put", cheminLien, { projectId: pid });
  const lien1 = await api("get", cheminLien);
  const relueApres = await api("get", `/studio05/api/studies/${encodeURIComponent(etudeSite)}`);
  const segment2 = check("étude d'analyse rattachée au projet, sa référence de GeoData inchangée", rattache.status === 200 && lien1.body?.projet === pid
    && canonique(relueApres.body?.configuration?.referenceSite) === canonique(reference), `${rattache.status} ${JSON.stringify(lien1.body).slice(0, 200)}`);

  const empreinteReference = reference.empreinte ?? reference.lecture?.empreinte;
  await page.goto(`${BASE}/studio/projets/${pid}/etudes/${sid}`);
  const blocSite = page.locator("[data-studio-site-etude]");
  const ouvrirBloc = async () => { if (!await blocSite.evaluate((d) => d.open)) await blocSite.locator("[data-studio-site-plier]").click(); };
  await blocSite.waitFor();
  check("bloc « Site de l'étude » plié par défaut, son état sur une ligne", !await blocSite.evaluate((d) => d.open)
    && /Aucun site repris/.test(await blocSite.locator("[data-studio-site-resume]").innerText()));
  await ouvrirBloc();
  check("avant la reprise, le bloc dit qui verra la position", await blocSite.locator("[data-studio-site-partage]").isVisible());
  await page.screenshot({ path: join(OUT, "2a-studio-site-vide.png") });
  await blocSite.locator("[data-studio-site-choix]").selectOption(String(etudeSite));
  const reprise = page.waitForResponse((r) => new URL(r.url()).pathname === cheminSite && r.request().method() === "PUT");
  await blocSite.locator("[data-studio-site-reprendre]").click();
  const repriseStatut = (await reprise).status();
  await blocSite.locator("[data-studio-site-fiche]").waitFor();
  const lu = await api("get", cheminSite);
  const siteLu = lu.body?.site;
  const repriseConforme = check("référence reprise par l'étude Studio : révision 1, origine, même référence, même empreinte", repriseStatut === 200 && lu.status === 200
    && lu.body?.revision === 1 && siteLu?.origine?.etudeId === String(etudeSite) && siteLu?.origine?.revision === relueApres.body?.revision
    && siteLu?.empreinteGeoData === empreinteReference && canonique(siteLu?.referenceGeoData) === canonique(reference),
  `${repriseStatut} ${lu.status} r${lu.body?.revision} ${siteLu?.origine?.etudeId}/${siteLu?.origine?.revision}`);
  const lieu = (await blocSite.locator("[data-studio-site-ligne='repere']").innerText()) ?? "";
  check("lieu lu dans la référence reprise", lieu.includes(lieuAttendu("fr")), lieu);
  const visible = await blocSite.innerText();
  check("identifiants et empreinte seulement sous « Références techniques », plié", !visible.includes(empreinteReference) && !visible.includes("EPSG"));
  const perime = await api("put", cheminSite, { etudeAnalyseId: String(etudeSite), revisionAnalyse: relueApres.body?.revision, expectedRevision: 0 });
  check("révision périmée refusée (409), site inchangé", perime.status === 409 && perime.body?.error === "site_revision_conflict", `${perime.status} ${perime.body?.error}`);
  for (const [langue, largeur] of [["fr", 1280], ["en", 1280], ["en", 390], ["fr", 390]]) {
    await page.setViewportSize({ width: largeur, height: 900 });
    await page.evaluate((l) => localStorage.setItem("fadi.langue", l), langue);
    await page.reload();
    await blocSite.waitFor();
    await ouvrirBloc();
    await blocSite.locator("[data-studio-site-fiche]").waitFor();
    await page.waitForFunction((l) => document.documentElement.lang === l, langue);
    const texte = await blocSite.innerText();
    check(`bloc ${langue} ${largeur} px : ${langue === "en" ? "traduit, nombres anglais" : "français"}, sans débordement`, (langue === "en"
      ? /Study site/.test(texte) && texte.includes(lieuAttendu("en")) && !/[éèàç]/.test(texte.replaceAll(NOM, "")) : /Site de l’étude/.test(texte))
      && await blocSite.evaluate((d) => d.scrollWidth <= d.clientWidth + 1), texte.slice(0, 300));
    await blocSite.scrollIntoViewIfNeeded();
    await page.screenshot({ path: join(OUT, `2b-studio-site-${largeur}-${langue}.png`) });
  }
  await page.setViewportSize({ width: 1366, height: 900 });
  const questions = [];
  repondre = (d) => { questions.push(d.message()); return d.dismiss(); };
  await blocSite.locator("[data-studio-site-remplacer]").click();
  check("remplacement : confirmation demandée, refus sans effet", /copie actuelle sera perdue/.test(questions[0] ?? "") && (await api("get", cheminSite)).body?.revision === 1, questions[0]);
  repondre = (d) => { questions.push(d.message()); return d.accept(); };
  await blocSite.locator("[data-studio-site-retirer]").click();
  await blocSite.locator("[data-studio-site-vide]").waitFor();
  repondre = (d) => d.dismiss();
  check("retrait : confirmation demandée", questions.length === 2);
  check("retrait : le bloc est de nouveau vide", (await api("get", cheminSite)).body?.site === null);
  segment(2, "Studio Analyse de sites → projet → étude Studio du projet", segment2 && repriseConforme ? "prouve" : "echec", {
    projet: pid, empreinte: empreinteReference, etudeStudio: sid, siteRevision: lu.body?.revision,
  });

  // ── Segment 3 · Étude Studio ↔ étape du Parcours ──────────────────────────────────────────────────────
  const etapes = (await api("get", `/projects/${pid}/steps`)).body ?? [];
  const etape = etapes.find((s) => /site|terrain|parcelle/i.test(`${s.title}`)) ?? etapes[0];
  check("Parcours : étapes lues, une étape du site choisie d'après son titre", Array.isArray(etapes) && etapes.length > 0 && Number.isInteger(etape?.number), etape ? `${etape.number} ${etape.title}` : "aucune");
  await page.goto(`${BASE}/studio/projets/${pid}/etudes/${sid}`);
  await page.locator(`[data-studio-etapes-liees] [data-studio-etape="${etape.number}"] input`).check();
  await page.locator("[data-studio-enregistrer-etapes]").click();
  await page.locator("[data-studio-etapes-liees] [role=status]").filter({ hasText: "Étapes liées enregistrées." }).waitFor();
  const liees = (await api("get", `/projects/${pid}/studio/studies/${sid}/steps`)).body?.steps ?? [];
  check("étude Studio : étape liée enregistrée côté serveur", JSON.stringify(liees.map((s) => s.number)) === JSON.stringify([etape.number]), JSON.stringify(liees.map((s) => s.number)));
  const lecture = page.waitForResponse((r) => new URL(r.url()).pathname === `/projects/${pid}/studio/steps/${etape.number}/studies`);
  await page.goto(`${BASE}/projets/${pid}?module=parcours&etape=${etape.number}`);
  await lecture;
  const bloc = page.locator(`[data-studio-etudes-liees="${etape.number}"]`);
  await bloc.waitFor();
  const lien = bloc.locator(`a[data-studio-etude-liee="${sid}"]`);
  check("étape du Parcours : bloc « Études Studio liées » avec l'étude", (await lien.count()) === 1, (await bloc.textContent())?.slice(0, 200));
  await page.screenshot({ path: join(OUT, "3-parcours-etude-liee.png") });
  await lien.click();
  await page.waitForURL(`${BASE}/studio/projets/${pid}/etudes/${sid}`);
  await page.locator(`[data-studio-etude="${sid}"]`).waitFor();
  check("étape du Parcours → étude Studio : la page de l'étude se rouvre", true);
  segment(3, "Étude Studio ↔ étape du Parcours", "prouve", { projet: pid, etude: sid, etape: etape.number, titreEtape: etape.title });

  // ── Segment 4 · la validation se fait dans le Parcours, et seulement là ───────────────────────────────────────────
  const reprise2 = await api("put", cheminSite, { etudeAnalyseId: String(etudeSite), revisionAnalyse: relueApres.body?.revision, expectedRevision: 0 });
  const statut = async () => (await api("get", `/projects/${pid}/steps/${etape.number}`)).body?.status;
  const avantValidation = await statut();
  check("reprendre le site et lier l'étude ne valident pas l'étape", reprise2.status === 200 && avantValidation !== "termine", `${reprise2.status} ${avantValidation}`);
  await page.goto(`${BASE}/projets/${pid}?module=parcours&etape=${etape.number}`);
  await page.getByRole("button", { name: "Marquer terminée" }).click();
  await page.getByRole("button", { name: "Terminée ✓" }).waitFor();
  check("étape terminée, relue sur le serveur", (await statut()) === "termine");
  const fige = (await api("get", cheminSite)).body;
  const segment4 = check("après la validation, le site repris garde sa révision, son origine et son empreinte", fige?.revision === 1
    && fige.site?.origine?.revision === relueApres.body?.revision && fige.site?.empreinteGeoData === empreinteReference);
  segment(4, "Validation dans le Parcours, site figé dans l'étude", segment4 ? "prouve" : "echec", { etape: etape.number });

  check("aucune erreur de page", erreurs.length === 0, erreurs.join(" | "));
} finally {
  await browser.close();
  rapport.echecs = echecs;
  writeFileSync(join(OUT, "rapport-v02.json"), JSON.stringify(rapport, null, 2));
}
if (echecs) {
  console.error(`${echecs} contrôle(s) en échec`);
  process.exit(1);
}
console.log(`V02 · chaîne du site ${reel ? "privé" : "fictif"} : segments 1 à 4 prouvés.`);
