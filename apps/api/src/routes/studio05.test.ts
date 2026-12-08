import { archiverDans } from "../lib/geodata/archive-fichiers.js";
import { createHash, randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../app.js";
import { pool } from "../db/client.js";
import { resetTestDatabase } from "../testing/guarded-test-pool.js";
import { inscrire } from "../test-helpers/inscription.js";

const app = createApp();
const url = "/studio05/api";
beforeEach(async () => { await resetTestDatabase(pool, ["users", "sessions", "projects"]); });
const sourcesDeRecette: string[] = [];
afterAll(async () => {
  try {
    await pool.query("DELETE FROM studio05_catalogues_versions WHERE catalogue_id=ANY($1::text[])",[sourcesDeRecette]);
    await pool.query("DELETE FROM geodata_fichiers WHERE source_cle=ANY($1::text[])",[sourcesDeRecette]);
  } finally { await pool.end(); }
});
async function compte(nom: string) {
  const client = request.agent(app);
  expect((await inscrire(client, nom + "@example.com", "correct-horse-battery")).status).toBe(201);
  return client;
}
const configuration = (nom: string) => ({
  schema: "studio05-brouillon/1", cadre: { nom, territoire: "", question: "", scenario: "A", phase: "Opportunité" },
  revision: 0, references: [], poids: [35,30,20,15], contraintes: true, mode: "Environnemental", vue: "Perspective",
  couleurs: { Bâti: "#000000", Végétation: "#111111", Eau: "#222222", Voirie: "#333333" }, recit: [],
});

describe("Studio 05 · études autonomes", () => {
  it("isole le compte et arbitre deux enregistrements de la même révision", async () => {
    const a = await compte("asp03-a"), b = await compte("asp03-b");
    expect((await request(app).get(url + "/studies")).status).toBe(401);
    const creation = { creationId: randomUUID(), configuration: configuration("initiale") };
    const cree = await a.post(url + "/studies").send(creation);
    expect(cree.status).toBe(201);
    const rejoue = await a.post(url + "/studies").send(creation);
    expect(rejoue.status).toBe(200);
    expect(rejoue.body.id).toBe(cree.body.id);
    const chemin = url + "/studies/" + cree.body.id;
    const ecrit = (nom: string) => ({ configuration: configuration(nom), expectedRevision: 1 });
    expect((await b.put(chemin).send(ecrit("autre compte"))).status).toBe(404);
    expect((await b.get(chemin)).status).toBe(404);
    expect((await b.get(url + "/studies")).body.studies).toEqual([]);
    const reponses = await Promise.all(["A", "B"].map(nom => a.put(chemin).send(ecrit(nom))));
    expect(reponses.map(r => r.status).sort()).toEqual([200, 409]);
    const gagnante = reponses[0]!.status === 200 ? "A" : "B";
    expect((await a.get(chemin)).body).toMatchObject({ revision: 2, configuration: configuration(gagnante) });
    expect((await a.get(chemin + "/versions/1")).body.configuration).toEqual(configuration("initiale"));
    expect((await b.get(chemin + "/versions/1")).status).toBe(404);
    expect((await a.get(chemin + "/versions/3")).status).toBe(404);
    expect((await a.get(url + "/studies")).body.studies).toHaveLength(1);
  });
  it("ne crée pas de catalogue de démonstration et exige un rôle pour tout import", async () => {
    const a = await compte("asp03-c");
    expect((await a.get(url + "/catalogues")).body.catalogues).toEqual([]);
    expect((await a.get(url + "/catalogues/actif")).body).toEqual({ catalogue: null });
    expect((await a.get(url + "/catalogues/inconnu/versions/v1")).status).toBe(404);
    expect((await a.post(url + "/catalogues").send({})).status).toBe(403);
  });
  it("épingle deux versions, refuse le remplacement et réévalue la consultation après retrait", async () => {
    const a = await compte("asp03-d");
    const suffix = randomUUID();
    const id = "asp03-" + suffix;
    const source = id, geo = id + "-geo", chemin = "studio05-tests/" + id;
    sourcesDeRecette.push(id);
    await pool.query("INSERT INTO geodata_roles(user_id,role) SELECT id,'gestionnaire-donnees' FROM users WHERE email=$1", ["asp03-d@example.com"]);
    await pool.query("INSERT INTO geodata_sources(id,cle,titre,producteur,theme,couverture) VALUES($1,$1,'Essai','Essai','climat','Essai')", [source]);
    await pool.query(`INSERT INTO geodata_versions(id,source_id,libelle,empreinte,licence,attribution,droits,crs_source,etat)
      VALUES($1,$2,'Essai',repeat('1',64),'Essai','Essai','{"consultation":"autorise","stockage":"autorise"}','EPSG:4326','publiee')`, [geo,source]);
    const entree = async (revision: string, lon: number) => {
      const contenu = Buffer.from(JSON.stringify({ id, revision, lon }));
      const empreinte = createHash("sha256").update(contenu).digest("hex");
      await pool.query(`INSERT INTO geodata_fichiers(chemin,role,source_cle,type_media,taille,empreinte,contenu)
        VALUES ($1,'reference',$2,'application/json',$3,$4,$5) ON CONFLICT(chemin) DO UPDATE SET
        taille=EXCLUDED.taille,empreinte=EXCLUDED.empreinte,contenu=EXCLUDED.contenu`, [chemin,source,contenu.length,empreinte,contenu]);
      return { archive: chemin, versionGeoData: geo, catalogue: {
        reference: { format: "studio.globe-catalogue-reference/1", catalogue: { id, revision },
          geometrieAffichage: { id: "globe", revision }, dateInstantane: "2026-12-01", attribution: "Essai" },
        sha256Archive: empreinte, pays: [{ id:"p", nom:"Pays synthétique", marqueur:[lon, 12] }], fournisseurs: [], notices: [],
      }};
    };
    const importer = (body: unknown) => a.post(url + "/catalogues").send(body as object);
    const v1 = await entree("1",3);
    expect((await importer(v1)).status).toBe(201);
    expect((await importer(v1)).status).toBe(200);
    expect((await importer({ ...v1, catalogue: { ...v1.catalogue, pays: [] } })).status).toBe(409);
    const v2 = await entree("2",6);
    expect((await importer(v2)).status).toBe(201);
    expect((await a.get(url + "/catalogues/actif")).body.catalogue).toEqual(v2.catalogue);
    const historique = url + "/catalogues/" + id + "/versions/1";
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await archiverDans(client, "", []);
      const retenue = await client.query("SELECT retire_le FROM geodata_fichiers WHERE chemin=$1", ["studio05/catalogues/" + v1.catalogue.sha256Archive]);
      expect(retenue.rows).toEqual([{retire_le:null}]);
    } finally { await client.query("ROLLBACK"); client.release(); }
    expect((await a.get(historique)).body).toEqual(v1.catalogue);
    const globe = { camera: { lon: 0, lat: 0, zoom: 1 }, code:"",marqueur:"",pays:"absent",notice:"",categorie:"geo",catalogue:{id,revision:"1"} };
    expect((await a.post(url+"/studies").send({configuration:{...configuration("étude"),globe}})).status).toBe(422);
    globe.pays="p";
    expect((await a.post(url+"/studies").send({configuration:{...configuration("étude"),globe}})).status).toBe(201);
    await pool.query("UPDATE geodata_versions SET etat='retiree',motif_retrait='Retrait de recette',retiree_le=now() WHERE id=$1", [geo]);
    expect((await a.get(historique)).status).toBe(404);
    expect((await a.get(url + "/catalogues/actif")).body.catalogue).toBeNull();
  });
});
