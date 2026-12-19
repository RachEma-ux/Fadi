import { randomUUID } from "node:crypto";
import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../app.js";
import { pool } from "../db/client.js";
import { espacePersonnel, transaction } from "../lib/geodata/acces.js";
import { inscrire } from "../test-helpers/inscription.js";
import { resetTestDatabase } from "../testing/guarded-test-pool.js";

const app = createApp();
const etudes = "/studio05/api/studies";
const sourcesDeRecette = new Set<string>();

beforeEach(async () => {
  await resetTestDatabase(pool, ["users", "sessions", "projects"]);
});

afterAll(async () => {
  try {
    await resetTestDatabase(pool, ["users", "sessions", "projects"]);
    await pool.query("DELETE FROM geodata_sources WHERE id = ANY($1::text[])", [[...sourcesDeRecette]]);
  } finally {
    await pool.end();
  }
});

async function compte(nom: string) {
  const client = request.agent(app);
  expect((await inscrire(client, nom + "@example.com", "correct-horse-battery")).status).toBe(201);
  return client;
}

function configuration(nom: string) {
  return {
    schema: "studio05-brouillon/1",
    cadre: { nom, territoire: "", question: "", scenario: "A", phase: "Opportunité" },
    revision: 0,
    references: [],
    poids: [0, 0, 0, 0],
    contraintes: true,
    mode: "Environnemental",
    vue: "Perspective",
    couleurs: { Bâti: "#000000", Végétation: "#111111", Eau: "#222222", Voirie: "#333333" },
    recit: [],
  };
}

async function sourceDeRecette(espaceId: string | null = null) {
  const id = "asp-l02-" + randomUUID();
  sourcesDeRecette.add(id);
  await pool.query(
    `INSERT INTO geodata_sources (id, cle, titre, producteur, theme, couverture, espace_id)
     VALUES ($1, $1, 'Essai', 'Essai', 'climat', 'Essai', $2)`,
    [id, espaceId],
  );
  return id;
}

async function publierVersion(
  sourceId: string, id: string, empreinte: string, exportable: boolean, espaceId: string | null = null,
) {
  await pool.query(
    `INSERT INTO geodata_versions
       (id, source_id, libelle, empreinte, licence, attribution, droits, crs_source, etat, qualification, espace_id)
     VALUES ($1, $2, 'Essai', $3, 'Essai', 'Essai', $4::jsonb, 'EPSG:4326', 'publiee', 'qualifiee', $5)`,
    [id, sourceId, empreinte, JSON.stringify({
      consultation: "autorise", stockage: "autorise", export: exportable ? "autorise" : "refuse",
    }), espaceId],
  );
  return { id, revision: empreinte };
}

describe("Studio 05 · persistance des études autonomes (DB-3)", () => {
  it("conserve les seules études du compte et rejoue une création et une écriture à l’identique", async () => {
    const a = await compte("asp-l02-proprietaire");
    const b = await compte("asp-l02-autre-compte");
    expect((await request(app).get(etudes)).status).toBe(401);

    const creation = { creationId: randomUUID(), configuration: configuration("Initiale") };
    const cree = await a.post(etudes).send(creation);
    expect(cree.status).toBe(201);
    expect((await a.post(etudes).send(creation)).body).toEqual(cree.body);
    expect((await a.post(etudes).send({ ...creation, configuration: configuration("Autre demande") })).status).toBe(409);

    const chemin = etudes + "/" + cree.body.id;
    const req = { requestId: randomUUID(), expectedRevision: 1, configuration: configuration("Révisée") };
    expect((await b.get(chemin)).status).toBe(404);
    expect((await b.get(chemin + "/versions/1")).status).toBe(404);
    expect((await b.get(chemin + "/versions/1/export")).status).toBe(404);
    expect((await b.put(chemin).send(req)).status).toBe(404);
    expect((await b.get(etudes)).body.studies).toEqual([]);

    const change = await a.put(chemin).send(req);
    expect(change.status).toBe(200);
    expect(change.body).toMatchObject({ revision: 2 });
    expect((await a.put(chemin).send(req)).body).toEqual(change.body);
    expect((await a.put(chemin).send({ ...req, configuration: configuration("Proposition différente") })).status).toBe(409);
    expect((await a.get(chemin)).body).toMatchObject({ revision: 2, configuration: req.configuration });
    expect((await a.get(chemin + "/versions/1")).body.configuration).toEqual(creation.configuration);

    const archive = await a.post(chemin + "/archive").send({ expectedRevision: 2 });
    expect(archive.status).toBe(204);
    expect((await a.get(chemin)).status).toBe(404);
    expect((await a.get(etudes)).body.studies).toEqual([]);
  });

  it("n’engage qu’une mutation parmi deux écritures de la même révision", async () => {
    const client = await compte("asp-l02-concurrence");
    const cree = await client.post(etudes).send({
      creationId: randomUUID(), configuration: configuration("Concurrence"),
    });
    expect(cree.status).toBe(201);
    const chemin = etudes + "/" + cree.body.id;
    const possibles = [configuration("Première"), configuration("Seconde")];
    const reponses = await Promise.all(possibles.map(valeur => client.put(chemin).send({
      requestId: randomUUID(), expectedRevision: 1, configuration: valeur,
    })));
    expect(reponses.map(r => r.status).sort()).toEqual([200, 409]);
    const gagnante = possibles[reponses.findIndex(r => r.status === 200)];
    expect((await client.get(chemin)).body).toMatchObject({ revision: 2, configuration: gagnante });
    expect((await client.get(chemin + "/versions/3")).status).toBe(404);
  });

  it("conserve la version exacte, applique les droits d’export et refuse une référence retirée", async () => {
    const client = await compte("asp-l02-sources");
    const sourceId = await sourceDeRecette();
    const v1 = await publierVersion(sourceId, sourceId + "-v1", "1".repeat(64), true);
    const v2 = await publierVersion(sourceId, sourceId + "-v2", "2".repeat(64), false);

    const invalide = await client.post(etudes).send({
      creationId: randomUUID(), configuration: configuration("Invalide"),
      sources: [{ id: v1.id, revision: v2.revision }],
    });
    expect(invalide.status).toBe(422);
    expect((await client.get(etudes)).body.studies).toEqual([]);
    expect((await client.post("/studio05/api/catalogues").send({})).status).toBe(404);

    const cree = await client.post(etudes).send({
      creationId: randomUUID(), configuration: configuration("Version 1"), sources: [v1],
    });
    expect(cree.status).toBe(201);
    const chemin = etudes + "/" + cree.body.id;
    expect((await client.get(chemin + "/versions/1/export")).body.sources).toEqual([v1]);
    expect((await client.put(chemin).send({
      requestId: randomUUID(), expectedRevision: 1, configuration: configuration("Version 2"), sources: [v2],
    })).status).toBe(200);
    expect((await client.get(chemin + "/versions/1")).body.sources).toEqual([v1]);
    expect((await client.get(chemin)).body.sources).toEqual([v2]);
    expect((await client.get(chemin + "/versions/2/export")).status).toBe(422);
    await expect(pool.query("DELETE FROM geodata_versions WHERE id = $1", [v1.id])).rejects.toBeDefined();

    await pool.query(
      "UPDATE geodata_versions SET etat = 'retiree', motif_retrait = 'Recette', retiree_le = now() WHERE id = $1",
      [v1.id],
    );
    const retiree = await client.get(chemin + "/versions/1");
    expect(retiree.status).toBe(422);
    expect(retiree.body).not.toHaveProperty("configuration");
    expect((await client.get(chemin)).body.sources).toEqual([v2]);
  });

  it("réserve la lecture et la citation d’une version privée à son espace", async () => {
    const proprietaire = await compte("asp-l02-source-privee");
    const voisin = await compte("asp-l02-source-voisine");
    const compteSource = await pool.query<{ id: string }>(
      "SELECT id FROM users WHERE email = $1", ["asp-l02-source-privee@example.com"],
    );
    const espace = await espacePersonnel(compteSource.rows[0]!.id);
    const sourceId = await sourceDeRecette(espace.id);
    const source = await publierVersion(sourceId, sourceId + "-v1", "4".repeat(64), true, espace.id);

    const requete = { creationId: randomUUID(), configuration: configuration("Référence privée"), sources: [source] };
    const refus = await voisin.post(etudes).send(requete);
    expect(refus.status).toBe(422);
    expect(refus.body).not.toHaveProperty("configuration");
    expect((await voisin.get(etudes)).body.studies).toEqual([]);

    const cree = await proprietaire.post(etudes).send(requete);
    expect(cree.status).toBe(201);
    const chemin = etudes + "/" + cree.body.id;
    expect((await proprietaire.get(chemin)).body.sources).toEqual([source]);
    expect((await voisin.get(chemin)).status).toBe(404);
  });

  it("annule une révision et sa liaison quand la transaction rencontre une référence absente", async () => {
    const client = await compte("asp-l02-rollback");
    const initiale = configuration("Avant l’échec");
    const cree = await client.post(etudes).send({ creationId: randomUUID(), configuration: initiale });
    expect(cree.status).toBe(201);
    const chemin = etudes + "/" + cree.body.id;

    // Même transaction et contraintes que les écritures du routeur, sans modifier le schéma de la cible DB-3.
    await expect(transaction(async ex => {
      await ex.query("UPDATE studio05_etudes SET revision = 2 WHERE id = $1", [cree.body.id]);
      await ex.query(
        `INSERT INTO studio05_etudes_versions (etude_id, revision, requete_id, configuration)
         VALUES ($1, 2, $2, $3::jsonb)`,
        [cree.body.id, randomUUID(), JSON.stringify(configuration("Non engagée"))],
      );
      await ex.query(
        `INSERT INTO studio05_etudes_sources (etude_id, revision, position, version_id, empreinte)
         VALUES ($1, 2, 1, $2, $3)`,
        [cree.body.id, "version-absente-" + randomUUID(), "3".repeat(64)],
      );
    })).rejects.toBeDefined();
    expect((await client.get(chemin)).body).toMatchObject({ revision: 1, configuration: initiale, sources: [] });
    expect((await client.get(chemin + "/versions/2")).status).toBe(404);
  });
});
