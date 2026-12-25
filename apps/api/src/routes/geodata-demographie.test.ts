/**
 * PLA-130 et PLA-151 contre PostgreSQL (DB-3) : jeux de population publiés avec leur source ou refusés avec leur motif, lecture
 * par nom et au point, même réponse dans l'étude économique, et retrait d'un droit. Géométries, noms et effectifs synthétiques.
 */
import { createHash } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { USAGES, type DroitsVersion } from "@parcours/geodata-model";
import { createApp } from "../app.js";
import { pool } from "../db/client.js";
import { transaction } from "../lib/geodata/acces.js";
import { ecrireVersion, type VersionAEcrire } from "../lib/geodata/versions.js";
import { inscrire } from "../test-helpers/inscription.js";
import { resetTestDatabase } from "../testing/guarded-test-pool.js";

const app = createApp();
const API = "/geodata/api/demographie";
const CLES = {
  royaume: "hcp-rgph2024-royaume", regions: "hcp-rgph2024-population-regions", provinces: "hcp-rgph2024-population-provinces",
  communes: "hcp-rgph2024-population-communes", worldpop: "worldpop-mar-population-2020",
};
const DROITS = Object.fromEntries(USAGES.map((u) => [u, "autorise"])) as DroitsVersion;
const sha = (x: string) => createHash("sha256").update(x).digest("hex");

async function nettoyer() {
  const cles = Object.values(CLES);
  await pool.query("DELETE FROM geodata_versions WHERE source_id IN (SELECT id FROM geodata_sources WHERE cle = ANY($1))", [cles]);
  await pool.query("DELETE FROM geodata_sources WHERE cle = ANY($1)", [cles]);
  await pool.query("DELETE FROM geodata_fichiers WHERE source_cle = ANY($1)", [cles]);
  // Découpage fictif (pays « ZZ ») des essais de couverture : supprimé en cascade avec son pays.
  await pool.query("DELETE FROM geodata_entites_administratives WHERE pays = 'ZZ'");
  await pool.query("DELETE FROM geodata_pays WHERE code = 'ZZ'");
}

async function archiver(chemin: string, cle: string) {
  await pool.query(
    `INSERT INTO geodata_fichiers (chemin, role, source_cle, type_media, taille, empreinte, contenu) VALUES ($1, 'donnees', $2, 'text/plain', $3, $4, $5)
     ON CONFLICT (chemin) DO NOTHING`, [chemin, cle, Buffer.byteLength(chemin), sha(chemin), Buffer.from(chemin)]);
}

type Unite = { code: string; nom: string; x: [number, number]; population: number | null; region?: string; province?: string; sansContour?: number };
async function publier(cle: string, contenu: Pick<VersionAEcrire, "objets" | "indicateurs" | "raster">, droits: DroitsVersion = DROITS, edition = "1", publieeLe = "2026-12-01T00:00:00Z") {
  const donnees = `essai-population/${cle}-${edition}.txt`, tableau = `essai-population/${cle}-${edition}.csv`;
  await archiver(donnees, cle);
  await archiver(tableau, cle);
  return transaction(async (client) => {
    const v = await ecrireVersion(client, {
      source: { cle, titre: `Jeu ${cle}`, producteur: "Producteur synthétique", theme: "population", couverture: "Témoin", description: "" },
      espaceId: null,
      version: {
        libelle: `Édition ${edition}`, empreinte: sha(`${cle}:${edition}`), fichierNom: null, fichierTaille: null, urlSource: null, recupereLe: null, periode: "Période synthétique",
        licence: "Licence synthétique", attribution: "Attribution synthétique", droits, crsSource: "WGS 84", precision: null, transformations: [], synthetique: false,
        controles: { ok: true, empreinte: { calculee: sha(donnees) }, tableau: { fichier: tableau, empreinte: sha(tableau) } },
      },
      couche: { titre: cle, description: "", niveau: null, champCode: "code", champNom: "nom", proprietesExposees: ["code", "nom"], styleDefaut: { mode: "simple", couleur: "#2b8cbe" } },
      superficie: false, preparePar: null, ...contenu,
    });
    await client.query("UPDATE geodata_versions SET etat = 'publiee', publiee_le = $2 WHERE id = $1", [v.versionId, publieeLe]);
    return v;
  });
}

function recensement(unites: Unite[]): Pick<VersionAEcrire, "objets" | "indicateurs"> {
  return {
    objets: unites.map(({ code, nom, x: [a, b], population, region, province, sansContour }) => ({
      geometrie: { type: "Polygon", coordinates: [[[a, 0], [b, 0], [b, 1], [a, 1], [a, 0]]] },
      proprietes: { code, nom, pop: population, ...(region ? { region } : {}), ...(province ? { province } : {}),
        ...(sansContour === undefined ? {} : { entites_sans_contour: sansContour }) },
    })),
    indicateurs: [{
      titre: "Population légale", unite: "personnes", periode: "RGPH 2024", denominateur: null, description: "", propriete: "pop",
      milieu: "ensemble", sexe: "ensemble", motifSiAbsente: "non-publiee",
    }],
  };
}

async function publierRecensement() {
  await publier(CLES.royaume, recensement([{ code: "R", nom: "Royaume témoin", x: [0, 4], population: 100 }]));
  await publier(CLES.regions, recensement([{ code: "01", nom: "Région témoin", x: [0, 4], population: 100 }]));
  await publier(CLES.provinces, recensement([{ code: "011", nom: "Province témoin", x: [0, 4], population: 100, region: "01" }]));
  return publier(CLES.communes, recensement([
    { code: "01101", nom: "Fès témoin", x: [0, 2], population: 0, region: "01", province: "011" },
    { code: "01102", nom: "Autre commune", x: [2, 3], population: 90, region: "01", province: "011" },
  ]));
}

beforeEach(async () => { await resetTestDatabase(pool, ["projects", "sessions", "users"]); await nettoyer(); });
// Même ordre : une version publiée ne s'efface pas ligne à ligne, seule la remise à zéro en cascade l'emporte.
afterAll(async () => { try { await resetTestDatabase(pool, ["projects", "sessions", "users"]); await nettoyer(); } finally { await pool.end(); } });

async function compte(nom: string) {
  const client = request.agent(app);
  expect((await inscrire(client, `${nom}@example.com`, "correct-horse-battery")).status).toBe(201);
  return client;
}
const etats = (corps: { jeux: { cle: string; etat: string; motif: string | null }[] }) => Object.fromEntries(corps.jeux.map((j) => [j.cle, j.motif ?? j.etat]));

describe("jeux de population (PLA-130)", () => {
  it("exige un compte et refuse chaque jeu absent avec son motif", async () => {
    expect((await request(app).get(API)).status).toBe(401);
    const a = await compte("population-vide");
    const r = await a.get(API);
    expect(r.status).toBe(200);
    expect(etats(r.body)).toEqual({ ...Object.fromEntries(Object.values(CLES).map((c) => [c, "source-absente"])), "GL-GHSL": "qualification-requise" });
    expect(r.body.rapprochement).toEqual({ etat: "refuse", motif: "niveau-manquant" });
    expect((await a.get(`${API}/unites?q=x`)).status).toBe(400);
    expect((await a.get(`${API}/point?lon=0&lat=91`)).status).toBe(400);
    expect((await a.get(`${API}/point?lon=0`)).status).toBe(400);
  });

  it("publie le recensement avec ses sources, compare ses niveaux et rattache une commune à celles qui la contiennent", async () => {
    const communes = await publierRecensement();
    const a = await compte("population-recensement");
    const r = await a.get(API);
    expect(r.body.rapprochement).toMatchObject({ etat: "publie", concordance: true, ecartCommunes: 10, niveaux: { communes: { effectif: 90, unites: 2 } } });
    expect(r.body.jeux[3]).toMatchObject({ etat: "publie", source: { id: communes.versionId, attribution: "Attribution synthétique", licence: "Licence synthétique" } });
    // Sans accent ni majuscule ; zéro reste une valeur.
    const u = await a.get(`${API}/unites?q=fes`);
    expect(u.body.unites).toEqual([{
      niveau: "communes", code: "01101", nom: "Fès témoin", population: 0, motifAbsence: null, periode: "RGPH 2024", unite: "personnes",
      definition: "Population légale", versionId: communes.versionId,
      ancetres: [{ niveau: "provinces", code: "011", nom: "Province témoin" }, { niveau: "regions", code: "01", nom: "Région témoin" }, { niveau: "royaume", code: "R", nom: "Royaume témoin" }],
    }]);
    const etude = await a.get("/studio06/api/etudes/population?q=fes");
    expect(etude.status).toBe(200);
    expect(etude.body).toEqual(u.body);
  });

  it("au point, sépare les unités du recensement et la cellule estimée", async () => {
    await publierRecensement();
    const grille = { largeur: 2, hauteur: 1, emprise: [0, 0, 4, 1] as const, nodata: -1, valeurs: Float32Array.of(7.5, -1) };
    await publier(CLES.worldpop, { objets: [], indicateurs: [], raster: { grille, description: {
      unite: "habitants/cellule", grandeur: "Population estimée", palette: "population", min: 0, max: 10, classes: null, largeur: 2, hauteur: 1, emprise: grille.emprise,
    } } });
    const a = await compte("population-point");
    const r = await a.get(`${API}/point?lon=1&lat=0.5`);
    expect(r.body.unites.map((u: { code: string }) => u.code)).toEqual(["01101", "011", "01", "R"]);
    expect(r.body.estimation).toMatchObject({ etat: "publie", valeur: 7.5, unite: "habitants/cellule" });
    expect((await a.get(`${API}/point?lon=3.5&lat=0.5`)).body.estimation).toMatchObject({ etat: "publie", valeur: null });
  });

  it("refuse la dernière édition sans droit de calcul au lieu de revenir à la précédente", async () => {
    await publierRecensement();
    await publier(CLES.communes, recensement([{ code: "01101", nom: "Fès témoin", x: [0, 2], population: 5 }]), { ...DROITS, calcul: "inconnu" }, "2", "2026-12-02T00:00:00Z");
    const a = await compte("population-droit");
    const r = await a.get(API);
    expect(r.body.jeux[3]).toMatchObject({ etat: "refuse", motif: "usage-non-autorise", usage: "calcul", source: null });
    expect(r.body.rapprochement).toEqual({ etat: "refuse", motif: "niveau-manquant" });
    expect((await a.get(`${API}/unites?q=fes`)).body.unites).toEqual([]);
  });

  it("dit les communes sans contour publié et montre celle du nom cherché, jamais une autre à sa place", async () => {
    await publier(CLES.royaume, recensement([{ code: "R", nom: "Royaume témoin", x: [0, 4], population: 100 }]));
    await publier(CLES.regions, recensement([{ code: "01", nom: "Région témoin", x: [0, 4], population: 100 }]));
    await publier(CLES.provinces, recensement([{ code: "011", nom: "Province témoin", x: [0, 4], population: 100, region: "01", sansContour: 1 }]));
    await publier(CLES.communes, recensement([{ code: "01101", nom: "Commune d'Essai Melloul", x: [0, 2], population: 60, region: "01", province: "011" }]));
    await pool.query("INSERT INTO geodata_pays (code, nom) VALUES ('ZZ', 'Pays fictif')");
    await pool.query("INSERT INTO geodata_niveaux_administratifs (pays, code, rang, singulier, pluriel) VALUES ('ZZ', 'province', 2, 'Province', 'Provinces'), ('ZZ', 'commune', 3, 'Commune', 'Communes')");
    await pool.query(`INSERT INTO geodata_entites_administratives (pays, code, niveau, parent_code, nom, source) VALUES
      ('ZZ', '011', 'province', null, 'Province témoin', 'essai'), ('ZZ', '01101', 'commune', '011', 'Commune d''Essai Melloul', 'essai'),
      ('ZZ', '01102', 'commune', '011', 'Commune d''Essai', 'essai')`);
    const a = await compte("population-couverture");
    // Apostrophe typographique du téléphone : même recherche que l'apostrophe droite.
    const u = await a.get(`${API}/unites?q=${encodeURIComponent("d’essai")}`);
    expect(u.body.unites.map((x: { code: string }) => x.code)).toEqual(["01101"]);
    expect(u.body.couverture).toEqual({ sansContour: 1, trouvees: [{ code: "01102", nom: "Commune d'Essai", parent: "Province témoin" }] });
    expect((await a.get(`/studio06/api/etudes/population?q=${encodeURIComponent("d'essai")}`)).body.couverture).toEqual(u.body.couverture);
    expect((await a.get(`${API}/point?lon=1&lat=0.5`)).body.couverture).toEqual({ sansContour: 1, trouvees: [] });
  });

  it("refuse un jeu dont le fichier archivé a été retiré", async () => {
    await publierRecensement();
    await pool.query("UPDATE geodata_fichiers SET retire_le = now() WHERE chemin = $1", [`essai-population/${CLES.regions}-1.csv`]);
    const a = await compte("population-fichier");
    expect(etats((await a.get(API)).body)[CLES.regions]).toBe("fichier-absent");
  });
});
