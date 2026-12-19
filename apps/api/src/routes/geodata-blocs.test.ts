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
const OBJET = { coucheId: C_BLOC, code: "B1", versionId: V_BLOC };

function polygone(ouest: number, sud: number, est: number, nord: number) {
  const anneau = [[ouest, sud], [est, sud], [est, nord], [ouest, nord], [ouest, sud]];
  return JSON.stringify({ type: "Polygon", coordinates: [anneau] });
}

async function fixture(options: { consultationBloc?: boolean; espaceId?: string; quartier?: typeof QUARTIER; objet?: typeof OBJET } = {}) {
  const espaceId = options.espaceId ?? null;
  const { quartier = QUARTIER, objet = OBJET } = options;
  await transaction(async client => {
    await client.query(
      `INSERT INTO geodata_sources (id, cle, titre, producteur, theme, couverture, espace_id)
        VALUES ($1, $1, 'Témoin SRC-3b', 'Témoin', 'Témoin', 'Témoin', $2)`, [SOURCE, espaceId],
    );
    for (const id of [quartier.versionId, objet.versionId, V_AUTRE]) {
      const consultation = id === objet.versionId && options.consultationBloc === false ? "refuse" : "autorise";
      await client.query(
        `INSERT INTO geodata_versions (id, source_id, libelle, empreinte, licence, attribution, droits, crs_source, synthetique, espace_id)
          VALUES ($1, $2, $1, encode(sha256(convert_to($1, 'UTF8')), 'hex'), 'Témoin', 'Témoin', $3, 'EPSG:4326', true, $4)`,
        [id, SOURCE, JSON.stringify({ consultation }), espaceId],
      );
    }
    await client.query(
      `INSERT INTO geodata_couches (id, version_id, titre, type_geometrie, niveau)
        VALUES ($1, $2, 'Quartiers témoins', 'polygone', 'quartier'), ($3, $4, 'Blocs témoins', 'polygone', NULL)`,
      [quartier.coucheId, quartier.versionId, objet.coucheId, objet.versionId],
    );
    for (const o of [
      { couche: quartier.coucheId, code: quartier.code, nom: "Q1", niveau: "quartier", preuve: "Attestation synthétique Q1", geom: polygone(0, 0, 8, 8) },
      { couche: quartier.coucheId, code: "Q2", nom: "Q2", niveau: "quartier", preuve: "", geom: polygone(0, 0, 8, 8) },
      { couche: quartier.coucheId, code: "Q3", nom: "Q3", niveau: "quartier", preuve: true, geom: polygone(0, 0, 8, 8) },
      { couche: objet.coucheId, code: objet.code, nom: "B1", niveau: null, preuve: null, geom: polygone(1, 1, 4, 4) },
      { couche: objet.coucheId, code: "B2", nom: "B2", niveau: null, preuve: null, geom: polygone(3, 3, 6, 6) },
    ]) {
      await client.query(
        `INSERT INTO geodata_objets (couche_id, code, nom, niveau, proprietes, geom)
          VALUES ($1, $2, $3, $4, $5, ST_SetSRID(ST_GeomFromGeoJSON($6), 4326))`,
        [o.couche, o.code, o.nom, o.niveau, JSON.stringify({ preuve_decoupage: o.preuve }), o.geom],
      );
    }
    await client.query("UPDATE geodata_versions SET etat = 'publiee', publiee_le = now() WHERE id = ANY($1)", [[quartier.versionId, objet.versionId]]);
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

  it("masque le quartier retiré et ses Blocs encore publiés sans effacer la révision", async () => {
    await fixture();
    await inserer("B1");
    const a = await compte();
    const avant = await a.get(API).query(QUARTIER);
    expect(avant.status).toBe(200);
    expect(avant.body).toMatchObject({ quartier: QUARTIER, motif: null, blocs: [{ objet: OBJET, statut: "publiee" }] });

    await pool.query("UPDATE geodata_versions SET etat = 'retiree', retiree_le = now(), motif_retrait = 'Retrait du parent seul' WHERE id = $1", [V_QUARTIER]);
    const apres = await a.get(API).query(QUARTIER);
    expect(apres.status).toBe(200);
    expect(apres.body).toEqual({ quartier: null, blocs: [], motif: "quartier_parent_absent" });
    const preuve = await pool.query(
      `SELECT b.code, b.version_id, b.quartier_version_id, v.etat AS bloc, q.etat AS quartier
         FROM geodata_blocs_revisions b
         JOIN geodata_versions v ON v.id = b.version_id
         JOIN geodata_versions q ON q.id = b.quartier_version_id
        WHERE b.source_id = $1`, [SOURCE],
    );
    expect(preuve.rows).toEqual([{ code: "B1", version_id: V_BLOC, quartier_version_id: V_QUARTIER, bloc: "publiee", quartier: "retiree" }]);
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
  it("refuse un source_id blanc malgré une version publique qualifiée et publiée", async () => {
    const source = " \t ";
    await pool.query(
      `INSERT INTO geodata_sources (id, cle, titre, producteur, theme, couverture)
        VALUES ($1, $2, 'Témoin SRC-3b', 'Témoin', 'Témoin', 'Témoin')`, [source, SOURCE],
    );
    await pool.query(
      `INSERT INTO geodata_versions
        (id, source_id, libelle, empreinte, licence, attribution, droits, crs_source, synthetique, qualification, etat, publiee_le)
        VALUES ($1, $2, $1, encode(sha256(convert_to($1, 'UTF8')), 'hex'), 'Témoin', 'Témoin',
                '{"consultation":"autorise"}', 'EPSG:4326', true, 'qualifiee', 'publiee', now())`, [V_BLOC, source],
    );
    await pool.query(`DO $$
      DECLARE contrainte text;
      BEGIN
        INSERT INTO geodata_blocs (source_id, code)
        SELECT source_id, 'B1' FROM geodata_versions
         WHERE source_id ~ '^[[:space:]]*$' AND qualification = 'qualifiee' AND etat = 'publiee' AND espace_id IS NULL;
        RAISE EXCEPTION 'Source blanche non refusée';
      EXCEPTION WHEN check_violation THEN
        GET STACKED DIAGNOSTICS contrainte = CONSTRAINT_NAME;
        IF contrainte IS DISTINCT FROM 'geodata_blocs_source_ck' THEN RAISE; END IF;
      END $$;`);
    expect((await pool.query("SELECT code FROM geodata_blocs WHERE source_id = $1", [source])).rows).toEqual([]);
  });

  it.each([
    ["objet_couche_id", { ...OBJET, coucheId: " \t " }, QUARTIER],
    ["objet_code", { ...OBJET, code: " \t " }, QUARTIER],
    ["version_id", { ...OBJET, versionId: " \t " }, QUARTIER],
    ["quartier_couche_id", OBJET, { ...QUARTIER, coucheId: " \t " }],
    ["quartier_code", OBJET, { ...QUARTIER, code: " \t " }],
    ["quartier_version_id", OBJET, { ...QUARTIER, versionId: " \t " }],
  ] as const)("refuse %s blanc même si la référence publiée existe", async (_champ, objet, quartier) => {
    await fixture({ objet, quartier });
    // Les noms Q1 et B1 restent fixes. Les six valeurs viennent des vrais objets de la fixture.
    // DB-3 masque les erreurs en QUERY_FAILED : vérifier en base le SQLSTATE 23514 et le CHECK précis.
    await pool.query(`DO $$
      DECLARE contrainte text;
      BEGIN
        INSERT INTO geodata_blocs_revisions
          (source_id, code, version_id, nom, type, objet_couche_id, objet_code,
           quartier_couche_id, quartier_code, quartier_version_id, provenance)
        SELECT b.source_id, b.code, c.version_id, 'Nom témoin', 'Type témoin', o.couche_id, o.code,
               q.couche_id, q.code, cq.version_id, 'Témoin'
          FROM geodata_blocs b
          JOIN geodata_versions v ON v.source_id = b.source_id
          JOIN geodata_couches c ON c.version_id = v.id
          JOIN geodata_objets o ON o.couche_id = c.id AND o.nom = 'B1'
          JOIN geodata_versions vq ON vq.source_id = b.source_id
          JOIN geodata_couches cq ON cq.version_id = vq.id
          JOIN geodata_objets q ON q.couche_id = cq.id AND q.nom = 'Q1'
         WHERE b.code = 'B1';
        RAISE EXCEPTION 'Référence blanche non refusée';
      EXCEPTION WHEN check_violation THEN
        GET STACKED DIAGNOSTICS contrainte = CONSTRAINT_NAME;
        IF contrainte IS DISTINCT FROM 'geodata_blocs_revisions_references_ck' THEN RAISE; END IF;
      END $$;`);
    expect((await pool.query("SELECT code FROM geodata_blocs_revisions WHERE source_id = $1", [SOURCE])).rows).toEqual([]);
  });

  it("conserve les espaces et zéros initiaux des codes non blancs lors d'un aller-retour", async () => {
    const quartier = { ...QUARTIER, code: " 001 " };
    const objet = { ...OBJET, code: " 002 " };
    await fixture({ quartier, objet });
    await inserer("B1", quartier, objet);
    const a = await compte();
    const reponse = await a.get(API).query(quartier);
    expect(reponse.status).toBe(200);
    expect(reponse.body).toMatchObject({ quartier, motif: null, blocs: [{ quartierParent: quartier, objet }] });
    const autre = await a.get(API).query({ ...quartier, code: quartier.code.trim() });
    expect(autre.status).toBe(200);
    expect(autre.body).toEqual({ quartier: null, blocs: [], motif: "quartier_parent_absent" });
  });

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
