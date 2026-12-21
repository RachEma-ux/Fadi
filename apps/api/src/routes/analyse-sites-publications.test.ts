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

beforeEach(async () => {
  await resetTestDatabase(pool, ["users", "sessions", "projects"]);
});

afterAll(async () => {
  try {
    await resetTestDatabase(pool, ["users", "sessions", "projects"]);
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

async function etude(client: Client, nom: string): Promise<string> {
  const r = await client.post(etudes).send({ creationId: randomUUID(), configuration: configuration(nom) });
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
