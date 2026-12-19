import { randomUUID } from "node:crypto";
import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type { ConfigurationStudio05 } from "@parcours/domain-model";
import { assemblerLectureSite, constituerReferenceSite } from "@parcours/geodata-model";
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

function configuration(nom: string): ConfigurationStudio05 {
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
    const configV1 = configuration("Version 1");
    configV1.references = [{ id: v1.id, titre: "Version publiée 1", empreinte: v1.revision }];
    const configV2 = configuration("Version 2");
    configV2.references = [{ id: v2.id, titre: "Version publiée 2", empreinte: v2.revision }];

    const invalide = await client.post(etudes).send({
      creationId: randomUUID(), configuration: configuration("Invalide"),
      sources: [{ id: v1.id, revision: v2.revision }],
    });
    expect(invalide.status).toBe(422);
    expect((await client.get(etudes)).body.studies).toEqual([]);
    expect((await client.post("/studio05/api/catalogues").send({})).status).toBe(404);

    for (const liaisons of [[], [v2]]) {
      const divergence = await client.post(etudes).send({
        creationId: randomUUID(), configuration: configV1, sources: liaisons,
      });
      expect(divergence.status).toBe(422);
      expect(divergence.body.error).toBe("source_reference_unavailable");
    }
    const ancienne = { ...configV1, references: [{ id: sourceId, titre: "Fiche documentaire", empreinte: v2.revision }] };
    for (const liaisons of [[], [v2]]) {
      const refus = await client.post(etudes).send({
        creationId: randomUUID(), configuration: ancienne, sources: liaisons,
      });
      expect(refus.status).toBe(422);
      expect(refus.body.error).toBe("source_reference_unavailable");
    }
    expect((await client.get(etudes)).body.studies).toEqual([]);

    const cree = await client.post(etudes).send({
      creationId: randomUUID(), configuration: configV1, sources: [v1],
    });
    expect(cree.status).toBe(201);
    const chemin = etudes + "/" + cree.body.id;
    for (const suffixe of ["", "/versions/1", "/versions/1/export"]) {
      const lue = await client.get(chemin + suffixe);
      expect(lue.status).toBe(200);
      expect(lue.body).toEqual({ id: cree.body.id, revision: 1, configuration: configV1, sources: [v1] });
    }
    expect((await client.put(chemin).send({
      requestId: randomUUID(), expectedRevision: 1, configuration: configV2, sources: [v1],
    })).status).toBe(422);
    expect((await client.put(chemin).send({
      requestId: randomUUID(), expectedRevision: 1, configuration: configV2, sources: [v2],
    })).status).toBe(200);
    expect((await client.get(chemin + "/versions/1")).body).toMatchObject({ configuration: configV1, sources: [v1] });
    expect((await client.get(chemin)).body).toMatchObject({ configuration: configV2, sources: [v2] });
    expect((await client.get(chemin + "/versions/2/export")).status).toBe(422);
    await expect(pool.query("DELETE FROM geodata_versions WHERE id = $1", [v1.id])).rejects.toBeDefined();

    await pool.query(
      "UPDATE geodata_versions SET etat = 'retiree', motif_retrait = 'Recette', retiree_le = now() WHERE id = $1",
      [v1.id],
    );
    const retiree = await client.get(chemin + "/versions/1");
    expect(retiree.status).toBe(422);
    expect(retiree.body).not.toHaveProperty("configuration");
    expect((await client.get(chemin + "/versions/1/export")).status).toBe(422);
    expect((await client.get(chemin)).body).toMatchObject({ configuration: configV2, sources: [v2] });
  });

  it("contrôle les sources de la référence de site au stockage, à la consultation et à l’export", async () => {
    const client = await compte("asp-l02-site");
    const sourceId = await sourceDeRecette();
    const exportable = await publierVersion(sourceId, sourceId + "-v1", "3".repeat(64), true);
    const refusee = await publierVersion(sourceId, sourceId + "-v2", "4".repeat(64), false);
    const date = new Date("2026-01-01T10:00:00Z");
    const lecture = constituerReferenceSite(assemblerLectureSite({
      entree: { nature: "point", repere: "geographic", crs: "EPSG:4326", point: { lon: 1, lat: 2 } },
      maintenant: date, fiche: null, unites: null, prix: null, terrain: null, services: null,
    }), [], date);
    const site = (source: { id: string; revision: string }) => ({
      format: "geodata.reference-site/2",
      lecture,
      perimetres: [{
        id: "p1", revision: "r1", role: "zone-etude", qualification: "Recette", source,
        geometrie: { repere: "geographic", type: "Polygon", coordinates: [[[0, 0], [4, 0], [4, 4], [0, 4], [0, 0]]] },
      }],
    });
    const avecSite = (source: { id: string; revision: string }) =>
      ({ ...configuration("Site"), referenceSite: site(source) }) as ConfigurationStudio05;

    for (const contenu of [
      { configuration: avecSite(exportable), sources: [] },
      { configuration: avecSite(exportable), sources: [{ id: exportable.id, revision: refusee.revision }] },
      { configuration: { ...configuration("Site"), referenceSite: { format: "geodata.reference-site/2" } }, sources: [] },
    ]) {
      const refus = await client.post(etudes).send({ creationId: randomUUID(), ...contenu });
      expect(refus.status).toBe(422);
    }
    expect((await client.get(etudes)).body.studies).toEqual([]);

    const cree = await client.post(etudes).send({
      creationId: randomUUID(), configuration: avecSite(exportable), sources: [exportable],
    });
    expect(cree.status).toBe(201);
    const chemin = etudes + "/" + cree.body.id;
    expect((await client.get(chemin + "/versions/1/export")).status).toBe(200);
    expect((await client.put(chemin).send({
      requestId: randomUUID(), expectedRevision: 1, configuration: avecSite(refusee), sources: [exportable],
    })).status).toBe(422);
    expect((await client.put(chemin).send({
      requestId: randomUUID(), expectedRevision: 1, configuration: avecSite(refusee), sources: [refusee],
    })).status).toBe(200);
    expect((await client.get(chemin + "/versions/2")).status).toBe(200);
    expect((await client.get(chemin + "/versions/2/export")).status).toBe(422);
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

  it("scelle chaque révision et assure le rollback au commit sous le rôle DB-3", async () => {
    const client = await compte("asp-l02-scellement");
    const sourceId = await sourceDeRecette();
    const source = await publierVersion(sourceId, sourceId + "-v1", "5".repeat(64), true);
    const ajout = await publierVersion(sourceId, sourceId + "-v2", "6".repeat(64), true);
    const initiale = configuration("Scellée");
    const cree = await client.post(etudes).send({ creationId: randomUUID(), configuration: initiale, sources: [source] });
    expect(cree.status).toBe(201);
    const { id } = cree.body;
    const chemin = etudes + "/" + id;
    const insertionLien = `
      INSERT INTO studio05_etudes_sources (etude_id, revision, position, version_id, empreinte)
      VALUES ($1, $2, $3, $4, $5)`;

    // Le pool attesté masque les détails PostgreSQL. Les résultats et les
    // témoins de succès distinguent les refus sans désactiver cette protection.
    await expect(pool.query(insertionLien, [id, 1, 2, ajout.id, ajout.revision]))
      .rejects.toMatchObject({ code: "QUERY_FAILED" });
    await expect(pool.query("DELETE FROM studio05_etudes_sources WHERE etude_id = $1 AND revision = 1", [id]))
      .rejects.toMatchObject({ code: "QUERY_FAILED" });
    await expect(pool.query("DELETE FROM studio05_etudes_versions WHERE etude_id = $1 AND revision = 1", [id]))
      .rejects.toMatchObject({ code: "QUERY_FAILED" });
    await expect(pool.query("DELETE FROM studio05_etudes WHERE id = $1", [id]))
      .rejects.toMatchObject({ code: "QUERY_FAILED" });

    const proposition = configuration("Non engagée");
    const essayer = (document: ConfigurationStudio05, nombreSources: number, liens: readonly [string, string][]) =>
      transaction(async ex => {
        await ex.query("UPDATE studio05_etudes SET revision = 2 WHERE id = $1", [id]);
        await ex.query(
          `INSERT INTO studio05_etudes_versions (etude_id, revision, requete_id, configuration, nombre_sources)
           VALUES ($1, 2, $2, $3::jsonb, $4)`,
          [id, randomUUID(), JSON.stringify(document), nombreSources],
        );
        for (const [index, [version, empreinte]] of liens.entries()) {
          await ex.query(insertionLien, [id, 2, index + 1, version, empreinte]);
        }
      });

    await expect(essayer(proposition, 1, [[source.id, ajout.revision]]))
      .rejects.toMatchObject({ code: "QUERY_FAILED" });
    await expect(essayer(proposition, 2, [[source.id, source.revision]]))
      .rejects.toMatchObject({ code: "QUERY_FAILED" });
    await expect(essayer({
      ...proposition, references: [{ id: source.id, titre: "Déclaration", empreinte: source.revision }],
    }, 0, [])).rejects.toMatchObject({ code: "QUERY_FAILED" });

    for (const suffixe of ["", "/versions/1", "/versions/1/export"]) {
      const lue = await client.get(chemin + suffixe);
      expect(lue.status).toBe(200);
      expect(lue.body).toEqual({ id, revision: 1, configuration: initiale, sources: [source] });
    }
    expect((await client.get(chemin + "/versions/2")).status).toBe(404);

    await essayer(proposition, 2, [[source.id, source.revision], [ajout.id, ajout.revision]]);
    const suivante = await client.get(chemin);
    expect(suivante.status).toBe(200);
    expect(suivante.body).toEqual({ id, revision: 2, configuration: proposition, sources: [source, ajout] });
    expect((await client.get(chemin + "/versions/1")).body.sources).toEqual([source]);
  });

  it("préserve la cascade de purge du compte avec une référence privée et une commune", async () => {
    const client = await compte("asp-l02-purge");
    const { rows: [comptePurge] } = await pool.query<{ id: string }>(
      "SELECT id FROM users WHERE email = $1", ["asp-l02-purge@example.com"],
    );
    const espace = await espacePersonnel(comptePurge!.id);
    const sourcePrivee = await sourceDeRecette(espace.id);
    const sourceCommune = await sourceDeRecette();
    const privee = await publierVersion(sourcePrivee, sourcePrivee + "-v1", "7".repeat(64), true, espace.id);
    const commune = await publierVersion(sourceCommune, sourceCommune + "-v1", "8".repeat(64), true);
    const cree = await client.post(etudes).send({
      creationId: randomUUID(), configuration: configuration("À purger"), sources: [privee, commune],
    });
    expect(cree.status).toBe(201);
    const { id } = cree.body;
    await transaction(async ex => {
      await ex.query("DELETE FROM users WHERE id = $1", [comptePurge!.id]);
    });
    const { rows: [reste] } = await pool.query(`
      SELECT EXISTS (SELECT 1 FROM studio05_etudes WHERE id = $1) AS etude,
             EXISTS (SELECT 1 FROM studio05_etudes_versions WHERE etude_id = $1) AS version,
             EXISTS (SELECT 1 FROM studio05_etudes_sources WHERE etude_id = $1) AS lien,
             EXISTS (SELECT 1 FROM geodata_versions WHERE id = $2) AS privee,
             EXISTS (SELECT 1 FROM geodata_versions WHERE id = $3) AS commune`,
    [id, privee.id, commune.id]);
    expect(reste).toEqual({ etude: false, version: false, lien: false, privee: false, commune: true });
  });

  it("réserve projectId à l’écriture et ne restitue pas un ancien document qui le contient", async () => {
    const client = await compte("asp-l02-cle-reservee");
    const initiale = configuration("Valide");
    const valides = { ...initiale, extension: { lignes: [{ conservee: true }] } };
    const cree = await client.post(etudes).send({ creationId: randomUUID(), configuration: valides });
    expect(cree.status).toBe(201);
    const { id } = cree.body;
    const chemin = etudes + "/" + id;
    for (const invalide of [
      { ...initiale, projectId: null },
      { ...initiale, cadre: { ...initiale.cadre, projectId: "projet" } },
      { ...initiale, extension: { lignes: [{ projectId: "projet" }] } },
    ]) {
      expect((await client.post(etudes).send({ creationId: randomUUID(), configuration: invalide })).status).toBe(400);
      expect((await client.put(chemin).send({
        requestId: randomUUID(), expectedRevision: 1, configuration: invalide,
      })).status).toBe(400);
    }
    expect((await client.get(chemin)).body.configuration).toEqual(valides);

    await transaction(async ex => {
      await ex.query(
        `INSERT INTO studio05_etudes_versions (etude_id, revision, requete_id, configuration, nombre_sources)
         VALUES ($1, 2, $2, $3::jsonb, 0)`,
        [id, randomUUID(), JSON.stringify({ ...initiale, extension: [{ projectId: null }] })],
      );
      await ex.query("UPDATE studio05_etudes SET revision = 2 WHERE id = $1", [id]);
    });
    for (const suffixe of ["", "/versions/2", "/versions/2/export"]) {
      const lecture = await client.get(chemin + suffixe);
      expect(lecture.status).toBe(422);
      expect(lecture.body.error).toBe("invalid_stored_configuration");
      expect(lecture.body).not.toHaveProperty("configuration");
    }
    expect((await client.get(chemin + "/versions/1")).body.configuration).toEqual(valides);
  });
});
