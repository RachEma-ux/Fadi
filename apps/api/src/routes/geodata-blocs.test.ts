/** D-GD-60 : fixtures synthétiques, migrations et lecture HTTP sur la base jetable attestée DB-3. */
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../app.js";
import { pool } from "../db/client.js";
import { transaction } from "../lib/geodata/acces.js";
import { inscrire } from "../test-helpers/inscription.js";
import { resetTestDatabase } from "../testing/guarded-test-pool.js";

const app = createApp();
const API = "/geodata/api/source/blocs";
const SOURCE = "gdsrc_blocs_temoin";
const V_QUARTIER = "gdver_quartiers_temoin";
const V_BLOC = "gdver_blocs_temoin";
const V_AUTRE = "gdver_blocs_attente_temoin";
const C_QUARTIER = "gdcouche_quartiers_temoin";
const C_BLOC = "gdcouche_blocs_temoin";
const QUARTIER = { coucheId: C_QUARTIER, code: "Q1", versionId: V_QUARTIER };

function polygone(ouest: number, sud: number, est: number, nord: number) {
  const anneau = [[ouest, sud], [est, sud], [est, nord], [ouest, nord], [ouest, sud]];
  return JSON.stringify({ type: "Polygon", coordinates: [anneau] });
}

async function fixture(options: { consultationBloc?: boolean; espaceId?: string } = {}) {
  const espaceId = options.espaceId ?? null;
  await transaction(async client => {
    await client.query(
      `INSERT INTO geodata_sources (id, cle, titre, producteur, theme, couverture, espace_id)
        VALUES ($1, $1, 'Témoin SRC-3b', 'Témoin', 'Témoin', 'Témoin', $2)`, [SOURCE, espaceId],
    );
    for (const id of [V_QUARTIER, V_BLOC, V_AUTRE]) {
      const consultation = id === V_BLOC && options.consultationBloc === false ? "refuse" : "autorise";
      await client.query(
        `INSERT INTO geodata_versions (id, source_id, libelle, empreinte, licence, attribution, droits, crs_source, synthetique, espace_id)
          VALUES ($1, $2, $1, encode(sha256(convert_to($1, 'UTF8')), 'hex'), 'Témoin', 'Témoin', $3, 'EPSG:4326', true, $4)`,
        [id, SOURCE, JSON.stringify({ consultation }), espaceId],
      );
    }
    await client.query(
      `INSERT INTO geodata_couches (id, version_id, titre, type_geometrie, niveau)
        VALUES ($1, $2, 'Quartiers témoins', 'polygone', 'quartier'), ($3, $4, 'Blocs témoins', 'polygone', NULL)`,
      [C_QUARTIER, V_QUARTIER, C_BLOC, V_BLOC],
    );
    for (const o of [
      { couche: C_QUARTIER, code: "Q1", niveau: "quartier", preuve: "Attestation synthétique Q1", geom: polygone(0, 0, 8, 8) },
      { couche: C_QUARTIER, code: "Q2", niveau: "quartier", preuve: "", geom: polygone(0, 0, 8, 8) },
      { couche: C_QUARTIER, code: "Q3", niveau: "quartier", preuve: true, geom: polygone(0, 0, 8, 8) },
      { couche: C_BLOC, code: "B1", niveau: null, preuve: null, geom: polygone(1, 1, 4, 4) },
      { couche: C_BLOC, code: "B2", niveau: null, preuve: null, geom: polygone(3, 3, 6, 6) },
    ]) {
      await client.query(
        `INSERT INTO geodata_objets (couche_id, code, nom, niveau, proprietes, geom)
          VALUES ($1, $2, $2, $3, $4, ST_SetSRID(ST_GeomFromGeoJSON($5), 4326))`,
        [o.couche, o.code, o.niveau, JSON.stringify({ preuve_decoupage: o.preuve }), o.geom],
      );
    }
    await client.query("UPDATE geodata_versions SET etat = 'publiee', publiee_le = now() WHERE id = ANY($1)", [[V_QUARTIER, V_BLOC]]);
    if (!espaceId) await client.query("INSERT INTO geodata_blocs (source_id, code) VALUES ($1, 'B1'), ($1, 'B2')", [SOURCE]);
  });
}

function inserer(code: string, parent = QUARTIER, objet = { coucheId: C_BLOC, code, versionId: V_BLOC }) {
  return pool.query(
    `INSERT INTO geodata_blocs_revisions
      (source_id, code, version_id, nom, type, objet_couche_id, objet_code,
       quartier_couche_id, quartier_code, quartier_version_id, provenance, precision)
      VALUES ($1, $2, $3, $4, 'Type synthétique', $5, $6, $7, $8, $9, $10, $11)`,
    [SOURCE, code, objet.versionId, `Nom ${code}`, objet.coucheId, objet.code,
      parent.coucheId, parent.code, parent.versionId, `Témoin ${code}`, code === "B1" ? "Précision témoin" : null],
  );
}

async function compte() {
  const client = request.agent(app);
  expect((await inscrire(client, "blocs@example.com", "correct-horse-battery")).status).toBe(201);
  return client;
}

beforeEach(async () => { await resetTestDatabase(pool, ["projects", "sessions", "users"]); });
afterAll(async () => { await resetTestDatabase(pool, ["projects", "sessions", "users"]); await pool.end(); });

describe("D-GD-60 — lecture Bloc dans Source", () => {
  it("renvoie les références et les emprises des deux Blocs chevauchants", async () => {
    await fixture();
    await inserer("B1");
    await inserer("B2");
    const recoupement = await pool.query(
      `SELECT ST_Overlaps(a.geom, b.geom) AS se_recoupent FROM geodata_objets a
        JOIN geodata_objets b ON b.couche_id = a.couche_id
        WHERE a.couche_id = $1 AND a.code = 'B1' AND b.code = 'B2'`, [C_BLOC],
    );
    expect(recoupement.rows).toEqual([{ se_recoupent: true }]);
    const a = await compte();
    const reponse = await a.get(API).query(QUARTIER);
    expect(reponse.status).toBe(200);
    expect(reponse.headers["cache-control"]).toBe("private, no-store");
    expect(reponse.body).toEqual({ quartier: QUARTIER, motif: null, blocs: [
      { identite: { sourceId: SOURCE, code: "B1" }, nom: "Nom B1", type: "Type synthétique", quartierParent: QUARTIER,
        objet: { coucheId: C_BLOC, code: "B1", versionId: V_BLOC }, provenance: "Témoin B1", precision: "Précision témoin",
        statut: "publiee", emprise: [1, 1, 4, 4] },
      { identite: { sourceId: SOURCE, code: "B2" }, nom: "Nom B2", type: "Type synthétique", quartierParent: QUARTIER,
        objet: { coucheId: C_BLOC, code: "B2", versionId: V_BLOC }, provenance: "Témoin B2", precision: null,
        statut: "publiee", emprise: [3, 3, 6, 6] },
    ] });
  });

  it("distingue le quartier inexistant, l'attestation manquante et le découpage vide", async () => {
    await fixture();
    const a = await compte();
    expect((await a.get(API).query(QUARTIER)).body).toEqual({ quartier: QUARTIER, blocs: [], motif: "blocs_non_definis" });
    expect((await a.get(API).query({ ...QUARTIER, versionId: V_BLOC })).body).toEqual({ quartier: null, blocs: [], motif: "quartier_parent_absent" });
    for (const code of ["Q2", "Q3"]) {
      const quartier = { ...QUARTIER, code };
      expect((await a.get(API).query(quartier)).body).toEqual({ quartier, blocs: [], motif: "quartier_parent_non_qualifie" });
    }
  });

  it("garde la preuve après retrait et cesse de publier la révision", async () => {
    await fixture();
    await inserer("B1");
    await pool.query("UPDATE geodata_versions SET etat = 'retiree', retiree_le = now(), motif_retrait = 'Fin du témoin' WHERE id = $1", [V_BLOC]);
    const a = await compte();
    expect((await a.get(API).query(QUARTIER)).body).toEqual({ quartier: QUARTIER, blocs: [], motif: "source_retiree" });
    expect((await pool.query("SELECT version_id, objet_code FROM geodata_blocs_revisions WHERE source_id = $1", [SOURCE])).rows)
      .toEqual([{ version_id: V_BLOC, objet_code: "B1" }]);
    await pool.query("UPDATE geodata_versions SET etat = 'retiree', retiree_le = now(), motif_retrait = 'Fin du quartier témoin' WHERE id = $1", [V_QUARTIER]);
    expect((await a.get(API).query(QUARTIER)).body).toEqual({ quartier: null, blocs: [], motif: "quartier_parent_absent" });
  });

  it("ne révèle pas une version dont le droit de consultation manque", async () => {
    await fixture({ consultationBloc: false });
    await inserer("B1");
    const a = await compte();
    expect((await a.get(API).query(QUARTIER)).body).toEqual({ quartier: QUARTIER, blocs: [], motif: "blocs_non_definis" });
    await pool.query("UPDATE geodata_versions SET etat = 'retiree', retiree_le = now(), motif_retrait = 'Fin du témoin' WHERE id = $1", [V_BLOC]);
    expect((await a.get(API).query(QUARTIER)).body).toEqual({ quartier: QUARTIER, blocs: [], motif: "blocs_non_definis" });
  });

  it("exclut une source privée même pour le compte qui en détient l'espace", async () => {
    const a = await compte();
    const espace = await a.get("/geodata/api/espace");
    expect(espace.status).toBe(200);
    await fixture({ espaceId: espace.body.espace.id });
    await expect(pool.query("INSERT INTO geodata_blocs (source_id, code) VALUES ($1, 'B1')", [SOURCE])).rejects.toThrow(/QUERY_FAILED/);
    expect((await a.get(API).query(QUARTIER)).body).toEqual({ quartier: null, blocs: [], motif: "quartier_parent_absent" });
  });

  it("refuse la lecture anonyme et les références incomplètes ou répétées", async () => {
    expect((await request(app).get(API).query(QUARTIER)).status).toBe(401);
    const a = await compte();
    expect((await a.get(API).query({ coucheId: C_QUARTIER, code: "Q1" })).status).toBe(400);
    expect((await a.get(API).query("coucheId=x&code=Q1&code=Q2&versionId=v")).status).toBe(400);
  });
});

describe("D-GD-60 — intégrité des révisions", () => {
  it("refuse un parent absent, non attesté, hors version et un Bloc parent de lui-même", async () => {
    await fixture();
    for (const quartier of [{ ...QUARTIER, code: "Absent" }, { ...QUARTIER, code: "Q2" }, { ...QUARTIER, versionId: V_BLOC }]) {
      await expect(inserer("B1", quartier)).rejects.toThrow(/QUERY_FAILED/);
    }
    await expect(inserer("B1", QUARTIER, QUARTIER)).rejects.toThrow(/QUERY_FAILED/);
    expect((await pool.query("SELECT code FROM geodata_blocs_revisions WHERE source_id = $1", [SOURCE])).rows).toEqual([]);
  });

  it("empêche la modification de la révision, la suppression de son objet et le changement de version de sa couche", async () => {
    await fixture();
    await inserer("B1");
    await expect(pool.query("UPDATE geodata_blocs_revisions SET nom = 'Modifié' WHERE source_id = $1", [SOURCE])).rejects.toThrow(/QUERY_FAILED/);
    await expect(pool.query("DELETE FROM geodata_blocs_revisions WHERE source_id = $1", [SOURCE])).rejects.toThrow(/QUERY_FAILED/);
    await expect(pool.query("DELETE FROM geodata_objets WHERE couche_id = $1 AND code = 'B1'", [C_BLOC])).rejects.toThrow(/QUERY_FAILED/);
    await expect(pool.query("UPDATE geodata_couches SET version_id = $1 WHERE id = $2", [V_AUTRE, C_BLOC])).rejects.toThrow(/QUERY_FAILED/);
    expect((await pool.query("SELECT version_id, nom FROM geodata_blocs_revisions WHERE source_id = $1", [SOURCE])).rows)
      .toEqual([{ version_id: V_BLOC, nom: "Nom B1" }]);
  });
});
