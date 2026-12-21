/**
 * ASP-L14 (Studio 05) : rattachement, publication figée, décision K5 et réception Portfolio (DB-3).
 */
import { randomUUID } from "node:crypto";
import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type { ConfigurationStudio05 } from "@parcours/domain-model";
import { createApp } from "../app.js";
import { pool } from "../db/client.js";
import { anonymiseAccount } from "../lib/account-jobs.js";
import { inscrire } from "../test-helpers/inscription.js";
import { partagerEnBase, retirerPartageEnBase } from "../test-helpers/partage.js";
import { resetTestDatabase } from "../testing/guarded-test-pool.js";

const app = createApp();
const etudes = "/studio05/api/studies";
const sourcesDeRecette = new Set<string>();

/** Version publiée d'une source commune de recette, exportable ou non. */
async function versionDeRecette(exportable: boolean): Promise<{ id: string; revision: string }> {
  const source = "asp-l14-" + randomUUID();
  sourcesDeRecette.add(source);
  await pool.query(
    `INSERT INTO geodata_sources (id, cle, titre, producteur, theme, couverture) VALUES ($1, $1, 'Essai', 'Essai', 'climat', 'Essai')`, [source]);
  const id = source + "-v1";
  const empreinte = "e".repeat(64);
  await pool.query(
    `INSERT INTO geodata_versions (id, source_id, libelle, empreinte, licence, attribution, droits, crs_source, etat, qualification)
     VALUES ($1, $2, 'Essai', $3, 'Essai', 'Essai', $4::jsonb, 'EPSG:4326', 'publiee', 'qualifiee')`,
    [id, source, empreinte, JSON.stringify({ consultation: "autorise", stockage: "autorise", export: exportable ? "autorise" : "refuse" })]);
  return { id, revision: empreinte };
}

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

type Client = ReturnType<typeof request.agent>;

async function compte(nom: string): Promise<{ client: Client; id: string }> {
  const client = request.agent(app);
  expect((await inscrire(client, nom + "@example.com", "correct-horse-battery")).status).toBe(201);
  return { client, id: String((await client.get("/auth/me")).body.id) };
}

async function projet(client: Client, code: string): Promise<string> {
  const r = await client.post("/projects").send({ code, name: "Projet de recette " + code });
  expect(r.status).toBe(201);
  return String(r.body.id);
}

function configuration(nom: string): ConfigurationStudio05 {
  return {
    schema: "studio05-brouillon/1",
    cadre: { nom, territoire: "Territoire de recette", question: "Question de recette", scenario: "A", phase: "Opportunité" },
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

async function etude(client: Client, nom: string, sources: { id: string; revision: string }[] = []): Promise<string> {
  const config = { ...configuration(nom), references: sources.map((s) => ({ id: s.id, titre: "Source " + s.id, empreinte: s.revision })) };
  const r = await client.post(etudes).send({ creationId: randomUUID(), configuration: config, sources });
  expect(r.status).toBe(201);
  return String(r.body.id);
}

describe("Studio 05 · rattachement d'une étude à un projet (ASP-L14a, DB-3)", () => {
  it("rattache une fois, avec le droit d'écriture, et n'en change plus", async () => {
    const a = await compte("asp-l14a-auteur");
    const b = await compte("asp-l14a-tiers");
    const pa = await projet(a.client, "P.141");
    const pb = await projet(b.client, "P.142");
    const id = await etude(a.client, "Étude rattachée");
    const chemin = `${etudes}/${id}/rattachement`;

    expect((await a.client.get(chemin)).body).toEqual({ projet: null, lecture: false, ecriture: false, diffusion: false });
    // Projet d'un tiers, non partagé : refusé.
    expect([(await a.client.put(chemin).send({ projectId: pb })).status]).toEqual([422]);
    // Lecteur seulement : refusé aussi.
    await partagerEnBase(pb, a.id, "lecteur");
    const lecteur = await a.client.put(chemin).send({ projectId: pb });
    expect([lecteur.status, lecteur.body.error]).toEqual([422, "project_not_accessible"]);

    const pose = await a.client.put(chemin).send({ projectId: pa });
    expect([pose.status, pose.body]).toEqual([200, { projet: pa }]);
    expect((await a.client.put(chemin).send({ projectId: pa })).status).toBe(200);
    const autre = await a.client.put(chemin).send({ projectId: pb });
    expect([autre.status, autre.body.error]).toEqual([409, "attachment_immutable"]);
    await expect(pool.query("UPDATE studio05_etudes SET projet_id = $2 WHERE id = $1", [id, pb])).rejects.toThrow();
    await expect(pool.query("UPDATE studio05_etudes SET projet_id = NULL WHERE id = $1", [id])).rejects.toThrow();
    expect((await a.client.get(chemin)).body).toEqual({ projet: pa, rattachee: true, lecture: true, ecriture: true, diffusion: true });

    // L'étude d'un autre compte reste introuvable, rattachée ou non.
    expect((await b.client.put(chemin).send({ projectId: pb })).status).toBe(404);
    expect((await b.client.get(chemin)).status).toBe(404);

    const trace = await pool.query("SELECT actor_id, target_type, target_id, metadata FROM admin.audit_log WHERE action = 'studio05.study.attached'");
    expect(trace.rows).toEqual([{ actor_id: a.id, target_type: "project", target_id: pa, metadata: { etude: id, revision: 1 } }]);
  });

  it("masque le projet d'une étude rattachée quand son auteur ne le lit plus", async () => {
    const a = await compte("asp-l14a-editeur");
    const p = await compte("asp-l14a-proprietaire");
    const pp = await projet(p.client, "P.143");
    await partagerEnBase(pp, a.id, "editeur");
    const id = await etude(a.client, "Étude d'un éditeur");
    expect((await a.client.put(`${etudes}/${id}/rattachement`).send({ projectId: pp })).status).toBe(200);
    expect(await retirerPartageEnBase(pp, a.id)).toBe(true);
    expect((await a.client.get(`${etudes}/${id}/rattachement`)).body).toEqual({ projet: null, rattachee: true, lecture: false, ecriture: false, diffusion: false });
  });

  it("efface les études rattachées avec leur projet, et garde les études non rattachées de l'auteur", async () => {
    const a = await compte("asp-l14a-purge");
    const pa = await projet(a.client, "P.144");
    const rattachee = await etude(a.client, "Rattachée");
    const libre = await etude(a.client, "Libre");
    expect((await a.client.put(`${etudes}/${rattachee}/rattachement`).send({ projectId: pa })).status).toBe(200);
    // Sans projet supprimé, la garde refuse toujours l'effacement direct.
    await expect(pool.query("DELETE FROM studio05_etudes WHERE id = $1", [rattachee])).rejects.toThrow();

    expect((await a.client.delete(`/projects/${pa}`)).status).toBe(204);
    const restantes = await pool.query("SELECT id FROM studio05_etudes ORDER BY id");
    expect(restantes.rows.map((r) => String(r.id))).toEqual([libre]);
    expect((await pool.query("SELECT count(*)::int AS n FROM studio05_etudes_versions WHERE etude_id = $1", [rattachee])).rows[0].n).toBe(0);
  });

  it("efface à l'anonymisation les études rattachées aux projets du compte", async () => {
    const a = await compte("asp-l14a-anonyme");
    const pa = await projet(a.client, "P.145");
    const rattachee = await etude(a.client, "Rattachée");
    expect((await a.client.put(`${etudes}/${rattachee}/rattachement`).send({ projectId: pa })).status).toBe(200);
    await anonymiseAccount(a.id);
    expect((await pool.query("SELECT count(*)::int AS n FROM studio05_etudes WHERE id = $1", [rattachee])).rows[0].n).toBe(0);
  });
});

const demande = (revision: number, conclusion: string | null = "Conclusion de recette.") =>
  ({ requestId: randomUUID(), revision, conclusion, limites: ["Limite déclarée."] });

describe("Studio 05 · publication figée (ASP-L14b, DB-3)", () => {
  it("publie une révision exportable d'une étude rattachée, la rejoue, et ne la modifie jamais", async () => {
    const a = await compte("asp-l14b-auteur");
    const pa = await projet(a.client, "P.146");
    const source = await versionDeRecette(true);
    const id = await etude(a.client, "Étude publiée", [source]);
    const base = `${etudes}/${id}/publications`;

    const libre = await a.client.post(base).send(demande(1));
    expect([libre.status, libre.body.error]).toEqual([422, "study_not_attached"]);
    expect((await a.client.put(`${etudes}/${id}/rattachement`).send({ projectId: pa })).status).toBe(200);

    const d = demande(1);
    const pub = await a.client.post(base).send(d);
    expect(pub.status).toBe(201);
    expect(pub.body.empreinte).toMatch(/^[a-f0-9]{64}$/);
    // Même demande : rejouée ; demande réutilisée pour autre chose : refusée.
    expect((await a.client.post(base).send(d)).body).toEqual(pub.body);
    expect((await a.client.post(base).send({ ...d, conclusion: "Autre." })).status).toBe(409);

    const lu = await a.client.get(`${base}/${pub.body.id}`);
    expect(lu.status).toBe(200);
    expect(lu.body).toMatchObject({ id: pub.body.id, situation: "a-jour", publication: {
      format: "studio05.publication-site/1", etude: id, etudeRevision: 1, projet: pa, empreinte: pub.body.empreinte,
      rapport: { cadre: { nom: "Étude publiée" }, sources: [{ id: source.id, empreinte: source.revision, titre: "Source " + source.id }],
        conclusion: "Conclusion de recette.", statuts: { examen: "non-examine", diffusion: "non-diffuse" } },
    } });
    expect(lu.body.publication.rapport.limites.obligatoires.map((l: { texte: string }) => l.texte)).toContain("Récit non disponible : lot L13 non commencé");

    // Immuable en base, même en écriture directe.
    await expect(pool.query("UPDATE studio05_publications SET empreinte = $2 WHERE id = $1", [pub.body.id, "0".repeat(64)])).rejects.toThrow();
    await expect(pool.query("DELETE FROM studio05_publications WHERE id = $1", [pub.body.id])).rejects.toThrow();

    // Une révision postérieure ne touche pas la publication (QA-27).
    const config = { ...configuration("Étude modifiée"), references: [{ id: source.id, titre: "Source " + source.id, empreinte: source.revision }] };
    expect((await a.client.put(`${etudes}/${id}`).send({ requestId: randomUUID(), expectedRevision: 1, configuration: config, sources: [source] })).status).toBe(200);
    const apres = await a.client.get(`${base}/${pub.body.id}`);
    expect(apres.body.situation).toBe("revision-posterieure");
    expect(apres.body.publication).toEqual(lu.body.publication);
    const liste = await a.client.get(base);
    expect(liste.body).toMatchObject({ revisionCourante: 2, publications: [{ id: pub.body.id, revision: 1, empreinte: pub.body.empreinte }] });

    const trace = await pool.query("SELECT actor_id, target_id, metadata FROM admin.audit_log WHERE action = 'studio05.publication.created'");
    expect(trace.rows).toEqual([{ actor_id: a.id, target_id: pa, metadata: { etude: id, revision: 1, publication: pub.body.id, empreinte: pub.body.empreinte } }]);
  });

  it("relit les droits courants : une source retirée de l'export n'est plus servie, sans modifier la publication (QA-28)", async () => {
    const a = await compte("asp-l14b-droits");
    const pa = await projet(a.client, "P.147");
    const source = await versionDeRecette(true);
    const id = await etude(a.client, "Étude aux droits relus", [source]);
    expect((await a.client.put(`${etudes}/${id}/rattachement`).send({ projectId: pa })).status).toBe(200);
    const pub = await a.client.post(`${etudes}/${id}/publications`).send(demande(1));
    expect(pub.status).toBe(201);
    const droits = (exportable: boolean) => pool.query("UPDATE geodata_versions SET droits = $2::jsonb WHERE id = $1",
      [source.id, JSON.stringify({ consultation: "autorise", stockage: "autorise", export: exportable ? "autorise" : "refuse" })]);
    await droits(false);
    const refus = await a.client.get(`${etudes}/${id}/publications/${pub.body.id}`);
    expect([refus.status, refus.body.error]).toEqual([422, "source_reference_unavailable"]);
    // Et une nouvelle publication est refusée.
    const nouvelle = await a.client.post(`${etudes}/${id}/publications`).send(demande(1));
    expect([nouvelle.status, nouvelle.body.error]).toEqual([422, "source_reference_unavailable"]);
    await droits(true);
    expect((await a.client.get(`${etudes}/${id}/publications/${pub.body.id}`)).status).toBe(200);
  });

  it("exige le droit d'écriture sur le projet pour publier, et la lecture pour relire", async () => {
    const a = await compte("asp-l14b-editeur");
    const p = await compte("asp-l14b-proprietaire");
    const pp = await projet(p.client, "P.148");
    await partagerEnBase(pp, a.id, "editeur");
    const id = await etude(a.client, "Étude d'un éditeur");
    expect((await a.client.put(`${etudes}/${id}/rattachement`).send({ projectId: pp })).status).toBe(200);
    const pub = await a.client.post(`${etudes}/${id}/publications`).send(demande(1, null));
    expect(pub.status).toBe(201);
    expect(await retirerPartageEnBase(pp, a.id)).toBe(true);
    await partagerEnBase(pp, a.id, "lecteur");
    const lecteur = await a.client.post(`${etudes}/${id}/publications`).send(demande(1));
    expect([lecteur.status, lecteur.body.error]).toEqual([422, "project_not_accessible"]);
    expect((await a.client.get(`${etudes}/${id}/publications/${pub.body.id}`)).status).toBe(200);
    expect(await retirerPartageEnBase(pp, a.id)).toBe(true);
    expect((await a.client.get(`${etudes}/${id}/publications`)).status).toBe(404);
    expect((await a.client.get(`${etudes}/${id}/publications/${pub.body.id}`)).status).toBe(404);
    // Un tiers ne voit rien.
    expect((await p.client.get(`${etudes}/${id}/publications`)).status).toBe(404);
  });

  it("efface les publications avec l'étude quand le projet est supprimé", async () => {
    const a = await compte("asp-l14b-purge");
    const pa = await projet(a.client, "P.149");
    const id = await etude(a.client, "Étude purgée");
    expect((await a.client.put(`${etudes}/${id}/rattachement`).send({ projectId: pa })).status).toBe(200);
    expect((await a.client.post(`${etudes}/${id}/publications`).send(demande(1))).status).toBe(201);
    expect((await a.client.delete(`/projects/${pa}`)).status).toBe(204);
    expect((await pool.query("SELECT count(*)::int AS n FROM studio05_publications")).rows[0].n).toBe(0);
  });
});
