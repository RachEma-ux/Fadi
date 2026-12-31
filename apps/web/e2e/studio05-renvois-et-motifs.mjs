// Studio 05, analyse des sites : territoire du globe repris dans Cadrer, renvois d'Analyser, tableau de qualification,
// publication illisible, copie à mesurer de nouveau, objets écartés, contour modifié, révision ancienne, maximum de critères et catalogue refusé. FR et EN, 1280 et 390 px.
// Services HTTP simulés, données fictives ; l'évaluation est celle du modèle du dépôt.
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { chromium } from "playwright";
const { outputFiles: [so] } = await build({ entryPoints: [fileURLToPath(new URL("../../../packages/domain-model/src/index.ts", import.meta.url))], bundle: true, format: "esm", platform: "node", target: "es2022", write: false, logLevel: "silent" });
const { choixDeVariante, evaluerComparaison } = await import("data:text/javascript;base64," + Buffer.from(so.text).toString("base64"));
const REG = ["a", "b"].map(id => ({ id, producteur: "Producteur d’exemple", jeu_ou_service: "Fiche d’exemple " + id, niveau_preuve: "D", preuve: "Documentation consultée", licence_indicative: "Licence d’exemple", acces: "Téléchargement", limites: "Agrégats seulement", droits: { consultation: "autorise" } }));
const droits = { consultation: "autorise", stockage: "autorise", calcul: "autorise", tuiles: "autorise", commercial: "inconnu", partage: "refuse", telechargement: "autorise", export: "autorise" };
const zone = (id, revision, nom) => ({ id, revision, nom, nature: "zone", etat: "active", crs: "EPSG:4326", provenance: "dessin", provenanceDetail: null, avertissement: "", aireM2: 100, geometrie: { type: "Polygon", coordinates: [[[0, 0], [1, 0], [1, 1], [0, 0]]] } });
const zones = [zone("z-etude", 2, "Zone d’exemple"), zone("z-ouest", 1, "Implantation d’exemple ouest"), zone("z-est", 3, "Implantation d’exemple est")];
const couche = { id: "couche-a", titre: "Couche d’exemple", typeGeometrie: "polygone", version: { id: "v-a", libelle: "v2, 2025", etat: "publiee", empreinte: "a".repeat(64), droits, periode: "2025", precision: null, synthetique: false, source: { titre: "Source d’exemple", producteur: "Producteur d’exemple", couverture: "Territoire d’exemple" }, licence: "Licence d’exemple", qualification: { etat: "qualifiee", motif: null, decision: null }, empriseCouverte: { base: "metadonnee_source" } } };
const ref = (id, revision = "1") => ({ id, revision });
const definition = { id: "couche-a", revision: "a".repeat(64) };
const cfg = (nom, avec) => ({ schema: avec ? "studio05-brouillon/2" : "studio05-brouillon/1", ...(avec ? { contexteSite: { format: "fadi.site-context/1", site: ref("s-recette"), perimetres: [{ role: "zone-etude", geometrie: ref("z-etude", "2"), repere: { type: "geographic", crs: "OGC:CRS84" }, surfaceDeclaree: null, surfaceMesuree: null }], transformations: [] } } : {}), cadre: { nom, territoire: "", question: "", scenario: "A", phase: "Opportunité" }, revision: 1, references: [{ id: "v-a", titre: "Source d’exemple", empreinte: "a".repeat(64) }], poids: [35, 30, 20, 15], contraintes: true, mode: "Environnemental", vue: "Perspective", recit: [], couleurs: { Bâti: "#c8c0b4", Végétation: "#a1b59a", Eau: "#b5d3d6", Voirie: "#e5e2db" } });
const intention = { format: "studio.comparison-intent/2", variantes: [zones[1], zones[2]].map(choixDeVariante), contraintes: [], criteres: [{ id: "c1", intitule: "Végétation présente", definition }], profils: [{ id: "jeu-1", poids: [{ critereId: "c1", points: 100 }] }] };
const preuves = intention.variantes.map((v, i) => ({ ...v, etat: "qualifiee", titre: zones[i + 1].nom, contraintes: [], criteres: [{ critereId: "c1", definition, etat: "non_evaluee", motif: "couverture_insuffisante" }] }));
const sceau = { format: "studio.comparison-seal/1", intention, preuves, evaluation: evaluerComparaison(intention, preuves) };
const src = [{ id: "v-a", revision: "a".repeat(64) }];
const E = { "79": { id: "79", revision: 1, sources: src, configuration: cfg("Étude des variantes", true), comparaison: sceau },
  "80": { id: "80", revision: 1, sources: src, configuration: cfg("Étude à relire"), contexteIndisponible: true, motifContexte: "zone_modifiee", comparaison: { etat: "non_evaluee", motif: "droit_indisponible" } } };
// Étude enregistrée avant le maximum, avec vingt-deux critères.
const longue = { ...intention, criteres: Array.from({ length: 22 }, (_, i) => ({ id: "c" + (i + 1), intitule: "Critère d’exemple " + (i + 1), definition })) };
const preuvesLongues = preuves.map(v => ({ ...v, criteres: longue.criteres.map(c => ({ critereId: c.id, definition, etat: "non_evaluee", motif: "couverture_insuffisante" })) }));
E["82"] = { id: "82", revision: 1, sources: src, configuration: cfg("Étude à vingt-deux critères", true), comparaison: { ...sceau, intention: longue, preuves: preuvesLongues, evaluation: evaluerComparaison(longue, preuvesLongues) } };
const criteres82 = p => p.getByTestId("studio05-criteres");
/** Révision 1 de l'étude 79 : prise quand la zone d'étude était à sa version 1. */
const ancienne = cfg("Étude des variantes", true);
ancienne.contexteSite.perimetres[0].geometrie.revision = "1";
const recu = (id, producteur, sourceNom, sourceActuelle) => ({ id, revisionEtude: 2, producteur, sourceId: "source-" + id, revisionSource: producteur === "00" ? "3" : "rev-7", objetId: "objet-" + id, sourceNom, sourceActuelle,
  auteurDisponible: true, segment: { repere: producteur === "00" ? "local-3d" : "local-2d", unite: "m", debut: { x: 0, y: 0 }, fin: { x: 4.5, y: 0 } } });
const recus = [recu("1", "00", "Planche d’exemple", true), recu("2", "00", "Planche d’exemple", false), recu("3", "01", "Dessin d’exemple", true), recu("4", "01", "Dessin d’exemple", false)];
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
const B = process.env.BASE_URL ?? "http://localhost:3001", OUT = process.env.OUT;
if (OUT) mkdirSync(OUT, { recursive: true });
let en;
const T = (fr, anglais) => en ? anglais : fr;
try { for (const l of ["fr", "en"]) for (const w of [1280, 390]) {
  en = l === "en";
  const nouveau = async (onglet, routes) => {
    const p = await browser.newPage({ serviceWorkers: "block", viewport: { width: w, height: 1500 }, deviceScaleFactor: 1.5 }); p.setDefaultTimeout(8000);
    await p.addInitScript(x => localStorage.setItem("fadi.langue", x), l);
    const j = (c, v) => p.route(u => typeof c === "string" ? u.pathname === c : c.test(u.pathname), r => r.fulfill({ json: typeof v === "function" ? v(r) : v }));
    await j(/\/auth\/me$/, { id: "u", email: "s@example.invalid", displayName: "Studio", emailVerified: true }); await j(/\/notifications$/, { seenAt: null, items: [] });
    await p.route("**/projects", r => r.request().resourceType() === "fetch" ? r.fulfill({ json: [] }) : r.continue());
    await j("/geodata/api/territoires", { pays: [{ code: "XX", nom: "Contrée d’exemple" }, { code: "YY", nom: "Autre contrée" }] });
    await j("/geodata/api/territoires/XX/unites", { unites: [{ code: "X-1", nom: "Province d’exemple", rang: 1, emprise: [-60, 17, -50, 27] }] });
    await j(/unites\/X-1$/, { attribution: "Contour d’exemple", contour: { type: "Polygon", coordinates: [[[-60, 17], [-50, 17], [-50, 27], [-60, 17]]] } });
    await j("/geodata/api/registre-sources", { registre: { sources: REG } }); await j("/geodata/api/catalogue", { couches: [couche], suivant: null });
    await j("/studio05/api/catalogues/actif", { catalogue: null }); await j("/sites/api/sites", { sites: [] }); await j("/geodata/api/zones", { zones }); await j("/geodata/api/contexte/jeux", { jeux: [] });
    await j("/studio05/api/methodes-comparaison", { methodes: ["emprise-couche-sur-variante/1"] }); await j("/geodata/api/colorgram/palettes", { palettes: [], limite: 200 });
    await j("/geodata/api/diagrammes/publies", { publies: [], suite: false, indisponibles: { nombre: 1, motif: "preuve_alteree" } });
    await j("/studio05/api/scenarios/sources/00", { sources: [{ id: "p1", nom: "Planche d’exemple", revision: "3" }] }); await j("/studio05/api/scenarios/sources/01", { sources: [{ id: "vide", nom: "Dessin d’exemple", revision: "1" }, { id: "nommee", nom: "Dessin nommé", revision: "1" }] });
    await j("/studio05/api/scenarios/sources/00/p1", { revision: "3", incarnation: "7c0f3a52-6a55-4d0a-9d0c-6f1d6a1b2c3d", segments: [{ id: "e1", repere: "local-3d", unite: "m" }], lisible: true, ecarts: [{ motif: "longueur_nulle", nombre: 1, exemples: [] }, { motif: "sommet_absent", nombre: 7, exemples: [] }] });
    await j("/studio05/api/scenarios/sources/01/nommee", { revision: "1", incarnation: null, segments: [], lisible: true, ecarts: [{ motif: "type_non_pris_en_charge", nombre: 7, exemples: ["Façade", "Auvent", "Mur nord", "Mur sud", "Perron"] }] });
    await j("/studio05/api/scenarios/sources/01/vide", { revision: "1", incarnation: null, segments: [], lisible: true, ecarts: [] });
    let copie = null;
    await p.route(u => /^\/studio05\/api\/studies(\/|$)/.test(u.pathname), r => {
      const q = r.request(), [id, , rev, act] = new URL(q.url()).pathname.split("/").slice(4);
      if (!id && q.method() === "POST") { copie = { ...E["79"], id: "81" }; return r.fulfill({ status: 201, json: { id: "81", revision: 1 } }); }
      if (!id) return r.fulfill({ json: { studies: [...Object.values(E), ...(copie ? [copie] : [])].map(e => ({ id: e.id, revision: e.id === "79" ? 2 : 1, nom: e.configuration.cadre.nom })) } });
      if (q.url().endsWith("/scenarios")) return r.fulfill({ json: { scenarios: id === "79" ? recus : [] } });
      if (act === "apercu-variantes") return r.fulfill({ json: { etat: "indisponible" } });
      return r.fulfill({ json: { ...(id === "81" ? copie : E[id]), revision: id === "79" && rev !== "1" ? 2 : 1, ...(id === "79" && rev === "1" ? { configuration: ancienne } : {}) } });
    });
    await routes?.(p);
    await p.goto(B + "/studio/analyse-sites?onglet=" + onglet); await p.locator(".analyse-sites").waitFor(); return p;
  };
  const cap = async (p, loc, nom) => { 
    const [largeur, page] = await p.evaluate(() => { document.activeElement?.blur(); return [document.documentElement.scrollWidth, innerWidth]; });
    assert.ok(largeur <= page, `${nom} : débordement ${largeur} > ${page}`);
    if (OUT) await p.addStyleTag({ content: ".fadi-skip{display:none}" });
    if (OUT) await loc.screenshot({ path: `${OUT}/${nom}-${l}-${w}.png` });
  };
  const voir = (loc, texte) => loc.getByText(texte, { exact: true }).waitFor();
  const aller = (p, o) => p.locator(`.analyse-sites nav a[href$="onglet=${o}"]`).click();
  const etudes = p => p.locator("[data-etudes-section]");
  const ouvrir = async (p, id, ancienne) => {
    const s = etudes(p);
    await s.locator(":scope > summary").click();
    await s.locator("select").first().selectOption(id);
    if (ancienne) {
      await s.locator("input[type=number]").fill("1");
      await s.locator("fieldset fieldset button").first().click();
      await s.getByRole("button", { name: T("Dupliquer", "Duplicate"), exact: true }).waitFor();
      return;
    }
    await s.locator(":scope > fieldset > button").first().click();
    await p.locator(`form input[value="${E[id].configuration.cadre.nom}"]`).waitFor();
  };

  let p = await nouveau("globe-map");
  await p.getByText("Contrée d’exemple").click();
  await p.getByText("Province d’exemple").click();
  await voir(p.locator("[data-globe-choix]"), "Province d’exemple");
  await cap(p, p.locator(".analyse-sites aside").first(), "1a-globe");
  await p.locator("[data-globe-choix]").getByRole("button", { name: T("Reprendre dans Cadrer", "Use in Frame") }).click();
  await p.locator(".as-territoire-repris").waitFor();
  assert.equal(await p.locator("form input[value='Province d’exemple']").count(), 1);
  await cap(p, p.locator("form:has(.as-territoire-repris)"), "1b-cadrer");
  await p.close();

  p = await nouveau("analyser");
  for (const [n, nom, liens] of [[13, "2a-implantation", 1], [14, "2b-comparaison", 1], [15, "2c-synthese", 2]]) {
    const d = p.locator("[data-analyser-section=familles]");
    if (!await d.evaluate(e => e.open)) await d.locator("summary").click();
    await d.locator("button").nth(n).click();
    const renvoi = p.locator("[data-analyser-renvoi]");
    await renvoi.waitFor();
    assert.equal(await renvoi.getByRole("link").count(), liens);
    await cap(p, renvoi.locator("xpath=.."), nom);
  }
  await p.close();

  p = await nouveau("cadrer");
  await ouvrir(p, "79");
  await aller(p, "donnees");
  await p.locator(".as-page select").first().selectOption("couche-a");
  const version = p.locator("[data-qualification=version]"), reference = p.locator("[data-qualification=reference]").first();
  const fiche = p.locator("[data-qualification=fiche]").first();
  await voir(version, T("6 opérations autorisées sur 8", "6 operations authorised out of 8"));
  for (const tableau of [version, reference, fiche]) {
    await tableau.locator("summary").click();
    await tableau.locator("dl").waitFor();
    assert.equal(await tableau.locator("dt").count(), 4);
    assert.equal(await tableau.locator("li[data-droit]").count(), 8);
  }
  assert.equal(await version.locator("li[data-droit=refuse]").count(), 1);
  assert.equal(await version.locator("li[data-droit=inconnu]").count(), 1);
  await voir(version, T("Non renseigné", "Not provided"));
  // Une fiche documentaire n'a reçu aucune version ; un droit qu'elle ne dit pas n'est pas autorisé.
  assert.equal(await fiche.locator("li[data-droit=inconnu]").count(), 7);
  await p.setViewportSize({ width: w, height: 3600 });
  await cap(p, p.locator(".as-page"), "3-donnees");
  await p.close();

  p = await nouveau("cadrer");
  await ouvrir(p, "79");
  await aller(p, "presenter");
  const vues = /^(Vues|Views)$/;
  await p.getByRole("button", { name: vues }).or(p.getByRole("tab", { name: vues })).or(p.getByRole("link", { name: vues })).first().click();
  const representation = p.locator("section[data-presenter-diagramme]");
  await representation.getByRole("alert").filter({ hasText: T("Un diagramme publié pour cette zone ne peut plus être lu.", "One diagram published for this area can no longer be read.") }).waitFor();
  await voir(representation, T("Publication illisible", "Unreadable publication"));
  assert.equal(await representation.getByText("Aucun diagramme publié").count(), 0);
  await cap(p, representation, "4-presenter");
  await p.close();

  p = await nouveau("cadrer");
  await ouvrir(p, "79", true);
  await etudes(p).getByRole("button", { name: T("Dupliquer", "Duplicate"), exact: true }).click();
  const suite = T("Étude dupliquée avec ses critères. Ses mesures sont à refaire dans Comparer.", "Study duplicated with its criteria. Its measurements must be redone in Compare.");
  await etudes(p).getByRole("status").filter({ hasText: suite }).waitFor();
  assert.equal(await etudes(p).getByText(suite, { exact: true }).count(), 1);
  await voir(etudes(p).locator(":scope > summary"), T("Enregistré", "Saved"));
  await cap(p, etudes(p), "5a-copie");
  await aller(p, "comparer");
  const preuve = p.locator("#preuves-comparaison details").first();
  await preuve.locator("summary").click();
  await preuve.getByText(T("La source ne couvre pas toute la zone d’étude, ou sa couverture n’est pas déclarée.", "The source does not cover the whole study area, or its coverage is not declared.")).first().waitFor();
  await cap(p, preuve, "8-couverture");
  await p.close();

  p = await nouveau("cadrer");
  await ouvrir(p, "79");
  const s = etudes(p).locator("details.as-scenarios");
  await s.locator(":scope > summary").click();
  await s.locator("select").nth(1).selectOption("p1");
  await s.locator("[data-scenarios-ecarts] summary").click();
  await voir(s, T("8 objets écartés de cette source", "8 objects left out of this source"));
  // Les arêtes d'une Planche n'ont pas de nom : le motif et le nombre suffisent, aucun identifiant ne se lit.
  assert.deepEqual((await s.locator("[data-scenarios-ecarts] li").allInnerTexts()).map(x => x.replace(/\s+/g, " ").trim()),
    [T("Longueur nulle (1)", "Zero length (1)"), T("Sommet absent ou incohérent (7)", "Missing or inconsistent vertex (7)")]);
  await cap(p, s, "6a-ecartes");
  await s.locator("select").nth(0).selectOption("01");
  await s.locator("select").nth(1).locator("option[value=vide]").waitFor({ state: "attached" });
  await s.locator("select").nth(1).selectOption("nommee");
  await s.locator("[data-scenarios-ecarts] summary").click();
  await voir(s, "Façade, Auvent, Mur nord, Mur sud, Perron");
  await voir(s, T("et 2 autres", "and 2 others"));
  await s.locator("select").nth(1).selectOption("vide");
  await voir(s, T("Cette source ne contient aucun segment.", "This source contains no segments."));
  await cap(p, s, "6b-vide");
  // Segments rattachés : la source par son nom et sa version ; aucun identifiant hors des références pliées.
  const cellules = (await s.locator("tbody tr").evaluateAll(l => l.map(r => r.cells[2].innerText.replace(/\s+/g, " ").trim())));
  // Au téléphone, une fiche par segment : chaque valeur sous son titre, rien ne déborde.
  const enFiches = await s.locator(".as-recus-titre").first().isVisible();
  assert.equal(enFiches, p.viewportSize().width <= 540);
  assert.ok(await s.locator(".as-profile-table").evaluate(e => e.scrollWidth <= e.clientWidth + 1) || !enFiches);
  assert.deepEqual(cellules.map(c => enFiches ? c.replace(/^Source /, "") : c), en
    ? ["Planche d’exemple version 3", "version 3 current name: Planche d’exemple", "Dessin d’exemple Current version", "Earlier version current name: Dessin d’exemple"]
    : ["Planche d’exemple version 3", "version 3 nom actuel : Planche d’exemple", "Dessin d’exemple Version actuelle", "Version antérieure nom actuel : Dessin d’exemple"]);
  assert.doesNotMatch(await s.locator("tbody").innerText(), /source-|objet-|rev-7|local-/);
  await cap(p, s, "6c-rattaches");
  await p.close();

  p = await nouveau("cadrer");
  await ouvrir(p, "80");
  await aller(p, "comparer");
  await p.getByRole("status").filter({ hasText: T("le contour de la zone d’étude a changé", "the study area outline has changed") }).waitFor();
  assert.equal(await p.locator(".as-page").getByRole("link", { name: T("Ouvrir Analyser", "Open Analyse"), exact: true }).getAttribute("href"), "/studio/analyse-sites?onglet=analyser");
  await cap(p, p.locator(".as-page"), "7-zone-modifiee");
  await p.close();

  // Révision passée : l'en-tête la dit ancienne ; le nom de la zone est celui d'aujourd'hui, et il est dit actuel.
  p = await nouveau("cadrer");
  await ouvrir(p, "79", true);
  await voir(p.locator("[data-etat-etude]"), T("Révision 1, ancienne", "Revision 1, superseded"));
  await cap(p, p.locator(".as-context"), "9a-entete");
  await aller(p, "analyser");
  const familles = p.locator("[data-analyser-section=familles]");
  if (!await familles.evaluate(e => e.open)) await familles.locator("summary").click();
  await familles.locator("button").nth(1).click();
  const contexte = p.getByRole("region", { name: T("Contexte", "Context"), exact: true });
  await contexte.getByText("Zone d’exemple", { exact: true }).waitFor();
  assert.match(await contexte.innerText(), en ? /version 1, current name: Zone d’exemple/ : /version 1, nom actuel : Zone d’exemple/);
  await cap(p, contexte, "9b-zone");
  await p.close();

  // Au plus vingt critères : le bouton s'arrête et dit pourquoi ; en retirer un le rend.
  p = await nouveau("cadrer");
  await ouvrir(p, "79");
  await aller(p, "comparer");
  const criteres = p.getByTestId("studio05-criteres");
  await criteres.locator("xpath=ancestor::details[1]").locator(":scope > summary").click();
  const ajouter = criteres.getByRole("button", { name: T("Ajouter un critère", "Add a criterion"), exact: true });
  // Le maximum se lit avant d'être atteint.
  await voir(criteres, T("20 critères au plus.", "20 criteria at most."));
  await cap(p, criteres, "11a-maximum-annonce");
  const contraintes = p.getByTestId("studio05-contraintes-dures");
  const plis = contraintes.locator("xpath=ancestor::details[1]");
  if (!await plis.evaluate(e => e.open)) await plis.locator(":scope > summary").click();
  await voir(contraintes, T("20 contraintes au plus.", "20 constraints at most."));
  for (let n = 1; n < 20; n++) await ajouter.click();
  await voir(criteres, T("20 critères au plus. Retirez-en un pour en ajouter un autre.", "20 criteria at most. Remove one to add another."));
  assert.equal(await ajouter.isDisabled(), true);
  if (OUT) await criteres.evaluate(e => e.querySelectorAll("details[open]").forEach(d => { d.open = false; }));
  await cap(p, criteres, "11b-maximum-atteint");
  await criteres.locator("details").first().evaluate(e => { e.open = true; });
  await criteres.locator("details").first().getByRole("button", { name: T("Retirer ce critère", "Remove this criterion"), exact: true }).click();
  assert.equal(await ajouter.isDisabled(), false);
  await p.close();

  // Étude plus ancienne, au-delà du maximum : lisible en entier ; la phrase dit combien retirer pour enregistrer.
  p = await nouveau("cadrer");
  await ouvrir(p, "82");
  await aller(p, "comparer");
  await criteres82(p).locator("xpath=ancestor::details[1]").locator(":scope > summary").click();
  assert.equal(await criteres82(p).locator("details").count(), 22);
  await voir(criteres82(p), T("22 critères, pour 20 au plus. Tous restent lisibles. Pour enregistrer une modification, retirez-en 2.", "22 criteria, for 20 at most. All stay readable. To save a change, remove 2."));
  await cap(p, criteres82(p), "11c-etude-ancienne");
  await p.close();

  // Catalogue du globe refusé, absent, ou à redemander plus tard : le motif, et le délai du serveur respecté.
  let refus = { status: 429, headers: { "Retry-After": "2" } };
  let lectures = 0;
  p = await nouveau("globe-map", page => page.route(u => u.pathname === "/studio05/api/catalogues/actif", r => { lectures++; return r.fulfill({ ...refus, json: { error: "refus" } }); }));
  const catalogue = p.locator("section").filter({ has: p.getByRole("heading", { name: T("Sources du catalogue", "Catalogue sources"), exact: true }) }).last();
  const reessayer = catalogue.getByRole("button", { name: T("Réessayer le catalogue", "Retry loading the catalogue"), exact: true });
  await voir(catalogue, T("Trop de demandes en peu de temps : le serveur demande d’attendre.", "Too many requests in a short time: the server asks you to wait."));
  assert.equal(await reessayer.isDisabled(), true);
  assert.equal(lectures, 1, "aucun nouvel essai avant le délai");
  await cap(p, catalogue, "10a-attendre");
  await voir(catalogue, T("Vous pouvez réessayer.", "You can try again."));
  // Absent de ce serveur : une autre phrase, sans délai à attendre.
  refus = { status: 404 };
  await reessayer.click();
  await voir(catalogue, T("Le catalogue est absent de ce serveur.", "The catalogue is missing from this server."));
  assert.equal(await catalogue.getByRole("status").count(), 0);
  assert.equal(await reessayer.isDisabled(), false);
  await cap(p, catalogue, "10c-absent");
  refus = { status: 403 };
  await reessayer.click();
  await voir(catalogue, T("Ce compte n’a pas le droit de lire le catalogue.", "This account is not allowed to read the catalogue."));
  assert.equal(await reessayer.count(), 0);
  await cap(p, catalogue, "10b-refuse");
  await p.close();
}
console.log("Studio 05, analyse des sites : reprise du territoire, renvois, qualification, publication illisible, copie, objets écartés, contour modifié, révision ancienne, maximum de critères et catalogue refusé, FR et EN, 1280 et 390 px.");
} finally { await browser.close(); }
