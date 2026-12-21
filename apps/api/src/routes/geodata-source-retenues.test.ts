/** SRC-5b : données retenues de Source, lecture HTTP sur la base jetable attestée DB-3 (fixtures synthétiques). */
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../app.js";
import { pool } from "../db/client.js";
import { espacePersonnel, transaction } from "../lib/geodata/acces.js";
import { inscrire } from "../test-helpers/inscription.js";
import { resetTestDatabase } from "../testing/guarded-test-pool.js";

const app = createApp();
const API = "/geodata/api/source/retenues";
const SOURCE = "gdsrc_retenues_temoin";
const V1 = "gdver_retenues_v1";
const V2 = "gdver_retenues_v2";
const V_PRIVEE = "gdver_retenues_privee";
const C1 = "gdcouche_retenues_v1";
const C2 = "gdcouche_retenues_v2";
const C_PRIVEE = "gdcouche_retenues_privee";
const PRIX = "retenues-temoin-prix";
const REF1 = { type: "couche", coucheId: C1, versionId: V1 };
const REF2 = { type: "couche", coucheId: C2, versionId: V2 };

async function nettoyer() {
  await pool.query("DELETE FROM geodata_source_retenues");
  await pool.query("DELETE FROM geodata_prix_sources WHERE cle = $1", [PRIX]);
  await pool.query("DELETE FROM geodata_couches WHERE id = ANY($1)", [[C1, C2, C_PRIVEE]]);
  await pool.query("DELETE FROM geodata_versions WHERE source_id LIKE $1", [SOURCE + "%"]);
  await pool.query("DELETE FROM geodata_sources WHERE id LIKE $1", [SOURCE + "%"]);
}

async function version(id: string, coucheId: string, options: { source?: string; espaceId?: string | null; publieeLe?: string } = {}) {
  const source = options.source ?? SOURCE;
  await transaction(async (client) => {
    await client.query(
      `INSERT INTO geodata_sources (id, cle, titre, producteur, theme, couverture, espace_id)
        VALUES ($1, $1, 'Témoin SRC-5b', 'Producteur témoin', 'Témoin', 'Territoire témoin', $2) ON CONFLICT (id) DO NOTHING`,
      [source, options.espaceId ?? null],
    );
    await client.query(
      `INSERT INTO geodata_versions (id, source_id, libelle, empreinte, licence, attribution, droits, crs_source, synthetique, espace_id, periode)
        VALUES ($1, $2, $1, encode(sha256(convert_to($1, 'UTF8')), 'hex'), 'Témoin', 'Témoin', $3, 'EPSG:4326', true, $4, '2026')`,
      [id, source, JSON.stringify({ consultation: "autorise", tuiles: "autorise" }), options.espaceId ?? null],
    );
    await client.query("INSERT INTO geodata_couches (id, version_id, titre, type_geometrie) VALUES ($1, $2, $3, 'polygone')", [coucheId, id, "Couche " + id]);
    await client.query("UPDATE geodata_versions SET etat = 'publiee', publiee_le = $2::timestamptz WHERE id = $1", [id, options.publieeLe ?? "2026-12-01T00:00:00Z"]);
  });
}

async function compte(email: string) {
  const client = request.agent(app);
  const r = await inscrire(client, email, "correct-horse-battery");
  expect(r.status).toBe(201);
  return { client, id: r.body.id as string };
}

beforeEach(async () => { await resetTestDatabase(pool, ["projects", "sessions", "users"]); await nettoyer(); });
// Même ordre que beforeEach : le reset DB-3 (TRUNCATE … CASCADE) emporte les versions publiées, que le déclencheur INV-07
// interdit d'effacer ligne à ligne ; le nettoyage ne vise ensuite que le résiduel, et le pool se ferme dans tous les cas.
afterAll(async () => {
  try { await resetTestDatabase(pool, ["projects", "sessions", "users"]); await nettoyer(); }
  finally { await pool.end(); }
});

describe("SRC-5b — données retenues de Source", () => {
  it("part vide, retient une version consultable, la relit et isole les espaces", async () => {
    await version(V1, C1);
    const a = await compte("retenues-a@example.test");
    const b = await compte("retenues-b@example.test");
    expect((await a.client.get(API)).body).toEqual({ revision: 0, retenues: [] });

    const ecrite = await a.client.put(API).send({ revision: 0, selection: [REF1] });
    expect(ecrite.status).toBe(200);
    expect(ecrite.body.revision).toBe(1);
    expect(ecrite.body.retenues).toHaveLength(1);
    expect(ecrite.body.retenues[0]).toMatchObject({ reference: REF1, etat: "consultable", motif: null, titre: "Couche " + V1, fournisseur: "Producteur témoin", periode: "2026" });

    expect((await a.client.get(API)).body.retenues[0]).toMatchObject({ reference: REF1, etat: "consultable" });
    expect((await b.client.get(API)).body).toEqual({ revision: 0, retenues: [] });
  });

  it("refuse une révision périmée, un doublon et une référence inconnue ou d'un autre espace", async () => {
    await version(V1, C1);
    const a = await compte("retenues-conflit@example.test");
    const b = await compte("retenues-voisin@example.test");
    const espaceB = await espacePersonnel(b.id);
    await version(V_PRIVEE, C_PRIVEE, { source: SOURCE + "_prive", espaceId: espaceB.id });

    expect((await a.client.put(API).send({ revision: 0, selection: [REF1] })).status).toBe(200);
    const perimee = await a.client.put(API).send({ revision: 0, selection: [] });
    expect(perimee.status).toBe(409);
    expect(perimee.body).toMatchObject({ error: "revision_conflict", revisionCourante: 1 });
    expect((await a.client.put(API).send({ revision: 1, selection: [REF1, REF1] })).status).toBe(400);
    expect((await a.client.put(API).send({ revision: 1, selection: [{ ...REF1, geometrie: {} }] })).status).toBe(400);

    const inconnue = await a.client.put(API).send({ revision: 1, selection: [REF1, { type: "source", sourceId: "source_inconnue" }] });
    expect(inconnue.status).toBe(422);
    const privee = await a.client.put(API).send({ revision: 1, selection: [{ type: "couche", coucheId: C_PRIVEE, versionId: V_PRIVEE }] });
    expect(privee.status).toBe(422);
    const autreVersion = await a.client.put(API).send({ revision: 1, selection: [{ type: "couche", coucheId: C1, versionId: V_PRIVEE }] });
    expect(autreVersion.status).toBe(422);
    expect((await a.client.get(API)).body).toMatchObject({ revision: 1, retenues: [{ reference: REF1 }] });

    // Le propriétaire de la version privée la retient.
    expect((await b.client.put(API).send({ revision: 0, selection: [{ type: "couche", coucheId: C_PRIVEE, versionId: V_PRIVEE }] })).status).toBe(200);
  });

  it("signale obsolescence, retrait et révocation sans substituer de version, puis permet le retrait", async () => {
    await version(V1, C1, { publieeLe: "2026-12-01T00:00:00Z" });
    const a = await compte("retenues-etats@example.test");
    expect((await a.client.put(API).send({ revision: 0, selection: [REF1] })).status).toBe(200);

    await version(V2, C2, { publieeLe: "2026-12-10T00:00:00Z" });
    let lue = (await a.client.get(API)).body;
    expect(lue.retenues).toEqual([expect.objectContaining({ reference: REF1, etat: "obsolete", motif: "version_plus_recente" })]);

    // Une version publiée est immuable (geodata_version_immuable) : la consultation est révoquée par la suspension de la
    // source de prix qui la porte (VERSION_SOURCE_PRIX_AUTORISEE), pas par une réécriture de ses droits.
    await pool.query(
      `INSERT INTO geodata_prix_sources (cle, titre, couche, produit, statut, editeur, fiche_geodata)
        VALUES ($1, 'Témoin SRC-5b', 'officielle', 'agregat-publie', 'suspendue', 'Éditeur témoin', $2)`,
      [PRIX, SOURCE],
    );
    lue = (await a.client.get(API)).body;
    expect(lue.retenues[0]).toMatchObject({ etat: "revoquee", motif: "consultation_refusee" });
    await pool.query("DELETE FROM geodata_prix_sources WHERE cle = $1", [PRIX]);

    await pool.query("UPDATE geodata_versions SET etat = 'retiree', motif_retrait = 'Retrait témoin' WHERE id = $1", [V1]);
    lue = (await a.client.get(API)).body;
    expect(lue.retenues[0]).toMatchObject({ etat: "indisponible", motif: "version_retiree", motifRetrait: "Retrait témoin" });

    // Une référence déjà retenue reste conservée à côté d'un ajout ; une nouvelle référence indisponible est refusée.
    const ajout = await a.client.put(API).send({ revision: 1, selection: [REF1, REF2] });
    expect(ajout.status).toBe(200);
    expect(ajout.body.retenues.map((r: { etat: string }) => r.etat)).toEqual(["indisponible", "consultable"]);
    const retrait = await a.client.put(API).send({ revision: 2, selection: [REF2] });
    expect(retrait.status).toBe(200);
    expect(retrait.body).toMatchObject({ revision: 3, retenues: [{ reference: REF2 }] });
  });
});
