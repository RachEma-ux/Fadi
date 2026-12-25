/**
 * Recette « position et membres » : la position du terrain n'est lue que par un compte qui a le droit d'export.
 *
 * Un projet synthétique porte une position **fictive** à chaque endroit qui peut en contenir une. Toutes les lectures du
 * projet, tirées des routes du serveur (`lib-lectures-projet.mjs`), sont faites par cinq comptes : propriétaire, éditeur,
 * lecteur avec export, lecteur sans export, accès support. Aucune réponse servie aux deux derniers ne doit porter la
 * position. Une lecture que la recette ne sait pas atteindre est nommée dans `NON_ATTEINTES`, avec sa raison : une route
 * ajoutée au serveur fait donc échouer la recette tant qu'elle n'est pas examinée.
 *
 *   BASE_URL=http://localhost:3001 API_LOG=api.log DATABASE_URL=… node apps/web/e2e/position-membres.mjs
 */
import { mkdirSync, readFileSync } from "node:fs";
import { chromium } from "playwright";
import pg from "pg";
import { inscrireAvecContexte } from "./lib-inscription.mjs";
import { lecturesHorsProjet, lecturesProjet } from "./lib-lectures-projet.mjs";
import { partagerEnBase } from "./lib-partage-sql.mjs";

const BASE = process.env.BASE_URL ?? "http://localhost:3001";
const OUT = process.env.OUT ?? "atelier-captures/position-membres";
const URL_BASE = process.env.E2E_DATABASE_URL ?? process.env.DATABASE_URL ?? "postgresql://parcours:parcours@localhost:5432/parcours";
if (!["localhost", "127.0.0.1", "[::1]", "postgres"].includes(new URL(URL_BASE).hostname)) throw new Error("position-membres : base jetable locale exigée");
mkdirSync(OUT, { recursive: true });
let echecs = 0;
const check = (nom, ok, detail = "") => { console.log(`${ok ? "✓" : "✗"} ${nom}${!ok && detail !== "" ? ` — ${typeof detail === "string" ? detail : JSON.stringify(detail).slice(0, 1500)}` : ""}`); if (!ok) echecs++; };
const sql = new pg.Client({ connectionString: URL_BASE });
await sql.connect();
const navigateur = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
const T = Date.now();

async function compte(role) {
  const ctx = await navigateur.newContext();
  const email = `position-${role}-${T}@example.test`;
  const r = await inscrireAvecContexte(ctx.request, BASE, { email, password: `${crypto.randomUUID()}-Aa1`, displayName: role });
  if (r.status !== 201) throw new Error(`compte ${role} : ${JSON.stringify(r)}`);
  const appel = async (methode, chemin, corps, entetes = {}) => {
    const x = await ctx.request.fetch(BASE + chemin, { method: methode, headers: { origin: BASE, ...entetes }, ...(corps === undefined ? {} : { data: corps }) });
    const texte = (await x.body()).toString("utf8");
    let body = null;
    try { body = JSON.parse(texte); } catch { /* document */ }
    return { status: x.status(), texte, body };
  };
  return { id: r.body.id, email, etat: await ctx.storageState(), appel };
}
const ok = (r, quoi) => { if (r.status >= 300) throw new Error(`${quoi} : ${r.status} ${r.texte.slice(0, 400)}`); return r.body; };

// --- Projet synthétique, position fictive -----------------------------------------------------------------------------
const E = 111111.25, N = 222222.75, LON = -20.1234567, LAT = 30.7654321, NUMERO = "FICTIF-9041", COMMUNE = "Commune-Fictive", LIEU = "Lieu-Fictif-Secret";
const proprio = await compte("proprietaire"), editeur = await compte("editeur"), avecExport = await compte("lecteur-export"), lecteur = await compte("lecteur"), support = await compte("support");
const projet = (await proprio.appel("POST", "/projects", { code: `POS-${T}`, name: `Projet ${LAT}, ${LON}` })).body.id;
const P = `/projects/${projet}`, p = (methode, chemin, corps, entetes) => proprio.appel(methode, P + chemin, corps, entetes);
const parcelle = {
  name: `Parcelle ${NUMERO}`, crs: "EPSG:26191", parcelNumber: NUMERO, source: "saisie",
  points: [[0, 0], [40, 0], [40, 30], [0, 30]].map(([x, y], i) => ({ id: `B${i + 1}`, x: E + x, y: N + y })),
  provenance: { kind: "file", filename: `${NUMERO}.kml` }, design: { commune: COMMUNE, setback: { mode: "uniform", value: 3, rule: LIEU } },
};
ok(await p("PUT", "/parcels/fictive", { data: parcelle, revision: 0 }), "parcelle");
ok(await p("POST", "/parcels/fictive/transmit", {}), "transmission");
ok(await p("PUT", "/steps/1/site", { frontageEdge: 0, approachStatus: "hypothesis", priority: "balanced", frontContext: "unknown", backContext: "unknown", source: `${LIEU} ${LAT}, ${LON}`, note: `${COMMUNE}, ${NUMERO}`, geographic: { longitude: LON, latitude: LAT, source: LIEU } }), "site");
ok(await p("PUT", "/steps/1/site/elevation", { points: [[LON, LAT, 12.5]] }), "altimétrie");
const fichier = ok(await p("POST", "/steps/11/files", Buffer.from(`<kml><coordinates>${LON},${LAT}</coordinates></kml>`), { "x-file-name": encodeURIComponent(`Terrain ${NUMERO}.kml`), "x-file-type": "application/vnd.google-earth.kml+xml", "content-type": "application/octet-stream" }), "fichier KML").file.id;
ok(await p("POST", "/steps/11/files", Buffer.from("notice"), { "x-file-name": "Notice du projet.pdf", "x-file-type": "application/pdf", "content-type": "application/octet-stream" }), "fichier PDF");
const POINT = (x, y) => ({ x, y, frame: "local", unit: "m" });
const MUR = [
  { type: "niveau.creer", params: { id: "rdc", nom: "RDC", elevation: 0 } },
  // Un nom fait d'un seul nombre en degrés : le point déclaré à l'étape 01 suffit à le reconnaître.
  { type: "niveau.creer", params: { id: "n-degres", nom: String(LON), elevation: 3 } },
  { type: "objet.creer", params: { id: "zone-1", classe: "zone", niveauId: "rdc", params: { contour: [POINT(0, 0), POINT(8, 0), POINT(8, 6), POINT(0, 6)], trous: [], nom: "Séjour" } } },
];
/** Propriétés libres, comme un fichier CSV ou IFC les range : le nom peut être quelconque, l'axe seul, l'identifiant court. */
const LIBRES = { Easting: E, Northing: N, Rue: "Chemin-Fictif 12", NPA: "99887", EGRID: "CH999988887777", "Parcel number": NUMERO, Ville: "Fictiville", Remarque: "Pres-du-Fictif" };
const CONNUES = { "classification:CFC": "221", "Hauteur sous plafond": 2.6, Visité: true };
MUR.push(...Object.entries({ ...LIBRES, ...CONNUES }).map(([nom, valeur]) => ({ type: "propriete.definir", params: { id: "zone-1", nom, valeur, ...(typeof valeur === "number" ? { unite: "m" } : {}) } })));
const rev = ok(await p("GET", "/atelier/model"), "modèle").revision;
ok(await p("POST", "/atelier/commands", { requestId: `mur-${T}`, baseRevision: rev, contract: "atelier-commands/1", label: `Import de ${NUMERO}.ifc`, commands: MUR }), "mur");
const version = ok(await p("POST", "/atelier/versions", { nom: "Version témoin" }), "version");
const variante = ok(await p("POST", "/atelier/variantes", { nom: "Variante témoin" }), "variante");
const publication = ok(await p("POST", "/atelier/publications", { nom: "Publication témoin" }), "publication");
const etude = ok(await p("POST", "/studio/studies", { name: "Étude témoin", requestId: `e${T}` }), "étude");
const idDe = (o, ...cles) => { for (const c of cles) { const v = c.split(".").reduce((x, k) => x?.[k], o); if (typeof v === "string") return v; } throw new Error(`identifiant introuvable : ${JSON.stringify(o).slice(0, 300)}`); };
const studyId = idDe(etude, "study.id", "id");
const variantId = idDe(ok(await p("GET", `/studio/studies/${studyId}/variants`), "variantes Studio"), "variants.0.id", "0.id");
const revisions = ok(await p("GET", `/studio/studies/${studyId}/variants/${variantId}/revisions`), "révisions Studio");
const revisionId = idDe(revisions, "revisions.0.id", "0.id");
await partagerEnBase(sql, projet, editeur.id, "editeur", "Propriétaire");
await partagerEnBase(sql, projet, avecExport.id, "lecteur", "Propriétaire");
await partagerEnBase(sql, projet, lecteur.id, "lecteur", "Propriétaire");
ok(await p("PATCH", `/members/${avecExport.id}`, { canExport: true }), "droit d'export");
await sql.query("UPDATE users SET platform_role = 'admin', totp_enabled_at = now() WHERE id = $1", [support.id]);
await sql.query("UPDATE sessions SET mfa_verified_at = now() WHERE user_id = $1", [support.id]);
await sql.query("INSERT INTO project_support_grants (id, project_id, admin_id, granted_by, purpose, granted_at, expires_at) VALUES ($1, $2, $3, $4, 'Recette', now(), now() + interval '1 hour')", [`sg_${T}`, projet, support.id, proprio.id]);

const niveauId = Object.keys(ok(await p("GET", "/atelier/model"), "modèle").modele.niveaux)[0];
const participationId = (await sql.query("SELECT pp.id FROM project_participations pp JOIN people pe ON pe.id = pp.person_id WHERE pp.project_id = $1 AND pe.user_id = $2", [projet, lecteur.id])).rows[0].id;
const VALEURS = {
  projectId: projet, parcelId: "fictive", fileId: fichier, studyId, variantId, revisionId, versionId: idDe(version, "id", "version.id"),
  varianteId: idDe(variante, "projectId", "id", "variante.projectId", "variante.id"), publicationId: idDe(publication, "id", "publication.id"), niveauId, participationId, levelId: niveauId, objetId: "aucun",
};
const VARIANTE = `/projects/:projectId/studio/studies/:studyId/variants/:variantId`;
const REQUETES = {
  "/projects/:projectId/atelier/comparer": `?de=v:${VALEURS.versionId}&a=courante`, "/projects/:projectId/temps-reel/annotations": `?variantId=${variantId}`,
  "/projects/:projectId/com/plan": `?studyId=${studyId}&variantId=${variantId}`, [`${VARIANTE}/export`]: "?format=svg", [`${VARIANTE}/export/rapport`]: "?format=svg",
  "/projects/:projectId/studio/studies/:studyId/compare": `?from=${variantId}&to=${variantId}`, "/projects/:projectId/participants/:participationId/impact": "?change=suspendre",
  "/projects/:projectId/contenus/candidats": "?genre=planche",
  "/studio/api/planches/mises-a-jour": `?projectId=${projet}&studyId=${studyId}&variantId=${variantId}`,
};
/**
 * Lectures que ce projet synthétique n'atteint pas (réponse 4xx au propriétaire même). Le serveur leur applique la même
 * règle qu'aux autres ; elles ne sont pas mesurées ici. Une lecture qui manque et n'est pas nommée fait échouer la recette.
 */
const NON_ATTEINTES = [
  [/\/(portfolio\/versions|planning\/baselines|collaboration\/demandes|com\/(conversations|messages|pieces)|reviews)\//, "aucun élément de ce genre dans le projet synthétique"],
  [/\/studio\/(jobs|preferences)\//, "aucune tâche ni préférence Studio enregistrée"],
  [/\/studio\/studies\/:studyId\/(publications|exigences|dossiers|section-views|migrations|compare)/, "étude Studio vide ; une étude ne porte aucun système de coordonnées"],
  [/\/studio\/studies\/:studyId\/variants\/:variantId\/export/, "étude Studio vide ; une étude ne porte aucun système de coordonnées"],
  [/\/sandbox\/chiffrage\/(bordereaux|estimatifs)\//, "aucun bordereau ; fichiers de prix, sans position"],
  [/\/(temps-reel|sessions-dessin)(\/|$)/, "module inactif sans réglage ; le canal ne porte que des identifiants et des vues locales"],
  [/\/atelier\/(planches|solides-exacts|publications|references-externes|scripts)\//, "aucun élément de ce genre dans le projet synthétique"],
  [/\/documents\/(plan|surfaces|programme|fiches|dossier-exemple|atelier|dessins)/, "document sans contenu dans ce projet ; tous demandent le droit d'export"],
  [/\/contenus\/:id\//, "mesuré par la recette projet-contenus.mjs"],
  [/^\/(sandbox|studio05|studio06)\//, "réservé à un module inactif ou à l'administrateur ; les noms de projet y sont contrôlés, essai position-lectures"],
];
const chemins = lecturesProjet().flatMap((modele) => {
  const etapes = modele.includes(":stepNumber") ? (/site-projet/.test(modele) ? [1] : /files/.test(modele) ? [11] : [1, 10, 21]) : [0];
  return etapes.map((n) => ({ modele, manque: [...modele.matchAll(/:(\w+)/g)].map((m) => m[1]).filter((x) => x !== "stepNumber" && VALEURS[x] === undefined), chemin: modele.replace(/:(\w+)/g, (_, x) => (x === "stepNumber" ? String(n) : encodeURIComponent(VALEURS[x] ?? "x"))) + (REQUETES[modele] ?? "") }));
});

const horsProjet = lecturesHorsProjet().filter((c) => c !== "/sandbox/projections/systemes") /* liste publique des systèmes */.map((modele) => ({ modele, manque: [], chemin: modele + (REQUETES[modele] ?? "") }));
chemins.push(...horsProjet);

// --- Marqueurs : la position saisie, et celle que le serveur en déduit ------------------------------------------------
const deduite = ok(await p("GET", "/steps/1"), "étape 01").site.geo;
const lonlat = JSON.stringify(deduite).match(/-?\d+\.\d{4,}/g) ?? [];
check("témoin : le serveur déduit une position géographique de la parcelle", lonlat.length > 0, deduite);
const tronque = (x) => String(x).slice(0, String(x).indexOf(".") + 4).replace(".", "\\.");
const MARQUES = [/\b1111\d\d(?:\.\d+)?\b/, /\b2222\d\d(?:\.\d+)?\b/, ...[LON, LAT, ...lonlat].map((x) => new RegExp(tronque(x))), /FICTIF-9041/, /Commune-Fictive/, /Lieu-Fictif-Secret/, /EPSG:26191/, /Chemin-Fictif/, /\b99887\b/, /CH999988887777/, /Fictiville/, /Pres-du-Fictif/];
/** Les secondes d'une heure (« 32.526Z ») ne sont pas une coordonnée. */
const portees = (texte) => {
  const sansHeures = texte.replace(/\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|\+00:00)/g, "");
  return MARQUES.map((m) => m.exec(sansHeures)?.[0]).filter((x) => x !== undefined);
};

for (const c of [proprio, editeur, avecExport, lecteur, support]) await c.appel("PUT", `/preferences/notifications/projets/${projet}`, { muet: true });
const lues = {};
for (const [nom, c] of Object.entries({ proprietaire: proprio, editeur, avecExport, lecteur, support })) {
  lues[nom] = [];
  for (const x of chemins) { const r = await c.appel("GET", x.chemin); lues[nom].push({ ...x, status: r.status, marques: portees(r.texte), texte: r.texte }); }
}
const table = chemins.map((x, i) => [x.chemin.replace(projet, ":p"), ...Object.values(lues).map((l) => `${l[i].status}${l[i].marques.length ? "!" : ""}`)]).filter((l) => l.slice(1).some((v) => v.endsWith("!")) || process.env.TOUT);
console.log(["lecture", ...Object.keys(lues)].join(" | "));
for (const l of table) console.log(l.join(" | "));
if (process.env.EXTRAITS) for (const x of lues.lecteur.filter((y) => y.marques.length)) console.log("EXTRAIT", x.modele, [...x.texte.matchAll(new RegExp(MARQUES.map((m) => m.source).join("|"), "g"))].map((m) => x.texte.slice(Math.max(0, m.index - 60), m.index + 40)).filter((v, i, t) => i < 14).join("\n   "));
if (process.env.TOUT) for (const x of lues.proprietaire.filter((y) => y.status >= 400)) console.log("non atteinte", x.status, x.chemin.replace(projet, ":p"), x.texte.slice(0, 120));
const muettes = lues.proprietaire.filter((x) => x.status >= 400 && !NON_ATTEINTES.some(([motif]) => motif.test(x.modele)));
check("toute lecture du serveur est mesurée, ou nommée avec sa raison", muettes.length === 0, muettes.map((x) => `${x.status} ${x.modele} ${x.texte.slice(0, 120)}`));
for (const nom of ["lecteur", "support"]) {
  const f = lues[nom].filter((x) => x.marques.length);
  check(`${nom} : aucune position dans ${lues[nom].length} lectures`, f.length === 0, f.map((x) => `${x.modele} ${[...new Set(x.marques)].join(",")}`));
}
check("lecteur : le nom du projet mis en sourdine est contrôlé, celui du propriétaire reste",
  lues.lecteur.some((x) => x.modele === "/preferences/notifications" && x.texte.includes(projet)) && portees(lues.proprietaire.find((x) => x.modele === "/preferences/notifications")?.texte ?? "").length > 0);

{
  const proprietes = async (c) => ok(await c.appel("GET", `${P}/atelier/model`), "modèle").modele.objets["zone-1"].proprietes;
  const a = await proprietes(proprio);
  check("propriétaire : ses propriétés libres restent entières", Object.entries({ ...LIBRES, ...CONNUES }).every(([k, v]) => a[k].valeur === v), a);
  for (const [nom, c] of [["lecteur", lecteur], ["support", support]]) {
    const l = await proprietes(c);
    check(`${nom} : une propriété libre est masquée avec son motif, une propriété connue reste`, Object.keys(LIBRES).every((k) => l[k].valeur === "masqué : droit d’export requis") && Object.entries(CONNUES).every(([k, v]) => l[k].valeur === v), l);
  }
}

// --- Un projet lu depuis un autre : reprise, version nommée, variante. La copie serait au compte, hors de toute garde -------
for (const [nom, c, attendu] of [["lecteur", lecteur, 403], ["support", support, 403], ["avecExport", avecExport, 200]]) {
  const cible = idDe((await c.appel("POST", "/projects", { code: `CIB-${nom.slice(0, 3)}-${T}`, name: `Cible ${nom}` })).body, "id"), R = `/projects/${cible}/atelier/reprise`;
  const options = { familles: ["architecture"], site: true, sources: true, hypotheses: true };
  for (const [quoi, source] of [["modèle courant", { projectId: projet }], ["version nommée", { projectId: projet, versionId: VALEURS.versionId }]]) {
    const vue = await c.appel("POST", `${R}/apercu`, { source, options });
    check(`${nom} : aperçu d'une reprise (${quoi}), réponse ${attendu}`, vue.status === attendu && (attendu === 200 || portees(vue.texte).length === 0), [vue.status, vue.texte.slice(0, 200)]);
    const rev = (await c.appel("GET", `/projects/${cible}/atelier/model`)).body?.revision ?? 0;
    const prise = await c.appel("POST", R, { source, options, requestId: crypto.randomUUID(), baseRevision: rev, empreinteSource: vue.body?.rapport?.source?.empreinte ?? "aucune" });
    if (attendu === 403) check(`${nom} : reprise refusée (${quoi})`, prise.status === 403, [prise.status, prise.texte.slice(0, 200)]);
  }
  const site = portees((await c.appel("GET", `/projects/${cible}/atelier/model`)).texte);
  check(`${nom} : le projet cible ${attendu === 200 ? "reçoit le site (témoin)" : "ne reçoit aucune position"}`, attendu === 200 ? site.length > 0 : site.length === 0, site);
}
await partagerEnBase(sql, VALEURS.varianteId, lecteur.id, "editeur", "Propriétaire");
for (const quoi of ["fusion", "mise-a-jour"]) {
  const U = `${P}/atelier/variantes/${VALEURS.varianteId}/${quoi}`, vue = await lecteur.appel("GET", U), fait = await lecteur.appel("POST", U, { baseRevision: 0 });
  check(`lecteur, éditeur d'une variante : ${quoi} avec le tronc refusée sans export du tronc`, vue.status === 403 && fait.status === 403, [vue.status, fait.status]);
  check(`propriétaire : ${quoi} reste ouverte`, (await proprio.appel("GET", U)).status === 200);
}
await sql.query("UPDATE project_participations SET status = 'terminee', ends_on = current_date WHERE project_id = $1 AND person_id = (SELECT id FROM people WHERE user_id = $2)", [VALEURS.varianteId, lecteur.id]);
/**
 * Champs que le propriétaire reçoit et que le lecteur ne reçoit pas du tout : un champ oublié viderait un écran. Un champ
 * retiré à dessein reste présent, vide ou nul, et l'écran le dit.
 */
const PROPRES_AU_PROPRIETAIRE = [
  /\.parcelTransmission\.signature$/, // empreinte de la parcelle : elle permettrait d'en vérifier une devinée
  /\.(proprietes\.(Easting|Northing)|commands\[\]\.params)\.unite$/, // l'unité part avec la valeur refusée d'une propriété libre
  /^\/auth\/me\//, // chacun y lit ses propres gestes : rien à comparer
  /\/members \.(voientPosition|invitations|aReattribuer)$/, /\/participants \.invitations$/, // réservés au propriétaire
];
const lireJson = (t) => { try { return JSON.parse(t); } catch { return null; } };
function manquants(x, l, ou = "", r = new Set()) {
  if (l === null || l === "" || typeof x !== "object" || x === null) return r;
  if (Array.isArray(x)) x.forEach((v, k) => { if (Array.isArray(l) && k < l.length) manquants(v, l[k], `${ou}[]`, r); });
  else for (const [k, v] of Object.entries(x)) if (Object.hasOwn(l, k)) manquants(v, l[k], `${ou}.${k}`, r); else r.add(`${ou}.${k}`);
  return r;
}
const perdus = lues.proprietaire.flatMap((x, i) => {
  const l = lues.lecteur[i];
  if (x.status >= 400 || l.status >= 400) return [];
  const manque = [...manquants(lireJson(x.texte), lireJson(l.texte))].filter((k) => !PROPRES_AU_PROPRIETAIRE.some((m) => m.test(`${x.modele} ${k}`)));
  return manque.length ? [`${x.modele} : ${manque.join(" ")}`] : [];
});
check("lecteur : mêmes champs que le propriétaire", perdus.length === 0, perdus);
if (process.env.PERDUS) console.log(perdus.join("\n"));
for (const nom of ["proprietaire", "editeur", "avecExport"]) {
  const vues = lues[nom].filter((x) => x.marques.length).map((x) => x.modele);
  check(`${nom} : la position reste lisible (étape 01, parcelle, modèle, export IFC)`, ["/projects/:projectId/steps/:stepNumber", "/projects/:projectId/parcels/:parcelId", "/projects/:projectId/atelier/model", "/projects/:projectId/documents/atelier/modele.ifc"].every((m) => vues.includes(m)), vues);
}

// --- Écrans -----------------------------------------------------------------------------------------------------------
const MENTION = "Position non montrée par le propriétaire.";
async function ecran(c, chemin, largeur, action) {
  const ctx = await navigateur.newContext({ storageState: c.etat, viewport: { width: largeur, height: largeur < 500 ? 844 : 900 }, deviceScaleFactor: 2, locale: "fr-CH", timezoneId: "Europe/Zurich" });
  const page = await ctx.newPage(), erreurs = [];
  page.on("pageerror", (e) => erreurs.push(e.message));
  await page.goto(`${BASE}/projets/${projet}${chemin}`);
  try { await action(page); } catch (e) { check(`écran ${chemin} ${largeur}`, false, e.message); await page.screenshot({ path: `${OUT}/echec-${largeur}.png` }); }
  check(`écran ${chemin} à ${largeur} : aucune erreur, aucun débordement`, erreurs.length === 0 && (await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)), erreurs);
  await ctx.close();
}
const photo = async (page, cible, nom) => { await cible.scrollIntoViewIfNeeded(); await cible.screenshot({ path: `${OUT}/${nom}.png` }); };
for (const l of [390, 1280]) {
  await ecran(proprio, "?module=collaboration", l, async (page) => {
    const bloc = page.locator("[data-position-visible]");
    await bloc.waitFor();
    check(`propriétaire, ${l} : section pliée, « 3 comptes, dont vous »`, (await bloc.getAttribute("open")) === null && /3 comptes, dont vous/.test(await bloc.innerText()), await bloc.innerText());
    await bloc.locator("summary").click();
    const t = await bloc.innerText();
    check(`propriétaire, ${l} : le bloc nomme l'éditeur et le lecteur avec export, pas l'autre lecteur`, t.includes(editeur.email) && t.includes(avecExport.email) && !t.includes(lecteur.email), t);
    await page.locator(".members-panel input[type=email]").fill(`invite-${T}@example.test`);
    await page.getByRole("button", { name: /Aperçu de l’accès/ }).click();
    const apercu = page.locator("[data-apercu-acces]");
    await apercu.waitFor();
    check(`propriétaire, ${l} : l'aperçu d'une invitation dit si la position sera vue`, /export et position du terrain non/.test(await apercu.innerText()), await apercu.innerText());
    await photo(page, page.locator("[data-invitation-apercu]"), `pm2-proprietaire-invitation-${l}`);
    await photo(page, bloc, `pm2-proprietaire-bloc-${l}`);
    await photo(page, page.locator(".members-table"), `pm2-proprietaire-table-${l}`);
    const largeur = await page.locator(".members-table").evaluate((t) => Math.max(...[...t.querySelectorAll("td, button, select, label")].map((e) => e.getBoundingClientRect().right)));
    check(`propriétaire, ${l} : la table des membres tient dans l'écran`, largeur <= l, largeur);
  });
  await ecran(lecteur, "?etape=1", l, async (page) => {
    await page.locator("[data-position-masquee]").first().waitFor();
    check(`lecteur, ${l} : l'outil Parcelle ne s'ouvre pas`, (await page.locator(".parcelle-tool iframe").count()) === 0);
    await page.locator("summary", { hasText: "Données du site" }).click();
    const t = await page.locator("body").innerText();
    check(`lecteur, ${l} : la mention est écrite, aucune position à l'écran`, t.includes(MENTION) && portees(t).length === 0, portees(t));
    await page.screenshot({ path: `${OUT}/pm2-lecteur-etape01-${l}.png` });
    await photo(page, page.locator("details[open]", { hasText: "Données du site" }).first(), `pm2-lecteur-donnees-site-${l}`);
  });
  await ecran(lecteur, "?etape=10", l, async (page) => {
    const info = page.locator("#atelier-site-info");
    await info.waitFor({ state: "attached", timeout: 60_000 });
    await page.waitForFunction((m) => document.querySelector("#atelier-site-info")?.textContent.includes(m), MENTION);
    if (await info.isVisible()) await photo(page, info, `pm2-lecteur-atelier-site-${l}`);
    await page.screenshot({ path: `${OUT}/pm2-lecteur-atelier-${l}.png` });
  });
}
// Chaque module du projet s'ouvre chez le lecteur comme chez le propriétaire : ni page vide, ni erreur, ni position.
const MODULES = ["parcours", "projets-sources", "programmation", "atelier", "analyses", "documents", "collaboration", "pilotage"];
const ETAPES = [2, 3, 6, 11, 14, 21];
const ouvrir = async (c, chemin, nom) => {
  const ctx = await navigateur.newContext({ storageState: c.etat, viewport: { width: 1280, height: 900 }, locale: "fr-CH", timezoneId: "Europe/Zurich" });
  const page = await ctx.newPage(), erreurs = [];
  page.on("pageerror", (e) => erreurs.push(e.message));
  page.on("response", (r) => { if (r.status() >= 500) erreurs.push(`${r.status()} ${r.url()}`); });
  await page.goto(`${BASE}/projets/${projet}${chemin}`);
  await page.waitForLoadState("networkidle").catch(() => undefined);
  const texte = await page.locator("main").first().innerText();
  if (nom) await page.screenshot({ path: `${OUT}/${nom}.png`, fullPage: true });
  await ctx.close();
  return { texte, erreurs };
};
for (const [chemin, nom] of [...MODULES.map((m) => [`?module=${m}`, m]), ...ETAPES.map((n) => [`?etape=${n}`, `etape-${n}`])]) {
  const a = await ouvrir(proprio, chemin), b = await ouvrir(lecteur, chemin, `lecteur-${nom}`);
  check(`lecteur, écran ${nom} : aucune erreur`, b.erreurs.length === 0 && !/Une erreur est survenue|Rechargez la page|\b(undefined|NaN|\[object Object\])\b/.test(b.texte), [b.erreurs, b.texte.slice(0, 300)]);
  check(`lecteur, écran ${nom} : rempli comme chez le propriétaire, sans position`, b.texte.length > a.texte.length * (nom === "collaboration" ? 0.3 : 0.6) /* la gestion des membres est au propriétaire */ && portees(b.texte).length === 0, [a.texte.length, b.texte.length, portees(b.texte)]);
}
// --- Écrire sans lire la position : le Concepteur d'une seule étude garde ce qui lui est masqué ----------------------------
{
  const VARIANTE_STUDIO = `/studio/studies/${studyId}/variants/${variantId}`, NOM_CALQUE = `Calque ${LAT}, ${LON}`;
  await sql.query("INSERT INTO project_role_assignments (id, participation_id, role, scope_type, scope_id, origin) VALUES ('pra_' || gen_random_uuid(), $1, 'concepteur', 'etude', $2, 'attribution')", [participationId, studyId]);
  const lu = async (qui) => ok(await qui.appel("GET", P + VARIANTE_STUDIO), "variante Studio");
  const envoyer = async (qui, toolId, params) => qui.appel("POST", `${P}${VARIANTE_STUDIO}/commands`, { contractVersion: "studio-commands/1", requestId: crypto.randomUUID(), baseRevisionId: (await lu(qui)).variant.headRevisionId, commands: [{ toolId, params }] });
  const calque = async (qui) => (await lu(qui)).revision.document.layers.find((c) => c.id === "temoin");
  ok(await envoyer(proprio, "studio.calque.creer", { id: "temoin", name: NOM_CALQUE, visible: true, locked: false }), "calque");
  const recu = await calque(lecteur);
  check("Concepteur de l'étude sans export : le nom situé d'un calque lui est masqué", recu.name === "Nom non montré", recu);
  const r = await envoyer(lecteur, "studio.calque.modifier", { ...recu, visible: false });
  check("il masque le calque, renvoyé entier : la commande passe, la réponse reste sans position", r.status < 300 && portees(r.texte).length === 0, r.texte.slice(0, 400));
  const garde = await calque(proprio);
  check("le nom de l'auteur est resté, le changement est pris", garde.name === NOM_CALQUE && garde.visible === false, garde);
  // Son écran reste ouvert, le propriétaire lui rend l'export : ce qu'il renvoie est encore masqué.
  ok(await p("PATCH", `/members/${lecteur.id}`, { canExport: true }), "export rendu");
  const tard = await envoyer(lecteur, "studio.calque.modifier", { ...recu, locked: true });
  const apresRendu = await calque(proprio);
  check("droit rendu, écran resté ouvert : le nom masqué ne remplace pas celui de l'auteur", tard.status < 300 && apresRendu.name === NOM_CALQUE && apresRendu.locked === true, [tard.status, apresRendu]);
  ok(await envoyer(proprio, "studio.calque.modifier", { ...apresRendu, locked: false }), "calque déverrouillé");
  ok(await p("PATCH", `/members/${lecteur.id}`, { canExport: false }), "export retiré");
  // Mise à jour depuis sa propre Planche : l'aperçu et l'application demandent le même droit, l'écriture seule ne suffit pas.
  ok(await envoyer(proprio, "studio.calque.creer", { id: "temoin-degres", name: String(LAT), visible: true, locked: false }), "calque en degrés");
  const PLANCHE = `maj-${T}`, modele = JSON.parse(readFileSync(new URL("./fixtures/planche-maison-studio.json", import.meta.url), "utf8"));
  ok(await lecteur.appel("PUT", `/sandbox/planches/${PLANCHE}`, { nom: "Planche du lecteur", modele, versionBase: 0, operations: [] }), "Planche du lecteur");
  const portee = { projectId: projet, studyId, variantId }, tete = (await lu(lecteur)).variant.headRevisionId;
  const essais = [["aperçu", "/mise-a-jour/apercu", { prendre: [] }], ["application", "/mise-a-jour", { prendre: [], requestId: crypto.randomUUID(), baseRevisionId: tete, empreinte: "0".repeat(64) }]];
  for (const [quoi, suite, corps] of essais) {
    const x = await lecteur.appel("POST", `/studio/api/planches/${PLANCHE}${suite}`, { ...portee, ...corps });
    check(`mise à jour depuis sa Planche, ${quoi} : refusée sans droit d'export`, x.status === 403 && x.body?.error === "export-requis" && portees(x.texte).length === 0, [x.status, x.texte.slice(0, 300)]);
  }
  const derivee = ok(await proprio.appel("POST", `${P}/studio/studies/${studyId}/variants`, { name: "Dérivée", fromVariantId: variantId, fromRevisionId: tete }), "variante dérivée").variant.id;
  const dansDerivee = { contractVersion: "studio-commands/1", requestId: crypto.randomUUID(), baseRevisionId: ok(await p("GET", `/studio/studies/${studyId}/variants/${derivee}`), "dérivée").variant.headRevisionId, commands: [{ toolId: "studio.calque.creer", params: { id: "de-la-derivee", name: "Ajouté", visible: true, locked: false } }] };
  ok(await p("POST", `/studio/studies/${studyId}/variants/${derivee}/commands`, dansDerivee), "calque de la dérivée");
  const fusion = async (qui) => qui.appel("POST", `${P}${VARIANTE_STUDIO}/fusion/apercu`, { sourceVariantId: derivee });
  const [chezLui, chezProprio] = [await fusion(lecteur), await fusion(proprio)];
  check("aperçu d'une fusion : rien de situé, et une empreinte qui ne sert qu'à cet aperçu", chezLui.status === 200 && portees(chezLui.texte).length === 0 && chezLui.body.apercu.empreinte !== chezProprio.body.apercu.empreinte, [chezLui.status, chezLui.texte.slice(0, 300)]);
  const corpsFusion = (a) => ({ requestId: crypto.randomUUID(), sourceVariantId: derivee, sourceRevisionId: a.source.revisionId, baseRevisionId: a.cible.revisionId, empreinte: chezLui.body.apercu.empreinte });
  const autre = await lecteur.appel("POST", `${P}${VARIANTE_STUDIO}/fusion`, { ...corpsFusion(chezLui.body), empreinte: chezProprio.body.apercu.empreinte });
  check("sans l'export, seul son propre aperçu vaut accord", autre.status === 409 && autre.body?.error === "apercu_perime", [autre.status, autre.texte.slice(0, 300)]);
  const emprunte = await proprio.appel("POST", `${P}${VARIANTE_STUDIO}/fusion`, corpsFusion(chezLui.body)), sienne = await lecteur.appel("POST", `${P}${VARIANTE_STUDIO}/fusion`, corpsFusion(chezLui.body));
  check("son aperçu ne vaut que pour lui : il fusionne, sans rien lire de situé", emprunte.status === 409 && sienne.status === 200 && portees(sienne.texte).length === 0, [emprunte.status, sienne.status, sienne.texte.slice(0, 300)]);
  check("la fusion garde les noms de l'auteur", (await lu(proprio)).revision.document.layers.some((c) => c.name === String(LAT)));
  check("ses lectures de la variante ne portent aucun degré écrit seul", portees(JSON.stringify(await lu(lecteur))).length === 0 && portees(JSON.stringify(await lu(proprio))).length > 0);
  check("un nom qu'il écrit lui-même passe", (await envoyer(lecteur, "studio.calque.modifier", { ...recu, name: "Notes" })).status < 300 && (await calque(proprio)).name === "Notes", await calque(proprio));
}
// --- Identité d'un projet hors de ses routes : le code et le nom, champ par champ --------------------------------------------
{
  const CODE = `E${E}`, NOM = `Projet ${E}, ${N}`, auteur = await compte("auteur-etudes");
  const nomme = idDe((await proprio.appel("POST", "/projects", { code: CODE, name: NOM })).body, "id");
  await partagerEnBase(sql, nomme, auteur.id, "editeur", "Propriétaire");
  const etude06 = (texte) => ({
    format: "studio06.etude-economique/1", question: texte, responsable: "valeur-recue", perimetre: texte, usage: null, rattachement: { type: "projet", projectId: nomme },
    conventions: { devise: "XTS", dateReference: "2026-12-21", taxes: "hors-taxes", montants: "courants", definitionSurface: null, pas: null, horizon: null }, sources: [],
    scenarios: [{ id: "A", nom: texte, revision: 1, programme: null, hypotheses: [], postes: [{ id: "p1", libelle: texte, categorie: "investissement", couverture: { relation: "autonome" },
      valorisation: { mode: "unitaire", quantite: { etat: "hypothese", valeur: 2, unite: "m2", justification: texte, auteur: "valeur-recue" }, prixUnitaire: { etat: "hypothese", valeur: 3, unite: "XTS/m2", justification: texte, auteur: "valeur-recue" } } }] }],
  });
  const etude05 = {
    schema: "studio05-brouillon/1", cadre: { nom: "Étude", territoire: "Recette", question: "Recette", scenario: "A", phase: "Opportunité" }, revision: 0, references: [], poids: [0, 0, 0, 0], contraintes: true,
    mode: "Environnemental", vue: "Perspective", couleurs: { Bâti: "#000000", Végétation: "#111111", Eau: "#222222", Voirie: "#333333" }, recit: [],
  };
  const publier = async (c, texte) => {
    const id = ok(await c.appel("POST", "/studio06/api/etudes", { creationId: crypto.randomUUID(), etude: etude06(texte) }), "étude 06").id;
    const pub = ok(await c.appel("POST", `/studio06/api/etudes/${id}/publications`, { requestId: crypto.randomUUID(), revision: 1, scenarios: ["A"], comparaison: null, conclusion: texte, limites: [] }), "publication 06").id;
    return { etude: `/studio06/api/etudes/${id}`, transmissions: `/studio06/api/etudes/${id}/publications/${pub}/transmissions` };
  };
  const [sienne, duProprietaire] = [await publier(auteur, "Recette"), await publier(proprio, NOM)];
  const decision = ok(await proprio.appel("POST", duProprietaire.transmissions, { requestId: crypto.randomUUID(), conclusion: true }), "transmission").id;
  const site = `/studio05/api/studies/${ok(await auteur.appel("POST", "/studio05/api/studies", { creationId: crypto.randomUUID(), configuration: etude05, sources: [] }), "étude 05").id}/rattachement`;
  ok(await auteur.appel("PUT", site, { projectId: nomme }), "rattachement 05");
  ok(await auteur.appel("PUT", `/preferences/notifications/projets/${nomme}`, { muet: true }), "sourdine");
  const projetDe = (b) => [b?.projet?.code, b?.projet?.nom], plats = (b) => [b?.projetCode, b?.projetNom];
  const LUES = [
    ["étude économique", auteur, sienne.etude, projetDe], ["version d'une étude économique", auteur, `${sienne.etude}/versions/1`, projetDe], ["transmissions", auteur, sienne.transmissions, projetDe],
    ["étude de site", auteur, site, plats], ["projets en sourdine", auteur, "/preferences/notifications", (b) => { const x = b?.projets?.find((y) => y.id === nomme); return [x?.code, x?.name]; }],
  ];
  for (const [quoi, c, chemin, champs] of LUES) {
    const r = await c.appel("GET", chemin), [code, nom] = champs(r.body);
    check(`${quoi} : un éditeur lit le code et le nom du projet`, r.status === 200 && code === CODE && nom === NOM, [r.status, code, nom]);
  }
  await partagerEnBase(sql, nomme, auteur.id, "lecteur", "Propriétaire");
  const DECISIONS = [["file des décisions", support, "/studio06/api/decisions", (b) => plats(b?.decisions?.find((d) => d.id === decision))], ["décision", support, `/studio06/api/decisions/${decision}`, plats]];
  for (const [quoi, c, chemin, champs] of [...LUES, ...DECISIONS]) {
    const r = await c.appel("GET", chemin), [code, nom] = champs(r.body);
    check(`${quoi} : sans l'export, le code du projet est contrôlé`, r.status === 200 && code === "Position non montrée par le propriétaire.", [r.status, code]);
    check(`${quoi} : sans l'export, le nom du projet est contrôlé`, nom === "Nom non montré" && portees(r.texte).length === 0, [nom, portees(r.texte)]);
  }
  // Décision et sa publication, champ par champ : le propriétaire publie des textes situés, l'administration les relit.
  const feuilles = (v, chemin = "") => (v && typeof v === "object" ? Object.entries(v).flatMap(([k, x]) => feuilles(x, `${chemin}.${k}`)) : [[chemin, String(v)]]);
  const detail = `/studio06/api/decisions/${decision}`, sansAcces = await support.appel("GET", detail);
  check("décision sans accès au projet : références seules", sansAcces.body?.publication === null && sansAcces.body.conclusions.length === 1 && Object.keys(sansAcces.body.conclusions[0]).sort().join() === "id,source", sansAcces.texte.slice(0, 600));
  await sql.query("INSERT INTO project_support_grants (id, project_id, admin_id, granted_by, purpose, granted_at, expires_at) VALUES ($1, $2, $3, $4, 'Recette', now(), now() + interval '1 hour')", [`sg2_${T}`, nomme, support.id, proprio.id]);
  const lue = await support.appel("GET", detail), publication = lue.body?.publication;
  check("décision avec accès : le rapport est servi", Boolean(publication?.rapport?.scenarios?.[0]?.postes ?? publication?.rapport?.scenarios?.[0]), lue.texte.slice(0, 600));
  check("décision avec accès : seules les références accompagnent le rapport", Object.keys(publication ?? {}).sort().join() === "empreinte,empreinteControlee,etude,etudeRevision,format,positionRetiree,rapport", Object.keys(publication ?? {}));
  check("décision avec accès : conclusion contrôlée, sans empreinte de texte", lue.body.conclusions.length === 1 && !("empreinte" in lue.body.conclusions[0]), lue.body.conclusions);
  const nues = feuilles(lue.body).filter(([, x]) => portees(x).length);
  check("décision avec accès : chaque champ est contrôlé", nues.length === 0, nues.slice(0, 10));
}
// --- Lien de consultation d'une Planche, ouvert sans compte : le dessin et les seules rubriques cochées --------------------
{
  const CLE = `lien-${T}`, modele = JSON.parse(readFileSync(new URL("./fixtures/planche-maison-studio.json", import.meta.url), "utf8"));
  modele.annotations.reglages = {
    accrochageLongueur: 0.01, accrochageAngle: 15, extremitesTexte: "fleche-fermee", alignerTexte: "epingle", extremitesCote: "barre", alignerCote: "centre",
    emplacement: { latitude: LAT, longitude: LON, nord: 1.5, lieu: LIEU },
    donneesExtensions: { "planche-c3-surfaces": { c: { genre: "citation", categorie: "SU", source: "Notice-Essai", document: "notice", surface: 12 } } },
  };
  const enregistrer = (qui, m) => qui.appel("PUT", `/sandbox/planches/${CLE}`, { nom: "Planche à montrer", modele: m, versionBase: 0, operations: [] });
  ok(await enregistrer(proprio, modele), "Planche à montrer");
  ok(await enregistrer(lecteur, modele), "Planche du lecteur");
  const dossier = (copie) => ({ ...modele, annotations: { ...modele.annotations, reglages: { ...modele.annotations.reglages, donneesExtensions: { ...modele.annotations.reglages.donneesExtensions, "planche-c3-dossier": { copie: { revision: "r1", ...copie } } } } } });
  const creer = (qui, m, nom = "Maison") => qui.appel("POST", "/sandbox/consultations", { nom, modele: m, mesure: true, echeance: null });
  const visiteur = await navigateur.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: "fr-CH", timezoneId: "Europe/Zurich" });
  const lire = async (jeton) => { const r = await visiteur.request.get(`${BASE}/consultation/api/${jeton}`); return { status: r.status(), texte: await r.text() }; };
  const sans = ok(await creer(proprio, dossier({ rubriques: ["capacite"] })), "lien sans position").lien.jeton;
  const lu = await lire(sans);
  check("lien, position et surfaces non cochées : ni l'une ni les autres ne sont envoyées", lu.status === 200 && portees(lu.texte).length === 0 && !lu.texte.includes("Notice-Essai") && lu.texte.includes("occurrences"), [lu.status, portees(lu.texte)]);
  await sql.query("UPDATE sandbox_consultations SET modele = $1 WHERE jeton = $2", [JSON.stringify(modele), sans]);
  const ancien = await lire(sans);
  check("lien antérieur, rangé avec tout le dessin : même règle à la lecture", ancien.status === 200 && portees(ancien.texte).length === 0 && !ancien.texte.includes("Notice-Essai"), [ancien.status, portees(ancien.texte)]);
  // Une Planche rattachée au projet d'un autre : sa position suit le droit d'export de ce projet.
  await sql.query("INSERT INTO projets_contenus (id, projet_id, auteur_id, genre, cible) VALUES ($1, $2, $3, 'planche', $4)", [`pc_${T}`, projet, lecteur.id, CLE]);
  const avecPosition = dossier({ rubriques: [], position: true, planche: CLE });
  const refus = await creer(lecteur, avecPosition);
  check("lecteur sans export : la position ne peut pas être incluse", refus.status === 403 && refus.body?.motif === "export", [refus.status, refus.texte]);
  // Le même, avec un projet à lui : le lien suit les projets relevés à sa création, où que la Planche soit rattachée ensuite.
  const retirer = (id) => sql.query("DELETE FROM projets_contenus WHERE id = $1", [id]);
  await retirer(`pc_${T}`);
  const seule = await creer(lecteur, avecPosition);
  check("Planche rattachée à aucun projet : la position ne peut pas être incluse", seule.status === 403 && seule.body?.motif === "projet", [seule.status, seule.texte]);
  const autre = await creer(lecteur, dossier({ rubriques: [], position: true, planche: `${CLE}-autre` }));
  check("dossier qui nomme une autre Planche : refusé", autre.status === 403 && autre.body?.motif === "planche", [autre.status, autre.texte]);
  const export_ = (oui) => proprio.appel("PATCH", `/projects/${projet}/members/${lecteur.id}`, { canExport: oui });
  await sql.query("INSERT INTO projets_contenus (id, projet_id, auteur_id, genre, cible) VALUES ($1, $2, $3, 'planche', $4)", [`pc2_${T}`, projet, lecteur.id, CLE]);
  ok(await export_(true), "export accordé");
  const suivi = ok(await creer(lecteur, avecPosition), "lien avec position").lien.jeton;
  const ouvert = await lire(suivi);
  ok(await export_(false), "export retiré");
  const retire = await lire(suivi);
  await retirer(`pc2_${T}`);
  const detachee = await lire(suivi);
  check("export accordé puis retiré, puis Planche détachée : la position part du lien et n'y revient pas",
    portees(ouvert.texte).length > 0 && [retire, detachee].every((x) => x.status === 200 && portees(x.texte).length === 0), [portees(ouvert.texte), portees(retire.texte), portees(detachee.texte)]);
  const sien = ok(await lecteur.appel("POST", "/projects", { code: `L.${T}`, name: "Projet du lecteur" }), "projet du lecteur").id;
  ok(await lecteur.appel("POST", `/projects/${sien}/contenus`, { genre: "planche", cible: CLE }), "Planche rattachée ailleurs");
  const ailleurs = await creer(lecteur, avecPosition);
  const copie = await lecteur.appel("PUT", `/sandbox/planches/${CLE}-loin`, { nom: "Ailleurs", modele: { ...modele, annotations: { ...modele.annotations, reglages: { ...modele.annotations.reglages, emplacement: { latitude: 10.5, longitude: 5.5, nord: 0 } } } }, versionBase: 0, operations: [] });
  ok(copie, "Planche ailleurs"); ok(await lecteur.appel("POST", `/projects/${sien}/contenus`, { genre: "planche", cible: `${CLE}-loin` }), "Planche ailleurs rattachée");
  const loin = dossier({ rubriques: [], position: true, planche: `${CLE}-loin` });
  loin.annotations.reglages.emplacement = { latitude: 10.5, longitude: 5.5, nord: 0 };
  const sansSite = await creer(lecteur, loin);
  check("projet sans site déclaré à cet endroit : la position ne peut pas être incluse", sansSite.status === 403 && sansSite.body?.motif === "site", [sansSite.status, sansSite.texte]);
  check("Planche rattachée ensuite à un autre projet : la position ne peut pas être incluse", ailleurs.status === 403 && ailleurs.body?.motif === "export" && !ailleurs.texte.includes(projet), [ailleurs.status, ailleurs.texte]);
  const court = await creer(proprio, modele, `Site ${LAT.toFixed(2)} / ${LON.toFixed(2)}`);
  check("emplacement écrit court dans le nom du lien : refusé", court.status === 422 && court.body?.motif === "texte-coordonnees", [court.status, court.texte]);
  const ecrit = await creer(proprio, modele, `Borne X ${E} Y ${N}`);
  check("coordonnées écrites : lien refusé à son auteur, sans répéter la valeur", ecrit.status === 422 && ecrit.body?.motif === "texte-coordonnees" && portees(ecrit.texte).length === 0, [ecrit.status, ecrit.texte]);

  // À l'écran : la case est décochée, et le lien ne montre la position qu'une fois cochée.
  const ctx = await navigateur.newContext({ storageState: proprio.etat, viewport: { width: 1280, height: 900 }, locale: "fr-CH", timezoneId: "Europe/Zurich" });
  const page = await ctx.newPage();
  page.setDefaultTimeout(60_000);
  await page.goto(`${BASE}/sandbox?planche=${CLE}`);
  await page.waitForFunction((lieu) => window.fadiPlanche?.modele().annotations?.reglages?.emplacement?.lieu === lieu, LIEU);
  await page.locator("[data-planche-vue]").focus();
  await page.keyboard.press("Control+Alt+7");
  const panneau = page.locator("[data-planche-consultations]"), position = panneau.locator("[data-planche-consultation-position]"), ombres = panneau.locator('[data-planche-consultation-rubrique="ombres"]');
  await panneau.locator('[data-section-pliable="consultation-dossier"] > summary').click();
  await position.waitFor();
  check("panneau : position décochée au départ, étude d'ombres liée à elle", !(await position.isChecked()) && (await ombres.isDisabled()));
  const parEcran = async () => {
    const [r] = await Promise.all([page.waitForResponse((x) => x.request().method() === "POST" && new URL(x.url()).pathname === "/sandbox/consultations"), panneau.locator('[data-planche-commande="creer-lien"]').click()]);
    return (await r.json()).lien?.jeton;
  };
  await panneau.locator('[data-planche-consultation-rubrique="surfaces"]').check();
  const j1 = await parEcran(), l1 = await lire(j1);
  check("créé à l'écran, surfaces cochées : les surfaces, sans la position", l1.status === 200 && l1.texte.includes("Notice-Essai") && portees(l1.texte).length === 0, [l1.status, portees(l1.texte)]);
  await position.check();
  await page.screenshot({ path: `${OUT}/lien-panneau.png` });
  const j2 = await parEcran(), l2 = await lire(j2);
  check("créé à l'écran, position cochée, Planche sur le site du projet : elle est servie, et sa Planche d'origine jamais", l2.status === 200 && portees(l2.texte).length > 0 && !l2.texte.includes(CLE), [l2.status, portees(l2.texte)]);
  await ctx.close();
  const telephone = await visiteur.newPage(), erreurs = [];
  telephone.on("pageerror", (x) => erreurs.push(x.message));
  for (const [jeton, incluse] of [[j1, false], [j2, true]]) {
    await telephone.goto(`${BASE}/consultation/${jeton}`);
    await telephone.locator(".c3-public summary").click();
    // Chaque rubrique du dossier est pliée au départ.
    await telephone.locator('.c3-public [data-section-pliable="rubrique-surfaces"] > summary').click();
    await telephone.locator(".c3-public article").first().waitFor();
    const texte = await telephone.locator(".c3-public").innerText();
    check(`page du lien, sans compte, position ${incluse ? "" : "non "}incluse : elle dit ce qui est envoyé`, /Surfaces et sources du métré/.test(texte) && /La position du site est incluse/.test(texte) === incluse && !/ombres/i.test(texte), texte);
    await telephone.screenshot({ path: `${OUT}/lien-telephone-${incluse ? "avec" : "sans"}.png` });
  }
  check("page du lien : aucune erreur", erreurs.length === 0, erreurs);
  await visiteur.close();
}
// --- Retrait de l'export, onglet ouvert : plus rien de la position dans la page ni dans le navigateur --------------------
{
  const ctx = await navigateur.newContext({ storageState: avecExport.etat, viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  const garde = () => page.evaluate(async () => {
    const tout = [JSON.stringify({ ...localStorage }), JSON.stringify({ ...sessionStorage })];
    for (const { name } of await indexedDB.databases()) {
      const base = await new Promise((r, x) => { const q = indexedDB.open(name); q.onsuccess = () => r(q.result); q.onerror = () => x(q.error); });
      for (const table of base.objectStoreNames) tout.push(JSON.stringify(await new Promise((r, x) => { const q = base.transaction(table).objectStore(table).getAll(); q.onsuccess = () => r(q.result); q.onerror = () => x(q.error); })));
      base.close();
    }
    for (const nom of await caches.keys()) for (const q of await (await caches.open(nom)).keys()) tout.push(q.url);
    return tout.join("\n");
  });
  await page.goto(`${BASE}/projets/${projet}?etape=1`);
  await page.locator(".parcelle-tool iframe").waitFor();
  await page.getByRole("button", { name: "Atelier architectural" }).click();
  await page.waitForFunction(() => /EPSG:26191/.test(document.querySelector("#atelier-site-info")?.textContent ?? ""), null, { timeout: 60_000 });
  // Le cache du navigateur est écrit un peu après la lecture.
  const attendre = async (condition) => { const fin = Date.now() + 15_000; let lu; do { lu = await garde(); if (condition(portees(lu).length)) break; await page.waitForFunction((t) => performance.now() > t, (await page.evaluate(() => performance.now())) + 200); } while (Date.now() < fin); return lu; };
  check("témoin : avec l'export, le navigateur garde la position pour le hors connexion", portees(await attendre((n) => n > 0)).length > 0);
  ok(await p("PATCH", `/members/${avecExport.id}`, { canExport: false }), "retrait de l'export");
  // Le projet ouvert est relu chaque minute.
  await page.waitForFunction((m) => document.querySelector("#atelier-site-info")?.textContent.includes(m), MENTION, { timeout: 90_000 });
  const reste = await attendre((n) => n === 0), vu = await page.locator("body").innerText();
  check("export retiré, onglet ouvert : aucune position à l'écran", portees(vu).length === 0, portees(vu));
  check("export retiré, onglet ouvert : aucune position gardée par le navigateur", portees(reste).length === 0, portees(reste).map((x) => reste.slice(Math.max(0, reste.indexOf(x) - 200), reste.indexOf(x) + 60)));
  await ctx.close();
}
await navigateur.close();
await sql.end();
console.log(echecs ? `${echecs} échec(s)` : "Position et membres : recette verte");
process.exit(echecs ? 1 : 0);
