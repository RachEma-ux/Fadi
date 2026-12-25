/**
 * E71 (PLA-126) : allers-retours par format. Chaque fichier que GeoData remet est demandé par sa vraie route, relu par un
 * lecteur qui n'est pas son écrivain (GDAL, lecteurs de la Planche, import de GeoData), puis comparé à la base. Les écarts
 * mesurés sont bornés ici et repris dans `docs/geodata/allers-retours.md`. Jeux strictement synthétiques, lieux fictifs.
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { copyFile, mkdtemp, rm, writeFile } from "node:fs/promises";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import express from "express";
import { fromFile } from "geotiff";
import type { Pool } from "pg";
import { COMPOSITION_INITIALE, diagrammeZone, DROITS_IMPORT_PERSONNEL, svgPlanZone, validerDeclarationTerrain, versCsv } from "@parcours/geodata-model";
import { lireGlb, lirePdfRecu, lireTraceColle } from "@parcours/sandbox-planche-model";
import { projectionLocale } from "../lib/geodata/perimetre-gde.js";
import { traiterUnExport } from "../lib/geodata/terrain/exports.js";
import { ecrireFixture, ETIQUETTE_TEST, ficheSynthetique } from "../lib/geodata/terrain/fixtures-synthetiques.js";
import { importerTerrain } from "../lib/geodata/terrain/import.js";
import { publierVersion } from "../lib/geodata/terrain/services.js";
import { StockageTerrain } from "../lib/geodata/terrain/stockage.js";
import { deciderRevue, traiterVersion } from "../lib/geodata/terrain/traitement.js";
import { contexte, definitionSuperposition, type Jeu } from "./geodata-gde-gabarits-postgis.scenarios.js";
import { diagrammesRouter } from "./geodata/diagrammes.js";
import { exportsRouter } from "./geodata/exports.js";
import { exportsDiagrammeRouter } from "./geodata/exports-diagramme.js";
import { importsRouter } from "./geodata/imports.js";
import { terrainRouter } from "./geodata/terrain.js";

type Scenario = { nom: string; executer: (pool: Pool) => Promise<void> };
type Point = readonly [number, number];
type Client = (chemin: string, corps?: unknown) => Promise<{ status: number; octets: Buffer; json: Record<string, any> }>;

/** Écart mesuré, écrit dans le journal de l'essai ; au-delà de la borne, l'essai échoue. */
function ecart(format: string, mesure: string, valeur: number, borne: number, unite: string) {
  console.log(`E71 | ${format} | ${mesure} | ${valeur.toPrecision(3)} ${unite} | borne ${borne} ${unite}`);
  assert.ok(valeur <= borne, `${format}, ${mesure} : ${valeur} ${unite} au lieu de ${borne} au plus`);
}

async function avecServeur(utilisateur: string, essai: (client: Client) => Promise<void>) {
  const serveur = express().use(express.json({ limit: "6mb" })).use((req, _res, next) => {
    (req as unknown as { user: { id: string } }).user = { id: utilisateur }; next();
  }).use(exportsDiagrammeRouter).use(diagrammesRouter).use(terrainRouter).use(importsRouter).use(exportsRouter).listen(0, "127.0.0.1");
  await once(serveur, "listening");
  const racine = `http://127.0.0.1:${(serveur.address() as AddressInfo).port}`;
  try {
    await essai(async (chemin, corps) => {
      const r = await fetch(racine + chemin.replace("/geodata/api", ""), {
        method: corps ? "POST" : "GET", headers: { "Content-Type": "application/json" }, ...(corps ? { body: JSON.stringify(corps) } : {}),
      });
      const octets = Buffer.from(await r.arrayBuffer());
      const estJson = /application\/json/.test(r.headers.get("content-type") ?? "");
      return { status: r.status, octets, json: estJson ? JSON.parse(octets.toString("utf8")) as Record<string, any> : {} };
    });
  } finally { serveur.close(); }
}

/** Entités d'un fichier vectoriel telles que GDAL les lit. */
const lireParGdal = (chemin: string) => (JSON.parse(execFileSync("ogr2ogr", ["-f", "GeoJSON", "-lco", "COORDINATE_PRECISION=6", "-lco", "RFC7946=NO", "/vsistdout/", chemin],
  { encoding: "utf8", maxBuffer: 64 * 1024 * 1024, stdio: ["ignore", "pipe", "ignore"] })) as { features: { properties: Record<string, any>; geometry: { type: string; coordinates: any } }[] }).features;

const centre = (p: readonly Point[]): Point => [p.reduce((s, q) => s + q[0], 0) / p.length, p.reduce((s, q) => s + q[1], 0) / p.length];

// Lieu fictif en plein océan, à une latitude où la projection du plan déforme vraiment.
const O = -30, S = 45;
const lieu = (dx: number, dy: number): Point => [O + dx / 1000, S + dy / 1000];
const anneau = (...p: Point[]): Point[] => [...p, p[0]!];
const POINTS = [lieu(3, 3), lieu(17, 4), lieu(5, 12)];
const ROUTE = [lieu(1, 7), lieu(6, 8.5), lieu(12, 6.25), lieu(19, 9)];
const PARCELLE = [anneau(lieu(8, 1), lieu(15, 1.5), lieu(14, 5.5), lieu(8.5, 5)), anneau(lieu(10, 2.5), lieu(10.5, 4), lieu(12, 3.5))];

/** Trois couches publiées (points, ligne, surface trouée), une zone et le diagramme qui les montre. */
async function diagrammeTemoin(pool: Pool, j: Jeu, client: Client, droits: Record<string, string>) {
  const source = randomUUID(), versionId = randomUUID(), zoneId = randomUUID();
  await pool.query("INSERT INTO geodata_sources(id,cle,titre,producteur,theme,couverture) VALUES ($1,$1,'E71 (synthétique)','E71','E71','E71')", [source]);
  await pool.query(`INSERT INTO geodata_versions(id,source_id,libelle,empreinte,licence,attribution,droits,crs_source,etat,qualification)
    VALUES ($1,$2,'E71',repeat('e',64),'Licence E71','Témoin E71',$3,'CRS84','preparation','qualifiee')`, [versionId, source, droits]);
  const couches: string[] = [];
  for (const [type, geometries] of [["point", POINTS.map((coordinates) => ({ type: "Point", coordinates }))], ["ligne", [{ type: "LineString", coordinates: ROUTE }]], ["polygone", [{ type: "Polygon", coordinates: PARCELLE }]]] as const) {
    const id = randomUUID();
    couches.push(id);
    await pool.query("INSERT INTO geodata_couches(id,version_id,titre,type_geometrie,nombre_objets) VALUES ($1,$2,$3,$4,$5)", [id, versionId, `E71 ${type}`, type, geometries.length]);
    for (const [i, g] of geometries.entries()) await pool.query("INSERT INTO geodata_objets(couche_id,code,geom) VALUES ($1,$2,ST_SetSRID(ST_GeomFromGeoJSON($3),4326))", [id, `o${i}`, JSON.stringify(g)]);
  }
  await pool.query("UPDATE geodata_versions SET etat='publiee',publiee_le=now() WHERE id=$1", [versionId]);
  await pool.query("INSERT INTO geodata_zones(id,espace_id,nature,nom,provenance,geom) VALUES ($1,$2,'zone','E71','dessin',ST_MakeEnvelope($3,$4,$5,$6,4326))", [zoneId, j.espace, ...lieu(0, 0), ...lieu(20, 14)]);
  const carte = { ...COMPOSITION_INITIALE, couches: couches.map((coucheId) => ({ coucheId, versionId, style: { mode: "simple", couleur: "#2563eb" }, visible: true, opacite: 1, filtre: null })) };
  const d = await client("/diagrammes", { zoneId, revisionZone: 1, nom: "Aller-retour E71", mode: "rectangle", carte, traces: ["contour", "sommets"].map((type) => ({ type, visible: true, opacite: 1 })),
    feuille: { gabarit: "situation", version: "1", orientation: "portrait", legende: "dessous", terrain: null } });
  assert.equal(d.status, 200, d.octets.toString());
  return { chemin: `/diagrammes/${d.json["id"]}/1/exports`, couches, carte };
}

/** Plus grand écart relatif entre les distances du fichier (en mètres) et celles du terrain (ellipsoïde, PostGIS). */
async function ecartDistances(pool: Pool, lus: readonly Point[], sources: readonly Point[]): Promise<number> {
  assert.equal(lus.length, sources.length);
  const { rows } = await pool.query(`SELECT a.n::int AS i, b.n::int AS k, ST_Distance(ST_SetSRID(ST_MakePoint(a.x,a.y),4326)::geography, ST_SetSRID(ST_MakePoint(b.x,b.y),4326)::geography, true) AS d
    FROM unnest($1::float8[],$2::float8[]) WITH ORDINALITY a(x,y,n) JOIN unnest($1::float8[],$2::float8[]) WITH ORDINALITY b(x,y,n) ON a.n < b.n`, [sources.map((p) => p[0]), sources.map((p) => p[1])]);
  return Math.max(...rows.map(({ i, k, d }) => Math.abs(Math.hypot(lus[i - 1]![0] - lus[k - 1]![0], lus[i - 1]![1] - lus[k - 1]![1]) / d - 1)));
}

const SOMMETS = [...POINTS, ...ROUTE, ...PARCELLE[0]!.slice(0, -1), ...PARCELLE[1]!.slice(0, -1)];

async function diagrammeVectoriel(pool: Pool) {
  await contexte(pool, (_appel, j) => avecServeur(j.a, async (client) => {
    const { chemin, couches } = await diagrammeTemoin(pool, j, client, DROITS_IMPORT_PERSONNEL);
    const exporter = async (format: string) => {
      const r = await client(chemin, { format });
      assert.equal(r.json["etat"], "autorise", r.octets.toString());
      return (await client(r.json["fichier"])).octets;
    };

    // SVG : chaque groupe relu par l'import SVG de la Planche. La page est en millimètres, l'échelle est sur la feuille.
    const svg = (await exporter("svg")).toString("utf8");
    const page = /<svg[^>]* viewBox="([-\d.]+) ([-\d.]+) ([\d.]+) ([\d.]+)"[^>]*>/.exec(svg)!;
    const [x0, y0, largeur] = page.slice(1, 4).map(Number) as [number, number, number];
    const mm = 210 / largeur;
    const tracesSvg = couches.map((id) => {
      const groupe = new RegExp(`<g id="calque-${id}"[^>]*>.*?</g>`, "s").exec(svg);
      assert.ok(groupe, `calque ${id} dans le SVG`);
      const lu = lireTraceColle(`<svg xmlns="http://www.w3.org/2000/svg">${groupe[0]}</svg>`);
      assert.ok(lu?.type === "svg" && lu.refuses === 0);
      return lu.traces.map((t) => t.points.map((p): Point => [p.x, -p.y])); // la Planche a l'axe vertical vers le haut
    });
    assert.deepEqual(tracesSvg.map((t) => t.length), [3, 1, 2], "trois points, une ligne, une surface et son trou");
    const plan = [...tracesSvg[0]!.map(centre), ...tracesSvg.slice(1).flat(2)];

    // DXF : relu par GDAL, puis par la Planche ; mètres déclarés, calques distincts.
    const dossier = await mkdtemp(join(tmpdir(), "fadi-e71-"));
    try {
      const dxf = await exporter("dxf");
      const fichier = join(dossier, "diagramme.dxf");
      await writeFile(fichier, dxf);
      const entites = lireParGdal(fichier);
      const calque = (id: string) => entites.filter((e) => e.properties["Layer"].startsWith(`CALQUE_${id.toUpperCase().replace(/[^A-Z0-9_-]/g, "_")}`.slice(0, 29)));
      const sommets = (e: { geometry: { type: string; coordinates: any } }): Point[] => (e.geometry.type === "Polygon" ? e.geometry.coordinates[0] : e.geometry.coordinates).map((p: number[]) => [p[0], p[1]] as const);
      const lignes = couches.map((id) => calque(id).map(sommets));
      assert.deepEqual(lignes.map((l) => l.length), [3, 1, 2]);
      // Un cercle ou une surface ferme sur son premier point : il n'est compté qu'une fois.
      const ouvrir = (p: Point[]) => (Math.hypot(p[0]![0] - p.at(-1)![0], p[0]![1] - p.at(-1)![1]) < 1e-6 ? p.slice(0, -1) : p);
      const metres = [...lignes[0]!.map((p) => centre(ouvrir(p))), ...lignes.slice(1).flat().flatMap(ouvrir)];
      ecart("DXF du diagramme", "distances contre le terrain", await ecartDistances(pool, metres, SOMMETS) * 100, 0.5, "%");
      const relu = lireTraceColle(dxf.toString("utf8"));
      assert.equal(relu?.unite, "m", "la Planche lit l'unité du fichier");
      // SVG et DXF disent la même chose, au rapport d'échelle près.
      const k = Math.hypot(metres[0]![0] - metres[1]![0], metres[0]![1] - metres[1]![1]) / Math.hypot(plan[0]![0] - plan[1]![0], plan[0]![1] - plan[1]![1]);
      ecart("SVG du diagramme", "distances contre le terrain", await ecartDistances(pool, plan.map((p): Point => [p[0] * k, p[1] * k]), SOMMETS) * 100, 0.5, "%");

      // PDF : relu par l'import PDF de la Planche, en millimètres de papier ; mêmes sommets que le SVG.
      const pdf = lirePdfRecu(new Uint8Array(await exporter("pdf")));
      assert.ok(pdf.ok && pdf.pages.length === 1);
      const [p1] = pdf.pages;
      ecart("PDF du diagramme", "format de la page", Math.max(Math.abs(p1!.largeur - 210), Math.abs(p1!.hauteur - 297)), 0.01, "mm");
      const bouts = p1!.traits.flatMap((t) => [t.a, t.b]);
      const surPapier = plan.slice(POINTS.length).map(([x, y]): Point => [(x - x0) * mm, 297 - (y - y0) * mm]);
      ecart("PDF du diagramme", "sommets contre le SVG", Math.max(...surPapier.map(([x, y]) => Math.min(...bouts.map((b) => Math.hypot(b.x - x, b.y - y))))), 0.02, "mm");
      // Le texte du PDF est celui d'une police embarquée : un lecteur PDF le lit, l'import de la Planche non
      // (docs/geodata/allers-retours.md). Les tracés, eux, reviennent en entier.
    } finally { await rm(dossier, { recursive: true, force: true }); }
  }));
}

async function diagramme3d(pool: Pool) {
  await contexte(pool, (_appel, j) => avecServeur(j.a, async (client) => {
    const { definition } = await definitionSuperposition(pool, j);
    const d = await client("/diagrammes", { ...j.analytique, definition });
    assert.equal(d.status, 200, d.octets.toString());
    const espacementM = 1.25;
    const r = await client(`/diagrammes/${d.json["id"]}/1/exports`, { format: "glb", espacementM });
    assert.equal(r.json["etat"], "autorise", r.octets.toString());
    const scene = lireGlb(new Uint8Array((await client(r.json["fichier"])).octets));
    assert.deepEqual([scene.uniteFichier, scene.axeFichier, scene.objets.length], [1, "y", 3]);
    const lecture = (await client(`/diagrammes/${d.json["id"]}/1/axonometrie`)).json;
    const srs = projectionLocale(lecture["geometries"].centre[0], lecture["geometries"].centre[1]);
    let max = 0;
    for (const [rang, o] of scene.objets.entries()) {
      // Repère du fichier : Y vers le haut. Est = x, nord = −z.
      const lus: [number, number, number][] = [];
      for (let i = 0; i < o.positions.length; i += 3) {
        const [x, y, z] = o.positions.slice(i, i + 3) as [number, number, number];
        const m = o.pose;
        lus.push([m[0]! * x + m[1]! * y + m[2]! * z + m[3]!, m[4]! * x + m[5]! * y + m[6]! * z + m[7]!, m[8]! * x + m[9]! * y + m[10]! * z + m[11]!]);
      }
      const { rows } = await pool.query(`SELECT ST_X(p.geom) AS e, ST_Y(p.geom) AS n FROM geodata_objets o, ST_DumpPoints(ST_Transform(o.geom, $2::text)) p WHERE o.couche_id = $1`, [[j.coucheId, j.autre, j.troisieme][rang], srs]);
      for (const { e, n } of rows) max = Math.max(max, Math.min(...lus.map(([x, y, z]) => Math.hypot(x - e, -z - n, y - rang * espacementM))));
    }
    ecart("GLB du diagramme", "sommets contre PostGIS", max * 1000, 1, "mm");
  }));
}

async function terrain(pool: Pool) {
  const racine = await mkdtemp(join(tmpdir(), "fadi-e71-terrain-"));
  const avant = process.env["GEODATA_TERRAIN_DIR"];
  process.env["GEODATA_TERRAIN_DIR"] = racine;
  const publieur = randomUUID();
  const c = await pool.connect();
  try {
    const stockage = new StockageTerrain(racine);
    await stockage.preparer();
    // Publieur laissé dans la base jetable : le journal du terrain est en ajout seul.
    await c.query("INSERT INTO users(id,email,password_hash) VALUES ($1,$2,'inactif')", [publieur, `${publieur}@example.invalid`]);
    await c.query("INSERT INTO geodata_roles(user_id,role) VALUES ($1,'responsable-publication')", [publieur]);
    await c.query("INSERT INTO geodata_espaces(id,proprietaire_id) VALUES ($1,$2)", [randomUUID(), publieur]);
    const importer = async (cle: string, droits: Record<string, string> = {}, fichier?: string) => {
      const nom = `${cle}.tif`;
      if (fichier) await copyFile(fichier, stockage.cheminDepot(nom));
      // Dôme avec une lacune : des courbes fermées, d'autres coupées.
      else ecrireFixture(stockage.cheminDepot(nom), { largeur: 60, hauteur: 50, pas: 1, nodata: -9999, valeur: (x, y) => (x > 40 && y > 38 ? -9999 : 500 + 40 * Math.exp(-((x - 28) ** 2 + (y - 22) ** 2) / 300)) });
      const fiche = ficheSynthetique({ cle, etiquette: ETIQUETTE_TEST, fichier: { nom, format: "GeoTIFF" }, pasNatif: { valeur: 1, unite: "m" }, nodata: -9999 });
      const d = validerDeclarationTerrain({ ...fiche, droits: { ...fiche["droits"] as object, ...droits } });
      assert.ok(d.ok, d.ok ? "" : d.erreurs.join(" ; "));
      const r = await importerTerrain(c, stockage, d.declaration, { deposePar: null, quotaOctets: 1e9 });
      assert.equal(r.etat, "traitement", JSON.stringify(r));
      await traiterVersion(c, stockage, r.versionId);
      await deciderRevue(c, r.versionId, "accepte", "Témoin E71", publieur);
      await publierVersion(c, r.versionId, publieur, "Témoin E71");
      return r.versionId;
    };
    const suffixe = randomUUID().slice(0, 8);
    const versionId = await importer(`test-e71-${suffixe}`);
    const { rows: [b] } = await c.query("SELECT ST_XMin(e) AS x0, ST_YMin(e) AS y0, ST_XMax(e) AS x1, ST_YMax(e) AS y1 FROM (SELECT ST_Transform(ST_MakeEnvelope(2662495,1210445,2662565,1210505,2056),4326)::box2d AS e) t");
    const emprise = [b.x0, b.y0, b.x1, b.y1];
    await avecServeur(publieur, async (client) => {
      const exporter = async (format: string, equidistance?: number) => {
        const r = await client("/terrain/exports", { versionId, format, emprise, equidistance });
        assert.equal(r.status, 202, r.octets.toString());
        while (await traiterUnExport(c, stockage)) { /* file vidée */ }
        const etat = (await client(`/terrain/exports/${r.json["id"]}`)).json;
        assert.equal(etat["etat"], "pret", JSON.stringify(etat));
        const f = await client(`/terrain/exports/${r.json["id"]}/fichier`);
        assert.equal(f.status, 200);
        const chemin = join(racine, etat["nomFichier"]);
        await writeFile(chemin, f.octets);
        return { chemin, octets: f.octets, equidistance: r.json["equidistance"] as number | null };
      };

      // GeoTIFF : exporté, relu par GDAL, puis remis dans GeoData comme un nouveau terrain.
      const tif = await exporter("geotiff");
      const info = JSON.parse(execFileSync("gdalinfo", ["-json", tif.chemin], { encoding: "utf8" })) as Record<string, any>;
      assert.equal(info["bands"][0].noDataValue, -9999);
      assert.match(info["coordinateSystem"].wkt, /COMPD|COMPOUND/);
      const reimporte = await importer(`test-e71-retour-${suffixe}`, {}, tif.chemin);
      const valeurs = async (id: string) => {
        const { rows: [f] } = await c.query("SELECT cle_stockage FROM geodata_terrain_fichiers WHERE terrain_version_id=$1 AND role='original'", [id]);
        const image = await (await fromFile(stockage.chemin(f.cle_stockage))).getImage();
        return { origine: image.getOrigin(), pas: image.getResolution(), largeur: image.getWidth(), v: (await image.readRasters())[0] as Float32Array };
      };
      const [initial, retour] = [await valeurs(versionId), await valeurs(reimporte)];
      assert.deepEqual(retour.pas.slice(0, 2), initial.pas.slice(0, 2));
      // La fenêtre demandée déborde du terrain : le bord ajouté est « sans donnée », les cellules ne bougent pas.
      const [dx, dy] = [0, 1].map((a) => (initial.origine[a]! - retour.origine[a]!) / initial.pas[a]!) as [number, number];
      assert.ok(Number.isInteger(dx) && Number.isInteger(dy) && dx >= 0 && dy >= 0, `décalage ${dx}, ${dy}`);
      const place = (i: number) => (Math.floor(i / initial.largeur) + dy) * retour.largeur + (i % initial.largeur) + dx;
      ecart("GeoTIFF du terrain", "altitudes, cellule par cellule", Math.max(...initial.v.map((v, i) => Math.abs(v - retour.v[place(i)]!))), 0, "m");
      const lues = (v: Float32Array) => v.filter((x) => x !== -9999).length;
      assert.equal(lues(retour.v), lues(initial.v), "aucune altitude ajoutée au bord");
      const vertical = async (id: string) => (await c.query("SELECT reference_verticale FROM geodata_terrain_versions WHERE id=$1", [id])).rows[0].reference_verticale;
      assert.equal((await vertical(reimporte)).code, (await vertical(versionId)).code);

      // Courbes : GeoJSON remis par « Importer », comparé dans PostGIS aux courbes calculées.
      const geojson = await exporter("courbes-geojson");
      const eq = geojson.equidistance!;
      const imp = await client("/imports", { requestId: `e71-${randomUUID()}`, nomFichier: "courbes.geojson", contenu: geojson.octets.toString("utf8") });
      assert.equal(imp.json["etat"], "valide", imp.octets.toString());
      const conf = await client(`/imports/${imp.json["id"]}/confirmer`, { titre: "Courbes E71" });
      assert.equal(conf.status, 201, conf.octets.toString());
      const { rows: comparees } = await c.query(`SELECT t.altitude, (o.proprietes->>'altitude')::float8 AS lue, ST_HausdorffDistance(ST_Transform(t.geom,2056), ST_Transform(o.geom,2056)) AS d
        FROM geodata_terrain_courbes t LEFT JOIN geodata_objets o ON o.couche_id=$2 AND (o.proprietes->>'altitude')::float8 = t.altitude
        WHERE t.terrain_version_id=$1 AND t.equidistance=$3 ORDER BY t.altitude`, [versionId, conf.json["coucheId"], eq]);
      assert.ok(comparees.length >= 3 && comparees.every((r) => r.lue === r.altitude), "chaque altitude revient");
      ecart("GeoJSON des courbes", "tracés contre PostGIS", Math.max(...comparees.map((r) => Number(r.d))) * 1000, 1, "mm");

      // DXF des courbes : GDAL et la Planche, en mètres, dans le repère du terrain, à leur altitude.
      const dxf = await exporter("courbes-dxf");
      const entites = lireParGdal(dxf.chemin);
      const planche = lireTraceColle(dxf.octets.toString("utf8"));
      assert.deepEqual([planche?.unite, planche?.refuses, planche?.traces.length], ["m", 0, entites.length]);
      const lignes = entites.map((e) => ({ type: "LineString", coordinates: (e.geometry.type === "Polygon" ? e.geometry.coordinates[0] : e.geometry.coordinates) as [number, number, number][] }));
      const { rows: [mesure] } = await c.query(`WITH f AS (SELECT ST_SetSRID(ST_GeomFromGeoJSON(g),2056) AS g FROM jsonb_array_elements($2::jsonb) g),
          b AS (SELECT altitude, ST_Transform(geom,2056) AS g FROM geodata_terrain_courbes WHERE terrain_version_id=$1 AND equidistance=$3),
          s AS (SELECT (SELECT min(ST_Distance(p.geom, b.g)) FROM b WHERE b.altitude = ST_Z(p.geom)) AS d FROM f, ST_DumpPoints(f.g) p)
        SELECT max(d) AS ecart, count(*) FILTER (WHERE d IS NULL)::int AS sans, (SELECT sum(ST_Length(ST_Force2D(g))) FROM f) AS lu, (SELECT sum(ST_Length(g)) FROM b) AS base FROM s`,
      [versionId, JSON.stringify(lignes), eq]);
      assert.equal(mesure.sans, 0, "chaque sommet est à l'altitude d'une courbe calculée");
      ecart("DXF des courbes", "longueur totale contre PostGIS", Math.abs(mesure.lu - mesure.base) * 1000, 1, "mm");
      ecart("DXF des courbes", "sommets contre PostGIS", Number(mesure.ecart) * 1000, 1, "mm");

      // Un terrain dont l'export est refusé le dit, pour les trois formats.
      const interdit = await importer(`test-e71-refus-${suffixe}`, { export: "refuse" });
      for (const format of ["geotiff", "courbes-geojson", "courbes-dxf"]) {
        const r = await client("/terrain/exports", { versionId: interdit, format, emprise });
        assert.equal(r.status, 403, r.octets.toString());
        assert.match(r.json["message"], /^Usage « export » refusé pour /);
      }
    });
  } finally {
    c.release();
    if (avant === undefined) delete process.env["GEODATA_TERRAIN_DIR"]; else process.env["GEODATA_TERRAIN_DIR"] = avant;
    await rm(racine, { recursive: true, force: true });
  }
}

async function refus(pool: Pool) {
  await contexte(pool, (_appel, j) => avecServeur(j.a, async (client) => {
    const { chemin, couches } = await diagrammeTemoin(pool, j, client, { ...DROITS_IMPORT_PERSONNEL, export: "refuse" });
    for (const corps of [{ format: "svg" }, { format: "pdf" }, { format: "dxf" }, { format: "glb", espacementM: 0 }]) {
      const r = await client(chemin, corps);
      assert.deepEqual([r.status, r.json["etat"], r.json["fichier"]], [201, "refuse", null], corps.format);
      assert.deepEqual(r.json["refus"].map((x: { coucheId: string }) => x.coucheId), couches);
      for (const x of r.json["refus"]) assert.match(x.motif, /refusé par les conditions de la source/);
    }
  }));
}

/** Plan de zone : le contour et son trou relus par l'import SVG de la Planche, à l'échelle de la barre (50 unités). */
async function planDeZone(pool: Pool) {
  const zone = { id: "e71", revision: 1, geometrie: { type: "Polygon", coordinates: PARCELLE } };
  const svg = svgPlanZone(zone, "Plan E71", "rectangle", { zoneId: zone.id, revision: 1, coucheId: "c", versionId: "v", attribution: "Témoin E71", licence: "Licence E71", decisionExportId: "d", exportAutorise: true });
  const contour = /<path d="[^"]+"\/>/.exec(svg!.slice(svg!.indexOf('id="zone"')))![0];
  const lu = lireTraceColle(`<svg xmlns="http://www.w3.org/2000/svg">${contour}</svg>`);
  assert.ok(lu?.type === "svg" && lu.refuses === 0 && lu.traces.length === 2);
  const m = diagrammeZone(zone)!.barreMetres / 50;
  ecart("SVG du plan de zone", "distances contre le terrain", await ecartDistances(pool, lu.traces.flatMap((t) => t.points.map((p): Point => [p.x * m, p.y * m])), PARCELLE.flatMap((a) => a.slice(0, -1))) * 100, 0.5, "%");
}

/** Tableau de bord : point-virgule, accents, guillemets, retour à la ligne et valeur absente relus par GDAL. */
async function tableau() {
  const dossier = await mkdtemp(join(tmpdir(), "fadi-e71-"));
  try {
    const fichier = join(dossier, "tableau.csv");
    await writeFile(fichier, versCsv(["Zone", "Valeur", "Note"], [["Médina ; nord", 12.75, 'dit "ancienne"'], ["Côte\nsud", null, "a,b"], ["Est", -4.8, null]]));
    assert.deepEqual(lireParGdal(fichier).map((e) => [e.properties["Zone"], e.properties["Valeur"], e.properties["Note"]]),
      [["Médina ; nord", "12.75", 'dit "ancienne"'], ["Côte\nsud", "", "a,b"], ["Est", "-4.8", ""]]);
  } finally { await rm(dossier, { recursive: true, force: true }); }
}

export const scenariosAllersRetours: Scenario[] = [
  { nom: "diagramme : SVG, PDF et DXF relus, distances contre PostGIS", executer: diagrammeVectoriel },
  { nom: "diagramme : GLB relu, sommets contre PostGIS", executer: diagramme3d },
  { nom: "terrain : GeoTIFF, courbes GeoJSON et DXF exportés, relus et remis dans GeoData ; export refusé dit pour chacun", executer: terrain },
  { nom: "plan de zone : SVG relu, distances contre PostGIS", executer: planDeZone },
  { nom: "tableau de bord : CSV relu, valeurs et absences", executer: tableau },
  { nom: "diagramme dont une source refuse l'export : le motif est dit pour chaque format, sans fichier", executer: refus },
];
