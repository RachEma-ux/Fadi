/** Voie B, B6c : éligibilité et intégrité des références sur la base jetable attestée de la CI (DB-3). */
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import request from "supertest";
import { createApp } from "../app.js";
import { db, pool } from "../db/client.js";
import { studioDocumentMigrations, studioJobs, studioMigrations, studioRevisionEvents } from "../db/schema.js";
import { inscrire } from "../test-helpers/inscription.js";
import { resetTestDatabase } from "../testing/guarded-test-pool.js";
import { runRetentionTechnique, type ConfigRetention } from "./retention-technique.js";

const app = createApp();
beforeEach(async () => { await resetTestDatabase(pool, ["projects", "sessions", "users"]); });
afterAll(async () => { await pool.end(); });

describe("B6c — rétention des jobs Studio sur base réelle", () => {
  it("supprime seulement les essais échus sans référence après activation et peut être rejouée", async () => {
    const compte = request.agent(app);
    const inscription = await inscrire(compte, "b6c-retention@example.test", "correct-horse-battery");
    expect(inscription.status).toBe(201);
    const acteur = inscription.body.id as string;
    const projet = await compte.post("/projects").send({ code: "P.B6C", name: "Rétention Studio" });
    expect(projet.status).toBe(201);
    const projectId = projet.body.id as string;
    const etude = await compte.post(`/projects/${projectId}/studio/studies`).send({ name: "Étude" });
    expect(etude.status).toBe(201);
    const studyId = etude.body.study.id as string;
    const variantId = etude.body.variant.id as string;
    const revisionId = etude.body.variant.headRevisionId as string;

    const ancien = new Date("2000-01-01T00:00:00.000Z");
    const recent = new Date();
    const essaiAncien = {
      projectId, studyId, variantId, sourceRevisionId: revisionId, kind: "essai-commandes", status: "echec",
      createdBy: acteur, createdAt: ancien, finishedAt: ancien, updatedAt: ancien,
    } satisfies Omit<typeof studioJobs.$inferInsert, "id">;

    await db.insert(studioJobs).values([
      { ...essaiAncien, id: "echec-echu" },
      { ...essaiAncien, id: "abandon-echu", status: "abandonne" },
      { ...essaiAncien, id: "avec-evenement", result: { temoin: "conserve" } },
      { ...essaiAncien, id: "avec-migration" },
      { ...essaiAncien, id: "sans-fin", finishedAt: null },
      { ...essaiAncien, id: "fin-recente", finishedAt: recent },
      { ...essaiAncien, id: "abandon-recent", status: "abandonne", updatedAt: recent },
      { ...essaiAncien, id: "en-calcul", status: "en-calcul" },
      { ...essaiAncien, id: "confirmable", status: "termine" },
      { ...essaiAncien, id: "confirme", status: "confirme" },
      { ...essaiAncien, id: "simulation-echouee", kind: "simulation-migration", variantId: null },
    ]);

    // Les deux jobs liés satisfont les critères d'âge, d'état et de type. Seule leur référence protège leur ligne.
    await db.insert(studioRevisionEvents).values({
      eventId: "evenement-b6c", projectId, studyId, variantId, revisionId, transactionId: "transaction-b6c",
      authorId: acteur, effects: {}, jobId: "avec-evenement",
    });
    const rollbackPoint = [{ variantId, headRevisionId: revisionId }];
    await db.insert(studioMigrations).values({
      id: "migration-b6c", projectId, studyId, jobId: "avec-migration", targetSchema: "studio-document/2",
      status: "appliquee", rollbackPoint, verdict: "sans-perte", createdBy: acteur,
    });
    await db.insert(studioDocumentMigrations).values({
      migrationId: "migration-b6c", revisionId, schemaVersion: "studio-document/2", document: { temoin: "conserve" },
    });

    const lireJobs = async () =>
      (await db.select({ id: studioJobs.id }).from(studioJobs).where(eq(studioJobs.projectId, projectId)).orderBy(studioJobs.id))
        .map(({ id }) => id);
    const autre = request.agent(app);
    expect((await inscrire(autre, "b6c-hors-projet@example.test", "correct-horse-battery")).status).toBe(201);
    const route = `/projects/${projectId}/studio/jobs/avec-evenement`;
    const autoriseAvant = await compte.get(route);
    const refuseAvant = await autre.get(route);
    expect(autoriseAvant.status).toBe(200);
    expect(autoriseAvant.body).toMatchObject({ id: "avec-evenement", result: { temoin: "conserve" } });
    expect(refuseAvant.status).toBeGreaterThanOrEqual(403);
    expect(JSON.stringify(refuseAvant.body)).not.toContain("avec-evenement");
    const avant = await lireJobs();
    const desactive: ConfigRetention = {
      sessionsJours: null, jetonsJours: null, courrielsJours: null, studioJobsJours: null,
    };
    expect((await runRetentionTechnique(pool, desactive))["studio-jobs"]).toBe(0);
    expect(await lireJobs()).toEqual(avant);

    const active = { ...desactive, studioJobsJours: 7 }; // Durée de la fixture uniquement.
    expect((await runRetentionTechnique(pool, active))["studio-jobs"]).toBe(2);
    expect(await lireJobs()).toEqual(avant.filter((id) => id !== "echec-echu" && id !== "abandon-echu"));
    expect(await db.select({ jobId: studioRevisionEvents.jobId }).from(studioRevisionEvents)
      .where(eq(studioRevisionEvents.eventId, "evenement-b6c"))).toEqual([{ jobId: "avec-evenement" }]);
    expect(await db.select({ jobId: studioMigrations.jobId, rollbackPoint: studioMigrations.rollbackPoint }).from(studioMigrations)
      .where(eq(studioMigrations.id, "migration-b6c"))).toEqual([{ jobId: "avec-migration", rollbackPoint }]);
    expect(await db.select({ document: studioDocumentMigrations.document }).from(studioDocumentMigrations)
      .where(eq(studioDocumentMigrations.migrationId, "migration-b6c"))).toEqual([{ document: { temoin: "conserve" } }]);
    const autoriseApres = await compte.get(route);
    const refuseApres = await autre.get(route);
    expect(autoriseApres.status).toBe(autoriseAvant.status);
    expect(autoriseApres.body).toEqual(autoriseAvant.body);
    expect(refuseApres.status).toBe(refuseAvant.status);
    expect(refuseApres.body).toEqual(refuseAvant.body);
    expect((await runRetentionTechnique(pool, active))["studio-jobs"]).toBe(0);
  });
});
