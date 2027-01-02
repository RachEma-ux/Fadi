/**
 * GeoData (9ᵉ module, ADR-GEODATA-02) — intégration contre PostgreSQL/PostGIS (suite DB-3) : critères de réception
 * GEO 01, 03, 05 à 10 et 13 du concept, isolation entre espaces, séparation des rôles, immuabilité des versions.
 */
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { createHash, randomUUID } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { choixDeVariante, definitionDeCritere, type IntentionComparaison } from "@parcours/domain-model";
import { COMPOSITION_INITIALE, DROITS_IMPORT_PERSONNEL, validerGeoJSON, type DroitsVersion, type Qualification, type RechercheTerritoriale } from "@parcours/geodata-model";
import { createApp } from "../app.js";
import { soclePourRejeu } from "../db/schema-migrations.js";
import { pool } from "../db/client.js";
import { resetTestDatabase } from "../testing/guarded-test-pool.js";
import { transaction } from "../lib/geodata/acces.js";
import { ecrireVersion } from "../lib/geodata/versions.js";
import { chargerTerritoires } from "../lib/geodata/territoires.js";
import { importerDecoupage } from "../lib/geodata/decoupage.js";
import { archiverFichiers } from "../lib/geodata/archive-fichiers.js";
import { conserverContours } from "../lib/studio05-contours.js";
import { sqlBordVariante } from "../lib/geodata/contrainte-variante.js";
import { calculerRatioVariante } from "./geodata/ratio-variante.js";
import { SQL_COPIE_CARTE, SQL_CREER_COLLECTION } from "./geodata/cartes.js";
import { SQL_CREER_ZONE } from "./geodata/etudes.js";
import { lireApercuVariantes, sqlApercuCouche } from "../lib/studio05-apercu-variantes.js";
import { autoriteVariantesStudio05 } from "../lib/studio05-autorite-variantes.js";
import { relireComparaisonStudio05, scellerComparaisonStudio05 } from "../lib/studio05-comparaison.js";
import { inscrire } from "../test-helpers/inscription.js";

const app = createApp();
// `users` en CASCADE vide aussi toutes les tables geodata_* (espaces → sources → versions → couches…), liste fermée de la garde inchangée.
beforeEach(async () => { await resetTestDatabase(pool, ["projects", "sessions", "users"]); });
afterAll(async () => { await pool.end(); });

const PASSWORD = "correct-horse-battery";
const API = "/geodata/api";
async function compte(email: string) {
  const client = request.agent(app);
  const r = await inscrire(client, email, PASSWORD);
  expect(r.status).toBe(201);
  return { client, id: r.body.id as string };
}

const carre = (x: number, y: number, d = 0.2) => [[[x, y], [x + d, y], [x + d, y + d], [x, y + d], [x, y]]];
const TOUT: DroitsVersion = { consultation: "autorise", stockage: "autorise", calcul: "autorise", tuiles: "autorise", commercial: "autorise", partage: "autorise", telechargement: "autorise", export: "autorise" };

/** Version commune publiée de six unités (codes à zéros initiaux, une valeur zéro, une valeur absente). */
async function publierReference(opts: {
  cle?: string;
  libelle?: string;
  droits?: DroitsVersion;
  valeurs?: (number | null)[];
  publier?: boolean;
  qualification?: Qualification;
  espaceId?: string;
  polygones?: number[][][][];
  point?: "indisponible" | "non-publiee";
} = {}) {
  const valeurs = opts.valeurs ?? opts.polygones?.map(() => 1) ?? [0, 12, null, 45, 0, 7];
  const contenuVersion = [opts.cle ?? "test-unites", opts.libelle ?? "v1", valeurs, ...(opts.polygones ? [opts.polygones] : [])];
  const fc = { type: "FeatureCollection", features: valeurs.map((v, i) => ({ type: "Feature", properties: { code: `00${i + 1}`, nom: `Unité ${String.fromCharCode(65 + i)}`, effectif: v }, geometry: { type: "Polygon", coordinates: opts.polygones?.[i] ?? carre(-9 + (i % 3) * 0.2, 30 + Math.floor(i / 3) * 0.2) } })) };
  const v = validerGeoJSON(fc);
  if (!v.ok) throw new Error("jeu de test invalide");
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const e = await ecrireVersion(client, {
      source: { cle: opts.cle ?? "test-unites", titre: "Unités de test", producteur: "Test", theme: "test", couverture: "Fictive", description: "Jeu synthétique" },
      espaceId: opts.espaceId ?? null,
      // Empreinte du contenu (comme la chaîne d'import) : une même source n'a jamais deux versions de même empreinte
      // (index unique geodata_versions_source_empreinte_uq, BD-8.1).
      version: { libelle: opts.libelle ?? "v1", empreinte: createHash("sha256").update(JSON.stringify(contenuVersion)).digest("hex"), fichierNom: "t.geojson", fichierTaille: 1, urlSource: null, recupereLe: null, periode: null, licence: "Test", attribution: "Attribution de test", droits: opts.droits ?? TOUT, crsSource: "CRS84", precision: null, transformations: [], controles: { ok: true }, synthetique: true, ...(opts.qualification ? { qualification: opts.qualification } : {}) },
      couche: { titre: "Unités", description: "", niveau: "TEST", champCode: "code", champNom: "nom", proprietesExposees: ["code", "nom", "effectif"], styleDefaut: { mode: "simple", couleur: "#123456" } },
      objets: v.objets, indicateurs: [{ propriete: "effectif", titre: "Effectif", unite: "u", periode: null, denominateur: null, description: "", motifSiAbsente: opts.point ? "non-appariee" : "secret-statistique",
        ...(opts.point ? {
          valeurs: new Map<string, string | number | null>([["001", "."], ["002", "vide"], ["003", 0], ["004", "…"], ["005", "_"], ["006", null]]),
          signes: { ".": opts.point, vide: "non-publiee" as const, "…": "sans-objet" as const, "_": "sans-objet" as const },
        } : {}),
      }], superficie: true, preparePar: null,
    });
    if (opts.publier !== false) await client.query("UPDATE geodata_versions SET etat = 'publiee', publiee_le = clock_timestamp() WHERE id = $1", [e.versionId]);
    await client.query("COMMIT");
    return e;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

const composition = (coucheId: string, versionId: string, indicateurId?: string) => ({
  ...COMPOSITION_INITIALE,
  camera: { lon: -8.8, lat: 30.2, zoom: 8, cap: 0 },
  couches: [{ coucheId, versionId, visible: true, opacite: 0.75, filtre: null, style: indicateurId ? { mode: "thematique", indicateurId, methode: "manuel", seuils: [1, 20], couleurs: ["#f1eef6", "#74a9cf", "#045a8d"] } : { mode: "simple", couleur: "#2b8cbe" } }],
});

describe("GEO 01 / GEO 02 — compte sans projet", () => {
  it("espace personnel créé au premier accès, idempotent même pour deux requêtes simultanées ; catalogue consultable", async () => {
    const alice = await compte("gd-alice@example.com");
    expect((await alice.client.get("/projects")).body).toEqual([]);
    const [a, b] = await Promise.all([alice.client.get(`${API}/espace`), alice.client.get(`${API}/espace`)]);
    expect(a.status).toBe(200);
    expect(a.body.espace.id).toBe(b.body.espace.id);
    expect(a.body.capacites).toEqual(["composer", "consulter", "exporter", "importer"]);
    expect(a.body.fonds.map((f: { id: string }) => f.id)).toEqual(["neutre"]);
    await publierReference();
    const cat = await alice.client.get(`${API}/catalogue`);
    expect(cat.body.couches).toHaveLength(1);
    expect(cat.body.couches[0].familles).toEqual([]);
    expect(cat.body.couches[0].version).toMatchObject({ licence: "Test", synthetique: true, privee: false });
    expect((await request(app).get(`${API}/espace`)).status).toBe(401);
  });

  it("ouvre la version demandée même après une nouvelle publication, et masque une version non publiée", async () => {
    const { client } = await compte("gd-catalogue-version@example.com");
    const origine = await publierReference();
    const nouvelle = await publierReference({ libelle: "v2" });
    const preparation = await publierReference({ libelle: "v3", publier: false });
    const derniere = await client.get(`${API}/catalogue`);
    expect(derniere.body.couches.map((c: { id: string }) => c.id)).toEqual([nouvelle.coucheId]);
    expect(derniere.body.suivant).toBeNull();
    const cible = await client.get(`${API}/catalogue`).query({ version: origine.versionId });
    expect(cible.body.couches).toMatchObject([{ id: origine.coucheId, version: { id: origine.versionId } }]);
    expect((await client.get(`${API}/catalogue`).query({ version: preparation.versionId })).body.couches).toEqual([]);
    expect((await client.get(`${API}/catalogue`).query({ debut: -1 })).status).toBe(400);
  });
});


async function projectionRatio(wkt: string): Promise<{ type: "Polygon"; coordinates: number[][][] }> {
  const { rows: [ligne] } = await pool.query<{ geometrie: { type: "Polygon"; coordinates: number[][][] } }>(
    "SELECT ST_AsGeoJSON(ST_Transform(ST_GeomFromText($1, 6933), 4326), 15)::jsonb AS geometrie", [wkt],
  );
  return ligne!.geometrie;
}

describe("ASP-L05 — mesure native des ratios spatiaux", () => {
  it("mesure l'union sur la version épinglée face à une version plus récente", async () => {
    const auteur = await compte("gd-ratio-auteur@example.com");
    const zone = await auteur.client.post(API + "/zones").send({
      nature: "zone", nom: "Périmètre synthétique avec trou",
      geometrie: await projectionRatio("POLYGON((0 0,10 0,10 10,0 10,0 0),(4 4,4 6,6 6,6 4,4 4))"),
    }).expect(201);
    const premiere = await projectionRatio("POLYGON((-1 -1,5 -1,5 11,-1 11,-1 -1))");
    const seconde = await projectionRatio("POLYGON((3 -1,7 -1,7 11,3 11,3 -1))");
    const horsZone = await projectionRatio("POLYGON((20 0,21 0,21 1,20 1,20 0))");
    const ensemble = await projectionRatio("POLYGON((-1 -1,11 -1,11 11,-1 11,-1 -1))");
    const v1 = await publierReference({
      cle: "ratio-oracle", libelle: "v1",
      polygones: [premiere.coordinates, seconde.coordinates, seconde.coordinates, horsZone.coordinates],
    });
    const v2 = await publierReference({ cle: "ratio-oracle", libelle: "v2", polygones: [ensemble.coordinates] });
    const catalogue = await auteur.client.get(API + "/catalogue").expect(200);
    expect(catalogue.body.couches.map((couche: { id: string }) => couche.id)).toEqual([v2.coucheId]);
    const fiche = await auteur.client.get(API + "/couches/" + v1.coucheId).expect(200);
    const demande = {
      zoneId: zone.body.id, revisionZone: zone.body.revision,
      coucheId: v1.coucheId, versionId: v1.versionId, empreinte: fiche.body.version.empreinte,
    };
    const { body } = await auteur.client.post(API + "/ratios-spatiaux").send(demande).expect(200);
    expect(body).toMatchObject({
      definition: { id: "emprise-couche-sur-perimetre", version: 1, repere: "EPSG:6933" },
      resultat: { etat: "mesure" },
      provenance: { ...demande, sourceId: v1.sourceId, periode: null, attribution: "Attribution de test" },
    });
    for (const [champ, valeur] of [["denominateurM2", 96], ["numerateurM2", 66], ["nonClasseM2", 30], ["pourcentage", 68.75]] as const) {
      expect(Math.abs(body.resultat[champ] - valeur)).toBeLessThanOrEqual(1e-6);
    }
    const deuxiemeFiche = await auteur.client.get(API + "/couches/" + v2.coucheId).expect(200);
    const autreVersion = { ...demande, coucheId: v2.coucheId, versionId: v2.versionId,
      empreinte: deuxiemeFiche.body.version.empreinte };
    const v2Mesuree = await auteur.client.post(API + "/ratios-spatiaux").send(autreVersion).expect(200);
    expect(Math.abs(v2Mesuree.body.resultat.pourcentage - 100)).toBeLessThanOrEqual(1e-6);
    await auteur.client.post(API + "/ratios-spatiaux").send({ ...demande, versionId: v2.versionId }).expect(404);
    await auteur.client.post(API + "/ratios-spatiaux").send({ ...demande, empreinte: deuxiemeFiche.body.version.empreinte }).expect(409);
    await auteur.client.post(API + "/ratios-spatiaux").send({ ...demande, revisionZone: zone.body.revision + 1 }).expect(409);
    await auteur.client.post(API + "/ratios-spatiaux").send({ ...demande, option: "inconnue" }).expect(400);

    const autre = await compte("gd-ratio-autre@example.com");
    await request(app).post(API + "/ratios-spatiaux").send(demande).expect(401);
    await autre.client.post(API + "/ratios-spatiaux").send(demande).expect(404);
    const { rows: [espace] } = await pool.query<{ existe: boolean }>(
      "SELECT EXISTS (SELECT 1 FROM geodata_espaces WHERE proprietaire_id = $1) AS existe", [autre.id],
    );
    expect(espace?.existe).toBe(false);
    await autre.client.get(API + "/espace").expect(200);
    await autre.client.post(API + "/ratios-spatiaux").send(demande).expect(404);
    await pool.query("INSERT INTO geodata_roles (user_id, role) VALUES ($1, 'responsable-publication')", [auteur.id]);
    await auteur.client.post(API + "/admin/versions/" + v1.versionId + "/retirer")
      .send({ motif: "Retrait de la version synthétique" }).expect(200);
    await auteur.client.post(API + "/ratios-spatiaux").send(demande).expect(404);
    await auteur.client.post(API + "/zones/" + zone.body.id + "/archiver").expect(200);
    await auteur.client.post(API + "/ratios-spatiaux").send(autreVersion).expect(404);
  });

  // Révision suivante d'une étude qui retient ces zones (revue L15, P3-4) : écrite comme le ferait l'enregistrement
  // d'un contexte natif, sans créer de site (le contexte d'étude a sa propre suite, analyse-sites-etudes.test.ts).
  async function retenirZones(etudeId: string, revision: number, zones: { id: string; revision: number }[]) {
    const { rows: [version] } = await pool.query<{ configuration: Record<string, unknown> }>(
      "SELECT configuration FROM studio05_etudes_versions WHERE etude_id = $1 AND revision = $2", [etudeId, revision - 1]);
    const contexteSite = {
      format: "fadi.site-context/1", site: { id: "site-l15", revision: "1" }, transformations: [],
      perimetres: zones.map((zone, i) => ({
        role: ["zone-etude", "contexte", "comparaison"][i], geometrie: { id: zone.id, revision: String(zone.revision) },
        repere: { type: "geographic", crs: "OGC:CRS84" }, surfaceDeclaree: null, surfaceMesuree: null,
      })),
    };
    await pool.query(
      `INSERT INTO studio05_etudes_versions (etude_id, revision, requete_id, configuration, nombre_sources)
       VALUES ($1, $2, gen_random_uuid(), $3::jsonb, 0)`,
      [etudeId, revision, JSON.stringify({ ...version!.configuration, schema: "studio05-brouillon/2", contexteSite })]);
    await pool.query("UPDATE studio05_etudes SET revision = $2 WHERE id = $1", [etudeId, revision]);
  }

  async function poser(client: ReturnType<typeof request.agent>, nom: string, wkt: string) {
    const { body } = await client.post(API + "/zones").send({ nature: "zone", nom, geometrie: await projectionRatio(wkt) }).expect(201);
    return { id: body.id as string, revision: body.revision as number };
  }

  async function etudeVide(client: ReturnType<typeof request.agent>): Promise<string> {
    const { body } = await client.post("/studio05/api/studies").send({ creationId: randomUUID(), configuration: configurationVariantes }).expect(201);
    return body.id;
  }

  /** Publie une version avec son emprise couverte, comme la route de publication (0129). */
  async function publierAvecEmprise(versionId: string, wkt: string) {
    await pool.query(`UPDATE geodata_versions SET emprise_couverte = ST_Multi(ST_SetSRID(ST_GeomFromGeoJSON($2), 4326)),
      emprise_couverte_base = 'Emprise de test', etat = 'publiee', publiee_le = clock_timestamp() WHERE id = $1`,
    [versionId, JSON.stringify(await projectionRatio(wkt))]);
  }

  const configurationVariantes = {
    schema: "studio05-brouillon/1",
    cadre: { nom: "Variantes", territoire: "", question: "", scenario: "A", phase: "Opportunité" },
    revision: 0, references: [], poids: [0, 0, 0, 0], contraintes: true, mode: "Environnemental", vue: "Perspective",
    couleurs: { Bâti: "#000000", Végétation: "#111111", Eau: "#222222", Voirie: "#333333" }, recit: [],
  };

  it("Comparer, étape 2 : mesure une variante de la zone d'étude, sa couverture vient de l'emprise déclarée", async () => {
    const auteur = await compte("gd-variante@example.com");
    const perimetre = await poser(auteur.client, "Zone d'étude", "POLYGON((0 0,20 0,20 10,0 10,0 0))");
    const trouee = await poser(auteur.client, "Variante trouée", "POLYGON((0 0,10 0,10 10,0 10,0 0),(4 4,4 6,6 6,6 4,4 4))");
    const contact = await poser(auteur.client, "Variante au contact", "POLYGON((10 0,20 0,20 10,10 10,10 0))");
    const dehors = await poser(auteur.client, "Variante hors zone", "POLYGON((15 0,25 0,25 10,15 10,15 0))");

    // La source couvre 0 à 5 ; son emprise déclarée couvre les trois quarts de la zone d'étude.
    const objet = await projectionRatio("POLYGON((-1 -1,5 -1,5 11,-1 11,-1 -1))");
    const bord = await projectionRatio("POLYGON((8 -1,10 -1,10 11,8 11,8 -1))");
    const publiee = await publierReference({ cle: "variante", polygones: [objet.coordinates, bord.coordinates], publier: false });
    await publierAvecEmprise(publiee.versionId, "POLYGON((-1 -1,15 -1,15 11,-1 11,-1 -1))");
    const sans = await publierReference({ cle: "variante-sans-emprise", polygones: [objet.coordinates] });
    const couche = async (c: { coucheId: string; versionId: string }) => ({
      id: c.coucheId, version: c.versionId,
      empreinte: (await auteur.client.get(API + "/couches/" + c.coucheId).expect(200)).body.version.empreinte as string,
    });

    const etude = await etudeVide(auteur.client);
    await retenirZones(etude, 2, [perimetre]);
    const route = "/studio05/api/studies/" + etude + "/versions/2/mesures-variantes";
    const envoyer = async (variante: { id: string; revision: number }, source = publiee, client = auteur.client) =>
      client.post(route).send({ requeteId: randomUUID(), entrees: { perimetre, variante, couche: await couche(source) } });
    const valeur = (r: request.Response, grandeur: string) =>
      r.body.resultat.valeurs.find((v: { grandeur: string }) => v.grandeur === grandeur).valeur as number;

    const a = await envoyer(trouee);
    expect(a.status).toBe(201);
    // 50 + 20 couverts, moins la moitié du trou (4 à 5), sur 96 m².
    expect(valeur(a, "numerateur")).toBeCloseTo(68, 5);
    expect(valeur(a, "denominateur")).toBeCloseTo(96, 5);
    expect(a.body.resultat.couverture).toBeCloseTo(0.75, 8);
    // Contact de bord : la limite commune n'a pas d'aire.
    const b = await envoyer(contact);
    expect(b.status).toBe(201);
    expect(valeur(b, "pourcentage")).toBeCloseTo(0, 6);
    expect(b.body.resultat.couverture).toBe(a.body.resultat.couverture);
    // Les mêmes entrées rendent le même résultat ; sans emprise déclarée, la couverture reste non évaluée.
    const repris = await envoyer(trouee);
    expect(repris.status).toBe(200);
    expect(repris.body.resultat).toEqual(a.body.resultat);
    expect((await envoyer(trouee, sans)).body.resultat.couverture).toBeNull();

    expect((await envoyer(dehors)).body).toMatchObject({ error: "variant_outside_study", message: "La variante sort de la zone d’étude." });
    // Côté oblique de 5 km, sommets à 7 décimales comme dans GeoData : un point au milieu du côté n'est pas un dépassement,
    // 5 cm au-delà le restent.
    const milieu = (dx: number) => [Number((-7.6 + 0.025 + dx).toFixed(7)), Number((33.5 + 0.0186667).toFixed(7))];
    const reelle = async (nom: string, sommets: number[][]) => {
      const { body } = await auteur.client.post(API + "/zones")
        .send({ nature: "zone", nom, geometrie: { type: "Polygon", coordinates: [[...sommets, sommets[0]]] } }).expect(201);
      return { id: body.id as string, revision: body.revision as number };
    };
    const zoneReelle = await reelle("Zone réelle", [[-7.6, 33.5], [-7.55, 33.5373333], [-7.6, 33.55]]);
    const secondeEtude = await etudeVide(auteur.client);
    await retenirZones(secondeEtude, 2, [zoneReelle]);
    for (const [nom, sommets, statut] of [
      ["Sur le côté oblique", [[-7.6, 33.5], milieu(0), [-7.6, 33.54]], 201],
      ["Cinq centimètres dehors", [[-7.6, 33.5], milieu(9e-7), [-7.6, 33.54]], 409],
    ] as const) {
      const r = await auteur.client.post("/studio05/api/studies/" + secondeEtude + "/versions/2/mesures-variantes")
        .send({ requeteId: randomUUID(), entrees: { perimetre: zoneReelle, variante: await reelle(nom, sommets as unknown as number[][]), couche: await couche(publiee) } });
      expect(r.status).toBe(statut);
    }

    const autre = await compte("gd-variante-autre@example.com");
    expect((await envoyer(trouee, publiee, autre.client)).status).toBe(404);
    await auteur.client.put(API + "/zones/" + trouee.id).send({ revisionAttendue: trouee.revision, nom: "Renommée" }).expect(200);
    expect((await envoyer(trouee)).body).toMatchObject({ error: "revision_conflict", message: "La variante a changé depuis sa sélection." });
    const { rows } = await pool.query("SELECT methode, zone_id, variante_id FROM studio05_resultats WHERE etude_id = $1 ORDER BY enregistre_le", [etude]);
    expect(rows.map(r => [r.methode, r.zone_id, r.variante_id])).toEqual([trouee, contact, trouee]
      .map(v => ["emprise-couche-sur-variante/1", perimetre.id, v.id]));
  });

  it("Comparer, étape 3 : départage deux variantes par leurs mesures enregistrées, une fois la méthode admise", async () => {
    const auteur = await compte("gd-comparer@example.com");
    const perimetre = await poser(auteur.client, "Zone d'étude", "POLYGON((0 0,20 0,20 10,0 10,0 0))");
    const variantes = [
      await poser(auteur.client, "Variante ouest", "POLYGON((0 0,10 0,10 10,0 10,0 0))"),
      await poser(auteur.client, "Variante est", "POLYGON((10 0,20 0,20 10,10 10,10 0))"),
    ];
    // Un quart de l'ouest, trois quarts de l'est.
    const polygones = [(await projectionRatio("POLYGON((0 0,2.5 0,2.5 10,0 10,0 0))")).coordinates,
      (await projectionRatio("POLYGON((12.5 0,20 0,20 10,12.5 10,12.5 0))")).coordinates];
    const v = await publierReference({ cle: "comparer", polygones, publier: false });
    await publierAvecEmprise(v.versionId, "POLYGON((-1 -1,21 -1,21 11,-1 11,-1 -1))");
    const { body: fiche } = await auteur.client.get(API + "/couches/" + v.coucheId).expect(200);
    const couche = { id: v.coucheId, version: v.versionId, empreinte: fiche.version.empreinte as string };
    const id = await etudeVide(auteur.client);
    await retenirZones(id, 2, [perimetre]);

    const intention: IntentionComparaison = {
      format: "studio.comparison-intent/2", variantes: variantes.map(choixDeVariante), contraintes: [],
      criteres: [{ id: "c", intitule: "Couvert", definition: definitionDeCritere(couche), repere: { bas: 0, haut: 100, unite: "%", sens: "maximiser" } }],
      profils: [{ id: "p", poids: [{ critereId: "c", points: 1 }] }],
    };
    const { rows: [version] } = await pool.query("SELECT configuration FROM studio05_etudes_versions WHERE etude_id = $1 AND revision = 2", [id]);
    const admise = autoriteVariantesStudio05(new Set(["emprise-couche-sur-variante/1"]));
    const sceller = (autorite = admise) => transaction(ex => scellerComparaisonStudio05(ex, auteur.id,
      { etudeId: id, revision: 3, configuration: version.configuration, sources: [] }, intention, autorite));
    const motifs = async (autorite?: typeof admise) => (await sceller(autorite)).evaluation.variantes
      .map(x => x.criteres[0] ? ("motif" in x.criteres[0] ? x.criteres[0].motif : x.criteres[0].etat) : "motif" in x && x.motif);

    expect(await motifs(autoriteVariantesStudio05(new Set()))).toEqual(["methode_indisponible", "methode_indisponible"]);
    expect(await motifs()).toEqual(["resultat_introuvable", "resultat_introuvable"]);
    for (const variante of variantes) {
      await auteur.client.post("/studio05/api/studies/" + id + "/versions/2/mesures-variantes")
        .send({ requeteId: randomUUID(), entrees: { perimetre, variante, couche } }).expect(201);
    }
    const sceau = await sceller();
    expect(sceau.evaluation.variantes.map(x => x.titre)).toEqual(["Variante ouest", "Variante est"]);
    expect(sceau.evaluation.variantes.map(x => Math.round((x.criteres[0] as { valeur: number }).valeur))).toEqual([25, 75]);
    expect(sceau.evaluation.profils[0]!.classement.map(c => c.scenarios[0]!.id)).toEqual([variantes[1]!.id, variantes[0]!.id]);

    // Zone d'étude renommée : les mesures faites avant le renommage valent toujours. Contour changé : plus aucune.
    const surRevision = (revision: number) => transaction(ex => scellerComparaisonStudio05(ex, auteur.id, {
      etudeId: id, revision: 3, sources: [],
      configuration: { ...version.configuration, contexteSite: { ...version.configuration.contexteSite,
        perimetres: version.configuration.contexteSite.perimetres.map((p: { geometrie: { id: string } }) =>
          p.geometrie.id === perimetre.id ? { ...p, geometrie: { id: perimetre.id, revision: String(revision) } } : p) } },
    }, intention, admise));
    const { body: renommee } = await auteur.client.put(API + "/zones/" + perimetre.id)
      .send({ revisionAttendue: perimetre.revision, nom: "Zone d'étude renommée" }).expect(200);
    const apresNom = await surRevision(renommee.revision);
    expect(apresNom.evaluation.variantes.map(x => Math.round((x.criteres[0] as { valeur: number }).valeur))).toEqual([25, 75]);
    expect(await transaction(ex => relireComparaisonStudio05(ex, auteur.id, apresNom, "consultation", admise))).toEqual(apresNom);
    const { body: redessinee } = await auteur.client.put(API + "/zones/" + perimetre.id)
      .send({ revisionAttendue: renommee.revision, geometrie: await projectionRatio("POLYGON((0 0,20 0,20 10.5,0 10.5,0 0))") }).expect(200);
    expect((await surRevision(redessinee.revision)).evaluation.variantes
      .map(x => x.criteres[0] && "motif" in x.criteres[0] && x.criteres[0].motif)).toEqual(["resultat_introuvable", "resultat_introuvable"]);

    // La zone révisée ne se compare plus ; la comparaison déjà scellée reste lisible, jamais par un autre compte.
    await auteur.client.put(API + "/zones/" + variantes[0]!.id).send({ revisionAttendue: variantes[0]!.revision, nom: "Renommée" }).expect(200);
    await auteur.client.post(API + "/zones/" + variantes[1]!.id + "/archiver").send({});
    expect(await motifs()).toEqual(["revision_incompatible", "definition_introuvable"]);
    const relire = (utilisateur: string) => transaction(ex => relireComparaisonStudio05(ex, utilisateur, sceau, "consultation", admise));
    expect(await relire(auteur.id)).toEqual(sceau);
    const autre = await compte("gd-comparer-autre@example.com");
    expect(await relire(autre.id)).toEqual({ etat: "non_evaluee", motif: "droit_indisponible" });
  });

  it("Comparer, révision passée : mesurée sur le contour gardé avec l'étude, à côté du résultat déjà écrit", async () => {
    const auteur = await compte("gd-conservee@example.com");
    const perimetre = await poser(auteur.client, "Zone d'étude", "POLYGON((0 0,20 0,20 10,0 10,0 0))");
    const ancienne = await poser(auteur.client, "Variante", "POLYGON((0 0,10 0,10 10,0 10,0 0))");
    const v = await publierReference({ cle: "conservee", polygones: [(await projectionRatio("POLYGON((0 0,2.5 0,2.5 10,0 10,0 0))")).coordinates], publier: false });
    await publierAvecEmprise(v.versionId, "POLYGON((-1 -1,21 -1,21 11,-1 11,-1 -1))");
    const { body: fiche } = await auteur.client.get(API + "/couches/" + v.coucheId).expect(200);
    const couche = { id: v.coucheId, version: v.versionId, empreinte: fiche.version.empreinte as string };
    const id = await etudeVide(auteur.client);
    await retenirZones(id, 2, [perimetre]);
    const mesurer = (methode: "1" | "2") => auteur.client.post("/studio05/api/studies/" + id + "/versions/2/mesures-variantes")
      .send({ requeteId: randomUUID(), entrees: { perimetre, variante: ancienne, couche }, methode });
    const premiere = (await mesurer("1").expect(201)).body.resultat;
    await transaction(ex => conserverContours(ex, auteur.id, id, [ancienne]));

    // La zone double de largeur : la révision 1 ne la lit plus, la 2 retrouve la mesure du contour gardé.
    const geometrie = await projectionRatio("POLYGON((0 0,20 0,20 10,0 10,0 0))");
    await auteur.client.put(API + "/zones/" + ancienne.id).send({ revisionAttendue: ancienne.revision, geometrie }).expect(200);
    expect((await mesurer("1").expect(409)).body.error).toBe("revision_conflict");
    const seconde = (await mesurer("2").expect(201)).body.resultat;
    expect(seconde.valeurs).toEqual(premiere.valeurs);
    expect(seconde.limites.at(-1)).toBe(`contour de la variante : révision ${ancienne.revision}, copie gardée avec l'étude`);
    const { rows } = await pool.query("SELECT methode, resultat FROM studio05_resultats WHERE etude_id = $1 ORDER BY methode", [id]);
    expect(rows).toEqual([{ methode: "emprise-couche-sur-variante/1", resultat: premiere }, { methode: "emprise-couche-sur-variante/2", resultat: seconde }]);

    // Une autre étude n'a pas ce contour, même au même compte.
    const autre = await etudeVide(auteur.client);
    await retenirZones(autre, 2, [perimetre]);
    const refus = await auteur.client.post("/studio05/api/studies/" + autre + "/versions/2/mesures-variantes")
      .send({ requeteId: randomUUID(), entrees: { perimetre, variante: ancienne, couche }, methode: "2" });
    expect([refus.status, refus.body.error]).toEqual([409, "contour_non_conserve"]);
  });

  it("Comparer, étape 6 : une contrainte tranche 0 % et 100 % par la distance, jamais au contact", async () => {
    const auteur = await compte("gd-contrainte@example.com");
    const perimetre = await poser(auteur.client, "Zone d'étude", "POLYGON((0 0,20 0,20 10,0 10,0 0))");
    const variantes = [
      await poser(auteur.client, "Séparée", "POLYGON((0 0,10 0,10 10,0 10,0 0))"),
      await poser(auteur.client, "Au contact", "POLYGON((2 0,12 0,12 10,2 10,2 0))"),
      await poser(auteur.client, "Contenue", "POLYGON((13 1,19 1,19 9,13 9,13 1))"),
    ];
    // Deux morceaux joints : leur limite commune, à 16, n'est pas un bord de la couche.
    const polygones = [(await projectionRatio("POLYGON((12 -1,16 -1,16 11,12 11,12 -1))")).coordinates,
      (await projectionRatio("POLYGON((16 -1,21 -1,21 11,16 11,16 -1))")).coordinates];
    const v = await publierReference({ cle: "contrainte", polygones, publier: false });
    await publierAvecEmprise(v.versionId, "POLYGON((-1 -1,21 -1,21 11,-1 11,-1 -1))");
    const { body: fiche } = await auteur.client.get(API + "/couches/" + v.coucheId).expect(200);
    const couche = { id: v.coucheId, version: v.versionId, empreinte: fiche.version.empreinte as string };
    const id = await etudeVide(auteur.client);
    await retenirZones(id, 2, [perimetre]);
    for (const variante of variantes) {
      await auteur.client.post("/studio05/api/studies/" + id + "/versions/2/mesures-variantes")
        .send({ requeteId: randomUUID(), entrees: { perimetre, variante, couche } }).expect(201);
    }
    const definition = definitionDeCritere(couche);
    const intention: IntentionComparaison = {
      format: "studio.comparison-intent/2", variantes: variantes.map(choixDeVariante), criteres: [], profils: [],
      contraintes: [
        { id: "aucun", definition, controle: { type: "seuil", comparateur: "<=", seuil: 0, unite: "%" } },
        { id: "tout", definition, controle: { type: "seuil", comparateur: ">=", seuil: 100, unite: "%" } },
      ],
    };
    const { rows: [version] } = await pool.query("SELECT configuration FROM studio05_etudes_versions WHERE etude_id = $1 AND revision = 2", [id]);
    const admise = autoriteVariantesStudio05(new Set(["emprise-couche-sur-variante/1", "seuil-emprise-couche-sur-variante/1"]));
    const sceau = await transaction(ex => scellerComparaisonStudio05(ex, auteur.id,
      { etudeId: id, revision: 3, configuration: version.configuration, sources: [] }, intention, admise));
    expect(sceau.evaluation.variantes.map(x => x.contraintes.map(c => "motif" in c ? c.motif : c.etat))).toEqual([
      ["satisfaite", "echouee"], ["seuil_indistinct", "echouee"], ["echouee", "satisfaite"],
    ]);
    expect(await transaction(ex => relireComparaisonStudio05(ex, auteur.id, sceau, "consultation", admise))).toEqual(sceau);
  });

  it("Comparer, étape 8 : un objet non mesurable n'empêche rien au-delà de 3,6e-7 degré, de chaque côté", async () => {
    const auteur = await compte("gd-voisinage@example.com");
    // Longitude -20 : l'index, en simple précision, y voit bien plus loin que 3,6e-7 degré.
    const [x0, x1, y0, y1] = [-20, -19.999, 33, 33.001];
    const { body: zone } = await auteur.client.post(API + "/zones").send({ nature: "zone", nom: "Variante",
      geometrie: { type: "Polygon", coordinates: [[[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]]] } }).expect(201);
    const { body: { espace } } = await auteur.client.get(API + "/espace").expect(200);
    const v = await publierReference({ cle: "voisinage", publier: false, polygones: [[[[0, 0], [1, 0], [1, 1], [0, 0]]]] });
    const COTE = 1e-4;
    /** Nœud papillon, jamais mesurable, dont l'enveloppe est à `ecart` d'un côté de la variante. */
    const refuses = async (cote: "est" | "ouest" | "nord" | "sud", ecart: number) => {
      const x = cote === "est" ? x1 + ecart : cote === "ouest" ? x0 - ecart - COTE : x0;
      const y = cote === "nord" ? y1 + ecart : cote === "sud" ? y0 - ecart - COTE : y0;
      await pool.query("UPDATE geodata_objets SET geom = ST_SetSRID(ST_GeomFromGeoJSON($1), 4326) WHERE couche_id = $2", [
        JSON.stringify({ type: "Polygon", coordinates: [[[x, y], [x + COTE, y + COTE], [x + COTE, y], [x, y + COTE], [x, y]]] }), v.coucheId]);
      const { rows: [bord] } = await pool.query<{ refuses: number }>(sqlBordVariante, [espace.id, zone.id, zone.revision, v.coucheId]);
      return bord!.refuses;
    };
    for (const cote of ["est", "ouest", "nord", "sud"] as const) {
      const lus: number[] = [];
      for (const ecart of [1e-7, 3.5e-7, 3.7e-7, 2e-6]) lus.push(await refuses(cote, ecart));
      expect(lus, cote).toEqual([1, 1, 0, 0]);
    }
  });

  it("Comparer, aperçu : même cadre pour toutes, en mètres relatifs, sans aucune coordonnée", async () => {
    const auteur = await compte("gd-apercu@example.com");
    // Loin de l'origine : une coordonnée oubliée dans la réponse se verrait.
    const decaler = (wkt: string) => wkt.replace(/(-?\d+) (-?\d+)/g, (_, x, y) => `${Number(x) + 1_200_000} ${Number(y) + 3_400_000}`);
    const poserLoin = (nom: string, wkt: string) => poser(auteur.client, nom, decaler(wkt));
    const etude = await poserLoin("Zone d'étude", "POLYGON((0 0,400 0,400 200,0 200,0 0))");
    const ouest = await poserLoin("Ouest", "POLYGON((0 0,100 0,100 100,0 100,0 0),(40 40,40 60,60 60,60 40,40 40))");
    const est = await poserLoin("Est", "POLYGON((300 0,400 0,400 100,300 100,300 0))");
    const polygone = async (wkt: string) => (await projectionRatio(decaler(wkt))).coordinates;
    // Deux morceaux qui se superposent, et un troisième qui dépasse la zone d'étude.
    const v = await publierReference({ cle: "apercu", publier: false, polygones: [
      await polygone("POLYGON((50 50,150 50,150 150,50 150,50 50))"), await polygone("POLYGON((100 50,200 50,200 150,100 150,100 50))"),
      await polygone("POLYGON((390 90,900 90,900 110,390 110,390 90))")] });
    const { empreinte } = (await pool.query("SELECT empreinte FROM geodata_versions WHERE id = $1", [v.versionId])).rows[0];
    await pool.query(`UPDATE geodata_versions SET etat = 'publiee', publiee_le = clock_timestamp() WHERE id = $1`, [v.versionId]);
    const intention = (variantes: { id: string; revision: number }[], coucheIds = [v.coucheId]): IntentionComparaison => ({
      format: "studio.comparison-intent/2", variantes: variantes.map(choixDeVariante), profils: [], contraintes: [],
      criteres: coucheIds.map((id, i) => ({ id: `c${i}`, intitule: "Critère", definition: definitionDeCritere({ id, empreinte }) })),
    });
    const lire = (zone: { id: string; revision: number }, voulue: IntentionComparaison, utilisateur = auteur.id) =>
      transaction(ex => lireApercuVariantes(ex, utilisateur, "0", zone, voulue));
    const apercu = await lire(etude, intention([ouest, est]));
    if (apercu.etat !== "dessine") throw new Error("Aperçu attendu.");
    const [a, b] = apercu.variantes;
    const [couche] = apercu.couches;
    if (a?.etat !== "dessinee" || b?.etat !== "dessinee" || couche?.etat !== "dessinee") throw new Error("Contours attendus.");
    expect([apercu.resserre, a.traces.length, b.traces.length, apercu.couchesIllisibles]).toEqual([false, 2, 1, 0]);
    // L'emprise n'est pas déclarée ; les deux morceaux superposés ne font qu'un contour, et la découpe suit la zone d'étude.
    expect([couche.emprise, couche.traces.length]).toEqual(["non_declaree", 2]);
    const etendue = (traces: number[][][], axe: 0 | 1) => {
      const valeurs = traces.flat().map(point => point[axe]!);
      return { min: Math.min(...valeurs), max: Math.max(...valeurs) };
    };
    const zone = etendue(apercu.etude, 0);
    // Centrée, à la largeur du cadre près de la marge ; l'ouest est à gauche et le sud en bas.
    expect(zone.min + zone.max).toBeCloseTo(0, 0);
    expect(etendue(a.traces, 0).min).toBeCloseTo(zone.min, 0);
    expect(etendue(b.traces, 0).max).toBeCloseTo(zone.max, 0);
    expect(etendue(a.traces, 1).min).toBeCloseTo(etendue(apercu.etude, 1).min, 0);
    expect(etendue(couche.traces, 0).max <= zone.max + 0.5).toBe(true);
    // La largeur rendue est celle du terrain : la variante « Ouest » mesure 1/4 de la zone d'étude.
    const { rows: [mesure] } = await pool.query<{ m: number }>(`SELECT ST_Distance(ST_SetSRID(ST_MakePoint(ST_XMin(geom), ST_YMin(geom)), 4326)::geography,
      ST_SetSRID(ST_MakePoint(ST_XMax(geom), ST_YMin(geom)), 4326)::geography) AS m FROM geodata_zones WHERE id = $1`, [ouest.id]);
    expect(Math.abs(etendue(a.traces, 0).max - etendue(a.traces, 0).min - mesure!.m) < 0.5).toBe(true);

    // Le dessin et la mesure disent la même part : elle est recalculée ici sur les seules géométries envoyées au dessin.
    const lignes = (traces: number[][][]) => JSON.stringify({ type: "MultiLineString", coordinates: traces });
    for (const [zone, traces, attendue] of [[ouest, a.traces, 25], [est, b.traces, 1]] as const) {
      const calcul = await transaction(ex => calculerRatioVariante(ex, auteur.id,
        { perimetre: etude, variante: zone, couche: { id: v.coucheId, versionId: v.versionId, empreinte } }));
      if (calcul.statut !== 200 || calcul.mesure.etat !== "mesure") throw new Error("Mesure attendue.");
      const { rows: [dessin] } = await pool.query<{ part: number; ecart: number }>(`
        WITH d AS (SELECT ST_BuildArea(ST_SetSRID(ST_GeomFromGeoJSON($1), 0)) AS variante, ST_BuildArea(ST_SetSRID(ST_GeomFromGeoJSON($2), 0)) AS couche)
        SELECT 100 * ST_Area(ST_Intersection(variante, couche)) / ST_Area(variante) AS part,
          -- Chaque sommet dessiné bouge d'au plus une demi-diagonale du pas : l'aire suit la longueur des contours.
          100 * $3::float8 / 2000 / sqrt(2) * (ST_Perimeter(variante) + ST_Perimeter(ST_Intersection(variante, couche))) / ST_Area(variante) AS ecart
        FROM d`, [lignes(traces), lignes(couche.traces), apercu.largeurM]);
      expect(calcul.mesure.pourcentage).toBeCloseTo(attendue, 3);
      expect([dessin!.ecart < 1.5, Math.abs(dessin!.part - calcul.mesure.pourcentage) <= dessin!.ecart]).toEqual([true, true]);
    }

    // Témoin : aucun nombre de la réponse n'est une longitude, une latitude ni une coordonnée projetée de la base.
    const texte = JSON.stringify(apercu);
    const { rows: points } = await pool.query<{ x: number; y: number; px: number; py: number }>(`
      SELECT ST_X(p) AS x, ST_Y(p) AS y, ST_X(ST_Transform(p, 6933)) AS px, ST_Y(ST_Transform(p, 6933)) AS py
        FROM (SELECT (ST_DumpPoints(geom)).geom AS p FROM geodata_zones WHERE id = ANY($1)
              UNION ALL SELECT (ST_DumpPoints(geom)).geom FROM geodata_objets WHERE couche_id = $2) t`,
    [[etude.id, ouest.id, est.id], v.coucheId]);
    // Trois décimales de degré, ou un mètre dans la projection, situeraient déjà le site.
    const coordonnees = points.flatMap(({ x, y, px, py }) => [x.toFixed(3), y.toFixed(3), px.toFixed(0), py.toFixed(0)]);
    expect([points.length > 10, coordonnees.filter(c => texte.includes(c))]).toEqual([true, []]);
    const plusGrand = Math.max(...[apercu.etude, a.traces, b.traces, couche.traces].flat(3).map(Math.abs));
    expect(plusGrand <= apercu.largeurM / 2).toBe(true);
    expect(/crs|srid|epsg|bbox|centre|origine|proj/i.test(texte)).toBe(false);
    // Le même site déplacé en longitude rend le même dessin : la réponse ne dit pas où il se trouve.
    await pool.query("UPDATE geodata_zones SET geom = ST_Translate(geom, 5, 0) WHERE id = ANY($1)", [[etude.id, ouest.id, est.id]]);
    const deplace = await lire(etude, intention([ouest, est], []));
    if (deplace.etat !== "dessine") throw new Error("Aperçu attendu.");
    expect(Math.abs(deplace.largeurM - apercu.largeurM) < 1e-3).toBe(true);
    expect(deplace.etude.flat().every((point, i) => point.every((n, axe) => Math.abs(n - apercu.etude.flat()[i]![axe]!) < 0.5))).toBe(true);

    // Même site, trois degrés plus au nord : les degrés y changent de longueur, les mètres dessinés restent les mêmes.
    const { rows: origine } = await pool.query("SELECT id, geom::text AS geom FROM geodata_zones WHERE id = ANY($1)", [[etude.id, ouest.id, est.id]]);
    await pool.query(`
      WITH c AS (SELECT (ST_XMin(geom) + ST_XMax(geom)) / 2 AS x, (ST_YMin(geom) + ST_YMax(geom)) / 2 AS y FROM geodata_zones WHERE id = $2),
      k AS (SELECT x, y,
        ST_Distance(ST_SetSRID(ST_MakePoint(x, y), 4326)::geography, ST_SetSRID(ST_MakePoint(x + 0.001, y), 4326)::geography)
          / ST_Distance(ST_SetSRID(ST_MakePoint(x, y + 3), 4326)::geography, ST_SetSRID(ST_MakePoint(x + 0.001, y + 3), 4326)::geography) AS kx,
        ST_Distance(ST_SetSRID(ST_MakePoint(x, y - 0.0005), 4326)::geography, ST_SetSRID(ST_MakePoint(x, y + 0.0005), 4326)::geography)
          / ST_Distance(ST_SetSRID(ST_MakePoint(x, y + 2.9995), 4326)::geography, ST_SetSRID(ST_MakePoint(x, y + 3.0005), 4326)::geography) AS ky FROM c)
      UPDATE geodata_zones z SET geom = ST_Affine(z.geom, k.kx, 0, 0, k.ky, k.x - k.kx * k.x, k.y + 3 - k.ky * k.y) FROM k WHERE z.id = ANY($1)`,
    [[etude.id, ouest.id, est.id], etude.id]);
    const auNord = await lire(etude, intention([ouest, est], []));
    if (auNord.etat !== "dessine") throw new Error("Aperçu attendu.");
    expect(Math.abs(auNord.largeurM - apercu.largeurM) < 0.01).toBe(true);
    expect(auNord.etude.flat().every((point, i) => point.every((n, axe) => Math.abs(n - apercu.etude.flat()[i]![axe]!) < 0.5))).toBe(true);
    for (const { id, geom } of origine) await pool.query("UPDATE geodata_zones SET geom = $2::geometry WHERE id = $1", [id, geom]);

    // Petites variantes : cadre resserré, le même pour toutes. Loin du bord, la zone d'étude n'y passe pas.
    const petites = [await poserLoin("Petite", "POLYGON((100 100,104 100,104 104,100 104,100 100))"),
      await poserLoin("Voisine", "POLYGON((110 100,114 100,114 104,110 104,110 100))")];
    await pool.query("UPDATE geodata_zones SET geom = ST_Translate(geom, 5, 0) WHERE id = ANY($1)", [petites.map(z => z.id)]);
    const serre = await lire(etude, intention(petites, []));
    expect(serre.etat === "dessine" && [serre.resserre, serre.etude, serre.largeurM < 30]).toEqual([true, [], true]);

    // Droits : un autre compte n'a rien ; une couche sans droit de consultation compte, sans son nom.
    const tiers = await compte("gd-apercu-tiers@example.com");
    expect(await lire(etude, intention([ouest, est]), tiers.id)).toEqual({ etat: "indisponible" });
    const refusee = await publierReference({ cle: "apercu-refusee", droits: { ...TOUT, consultation: "refuse" } });
    const { rows: [autre] } = await pool.query("SELECT empreinte FROM geodata_versions WHERE id = $1", [refusee.versionId]);
    const sansDroit = await lire(etude, { ...intention([ouest], []), format: "studio.comparison-intent/2", contraintes: [], criteres: [
      { id: "c", intitule: "Critère", definition: definitionDeCritere({ id: refusee.coucheId, empreinte: autre.empreinte }) }] });
    expect(sansDroit.etat === "dessine" && [sansDroit.couches, sansDroit.couchesDisparues, sansDroit.couchesIllisibles]).toEqual([[], 0, 1]);

    // Plafond : une couche de plus de 5 000 objets est nommée, sans qu'aucun objet soit validé, projeté ni découpé.
    const lourde = await publierReference({ cle: "apercu-lourde", publier: false });
    await pool.query(`INSERT INTO geodata_objets (couche_id, code, nom, geom)
      SELECT $1, 'lourd-' || i, 'Objet ' || i, ST_Multi(ST_MakeEnvelope(x, y, x + 1e-6, y + 1e-6, 4326)) FROM generate_series(1, 5001) i,
        (SELECT ST_XMin(geom) + 1e-5 AS x, ST_YMin(geom) + 1e-5 AS y FROM geodata_zones WHERE id = $2) coin`, [lourde.coucheId, etude.id]);
    const { rows: [pesee] } = await pool.query("SELECT empreinte FROM geodata_versions WHERE id = $1", [lourde.versionId]);
    await pool.query("UPDATE geodata_versions SET etat = 'publiee', publiee_le = clock_timestamp() WHERE id = $1", [lourde.versionId]);
    const espace = (await pool.query("SELECT id FROM geodata_espaces WHERE proprietaire_id = $1", [auteur.id])).rows[0].id;
    const { rows: [brute] } = await pool.query(sqlApercuCouche, [espace, etude.id, etude.revision, [ouest.id], [ouest.revision], "0", lourde.coucheId]);
    expect(brute).toEqual({ trop: true, refuses: null, traces: null, entiere: null });
    const chargee = await lire(etude, { ...intention([ouest], []), format: "studio.comparison-intent/2", contraintes: [], criteres: [
      { id: "c", intitule: "Critère", definition: definitionDeCritere({ id: lourde.coucheId, empreinte: pesee.empreinte }) },
      { id: "r", intitule: "Remplacée", definition: definitionDeCritere({ id: v.coucheId, empreinte: "0".repeat(64) }) }] });
    expect(chargee.etat === "dessine" && [chargee.couches.map(c => c.etat), chargee.couchesDisparues, chargee.couchesIllisibles]).toEqual([["trop_detaillee"], 1, 0]);

    const etudeId = await etudeVide(auteur.client);
    const chemin = `/studio05/api/studies/${etudeId}/versions/1`;
    const reponse = await auteur.client.get(`${chemin}/apercu-variantes`).expect(200);
    expect([reponse.body, reponse.headers["cache-control"]]).toEqual([{ etat: "indisponible" }, "private, no-store"]);
    await tiers.client.get(`${chemin}/apercu-variantes`).expect(404);
    await request(app).get(`${chemin}/apercu-variantes`).expect(401);
    const { text: exporte } = await auteur.client.get(`${chemin}/export`).expect(200);
    expect(/apercu|traces/i.test(exporte)).toBe(false);

    // Révisions : seule la géométrie courante d'une zone est conservée.
    await pool.query("UPDATE geodata_zones SET revision = revision + 1 WHERE id = $1", [ouest.id]);
    const revisee = await lire(etude, intention([ouest, est], []));
    expect(revisee.etat === "dessine" && revisee.variantes.map(z => z.etat)).toEqual(["non_conservee", "dessinee"]);
    await pool.query("UPDATE geodata_zones SET revision = revision + 1 WHERE id = $1", [etude.id]);
    expect((await lire(etude, intention([est], []))).etat).toBe("dessine");
    await pool.query("UPDATE geodata_zones SET geom = ST_Translate(geom, 0.0001, 0), revision = revision + 1 WHERE id = $1", [etude.id]);
    expect(await lire(etude, intention([est], []))).toEqual({ etat: "indisponible", motif: "zone_etude_non_conservee" });
  });

  it("ASP-L15b : enregistre la mesure recalculée comme résultat figé d'une révision d'étude", async () => {
    const auteur = await compte("gd-ratio-resultat@example.com");
    const zone = await auteur.client.post(API + "/zones").send({
      nature: "zone", nom: "Périmètre du résultat",
      geometrie: await projectionRatio("POLYGON((0 0,10 0,10 10,0 10,0 0),(4 4,4 6,6 6,6 4,4 4))"),
    }).expect(201);
    const moitie = await projectionRatio("POLYGON((-1 -1,5 -1,5 11,-1 11,-1 -1))");
    const v1 = await publierReference({ cle: "ratio-resultat", libelle: "v1", polygones: [moitie.coordinates] });
    const fiche = await auteur.client.get(API + "/couches/" + v1.coucheId).expect(200);
    const etude = await auteur.client.post("/studio05/api/studies").send({
      creationId: "5d3c1b2a-4e6f-4a8b-9c0d-1e2f3a4b5c6d",
      configuration: {
        schema: "studio05-brouillon/1",
        cadre: { nom: "Résultat", territoire: "", question: "", scenario: "A", phase: "Opportunité" },
        revision: 0, references: [], poids: [0, 0, 0, 0], contraintes: true, mode: "Environnemental", vue: "Perspective",
        couleurs: { Bâti: "#000000", Végétation: "#111111", Eau: "#222222", Voirie: "#333333" }, recit: [],
      },
    }).expect(201);
    const route = "/studio05/api/studies/" + etude.body.id + "/versions/2/resultats";
    const corps = {
      requeteId: "8e4d2c1b-5f7a-4b9c-8d0e-2f3a4b5c6d7e",
      zone: { id: zone.body.id, revision: zone.body.revision },
      couche: { id: v1.coucheId, version: v1.versionId, empreinte: fiche.body.version.empreinte }, vue: "plan",
    };
    // La révision 1 ne retient aucune zone : la mesure y est refusée, avant tout calcul (revue L15, P3-4).
    const sansZone = await auteur.client.post(route.replace("/versions/2/", "/versions/1/")).send(corps).expect(409);
    expect(sansZone.body.error).toBe("zone_outside_study");
    await retenirZones(etude.body.id, 2, [corps.zone]);
    // La révision 1 n'est plus la courante (revue L15, P3-5).
    const passee = await auteur.client.post(route.replace("/versions/2/", "/versions/1/"))
      .send({ ...corps, requeteId: "3d9c7e5f-0ab1-4c2d-9e3f-7a8b9c0d1e2f" }).expect(409);
    expect(passee.body.error).toBe("revision_conflict");
    const cree = await auteur.client.post(route).send(corps).expect(201);
    expect(cree.body.resultat).toMatchObject({
      format: "studio.analysis-result/1", definition: { id: etude.body.id, revision: "2" },
      sources: [{ id: v1.versionId, revision: fiche.body.version.empreinte }], qualite: "mesure", couverture: null,
    });
    const pourcentage = cree.body.resultat.valeurs.find((v: { grandeur: string }) => v.grandeur === "pourcentage").valeur;
    expect(Math.abs(pourcentage - 100 * 48 / 96)).toBeLessThanOrEqual(1e-6);
    expect((await auteur.client.post(route).send(corps).expect(200)).body.resultat).toEqual(cree.body.resultat);
    const memeEntrees = await auteur.client.post(route).send({ ...corps, requeteId: "9f5e3d2c-6a8b-4c0d-9e1f-3a4b5c6d7e8f" }).expect(200);
    expect(memeEntrees.body.resultat.resultat).toEqual(cree.body.resultat.resultat);
    await auteur.client.post(route).send({ ...corps, valeur: 99 }).expect(400);
    await auteur.client.post(route).send({ ...corps, requeteId: "0a6f4e3d-7b9c-4d1e-8f2a-4b5c6d7e8f90", zone: { ...corps.zone, revision: corps.zone.revision + 1 } }).expect(409);

    const lu = await auteur.client.get("/studio05/api/studies/" + etude.body.id + "/resultats/" + cree.body.resultat.resultat.id).expect(200);
    expect(lu.body).toEqual({ resultat: cree.body.resultat, representation: cree.body.representation, revisionEtude: 2 });
    const autre = await compte("gd-ratio-resultat-autre@example.com");
    await autre.client.get("/studio05/api/studies/" + etude.body.id + "/resultats/" + cree.body.resultat.resultat.id).expect(404);
    await autre.client.post(route).send(corps).expect(404);

    const relecture = "/studio05/api/studies/" + etude.body.id + "/resultats/relecture";
    const carte = { resultat: cree.body.resultat.resultat, representation: cree.body.representation.representation };
    for (const mode of ["legere", "forte"]) {
      const { body } = await auteur.client.post(relecture).send({ cartes: [carte], mode }).expect(200);
      expect(body.lectures).toEqual([{
        etat: "disponible", resultat: cree.body.resultat, representation: cree.body.representation, enregistreLe: expect.any(String),
        provenance: { zone: corps.zone, couche: corps.couche, sourceId: v1.sourceId },
      }]);
    }
    expect((await autre.client.post(relecture).send({ cartes: [carte] }).expect(200)).body.lectures)
      .toEqual([{ etat: "indisponible", motif: "absent" }]);
    await auteur.client.put(API + "/zones/" + zone.body.id).send({ revisionAttendue: zone.body.revision, nom: "Renommé" }).expect(200);
    for (const mode of ["legere", "forte"]) {
      expect((await auteur.client.post(relecture).send({ cartes: [carte], mode }).expect(200)).body.lectures[0].etat).toBe("disponible");
    }

    // Double envoi concurrent de la même requête : un seul résultat, jamais d'erreur 500 (revue L15, P2-1).
    const seconde = await auteur.client.post("/studio05/api/studies").send({
      creationId: "1b7a5c3d-8e9f-4a0b-9c1d-5e6f7a8b9c0d",
      configuration: {
        schema: "studio05-brouillon/1",
        cadre: { nom: "Concurrence", territoire: "", question: "", scenario: "A", phase: "Opportunité" },
        revision: 0, references: [], poids: [0, 0, 0, 0], contraintes: true, mode: "Environnemental", vue: "Perspective",
        couleurs: { Bâti: "#000000", Végétation: "#111111", Eau: "#222222", Voirie: "#333333" }, recit: [],
      },
    }).expect(201);
    const routeSeconde = "/studio05/api/studies/" + seconde.body.id + "/versions/2/resultats";
    // La zone a été renommée plus haut : sa révision courante est la suivante.
    const concurrent = { ...corps, requeteId: "2c8b6d4e-9fa0-4b1c-8d2e-6f7a8b9c0d1e", zone: { id: zone.body.id, revision: zone.body.revision + 1 } };
    await retenirZones(seconde.body.id, 2, [concurrent.zone]);
    const envois = await Promise.all([auteur.client.post(routeSeconde).send(concurrent), auteur.client.post(routeSeconde).send(concurrent)]);
    expect(envois.map(r => r.status).sort()).toEqual([200, 201]);
    expect(envois[0]!.body.resultat).toEqual(envois[1]!.body.resultat);
    const { rows: [compte05] } = await pool.query<{ n: number }>(
      "SELECT count(*)::int AS n FROM studio05_resultats WHERE etude_id = $1", [seconde.body.id]);
    expect(compte05?.n).toBe(1);

    // La garde DB-3 masque les erreurs SQL en QUERY_FAILED : le SQLSTATE et le message des déclencheurs
    // d'immuabilité sont vérifiés en base, dans un bloc DO (comme geodata-diagrammes-stockage.test.ts).
    await pool.query(`DO $$
      DECLARE message text;
      BEGIN
        BEGIN
          UPDATE studio05_resultats SET zone_revision = zone_revision + 1;
          RAISE EXCEPTION 'Modification d''un résultat non refusée';
        EXCEPTION WHEN check_violation THEN
          GET STACKED DIAGNOSTICS message = MESSAGE_TEXT;
          IF message <> 'studio05_resultat_immuable' THEN RAISE EXCEPTION 'Refus inattendu : %', message; END IF;
        END;
        BEGIN
          DELETE FROM studio05_representations;
          RAISE EXCEPTION 'Suppression d''une représentation non refusée';
        EXCEPTION WHEN check_violation THEN
          GET STACKED DIAGNOSTICS message = MESSAGE_TEXT;
          IF message <> 'studio05_representation_immuable' THEN RAISE EXCEPTION 'Refus inattendu : %', message; END IF;
        END;
      END $$`);
    // TRUNCATE (revue L15, P3-2) : le rôle applicatif n'a pas ce droit (init.sql le retire sur tout le schéma).
    // Un déclencheur par instruction ne retiendrait que le propriétaire, qui peut aussi le retirer, et bloquerait
    // la remise à zéro par TRUNCATE … CASCADE des suites sur base.
    const { rowCount: roleApplicatif } = await pool.query("SELECT 1 FROM pg_roles WHERE rolname = 'fadi_app'");
    if (roleApplicatif) {
      // Le privilège passe en paramètre : la garde DB-3 refuse tout texte SQL qui contient le mot (RUN_OR_SCOPE_REJECTED).
      const { rows: [droits] } = await pool.query<{ resultats: boolean; representations: boolean }>(`
        SELECT has_table_privilege('fadi_app', 'studio05_resultats', $1) AS resultats,
               has_table_privilege('fadi_app', 'studio05_representations', $1) AS representations`, ["TRUNCATE"]);
      expect(droits).toEqual({ resultats: false, representations: false });
    }
    expect(cree.body.resultat.geometries).toEqual([
      { geometrie: { id: zone.body.id, revision: String(zone.body.revision) }, repere: { type: "geographic", crs: "OGC:CRS84" } },
    ]);
    // Contour redessiné : la mesure ne vaut plus.
    await auteur.client.put(API + "/zones/" + zone.body.id).send({
      revisionAttendue: zone.body.revision + 1, geometrie: await projectionRatio("POLYGON((0 0,8 0,8 8,0 8,0 0))"),
    }).expect(200);
    expect((await auteur.client.post(relecture).send({ cartes: [carte] }).expect(200)).body.lectures)
      .toEqual([{ etat: "indisponible", motif: "zone_divergente" }]);
  });

  it("ASP-L14b3 : la publication Studio 05 cite un résultat relu en mode fort, et le refuse quand sa zone a changé", async () => {
    const auteur = await compte("gd-ratio-publication@example.com");
    const zone = await auteur.client.post(API + "/zones").send({
      nature: "zone", nom: "Périmètre publié",
      geometrie: await projectionRatio("POLYGON((0 0,10 0,10 10,0 10,0 0))"),
    }).expect(201);
    const v1 = await publierReference({ cle: "ratio-publication", libelle: "v1",
      polygones: [(await projectionRatio("POLYGON((-1 -1,5 -1,5 11,-1 11,-1 -1))")).coordinates] });
    const fiche = await auteur.client.get(API + "/couches/" + v1.coucheId).expect(200);
    const configuration = {
      schema: "studio05-brouillon/1",
      cadre: { nom: "Publication d'un résultat", territoire: "", question: "", scenario: "A", phase: "Opportunité" },
      revision: 0, references: [], poids: [0, 0, 0, 0], contraintes: true, mode: "Environnemental", vue: "Perspective",
      couleurs: { Bâti: "#000000", Végétation: "#111111", Eau: "#222222", Voirie: "#333333" }, recit: [] as unknown[],
    };
    const site = await auteur.client.post("/sites/api/sites").send({
      fiche: { nom: "Site de recette" },
      parcelle: { vertices: [[400000, 300000], [400020, 300000], [400020, 300010], [400000, 300010]], crs: "EPSG:26191", units: "m", officialArea: 180 },
    }).expect(201);
    // La mesure n'est reçue que sur une zone retenue par la révision courante (L15), et ses valeurs ne se publient que si
    // la révision retient aussi la couche mesurée.
    const selectionAvec = (z: { id: string; revision: number }) => ({
      site: { id: String(site.body.id), revision: String(site.body.revision) },
      zones: [{ role: "zone-etude", zone: { id: z.id, revision: String(z.revision) } }],
    });
    const selectionContexte = selectionAvec(zone.body);
    const sources = [{ id: v1.versionId, revision: String(fiche.body.version.empreinte) }];
    const etude = await auteur.client.post("/studio05/api/studies")
      .send({ creationId: "6e4d2c3b-5f7a-4b9c-8d0e-1f2a3b4c5d6e", configuration, sources, selectionContexte }).expect(201);
    const id = String(etude.body.id);
    const cree = await auteur.client.post("/studio05/api/studies/" + id + "/versions/1/resultats").send({
      requeteId: "7f5e3d4c-6a8b-4c0d-9e1f-2a3b4c5d6e7f",
      zone: { id: zone.body.id, revision: zone.body.revision },
      couche: { id: v1.coucheId, version: v1.versionId, empreinte: fiche.body.version.empreinte }, vue: "plan",
    }).expect(201);
    const projet = await auteur.client.post("/projects").send({ code: "P.193", name: "Projet de recette L14b3" }).expect(201);
    await auteur.client.put("/studio05/api/studies/" + id + "/rattachement").send({ projectId: String(projet.body.id) }).expect(200);

    // Révision 2 : une carte « résultat » sans titre (rien n'est inventé à sa place) cite le résultat enregistré.
    const carte = {
      format: "studio05-recit/2", id: "c-resultat", titre: "", legende: "Texte de l'auteur.", mode: "Environnemental", vue: "Perspective",
      reference: { genre: "resultat", resultat: cree.body.resultat.resultat, representation: cree.body.representation.representation },
    };
    await auteur.client.put("/studio05/api/studies/" + id).send({
      requestId: "8a6f4e5d-7b9c-4d1e-8f2a-3b4c5d6e7f80", expectedRevision: 1, configuration: { ...configuration, recit: [carte] }, sources, selectionContexte,
    }).expect(200);
    const publications = "/studio05/api/studies/" + id + "/publications";
    const demande = (revision = 2) => ({ requestId: randomUUID(), revision, conclusion: null, limites: [] });
    const pub = await auteur.client.post(publications).send(demande()).expect(201);
    const { rapport } = (await auteur.client.get(publications + "/" + pub.body.id).expect(200)).body.publication;
    expect(rapport.recit).toEqual([carte]);
    // Le récit cite un résultat : la limite « aucun résultat cité » ne s'applique plus.
    expect(rapport.limites.obligatoires).toEqual([]);
    // ASP-L16-7 : la publication fige les valeurs du résultat cité, avec sa méthode, sa date et ses limites.
    const mesure = cree.body.resultat;
    expect(rapport.resultats).toEqual([{
      carte: "c-resultat", resultat: mesure.resultat, methode: mesure.methode, projection: "EPSG:6933",
      mesureLe: expect.stringMatching(/^\d{4}-\d\d-\d\dT/), sources: mesure.sources, valeurs: mesure.valeurs, limites: mesure.limites,
      perimetre: "zone-etude", periode: null, couverture: null,
    }]);

    // Une carte citant un résultat d'une autre étude n'est pas relue : elle n'est pas enregistrée pour celle-ci.
    const autreEtude = await auteur.client.post("/studio05/api/studies")
      .send({ creationId: "9b7a5f6e-8c0d-4e2f-9a3b-4c5d6e7f8091", configuration: { ...configuration, recit: [carte] } }).expect(201);
    await auteur.client.put("/studio05/api/studies/" + autreEtude.body.id + "/rattachement").send({ projectId: String(projet.body.id) }).expect(200);
    const etrangere = await auteur.client.post("/studio05/api/studies/" + autreEtude.body.id + "/publications")
      .send({ ...demande(), revision: 1 }).expect(422);
    expect(etrangere.body.cartes).toEqual([{ carte: "c-resultat", genre: "resultat", motif: "resultat_non_enregistre" }]);

    // Révisions 3 et 4 : la couche sort des sources, puis une autre zone devient la zone d'étude. La carte reste au
    // récit, mais ses valeurs ne se publient plus : le refus nomme la couche.
    const refusValeurs = async (revision: number) => {
      const { body } = await auteur.client.post(publications).send(demande(revision)).expect(422);
      return [body.error, body.cartes];
    };
    const couche = "Unités";
    await auteur.client.put("/studio05/api/studies/" + id).send({
      requestId: randomUUID(), expectedRevision: 2, configuration: { ...configuration, recit: [carte] }, sources: [], selectionContexte,
    }).expect(200);
    expect(await refusValeurs(3))
      .toEqual(["recit_reference_unavailable", [{ carte: "c-resultat", genre: "resultat", motif: "source_non_retenue", couche }]]);
    const autreZone = await poser(auteur.client, "Autre périmètre", "POLYGON((0 0,8 0,8 8,0 8,0 0))");
    await auteur.client.put("/studio05/api/studies/" + id).send({
      requestId: randomUUID(), expectedRevision: 3, configuration: { ...configuration, recit: [carte] }, sources,
      selectionContexte: selectionAvec(autreZone),
    }).expect(200);
    expect(await refusValeurs(4))
      .toEqual(["recit_reference_unavailable", [{ carte: "c-resultat", genre: "resultat", motif: "zone_etude_remplacee", couche }]]);

    // Zone seulement renommée : la révision qui la retient se publie encore. Contour redessiné : le résultat ne se relit
    // plus, la publication est refusée avec ce motif, et la publication figée reste lisible telle quelle.
    await auteur.client.put(API + "/zones/" + zone.body.id).send({ revisionAttendue: zone.body.revision, nom: "Renommé" }).expect(200);
    await auteur.client.post(publications).send(demande()).expect(201);
    await auteur.client.put(API + "/zones/" + zone.body.id).send({
      revisionAttendue: zone.body.revision + 1, geometrie: await projectionRatio("POLYGON((0 0,8 0,8 8,0 8,0 0))"),
    }).expect(200);
    const perimee = await auteur.client.post(publications).send(demande()).expect(422);
    expect([perimee.body.error, perimee.body.cartes])
      .toEqual(["recit_reference_unavailable", [{ carte: "c-resultat", genre: "resultat", motif: "zone_divergente" }]]);
    expect((await auteur.client.get(publications + "/" + pub.body.id).expect(200)).body.publication.rapport.recit).toEqual([carte]);
  });

  it("ASP-L16-7 : les valeurs d'une couche sans droit d'export ne se publient pas, même quand elle n'est plus une source", async () => {
    const auteur = await compte("gd-ratio-export@example.com");
    const zone = await poser(auteur.client, "Périmètre sans export", "POLYGON((0 0,10 0,10 10,0 10,0 0))");
    const ref = await publierReference({ cle: "ratio-sans-export", droits: { ...TOUT, export: "refuse" },
      polygones: [(await projectionRatio("POLYGON((-1 -1,5 -1,5 11,-1 11,-1 -1))")).coordinates] });
    const fiche = await auteur.client.get(API + "/couches/" + ref.coucheId).expect(200);
    const site = await auteur.client.post("/sites/api/sites").send({
      fiche: { nom: "Site de recette" },
      parcelle: { vertices: [[400000, 300000], [400020, 300000], [400020, 300010], [400000, 300010]], crs: "EPSG:26191", units: "m", officialArea: 180 },
    }).expect(201);
    const selectionContexte = {
      site: { id: String(site.body.id), revision: String(site.body.revision) },
      zones: [{ role: "zone-etude", zone: { id: zone.id, revision: String(zone.revision) } }],
    };
    const sources = [{ id: ref.versionId, revision: String(fiche.body.version.empreinte) }];
    const etudes = "/studio05/api/studies";
    const etude = await auteur.client.post(etudes)
      .send({ creationId: randomUUID(), configuration: configurationVariantes, sources, selectionContexte }).expect(201);
    const id = String(etude.body.id);
    const cree = await auteur.client.post(etudes + "/" + id + "/versions/1/resultats").send({
      requeteId: randomUUID(), zone: { id: zone.id, revision: zone.revision },
      couche: { id: ref.coucheId, version: ref.versionId, empreinte: fiche.body.version.empreinte }, vue: "plan",
    }).expect(201);
    const projet = await auteur.client.post("/projects").send({ code: "P.194", name: "Projet de recette L16-7" }).expect(201);
    await auteur.client.put(etudes + "/" + id + "/rattachement").send({ projectId: String(projet.body.id) }).expect(200);
    const recit = [{
      format: "studio05-recit/2", id: "c-export", titre: "", legende: "", mode: "Environnemental", vue: "Perspective",
      reference: { genre: "resultat", resultat: cree.body.resultat.resultat, representation: cree.body.representation.representation },
    }];
    // Révision 2 : la couche est encore une source ; révision 3 : elle ne l'est plus, et la carte reste.
    for (const [expectedRevision, retenues] of [[1, sources], [2, []]] as const) {
      await auteur.client.put(etudes + "/" + id).send({
        requestId: randomUUID(), expectedRevision, configuration: { ...configurationVariantes, recit }, sources: retenues, selectionContexte,
      }).expect(200);
      const refus = await auteur.client.post(etudes + "/" + id + "/publications")
        .send({ requestId: randomUUID(), revision: expectedRevision + 1, conclusion: null, limites: [] }).expect(422);
      expect([refus.body.error, refus.body.cartes])
        .toEqual(["recit_reference_unavailable", [{ carte: "c-export", genre: "resultat", motif: "export_refuse", couche: "Unités" }]]);
    }
    const { rows } = await pool.query("SELECT 1 FROM studio05_publications WHERE etude_id = $1", [id]);
    expect(rows).toEqual([]);
  });

  it("contrôle les usages, la qualification et la disponibilité de l'espace", async () => {
    const compteRatio = await compte("gd-ratio-droits@example.com");
    const zone = await compteRatio.client.post(API + "/zones").send({
      nature: "zone", nom: "Zone de recette des droits",
      geometrie: { type: "Polygon", coordinates: carre(1, 2) },
    }).expect(201);
    const { body: { espace } } = await compteRatio.client.get(API + "/espace").expect(200);
    async function demandePour(ref: Awaited<ReturnType<typeof publierReference>>) {
      const { rows: [version] } = await pool.query<{ empreinte: string }>(
        "SELECT empreinte FROM geodata_versions WHERE id = $1", [ref.versionId],
      );
      return {
        zoneId: zone.body.id, revisionZone: zone.body.revision,
        coucheId: ref.coucheId, versionId: ref.versionId, empreinte: version!.empreinte,
      };
    }
    async function verifierRefus(demande: Awaited<ReturnType<typeof demandePour>>, statut: number) {
      const { body } = await compteRatio.client.post(API + "/ratios-spatiaux").send(demande).expect(statut);
      expect(body).not.toHaveProperty("resultat");
      expect(body).not.toHaveProperty("provenance");
    }

    for (const calcul of ["refuse", "inconnu"] as const) {
      const ref = await publierReference({ cle: "ratio-droit-" + calcul, droits: { ...TOUT, calcul } });
      await verifierRefus(await demandePour(ref), 403);
    }
    const priveeSansConsultation = await publierReference({
      cle: "ratio-prive-sans-consultation", espaceId: espace.id,
      droits: { ...TOUT, consultation: "refuse" },
    });
    await verifierRefus(await demandePour(priveeSansConsultation), 404);
    const preparation = await publierReference({ cle: "ratio-preparation", publier: false });
    await verifierRefus(await demandePour(preparation), 404);

    const envAvant = process.env["GEODATA_SOURCES_PROVISOIRES"];
    try {
      process.env["GEODATA_SOURCES_PROVISOIRES"] = "oui";
      const provisoire = await publierReference({
        cle: "ratio-provisoire", qualification: {
          etat: "provisoire", motif: "Qualification d’une source synthétique en attente", decision: "D-GD-54",
        },
      });
      await verifierRefus(await demandePour(provisoire), 422);
    } finally {
      if (envAvant === undefined) delete process.env["GEODATA_SOURCES_PROVISOIRES"];
      else process.env["GEODATA_SOURCES_PROVISOIRES"] = envAvant;
    }

    const autorisee = await demandePour(await publierReference({ cle: "ratio-autorise-hors-zone" }));
    const { body } = await compteRatio.client.post(API + "/ratios-spatiaux").send(autorisee).expect(200);
    expect(body.resultat).toMatchObject({ etat: "mesure", numerateurM2: 0, pourcentage: 0 });
    expect(body.resultat.nonClasseM2).toBe(body.resultat.denominateurM2);
    expect(body.resultat.denominateurM2).toBeGreaterThan(0);

    await pool.query(
      "UPDATE geodata_espaces SET etat = 'archive' WHERE id = $1 AND proprietaire_id = $2", [espace.id, compteRatio.id],
    );
    await verifierRefus(autorisee, 404);
  });
});

describe("GEO 03 — un projet sans rapport n'affecte rien", () => {
  it("créer puis supprimer un projet laisse cartes et zones intactes", async () => {
    const alice = await compte("gd-p@example.com");
    const ref = await publierReference();
    const carte = await alice.client.post(`${API}/cartes`).send({ nom: "Ma carte", composition: composition(ref.coucheId, ref.versionId) });
    expect(carte.status).toBe(201);
    const p = await alice.client.post("/projects").send({ code: "GD.1", name: "Sans rapport" });
    expect(p.status).toBe(201);
    expect((await alice.client.delete(`/projects/${p.body.id}`)).status).toBeLessThan(300);
    const relue = await alice.client.get(`${API}/cartes/${carte.body.id}`);
    expect(relue.status).toBe(200);
    expect(relue.body.revision).toBe(1);
    expect(relue.body.composition).toEqual(carte.body.composition);
  });
});

describe("GEO 05 / GEO 06 — composition restaurée, absence distincte de zéro", () => {
  it("composition thématique relue à l'identique ; zéro et absence distincts dans valeurs, table et fiche", async () => {
    const alice = await compte("gd-c@example.com");
    const ref = await publierReference();
    const indicateur = ref.indicateurs[0]!;
    const comp = composition(ref.coucheId, ref.versionId, indicateur);
    const c = await alice.client.post(`${API}/cartes`).send({ nom: "Thématique", composition: comp });
    expect(c.status).toBe(201);
    const autre = request.agent(app);
    await autre.post("/auth/login").send({ email: "gd-c@example.com", password: PASSWORD });
    const relue = await autre.get(`${API}/cartes/${c.body.id}`);
    expect(relue.body.composition).toEqual(comp);
    expect(relue.body.disponibilite[ref.coucheId]).toEqual({ etat: "disponible", versionPlusRecente: null });
    const vs = (await alice.client.get(`${API}/indicateurs/${indicateur}/valeurs`)).body.valeurs as { code: string; valeur: number | null; motifAbsence: string | null }[];
    expect(vs.find((v) => v.code === "001")).toEqual({ code: "001", valeur: 0, motifAbsence: null });
    expect(vs.find((v) => v.code === "003")).toEqual({ code: "003", valeur: null, motifAbsence: "secret-statistique" });
    const fiche = await alice.client.get(`${API}/couches/${ref.coucheId}/objets/003`);
    expect(fiche.body.indicateurs.find((i: { id: string }) => i.id === indicateur)).toMatchObject({ valeur: null, motifAbsence: "secret-statistique" });
    const table = await alice.client.get(`${API}/couches/${ref.coucheId}/table?tri=code&taille=2`);
    expect(table.body.total).toBe(6);
    expect(table.body.lignes[0].code).toBe("001");
    expect(table.body.lignes[0].valeurs[indicateur]).toEqual({ valeur: 0, motifAbsence: null });
  });
  it("une composition avec adresse de fournisseur ou une couche inconnue est refusée", async () => {
    const alice = await compte("gd-r@example.com");
    expect((await alice.client.post(`${API}/cartes`).send({ nom: "X", composition: { ...COMPOSITION_INITIALE, fond: "https://x/{z}" } })).status).toBe(400);
    const r = await alice.client.post(`${API}/cartes`).send({ nom: "X", composition: composition("gdcou_inconnue", "gdver_inconnue") });
    expect(r.status).toBe(400);
    expect(r.body.error).toBe("couche_inaccessible");
  });
});

describe("GEO 13 — modifications concurrentes", () => {
  it("le second enregistrement périmé est refusé (409) avec l'état courant ; la copie préserve le travail local", async () => {
    const alice = await compte("gd-m@example.com");
    const c = await alice.client.post(`${API}/cartes`).send({ nom: "Partagée entre onglets" });
    const premier = await alice.client.put(`${API}/cartes/${c.body.id}`).send({ revisionAttendue: 1, nom: "Onglet 1" });
    expect(premier.status).toBe(200);
    expect(premier.body.revision).toBe(2);
    const second = await alice.client.put(`${API}/cartes/${c.body.id}`).send({ revisionAttendue: 1, nom: "Onglet 2", composition: { ...COMPOSITION_INITIALE, camera: { lon: 1, lat: 2, zoom: 3, cap: 0 } } });
    expect(second.status).toBe(409);
    expect(second.body).toMatchObject({ error: "revision_conflict", revisionCourante: 2, carte: { nom: "Onglet 1" } });
    const copie = await alice.client.post(`${API}/cartes/${c.body.id}/dupliquer`).send({ nom: "Onglet 2 (copie)", composition: { ...COMPOSITION_INITIALE, camera: { lon: 1, lat: 2, zoom: 3, cap: 0 } } });
    expect(copie.status).toBe(201);
    expect(copie.body.composition.camera).toEqual({ lon: 1, lat: 2, zoom: 3, cap: 0 });
    expect((await alice.client.put(`${API}/cartes/${c.body.id}`).send({ nom: "sans révision" })).status).toBe(400);
  });
  it("(A04) une zone en cercle ou en rectangle garde ses dimensions ; un contour changé à part les efface", async () => {
    const { client } = await compte("gd-forme@example.com");
    const centre = { lon: 2, lat: 45 }, forme = { type: "cercle", centre, rayonM: 250 };
    const creer = (corps: object) => client.post(`${API}/zones`).send({ nature: "zone", nom: "Forme", provenance: "coordonnees", ...corps });
    const { body: z } = await creer({ forme }).expect(201);
    expect(z).toMatchObject({ forme, geometrieReparee: false, geometrie: { type: "Polygon" } });
    expect(Math.sqrt(z.aireM2 / Math.PI)).toBeCloseTo(250, 0);
    expect((await client.get(`${API}/zones`)).body.zones[0].forme).toEqual(forme);
    const reviser = (revisionAttendue: number, corps: object) => client.put(`${API}/zones/${z.id}`).send({ revisionAttendue, ...corps });
    expect((await reviser(1, { nom: "Renommée" }).expect(200)).body.forme).toEqual(forme);
    const rectangle = { type: "rectangle", centre, estOuestM: 180, nordSudM: 120 };
    const change = (await reviser(2, { forme: rectangle }).expect(200)).body;
    expect(change.forme).toEqual(rectangle);
    expect(change.aireM2 / (180 * 120)).toBeCloseTo(1, 2);
    // Écriture d'une version qui ne connaît pas la forme : le contour change seul, la forme part.
    await pool.query("UPDATE geodata_zones SET geom = ST_Translate(geom, 1, 0), revision = revision + 1 WHERE id = $1", [z.id]);
    expect((await client.get(`${API}/zones`)).body.zones[0].forme).toBeNull();
    await reviser(4, { forme }).expect(200);
    expect((await reviser(5, { geometrie: { type: "Polygon", coordinates: carre(-8.9, 30.05, 0.3) } }).expect(200)).body.forme).toBeNull();
    for (const corps of [{ forme: { ...forme, rayonM: 0 } }, { forme, geometrie: z.geometrie }, { nature: "annotation", forme }]) {
      expect((await creer(corps).expect(400)).body).toMatchObject({ error: "geometrie_invalide", champs: ["forme"] });
    }
  });
  it("la même demande renvoyée (Idempotency-Key) ne crée pas deux zones, deux collections ni deux copies de carte", async () => {
    const alice = await compte("gd-cle@example.com");
    const carte = await alice.client.post(`${API}/cartes`).send({ nom: "Source" });
    const demandes: [string, object, object][] = [
      ["/zones", { nature: "zone", nom: "Zone", geometrie: { type: "Polygon", coordinates: carre(-8.9, 30.05, 0.3) } }, { texte: "Autre" }],
      ["/collections", { nom: "Études", cartes: [carte.body.id] }, { cartes: [] }],
      [`/cartes/${carte.body.id}/dupliquer`, {}, { nom: "Autre" }],
    ];
    for (const [chemin, corps, autre] of demandes) {
      const envoyer = () => alice.client.post(`${API}${chemin}`).set("Idempotency-Key", "demande-0001").send(corps);
      const [un, deux] = await Promise.all([envoyer(), envoyer()]);
      expect([un.status, deux.status].sort(), chemin).toEqual([200, 201]);
      expect(deux.body, chemin).toEqual(un.body);
      // Même clé, autre contenu : refus dit clairement, sans l'ancien objet.
      const differente = await alice.client.post(`${API}${chemin}`).set("Idempotency-Key", "demande-0001").send({ ...corps, ...autre });
      expect([differente.status, differente.body.error, differente.body.id], chemin).toEqual([409, "demande_differente", undefined]);
    }
    expect((await alice.client.get(`${API}/zones`)).body.zones).toHaveLength(1);
    expect((await alice.client.get(`${API}/collections`)).body.collections).toHaveLength(1);
    expect((await alice.client.get(`${API}/cartes`)).body.cartes).toHaveLength(2);
  });
  it("(#914) la même création écrite en même temps sur deux connexions : une ligne, jamais d'erreur d'unicité (zones, collections, copies)", async () => {
    // Cause du 500 de #914 : avec ON CONFLICT (id), l'index UNIQUE (id, espace_id) n'arbitrait pas ; deux insertions
    // simultanées du même identifiant passaient la vérification de la clé primaire et la seconde levait 23505 sur cet
    // index. Rejoué ici directement sur deux connexions, en paires simultanées : environ une paire sur dix échouait.
    const alice = await compte("gd-course@example.com");
    const carte = (await alice.client.post(`${API}/cartes`).send({ nom: "Source" })).body;
    const espace = (await pool.query<{ espace_id: string }>("SELECT espace_id FROM geodata_cartes WHERE id = $1", [carte.id])).rows[0]!.espace_id;
    const zone = JSON.stringify({ type: "Polygon", coordinates: carre(-8.9, 30.05, 0.3) });
    const ecritures: [string, (id: string) => [string, unknown[]]][] = [
      ["copie", (id) => [SQL_COPIE_CARTE, [id, espace, alice.id, "Copie", JSON.stringify(carte.composition), null, null, null]]],
      ["collection", (id) => [SQL_CREER_COLLECTION, [id, espace, alice.id, "Collection", "", null]]],
      ["zone", (id) => [SQL_CREER_ZONE, [id, espace, alice.id, "zone", "Zone", "", "dessin", zone, null, null, null]]],
    ];
    const PAIRES = 120, EN_MEME_TEMPS = 4;
    for (const [nature, ecriture] of ecritures) {
      const refus: string[] = [];
      let creees = 0;
      for (let i = 0; i < PAIRES; i += EN_MEME_TEMPS) {
        const lot = Array.from({ length: Math.min(EN_MEME_TEMPS, PAIRES - i) }, (_, k) => `gd914_${nature}_${i + k}`);
        const issues = await Promise.allSettled(lot.flatMap((id) => { const [texte, valeurs] = ecriture(id); return [pool.query(texte, valeurs), pool.query(texte, valeurs)]; }));
        for (const issue of issues) {
          if (issue.status === "rejected") refus.push(String((issue.reason as Error)?.message ?? issue.reason));
          else creees += issue.value.rows.length;
        }
      }
      expect(refus, nature).toEqual([]);
      expect(creees, nature).toBe(PAIRES);
    }
  });
  it("« Dupliquer » renvoyé après une modification de la source crée la copie à jour, jamais l'ancienne rendue comme une réussite", async () => {
    const alice = await compte("gd-cle-revision@example.com");
    const source = (await alice.client.post(`${API}/cartes`).send({ nom: "Source" })).body;
    const dupliquer = () => alice.client.post(`${API}/cartes/${source.id}/dupliquer`).set("Idempotency-Key", "demande-0001").send({});
    const ancienne = await dupliquer();
    expect(ancienne.status).toBe(201);
    const composition = { ...source.composition, camera: { lon: 1, lat: 2, zoom: 3, cap: 0 } };
    expect((await alice.client.put(`${API}/cartes/${source.id}`).send({ revisionAttendue: source.revision, composition })).status).toBe(200);
    const nouvelle = await dupliquer();
    expect(nouvelle.status).toBe(201);
    expect(nouvelle.body.id).not.toBe(ancienne.body.id);
    expect(nouvelle.body.composition.camera).toEqual(composition.camera);
    // La même demande, source inchangée : toujours une seule copie.
    const renvoi = await dupliquer();
    expect([renvoi.status, renvoi.body.id]).toEqual([200, nouvelle.body.id]);
    expect((await alice.client.get(`${API}/cartes`)).body.cartes).toHaveLength(3);
  });
  it("collections : une carte ne se classe que dans une collection de son espace", async () => {
    const alice = await compte("gd-col@example.com");
    const bob = await compte("gd-col-b@example.com");
    const colBob = await bob.client.post(`${API}/collections`).send({ nom: "Bob" });
    const col = await alice.client.post(`${API}/collections`).send({ nom: "Études" });
    expect((await alice.client.post(`${API}/cartes`).send({ nom: "A", collectionId: colBob.body.id })).status).toBe(400);
    const c = await alice.client.post(`${API}/cartes`).send({ nom: "A", collectionId: col.body.id });
    expect(c.body.collections).toEqual([{ id: col.body.id, nom: "Études" }]);
    expect((await alice.client.post(`${API}/cartes/${c.body.id}/archiver`)).body.etat).toBe("archivee");
    expect((await alice.client.get(`${API}/cartes?etat=archivee`)).body.cartes).toHaveLength(1);
  });
  it("collections (D-GD-36) : ensemble ordonné de références, plusieurs collections par carte, suppression sans perte de carte", async () => {
    const alice = await compte("gd-col2@example.com");
    const bob = await compte("gd-col2-b@example.com");
    const a = (await alice.client.post(`${API}/cartes`).send({ nom: "Carte A" })).body;
    const b = (await alice.client.post(`${API}/cartes`).send({ nom: "Carte B" })).body;
    const carteBob = (await bob.client.post(`${API}/cartes`).send({ nom: "Carte de Bob" })).body;
    const nouvelle = await alice.client.post(`${API}/collections`).send({ nom: "Atlas du Souss", description: "Cartes du projet" });
    expect(nouvelle.status).toBe(201);
    expect(nouvelle.body).toMatchObject({ nom: "Atlas du Souss", description: "Cartes du projet", etat: "active", cartes: [] });
    const id = nouvelle.body.id as string;
    // Ajout de deux cartes puis ordre inversé : la liste enregistrée est l'ordre d'affichage.
    expect(nouvelle.body.revision).toBe(1);
    expect((await alice.client.put(`${API}/collections/${id}`).send({ cartes: [a.id] })).status).toBe(400); // révision attendue obligatoire
    expect((await alice.client.put(`${API}/collections/${id}`).send({ revisionAttendue: 1, cartes: [a.id, b.id] })).body.cartes.map((x: { nom: string }) => x.nom)).toEqual(["Carte A", "Carte B"]);
    const reordonnee = await alice.client.put(`${API}/collections/${id}`).send({ revisionAttendue: 2, nom: "Atlas du Souss-Massa", cartes: [b.id, a.id] });
    expect(reordonnee.body).toMatchObject({ nom: "Atlas du Souss-Massa", description: "Cartes du projet", revision: 3 });
    // Carte ajoutée depuis Mes cartes pendant que la collection est ouverte : l'enregistrement périmé est refusé, rien n'est perdu.
    const c = (await alice.client.post(`${API}/cartes`).send({ nom: "Carte C", collectionId: id })).body;
    const perime = await alice.client.put(`${API}/collections/${id}`).send({ revisionAttendue: 3, cartes: [b.id, a.id] });
    expect(perime.status).toBe(409);
    expect(perime.body).toMatchObject({ error: "revision_conflict", revisionCourante: 4 });
    expect(perime.body.collection.cartes.map((x: { id: string }) => x.id)).toEqual([b.id, a.id, c.id]);
    expect((await alice.client.put(`${API}/collections/${id}`).send({ revisionAttendue: 4, cartes: [b.id, a.id] })).status).toBe(200);
    expect((await alice.client.get(`${API}/collections/${id}`)).body.cartes.map((x: { id: string }) => x.id)).toEqual([b.id, a.id]);
    // Refus : carte d'un autre espace, doublon, collection d'un autre compte.
    expect((await alice.client.put(`${API}/collections/${id}`).send({ revisionAttendue: 5, cartes: [a.id, carteBob.id] })).status).toBe(400);
    expect((await alice.client.put(`${API}/collections/${id}`).send({ revisionAttendue: 5, cartes: [a.id, a.id] })).status).toBe(400);
    expect((await bob.client.get(`${API}/collections/${id}`)).status).toBe(404);
    expect((await bob.client.delete(`${API}/collections/${id}`)).status).toBe(404);
    // Enregistrer sous : copie avec les mêmes références ; la carte A est alors dans deux collections.
    const copie = await alice.client.post(`${API}/collections`).send({ nom: "Atlas (copie)", description: "Cartes du projet", cartes: [b.id, a.id] });
    expect(copie.body.cartes.map((x: { id: string }) => x.id)).toEqual([b.id, a.id]);
    expect((await alice.client.get(`${API}/cartes/${a.id}`)).body.collections.map((x: { nom: string }) => x.nom)).toEqual(["Atlas (copie)", "Atlas du Souss-Massa"]);
    // Une carte modifiée l'est dans toutes ses collections (référence, jamais copie).
    await alice.client.put(`${API}/cartes/${a.id}`).send({ revisionAttendue: a.revision, nom: "Carte A révisée" });
    expect((await alice.client.get(`${API}/collections/${copie.body.id}`)).body.cartes[1].nom).toBe("Carte A révisée");
    // Une carte ne se range plus par la carte elle-même.
    expect((await alice.client.put(`${API}/cartes/${b.id}`).send({ revisionAttendue: b.revision, collectionId: id })).status).toBe(400);
    expect((await alice.client.get(`${API}/collections/${id}`)).body.cartes.map((x: { id: string }) => x.id)).toEqual([b.id, a.id]);
    // Supprimer une collection laisse ses cartes intactes.
    expect((await alice.client.delete(`${API}/collections/${id}`)).status).toBe(204);
    expect((await alice.client.get(`${API}/collections/${id}`)).status).toBe(404);
    const restantes = (await alice.client.get(`${API}/cartes`)).body.cartes.map((x: { nom: string }) => x.nom);
    expect(restantes).toEqual(expect.arrayContaining(["Carte A révisée", "Carte B", "Carte C"]));
    expect((await alice.client.get(`${API}/cartes/${a.id}`)).body.collections.map((x: { nom: string }) => x.nom)).toEqual(["Atlas (copie)"]);
    expect((await alice.client.get(`${API}/collections`)).body.collections.find((x: { id: string }) => x.id === copie.body.id)).toMatchObject({ cartes: 2, description: "Cartes du projet" });
  });
});

describe("GEO 07 / GEO 08 — import personnel et isolation", () => {
  const fichier = (crs?: string, coords = carre(-7, 33, 0.1)) => JSON.stringify({ type: "FeatureCollection", ...(crs ? { crs: { type: "name", properties: { name: crs } } } : {}), features: [{ type: "Feature", properties: { nom: "Mon secteur" }, geometry: { type: "Polygon", coordinates: coords } }] });
  it("CRS projeté ou coordonnées projetées : rejet motivé, rien de publié ; import valide → couche privée", async () => {
    const alice = await compte("gd-i@example.com");
    const proj = await alice.client.post(`${API}/imports`).send({ requestId: "req-projete-1", nomFichier: "a.geojson", contenu: fichier("urn:ogc:def:crs:EPSG::26191") });
    expect(proj.body.etat).toBe("rejete");
    expect(proj.body.rapport.diagnostics[0].code).toBe("crs-non-pris-en-charge");
    expect((await alice.client.post(`${API}/imports/${proj.body.id}/confirmer`).send({ titre: "x" })).status).toBe(409);
    const metres = await alice.client.post(`${API}/imports`).send({ requestId: "req-metres-1", nomFichier: "b.geojson", contenu: fichier(undefined, [[[350000, 380000], [351000, 380000], [351000, 381000], [350000, 380000]]]) });
    expect(metres.body.rapport.diagnostics.map((d: { code: string }) => d.code)).toContain("hors-plage");
    const ok = await alice.client.post(`${API}/imports`).send({ requestId: "req-valide-1", nomFichier: "c.geojson", contenu: fichier() });
    expect(ok.body.etat).toBe("valide");
    const repete = await alice.client.post(`${API}/imports`).send({ requestId: "req-valide-1", nomFichier: "c.geojson", contenu: fichier() });
    expect(repete.status).toBe(200);
    expect(repete.body.id).toBe(ok.body.id);
    const conf = await alice.client.post(`${API}/imports/${ok.body.id}/confirmer`).send({ titre: "Mon secteur" });
    expect(conf.status).toBe(201);
    expect((await alice.client.post(`${API}/imports/${ok.body.id}/confirmer`).send({ titre: "Mon secteur" })).status).toBe(200);
    const cat = await alice.client.get(`${API}/catalogue`);
    expect(cat.body.couches.map((c: { id: string }) => c.id)).toContain(conf.body.coucheId);
    const bob = await compte("gd-i-bob@example.com");
    expect((await bob.client.get(`${API}/catalogue`)).body.couches.map((c: { id: string }) => c.id)).not.toContain(conf.body.coucheId);
    expect((await bob.client.get(`${API}/couches/${conf.body.coucheId}`)).status).toBe(404);
    expect((await bob.client.get(`${API}/tuiles/${conf.body.coucheId}/8/120/105`)).status).toBe(404);
    expect((await bob.client.get(`${API}/couches/${conf.body.coucheId}/table`)).status).toBe(404);
    expect((await bob.client.post(`${API}/imports/${ok.body.id}/annuler`)).status).toBe(404);
    expect((await bob.client.post(`${API}/cartes`).send({ nom: "Vol", composition: composition(conf.body.coucheId, conf.body.versionId) })).body.error).toBe("couche_inaccessible");
    const tuile = await alice.client.get(`${API}/tuiles/${conf.body.coucheId}/8/122/102`);
    expect(tuile.status).toBe(200);
    expect(tuile.headers["cache-control"]).toBe("private, no-store");
  });
  it("ASP-L10 écarte les constats altérés à l’import sans divulguer les valeurs ni la preuve interne", async () => {
    const { client } = await compte("gd-import-constats@example.com");
    const constatEntier = "Constat entier de recette. ".padEnd(500, "A");
    const prefixeTronque = "Constat écarté de recette. ".padEnd(500, "B");
    const finPerdue = "2034-11-26";
    const suffixeTronque = "Fin du texte écarté";
    const reperePerdu = "Repère du dossier à fin perdue";
    const clause = {
      studio05_nature: "clause", document: "Document de recette", repere_document: "Repère du dossier intact",
      constat: constatEntier, juridiction: "Périmètre fictif", debut_validite: "2024-01-01",
    };
    // L'union dépasse 50 noms et le tri alphabétique seul éliminerait la nature documentaire.
    const attributs = Object.fromEntries(Array.from({ length: 50 - Object.keys(clause).length }, (_, i) => [`aa_recette_${i}`, i] as const));
    const avecPerte = { ...clause, ...attributs, repere_document: reperePerdu, fin_validite: finPerdue };
    expect(Object.keys(avecPerte)).toHaveLength(51);
    expect(Object.keys(avecPerte).at(-1)).toBe("fin_validite");
    const contenu = JSON.stringify({
      type: "FeatureCollection",
      features: [
        { ...clause, fin_validite: null },
        avecPerte,
        { ...clause, constat: prefixeTronque + suffixeTronque },
      ].map((properties, i) => ({
        type: "Feature", properties,
        geometry: { type: "Polygon", coordinates: carre(-7 + 0.01 * i, 33, 0.005) },
      })),
    });
    const { body: depot } = await client.post(`${API}/imports`).send({
      requestId: "asp-constats-integrite", nomFichier: "constats-recette.geojson", contenu,
    }).expect(201);
    expect(depot.etat).toBe("valide");
    expect(depot.rapport.diagnostics).toEqual(expect.arrayContaining([
      expect.objectContaining({ niveau: "avertissement", code: "proprietes-ignorees", objet: 1 }),
      expect.objectContaining({ niveau: "avertissement", code: "textes-tronques", objet: 2 }),
    ]));
    const { body: confirmation } = await client.post(`${API}/imports/${depot.id}/confirmer`)
      .send({ titre: "Constats de recette" }).expect(201);
    const { coucheId, versionId } = confirmation;
    const { body: zone } = await client.post(`${API}/zones`).send({
      nature: "zone", nom: "Zone des constats",
      geometrie: { type: "Polygon", coordinates: carre(-7.01, 32.99, 0.05) },
    }).expect(201);

    const lecture = await client.get(`${API}/contraintes-site`).query({
      zone: zone.id, revision: zone.revision, couche: coucheId, version: versionId,
      famille: "regles", date: "2035-01-01",
    }).expect("Cache-Control", "private, no-store").expect(200);
    expect(lecture.body).toMatchObject({
      zone: zone.id, couche: coucheId, version: versionId, ecartes: 2,
      constats: [{ code: "1", nature: "clause", constat: constatEntier, fin: null }],
      motifsEcartes: { champ_documentaire_perdu: 1, texte_documentaire_tronque: 1 },
    });
    for (const horsResultat of [finPerdue, reperePerdu, prefixeTronque, suffixeTronque, "integriteDocumentaire"]) {
      expect(lecture.text).not.toContain(horsResultat);
    }

    const preuve = await pool.query<{ presente: boolean }>(
      "SELECT controles ? 'integriteDocumentaire' AS presente FROM geodata_versions WHERE id = $1", [versionId],
    );
    expect(preuve.rows).toEqual([{ presente: true }]);
    const catalogue = await client.get(`${API}/catalogue`).expect(200);
    expect(catalogue.body.couches).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: coucheId, version: expect.objectContaining({ id: versionId }) }),
    ]));
    expect(catalogue.text).not.toContain("integriteDocumentaire");
  });
  it("points d'étiquette (D-GD-24) : un point par entité, nom réduit aux glyphes livrés, mêmes accès que les tuiles", async () => {
    const alice = await compte("gd-etq@example.com");
    const contenu = JSON.stringify({ type: "FeatureCollection", features: [{ type: "Feature", properties: { nom: "Aït Secteur الرباط" }, geometry: { type: "Polygon", coordinates: carre(-7.1, 33, 0.2) } }] });
    const ok = await alice.client.post(`${API}/imports`).send({ requestId: "req-etiquettes-1", nomFichier: "e.geojson", contenu });
    const conf = await alice.client.post(`${API}/imports/${ok.body.id}/confirmer`).send({ titre: "Étiquettes" });
    const t = await alice.client.get(`${API}/etiquettes/${conf.body.coucheId}/8/123/103`).buffer(true).parse((r, fin) => { const b: Buffer[] = []; r.on("data", (x: Buffer) => b.push(x)); r.on("end", () => fin(null, Buffer.concat(b))); });
    expect(t.status).toBe(200);
    expect(t.headers["content-type"]).toContain("application/vnd.mapbox-vector-tile");
    expect(t.headers["cache-control"]).toBe("private, no-store");
    const octets = t.body as Buffer;
    expect(octets.includes(Buffer.from("etiquettes"))).toBe(true);
    expect(octets.includes(Buffer.from("Aït Secteur"))).toBe(true);
    expect(octets.includes(Buffer.from("الرباط"))).toBe(false);
    // Tuile voisine, que l'entité chevauche : son point n'y est pas (aucun libellé doublé au bord des tuiles).
    const voisine = await alice.client.get(`${API}/etiquettes/${conf.body.coucheId}/8/122/103`);
    expect(voisine.status).toBe(200);
    expect(Number(voisine.headers["content-length"] ?? 0)).toBe(0);
    const bob = await compte("gd-etq-bob@example.com");
    expect((await bob.client.get(`${API}/etiquettes/${conf.body.coucheId}/8/123/103`)).status).toBe(404);
    expect((await alice.client.get(`${API}/etiquettes/${conf.body.coucheId}/8/999/102`)).status).toBe(400);
  });
  it("lecture de l'emprise (D-GD-40) : objets de la vue lus en base, grappes de points dans les tuiles, mêmes accès", async () => {
    const alice = await compte("gd-vue@example.com");
    const point = (nom: string, lon: number, lat: number) => ({ type: "Feature", properties: { nom }, geometry: { type: "Point", coordinates: [lon, lat] } });
    // Trois points d'une même cellule de la tuile 8/123/103 (8 × 8 cellules) et un point isolé dans une autre cellule.
    const contenu = JSON.stringify({ type: "FeatureCollection", features: [point("Point A", -6.95, 33.05), point("Point B", -6.951, 33.051), point("Point C", -6.952, 33.05), point("Point Lointain", -6.0, 32.2)] });
    const ok = await alice.client.post(`${API}/imports`).send({ requestId: "req-vue-1", nomFichier: "p.geojson", contenu });
    const conf = await alice.client.post(`${API}/imports/${ok.body.id}/confirmer`).send({ titre: "Points" });
    expect(conf.status).toBe(201);
    const id = conf.body.coucheId as string;
    const vue = await alice.client.get(`${API}/couches/${id}/vue?bbox=-7,33,-6.9,33.1`);
    expect(vue.status).toBe(200);
    expect(vue.body).toMatchObject({ total: 4, tronque: false });
    expect(vue.body.codes).toHaveLength(3);
    expect((await alice.client.get(`${API}/couches/${id}/vue?bbox=-180,-85,180,85`)).body.codes).toHaveLength(4);
    expect((await alice.client.get(`${API}/couches/${id}/vue?bbox=1,2,3`)).status).toBe(400);
    expect((await alice.client.get(`${API}/couches/${id}/vue?bbox=3,2,1,4`)).status).toBe(400);
    const octets = async (chemin: string) => (await alice.client.get(chemin).buffer(true).parse((r, fin) => { const b: Buffer[] = []; r.on("data", (x: Buffer) => b.push(x)); r.on("end", () => fin(null, Buffer.concat(b))); })).body as Buffer;
    const seuls = await octets(`${API}/tuiles/${id}/8/123/103`);
    expect(seuls.includes(Buffer.from("Point A"))).toBe(true);
    expect(seuls.includes(Buffer.from("nombre"))).toBe(false);
    const grappes = await octets(`${API}/tuiles/${id}/8/123/103?regrouper=1`);
    expect(grappes.includes(Buffer.from("nombre"))).toBe(true);
    expect(grappes.includes(Buffer.from("Point A"))).toBe(false);
    // Une cellule d'un seul point garde son nom ; au zoom 14, aucun regroupement.
    expect(grappes.includes(Buffer.from("Point Lointain"))).toBe(true);
    expect((await octets(`${API}/tuiles/${id}/14/7875/6596?regrouper=1`)).includes(Buffer.from("nombre"))).toBe(false);
    const bob = await compte("gd-vue-bob@example.com");
    expect((await bob.client.get(`${API}/couches/${id}/vue?bbox=-7,33,-6.9,33.1`)).status).toBe(404);
    expect((await bob.client.get(`${API}/tuiles/${id}/8/123/103?regrouper=1`)).status).toBe(404);
    // Zone d'étude qui filtre (D-GD-41) : objets qui recoupent la zone, seule ou avec la vue ; table restreinte.
    const zone = await alice.client.post(`${API}/zones`).send({ nature: "zone", nom: "Trois points", geometrie: { type: "Polygon", coordinates: carre(-6.96, 33.04, 0.02) } });
    expect(zone.status).toBe(201);
    const dansZone = await alice.client.get(`${API}/couches/${id}/vue?zone=${zone.body.id}`);
    expect(dansZone.status).toBe(200);
    expect(dansZone.body).toMatchObject({ zone: zone.body.id, total: 4 });
    expect(dansZone.body.codes).toHaveLength(3);
    expect((await alice.client.get(`${API}/couches/${id}/vue?zone=${zone.body.id}&bbox=-6.9505,33,-6.9,33.1`)).body.codes).toHaveLength(1);
    const table = await alice.client.get(`${API}/couches/${id}/table?zone=${zone.body.id}`);
    expect(table.body.total).toBe(3);
    expect(table.body.lignes.map((l: { nom: string }) => l.nom).sort()).toEqual(["Point A", "Point B", "Point C"]);
    expect((await alice.client.get(`${API}/couches/${id}/vue`)).status).toBe(400);
    // Zone d'un autre espace ou archivée : 404, comme une couche inaccessible.
    const zoneBob = await bob.client.post(`${API}/zones`).send({ nature: "zone", nom: "Ailleurs", geometrie: { type: "Polygon", coordinates: carre(-6.96, 33.04, 0.02) } });
    expect((await alice.client.get(`${API}/couches/${id}/vue?zone=${zoneBob.body.id}`)).status).toBe(404);
    expect((await alice.client.get(`${API}/couches/${id}/table?zone=${zoneBob.body.id}`)).status).toBe(404);
    // Proximité des équipements (D-GD-49) : depuis le point A, B et C (≈ 140 et 190 m) sont dans 500 m, aucun dans 50 m.
    const proche = await alice.client.get(`${API}/couches/${id}/objets/1/proximite?rayon=500&couches=${id}`);
    expect(proche.status).toBe(200);
    expect(proche.body.couches[0]).toMatchObject({ coucheId: id, accessible: true, nombre: 2 });
    expect(proche.body.couches[0].plusProche.distanceM).toBeGreaterThan(50);
    expect(proche.body.couches[0].plusProche.distanceM).toBeLessThan(500);
    // P8 (champs additifs) : version comptée (empreinte SHA-256) et couverture du rayon « non évaluée », jamais déduite.
    expect(proche.body.couches[0].version.empreinte).toMatch(/^[0-9a-f]{64}$/);
    expect(proche.body.couches[0].couverture).toMatchObject({ etat: "non-evaluee" });
    expect(proche.body.couches[0].couverture).toHaveProperty("declaree");
    expect((await alice.client.get(`${API}/couches/${id}/objets/1/proximite?rayon=50&couches=${id}`)).body.couches[0]).toMatchObject({ nombre: 0, plusProche: null });
    expect((await alice.client.get(`${API}/couches/${id}/objets/1/proximite?rayon=10&couches=${id}`)).status).toBe(400);
    expect((await alice.client.get(`${API}/couches/${id}/objets/1/proximite?rayon=500`)).status).toBe(400);
    expect((await alice.client.get(`${API}/couches/${id}/objets/1/proximite?rayon=500&couches=inconnue`)).body.couches[0]).toEqual({ coucheId: "inconnue", accessible: false });
    expect((await bob.client.get(`${API}/couches/${id}/objets/1/proximite?rayon=500&couches=${id}`)).status).toBe(404);
    // P12 : proximité d'un point libre (analyse de site) — au point A, A est à 0 m ; bornes du rayon ; coordonnée jamais journalisée.
    const journalAvant = (await pool.query("SELECT count(*)::int AS n FROM geodata_journal WHERE details::text LIKE '%33.05%'")).rows[0].n;
    const auPoint = await alice.client.get(`${API}/proximite?lon=-6.95&lat=33.05&rayon=500&couches=${id}`);
    expect(auPoint.status).toBe(200);
    expect(auPoint.body.couches[0]).toMatchObject({ coucheId: id, accessible: true, nombre: 3, plusProche: { nom: "Point A", distanceM: 0 }, couverture: { etat: "non-evaluee" } });
    expect(auPoint.body.couches[0].version.empreinte).toMatch(/^[0-9a-f]{64}$/);
    expect((await alice.client.get(`${API}/proximite?lon=-6.95&lat=33.05&rayon=49&couches=${id}`)).status).toBe(400);
    expect((await alice.client.get(`${API}/proximite?lon=-6.95&lat=33.05&rayon=5001&couches=${id}`)).status).toBe(400);
    expect((await alice.client.get(`${API}/proximite?lon=181&lat=33.05&couches=${id}`)).status).toBe(400);
    expect((await bob.client.get(`${API}/proximite?lon=-6.95&lat=33.05&couches=${id}`)).body.couches[0]).toEqual({ coucheId: id, accessible: false });
    expect((await pool.query("SELECT count(*)::int AS n FROM geodata_journal WHERE details::text LIKE '%33.05%'")).rows[0].n).toBe(journalAvant);
    await alice.client.post(`${API}/zones/${zone.body.id}/archiver`).send({});
    expect((await alice.client.get(`${API}/couches/${id}/vue?zone=${zone.body.id}`)).status).toBe(404);
  });
  it("cartes, zones, analyses et fiches d'export d'un tiers : 404, y compris en accès direct", async () => {
    const alice = await compte("gd-a8@example.com");
    const bob = await compte("gd-b8@example.com");
    const ref = await publierReference();
    const carte = await alice.client.post(`${API}/cartes`).send({ nom: "Privée", composition: composition(ref.coucheId, ref.versionId) });
    const zone = await alice.client.post(`${API}/zones`).send({ nature: "zone", nom: "Zone", geometrie: { type: "Polygon", coordinates: carre(-8.9, 30.05, 0.3) } });
    const analyse = await alice.client.post(`${API}/analyses`).send({ zoneId: zone.body.id, coucheId: ref.coucheId });
    const exp = await alice.client.post(`${API}/exports`).send({ carteId: carte.body.id, revisionAttendue: 1 });
    expect(exp.body.etat).toBe("autorise");
    for (const url of [`/cartes/${carte.body.id}`, `/analyses/${analyse.body.id}`, `/exports/${exp.body.id}/fiche`]) expect((await bob.client.get(`${API}${url}`)).status, url).toBe(404);
    expect((await bob.client.put(`${API}/cartes/${carte.body.id}`).send({ revisionAttendue: 1, nom: "x" })).status).toBe(404);
    expect((await bob.client.put(`${API}/zones/${zone.body.id}`).send({ revisionAttendue: 1, nom: "x" })).status).toBe(404);
    expect((await bob.client.post(`${API}/analyses`).send({ zoneId: zone.body.id, coucheId: ref.coucheId })).status).toBe(404);
    expect((await bob.client.post(`${API}/exports`).send({ carteId: carte.body.id, revisionAttendue: 1 })).status).toBe(404);
    expect((await bob.client.get(`${API}/zones`)).body.zones).toEqual([]);
    // G7-023 : au-delà de 500 zones, la réponse le dit ; les plus récentes seules sont rendues.
    expect((await bob.client.get(`${API}/zones`)).body).toEqual({ zones: [], limite: 500, tronque: false });
    const espaceBob = (await pool.query("SELECT id FROM geodata_espaces WHERE proprietaire_id = $1 AND type = 'personnel'", [bob.id])).rows[0].id;
    const semer = (de: number, a: number) => pool.query(`INSERT INTO geodata_zones(id, espace_id, nature, nom, provenance, geom, cree_le)
      SELECT 'masse-' || n, $1, 'zone', 'Zone ' || n, 'dessin', ST_MakeEnvelope(0, 0, 0.01, 0.01, 4326), now() - make_interval(mins => n)
        FROM generate_series($2::int, $3::int) n`, [espaceBob, de, a]);
    await semer(1, 500);
    const pleine = (await bob.client.get(`${API}/zones`)).body;
    expect([pleine.zones.length, pleine.tronque]).toEqual([500, false]);
    await semer(501, 501);
    const limitee = (await bob.client.get(`${API}/zones`)).body;
    expect([limitee.zones.length, limitee.limite, limitee.tronque]).toEqual([500, 500, true]);
    expect(limitee.zones.some((z: { id: string }) => z.id === "masse-501")).toBe(false);
  });
});

describe("Zones et analyses — GEO 10", () => {
  it("analyse figée : superficie, unités intersectées, hors couverture ; nouvelle version → à recalculer, ancien résultat conservé", async () => {
    const alice = await compte("gd-z@example.com");
    const v1 = await publierReference();
    // Zone qui recouvre deux unités et déborde hors de la couverture.
    const zone = await alice.client.post(`${API}/zones`).send({ nature: "zone", nom: "Étude", geometrie: { type: "Polygon", coordinates: [[[-9.1, 30.05], [-8.7, 30.05], [-8.7, 30.15], [-9.1, 30.15], [-9.1, 30.05]]] } });
    expect(zone.status).toBe(201);
    expect(zone.body.aireM2).toBeGreaterThan(0);
    const a1 = await alice.client.post(`${API}/analyses`).send({ zoneId: zone.body.id, coucheId: v1.coucheId });
    expect(a1.status).toBe(201);
    expect(a1.body.resultat.unitesIntersectees).toBe(2);
    expect(a1.body.resultat.aireHorsCouvertureM2).toBeGreaterThan(0);
    expect(a1.body.resultat.unites.map((u: { code: string }) => u.code).sort()).toEqual(["001", "002"]);
    expect(a1.body.resultat.limites).toMatch(/ni population/);
    expect(a1.body.aRecalculer).toBe(false);
    const carte = await alice.client.post(`${API}/cartes`).send({ nom: "Avec v1", composition: composition(v1.coucheId, v1.versionId) });
    const v2 = await publierReference({ libelle: "v2", valeurs: [1, 1, 1, 1, 1, 1] });
    const a1relue = await alice.client.get(`${API}/analyses/${a1.body.id}`);
    expect(a1relue.body.aRecalculer).toBe(true);
    expect(a1relue.body.versionPlusRecente).toBe(v2.versionId);
    expect(a1relue.body.resultat).toEqual(a1.body.resultat);
    expect(a1relue.body.versionId).toBe(v1.versionId);
    expect((await alice.client.get(`${API}/cartes/${carte.body.id}`)).body.disponibilite[v1.coucheId]).toEqual({ etat: "disponible", versionPlusRecente: v2.versionId });
    const modif = await alice.client.put(`${API}/zones/${zone.body.id}`).send({ revisionAttendue: 1, geometrie: { type: "Polygon", coordinates: carre(-9, 30, 0.1) } });
    expect(modif.body.revision).toBe(2);
    expect((await alice.client.put(`${API}/zones/${zone.body.id}`).send({ revisionAttendue: 1, nom: "périmé" })).status).toBe(409);
    expect((await alice.client.get(`${API}/analyses/${a1.body.id}`)).body.motifsRecalcul).toContain("La zone a été modifiée depuis le calcul.");
    // La garde DB-3 masque le texte de l'erreur SQL (QUERY_FAILED) : refus constaté, puis ligne vérifiée intacte.
    await expect(pool.query("UPDATE geodata_analyses SET methode = 'x' WHERE id = $1", [a1.body.id])).rejects.toThrow();
    expect((await pool.query("SELECT methode FROM geodata_analyses WHERE id = $1", [a1.body.id])).rows[0].methode).toBe("geodata-analyse-superficie");
  });
  it("deux surfaces superposées ne comptent qu'une fois dans la couverture ; une analyse de l'ancienne méthode est à recalculer", async () => {
    const alice = await compte("gd-superpose@example.com");
    // Zone de quatre bandes égales. A couvre les bandes 1 et 2, B les bandes 2 et 3 : union 3/4, donc 1/4 hors couverture et
    // 1/4 superposé. L'ancienne somme (2/4 + 2/4) donnait 0 hors couverture.
    const bande = (de: number, a: number) => [[[de, 40], [a, 40], [a, 40.001], [de, 40.001], [de, 40]]];
    const ref = await publierReference({ polygones: [bande(20, 20.002), bande(20.001, 20.003)] });
    const zone = await alice.client.post(`${API}/zones`).send({ nature: "zone", nom: "Quatre bandes", geometrie: { type: "Polygon", coordinates: bande(20, 20.004) } });
    const a = await alice.client.post(`${API}/analyses`).send({ zoneId: zone.body.id, coucheId: ref.coucheId });
    expect(a.status).toBe(201);
    const r = a.body.resultat;
    expect(r.unitesIntersectees).toBe(2);
    expect(r.aireHorsCouvertureM2 / r.aireZoneM2).toBeCloseTo(0.25, 5);
    expect(r.aireSuperposeeM2 / r.aireZoneM2).toBeCloseTo(0.25, 5);
    expect(a.body).toMatchObject({ versionMethode: "2", aRecalculer: false });
    // Un résultat enregistré par l'ancien calcul reste lisible, inchangé, et dit pourquoi il est à recalculer.
    const ancien = { ...r, aireHorsCouvertureM2: 0 };
    await pool.query(
      `INSERT INTO geodata_analyses (id, espace_id, zone_id, zone_revision, geom_entree, couche_id, version_id, methode, version_methode, parametres, resultat)
       SELECT 'gdan_methode1', espace_id, zone_id, zone_revision, geom_entree, couche_id, version_id, methode, '1', parametres, $2 FROM geodata_analyses WHERE id = $1`,
      [a.body.id, JSON.stringify(ancien)],
    );
    const relu = await alice.client.get(`${API}/analyses/gdan_methode1`);
    expect(relu.body).toMatchObject({ versionMethode: "1", aRecalculer: true, motifsRecalcul: ["Méthode 1 : les recouvrements étaient comptés deux fois dans la couverture."] });
    expect(relu.body.resultat).toEqual(ancien);
    // Un seul calcul à la fois par compte : le second est refusé, sans attendre.
    const occupe = await pool.connect();
    try {
      await occupe.query("BEGIN");
      await occupe.query("SELECT pg_advisory_xact_lock(hashtextextended('geodata-calcul:' || $1, 0))", [alice.id]);
      const second = await alice.client.post(`${API}/analyses`).send({ zoneId: zone.body.id, coucheId: ref.coucheId });
      expect(second.status).toBe(429);
      expect(second.body.error).toBe("calcul_en_cours");
    } finally {
      await occupe.query("ROLLBACK");
      occupe.release();
    }
  });
  it("une zone non polygonale et un calcul non autorisé sont refusés", async () => {
    const alice = await compte("gd-z2@example.com");
    expect((await alice.client.post(`${API}/zones`).send({ nature: "zone", nom: "P", geometrie: { type: "Point", coordinates: [-7, 33] } })).status).toBe(400);
    // Un contour qui ne se referme pas est refusé, jamais refermé d'office.
    expect((await alice.client.post(`${API}/zones`).send({ nature: "zone", nom: "Ouverte", geometrie: { type: "Polygon", coordinates: [carre(-7, 33, 0.1)[0]!.slice(0, -1)] } })).status).toBe(400);
    expect((await alice.client.post(`${API}/zones`).send({ nature: "annotation", nom: "Repère", texte: "Note", geometrie: { type: "Point", coordinates: [-7, 33] } })).status).toBe(201);
    const ref = await publierReference({ droits: { ...TOUT, calcul: "inconnu" } });
    const zone = await alice.client.post(`${API}/zones`).send({ nature: "zone", nom: "Z", geometrie: { type: "Polygon", coordinates: carre(-9, 30) } });
    const r = await alice.client.post(`${API}/analyses`).send({ zoneId: zone.body.id, coucheId: ref.coucheId });
    expect(r.status).toBe(403);
    expect(r.body).toMatchObject({ error: "usage_refuse", usage: "calcul", etat: "inconnu" });
  });
});

describe("GEO 09 — exports", () => {
  it("droit d'export inconnu : refus motivé ; export permis : attributions et fiche de sources", async () => {
    const alice = await compte("gd-e@example.com");
    const libre = await publierReference({ cle: "libre" });
    const fermee = await publierReference({ cle: "fermee", droits: { ...TOUT, export: "inconnu" } });
    const c = await alice.client.post(`${API}/cartes`).send({ nom: "Deux couches", composition: { ...composition(libre.coucheId, libre.versionId), couches: [composition(libre.coucheId, libre.versionId).couches[0], composition(fermee.coucheId, fermee.versionId).couches[0]] } });
    const refus = await alice.client.post(`${API}/exports`).send({ carteId: c.body.id, revisionAttendue: 1 });
    expect(refus.body.etat).toBe("refuse");
    expect(refus.body.refus).toEqual([{ coucheId: fermee.coucheId, titre: "Unités", motif: "Export de composition : droit non qualifié pour cette source" }]);
    expect(refus.body.fiche).toBeNull();
    const seule = await alice.client.put(`${API}/cartes/${c.body.id}`).send({ revisionAttendue: 1, composition: composition(libre.coucheId, libre.versionId) });
    // L'export porte sur la révision affichée : une révision périmée est refusée, sans fiche.
    const perime = await alice.client.post(`${API}/exports`).send({ carteId: c.body.id, revisionAttendue: 1 });
    expect(perime.status).toBe(409);
    expect(perime.body).toMatchObject({ error: "revision_conflict", revisionCourante: seule.body.revision });
    const ok = await alice.client.post(`${API}/exports`).send({ carteId: c.body.id, revisionAttendue: seule.body.revision });
    expect(ok.body).toMatchObject({ etat: "autorise", carteRevision: seule.body.revision, attributions: ["Attribution de test"] });
    const fiche = await alice.client.get(ok.body.fiche);
    expect(fiche.status).toBe(200);
    expect(fiche.headers["content-disposition"]).toMatch(/attachment/);
    expect(fiche.text).toContain("Attribution de test");
    expect(fiche.text).toContain("Jeu synthétique de test");
  });
  it("analyse jointe et remise : mêmes droits que les couches de la carte, relus au téléchargement", async () => {
    const alice = await compte("gd-jointe@example.com");
    const libre = await publierReference({ cle: "libre-jointe" });
    const fermee = await publierReference({ cle: "fermee-jointe", droits: { ...TOUT, export: "inconnu" } });
    const zone = await alice.client.post(`${API}/zones`).send({ nature: "zone", nom: "Zone jointe", geometrie: { type: "Polygon", coordinates: carre(-8.9, 30.05, 0.3) } });
    const permise = await alice.client.post(`${API}/analyses`).send({ zoneId: zone.body.id, coucheId: libre.coucheId });
    const interdite = await alice.client.post(`${API}/analyses`).send({ zoneId: zone.body.id, coucheId: fermee.coucheId });
    expect([permise.status, interdite.status]).toEqual([201, 201]);
    const c = await alice.client.post(`${API}/cartes`).send({ nom: "Carte jointe", composition: composition(libre.coucheId, libre.versionId) });
    const refus = await alice.client.post(`${API}/exports`).send({ carteId: c.body.id, revisionAttendue: 1, analyseIds: [permise.body.id, interdite.body.id] });
    expect(refus.body).toMatchObject({ etat: "refuse", fiche: null, refus: [{ coucheId: fermee.coucheId, titre: "Analyse jointe : Unités" }] });
    const ok = await alice.client.post(`${API}/exports`).send({ carteId: c.body.id, revisionAttendue: 1, analyseIds: [permise.body.id] });
    expect(ok.body.etat).toBe("autorise");
    expect((await alice.client.get(ok.body.fiche)).text).toContain(permise.body.id);
    await pool.query("INSERT INTO geodata_roles (user_id, role) VALUES ($1, 'responsable-publication')", [alice.id]);
    expect((await alice.client.post(`${API}/admin/versions/${libre.versionId}/retirer`).send({ motif: "Droits retirés (essai)" })).status).toBe(200);
    expect((await alice.client.get(ok.body.fiche)).status).toBe(410);
  });
  it("couche supprimée ou fermée depuis : le refus dit laquelle des deux et son rang, ni identifiant ni titre fermé", async () => {
    const alice = await compte("gd-absente@example.com");
    const libre = await publierReference({ cle: "libre-absente" });
    const fermee = await publierReference({ cle: "fermee-absente" });
    const comp = composition(libre.coucheId, libre.versionId);
    const c = await alice.client.post(`${API}/cartes`).send({ nom: "Carte absente", composition: { ...comp, couches: [comp.couches[0], { ...comp.couches[0], coucheId: fermee.coucheId, versionId: fermee.versionId }] } });
    expect(c.status).toBe(201);
    await pool.query("UPDATE geodata_versions SET etat = 'retiree', retiree_le = now(), motif_retrait = 'Retrait (test)' WHERE id = $1", [fermee.versionId]);
    const exporter = async () => (await alice.client.post(`${API}/exports`).send({ carteId: c.body.id, revisionAttendue: 1 })).body;
    expect(await exporter()).toMatchObject({ etat: "refuse", refus: [{ titre: "Couche visible n° 1 en partant du haut", titreInterface: true, motif: "Couche non accessible : retirez-la de la carte avant d'exporter." }] });
    // Une couche dont la ligne n'existe plus : seule la composition de la carte la cite encore.
    await pool.query("UPDATE geodata_cartes SET composition = jsonb_set(composition, '{couches,0,coucheId}', '\"gdcou_absente\"') WHERE id = $1", [c.body.id]);
    const { refus } = await exporter();
    expect(refus.map((r: { titre: string; motif: string }) => [r.titre, r.motif])).toEqual([
      ["Couche visible n° 2 en partant du haut", "Couche supprimée : retirez-la de la carte avant d'exporter."],
      ["Couche visible n° 1 en partant du haut", "Couche non accessible : retirez-la de la carte avant d'exporter."]]);
  });
  it("fond d'un fournisseur réglé dans le navigateur (D-GD-15) : carte enregistrée (identifiant seul), export refusé et motivé", async () => {
    const alice = await compte("gd-fond@example.com");
    const libre = await publierReference({ cle: "libre-fond" });
    const comp = { ...composition(libre.coucheId, libre.versionId), fond: "navigateur:maptiler:satellite" };
    const c = await alice.client.post(`${API}/cartes`).send({ nom: "Sur fond MapTiler", composition: comp });
    expect(c.status).toBe(201);
    expect(c.body.composition.fond).toBe("navigateur:maptiler:satellite");
    const r = await alice.client.post(`${API}/exports`).send({ carteId: c.body.id, revisionAttendue: 1 });
    expect(r.body.etat).toBe("refuse");
    expect(r.body.refus).toEqual([{ coucheId: null, titre: "Fond de fournisseur", motif: expect.stringContaining("conditions d'export ne sont pas établies") }]);
  });
});

describe("Rôles GeoData, publication et immuabilité (INV-07, INV-08)", () => {
  it("le propriétaire d'un projet n'a aucun droit GeoData ; préparer ≠ publier ; un droit inconnu bloque la publication", async () => {
    const alice = await compte("gd-role@example.com");
    expect((await alice.client.post("/projects").send({ code: "GD.2", name: "Projet" })).status).toBe(201);
    const prep = await publierReference({ publier: false, droits: { ...TOUT, tuiles: "inconnu" } });
    expect((await alice.client.post(`${API}/admin/versions/${prep.versionId}/publier`).send({ motif: "Contrôles relus, publication décidée" })).status).toBe(403);
    await pool.query("INSERT INTO geodata_roles (user_id, role) VALUES ($1, 'gestionnaire-donnees')", [alice.id]);
    expect((await alice.client.get(`${API}/admin/versions`)).status).toBe(200);
    expect((await alice.client.post(`${API}/admin/versions/${prep.versionId}/publier`).send({ motif: "Contrôles relus, publication décidée" })).status).toBe(403);
    await pool.query("INSERT INTO geodata_roles (user_id, role) VALUES ($1, 'responsable-publication')", [alice.id]);
    const bloque = await alice.client.post(`${API}/admin/versions/${prep.versionId}/publier`).send({ motif: "Contrôles relus, publication décidée" });
    expect(bloque.status).toBe(409);
    expect(bloque.body.motifs).toEqual(["Production de tuiles : droit non qualifié pour cette source"]);
    // L'écran lit le même verdict avant le geste ; une version prête n'a aucun blocage, une version publiée quitte la liste.
    const verdict = (id: string) => alice.client.get(`${API}/admin/versions/${id}/verdict`);
    expect((await verdict(prep.versionId)).body).toMatchObject({ etat: "preparation", blocages: [{ code: "droit-tuiles", message: bloque.body.motifs[0] }] });
    const prete = await publierReference({ cle: "test-verdict-prete", publier: false });
    const { etendue, ...pret } = (await verdict(prete.versionId)).body;
    expect(pret).toEqual({ etat: "preparation", blocages: [] });
    // Étendue des objets, pour avertir d'une emprise qui ne la touche pas : ouest < est, sud < nord.
    expect(etendue).toHaveLength(4);
    expect(etendue[0] < etendue[2] && etendue[1] < etendue[3]).toBe(true);
    const aPublier = async () => (await alice.client.get(`${API}/admin/versions`)).body.versions.filter((v: { etat: string }) => v.etat === "preparation").map((v: { id: string }) => v.id);
    expect(await aPublier()).toEqual(expect.arrayContaining([prep.versionId, prete.versionId]));
    const change = await alice.client.post(`${API}/admin/versions/${prete.versionId}/publier`).send({ motif: "Contrôles relus, publication décidée", empreinte: "0".repeat(64) });
    expect([change.status, change.body.error]).toEqual([409, "version_modifiee"]);
    expect((await alice.client.post(`${API}/admin/versions/${prete.versionId}/publier`).send({ motif: "Contrôles relus, publication décidée" })).status).toBe(200);
    expect(await aPublier()).not.toContain(prete.versionId);
    expect((await verdict("inconnue")).status).toBe(404);
    expect((await alice.client.get(`${API}/admin/roles`)).status).toBe(403);
  });

  it("source provisoire (D-GD-54) : publication refusée et version cachée sans GEODATA_SOURCES_PROVISOIRES ; servie et signalée avec", async () => {
    const avant = process.env["GEODATA_SOURCES_PROVISOIRES"];
    delete process.env["GEODATA_SOURCES_PROVISOIRES"];
    try {
      const qualification = { etat: "provisoire", motif: "Droits du producteur non établis (test).", decision: "D-GD-54" } as const;
      const pub = await compte("gd-provisoire@example.com");
      await pool.query("INSERT INTO geodata_roles (user_id, role) VALUES ($1, 'responsable-publication')", [pub.id]);
      const prep = await publierReference({ cle: "test-provisoire-prep", publier: false, qualification });
      const refus = await pub.client.post(`${API}/admin/versions/${prep.versionId}/publier`).send({ motif: "Contrôles relus, publication décidée" });
      expect(refus.status).toBe(409);
      expect(refus.body.motifs.join(" ")).toMatch(/Source provisoire \(D-GD-54\)/);
      // Une version provisoire déjà publiée (base d'une préproduction copiée, par exemple) n'est servie nulle part.
      const e = await publierReference({ cle: "test-provisoire", qualification });
      const cache = await pub.client.get(`${API}/catalogue`);
      expect(JSON.stringify(cache.body)).not.toContain(e.coucheId);
      expect((await pub.client.get(`${API}/couches/${e.coucheId}`)).status).toBe(404);
      expect((await pub.client.get(`${API}/couches/${e.coucheId}/objets/001`)).status).toBe(404);
      process.env["GEODATA_SOURCES_PROVISOIRES"] = "oui";
      const servie = await pub.client.get(`${API}/couches/${e.coucheId}`);
      expect(servie.status).toBe(200);
      expect(servie.body.version.qualification).toEqual(qualification);
      expect((await pub.client.post(`${API}/admin/versions/${prep.versionId}/publier`).send({ motif: "Contrôles relus, publication décidée" })).status).toBe(200);
      // Une source qualifiée l'est sans rien déclarer.
      expect((await pub.client.get(`${API}/couches/${(await publierReference({ cle: "test-qualifiee" })).coucheId}`)).body.version.qualification).toEqual({ etat: "qualifiee", motif: null, decision: null });
    } finally {
      if (avant === undefined) delete process.env["GEODATA_SOURCES_PROVISOIRES"]; else process.env["GEODATA_SOURCES_PROVISOIRES"] = avant;
    }
  });
  it("emprise couverte (0129) : déclarée à la publication avec sa base, figée ensuite ; absente, elle reste nulle", async () => {
    const pub = await compte("gd-emprise@example.com");
    await pool.query("INSERT INTO geodata_roles (user_id, role) VALUES ($1, 'responsable-publication')", [pub.id]);
    const publier = (id: string, corps?: object) => pub.client.post(`${API}/admin/versions/${id}/publier`).send({ motif: "Contrôles relus, publication décidée", ...corps });
    const enBase = async (id: string) => (await pool.query(
      "SELECT etat, ST_AsText(emprise_couverte) AS emprise, emprise_couverte_base AS base FROM geodata_versions WHERE id = $1", [id])).rows[0];
    const geometrie = { type: "Polygon", coordinates: [[[-9, 30], [-8, 30], [-8, 31], [-9, 31], [-9, 30]]] };
    const base = "Zone couverte indiquée dans la notice du producteur";

    const avec = await publierReference({ cle: "test-emprise", publier: false });
    // Papillon : refusé avec son motif, jamais réparé ; la version reste en préparation.
    const papillon = { type: "Polygon", coordinates: [[[-9, 30], [-8, 31], [-8, 30], [-9, 31], [-9, 30]]] };
    const refus = await publier(avec.versionId, { empriseCouverte: { geometrie: papillon, base } });
    expect(refus.status).toBe(400);
    expect(refus.body.message).toMatch(/^Emprise couverte invalide/);
    expect((await publier(avec.versionId, { empriseCouverte: { geometrie } })).status).toBe(400);
    // Une base faite de lettres sans dessin serait publiée vide, pour toujours.
    expect((await publier(avec.versionId, { empriseCouverte: { geometrie, base: "\u3164\u3164\u3164" } })).status).toBe(400);
    expect(await enBase(avec.versionId)).toEqual({ etat: "preparation", emprise: null, base: null });

    expect((await publier(avec.versionId, { empriseCouverte: { geometrie, base } })).status).toBe(200);
    expect(await enBase(avec.versionId)).toEqual({ etat: "publiee", emprise: "MULTIPOLYGON(((-9 30,-8 30,-8 31,-9 31,-9 30)))", base });
    expect((await pub.client.get(`${API}/couches/${avec.coucheId}`)).body.version.empriseCouverte).toEqual({ base });
    await expect(pool.query("UPDATE geodata_versions SET emprise_couverte = NULL, emprise_couverte_base = NULL WHERE id = $1", [avec.versionId])).rejects.toThrow();
    expect((await enBase(avec.versionId)).base).toBe(base);

    const sans = await publierReference({ cle: "test-sans-emprise", publier: false });
    expect((await publier(sans.versionId)).status).toBe(200);
    expect(await enBase(sans.versionId)).toEqual({ etat: "publiee", emprise: null, base: null });
    expect((await pub.client.get(`${API}/couches/${sans.coucheId}`)).body.version.empriseCouverte).toBeNull();

    // 0186 : une version publiée sans emprise en reçoit une, une seule fois ; rien d'autre ne change avec elle.
    // La liste des versions publiées les donne toutes, même quand plus de 200 préparations sont plus récentes.
    await pool.query(`INSERT INTO geodata_versions (id, source_id, libelle, empreinte, licence, attribution, droits, crs_source, synthetique)
      SELECT 'prep-' || i, v.source_id, 'p' || i, encode(sha256(convert_to('prep-' || i, 'UTF8')), 'hex'), v.licence, v.attribution, v.droits, v.crs_source, true
        FROM geodata_versions v, generate_series(1, 210) i WHERE v.id = $1`, [sans.versionId]);
    const liste = (await pub.client.get(`${API}/admin/versions?etat=publiee`)).body as { total: number; versions: { id: string; etat: string }[] };
    expect(liste.versions.map((v) => v.id)).toEqual(expect.arrayContaining([sans.versionId, avec.versionId]));
    expect(liste.versions.every((v) => v.etat === "publiee")).toBe(true);
    expect(liste.total).toBe(liste.versions.length);
    expect((await pub.client.get(`${API}/admin/versions?etat=autre`)).status).toBe(400);
    const declarer = (corps?: object) => pub.client.post(`${API}/admin/versions/${sans.versionId}/emprise-couverte`).send(corps);
    expect((await declarer()).status).toBe(400);
    await expect(pool.query("UPDATE geodata_versions SET emprise_couverte = ST_Multi(ST_MakeEnvelope(-9, 30, -8, 31, 4326)), emprise_couverte_base = 'Notice', libelle = 'autre' WHERE id = $1", [sans.versionId])).rejects.toThrow();
    expect((await declarer({ empriseCouverte: { geometrie, base } })).status).toBe(200);
    expect(await enBase(sans.versionId)).toEqual({ etat: "publiee", emprise: "MULTIPOLYGON(((-9 30,-8 30,-8 31,-9 31,-9 30)))", base });
    expect((await declarer({ empriseCouverte: { geometrie, base: "Autre base" } })).body.error).toBe("emprise_deja_declaree");
    expect((await enBase(sans.versionId)).base).toBe(base);
  });
  it("B7-1 : la liste dit combien de cartes utilisent la version, sans nom ni propriétaire ; publication et retrait journalisés avec leur motif", async () => {
    const pub = await compte("gd-b7-pub@example.com");
    const autre = await compte("gd-b7-autre@example.com");
    await pool.query("INSERT INTO geodata_roles (user_id, role) VALUES ($1, 'responsable-publication')", [pub.id]);
    const ref = await publierReference({ cle: "test-b7", publier: false });
    const url = `${API}/admin/versions/${ref.versionId}`;
    for (const corps of [undefined, {}, { motif: "x" }, { motif: "          " }])
      expect((await pub.client.post(`${url}/publier`).send(corps)).status).toBe(400);
    expect((await pub.client.post(`${url}/publier`).send({ motif: "Contrôles relus, publication décidée" })).status).toBe(200);
    for (const [c, nom] of [[pub, "Carte fictive A"], [autre, "Carte fictive B"]] as const) {
      expect((await c.client.post(`${API}/cartes`).send({ nom, composition: composition(ref.coucheId, ref.versionId) })).status).toBe(201);
    }
    const liste = await pub.client.get(`${API}/admin/versions`);
    expect(liste.body.total).toBe(1);
    expect(liste.body.versions[0].utilisation).toEqual({ cartes: 2, diagrammes: 0 });
    expect(JSON.stringify(liste.body)).not.toMatch(/Carte fictive|gd-b7-autre/);
    expect((await autre.client.post(`${url}/retirer`).send({ motif: "Tentative sans le rôle requis" })).status).toBe(403);
    expect((await pub.client.post(`${url}/retirer`).send({ motif: "Droits retirés par le producteur" })).status).toBe(200);
    const republiee = await pub.client.post(`${url}/publier`).send({ motif: "Tentative de republication" });
    expect([republiee.status, republiee.body.error]).toEqual([409, "version_retiree"]);
    const traces = await pool.query("SELECT acteur_id, action, details->>'motif' AS motif FROM geodata_journal WHERE ressource = $1 AND resultat = 'succes' AND action IN ('version.publiee', 'version.retiree') ORDER BY id", [ref.versionId]);
    expect(traces.rows).toEqual([
      { acteur_id: pub.id, action: "version.publiee", motif: "Contrôles relus, publication décidée" },
      { acteur_id: pub.id, action: "version.retiree", motif: "Droits retirés par le producteur" },
    ]);
  });
  it("B7-1 : rôle retiré pendant la publication : publiée sous le rôle, ou refusée sans rien écrire", async () => {
    const pub = await compte("gd-b7-course@example.com");
    const adm = await compte("gd-b7-course-admin@example.com");
    await pool.query("INSERT INTO geodata_roles (user_id, role) VALUES ($1, 'administrateur')", [adm.id]);
    for (let tour = 0; tour < 3; tour++) {
      await pool.query("INSERT INTO geodata_roles (user_id, role) VALUES ($1, 'responsable-publication') ON CONFLICT DO NOTHING", [pub.id]);
      const ref = await publierReference({ cle: `test-b7-course-${tour}`, publier: false });
      const [retrait, publication] = await Promise.all([
        adm.client.delete(`${API}/admin/roles/${pub.id}/responsable-publication`).send({ motif: "Départ du service" }),
        pub.client.post(`${API}/admin/versions/${ref.versionId}/publier`).send({ motif: "Contrôles relus, publication décidée" }),
      ]);
      expect(retrait.status).toBe(204);
      expect([200, 403]).toContain(publication.status);
      const { rows: [v] } = await pool.query("SELECT etat FROM geodata_versions WHERE id = $1", [ref.versionId]);
      expect(v.etat).toBe(publication.status === 200 ? "publiee" : "preparation");
    }
  });
  it("B7-2 : rôle donné par l'adresse exacte, motif obligatoire ; de deux retraits simultanés d'administrateur, un seul passe", async () => {
    const a = await compte("gd-b7-admin-a@example.com");
    const b = await compte("gd-b7-admin-b@example.com");
    await pool.query("INSERT INTO geodata_roles (user_id, role) VALUES ($1, 'administrateur')", [a.id]);
    const donner = (email: string, motif = "Second administrateur nommé") => a.client.post(`${API}/admin/roles`).send({ email, role: "administrateur", motif });
    expect((await b.client.post(`${API}/admin/roles`).send({ email: "gd-b7-admin-b@example.com", role: "administrateur", motif: "Tentative sans le rôle" })).status).toBe(403);
    const absent = await donner("gd-b7-admin@example.com");
    expect([absent.status, absent.body.error]).toEqual([404, "compte_introuvable"]);
    expect(JSON.stringify(absent.body)).not.toContain("gd-b7-admin-");
    expect((await donner("gd-b7-admin-b@example.com", "court")).status).toBe(400);
    const retirer = (c: typeof a, id: string, role = "administrateur") => c.client.delete(`${API}/admin/roles/${id}/${role}`).send({ motif: "Changement d'équipe" });
    const seul = await retirer(a, a.id);
    expect([seul.status, seul.body.error]).toEqual([409, "dernier_administrateur"]);
    for (let tour = 0; tour < 3; tour++) {
      const [reste] = (await pool.query("SELECT user_id FROM geodata_roles WHERE role = 'administrateur'")).rows as { user_id: string }[];
      await pool.query("INSERT INTO geodata_roles (user_id, role) VALUES ($1, 'administrateur')", [reste!.user_id === a.id ? b.id : a.id]);
      // Chacun retire son propre rôle : les deux gestes sont permis séparément, jamais ensemble.
      const r = await Promise.all([retirer(a, a.id), retirer(b, b.id)]);
      expect(r.map((x) => x.status).sort()).toEqual([204, 409]);
      expect((await pool.query("SELECT count(*)::int AS n FROM geodata_roles WHERE role = 'administrateur'")).rows[0].n).toBe(1);
    }
    // Un compte retiré pendant qu'il se redonne le rôle : quel que soit l'ordre, il ne reste que l'autre administrateur.
    await pool.query("INSERT INTO geodata_roles (user_id, role) VALUES ($1, 'administrateur'), ($2, 'administrateur') ON CONFLICT DO NOTHING", [a.id, b.id]);
    const seDonner = () => b.client.put(`${API}/admin/roles/${b.id}/administrateur`).send({ motif: "Se redonner le rôle" });
    const [retrait, ...redonnes] = await Promise.all([retirer(a, b.id), seDonner(), seDonner()]);
    expect(retrait.status).toBe(204);
    for (const r of redonnes) expect([200, 403]).toContain(r.status);
    expect((await pool.query("SELECT user_id FROM geodata_roles WHERE role = 'administrateur'")).rows).toEqual([{ user_id: a.id }]);
    for (const motif of ["", "          ", "\u200b".repeat(12), "\u3164".repeat(12), "Départ\u0000 du service", null, 1234567890]) expect((await a.client.put(`${API}/admin/roles/${b.id}/administrateur`).send({ motif })).status).toBe(400);
    const traces = await pool.query("SELECT details->>'motif' AS motif FROM geodata_journal WHERE action = 'role.retire'");
    expect(traces.rows).toEqual([1, 2, 3, 4].map(() => ({ motif: "Changement d'équipe" })));
  });
  it("version publiée immuable et non effaçable ; retrait motivé : la carte garde la référence et l'explique", async () => {
    const alice = await compte("gd-ret@example.com");
    await pool.query("INSERT INTO geodata_roles (user_id, role) VALUES ($1, 'responsable-publication')", [alice.id]);
    const ref = await publierReference();
    // La garde DB-3 masque le texte de l'erreur SQL (QUERY_FAILED) : refus constatés, puis lignes vérifiées intactes.
    await expect(pool.query("UPDATE geodata_versions SET libelle = 'réécrite' WHERE id = $1", [ref.versionId])).rejects.toThrow();
    await expect(pool.query("DELETE FROM geodata_versions WHERE id = $1", [ref.versionId])).rejects.toThrow();
    await expect(pool.query("UPDATE geodata_valeurs SET valeur = 99 WHERE indicateur_id = $1", [ref.indicateurs[0]])).rejects.toThrow();
    expect((await pool.query("SELECT libelle FROM geodata_versions WHERE id = $1", [ref.versionId])).rows).toEqual([{ libelle: "v1" }]);
    expect((await pool.query("SELECT count(*)::int AS n FROM geodata_valeurs WHERE indicateur_id = $1 AND valeur = 99", [ref.indicateurs[0]])).rows[0].n).toBe(0);
    const carte = await alice.client.post(`${API}/cartes`).send({ nom: "Référence", composition: composition(ref.coucheId, ref.versionId) });
    expect((await alice.client.post(`${API}/admin/versions/${ref.versionId}/retirer`).send({})).status).toBe(400);
    expect((await alice.client.post(`${API}/admin/versions/${ref.versionId}/retirer`).send({ motif: "Droits retirés par le producteur" })).status).toBe(200);
    const relue = await alice.client.get(`${API}/cartes/${carte.body.id}`);
    expect(relue.body.composition.couches[0].versionId).toBe(ref.versionId);
    expect(relue.body.disponibilite[ref.coucheId]).toEqual({ etat: "retiree", motif: "Version retirée : Droits retirés par le producteur" });
    // P12 : états de versions — retirée avec motif ; inconnue = absente ; 1 à 20 identifiants.
    expect((await alice.client.get(`${API}/versions/etats?ids=${ref.versionId},absente`)).body.versions).toEqual([
      { id: ref.versionId, etat: "retiree", motifRetrait: "Droits retirés par le producteur" }, { id: "absente", etat: "inconnue" },
    ]);
    expect((await alice.client.get(`${API}/versions/etats`)).status).toBe(400);
    expect((await alice.client.get(`${API}/tuiles/${ref.coucheId}/8/121/107`)).status).toBe(404);
    expect((await alice.client.get(`${API}/catalogue`)).body.couches).toEqual([]);
    const exp = await alice.client.post(`${API}/exports`).send({ carteId: carte.body.id, revisionAttendue: 1 });
    expect(exp.body.etat).toBe("refuse");
    expect(DROITS_IMPORT_PERSONNEL.partage).toBe("refuse");
  });
});

describe("Recherche", () => {
  it("coordonnées étiquetées, paire nue refusée, unité trouvée par nom ou code à zéro initial", async () => {
    const alice = await compte("gd-s@example.com");
    await publierReference();
    expect((await alice.client.get(`${API}/recherche?q=lon -7.6 lat 33.5`)).body.resultats[0]).toMatchObject({ type: "coordonnees", point: { lon: -7.6, lat: 33.5 } });
    expect((await alice.client.get(`${API}/recherche?q=33.5, -7.6`)).body.avertissement.code).toBe("coordonnees-non-etiquetees");
    expect((await alice.client.get(`${API}/recherche?q=unité b`)).body.resultats[0]).toMatchObject({ type: "unite", code: "002" });
    expect((await alice.client.get(`${API}/recherche?q=004`)).body.resultats[0]).toMatchObject({ code: "004" });
  });
});

describe("Une couleur par entité (style categories)", () => {
  it("six unités : six rangs distincts dans l'ordre des noms ; composition « categories » enregistrée ; couche d'un tiers → 404", async () => {
    const alice = await compte("gd-k@example.com");
    const ref = await publierReference();
    const r = await alice.client.get(`${API}/couches/${ref.coucheId}/categories`);
    expect(r.status).toBe(200);
    const cs = r.body.categories as { code: string; nom: string; rang: number }[];
    expect(cs).toHaveLength(6);
    expect(cs.find((c) => c.code === "001")).toEqual({ code: "001", nom: "Unité A", rang: 0 });
    expect(new Set(cs.map((c) => c.rang)).size).toBe(6);
    // Même résultat au second appel (contenu figé).
    expect((await alice.client.get(`${API}/couches/${ref.coucheId}/categories`)).body.categories).toEqual(cs);
    const comp = { ...composition(ref.coucheId, ref.versionId), couches: [{ ...composition(ref.coucheId, ref.versionId).couches[0]!, style: { mode: "categories" } }] };
    const c = await alice.client.post(`${API}/cartes`).send({ nom: "Par entité", composition: comp });
    expect(c.status).toBe(201);
    expect((await alice.client.get(`${API}/cartes/${c.body.id}`)).body.composition).toEqual(comp);
    expect((await alice.client.get(`${API}/couches/gdcou_inconnue/categories`)).status).toBe(404);
  });
});

describe("Couches raster (D-GD-13)", () => {
  it("grille préparée par la chaîne d'import : description, tuile PNG, valeur au point, nodata « non évaluée », droits", async () => {
    const { readFileSync } = await import("node:fs");
    const { lireGeoTiff } = await import("../lib/geodata/raster.js");
    const alice = await compte("gd-r@example.com");
    const r = await lireGeoTiff(readFileSync(new URL("../../test-corpus/geodata/synthetique-raster.tif", import.meta.url)));
    const publierGrille = async (libelle: string, empreinte: string, droits: typeof TOUT) => {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        const e = await ecrireVersion(client, {
          source: { cle: "test-raster", titre: "Raster de test", producteur: "Test", theme: "test", couverture: "Fictive", description: "Jeu synthétique" },
          espaceId: null,
          version: { libelle, empreinte: empreinte.repeat(64), fichierNom: "t.tif", fichierTaille: 1, urlSource: null, recupereLe: null, periode: null, licence: "Test", attribution: "Attribution raster", droits, crsSource: r.crs, precision: null, transformations: [], controles: { ok: true }, synthetique: true },
          couche: { titre: "Grille", description: "", niveau: null, champCode: null, champNom: null, proprietesExposees: [], styleDefaut: { mode: "raster" } },
          objets: [], indicateurs: [], superficie: false, preparePar: null,
          raster: { grille: r.grille, description: { unite: "u", grandeur: "Valeur", palette: "viridis", min: 0, max: 420, classes: null, largeur: r.grille.largeur, hauteur: r.grille.hauteur, emprise: r.grille.emprise } },
        });
        await client.query("UPDATE geodata_versions SET etat = 'publiee', publiee_le = clock_timestamp() WHERE id = $1", [e.versionId]);
        await client.query("COMMIT");
        return e.coucheId;
      } finally { client.release(); }
    };
    const coucheId = await publierGrille("v1", "b", TOUT);
    const c = await alice.client.get(`${API}/couches/${coucheId}`);
    expect(c.body.typeGeometrie).toBe("raster");
    expect(c.body.raster).toMatchObject({ grandeur: "Valeur", unite: "u", largeur: 40, hauteur: 30 });
    const t = await alice.client.get(`${API}/raster/${coucheId}/9/243/210.png`).buffer(true);
    expect(t.status).toBe(200);
    expect(t.headers["content-type"]).toBe("image/png");
    expect((t.body as Buffer).subarray(1, 4).toString("ascii")).toBe("PNG");
    expect((await alice.client.get(`${API}/raster/${coucheId}/valeur?lon=-8.79&lat=30.15`)).body).toMatchObject({ valeur: 225, unite: "u" });
    // P8 (additif) : la valeur au point porte sa version publiée.
    expect((await alice.client.get(`${API}/raster/${coucheId}/valeur?lon=-8.79&lat=30.15`)).body.version.empreinte).toMatch(/^[0-9a-f]{64}$/);
    expect((await alice.client.get(`${API}/raster/${coucheId}/valeur?lon=-8.995&lat=30.295`)).body).toMatchObject({ valeur: null, motif: "sans-donnee" });
    expect((await alice.client.get(`${API}/raster/${coucheId}/valeur?lon=10&lat=10`)).body).toMatchObject({ valeur: null, motif: "hors-emprise" });
    expect((await alice.client.get(`${API}/raster/${coucheId}/valeur?lon=-8.79&lat=30.15`)).body.motif).toBeNull();
    expect((await alice.client.get(`${API}/raster/gdcou_inconnue/0/0/0.png`)).status).toBe(404);
    // Droit « calcul » non qualifié (GWS-439) : la couche reste affichée, sa valeur au point n'est pas lue.
    const sansCalcul = await publierGrille("v2", "c", { ...TOUT, calcul: "inconnu" });
    expect((await alice.client.get(`${API}/raster/${sansCalcul}/9/243/210.png`)).status).toBe(200);
    expect((await alice.client.get(`${API}/raster/${sansCalcul}/valeur?lon=-8.79&lat=30.15`)).body).toMatchObject({ valeur: null, classe: null, motif: "calcul-interdit" });
    // Contenu figé : la grille d'une version publiée ne se modifie pas.
    await expect(pool.query("UPDATE geodata_rasters SET nodata = 1 WHERE couche_id = $1", [coucheId])).rejects.toThrow();
  });
});

describe("Catégories du catalogue (D-GD-14)", () => {
  it("lecture pour tous ; créer, renommer, ordonner, ranger, libérer, supprimer réservés au gestionnaire ; journalisé", async () => {
    const alice = await compte("gd-cat@example.com");
    const ref = await publierReference();
    const sourceId = (await pool.query("SELECT source_id FROM geodata_versions WHERE id = $1", [ref.versionId])).rows[0].source_id as string;
    const lu = await alice.client.get(`${API}/categories`);
    expect(lu.status).toBe(200);
    expect(lu.body.modifiable).toBe(false);
    // Catégories initiales semées une fois (dont « Jeux de test », thème « test »).
    expect(lu.body.categories.find((c: { id: string }) => c.id === "test")).toMatchObject({ libelle: "Jeux de test", themes: ["test"] });
    expect((await alice.client.post(`${API}/categories`).send({ libelle: "Forêts" })).status).toBe(403);
    await pool.query("INSERT INTO geodata_roles (user_id, role) VALUES ($1, 'gestionnaire-donnees')", [alice.id]);
    expect((await alice.client.get(`${API}/categories`)).body.modifiable).toBe(true);
    expect((await alice.client.post(`${API}/categories`).send({ libelle: "x" })).status).toBe(400);
    expect((await alice.client.post(`${API}/categories`).send({ libelle: "jeux DE test" })).status).toBe(400);
    const cree = await alice.client.post(`${API}/categories`).send({ libelle: "  Forêts   et végétation " });
    expect(cree.status).toBe(201);
    expect(cree.body.libelle).toBe("Forêts et végétation");
    const id = cree.body.id as string;
    try {
      expect((await alice.client.patch(`${API}/categories/${id}`).send({ libelle: "Forêts" })).body.libelle).toBe("Forêts");
      expect((await alice.client.patch(`${API}/categories/gdcat_inconnue`).send({ libelle: "Nouvelle" })).status).toBe(404);
      const ids = ((await alice.client.get(`${API}/categories`)).body.categories as { id: string }[]).map((c) => c.id);
      expect((await alice.client.put(`${API}/categories-ordre`).send({ ids: ids.slice(1) })).status).toBe(400);
      const nouvelOrdre = [id, ...ids.filter((x) => x !== id)];
      expect((await alice.client.put(`${API}/categories-ordre`).send({ ids: nouvelOrdre })).status).toBe(200);
      expect(((await alice.client.get(`${API}/categories`)).body.categories as { id: string }[])[0]!.id).toBe(id);
      expect((await alice.client.put(`${API}/categories/${id}/sources/${sourceId}`)).status).toBe(200);
      expect((await alice.client.get(`${API}/categories`)).body.affectations).toEqual({ [sourceId]: id });
      expect((await alice.client.put(`${API}/categories/${id}/sources/gdsrc_inconnue`)).status).toBe(404);
      expect((await alice.client.delete(`${API}/categories-sources/${sourceId}`)).status).toBe(204);
      expect((await alice.client.get(`${API}/categories`)).body.affectations).toEqual({});
      expect((await alice.client.put(`${API}/categories/${id}/sources/${sourceId}`)).status).toBe(200);
    } finally {
      // Supprimer la catégorie ne supprime aucune couche ; son rangement disparaît avec elle.
      expect((await alice.client.delete(`${API}/categories/${id}`)).status).toBe(204);
    }
    expect((await alice.client.get(`${API}/categories`)).body.affectations).toEqual({});
    expect(((await alice.client.get(`${API}/catalogue`)).body.couches as { id: string }[]).map((c) => c.id)).toEqual([ref.coucheId]);
    const actions = (await pool.query("SELECT action FROM geodata_journal WHERE acteur_id = $1 AND action LIKE 'categorie.%'", [alice.id])).rows.map((l) => l.action);
    expect(actions).toEqual(expect.arrayContaining(["categorie.refusee", "categorie.creee", "categorie.renommee", "categorie.ordonnee", "categorie.source_rangee", "categorie.source_liberee", "categorie.supprimee"]));
  });
});

describe("découpage territorial en base (lot H, D-GD-28)", () => {
  // Découpage en base (D-GD-42) : tables sans lien aux comptes, vidées avant chaque cas (la remise à zéro commune ne les touche pas).
  beforeEach(async () => {
    for (const t of ["geodata_decoupage_imports", "geodata_entites_administratives", "geodata_niveaux_administratifs", "geodata_territoires", "geodata_pays"]) await pool.query(`DELETE FROM ${t}`);
  });
  /** Version publiée de limites : unités (code, nom, carré), comme la chaîne d'import. */
  async function publierLimites(cle: string, unites: { code: string; nom: string; x: number; y: number; d: number }[], publier = true) {
    const v = validerGeoJSON({ type: "FeatureCollection", features: unites.map((u) => ({ type: "Feature", properties: { code: u.code, nom: u.nom }, geometry: { type: "Polygon", coordinates: carre(u.x, u.y, u.d) } })) });
    if (!v.ok) throw new Error("jeu de test invalide");
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const e = await ecrireVersion(client, {
        source: { cle, titre: cle, producteur: "Test", theme: "test", couverture: "Fictive", description: "Jeu synthétique" },
        espaceId: null,
        version: { libelle: "v1", empreinte: createHash("sha256").update(cle).digest("hex"), fichierNom: "t.geojson", fichierTaille: 1, urlSource: null, recupereLe: null, periode: null, licence: "Test", attribution: `Attribution ${cle}`, droits: TOUT, crsSource: "CRS84", precision: null, transformations: [], controles: { ok: true }, synthetique: true },
        couche: { titre: cle, description: "", niveau: "TEST", champCode: "code", champNom: "nom", proprietesExposees: ["code", "nom"], styleDefaut: { mode: "simple", couleur: "#123456" } },
        objets: v.objets, indicateurs: [], superficie: false, preparePar: null,
      });
      if (publier) await client.query("UPDATE geodata_versions SET etat = 'publiee', publiee_le = clock_timestamp() WHERE id = $1", [e.versionId]);
      await client.query("COMMIT");
      return e.versionId;
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
    }
  }
  /**
   * Découpage synthétique (D-GD-42) importé par la commande d'import unique, depuis un dossier de données comme celui
   * livré : déclaration, table des niveaux, entités (code, niveau, parent), fichier source. Aucun nom réel.
   */
  function dossierDecoupage(entites: [string, string, string | null][], niveaux: [string, number][] = [["region", 1], ["province", 2]]) {
    const d = mkdtempSync(join(tmpdir(), "gd-decoupage-"));
    mkdirSync(join(d, "decoupage", "originaux"), { recursive: true });
    const ecrire = (f: string, t: string) => { writeFileSync(join(d, f), t); return { fichier: f, empreinte: createHash("sha256").update(t).digest("hex") }; };
    const original = ecrire("decoupage/originaux/source.txt", `source synthétique ${entites.length}`);
    const noms: Record<string, [string, string]> = { region: ["Région", "Régions"], province: ["Province", "Provinces"] };
    const nv = ecrire("decoupage/zz-niveaux.csv", `pays,code,rang,singulier,pluriel,fiche\n${niveaux.map(([c, r]) => `ZZ,${c},${r},${(noms[c] ?? [`Niveau ${c}`, `Niveaux ${c}`]).join(",")},`).join("\n")}\n`);
    const en = ecrire("decoupage/zz-entites.csv", `pays,code,niveau,parent,nom,nom_ar,type\n${entites.map(([c, n, p]) => `ZZ,${c},${n},${p ?? ""},Unité ${c},,${n}`).join("\n")}\n`);
    writeFileSync(join(d, "decoupage", "zz.json"), JSON.stringify({ pays: "ZZ", nomPays: "Pays synthétique", source: "Jeu synthétique", original, niveaux: nv, entites: en }));
    return d;
  }
  async function importerZZ(entites: [string, string, string | null][], niveaux?: [string, number][]) {
    const client = await pool.connect();
    try { return await importerDecoupage(client, dossierDecoupage(entites, niveaux), "decoupage/zz.json"); } finally { client.release(); }
  }
  const ENTITES_ZZ: [string, string, string | null][] = [["1", "region", null], ["2", "region", null], ["1001", "province", "1"], ["2001", "province", "2"], ["9001", "province", null]];
  const niveau = (rang: 1 | 2, parent: "decoupage" | "inclusion" = "decoupage") => parent === "decoupage"
    ? { pays: "ZZ", nomPays: "Pays synthétique", niveau: rang === 1 ? "region" : "province" }
    : { pays: "ZZ", nomPays: "Pays synthétique", rang, niveau: rang === 1 ? { singulier: "Région", pluriel: "Régions" } : { singulier: "Province", pluriel: "Provinces" }, parent: "inclusion" as const };

  it("import unique du découpage (D-GD-42) : relancé sur le même fichier, rien ; nouveau fichier, mise à jour par code sans doublon", async () => {
    const b1 = await importerZZ(ENTITES_ZZ);
    expect(b1).toMatchObject({ deja: false, entites: 5, niveaux: 2, ajoutees: ["1", "1001", "2", "2001", "9001"], modifiees: [], retirees: [], sansParent: ["9001"] });
    expect(await importerZZ(ENTITES_ZZ)).toMatchObject({ deja: true, ajoutees: [] });
    const compte = async () => (await pool.query("SELECT count(*)::int AS n, count(DISTINCT code)::int AS d FROM geodata_entites_administratives WHERE pays = 'ZZ' AND retire_le IS NULL")).rows[0];
    expect(await compte()).toEqual({ n: 5, d: 5 });
    // Nouveau fichier : un niveau intercalé, une entité renommée de parent, une entité absente (retirée, jamais effacée).
    const b2 = await importerZZ([["1", "region", null], ["2", "region", null], ["1001", "province", "1"], ["2001", "province", "1"], ["10011", "district", "1001"]], [["region", 1], ["province", 2], ["district", 3]]);
    expect(b2).toMatchObject({ deja: false, niveaux: 3, ajoutees: ["10011"], modifiees: ["2001"], retirees: ["9001"], sansParent: [] });
    expect(await compte()).toEqual({ n: 5, d: 5 });
    expect((await pool.query("SELECT count(*)::int AS n FROM geodata_entites_administratives WHERE pays = 'ZZ'")).rows[0].n).toBe(6);
    expect((await pool.query("SELECT count(*)::int AS n FROM geodata_decoupage_imports WHERE pays = 'ZZ'")).rows[0].n).toBe(2);
    // Incohérence (parent d'un niveau qui n'est pas plus global) : refusée, la base reste dans son état précédent.
    await expect(importerZZ([["1", "province", null], ["1001", "region", "1"]])).rejects.toThrow(/pas plus global/);
    expect(await compte()).toEqual({ n: 5, d: 5 });
  });

  it("chargement depuis des versions publiées (provinces d'abord) : parents par le découpage en base, code hors découpage écarté, rechargement sans effet", async () => {
    await importerZZ(ENTITES_ZZ);
    const vp = await publierLimites("terr-provinces", [{ code: "1001", nom: "P Nord", x: -8, y: 31, d: 0.1 }, { code: "2001", nom: "P Sud", x: -8, y: 30, d: 0.1 }, { code: "contour:x", nom: "Hors code", x: -7, y: 30, d: 0.1 }]);
    const vr = await publierLimites("terr-regions", [{ code: "1", nom: "R Nord", x: -8.2, y: 30.9, d: 0.5 }, { code: "2", nom: "R Sud", x: -8.2, y: 29.9, d: 0.5 }]);
    expect((await chargerTerritoires(pool, vp, niveau(2))).unites).toBe(2);
    expect(await chargerTerritoires(pool, vr, niveau(1))).toMatchObject({ unites: 2, deja: false });
    expect(await chargerTerritoires(pool, vr, niveau(1))).toMatchObject({ deja: true });
    const { rows } = await pool.query("SELECT code, parent_code FROM geodata_territoires WHERE pays = 'ZZ' AND rang = 2 ORDER BY code");
    expect(rows).toEqual([{ code: "1001", parent_code: "1" }, { code: "2001", parent_code: "2" }]);
    // Nouvel import du découpage sans nouvelle version de la couche : 2001 retirée, 2002 nouvelle (sans contour) —
    // le rechargement rapproche les unités du découpage en base (2001 ne reste pas servie).
    await importerZZ([["1", "region", null], ["2", "region", null], ["1001", "province", "1"], ["2002", "province", "2"]]);
    expect(await chargerTerritoires(pool, vp, niveau(2))).toMatchObject({ deja: false, unites: 1 });
    expect((await pool.query("SELECT code FROM geodata_territoires WHERE pays = 'ZZ' AND rang = 2")).rows).toEqual([{ code: "1001" }]);
    expect(await chargerTerritoires(pool, vp, niveau(2))).toMatchObject({ deja: true, unites: 1 });
    // Niveau absent du découpage en base : refus explicite (jamais de niveau deviné).
    await expect(chargerTerritoires(pool, vp, { pays: "ZZ", nomPays: "Pays synthétique", niveau: "inconnu" })).rejects.toThrow(/absent du découpage/);
  });

  it("règle « inclusion » (pays sans découpage importé) : parent = unité du rang supérieur qui contient l'unité", async () => {
    const vr = await publierLimites("incl-regions", [{ code: "A", nom: "Grande A", x: -8.5, y: 30.5, d: 1 }]);
    const vp = await publierLimites("incl-provinces", [{ code: "a1", nom: "Petite a1", x: -8.2, y: 30.7, d: 0.2 }, { code: "b1", nom: "Ailleurs", x: -5, y: 30, d: 0.2 }]);
    await chargerTerritoires(pool, vr, niveau(1, "inclusion"));
    await chargerTerritoires(pool, vp, niveau(2, "inclusion"));
    const { rows } = await pool.query("SELECT code, parent_code FROM geodata_territoires WHERE pays = 'ZZ' AND rang = 2 ORDER BY code");
    expect(rows).toEqual([{ code: "a1", parent_code: "A" }, { code: "b1", parent_code: null }]);
  });

  it("déclaration corrigée sans nouvelle donnée : nom du pays et du niveau répercutés, parents recalculés si la règle change", async () => {
    await importerZZ(ENTITES_ZZ);
    const vr = await publierLimites("decl-regions", [{ code: "1", nom: "R Nord", x: -8.2, y: 30.9, d: 0.5 }]);
    const vp = await publierLimites("decl-provinces", [{ code: "1001", nom: "P codée", x: -8, y: 31, d: 0.1 }, { code: "9001", nom: "P sans parent", x: -8.1, y: 31.2, d: 0.1 }, { code: "contour:x", nom: "Hors code", x: -8.15, y: 31, d: 0.05 }]);
    await chargerTerritoires(pool, vr, niveau(1));
    expect(await chargerTerritoires(pool, vp, niveau(2))).toMatchObject({ deja: false, unites: 2 });
    const parents = async () => (await pool.query("SELECT code, parent_code FROM geodata_territoires WHERE pays = 'ZZ' AND rang = 2 ORDER BY code")).rows;
    expect(await parents()).toEqual([{ code: "1001", parent_code: "1" }, { code: "9001", parent_code: null }]);
    // Même version, nom du pays corrigé, même règle : rien n'est rechargé, la déclaration est répercutée.
    expect(await chargerTerritoires(pool, vp, { ...niveau(2), nomPays: "Pays synthétique (corrigé)" })).toMatchObject({ deja: true, unites: 2 });
    const [p] = (await pool.query("SELECT nom, niveaux -> '2' ->> 'pluriel' AS pluriel, niveaux -> '2' ->> 'parent' AS regle FROM geodata_pays WHERE code = 'ZZ'")).rows;
    expect(p).toEqual({ nom: "Pays synthétique (corrigé)", pluriel: "Provinces", regle: "decoupage" });
    // Règle changée (« inclusion ») : le rang est rebâti — les codes admis changent (« contour:x » entre) — et les
    // parents sont recalculés par la nouvelle règle.
    expect(await chargerTerritoires(pool, vp, niveau(2, "inclusion"))).toMatchObject({ deja: false, unites: 3 });
    expect(await parents()).toEqual([{ code: "1001", parent_code: "1" }, { code: "9001", parent_code: "1" }, { code: "contour:x", parent_code: "1" }]);
    // Retour au découpage en base : « contour:x » ressort, le parent de 9001 redevient inconnu (jamais inventé).
    expect(await chargerTerritoires(pool, vp, niveau(2))).toMatchObject({ deja: false, unites: 2 });
    expect(await parents()).toEqual([{ code: "1001", parent_code: "1" }, { code: "9001", parent_code: null }]);
  });

  it("profondeur variable (D-GD-42) : ancêtres et enfants par le lien parent, niveaux réels au point, découpage servi à l'interface", async () => {
    const alice = await compte("gd-prof@example.com");
    // R › P › C (ville) › G (regroupement) › A (arrondissement) ; R › P › K (commune ordinaire).
    await importerZZ([["1", "region", null], ["11", "province", "1"], ["111", "commune", "11"], ["112", "commune", "11"], ["1110", "groupe", "111"], ["11101", "arrondissement", "1110"]],
      [["region", 1], ["province", 2], ["commune", 3], ["groupe", 4], ["arrondissement", 5]]);
    // Une couche par niveau (une nouvelle version d'un niveau remplace l'ancienne) : les deux communes dans la même couche.
    const charger = async (cle: string, rang: number, unites: { code: string; x: number; y: number; d: number }[]) => {
      const v = await publierLimites(cle, unites.map((u) => ({ ...u, nom: `U${u.code}` })));
      await chargerTerritoires(pool, v, { pays: "ZZ", nomPays: "Pays synthétique", niveau: ["region", "province", "commune", "groupe", "arrondissement"][rang - 1]! });
    };
    await charger("p-r", 1, [{ code: "1", x: -9, y: 30, d: 2 }]);
    await charger("p-p", 2, [{ code: "11", x: -9, y: 30, d: 1.5 }]);
    await charger("p-c", 3, [{ code: "111", x: -9, y: 30, d: 0.5 }, { code: "112", x: -8, y: 31, d: 0.3 }]);
    await charger("p-g", 4, [{ code: "1110", x: -9, y: 30, d: 0.4 }]);
    await charger("p-a", 5, [{ code: "11101", x: -9, y: 30, d: 0.2 }]);
    const u = (await alice.client.get(`${API}/territoires/ZZ/unites/11101`)).body;
    expect(u.ancetres.map((a: { code: string }) => a.code)).toEqual(["1", "11", "111", "1110"]);
    expect((await alice.client.get(`${API}/territoires/ZZ/unites?parent=111`)).body.unites.map((x: { code: string }) => x.code)).toEqual(["1110"]);
    expect((await alice.client.get(`${API}/territoires/ZZ/unites/111`)).body.enfants).toBe(1);
    expect((await alice.client.get(`${API}/territoires/ZZ/point?lon=-8.9&lat=30.1`)).body.unites.map((x: { rang: number }) => x.rang)).toEqual([5, 4, 3, 2, 1]);
    expect((await alice.client.get(`${API}/territoires/ZZ/point?lon=-7.9&lat=31.1`)).body.unites.map((x: { rang: number }) => x.rang)).toEqual([3, 2, 1]);
    const dec = (await alice.client.get(`${API}/territoires/ZZ/decoupage`)).body;
    expect(dec.niveaux.map((n: { code: string; rang: number }) => [n.code, n.rang])).toEqual([["region", 1], ["province", 2], ["commune", 3], ["groupe", 4], ["arrondissement", 5]]);
    expect(dec.entites).toContainEqual({ code: "11101", parent: "1110", niveau: "arrondissement" });
    expect((await alice.client.get(`${API}/territoires/XX/decoupage`)).body).toEqual({ pays: "XX", niveaux: [], entites: [] });
  });

  it("recherche par le nom : unités de tout niveau et lieux publiés, homonymes distingués par leur territoire, rien d'une version non publiée", async () => {
    const alice = await compte("gd-recherche@example.com");
    const chercher = async (q: string) => (await alice.client.get(`${API}/territoires/recherche?q=${encodeURIComponent(q)}`)).body as RechercheTerritoriale;
    expect((await alice.client.get(`${API}/territoires/recherche?q=a`)).status).toBe(400);
    expect(await chercher("Sidi")).toEqual({ unites: [], lieux: [], suite: false });
    await importerZZ(ENTITES_ZZ);
    const vr = await publierLimites("rech-regions", [{ code: "1", nom: "Région du Nord", x: -9, y: 30, d: 1 }, { code: "2", nom: "Région du Sud", x: -7, y: 30, d: 1 }]);
    const vp = await publierLimites("rech-provinces", [{ code: "1001", nom: "Sidi-Éssai", x: -9, y: 30, d: 0.5 }, { code: "2001", nom: "Sidi Essai", x: -7, y: 30, d: 0.5 }]);
    await chargerTerritoires(pool, vr, niveau(1));
    await chargerTerritoires(pool, vp, niveau(2));
    await publierLimites("rech-lieux", [{ code: "L1", nom: "Port de l'Essai", x: -8.9, y: 30.1, d: 0.01 }, { code: "L2", nom: "Port de l'Essai", x: -6.9, y: 30.1, d: 0.01 }, { code: "L3", nom: "Port du large", x: -20, y: 20, d: 0.01 }]);
    await publierLimites("rech-attente", [{ code: "A1", nom: "Port en attente", x: -8.9, y: 30.1, d: 0.01 }], false);
    // Accents, casse et tirets ne comptent pas ; le territoire distingue les homonymes.
    const villes = await chercher("sidi essai");
    expect(villes.unites.map((u) => [u.code, u.nom, u.niveau, u.ancetres]).sort()).toEqual([["1001", "Sidi-Éssai", "Province", ["Région du Nord"]], ["2001", "Sidi Essai", "Province", ["Région du Sud"]]]);
    expect(villes.lieux).toEqual([]);
    const ports = await chercher("port");
    expect(ports.unites).toEqual([]);
    expect(ports.lieux.map((l) => [l.nom, l.source, l.couche, l.attribution, l.unite?.code ?? null, l.unite?.ancetres ?? null]).sort()).toEqual([
      ["Port de l'Essai", "rech-lieux", "rech-lieux", "Attribution rech-lieux", "1001", ["Région du Nord"]],
      ["Port de l'Essai", "rech-lieux", "rech-lieux", "Attribution rech-lieux", "2001", ["Région du Sud"]],
      ["Port du large", "rech-lieux", "rech-lieux", "Attribution rech-lieux", null, null]]);
    // Un lieu dont le code est celui d'une unité posée ailleurs est un autre lieu ; au même endroit, c'est l'unité.
    await publierLimites("rech-codes", [{ code: "1001", nom: "Phare lointain", x: -20, y: 20, d: 0.01 }, { code: "2001", nom: "Phare voisin", x: -7, y: 30, d: 0.01 }]);
    expect((await chercher("phare")).lieux.map((l) => l.nom)).toEqual(["Phare lointain"]);
    // La saisie commence un mot, jamais au milieu ; ponctuation seule : rien.
    expect((await chercher("ssai")).unites).toEqual([]);
    expect(await chercher("%_'-")).toEqual({ unites: [], lieux: [], suite: false });
  });

  it("API : pays et niveaux de la base, unités d'un niveau, unité avec ancêtres, contour et attribution ; version non publiée refusée", async () => {
    const alice = await compte("gd-terr@example.com");
    expect((await alice.client.get(`${API}/territoires`)).body).toEqual({ pays: [] });
    await importerZZ(ENTITES_ZZ);
    const vr = await publierLimites("api-regions", [{ code: "1", nom: "R Nord", x: -8.2, y: 30.9, d: 0.5 }]);
    const vp = await publierLimites("api-provinces", [{ code: "1001", nom: "P Nord", x: -8, y: 31, d: 0.1 }]);
    await chargerTerritoires(pool, vr, niveau(1));
    await chargerTerritoires(pool, vp, niveau(2));
    const pays = (await alice.client.get(`${API}/territoires`)).body.pays;
    expect(pays).toEqual([{ code: "ZZ", nom: "Pays synthétique", niveaux: [{ rang: 1, singulier: "Région", pluriel: "Régions", unites: 1 }, { rang: 2, singulier: "Province", pluriel: "Provinces", unites: 1 }], versions: [vr, vp].sort() }]);
    const racine = (await alice.client.get(`${API}/territoires/ZZ/unites`)).body.unites;
    expect(racine.map((u: { code: string }) => u.code)).toEqual(["1"]);
    expect(racine[0].emprise.map((x: number) => Number(x.toFixed(1)))).toEqual([-8.2, 30.9, -7.7, 31.4]);
    expect((await alice.client.get(`${API}/territoires/ZZ/unites?parent=1`)).body.unites.map((u: { nom: string }) => u.nom)).toEqual(["P Nord"]);
    const u = (await alice.client.get(`${API}/territoires/ZZ/unites/1001`)).body;
    expect(u).toMatchObject({ code: "1001", nom: "P Nord", rang: 2, ancetres: [{ code: "1", nom: "R Nord", rang: 1 }], enfants: 0, attribution: "Attribution api-provinces" });
    expect(u.contour.type).toBe("Polygon");
    expect((await alice.client.get(`${API}/territoires/ZZ/unites/9999`)).status).toBe(404);
    expect((await alice.client.get(`${API}/territoires/zz/unites`)).status).toBe(400);
    // Unités contenant un point (D-GD-34) : de la plus élémentaire à la plus globale, avec la couche de leur version ;
    // hors de tout découpage : liste vide ; coordonnées invalides refusées.
    const auPoint = (await alice.client.get(`${API}/territoires/ZZ/point?lon=-7.98&lat=31.02`)).body.unites;
    expect(auPoint.map((x: { code: string; rang: number }) => [x.code, x.rang])).toEqual([["1001", 2], ["1", 1]]);
    expect(auPoint[0]).toMatchObject({ pays: "ZZ", nom: "P Nord", versionId: vp });
    expect(typeof auPoint[0].coucheId).toBe("string");
    expect(u).toMatchObject({ versionId: vp, coucheId: auPoint[0].coucheId });
    expect((await alice.client.get(`${API}/territoires/ZZ/point?lon=10&lat=10`)).body).toEqual({ unites: [] });
    expect((await alice.client.get(`${API}/territoires/XX/point?lon=-7.98&lat=31.02`)).body).toEqual({ unites: [] });
    expect((await alice.client.get(`${API}/territoires/ZZ/point?lon=abc&lat=1`)).status).toBe(400);
    // Tableau de bord (D-GD-37) : définition et concepts lus en base, sur une version publiée ; langue contrôlée.
    expect((await alice.client.get(`${API}/tableau-de-bord?pays=ZZ`)).status).toBe(404);
    await pool.query("INSERT INTO geodata_tableaux_bord (version_id, pays, zone_code, zone_nom, definition) VALUES ($1, 'ZZ', '1', 'R Nord', $2)", [vr, JSON.stringify({ pays: "ZZ", zone: { code: "1", nom: "R Nord" }, blocs: [] })]);
    await pool.query("INSERT INTO geodata_concepts (version_id, langue, ordre, titre, texte, source) VALUES ($1, 'fr', 0, 'Concept', 'Texte', 'Source test')", [vr]);
    const bord = (await alice.client.get(`${API}/tableau-de-bord?pays=ZZ`)).body;
    expect(bord).toMatchObject({ pays: "ZZ", versionId: vr, zone: { code: "1", nom: "R Nord" }, concepts: { fr: 1 } });
    expect(typeof bord.zone.coucheId).toBe("string");
    expect((await alice.client.get(`${API}/tableau-de-bord/concepts?pays=ZZ&langue=fr`)).body).toEqual({ langue: "fr", source: "Source test", concepts: [{ titre: "Concept", texte: "Texte" }] });
    expect((await alice.client.get(`${API}/tableau-de-bord/concepts?pays=ZZ&langue=ar`)).body).toEqual({ langue: "ar", source: null, concepts: [] });
    expect((await alice.client.get(`${API}/tableau-de-bord/concepts?pays=ZZ&langue=de`)).status).toBe(400);
    const nonPubliee = await publierLimites("api-brouillon", [{ code: "3", nom: "R3", x: 0, y: 0, d: 0.1 }], false);
    await expect(chargerTerritoires(pool, nonPubliee, niveau(1))).rejects.toThrow(/non publiée/);
    // Depuis une fiche : unité retrouvée par la version de sa couche, avec son pays.
    expect((await alice.client.get(`${API}/territoires/version/${vp}/unites/1001`)).body).toMatchObject({ pays: "ZZ", code: "1001", ancetres: [{ code: "1" }] });
    expect((await alice.client.get(`${API}/territoires/version/${vr}/unites/1001`)).status).toBe(404);
    // Version retirée : ses unités ne sont plus servies (pays, listes, détail), sans attendre un nouveau chargement.
    await pool.query("UPDATE geodata_versions SET etat = 'retiree', retiree_le = now(), motif_retrait = 'Remplacée (test)' WHERE id = $1", [vp]);
    expect((await alice.client.get(`${API}/territoires`)).body.pays[0]).toMatchObject({ niveaux: [{ rang: 1 }], versions: [vr] });
    expect((await alice.client.get(`${API}/territoires/ZZ/unites?parent=1`)).body.unites).toEqual([]);
    expect((await alice.client.get(`${API}/territoires/ZZ/unites/1001`)).status).toBe(404);
    expect((await alice.client.get(`${API}/territoires/version/${vp}/unites/1001`)).status).toBe(404);
  });
});

describe("métadonnées de source (D-GD-30) : la fiche fait foi", () => {
  it("une nouvelle version d'une source existante met à jour titre, thème et description de la source", async () => {
    const base = { espaceId: null, couche: { titre: "c", description: "", niveau: "TEST", champCode: "code", champNom: "nom", proprietesExposees: ["code", "nom"], styleDefaut: { mode: "simple" as const, couleur: "#123456" } }, objets: [], indicateurs: [], superficie: false, preparePar: null };
    const version = (e: string) => ({ libelle: "v", empreinte: createHash("sha256").update(e).digest("hex"), fichierNom: "t.geojson", fichierTaille: 1, urlSource: null, recupereLe: null, periode: null, licence: "Test", attribution: "A", droits: TOUT, crsSource: "CRS84", precision: null, transformations: [], controles: { ok: true }, synthetique: true });
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await ecrireVersion(client, { ...base, source: { cle: "meta-src", titre: "Ancien titre", producteur: "P", theme: "population", couverture: "C", description: "d1" }, version: version("a") });
      await ecrireVersion(client, { ...base, source: { cle: "meta-src", titre: "Nouveau titre", producteur: "P", theme: "limites-administratives", couverture: "C", description: "d2" }, version: version("b") });
      await client.query("COMMIT");
    } finally { client.release(); }
    const [s] = (await pool.query("SELECT titre, theme, description, (SELECT count(*)::int FROM geodata_versions v WHERE v.source_id = s.id) AS n FROM geodata_sources s WHERE cle = 'meta-src'")).rows;
    expect(s).toEqual({ titre: "Nouveau titre", theme: "limites-administratives", description: "d2", n: 2 });
  });
});

describe("archive en base des fichiers de données livrés (D-GD-29)", () => {
  it("copie chaque fichier tel quel ; inchangé non réécrit ; modifié remplacé ; plus livré marqué retiré, jamais effacé", async () => {
    const { mkdtempSync, mkdirSync, writeFileSync, rmSync } = await import("node:fs");
    const { join } = await import("node:path");
    const { tmpdir } = await import("node:os");
    const dossier = mkdtempSync(join(tmpdir(), "gd-fichiers-"));
    mkdirSync(join(dossier, "donnees"));
    writeFileSync(join(dossier, "zz-test.json"), JSON.stringify({ cle: "zz-test", version: { fichier: "donnees/zz-test.csv" } }));
    writeFileSync(join(dossier, "donnees", "zz-test.csv"), "code;valeur\n1;\n");
    writeFileSync(join(dossier, "donnees", "zz-extrait.geojson"), "{}");
    await pool.query("DELETE FROM geodata_fichiers");
    expect(await archiverFichiers(pool, dossier)).toMatchObject({ ajoutes: 3, modifies: 0, inchanges: 0, retires: 0 });
    const lignes = (await pool.query("SELECT chemin, role, source_cle, taille, convert_from(contenu, 'UTF8') AS texte FROM geodata_fichiers ORDER BY chemin")).rows;
    expect(lignes).toEqual([
      { chemin: "donnees/zz-extrait.geojson", role: "extrait", source_cle: null, taille: "2", texte: "{}" },
      { chemin: "donnees/zz-test.csv", role: "donnees", source_cle: "zz-test", taille: "15", texte: "code;valeur\n1;\n" },
      expect.objectContaining({ chemin: "zz-test.json", role: "fiche", source_cle: "zz-test" }),
    ]);
    expect(await archiverFichiers(pool, dossier)).toMatchObject({ ajoutes: 0, modifies: 0, inchanges: 3, retires: 0 });
    writeFileSync(join(dossier, "donnees", "zz-test.csv"), "code;valeur\n1;2\n");
    rmSync(join(dossier, "donnees", "zz-extrait.geojson"));
    expect(await archiverFichiers(pool, dossier)).toMatchObject({ ajoutes: 0, modifies: 1, inchanges: 1, retires: 1 });
    const [retire] = (await pool.query("SELECT retire_le IS NOT NULL AS retire FROM geodata_fichiers WHERE chemin = 'donnees/zz-extrait.geojson'")).rows;
    expect(retire).toEqual({ retire: true });
    const [csv] = (await pool.query("SELECT convert_from(contenu, 'UTF8') AS texte FROM geodata_fichiers WHERE chemin = 'donnees/zz-test.csv'")).rows;
    expect(csv).toEqual({ texte: "code;valeur\n1;2\n" });
    await pool.query("DELETE FROM geodata_fichiers");
  });
});

describe("BD-8 — import et consultation GeoData (constats B1, B2, F-12)", () => {
  it("une source commune n'a jamais deux versions de même empreinte, même concurrentes (index unique)", async () => {
    const ref = await publierReference({ cle: "bd8-unique" });
    const [v] = (await pool.query("SELECT source_id, empreinte FROM geodata_versions WHERE id = $1", [ref.versionId])).rows;
    await expect(pool.query(
      "INSERT INTO geodata_versions (id, source_id, libelle, empreinte, licence, attribution, droits, crs_source) VALUES ('gdver_bd8_doublon', $1, 'v', $2, 'T', 'T', '{}', 'CRS84')",
      [v.source_id, v.empreinte],
    )).rejects.toThrow();
    expect((await pool.query("SELECT count(*)::int AS n FROM geodata_versions WHERE source_id = $1", [v.source_id])).rows[0].n).toBe(1);
  });
  it("tuiles d'une version commune publiée : ETag stable, 304 sans recalcul après le contrôle d'accès ; tiers sans accès : 404", async () => {
    const alice = await compte("gd-etag@example.com");
    const ref = await publierReference({ cle: "bd8-etag" });
    const t = await alice.client.get(`${API}/tuiles/${ref.coucheId}/8/123/103`);
    expect(t.status).toBe(200);
    expect(t.headers["cache-control"]).toBe("private, max-age=300");
    const etag = t.headers["etag"] as string;
    expect(etag).toMatch(/^"[A-Za-z0-9_-]{32}"$/);
    expect((await alice.client.get(`${API}/tuiles/${ref.coucheId}/8/123/103`)).headers["etag"]).toBe(etag);
    expect((await alice.client.get(`${API}/tuiles/${ref.coucheId}/8/123/103`).set("If-None-Match", etag)).status).toBe(304);
    expect((await alice.client.get(`${API}/tuiles/${ref.coucheId}/8/123/103?regrouper=1`)).headers["etag"]).not.toBe(etag);
    const etq = await alice.client.get(`${API}/etiquettes/${ref.coucheId}/8/123/103`);
    expect(etq.headers["etag"]).not.toBe(etag);
    expect((await alice.client.get(`${API}/etiquettes/${ref.coucheId}/8/123/103`).set("If-None-Match", etq.headers["etag"] as string)).status).toBe(304);
    // Retirée : plus servie, même avec l'ETag d'avant (le contrôle d'accès précède la validation).
    await pool.query("UPDATE geodata_versions SET etat = 'retiree', retiree_le = now(), motif_retrait = 'Retrait (test)' WHERE id = $1", [ref.versionId]);
    expect((await alice.client.get(`${API}/tuiles/${ref.coucheId}/8/123/103`).set("If-None-Match", etag)).status).toBe(404);
  });
  it("espace personnel : créé une fois, puis seulement relu (aucune écriture par tuile)", async () => {
    const alice = await compte("gd-espace-lu@example.com");
    const e1 = (await alice.client.get(`${API}/espace`)).body;
    const ref = await publierReference({ cle: "bd8-espace" });
    for (let i = 0; i < 3; i++) expect((await alice.client.get(`${API}/tuiles/${ref.coucheId}/8/123/103`)).status).toBe(200);
    expect((await alice.client.get(`${API}/espace`)).body).toEqual(e1);
    expect((await pool.query("SELECT count(*)::int AS n FROM geodata_espaces WHERE proprietaire_id = $1", [alice.id])).rows[0].n).toBe(1);
  });
});

it("SRC-6c lit le motif de chaque édition épinglée et garde la préparation privée", async () => {
  const { client } = await compte("gd-src6c@example.com");
  const ancienne = await publierReference({ point: "non-publiee" });
  const nouvelle = await publierReference({ point: "indisponible", libelle: "v2", publier: false });
  const id = nouvelle.indicateurs[0]!;
  const lignes = async () => (await pool.query(
    "SELECT code, valeur, motif_absence FROM geodata_valeurs WHERE indicateur_id = $1 ORDER BY code", [id],
  )).rows;
  const attendues = ["indisponible", "non-publiee", null, "sans-objet", "sans-objet", "non-appariee"]
    .map((motifAbsence, i) => ({ code: `00${i + 1}`, valeur: motifAbsence === null ? 0 : null, motifAbsence }));
  expect(await lignes()).toEqual(attendues.map(({ code, valeur, motifAbsence }) => ({ code, valeur, motif_absence: motifAbsence })));
  // DB-3 ne possède pas les tables du socle. Rejouer la partie concernée sur
  // une copie temporaire avec la contrainte et la ligne réelles, sans toucher au journal.
  const db = await pool.connect();
  try {
    await db.query("BEGIN");
    const journal = await db.query<{ version: string }>("SELECT version FROM public.schema_migrations");
    const versions = new Set(journal.rows.map(r => r.version));
    expect(versions.has("0058")).toBe(true);
    await db.query("CREATE TEMP TABLE geodata_valeurs (LIKE public.geodata_valeurs INCLUDING CONSTRAINTS) ON COMMIT DROP");
    await db.query("INSERT INTO pg_temp.geodata_valeurs SELECT * FROM public.geodata_valeurs WHERE indicateur_id = $1 AND code = '001'", [id]);
    const sql = readFileSync(new URL("../db/init.sql", import.meta.url), "utf8");
    const extrait = (s: string) => s.match(/^CREATE TABLE IF NOT EXISTS geodata_valeurs \([^;]+;|^ALTER TABLE geodata_valeurs .*motif_absence_check.*;$/gm) ?? [];
    expect(extrait(sql)).toHaveLength(3);
    for (const instruction of extrait(soclePourRejeu(sql, versions))) await db.query(instruction);
    expect((await db.query("SELECT motif_absence FROM pg_temp.geodata_valeurs")).rows).toEqual([{ motif_absence: "indisponible" }]);
    // La garde DB-3 masque les erreurs PostgreSQL. Vérifier les deux noms côté serveur.
    await db.query(`DO $$
      DECLARE nom text;
      BEGIN
        BEGIN
          UPDATE pg_temp.geodata_valeurs SET motif_absence = 'inconnu';
          RAISE EXCEPTION 'Motif inconnu admis';
        EXCEPTION WHEN check_violation THEN
          GET STACKED DIAGNOSTICS nom = CONSTRAINT_NAME;
          IF nom <> 'geodata_valeurs_motif_absence_check' THEN RAISE; END IF;
        END;
        BEGIN
          UPDATE pg_temp.geodata_valeurs SET valeur = 0;
          RAISE EXCEPTION 'Zéro avec motif admis';
        EXCEPTION WHEN check_violation THEN
          GET STACKED DIAGNOSTICS nom = CONSTRAINT_NAME;
          IF nom <> 'geodata_valeurs_absence' THEN RAISE; END IF;
        END;
      END $$`);
    await db.query("ROLLBACK");
  } finally {
    db.release();
  }
  const objet = (couche: string) => client.get(`${API}/couches/${couche}/objets/001`);
  const historique = (await objet(ancienne.coucheId).expect(200)).body.indicateurs;
  expect(historique).toContainEqual(expect.objectContaining({ valeur: null, motifAbsence: "non-publiee" }));
  await objet(nouvelle.coucheId).expect(404);
  await pool.query("UPDATE geodata_versions SET etat = 'publiee', publiee_le = clock_timestamp() WHERE id = $1", [nouvelle.versionId]);
  expect((await objet(nouvelle.coucheId).expect(200)).body.indicateurs)
    .toContainEqual(expect.objectContaining({ id, valeur: null, motifAbsence: "indisponible" }));
  const vs = (await client.get(`${API}/indicateurs/${id}/valeurs`).expect(200)).body.valeurs;
  expect(vs).toHaveLength(attendues.length);
  expect(vs).toEqual(expect.arrayContaining(attendues));
  const table = await client.get(`${API}/couches/${nouvelle.coucheId}/table?tri=code&taille=6`).expect(200);
  expect(table.body.lignes[0].valeurs[id]).toEqual({ valeur: null, motifAbsence: "indisponible" });
  expect((await objet(ancienne.coucheId).expect(200)).body.indicateurs).toEqual(historique);
});
