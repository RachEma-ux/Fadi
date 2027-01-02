/**
 * Terrain haute résolution, lot TER-04 (Issue #381) — services numériques contre PostgreSQL/PostGIS (suite DB-3), par
 * l'API réelle : catalogue, altitude au point, profil avec couture entre deux jeux, statistiques dans une zone trouée,
 * accès non autorisés, tuiles, courbes, exports (CRS, datum, valeurs conservés), publication et retour arrière.
 * Jeux synthétiques « test seulement » ; GDAL exigé (travailleur, exports).
 */
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { createHash } from "node:crypto";
import { placerContexte, type DemandePlacement } from "../lib/geodata/contexte-3d.js";
import { execFileSync } from "node:child_process";
import { copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fromFile } from "geotiff";
import { assemblerLectureSite, constituerEnveloppeSite, constituerReferenceSite, lireDroits, MOTIFS_ECHEC_EXPORT, validerDeclarationTerrain, validerGeoJSON, verifierRecuSurface } from "@parcours/geodata-model";
import { createApp } from "../app.js";
import { pool } from "../db/client.js";
import { resetTestDatabase } from "../testing/guarded-test-pool.js";
import { empreinteFichier, StockageTerrain } from "../lib/geodata/terrain/stockage.js";
import { importerTerrain } from "../lib/geodata/terrain/import.js";
import { deciderRevue, traiterVersion } from "../lib/geodata/terrain/traitement.js";
import { invaliderCaches, publierVersion } from "../lib/geodata/terrain/services.js";
import { BAIL_EXPORT_MS, reconcilierExports, traiterUnExport } from "../lib/geodata/terrain/exports.js";
import { ecrireFixture, ficheSynthetique, type OptionsFixture } from "../lib/geodata/terrain/fixtures-synthetiques.js";
import { analysesDeLaZone } from "../lib/geodata/producteurs/index.js";
import { courbes, MOTIFS_TERRAIN, pentes, topographie } from "../lib/geodata/producteurs/relief.js";
import { archiverCatalogue } from "../lib/geodata/catalogue-reference.js";
import { newId } from "../lib/ids.js";
import { inscrire } from "../test-helpers/inscription.js";

const app = createApp();
const API = "/geodata/api/terrain";
const PASSWORD = "correct-horse-battery";
let racine: string;
let stockage: StockageTerrain;
let pub: string;

beforeEach(async () => {
  await resetTestDatabase(pool, ["projects", "sessions", "users"]);
  racine = mkdtempSync(join(tmpdir(), "fadi-terrain-api-"));
  stockage = new StockageTerrain(racine);
  await stockage.preparer();
  process.env["GEODATA_TERRAIN_DIR"] = racine;
  delete process.env["GEODATA_TERRAIN_ENABLED"];
  invaliderCaches();
  pub = newId("usr");
  await pool.query("INSERT INTO users (id, email, password_hash) VALUES ($1, 'publication@example.test', 'x')", [pub]);
  await pool.query("INSERT INTO geodata_roles (user_id, role) VALUES ($1, 'responsable-publication')", [pub]);
});
afterEach(() => { rmSync(racine, { recursive: true, force: true }); delete process.env["GEODATA_TERRAIN_DIR"]; });
afterAll(async () => { await pool.end(); });

async function compte(email: string, role?: string) {
  const client = request.agent(app);
  const r = await inscrire(client, email, PASSWORD);
  expect(r.status).toBe(201);
  if (role) await pool.query("INSERT INTO geodata_roles (user_id, role) VALUES ($1, $2)", [r.body.id, role]);
  return client;
}

/** Version synthétique importée, traitée, acceptée et (par défaut) publiée. */
async function jeu(cle: string, f: OptionsFixture, o: { publier?: boolean; fiche?: Record<string, unknown> } = {}): Promise<string> {
  const nom = `${cle}.tif`;
  ecrireFixture(stockage.cheminDepot(nom), f);
  const d = validerDeclarationTerrain(ficheSynthetique({ cle, fichier: { nom, format: "GeoTIFF" }, pasNatif: { valeur: f.pas ?? 0.25, unite: "m" }, ...o.fiche }));
  if (!d.ok) throw new Error(d.erreurs.join("; "));
  const c = await pool.connect();
  try {
    const r = await importerTerrain(c, stockage, d.declaration, { deposePar: null, quotaOctets: 1e10 });
    expect(r.etat).toBe("traitement");
    await traiterVersion(c, stockage, r.versionId);
    await deciderRevue(c, r.versionId, "accepte", "Jeu synthétique de test accepté", pub);
    if (o.publier !== false) await publierVersion(c, r.versionId, pub, "Publication du jeu synthétique de test");
    return r.versionId;
  } finally { c.release(); }
}

/** (x, y) EPSG:2056 → (lon, lat) par PostGIS (même opération que le service). */
async function lonLat(x: number, y: number): Promise<[number, number]> {
  const [r] = (await pool.query<{ lon: number; lat: number }>("SELECT ST_X(p) AS lon, ST_Y(p) AS lat FROM (SELECT ST_Transform(ST_SetSRID(ST_MakePoint($1, $2), 2056), 4326) AS p) s", [x, y])).rows;
  return [r!.lon, r!.lat];
}

// A : plan z = 500 + 0,5 × colonne, pas 0,25 m, 80 × 60 cellules, de x = 2 662 500 à 2 662 520 (y 1 210 485 → 1 210 500).
const A: OptionsFixture = { largeur: 80, hauteur: 60, pas: 0.25, valeur: (c) => 500 + 0.5 * c };
// B : plan plus grossier (1 m) qui recouvre A sur 10 m et se prolonge à l'est jusqu'à x = 2 662 560.
const B: OptionsFixture = { largeur: 50, hauteur: 15, pas: 1, origine: [2662510, 1210500], valeur: (c) => 600 + c };
const zA = (x: number) => 500 + 0.5 * ((x - 2662500) / 0.25 - 0.5);
/** Lecture binaire d'une réponse (MVT, GeoTIFF) par supertest. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const binaire = (res: any, cb: (e: Error | null, b: unknown) => void) => { const b: Buffer[] = []; res.on("data", (x: Buffer) => b.push(x)); res.on("end", () => cb(null, Buffer.concat(b))); };

describe("services numériques du terrain (TER-04)", () => {
  it("accès : sans session 401 ; drapeau de retour arrière ; version non publiée jamais révélée", async () => {
    expect((await request(app).get(`${API}/jeux`)).status).toBe(401);
    const u = await compte("lecteur@example.test");
    const nonPubliee = await jeu("test-non-publie", A, { publier: false });
    expect((await u.get(`${API}/tuiles/${nonPubliee}/altitude/18/0/0`)).status).toBe(404);
    expect((await u.get(`${API}/jeux`)).body.jeux).toEqual([]);
    process.env["GEODATA_TERRAIN_ENABLED"] = "false";
    expect((await u.get(`${API}/jeux`)).status).toBe(404);
  });

  it("catalogue et altitude au point : valeur exacte sur le plan, source complète ; hors couverture « indisponible »", async () => {
    const u = await compte("lecteur@example.test");
    const a = await jeu("test-a", A);
    const jeux = (await u.get(`${API}/jeux`)).body.jeux;
    expect(jeux).toHaveLength(1);
    expect(jeux[0]).toMatchObject({ versionId: a, produit: "MNT", etiquette: "Données synthétiques — test seulement", unite: "m", qualite: { etat: "non-evaluee" } });
    expect(jeux[0].referenceVerticale).toMatchObject({ statut: "declaree", code: "EPSG:5728" });
    expect(jeux[0].couverture.type).toBe("MultiPolygon");
    // Interface (TER-05) : plage de la légende verrouillée (celle des tuiles sans portée), équidistances minimale et calculées.
    const [pmin, pmax] = jeux[0].plageAltitude as [number, number];
    expect(pmin).toBeGreaterThanOrEqual(499.9);
    expect(pmax).toBeLessThanOrEqual(539.6);
    expect(pmin).toBeLessThan(pmax);
    expect(jeux[0].courbes.equidistanceMinimale).toBeGreaterThan(0);
    expect(jeux[0].courbes.calculees.length).toBeGreaterThan(0);
    expect(jeux[0].courbes.calculees.every((e: number) => e >= jeux[0].courbes.equidistanceMinimale - 1e-9 || e > 0)).toBe(true);
    const [lon, lat] = await lonLat(2662507.3, 1210492.1);
    const p = (await u.get(`${API}/point`).query({ lon, lat })).body;
    expect(p.disponible).toBe(true);
    // Aller-retour EPSG:2056 → WGS 84 → EPSG:2056 par PROJ : écart de l'ordre du millimètre (pente 2 m/m ici).
    expect(Math.abs(p.altitude - zA(2662507.3))).toBeLessThan(0.005);
    expect(p.echantillonnage).toBe("bilineaire");
    expect(p.source).toMatchObject({ versionId: a, pas: { metres: 0.25 }, attribution: "Fixture de test Fadi" });
    // GEO-242 : descente vers l'ouest de la grille, azimut donné depuis le nord géographique (contrôle indépendant par PostGIS).
    const [attendu] = (await pool.query<{ az: number }>(
      `SELECT degrees(ST_Azimuth(a::geography, b::geography)) AS az FROM (SELECT ST_Transform(ST_SetSRID(ST_MakePoint(2662507.3, 1210492.1), 2056), 4326) AS a, ST_Transform(ST_SetSRID(ST_MakePoint(2662407.3, 1210492.1), 2056), 4326) AS b) t`)).rows;
    expect(attendu!.az).toBeGreaterThan(270.3);
    expect(p.orientation.azimut).toBeCloseTo(attendu!.az, 1);
    expect(p.orientation.pente).toBeCloseTo((Math.atan(2) * 180) / Math.PI, 1);
    // À moins d'une cellule du bord : l'altitude existe, l'orientation n'est pas complétée.
    const [lonB, latB] = await lonLat(2662500.2, 1210492);
    expect((await u.get(`${API}/point`).query({ lon: lonB, lat: latB })).body).toMatchObject({ disponible: true, orientation: null });
    const [lon2, lat2] = await lonLat(2662800, 1210492);
    expect((await u.get(`${API}/point`).query({ lon: lon2, lat: lat2 })).body).toMatchObject({ disponible: false, altitude: null, etat: "hors-couverture", absence: "hors-emprise" });
    expect((await u.get(`${API}/point`).query({ lon, lat, produit: "MNS" })).body.disponible).toBe(false);
    expect((await u.get(`${API}/point`).query({ lon: 500, lat })).status).toBe(400);
  });

  it("point : une source plus fine sans valeur au point n'écarte pas une source plus grossière d'une autre référence qui le couvre", async () => {
    const u = await compte("lecteur@example.test");
    const fine = await jeu("test-fine-trouee", { ...A, valeur: (c) => (c < 40 ? -9999 : 500 + 0.5 * c) });
    const grossiere = await jeu("test-grossiere", { largeur: 30, hauteur: 20, pas: 1, origine: [2662495, 1210502], valeur: () => 321 }, {
      fiche: { referenceVerticale: { statut: "declaree", code: "EPSG:3855", libelle: "Autre référence fictive de test", origine: "documentation", source: "fixture de test" } },
    });
    const [lon, lat] = await lonLat(2662503.1, 1210492.1);
    const p = (await u.get(`${API}/point`).query({ lon, lat })).body;
    expect(p.disponible).toBe(true);
    expect(p.source.versionId).toBe(grossiere);
    expect(p.altitude).toBe(321);
    expect(p.source.referenceVerticale.code).toBe("EPSG:3855");
    const [lon2, lat2] = await lonLat(2662515.1, 1210492.1);
    expect((await u.get(`${API}/point`).query({ lon: lon2, lat: lat2 })).body.source.versionId).toBe(fine);
  });

  it("O50 : une cellule vide dans la grille est « sans donnée », un point au-delà est « hors de l'emprise », au point et au profil", async () => {
    const u = await compte("lecteur@example.test");
    // Colonnes 0 à 39 vides : la couverture valide commence à x = 2 662 510, la grille à x = 2 662 500.
    const id = await jeu("test-trouee", { ...A, valeur: (c) => (c < 40 ? -9999 : 500 + 0.5 * c) });
    const lire = async (x: number) => { const [lon, lat] = await lonLat(x, 1210492.1); return (await u.get(`${API}/point`).query({ lon, lat })).body; };
    expect(await lire(2662503)).toMatchObject({ disponible: false, altitude: null, absence: "sans-donnee" });
    expect(await lire(2662495)).toMatchObject({ disponible: false, altitude: null, absence: "hors-emprise" });
    const { body } = await u.post(`${API}/profil`).send({ ligne: await Promise.all([lonLat(2662495, 1210492.1), lonLat(2662518, 1210492.1)]), pas: 1 }).expect(200);
    const a = (d: number) => body.points.find((p: { chainage: number }) => p.chainage === d);
    expect(a(2)).toMatchObject({ altitude: null, absence: "hors-emprise" });
    expect(a(8)).toMatchObject({ altitude: null, absence: "sans-donnee" });
    expect(a(20)).toMatchObject({ source: id });
    expect(a(20)).not.toHaveProperty("absence");
  });

  it("profil : couture entre deux jeux marquée, le plus fin d'abord, lacune hors couverture, points interpolés signalés", async () => {
    const u = await compte("lecteur@example.test");
    const a = await jeu("test-a", A);
    const b = await jeu("test-b", B);
    const debut = await lonLat(2662505, 1210492.5);
    const fin = await lonLat(2662580, 1210492.5);
    const r = await u.post(`${API}/profil`).send({ ligne: [debut, fin], pas: 1 });
    expect(r.status).toBe(200);
    const p = r.body;
    expect(p.recu).toBeUndefined();
    expect(p.transitions.map((t: { de: string | null; vers: string | null }) => [t.de, t.vers])).toEqual([[a, b], [b, null]]);
    expect(p.transitions[0].chainage).toBeGreaterThan(14);
    expect(p.transitions[0].chainage).toBeLessThan(16);
    expect(p.lacunes).toHaveLength(1);
    expect(p.lacunes[0].fin).toBeCloseTo(75, 2);
    const pa = p.points.find((x: { chainage: number }) => x.chainage === 2);
    expect(pa.source).toBe(a);
    expect(pa.altitude).toBeCloseTo(zA(2662507), 2);
    expect(p.sources.map((s: { versionId: string }) => s.versionId)).toEqual([a, b]);
    expect((await u.post(`${API}/profil`).send({ ligne: [debut, fin], pas: 0.0001 })).status).toBe(400);
  });

  it("K1 : empreinte locale, grille relue hors cache, refus après retrait", async () => {
    const u = await compte("terrain-k1@example.test");
    const versionId = await jeu("test-k1", A);
    const [lon,lat] = await lonLat(2662510,1210492);
    const maintenant = new Date();
    const lecture = assemblerLectureSite({ entree: { nature: "point", repere: "geographic", crs: "EPSG:4326",
      point: { lon,lat }, rayonM: 4 }, maintenant, unites: null, fiche: null, services: null, terrain: null, prix: null });
    const resultat = constituerEnveloppeSite(constituerReferenceSite(lecture,[],maintenant));
    if (!resultat.ok) throw new Error(resultat.erreur);
    const catalogue = (await u.get(API + "/jeux?produit=MNT")).body.jeux;
    const source = catalogue.find((s: {versionId: string}) => s.versionId === versionId);
    expect(source.empreinte).toMatch(/^[0-9a-f]{64}$/);
    expect(source).not.toHaveProperty("cle_stockage");
    const terrain = { versionId, empreinte: source.empreinte, produit: "MNT", systemeVertical: "EPSG:5728" };
    const donnees = { site: resultat.enveloppe, nord: 0, zero: 0, terrain };
    const lire = () => u.post(API + "/k1").send(donnees);
    const r = await lire();
    expect(r.status).toBe(200);
    expect(r.body.contrat.terrain.profils[0][0]).not.toHaveProperty("altitude");
    expect(r.body.recu.profils[0][0].altitude).toEqual(expect.any(Number));
    expect(r.body.recu.empreinteSite).toBe(resultat.enveloppe.empreinte);
    await pool.query("UPDATE geodata_terrain_versions SET etat = 'retire' WHERE id = $1", [versionId]);
    expect((await lire()).status).toBe(404);
  });

  it("profil imposé : le reçu ne cite que les lectures du dérivé demandé, y compris zéro", async () => {
    const u = await compte("profil-recu@example.test");
    await jeu("test-recu-fine", A);
    const versionId = await jeu("test-recu-grossiere", { ...B, valeur: () => 0 });
    const { empreinte } = (await pool.query<{ empreinte: string }>(
      "SELECT empreinte FROM geodata_terrain_fichiers WHERE terrain_version_id = $1 AND role = 'derive' AND nature = 'altitude'",
      [versionId])).rows[0]!;
    const ligne = await Promise.all([lonLat(2662505, 1210492), lonLat(2662518, 1210492)]);
    const envoyer = (options: object) => u.post(`${API}/profil`).send({ ligne, pas: 0.5, ...options });
    const { body } = await envoyer({ versionId, empreinte }).expect(200);
    expect(body.sources.map((s: { versionId: string }) => s.versionId)).toEqual([versionId]);
    expect(body.points[0]).toMatchObject({ altitude: null, source: null });
    expect(body.lacunes).toHaveLength(1);
    expect(body.recu).toMatchObject({ versionId, empreinte, droits: { calcul: "autorise", consultation: "autorise" } });
    expect(body.recu.echantillons).toEqual(body.points.filter((p: { altitude: number | null }) => p.altitude !== null));
    expect(body.recu.echantillons[0]).toMatchObject({ altitude: 0, source: versionId, interpolee: true });
    await envoyer({ versionId }).expect(400);
    await envoyer({ empreinte }).expect(400);
    await envoyer({ versionId, empreinte: "incorrecte" }).expect(400);
    await envoyer({ versionId: "absente", empreinte }).expect(404);
    await envoyer({ versionId, empreinte: "0".repeat(64) }).expect(409);
    await envoyer({ versionId, empreinte, produit: "MNS" }).expect(409);
    // Ligne entièrement hors du dérivé demandé : une lecture faite, toute en lacunes, au reçu vide ; l'autre jeu n'est pas lu.
    const { body: hors } = await envoyer({ versionId, empreinte, ligne: [ligne[0], await lonLat(2662508, 1210492)] }).expect(200);
    expect(hors.points.every((p: { altitude: number | null }) => p.altitude === null)).toBe(true);
    expect(hors.recu).toMatchObject({ versionId, empreinte, echantillons: [] });
  });

  it("statistiques dans le polygone réel : le trou est exclu ; couverture partielle mesurée", async () => {
    const u = await compte("lecteur@example.test");
    await jeu("test-a", A);
    const anneau = async (pts: [number, number][]) => Promise.all(pts.map(([x, y]) => lonLat(x, y)));
    const ext = await anneau([[2662502, 1210487], [2662518, 1210487], [2662518, 1210498], [2662502, 1210498], [2662502, 1210487]]);
    const trou = await anneau([[2662506, 1210490], [2662510, 1210490], [2662510, 1210494], [2662506, 1210494], [2662506, 1210490]]);
    const plein = (await u.post(`${API}/statistiques`).send({ zone: { type: "Polygon", coordinates: [ext] } })).body;
    const troue = (await u.post(`${API}/statistiques`).send({ zone: { type: "Polygon", coordinates: [ext, trou] } })).body;
    expect(plein.statistiques.cellulesValides).toBeGreaterThan(troue.statistiques.cellulesValides);
    expect(plein.statistiques.cellulesValides - troue.statistiques.cellulesValides).toBeGreaterThan(240);
    expect(plein.statistiques.cellulesValides - troue.statistiques.cellulesValides).toBeLessThan(272);
    expect(plein.couvertureValide).toBeGreaterThan(0.98);
    expect(plein.statistiques.min).toBeGreaterThanOrEqual(zA(2662502) - 0.25);
    const deborde = await anneau([[2662510, 1210487], [2662530, 1210487], [2662530, 1210498], [2662510, 1210498], [2662510, 1210487]]);
    const partielle = (await u.post(`${API}/statistiques`).send({ zone: { type: "Polygon", coordinates: [deborde] } })).body;
    expect(partielle.couvertureValide).toBeGreaterThan(0.45);
    expect(partielle.couvertureValide).toBeLessThan(0.55);
    const loin = await anneau([[2663000, 1211000], [2663010, 1211000], [2663010, 1211010], [2663000, 1211000]]);
    expect((await u.post(`${API}/statistiques`).send({ zone: { type: "Polygon", coordinates: [loin] } })).body.indisponible).toBe(true);
  });

  it("tuiles et courbes : PNG privé, transparent hors couverture ; droit « tuiles » refusé → 403 ; équidistance sous le seuil → 422", async () => {
    const u = await compte("lecteur@example.test");
    const a = await jeu("test-a", A);
    const [lon, lat] = await lonLat(2662510, 1210492);
    const z = 20, n = 2 ** z;
    const x = Math.floor(((lon + 180) / 360) * n), y = Math.floor(((1 - Math.log(Math.tan((lat * Math.PI) / 180) + 1 / Math.cos((lat * Math.PI) / 180)) / Math.PI) / 2) * n);
    for (const style of ["altitude", "pente", "orientation", "ombrage"]) {
      const t = await u.get(`${API}/tuiles/${a}/${style}/${z}/${x}/${y}.png`).buffer(true);
      expect(t.status).toBe(200);
      expect(t.headers["content-type"]).toBe("image/png");
      expect(t.headers["cache-control"]).toMatch(/^private/);
      expect(t.body.length).toBeGreaterThan(400);
    }
    // Seuil au-dessus de la pente du plan (63,4°) : tout le jeu passe sans orientation ; un seuil illisible est refusé.
    const o = async (q: string) => u.get(`${API}/tuiles/${a}/orientation/${z}/${x}/${y}.png${q}`).buffer(true);
    const libre = (await o("")).body as Buffer, seuil = (await o("?pente-min=70")).body as Buffer;
    expect(libre.equals(seuil)).toBe(false);
    expect(libre.equals((await o("?pente-min=60")).body as Buffer)).toBe(true);
    expect((await o("?pente-min=120")).status).toBe(400);
    expect((await u.get(`${API}/tuiles/${a}/eau/${z}/${x}/${y}`)).status).toBe(400);
    // GEO-055 : bandes choisies par la personne ; une seule bande peint tout le plan de sa couleur ; adresse mal formée refusée.
    const alt = async (q: string) => u.get(`${API}/tuiles/${a}/altitude/${z}/${x}/${y}.png${q}`).buffer(true);
    const degrade = (await alt("")).body as Buffer, bandes = (await alt("?bandes=510,520~1b5e20,fdd835,b71c1c")).body as Buffer;
    expect(degrade.equals(bandes)).toBe(false);
    expect(bandes.equals((await alt("?bandes=510,520~1b5e20,fdd835,0000ff")).body as Buffer)).toBe(false);
    expect((await alt("?bandes=520,510~1b5e20,fdd835,b71c1c")).status).toBe(400);
    expect((await alt("?bandes=510~1b5e20")).status).toBe(400);
    // Image du relief : jugée sur le droit d'export de la version, jamais sur la carte.
    expect((await u.post(`${API}/versions/${a}/image`)).body).toMatchObject({ versionId: a, attribution: "Fixture de test Fadi — Données synthétiques — test seulement" });
    const courbes = await u.get(`${API}/courbes/${a}/${z - 4}/${x >> 4}/${y >> 4}.pbf`).buffer(true).parse(binaire);
    expect(courbes.status).toBe(200);
    expect(courbes.body.length).toBeGreaterThan(0);
    const refuse = await u.get(`${API}/courbes/${a}/${z}/${x}/${y}`).query({ equidistance: 1 });
    expect(refuse.status).toBe(422);
    expect(refuse.body.message).toMatch(/ne permet pas moins de 10 m/);
    const b = await jeu("test-sans-tuiles", { ...A, origine: [2663000, 1210500] }, { fiche: { droits: { ...ficheSynthetique()["droits"] as object, tuiles: "refuse" } } });
    expect((await u.get(`${API}/tuiles/${b}/altitude/${z}/${x}/${y}`)).status).toBe(403);
    expect((await u.post(`${API}/versions/${b}/image`)).status).toBe(403);
    const e = await jeu("test-sans-export", { ...A, origine: [2664000, 1210500] }, { fiche: { droits: { ...ficheSynthetique()["droits"] as object, export: "refuse" } } });
    expect((await u.post(`${API}/versions/${e}/image`)).status).toBe(403);
    expect((await u.post(`${API}/versions/inconnue/image`)).status).toBe(404);
  });

  it("GEO-245 : MNT et MNS comparés au point, sur une zone et en tuile ; référence différente ou non déclarée → rien de calculé", async () => {
    const u = await compte("lecteur@example.test");
    const mnt = await jeu("test-a", A);
    const mns = await jeu("test-mns", { ...A, valeur: (c) => 500 + 0.5 * c + (c < 20 ? -1 : 8) }, { fiche: { produit: "MNS" } });
    const [lon, lat] = await lonLat(2662515, 1210492), [lonB, latB] = await lonLat(2662502, 1210492), [lonH, latH] = await lonLat(2662530, 1210492);
    const c = `${API}/comparaison/${mnt}/${mns}`;
    const point = async (lo: number, la: number, base = c) => (await u.get(`${base}/point`).query({ lon: lo, lat: la })).body;
    expect((await point(lon, lat)).hauteur).toBeCloseTo(8, 1);
    expect((await point(lonB, latB)).hauteur).toBeCloseTo(-1, 1);
    expect(await point(lonH, latH)).toMatchObject({ comparable: true, mnt: null, mns: null, hauteur: null });
    const z = { ouest: lonB, est: lon, sud: latB - 0.00002, nord: latB + 0.00002 };
    const zone = (await u.get(c).query(z)).body;
    expect(zone).toMatchObject({ comparable: true, pas: 0.25, sources: { mnt: { versionId: mnt }, mns: { versionId: mns } } });
    expect(zone.bilan.comparees).toBe(zone.bilan.cellules);
    expect(zone.bilan.max).toBeCloseTo(8, 1);
    expect(zone.bilan.sousLeSol).toBeGreaterThan(0);
    // Trop grande : un motif, jamais un pas plus grossier.
    expect((await u.get(c).query({ ouest: lon - 0.5, est: lon + 0.5, sud: lat - 0.5, nord: lat + 0.5 })).body).toMatchObject({ bilan: null, motif: "zone-trop-grande" });
    const t = 2 ** 20, x = Math.floor(((lon + 180) / 360) * t), y = Math.floor(((1 - Math.log(Math.tan((lat * Math.PI) / 180) + 1 / Math.cos((lat * Math.PI) / 180)) / Math.PI) / 2) * t);
    const tuile = await u.get(`${c}/tuiles/20/${x}/${y}.png`).buffer(true);
    expect(tuile.status).toBe(200);
    expect(tuile.headers["cache-control"]).toMatch(/^private/);
    expect(tuile.body.length).toBeGreaterThan(400);
    // Un MNS n'est jamais lu comme un MNT ; sans session, rien.
    expect((await u.get(`${API}/comparaison/${mns}/${mnt}/point`).query({ lon, lat })).status).toBe(400);
    expect((await request(app).get(c).query(z)).status).toBe(401);
    const autre = await jeu("test-mns-autre", { ...A, valeur: (k) => 508 + 0.5 * k }, { fiche: { produit: "MNS", referenceVerticale: { statut: "declaree", code: "EPSG:3855", libelle: "Autre référence fictive de test", origine: "documentation", source: "fixture de test" } } });
    const refus = `${API}/comparaison/${mnt}/${autre}`;
    expect(await point(lon, lat, refus)).toMatchObject({ comparable: false, refus: "references-differentes" });
    expect((await u.get(refus).query(z)).body).toMatchObject({ comparable: false, refus: "references-differentes" });
    expect((await u.get(`${refus}/tuiles/20/${x}/${y}`)).status).toBe(422);
  });

  it("exports : GeoTIFF de l'original (repère composé, datum, valeurs conservés), courbes GeoJSON et DXF ; autre compte 404 ; droit inconnu 403", async () => {
    const u = await compte("lecteur@example.test");
    const autre = await compte("autre@example.test");
    const a = await jeu("test-a", { ...A, valeur: (c) => 500 + 5 * c });
    const sw = await lonLat(2662503, 1210488), ne = await lonLat(2662517, 1210497);
    const emprise = [sw[0], sw[1], ne[0], ne[1]];
    const demande = await u.post(`${API}/exports`).send({ versionId: a, format: "geotiff", emprise });
    expect(demande.status).toBe(202);
    // Même demande renvoyée avant la préparation, deux fois à la fois : la même tâche, jamais une seconde.
    const renvois = await Promise.all([1, 2].map(() => u.post(`${API}/exports`).send({ versionId: a, format: "geotiff", emprise })));
    expect(renvois.map((r) => [r.status, r.body.id])).toEqual([[202, demande.body.id], [202, demande.body.id]]);
    const geojson = await u.post(`${API}/exports`).send({ versionId: a, format: "courbes-geojson", emprise, equidistance: 20 });
    const dxf = await u.post(`${API}/exports`).send({ versionId: a, format: "courbes-dxf", emprise });
    expect([geojson.status, dxf.status]).toEqual([202, 202]);
    expect((await u.post(`${API}/exports`).send({ versionId: a, format: "courbes-dxf", emprise, equidistance: 2 })).status).toBe(422);
    expect((await u.get(`${API}/exports/${demande.body.id}/fichier`)).status).toBe(409);
    const c = await pool.connect();
    try { while (await traiterUnExport(c, stockage)); } finally { c.release(); }
    expect((await autre.get(`${API}/exports/${demande.body.id}`)).status).toBe(404);
    const etat = (await u.get(`${API}/exports/${demande.body.id}`)).body;
    expect(etat.etat).toBe("pret");
    const fichier = await u.get(`${API}/exports/${demande.body.id}/fichier`).buffer(true).parse(binaire);
    expect(fichier.status).toBe(200);
    const chemin = join(racine, "export.tif");
    writeFileSync(chemin, fichier.body as Buffer);
    const info = JSON.parse(execFileSync("gdalinfo", ["-json", chemin]).toString());
    expect(info.coordinateSystem.wkt).toMatch(/CH1903\+ \/ LV95/);
    expect(info.coordinateSystem.wkt).toMatch(/VERT_CS|VERTCRS/);
    expect(info.metadata[""]["FADI_REFERENCE_VERTICALE"]).toMatch(/EPSG:5728/);
    expect(info.metadata[""]["FADI_ATTRIBUTION"]).toBe("Fixture de test Fadi");
    expect(info.bands[0].noDataValue).toBe(-9999);
    // Valeurs identiques à l'original sur la fenêtre : colonne c → 500 + 5 c.
    const t = await fromFile(chemin);
    const im = await t.getImage();
    const [ox] = im.getOrigin() as [number, number];
    const [vals] = (await im.readRasters({ samples: [0] })) as unknown as [Float32Array];
    const c0 = Math.round((ox - 2662500) / 0.25);
    for (let col = 0; col < im.getWidth(); col++) expect(vals[col]).toBe(500 + 5 * (c0 + col));
    await t.close?.();
    const g = JSON.parse((await u.get(`${API}/exports/${geojson.body.id}/fichier`).buffer(true)).text);
    expect(g.fadi).toMatchObject({ equidistance: 20, unite: "m", attribution: "Fixture de test Fadi" });
    expect(g.features.every((f: { properties: { altitude: number } }) => f.properties.altitude % 20 === 0)).toBe(true);
    const d = ((await u.get(`${API}/exports/${dxf.body.id}/fichier`).buffer(true).parse(binaire)).body as Buffer).toString("utf8");
    expect(d).toMatch(/Repere horizontal : EPSG:2056/);
    expect(d).toMatch(/Equidistance : 10 m/);
    // Liste des siens, avec l'emprise ramenée au relief ; rien d'un autre compte.
    const liste = await u.get(`${API}/exports`);
    expect(liste.body.exports.map((e: { id: string }) => e.id).sort()).toEqual([demande.body.id, geojson.body.id, dxf.body.id].sort());
    expect(liste.body.exports[0]).toMatchObject({ etat: "pret", motif: null, emprise: expect.any(Array), titre: expect.any(String) });
    expect((await autre.get(`${API}/exports`)).body.exports).toEqual([]);
    expect((await u.post(`${API}/exports`).send({ versionId: a, format: "geotiff", emprise: [0, 0, 1, 1] })).body.error).toBe("hors_relief");
    const b = await jeu("test-export-inconnu", { ...A, origine: [2663000, 1210500] }, { fiche: { droits: { ...ficheSynthetique()["droits"] as object, export: "inconnu" } } });
    expect((await u.post(`${API}/exports`).send({ versionId: b, format: "geotiff", emprise })).status).toBe(403);
  });

  it("exports : source revalidée au téléchargement ; version remplacée restituable, version retirée → 403 journalisé", async () => {
    // Les droits déclarés d'une version sont figés (déclencheur geodata_terrain_version_controle) : seul son état change
    // après publication. La restitution revalide la source servie et les usages, comme demanderExport.
    const u = await compte("lecteur@example.test");
    const a = await jeu("test-export-droits", { ...A, origine: [2664000, 1210500], valeur: (c) => 400 + c });
    const sw = await lonLat(2664003, 1210488), ne = await lonLat(2664017, 1210497);
    const emprise = [sw[0], sw[1], ne[0], ne[1]];
    const demande = await u.post(`${API}/exports`).send({ versionId: a, format: "geotiff", emprise });
    expect(demande.status).toBe(202);
    const c = await pool.connect();
    try { while (await traiterUnExport(c, stockage)); } finally { c.release(); }
    const fichier = `${API}/exports/${demande.body.id}/fichier`;
    expect((await u.get(fichier)).status).toBe(200);
    const enAttente = await u.post(`${API}/exports`).send({ versionId: a, format: "courbes-geojson", emprise });
    expect(enAttente.status).toBe(202);
    // Version remplacée par une publication plus récente : version immuable, mêmes droits, toujours restituable.
    await pool.query("UPDATE geodata_terrain_versions SET etat = 'remplace' WHERE id = $1", [a]);
    expect((await u.get(fichier)).status).toBe(200);
    // Source retirée : plus servie, téléchargement refusé avec son motif.
    await pool.query("UPDATE geodata_terrain_versions SET etat = 'retire' WHERE id = $1", [a]);
    const retiree = await u.get(fichier);
    expect([retiree.status, retiree.body.error]).toEqual([403, "source_indisponible"]);
    // Demandé avant le retrait, pris après : rien n'est fabriqué, et le motif dit quoi faire (GWS-409).
    const c2 = await pool.connect();
    try { while (await traiterUnExport(c2, stockage)); } finally { c2.release(); }
    expect((await u.get(`${API}/exports/${enAttente.body.id}`)).body).toMatchObject({ etat: "echec", motif: MOTIFS_ECHEC_EXPORT["relief-retire"] });
    const { rows } = await pool.query<{ resultat: string; motif: string | null }>(
      "SELECT resultat, details->>'motif' AS motif FROM geodata_journal WHERE action = 'terrain.export.telechargement' AND ressource = $1 ORDER BY id", [demande.body.id]);
    expect(rows.map((r) => [r.resultat, r.motif ?? null])).toEqual([["succes", null], ["succes", null], ["refus", "source_indisponible"]]);
  });

  it("exports (B6d) : restaure la référence et les octets de la prise publiée, sous les mêmes droits et échéance", async () => {
    const demandeur = await compte("restauration-export@example.test");
    const tiers = await compte("autre-export@example.test");
    const versionId = await jeu("test-export-restauration", A);
    const sw = await lonLat(2662503, 1210488), ne = await lonLat(2662517, 1210497);
    const demande = await demandeur.post(`${API}/exports`).send({ versionId, format: "courbes-geojson", emprise: [...sw, ...ne], equidistance: 20 });
    expect(demande.status).toBe(202);
    const id = demande.body.id as string;
    const ressource = `${API}/exports/${id}`;
    const telechargement = `${ressource}/fichier`;

    // Une prise antérieure a déjà été comptée. Le travailleur produit et publie réellement la suivante.
    await pool.query("UPDATE geodata_terrain_exports SET tentatives = 1 WHERE id = $1", [id]);
    const c = await pool.connect();
    try { expect(await traiterUnExport(c, stockage)).toBe(true); } finally { c.release(); }
    const lireLigne = () => pool.query<{
      ligne: string; etat: string; cle: string; taille: number; empreinte: string; echeance: string;
      tentatives: number; bail_jeton: string | null; bail_expire_le: Date | null;
    }>(`SELECT to_jsonb(e)::text AS ligne, etat, cle_stockage AS cle, taille::float8 AS taille, empreinte,
             expire_le::text AS echeance, tentatives, bail_jeton, bail_expire_le
        FROM geodata_terrain_exports e WHERE id = $1`, [id]);
    const { rows: [exporte] } = await lireLigne();
    expect(exporte).toMatchObject({ etat: "pret", tentatives: 2, bail_jeton: null, bail_expire_le: null });
    const { cle, taille, empreinte, echeance, ligne } = exporte!;
    expect(cle.startsWith(`exports/${id}/2/`)).toBe(true);
    const integrite = { taille, empreinte };
    const original = stockage.chemin(cle);

    const dossierSauvegarde = join(racine, "sauvegarde-export");
    mkdirSync(dossierSauvegarde);
    const manifeste = join(dossierSauvegarde, "export.json");
    const sauvegarde = join(dossierSauvegarde, "courbes.geojson");
    writeFileSync(manifeste, ligne);
    copyFileSync(original, sauvegarde);
    expect(await empreinteFichier(sauvegarde)).toEqual(integrite);
    expect((await pool.query("DELETE FROM geodata_terrain_exports WHERE id = $1", [id])).rowCount).toBe(1);
    rmSync(original);
    expect(existsSync(original)).toBe(false);
    expect((await demandeur.get(ressource)).status).toBe(404);

    const restaure = new StockageTerrain(join(racine, "volume-restaure"));
    await restaure.preparer();
    const destination = restaure.chemin(cle);
    const anciennePrise = restaure.chemin(cle.replace(`exports/${id}/2/`, `exports/${id}/1/`));
    mkdirSync(dirname(anciennePrise), { recursive: true });
    writeFileSync(anciennePrise, "{}\n");
    // Contrôle du témoin de restauration sur volume jetable. La route de téléchargement ne recalcule pas le SHA.
    const restaurer = async (archive: string) => {
      const copie = await empreinteFichier(archive);
      if (copie.taille !== taille || copie.empreinte !== empreinte) throw new Error("Archive export altérée.");
      mkdirSync(dirname(destination), { recursive: true });
      copyFileSync(archive, destination);
      expect(await empreinteFichier(destination)).toEqual(integrite);
      const ligneSauvegardee = readFileSync(manifeste, "utf8");
      const r = await pool.query(`INSERT INTO geodata_terrain_exports
        SELECT * FROM jsonb_populate_record(NULL::geodata_terrain_exports, $1::jsonb)`, [ligneSauvegardee]);
      expect(r.rowCount).toBe(1);
    };

    await expect(restaurer(join(dossierSauvegarde, "absent.geojson"))).rejects.toMatchObject({ code: "ENOENT" });
    const altere = join(dossierSauvegarde, "altere.geojson");
    const octets = readFileSync(sauvegarde);
    const corrompus = Buffer.from(octets);
    corrompus.writeUInt8(corrompus.readUInt8(0) ^ 1, 0);
    writeFileSync(altere, corrompus);
    await expect(restaurer(altere)).rejects.toThrow("Archive export altérée.");
    expect(existsSync(destination)).toBe(false);
    expect((await lireLigne()).rowCount).toBe(0);

    await restaurer(sauvegarde);
    expect((await lireLigne()).rows[0]?.ligne).toBe(ligne);
    const relecture = await pool.connect();
    try { expect(await reconcilierExports(relecture, restaure)).toBe(0); } finally { relecture.release(); }
    expect(await empreinteFichier(destination)).toEqual(integrite);

    process.env["GEODATA_TERRAIN_DIR"] = restaure.racine;
    try {
      expect((await demandeur.get(ressource)).body).toMatchObject({ etat: "pret", versionId, taille, empreinte });
      expect((await tiers.get(ressource)).status).toBe(404);
      expect((await tiers.get(telechargement)).status).toBe(404);
      const fichier = await demandeur.get(telechargement).buffer(true).parse(binaire);
      expect(fichier.status).toBe(200);
      expect(fichier.headers["cache-control"]).toBe("private, no-store");
      expect(fichier.body).toEqual(octets);

      await pool.query("UPDATE geodata_terrain_exports SET expire_le = now() - interval '1 second' WHERE id = $1", [id]);
      const expire = await demandeur.get(telechargement);
      expect([expire.status, expire.body.error]).toEqual([410, "expire"]);
      expect(await empreinteFichier(destination)).toEqual(integrite);
      await pool.query("UPDATE geodata_terrain_exports SET expire_le = $2 WHERE id = $1", [id, echeance]);
      await pool.query("UPDATE geodata_terrain_versions SET etat = 'retire' WHERE id = $1", [versionId]);
      const retire = await demandeur.get(telechargement);
      expect([retire.status, retire.body.error]).toEqual([403, "source_indisponible"]);
      const { rows } = await pool.query("SELECT resultat, details->>'motif' AS motif FROM geodata_journal WHERE action = 'terrain.export.telechargement' AND ressource = $1 ORDER BY id", [id]);
      expect(rows).toEqual([{ resultat: "succes", motif: null }, { resultat: "refus", motif: "source_indisponible" }]);
    } finally {
      process.env["GEODATA_TERRAIN_DIR"] = racine;
    }
  });

  it("exports (B6d) : au redémarrage, conserve le prêt et le bail actif, reprend le bail échu et nettoie l’orphelin", async () => {
    const demandeur = await compte("reprise-terrain@example.test");
    const tiers = await compte("tiers-reprise-terrain@example.test");
    const versionId = await jeu("test-export-redemarrage", A);
    const sw = await lonLat(2662503, 1210488), ne = await lonLat(2662517, 1210497);
    // Même demande par un autre compte : répétée par la même personne, elle rendrait la tâche encore en attente.
    const autre = await compte("autre-reprise-terrain@example.test");
    const demander = async (par = demandeur): Promise<string> => {
      const r = await par.post(`${API}/exports`).send({ versionId, format: "courbes-geojson", emprise: [...sw, ...ne], equidistance: 20 });
      expect(r.status).toBe(202);
      return r.body.id as string;
    };
    const lire = async (id: string) => (await pool.query<{
      ligne: string; etat: string; cle: string | null; taille: number | null; empreinte: string | null;
      echeance: string; duree_secondes: number | null; tentatives: number; bail_jeton: string | null; bail_expire_le: string | null;
    }>(`SELECT to_jsonb(e)::text AS ligne, etat, cle_stockage AS cle, taille::float8 AS taille, empreinte, expire_le::text AS echeance,
               extract(epoch FROM expire_le - pret_le)::float8 AS duree_secondes, tentatives, bail_jeton, bail_expire_le::text
          FROM geodata_terrain_exports e WHERE id = $1`, [id])).rows[0];

    const pret = await demander();
    const avantArret = await pool.connect();
    let pidAvant: number;
    try {
      pidAvant = (await avantArret.query<{ pid: number }>("SELECT pg_backend_pid() AS pid")).rows[0]!.pid;
      expect(await traiterUnExport(avantArret, stockage)).toBe(true);
    } finally {
      // La garde DB-3 détruit la connexion en la rendant. L'argument explicite aussi l'arrêt pour pg.
      avantArret.release(true);
    }

    const pretAvant = await lire(pret);
    expect(pretAvant).toMatchObject({ etat: "pret", tentatives: 1, bail_jeton: null, bail_expire_le: null, duree_secondes: 24 * 3600 });
    const clePrete = pretAvant!.cle!;
    expect(clePrete.startsWith(`exports/${pret}/1/`)).toBe(true);
    const integritePrete = await empreinteFichier(stockage.chemin(clePrete));
    expect(integritePrete).toEqual({ taille: pretAvant!.taille, empreinte: pretAvant!.empreinte });
    const octetsPrets = readFileSync(stockage.chemin(clePrete));

    const actif = await demander(autre), echu = await demander();
    const bailSecondes = BAIL_EXPORT_MS / 1000;
    for (const [id, secondes] of [[actif, bailSecondes], [echu, -bailSecondes]] as const) {
      expect((await pool.query(`UPDATE geodata_terrain_exports SET tentatives = 1, bail_jeton = $2,
        bail_expire_le = now() + make_interval(secs => $3::float8) WHERE id = $1`, [id, `prise:${id}`, secondes])).rowCount).toBe(1);
    }
    const actifAvant = await lire(actif);
    expect(actifAvant).toMatchObject({ etat: "en_attente", tentatives: 1, bail_jeton: `prise:${actif}` });
    expect(await lire(echu)).toMatchObject({ etat: "en_attente", tentatives: 1, bail_jeton: `prise:${echu}` });
    const orphelin = newId("gdte");
    const partiel = (id: string) => `exports/${id}/1/partiel.geojson`;
    for (const id of [actif, echu, orphelin]) {
      const fichier = stockage.chemin(partiel(id));
      mkdirSync(dirname(fichier), { recursive: true });
      writeFileSync(fichier, "{");
    }
    expect(await lire(orphelin)).toBeUndefined();

    const restaure = new StockageTerrain(join(racine, "volume-redemarre"));
    await restaure.preparer();
    cpSync(join(racine, "exports"), join(restaure.racine, "exports"), { recursive: true });
    expect((await restaure.repertoiresExports()).sort()).toEqual([pret, actif, echu, orphelin].sort());
    const fichierActif = restaure.chemin(partiel(actif));
    const octetsActifs = readFileSync(fichierActif);

    const reprise = await pool.connect();
    try {
      expect((await reprise.query<{ pid: number }>("SELECT pg_backend_pid() AS pid")).rows[0]!.pid).not.toBe(pidAvant);
      expect(await reconcilierExports(reprise, restaure)).toBe(2);
      expect((await restaure.repertoiresExports()).sort()).toEqual([pret, actif].sort());
      expect(await lire(echu)).toMatchObject({ etat: "en_attente", tentatives: 1, cle: null, bail_jeton: null, bail_expire_le: null });
      expect(await lire(orphelin)).toBeUndefined();
      expect(await reconcilierExports(reprise, restaure)).toBe(0);

      expect(await traiterUnExport(reprise, restaure, { dureeHeures: 6 })).toBe(true);
      expect(await traiterUnExport(reprise, restaure, { dureeHeures: 6 })).toBe(false);
      expect(await reconcilierExports(reprise, restaure)).toBe(0);
    } finally { reprise.release(); }

    expect((await lire(pret))?.ligne).toBe(pretAvant!.ligne);
    expect(await empreinteFichier(restaure.chemin(clePrete))).toEqual(integritePrete);
    expect(readFileSync(restaure.chemin(clePrete))).toEqual(octetsPrets);
    expect((await lire(actif))?.ligne).toBe(actifAvant!.ligne);
    expect(readFileSync(fichierActif)).toEqual(octetsActifs);

    const refait = await lire(echu);
    expect(refait).toMatchObject({ etat: "pret", tentatives: 2, bail_jeton: null, bail_expire_le: null, duree_secondes: 6 * 3600, ...integritePrete });
    expect(refait!.cle!.startsWith(`exports/${echu}/2/`)).toBe(true);
    expect(await restaure.entreesExport(echu)).toEqual(["2"]);
    expect(await empreinteFichier(restaure.chemin(refait!.cle!))).toEqual(integritePrete);

    process.env["GEODATA_TERRAIN_DIR"] = restaure.racine;
    try {
      for (const id of [pret, echu]) {
        const chemin = `${API}/exports/${id}`;
        const statut = await demandeur.get(chemin);
        expect(statut.status).toBe(200);
        const echeanceAttendue = (id === pret ? pretAvant : refait)!.echeance;
        expect(statut.body).toMatchObject({ etat: "pret", versionId, ...integritePrete, expireLe: new Date(echeanceAttendue).toISOString() });
        expect((await tiers.get(chemin)).status).toBe(404);
        expect((await tiers.get(`${chemin}/fichier`)).status).toBe(404);
        const fichier = await demandeur.get(`${chemin}/fichier`).buffer(true).parse(binaire);
        expect(fichier.status).toBe(200);
        expect(fichier.headers["cache-control"]).toBe("private, no-store");
        expect(fichier.body).toEqual(octetsPrets);
      }
      expect((await autre.get(`${API}/exports/${actif}/fichier`)).status).toBe(409);
    } finally { process.env["GEODATA_TERRAIN_DIR"] = racine; }
  });

  it("exports (B5) : prise sous bail, écriture finale dont l'accusé se perd, relecture, plafond de prises ; aucune transaction pendant la préparation", async () => {
    const u = await compte("lecteur@example.test");
    const autre = await compte("autre@example.test");
    const a = await jeu("test-a", A);
    const sw = await lonLat(2662503, 1210488), ne = await lonLat(2662517, 1210497);
    const emprise = [sw[0], sw[1], ne[0], ne[1]];
    const demander = async () => (await u.post(`${API}/exports`).send({ versionId: a, format: "courbes-geojson", emprise, equidistance: 20 })).body.id as string;
    const perte = () => Object.assign(new Error("Connection terminated unexpectedly"), { code: "57P01" });
    // Client dont l'écriture finale (« prêt ») est exécutée ou non, puis « perdue » : l'erreur arrive comme une coupure.
    // Enveloppe simple, pas un Proxy : le client de la base de test a une propriété `query` figée (invariant de Proxy).
    // « erreur » : l'instruction n'est pas envoyée et une erreur qui n'est pas une perte de connexion remonte.
    const envelopper = (c: import("pg").PoolClient, avant: (texte: string) => Promise<"suite" | "perdu-apres" | "perdu" | "erreur">, erreur: () => Error = perte) => ({
      query: async (texte: unknown, ...reste: unknown[]) => {
        const passer = () => (c.query as (...x: unknown[]) => Promise<unknown>).call(c, texte, ...reste);
        const choix = typeof texte === "string" ? await avant(texte) : "suite";
        if (choix === "suite") return passer();
        if (choix === "erreur") throw Object.assign(new Error("erreur inattendue"), { code: "XX000" });
        if (choix === "perdu-apres") await passer();
        throw erreur();
      },
    }) as unknown as import("pg").PoolClient;
    const coupeALaFin = (c: import("pg").PoolClient, ecritureFaite: boolean) =>
      envelopper(c, async (texte) => (texte.includes("SET etat = 'pret'") ? (ecritureFaite ? "perdu-apres" : "perdu") : "suite"));
    const ligne = async (id: string) => (await pool.query("SELECT etat, tentatives, bail_jeton, bail_expire_le > now() AS bail_actif, motif_echec FROM geodata_terrain_exports WHERE id = $1", [id])).rows[0];
    const c = await pool.connect();
    try {
      // 1. Écriture « prêt » faite, accusé perdu : export prêt, fichier gardé, la relecture ne l'efface pas.
      const reussi = await demander();
      await expect(traiterUnExport(coupeALaFin(c, true), stockage)).rejects.toThrow(/Connection terminated/);
      expect(await ligne(reussi)).toMatchObject({ etat: "pret", tentatives: 1, bail_jeton: null });
      expect(await reconcilierExports(c, stockage)).toBe(0);
      const f = await u.get(`${API}/exports/${reussi}/fichier`).buffer(true);
      expect(f.status).toBe(200);
      expect(JSON.parse(f.text).fadi).toMatchObject({ equidistance: 20 });
      expect((await autre.get(`${API}/exports/${reussi}/fichier`)).status).toBe(404);
      // 2. Écriture non faite, accusé perdu : export en attente sous bail ; ni repris ni effacé tant que le bail court.
      const interrompu = await demander();
      await expect(traiterUnExport(coupeALaFin(c, false), stockage)).rejects.toThrow(/Connection terminated/);
      expect(await ligne(interrompu)).toMatchObject({ etat: "en_attente", tentatives: 1, bail_actif: true });
      expect(await traiterUnExport(c, stockage)).toBe(false);
      expect(await reconcilierExports(c, stockage)).toBe(0);
      expect(existsSync(join(racine, "exports", interrompu))).toBe(true);
      // Bail échu (travailleur jugé arrêté) : la relecture efface les octets, la prise suivante refait l'export.
      await pool.query("UPDATE geodata_terrain_exports SET bail_expire_le = now() - interval '1 second' WHERE id = $1", [interrompu]);
      expect(await reconcilierExports(c, stockage)).toBe(1);
      expect(existsSync(join(racine, "exports", interrompu))).toBe(false);
      expect(await traiterUnExport(c, stockage)).toBe(true);
      expect(await ligne(interrompu)).toMatchObject({ etat: "pret", tentatives: 2, bail_jeton: null });
      // Idempotence : refait après interruption, le fichier est identique à celui d'une prise sans incident.
      const [e1, e2] = (await pool.query("SELECT empreinte FROM geodata_terrain_exports WHERE id = ANY($1) ORDER BY cree_le", [[reussi, interrompu]])).rows.map((l) => l.empreinte);
      expect(e2).toBe(e1);
      // 3. Plafond : un export pris trois fois sans issue est abandonné à la prise suivante, motif consigné.
      const tombe = await demander();
      await pool.query("UPDATE geodata_terrain_exports SET tentatives = 3, bail_expire_le = now() - interval '1 second', bail_jeton = 'ancien' WHERE id = $1", [tombe]);
      expect(await traiterUnExport(c, stockage)).toBe(true);
      expect(await ligne(tombe)).toMatchObject({ etat: "echec", tentatives: 3, bail_jeton: null });
      expect((await ligne(tombe)).motif_echec).toMatch(/Abandonné après 3 prises interrompues/);
      // 4. Aucune transaction ouverte pendant la préparation : la ligne reste modifiable par une autre connexion.
      const libre = await demander();
      const autreConnexion = await pool.connect();
      try {
        const prise = traiterUnExport(envelopper(c, async (texte) => {
          if (texte.includes("SET etat = 'pret'")) {
            // Pendant la préparation : une écriture concurrente sur la ligne n'attend aucun verrou.
            await autreConnexion.query("SET lock_timeout = '1s'");
            await autreConnexion.query("UPDATE geodata_terrain_exports SET motif_echec = NULL WHERE id = $1", [libre]);
          }
          return "suite";
        }), stockage);
        expect(await prise).toBe(true);
      } finally { autreConnexion.release(); }
      expect((await ligne(libre)).etat).toBe("pret");
      // 5. Écriture « prêt » faite puis 08007 (issue inconnue, revue de Dot) : traité comme une perte de connexion,
      // octets gardés, la relecture ne les efface pas.
      const inconnu = await demander();
      await expect(traiterUnExport(envelopper(c, async (texte) => (texte.includes("SET etat = 'pret'") ? "perdu-apres" : "suite"),
        () => Object.assign(new Error("transaction resolution unknown"), { code: "08007" })), stockage)).rejects.toThrow(/resolution unknown/);
      expect(await ligne(inconnu)).toMatchObject({ etat: "pret", bail_jeton: null });
      expect(await reconcilierExports(c, stockage)).toBe(0);
      expect((await u.get(`${API}/exports/${inconnu}/fichier`)).status).toBe(200);
      // 6. Course entre deux travailleurs (revue de Dot sur #753) : le bail du premier expire pendant sa préparation, un
      // second reprend l'export et le termine ; le premier échoue ensuite (erreur hors connexion). Il n'efface que le
      // répertoire de sa prise et n'écrit pas l'échec (jeton repris) : l'export reste « prêt », avec son fichier.
      const course = await demander();
      const c2 = await pool.connect();
      try {
        let repris = false;
        const premier = envelopper(c, async (texte) => {
          if (repris || !texte.includes("geodata_terrain_versions")) return "suite";
          repris = true;
          await pool.query("UPDATE geodata_terrain_exports SET bail_expire_le = now() - interval '1 second' WHERE id = $1", [course]);
          expect(await traiterUnExport(c2, stockage)).toBe(true);
          return "erreur";
        });
        expect(await traiterUnExport(premier, stockage)).toBe(true);
      } finally { c2.release(); }
      expect(await ligne(course)).toMatchObject({ etat: "pret", tentatives: 2, motif_echec: null });
      expect(existsSync(join(racine, "exports", course, "1"))).toBe(false);
      const fc = await u.get(`${API}/exports/${course}/fichier`).buffer(true);
      expect(fc.status).toBe(200);
      expect(JSON.parse(fc.text).fadi).toMatchObject({ equidistance: 20 });
      // 7. Bail expiré pendant la préparation et relecture entre-temps (revue de Dot sur #753, 8f8d165c) : la relecture
      // reprend l'export (jeton remplacé) avant d'effacer ses octets ; la finalisation de l'ancien détenteur est refusée,
      // l'export reste « en attente » (jamais « prêt » sans fichier), puis la prise suivante le refait.
      const revoque = await demander();
      const c3 = await pool.connect();
      try {
        const ancien = envelopper(c, async (texte) => {
          if (!texte.includes("SET etat = 'pret'")) return "suite";
          await pool.query("UPDATE geodata_terrain_exports SET bail_expire_le = now() - interval '1 second' WHERE id = $1", [revoque]);
          expect(await reconcilierExports(c3, stockage)).toBeGreaterThanOrEqual(1);
          expect(existsSync(join(racine, "exports", revoque))).toBe(false);
          return "suite";
        });
        expect(await traiterUnExport(ancien, stockage)).toBe(true);
      } finally { c3.release(); }
      expect(await ligne(revoque)).toMatchObject({ etat: "en_attente", tentatives: 1, bail_jeton: null });
      expect(existsSync(join(racine, "exports", revoque))).toBe(false);
      expect(await traiterUnExport(c, stockage)).toBe(true);
      expect(await ligne(revoque)).toMatchObject({ etat: "pret", tentatives: 2, bail_jeton: null });
      expect((await u.get(`${API}/exports/${revoque}/fichier`)).status).toBe(200);
      // 8. Bail court de la relecture expiré pendant l'effacement (revue de Codex A sur #753, ccfddf88) : une prise
      // suivante termine l'export entre-temps ; la génération figée à la reprise protège sa tentative, l'export reste
      // « prêt » avec son fichier.
      const generation = await demander();
      await pool.query("UPDATE geodata_terrain_exports SET tentatives = 1, bail_expire_le = now() - interval '1 second', bail_jeton = 'ancien' WHERE id = $1", [generation]);
      mkdirSync(join(racine, "exports", generation, "1"), { recursive: true });
      writeFileSync(join(racine, "exports", generation, "1", "partiel.geojson"), "{");
      const c4 = await pool.connect();
      try {
        let suivante = false;
        const pendantEffacement = Object.assign(Object.create(Object.getPrototypeOf(stockage) as object) as typeof stockage, stockage, {
          entreesExport: async (id: string) => {
            if (id === generation && !suivante) {
              suivante = true;
              await pool.query("UPDATE geodata_terrain_exports SET bail_expire_le = now() - interval '1 second' WHERE id = $1", [generation]);
              expect(await traiterUnExport(c4, stockage)).toBe(true);
            }
            return stockage.entreesExport(id);
          },
        });
        await reconcilierExports(c, pendantEffacement);
        expect(suivante).toBe(true);
      } finally { c4.release(); }
      expect(await ligne(generation)).toMatchObject({ etat: "pret", tentatives: 2, bail_jeton: null });
      expect(existsSync(join(racine, "exports", generation, "1"))).toBe(false);
      expect(existsSync(join(racine, "exports", generation, "2"))).toBe(true);
      expect((await u.get(`${API}/exports/${generation}/fichier`)).status).toBe(200);
    } finally { c.release(); }
  });

  it("publication et retour arrière : la nouvelle version remplace l'ancienne, l'ancienne se republie ; rôle exigé", async () => {
    const u = await compte("lecteur@example.test");
    const resp = await compte("resp@example.test", "responsable-publication");
    const v1 = await jeu("test-a", A);
    const v2 = await jeu("test-a", { ...A, valeur: (c) => 700 + 0.5 * c }, { publier: false });
    expect((await u.post(`${API}/versions/${v2}/publier`).send({ motif: "Tentative sans le rôle requis" })).status).toBe(403);
    const p2 = await resp.post(`${API}/versions/${v2}/publier`).send({ motif: "Nouvelle version du jeu de test" });
    expect(p2.body).toEqual({ publiee: v2, remplacee: v1 });
    const [lon, lat] = await lonLat(2662507.3, 1210492.1);
    expect((await u.get(`${API}/point`).query({ lon, lat })).body.source.versionId).toBe(v2);
    const retour = await resp.post(`${API}/versions/${v1}/publier`).send({ motif: "Retour arrière vers la version précédente" });
    expect(retour.body).toEqual({ publiee: v1, remplacee: v2 });
    const pt = (await u.get(`${API}/point`).query({ lon, lat })).body;
    expect(pt.source.versionId).toBe(v1);
    expect(Math.abs(pt.altitude - zA(2662507.3))).toBeLessThan(0.005);
    const etats = (await pool.query("SELECT id, etat FROM geodata_terrain_versions WHERE cle = 'test-a' ORDER BY depose_le")).rows;
    expect(etats).toEqual([{ id: v1, etat: "publie" }, { id: v2, etat: "remplace" }]);
    expect((await pool.query("SELECT count(*)::int AS n FROM geodata_terrain_fichiers WHERE role = 'original'")).rows[0].n).toBe(2);
  });
  it("B7-1 : liste d'administration, puis retrait définitif et motivé ; rien n'est effacé, rien n'est publié à la place", async () => {
    const u = await compte("lecteur-b7@example.test");
    const resp = await compte("resp-b7@example.test", "responsable-publication");
    const v1 = await jeu("test-b7", A);
    const v2 = await jeu("test-b7", { ...A, valeur: (c) => 700 + 0.5 * c }, { publier: false });
    expect((await u.get(`${API}/administration/versions`)).status).toBe(403);
    expect((await u.post(`${API}/versions/${v1}/retirer`).send({ motif: "Tentative sans le rôle requis" })).status).toBe(403);
    const lire = async () => new Map(((await resp.get(`${API}/administration/versions`)).body.reliefs as { id: string; etat: string; remplacera: boolean; motifRetrait: string | null; utilisation: unknown }[]).map((r) => [r.id, r]));
    const avant = await lire();
    expect(avant.get(v1)).toMatchObject({ etat: "publie", remplacera: false, utilisation: { cartes: null, diagrammes: 0 } });
    expect(avant.get(v2)).toMatchObject({ etat: "accepte", remplacera: true });
    expect((await resp.post(`${API}/versions/${v2}/retirer`).send({ motif: "Version jamais publiée" })).status).toBe(409);
    expect((await resp.post(`${API}/versions/${v1}/retirer`).send({ motif: "court" })).status).toBe(400);
    expect((await resp.post(`${API}/versions/${v1}/retirer`).send({ motif: "Droits retirés par le producteur" })).status).toBe(200);
    const apres = await lire();
    expect(apres.get(v1)).toMatchObject({ etat: "retire", motifRetrait: "Droits retirés par le producteur" });
    expect(apres.get(v2)).toMatchObject({ etat: "accepte", remplacera: false });
    expect((await resp.post(`${API}/versions/${v1}/publier`).send({ motif: "Tentative de republication" })).status).toBe(409);
    expect(JSON.stringify((await u.get(`${API}/jeux`)).body)).not.toContain(v1);
    expect((await pool.query("SELECT count(*)::int AS n FROM geodata_terrain_fichiers WHERE terrain_version_id = $1", [v1])).rows[0].n).toBeGreaterThan(0);
    expect((await pool.query("SELECT details->>'motif' AS motif FROM geodata_journal WHERE action = 'terrain.retrait' AND ressource = $1", [v1])).rows).toEqual([{ motif: "Droits retirés par le producteur" }]);
  });

  it("E70 : un MNT mondial stocké reste consultable sans prouver les fiches de relief", async () => {
    const id = await jeu("test-mondial-stocke", { ...A, pas: 30 }, {
      fiche: { niveau: "mondial", synthetique: false, demonstration: false, etiquette: null, titre: "MNT mondial stocké (fixture de test)" },
    });
    const coins = await Promise.all(([[2662560, 1210260], [2662800, 1210260], [2662800, 1210440], [2662560, 1210440]] as const)
      .map(([x, y]) => lonLat(x, y)));
    const anneaux = [[...coins, coins[0]!]];
    const zone = { id: "z", revision: 1, anneaux, geo: JSON.stringify({ type: "Polygon", coordinates: anneaux }) };
    const [lon, lat] = await lonLat(2662650, 1210350);
    const u = await compte("mondial-stocke@example.test");
    const point = await u.get(`${API}/point`).query({ lon, lat, produit: "MNT" });
    expect(point.status).toBe(200);
    expect(point.body).toMatchObject({ disponible: true, source: { versionId: id, niveau: "mondial", acces: "local" } });
    const fiches = await analysesDeLaZone({ ex: pool, stockage, zone, osm: { lire: async () => [] } }, [topographie, pentes, courbes]);
    expect(fiches).toHaveLength(3);
    for (const fiche of fiches) {
      expect(fiche.rubriques).toMatchObject([{ etat: "non évalué", valeur: null, motif: MOTIFS_TERRAIN.relief }]);
    }
  });

  it("fiches du catalogue : une petite zone entièrement dans un relief à grand pas est couverte à 100 %, une zone à cheval en partie", async () => {
    await jeu("test-grand-pas", { largeur: 40, hauteur: 30, pas: 3, valeur: (c) => 500 + c },
      { fiche: { synthetique: false, demonstration: false, etiquette: null, precisionDeclaree: { texte: "0,1 m", verticaleM: 0.1, source: "Essai du relief" } } });
    const { rows: [e] } = await pool.query<{ x: number; y: number }>(`SELECT ST_XMin(g) AS x, ST_YMin(g) AS y FROM (SELECT ST_Transform(geom, 2056) AS g FROM geodata_terrain_couvertures) t`);
    const lue = async (decalage: number, cote = 5) => {
      const x = e!.x + 30 + decalage, y = e!.y + 30;
      const coins = await Promise.all(([[x, y], [x + cote, y], [x + cote, y + cote], [x, y + cote]] as const).map(([a, b]) => lonLat(a, b)));
      const anneaux = [[...coins, coins[0]!]], zone = { id: "z", revision: 1, anneaux, geo: JSON.stringify({ type: "Polygon", coordinates: anneaux }) };
      const [t] = await analysesDeLaZone({ ex: pool, stockage, zone, osm: { lire: async () => [] } }, [topographie]);
      return t!.rubriques;
    };
    const part = async (decalage: number) => (await lue(decalage)).find((r) => r.id === "part-couverte")?.valeur;
    expect(await part(0)).toBe(100);
    expect(await part(-32.5)).toBeCloseTo(50, 0);
    // Un carré de 0,5 m au coin d'une cellule de 3 m n'en contient pas le centre : la fiche dit pourquoi elle ne mesure rien.
    expect((await lue(0.1, 0.5)).map((r) => r.motif)).toEqual(["La zone est plus petite que le pas du relief : aucune cellule n’a son centre dans la zone."]);
  });

  it("fiches du catalogue : relief, courbes et pentes de la zone exacte ; un jeu étiqueté ou un droit absent les ferme", async () => {
    await archiverCatalogue(pool, readFileSync(new URL("../../../../docs/workstreams/moteur-3d/GDE-L09-0-SOURCES.tsv", import.meta.url)));
    const u = await compte("catalogue@example.test"), autre = await compte("autre@example.test");
    // Plan incliné de 0,5 m par mètre : pente connue, 26,565 degrés. Zone de 8 m par 8 m, dans la couverture.
    const plan: OptionsFixture = { largeur: 80, hauteur: 60, pas: 0.25, valeur: (c) => 500 + 0.125 * c };
    const coins = await Promise.all(([[2662505, 1210488], [2662513, 1210488], [2662513, 1210496], [2662505, 1210496]] as const).map(([x, y]) => lonLat(x, y)));
    const espace = (await u.get("/geodata/api/espace")).body.espace.id as string;
    await pool.query(`INSERT INTO geodata_zones (id, espace_id, nature, nom, provenance, geom)
      VALUES ('zon_fiches', $1, 'zone', 'Zone', 'dessin', ST_SetSRID(ST_GeomFromGeoJSON($2), 4326))`, [espace, JSON.stringify({ type: "Polygon", coordinates: [[...coins, coins[0]]] })]);
    const fiches = async (client = u, revision = 1) => {
      const r = await client.post("/geodata/api/catalogue-thematique").send({ definition: null, selection: { zoneId: "zon_fiches", revision, carte: null } });
      expect(r.status).toBe(200);
      const familles = r.body.familles as { famille: string; disponible: boolean; motif?: string; analyse?: { rubriques: { id: string; valeur: number | string | null; sources: { version: string }[] }[] } }[];
      return Object.fromEntries(["topographie", "courbes de niveau", "pentes"].map((nom) => [nom, familles.find((f) => f.famille === nom)!]));
    };
    const fermees = async (motif: string, ...a: Parameters<typeof fiches>) => {
      for (const f of Object.values(await fiches(...a))) expect(f).toMatchObject({ disponible: false, motif });
    };
    const AUCUN = "Aucun relief publié et autorisé ne couvre cette zone.";
    await jeu("test-etiquete", plan);
    await fermees(AUCUN);
    const reel = { synthetique: false, demonstration: false, etiquette: null };
    await jeu("test-sans-calcul", plan, { fiche: { ...reel, droits: lireDroits({ consultation: "autorise" }) } });
    await fermees(AUCUN);
    const id = await jeu("test-reel", plan, { fiche: { ...reel, precisionDeclaree: { texte: "0,1 m", verticaleM: 0.1, source: "Essai du relief" } } });
    const lues = await fiches();
    const valeur = (nom: string, r: string) => lues[nom]!.analyse!.rubriques.find((x) => x.id === r)!.valeur as number;
    expect(Object.values(lues).every((f) => f.disponible)).toBe(true);
    expect(lues["topographie"]!.analyse!.rubriques.every((r) => r.sources.length === 1 && r.sources[0]!.version === id)).toBe(true);
    expect(valeur("topographie", "altitude-minimale")).toBeCloseTo(502.5, 1);
    expect(valeur("topographie", "altitude-maximale")).toBeCloseTo(506.4, 1);
    expect(valeur("topographie", "part-couverte")).toBe(100);
    expect(valeur("pentes", "pente-moyenne")).toBeCloseTo(26.565, 2);
    expect(valeur("courbes de niveau", "courbe-basse")).toBeGreaterThanOrEqual(502.5);
    expect(valeur("courbes de niveau", "courbe-haute")).toBeLessThanOrEqual(506.5);
    // Une autre révision ou un autre compte ne reçoit aucune valeur.
    await fermees("Aucun résultat qualifié pour cette sélection.", u, 2);
    await fermees("Aucun résultat qualifié pour cette sélection.", autre);
    // Fichier de pente remplacé : sa fiche seule se ferme.
    const { rows: [f] } = await pool.query<{ cle: string }>("SELECT cle_stockage AS cle FROM geodata_terrain_fichiers WHERE terrain_version_id=$1 AND nature='pente'", [id]);
    writeFileSync(stockage.chemin(f!.cle), "altéré");
    const apres = await fiches();
    expect(apres["pentes"]).toMatchObject({ disponible: false, motif: "Le relief publié n’a pas pu être relu." });
    expect(apres["topographie"]!.disponible).toBe(true);
  });

  it("fiche « ensoleillement » : irradiation archivée et relief publié, chaque moitié se ferme seule", async () => {
    await archiverCatalogue(pool, readFileSync(new URL("../../../../docs/workstreams/moteur-3d/GDE-L09-0-SOURCES.tsv", import.meta.url)));
    const u = await compte("soleil@example.test");
    const espace = (await u.get("/geodata/api/espace")).body.espace.id as string;
    // Relief synthétique en mer : 3 km de côté, mur de 400 m à 1 km à l'est du centre.
    const plan: OptionsFixture = { largeur: 60, hauteur: 60, pas: 50, epsg: 32629, origine: [300000, 3503000], valeur: (c) => c >= 50 ? 500 : 100 };
    const carre = async (id: string, x: number, y: number) => {
      await pool.query(`INSERT INTO geodata_zones (id, espace_id, nature, nom, provenance, geom)
        VALUES ($1, $2, 'zone', 'Zone', 'dessin', ST_Transform(ST_MakeEnvelope($3::float8 - 20, $4::float8 - 20, $3::float8 + 20, $4::float8 + 20, 32629), 4326))`, [id, espace, x, y]);
    };
    await carre("zon_soleil", 301500, 3501500);
    await carre("zon_bord", 300300, 3501500);
    const lire = async (zoneId = "zon_soleil") => {
      const r = await u.post("/geodata/api/catalogue-thematique").send({ definition: null, selection: { zoneId, revision: 1, carte: null } });
      expect(r.status).toBe(200);
      const f = (r.body.familles as { famille: string; disponible: boolean; motif?: string; analyse?: { portee: unknown; rubriques: { id: string; valeur: number | string | null; motif: string | null; sources: { attribution: string }[] }[] } }[]).find((x) => x.famille === "ensoleillement")!;
      return { ...f, r: (id: string) => f.analyse?.rubriques.find((x) => x.id === id) };
    };
    expect(await lire()).toMatchObject({ disponible: false, motif: "Aucune source d’irradiation publiée et autorisée." });

    execFileSync("npx", ["tsx", "src/db/geodata-reference.ts", "--fiche", "nasa-power-mar-irradiation", "--livraison", "--archiver"], { env: process.env });
    const seule = await lire();
    expect(seule.disponible).toBe(true);
    expect(seule.analyse!.portee).toMatchObject({ genre: "point" });
    const mois = Array.from({ length: 12 }, (_, i) => seule.r(`irradiation-mois-${i + 1}`)!.valeur as number);
    // Valeur annuelle de la même maille, bande 1 du fichier livré.
    const image = await (await fromFile(join(dirname(new URL(import.meta.url).pathname), "../../../../docs/geodata/sources/donnees/nasa-power-mar-irradiation.tif"))).getImage();
    const [x, y] = [(await pool.query<{ x: number; y: number }>("SELECT ST_X(ST_Centroid(geom)) AS x, ST_Y(ST_Centroid(geom)) AS y FROM geodata_zones WHERE id = 'zon_soleil'")).rows[0]!].map((p) => [Math.floor(p.x + 18), Math.floor(37 - p.y)])[0]!;
    const [annuel] = (await image.readRasters({ window: [x!, y!, x! + 1, y! + 1], samples: [0], interleave: false })) as unknown as Float32Array[];
    expect(seule.r("irradiation-annuelle")!.valeur).toBeCloseTo(annuel![0]!, 2);
    expect(mois.reduce((a, b) => a + b, 0)).toBeCloseTo(annuel![0]!, 2);
    expect(seule.r("relief")).toMatchObject({ valeur: null, motif: "Aucun relief publié et autorisé ne couvre cette zone." });
    expect(seule.analyse!.rubriques.some((r) => r.id.startsWith("soleil-") || r.id === "irradiation-perdue-relief")).toBe(false);

    await jeu("test-soleil", plan, { fiche: { synthetique: false, demonstration: false, etiquette: null, crsHorizontal: "EPSG:32629", pasNatif: { valeur: 50, unite: "m" }, precisionDeclaree: { texte: "1 m", verticaleM: 1, source: "source de test" } } });
    const entiere = await lire();
    expect(entiere.r("irradiation-perdue-relief")!.valeur).toBeGreaterThan(10);
    expect(entiere.r("irradiation-perdue-relief")!.valeur).toBeLessThan(annuel![0]! / 4);
    expect(entiere.r("irradiation-perdue-relief")!.sources).toHaveLength(2);
    expect(entiere.r("relief-lu-min")!.valeur).toBeGreaterThan(1300);
    // Mur à l'est : le matin commence tard, le soir finit à l'horizon, vers 18 h solaires à l'équinoxe.
    expect(entiere.r("soleil-mars-debut-solaire")!.valeur).toBeGreaterThan(7 * 60);
    expect(entiere.r("soleil-mars-fin-solaire")!.valeur).toBeGreaterThan(17.9 * 60);
    // Relief lu sur moins de 1 km dans une direction : aucune heure de soleil.
    expect((await lire("zon_bord")).r("relief")).toMatchObject({ valeur: null, motif: "Le relief publié s’arrête à moins de 1 km du site." });

    // Version retirée : l'irradiation se ferme, le soleil du relief reste.
    // Une version publiée est immuable : elle se retire, ses droits ne se reprennent pas.
    await pool.query("UPDATE geodata_versions v SET etat = 'retiree', retiree_le = now(), motif_retrait = 'Fin du témoin' FROM geodata_sources s WHERE s.id = v.source_id AND s.cle = 'nasa-power-mar-irradiation'");
    const sansSource = await lire();
    expect(sansSource.r("irradiation-annuelle")).toMatchObject({ valeur: null, motif: "Aucune source d’irradiation publiée et autorisée." });
    expect(sansSource.r("irradiation-perdue-relief")).toBeUndefined();
    expect(sansSource.r("soleil-mars")!.valeur).toEqual(entiere.r("soleil-mars")!.valeur);
  }, 60_000);
});

it("G10-f : exige la fiche officielle unique du relevé avant et après la lecture MNT", async () => {
  const versionId = await jeu("test-g10-archive", { ...B, valeur: () => 0 });
  const { empreinte } = (await pool.query<{ empreinte: string }>(
    "SELECT empreinte FROM geodata_terrain_fichiers WHERE terrain_version_id = $1 AND role = 'derive' AND nature = 'altitude'",
    [versionId])).rows[0]!;
  const geo = ([lon, lat]: [number, number]) => ({ repere: "geographic" as const, lon, lat });
  const ancre = await lonLat(2662518, 1210492);
  const finProfil = await lonLat(2662522, 1210492);
  const sha = (b: Buffer) => createHash("sha256").update(b).digest("hex");
  const json = (v: unknown) => Buffer.from(JSON.stringify(v));
  const droits = { tuiles: "autorise", consultation: "autorise", stockage: "autorise", calcul: "autorise", commercial: "autorise" };
  const db = await pool.connect();
  try {
    await db.query("BEGIN");
    for (const table of ["sources", "versions", "couches", "objets", "fichiers"]) {
      await db.query(`CREATE TEMP TABLE geodata_${table} ON COMMIT DROP AS SELECT * FROM public.geodata_${table} WITH NO DATA`);
    }
    const contenu = json({ type: "Point", coordinates: ancre });
    const h = sha(contenu);
    const version = { libelle: "test", fichier: "donnees/test.geojson", empreinte: h, licence: "test", attribution: "test", synthetique: false, droits };
    const fiche = { cle: "test", producteur: "Objets", theme: "bati", version };
    const provisoire = json({ ...fiche, version: { ...version, qualification: { etat: "provisoire", motif: "Validation en cours", decision: "D-GD-54" } } });
    const controles: DemandePlacement["repere"]["controles"] = [
      { reference: "A", point: geo([7.5, 47]), cible: { repere: "local", x: 0, y: 0 } },
      { reference: "B", point: geo([7.5, 47.001]), cible: { repere: "local", x: 0, y: 111.17 } },
    ];
    const collection = {
      type: "FeatureCollection",
      features: controles.map(({ point, reference }) => ({
        type: "Feature", properties: { code: reference },
        geometry: { type: "Point", coordinates: [point.lon, point.lat] },
      })),
    };
    const releve = json({ ...collection, nature: "releve-independant", cle: "mesures", producteur: "Géomètre", methode: "Station totale",
      qualification: { etat: "qualifiee" }, unite: "m", droits, controles });
    expect(validerGeoJSON(JSON.parse(releve.toString("utf8"))).ok).toBe(true);
    const versionMesure = { ...version, fichier: "references/test.json", empreinte: sha(releve), qualification: { etat: "qualifiee" } };
    const ficheMesure = { cle: "mesures", producteur: "Géomètre", theme: "points", version: versionMesure };
    await db.query("INSERT INTO geodata_sources(id,cle,theme,producteur) VALUES ('s','test','bati','Objets'), ('r','mesures','points','Géomètre')");
    for (const [id, source, hash] of [["v", "s", h], ["mesure", "r", sha(releve)]]) {
      await db.query(`INSERT INTO geodata_versions(id,source_id,libelle,empreinte,etat,synthetique,qualification,controles,droits,licence,attribution)
        VALUES ($1,$2,'test',$3,'publiee',false,'qualifiee',$4,$5,'test','test')`,
        [id, source, hash, { ok: true, empreinte: { calculee: hash, conforme: true } }, lireDroits(droits)]);
    }
    await db.query("INSERT INTO geodata_couches(id,version_id) VALUES ('c','v')");
    await db.query("INSERT INTO geodata_objets(couche_id,code,geom) VALUES ('c','001',ST_SetSRID(ST_MakePoint($1,$2),4326))", ancre);
    const archiver = (chemin: string, role: string, b: Buffer, cle = "test") => db.query(
      "INSERT INTO geodata_fichiers(chemin,role,source_cle,contenu,empreinte) VALUES ($1,$2,$3,$4,$5)", [chemin, role, cle, b, sha(b)]);
    await archiver("test.json", "fiche", json(fiche));
    await archiver("provisoires/test.json", "fiche", provisoire);
    await archiver(version.fichier, "donnees", contenu);
    await archiver(versionMesure.fichier, "reference", releve, ficheMesure.cle);
    await archiver("mesures.json", "fiche", json(ficheMesure), ficheMesure.cle);
    const d: DemandePlacement = {
      objet: { source: "test", code: "001", theme: "bati", ancre: geo(ancre), versionId: "v", empreinte: h, fiche: sha(json(fiche)) },
      terrain: { versionId, empreinte, finProfil: geo(finProfil), pas: 10 },
      repere: { origine: geo([7.5, 47]), nord: 0, zero: 0, systemeVertical: "EPSG:5728", axes: "lon-lat", unite: "m", toleranceM: 0.01,
        releve: { chemin: "references/test.json", empreinte: sha(releve),
          fiche: { chemin: "mesures.json", empreinte: sha(json(ficheMesure)) } }, controles,
        emprise: { sudOuest: geo([7, 46]), nordEst: geo([9, 48]) } },
    };
    const lire = () => placerContexte(db, stockage, d);
    expect((await lire()).valeur?.z).toBe(0);
    // Seule la fiche officielle change. La version publiée garde l’empreinte du même GeoJSON.
    const qualification = { etat: "provisoire", motif: "Validation en cours", decision: "D-GD-54" };
    const remplacee = json({ ...ficheMesure, version: { ...versionMesure, qualification } });
    await db.query("SAVEPOINT rearchivage");
    await db.query("UPDATE geodata_fichiers SET contenu=$1, empreinte=$2 WHERE chemin='mesures.json'", [remplacee, sha(remplacee)]);
    expect(await lire()).toMatchObject({ valeur: null, motif: expect.stringContaining("fiche officielle du relevé") });
    d.repere.releve.fiche.empreinte = sha(remplacee);
    expect(await lire()).toMatchObject({ valeur: null, motif: expect.stringContaining("non qualifiée") });
    d.repere.releve.fiche.empreinte = sha(json(ficheMesure));
    await db.query("ROLLBACK TO SAVEPOINT rearchivage");
    expect((await lire()).valeur?.z).toBe(0);
    // Même clé, même édition. L’ancienne fiche ne doit jamais remplacer la racine officielle.
    await db.query("SAVEPOINT doublon");
    await archiver("mesures-ancienne.json", "fiche", json(ficheMesure), ficheMesure.cle);
    expect((await lire()).valeur).toBeNull();
    const divergente = json({ ...ficheMesure, version: { ...versionMesure, qualification, licence: "En révision" } });
    await db.query("UPDATE geodata_fichiers SET contenu=$1, empreinte=$2 WHERE chemin='mesures.json'", [divergente, sha(divergente)]);
    expect((await lire()).valeur).toBeNull();
    d.repere.releve.fiche.chemin = "mesures-ancienne.json";
    await db.query("UPDATE geodata_fichiers SET retire_le=now() WHERE chemin='mesures.json'");
    expect((await lire()).valeur).toBeNull();
    d.repere.releve.fiche.chemin = "mesures.json";
    await db.query("ROLLBACK TO SAVEPOINT doublon");
    await archiver("mesures-ancienne.json", "fiche", divergente, ficheMesure.cle);
    expect((await lire()).valeur).toBeNull();
    await db.query("UPDATE geodata_fichiers SET retire_le=now() WHERE chemin='mesures-ancienne.json'");
    expect((await lire()).valeur?.z).toBe(0);
    d.repere.releve.fiche.empreinte = sha(remplacee);
    expect((await lire()).valeur).toBeNull();
    d.repere.releve.fiche.empreinte = sha(json(ficheMesure));
    for (const sql of [
      "UPDATE geodata_fichiers SET retire_le = now() WHERE chemin = 'mesures.json'",
      "UPDATE geodata_fichiers SET chemin = 'provisoires/mesures.json' WHERE chemin = 'mesures.json'",
      "UPDATE geodata_versions SET licence = 'autre' WHERE id = 'mesure'",
      "UPDATE geodata_versions SET attribution = 'autre' WHERE id = 'mesure'",
      "UPDATE geodata_fichiers SET source_cle = NULL WHERE role = 'reference'",
      "UPDATE geodata_sources SET producteur = 'Autre' WHERE id = 'r'",
      "UPDATE geodata_versions SET qualification = 'provisoire' WHERE id = 'mesure'",
      "UPDATE geodata_versions SET controles = '{}' WHERE id = 'mesure'",
      "UPDATE geodata_versions SET droits = droits - 'calcul' WHERE id = 'v'",
    ]) {
      await db.query("SAVEPOINT temoin");
      await db.query(sql);
      expect(await lire(), sql).toMatchObject({ valeur: null, motif: expect.stringContaining("non évalué") });
      await db.query("ROLLBACK TO SAVEPOINT temoin");
    }
    // La fiche concorde avec sa source, mais le producteur est aussi celui du relevé.
    const commun = json({ ...fiche, producteur: " GÉOMÈTRE " });
    await db.query("SAVEPOINT producteur");
    await db.query("UPDATE geodata_sources SET producteur = ' GÉOMÈTRE ' WHERE id = 's'");
    await db.query("UPDATE geodata_fichiers SET contenu=$1, empreinte=$2 WHERE chemin='test.json'", [commun, sha(commun)]);
    d.objet.fiche = sha(commun);
    expect((await lire()).valeur).toBeNull();
    await db.query("ROLLBACK TO SAVEPOINT producteur");
    d.objet.fiche = sha(provisoire);
    expect((await lire()).valeur).toBeNull();
    await db.query("UPDATE geodata_fichiers SET contenu=$1, empreinte=$2 WHERE chemin='test.json'", [provisoire, sha(provisoire)]);
    expect((await lire()).valeur).toBeNull();
    await db.query("UPDATE geodata_fichiers SET contenu=$1, empreinte=$2 WHERE chemin='test.json'", [json(fiche), sha(json(fiche))]);
    d.objet.fiche = sha(json(fiche));
    await db.query("UPDATE geodata_fichiers SET chemin='provisoires/donnees/test.geojson' WHERE role='donnees'");
    expect((await lire()).valeur).toBeNull();
    await db.query("UPDATE geodata_fichiers SET chemin=$1 WHERE role='donnees'", [version.fichier]);
    expect((await lire()).valeur?.z).toBe(0);
    controles[1]!.cible.x += 0.0001;
    expect((await lire()).valeur).toBeNull();
  } finally {
    await db.query("ROLLBACK");
    db.release();
  }
});

describe("SRC-173 : lien entre une version de couche et un relief, surface attestée", () => {
  const COUCHE = "gdcouche_lien_relief", VERSION = "gdver_lien_relief";
  const REF = { type: "couche", coucheId: COUCHE, versionId: VERSION };
  const MOTIF = "Relief contrôlé pour cette donnée";

  async function couchePubliee(): Promise<void> {
    await pool.query("INSERT INTO geodata_sources (id, cle, titre, producteur, theme, couverture) VALUES ('gdsrc_lien', 'lien-temoin', 'Témoin', 'Producteur témoin', 'Témoin', 'Témoin')");
    await pool.query(
      `INSERT INTO geodata_versions (id, source_id, libelle, empreinte, licence, attribution, droits, crs_source, synthetique)
        VALUES ($1, 'gdsrc_lien', 'Témoin 1', $2, 'Témoin', 'Témoin', $3, 'EPSG:4326', true)`,
      [VERSION, "c".repeat(64), JSON.stringify({ consultation: "autorise", tuiles: "autorise" })]);
    await pool.query("INSERT INTO geodata_couches (id, version_id, titre, type_geometrie) VALUES ($1, $2, 'Test A', 'polygone')", [COUCHE, VERSION]);
    await pool.query("UPDATE geodata_versions SET etat = 'publiee', publiee_le = now() WHERE id = $1", [VERSION]);
  }

  it("rien n'est déduit ; le geste motivé relie, la surface se lit, et le lien se ferme seul au retrait du relief", async () => {
    await couchePubliee();
    // Même titre que la couche : aucun lien n'en est déduit.
    const relief = await jeu("test-a", A, { fiche: { titre: "Test A" } });
    const u = await compte("lecteur-lien@example.test");
    const p = await compte("publication-lien@example.test", "responsable-publication");
    const adresse = `/geodata/api/admin/versions/${VERSION}/relief`;
    const lue = async () => (await u.get("/geodata/api/source/retenues")).body.retenues[0].relief;
    expect((await u.put("/geodata/api/source/retenues").send({ revision: 0, selection: [REF] })).status).toBe(200);
    expect(await lue()).toBeNull();

    // Ni un autre compte, ni un geste sans motif, ni un relief absent.
    expect((await u.put(adresse).send({ terrainVersionId: relief, motif: MOTIF })).status).toBe(403);
    expect((await p.put(adresse).send({ terrainVersionId: relief })).status).toBe(400);
    expect((await p.put(adresse).send({ terrainVersionId: "absent", motif: MOTIF })).status).toBe(404);
    expect(await lue()).toBeNull();

    expect((await p.put(adresse).send({ terrainVersionId: relief, motif: MOTIF })).body).toEqual({ remplace: null });
    const lien = await lue();
    expect(lien).toMatchObject({ etat: "ouvert", versionId: relief, produit: "MNT", titre: "Test A", empreinte: expect.stringMatching(/^[0-9a-f]{64}$/) });
    expect((await p.get("/geodata/api/admin/versions")).body.versions.find((v: { id: string }) => v.id === VERSION).relief).toEqual(lien);
    expect((await p.get(`${API}/administration/versions`)).body.reliefs[0]).toMatchObject({ id: relief, reliable: true });

    const demande = { versionId: lien.versionId, empreinte: lien.empreinte, produit: lien.produit, emprise: lien.emprise, facteur: 1 };
    const surface = await u.post(`${API}/surface`).send(demande);
    expect(surface.status).toBe(200);
    expect(verifierRecuSurface(surface.body, demande)).toMatchObject({ ok: true });
    expect(surface.body.grille).toMatchObject({ largeur: A.largeur, hauteur: A.hauteur, facteur: 1 });
    expect(surface.body.valeurs[A.largeur! + 3]).toBeCloseTo(501.5, 4);
    expect((await u.post(`${API}/surface`).send({ ...demande, facteur: 0 })).status).toBe(400);
    expect((await u.post(`${API}/surface`).send({ ...demande, empreinte: "0".repeat(64) })).body.error).toBe("empreinte_divergente");
    expect((await request(app).post(`${API}/surface`).send(demande)).status).toBe(401);

    // PLA-110 : sans relevé indépendant archivé, aucun objet n'est posé ; un MNT inconnu ou une autre empreinte se refuse.
    const contexte = { versionId: lien.versionId, empreinte: lien.empreinte, emprise: lien.emprise };
    expect((await u.post(`${API}/contexte`).send(contexte)).body).toMatchObject({ versionId: relief, empreinte: lien.empreinte, objets: [], tronque: false });
    expect((await u.post(`${API}/contexte`).send({ ...contexte, empreinte: "0".repeat(64) })).body.error).toBe("empreinte_divergente");
    expect((await u.post(`${API}/contexte`).send({ ...contexte, volumes: [] })).status).toBe(400);

    // Un relief plus récent du même jeu remplace le premier : le lien se ferme, il ne suit pas le nouveau.
    const suivant = await jeu("test-a", { ...A, valeur: (c) => 700 + c });
    expect(await lue()).toEqual({ etat: "ferme", motif: "relief-remplace", motifRetrait: null, titre: "Test A" });
    expect((await p.put(adresse).send({ terrainVersionId: suivant, motif: MOTIF })).body).toEqual({ remplace: relief });
    expect(await lue()).toMatchObject({ etat: "ouvert", versionId: suivant });
    expect((await p.post(`${API}/versions/${suivant}/retirer`).send({ motif: "Relief retiré pour l'essai" })).status).toBe(200);
    expect(await lue()).toMatchObject({ etat: "ferme", motif: "relief-retire", motifRetrait: "Relief retiré pour l'essai" });
    expect((await u.post(`${API}/surface`).send({ ...demande, versionId: suivant })).status).toBe(404);

    // Le retrait du lien garde sa trace ; un second retrait ne trouve plus rien.
    expect((await p.delete(adresse).send({ motif: MOTIF })).status).toBe(200);
    expect(await lue()).toMatchObject({ etat: "ferme", motif: "lien-retire", motifRetrait: MOTIF });
    expect((await p.delete(adresse).send({ motif: MOTIF })).status).toBe(404);
    expect((await pool.query("SELECT count(*)::int AS n, count(retire_le)::int AS retires FROM geodata_versions_reliefs")).rows[0]).toEqual({ n: 2, retires: 2 });
    expect((await pool.query("SELECT action FROM geodata_journal WHERE action LIKE 'version.relief%' ORDER BY id")).rows.map((r) => r.action))
      .toEqual(["version.relief_relie", "version.relief_relie", "version.relief_delie"]);
  });

  it("la couche retirée ferme le lien ; une ligne écrite ne se change pas et ne s'efface pas", async () => {
    await couchePubliee();
    const relief = await jeu("test-a", A);
    const p = await compte("publication-lien@example.test", "responsable-publication");
    const adresse = `/geodata/api/admin/versions/${VERSION}/relief`;
    expect((await p.put("/geodata/api/source/retenues").send({ revision: 0, selection: [REF] })).status).toBe(200);
    expect((await p.put(adresse).send({ terrainVersionId: relief, motif: MOTIF })).status).toBe(200);
    for (const geste of ["UPDATE geodata_versions_reliefs SET motif = 'Autre motif écrit après coup'", "DELETE FROM geodata_versions_reliefs"]) {
      await pool.query(`DO $$ BEGIN BEGIN ${geste.replaceAll("'", "''").replace(/^(.*)$/, "EXECUTE '$1'")}; RAISE EXCEPTION 'geste admis'; EXCEPTION WHEN check_violation THEN NULL; END; END $$`);
    }
    expect((await p.post(`/geodata/api/admin/versions/${VERSION}/retirer`).send({ motif: "Donnée retirée pour l'essai" })).status).toBe(200);
    expect((await p.get("/geodata/api/source/retenues")).body.retenues[0].relief).toMatchObject({ etat: "ferme", motif: "couche-retiree", motifRetrait: "Donnée retirée pour l'essai" });
    expect((await p.put(adresse).send({ terrainVersionId: relief, motif: MOTIF })).body.error).toBe("version_non_publiee");
  });
});
