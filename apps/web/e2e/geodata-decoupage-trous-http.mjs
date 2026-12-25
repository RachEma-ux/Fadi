/**
 * GeoData, essai T02 du Geospatial Diagram Engine : une zone en deux îlots, dont un troué, contre PostGIS par l'API réelle.
 * Une source posée dans le trou ne couvre rien ; une source en deux îlots pleins couvre toute la zone, et rien de plus. Le
 * diagramme garde le trou, un cadre d'affichage ne change ni la géométrie ni la révision. Données synthétiques, base jetable.
 * NODE_OPTIONS=--import=tsx BASE_URL=http://127.0.0.1:3001 API_LOG=/tmp/api.log node apps/web/e2e/geodata-decoupage-trous-http.mjs
 */
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { request } from "playwright";
import { cadreDiagramme, diagrammeZone } from "@parcours/geodata-model";
import { inscrireAvecContexte } from "./lib-inscription.mjs";

const base = new URL(process.env.BASE_URL ?? "");
assert.ok(base.protocol === "http:" && ["127.0.0.1", "localhost"].includes(base.hostname) && base.port, "API locale et base jetable uniquement");
const api = `${base.origin}/geodata/api`;
const headers = { origin: base.origin };
const r = await request.newContext();
const lire = async (reponse, statut) => {
  assert.equal(reponse.status(), statut, (await reponse.text()).slice(0, 400));
  return reponse.json();
};
const rect = (x, y, l) => [[x, y], [x + l, y], [x + l, y + l], [x, y + l], [x, y]];
const run = Date.now();
try {
  assert.equal((await inscrireAvecContexte(r, base.origin, { email: `gde-t02-${run}@example.com`, password: randomBytes(18).toString("base64url") })).status, 201);
  const exterieur = rect(-7.52, 32, 0.04);
  const trou = rect(-7.508, 32.012, 0.01).reverse();
  const ile = rect(-7.45, 32.01, 0.01);
  const z = await lire(await r.post(`${api}/zones`, { headers, data: { nom: "Deux îlots", nature: "zone", provenance: "coordonnees", geometrie: { type: "MultiPolygon", coordinates: [[exterieur, trou], [ile]] } } }), 201);
  assert.equal(z.geometrieReparee, false);
  assert.equal(z.geometrie.type, "MultiPolygon");
  assert.deepEqual(z.geometrie.coordinates.map((p) => p.length), [2, 1]);

  const analyser = async (nom, geometry) => {
    const contenu = JSON.stringify({ type: "FeatureCollection", features: [{ type: "Feature", properties: { nom }, geometry }] });
    const imp = await lire(await r.post(`${api}/imports`, { headers, data: { requestId: `t02-${run}-${nom}`, nomFichier: `${nom}.geojson`, contenu } }), 201);
    assert.equal(imp.etat, "valide");
    const c = await lire(await r.post(`${api}/imports/${imp.id}/confirmer`, { headers, data: { titre: nom } }), 201);
    return lire(await r.post(`${api}/analyses`, { headers, data: { zoneId: z.id, coucheId: c.coucheId } }), 201);
  };
  const dansLeTrou = await analyser("dans-le-trou", { type: "Polygon", coordinates: [rect(-7.506, 32.014, 0.005)] });
  assert.equal(dansLeTrou.resultat.unitesIntersectees, 0);
  assert.equal(dansLeTrou.resultat.aireHorsCouvertureM2, dansLeTrou.resultat.aireZoneM2);
  const pleins = await analyser("deux-ilots-pleins", { type: "MultiPolygon", coordinates: [[exterieur], [ile]] });
  assert.equal(pleins.versionMethode, "2");
  assert.equal(pleins.zoneRevision, z.revision);
  assert.ok(pleins.resultat.aireHorsCouvertureM2 < 1);
  assert.equal(pleins.resultat.aireSuperposeeM2, 0);
  assert.ok(pleins.resultat.version.attribution && pleins.resultat.version.licence);
  // La part retenue est celle de la zone : le trou, couvert par la source, n'y entre pas.
  const unite = pleins.resultat.unites[0];
  assert.ok(Math.abs(unite.aireIntersectionM2 / pleins.resultat.aireZoneM2 - 1) < 1e-6, JSON.stringify(unite).slice(0, 300));

  const plan = diagrammeZone(z);
  assert.equal(plan.chemins.length, 2);
  assert.equal(plan.chemins[0].split("M").length - 1, 2, "contour et trou dans le même chemin");
  assert.equal(cadreDiagramme("cercle").type, "cercle");
  const relue = (await lire(await r.get(`${api}/zones`), 200)).zones.find((a) => a.id === z.id);
  assert.deepEqual([relue.geometrie, relue.revision], [z.geometrie, z.revision]);
  const refus = await lire(await r.post(`${api}/zones`, { headers, data: { nom: "Invalide", nature: "zone", geometrie: { type: "Polygon", coordinates: [[[1, 1], [2, 2]]] } } }), 400);
  assert.equal(refus.error, "geometrie_invalide");
  console.log("OK zone en deux îlots avec trou : le trou ne se couvre pas, les îlots pleins couvrent la zone exacte, l'affichage ne change rien, contour invalide refusé");
} finally {
  await r.dispose();
}
