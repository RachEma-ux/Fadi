#!/usr/bin/env node
/**
 * Studio 05 · ratios et mesures des variantes sur la vraie base (QA-16), par l'API et sans réponse simulée : base et
 * dénominateur comparés à un calcul indépendant, périmètre percé, variante et zone d'étude tenues distinctes, zone
 * redessinée pendant le calcul, demandes simultanées, refus et relecture.
 *
 * Données fictives au large dans l'Atlantique. La base (`DATABASE_URL`, locale et jetable) ne sert qu'à retenir
 * l'enregistrement d'une mesure le temps de redessiner sa zone, et à compter les lignes écrites.
 *
 *   BASE_URL=http://localhost:3001 DATABASE_URL=postgresql://… node apps/web/e2e/studio05-ratios-base.mjs
 */
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import pg from "pg";
import { chromium } from "playwright";
import { appelant } from "./lib-envoi-mesures.mjs";
import { inscrireAvecContexte } from "./lib-inscription.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const BASE_DE_DONNEES = process.env.DATABASE_URL ?? "";
if (!["localhost", "127.0.0.1"].includes(new URL(BASE_DE_DONNEES).hostname)) throw new Error("DATABASE_URL doit désigner une base locale jetable");

const rectangle = (o, s, e, n) => [[o, s], [e, s], [e, n], [o, n], [o, s]];
const polygone = (...anneaux) => ({ type: "Polygon", coordinates: anneaux.map((a, i) => (i ? rectangle(...a).reverse() : rectangle(...a))) });

/** Aire d'un rectangle de méridiens et de parallèles sur l'ellipsoïde WGS 84 (m²), calculée à part du serveur. */
function aire(o, s, e, n) {
  const a = 6378137, f = 1 / 298.257223563, e2 = f * (2 - f), k = Math.sqrt(e2), rad = Math.PI / 180;
  const q = (lat) => { const x = Math.sin(lat * rad); return x / (1 - e2 * x * x) + Math.log((1 + k * x) / (1 - k * x)) / (2 * k); };
  return (a * a * (1 - e2) / 2) * (e - o) * rad * (q(n) - q(s));
}
const somme = ([plein, ...trous]) => aire(...plein) - trous.reduce((s, t) => s + aire(...t), 0);

// Zone d'étude percée ; la couche en couvre l'ouest, trou compris. Deux variantes dans la zone, une troisième qui en sort.
const ZONE = [[-28, 30, -27.998, 30.002], [-27.9993, 30.0008, -27.9987, 30.0012]];
const COUVERT = [[-28, 30, -27.9987, 30.002], [-27.9993, 30.0008, -27.9987, 30.0012]];
const COUCHE = [[-28, 30, -27.9987, 30.002]];
const OUEST = [[-27.9999, 30.0001, -27.9995, 30.0019]];
const EST = [[-27.9989, 30.0001, -27.9983, 30.0006]];
const EST_COUVERT = [[-27.9989, 30.0001, -27.9987, 30.0006]];
const DEHORS = [[-27.9985, 30.0001, -27.9975, 30.0006]];
const REDESSINEE = [[-28, 30, -27.999, 30.002]];

const sql = new pg.Client({ connectionString: BASE_DE_DONNEES });
await sql.connect();
const navigateur = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
try {
  const contexte = await navigateur.newContext();
  assert.equal((await inscrireAvecContexte(contexte.request, BASE, { email: `ratios-${randomUUID().slice(0, 8)}@example.test`, password: randomBytes(18).toString("hex") })).status, 201);
  const api = appelant({ request: contexte.request }, BASE);
  const zone = async (nom, anneaux) => {
    const z = await api("POST", "/geodata/api/zones", { nature: "zone", nom, geometrie: polygone(...anneaux) }, 201);
    return { id: z.id, revision: z.revision };
  };
  const site = await api("POST", "/sites/api/sites", { fiche: { nom: "Site fictif en mer" } }, 201);
  const perimetre = await zone("Zone fictive percée", ZONE);
  const ouest = await zone("Variante ouest", OUEST), est = await zone("Variante est", EST), dehors = await zone("Variante dehors", DEHORS);
  const depot = await api("POST", "/geodata/api/imports", { requestId: randomUUID(), nomFichier: "couche.geojson",
    contenu: JSON.stringify({ type: "FeatureCollection", features: [{ type: "Feature", properties: { nom: "x" }, geometry: polygone(...COUCHE) }] }) }, 201);
  const { coucheId } = await api("POST", `/geodata/api/imports/${depot.id}/confirmer`, { titre: "Couche fictive" }, 201);
  const { version } = await api("GET", `/geodata/api/couches/${coucheId}`);
  const couche = { id: coucheId, version: version.id, empreinte: version.empreinte };

  const configuration = {
    schema: "studio05-brouillon/1", cadre: { nom: "Étude fictive", territoire: "", question: "", scenario: "A", phase: "Opportunité" }, revision: 0,
    references: [{ id: couche.version, titre: "Couche fictive", empreinte: couche.empreinte }], poids: [0, 0, 0, 0], contraintes: true,
    mode: "Environnemental", vue: "Perspective", couleurs: { Bâti: "#c8c0b4", Végétation: "#a1b59a", Eau: "#b5d3d6", Voirie: "#e5e2db" }, recit: [],
  };
  const etude = await api("POST", "/studio05/api/studies", { creationId: randomUUID(), configuration, sources: [{ id: couche.version, revision: couche.empreinte }],
    selectionContexte: { site: { id: site.id, revision: "1" }, zones: [{ role: "zone-etude", zone: { id: perimetre.id, revision: String(perimetre.revision) } }] } }, 201);
  const chemin = `/studio05/api/studies/${etude.id}/versions/1`;
  const lignes = async () => Number((await sql.query("SELECT count(*) AS n FROM studio05_resultats WHERE etude_id = $1", [etude.id])).rows[0].n);

  const surZone = (requeteId = randomUUID(), statut = 201) => api("POST", chemin + "/resultats", { requeteId, zone: perimetre, couche, vue: "Perspective" }, statut);
  const surVariante = (variante, statut = 201, requeteId = randomUUID()) => api("POST", chemin + "/mesures-variantes", { requeteId, entrees: { perimetre, variante, couche } }, statut);
  const lue = ({ resultat }) => Object.fromEntries(resultat.valeurs.map((v) => [v.grandeur, v.valeur]));
  const verifier = (nom, reponse, plein, couvert) => {
    const v = lue(reponse);
    for (const [grandeur, attendu, ecart] of [["denominateur", somme(plein), 1], ["numerateur", somme(couvert), 1], ["pourcentage", 100 * somme(couvert) / somme(plein), 0.01]])
      assert.ok(Math.abs(v[grandeur] - attendu) <= ecart, `${nom}, ${grandeur} : ${v[grandeur]} lu, ${attendu} attendu`);
    return v;
  };

  // --- Dénominateur : la zone sans son trou, puis chaque variante pour elle-même et jamais la zone d'étude.
  const simple = await api("POST", "/geodata/api/ratios-spatiaux", { zoneId: perimetre.id, revisionZone: perimetre.revision, coucheId, versionId: couche.version, empreinte: couche.empreinte });
  assert.ok(Math.abs(simple.resultat.denominateurM2 - somme(ZONE)) <= 1 && Math.abs(simple.resultat.numerateurM2 - somme(COUVERT)) <= 1, JSON.stringify(simple.resultat));
  const surLOuest = verifier("variante ouest", await surVariante(ouest), OUEST, OUEST);
  assert.equal(surLOuest.pourcentage, 100);
  verifier("variante est", await surVariante(est), EST, EST_COUVERT);
  assert.equal(await lignes(), 2);

  // --- Refus : ils n'écrivent rien.
  assert.equal((await surVariante(dehors, 409)).error, "variant_outside_study");
  assert.equal((await surVariante({ ...ouest, revision: 2 }, 409)).error, "revision_conflict");
  await surVariante(perimetre, 400);
  assert.equal(await lignes(), 2);

  // --- Dix demandes simultanées des mêmes entrées : une seule mesure, la même pour toutes.
  const memes = await Promise.all(Array.from({ length: 10 }, async () => {
    const r = await contexte.request.post(BASE + chemin + "/mesures-variantes", { headers: { origin: BASE }, data: { requeteId: randomUUID(), entrees: { perimetre, variante: est, couche } } });
    assert.equal(r.status(), 200, await r.text());
    return (await r.json()).resultat.resultat.id;
  }));
  assert.equal(new Set(memes).size, 1);
  assert.equal(await lignes(), 2);

  // --- Zone redessinée pendant le calcul : l'enregistrement est retenu, la zone change, puis l'enregistrement reprend.
  await sql.query("BEGIN");
  await sql.query("LOCK TABLE studio05_resultats IN SHARE ROW EXCLUSIVE MODE");
  const requeteId = randomUUID();
  const enCours = surZone(requeteId);
  for (let i = 0; ; i++) {
    const { rows } = await sql.query("SELECT 1 FROM pg_locks WHERE relation = 'studio05_resultats'::regclass AND NOT granted");
    if (rows.length) break;
    assert.ok(i < 100, "la mesure n'atteint pas son enregistrement");
    await new Promise((ok) => setTimeout(ok, 100));
  }
  const redessinee = await api("PUT", `/geodata/api/zones/${perimetre.id}`, { revisionAttendue: perimetre.revision, geometrie: polygone(...REDESSINEE) });
  assert.equal(redessinee.revision, perimetre.revision + 1);
  await sql.query("COMMIT");
  const pendant = await enCours;
  // Les deux aires viennent de la même révision, celle que le résultat cite : aucun mélange de l'ancien et du nouveau contour.
  verifier("zone redessinée pendant le calcul", pendant, ZONE, COUVERT);
  assert.deepEqual(pendant.resultat.geometries.map((g) => g.geometrie), [{ id: perimetre.id, revision: String(perimetre.revision) }]);
  assert.equal(await lignes(), 3);

  // --- Ensuite : même demande, même réponse ; nouvelle demande refusée ; carte du récit périmée, sans valeur.
  assert.deepEqual((await surZone(requeteId, 200)).resultat, pendant.resultat);
  assert.equal((await surZone(randomUUID(), 409)).error, "revision_conflict");
  assert.equal((await surVariante(ouest, 409)).error, "revision_conflict");
  const { lectures } = await api("POST", `/studio05/api/studies/${etude.id}/resultats/relecture`, { cartes: [{ resultat: pendant.resultat.resultat, representation: pendant.representation.representation }] });
  assert.deepEqual(lectures, [{ etat: "indisponible", motif: "zone_divergente" }]);
  assert.equal(await lignes(), 3);
  console.log(`Studio 05 QA-16 : zone percée de ${Math.round(somme(ZONE))} m², deux variantes mesurées sur leur propre surface, zone redessinée pendant le calcul sans mélange, dix demandes simultanées pour une seule mesure.`);
} finally {
  await navigateur.close();
  await sql.end();
}
