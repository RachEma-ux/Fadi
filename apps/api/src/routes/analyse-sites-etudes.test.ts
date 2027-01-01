import { randomUUID } from "node:crypto";
import request from "supertest";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { choixDeVariante, selectionDuContexteStudio05, SiteContextSchema, type ConfigurationStudio05 } from "@parcours/domain-model";
import { assemblerLectureSite, constituerReferenceSite } from "@parcours/geodata-model";
import { createApp } from "../app.js";
import { pool } from "../db/client.js";
import { espacePersonnel, transaction } from "../lib/geodata/acces.js";
import { conserverContours } from "../lib/studio05-contours.js";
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

const comparaisonVide = {
  format: "studio.comparison-intent/1",
  variantes: [],
  criteres: [],
  contraintes: [],
  profils: [],
};

// Identités et paramètres synthétiques. Aucun producteur n'atteste ces références.
const comparaisonDeRecette = {
  ...comparaisonVide,
  variantes: [{
    scenario: { id: "variante-synthetique", revision: "1" },
    definition: { id: "definition-synthetique", revision: "1" },
  }],
  criteres: [{
    id: "critere1",
    definition: { id: "definition-critere", revision: "1" },
    repere: { bas: 0, haut: 1, unite: "m", sens: "maximiser" },
  }],
  profils: [{ id: "jeu1", poids: [{ critereId: "critere1", points: 0 }] }],
};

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


const routeSites = "/sites/api/sites";
const routeZones = "/geodata/api/zones";

async function creerSiteContexte(client: Awaited<ReturnType<typeof compte>>, nom: string, crs = "EPSG:26191") {
  const reponse = await client.post(routeSites).send({
    fiche: { nom },
    parcelle: {
      vertices: [[400000, 300000], [400020, 300000], [400020, 300010], [400000, 300010]],
      crs, units: "m", officialArea: 180,
    },
  });
  expect(reponse.status).toBe(201);
  return { id: reponse.body.id as string, revision: String(reponse.body.revision) };
}

async function creerZoneContexte(client: Awaited<ReturnType<typeof compte>>) {
  const reponse = await client.post(routeZones).send({
    nature: "zone",
    nom: "Zone de contexte de recette",
    provenance: "dessin",
    geometrie: {
      type: "Polygon",
      coordinates: [[[1, 2], [1.01, 2], [1.01, 2.01], [1, 2.01], [1, 2]]],
    },
  });
  expect(reponse.status).toBe(201);
  return {
    zone: { id: reponse.body.id as string, revision: String(reponse.body.revision) },
    aireM2: reponse.body.aireM2 as number,
  };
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

  it("R1-077 : l'archive d'un projet rend à l'étude Studio le site repris ; une source retirée depuis l'écarte et le dit", async () => {
    const client = await compte("r1-077");
    const sourceId = await sourceDeRecette();
    const source = await publierVersion(sourceId, sourceId + "-v1", "5".repeat(64), true);
    const date = new Date("2026-01-01T10:00:00Z");
    const referenceSite = {
      format: "geodata.reference-site/2",
      lecture: constituerReferenceSite(assemblerLectureSite({
        entree: { nature: "point", repere: "geographic", crs: "EPSG:4326", point: { lon: 1, lat: 2 } },
        maintenant: date, fiche: null, unites: null, prix: null, terrain: null, services: null,
      }), [], date),
      perimetres: [{
        id: "p1", revision: "r1", role: "zone-etude", qualification: "Recette", source,
        geometrie: { repere: "geographic", type: "Polygon", coordinates: [[[0, 0], [4, 0], [4, 4], [0, 4], [0, 0]]] },
      }],
    };
    const projet = (await client.post("/projects").send({ code: "P.R1077", name: "Projet au site repris" })).body.id as string;
    const analyse = await client.post(etudes).send({ creationId: randomUUID(), configuration: { ...configuration("Site"), referenceSite }, sources: [source] });
    expect(analyse.status).toBe(201);
    expect((await client.put(`${etudes}/${analyse.body.id}/rattachement`).send({ projectId: projet })).status).toBe(200);
    const etude = await client.post(`/projects/${projet}/studio/studies`).send({ name: "Étude au site" });
    expect(etude.status).toBe(201);
    const chemin = (p: string) => `/projects/${p}/studio/studies/${etude.body.study.id}/site`;
    expect((await client.put(chemin(projet)).send({ etudeAnalyseId: String(analyse.body.id), revisionAnalyse: 1, expectedRevision: 0 })).status).toBe(200);
    const avant = (await client.get(chemin(projet))).body;
    expect(avant.site.referenceGeoData).toEqual(referenceSite);

    const archive = JSON.parse((await client.get(`/projects/${projet}/archive`)).text) as Record<string, unknown>;
    const retirer = async (id: string) => expect((await client.delete(`/projects/${id}`)).status).toBe(204);
    await retirer(projet);

    const rendu = await client.post("/projects/import").send(archive);
    expect(rendu.status).toBe(201);
    const nouveau = rendu.body.projects[0].id as string;
    const apres = (await client.get(chemin(nouveau))).body;
    expect({ revision: apres.revision, site: apres.site }).toEqual({ revision: avant.revision, site: avant.site });
    expect(JSON.stringify(rendu.body.projects[0].warnings)).not.toContain("non repris");
    await retirer(nouveau);

    await pool.query("UPDATE geodata_versions SET etat = 'retiree', motif_retrait = 'Recette', retiree_le = now() WHERE id = $1", [source.id]);
    const ecarte = await client.post("/projects/import").send(archive);
    expect(ecarte.status).toBe(201);
    expect((await client.get(chemin(ecarte.body.projects[0].id))).body.site).toBeNull();
    expect(ecarte.body.projects[0].warnings.join(" ")).toContain("1 site d'étude non repris");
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

  it("scelle l'intention de comparaison d'une étude /1 sans accepter de preuve ni de rang client", async () => {
    const proprietaire = await compte("asp-l12-proprietaire");
    const autre = await compte("asp-l12-autre-compte");
    const initiale = { ...configuration("Comparaison de recette"), poids: [60, 40, 0, 0] };
    const sourceId = await sourceDeRecette();
    const source = await publierVersion(sourceId, sourceId + "-v1", "1".repeat(64), true);
    initiale.references = [{ id: source.id, titre: "Source synthétique", empreinte: source.revision }];
    const demande = {
      creationId: randomUUID(), configuration: initiale, sources: [source], comparaison: comparaisonDeRecette,
    };

    const cree = await proprietaire.post(etudes).send(demande);
    expect(cree.status).toBe(201);
    const { id } = cree.body;
    const chemin = etudes + "/" + id;
    const rejoue = await proprietaire.post(etudes).send(demande);
    expect(rejoue.status).toBe(200);
    expect(rejoue.body).toEqual(cree.body);
    expect((await proprietaire.post(etudes).send({ ...demande, comparaison: comparaisonVide })).status).toBe(409);

    const tete = await proprietaire.get(chemin);
    expect(tete.status).toBe(200);
    const sceau = tete.body.comparaison;
    expect(sceau).toMatchObject({
      format: "studio.comparison-seal/1", intention: comparaisonDeRecette, preuves: [],
      evaluation: {
        variantes: [{ scenario: comparaisonDeRecette.variantes[0]!.scenario,
          etat: "non_evaluee", motif: "definition_introuvable" }],
        profils: [{ id: "jeu1", etat: "non_evaluee", motif: "total_nul", total: 0, classement: [] }],
        sensibilite: { etat: "non_evaluee" },
      },
    });
    expect(sceau.evaluation.variantes[0]).not.toHaveProperty("titre");
    expect(sceau.evaluation.profils[0].scores).not.toContainEqual(expect.objectContaining({ score: expect.any(Number) }));
    expect(tete.body).toEqual({ id, revision: 1, configuration: initiale, sources: [source], comparaison: sceau });
    const documentScelle = {
      ...initiale, schema: "studio05-revision-comparaison/1", schemaBrouillon: initiale.schema, comparaison: sceau,
    };
    const { rows: [stockee] } = await pool.query<{ configuration: unknown }>(
      "SELECT configuration FROM studio05_etudes_versions WHERE etude_id = $1 AND revision = 1", [id],
    );
    expect(stockee?.configuration).toEqual(documentScelle);
    for (const suffixe of ["", "/versions/1", "/versions/1/export"]) {
      const lecture = await proprietaire.get(chemin + suffixe);
      expect(lecture.status).toBe(200);
      expect(lecture.headers["cache-control"]).toBe("private, no-store");
      expect(lecture.body).toEqual(tete.body);
      const privee = await autre.get(chemin + suffixe);
      expect(privee.status).toBe(404);
      expect(privee.body).not.toHaveProperty("comparaison");
    }
    const liste = await proprietaire.get(etudes);
    expect(liste.status).toBe(200);
    expect(liste.body.studies).toEqual([expect.objectContaining({ id, nom: initiale.cadre.nom, revision: 1 })]);

    const miseAJour = { expectedRevision: 1, configuration: initiale, sources: [source], comparaison: comparaisonDeRecette };
    const refusAutre = await autre.put(chemin).send({ requestId: randomUUID(), ...miseAJour });
    expect(refusAutre.status).toBe(404);
    expect(refusAutre.body).not.toHaveProperty("comparaison");

    for (const invalide of [
      { comparaison: { ...comparaisonDeRecette, preuves: [] } },
      { comparaison: { ...comparaisonDeRecette, rang: 1 } },
      { comparaison: sceau },
      { configuration: { ...initiale, comparaison: comparaisonDeRecette } },
      { configuration: { ...initiale, schemaBrouillon: initiale.schema } },
      { configuration: documentScelle },
    ]) {
      const creation = await proprietaire.post(etudes).send({ ...demande, creationId: randomUUID(), ...invalide });
      expect(creation.status).toBe(400);
      expect(creation.body.error).toBe("invalid_input");
      const modification = await proprietaire.put(chemin).send({ ...miseAJour, requestId: randomUUID(), ...invalide });
      expect(modification.status).toBe(400);
      expect(modification.body.error).toBe("invalid_input");
    }
    expect((await proprietaire.get(etudes)).body.studies).toEqual(liste.body.studies);
    expect((await proprietaire.get(chemin)).body).toEqual(tete.body);
    expect((await proprietaire.get(chemin + "/versions/2")).status).toBe(404);

    const remplacee = await proprietaire.put(chemin).send({
      ...miseAJour, requestId: randomUUID(), comparaison: comparaisonVide,
    });
    expect(remplacee.status).toBe(200);
    expect(remplacee.body).toEqual({ id, revision: 2 });
    const lue = await proprietaire.get(chemin);
    expect(lue.status).toBe(200);
    expect(lue.body.configuration).toEqual(initiale);
    expect(lue.body.comparaison).toMatchObject({
      intention: comparaisonVide, preuves: [], evaluation: { variantes: [], profils: [] },
    });
    expect((await proprietaire.get(chemin + "/versions/1")).body).toEqual(tete.body);

    await pool.query(
      "UPDATE geodata_versions SET etat = 'retiree', motif_retrait = 'Recette', retiree_le = now() WHERE id = $1",
      [source.id],
    );
    for (const suffixe of ["", "/versions/1", "/versions/1/export"]) {
      const retiree = await proprietaire.get(chemin + suffixe);
      expect(retiree.status).toBe(422);
      expect(retiree.body.error).toBe("source_reference_unavailable");
      expect(retiree.body).not.toHaveProperty("comparaison");
    }
  });

  describe("contours conservés avec une comparaison", () => {
    const carre = (x: number, y: number, cote: number) => ({
      type: "Polygon", coordinates: [[[x, y], [x + cote, y], [x + cote, y + cote], [x, y + cote], [x, y]]],
    });
    type Zone = { id: string; revision: number };
    async function preparer(nom: string) {
      const client = await compte(nom);
      const site = await creerSiteContexte(client, "Site des contours");
      const poser = async (nomZone: string, geometrie: object): Promise<Zone> => {
        const { status, body } = await client.post(routeZones).send({ nature: "zone", nom: nomZone, provenance: "dessin", geometrie });
        expect(status).toBe(201);
        return { id: body.id, revision: body.revision };
      };
      const reviser = async (zone: Zone, contenu: object): Promise<Zone> => {
        const { status, body } = await client.put(routeZones + "/" + zone.id).send({ revisionAttendue: zone.revision, ...contenu });
        expect(status).toBe(200);
        return { id: body.id, revision: body.revision };
      };
      const demande = (etude: Zone, variantes: Zone[]) => ({
        creationId: randomUUID(), configuration: configuration("Contours"),
        selectionContexte: { site, zones: [{ role: "zone-etude", zone: { id: etude.id, revision: String(etude.revision) } }] },
        comparaison: { ...comparaisonVide, format: "studio.comparison-intent/2", variantes: variantes.map(choixDeVariante) },
      });
      const apercu = async (id: string) => {
        const lu = await client.get(`${etudes}/${id}/versions/1/apercu-variantes`);
        expect(lu.status).toBe(200);
        return lu.body;
      };
      return { client, poser, reviser, demande, apercu };
    }
    const copies = async (zone: Zone) =>
      (await pool.query("SELECT revision FROM studio05_contours WHERE zone_id = $1 ORDER BY etude_id, revision", [zone.id])).rows.map((r) => r.revision);

    it("redessine l'ancienne révision après un changement de nom ou de tracé, puis l'efface avec la zone", async () => {
      const { client, poser, reviser, demande, apercu } = await preparer("asp-contours");
      const etude = await poser("Zone d'étude", carre(1, 2, 0.01));
      const [ouest, est] = [await poser("Ouest", carre(1.001, 2.001, 0.003)), await poser("Est", carre(1.006, 2.001, 0.003))];
      const corps = demande(etude, [ouest, est]);
      const cree = await client.post(etudes).send(corps);
      expect(cree.status).toBe(201);
      expect((await client.post(etudes).send(corps)).status).toBe(200);
      const { id } = cree.body;
      expect([await copies(etude), await copies(ouest), await copies(est)]).toEqual([[], [1], [1]]);

      const dessin = await apercu(id);
      expect(dessin.variantes.map((v: { etat: string }) => v.etat)).toEqual(["dessinee", "dessinee"]);
      const renommee = await reviser(ouest, { nom: "Ouest renommée" });
      expect(await apercu(id)).toEqual(dessin);
      const redessinee = await reviser(renommee, { geometrie: carre(1.001, 2.001, 0.001) });
      expect(await apercu(id)).toEqual(dessin);

      // Une autre étude cite la révision courante : son dessin est le nouveau, l'ancien ne change pas.
      const autre = await client.post(etudes).send(demande(etude, [redessinee, est]));
      expect(autre.status).toBe(201);
      expect(await copies(ouest)).toEqual([1, 3]);
      expect(await apercu(autre.body.id)).not.toEqual(dessin);
      expect(await apercu(id)).toEqual(dessin);
      await expect(pool.query("UPDATE studio05_contours SET revision = 9 WHERE zone_id = $1", [ouest.id])).rejects.toThrow();
      expect(await copies(ouest)).toEqual([1, 3]);

      const tiers = await compte("asp-contours-tiers");
      expect((await tiers.get(`${etudes}/${id}/versions/1/apercu-variantes`)).status).toBe(404);
      const revision = await client.get(`${etudes}/${id}/versions/1`);
      expect(revision.status).toBe(200);
      expect(JSON.stringify(revision.body)).not.toMatch(/traces|coordinates/);

      // Archivage : les copies partent de toutes les études, les autres zones restent dessinées.
      expect((await client.post(`${routeZones}/${ouest.id}/archiver`).send({})).status).toBe(200);
      expect([await copies(ouest), await copies(est)]).toEqual([[], [1, 1]]);
      expect((await apercu(id)).variantes.map((v: { etat: string }) => v.etat)).toEqual(["indisponible", "dessinee"]);
      // Zone d'étude renommée : même contour, même dessin. Redessinée : tout le contexte est indisponible, comparaison comprise.
      const sansOuest = await apercu(id);
      const etudeRenommee = await reviser(etude, { nom: "Zone d'étude renommée" });
      expect(await apercu(id)).toEqual(sansOuest);
      await reviser(etudeRenommee, { geometrie: carre(1, 2, 0.02) });
      expect(await apercu(id)).toEqual({ etat: "indisponible" });
    });

    it("enregistre une étude dont la zone a seulement changé de nom, et la refuse quand son contour a changé", async () => {
      const { client, poser, reviser, demande } = await preparer("asp-contours-nom");
      const [etude, variante] = [await poser("Zone d'étude", carre(1, 2, 0.01)), await poser("Variante", carre(1.001, 2.001, 0.003))];
      const corps = demande(etude, [variante]);
      const { id } = (await client.post(etudes).send(corps)).body;
      const { configuration: contenu, selectionContexte, comparaison } = corps;
      const enregistrer = (expectedRevision: number) => client.put(`${etudes}/${id}`).send({
        requestId: randomUUID(), expectedRevision, configuration: contenu, selectionContexte, comparaison,
      });

      const renommee = await reviser(etude, { nom: "Zone d'étude renommée" });
      expect((await enregistrer(1)).status).toBe(200);
      const lue = await client.get(`${etudes}/${id}/versions/2`);
      expect(lue.status).toBe(200);
      expect(selectionDuContexteStudio05(lue.body.configuration.contexteSite).zones)
        .toEqual([{ role: "zone-etude", zone: { id: etude.id, revision: String(renommee.revision) } }]);

      await reviser(renommee, { geometrie: carre(1, 2, 0.02) });
      expect((await enregistrer(2)).status).toBe(422);
    });

    it("dessine la même zone citée à deux révisions avec le tracé de chacune", async () => {
      const { client, poser, reviser, demande, apercu } = await preparer("asp-contours-revisions");
      const etude = await poser("Zone d'étude", carre(1, 2, 0.01));
      const premiere = await poser("Variante", carre(1.001, 2.001, 0.006));
      expect((await client.post(etudes).send(demande(etude, [premiere]))).status).toBe(201);
      const seconde = await reviser(premiere, { geometrie: carre(1.001, 2.001, 0.003) });

      // La révision courante est dessinée ; l'ancienne n'a pas de copie dans cette étude et n'emprunte aucun autre tracé.
      const sansCopie = await client.post(etudes).send(demande(etude, [premiere, seconde]));
      expect(sansCopie.status).toBe(201);
      expect((await apercu(sansCopie.body.id)).variantes.map((v: { etat: string }) => v.etat)).toEqual(["non_conservee", "dessinee"]);

      // Une étude comparée avant et après le changement garde les deux.
      const { configuration: contenu, selectionContexte, comparaison } = demande(etude, [premiere, seconde]);
      const { rows: [{ id }] } = await pool.query("SELECT etude_id AS id FROM studio05_contours WHERE zone_id = $1 AND revision = 1", [premiere.id]);
      const reprise = await client.put(`${etudes}/${id}`).send({
        requestId: randomUUID(), expectedRevision: 1, configuration: contenu, selectionContexte, comparaison,
      });
      expect(reprise.status).toBe(200);
      const lu = (await client.get(`${etudes}/${id}/versions/2/apercu-variantes`)).body;
      expect(lu.variantes.map((v: { etat: string }) => v.etat)).toEqual(["dessinee", "dessinee"]);
      const largeur = ({ traces }: { traces: number[][][] }) => {
        const x = traces.flat().map((point) => point[0]!);
        return Math.max(...x) - Math.min(...x);
      };
      expect(largeur(lu.variantes[0]) / largeur(lu.variantes[1])).toBeCloseTo(2, 1);
    });

    it("n'engage une copie qu'avec la révision qui la cite", async () => {
      const { client, poser, demande } = await preparer("asp-contours-atomique");
      const [etude, variante] = [await poser("Zone d'étude", carre(1, 2, 0.01)), await poser("Variante", carre(1.001, 2.001, 0.003))];
      const cree = await client.post(etudes).send({ ...demande(etude, []), comparaison: null });
      expect(cree.status).toBe(201);
      const { rows: [{ utilisateur }] } = await pool.query("SELECT utilisateur_id AS utilisateur FROM studio05_etudes WHERE id = $1", [cree.body.id]);
      const essayer = (nombreSources: number) => transaction(async (ex) => {
        await ex.query("UPDATE studio05_etudes SET revision = 2 WHERE id = $1", [cree.body.id]);
        await ex.query(`INSERT INTO studio05_etudes_versions (etude_id, revision, requete_id, configuration, nombre_sources)
          VALUES ($1, 2, $2, $3::jsonb, $4)`, [cree.body.id, randomUUID(), JSON.stringify(configuration("Copie")), nombreSources]);
        await conserverContours(ex, utilisateur, cree.body.id, [variante]);
      });
      // Le nombre de sources annoncé est faux : la révision est refusée à la validation, après la copie.
      await expect(essayer(1)).rejects.toThrow();
      expect(await copies(variante)).toEqual([]);
      await essayer(0);
      expect(await copies(variante)).toEqual([1]);
    });

    it("efface les copies avec le projet de l'étude, et avec l'espace de la zone", async () => {
      const { client, poser, demande } = await preparer("asp-contours-cascade");
      const [etude, variante] = [await poser("Zone d'étude", carre(1, 2, 0.01)), await poser("Variante", carre(1.001, 2.001, 0.003))];
      const [duProjet, autonome] = [await client.post(etudes).send(demande(etude, [variante])), await client.post(etudes).send(demande(etude, [variante]))];
      const projet = await client.post("/projects").send({ code: "CONTOURS", name: "Contours", kind: "test" });
      expect(projet.status).toBe(201);
      expect((await client.put(`${etudes}/${duProjet.body.id}/rattachement`).send({ projectId: projet.body.id })).status).toBe(200);
      expect(await copies(variante)).toEqual([1, 1]);
      expect((await client.delete(`/projects/${projet.body.id}`)).status).toBe(204);
      const { rows } = await pool.query("SELECT etude_id::text AS id FROM studio05_contours WHERE zone_id = $1", [variante.id]);
      expect(rows).toEqual([{ id: String(autonome.body.id) }]);

      await pool.query("DELETE FROM geodata_espaces WHERE id = (SELECT espace_id FROM geodata_zones WHERE id = $1)", [variante.id]);
      expect(await copies(variante)).toEqual([]);
      expect((await client.get(`${etudes}/${autonome.body.id}/versions/1`)).status).toBe(200);
    });

    it("dit qu'un contour n'est pas conservé pour une comparaison d'avant les copies, sans rien reprendre", async () => {
      const { client, poser, reviser, demande, apercu } = await preparer("asp-contours-avant");
      const [etude, variante] = [await poser("Zone d'étude", carre(1, 2, 0.01)), await poser("Variante", carre(1.001, 2.001, 0.003))];
      const { id } = (await client.post(etudes).send(demande(etude, [variante]))).body;
      await pool.query("DELETE FROM studio05_contours WHERE etude_id = $1", [id]);
      expect((await apercu(id)).variantes[0].etat).toBe("dessinee");
      const revisee = await reviser(variante, { nom: "Variante renommée" });
      expect((await apercu(id)).variantes[0].etat).toBe("non_conservee");
      expect((await client.post(etudes).send(demande(etude, [variante]))).status).toBe(201);
      expect([await copies(variante), revisee.revision]).toEqual([[], 2]);
    });

    it("ne copie pas une zone dont l'archivage est en cours, ni celle d'un autre compte", async () => {
      const { client, poser, demande } = await preparer("asp-contours-course");
      const { poser: poserAilleurs } = await preparer("asp-contours-ailleurs");
      const [etude, variante] = [await poser("Zone d'étude", carre(1, 2, 0.01)), await poser("Variante", carre(1.001, 2.001, 0.003))];
      const etrangere = await poserAilleurs("Zone d'autrui", carre(1.006, 2.001, 0.003));
      const archivage = await pool.connect();
      let enregistrement: Promise<{ status: number }> | undefined;
      try {
        await archivage.query("BEGIN");
        const { rows: [moi] } = await archivage.query("SELECT pg_backend_pid() AS pid");
        await archivage.query("UPDATE geodata_zones SET etat = 'archivee', revision = revision + 1 WHERE id = $1", [variante.id]);
        enregistrement = client.post(etudes).send(demande(etude, [variante, etrangere])).then((r) => r);
        const fin = Date.now() + 10_000;
        let attend = 0;
        while (!attend && Date.now() < fin) attend = Number((await pool.query(
          "SELECT count(*) AS n FROM pg_stat_activity WHERE datname = current_database() AND $1::integer = ANY(pg_blocking_pids(pid))", [moi.pid])).rows[0].n);
        expect(attend).toBe(1);
        await archivage.query("COMMIT");
      } finally {
        await archivage.query("ROLLBACK");
        archivage.release();
      }
      expect((await enregistrement!).status).toBe(201);
      expect([await copies(variante), await copies(etrangere)]).toEqual([[], []]);
    });
  });

  it("hérite de l'intention de la révision /2 attendue et conserve l'historique après un retrait explicite", async () => {
    const client = await compte("asp-l12-cycle");
    const site = await creerSiteContexte(client, "Site de comparaison de recette");
    const selectionContexte = { site, zones: [] };
    const initiale = configuration("Comparaison avec site");
    const cree = await client.post(etudes).send({
      creationId: randomUUID(), configuration: initiale, selectionContexte, comparaison: comparaisonDeRecette,
    });
    expect(cree.status).toBe(201);
    const { id } = cree.body;
    const chemin = etudes + "/" + id;
    const premiere = await client.get(chemin + "/versions/1");
    expect(premiere.status).toBe(200);
    expect(premiere.body).toMatchObject({
      id,
      revision: 1,
      configuration: { ...initiale, schema: "studio05-brouillon/2", contexteSite: { site } },
      comparaison: { intention: comparaisonDeRecette, preuves: [] },
    });
    expect(premiere.body.configuration).not.toHaveProperty("comparaison");

    const heritee = { requestId: randomUUID(), expectedRevision: 1, configuration: configuration("Héritage /2") };
    const seconde = await client.put(chemin).send(heritee);
    expect(seconde.status).toBe(200);
    expect(seconde.body).toEqual({ id, revision: 2 });
    const lue = await client.get(chemin);
    expect(lue.status).toBe(200);
    expect(lue.body).toEqual({
      ...premiere.body,
      revision: 2,
      configuration: { ...premiere.body.configuration, cadre: heritee.configuration.cadre },
    });

    const retiree = await client.put(chemin).send({
      requestId: randomUUID(), expectedRevision: 2, configuration: configuration("Retrait /2"), comparaison: null,
    });
    expect(retiree.status).toBe(200);
    expect(retiree.body).toEqual({ id, revision: 3 });
    const rejeu = await client.put(chemin).send(heritee);
    expect(rejeu.status).toBe(200);
    expect(rejeu.body).toEqual(seconde.body);
    for (const enConflit of [
      { ...heritee, comparaison: comparaisonVide },
      { ...heritee, requestId: randomUUID(), comparaison: comparaisonDeRecette },
    ]) {
      const conflit = await client.put(chemin).send(enConflit);
      expect(conflit.status).toBe(409);
      expect(conflit.body).toMatchObject({ error: "revision_conflict", revision: 3 });
    }

    const tete = await client.get(chemin);
    expect(tete.status).toBe(200);
    expect(tete.body).toMatchObject({ id, revision: 3, configuration: {
      schema: "studio05-brouillon/2", cadre: { nom: "Retrait /2" }, contexteSite: { site },
    } });
    expect(tete.body).not.toHaveProperty("comparaison");
    expect(tete.body.configuration).not.toHaveProperty("comparaison");
    expect((await client.get(chemin + "/versions/4")).status).toBe(404);

    const versions = [premiere.body, lue.body, tete.body];
    for (const version of versions) {
      for (const suffixe of ["", "/export"]) {
        const lecture = await client.get(chemin + "/versions/" + version.revision + suffixe);
        expect(lecture.status).toBe(200);
        // Les noms du site et des zones sont lus pour l'écran du propriétaire : ils ne sont jamais exportés.
        const { nomsContexte: _noms, ...exportee } = version;
        expect(lecture.body).toEqual(suffixe ? exportee : version);
      }
    }
    const { rows: stockees } = await pool.query<{ configuration: unknown }>(
      "SELECT configuration FROM studio05_etudes_versions WHERE etude_id = $1 ORDER BY revision", [id],
    );
    expect(stockees.map(ligne => ligne.configuration)).toEqual([
      ...versions.slice(0, 2).map(version => ({
        ...version.configuration,
        schema: "studio05-revision-comparaison/1",
        schemaBrouillon: "studio05-brouillon/2",
        comparaison: version.comparaison,
      })),
      tete.body.configuration,
    ]);
  });

  it("scelle des critères déclarés sans définition et laisse la révision précédente inchangée", async () => {
    const client = await compte("asp-l12-criteres-nommes");
    const cree = await client.post(etudes).send({
      creationId: randomUUID(), configuration: configuration("Critères nommés"), comparaison: comparaisonDeRecette,
    });
    expect(cree.status).toBe(201);
    const chemin = etudes + "/" + cree.body.id;
    const avant = await client.get(chemin + "/versions/1");
    const nommee = {
      ...comparaisonDeRecette, format: "studio.comparison-intent/2",
      criteres: [...comparaisonDeRecette.criteres, { id: "critere2", intitule: "Bruit de la rue" }],
    };
    const ecrire = (comparaison: unknown) => client.put(chemin).send({
      requestId: randomUUID(), expectedRevision: 1, configuration: configuration("Critères nommés"), comparaison,
    });
    // Un critère sans intitulé ni définition ne désigne rien ; en /1, l'intitulé n'existe pas.
    expect((await ecrire({ ...nommee, criteres: [{ id: "critere2" }], profils: [] })).status).toBe(400);
    expect((await ecrire({ ...nommee, format: "studio.comparison-intent/1" })).status).toBe(400);
    expect((await ecrire(nommee)).status).toBe(200);

    const apres = await client.get(chemin + "/versions/2");
    expect(apres.body.comparaison).toMatchObject({ format: "studio.comparison-seal/1", intention: nommee, preuves: [] });
    expect((await client.get(chemin + "/versions/1")).body).toEqual(avant.body);
  });

  it("traite une ancienne extension comparaison comme historique et conserve le JSONB scellé", async () => {
    const client = await compte("asp-l12-extension-historique");
    const initiale = configuration("Ancienne étude");
    const cree = await client.post(etudes).send({ creationId: randomUUID(), configuration: initiale });
    expect(cree.status).toBe(201);
    const { id } = cree.body;
    const chemin = etudes + "/" + id;
    const nouvelle = await client.post(etudes).send({
      creationId: randomUUID(), configuration: configuration("Témoin du sceau"), comparaison: comparaisonDeRecette,
    });
    expect(nouvelle.status).toBe(201);
    const temoin = await client.get(etudes + "/" + nouvelle.body.id);
    expect(temoin.status).toBe(200);
    expect(temoin.body.comparaison).toMatchObject({ format: "studio.comparison-seal/1" });
    const historique = {
      ...initiale,
      extension: { conservee: true },
      comparaison: temoin.body.comparaison,
    };
    await transaction(async ex => {
      await ex.query(
        `INSERT INTO studio05_etudes_versions (etude_id, revision, requete_id, configuration, nombre_sources)
         VALUES ($1, 2, $2, $3::jsonb, 0)`,
        [id, randomUUID(), JSON.stringify(historique)],
      );
      await ex.query("UPDATE studio05_etudes SET revision = 2 WHERE id = $1", [id]);
    });

    expect((await client.get(chemin + "/versions/1")).body).toEqual({ id, revision: 1, configuration: initiale, sources: [] });
    for (const suffixe of ["", "/versions/2", "/versions/2/export"]) {
      const lecture = await client.get(chemin + suffixe);
      expect(lecture.status).toBe(200);
      expect(lecture.body).toEqual({
        id, revision: 2, configuration: { ...initiale, extension: historique.extension }, sources: [],
      });
    }
    const { rows: [stockee] } = await pool.query<{ configuration: unknown }>(
      "SELECT configuration FROM studio05_etudes_versions WHERE etude_id = $1 AND revision = 2", [id],
    );
    expect(stockee?.configuration).toEqual(historique);

    const suivante = await client.put(chemin).send({
      requestId: randomUUID(), expectedRevision: 2, configuration: configuration("Reprise de l'ancienne étude"),
    });
    expect(suivante.status).toBe(200);
    const tete = await client.get(chemin);
    expect(tete.status).toBe(200);
    expect(tete.body).not.toHaveProperty("comparaison");
    expect(tete.body.configuration).not.toHaveProperty("comparaison");
  });

  // Revue G2, 2e passe (#884 7931066505) : la route d'export, jouée contre PostgreSQL, ne rend que la nature de
  // l'origine du contour ; la version enregistrée garde l'identifiant et la révision du KML d'origine.
  it("revue G2 : l'export HTTP d'une version au contour KML ne porte que la nature de l'origine", async () => {
    const client = await compte("asp-kmz-export");
    const anneau = [[1, 2], [1.01, 2], [1.01, 2.01], [1, 2.01]];
    const cree = await client.post(routeSites).send({
      fiche: { nom: "Site KMZ" },
      zone: { anneau, provenance: "import", source: { genre: "kml", id: "gds_A", revision: 3 } },
    });
    expect(cree.status).toBe(201);
    const site = { id: cree.body.id as string, revision: String(cree.body.revision) };
    const etude = await client.post(etudes).send({
      creationId: randomUUID(), configuration: configuration("Contour KMZ"), selectionContexte: { site, zones: [] },
    });
    expect(etude.status).toBe(201);
    const chemin = etudes + "/" + etude.body.id;
    const stocke = SiteContextSchema.parse((await client.get(chemin + "/versions/1")).body.configuration.contexteSite);
    const zoneStockee = stocke.perimetres.find(p => p.role === "zone-etude");
    expect(zoneStockee).toMatchObject({ estimee: true, origine: { genre: "kml", geometrie: { id: "gds_A", revision: "3" } } });
    const exporte = await client.get(chemin + "/versions/1/export");
    expect(exporte.status).toBe(200);
    const zoneExportee = SiteContextSchema.parse(exporte.body.configuration.contexteSite).perimetres.find(p => p.role === "zone-etude");
    expect(zoneExportee?.origine).toEqual({ genre: "kml" });
    expect(JSON.stringify(exporte.body)).not.toContain("gds_A");
  });

  it("versionne le contexte natif et rejoue l'héritage après le retrait", async () => {
    const client = await compte("asp-l04b-cycle");
    const site = await creerSiteContexte(client, "Site du cycle");
    const { zone, aireM2 } = await creerZoneContexte(client);
    const selectionContexte = { site, zones: [{ role: "zone-etude", zone }] };
    const ancienne = { ...configuration("Ancienne enveloppe"), extension: { note: "Extension historique libre" } };
    const cree = await client.post(etudes).send({
      creationId: randomUUID(),
      configuration: { ...ancienne, contexteSite: { note: "Champ hors contrat" } },
    });
    expect(cree.status).toBe(201);
    const chemin = etudes + "/" + cree.body.id;
    expect((await client.get(chemin)).body.configuration).toEqual(ancienne);

    const retenu = await client.put(chemin).send({
      requestId: randomUUID(), expectedRevision: 1, configuration: configuration("Retenu"), selectionContexte,
    });
    expect(retenu.status).toBe(200);
    expect(retenu.body.revision).toBe(2);
    const deux = await client.get(chemin + "/versions/2");
    expect(deux.status).toBe(200);
    expect(deux.body.configuration.schema).toBe("studio05-brouillon/2");
    expect(deux.body.sources).toEqual([]);
    const contexte = SiteContextSchema.parse(deux.body.configuration.contexteSite);
    expect(contexte).toMatchObject({ format: "fadi.site-context/1", site, transformations: [] });
    expect(contexte.perimetres).toHaveLength(2);
    expect(contexte.perimetres.find(p => p.role === "parcelle-juridique")).toMatchObject({
      geometrie: site,
      repere: { type: "cadastral", crs: "EPSG:26191", unite: "m" },
      surfaceDeclaree: { m2: 180, source: site },
      surfaceMesuree: { m2: 200, source: site },
    });
    const perimetreZone = contexte.perimetres.find(p => p.role === "zone-etude");
    expect(perimetreZone).toMatchObject({
      geometrie: zone, repere: { type: "geographic", crs: "OGC:CRS84" },
      surfaceDeclaree: null, surfaceMesuree: { source: zone },
    });
    expect(perimetreZone?.surfaceMesuree?.m2).toBeCloseTo(aireM2, 3);
    const exportZone = await client.get(chemin + "/versions/2/export");
    expect(exportZone.status).toBe(422);
    expect(exportZone.body).not.toHaveProperty("configuration");

    const herite = { requestId: randomUUID(), expectedRevision: 2, configuration: configuration("Hérité") };
    const trois = await client.put(chemin).send(herite);
    expect(trois.status).toBe(200);
    expect(trois.body.revision).toBe(3);
    expect((await client.get(chemin)).body.configuration.contexteSite).toEqual(contexte);
    const retire = await client.put(chemin).send({
      requestId: randomUUID(), expectedRevision: 3, configuration: configuration("Retiré"), selectionContexte: null,
    });
    expect(retire.status).toBe(200);
    expect(retire.body.revision).toBe(4);
    const rejoue = await client.put(chemin).send(herite);
    expect(rejoue.status).toBe(200);
    expect(rejoue.body).toEqual(trois.body);
    expect((await client.put(chemin).send({ ...herite, selectionContexte: null })).status).toBe(409);
    const tete = await client.get(chemin);
    expect(tete.body.revision).toBe(4);
    expect(tete.body.configuration).not.toHaveProperty("contexteSite");
    expect((await client.get(chemin + "/versions/1")).body.configuration).toEqual(ancienne);
    expect((await client.get(chemin + "/versions/2")).body.configuration.contexteSite).toEqual(contexte);

    const creationCopie = { creationId: randomUUID(), configuration: configuration("Copie"), selectionContexte };
    const copie = await client.post(etudes).send(creationCopie);
    expect(copie.status).toBe(201);
    expect(copie.body.id).not.toBe(cree.body.id);
    const copieRejouee = await client.post(etudes).send(creationCopie);
    expect(copieRejouee.status).toBe(200);
    expect(copieRejouee.body).toEqual(copie.body);
    expect((await client.get(etudes + "/" + copie.body.id)).body.configuration.contexteSite).toEqual(contexte);
  });

  it("refuse les couples d'un autre compte et expurge un contexte obsolète", async () => {
    const proprietaire = await compte("asp-l04b-proprietaire");
    const autre = await compte("asp-l04b-autre-compte");
    const site = await creerSiteContexte(proprietaire, "Site du propriétaire");
    const autreSite = await creerSiteContexte(autre, "Autre site");
    const { zone } = await creerZoneContexte(proprietaire);
    const zones = [{ role: "zone-etude", zone }];
    for (const selectionContexte of [{ site, zones: [] }, { site: autreSite, zones }]) {
      const refus = await autre.post(etudes).send({
        creationId: randomUUID(), configuration: configuration("Refus"), selectionContexte,
      });
      expect(refus.status).toBe(422);
      expect(refus.body).not.toHaveProperty("configuration");
    }
    expect((await autre.get(etudes)).body.studies).toEqual([]);
    const selectionContexte = { site, zones };
    const cree = await proprietaire.post(etudes).send({
      creationId: randomUUID(), configuration: configuration("Étude conservée"), selectionContexte,
    });
    expect(cree.status).toBe(201);
    const chemin = etudes + "/" + cree.body.id;
    const avant = await proprietaire.get(chemin);
    expect(avant.status).toBe(200);
    expect(avant.body.configuration.contexteSite).toBeDefined();
    // Un renommage ne change pas le contour : le contexte reste lisible (migration 0183). Un nouveau contour le périme.
    const renommee = await proprietaire.put(routeZones + "/" + zone.id).send({
      revisionAttendue: Number(zone.revision), nom: "Zone modifiée",
    });
    expect([renommee.status, renommee.body.revision]).toEqual([200, Number(zone.revision) + 1]);
    const apresNom = await proprietaire.get(chemin);
    expect(apresNom.body.configuration).toEqual(avant.body.configuration);
    expect(apresNom.body).not.toHaveProperty("contexteIndisponible");
    const modifiee = await proprietaire.put(routeZones + "/" + zone.id).send({
      revisionAttendue: renommee.body.revision,
      geometrie: { type: "Polygon", coordinates: [[[1, 2], [1.02, 2], [1.02, 2.01], [1, 2.01], [1, 2]]] },
    });
    expect([modifiee.status, modifiee.body.revision]).toEqual([200, Number(zone.revision) + 2]);
    for (const suffixe of ["", "/versions/1"]) {
      const lecture = await proprietaire.get(chemin + suffixe);
      expect(lecture.status).toBe(200);
      expect(lecture.body).toMatchObject({
        revision: 1, contexteIndisponible: true, motifContexte: "zone_modifiee",
        configuration: { cadre: { nom: "Étude conservée" } },
      });
      expect(lecture.body.configuration).not.toHaveProperty("contexteSite");
      expect(lecture.body.sources).toEqual([]);
      expect((await autre.get(chemin + suffixe)).status).toBe(404);
    }
    const refusExport = await proprietaire.get(chemin + "/versions/1/export");
    expect(refusExport.status).toBe(422);
    expect(refusExport.body).not.toHaveProperty("configuration");
    const refusMiseAJour = await proprietaire.put(chemin).send({
      requestId: randomUUID(), expectedRevision: 1,
      configuration: configuration("Écriture non engagée"), selectionContexte,
    });
    expect(refusMiseAJour.status).toBe(422);
    expect((await proprietaire.get(chemin + "/versions/2")).status).toBe(404);
    const { rows: [stockee] } = await pool.query<{ configuration: unknown }>(
      "SELECT configuration FROM studio05_etudes_versions WHERE etude_id = $1 AND revision = 1", [cree.body.id],
    );
    expect(stockee?.configuration).toEqual(avant.body.configuration);

    const adoptee = await proprietaire.put(chemin).send({
      requestId: randomUUID(), expectedRevision: 1, configuration: configuration("Nouvelle sélection"),
      selectionContexte: { site, zones: [{ role: "zone-etude", zone: { ...zone, revision: String(modifiee.body.revision) } }] },
    });
    expect(adoptee.status).toBe(200);
    expect((await proprietaire.post(routeZones + "/" + zone.id + "/archiver")).status).toBe(200);
    expect((await proprietaire.get(chemin)).body).toMatchObject({ revision: 2, contexteIndisponible: true });
  });

  it("exporte seulement le contexte de Site exact et conserve le repère inconnu déclaré", async () => {
    const client = await compte("asp-l04b-export-site");
    const site = await creerSiteContexte(client, "Site au repère inconnu", "EPSG:999999");
    const cree = await client.post(etudes).send({
      creationId: randomUUID(), configuration: configuration("Export de recette"), selectionContexte: { site, zones: [] },
    });
    expect(cree.status).toBe(201);
    const exportee = await client.get(etudes + "/" + cree.body.id + "/versions/1/export");
    expect(exportee.status).toBe(200);
    const contexte = SiteContextSchema.parse(exportee.body.configuration.contexteSite);
    expect(contexte.site).toEqual(site);
    expect(contexte.perimetres).toEqual([{
      role: "parcelle-juridique", geometrie: site,
      repere: { type: "cadastral", crs: "EPSG:999999", unite: "m" },
      surfaceDeclaree: { m2: 180, source: site }, surfaceMesuree: null,
    }]);
  });

  it("engage une seule modification concurrente de l'étude avec contexte", async () => {
    const client = await compte("asp-l04b-concurrence");
    const site = await creerSiteContexte(client, "Site de concurrence");
    const { zone } = await creerZoneContexte(client);
    const cree = await client.post(etudes).send({ creationId: randomUUID(), configuration: configuration("Initiale") });
    expect(cree.status).toBe(201);
    const chemin = etudes + "/" + cree.body.id;
    const propositions = ["zone-etude", "contexte"].map(role => ({
      requestId: randomUUID(), expectedRevision: 1, configuration: configuration(role),
      selectionContexte: { site, zones: [{ role, zone }] },
    }));
    const reponses = await Promise.all(propositions.map(proposition => client.put(chemin).send(proposition)));
    expect(reponses.map(r => r.status).sort()).toEqual([200, 409]);
    const gagnante = propositions[reponses.findIndex(r => r.status === 200)]!;
    const tete = await client.get(chemin);
    expect(tete.body).toMatchObject({ revision: 2, configuration: { cadre: gagnante.configuration.cadre } });
    const contexte = SiteContextSchema.parse(tete.body.configuration.contexteSite);
    expect(contexte.perimetres.map(p => p.role).sort()).toEqual(["parcelle-juridique", gagnante.configuration.cadre.nom].sort());
    expect(contexte.perimetres.find(p => p.role === gagnante.configuration.cadre.nom)?.geometrie).toEqual(zone);
    expect((await client.get(chemin + "/versions/3")).status).toBe(404);
  });

  it("refuse une sélection si la révision native gagne la course", async () => {
    const client = await compte("asp-l04b-course-zone");
    const site = await creerSiteContexte(client, "Site de la course");
    const { zone } = await creerZoneContexte(client);
    const cree = await client.post(etudes).send({
      creationId: randomUUID(), configuration: configuration("Avant la course"),
    });
    expect(cree.status).toBe(201);
    const chemin = etudes + "/" + cree.body.id;
    const requete: { enCours?: Promise<number> } = {};
    try {
      await transaction(async ex => {
        const { rows: [session] } = await ex.query<{ pid: number }>("SELECT pg_backend_pid() AS pid");
        // Le contour change : un simple renommage laisserait la sélection valable (migration 0183).
        await ex.query(
          "UPDATE geodata_zones SET geom = ST_Translate(geom, 0.001, 0), revision = revision + 1, modifie_le = now() WHERE id = $1", [zone.id],
        );
        requete.enCours = client.put(chemin).send({
          requestId: randomUUID(), expectedRevision: 1, configuration: configuration("Après la course"),
          selectionContexte: { site, zones: [{ role: "zone-etude", zone }] },
        }).then(reponse => reponse.status);
        await vi.waitFor(async () => {
          const { rows: [preuve] } = await pool.query<{ bloque: boolean }>(`
            SELECT EXISTS (SELECT 1 FROM pg_stat_activity
              WHERE datname = current_database() AND $1::integer = ANY(pg_blocking_pids(pid))) AS bloque`,
          [session!.pid]);
          expect(preuve?.bloque).toBe(true);
        }, { timeout: 4000, interval: 50 });
      });
      expect(await requete.enCours).toBe(422);
    } finally {
      await requete.enCours?.catch(() => undefined);
    }
    const tete = await client.get(chemin);
    expect(tete.body).toMatchObject({ revision: 1, configuration: { cadre: { nom: "Avant la course" } } });
    expect(tete.body.configuration).not.toHaveProperty("contexteSite");
    expect((await client.get(chemin + "/versions/2")).status).toBe(404);
  }, 15_000);

  it("T12-5b · nom d'un jeu de contexte privé : rendu au propriétaire du jeu, retiré pour un autre lecteur, absent de l'export", async () => {
    const a = await compte("t12-5b-a");
    const b = await compte("t12-5b-b");
    const jeu = await a.post("/geodata/api/contexte/jeux").send({ nom: "Voirie privée", gabaritId: null,
      centre: { repere: "geographic", longitude: 6.632, latitude: 46.519 }, origineCentre: "vue", coteM: 600,
      couches: [{ coucheId: "osm-emprise-voirie", versionId: "osm-emprise-voirie-lecture", plafond: 500, filtre: null }] });
    expect(jeu.status).toBe(201);
    const reference = { format: "studio05.contexte-geodata/1", jeuId: jeu.body.id, revision: 1, nom: "Voirie privée",
      couches: [{ coucheId: "osm-emprise-voirie", versionId: "osm-emprise-voirie-lecture", objets: 12 }], importeLe: "2026-12-22T06:00:00.000Z" };
    const avecJeu = { ...configuration("Avec jeu"), contextesGeoData: [reference] };
    for (const [client, attendu] of [[a, reference], [b, (({ nom: _n, ...r }) => r)(reference)]] as const) {
      const cree = await client.post(etudes).send({ creationId: randomUUID(), configuration: avecJeu });
      expect(cree.status).toBe(201);
      const chemin = etudes + "/" + cree.body.id;
      expect((await client.get(chemin)).body.configuration.contextesGeoData).toEqual([attendu]);
      const exporte = await client.get(chemin + "/versions/1/export");
      expect(exporte.status).toBe(200);
      expect(exporte.body.configuration).not.toHaveProperty("contextesGeoData");
      expect(JSON.stringify(exporte.body)).not.toContain("Voirie privée");
    }
    // Sans jeu, aucun champ ajouté : la configuration stockée et relue est identique (même empreinte).
    const sans = await a.post(etudes).send({ creationId: randomUUID(), configuration: configuration("Sans jeu") });
    expect((await a.get(etudes + "/" + sans.body.id)).body.configuration).toEqual(configuration("Sans jeu"));
    expect((await a.post(etudes).send({ creationId: randomUUID(), configuration: { ...avecJeu, contextesGeoData: [{ ...reference, objets: [] }] } })).status).toBe(400);
  });
});
