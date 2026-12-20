// GDE-L02, recette T02 : découpage analytique par zone (trou, union, tangence, 5 002 objets, masque, révision,
// multipolygone, papillon refusé, rectangle, vide et cercle). Instance locale jetable seulement.
// CI (tranche complements) : FADI_RECETTE_JETABLE=oui NODE_OPTIONS=--import=tsx node apps/web/e2e/geodata-gde-decoupage.mjs
// Compte : FADI_T02_EMAIL et FADI_T02_PASSWORD s'ils sont fournis, sinon un compte jetable inscrit par le lien du
// courriel (Mailpit en CI, journal de l'API en local, voir lib-inscription.mjs).
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { chromium } from "playwright";
import { COMPOSITION_INITIALE } from "@parcours/geodata-model";
import { inscrireAvecContexte } from "./lib-inscription.mjs";

const base = process.env.BASE_URL ?? "http://127.0.0.1:3001";
assert.ok(process.env.FADI_RECETTE_JETABLE === "oui" && /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(base));
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
try {
  const page = await browser.newPage();
  const email = process.env.FADI_T02_EMAIL, password = process.env.FADI_T02_PASSWORD;
  if (email && password) {
    const session = await page.request.post(base + "/auth/login", {
      headers: { origin: base }, data: { email, password }, maxRedirects: 0,
    });
    assert.equal(session.status(), 200);
  } else {
    const compte = { email: `t02-${randomUUID()}@example.com`, password: "gde-t02-" + randomUUID() };
    assert.equal((await inscrireAvecContexte(page.request, base, compte)).status, 201, "Inscription du compte jetable T02");
  }
  assert.equal((await page.goto(base + "/geodata/api/espace")).status(), 200);
  // Effectuer les appels dans Chromium, cookie réel et attente des réponses, sans minuterie.
  const post = async (path, data, attendu = 200) => {
    const { statut, corps } = await page.evaluate(async ({ path, data }) => {
      const r = await fetch("/geodata/api/" + path, { method: "POST",
        headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });
      return { statut: r.status, corps: await r.json() };
    }, { path, data });
    assert.equal(statut, attendu, path + " " + JSON.stringify(corps).slice(0, 300));
    return corps;
  };
  // Au centre de LAEA (0°,0°), conversion locale au premier ordre sur WGS84.
  // L'écart au modèle plan sur ces quelques mètres est contrôlé à 0,001 m² près.
  const xy = (x,y) => [x * 180 / (Math.PI * 6378137), y * 180 / (Math.PI * 6335439.32729282)];
  const boite = (a,b,c,d) => [xy(a,b), xy(c,b), xy(c,d), xy(a,d), xy(a,b)];
  // Deux couvertures identiques, un objet dans le trou et une tangence au sommet.
  const polygones = [
    boite(-20,-20,20,20), boite(-20,-20,20,20), boite(-0.5,-0.5,0.5,0.5), boite(5,5,6,6),
  ].map((anneau, i) => ({
    type: "Feature", properties: { code: "objet" + i },
    geometry: { type: "Polygon", coordinates: [anneau] },
  }));
  // Une couche importée est plafonnée à 5 000. Deux couches analytiques franchissent cette limite.
  const points = Array.from({ length: 5000 }, (_, i) => ({
    type: "Feature", properties: { code: "p" + i }, geometry: { type: "Point", coordinates: xy(12,12) },
  }));
  const importer = async features => {
    const contenu = JSON.stringify({ type: "FeatureCollection", features });
    const fichier = await post("imports", { requestId: randomUUID(), nomFichier: "temoin.geojson", contenu }, 201);
    assert.equal(fichier.etat, "valide");
    return post("imports/" + fichier.id + "/confirmer", { titre: "T02" }, 201);
  };
  const imports = [await importer(polygones), await importer(points)];
  const composition = { ...COMPOSITION_INITIALE, couches: imports.map(({ coucheId,versionId },i) =>
    ({ coucheId, versionId, visible: i === 0, opacite: 1, filtre: null, style: { mode: "categories" } })) };
  const carte = await post("cartes", { nom: "T02", composition }, 201);
  const definition = (zone, tolerance = 0) => ({
    format: "geospatial-diagram/1", id: "t02", revision: 1, gabarit: { id: "plan", version: "1" },
    demande: { format: "geospatial-diagram-reference/1", zone,
      composition: { carteId: carte.id, revision: carte.revision }, methode: { id: "gde-intersection-laea", version: "2" } },
    sources: imports.map(({ coucheId,versionId,empreinte }) => ({ coucheId, versionId, empreinte, analytique: true,
      spatial: { crsSource: "OGC:CRS84", unite: "deg", vertical: { etat: "sans objet" },
        repereLocal: { id: "laea-zone", origine: [0,0,0], axes: ["E","N","Z"], unite: "m",
          transformation: { id: "laea-wgs84-zone", version: "1" } } } })),
    decoupage: { mode: "zone", tolerance, unite: "m" }, disponibilite: { etat: "disponible" }, resultats: [],
    presentation: { carte: composition, legende: [], masque: null, projection: "orthographique", espacementM: 0, annotations: [] },
  });
  const zone = (forme, statut = 201) => post("decoupages/zones", { nom: "T02", forme }, statut);
  const proche = (x, y) => assert.ok(Number.isFinite(x) && Math.abs(x-y) < 0.001, x + " ≠ " + y);
  const trou = await zone({ type: "Polygon", coordinates: [boite(-5,-5,5,5), boite(-1,-1,1,1).reverse()] });
  const d = definition(trou);
  const premier = await post("decoupages", d);
  proche(premier.resultat.aireZoneM2,96);
  proche(premier.resultat.aireCouverteM2,96);
  assert.equal(premier.resultat.objets.length,3);
  const contacts = premier.resultat.objets.filter(o => o.contact);
  assert.equal(contacts.length,1);
  assert.equal(contacts[0].aireM2,0);
  const dense = await zone({ type: "Rectangle", sudOuest: xy(11,11), nordEst: xy(13,13) });
  const complet = await post("decoupages", definition(dense));
  assert.equal(complet.resultat.objets.length,5002);
  assert.equal(complet.resultat.objets.filter(o => o.aireM2 === null && o.dimension === 0).length,5000);
  d.presentation.masque = "cercle";
  d.resultats = [premier.reference];
  assert.deepEqual(await post("decoupages/relire", d), premier);
  const mauvais = structuredClone(d);
  mauvais.resultats[0].version = "999";
  await post("decoupages/relire", mauvais,404);
  d.resultats = [];
  assert.deepEqual(await post("decoupages", d), premier);
  d.demande.zone.revision++;
  await post("decoupages", d,404);
  d.demande.zone.revision--;
  d.resultats = [premier.reference];
  await post("zones/" + trou.zoneId + "/archiver", {});
  await post("decoupages/relire", d,404);
  const sansSurface = definition(dense);
  sansSurface.sources[0].analytique = false;
  const ponctuel = await post("decoupages", sansSurface);
  assert.equal(ponctuel.resultat.aireCouverteM2,null);
  assert.equal(ponctuel.resultat.motifAire,"non évaluée");
  const deux = await zone({ type: "MultiPolygon", coordinates: [[boite(-5,-1,-3,1)],[boite(2,-1,5,1)]] });
  proche((await post("decoupages", definition(deux))).resultat.aireCouverteM2,10);
  await zone({ type: "Polygon", coordinates: [[[0,0],[1,1],[1,0],[0,1],[0,0]]] },422);
  await zone({ type: "Polygon", coordinates: [boite(-5,-5,5,5),boite(8,8,9,9)] },422);
  const rect = await zone({ type: "Rectangle", sudOuest: xy(-2,-1), nordEst: xy(2,1) });
  proche((await post("decoupages", definition(rect))).resultat.aireCouverteM2,8);
  const vide = await zone({ type: "Rectangle", sudOuest: xy(30,30), nordEst: xy(40,40) });
  proche((await post("decoupages", definition(vide))).resultat.aireCouverteM2,0);
  const disque = await zone({ type: "Cercle", centre: [0,0], rayonM: 10, toleranceM: 0.1 });
  await post("decoupages", definition(disque),422);
  const a = await post("decoupages", definition(disque,0.1));
  const b = await post("decoupages", definition(disque,0.01));
  assert.notEqual(a.reference.empreinteEntrees,b.reference.empreinteEntrees);
  assert.ok(b.resultat.cercle.flecheM <= 0.01 && b.resultat.aireCouverteM2 > a.resultat.aireCouverteM2);
  const n = b.resultat.cercle.segments;
  proche(b.resultat.aireCouverteM2,50*n*Math.sin(2*Math.PI/n));
  assert.ok(b.resultat.aireCouverteM2 < 100*Math.PI);
  console.log("T02 OK · trou 96, union, tangence, 5002 objets, masque, révision, multipolygone 10, papillon refusé, rectangle 8, vide et cercle");
} finally { await browser.close(); }
